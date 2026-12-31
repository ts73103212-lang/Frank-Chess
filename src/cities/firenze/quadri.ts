// 絵の中に入る。額ぶちへ寄る → 白くなる → まわりが、筆で描いた景色になる。
// 街の形をまるごとかくして、同じ絵を貼った大きなおわんの中に、机とフランクだけを置く。盤と駒は、いつもと同じ色のまま。
import * as THREE from 'three';
import type { Journey } from '../journey';
import { shot } from '../../world/camera';
import { h, leave } from '../../ui/dom';

/** 絵ごとの色。影、机、画面にうすく重ねる色 */
export const TINT = [
  { shade: '#0c1c46', table: '#41609c', leg: '#2c4780', seat: '#f2c65a', film: '#2f64b4' },
  { shade: '#7a4d10', table: '#c98f3c', leg: '#a56f2a', seat: '#d9482e', film: '#f0b530' },
  { shade: '#5a3350', table: '#e2b7a8', leg: '#c48d86', seat: '#e2557c', film: '#ee88a4' },
] as const;
/** 絵の横と縦が受けもつ角度（度）。上下は、目の高さから同じだけ */
const WIDE = 158, TALL = 78;
/** おわんの大きさ(m)。目は、机の 5 m 手前、高さ 2.2 m */
const R = 13, H = 12, EYE = new THREE.Vector3(0, 2.2, 5);

/** 絵のどこを貼るか。目から見て、ちょうど1枚の絵に見えるように */
export function mapUv(x: number, y: number, z: number): [number, number] {
  const dx = x - EYE.x, dy = y - EYE.y, dz = z - EYE.z, az = Math.atan2(dx, -dz), el = Math.atan2(dy, Math.hypot(dx, dz));
  return [0.5 + THREE.MathUtils.radToDeg(az) / WIDE, 0.52 + THREE.MathUtils.radToDeg(el) / TALL];
}

let live: Quadri | null = null;
export const guarda = (n: 1 | 2 | 3) => (): void => live?.guarda(n);
export const entra = (n: 1 | 2 | 3) => (): void => live?.entra(n);

export class Quadri {
  private group = new THREE.Group();
  private film = h('div', { class: 'firenze-film', 'aria-hidden': 'true' });
  private maps: (THREE.Texture | null)[] = [null, null, null];
  private skin = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  private mats = [0, 1, 2, 3, 4].map(() => new THREE.MeshBasicMaterial({ toneMapped: false }));
  /** 会話の間だけ見せる、盤の模様。解くときは、本物の盤が同じ所に出る */
  private board!: THREE.Mesh;
  private at = 0;
  /** 会話のあいだ、絵の中にいる */
  private inside = 0;
  private timer = 0;

  constructor(private j: Journey) {
    live = this;
    this.group.name = 'firenze-quadro';
    this.group.visible = false;
    this.build();
    j.app.stage.scene.add(this.group);
    j.app.ui.prepend(this.film);
  }

