import type { Sketch } from '../../ui/streetmap';

const INK = 'stroke="#7a5528" stroke-width=".5" stroke-linejoin="round"';
const REGGIA = `<path d="M-13 0V-8H13V0z" fill="#f7efdc" ${INK}/><path d="M-4 0V-10H4V0z" fill="#fffaf0" ${INK}/><path d="M-1.300 0V-3a1.300 1.300 0 0 1 2.600 0V0z" fill="#3f6b58"/>${[-11, -8.6, -6.2, 5, 7.4, 9.8].map((x) => `<path d="M${x}-6.200h1.200v2.200h-1.200z" fill="#8a8f98"/>`).join('')}`;
const TRENO = '<rect x="-2.600" y="-5" width="5.200" height="4.600" rx="1" fill="#2f7a5b"/><rect x="-1.900" y="-4.200" width="3.800" height="1.700" fill="#fffaf0"/><circle cx="-1.400" cy="-.2" r=".7" fill="#4a3418"/><circle cx="1.400" cy="-.2" r=".7" fill="#4a3418"/>';
const VETRO = `<path d="M-9 0V-5H9V0z" fill="#e0b797" ${INK}/><path d="M-9-5A9 6 0 0 1 9-5z" fill="#d6eef2" ${INK}/><path d="M-5-9.600V-5M0-11V-5M5-9.600V-5" stroke="#4f7f74" stroke-width=".6"/>`;
const TAZZA = `<path d="M-2.600-6H2.600L1.700 0H-1.700z" fill="#6a3f29" ${INK}/><path d="M-2.600-6H2.600L2.250-3.800H-2.250z" fill="#fffaf0" ${INK}/>`;
const CHIESA = `<path d="M-6 0V-7H6V0z" fill="#f7efdc" ${INK}/><path d="M-4-7V-9.500H4V-7z" fill="#ead9b6" ${INK}/><path d="M-4.400-9.500A4.400 4.600 0 0 1 4.400-9.500z" fill="#6b8b7b" ${INK}/><path d="M0-14V-16" ${INK}/>`;
const MOLE = `<path d="M-5 0V-6H5V0zM-3.800-6V-9H3.800V-6z" fill="#ead9b6" ${INK}/><path d="M-3.600-9C-3.600-14-1.500-17-1-19H1C1.500-17 3.600-14 3.600-9z" fill="#8a949b" ${INK}/><path d="M-1-19V-22H1V-19zM-.5-22L0-30 .5-22z" fill="#fffaf0" ${INK}/>`;
const TRAM = '<rect x="-3.400" y="-4.600" width="6.800" height="4" rx=".8" fill="#2e6b50"/><rect x="-2.700" y="-3.900" width="5.400" height="1.500" fill="#fffaf0"/><path d="M0-4.600L-1.300-6.400H1.300z" fill="none" stroke="#4a3418" stroke-width=".5"/><circle cx="-1.900" cy="-.3" r=".7" fill="#4a3418"/><circle cx="1.900" cy="-.3" r=".7" fill="#4a3418"/>';

/** トリノの地図のかざり。西に王宮、まん中にガラス屋根、東に川と丘。北のはしに、とがった塔 */
export const TORINO_SKETCH: Sketch = {
  view: [-24, 86, -56, 12],
  water: [[44.6, 57, -24, -4.9]],
  marks: [
    { x: 0, z: -18.6, name: '王宮', pic: REGGIA, at: [0, -13] },
    { x: -17, z: -11, name: '駅', pic: TRENO, at: [-1, -7.5] },
    { x: 35, z: -7, name: 'ガラス屋根', pic: VETRO, at: [0, -14] },
    { x: 29, z: 8, name: '喫茶店', pic: TAZZA, at: [9, -1] },
    { x: 50.5, z: 6.5, name: '電車', pic: TRAM, at: [0, 5] },
    { x: 78.5, z: -26, name: '丘の教会', pic: CHIESA, at: [0, -19] },
    { x: 60, z: -44, name: '塔', pic: MOLE, at: [-7, -4] },
  ],
};
