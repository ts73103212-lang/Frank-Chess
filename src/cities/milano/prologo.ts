// 絵の前。絵の中は、大さわぎの13びき。その下の長い食卓は、席がみんなあいていて、まん中にアンドレアだけ。封をした札。そして、時間が止まる。
import type { Journey } from '../journey';
import { shot, type ShotFn } from '../../world/camera';
import { h, leave, wait } from '../../ui/dom';
import { gioco } from './gioco';
import { NX, SEDIA, TAV, notte } from './notte';

/** 絵と食卓の、ぜんぶ。縦の画面では、柱の間のずっと手前から */
export const QUADRO = (tall: boolean) => (tall ? shot(NX, 2.3, -114.4, NX, 3.35, -130, 62) : shot(NX, 2.7, -114.6, NX, 2.85, -130, 40));
/** 絵の左の3びき。ここから、まん中のひとりへ */
const DESTRA = (tall: boolean) => (tall ? shot(NX - 2.6, 3.6, -124.6, NX - 3.3, 3.5, -132.3, 46) : shot(NX - 2.0, 3.4, -125.2, NX - 2.4, 3.4, -132.3, 44));
const CENTRO = (tall: boolean) => (tall ? shot(NX, 3.4, -126, NX, 3.6, -132.3, 42) : shot(NX, 3.2, -125.6, NX, 3.5, -132.3, 40));
/** 絵を見る。左はしから右はしまで、柱より奥を sec 秒で横へ。0 なら、まん中で止まったまま */
export const PITTURA = (sec: number): ShotFn => (tall, _, t) => {
  const u = Math.min(1, t / (sec || 1)), k = sec ? u * u * (3 - 2 * u) * 2 - 1 : 0;
  return tall ? shot(NX + k * 4, 3.35, -127.9, NX + k * 4.1, 3.25, -132.3, 62) : shot(NX + k * 1.7, 3.2, -127.3, NX + k * 1.9, 2.95, -132.3, 48);
};
/** 絵の食卓の、まん中。パンと皿のあいだに、金の駒 */
export const PEZZI: ShotFn = (tall) => (tall ? shot(NX + 0.1, 2.9, -128.6, NX + 0.1, 2.55, -132.3, 58) : shot(NX + 0.1, 2.9, -129.2, NX + 0.1, 2.35, -132.3, 44));
/** 席についたフランクの目で見る。絵のまん中のひとりの、まっすぐ下に、アンドレア。左右の席は、あいたまま */
const SOTTO = (tall: boolean) => (tall ? shot(NX, 1.75, -122.4, NX, 1.85, -130, 60) : shot(NX, 1.5, -124.2, NX, 1.25, -130, 52));
const VICINO = (tall: boolean) => (tall ? shot(NX + 1.5, 2.15, -124, NX + 0.05, 1.05, SEDIA, 52) : shot(NX + 1.25, 1.55, -125.2, NX - 0.1, 0.72, SEDIA, 44));
/** アンドレアの顔へ */
export const VISO = (tall: boolean) => shot(NX, 1.45, TAV.z + (tall ? 1.5 : 1.15), NX, 1.0, SEDIA, tall ? 44 : 36);

/** 席についている間は、歩く係に、いすから押し出させない。歩きにもどったら、ひとりでに元どおり */
function sit(j: Journey): void {
  const on = j.walking, w = on.walker, up = w.update;
  w.update = (dt, x, z) => {
    if (on.busy) return;
    w.update = up;
    w.update(dt, x, z);
  };
}

/** 一局の前の場面。大きな絵 → あいた席と、アンドレアだけ → 封をした札 → 止まった時間。幕の裏では何も読まない（すぐ上がるように） */
export async function prologo(j: Journey): Promise<void> {
  const { app } = j, { stage } = app, n = notte!, f = stage.frank, a = stage.actor('andrea')!, { calm } = app.save.data.settings;
  n.staged = true;
  try {
    app.audio.bgm(null, 1.2);
    app.audio.prime('milano_duel'); // 題字と同時に、曲が入るように
    await app.veil(true, 260, true);
    n.trono(a);
    n.candles = 2;
    sit(j);
    f.stopShot();
    f.place(TAV.x, TAV.z + 1.06, Math.PI, 0.295);
    f.setPose('sit_idle', 0);
    f.setVisible(false); // フランクの目で見る。ことばが「ふたつ」になったところで、向かいあう2匹を映す
    f.lookAt = a, a.lookAt = f;
    stage.rig.to(DESTRA, 0);
    await app.settle(450);
    stage.rig.to(CENTRO, calm ? 0 : 7);
    await app.veil(false, 420, true);
    await wait(350);
    const seal = h('div', { class: 'milano-carta seal', 'aria-hidden': 'true' }, h('div', null, h('i')));
    await app.converse([
      { who: 'frank', face: 'in-check', text: '大きな絵……！\nみんな、おどろいてる。' },
      { who: 'frank', face: 'thinking', text: '……まん中の ひとりだけ、\nとっても、しずかだ。', act: () => stage.rig.to(CENTRO, calm ? 0 : 1.6) },
    ]);
    stage.rig.to(SOTTO, calm ? 0 : 2.6);
    await app.converse([
      { who: 'andrea', face: 'check', text: '……来たね。' },
      { who: 'frank', face: 'thinking', text: '席が、こんなにあるのに。\nアンドレア、ひとり？' },
      { who: 'andrea', face: 'thinking', text: '……一局に、席は\nふたつあればいい。', act: () => (f.setVisible(true), stage.rig.to(VICINO, 0)) },
      { who: 'andrea', face: 'thinking', text: 'この一局の、終わりかたを\n書いておいた。', act: () => (app.ui.append(seal), app.audio.sfx('paper')) },
      { who: 'andrea', face: 'check', text: 'すんだら、\n開けてごらん。' },
      { who: 'frank', face: 'check', text: '……うん。', act: () => void leave(seal, 240) },
    ]);
    seal.remove();
    stage.rig.to(VISO, 1.8);
    setTimeout(() => n.staged && f.setVisible(false), 900); // 顔に寄る。フランクの後ろ頭が、手前をふさがないように
    await wait(1700);
    n.frozen = true;
    app.timeScale = 0;
    app.audio.sfx('milano_filo', { rate: 0.5 });
    await app.converse([
      { who: 'andrea', face: 'thinking', text: 'きみは、知っているかい。' },
      { who: 'andrea', face: 'check', text: 'チェスは、\n二人零和有限確定\n完全情報ゲームなのを。' },
      { who: 'frank', face: 'in-check', text: 'ふ、ふたり、れい……？' },
    ]);
    await gioco(app, () => (n.frozen = false));
  } finally {
    app.timeScale = 1;
    n.frozen = n.staged = false;
    f.lookAt = a.lookAt = null;
    f.setVisible(true);
  }
}
