// ゴンドラの旅。船こぎ見習いのレモが、駅前と大運河の間を送ってくれる。
// 場所を読みこむ間は、家なみの前を舟がゆれて進む、すっきりした絵を見せる。
// 動きは CSS の transform だけで、毎こまの計算をしない。読みこみで手がふさがっていても、止まらない。
import type { Journey } from '../journey';
import type { P3 } from '../types';
import { fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl, preloadFaces } from '../../ui/talk';

/** 絵を見せる、いちばん短い時間(ミリ秒)。絵がちらっと出て消えるのを防ぐ */
export const LEAST = 1700;
type Face = 'smile' | 'in-check' | 'win';
/** 乗ってからの時間(ミリ秒)で変わる、ことばとフランクの顔 */
export const SAY: readonly { at: number; face: Face; text: string }[] = [
  { at: 0, face: 'smile', text: 'こいでいます…' },
  { at: 2200, face: 'in-check', text: 'わわっ、ゆれる、ゆれる！' },
  { at: 4400, face: 'smile', text: 'ぎーこ、ぎーこ…' },
];
export const arrived = (far: boolean): { face: Face; text: string } => ({ face: 'win', text: far ? 'もうすぐ、大運河！' : 'もうすぐ、駅前！' });

// ---------------------------------------------------------------- 絵（ぜんぶ、その場で描く線の絵）
const box = (x: number, y: number, w: number, t: number, c: string, r = 0): string => `<rect x="${x}" y="${y}" width="${w}" height="${t}" fill="${c}"${r ? ` rx="${r}"` : ''}/>`;
/** よろい戸のついた、とがりアーチの窓。x はまん中、y は下のはし */
const win = (x: number, y: number, shut: string, pot = false): string =>
  `<path d="M${x - 17} ${y}v-44q0-14 17-26q17 12 17 26v44z" fill="#fff6e6"/><path d="M${x - 12} ${y - 4}v-39q0-10 12-19q12 9 12 19v39z" fill="#4c6a86"/><path d="M${x - 12} ${y - 26}h24M${x} ${y - 60}v56" stroke="#fff6e6" stroke-width="3"/>${
    box(x - 31, y - 46, 13, 46, shut, 2)}${box(x + 18, y - 46, 13, 46, shut, 2)}${box(x - 21, y, 42, 5, '#fff6e6')}${
    pot ? `${box(x - 20, y - 6, 40, 8, '#b5532f', 2)}${[-15, -5, 5, 15].map((q, i) => `<circle cx="${x + q}" cy="${y - 10}" r="6" fill="${i % 2 ? '#f39ab8' : '#e8628c'}"/>`).join('')}` : ''}`;
/** 家。水ぎわ(y=420)の上に立つ。n は窓の列の数 */
const house = (x: number, w: number, t: number, wall: string, shut: string, n: number, door: number): string => {
  const top = 420 - t, col = (i: number) => x + (w * (i + 0.5)) / n;
  let s = `${box(x + w * 0.62, top - 58, 14, 50, wall)}<path d="M${x + w * 0.62 - 9} ${top - 82}h32l-9 26h-14z" fill="#d9774a"/>`;
  s += box(x, top, w, t, wall) + box(x, 384, w, 36, '#b96a4c') + box(x, 380, w, 5, '#fff6e6');
  for (let y = top + 104, row = 0; y < 370; y += 104, row++)
    for (let i = 0; i < n; i++) if (i !== door || y < 270) s += win(col(i), y, shut, (i + row) % 2 === 0);
  if (door >= 0) s += `<path d="M${col(door) - 21} 420v-66a21 21 0 0 1 42 0v66z" fill="#fff6e6"/><path d="M${col(door) - 15} 420v-65a15 15 0 0 1 30 0v65z" fill="${shut}"/>`;
  s += box(x - 7, top - 12, w + 14, 14, '#d9623a', 4);
  for (let q = x - 4; q < x + w; q += 18) s += `<circle cx="${q + 9}" cy="${top + 2}" r="8" fill="#c4512d"/>`;
  return s;
};
/** 家なみのひとくり返しの幅(px)。スタイルの venezia-go と同じ数 */
const LOOP = 900;
const ROW = `${box(660, 210, 160, 210, '#f0c9a4')}${win(705, 330, '#7fa79b')}${win(775, 330, '#7fa79b')}${box(652, 198, 176, 14, '#dd8a66', 4)}${
  house(0, 210, 330, '#f2a48c', '#2f7d5b', 3, 1)}${house(210, 150, 262, '#f7dfa6', '#3d7fa6', 2, 0)}${house(360, 230, 352, '#e2694a', '#2f7d5b', 3, 2)}${house(820, 80, 300, '#a9cdb0', '#8a5230', 1, -1)}${
  // 横の水路に、小さな太鼓橋
  '<path d="M584 420v-46q121-74 242 0v46h-30q-91-76-182 0z" fill="#c97a58"/><path d="M584 376q121-74 242 0" fill="none" stroke="#fff6e6" stroke-width="9"/><path d="M584 350q121-74 242 0M614 363v-22M650 347v-22M705 340v-22M760 347v-22M796 363v-22" fill="none" stroke="#3a3550" stroke-width="4"/>'}`;
