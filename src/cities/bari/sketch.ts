import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const CHIESA = `<path d="M-6 0V-9L0-13 6-9V0z" fill="#f7efdc" ${INK}/><path d="M-9 0V-11H-6V0zM6 0V-10H9V0z" fill="#ead9b6" ${INK}/><path d="M-1.400 0V-3.600a1.400 1.400 0 0 1 2.800 0V0z" fill="#8a5f34"/><circle cy="-8.300" r="1.200" fill="#8a5f34"/>`;
const CASTELLO = `<path d="M-12 0V-7H12V0z" fill="#e6c48c" ${INK}/><path d="M-14 0V-11H-8.500V0zM8.500 0V-11H14V0z" fill="#dba878" ${INK}/><path d="M-4 0V-9.500H4V0z" fill="#ead9b6" ${INK}/>`;
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const TENDA = `<path d="M-3 0V-3H3V0z" fill="#fffaf0" ${INK}/><path d="M-3.800-3H3.800L2.900-5.600H-2.900z" fill="#1583a8"/>`;
const BARCA = `<path d="M-5-2H5L3.400 1.200H-3.400z" fill="#d9542b" ${INK}/><path d="M0-2V-9L4.500-3.200H0" fill="#fffaf0" ${INK}/>`;
const FARO = `<path d="M0 0V-6" stroke="#4a3418" stroke-width=".8"/><circle cy="-7" r="1.300" fill="#f4b63f" ${INK}/><path d="M6 0V-6" stroke="#4a3418" stroke-width=".8"/><circle cx="6" cy="-7" r="1.300" fill="#f4b63f" ${INK}/>`;

/** バーリの地図のかざり。北は海、西に駅、東に港 */
export const BARI_SKETCH: Sketch = {
  view: [-20, 75, -52, 24],
  water: [[-20, 75, -52, -27], [-20, 12.5, -27.2, -6.2], [48.8, 75, -27.2, -6.8]],
  marks: [
    { x: -14.6, z: -6, name: '駅', pic: TRENO, at: [0, -7] },
    { x: 0, z: -6.4, name: '海岸通り', pic: FARO, at: [3, -10] },
    { x: 28.5, z: -11.5, name: '聖ニコラ教会', pic: CHIESA, at: [0, -16] },
    { x: 41.5, z: -8.5, name: '市場', pic: TENDA, at: [1, -8] },
    { x: 60, z: -30, name: 'スヴェヴォ城', pic: CASTELLO, at: [-2, -14] },
    { x: 66, z: -11, name: '古い港', pic: BARCA, at: [0, -11] },
  ],
};
