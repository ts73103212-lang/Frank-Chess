import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const PIZZA = `<path d="M-3.200-4.600Q0-6.400 3.200-4.600L0 1.400z" fill="#f4b63f" ${INK}/><circle cx="-.9" cy="-3.300" r=".8" fill="#d3372a"/><circle cx="1" cy="-3" r=".8" fill="#d3372a"/><circle cx="0" cy="-1.200" r=".6" fill="#3f8a3c"/>`;
const CHIESA = `<path d="M-6 0V-5.500H6V0z" fill="#f7efdc" ${INK}/><path d="M-4-7.500a4 4 0 0 1 8 0z" fill="#a9b3b9" ${INK}/><path d="M-4.600-7.500H4.600V-5.500H-4.600z" fill="#ead9b6" ${INK}/><path d="M-4.500-.4V-4.600M-2.700-.4V-4.600M-.9-.4V-4.600M.9-.4V-4.600M2.700-.4V-4.600M4.500-.4V-4.600" stroke="#8a5f34" stroke-width=".6"/>`;
const CASTELLO = `<path d="M-6 0V-6H4V0z" fill="#e6c48c" ${INK}/><path d="M3-0V-9H9V0z" fill="#dba878" ${INK}/><path d="M-2.600 0V-2.800a1.600 1.600 0 0 1 3.200 0V0z" fill="#8a5f34"/><path d="M-6-6v-1.200h1.400V-6h1.400v-1.200h1.400V-6h1.400v-1.200H1V-6" fill="#e6c48c" ${INK}/>`;
const TUBO = `<path d="M-2.200 0L0-3.600 2.200 0M0-3.600V0" stroke="#6b4629" stroke-width=".7" fill="none"/><path d="M-3-3.200L2.600-6.200l1 1.900L-2.200-2z" fill="#e0a83c" ${INK}/>`;

/** ナポリの地図のかざり。南に駅、北に馬の広場、北東に海と卵城 */
export const NAPOLI_SKETCH: Sketch = {
  view: [-20, 50, -60, 8],
  water: [[23, 32.2, -60, -36.2], [39.4, 50, -60, -36.2], [32.2, 39.4, -60, -49]],
  marks: [
    { x: -11.6, z: -8.6, name: '駅', pic: TRENO, at: [0, -7.5] },
    { x: -5, z: -9.4, name: 'ピザ窯', pic: PIZZA, at: [-1, -8] },
    { x: 0, z: -44.5, name: '馬の広場', pic: CHIESA, at: [0, -14] },
    { x: 28.6, z: -36, name: '望遠鏡', pic: TUBO, at: [-1, -8.5] },
    { x: 37, z: -49.4, name: '卵城', pic: CASTELLO, at: [0, -11] },
  ],
};
