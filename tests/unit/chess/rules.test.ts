import { describe, expect, it } from 'vitest';
import {
  Game,
  START_FEN,
  moveToUci,
  parseSquare,
  parseUci,
  perft,
  squareName,
} from '../../../src/chess/rules';
import type { MoveInput } from '../../../src/chess/types';
import { mulberry32 } from './helpers';

const uci = (text: string): MoveInput => parseUci(text);
const play = (fen: string | undefined, line: string): Game =>
  Game.fromMoves(fen, line.trim() ? line.trim().split(/\s+/) : []);
const ucis = (game: Game, from?: string): string[] =>
  game.legalMoves(from ? parseSquare(from) : undefined).map((m) => m.uci).sort();
const sanFor = (fen: string, move: string): string | undefined => new Game(fen).move(move)?.san;

describe('表記', () => {
  it('マスの番号と名前が往復する', () => {
    expect(squareName(0)).toBe('a1');
    expect(squareName(7)).toBe('h1');
    expect(squareName(8)).toBe('a2');
    expect(squareName(63)).toBe('h8');
    for (let sq = 0; sq < 64; sq++) expect(parseSquare(squareName(sq))).toBe(sq);
  });

  it('おかしな名前や番号は受け付けない', () => {
    for (const bad of ['', 'i1', 'a0', 'a9', 'A1', 'a10']) expect(() => parseSquare(bad)).toThrow();
    for (const bad of [-1, 64, 1.5, NaN]) expect(() => squareName(bad)).toThrow();
    for (const bad of ['', 'e2', 'e2e9', 'e7e8k', 'e7e8Q', 'e2-e4']) expect(() => parseUci(bad)).toThrow();
  });

  it('uci が往復する', () => {
    for (const text of ['e2e4', 'a7a8q', 'h2g1n']) expect(moveToUci(parseUci(text))).toBe(text);
  });
});

