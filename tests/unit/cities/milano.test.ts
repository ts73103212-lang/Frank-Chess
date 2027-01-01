// ミラノだけのしかけの決まり。どの街にも同じ試験は all.test.ts。
import { describe, expect, it } from 'vitest';
import { Game } from '../../../src/chess/rules';
import { CITY } from '../../../src/cities';
import { CARTE, foretell, REACT } from '../../../src/cities/milano/carte';
import { FUORI, LETTI, stretto, surprise } from '../../../src/cities/milano/notte';
import { voci } from '../../../src/cities/milano/fine';
import { LEAST, SAY } from '../../../src/cities/milano/passaggi';
import { LUNGO, NUMERI, PAROLE, PASSO } from '../../../src/cities/milano/gioco';
import { FERMATE, NOMI } from '../../../src/cities/milano/titoli';
import { newSave, secondLap } from '../../../src/core/save';
import { CITIES } from '../../../src/data/cities';
import { PUZZLES } from '../../../src/data/puzzles';
import { murmurs } from '../../../src/world/toys';

const city = CITY.get('milano')!;

describe('先読みの札', () => {
  it('6つの盤に1枚ずつ。札の手は、その盤の答えそのもの', () => {
    const boards = city.tasks.filter((t) => t.kind === 'puzzle');
    expect(boards.map((t) => t.id).sort()).toEqual([...CARTE].sort());
    expect(REACT.length).toBe(CARTE.length);
    for (const t of boards) {
      if (t.kind !== 'puzzle') continue;
      const p = PUZZLES.find((x) => x.id === t.puzzle)!, g = new Game(p.fen), text = foretell(p.id);
      expect(g.legalMoves().some((m) => m.uci.startsWith(p.hint.slice(0, 4))), p.id).toBe(true);
      expect(text, p.id).toMatch(/^(ポーン|ナイト|ビショップ|ルーク|クイーン|キング)は、\n[a-h][1-8]へ。$/);
      expect(text, p.id).toContain(p.hint.slice(2, 4));
    }
  });
});

describe('止まった時間の、長い話', () => {
  it('ことばは5つ。1文字ずつ読みがながある', () => {
    expect(PAROLE.map((p) => p.kanji).join('')).toBe('二人零和有限確定完全情報');
    for (const p of PAROLE) expect(p.kana).toMatch(/^[ぁ-ん]+$/);
  });
  it('1つのことばは4秒。つなげた長いことばは、それより少し長く', () => {
    expect(PASSO).toBe(4000);
    expect(LUNGO).toBeGreaterThan(PASSO);
    expect(LUNGO).toBeLessThanOrEqual(5000);
  });
  it('指し方の数は、本当の数。はじめの3つは、この場で数えて同じになる', () => {
    const count = (moves: string[], d: number): number => {
      const list = Game.fromMoves(undefined, moves).legalMoves();
      return d === 1 ? list.length : list.reduce((n, m) => n + count([...moves, m.uci], d - 1), 0);
    };
    expect([1, 2, 3].map((d) => count([], d).toLocaleString('en-US'))).toEqual(NUMERI.slice(0, 3));
    const n = NUMERI.map((x) => Number(x.replaceAll(',', '')));
    expect(n).toEqual([...n].sort((a, b) => a - b));
  });
});

