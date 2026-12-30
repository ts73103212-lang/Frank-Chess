import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Cat } from './cat';
import type { Dog, DogId } from './dog';
import { FurDog } from './furDog';

/** 読み込んだモデルから、犬（または、すわった猫）を1匹作る */
export const createDog = (id: DogId, gltf: GLTF): Dog => (id === 'tito' || id === 'adriano' ? new Cat(id, gltf) : new FurDog(id, gltf));
