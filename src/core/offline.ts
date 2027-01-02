import { askToKeep } from './save';

/**
 * ゲームをまるごと端末に保存して、電波が無くても遊べるようにする。
 *
 * ファイルは、中身のハッシュを名前にして置き場（Cache Storage）へ入れる。だから、とちゅうで切れても続きから始められ、
 * 版が変わっても、変わった物だけを取ればよい。ぜんぶそろってから、裏方（tools/offline/sw.js）を入れて、はじめて切り替わる。
 * 押されるまでは、何も取り寄せず、裏方も入れない。
 */

/** 道 → [中身のハッシュ, 大きさ] */
interface List { version: string; files: Record<string, [string, number]> }

/**
 * none: まだ（とちゅうまでの物があるかもしれない）／saving: 保存中／cut: 電波などで止まった／full: 空きが足りない
 * ready: 入っている／reopen: 新しい版がそろった。開き直すと切り替わる
 */
export type Step = 'none' | 'saving' | 'cut' | 'full' | 'ready' | 'reopen';
export interface OfflineState {
  step: Step;
  /** バイト数。新しい版を取るときは、変わった物の分だけ */
  done: number;
  total: number;
  /** もう入っていて、新しい版を取るところ */
  update: boolean;
}

const MEMO = 'frankchess-files';
/** これだけの間、1バイトも届かなければ、切れたとみなす（ミリ秒） */
const STALL = 30_000;

const meta = (): HTMLMetaElement | null => document.querySelector('meta[name="offline"]');
/** 置き場での名前。tools/offline/sw.js と同じにする */
const keyOf = (hash: string): string => new URL(`./offline/${hash}`, location.href).href;
const sizeOf = (files: Iterable<[string, number]>): number => [...files].reduce((n, f) => n + f[1], 0);

/** この置き場所で使えるか。claude.ai の枠の中や、古いブラウザーでは使えない */
export const canOffline = (): boolean => import.meta.env.MODE !== 'artifact' && !!meta() && window.top === window && isSecureContext && 'serviceWorker' in navigator && 'caches' in window;

const list = (url: string): Promise<List | null> => fetch(url, { cache: 'no-store' }).then((r) => (r.status === 200 ? (r.json() as Promise<List>) : null)).catch(() => null);

function ask<T>(w: ServiceWorker, data: { type: string; version?: string }): Promise<T> {
  return new Promise((ok, no) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => ok(e.data as T);
    setTimeout(() => no(new Error(`${data.type}: 返事がない`)), 10_000);
    w.postMessage(data, [port2]);
  });
}

/** その段になるまで待つ。入れられなかったら失敗 */
const reached = (w: ServiceWorker, states: ServiceWorkerState[]): Promise<void> =>
  new Promise((ok, no) => {
    const see = () => {
      if (states.includes(w.state)) ok();
      else if (w.state === 'redundant') no(new Error('入れられなかった'));
    };
    w.addEventListener('statechange', see);
    see();
  });

class Offline {
  state: OfflineState = { step: 'none', done: 0, total: 0, update: false };
  onChange?: (s: OfflineState) => void;
  private job: AbortController | null = null;
  /** 「とめる」を押した */
  private halted = false;
  private looked = -Infinity;

  private set(x: Partial<OfflineState>): void {
    this.state = { ...this.state, ...x };
    this.onChange?.(this.state);
  }

  /** いま入っている物と、いちばん新しい版を見くらべる */
  private async look(): Promise<{ want: List; missing: [string, string, number][] } | null> {
    const on = navigator.serviceWorker.controller, mine = on ? await list('./offline.json') : null;
    const want = (navigator.onLine || !mine ? await list(`./offline.json?v=${Date.now()}`) : null) ?? mine;
    if (!want) return null;
    const have = new Set((await (await caches.open(MEMO)).keys()).map((r) => r.url)), update = !!mine && mine.version !== want.version;
    const old = new Set(update ? Object.values(mine!.files).map((f) => f[0]) : []);
    // 中身が同じファイルは、1つだけ
    const files = new Map(Object.entries(want.files).map(([path, [hash, size]]) => [hash, [path, size] as [string, number]]));
    const missing = [...files].filter(([hash]) => !have.has(keyOf(hash))).map(([hash, [path, size]]): [string, string, number] => [path, hash, size]);
    const total = sizeOf([...files].filter(([hash]) => !old.has(hash) || !have.has(keyOf(hash))).map(([, f]) => f));
    this.set({ update, total, done: total - missing.reduce((n, m) => n + m[2], 0) });
    return { want, missing };
  }

  /** 題名に来たときと、画面を開いたとき。まだ保存していない人には、通信させない */
  async check(always = false): Promise<void> {
    // 一覧を読むまでは、組み立てのときに書いておいた大きさを出す
    if (!this.state.total) this.set({ total: Number(meta()?.dataset.bytes ?? 0) });
    if (this.job || this.state.step === 'reopen' || (!always && (!navigator.serviceWorker.controller || performance.now() - this.looked < 600_000))) return;
    this.looked = performance.now();
    try {
      const l = await this.look();
      if (!l || this.job) return;
      if (l.missing.length) this.set({ step: this.state.step === 'cut' || this.state.step === 'full' ? this.state.step : 'none' });
      else await this.settle(l.want.version);
    } catch (e) {
      console.warn(e);
    }
  }

