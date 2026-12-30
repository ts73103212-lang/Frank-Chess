import type { DogId } from '../../src/characters/dog';
import { LOOKS } from '../../src/characters/looks';

/** ゲームに出る犬。looks.ts に書き足すだけで、試験の対象になる */
export const DOGS = Object.keys(LOOKS) as DogId[];
