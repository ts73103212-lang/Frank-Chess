import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const DUOMO = `<path d="M-12 0V-6H-3V0z" fill="#f7efdc" ${INK}/><path d="M-6 0V-7H6V0z" fill="#f7efdc" ${INK}/><path d="M-5.500-7C-5.500-12-2.500-15 0-16 2.500-15 5.500-12 5.500-7z" fill="#cf6a40" ${INK}/><path d="M0-7V-16M-2.800-7C-2.800-11-1.500-14 0-16 1.500-14 2.800-11 2.800-7" fill="none" stroke="#fffaf0" stroke-width=".5"/><path d="M-1-15.700V-18.500H1V-15.700z" fill="#fffaf0" ${INK}/><path d="M-14.500 0V-13H-12V0z" fill="#ead9b6" ${INK}/>`;
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const PONTE = `<path d="M-11 1V-3Q0-9 11-3V1H7.500A3 3 0 0 0 1.500 1H-1.500A3 3 0 0 0-7.500 1z" fill="#dcb988" ${INK}/><path d="M-9-3.800V-7.500H-3.500V-5.800zM3.500-5.800V-7.500H9V-3.800z" fill="#e8be98" ${INK}/><path d="M-10-7.500H10V-9.300H-10z" fill="#c4734c" ${INK}/>`;
const QUADRO = `<rect x="-5" y="-8" width="10" height="7.500" fill="#e9b845" ${INK}/><rect x="-3.800" y="-6.800" width="7.600" height="5.100" fill="#7db0d8"/><path d="M-3.800-1.700V-3.400L-1-5 1.500-3.200 3.800-4.300V-1.700z" fill="#7f9a62"/>`;
const PORTA = `<path d="M-4.500 0V-10H4.500V0H2.200V-3.500A2.200 2.200 0 0 0-2.200-3.500V0z" fill="#c9ad84" ${INK}/><path d="M-4.500-10v-1.500h1.800V-10zM-.9-10v-1.500H.9V-10zM2.700-10v-1.500h1.800V-10z" fill="#c9ad84" ${INK}/>`;
const COLLE = `<path d="M-12 1Q-5-8 0-8T12 1z" fill="#a9bd74" ${INK}/><path d="M-6-3.200Q-7.600-8-6-12-4.400-8-6-3.200zM6.500-3Q4.900-8 6.500-11.500 8.100-8 6.500-3z" fill="#4f7a4a" ${INK}/><path d="M-1.600-8V-10.500H1.600V-8z" fill="#fffaf0" ${INK}/><path d="M-1-10.500V-13.500L-1.300-15.200-.2-14.400H.2L1.300-15.200 1-13.500V-10.500z" fill="#5f9c86"/>`;

/** フィレンツェの地図のかざり。まん中を川がたてに流れ、東のはしが丘 */
export const FIRENZE_SKETCH: Sketch = {
  view: [-24, 76, -54, 26],
  water: [[-12, 17, -54, -5.4], [-5, 17, 4.4, 26]],
  marks: [
    { x: -14, z: -4, name: '駅', pic: TRENO, at: [-1, -7] },
    { x: 6, z: -36, name: '丸屋根', pic: DUOMO, at: [1, -20] },
    { x: 6, z: -4.5, name: '古い橋', pic: PONTE, at: [0, -11] },
    { x: 27, z: -7.5, name: '絵の回廊', pic: QUADRO, at: [0, -10] },
    { x: 43, z: -3, name: '古い門', pic: PORTA, at: [0, -13] },
    { x: 62, z: -21, name: '見晴らしの丘', pic: COLLE, at: [-1, -17] },
  ],
};
