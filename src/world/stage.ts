import * as THREE from 'three';
import { AssetScope } from '../core/assets';
import type { Gfx } from '../core/gfx';
import type { Fur } from '../core/save';
import { damp } from '../core/math';
import { hurry } from '../core/pictures';
import { createDog, modelOf } from '../characters/create';
import { isCat, mobOf } from '../characters/coat';
import { type Dog, type DogId, CASTER_LAYER } from '../characters/dog';
import { dogLook } from '../characters/materials';
import { BALL_R, ballTexture } from './ball';
import { CameraRig, FollowCamera } from './camera';
import { NavGrid } from './nav';
import { type Ahead, type Pick, World } from './world';
import { floorShared, shared } from './shaders';
import { Monocle } from './monocle';
import { DropShadow } from './shadow';
import { LIGHTS } from './lights';
import { type AreaName, islands, type LightName, type Venue, type VenueId } from './townmap';
import { DOG_RADIUS } from './walker';

/** 見えない所で1回描いておくときの、物と光を選ぶ層。影絵の本番には光が入らないので、そちらは光の無い層で */
const PRIME = 5, PRIME_SHADE = 6;
/** 毛の細かさ（重ねる層の数）。設定ごとの上限で、小さく映る間はさらに減る */
export const FUR: Record<Fur, number> = { low: 0, mid: 12, high: 24 };
/** 画質「自動」で重いとき、描く細かさが k 割に下がったら毛を何枚にするか。毛は同じ場所を何度も塗るので、画素より速く減らす（半分の細かさで4分の1） */
/** plain は、会話とリフティングの間。顔が大きく映って重くなるので、「軽い」の描き方にする */
export const furFor = (f: Fur, k: number, plain = false): number => (plain ? FUR.low : Math.round(FUR[f] * Math.max(0, 1.5 * k - 0.5)));


/** 街・犬・光をまとめ、毎こま描く舞台。場面ごとの処理(歩く・指す・蹴る)は外から操作する */
/** 一番星。兄のうしろ、北の空の高い所に、ひとつだけ */
function firstStar(): THREE.Points {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#ffffff');
  r.addColorStop(0.16, '#fff6dcee');
  r.addColorStop(0.36, '#dfe8ff44');
  r.addColorStop(1, '#dfe8ff00');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const p = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-8, 17, -46], 3)), new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 15, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  p.frustumCulled = false;
  p.renderOrder = -8;
  return p;
}

export class Stage {
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  follow = new FollowCamera();
  /** 毛を「軽い」で描く間（会話とリフティング） */
  plain = false;
  /** 設定の「毛の細かさ」 */
  fur: Fur = 'low';
  readonly shadow: DropShadow;
  world!: World;
  frank!: Dog;
  daniele!: Dog;
  /** 兄の銀のモノクル。かけるまでは、どこにも出ない */
  readonly lens = new Monocle();
  /** 場所を読みこんだ・手放した。置き物が、よける物を足し引きする所（道の地図は、このあと作り直す） */
  onTown: (() => void) | null = null;
  /** 街の道。歩いてつながっていない場所（城の上のテラスなど）は、別の地図 */
  private roads: { areas: Set<AreaName>; nav: NavGrid }[] = [];
  /** 街を替える前と後。置き物の側が、片づけと支度をする */
  onCity: { leave: () => void; arrive: () => void } | null = null;
  /** 兄弟のほかの出演者。いまいる場所の分だけを読む */
  private cast = new Map<DogId, Dog>();
  private casting = new Map<DogId, Promise<Dog>>();
  private lit: LightName | null = null;
  ball!: THREE.Mesh;
  private ballVis = { value: 1 };
  private common: AssetScope;
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  /** 影の中心。既定は主人公 */
  shadowFocus: THREE.Vector3 | null = null;
  time = 0;
  /** 光の粒 */
  private motes: THREE.Points | null = null;
  private view = new THREE.Frustum();
  private viewM = new THREE.Matrix4();
  /** 街の座標のままで置く物を、ここへ入れる（建物・盤・ねこ・道しるべ）。フランクが坂を登ると、これがまるごと下がる */
  readonly land = new THREE.Group();
  private eye = new THREE.Vector3();
  private reach = new THREE.Sphere(new THREE.Vector3(), 1.7);

