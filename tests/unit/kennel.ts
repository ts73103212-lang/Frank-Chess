import { readFileSync } from 'node:fs';
import type { DogId } from '../../src/characters/dog';
import { LOOKS } from '../../src/characters/looks';

interface Top {
  scenes: { nodes: number[] }[];
  nodes: { extras?: { v?: number } }[];
}
/** GLB の中の、JSON の部分だけを読む */
const top = (id: DogId): Top => {
  const b = readFileSync(new URL(`../../public/assets/models/${id}.glb`, import.meta.url));
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as Top;
};

/** ゲームに出る犬。looks.ts に書き足すだけで、試験の対象になる */
export const DOGS = Object.keys(LOOKS) as DogId[];
/** そのうち、本番の造形（版2。止まると立ち、動くと4本足になる）の犬 */
export const FURRY = DOGS.filter((id) => {
  const g = top(id);
  return g.nodes[g.scenes[0].nodes[0]].extras?.v === 2;
});
