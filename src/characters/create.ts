import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Dog, DogId } from './dog';
import { FurDog } from './furDog';
import { OldDog, type OldId } from './oldDog';

/** モデルに書かれた版(extras.v)を見て、合う動かし方を選ぶ */
export const createDog = (id: DogId, gltf: GLTF): Dog => ((gltf.scene.children[0].userData as { v?: number }).v === 2 ? new FurDog(id, gltf) : new OldDog(id as OldId, gltf));
