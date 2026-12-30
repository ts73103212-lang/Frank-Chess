import type { Sketch } from '../ui/streetmap';

const INK = 'stroke="#7a5a30" stroke-width=".55" stroke-linejoin="round"';
/** アーチの列。左はしの x、足もとの y、1つの幅と高さ、数 */
const arches = (x: number, y: number, w: number, t: number, n: number): string =>
  Array.from({ length: n }, (_, i) => `<path d="M${(x + i * w).toFixed(1)} ${y}v${-t + w * 0.35}a${w * 0.35} ${w * 0.35} 0 0 1 ${w * 0.7} 0v${t - w * 0.35}z"/>`).join('');

/** コロッセオ。左は4階、右は2階までくずれている */
const COLOSSEO = `<path d="M-17 0V-19Q-15-21-8-21.500L2-21.500L5-16L9-15L11-11L17-10.500V0Q0 3.500-17 0z" fill="#e6c48c" ${INK}/><path d="M-17-6.500Q0-3.500 17-6.500M-17-12.500Q-4-10 9-11.500M-17-17.500Q-8-16 3-16.500" fill="none" ${INK}/><g fill="#8a5f34">${arches(-15.4, 0.6, 4.5, 4.6, 7)}${arches(-15.4, -6.2, 4.5, 4.2, 7)}${arches(-15.4, -12.4, 4.5, 3.6, 4)}</g>`;
/** サンタンジェロ城。四角い土台、円い本体、上の館と像 */
const CASTELLO = `<path d="M-15 0V-6.500H15V0z" fill="#ead9b6" ${INK}/><path d="M-10.500-6.500V-15H10.500V-6.500Q0-5 -10.500-6.500z" fill="#dba878" ${INK}/><path d="M-5-16V-21H5V-16z" fill="#e6c48c" ${INK}/><path d="M-11.500-14.800V-17.300Q0-15.800 11.500-17.300V-14.800Q0-13.300 -11.500-14.800z" fill="#ead9b6" ${INK}/><g fill="#4f7a68"><path d="M-1.300-21L0-24.800L1.300-21z"/><circle cy="-25.200" r=".85"/><path d="M-.3-24.200Q-3.600-26.600-4-22.400Q-2.200-23.400-.6-22.600zM.3-24.200Q3.600-26.600 4-22.400Q2.200-23.400 .6-22.600z"/></g><path d="M-2 0V-3a2 2 0 0 1 4 0V0z" fill="#7a3f22"/>`;
const ARCO = `<path d="M-4.200 2.500V-4.500H4.200V2.500H1.700V-.500a1.700 1.700 0 0 0-3.400 0V2.500z" fill="#f2e6cc" ${INK}/>`;
const PONTE = `<g fill="#f7efdc" ${INK}><circle cx="-3.600" cy="-7" r="1"/><circle cx="3.600" cy="-7" r="1"/><circle cx="-3.600" cy="0" r="1"/><circle cx="3.600" cy="0" r="1"/><circle cx="-3.600" cy="7" r="1"/><circle cx="3.600" cy="7" r="1"/></g>`;
const TREE = '<path d="M0 0V-2.500" stroke="#7a5a30" stroke-width=".8"/><circle cy="-4" r="2.600" fill="#7fa35a"/><g fill="#ee7f1a"><circle cx="-1" cy="-4.500" r=".55"/><circle cx="1" cy="-3.400" r=".55"/></g>';
const CAFE = '<path d="M-3 0V-3H3V0z" fill="#fffaf0" stroke="#7a5a30" stroke-width=".5"/><path d="M-3.600-3H3.600L2.800-5H-2.800z" fill="#d33d2c"/>';
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';

/** ローマの街の地図のかざり。建物の場所は tools/world/areas が決めた所 */
export const ROME_SKETCH: Sketch = {
  view: [-31, 52, -82, 11],
  water: [[-31, 14, -42.5, -25]],
  marks: [
    { x: 30, z: -35, name: 'コロッセオ', pic: COLOSSEO, at: [2, -24] },
    { x: -12, z: -54.5, name: 'サンタンジェロ城', pic: CASTELLO, at: [31, -21] },
    { x: -12, z: -33, name: '天使の橋', pic: PONTE, at: [14.5, 1] },
    { x: 26.3, z: -8, name: '凱旋門', pic: ARCO, at: [10.5, -1.5] },
    { x: -4.6, z: -1.5, name: '兄弟の庭', pic: TREE, at: [4.6, 9.5] },
    { x: 13, z: 0.5, name: 'カフェ', pic: CAFE, at: [1, 8.5] },
    { x: 30, z: 2.5, name: '駅', pic: TRENO, at: [0, 6.5] },
  ],
};
