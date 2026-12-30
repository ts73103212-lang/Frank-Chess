import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Dog, DogId } from './dog';
import { FurDog } from './furDog';

/** 読み込んだモデルから、犬を1匹作る */
export const createDog = (id: DogId, gltf: GLTF): Dog => new FurDog(id, gltf);
