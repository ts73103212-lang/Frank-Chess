import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const PONTE = (c: string): string => `<path d="M-5 0Q0-7.500 5 0H3.200Q0-4.600-3.200 0z" fill="${c}" ${INK}/>`;
const LIBRO = `<path d="M0-.6Q-2.600-2.400-5-1.200V-6.400Q-2.600-7.600 0-5.800z" fill="#fffaf0" ${INK}/><path d="M0-.6Q2.600-2.400 5-1.200V-6.400Q2.600-7.600 0-5.800z" fill="#f4c65a" ${INK}/>`;
const GONDOLA = `<path d="M-6-4.200Q-4-.6 0-.6T6-4.600Q5.200.9 0 .9T-6-4.200z" fill="#26252b"/><path d="M5.400-5.600h1.600v2.400H5.400z" fill="#d9dee2" ${INK}/><path d="M-1.600-.8v-1.800h3v1.800z" fill="#c23a34"/>`;
const RIALTO = `<path d="M-7 0L-7-1.600 0-5.400 7-1.600V0H4.400Q0-5 -4.400 0z" fill="#fff6e6" ${INK}/><path d="M-1.300-4.700V-8L0-9.200 1.300-8V-4.700z" fill="#fff6e6" ${INK}/>`;
const TORRE = `<path d="M-1.500 0V-10h3V0z" fill="#c9694c" ${INK}/><path d="M-1.700-10v-2.600h3.400V-10z" fill="#fff6e6" ${INK}/><path d="M-1.700-12.600L0-17l1.700 4.400z" fill="#6fa491" ${INK}/>`;

/** ヴェネツィアの地図のかざり。3本の水路と、東の大運河 */
export const VENEZIA_SKETCH: Sketch = {
  view: [-20, 96, -52, 30],
  water: [[-11.8, -7.4, -26, -4.9], [-2.6, 3.6, -30, 18], [18.2, 24, -30, 18], [30, 62, -19, -11.6], [65, 96, -52, -5.3], [89.6, 96, -5.4, 20]],
  marks: [
    { x: -15.6, z: -6, name: '駅', pic: TRENO, at: [-0.5, -7] },
    { x: 0.5, z: 11, name: '1つ目の橋', pic: PONTE('#e6b267'), at: [0, 5.5] },
    { x: 21.1, z: 11, name: '2つ目の橋', pic: PONTE('#e5a48c'), at: [0, 5.5] },
    { x: 38.6, z: -7, name: '水べの本屋', pic: LIBRO, at: [-2, -9.5] },
    { x: 46, z: -21, name: 'ゴンドラの工房', pic: GONDOLA, at: [0, -7.5] },
    { x: 72, z: -41, name: 'サン・マルコの塔', pic: TORRE, at: [2, 4.5] },
    { x: 87, z: -24, name: 'リアルト橋', pic: RIALTO, at: [-2, 4.5] },
  ],
};
