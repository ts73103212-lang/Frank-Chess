import { describe, expect, it } from 'vitest';
import { bit, heard, MEMORIES, remember } from '../../src/match/memories';

const E = (o: Record<number, number> = {}) => new Map(Object.entries(o).map(([k, v]) => [+k, v]));
const run = (fen: string | undefined, moves: string, e: Record<number, number> = {}) => remember(fen, moves.split(' '), 'w', E(e));

describe('旅の記憶', () => {
  it('キャスリングは、ファビオ', () => {
    expect(run(undefined, 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6')).toEqual(['fabio']);
  });
  it('昇格は、ジャンルイジ', () => {
    expect(run('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8q h7g6')).toContain('gianluigi');
  });
  it('つづけて王手は、リーノ。1回だけや、間のあいた王手では鳴らない', () => {
    expect(run('6k1/8/8/8/8/8/8/K2R3R w - - 0 1', 'd1d8 g8g7 d8d7 g7g8')).toContain('rino');
    expect(run('6k1/8/8/8/8/8/8/K2R3R w - - 0 1', 'd1d8 g8g7 d8d6 g7f7')).not.toContain('rino');
  });
  it('ナイトの両取りは、アーレ。取られるナイトでは鳴らない', () => {
    expect(run('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7 e8d7')).toEqual(['ale']);
    expect(run('3r3k/8/8/6N1/8/8/8/K7 w - - 0 1', 'g5f7 h8g7')).toEqual(['ale']);
    // 王のとなり、クイーンのとなりでは、取られる
    expect(run('r2k4/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7 d8c7')).toEqual([]);
    expect(run('r3k3/3q4/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7 d7c7')).toEqual([]);
    // ねらうのが、軽い駒だけ
    expect(run('b3k3/8/8/8/1N6/8/8/4K3 w - - 0 1', 'b4a6 e8e7')).toEqual([]);
  });
  it('ピンも、アーレ。前からのピンを引き直しただけなら鳴らない', () => {
    expect(run('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5 e8e7')).toEqual(['ale']);
    expect(run('4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1', 'b5a4 e8e7')).toEqual([]);
    expect(run('4k3/8/p1n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5 a6b5')).toEqual([]);
  });
  it('取り合いで得をしたら、ルカ。形勢が分からなければ鳴らない', () => {
    const fen = '4k3/8/8/3r4/8/8/8/3RK3 w - - 0 1';
    expect(run(fen, 'd1d5 e8e7', { 0: 480, 2: 500 })).toEqual(['luca']);
    expect(run(fen, 'd1d5 e8e7')).toEqual([]);
    // 取り返されて、おあいこ
    expect(run('3rk3/8/8/3r4/8/8/8/3RK3 w - - 0 1', 'd1d5 d8d5', { 0: -500, 2: -500 })).toEqual([]);
  });
  it('静かな手で形勢をよくしたら、アンドレア。ゆれの幅なら鳴らない', () => {
    expect(run(undefined, 'e2e4 e7e5 b1c3 b8c6', { 2: 10, 4: 90 })).toEqual(['andrea']);
    expect(run(undefined, 'e2e4 e7e5 b1c3 b8c6', { 2: 10, 4: 50 })).toEqual([]);
  });
  it('駒をさし出して攻めつづけたら、マルコ。すぐ取り返せる交換では鳴らない', () => {
    const start = 'rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';
    expect(run(start, 'c4f7 e8f7 f3e5 f7g8', { 0: 20, 4: 10 })).not.toContain('marco'); // ポーン2つを取り返した
    expect(run(start, 'c4f7 e8f7 f3g5 f7g8', { 0: 20, 4: 10 })).toContain('marco');
    expect(run(start, 'c4f7 e8f7 f3g5 f7g8', { 0: 20, 4: -200 })).not.toContain('marco');
  });
  it('鳴った音は、数ひとつでおぼえる', () => {
    expect(heard(bit('ale') | bit('luca'))).toEqual(['luca', 'ale']);
    expect(heard(127)).toEqual([...MEMORIES]);
  });
});