describe('FEN', () => {
  it.each([
    START_FEN,
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 12 34',
    '4k2r/8/8/8/8/8/8/R3K3 b Qk - 7 21',
  ])('読んで書くと元に戻る: %s', (fen) => {
    expect(new Game(fen).fen()).toBe(fen);
    expect(new Game(fen).startFen).toBe(fen);
  });

  it('手数2項目が省かれていれば補う', () => {
    expect(new Game('4k3/8/8/8/8/8/8/4K2R w K -').fen()).toBe('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  });

  it.each([
    ['空文字', ''],
    ['段が足りない', '8/8/8/8/8/8/8 w - - 0 1'],
    ['マスが多い', 'rnbqkbnrr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['マスが少ない', 'rnbqkbn/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['知らない文字', 'rnbqkbnx/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
    ['9という数字', '9/8/8/8/8/8/8/K6k w - - 0 1'],
    ['数字の連続', '4k3/44/8/8/8/8/8/4K3 w - - 0 1'],
    ['キングがいない', '8/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['キングが2つ', '4k3/8/8/8/8/8/8/K3K3 w - - 0 1'],
    ['端の段のポーン', 'P3k3/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['手番', '4k3/8/8/8/8/8/8/4K3 x - - 0 1'],
    ['ルークのないキャスリング権', '4k3/8/8/8/8/8/8/4K3 w K - 0 1'],
    ['キャスリングの文字', 'r3k2r/8/8/8/8/8/8/R3K2R w QKkq - 0 1'],
    ['アンパッサンの段', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e4 0 1'],
    ['ポーンのいないアンパッサン', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq e3 0 1'],
    ['手数', '4k3/8/8/8/8/8/8/4K3 w - - -1 1'],
    ['手数0', '4k3/8/8/8/8/8/8/4K3 w - - 0 0'],
    ['取れるキング', '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'],
    ['ポーンが9つ', '4k3/8/8/8/8/P7/PPPPPPPP/4K3 w - - 0 1'],
  ])('正しくないFENは例外: %s', (_name, fen) => {
    expect(() => new Game(fen)).toThrow();
  });
});

describe('perft（既知の局面数との一致）', () => {
  it.each([
    ['初期配置', START_FEN, [20, 400, 8902, 197281]],
    ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['局面3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['局面4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['局面4(左右の色を反転)', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
    ['局面5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
    ['局面6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
  ])('%s', (_name, fen, counts) => {
    counts.forEach((count, i) => expect(perft(fen, i + 1)).toBe(count));
  });
});

describe('キャスリング', () => {
  it('両側とも指せて、ルークも動く', () => {
    const short = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(short.move('e1g1')).toMatchObject({ castle: 'K', san: 'O-O', piece: 'k' });
    expect(short.fen()).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
    expect(short.move('e8c8')).toMatchObject({ castle: 'Q', san: 'O-O-O' });
    expect(short.fen()).toBe('2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2');
  });

  it.each([
    ['王手されている間は不可', '4k3/8/8/8/8/4r3/8/R3K2R w KQ - 0 1', false, false],
    ['通過点が攻撃されている(f1)', '4k3/8/8/8/8/5r2/8/R3K2R w KQ - 0 1', false, true],
    ['到着点が攻撃されている(g1)', '4k3/8/8/8/8/6r1/8/R3K2R w KQ - 0 1', false, true],
    ['通過点が攻撃されている(d1)', '4k3/8/8/8/8/3r4/8/R3K2R w KQ - 0 1', true, false],
    ['ルークだけが通るb1は攻撃されていてよい', '4k3/8/8/8/8/1r6/8/R3K2R w KQ - 0 1', true, true],
    ['ルーク自身が攻撃されていてもよい', '4k3/8/8/8/8/7r/8/R3K2R w KQ - 0 1', true, true],
    ['間に駒がある', '4k3/8/8/8/8/8/8/RN2K1NR w KQ - 0 1', false, false],
    ['権利がない', '4k3/8/8/8/8/8/8/R3K2R w - - 0 1', false, false],
  ])('%s', (_name, fen, short, long) => {
    const game = new Game(fen);
    expect(game.isLegal(uci('e1g1'))).toBe(short);
    expect(game.isLegal(uci('e1c1'))).toBe(long);
  });

  it('ルークが取られると、その側の権利を失う', () => {
    const game = new Game('r3k2r/8/8/8/8/8/6B1/R3K2R w KQkq - 0 1');
    game.move('g2a8');
    expect(game.fen()).toBe('B3k2r/8/8/8/8/8/8/R3K2R b KQk - 0 1');
  });

  it('ルークどうしが取り合うと両者の権利が消える', () => {
    const game = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    game.move('h1h8');
    expect(game.fen()).toBe('r3k2R/8/8/8/8/8/8/R3K3 b Qq - 0 1');
  });

  it('一度動いたキングやルークは、戻っても権利が復活しない', () => {
    const king = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1e2 h8g8 e2e1 g8h8');
    expect(king.fen()).toBe('r3k2r/8/8/8/8/8/8/R3K2R w q - 4 3');
    expect(ucis(king, 'e1')).not.toContain('e1g1');
  });

  it('キャスリングで王手・詰みになればSANに付く', () => {
    expect(sanFor('5k2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBe('O-O+');
    expect(sanFor('2rkr3/2p1p3/8/8/8/8/8/R3K3 w Q - 0 1', 'e1c1')).toBe('O-O-O#');
  });
});

describe('アンパッサン', () => {
  it('2マス進んだ直後だけ取れる', () => {
    const game = play(undefined, 'e2e4 a7a6 e4e5 d7d5');
    expect(game.fen()).toBe('rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
    const move = game.move('e5d6');
    expect(move).toMatchObject({ enPassant: true, captured: 'p', capturedSquare: parseSquare('d5'), san: 'exd6' });
    expect(game.pieceAt(parseSquare('d5'))).toBeNull();
    expect(game.pieceAt(parseSquare('d6'))).toEqual({ color: 'w', type: 'p' });

    const late = play(undefined, 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6');
    expect(late.isLegal(uci('e5d6'))).toBe(false);
  });

  it('同じ段の2つのポーンが同時に消えてキングが素通しになる場合は指せない', () => {
    const game = new Game('8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1');
    expect(game.isLegal(uci('e5d6'))).toBe(false);
    expect(game.isLegal(uci('e5e6'))).toBe(true);
  });

  it('斜めのピンが現れる場合も指せない', () => {
    // d5 のポーンが消えると、b7 のビショップから f3 のキングまで通る
    const game = new Game('4k3/1b6/8/3pP3/8/5K2/8/8 w - d6 0 1');
    expect(game.isLegal(uci('e5d6'))).toBe(false);
  });

  it('王手しているポーンをアンパッサンで取って逃れられる', () => {
    const game = new Game('8/8/8/3pP3/2K5/8/8/7k w - d6 0 2');
    expect(game.inCheck()).toBe(true);
    expect(game.move('e5d6')).toMatchObject({ enPassant: true });
  });
});

describe('昇格', () => {
  const fen = 'n1n1k3/1P6/8/8/8/8/8/4K3 w - - 0 1';

  it('直進と2方向の取りで、それぞれ4種類から選べる', () => {
    const game = new Game(fen);
    expect(game.legalMoves(parseSquare('b7'))).toHaveLength(12);
    expect(game.needsPromotion(parseSquare('b7'), parseSquare('b8'))).toBe(true);
    expect(game.needsPromotion(parseSquare('b7'), parseSquare('a8'))).toBe(true);
    expect(game.needsPromotion(parseSquare('b7'), parseSquare('b6'))).toBe(false);
    expect(game.needsPromotion(parseSquare('e1'), parseSquare('e2'))).toBe(false);
  });

  it('昇格先なしでは指せず、局面も変わらない', () => {
    const game = new Game(fen);
    expect(game.move({ from: parseSquare('b7'), to: parseSquare('b8') })).toBeNull();
    expect(game.move('b7b8')).toBeNull();
    expect(game.fen()).toBe(fen);
    // 逆に、昇格でない手に昇格先を付けるのも不正
    expect(game.move('e1e2q')).toBeNull();
  });

  it('取りながらの昇格とアンダープロモーション', () => {
    expect(sanFor(fen, 'b7c8q')).toBe('bxc8=Q+');
    expect(sanFor(fen, 'b7c8n')).toBe('bxc8=N');
    expect(sanFor(fen, 'b7a8r')).toBe('bxa8=R');
    const game = new Game(fen);
    expect(game.move('b7a8n')).toMatchObject({ promotion: 'n', captured: 'n', piece: 'p' });
    expect(game.pieceAt(parseSquare('a8'))).toEqual({ color: 'w', type: 'n' });
    // クイーンにするとステイルメイト、ルークなら続く
    const corner = new Game('8/k1P5/2K5/8/8/8/8/8 w - - 0 1');
    corner.move('c7c8q');
    expect(corner.status()).toEqual({ over: true, winner: null, reason: 'stalemate' });
    corner.undo();
    corner.move('c7c8r');
    expect(corner.status().over).toBe(false);
  });
});

describe('終局', () => {
  it('チェックメイト', () => {
    const game = play(undefined, 'f2f3 e7e5 g2g4 d8h4');
    expect(game.history().at(-1)).toMatchObject({ san: 'Qh4#', check: true, mate: true });
    expect(game.status()).toEqual({ over: true, winner: 'b', reason: 'checkmate' });
    expect(game.legalMoves()).toEqual([]);
    expect(game.move('e2e4')).toBeNull();
    expect(game.drawClaim()).toEqual({ threefold: false, fifty: false });
  });

  it('ステイルメイト', () => {
    const game = new Game('7k/8/6K1/8/8/8/5Q2/8 w - - 0 1');
    game.move('f2f7');
    expect(game.inCheck()).toBe(false);
    expect(game.status()).toEqual({ over: true, winner: null, reason: 'stalemate' });
  });

  it.each([
    ['K対K', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', true],
    ['K+B対K', '4k3/8/8/8/8/8/8/3BK3 w - - 0 1', true],
    ['K対K+N', '3nk3/8/8/8/8/8/8/4K3 w - - 0 1', true],
    ['同じ色のビショップどうし', '2b1k3/8/8/8/8/8/8/4KB2 w - - 0 1', true],
    ['同じ色のビショップが何個でも', '2b1k3/3b4/8/8/8/8/8/4KB2 w - - 0 1', true],
    ['逆の色のビショップどうし', '2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1', false],
    ['ビショップ2色対K', '4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1', false],
    ['K+N+N対K', '4k3/8/8/8/8/8/8/1N2K1N1 w - - 0 1', false],
    ['K+N対K+N', '1n2k3/8/8/8/8/8/8/1N2K3 w - - 0 1', false],
    ['K+B対K+N', '1n2k3/8/8/8/8/8/8/2B1K3 w - - 0 1', false],
    ['K+P対K', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', false],
    ['K+R対K', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', false],
  ])('駒不足: %s', (_name, fen, dead) => {
    expect(new Game(fen).status()).toEqual(
      dead ? { over: true, winner: null, reason: 'insufficient' } : { over: false, winner: null, reason: null },
    );
  });

  it('取って駒不足になった瞬間に終わる', () => {
    const game = new Game('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1');
    expect(game.status().over).toBe(false);
    game.move('e1d2');
    expect(game.status().reason).toBe('insufficient');
  });

  it('投了・合意・時間切れ', () => {
    const resigned = new Game();
    resigned.resign('w');
    expect(resigned.status()).toEqual({ over: true, winner: 'b', reason: 'resign' });
    expect(resigned.legalMoves()).toEqual([]);
    // 一度決まった結果は上書きされない
    resigned.agreeDraw();
    expect(resigned.status().reason).toBe('resign');

    const agreed = new Game();
    agreed.agreeDraw();
    expect(agreed.status()).toEqual({ over: true, winner: null, reason: 'agreement' });

    const flagged = new Game();
    flagged.timeout('b');
    expect(flagged.status()).toEqual({ over: true, winner: 'w', reason: 'timeout' });
  });

  it.each([
    ['裸のキング', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', false],
    ['クイーン相手のナイト1つ', '1n2k3/8/8/8/8/8/8/Q3K3 w - - 0 1', false],
    ['ルーク相手のナイト1つ', '1n2k3/8/8/8/8/8/8/R3K3 w - - 0 1', true],
    ['ポーン相手のナイト1つ', '1n2k3/8/8/8/8/8/4P3/4K3 w - - 0 1', true],
    ['ナイト2つ', '1n2k1n1/8/8/8/8/8/8/Q3K3 w - - 0 1', true],
    ['ルーク相手のビショップ1つ', '2b1k3/8/8/8/8/8/8/R3K3 w - - 0 1', false],
    ['ポーン相手のビショップ1つ', '2b1k3/8/8/8/8/8/4P3/4K3 w - - 0 1', true],
    ['逆色ビショップ相手のビショップ', '2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1', true],
    ['ポーン1つ', '4k3/4p3/8/8/8/8/8/Q3K3 w - - 0 1', true],
  ])('白の時間切れ、黒は %s', (_name, fen, blackWins) => {
    const game = new Game(fen);
    game.timeout('w');
    expect(game.status()).toEqual(
      blackWins
        ? { over: true, winner: 'b', reason: 'timeout' }
        : { over: true, winner: null, reason: 'timeout-insufficient' },
    );
  });
});

describe('同一局面', () => {
  const shuffle = 'g1f3 g8f6 f3g1 f6g8';

  it('3回目で申告でき、申告するまでは続く', () => {
    const game = play(undefined, `${shuffle} ${shuffle}`);
    expect(game.repetitionCount()).toBe(3);
    expect(game.status().over).toBe(false);
    expect(game.drawClaim()).toEqual({ threefold: true, fifty: false });
    expect(game.claimDraw()).toBe(true);
    expect(game.status()).toEqual({ over: true, winner: null, reason: 'threefold' });
  });

  it('2回目では申告できない', () => {
    const game = play(undefined, shuffle);
    expect(game.repetitionCount()).toBe(2);
    expect(game.claimDraw()).toBe(false);
    expect(game.status().over).toBe(false);
  });

  it('3回目にする手を予告して申告できる。盤上には指さない', () => {
    const game = play(undefined, `${shuffle} g1f3 g8f6 f3g1`);
    expect(game.drawClaim().threefold).toBe(false);
    expect(game.drawClaimWithMove(uci('f6g8'))).toEqual({ threefold: true, fifty: false });
    expect(game.drawClaimWithMove(uci('f6d5'))).toEqual({ threefold: false, fifty: false });
    expect(game.claimDraw(uci('f6d5'))).toBe(false);
    expect(game.claimDraw(uci('f6g8'))).toBe(true);
    expect(game.status().reason).toBe('threefold');
    expect(game.ply).toBe(7);
  });

  it('5回目は自動で引き分け', () => {
    const game = play(undefined, `${shuffle} ${shuffle} ${shuffle} g1f3 g8f6 f3g1`);
    expect(game.status().over).toBe(false);
    game.move('f6g8');
    expect(game.repetitionCount()).toBe(5);
    expect(game.status()).toEqual({ over: true, winner: null, reason: 'fivefold' });
    expect(() => play(undefined, `${shuffle} ${shuffle} ${shuffle} ${shuffle} e2e4`)).toThrow(/16/);
  });

  it('キャスリング権が違えば別の局面', () => {
    const loop = 'e1e2 e8e7 e2e1 e7e8';
    const start = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(play(start, loop).repetitionCount()).toBe(1);
    expect(play(start, `${loop} ${loop}`).repetitionCount()).toBe(2);
    expect(play(start, `${loop} ${loop} ${loop}`).drawClaim().threefold).toBe(true);
  });

  it('アンパッサンが実際に指せる局面だけを区別する', () => {
    const back = 'd8e8 g1f3 e8d8 f3g1'; // e2e4 の直後と同じ配置に戻る4手
    // 取れる黒ポーンがない: e2e4 の直後も同じ局面として数える
    expect(play('3k4/8/8/8/8/8/4P3/4K1N1 w - - 0 1', `e2e4 ${back}`).repetitionCount()).toBe(2);
    // d4 のポーンが取れる: 直後の局面だけは別もの
    const able = '3k4/8/8/8/3p4/8/4P3/4K1N1 w - - 0 1';
    expect(play(able, `e2e4 ${back}`).repetitionCount()).toBe(1);
    expect(play(able, `e2e4 ${back} ${back}`).repetitionCount()).toBe(2);
    // ピンされていて実際には取れない: 同じ局面として数える
    expect(play('3k4/8/8/8/3p4/8/4P3/3RK1N1 w - - 0 1', `e2e4 ${back}`).repetitionCount()).toBe(2);
  });
});

describe('50手・75手', () => {
  it('50手は申告制で、100手目(両者50手)から', () => {
    const game = new Game('4k3/8/8/8/8/8/3R2P1/4K3 w - - 99 80');
    expect(game.inCheck()).toBe(false);
    expect(game.drawClaim().fifty).toBe(false);
    expect(game.drawClaimWithMove(uci('e1f2')).fifty).toBe(true);
    expect(game.drawClaimWithMove(uci('g2g3')).fifty).toBe(false);
    game.move('e1f2');
    expect(game.halfmoveClock()).toBe(100);
    expect(game.status().over).toBe(false);
    expect(game.claimDraw()).toBe(true);
    expect(game.status().reason).toBe('fifty');
  });

  it('予告申告でも成立する', () => {
    const game = new Game('4k3/8/8/8/8/8/3R2P1/4K3 w - - 99 80');
    expect(game.claimDraw(uci('g2g3'))).toBe(false);
    expect(game.claimDraw(uci('e1f2'))).toBe(true);
    expect(game.status().reason).toBe('fifty');
    expect(game.ply).toBe(0);
  });

  it('75手で自動的に引き分け。ただし詰みが優先', () => {
    const drawn = new Game('7k/8/6K1/8/8/8/8/R7 w - - 149 120');
    drawn.move('a1a2');
    expect(drawn.status()).toEqual({ over: true, winner: null, reason: 'seventyfive' });
    const mated = new Game('7k/8/6K1/8/8/8/8/R7 w - - 149 120');
    mated.move('a1a8');
    expect(mated.halfmoveClock()).toBe(150);
    expect(mated.status()).toEqual({ over: true, winner: 'w', reason: 'checkmate' });
  });

  it('ポーンの手と取る手で数え直す', () => {
    const game = new Game('4k3/8/8/8/8/8/3R2P1/4K3 w - - 40 80');
    game.move('g2g3');
    expect(game.halfmoveClock()).toBe(0);
    game.undo();
    expect(game.halfmoveClock()).toBe(40);
  });
});

describe('SAN', () => {
  it.each([
    ['列で区別', '4k3/8/8/8/8/8/6K1/R4R2 w - - 0 1', 'a1d1', 'Rad1'],
    ['段で区別', '4k3/8/8/R7/8/8/6K1/R7 w - - 0 1', 'a1a3', 'R1a3'],
    ['列も段も必要', '6k1/8/8/8/4Q2Q/8/1K6/7Q w - - 0 1', 'h4e1', 'Qh4e1'],
    ['列だけで足りる3つ目', '6k1/8/8/8/4Q2Q/8/1K6/7Q w - - 0 1', 'h1e1', 'Q1e1'],
    ['ピンされた仲間は数えない', '4k3/8/8/8/1b6/2N5/8/4K1N1 w - - 0 1', 'g1e2', 'Ne2'],
    ['取る手の区別', '4k3/8/8/3p4/8/2N1N3/8/4K3 w - - 0 1', 'c3d5', 'Ncxd5'],
    ['ポーンの取り', '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4d5', 'exd5'],
    ['王手', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8', 'Ra8+'],
    ['詰み', '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8', 'Ra8#'],
    ['昇格', '8/P7/8/8/8/8/8/k1K5 w - - 0 1', 'a7a8b', 'a8=B'],
  ])('%s', (_name, fen, move, san) => {
    expect(sanFor(fen, move)).toBe(san);
  });

  it('合法手のSANは互いに重ならない', () => {
    const random = mulberry32(7);
    for (let g = 0; g < 12; g++) {
      const game = new Game();
      for (let i = 0; i < 80 && !game.status().over; i++) {
        const moves = game.legalMoves();
        expect(new Set(moves.map((m) => m.san)).size).toBe(moves.length);
        game.move(moves[Math.floor(random() * moves.length)]!);
      }
    }
  });
});

describe('盤の問い合わせ', () => {
  it('board / pieceAt / kingSquare / material', () => {
    const game = new Game();
    expect(game.board()).toHaveLength(64);
    expect(game.board()[parseSquare('e1')]).toEqual({ color: 'w', type: 'k' });
    expect(game.pieceAt(parseSquare('d8'))).toEqual({ color: 'b', type: 'q' });
    expect(game.pieceAt(parseSquare('e4'))).toBeNull();
    expect(game.kingSquare('b')).toBe(parseSquare('e8'));
    expect(game.material().w).toEqual({ p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 });
  });

  it('attackersOf はピンに関係なく利きを返す', () => {
    const game = play(undefined, 'e2e4 e7e5 g1f3 b8c6');
    expect(game.attackersOf(parseSquare('e5'), 'w').map(squareName)).toEqual(['f3']);
    expect(game.attackersOf(parseSquare('e5'), 'b').map(squareName)).toEqual(['c6']);
    expect(game.attackersOf(parseSquare('d3'), 'w').map(squareName)).toEqual(['f1', 'c2']);
  });

  it('取られた駒は強い順。昇格した駒はポーンとして数える', () => {
    // e4d5 d8d5 で互いにポーン、d5e5(クイーン)を f3e5 で取る
    const game = play(undefined, 'e2e4 d7d5 e4d5 d8d5 g1f3 d5e5 f3e5');
    expect(game.captured()).toEqual({ w: ['p'], b: ['q', 'p'] });
    game.undo();
    expect(game.captured()).toEqual({ w: ['p'], b: ['p'] });

    const promo = play('r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7a8q e8d7 a8b8');
    expect(promo.captured()).toEqual({ w: [], b: ['r'] });
    const taken = play('r3k3/1P6/8/8/8/8/8/7K w - - 0 1', 'b7b8q a8b8');
    expect(taken.captured()).toEqual({ w: ['p'], b: [] });
  });
});

describe('undo', () => {
  const snapshot = (g: Game): unknown => ({
    fen: g.fen(),
    board: g.board(),
    moves: g.legalMoves().map((m) => m.san),
    repetition: g.repetitionCount(),
    claim: g.drawClaim(),
    status: g.status(),
    captured: g.captured(),
    ply: g.ply,
  });

  it('どこまで戻しても、手数・権利・同一局面の数まで元どおり', () => {
    const random = mulberry32(20060709);
    for (const fen of [undefined, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1']) {
      const game = new Game(fen);
      const trail: unknown[] = [];
      for (let i = 0; i < 90 && !game.status().over; i++) {
        trail.push(snapshot(game));
        const moves = game.legalMoves();
        game.move(moves[Math.floor(random() * moves.length)]!);
      }
      const line = game.uciMoves();
      const last = game.fen();
      while (trail.length) {
        expect(game.undo()?.uci).toBe(line[game.ply]);
        expect(snapshot(game)).toEqual(trail.pop());
      }
      expect(game.undo()).toBeNull();
      expect(Game.fromMoves(fen, line).fen()).toBe(last);
    }
  });

  it('申告・投了などで終わった対局を再開できる', () => {
    const game = play(undefined, 'e2e4 e7e5');
    game.resign('w');
    expect(game.undo()?.uci).toBe('e7e5');
    expect(game.status().over).toBe(false);
    expect(game.turn).toBe('b');

    const fresh = new Game();
    fresh.timeout('w');
    expect(fresh.undo()).toBeNull();
    expect(fresh.status().over).toBe(false);
    expect(fresh.legalMoves()).toHaveLength(20);
  });
});

describe('不正な手', () => {
  it('null を返し、局面は変わらない', () => {
    const game = new Game();
    const before = game.fen();
    for (const bad of ['e2e5', 'e7e5', 'e4e5', 'b1d2', 'e1g1', 'zz', '', 'e2e4q']) expect(game.move(bad)).toBeNull();
    expect(game.move({ from: 12, to: 99 })).toBeNull();
    expect(game.fen()).toBe(before);
    expect(game.ply).toBe(0);
  });

  it('王手を放置する手は合法手に入らない', () => {
    const game = new Game('4k3/8/8/q7/8/8/5P2/1N1QKB2 w - - 0 1');
    expect(game.inCheck()).toBe(true);
    expect(ucis(game)).toEqual(['b1c3', 'b1d2', 'd1d2', 'e1e2']);
    for (const m of game.legalMoves()) {
      const next = Game.fromMoves(game.startFen, [m.uci]);
      expect(next.attackersOf(next.kingSquare('w'), 'b')).toEqual([]);
    }
  });

  it('fromMoves は何手目が不正かを知らせる', () => {
    expect(() => Game.fromMoves(undefined, ['e2e4', 'e7e5', 'e4e5'])).toThrow(/2手目/);
  });
});

describe('でたらめに指しても壊れない', () => {
  it('FENを読み直しても同じ局面・同じ合法手', () => {
    const random = mulberry32(99);
    for (let g = 0; g < 25; g++) {
      const game = new Game();
      for (let i = 0; i < 120 && !game.status().over; i++) {
        const moves = game.legalMoves();
        const move = game.move(moves[Math.floor(random() * moves.length)]!)!;
        expect(game.inCheck()).toBe(move.check);
        const copy = new Game(game.fen());
        expect(copy.fen()).toBe(game.fen());
        if (!game.status().over) expect(copy.legalMoves().map((m) => m.san)).toEqual(game.legalMoves().map((m) => m.san));
      }
    }
  });
});