  constructor(
    readonly gfx: Gfx,
    private lowRes: boolean,
  ) {
    this.common = new AssetScope('common', lowRes);
    this.shadow = new DropShadow(!lowRes);
    this.land.name = 'land';
    // 光も層で選ばれる。いっしょに入れておかないと、別の描き方が用意されてしまう
    for (const l of [this.hemi, this.sun]) l.layers.enable(PRIME);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.land);
    this.scene.matrixWorldAutoUpdate = true;
  }

  async load(onProgress?: (k: number) => void): Promise<void> {
    const parts = [0, 0, 0];
    const tick = (i: number, k: number) => {
      parts[i] = Math.max(parts[i], k);
      onProgress?.(parts[0] * 0.6 + parts[1] * 0.2 + parts[2] * 0.2);
    };
    this.world = new World(this.gfx.renderer, this.lowRes, (d, t) => tick(0, d / Math.max(t, 12)));
    this.world.prepare = (o) => this.gfx.renderer.compileAsync(o, this.rig.cam, this.scene);
    this.world.prime = (list) => this.prime(list);
    this.follow = new FollowCamera(this.world.zones, (x, z) => this.rise(x, z));
    this.world.onLeave = () => {
      this.onCity?.leave();
      for (const id of [...this.cast.keys()]) this.dismiss(id);
    };
    this.world.onArrive = () => {
      const { colliders, zones, town } = this.world;
      this.roads = islands(town.zones).map(({ areas, b }) => ({ areas, nav: new NavGrid(b, colliders, DOG_RADIUS, zones) }));
      this.onCity?.arrive();
    };
    this.world.onTown = () => {
      this.onTown?.();
      this.roads.forEach((r) => r.nav.rebuild());
    };
    const [, gf, gd] = await Promise.all([
      this.world.load(),
      this.common.model('models/frank.glb', true).then((g) => (tick(1, 1), g)),
      this.common.model('models/daniele.glb', true).then((g) => (tick(2, 1), g)),
    ]);
    this.frank = createDog('frank', gf);
    this.daniele = createDog('daniele', gd);
    this.scene.background = this.world.skyColor;
    this.land.add(this.world.group);
    this.scene.add(this.frank.root, this.daniele.root);
    const bm = new THREE.MeshLambertMaterial({ map: ballTexture(this.lowRes ? 256 : 512) });
    bm.onBeforeCompile = (s) => {
      s.uniforms.uSunVis = this.ballVis;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSunVis;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= uSunVis;');
    };
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 28, 18), bm);
    this.gild(this.golden);
    this.ball.name = 'ball';
    this.ball.layers.enable(CASTER_LAYER);
    this.scene.add(this.ball);
    this.motes = this.makeMotes();
    this.scene.add(this.motes);
    onProgress?.(1);
  }

  /** もう一度は描いた物 */
  private drawn = new WeakSet<THREE.Object3D>();
  /** list の物だけを、隠してあっても、画面のすみの1点に描く。本番の描画が、そのあとすぐに塗りつぶす */
  private prime(list: THREE.Object3D[]): void {
    const r = this.gfx.renderer, { cam } = this.rig, { mask } = cam.layers, hid: THREE.Object3D[] = [], cull = list.map((o) => o.frustumCulled);
    for (const m of list) {
      this.drawn.add(m);
      m.frustumCulled = false;
      m.layers.enable(PRIME);
      for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) (o.visible = true), hid.push(o);
    }
    cam.layers.set(PRIME);
    r.setScissor(0, 0, 1, 1);
    r.setScissorTest(true);
    try {
      r.render(this.scene, cam);
      // 影を落とす物は、影絵の描き方も
      const cast = list.filter((o) => o.layers.isEnabled(CASTER_LAYER));
      for (const o of cast) o.layers.enable(PRIME_SHADE);
      cam.layers.set(PRIME_SHADE);
      if (cast.length) this.shadow.prime(r, this.scene, cam);
      for (const o of cast) o.layers.disable(PRIME_SHADE);
    } finally {
      r.setScissorTest(false);
      cam.layers.mask = mask;
      list.forEach((o, i) => ((o.frustumCulled = cull[i]), o.layers.disable(PRIME)));
      for (const o of hid) o.visible = false;
      r.info.reset();
    }
  }

  get nav(): NavGrid {
    return (this.roads.find((r) => r.areas.has(this.world.area)) ?? this.roads[0]).nav;
  }
  venue(id: VenueId): Venue {
    return this.world.town.venues[id];
  }

  /**
   * 兄弟のほかの出演者を呼ぶ。もう来ていれば、その子を返す。
   * small は、大勢を並べる場面用。絵の縦横を半分にして、GPU の記憶を4分の1で済ませる
   */
  bring(id: DogId, small = false): Promise<Dog> {
    if (id === 'frank' || id === 'daniele') return Promise.resolve(this[id]);
    const have = this.cast.get(id);
    if (have) return Promise.resolve(have);
    let p = this.casting.get(id);
    // 出番を待っている子は、先読みを休んでいる間でも、すぐに呼ぶ
    this.world.rest(false);
    if (!p) {
      const scope = new AssetScope(id, this.lowRes), { era } = this.world, done = isCat(id) ? () => undefined : hurry();
      p = scope
        .model(`models/${modelOf(id)}.glb`, true, small, mobOf(id) ?? undefined)
        .then(async (g) => {
          const d = createDog(id, g);
          if (this.world.era !== era) {
            d.dispose();
            throw new Error('街が替わった');
          }
          d.setVisible(false); // 立つ所を決めた側が見せる
          await this.gfx.renderer.compileAsync(d.root, this.rig.cam, this.scene).catch(() => undefined);
          this.cast.set(id, d);
          this.scene.add(d.root);
          await this.world.warm(d.root);
          return d;
        })
        .finally(() => {
          done();
          if (this.casting.get(id) === p) this.casting.delete(id);
        });
      this.casting.set(id, p);
    }
    return p;
  }
  private golden = false;
  /** 金のボール。大会で世界一になった、ごほうび */
  gild(on: boolean): void {
    this.golden = on;
    const m = this.ball?.material as THREE.MeshLambertMaterial | undefined;
    m?.color.set(on ? '#ffc02e' : '#ffffff');
    m?.emissive.set(on ? '#4a2a00' : '#000000');
  }
  /** 帰ってもらう。形と絵を手放す */
  dismiss(id: DogId): void {
    const d = this.cast.get(id);
    if (!d) return;
    this.cast.delete(id);
    d.root.removeFromParent();
    d.dispose();
  }
  /** いま舞台にいる出演者。いなければ null */
  actor(id: DogId): Dog | null {
    return id === 'frank' || id === 'daniele' ? this[id] : (this.cast.get(id) ?? null);
  }
  /** 呼んでいる最中か。舞台には入っていても、立つ所がまだ決まっていない */
  due(id: DogId): boolean {
    return this.casting.has(id);
  }
  /** いま舞台にいる全員 */
  get actors(): Dog[] {
    return this.frank ? [this.frank, this.daniele, ...this.cast.values()] : [];
  }

  /** 別の街へ行く。同じ街なら、場所だけを移る。ahead は、着いた先で、どこまで先に読むか */
  async go(city: string, pick: Pick, ahead: Ahead = 'near'): Promise<void> {
    if (this.world.city === city) {
      this.world.look(ahead);
      return this.travel(typeof pick === 'string' ? pick : pick(this.world.town));
    }
    this.casting.clear();
    await this.world.go(city, pick, ahead);
    this.evening(0);
  }
  /** 別の場所へ移る。用意ができるまで待ってから、犬たちを置く */
  async travel(area: AreaName): Promise<void> {
    if (this.world.area !== area || !this.world.isOpen(area)) {
      await this.world.travel(area);
      this.evening(0);
    }
    this.relight();
  }
  /** 幕を上げる前に、まだ一度も描いていない物を、隠してある物も描いておく。遊んでいる最中に初めて映ると、そのたびに引っかかる */
  async ready(): Promise<void> {
    const done = hurry();
    await Promise.race([this.world.warm(this.scene, (o) => this.drawn.has(o)), new Promise((r) => setTimeout(r, 4000))]);
    done();
  }
  /** 街に置いた盤やねこが、出そろうまで待つ。置く側が入れる */
  furnish: (() => boolean) | null = null;
  /** 歩き始める前に、幕の裏で、まわりの場所と、そこにある物を出そろわせる。who は、いっしょに呼んでおく犬 */
  async gather(who?: DogId): Promise<void> {
    const done = hurry(), pal = who ? this.bring(who) : Promise.resolve(null), end = performance.now() + 10_000;
    pal.catch(() => undefined); // 失敗は、下の await で受けとる
    try {
      await this.world.gather();
      await pal;
      while ((this.casting.size || this.furnish?.()) && performance.now() < end) await new Promise((r) => setTimeout(r, 30));
    } finally {
      done(); // 友だちを読めなかったときも。急ぎっぱなしだと、画質の調整が止まり、遊んでいる間も、うしろの仕事が休まない
    }
  }
  private relight(): void {
    if (this.lit === this.world.light) return;
    this.lit = this.world.light;
    const l = LIGHTS[this.lit];
    this.hemi.color.set(l.sky);
    this.hemi.groundColor.set(l.ground);
    this.hemi.intensity = l.hemi;
    this.sun.color.set(l.sun);
    this.sun.intensity = l.power;
    this.sun.position.copy(this.world.sun).multiplyScalar(10);
    dogLook.rimColor.value.set(l.rim);
    if (this.motes) ((this.motes.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).set(l.motes);
  }

  private star: THREE.Points | null = null;
  /** 夕焼けから、青い時間へ。k は 0..1。空と街と、犬に当たる光の色だけが変わる（盤と駒の明るさは、そのまま） */
  evening(k: number): void {
    const a = LIGHTS.sunset, b = LIGHTS.dusk, mix = (x: string, y: string, c: THREE.Color) => c.set(x).lerp(new THREE.Color(y), k);
    shared.uTint.value.setRGB(1 - 0.5 * k, 1 - 0.36 * k, 1 - 0.06 * k);
    if (k > 0.8 && !this.star) this.scene.add((this.star = firstStar()));
    if (this.star) {
      this.star.visible = k > 0.8;
      this.star.position.copy(this.rig.cam.position);
      (this.star.material as THREE.PointsMaterial).opacity = Math.min(1, (k - 0.8) * 6);
    }
    this.lit = null;
    if (!k) return this.relight();
    mix(a.sky, b.sky, this.hemi.color);
    mix(a.ground, b.ground, this.hemi.groundColor);
    mix(a.sun, b.sun, this.sun.color);
    this.sun.intensity = a.power + (b.power - a.power) * k;
    mix(a.rim, b.rim, dogLook.rimColor.value);
    this.lit = this.world.light;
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
      uniforms: { uTime: shared.uTime, uCenter: { value: new THREE.Vector3() }, uPx: { value: 1 }, uColor: { value: new THREE.Color(LIGHTS.day.motes) } },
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
      fragmentShader: `uniform vec3 uColor; varying float a; void main() { float d = length( gl_PointCoord - 0.5 ) * 2.0; float k = exp( - d * d * 5.0 ) * a * 0.6; if ( k < 0.02 ) discard; gl_FragColor = vec4( uColor * k, k ); }`,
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
    this.ballVis.value += (this.world.sunAt(p.x, p.z, p.y - this.rise(p.x, p.z)) - this.ballVis.value) * damp(16, dt);
  }

  /**
   * 画面の高さ 0 にあたる、街の高さ(m)。フランクの足もとを、いつも高さ 0 にして、街のほうを上げ下げする。
   * 対局・リフティング・会話の構図は、どれも足もとが高さ 0 のつもりで作ってあるので、高い広場の上でもそのまま使える
   */
  level = 0;
  /** その場の地面の、画面での高さ。平らな街では、いつも 0 */
  rise(x: number, z: number): number {
    return this.world.ground(x, z) - this.level;
  }
  private settleGround(dt: number): void {
    const { world } = this, f = this.shadowFocus ?? this.frank.root.position, to = world.ground(f.x, f.z), gap = to - this.level;
    // 登り始めと登り終わりで、画面がかくっとしないように、少しだけ遅れて付いていく
    this.level = Math.abs(gap) < 0.002 || Math.abs(gap) > 1 ? to : this.level + gap * damp(10, dt);
    this.land.position.y = -this.level;
    // 平らな街でも、毎回合わせる。兄弟は街を替えても舞台に残るので、飛ばすと、前の街の橋や坂の高さのまま浮く
    for (const d of this.actors) {
      const { x, z } = d.root.position, y = world.ground(x, z), s = Math.sin(d.yaw) * 0.25, c = Math.cos(d.yaw) * 0.25;
      d.footing(y - this.level, (world.ground(x + s, z + c) - world.ground(x - s, z - c)) * 2, (world.ground(x + c, z - s) - world.ground(x - c, z + s)) * 2);
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.settleGround(dt);
    shared.uTime.value = this.time % 3600;
    shared.uShake.value.w *= Math.exp(-3.4 * dt);
    this.lens.update(dt);
    this.relight();
    const blobs = floorShared.uBlob.value, me = this.frank.root.position, far = (d: Dog) => (d.root.visible ? d.root.position.distanceToSquared(me) : Infinity);
    for (const d of this.actors) {
      d.update(dt);
      const p = d.root.position;
      const v = this.world.sunAt(p.x, p.z, 0.55 + p.y);
      d.sunVis.value += ((0.12 + 0.88 * v) - d.sunVis.value) * damp(9, dt);
    }
    // 足もとの暗がりは4つまで。主人公とボールのほかは、近い順に2匹
    const others = this.actors.slice(1).sort((a, b) => far(a) - far(b));
    [[0, this.frank], [1, others[0]], [3, others[1]]].forEach(([i, d]) => {
      const o = d as Dog | undefined, p = o?.root.position;
      blobs[i as number].set(p?.x ?? 0, p?.z ?? 0, 0.34, o?.root.visible ? 0.62 * Math.exp(-p!.y * 3.2) : 0);
    });
    const b = this.ball.position;
    this.setBallSun(dt);
    const h = Math.max(0, b.y - this.rise(b.x, b.z) - BALL_R);
    blobs[2].set(b.x, b.z, BALL_R * (1.05 + h * 0.5), this.ball.visible ? 0.62 * Math.exp(-h * 1.6) : 0);
  }

  /** いま使う毛の細かさ。絵の細かさが「軽い」なら、毛も軽い */
  get coat(): Fur {
    return this.gfx.quality === 'low' ? 'low' : this.fur;
  }

  /** blind: 幕の裏で、いそいで用意をしている間。用意だけを進めて、描かない */
  render(dt: number, blind = false): void {
    const { gfx, rig } = this;
    rig.update(dt, gfx.width, gfx.height);
    const c = rig.cam.position;
    this.world.update(this.shadowFocus ?? this.frank.root.position, this.eye.copy(c).setY(c.y + this.level));
    if (blind) return;
    dogLook.sunView.value.copy(this.world.sun).transformDirection(rig.cam.matrixWorldInverse);
    // 画面に入らない犬は描かない。影が画面へ伸びる分だけ、広めに見る
    this.view.setFromProjectionMatrix(this.viewM.multiplyMatrices(rig.cam.projectionMatrix, rig.cam.matrixWorldInverse));
    for (const d of this.actors) {
      this.reach.center.copy(d.root.position).setY(d.root.position.y + d.ground + 0.6);
      d.setOutside(!this.view.intersectsSphere(this.reach));
      d.setFur(furFor(this.coat, gfx.fineness, this.plain));
      d.fit((gfx.height * gfx.scale) / (2 * Math.tan(THREE.MathUtils.degToRad(rig.cam.fov / 2)) * Math.max(0.5, c.distanceTo(this.reach.center))));
    }
    const f = this.shadowFocus ?? this.frank.root.position;
    // 影は太陽と反対側へ伸びるので、絵の中心も少しそちらへずらす
    this.shadow.render(gfx.renderer, this.scene, f.x - this.world.sun.x * 0.7, f.z - this.world.sun.z * 0.7, this.world.sun);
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
    const d = this.world.glow.image.data as Uint8Array, e = Math.exp(-2.6 * dt);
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
    if (any) this.world.glow.needsUpdate = true;
  }

  dispose(): void {
    this.world.dispose();
    this.actors.forEach((d) => d.dispose());
    this.shadow.dispose();
    this.common.dispose();
  }
}