  private build(): void {
    const g = this.group, N = 56, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    // 内がわから順に、床の輪 → 立ち上がり → 壁
    const rings: [number, number][] = [[0, 0], [1.5, 0], [3, 0], [4.6, 0], [6.4, 0], [8.6, 0], [11, 0], [R - 0.6, 0.25], [R, 0.9], [R, 2.2], [R, 4], [R, 7], [R, H]];
    for (const [r, y] of rings) for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r;
      pos.push(x, y, z);
      uv.push(...mapUv(x, y, z));
    }
    // 絵のつぎ目（まうしろ）をまたぐ面は張らない。そこは、どの構図にも入らない
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) {
      const a = k * (N + 1) + i, b = a + N + 1, u = [a, a + 1, b, b + 1].map((q) => uv[q * 2]);
      if (Math.max(...u) - Math.min(...u) < 1) idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const bowl = new THREE.Mesh(geo, this.skin);
    bowl.renderOrder = -10;
    const [shade, table, leg, seat] = this.mats;
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, z = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(0, y, z);
      g.add(o);
      return o;
    };
    g.add(bowl);
    Object.assign(shade, { transparent: true, opacity: 0.32, depthWrite: false });
    for (const [r, z] of [[0.95, 0], [0.42, 1.06]]) add(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), shade, 0.012, z).renderOrder = 1;
    const px = new Uint8Array(64 * 4).map((_, i) => (i % 4 === 3 ? 255 : (((i >> 2) % 8) + (i >> 5)) % 2 ? [232, 208, 160][i % 4] : [150, 90, 58][i % 4])), chk = new THREE.DataTexture(px, 8, 8);
    chk.colorSpace = THREE.SRGBColorSpace;
    chk.needsUpdate = true;
    this.mats[4].map = chk;
    // 机といす。寸法は、街の机（tools/world/kit.py の chess_table）と同じ
    add(new THREE.BoxGeometry(1.2, 0.075, 1.2), table, 0.5375);
    this.board = add(new THREE.PlaneGeometry(0.88, 0.88).rotateX(-Math.PI / 2), this.mats[4], 0.579);
    add(new THREE.CylinderGeometry(0.13, 0.32, 0.5, 14), leg, 0.25);
    add(new THREE.CylinderGeometry(0.22, 0.17, 0.35, 14), leg, 0.175, 1.06);
    add(new THREE.CylinderGeometry(0.19, 0.205, 0.05, 14), seat, 0.374, 1.06);
  }

  private spot(n: number): THREE.Vector3 {
    const v = this.j.app.stage.venue(`quadro${n}`);
    return new THREE.Vector3(v.x, 0, v.z);
  }

  /** 額ぶちへ、カメラを寄せる */
  guarda(n: 1 | 2 | 3): void {
    void this.map(n);
    const { x } = this.spot(n);
    this.j.app.stage.rig.to((tall) => (tall ? shot(x, 2.1, -2.2, x, 1.95, -7, 46) : shot(x, 2.1, -3.0, x, 1.75, -7, 44)), 1.5);
  }

  /** 白い光のむこうで、絵の中へ */
  entra(n: 1 | 2 | 3): void {
    const { app } = this.j, { stage } = app, v = this.spot(n), calm = app.save.data.settings.calm;
    const veil = h('div', { class: `firenze-veil${calm ? ' calm' : ''}`, 'aria-hidden': 'true' });
    app.ui.append(veil);
    app.audio.sfx('idea', { gain: 0.6 });
    if (!calm) stage.rig.to(() => shot(v.x, 2.05, -5.3, v.x, 2.0, -7, 40), 0.5);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.inside = n;
      this.show(n);
      const f = stage.frank;
      f.place(v.x - 1.3, v.z + 0.35, Math.PI - 0.5);
      f.mood = 'surprise';
      stage.rig.to((tall) => (tall ? shot(v.x - 0.55, 1.75, v.z + 6.4, v.x - 0.5, 0.75, v.z - 3, 54) : shot(v.x - 0.2, 1.6, v.z + 4.9, v.x + 0.3, 1.0, v.z - 3, 46)), 0);
      void leave(veil, 700);
    }, 520);
  }

  private async map(n: number): Promise<THREE.Texture> {
    const have = this.maps[n - 1];
    if (have) return have;
    const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/firenze_quadro${n}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.anisotropy = 4;
    return (this.maps[n - 1] = t);
  }

  private show(n: number): void {
    const { app } = this.j, { stage } = app;
    if (n) {
      const c = TINT[n - 1], p = this.spot(n);
      void this.map(n).then((t) => {
        if (this.at !== n) return;
        this.skin.map = t;
        this.skin.needsUpdate = true;
      });
      [c.shade, c.table, c.leg, c.seat].forEach((v, i) => this.mats[i].color.set(v));
      this.group.position.copy(p);
      this.film.style.setProperty('--film', c.film);
    }
    // 出たら、絵を GPU から下ろす（1枚 約5 MB）。また入るときは、手もとの絵から送り直される
    else this.maps.forEach((t) => t?.dispose());
    this.at = n;
    this.group.visible = !!n;
    this.film.classList.toggle('on', !!n);
    stage.world.group.visible = !n;
    app.props.group.visible = !n;
  }

  /** 絵の前の盤を解いている間と、入った会話の間だけ、絵の中 */
  update(): void {
    const { app } = this.j, f = app.stage.frank.root.position;
    let n = 0;
    if (app.mode?.name === 'lesson') {
      this.inside = 0;
      n = [1, 2, 3].find((i) => this.spot(i).distanceTo(f) < 1.9) ?? 0;
    } else if (this.inside) {
      n = this.inside;
      if (app.mode?.name !== 'walk') n = this.inside = 0;
    }
    this.board.visible = app.mode?.name !== 'lesson';
    if (n !== this.at) this.show(n);
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.show(0);
    this.group.removeFromParent();
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    [this.skin, ...this.mats].forEach((m) => m.dispose());
    this.mats[4].map?.dispose();
    this.maps.forEach((t) => t?.dispose());
    this.film.remove();
    if (live === this) live = null;
  }
}
