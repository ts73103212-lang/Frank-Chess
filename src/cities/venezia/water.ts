// 水の上の物。ゴンドラとランタンをゆっくりゆらし、橋の上のリーノに手をふらせ、読書台と船着き場では木の足音にする。
import type * as THREE from 'three';
import type { Journey } from '../journey';

let time = 0;
/** 時刻 t(秒) の、i 番めの舟の [高さ(m), 横のゆれ(rad), 縦のゆれ(rad)] */
export function bob(t: number, i: number): [number, number, number] {
  const a = t * (0.9 + (i % 3) * 0.13) + i * 1.9;
  return [Math.sin(a) * 0.035 + Math.sin(a * 0.43 + 1) * 0.02, Math.sin(a * 0.8 + 0.6) * 0.035, Math.sin(a * 0.57) * 0.014];
}
/** 板の床の上か（本の階段と読書台、船着き場） */
export const onWood = (x: number, z: number): boolean => (x > 73.6 && z > -5.3) || (x > 42.4 && x < 51.8 && z < -7.2) || (x > 43.4 && x < 48.2 && z < -4.2);
/** この近さ(m)で、リーノが気づいて手をふる。はなれるまで、もう一度はしない */
export const WAVE = 7.5, FORGET = 11;

let here: Journey | null = null, by = 0, bv = 0, bt = 0;
/** 船着き場で球がはねたら、板の音を重ねる。落ちていたのが、上がりはじめたとき */
export const bounced = (was: number, now: number): boolean => was < -1.2 && now > 0.6;
export function deck(ball: THREE.Vector3): void {
  const n = performance.now(), dt = Math.max(1e-3, (n - bt) / 1000), v = (ball.y - by) / dt;
  if (dt < 0.2 && ball.y < 0.6 && bounced(bv, v)) here?.app.audio.sfx('venezia_deck', { gain: 0.5, rate: 0.8 });
  if (dt > 0.004) [by, bv, bt] = [ball.y, v, n];
}

export function water(j: Journey): { update(dt: number): void; dispose(): void } {
  here = j;
  const { app } = j, { world } = app.stage, was = new Map<THREE.Object3D, [number, number, number]>();
  let waved = false, last = 0;
  const sway = (name: string, i: number, k: number): void => {
    for (const o of world.part(name)) {
      let p = was.get(o);
      if (!p) was.set(o, (p = [o.position.y, o.rotation.x, o.rotation.z]));
      const [y, r, q] = bob(time, i);
      o.position.y = p[0] + y * k;
      o.rotation.x = p[1] + r;
      o.rotation.z = p[2] + q;
    }
  };
  return {
    update(dt) {
      const calm = app.save.data.settings.calm;
      time += calm ? 0 : dt;
      last += dt;
      if (last > 1 / 40) {
        last = 0;
        for (let i = 0; i < 9; i++) sway(`barca${i}`, i, 1);
        for (let i = 0; i < 5; i++) sway(`lume${i}`, i + 3, 0);
      }
      if (app.mode?.name !== 'walk') return;
      const r = app.stage.actor('rino'), f = app.stage.frank.root.position;
      if (!r?.root.visible) return;
      const d = Math.hypot(r.root.position.x - f.x, r.root.position.z - f.z);
      if (d > FORGET) waved = false;
      else if (d < WAVE && !waved && d > 2.4) {
        waved = true;
        r.play('cheer');
      }
    },
    dispose: () => {
      if (here === j) here = null;
    },
  };
}
