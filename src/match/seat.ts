// 盤をはさんで、2匹がすわる。石のテーブルの寸法はどこも庭と同じなので、構図は庭のものを平行に動かすだけでよい。
import * as THREE from 'three';
import type { Dog } from '../characters/dog';
import type { Square } from '../chess/types';
import type { Foe } from '../data/foes';
import type { App } from '../game/app';
import { shot, type ShotFn } from '../world/camera';
import type { Venue } from '../world/townmap';
import { boardAt, type Table } from './table';

/** 盤の中心から、いすの中心まで(m)。tools/world/plan.py の SEAT_GAP と同じ */
const GAP = 1.06;
const FRANK_Y = 0.295;

/** 2匹が向かい合ってすわる、はじまりの構図。床の盤では、盤の前に立つフランクを少し高くから見る */
export const seatedShot = (v: Venue): ShotFn => {
  const { x, z, sq } = v;
  if (v.kind === 'floor') return (portrait) => (portrait ? shot(x + 2.6 * sq, 2.1 + 1.3 * sq, z + 11 * sq, x + 0.2 * sq, 0.2, z - 0.4 * sq, 52) : shot(x + 5 * sq, 1.8 + sq, z + 9.4 * sq, x + 0.6 * sq, 0.3, z + 0.6 * sq, 44));
  return (portrait) => (portrait ? shot(x + 1.1, 1.5, z + 2.73, x - 0.4, 0.84, z - 0.25, 58) : shot(x + 1.55, 1.45, z + 2.95, x - 0.1, 0.84, z - 0.05, 44));
};

/** 席につかせる。foe が無ければ、フランクだけ（兄の書き置きの問題）。相手は、先に stage.bring で呼んでおく */
export function seatDogs(app: App, v: Venue, foe: Foe | null, frank = true): Dog | null {
  const f = app.stage.frank, d = foe && app.stage.actor(foe.id), table = v.kind === 'table';
  f.stopShot();
  if (table) f.place(v.x, v.z + GAP, Math.PI, FRANK_Y);
  else f.place(v.x, v.z + 5.2 * v.sq, Math.PI);
  f.setPose(table ? 'sit_idle' : 'idle', 0);
  f.mood = 'smile';
  f.setVisible(frank);
  if (d && foe) {
    d.stopShot();
    d.place(v.x, v.z - GAP, 0, foe.seatY);
    d.setPose('sit_idle', 0);
    d.mood = 'smile';
    d.setVisible(true);
    d.lookAt = f;
  }
  // 兄のいない席に、兄を残さない
  if (foe?.id !== 'daniele') app.stage.daniele.setVisible(false);
  f.lookAt = d ?? boardAt(v);
  app.stage.ball.visible = false;
  app.stage.shadowFocus = table ? boardAt(v) : null;
  return d;
}

const eye = new THREE.Vector3();
/** 相手が盤のマスを見る。顔はこちらへ向けたまま、目だけを落とす（頭を下げると、上からは頭頂しか見えない） */
export function watchBoard(app: App, d: Dog | null, table: Table, sq: Square): void {
  if (!d) return;
  const p = table.b3.world(sq, 0.5);
  d.gaze = [Math.max(-0.3, Math.min(0.3, (p.x - d.root.position.x) * 0.6)), -0.3];
  d.lookAt = eye.copy(p).lerp(app.stage.rig.cam.position, 0.5);
}
/** 相手が顔を上げて、こちらを見る */
export function meetEyes(app: App, d: Dog | null): void {
  if (!d) return;
  d.gaze = null;
  d.lookAt = eye.copy(app.stage.rig.cam.position);
}
/** 席を立つ。目線と影を元へ戻す */
export function leaveSeats(app: App, d: Dog | null): void {
  const f = app.stage.frank;
  f.setVisible(true);
  f.lookAt = null;
  if (d) d.lookAt = d.gaze = null;
  app.stage.ball.visible = true;
  app.stage.shadowFocus = null;
}
