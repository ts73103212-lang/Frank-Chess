import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const PORTICO = `<path d="M-7 0V-6.500H7V0H5.600V-2.400a1.400 1.400 0 0 0-2.800 0V0H1.400V-2.400a1.400 1.400 0 0 0-2.800 0V0H-2.800V-2.400a1.400 1.400 0 0 0-2.800 0V0z" fill="#d2694a" ${INK}/><path d="M-7.800-6.500H7.800L6.500-8.500H-6.500z" fill="#a8482e" ${INK}/>`;
const VOLTONE = `<path d="M-5 0V-5a5 5 0 0 1 10 0V0H3.200V-4.400a3.200 3.200 0 0 0-6.400 0V0z" fill="#e9c98f" ${INK}/>`;
const TENDA = `<path d="M-3 0V-3H3V0z" fill="#fffaf0" ${INK}/><path d="M-3.800-3H3.800L2.900-5.600H-2.900z" fill="#a32f2e"/>`;
const TORRI = `<path d="M1.500 0L1.900-19H5.100L5.500 0z" fill="#c9704a" ${INK}/><path d="M2.700-19V-21H4.300V-19z" fill="#c9704a" ${INK}/><path d="M-4.500 0L-5.300-10H-1.900L-.7 0z" fill="#d98a5e" ${INK}/>`;
const PONTE = `<path d="M-4.400 0Q0-4.600 4.400 0H2.700Q0-2.500-2.700 0z" fill="#e7d0a8" ${INK}/>`;

/** ボローニャの地図のかざり。西に駅、北に丘、まん中に運河、東に二本の塔 */
export const BOLOGNA_SKETCH: Sketch = {
  view: [-26, 72, -29, 11],
  water: [[4.2, 12.8, -29, -4], [4.2, 12.8, 4, 11]],
  marks: [
    { x: -19.5, z: -5, name: '駅', pic: TRENO, at: [0, -7] },
    { x: -10.5, z: -4.6, name: '柱の回廊', pic: PORTICO, at: [0, -11] },
    { x: -0.5, z: -18.4, name: 'ささやきの丸天井', pic: VOLTONE, at: [-1, -11.5] },
    { x: 8.5, z: 0.6, name: '運河', pic: PONTE, at: [0, 5.5] },
    { x: 23.5, z: -7.2, name: '食べ物の市場', pic: TENDA, at: [0, -8] },
    { x: 49.5, z: -8.4, name: '二本の塔', pic: TORRI, at: [0, -21] },
  ],
};