const again = (one: string, step: number, n: number): string => Array.from({ length: n }, (_, i) => `<g transform="translate(${i * step} 0)">${one}</g>`).join('');
const TOWN = `<svg viewBox="0 0 ${LOOP * 4} 420" width="${LOOP * 4}" height="420" aria-hidden="true">${again(ROW, LOOP, 4)}</svg>`;
/** しま模様の杭。家より手前なので、速く流れる */
const pole = (x: number, c: string): string => `${box(x, 26, 14, 190, '#fff6e6', 3)}${[0, 1, 2, 3].map((i) => `<path d="M${x} ${50 + i * 42}l14-14v20l-14 14z" fill="${c}"/>`).join('')}<circle cx="${x + 7}" cy="20" r="10" fill="#f2b632"/>`;
const POLES = `<svg viewBox="0 0 3600 216" width="3600" height="216" aria-hidden="true">${again(pole(90, '#2f5fa8') + pole(330, '#d23f3a'), 600, 6)}</svg>`;
const BACK = `<svg viewBox="0 0 460 200" aria-hidden="true">${box(166, 78, 26, 62, '#c4332f', 8)}${box(162, 70, 34, 14, '#f2b632', 6)}</svg>`;
const HULL = '<svg viewBox="0 0 460 200" aria-hidden="true"><path d="M8 62Q46 124 128 130H322Q412 126 440 44L450 46Q440 176 322 182H132Q30 172 8 62z" fill="#262238"/><path d="M8 62Q46 124 128 130H322Q412 126 440 44" fill="none" stroke="#f2b632" stroke-width="6" stroke-linecap="round"/><path d="M150 156H310" stroke="#f2b632" stroke-width="4" stroke-linecap="round"/><path d="M438 60V26q0-20 16-22q-4 12 2 24q-10 4-10 14v18z" fill="#dfe6ee"/><path d="M446 34h12M446 42h12M446 50h12M446 58h11" stroke="#dfe6ee" stroke-width="4"/></svg>';
const OAR = '<svg viewBox="0 0 120 230" aria-hidden="true"><path d="M20 8L92 190" stroke="#a8683a" stroke-width="8" stroke-linecap="round"/><path d="M82 160l22 58q-16 8-22-8z" fill="#c98a52"/></svg>';

/** 顔の絵と、行き先の形を先に読んでおく。乗り場の前まで歩いてきたら呼ぶ */
export function warm(j: Journey, to: P3): void {
  preloadFaces(['frank', 'venezia_remo']);
  void j.app.stage.world.open(to.area).catch(() => undefined);
}

export async function ride(j: Journey, to: P3): Promise<void> {
  const { app } = j, far = to.area === 'canale', cam = app.stage.rig.cam;
  const faces = (['smile', 'in-check', 'win'] as const).map((f) => h('img', { src: faceUrl('frank', f), alt: '', data: { f } }));
  const say = h('p', { role: 'status' });
  const show = (l: { face: Face; text: string }): void => {
    say.textContent = phrase(l.text);
    for (const f of faces) f.classList.toggle('on', f.dataset.f === l.face);
  };
  show(SAY[0]);
  const el = h('div', { class: `venezia-ride${app.save.data.settings.calm ? ' calm' : ''}`, data: fresh() },
    h('div', { class: 'vr-land' }, h('div', { class: 'vr-town', html: TOWN }), h('div', { class: 'vr-poles', html: POLES })),
    h('div', { class: 'vr-sea' }, h('i')),
    h('div', { class: 'vr-boat' }, h('div', { class: 'vr-bob' },
      h('div', { html: BACK }), h('img', { class: 'vr-remo', src: faceUrl('venezia_remo', 'smile'), alt: '' }), h('div', { class: 'vr-frank' }, faces),
      h('div', { html: HULL }), h('div', { class: 'vr-oar', html: OAR }))),
    h('div', { class: 'vr-sea front' }, h('i')),
    h('div', { class: 'vr-card' }, say, h('div', { class: 'vr-way', 'aria-hidden': 'true' }, h('small', null, far ? '駅前' : '大運河'), h('div', { class: 'vr-bar' }, h('i')), h('small', null, far ? '大運河' : '駅前'))));
  app.ui.append(el);
  app.audio.sfx('splash', { gain: 0.35, rate: 0.85 });
  const t0 = performance.now(), later = SAY.slice(1).map((l) => window.setTimeout(() => (show(l), app.audio.sfx('splash', { gain: 0.25, rate: 0.9 })), l.at)), mask = cam.layers.mask;
  try {
    // 絵が画面をおおってから、街歩きを止める。動いたままだと、読みこむ間に「いまは駅前」と書きこまれ、行き先が消える
    await wait(280);
    j.scene();
    // 読みこむ間、絵のうしろの街は描かない。スマホの力を、読みこみと絵の動きに回す
    cam.layers.mask = 0;
    await app.stage.world.open(to.area).catch(() => undefined); // 読めなければ、つぎの moveTo が、ことわって、もう一度ためす
    cam.layers.mask = mask;
    await Promise.all([j.moveTo(to), wait(LEAST - (performance.now() - t0))]);
  } finally {
    cam.layers.mask = mask;
    later.forEach(clearTimeout);
  }
  show(arrived(far));
  el.classList.add('there');
  await wait(650);
  await leave(el, 320);
}
