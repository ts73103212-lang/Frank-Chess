// エンジンの窓口。同期の関数だけでできているので、Worker の中でも Node のテストでもそのまま動く。

import { Game, START_FEN } from '../rules';
import type {
  Color,
  GameRef,
  MoveJudge,
  Suggestion,
  ThinkRequest,
  ThinkResult,
  Threat,
  TryResult,
  TurningPoint,
} from '../types';
import { evaluatePosition, findThreats, judgeLastMove, reviewGame, suggestMoves, tryAgain } from './analysis';
import { loadLine } from './board';
import { prepareBook } from './book';
import { prepareKpk } from './kpk';
import { decide } from './personality';
import { resetTable } from './search';

export interface Engine {
  think(req: ThinkRequest): ThinkResult;
  threats(req: GameRef & { timeMs?: number; max?: number }): Threat[];
  suggest(req: GameRef & { timeMs?: number; count?: number }): Suggestion[];
  judge(req: GameRef & { timeMs?: number }): MoveJudge;
  evaluate(req: GameRef & { timeMs?: number }): { scoreCp: number; mateIn?: number };
  review(
    req: GameRef & { playerColor: Color; max?: number; timeMs?: number },
    onProgress?: (done: number, total: number) => void,
  ): TurningPoint[];
  tryMove(req: { fen: string; uci: string; best?: string; playedUci?: string; timeMs?: number }): TryResult;
}

/** 使う読みの量に見合った置換表の大きさ(MB)。弱い相手に大きな表は要らない */
function tableFor(nodes: number | undefined, timeMs: number): number {
  if (nodes !== undefined) return nodes <= 30000 ? 1 : nodes <= 300000 ? 8 : 16;
  return timeMs >= 2000 ? 32 : 16;
}

/** 定跡の索引や終盤の表など、最初の1手を遅くする準備を先に済ませる */
export function warmUp(): void {
  prepareKpk();
  prepareBook('simple');
  prepareBook('full');
}

/**
 * 盤と置換表はモジュールに1つしかない。複数作っても中身は共有されるが、
 * 呼び出しごとに局面を読み込み直すので、順番に使うかぎり混ざらない。
 */
export function createEngine(): Engine {
  warmUp();
  let checkedFen = '';
  /** 前回の思考の続きなら、読みの記憶を引き継げる */
  let previous: { fen: string; moves: string[]; id: string } | null = null;

  /** 高速盤はFENの正しさを確かめないので、入口で一度だけ調べる */
  const guard = (fen: string | undefined): void => {
    if (fen === undefined || fen === checkedFen) return;
    void new Game(fen);
    checkedFen = fen;
  };

  return {
    think(req) {
      const start = performance.now();
      guard(req.startFen);
      const fen = req.startFen ?? START_FEN;
      const { strength, id } = req.profile;
      const continues =
        strength.nodes === undefined && previous !== null && previous.id === id && previous.fen === fen &&
        previous.moves.length <= req.moves.length && previous.moves.every((m, i) => m === req.moves[i]);
      // 局面数で強さを決める設定では、同じ局面・同じ種なら同じ手になるよう、毎回まっさらから読む
      if (!continues) resetTable(tableFor(strength.nodes, strength.timeMs));
      loadLine(fen, req.moves);
      const result = decide({ profile: req.profile, seed: req.seed, start, keepMemory: continues });
      previous = strength.nodes === undefined ? { fen, moves: req.moves.slice(), id } : null;
      return result;
    },
    threats(req) {
      guard(req.startFen);
      return findThreats(req);
    },
    suggest(req) {
      guard(req.startFen);
      return suggestMoves(req);
    },
    judge(req) {
      guard(req.startFen);
      return judgeLastMove(req);
    },
    evaluate(req) {
      guard(req.startFen);
      return evaluatePosition(req);
    },
    review(req, onProgress) {
      guard(req.startFen);
      previous = null;
      return reviewGame(req, onProgress);
    },
    tryMove(req) {
      guard(req.fen);
      return tryAgain(req);
    },
  };
}
