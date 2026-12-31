// 仲間の輪。3匹がそろったら、広場のねこたちが2頭の馬の前に集まって、リフティングを見物する。ラリーが続くと、旗と洗たく物が大きくゆれる。
import * as THREE from 'three';
import { AlleyCats, type AlleyPlace } from '../../characters/alleyCats';
import { AssetScope } from '../../core/assets';
import { shared } from '../../world/shaders';
import type { Journey } from '../journey';

/** リフティングのまん中 */
export const RING = { x: 0, z: -32.6 };
/** 見物のねこ。まん中から 3.2 m より外、縦の画面にも入る奥のほう */
export const SEATS: readonly AlleyPlace[] = [
  { kind: 'sit', x: -2.35, z: -35.6, yaw: 0.45, size: 1.15 },
  { kind: 'loaf', x: -0.95, z: -36.3, yaw: 0.15, size: 1.15 },
  { kind: 'sit', x: 0.85, z: -36.35, yaw: -0.12, size: 1.1 },
  { kind: 'loaf', x: 2.3, z: -35.7, yaw: -0.5, size: 1.15 },
  { kind: 'sit', x: 3.75, z: -34.3, yaw: -0.95, size: 1.1 },
];
/** 続いた回数 → 風の強さ */
export const gust = (n: number): number => 1 + Math.min(n, 12) * 0.28;

let rally = 0, was = 0, vy = 0, still = 0;
/** 球が落ちてから、また上がったら1回。地面ではねたら、はじめから */
export function watch(dt: number, ball: THREE.Vector3): void {
  const v = dt > 0 ? (ball.y - was) / dt : 0;
  if (ball.y < 0.16) rally = 0;
  else if (vy < -0.4 && v > 0.4) rally++;
  still = 0;
  was = ball.y;
  vy = v;
}

export function ring(j: Journey): { update(dt: number): void; dispose(): void } {
  const { world, scene } = j.app.stage;
  let cats: AlleyCats | null = null, scope: AssetScope | null = null, fur = -1;
  const eye = new THREE.Vector3();
  const drop = () => {
    cats?.dispose();
    scope?.dispose();
    cats = scope = null;
  };
  return {
    update(dt) {
      if ((still += dt) > 1.5) rally = 0;
      shared.uWind.value += ((j.app.save.data.settings.calm ? 1 : gust(rally)) - shared.uWind.value) * Math.min(1, dt * 1.6);
      const ball = j.city.tasks.find((t) => t.id === 'ball');
      const on = world.isOpen('plebiscito') && !!ball?.needs?.every((n) => j.has(n));
      if (on && !scope) {
        const mine = (scope = new AssetScope('napoli-ring'));
        void mine.model('models/cats.glb').then((g) => {
          if (scope !== mine) return;
          cats = new AlleyCats(g, SEATS);
          fur = -1;
          scene.add(cats.root);
        }, () => scope === mine && (scope = null));
      } else if (!on && scope) drop();
      if (!cats) return;
      cats.root.visible = world.shown('plebiscito');
      if (!cats.root.visible) return;
      const { plain, coat, frank } = j.app.stage, n = plain ? 0 : coat === 'low' ? 2 : 5;
      if (n !== fur) cats.setFur((fur = n));
      cats.lookAt = still < 0.5 ? eye.set(RING.x, was, RING.z) : eye.set(frank.root.position.x, 0.6, frank.root.position.z);
      for (const c of cats.cats) c.sunVis.value = 0.12 + 0.88 * world.sunAt(c.root.position.x, c.root.position.z, 0.2);
      cats.update(dt);
    },
    dispose() {
      drop();
      shared.uWind.value = 1;
    },
  };
}
