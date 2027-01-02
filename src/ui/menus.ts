import type { Color } from '../chess/types';
import type { Level } from '../chess/profiles';
import { CITIES, type City, mapSvg } from '../data/cities';
import { LESSONS, type LessonDef } from '../data/lessons';
import { PUZZLE_TOWNS, puzzleLesson, puzzlesOf } from '../data/puzzles';
import { earnestOpen, furOf, secondLap, storyLevel, touchFirst, type MatchOptions, type OpponentId, type Run, type Settings } from '../core/save';
import { CITY, cityName, findsOf, ROUTE } from '../cities';
import { FOES } from '../data/foes';
import { FRIENDS } from '../data/friends';
import { complete, litOf, type Seat, seatsOf } from '../data/stars';
import { LEVEL_NAMES, temperOf } from '../data/temper';
import { STOPS } from '../data/town';
import { DAWN_FRANK, DAWN_VOICE } from '../data/finale';
import { heard, MEMORIES } from '../match/memories';
import { PIECES } from '../world/gate';
import type { App } from '../game/app';
import type { Chapter, Milestone } from '../game/milestones';
import { type Entry, type RunLength, RUNS } from '../game/run';
import { type LiftLevel, TARGET } from '../lifting/core';
import { button, fresh, h, icon, type IconName, leave, note, uiSound } from './dom';
import { isCat, modelOf } from '../characters/coat';
import type { Find } from '../cities/types';
import type { Jump, StreetMap } from './streetmap';
import { gaugeOf, roundsOf } from './gauge';
import { cupDoor, hallOf } from './cup';
import { goldBall } from '../game/cup';
import { phrase } from './phrase';
import { star, starsFor } from './stars';
import { faceUrl, NAMES } from './talk';

export interface Sheet {
  el: HTMLElement;
  body: HTMLElement;
  foot: HTMLElement;
  head: HTMLElement;
  close(): void;
}

