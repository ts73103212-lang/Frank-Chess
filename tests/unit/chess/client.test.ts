import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineClient } from '../../../src/chess/engine/client';
import { createEngine } from '../../../src/chess/engine/engine';
import type { EngineRequest, EngineResponse } from '../../../src/chess/engine/protocol';
import { profileFor } from '../../../src/chess/profiles';

/** 返事の仕方を外から決められる、にせの Worker */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: EngineResponse }) => void) | null = null;
  onerror: ((e: { message?: string }) => void) | null = null;
  onmessageerror: ((e: { message?: string }) => void) | null = null;
  inbox: EngineRequest[] = [];
  terminated = false;

  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(message: EngineRequest): void {
    if (this.terminated) throw new Error('終了した Worker に送っている');
    this.inbox.push(structuredClone(message));
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(value: unknown, id = this.inbox[this.inbox.length - 1].id): void {
    this.onmessage?.({ data: { id, kind: 'result', value } });
  }
  progress(done: number, total: number): void {
    this.onmessage?.({ data: { id: this.inbox[this.inbox.length - 1].id, kind: 'progress', done, total } });
  }
  fail(message: string): void {
    this.onmessage?.({ data: { id: this.inbox[this.inbox.length - 1].id, kind: 'error', message } });
  }
}

const newClient = (): EngineClient => new EngineClient(() => new FakeWorker() as unknown as Worker);
const last = (): FakeWorker => FakeWorker.all[FakeWorker.all.length - 1];
const ref = { moves: ['e2e4'] };

