import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const CUPOLA = `<path d="M-8 0V-5H8V0z" fill="#f1d9ae" ${INK}/><path d="M-8-5C-7-11-3-13 0-13S7-11 8-5z" fill="#cfe6ee" ${INK}/><path d="M0-13V-5M-4.600-11.600L-3-5M4.600-11.600L3-5" stroke="#4f7f74" stroke-width=".6"/>`;
const TRAM = '<rect x="-4" y="-5" width="8" height="4.400" rx=".9" fill="#f2b632" stroke="#7a5528" stroke-width=".5"/><rect x="-3.200" y="-4.200" width="6.400" height="1.700" fill="#fffaf0"/><path d="M0-5L-1.300-6.800H1.300z" fill="none" stroke="#4a3418" stroke-width=".5"/><circle cx="-2" cy="-.4" r=".8" fill="#4a3418"/><circle cx="2" cy="-.4" r=".8" fill="#4a3418"/>';
const PONTE = `<path d="M-6 0Q0-6 6 0H4.200Q0-3.600-4.200 0z" fill="#d9a878" ${INK}/>`;
const GUGLIE = [-10, -6.600, -3.300, 3.300, 6.600, 10].map((x) => `<path d="M${x - 0.9} 0V${-13 + Math.abs(x) * 0.6}L${x} ${-18 + Math.abs(x) * 0.6}L${x + 0.9} ${-13 + Math.abs(x) * 0.6}V0z" fill="#fffaf0" ${INK}/>`).join('');
const DUOMO = `<path d="M-10 0V-7L0-14L10-7V0z" fill="#f4ece0" ${INK}/>${GUGLIE}<path d="M-.8-13L0-23L.8-13z" fill="#fffaf0" ${INK}/><circle cx="0" cy="-24" r="1.300" fill="#f2b632"/><path d="M-1.600 0V-4L0-6L1.600-4V0z" fill="#7c573c"/>`;
const SCHERMO = '<rect x="-4.600" y="-6.500" width="9.200" height="5" rx=".5" fill="#3f8be0" stroke="#2b2545" stroke-width=".7"/><path d="M-3-1.500V0M3-1.500V0" stroke="#2b2545" stroke-width=".8"/>';

/** ミラノの地図のかざり。西にガラスのアーケード、まん中に運河、東に大聖堂 */
export const MILANO_SKETCH: Sketch = {
  view: [-26, 104, -34, 10],
  water: [[31.4, 38.8, -26, 9]],
  marks: [
    { x: -20, z: -2, name: '駅', pic: TRENO, at: [0, 5] },
    { x: -12, z: -11, name: 'アーケード', pic: CUPOLA, at: [0, -8] },
    { x: 23, z: -5, name: '電車', pic: TRAM, at: [0, -6] },
    { x: 35, z: 0, name: '橋', pic: PONTE, at: [0, 6] },
    { x: 67, z: -13, name: '大画面', pic: SCHERMO, at: [-2, -6] },
    { x: 82, z: -18, name: '大聖堂', pic: DUOMO, at: [0, -6] },
  ],
};