/** 下から出る紙。外側を押すか × で閉じる */
export function sheet(app: App, title: string, o: { onClose?: () => void; full?: boolean } = {}): Sheet {
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    document.removeEventListener('keydown', key);
    uiSound('ui_back');
    void leave(back, 170);
    o.onClose?.();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && back === app.ui.querySelector('.sheet-back:last-of-type')) close();
  };
  const body = h('div', { class: 'body' }), foot = h('footer'), head = h('header', null, h('h2', null, title), button(null, { class: 'paper round', icon: 'close', aria: '閉じる', onTap: close, sfx: 'none' }));
  const el = h('section', { class: `sheet ${o.full ? 'full' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, head, body, foot);
  let downOut = false;
  const back: HTMLElement = h('div', { class: 'sheet-back', data: fresh(), on: { pointerdown: (e) => (downOut = e.target === back), click: (e) => e.target === back && downOut && close() } }, el);
  document.addEventListener('keydown', key);
  uiSound('ui_open');
  app.ui.append(back);
  return { el, body, foot, head, close };
}

export const NOT_KEPT = 'この画面では、記録を残せません。閉じる前に、設定の「引き継ぎコード」を控えてください。';
/** 保存の約束を書く注記。記録を残せない画面では、約束の代わりに断りを出す */
export const keptNote = (app: App, text: string): HTMLElement => note(app.save.peeking ? '確認中です。ここでの進みは保存されません。タイトルへもどると、いつもの記録にもどります。' : app.save.status === 'ok' ? text : NOT_KEPT);

/**
 * iPhone と iPad のブラウザーは、しばらく開かないページの記録を消すことがある。ホーム画面のアイコンから開くものは別あつかい。
 * 記録の置き場も別なので、移し方まで書く。ほかのページの枠の中では、置いても枠ごとになるので出さない
 */
export const homeNote = (): HTMLElement | '' =>
  (navigator as { standalone?: boolean }).standalone === false && window.top === window
    ? note('iPhone・iPad のブラウザーは、長く開かないページの記録を、消すことがあります。共有ボタンの「ホーム画面に追加」で置いたアイコンから遊ぶと、消えにくくなります。いまの記録は、設定の「引き継ぎコード」で移せます。')
    : '';

/** アイコンから開いているか。もう置いてあるので、案内はいらない */
export const fromIcon = (): boolean => (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
/** ページの住所。枠の中（claude.ai）では、枠の外の住所を読めないので、決めておく */
const pageUrl = (): string => (window.top === window ? location.origin + location.pathname : 'https://claude.ai/artifact/6m3GxXbGUebFb5f6tMvF5W');

/** ホーム画面にアイコンを置く手順。ページの側からは置けないので、やり方と、住所のコピーだけを手伝う */
export function openHome(app: App): void {
  const sh = sheet(app, 'ホーム画面に追加'), url = pageUrl(), android = /Android/i.test(navigator.userAgent);
  const link = h('p', { class: 'home-link' }, url), msg = note('アイコンを置くと、次からは1回押すだけで開けます。');
  const list = (name: string, steps: string[]) => [h('h3', null, name), h('ol', { class: 'home-steps' }, ...steps.map((t) => h('li', null, phrase(t))))];
  const iphone = list('iPhone・iPad', ['上の「リンクをコピー」を押す', 'Safari の住所の欄に貼り付けて開く', '共有ボタン（四角から上向きの矢印）を押す。無ければ「…」の中の「共有」', '「ホーム画面に追加」を選ぶ。無ければ「その他」の中を見る', '名前を「フランクチェス」にして「追加」']);
  const droid = list('Android', ['上の「リンクをコピー」を押す', 'Chrome の住所の欄に貼り付けて開く', '右上の、点が3つのメニューから「ホーム画面に追加」を選ぶ', '名前を「フランクチェス」にして「追加」']);
  sh.body.append(
    msg,
    link,
    button('リンクをコピー', {
      class: 'wide',
      icon: 'copy',
      id: 'copy-link',
      onTap: () => {
        const byHand = () => (getSelection()?.selectAllChildren(link), (msg.textContent = '上のリンクを長く押して、コピーしてください。'));
        if (!navigator.clipboard) return void byHand();
        navigator.clipboard.writeText(url).then(() => (msg.textContent = 'リンクをコピーしました。'), byHand);
      },
    }),
    ...(android ? [...droid, ...iphone] : [...iphone, ...droid]),
    note('アイコンから開くと、記録がはじめからになることがあります。いまの記録は、設定の「引き継ぎコード」で移せます。'),
  );
}

export function confirmBox(app: App, o: { title: string; text?: string; yes: string; no: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (v: boolean) => {
      void leave(back, 160);
      resolve(v);
    };
    const back = h(
      'div',
      { class: 'sheet-back mid', data: fresh(), role: 'alertdialog', 'aria-modal': 'true', 'aria-label': o.title },
      h('div', { class: 'dialog' }, h('h2', null, o.title), o.text ? h('p', null, o.text) : null, h('div', { class: 'two' }, button(o.no, { class: 'paper', onTap: () => done(false) }), button(o.yes, { class: o.danger ? 'red' : '', onTap: () => done(true) }))),
    );
    app.ui.append(back);
  });
}

/** 知らせて、押してもらうだけの箱 */
export function tellBox(app: App, o: { title: string; text?: string; yes: string }): Promise<void> {
  return new Promise((resolve) => {
    const back = h(
      'div',
      { class: 'sheet-back mid', data: fresh(), role: 'alertdialog', 'aria-modal': 'true', 'aria-label': o.title },
      h('div', { class: 'dialog' }, h('h2', null, o.title), o.text ? h('p', null, o.text) : null, button(o.yes, { onTap: () => void leave(back, 160).then(resolve) })),
    );
    app.ui.append(back);
  });
}

// ---------------------------------------------------------------- 部品

/** opts の3つめを true にすると、鍵つきで選べない。押すと onLocked を呼ぶ */
export function segRow<T extends string | number | boolean>(label: string, opts: [T, string, boolean?][], value: T, on: (v: T) => void, note?: string, onLocked?: () => void): HTMLElement {
  const bs = opts.map(([v, t, locked]) =>
    h('button', {
      type: 'button',
      role: 'radio',
      'aria-checked': String(v === value),
      'aria-disabled': locked ? 'true' : undefined,
      on: {
        click: () => {
          if (locked) return void (uiSound('illegal'), onLocked?.());
          uiSound('ui_toggle');
          bs.forEach((b, i) => b.setAttribute('aria-checked', String(opts[i][0] === v)));
          on(v);
        },
      },
    }, locked ? icon('lock') : null, t),
  );
  return h('div', { class: 'row col' }, h('span', null, label, note ? h('small', null, note) : null), h('div', { class: `seg ${opts.some(([, t]) => t.includes('\u200b')) ? 'long' : ''}`, role: 'radiogroup', 'aria-label': label }, bs));
}
export function switchRow(label: string, value: boolean, on: (v: boolean) => void, note?: string): HTMLElement {
  const b = h('button', {
    class: 'sw',
    type: 'button',
    role: 'switch',
    'aria-checked': String(value),
    'aria-label': label,
    on: {
      click: () => {
        const v = b.getAttribute('aria-checked') !== 'true';
        b.setAttribute('aria-checked', String(v));
        uiSound('ui_toggle');
        on(v);
      },
    },
  });
  return h('div', { class: 'row' }, h('span', null, label, note ? h('small', null, note) : null), b);
}
function rangeRow(label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, on: (v: number, end: boolean) => void, note?: string): HTMLElement {
  const out = h('b', null, fmt(value));
  const set = () => i.style.setProperty('--v', `${((+i.value - min) / (max - min)) * 100}%`);
  const i = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
  i.value = String(value);
  set();
  i.addEventListener('input', () => {
    set();
    out.textContent = fmt(+i.value);
    on(+i.value, false);
  });
  i.addEventListener('change', () => on(+i.value, true));
  return h('div', { class: 'row col' }, h('div', { class: 'row-h' }, h('span', null, label, note ? h('small', null, note) : null), out), i);
}

// ---------------------------------------------------------------- 設定

export function openSettings(app: App, o: { onBench?: () => void; onErase?: () => void } = {}): void {
  const s = app.save.data.settings;
  const sh = sheet(app, '設定', { full: true, onClose: () => app.save.save() });
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    s[k] = v;
    app.applySettings();
    app.save.soon();
  };
  const pct = (v: number) => `${Math.round(v * 100)}`;
  // スマホで毛を細かくすると、なめらかに動かないことがある。選んだその場で知らせる
  const warn = h('p', { class: 'note warn', role: 'status' }), heavy = (): void => {
    const on = touchFirst() && furOf(s) !== 'low';
    warn.textContent = on ? 'スマホでは、フレームレートが落ちて、カクつくことがあります。気になったら「軽い」に戻してください。' : '';
    warn.hidden = !on;
  };
  heavy();
  sh.body.append(
    h('h3', null, '音'),
    rangeRow('ぜんたい', s.master, 0, 1, 0.05, pct, (v) => set('master', v)),
    rangeRow('音楽', s.bgm, 0, 1, 0.05, pct, (v) => set('bgm', v)),
    rangeRow('効果音', s.sfx, 0, 1, 0.05, pct, (v, end) => {
      set('sfx', v);
      if (end) app.audio.sfx('kick_perfect');
    }),
    h('h3', null, '対局'),
    segRow<Level>('物語の一局の強さ', LEVELS, storyLevel(app.save.data), (v) => {
      app.save.data.prefs.story = v;
      app.save.soon();
    }, 'つぎに始める一局から変わります'),
    segRow('盤の見え方', [['3d', '立体'], ['2d', '真上から']], s.view, (v) => set('view', v), '対局中のボタンでも切り替えられます'),
    app.save.data.flags.beat_ex ? segRow('盤と駒', [['walnut', '木'], ['silver', '銀']], app.save.data.cosmetics.board, (v) => ((app.save.data.cosmetics.board = v), app.save.soon()), '次に盤を出したときから変わります') : '',
    goldBall(app.save.data) ? segRow('ボール', [['classic', 'いつもの'], ['gold', '金']], app.save.data.cosmetics.ball, (v) => ((app.save.data.cosmetics.ball = v), app.applySettings(), app.save.soon())) : '',
    switchRow('指す前に、もう一度押して決める', s.confirm, (v) => set('confirm', v), '押しまちがいが気になるときに'),
    h('h3', null, '読みやすさ・操作'),
    segRow('会話の速さ', [[0, 'ゆっくり'], [1, 'ふつう'], [2, 'はやい'], [3, '一度に']], s.text, (v) => set('text', v)),
    switchRow('画面のゆれや点滅を減らす', s.calm, (v) => set('calm', v)),
    switchRow('街歩きで、小さな地図を出す', s.map, (v) => set('map', v), '次に街へ入ったときから変わります'),
    switchRow('振動', s.haptics, (v) => {
      set('haptics', v);
      if (v) app.vibrate(30);
    }, '対応している端末だけで動きます'),
    rangeRow('リフティングの判定', s.offset, -100, 100, 5, (v) => (v === 0 ? 'ふつう' : v > 0 ? `${v} 遅め` : `${-v} 早め`), (v) => set('offset', v), '音や画面が遅れて感じる端末では「遅め」に'),
    h('h3', null, '画質'),
    segRow('毛の細かさ', [['low', '軽い'], ['mid', 'ふつう'], ['high', 'きれい']], furOf(s), (v) => (set('fur', v), heavy()), '会話とリフティングの間は、どれを選んでも「軽い」で描きます'),
    warn,
    segRow('絵の細かさ', [['auto', '自動'], ['high', 'きれい'], ['mid', 'ふつう'], ['low', '軽い']], s.quality, (v) => set('quality', v), '自動は、重いときだけ細かさを下げます。「軽い」は毛も軽くし、次に開いたときから絵も小さくなります'),
    switchRow('表示の速さ(fps)を出す', s.fps, (v) => set('fps', v), '「30fps上限」と出るのは、iPhone の低電力モードなどで、端末が速さを抑えているときです'),
  );
  if (o.onBench) {
    const run = o.onBench;
    sh.body.append(
      h('div', { class: 'row col' }, h('span', null, 'この端末の速さをはかる', h('small', null, '約40秒。街歩きの描画と、AIの考える速さを調べます')), button('計測をはじめる', { class: 'paper wide', icon: 'gauge', onTap: () => { sh.close(); run(); } })),
    );
  }
  const { updatedAt } = app.save.data, at = new Date(updatedAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  sh.body.append(
    h('h3', null, '記録'),
    keptNote(app, `1手ごと、場面ごとに、自動で保存しています（さいごは ${at}）。保存先は、この端末の中だけです。`),
    homeNote(),
    h('div', { class: 'row col' }, h('span', null, '記録の引っこし', h('small', null, '別の端末やブラウザーへ移すときに')), button('引き継ぎコード', { class: 'paper wide', icon: 'copy', onTap: () => openTransfer(app) })),
  );
  if (o.onErase) {
    const erase = o.onErase;
    sh.body.append(
      button('記録を消して、はじめに戻す', {
        class: 'text wide',
        onTap: () =>
          void confirmBox(app, { title: '記録を消しますか？', text: '章の進み・戦績・手帳がすべて消えます。\n設定は残ります。', yes: '消す', no: 'やめる', danger: true }).then((y) => {
            if (!y) return;
            sh.close();
            erase();
          }),
      }),
    );
  }
  sh.body.append(note('書体: Zen Maru Gothic（SIL Open Font License 1.1）／描画: three.js（MIT License）'));
}

export function openTransfer(app: App): void {
  const sh = sheet(app, '引き継ぎコード');
  const area = h('textarea', { spellcheck: false, 'aria-label': '引き継ぎコード' });
  const msg = note('「書き出す」で、いまの記録をコードにします。別の端末では、コードを貼り付けて「読み込む」を押してください。');
  sh.body.append(
    area,
    msg,
    h('div', { class: 'two' },
      button('書き出す', {
        class: 'paper',
        onTap: () => {
          area.value = app.save.export();
          area.select();
          navigator.clipboard?.writeText(area.value).then(
            () => (msg.textContent = 'コードをコピーしました。メモなどに貼り付けて、保管してください。'),
            () => (msg.textContent = 'コードを選んで、コピーしてください。'),
          );
        },
      }),
      button('読み込む', {
        class: '',
        onTap: () => {
          if (!area.value.trim()) return void (msg.textContent = 'コードを貼り付けてください。');
          void confirmBox(app, { title: '記録を置きかえますか？', text: 'いまの記録は、コードの記録に置きかわります。', yes: '置きかえる', no: 'やめる' }).then((y) => {
            if (!y) return;
            if (app.save.import(area.value)) app.reopen();
            else msg.textContent = 'コードを読み取れませんでした。途中で切れていないか確かめてください。';
          });
        },
      }),
    ),
  );
}

// ---------------------------------------------------------------- 節目へ飛ぶ（確認用）

export function openCheck(app: App, l: Chapter[], go: (m: Milestone) => void): void {
  const sh = sheet(app, '場面をえらぶ', { full: true }), heads = l.map((c) => h('h3', null, c.title));
  sh.foot.remove();
  sh.body.append(
    note('確認用です。どの場面へ飛んでも、あなたの記録は変わりません。タイトルへもどると、いつもの記録にもどります。'),
    // 街が多いので、名前を押すと、そこまで送る
    h('div', { class: 'to-chapter' }, ...l.map((c, i) => button(c.title, { class: 'chip', onTap: () => heads[i].scrollIntoView({ behavior: app.save.data.settings.calm ? 'auto' : 'smooth' }) }))),
    h('div', { class: 'class-list' }, ...l.flatMap((c, i) => [
      heads[i],
      ...c.list.map((m, i) => h('button', { class: 'lesson', type: 'button', data: { id: m.id }, on: { click: () => { uiSound('ui_tap'); sh.close(); go(m); } } }, h('span', { class: 'mk' }, i + 1), h('span', null, h('b', null, m.name), h('small', null, m.about)))),
    ])),
  );
}

// ---------------------------------------------------------------- 街の地図

export function openStreets(app: App, city: string, map: StreetMap, jumps: readonly Jump[] = []): void {
  const sh = sheet(app, `${cityName(city)}の街`, { full: true });
  sh.foot.remove();
  for (const j of jumps) map.jump(j, () => (uiSound('ui_ok'), sh.close(), j.run()));
  sh.body.append(
    map.el,
    jumps.length ? note('顔のしるしを押すと、そこへすぐに行けます。', { marginTop: '12px' }) : '',
    note('オレンジの三角がフランク、赤い肉球がつぎの行き先です。地面に光る足あとをたどっても、たどり着けます。', { marginTop: jumps.length ? '8px' : '12px' }),
  );
}

// ---------------------------------------------------------------- 手帳

const FIND_ICON: Record<'gourmet' | 'story' | 'play', IconName> = { gourmet: 'paw', story: 'eye', play: 'ball' };

/** onTravel があれば、行ったことのある街へ、地図から移れる */
export function openNotebook(app: App, tab: 'trip' | 'pals' | 'score' | 'find' | 'radio' = 'trip', onTravel?: (city: string) => void): void {
  const d = app.save.data;
  const sh = sheet(app, '旅の手帳', { full: true });
  // ラジオの頁は、ラジオのある街に着いてから
  const radios = d.visited.some((c) => CITY.has(c)), names = { trip: '旅', pals: 'なかま', score: '戦績', find: '見つけた物', radio: 'ラジオ' } as const;
  const body = sh.body, face = (c: City) => h('img', { class: 'mini', src: faceUrl(CITY.get(c.id)?.friend ?? 'daniele', 'smile'), alt: c.friend });
  const show = (t: keyof typeof names) => {
    body.replaceChildren();
    body.scrollTop = 0;
    [...tabs.children].forEach((b) => b.setAttribute('aria-selected', String((b as HTMLElement).dataset.t === t)));
    if (t === 'trip') {
      body.append(h('div', { html: mapSvg(d.city, d.visited) }), note(`白いポーンが、8つの街を1マスずつ歩いていきます。${ROUTE.length < 2 ? 'この見本で歩けるのはローマです。' : '行ったことのある街へは、顔のしるしから、いつでも行けます。'}`, { marginTop: '10px' }));
      for (const c of CITIES) {
        const on = d.visited.includes(c.id), here = c.id === d.city, paws = c.id === 'roma' ? (d.flags.marks ? `・金の足あと ${app.props.count}/${STOPS.length}` : '') : pawsOf(app, c.id);
        body.append(
          h('div', { class: `city ${on ? 'on' : 'off'}` }, h('span', { class: 'no' }, c.no), h('div', null, c.name, h('small', null, on ? `${c.friend}のいる街${paws}` : '？？？')), !on ? icon('lock') : here || !onTravel ? face(c) : h('button', { type: 'button', class: 'fly', 'aria-label': `${c.name}へ行く`, on: { click: () => (sh.close(), onTravel(c.id)) } }, face(c), '行く')),
        );
      }
    } else if (t === 'pals') {
      body.append(...palsPage(app));
    } else if (t === 'score') {
      const n = (v: number | string, s: string) => h('div', null, h('b', null, v), s);
      const hr = Math.floor(d.playSec / 3600), mi = Math.floor((d.playSec % 3600) / 60);
      for (const id of foesOf().filter((x) => met(app, x))) {
        const m = d.tally[id] ?? { win: 0, loss: 0, draw: 0 };
        body.append(
          h('h3', null, `${FOES[id].name}との対局`),
          h('div', { class: 'nums' }, n(m.win, '勝ち'), n(m.loss, '負け'), n(m.draw, '引き分け')),
          h('p', null, m.best ? `いちばん早い勝ち: ${m.best}手` : 'まだ勝ちはありません。'),
          m.ex ? h('p', null, `本気との勝負: ${m.ex.win}勝${m.ex.loss}敗${m.ex.draw ? `${m.ex.draw}分け` : ''}`) : '',
        );
        if (id === 'daniele' && d.flags.notes !== undefined) body.append(notesOf(d.flags.notes));
      }
      body.append(...hallOf(d));
      const played = RUNS.filter((k) => d.runs[k]);
      if (played.length) body.append(h('h3', null, 'ランダム連戦'), ...played.map((k) => h('div', { class: 'nums' }, n(`${k}局`, `${d.runs[k].played}回`), n(d.runs[k].best, '最高の勝ち数'), n(d.runs[k].full, '全勝'))));
      for (const id of friendsOf().filter((x) => met(app, x))) {
        const l = d.lift[id] ?? { win: 0, loss: 0, rally: 0, perfect: 0 };
        body.append(
          h('h3', null, `${FRIENDS[id].name}とのリフティング`),
          h('div', { class: 'nums' }, n(l.win, '勝ち'), n(l.loss, '負け'), n(l.rally, '最長ラリー')),
          h('p', null, `PERFECT: ${l.perfect}回${l.ex ? `　本気との勝負: ${l.ex.win}勝${l.ex.loss}敗` : ''}`),
        );
      }
      const finds = d.visited.flatMap((c) => findsOf(c));
      body.append(
        h('h3', null, ROUTE.length < 2 ? 'ローマの街' : '旅のあいだ'),
        h('div', { class: 'nums' }, n(d.goals, 'ゴール'), n(`${finds.filter((f) => d.found[f.id]).length}/${finds.length}`, '見つけた物'), n(hr ? `${hr}:${String(mi).padStart(2, '0')}` : `${mi}分`, '遊んだ時間')),
      );
    } else if (t === 'radio') {
      const heard = (c: string): boolean => !!d.trips[c]?.flags.radio, stops = CITIES.slice(1);
      body.append(note('どの街でも、だれかの赤いラジオが、夏の声を流しています。聞こえた所だけ、書きとめてあります。'));
      for (const c of stops) {
        const r = CITY.get(c.id)?.radio, been = d.visited.includes(c.id), on = heard(c.id);
        if (!r) continue;
        // 会話の窓のための改行を外して、頁の幅で流す
        const flat = (s: string) => phrase(s.replace(/([！？])\n/g, '$1 ').replace(/\n/g, ''));
        body.append(
          h('div', { class: `find heard ${on ? '' : 'off'}`, data: { radio: c.id } }, h('div', { class: 'pic' }, on ? h('img', { src: faceUrl('radio', 'smile'), alt: '' }) : icon('radio')), h('div', null, h('b', null, been ? c.name : '？？？'),
            on ? [...r.voice.map(([v]) => h('p', null, flat(v))), h('p', { class: 'mine' }, flat(`フランク「${r.frank.text}」`))] : h('p', null, been ? `ザー……。手がかり: ${r.hint}` : 'まだ行っていない街'))),
        );
      }
      // 旅を終えた朝の、さいごの1枚
      if (d.flags.home) body.append(h('div', { class: 'find heard', data: { radio: 'dawn' } }, h('div', { class: 'pic' }, h('img', { src: faceUrl('radio', 'smile'), alt: '' })), h('div', null, h('b', null, 'つぎの朝、庭で'), h('p', null, phrase(DAWN_VOICE.replace(/\n/g, ''))), h('p', { class: 'mine' }, phrase(`フランク「${DAWN_FRANK.replace(/\n/g, '')}」`)))));
      if (stops.every((c) => heard(c.id))) body.append(note('七つの街の声が、そろいました。上からつなげて読むと、ひとつの夏になります。', { marginTop: '14px' }));
    } else {
      const towns = [d.city, ...d.visited.filter((c) => c !== d.city)];
      for (const c of towns) if (towns.length > 1) body.append(h('h3', null, cityName(c)), ...findsOf(c).map(row));
      else body.append(...findsOf(c).map(row));
    }
  };
  const row = (f: Find): HTMLElement => {
    const on = !!d.found[f.id];
    return h('div', { class: `find ${on ? '' : 'off'}` }, h('div', { class: 'pic' }, icon(on ? FIND_ICON[f.kind] : 'search')), h('div', null, h('b', null, on ? f.name : '？？？'), h('p', null, on ? f.text : `手がかり: ${f.hint}`)));
  };
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, (Object.keys(names) as (keyof typeof names)[]).filter((k) => k !== 'radio' || radios).map((k) => h('button', { type: 'button', role: 'tab', data: { t: k }, on: { click: () => { uiSound('page_turn'); show(k); } } }, names[k])));
  sh.head.after(tabs);
  sh.foot.remove();
  show(tab);
}

/** なかまの頁。友だちの大きな顔と、勝ち星の席 */
function palsPage(app: App): HTMLElement[] {
  const d = app.save.data, cats = foesOf().filter((id) => isCat(id) && met(app, id)), tiers = seatsOf(d, 'daniele').length > 2;
  const seat = (id: string, s: Seat, name: string) => {
    const on = litOf(d, id).includes(s);
    return h('span', { class: on ? 'on' : '', role: 'img', 'aria-label': `${name}、${on ? '勝った' : 'まだ'}` }, star(on), name);
  };
  const pal = (id: string) => h('div', { class: `pal ${complete(d, id) ? 'all' : ''}`, data: { id } }, h('img', { src: faceUrl(id, complete(d, id) ? 'win' : 'smile'), alt: '' }),
    h('div', null, h('b', null, FRIENDS[id].name), ([['旅', 'match', 'lift'], ['本気', 'match-ex', 'lift-ex']] as [string, Seat, Seat][]).slice(0, tiers ? 2 : 1).map(([name, a, b]) => h('p', null, tiers ? h('em', null, name) : null, seat(id, a, '対局'), seat(id, b, 'リフティング')))));
  const shade = () => h('div', { class: 'pal off' }, icon('paw'), h('div', null, h('b', null, '？？？'), h('small', null, '旅のどこかで、会える')));
  return [
    note('勝つと、星がひとつ灯ります。'),
    ...friendsOf().map((id) => (met(app, id) ? pal(id) : shade())),
    ...(cats.length ? [h('h3', null, '街のねこ'), h('div', { class: 'cast still' }, cats.map((id) => h('div', { data: { id } }, h('img', { src: faceUrl(id, 'smile'), alt: '' }), nameOf(id), starsFor(d, id))))] : []),
  ];
}

/** 城の上の一局で鳴った音。まだの友だちは影のままで、つぎの目あてになる */
function notesOf(mask: number): HTMLElement {
  const on = heard(mask);
  return h('div', { class: 'notes', id: 'notes' }, h('b', null, `この一局で鳴った音 ${on.length}/${MEMORIES.length}`),
    h('div', null, MEMORIES.map((m, i) => h('span', { class: on.includes(m) ? 'on' : '', data: { who: m }, style: { '--c': PIECES[i][1] } }, h('img', { src: faceUrl(m, 'smile'), alt: `${NAMES[m]}${on.includes(m) ? '' : '（まだ）'}` })))),
    h('p', null, '旅の友だちの、とくいな手を使うと、音がひとつ鳴ります。'));
}

// ---------------------------------------------------------------- 相手えらび

/** 旅で会う相手を、街の順に */
const foesOf = (city?: string): OpponentId[] => Object.values(FOES).filter((f) => !city || (f.city ?? 'roma') === city).map((f) => f.id);
/** リフティングで遊べる相手。兄と、街の友だち */
const friendsOf = (): OpponentId[] => [...new Set(ROUTE.map((c) => CITY.get(c)?.friend ?? 'daniele'))];
const nameOf = (id: OpponentId): string => FRIENDS[id]?.name ?? FOES[id].name;
const pawsOf = (app: App, city: string): string => {
  const t = CITY.get(city)?.tasks, got = app.save.data.trips[city]?.done;
  return t && got ? `・金の足あと ${t.filter((x) => got[x.id]).length}/${t.length}` : '';
};
/** 盤の相手に選べるか。街の友だちは、詰めチェスとねこの一局をすませて、物語の一局が始められるようになってから */
const playable = (app: App, id: OpponentId): boolean => {
  const c = CITY.get(FOES[id].city ?? 'roma'), t = c?.friend === id ? c.tasks.find((x) => x.kind === 'match') : undefined, done = app.save.data.trips[c?.id ?? '']?.done;
  return !t || !!done?.[t.id] || (t.needs ?? []).every((n) => !!done?.[n]);
};
/** もう会ったか。ねこは、街で話しかけると名前がわかる */
const met = (app: App, id: OpponentId): boolean => id === 'daniele' || !!app.save.data.flags[id];

/** 相手の顔ならべ。まだ会っていない相手は、影だけ。open なら、全員の顔を出す。shut の相手は、顔は見えても選べない */
function cast(app: App, all: readonly OpponentId[], now: OpponentId, pick: (id: OpponentId) => void, of: 'match' | 'lift', open = false, shut: readonly OpponentId[] = []): HTMLElement {
  const shade = (id: string, where: string) => h('button', { type: 'button', disabled: true, 'aria-label': `${where}でまだ会っていない相手` }, h('span', { class: 'shade', style: { '--m': `url("${new URL(`./assets/portraits/${id}_shade.webp`, document.baseURI).href}")` } }), '？？？');
  const mine = all.map((id) => {
    if (!open && !met(app, id)) return shade(modelOf(id), cityName(FOES[id].city ?? 'roma'));
    if (shut.includes(id)) return h('button', { type: 'button', class: 'shut', disabled: true, 'aria-label': `${nameOf(id)}（まだ指せない）`, data: { id } }, h('img', { src: faceUrl(id, 'smile'), alt: '' }), nameOf(id));
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(id === now), data: { id }, on: { click: () => {
      if (b.getAttribute('aria-checked') === 'true') return;
      uiSound('ui_toggle');
      mine.forEach((x) => x.hasAttribute('aria-checked') && x.setAttribute('aria-checked', String(x === b)));
      pick(id);
    } } }, h('img', { src: faceUrl(id, 'smile'), alt: '' }), nameOf(id), starsFor(app.save.data, id, of));
    return b;
  });
  return h('div', { class: 'cast', role: 'radiogroup', 'aria-label': '相手' }, mine, open ? [] : CITIES.filter((c) => c.id !== 'roma' && !CITY.has(c.id)).map((c) => shade(c.shade, c.name)));
}

/** 鍵のかかった「本気」。どうすれば開くかは、わざと書かない。押してみた人にだけ、相手がひとこと */
function notYet(foe: OpponentId, id: string): [HTMLElement, () => void] {
  const how = note(`${foe === 'daniele' ? '兄' : nameOf(foe)}「……まだ、その時じゃないな」`, { marginTop: '10px' });
  how.id = id;
  how.setAttribute('role', 'status');
  how.hidden = true;
  return [how, () => {
    how.hidden = false;
    how.classList.remove('nudge');
    void how.offsetWidth;
    how.classList.add('nudge');
  }];
}

const LEVELS: [Level, string][] = [['easy', LEVEL_NAMES.easy], ['normal', LEVEL_NAMES.normal]];

/** ランダム連戦の、くじの箱。会ったことがあって、盤の相手に選べる子みんな。ex なら、「本気」を選べる子だけ */
export function entriesOf(app: App, ex = false): Entry[] {
  const d = app.save.data;
  return foesOf().filter((id) => met(app, id) && playable(app, id)).map((id) => {
    const top = earnestOpen(d, id) && !isCat(id) ? temperOf(id, true).power : 0;
    return { id, cat: isCat(id), power: ex ? top : temperOf(id).power, ex: ex ? 0 : top };
  }).filter((e) => e.power);
}

export type PlayTab = 'foe' | 'run' | 'puzzle';
export interface PlayOpts {
  start(o: MatchOptions, foe: OpponentId): void;
  /** 詰めチェス。無ければ、相手えらびだけ */
  solve?(p: ClassPick): void;
  /** ランダム連戦。n が null なら、とちゅうの連戦の続き */
  series?(n: RunLength | null, o: MatchOptions, side: Run['side']): void;
  tab?: PlayTab;
  who?: OpponentId;
}
/** 対局。相手をえらぶか、くじで連戦するか、街で解いた詰めチェスをもう一度 */
export function openFree(app: App, { start, solve, series, tab = 'foe', who = 'daniele' }: PlayOpts): void {
  const d = app.save.data, p: MatchOptions = { ...d.prefs.match };
  const sh = sheet(app, '対局', { full: true }), foes = h('div'), lots = h('div', { class: 'lots' }), rules = h('div'), shelf = h('div', { class: 'class-list' }), power = h('div'), about = h('div');
  const alone = note('城の上の一局です。先生モードも、ヒントも、待ったもありません。', { marginTop: '12px' });
  const shut = foesOf().filter((id) => met(app, id) && !playable(app, id));
  let side: Color | 'r' = p.side, foe = who, rounds: RunLength = 3, chain: Level = p.level === 'normal' ? 'normal' : 'easy';
  const clock = `${p.base}+${p.inc}`, enough = (n: number): boolean => entriesOf(app, chain === 'ex').length >= n;
  const go = button('対局をはじめる', {
    class: 'orange',
    icon: 'pawn',
    onTap: () => {
      p.side = side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : side;
      d.prefs.match = { ...p };
      app.save.save();
      sh.close();
      if (tab === 'run') series!(rounds, { ...p, level: chain, handicap: 'none' }, side);
      else start(p, foe);
    },
  });
  const helps = [
    switchRow('先生モード', p.teacher, (v) => (p.teacher = v), '危ない手のとき、一度だけ待ってくれます'),
    switchRow('ヒント', p.hints, (v) => (p.hints = v)),
    switchRow('待った', p.undo, (v) => (p.undo = v)),
  ];
  const show = () => {
    foes.hidden = tab !== 'foe';
    lots.hidden = tab !== 'run';
    shelf.hidden = tab !== 'puzzle';
    rules.hidden = tab === 'puzzle' || (tab === 'run' && !enough(RUNS[0]));
    sh.foot.hidden = rules.hidden;
    go.lastChild!.textContent = tab === 'run' ? `${rounds}局の連戦をはじめる` : '対局をはじめる';
    // 本気の兄との一局では、だれも助けてくれない
    alone.hidden = tab !== 'foe' || foe !== 'daniele' || p.level !== 'ex';
    for (const x of helps) x.hidden = !alone.hidden;
  };
  if (solve) {
    const turn = (v: PlayTab) => {
      tab = v;
      sh.body.scrollTop = 0;
      show();
    };
    sh.body.append(segRow<PlayTab>('対局の種類', [['foe', '相手をえらぶ'], ...(series ? [['run', 'ランダム連戦'] as [PlayTab, string]] : []), ['puzzle', '詰めチェス']], tab, turn));
    sh.body.firstElementChild!.classList.add('tabs');
    fillShelf(app, shelf, (pick) => (sh.close(), solve(pick)));
  }
  sh.body.append(foes, lots, rules, shelf);
  /** 強さは、相手しだい。「本気」は、二周目にだけ並ぶ */
  const levels = () => {
    const open = earnestOpen(d, foe), [how, nudge] = notYet(foe, 'match-how'), tell = () => {
      about.replaceChildren(gaugeOf(d, foe, p.level === 'ex', temperOf));
      show();
    };
    if (p.level === 'ex' && !open) p.level = 'normal';
    power.replaceChildren(segRow<Level>('強さ', [...LEVELS, ...(secondLap(d) && FRIENDS[foe] ? [['ex', LEVEL_NAMES.ex, !open] as [Level, string, boolean]] : [])], p.level, (v) => ((p.level = v), tell()), undefined, nudge), how);
    tell();
  };
  levels();
  foes.append(
    cast(app, foesOf(), foe, (id) => ((foe = id), levels()), 'match', false, shut),
    shut.length ? note(`${shut.map(nameOf).join('・')}とは、その街の詰めチェスとねこの一局がすむと指せます。`, { marginTop: '8px' }) : '',
    about,
    power,
    segRow('相手のハンデ', [['none', 'なし'], ['rook', 'ルーク落ち'], ['queen', 'クイーン落ち']], p.handicap, (v) => (p.handicap = v)),
  );
  if (series) {
    const size = h('div'), run = d.run;
    const sizes = () => {
      const few = note('いっしょに指せる相手が、まだ足りません。旅で会うと、ふえていきます。', { marginTop: '10px' });
      if (!enough(rounds)) rounds = RUNS[0];
      few.id = 'run-few';
      few.hidden = enough(RUNS[0]);
      size.replaceChildren(segRow<RunLength>('局数', RUNS.map((n) => [n, `${n}局`, !enough(n)]), rounds, (v) => ((rounds = v), show()), undefined, () => (few.hidden = false)), few);
      show();
    };
    const records = RUNS.filter((n) => d.runs[n]).map((n) => `${n}局: 最高${d.runs[n].best}勝${d.runs[n].full ? `（全勝${d.runs[n].full}回）` : ''}`);
    lots.append(
      ...(run ? [h('section', { class: 'gauge going', id: 'run-going' }, h('div', { class: 'gg-top' }, h('b', null, 'とちゅうの連戦')), roundsOf(run), button('続きを指す', { class: 'paper', icon: 'next', onTap: () => (sh.close(), series(null, run.options, run.side)) }))] : []),
      h('div', { class: 'lot-box', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('span', { style: { '--i': String(i) } }, '？'))),
      h('p', { class: 'lead' }, phrase('だれが出てくるかは、盤の前にすわってのお楽しみ。負けても、さいごまで指せます。')),
      records.length ? h('p', { class: 'best', id: 'run-best' }, records.join('　')) : '',
      size,
      segRow<Level>('強さ', [...LEVELS, ...(entriesOf(app, true).length >= RUNS[0] ? [['ex', LEVEL_NAMES.ex] as [Level, string]] : [])], chain, (v) => ((chain = v), sizes())),
    );
    sizes();
  }
  rules.append(
    segRow<string>('先手・後手', [['w', '先手（白）'], ['b', '後手（黒）'], ['r', 'おまかせ']], side, (v) => (side = v as Color | 'r')),
    segRow('持ち時間', [['0+0', 'なし'], ['900+5', '15分'], ['300+3', '5分'], ['180+2', '3分']], clock, (v) => ([p.base, p.inc] = v.split('+').map(Number)), '1手指すごとに、少しずつ増えます'),
    ...helps,
    alone,
  );
  sh.foot.append(go);
  show();
}

/** who は、選べる相手。one はその場の相手だけ、met は会ったことのある相手、all は8匹ぜんぶ（確認用の「場面をえらぶ」から） */
export function openLift(app: App, foe: OpponentId, start: (level: LiftLevel, foe: OpponentId) => void, who: 'one' | 'met' | 'all' = 'one', cup?: () => void): void {
  const d = app.save.data, open = !!d.lift[foe]?.ex;
  const sh = sheet(app, 'リフティング対決');
  // はじめから遊び直すと、選んだ強さは残っても、本気は閉じている
  if (!open) d.prefs.lift = 'normal';
  const [how, nudge] = notYet(foe, 'lift-how');
  sh.body.append(
    cup ? cupDoor(d, () => (sh.close(), cup())) : '',
    cast(app, who === 'all' ? Object.keys(FRIENDS) : who === 'met' ? friendsOf() : [foe], foe, (id) => (sh.close(), openLift(app, id, start, who, cup)), 'lift', who === 'all'),
    segRow<LiftLevel>('強さ', [['normal', 'ふつう'], ['ex', '本気', !open]], d.prefs.lift, (v) => (d.prefs.lift = v), open ? '本気では、タイミングを知らせる「縮む輪」が出ません' : undefined, nudge),
    open ? '' : how,
    note(`落とした側の相手に1点。先に${TARGET}点で勝ち。画面のどこを押しても蹴れます。`, { marginTop: '12px' }),
    note('ラリーが続くほど、落ちる場所がゆれます。早めに蹴ると奥へ、遅めに蹴ると手前へ。相手のいない側をねらって、走らせるのがコツです。', { marginTop: '8px' }),
  );
  sh.foot.append(
    button('はじめる', {
      class: 'orange',
      icon: 'ball',
      onTap: () => {
        app.save.save();
        sh.close();
        start(d.prefs.lift, foe);
      },
    }),
  );
}

// ---------------------------------------------------------------- チェス教室

/** 選んだ練習と、そのまま続けて解ける残り */
export interface ClassPick {
  lessons: LessonDef[];
  from: number;
}
const lessonRow = (x: LessonDef, mark: Node | string | number, onTap: () => void, done = false): HTMLElement =>
  h('button', { class: 'lesson', type: 'button', data: { id: x.id }, on: { click: () => { uiSound('ui_tap'); onTap(); } } },
    h('span', { class: `mk ${done ? 'ok' : ''}` }, mark), h('span', null, h('b', null, x.name), h('small', null, x.about)));

/** 詰めチェスの棚。街で解いた問題だけが、街ごとに並んでいく */
function fillShelf(app: App, list: HTMLElement, solve: (p: ClassPick) => void): void {
  const { lessons, visited } = app.save.data, all = PUZZLE_TOWNS.flatMap((t) => puzzlesOf(t.id)), got = all.filter((p) => lessons[p.id]).length;
  list.replaceChildren(
    note(got ? '街で解いた問題が、ここにたまっていきます。何度でも解けます。' : 'まだ、ありません。街かどの盤で解いた問題が、ここにたまっていきます。'),
    h('p', { class: 'shelf-count' }, h('b', null, got), ` / ${all.length}問`),
    ...PUZZLE_TOWNS.flatMap((t) => {
      const l = puzzlesOf(t.id), open = l.filter((p) => lessons[p.id]).map(puzzleLesson);
      if (!open.length && !visited.includes(t.id)) return [];
      const rows = l.map((p) => {
        const i = open.findIndex((x) => x.id === p.id);
        return i < 0 ? h('div', { class: 'lesson off' }, h('span', { class: 'mk' }, icon('lock')), h('span', null, h('b', null, '？？？'), h('small', null, '街のどこかに、盤がある'))) : lessonRow(open[i], icon('check'), () => solve({ lessons: open, from: i }), true);
      });
      return [h('h3', null, CITIES.find((c) => c.id === t.id)!.name, h('small', null, t.about)), ...rows];
    }),
  );
}

export function openClass(app: App, start: (p: ClassPick) => void): void {
  const sh = sheet(app, 'チェス教室', { full: true }), done = app.save.data.lessons;
  sh.foot.remove();
  const group = (title: string, l: LessonDef[]) => [h('h3', null, title), ...l.map((x) => lessonRow(x, icon(done[x.id] ? 'check' : 'play'), () => (sh.close(), start({ lessons: [x], from: 0 })), !!done[x.id]))];
  sh.body.append(h('div', { class: 'class-list' }, group('はじめての一歩', LESSONS.filter((l) => l.group === 'basic')), group('特別な手と、引き分け', LESSONS.filter((l) => l.group === 'special'))), note('詰めチェスは、街かどの盤で解くと「対局」にたまっていきます。', { marginTop: '14px' }));
}
