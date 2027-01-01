// 決勝の夜のしかけ。街にいる間ずっと生きていて、スクリーンの影、窓のまたたき、ろうそく、星、絵と色ガラス、一局の間のできごとを受けもつ。
// どれも、はじめに作って隠しておく（歩いている間に、新しい描き方をふやさない）。
import * as THREE from 'three';
import type { Journey } from '../journey';
import type { Dog } from '../../characters/dog';
import type { MatchOptions } from '../../core/save';
import type { MatchMode } from '../../match/match';
import { parseUci } from '../../chess/rules';
import { h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl, preloadFaces } from '../../ui/talk';
import { shot } from '../../world/camera';
import { bind } from './carte';

/** 大聖堂の中のまん中（x）、奥の壁（z）、食卓 */
export const NX = 120, NORD = -132.4, TAV = { x: 120, z: -128.2 }, SEDIA = TAV.z - 1.06;
/** 屋上と、夜明けの屋上の、金のクイーン（x, 高さ, z） */
const REGINA: readonly (readonly [number, number, number])[] = [[80, 15.2, -142], [80, 11.8, -262.6]];

/** 壁のむこうの夜。フランクが n 手めを指したときに起こること */
export const FUORI: readonly { n: number; who?: string; clang?: boolean }[] = [{ n: 5, who: 'andrea' }, { n: 9, who: 'marco' }, { n: 11, clang: true }, { n: 14, who: 'daniele' }, { n: 19, who: 'ale' }];
/** 読みどおりの手に、すぐ返す回数の上限 */
export const LETTI = 4;
/** 大聖堂の中の、ろうそくの火の音の大きさ */
export const FUOCO = 0.5;
/** 読みの外の手か。わるい手なら、何も言わない（before と after は、フランクから見た形勢） */
export const surprise = (uci: string, foreseen: string | null, before: number, after: number): boolean => !!foreseen && uci !== foreseen && after >= before - 40;
/** はじめの差（落とした駒の分）。追いつめたかは、そこからどれだけ良くなったかで見る */
const VANTAGGIO: Record<MatchOptions['handicap'], number> = { none: 0, rook: 500, queen: 900 };
/** アンドレアを、追いつめたか。mine はフランクから見た形勢（100で、ポーン1つ）、ply は指した手の数 */
export const stretto = (mine: number, ply: number, handicap: MatchOptions['handicap']): boolean => ply > 8 && mine > 480 + VANTAGGIO[handicap];

const VETRI = ['#e2503c', '#3f77e0', '#f0a83a', '#3faf74'];
/** 色ガラスの絵。1枚の絵を、窓ごとに色を替えて使う */
function vetrata(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), W = (c.width = 128), H = (c.height = 256), g = c.getContext('2d')!;
  g.fillStyle = '#14101c';
  g.fillRect(0, 0, W, H);
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 13; y++) for (let x = 0; x < 6; x++) {
    const k = r();
    g.fillStyle = k < 0.42 ? '#ffffff' : k < 0.62 ? '#ffd27a' : k < 0.82 ? '#8fb4ff' : '#ff9a86';
    g.globalAlpha = 0.55 + r() * 0.45;
    const u = x * 21.3 + 1.6, v = y * 19.7 + 1.6, m = (x + y) % 2;
    g.beginPath();
    g.moveTo(u + (m ? 0 : 4), v), g.lineTo(u + 18, v + (m ? 3 : 0)), g.lineTo(u + 18 - (m ? 3 : 0), v + 16.5), g.lineTo(u, v + 16.5 - (m ? 0 : 3));
    g.fill();
  }
  // まん中に、駒の形
  g.globalAlpha = 1;
  g.fillStyle = '#fff6d8';
  g.strokeStyle = '#14101c';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(40, 190), g.lineTo(88, 190), g.lineTo(80, 172), g.quadraticCurveTo(68, 150, 74, 128), g.lineTo(54, 128), g.quadraticCurveTo(60, 150, 48, 172), g.closePath();
  g.stroke(), g.fill();
  g.beginPath(), g.arc(64, 112, 19, 0, 7), g.stroke(), g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** とがった窓の形。tools/world の ogiva と同じ輪郭 */