describe('絵の前の一局', () => {
  it('おどろくのは、読みとちがう、わるくない手だけ', () => {
    expect(surprise('e2e4', 'd2d4', 20, 10)).toBe(true);
    expect(surprise('e2e4', 'e2e4', 20, 90)).toBe(false);
    expect(surprise('e2e4', 'd2d4', 20, -300)).toBe(false);
    expect(surprise('e2e4', null, 20, 90)).toBe(false);
    expect(LETTI).toBeLessThan(6);
  });
  it('「ここから先は、わたしも知らない」は、はじめの差よりも、はっきり追いつめてから。そこで曲が消えるので、早すぎると残りがずっと無音になる', () => {
    expect(stretto(600, 20, 'none')).toBe(true);
    expect(stretto(300, 20, 'none')).toBe(false);
    expect(stretto(600, 6, 'none')).toBe(false);
    // クイーン落ちは、1手めから 900 ほどフランクがよい（5手めで、かならず出ていたことがある）
    expect(stretto(975, 20, 'queen')).toBe(false);
    expect(stretto(1500, 20, 'queen')).toBe(true);
  });
  it('壁のむこうの出来事は、手数の順', () => {
    const n = FUORI.map((f) => f.n);
    expect(n).toEqual([...n].sort((a, b) => a - b));
    expect(new Set(n).size).toBe(n.length);
  });
});

describe('大聖堂の中の音', () => {
  const at = (z: number) => murmurs(city.life!.sounds, 'candele', 120, z, 0);
  it('曲は流さない。とびらのそばでは、外の曲が壁ごしに。奥へ進むほど遠のいて、絵の前では、ろうそくの火の音だけ', () => {
    // 書き忘れて、ローマの散歩の、のどかな曲が鳴っていたことがある
    expect(city.areas.navata.bgm).toBeNull();
    const walk = [-113.6, -117, -120, -123, -126.4].map((z) => at(z).get('milano_fuori')!);
    expect(walk[0]).toBeGreaterThan(0.5);
    expect(walk).toEqual([...walk].sort((a, b) => b - a));
    expect(walk[4]).toBeLessThan(0.01);
    expect([...at(-126.4)].filter(([, v]) => v > 0.01).map(([n]) => n)).toEqual(['fire']);
  });
});

describe('旅のおわり', () => {
  it('列車は、来た道をさかさまに。どの駅にも、その街の友だち', () => {
    const back = CITIES.map((c) => c.id).filter((c) => c !== 'roma' && c !== 'milano').reverse();
    expect(FERMATE.map((f) => f.city)).toEqual(back.map((c) => CITIES.find((x) => x.id === c)!.name));
    expect(FERMATE.map((f) => f.who)).toEqual(back.map((c) => CITY.get(c)!.friend));
  });
  it('終わりの名前は、題名と副題から。ゲームの中の者だけで、数字は、歩いたマスの8だけ', () => {
    expect(NOMI[0]).toEqual(['', ['フランクチェス', 'あの夏のイタリア']]);
    const all = NOMI.flatMap(([role, names]) => [role, ...names]).join('');
    expect(all.match(/[0-9０-９]+/g)).toEqual(['8']);
    for (const c of CITIES) expect(all).toContain(c.name);
  });
  it('祭りのあとのラジオは、聞いた街の声だけを、旅の順に', () => {
    const way = CITIES.map((c) => c.id).filter((c) => c !== 'roma' && c !== 'milano'), on = { flags: { radio: 1 } };
    expect(voci({}).every((v) => v === null)).toBe(true);
    const all = voci(Object.fromEntries(way.map((c) => [c, on])));
    all.forEach((v, i) => expect(CITY.get(way[i])!.radio.voice).toContain(v));
    expect(all).toHaveLength(way.length);
    expect(voci({ napoli: on }).findIndex(Boolean)).toBe(way.indexOf('napoli'));
  });
  it('二周目は、旅の終わりの朝をむかえてから。エンドロールを見ただけでは、まだ', () => {
    const lap = (step: 'after' | 'final' | 'done', summer = 0) => secondLap({ ...newSave(), step, flags: summer ? { summer } : {} });
    expect([lap('after'), lap('final'), lap('done'), lap('done', 1)]).toEqual([false, false, false, true]);
  });
  it('いちばん長い移動の絵でも、ことばは待ち時間の中に1つは出る', () => {
    for (const [k, list] of Object.entries(SAY)) expect(list.filter((s) => s.at < LEAST).length, k).toBeGreaterThan(0);
  });
});
