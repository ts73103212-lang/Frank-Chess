import * as THREE from 'three';
import { AlleyCats, type AlleyKind } from '../characters/alleyCats';
import { AssetScope } from '../core/assets';
import { damp } from '../core/math';
import type { AreaName } from './townmap';
import type { Stage } from './stage';

/** 石の上でくつろぐ、街のねこ。at は見取り図の点の名前 */
const SPOTS: readonly { at: string; kind: AlleyKind; yaw: number }[] = [
  { at: 'cat1', kind: 'loaf', yaw: 0.35 },
  { at: 'cat2', kind: 'sit', yaw: 0.9 },
  { at: 'cat3', kind: 'sleep', yaw: 0.2 },
];
const HOME: AreaName = 'arena';
/** 毛の層。遠くの小さなねこなので、犬よりずっと少なくてよい */
const FUR = 6;

/** 場所が開いたら呼び、手放されたら帰す。いなくても遊べるので、読めなければ、つぎに開いたときにためす */
export class Strays {
  private cats: AlleyCats | null = null;
  private scope: AssetScope | null = null;
  private fur = -1;
  private eye = new THREE.Vector3();

  constructor(private stage: Stage) {}

  sync(): void {
    const { rome, scene, gfx, rig } = this.stage, open = rome.isOpen(HOME) && SPOTS.every((s) => rome.hasPoint(s.at));
    if (open === !!this.scope) return;
    if (!open) return this.clear();
    const mine = (this.scope = new AssetScope('strays'));
    void mine.model('models/cats.glb').then(async (g) => {
      if (this.scope !== mine) return;
      const c = new AlleyCats(g, SPOTS.map((s) => ({ kind: s.kind, yaw: s.yaw, ...rome.point(s.at) })));
      c.root.visible = false;
      this.fur = -1;
      await gfx.renderer.compileAsync(c.root, rig.cam, scene).catch(() => undefined);
      if (this.scope !== mine) return c.dispose();
      this.cats = c;
      scene.add(c.root);
    }, () => this.scope === mine && (this.scope = null));
  }

  update(dt: number): void {
    const c = this.cats, { rome, frank, gfx, plain } = this.stage;
    if (!c) return;
    c.root.visible = rome.shown(HOME);
    if (!c.root.visible) return;
    const n = plain ? 0 : gfx.quality === 'low' ? 3 : FUR, k = damp(9, dt);
    if (n !== this.fur) c.setFur((this.fur = n));
    const p = frank.root.position;
    c.lookAt = frank.root.visible ? this.eye.set(p.x, p.y + 0.6, p.z) : null;
    for (const x of c.cats) {
      const q = x.root.position;
      x.sunVis.value += (0.12 + 0.88 * rome.sunAt(q.x, q.z, q.y + 0.2) - x.sunVis.value) * k;
    }
    c.update(dt);
  }

  private clear(): void {
    this.cats?.dispose();
    this.scope?.dispose();
    this.cats = this.scope = null;
  }
  dispose(): void {
    this.clear();
  }
}