function ogiva(w: number, t: number): THREE.ShapeGeometry {
  const a = (Math.sqrt(3) / 2) * w, s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0)]);
  for (let i = 0; i <= 6; i++) s.lineTo(-w / 2 + w * Math.cos((i / 6) * (Math.PI / 3)), t - a + w * Math.sin((i / 6) * (Math.PI / 3)));
  for (let i = 6; i >= 0; i--) s.lineTo(w / 2 - w * Math.cos((i / 6) * (Math.PI / 3)), t - a + w * Math.sin((i / 6) * (Math.PI / 3)));
  const g = new THREE.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / t);
  return g;
}
/** ふちのやわらかい、丸い光 */
function alone(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), g = ((c.width = c.height = 64), c.getContext('2d')!), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  q.addColorStop(0, '#fff'), q.addColorStop(0.18, '#ffffffc0'), q.addColorStop(0.5, '#ffffff38'), q.addColorStop(1, '#ffffff00');
  g.fillStyle = q;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), HID = new THREE.Matrix4().makeScale(0, 0, 0);
/** 会話で使う「いま、この街にいるしかけ」 */
export let notte: Notte | null = null;

export class Notte {
  private group = new THREE.Group();
  private kill: { dispose(): void }[] = [];
  private t = 0;
  /** 時間が止まっている間 */
  frozen = false;
  /** ともっているろうそくの数 */
  candles = 12;
  /** 空の星の数 */
  stars = 3;
  /** 花火の強さ 0..1。色ガラスと床が染まる */
  fire = 0;
  /** 場面の側が、食卓の犬を動かしている間は、手を出さない */
  staged = false;
  private solo = false;
  private boom = 0;
  private boomC = new THREE.Color('#ffffff');
  private screen: { c: CanvasRenderingContext2D; t: THREE.CanvasTexture; m: THREE.Mesh; next: number };
  private flames: THREE.InstancedMesh;
  private halos: THREE.InstancedMesh;
  private glass: THREE.InstancedMesh;
  private raggi: THREE.InstancedMesh;
  private sky: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private filo: THREE.Mesh;
  private filoT = 9;
  private filoCut = false;
  private cena: THREE.Mesh | null = null;
  private wasArea = '';