beforeEach(() => {
  FakeWorker.all = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('EngineClient', () => {
  it('最初の依頼まで Worker を作らない', () => {
    newClient();
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('依頼を1つずつ順番に渡し、番号で答えを返す', async () => {
    const client = newClient();
    const first = client.evaluate(ref);
    const second = client.threats(ref);
    const worker = last();
    expect(FakeWorker.all).toHaveLength(1);
    expect(worker.inbox).toHaveLength(1);
    expect(worker.inbox[0]).toMatchObject({ method: 'evaluate', payload: ref });
    worker.answer({ scoreCp: 12 });
    await expect(first).resolves.toEqual({ scoreCp: 12 });
    expect(worker.inbox).toHaveLength(2);
    expect(worker.inbox[1].method).toBe('threats');
    worker.answer([]);
    await expect(second).resolves.toEqual([]);
  });

  it('warm は、依頼の前に Worker を1つだけ起こしておき、次の依頼で使う', async () => {
    const client = newClient();
    client.warm();
    client.warm();
    expect(FakeWorker.all).toHaveLength(1);
    expect(last().inbox).toHaveLength(0);
    client.cancel(); // 依頼が無いときの取り消しでは、捨てない
    const p = client.evaluate(ref);
    expect(FakeWorker.all).toHaveLength(1);
    last().answer({ scoreCp: 3 });
    await expect(p).resolves.toEqual({ scoreCp: 3 });
  });

  it('warm で起こした Worker が読みこめなくても、次の依頼で作り直す。電波がもどれば、指せる', async () => {
    const client = newClient();
    client.warm();
    last().onerror?.({ message: '読めません' });
    const p = client.evaluate(ref);
    expect(FakeWorker.all).toHaveLength(2);
    last().answer({ scoreCp: 4 });
    await expect(p).resolves.toEqual({ scoreCp: 4 });
  });

  it('知らない番号の返事は無視する', async () => {
    const client = newClient();
    const p = client.evaluate(ref);
    last().answer({ scoreCp: 999 }, 12345);
    last().answer({ scoreCp: 5 });
    await expect(p).resolves.toEqual({ scoreCp: 5 });
  });

  it('エンジンのエラーはその依頼だけを失敗にし、Worker は使い続ける', async () => {
    const client = newClient();
    const bad = client.judge({ moves: [] });
    const good = client.evaluate(ref);
    last().fail('まだ1手も指されていません');
    await expect(bad).rejects.toThrow('まだ1手も指されていません');
    last().answer({ scoreCp: 1 });
    await expect(good).resolves.toEqual({ scoreCp: 1 });
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('cancel は待っている依頼をすべて AbortError で取り消し、次の依頼で新しい Worker を作る', async () => {
    const client = newClient();
    const pending = [client.evaluate(ref), client.threats(ref), client.suggest(ref)];
    const old = last();
    client.cancel();
    expect(old.terminated).toBe(true);
    for (const p of pending) await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    const next = client.evaluate(ref);
    expect(FakeWorker.all).toHaveLength(2);
    // 古い Worker から遅れて届いた返事には惑わされない
    old.onmessage?.({ data: { id: last().inbox[0].id, kind: 'result', value: { scoreCp: -1 } } });
    last().answer({ scoreCp: 7 });
    await expect(next).resolves.toEqual({ scoreCp: 7 });
  });

  it('依頼がないときの cancel は、暖まった Worker を捨てない', async () => {
    const client = newClient();
    const p = client.evaluate(ref);
    last().answer({ scoreCp: 0 });
    await p;
    client.cancel();
    expect(last().terminated).toBe(false);
  });

  it('Worker が落ちたら、その依頼を失敗にして残りは新しい Worker で続ける', async () => {
    const client = newClient();
    const first = client.evaluate(ref);
    const second = client.evaluate(ref);
    const old = last();
    old.onerror?.({ message: 'boom' });
    await expect(first).rejects.toThrow('boom');
    expect(old.terminated).toBe(true);
    expect(FakeWorker.all).toHaveLength(2);
    last().answer({ scoreCp: 3 });
    await expect(second).resolves.toEqual({ scoreCp: 3 });
  });

  it('Worker を作れない・送れないときも、待たせずに失敗を返す', async () => {
    let broken = true;
    const client = new EngineClient(() => {
      if (broken) throw new Error('Worker を作れません');
      return new FakeWorker() as unknown as Worker;
    });
    await expect(client.evaluate(ref)).rejects.toThrow('Worker を作れません');
    broken = false;
    const p = client.evaluate(ref);
    last().answer({ scoreCp: 2 });
    await expect(p).resolves.toEqual({ scoreCp: 2 });
  });

  it('返事が来ないままなら失敗にする。進み具合の知らせが届くあいだは待つ', async () => {
    vi.useFakeTimers();
    const client = newClient();
    const silent = client.evaluate({ ...ref, timeMs: 1000 });
    const verdict = expect(silent).rejects.toThrow('返事がありません');
    await vi.advanceTimersByTimeAsync(25000);
    await verdict;

    const steps: number[] = [];
    const review = client.review({ moves: ['e2e4'], playerColor: 'w', timeMs: 1000 }, (done) => steps.push(done));
    for (let i = 1; i <= 4; i++) {
      await vi.advanceTimersByTimeAsync(15000);
      last().progress(i, 5);
    }
    last().answer([]);
    await expect(review).resolves.toEqual([]);
    expect(steps).toEqual([1, 2, 3, 4]);
  });

  it('dispose のあとは新しい依頼も受け付けない', async () => {
    const client = newClient();
    const p = client.evaluate(ref);
    client.dispose();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await expect(client.evaluate(ref)).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('本物の Worker の入口が、エンジンの答えと例外を番号つきで返す', async () => {
    const sent: EngineResponse[] = [];
    const scope = { postMessage: (m: EngineResponse) => sent.push(m), onmessage: null as null | ((e: unknown) => void) };
    vi.stubGlobal('self', scope);
    await import('../../../src/chess/engine/worker');
    const request = { moves: ['e2e4', 'e7e5'], profile: profileFor('luca'), seed: 3 };
    scope.onmessage!({ data: { id: 1, method: 'think', payload: request } });
    scope.onmessage!({ data: { id: 2, method: 'think', payload: { ...request, moves: ['e2e5'] } } });
    scope.onmessage!({ data: { id: 3, method: 'review', payload: { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], playerColor: 'w', timeMs: 300 } } });
    expect(sent[0]).toMatchObject({ id: 1, kind: 'result', value: { uci: createEngine().think(request).uci } });
    expect(sent[1]).toMatchObject({ id: 2, kind: 'error' });
    expect(sent.some((m) => m.id === 3 && m.kind === 'progress')).toBe(true);
    expect(sent[sent.length - 1]).toMatchObject({ id: 3, kind: 'result' });
    vi.unstubAllGlobals();
  });
});
