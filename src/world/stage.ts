import * as THREE from 'three';
import { AssetScope } from '../core/assets';
import type { Gfx, Quality } from '../core/gfx';
import { damp } from '../core/math';
import { createDog } from '../characters/create';
import { type Dog, CASTER_LAYER } from '../characters/dog';
import { dogLook } from '../characters/materials';
import { BALL_R, ballTexture } from './ball';
import { CameraRig, FollowCamera } from './camera';
import { NavGrid } from './nav';
import { Rome } from './rome';
import { floorShared, shared } from './shaders';
import { DropShadow } from './shadow';
import { DOG_RADIUS } from './walker';

/** 毛の細かさ（重ねる層の数）。画質の設定ごとの上限で、小さく映る間はさらに減る */
export const FUR: Record<Quality, number> = { low: 0, mid: 12, auto: 24, high: 24 };
/** 画質「自動」で重いとき、描く細かさが k 割に下がったら毛を何枚にするか。毛は同じ場所を何度も塗るので、画素より速く減らす（半分の細かさで4分の1） */
export const furFor = (q: Quality, k: number): number => Math.round(FUR[q] * Math.max(0, 1.5 * k - 0.5));

/** 街・犬・光をまとめ、毎こま描く舞台。場面ごとの処理(歩く・指す・蹴る)は外から操作する */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly follow = new FollowCamera();
  readonly shadow: DropShadow;
  rome!: Rome;
  frank!: Dog;
  daniele!: Dog;
  nav!: NavGrid;
  ball!: THREE.Mesh;
  private ballVis = { value: 1 };
  private common: AssetScope;
  private hemi = new THREE.HemisphereLight('#dfeaff', '#c79a6a', 1.75);
  private sun = new THREE.DirectionalLight('#ffe2b8', 2.7);
  /** 影の中心。既定は主人公 */
  shadowFocus: THREE.Vector3 | null = null;
  time = 0;
  /** 光の粒 */
  private motes: THREE.Points | null = null;
  private view = new THREE.Frustum();
  private viewM = new THREE.Matrix4();
  private reach = new THREE.Sphere(new THREE.Vector3(), 1.7);

  constructor(
    readonly gfx: Gfx,
    private lowRes: boolean,
  ) {
    this.common = new AssetScope('common', lowRes);
    this.shadow = new DropShadow(!lowRes);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.scene.matrixWorldAutoUpdate = true;
  }

  async load(onProgress?: (k: number) => void): Promise<void> {
    const parts = [0, 0, 0];
    const tick = (i: number, k: number) => {
      parts[i] = Math.max(parts[i], k);
      onProgress?.(parts[0] * 0.6 + parts[1] * 0.2 + parts[2] * 0.2);
    };
    this.rome = new Rome(this.gfx.renderer.capabilities.getMaxAnisotropy(), this.lowRes, (d, t) => tick(0, d / Math.max(t, 12)));
    const [, gf, gd] = await Promise.all([
      this.rome.load(),
      this.common.model('models/frank.glb').then((g) => (tick(1, 1), g)),
      this.common.model('models/daniele.glb').then((g) => (tick(2, 1), g)),
    ]);
    this.frank = createDog('frank', gf);
    this.daniele = createDog('daniele', gd);
    this.scene.background = this.rome.skyColor;
    this.sun.position.copy(this.rome.sun).multiplyScalar(10);
    this.scene.add(this.rome.group, this.frank.root, this.daniele.root);
    this.nav = new NavGrid({ x0: -8, x1: 32, z0: -8, z1: 5.4 }, this.rome.colliders, DOG_RADIUS);
    const bm = new THREE.MeshLambertMaterial({ map: ballTexture(this.lowRes ? 256 : 512) });
    bm.onBeforeCompile = (s) => {
      s.uniforms.uSunVis = this.ballVis;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSunVis;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= uSunVis;');
    };
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 28, 18), bm);
    this.ball.name = 'ball';
    this.ball.layers.enable(CASTER_LAYER);
    this.scene.add(this.ball);
    this.motes = this.makeMotes();
    this.scene.add(this.motes);
    onProgress?.(1);
  }

  /** 日なたに浮かぶ細かな光の粒。1回の描画で済む */
  private makeMotes(): THREE.Points {
    const n = 46, p = new Float32Array(n * 3), s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      p[i * 3] = Math.random();
      p[i * 3 + 1] = Math.random();
      p[i * 3 + 2] = Math.random();
      s[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uCenter: { value: new THREE.Vector3() }, uPx: { value: 1 } },
      vertexShader: `attribute float seed; uniform float uTime, uPx; uniform vec3 uCenter; varying float a;
        void main() {
          vec3 b = vec3( 13.0, 3.6, 11.0 );
          vec3 d = vec3( uTime * ( 0.10 + seed * 0.12 ), uTime * ( 0.03 + 0.05 * seed ), uTime * 0.06 * ( seed - 0.3 ) );
          vec3 p = fract( position + ( d - uCenter ) / b ) * b - b * vec3( 0.5, 0.0, 0.5 );
          p.x += sin( uTime * ( 0.4 + seed ) + seed * 40.0 ) * 0.25; p.y += 0.15;
          vec4 w = vec4( p + vec3( uCenter.x, 0.0, uCenter.z ), 1.0 );
          vec4 v = viewMatrix * w; gl_Position = projectionMatrix * v;
          a = ( 0.35 + 0.65 * pow( 0.5 + 0.5 * sin( uTime * ( 0.8 + seed * 1.7 ) + seed * 60.0 ), 2.0 ) ) * smoothstep( 1.5, 4.0, - v.z );
          gl_PointSize = uPx * ( 0.6 + seed * 0.9 ) * 26.0 / max( - v.z, 1.0 );
        }`,
      fragmentShader: `varying float a; void main() { float d = length( gl_PointCoord - 0.5 ) * 2.0; float k = exp( - d * d * 5.0 ) * a * 0.6; if ( k < 0.02 ) discard; gl_FragColor = vec4( vec3( 1.0, 0.92, 0.72 ) * k, k ); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const o = new THREE.Points(g, m);
    o.frustumCulled = false;
    o.renderOrder = 5;
    return o;
  }

  setBallSun(dt: number): void {
    const p = this.ball.position;
    this.ballVis.value += (this.rome.sunAt(p.x, p.z, p.y) - this.ballVis.value) * damp(16, dt);
  }

  update(dt: number): void {
    this.time += dt;
    shared.uTime.value = this.time % 3600;
    shared.uShake.value.w *= Math.exp(-3.4 * dt);
    const blobs = floorShared.uBlob.value;
    [this.frank, this.daniele].forEach((d, i) => {
      d.update(dt);
      const p = d.root.position;
      const v = this.rome.sunAt(p.x, p.z, 0.55 + p.y);
      d.sunVis.value += ((0.12 + 0.88 * v) - d.sunVis.value) * damp(9, dt);
      blobs[i].set(p.x, p.z, 0.34, d.root.visible ? 0.62 * Math.exp(-p.y * 3.2) : 0);
    });
    const b = this.ball.position;
    this.setBallSun(dt);
    const h = Math.max(0, b.y - BALL_R);
    blobs[2].set(b.x, b.z, BALL_R * (1.05 + h * 0.5), this.ball.visible ? 0.62 * Math.exp(-h * 1.6) : 0);
  }

  render(dt: number): void {
    const { gfx, rig } = this;
    rig.update(dt, gfx.width, gfx.height);
    const c = rig.cam.position;
    this.rome.update(this.frank.root.position.x, c.x);
    dogLook.sunView.value.copy(this.rome.sun).transformDirection(rig.cam.matrixWorldInverse);
    // 画面に入らない犬は描かない。影が画面へ伸びる分だけ、広めに見る
    this.view.setFromProjectionMatrix(this.viewM.multiplyMatrices(rig.cam.projectionMatrix, rig.cam.matrixWorldInverse));
    for (const d of [this.frank, this.daniele]) {
      this.reach.center.copy(d.root.position).setY(d.root.position.y + 0.6);
      d.setOutside(!this.view.intersectsSphere(this.reach));
      d.setFur(furFor(gfx.quality, gfx.fineness));
      d.fit((gfx.height * gfx.scale) / (2 * Math.tan(THREE.MathUtils.degToRad(rig.cam.fov / 2)) * Math.max(0.5, c.distanceTo(this.reach.center))));
    }
    const f = this.shadowFocus ?? this.frank.root.position;
    // 影は太陽と反対側へ伸びるので、絵の中心も少しそちらへずらす
    this.shadow.render(gfx.renderer, this.scene, f.x - this.rome.sun.x * 0.7, f.z - this.rome.sun.z * 0.7, this.rome.sun);
    if (this.motes) {
      const u = (this.motes.material as THREE.ShaderMaterial).uniforms;
      (u.uCenter.value as THREE.Vector3).copy(f);
      u.uPx.value = gfx.scale * (gfx.height / 844);
    }
    gfx.renderer.render(this.scene, rig.cam);
  }

  /** 床の盤に光をともす。強さは update のたびに消えていく */
  private glowV = new Float32Array(64 * 3);
  glow(file: number, rank: number, color: THREE.Color, k = 1): void {
    const i = ((7 - rank) * 8 + file) * 3;
    this.glowV[i] = Math.max(this.glowV[i], color.r * k);
    this.glowV[i + 1] = Math.max(this.glowV[i + 1], color.g * k);
    this.glowV[i + 2] = Math.max(this.glowV[i + 2], color.b * k);
  }
  updateGlow(dt: number): void {
    const d = this.rome.glow.image.data as Uint8Array, e = Math.exp(-2.6 * dt);
    let any = false;
    for (let i = 0; i < 64; i++)
      for (let c = 0; c < 3; c++) {
        const v = (this.glowV[i * 3 + c] *= e);
        const b = Math.min(255, v * 255) | 0;
        if (d[i * 4 + c] !== b) {
          d[i * 4 + c] = b;
          any = true;
        }
      }
    if (any) this.rome.glow.needsUpdate = true;
  }

  dispose(): void {
    this.rome.dispose();
    this.frank.dispose();
    this.daniele.dispose();
    this.shadow.dispose();
    this.common.dispose();
  }
}
