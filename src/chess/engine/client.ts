// 画面側から使うAIの窓口。重い読みは Worker で行い、操作や演出を止めない。
// 依頼は1つずつ順番に渡す。取り消しは Worker ごと止めて作り直す（読みは途中で割り込めないため）。

import type {
  Color,
  Effort,
  GameRef,
  MoveJudge,
  Suggestion,
  ThinkRequest,
  ThinkResult,
  Threat,
  TryResult,
  TurningPoint,
} from '../types';
import type { EngineRequest, EngineResponse, Method, RequestOf, ResultOf } from './protocol';

interface Job {
  request: EngineRequest;
  resolve: (value: never) => void;
  reject: (error: Error) => void;
  onProgress?: (done: number, total: number) => void;
  /** 返事を待った時間(ミリ秒)の上限 */
  patienceMs: number;
}

/** 見張りの間隔。タブが裏に回って止まっていた時間は待ち時間に数えない */
const WATCH_MS = 1000;
/** 端末が遅いとき・起動直後のための余裕 */
const GRACE_MS = 15000;

const defaultWorker = (): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

function abortError(message: string): Error {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

export class EngineClient {
  private readonly createWorker: () => Worker;
  private worker: Worker | null = null;
  private readonly queue: Job[] = [];
  private current: Job | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;
  private waited = 0;
  private nextId = 1;
  private disposed = false;

  constructor(createWorker: () => Worker = defaultWorker) {
    this.createWorker = createWorker;
  }

  /** もうすぐ使う。先に起こして、読みこみを済ませておく。弱い電波では、それだけで10秒近くかかることがある */
  warm(): void {
    if (this.disposed || this.worker) return;
    try {
      this.worker = this.spawn();
    } catch {
      /* 作れない端末かどうかは、依頼のときに分かる */
    }
  }

  think(req: ThinkRequest): Promise<ThinkResult> {
    return this.ask('think', req, req.profile.strength.timeMs);
  }

  /** 手番側が何もしなければ相手が何をしてくるか。重い順 */
  threats(req: GameRef & Partial<Effort> & { max?: number }): Promise<Threat[]> {
    return this.ask('threats', req, req.timeMs);
  }

  suggest(req: GameRef & Partial<Effort> & { count?: number }): Promise<Suggestion[]> {
    return this.ask('suggest', req, req.timeMs);
  }

  /** moves の最後の手を採点する */
  judge(req: GameRef & Partial<Effort>): Promise<MoveJudge> {
    return this.ask('judge', req, req.timeMs);
  }

  /** 白から見た形勢 */
  evaluate(req: GameRef & Partial<Effort>): Promise<{ scoreCp: number; mateIn?: number }> {
    return this.ask('evaluate', req, req.timeMs);
  }

  /** 対局の分岐点。手順の早い順 */
  review(
    req: GameRef & Partial<Effort> & { playerColor: Color; max?: number },
    onProgress?: (done: number, total: number) => void,
  ): Promise<TurningPoint[]> {
    return this.ask('review', req, req.timeMs ?? 10_000, onProgress);
  }

  tryMove(req: { fen: string; uci: string; best?: string; playedUci?: string } & Partial<Effort>): Promise<TryResult> {
    return this.ask('tryMove', req, req.timeMs);
  }

  /** 待っている依頼をすべて取り消す。次の依頼で新しい Worker が立ち上がる */
  cancel(): void {
    if (this.current === null && this.queue.length === 0) return;
    this.failAll(abortError('思考を取り消しました'));
  }

  dispose(): void {
    this.disposed = true;
    this.failAll(abortError('エンジンを終了しました'));
  }

  private ask<M extends Method>(
    method: M, payload: RequestOf<M>, timeMs = 1800, onProgress?: Job['onProgress'],
  ): Promise<ResultOf<M>> {
    return new Promise<ResultOf<M>>((resolve, reject) => {
      if (this.disposed) {
        reject(abortError('エンジンは終了しています'));
        return;
      }
      this.queue.push({
        request: { id: this.nextId++, method, payload },
        resolve: resolve as (value: never) => void,
        reject,
        onProgress,
        patienceMs: timeMs * 4 + GRACE_MS,
      });
      this.pump();
    });
  }

  private pump(): void {
    if (this.current !== null) return;
    const job = this.queue.shift();
    if (!job) return;
    this.current = job;
    this.waited = 0;
    try {
      this.worker ??= this.spawn();
      this.worker.postMessage(job.request);
      this.startWatch();
    } catch (error) {
      this.crash(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private spawn(): Worker {
    const worker = this.createWorker();
    // 古い Worker から遅れて届いた知らせで、新しい Worker の依頼を壊さないよう確かめる
    worker.onmessage = (event: MessageEvent<EngineResponse>) => {
      if (worker === this.worker) this.receive(event.data);
    };
    const died = (event: Event): void => {
      if (worker !== this.worker) return;
      const detail = (event as ErrorEvent).message;
      this.crash(new Error(`AIの Worker が止まりました${detail ? `: ${detail}` : ''}`));
    };
    worker.onerror = died;
    worker.onmessageerror = died;
    return worker;
  }

  private receive(message: EngineResponse): void {
    const job = this.current;
    if (job === null || job.request.id !== message.id) return;
    this.waited = 0;
    if (message.kind === 'progress') {
      job.onProgress?.(message.done, message.total);
      return;
    }
    this.current = null;
    this.stopWatch();
    if (message.kind === 'result') job.resolve(message.value as never);
    else job.reject(new Error(message.message));
    this.pump();
  }

  /** いまの依頼だけを失敗にして Worker を作り直す。後ろで待っている依頼は新しい Worker で続ける */
  private crash(error: Error): void {
    const job = this.current;
    this.stopWorker();
    job?.reject(error);
    this.pump();
  }

  private failAll(error: Error): void {
    const jobs = this.current ? [this.current, ...this.queue] : [...this.queue];
    this.queue.length = 0;
    this.stopWorker();
    for (const job of jobs) job.reject(error);
  }

  private stopWorker(): void {
    this.current = null;
    this.stopWatch();
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
  }

  private startWatch(): void {
    this.stopWatch();
    this.watch = setInterval(() => {
      this.waited += WATCH_MS;
      if (this.current && this.waited > this.current.patienceMs) {
        this.crash(new Error('AIの Worker から返事がありません'));
      }
    }, WATCH_MS);
  }

  private stopWatch(): void {
    if (this.watch !== null) clearInterval(this.watch);
    this.watch = null;
  }
}
