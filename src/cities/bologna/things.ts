// ボローニャの動く物。運河の小窓の戸と、回廊にひびく球の音。
import type * as THREE from 'three';
import type { Journey } from '../journey';

/** 戸が開ききった角度。むこう（北）へ開く */
export const OPEN = 1.95;
let want = 0, angle = 0, here: Journey | null = null;
/** 1 で開ける。0 で閉める */
export const swing = (k: 0 | 1): void => void (want = k);
export function swingDoor(j: Journey): (dt: number) => void {
  here = j;
  want = angle = 0;
  return (dt) => {
    angle += (want * OPEN - angle) * (1 - Math.exp(-4.5 * dt));
    for (const o of j.app.stage.world.part('finestrella')) o.rotation.y = angle;
  };
}

/** 球がはね返ったか。落ちていたのが、上がりはじめたとき */
export const bounced = (was: number, now: number): boolean => was < -1.2 && now > 0.6;
let y = 0, v = 0, t = 0;
/** 屋根の下なので、けった音が少しおくれて返ってくる */
export function echo(ball: THREE.Vector3): void {
  const n = performance.now(), dt = Math.max(1e-3, (n - t) / 1000), vy = (ball.y - y) / dt;
  if (dt < 0.2 && bounced(v, vy)) setTimeout(() => here?.app.audio.sfx('ball_bounce', { gain: 0.16, rate: 0.82 }), 210);
  if (dt > 0.004) [y, v, t] = [ball.y, vy, n];
}