  constructor(private j: Journey) {
    notte = this;
    bind(j.app);
    this.group.name = 'milano-notte';
    const soft = this.own(alone()), flat = this.own(new THREE.PlaneGeometry(1, 1));
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, m, n);
      o.frustumCulled = false;
      o.name = name;
      for (let i = 0; i < n; i++) o.setMatrixAt(i, HID), o.setColorAt(i, _c.set('#ffffff'));
      this.group.add(o);
      return o;
    };
    const add = (o: THREE.MeshBasicMaterialParameters) => this.own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, ...o }));
    // 大きなスクリーン。青い影だけが動く
    const cv = document.createElement('canvas');
    cv.width = 160, cv.height = 88;
    const tex = this.own(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(flat, this.own(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
    m.scale.set(8, 4.4, 1);
    m.position.set(66.9, 4.7, -13.36);
    this.group.add(m);
    this.screen = { c: cv.getContext('2d')!, t: tex, m, next: 0 };
    // ろうそくの炎と、まわりの光
    this.flames = inst(this.own(new THREE.SphereGeometry(0.5, 7, 6)), this.own(new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false })), 12, 'fiamme');
    this.halos = inst(flat, add({ map: soft, color: '#ff9a3c', opacity: 0.55 }), 12, 'aloni');
    // 色ガラスと、床に落ちる光
    this.glass = inst(this.own(ogiva(2, 4.9)), this.own(new THREE.MeshBasicMaterial({ map: this.own(vetrata()), toneMapped: false })), 13, 'vetri');
    this.raggi = inst(flat, add({ map: soft }), 12, 'raggi');
    const ys = [107.8, 112.4, 117, 121.6, 125.25, 129.5];
    for (let i = 0; i < 12; i++) {
      const s = i < 6 ? -1 : 1, y = ys[i % 6];
      this.glass.setMatrixAt(i, _m.compose(_v.set(NX + s * 9.32, 1.7, -y), _q.setFromAxisAngle(_s.set(0, 1, 0), -s * Math.PI / 2), _s.set(1, 1, 1)));
      this.raggi.setMatrixAt(i, _m.compose(_v.set(NX + s * 2.6, 0.03, -y), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), _s.set(7.5, 3.6, 1)));
    }
    this.glass.setMatrixAt(12, _m.compose(_v.set(NX, 8, NORD + 0.07), _q.identity(), _s.set(1.3, 0.551, 1)));
    // 星。屋上と、夜明けの屋上に4つずつ
    this.sky = inst(flat, add({ map: soft }), 8, 'stelle');
    // 屋上から見える、街じゅうの窓
    this.lamps = inst(flat, add({ map: soft }), 150, 'finestre');
    let s = 11;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 150; i++) {
      const a = (r() - 0.5) * 2.3, d = 92, k = 0.5 + r() * 0.7;
      this.lamps.setMatrixAt(i, _m.compose(_v.set(80 + Math.sin(a) * d, 6 - d * Math.tan(0.035 + r() * r() * 0.16), -126 - Math.cos(a) * d), _q.setFromAxisAngle(_s.set(0, 1, 0), -a), _s.set(k, k * 1.3, 1)));
    }
    // 読みの糸
    this.filo = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, 0.05).rotateX(-Math.PI / 2)), add({ color: '#ffcf5a' }));
    this.filo.visible = false;
    this.filo.frustumCulled = false;
    this.group.add(this.filo);
    j.app.stage.land.add(this.group);
    preloadFaces(['andrea']);
  }
  private own<T extends { dispose(): void }>(x: T): T {
    this.kill.push(x);
    return x;
  }

  // ---------------------------------------------------------------- 絵と、食卓

  /** 奥の壁の絵。大聖堂へ入るときに読む */
  async quadro(): Promise<void> {
    if (this.cena) return;
    const t = await new THREE.TextureLoader().loadAsync('./assets/textures/milano_cena.webp').catch(() => null);
    if (!t || this.cena || notte !== this) return void t?.dispose();
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    this.cena = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 6.3), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    this.cena.position.set(NX, 4.3, NORD + 0.05);
    this.group.add(this.cena);
    this.j.app.gfx.renderer.initTexture(t);
  }
  private staccaQuadro(): void {
    if (!this.cena) return;
    const m = this.cena.material as THREE.MeshBasicMaterial;
    m.map?.dispose(), m.dispose(), this.cena.geometry.dispose();
    this.cena.removeFromParent();
    this.cena = null;
  }
  /** アンドレアが、絵の前のいすにすわる */
  trono(d: Dog): void {
    d.place(TAV.x, SEDIA, 0, 0.2);
    d.setPose('sit_idle', 0);
  }

  // ---------------------------------------------------------------- 花火

  /** 1つ上がる。色が、ガラスから床へ走る */
  scoppio(color: string, gain = 0.8): void {
    this.boom = 1;
    this.boomC.set(color);
    this.j.app.audio.sfx('milano_boom', { gain, rate: 0.85 + Math.random() * 0.3 });
  }

  // ---------------------------------------------------------------- 一局の間

  /** of は、どの一局のものか。「もう一局」では、はじめから数えなおす */
  private game: { of: MatchMode; ply: number; mine: number; pv: string | null; read: number; wow: number; last: boolean; fired: number } | null = null;

  private play(m: MatchMode): void {
    const { s } = m, moves = s.game.uciMoves(), n = Math.ceil(moves.length / 2);
    if (this.game?.of !== m) {
      // 旅のあとの「本気」の一局では、壁のむこうの夜は、もう終わっている
      const dopo = (s.saved.options.level as string) === 'ex';
      this.game = { of: m, ply: moves.length, mine: s.mine, pv: null, read: 0, wow: 0, last: false, fired: dopo ? FUORI.length : FUORI.filter((f) => f.n <= n).length };
      void this.quadro();
      preloadFaces([...FUORI.flatMap((f) => f.who ?? []), 'frank']);
      s.pace = (r) => this.pace(m, -r.scoreCp);
    }
    const g = this.game;
    this.candles = Math.min(12, n + 1);
    if (moves.length === g.ply) return;
    const mine = moves.length > g.ply && moves.length % 2 === 1;
    if (moves.length < g.ply) g.pv = null; // 待った
    g.ply = moves.length;
    if (!mine) g.pv = m.lastThink?.pv?.[1] ?? null;
    else for (; g.fired < FUORI.length && FUORI[g.fired].n <= n; g.fired++) if (FUORI[g.fired].n === n && s.phase !== 'over') void this.fuori(m, FUORI[g.fired]);
  }
  /** アンドレアが手を決めてから、指すまで。読んでいた手には、すぐ返す。知らない手では、はじめて止まる */
  private pace(m: MatchMode, mine: number): Promise<void> | undefined {
    const g = this.game, moves = m.s.game.uciMoves(), uci = moves[moves.length - 1];
    if (!g || !uci) return undefined;
    const was = g.mine, pv = g.pv;
    g.mine = mine;
    if (!g.last && stretto(mine, moves.length, m.s.saved.options.handicap)) {
      g.last = true;
      this.j.app.audio.bgm(null, 1.8);
      m.remark('……ここから先は、\nわたしも知らない。', 3);
      return wait(1700);
    }
    if (pv === uci && g.read < LETTI) {
      g.read++;
      this.tendi(m, uci, false);
      m.remark(g.read % 2 ? '……うん。' : '知っている。', 1.3);
      return wait(260);
    }
    if (surprise(uci, pv, was, mine) && g.wow < 3) {
      const first = !g.wow++;
      this.tendi(m, pv!, true);
      if (first) {
        m.lean(2.3);
        this.j.app.audio.sfx('milano_filo');
        this.j.app.audio.setTension(1);
      }
      m.remark(first ? '……その手は、\n見ていなかった。' : g.wow === 2 ? '……ふしぎな子だ。' : '……おもしろい。', first ? 3 : 2);
      return wait(first ? 2600 : 1500);
    }
    return undefined;
  }
  /** 指した道すじに、金の糸。cut なら、ぷつんと切れる */
  private tendi(m: MatchMode, uci: string, cut: boolean): void {
    if (m.table.view !== '3d') return;
    const { from, to } = parseUci(uci), a = m.table.b3.world(from, 0.06), b = m.table.b3.world(to, 0.06, new THREE.Vector3()), { filo } = this, { level } = this.j.app.stage;
    filo.position.copy(a).lerp(b, 0.5);
    filo.position.y += level;
    filo.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
    filo.scale.x = a.distanceTo(b);
    this.filoT = 0;
    this.filoCut = cut;
  }
  /** 壁のむこうの歓声と、一瞬だけ映る顔。指すのを止めない */
  private async fuori(m: MatchMode, f: (typeof FUORI)[number]): Promise<void> {
    const { app } = this.j;
    if (f.clang) return app.audio.sfx('milano_clang', { gain: 0.5 });
    app.audio.sfx('milano_wall', { gain: 0.6 });
    await wait(500);
    if (app.mode !== m) return;
    await this.volto(f.who!, f.who === 'daniele' ? '兄ちゃんも、どこかで\n見てるかな。' : '');
  }
  /** 丸いわくの中に、顔が1秒ほど */
  async volto(who: string, text = '', ms = 1300): Promise<void> {
    const el = h('div', { class: 'milano-volto', 'aria-hidden': 'true' }, h('img', { src: faceUrl(who, 'win'), alt: '' }), text ? h('p', null, phrase(text)) : null);
    this.j.app.ui.append(el);
    await wait(text ? ms + 900 : ms);
    await leave(el, 300);
  }

  /** 食卓の2匹を、フランクの肩ごしに。いつもの横からの構図だと、間に大きな盤があるので、フランクが画面の外に出る */
  tavola(): void {
    const { stage } = this.j.app;
    if (stage.world.area !== 'navata') return;
    const a = stage.frank.root.position, b = stage.actor('andrea')!.root.position;
    const l = Math.hypot(b.x - a.x, b.z - a.z), x = (b.x - a.x) / l, z = (b.z - a.z) / l, k = b.x < a.x - 0.05 ? -1 : 1;
    const from = (back: number, side: number, y: number, fov: number) => shot(a.x - x * back - z * k * side, y, a.z - z * back + x * k * side, a.x + x * l * 0.46, 0.75, a.z + z * l * 0.46, fov);
    stage.rig.to((tall) => (tall ? from(2.9, 1.35, 1.9, 50) : from(2.6, 1.6, 1.6, 38)), 0.8);
  }

  // ---------------------------------------------------------------- 毎こま

  update(dt: number): void {
    const { app } = this.j, { stage, mode } = app, area = stage.world.area, { cam } = stage.rig;
    if (!this.frozen) this.t += dt;
    const { t } = this;
    if (area !== this.wasArea) this.enter(area);
    const inside = area === 'navata', match = mode?.name === 'match' ? (mode as MatchMode) : null;
    // 物語の一局
    const g = app.save.data.game;
    if (match?.table && inside && g?.opponent === 'andrea' && match.s.saved === g && match.s.phase !== 'over') this.play(match);
    else if (!match) this.game = null;
    // 追いつめて曲が消えたら、のこるのは、ろうそくの火の音だけ
    const solo = !!match && !!this.game?.last;
    if (solo || this.solo) app.audio.ambience('fire', solo ? FUOCO : 0);
    this.solo = solo;
    // アンドレアは、だまって待つ。友だちに共通の「フランク！」と手ふりを出さない
    if (mode?.name === 'walk') (mode as unknown as { greeted: boolean }).greeted = true;
    // 街歩きの間、絵の前で待っている
    if (inside && mode?.name === 'walk' && !this.staged) {
      const d = stage.actor('andrea');
      if (d) this.trono(d);
      this.candles = this.j.trip.flags.seen_duel ? 12 : 2;
    }

    this.boom *= Math.exp(-1.9 * dt);
    if (this.fire > 0 && Math.random() < dt * 1.5 * this.fire) this.scoppio(['#ff5a3c', '#ffd04a', '#5aa8ff', '#6fe08a', '#ff8ad0'][(Math.random() * 5) | 0], 0.35 + Math.random() * 0.4);
    const see = (o: THREE.Object3D, on: boolean) => (o.visible = on);
    see(this.screen.m, area === 'duomo');
    see(this.flames, inside), see(this.halos, inside), see(this.glass, inside), see(this.raggi, inside && this.boom > 0.02);
    if (this.cena) this.cena.visible = inside;
    see(this.sky, area === 'tetto' || area === 'alba'), see(this.lamps, area === 'tetto');
    if (area === 'duomo' && t > this.screen.next) this.draw(t);
    if (inside) this.lume(t, cam);
    if (this.sky.visible) this.cielo(t, cam, area === 'tetto' ? 0 : 1);
    if (area === 'tetto') {
      // 街じゅうの窓が、同じ光に、いっせいにまたたく
      const k = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.7 + Math.sin(t * 0.9) * 2), 1.6);
      (this.lamps.material as THREE.MeshBasicMaterial).color.setRGB(0.35 * k + 0.12, 0.6 * k + 0.12, 1.25 * k + 0.1);
    }
    this.filoT += dt;
    const on = this.filoT < 1.1;
    this.filo.visible = on && !!match;
    if (on) {
      const k = this.filoT, m = this.filo.material as THREE.MeshBasicMaterial;
      m.opacity = this.filoCut ? (k < 0.45 ? 0.9 : Math.max(0, 0.9 - (k - 0.45) * 4)) : Math.min(1, k * 7) * Math.max(0, 1.1 - k);
      this.filo.scale.z = this.filoCut && k > 0.45 ? 1 + (k - 0.45) * 14 : 1;
    }
  }

  private enter(a: string): void {
    const was = this.wasArea, f = this.j.trip.flags, { app } = this.j;
    this.wasArea = a;
    if (was === 'navata' && a !== 'navata') this.staccaQuadro();
    if (a === 'navata') {
      void this.quadro();
      // 一局とエンドロールの曲を、いまのうちに取り寄せる。電波が弱くても、出だしに間に合うように
      void app.audio.town('milano').then(() => app.audio.prefetch('milano_duel', 'milano_duel_hot', 'milano_fine'));
    }
    // 外の夜の、はじめの音
    if (a === 'navigli' && !f.fuori1 && app.mode?.name === 'walk') {
      f.fuori1 = 1;
      this.voce(5000, 'milano_sigh', 'ああ……！', 1);
      this.voce(17000, 'milano_street', 'わあああっ！', 1);
    }
  }
  /** 窓のむこうから、少しおくれて聞こえる声 */
  private voce(ms: number, sfx: string, text: string, gain: number): void {
    setTimeout(() => {
      const { app } = this.j;
      if (notte !== this || app.mode?.name !== 'walk' || app.stage.world.area !== 'navigli') return;
      app.audio.sfx(sfx, { gain });
      const p = app.stage.frank.root.position.clone();
      app.hud.bubble(text, () => new THREE.Vector3(p.x + 1.2, 2.6, p.z - 2.5), 2.2, true);
    }, ms);
  }

  /** 炎と、色ガラス */
  private lume(t: number, cam: THREE.Camera): void {
    const { world } = this.j.app.stage;
    for (let i = 0; i < 12; i++) {
      const p = this.lit(i) && world.hasPoint(`candela${i + 1}`) ? world.point(`candela${i + 1}`) : null;
      if (!p) {
        this.flames.setMatrixAt(i, HID), this.halos.setMatrixAt(i, HID);
        continue;
      }
      const k = 1 + 0.16 * Math.sin(t * 9 + i * 2.1) + 0.1 * Math.sin(t * 23 + i);
      this.flames.setMatrixAt(i, _m.compose(_v.set(p.x + 0.004 * Math.sin(t * 7 + i), p.y + 0.045 * k, p.z), _q.identity(), _s.set(0.034, 0.09 * k, 0.034)));
      this.halos.setMatrixAt(i, _m.compose(_v.set(p.x, p.y + 0.05, p.z), cam.quaternion, _s.setScalar(0.62 + 0.06 * k)));
    }
    this.flames.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true;
    const b = this.boom;
    // 絵は、ろうそくがともるほど明るく。花火が上がると、その色に染まる
    if (this.cena) (this.cena.material as THREE.MeshBasicMaterial).color.setScalar(0.88 + (0.12 * this.candles) / 12 + 0.012 * Math.sin(t * 8.3) * Math.sin(t * 3.1)).lerp(_t.copy(this.boomC).multiplyScalar(1.5), 0.55 * b);
    for (let i = 0; i < 13; i++) {
      this.glass.setColorAt(i, _c.set(VETRI[(i * 5 + (i > 5 ? 2 : 0)) % 4]).multiplyScalar(0.34 + 0.05 * Math.sin(t * 0.6 + i)).add(_s2(this.boomC, b * (0.7 + 0.5 * Math.sin(i * 2.3)))));
      if (i < 12) this.raggi.setColorAt(i, _c.set(VETRI[(i * 5 + (i > 5 ? 2 : 0)) % 4]).lerp(this.boomC, 0.5).multiplyScalar(b * Math.max(0, Math.sin(b * 5 + i * 0.9)) * 0.9));
    }
    this.glass.instanceColor!.needsUpdate = this.raggi.instanceColor!.needsUpdate = true;
  }
  /** まん中に近いろうそくから、外へ順にともる */
  private lit(i: number): boolean {
    return [5, 6, 4, 7, 3, 8, 2, 9, 1, 10, 0, 11].indexOf(i) < this.candles;
  }
  private cielo(t: number, cam: THREE.Camera, w: number): void {
    const [x, y, z] = REGINA[w];
    for (let i = 0; i < 8; i++) {
      const k = i % 4, on = (i >> 2) === w && k < this.stars, a = 0.8 + 0.2 * Math.sin(t * 2.2 + k * 1.7);
      this.sky.setMatrixAt(i, on ? _m.compose(_v.set(x + (k - 1.5) * 1.15 + (this.stars < 4 ? 0.575 : 0), y + 0.35 - Math.abs(k - (this.stars < 4 ? 1 : 1.5)) * 0.3, z), cam.quaternion, _s.setScalar(0.95 * a)) : HID);
      this.sky.setColorAt(i, _c.set('#fff2cc'));
    }
    this.sky.instanceMatrix.needsUpdate = true;
  }
  /** スクリーンの絵。走る影、球をはじく大きな影。勝ったあとは、とびはねる影と紙ふぶき。1秒に10回だけ描く */
  private draw(t: number): void {
    const { c, t: tex } = this.screen, W = 160, H = 88, pan = Math.sin(t * 0.31) * 26, big = t % 19 > 14.5;
    this.screen.next = t + 0.1;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1f52'), g.addColorStop(0.3, '#1c4fa6'), g.addColorStop(1, '#3f8be0');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffffff16';
    for (let i = 0; i < 26; i++) c.fillRect((i * 37 + pan * 0.4 + 400) % W, 3 + ((i * 13) % 20), 2, 2);
    const cane = (x: number, y: number, k: number, lean: number) => {
      c.save(), c.translate(x, y), c.rotate(lean), c.scale(k, k);
      c.beginPath(), c.ellipse(0, -9, 4.2, 8, 0, 0, 7), c.ellipse(1, -20, 4.6, 4.2, 0, 0, 7);
      c.moveTo(-3, -22), c.lineTo(-4, -28), c.lineTo(0, -24), c.moveTo(2, -24), c.lineTo(5, -28), c.lineTo(5, -21);
      c.fill(), c.restore();
    };
    if (this.staged) {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? '#071536' : '#e9f3ff';
        cane(12 + i * 20, 84 - Math.abs(Math.sin(t * 5 + i * 1.3)) * 13, 1.25, Math.sin(t * 5 + i) * 0.2);
      }
      for (let i = 0; i < 40; i++) c.fillStyle = ['#ffd04a', '#ff8ad0', '#ffffff', '#6fe08a'][i % 4], c.fillRect((i * 47 + Math.sin(t * 2 + i) * 5 + 160) % W, (i * 29 + t * 26) % H, 2, 3);
    } else if (big) {
      const k = Math.min(1, (t % 19 - 14.5) / 1.6);
      c.strokeStyle = '#d8ecff90', c.lineWidth = 3, c.strokeRect(20, 10, 120, 90);
      c.fillStyle = '#071536', cane(80 - 10 * k, 84 - 18 * k, 2.3, 0.75 * k);
      c.beginPath(), c.ellipse(112 - 6 * k, 40 - 6 * k, 22, 5, -0.6, 0, 7), c.fill();
      c.fillStyle = '#fff', c.beginPath(), c.arc(150 - 16 * Math.min(1, k * 1.6) + (k > 0.62 ? (k - 0.62) * 70 : 0), 30 - (k > 0.62 ? (k - 0.62) * 60 : 0), 4, 0, 7), c.fill();
    } else {
      c.strokeStyle = '#d8ecff50', c.lineWidth = 1.4, c.beginPath(), c.moveTo(0, 40), c.lineTo(W, 40), c.moveTo(80 + pan, 40), c.lineTo(64 + pan * 1.8, H), c.ellipse(76 + pan * 1.2, 62, 26, 9, 0, 0, 7), c.stroke();
      const bx = 80 + 52 * Math.sin(t * 0.9) + pan * 0.4, by = 66 - Math.abs(Math.sin(t * 2.6)) * 12;
      for (let i = 0; i < 7; i++) {
        const y = 52 + ((i * 17) % 30), x = 80 + 68 * Math.sin(t * (0.42 + (i % 3) * 0.11) + i * 1.9);
        c.fillStyle = i % 2 ? '#071536' : '#e9f3ff';
        cane(x + (bx - x) * 0.25, y, 0.5 + (y - 48) / 56, Math.sin(t * 7 + i) * 0.12);
      }
      c.fillStyle = '#fff', c.beginPath(), c.arc(bx, by, 2.2, 0, 7), c.fill();
    }
    tex.needsUpdate = true;
  }

  dispose(): void {
    if (notte === this) notte = null, bind(null);
    this.staccaQuadro();
    this.group.removeFromParent();
    for (const o of this.group.children) (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
    this.kill.forEach((x) => x.dispose());
  }
}
const _t = new THREE.Color();
const _s2 = (c: THREE.Color, k: number): THREE.Color => _t.copy(c).multiplyScalar(Math.max(0, k));