  stop(): void {
    this.halted = true;
    this.job?.abort();
  }

  /** 保存を始める。入っている物はとばすので、続きからになる */
  async save(): Promise<void> {
    if (this.job) return;
    const job = (this.job = new AbortController());
    this.halted = false;
    this.set({ step: 'saving' });
    askToKeep();
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      const l = await this.look();
      if (!l) throw new Error('一覧を読めない');
      const left = l.missing.reduce((n, m) => n + m[2], 0), room = await navigator.storage?.estimate?.().catch(() => null);
      if (left && room?.quota && room.quota - (room.usage ?? 0) < left * 1.1) throw new DOMException('空きが足りない', 'QuotaExceededError');
      const store = await caches.open(MEMO), todo = l.missing.slice();
      await Promise.all([0, 1, 2, 3].map(async () => {
        for (let m = todo.shift(); m; m = todo.shift()) await this.take(store, m, job.signal);
      }));
      await this.settle(l.want.version);
    } catch (e) {
      const full = (e as Error).name === 'QuotaExceededError';
      job.abort();
      if (!this.halted) console.warn(e);
      this.set({ step: full ? 'full' : this.halted ? 'none' : 'cut' });
    } finally {
      this.job = null;
      void awake?.release().catch(() => undefined);
    }
  }

  /** 1つ取り寄せて、中身を確かめてから入れる。空港などの Wi-Fi が、ログイン画面を返してくることがある */
  private async take(store: Cache, [path, hash, size]: [string, string, number], signal: AbortSignal): Promise<void> {
    // はじめは、題名までに読んだ物を使い回す。もう裏方がいるときや、合わなかったときは、サーバーから取る
    for (let i = navigator.serviceWorker.controller ? 1 : 0; ; i++) {
      let got = 0;
      const count = (n: number) => ((got += n), this.set({ done: this.state.done + n }));
      try {
        const r = await this.read(i ? `./${path}?v=${hash}` : `./${path}`, i > 0, signal, count);
        const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', r.bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
        if (!sum.startsWith(hash)) throw new Error(`${path}: 中身がちがう`);
        if (signal.aborted) throw new Error('止めた');
        await store.put(keyOf(hash), new Response(r.bytes, { headers: { 'content-type': r.type, 'content-length': String(size) } }));
        return;
      } catch (e) {
        count(-got);
        if (signal.aborted || i >= 3 || (e as Error).name === 'QuotaExceededError') throw e;
        if (i) await new Promise((f) => setTimeout(f, 1000 * i));
      }
    }
  }

  /** anew は、ブラウザーの控えを使わない。合わなかった物が控えに残っていると、電波が戻っても、それを読みつづけてしまう */
  private async read(url: string, anew: boolean, signal: AbortSignal, count: (n: number) => void): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
    const one = new AbortController(), off = () => one.abort();
    let t = setTimeout(off, STALL);
    signal.addEventListener('abort', off);
    try {
      if (signal.aborted) throw new Error('止めた');
      const r = await fetch(url, { signal: one.signal, cache: anew ? 'reload' : 'default' });
      if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
      const parts: Uint8Array<ArrayBuffer>[] = [], body = r.body.getReader();
      for (let x = await body.read(); !x.done; x = await body.read()) {
        clearTimeout(t);
        t = setTimeout(off, STALL);
        parts.push(x.value);
        count(x.value.length);
      }
      return { bytes: new Uint8Array(await new Blob(parts).arrayBuffer()), type: r.headers.get('content-type') ?? 'application/octet-stream' };
    } finally {
      clearTimeout(t);
      signal.removeEventListener('abort', off);
    }
  }

  /** ぜんぶそろった。裏方を入れる。はじめてで、画面も同じ版なら、そのまま受け持ってもらう */
  private async settle(version: string): Promise<void> {
    const sw = navigator.serviceWorker;
    if (!sw.controller || (await ask<string>(sw.controller, { type: 'version' })) !== version) {
      // 住所に版を付けて、とちゅうのサーバーが覚えている古い sw.js を避ける
      const reg = await sw.register(`./sw.js?v=${version}`, { updateViaCache: 'none' }), w = reg.installing ?? reg.waiting ?? reg.active!;
      const first = !reg.active || reg.active === w;
      await reached(w, first ? ['activated'] : ['installed', 'activating', 'activated']);
      if ((await ask<string>(w, { type: 'version' })) !== version) throw new Error('サーバーの版が、入れ替わるとちゅう');
      if (sw.controller || !first || !(await ask<boolean>(w, { type: 'claim', version: meta()!.content }))) return this.set({ step: 'reopen' });
    }
    this.set({ step: 'ready', done: this.state.total });
  }

  /** 新しい版に切り替えて、開き直す。ほかにも開いている画面があれば、切り替えずに false */
  async reopen(): Promise<boolean> {
    const w = (await navigator.serviceWorker.getRegistration())?.waiting;
    if (w) {
      if (!(await ask<boolean>(w, { type: 'switch' }))) return false;
      await reached(w, ['activated']);
    }
    location.reload();
    return true;
  }
}

export const offline = new Offline();
