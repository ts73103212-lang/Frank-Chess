// キング+ポーン1つ 対 キング の勝敗表。
// 「あと1手が足りる・足りない」は点数の目安では必ず間違えるので、全局面を先に数え上げておく。
// 白がポーン側、ポーンは a〜d 列に折り返す。64*64*24*2 = 約20万局面。

const UNKNOWN = 0;
const WIN = 1;
const DRAW = 2; // ありえない局面もここに入れる

let tableCache: Uint8Array | null = null;

const at = (sk: number, wk: number, pawn: number, strongToMove: number): number =>
  ((((((pawn >> 3) - 1) * 4 + (pawn & 7)) * 64 + sk) * 64 + wk) << 1) | strongToMove;

const distance = (a: number, b: number): number =>
  Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));

function kingSteps(): number[][] {
  return Array.from({ length: 64 }, (_, a) =>
    Array.from({ length: 64 }, (_, b) => b).filter((b) => b !== a && distance(a, b) === 1),
  );
}

function build(): Uint8Array {
  const steps = kingSteps();
  const near = new Uint8Array(4096);
  for (let a = 0; a < 64; a++) for (let b = 0; b < 64; b++) near[a * 64 + b] = distance(a, b) <= 1 ? 1 : 0;
  const result = new Uint8Array(64 * 64 * 24 * 2);

  // 昇格に近いポーンから決めていくと、押す手の先はいつも計算済みになる
  for (let rank = 6; rank >= 1; rank--) {
    for (let file = 0; file < 4; file++) {
      const pawn = rank * 8 + file;
      const push = pawn + 8;
      const hitL = file > 0 ? pawn + 7 : -1;
      const hitR = pawn + 9;
      const open: number[] = []; // 双方のキングの位置が有効な組
      for (let sk = 0; sk < 64; sk++) {
        for (let wk = 0; wk < 64; wk++) {
          const i = at(sk, wk, pawn, 0);
          if (sk === pawn || wk === pawn || near[sk * 64 + wk]) {
            result[i] = DRAW;
            result[i | 1] = DRAW;
            continue;
          }
          // ポーンに王手されているのに白番、という局面はない
          if (wk === hitL || wk === hitR) result[i | 1] = DRAW;
          else if (canPushWin(result, sk, wk, pawn, push, near)) result[i | 1] = WIN;
          if (near[wk * 64 + pawn] && !near[sk * 64 + pawn]) result[i] = DRAW; // ただで取れる
          open.push((sk << 6) | wk);
        }
      }
      settle(result, open, pawn, hitL, hitR, near, steps);
    }
  }
  return result;
}

/** ポーンを進めるだけで勝ちになるか */
function canPushWin(result: Uint8Array, sk: number, wk: number, pawn: number, push: number, near: Uint8Array): boolean {
  if (push === sk || push === wk) return false;
  if (push >= 56) return !near[wk * 64 + push] || near[sk * 64 + push] === 1;
  if (result[at(sk, wk, push, 0)] === WIN) return true;
  const two = push + 8;
  return pawn >> 3 === 1 && two !== sk && two !== wk && result[at(sk, wk, two, 0)] === WIN;
}

function settle(
  result: Uint8Array, open: number[], pawn: number, hitL: number, hitR: number, near: Uint8Array, steps: number[][],
): void {
  for (let changed = true; changed; ) {
    changed = false;
    for (const pair of open) {
      const sk = pair >> 6;
      const wk = pair & 63;
      const i = at(sk, wk, pawn, 0);
      if (result[i] === UNKNOWN) {
        // 弱い側の番: 引き分けに逃げる手が1つもなければ負け。動けなければステイルメイト
        let moves = 0;
        let escape = false;
        for (const to of steps[wk]) {
          if (near[to * 64 + sk] || to === hitL || to === hitR || to === pawn) continue;
          moves++;
          if (result[at(sk, to, pawn, 1)] !== WIN) {
            escape = true;
            break;
          }
        }
        if (moves === 0) {
          result[i] = DRAW;
        } else if (!escape) {
          result[i] = WIN;
          changed = true;
        }
      }
      if (result[i | 1] === UNKNOWN) {
        for (const to of steps[sk]) {
          if (to !== pawn && !near[to * 64 + wk] && result[at(to, wk, pawn, 0)] === WIN) {
            result[i | 1] = WIN;
            changed = true;
            break;
          }
        }
      }
    }
  }
}

/** マスは 0..63、白がポーン側で上へ進む向き */
export function kpkWins(strongKing: number, pawn: number, weakKing: number, strongToMove: boolean): boolean {
  tableCache ??= build();
  const flip = (pawn & 7) > 3 ? 7 : 0;
  return tableCache[at(strongKing ^ flip, weakKing ^ flip, pawn ^ flip, strongToMove ? 1 : 0)] === WIN;
}

/** 対局中に計算が始まって考慮時間を食わないよう、先に作っておく */
export function prepareKpk(): void {
  tableCache ??= build();
}
