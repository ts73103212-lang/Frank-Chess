import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Color, Move, Piece, PieceType, PromotionType, Square } from '../chess/types';
import { clamp, easeInOut, easeOut, lerp } from '../core/math';
import { FLOOR_LIGHT, floorShared, GRADE, shared, type FloorLight } from '../world/shaders';

/** 盤の上の印。選択・合法手・直前の手・王手・狙われている駒・助言 */
export interface Marks {
  last?: readonly [Square, Square] | null;
  sel?: Square | null;
  /** 動ける空きマス */
  dots?: readonly Square[];
  /** 取れる駒のいるマス */
  rings?: readonly Square[];
  /** 行くとキングが取られるので、指せないマス */
  no?: readonly Square[];
  check?: Square | null;
  /** 狙われている */
  warn?: readonly Square[];
  /** おすすめ・練習の目標 */
  hint?: readonly Square[];
  arrow?: { from: Square; to: Square; tone: 'warn' | 'hint' } | null;
}

/** 3Dと真上表示が共通で持つ操作 */
export interface BoardView {
  flip: boolean;
  set(board: readonly (Piece | null)[]): void;
  /** 指された手を動きで見せる。戻り値は駒が着くまでの秒数 */
  move(m: Move): number;
  mark(m: Marks): void;
  /** マスの中心の画面位置と、おおよその大きさ(px) */
  screen(sq: Square): { x: number; y: number; size: number };
  drag(sq: Square, x: number, y: number): void;
  drop(sq: Square): void;
  treats(at: readonly Square[]): void;
  hop(from: Square, to: Square, eat: boolean): number;
  /** 駒の頭の画面位置。真上表示ではマスの中心と同じ */
  screenTop(sq: Square): { x: number; y: number };
  update(dt: number): void;
}

export interface Skin {
  light: string;
  dark: string;
  frame: string;
  frameDark: string;
  gold: string;
  vein: string;
  /** 木ではなく石。木目のかわりに、大理石のすじを入れる */
  stone?: boolean;
  /** 駒のかざりの色と、黒の駒の色。無ければ、金のかざり */
  men?: { trim: string; dark: string };
}
export const SKINS: Record<string, Skin> = {
  walnut: { light: '#ecd6a9', dark: '#9c6642', frame: '#5b3524', frameDark: '#3d2217', gold: '#e2b45a', vein: '#7a4a2c' },
  marble: { light: '#e9e2d6', dark: '#7f93a0', frame: '#3c4a5c', frameDark: '#263140', gold: '#e8c777', vein: '#5d7080' },
  // 城の上の一局に勝つと、選べるようになる
  silver: { light: '#e6eaf0', dark: '#8493ab', frame: '#39445c', frameDark: '#232c40', gold: '#dfe6ee', vein: '#66758e', men: { trim: '#c3ccd8', dark: '#0f1a3a' } },
  // 広場や橋の床に組んだ、大きな盤。庭の床の盤と同じ石
  piazza: { light: '#e9e1d1', dark: '#6a7088', frame: '#85402c', frameDark: '#6d3222', gold: '#f0cd78', vein: '#a9a4a2', stone: true },
};

/** 1マスの長さ(m)。石のテーブルの上に、縁まで含めて収まる */
export const SQ = 0.1145;
const FRAME = 0.5;
const THICK = 0.3;
const TYPES: PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const HEIGHT: Record<PieceType, number> = { k: 1.19, q: 1.05, r: 0.75, b: 0.96, n: 1.0, p: 0.69 };
/** 駒を奥へ少し傾けて見せる量。真上に近い画角でも、駒の横顔が読める */
const LEAN = 0.26;
const FLAG = { last: 1, sel: 2, dot: 4, ring: 8, check: 16, warn: 32, hint: 64, no: 128 } as const;

/** 盤の置き方。floor があれば、床に組んだ大きな盤になり、まわりの床と同じ光を受ける */
export interface BoardOptions {
  skin: string;
  low: boolean;
  sun: THREE.Vector3;
  sq?: number;
  floor?: FloorLight | null;
  /** 駒を傾けず、まっすぐ立てる。指していない盤を、街の景色として見せるとき */
  upright?: boolean;
  /** 盤の絵の一辺(px)。無ければ、low に合わせて決める */
  px?: number;
}
/** 盤の絵。同じ見た目の盤どうしで使い回し、だれも使わなくなったら手放す */
const PAINTED = new Map<string, { tex: THREE.CanvasTexture; users: number }>();
/** 床の盤で、影を落とせる駒の数 */
const SHADES = 32;

interface Man {
  type: PieceType;
  color: Color;
  sq: Square;
  x: number;
  y: number;
  z: number;
  s: number;
  dead: boolean;
  /** 倒れぐあい（ラジアン）。0 なら立っている */
  fall?: number;
}
interface Tween {
  t: number;
  delay: number;
  dur: number;
  step: (k: number) => void;
  done?: () => void;
}

const TIP = new THREE.Quaternion(), FWD = new THREE.Vector3(0, 0, 1);

const fx = (sq: Square): number => (sq & 7) - 3.5;
const fz = (sq: Square): number => 3.5 - (sq >> 3);

export class Board3D implements BoardView {
  readonly group = new THREE.Group();
  private men: Man[] = [];
  private inst = new Map<PieceType, THREE.InstancedMesh>();
  private side = new Map<PieceType, THREE.InstancedBufferAttribute>();
  private blobs: THREE.InstancedMesh;
  private board: THREE.Mesh;
  private boardMat: THREE.ShaderMaterial;
  private pieceMat: THREE.ShaderMaterial;
  private flags = new Uint8Array(64 * 4);
  private flagTex: THREE.DataTexture;
  private arrow: THREE.Mesh;
  private tweens: Tween[] = [];
  private dirty = true;
  private flip_ = false;
  private lifted: Man | null = null;
  private canvasTex: THREE.CanvasTexture;
  private canvasKey: string;
  /** 床の盤に落ちる駒の影: x, z, 影の長さ, 太さ（どれもマスの数） */
  private shades = Array.from({ length: SHADES }, () => new THREE.Vector4());
  private readonly sq: number;
  camera: THREE.Camera | null = null;
  view = { w: 1, h: 1 };
  onLand?: (m: Move) => void;

  constructor(
    pieces: GLTF,
    pos: THREE.Vector3,
    private o: BoardOptions,
  ) {
    this.sq = o.sq ?? SQ;
    this.group.name = 'board';
    this.group.position.copy(pos);
    this.group.scale.setScalar(this.sq);
    const L = new THREE.Vector3(-0.45, 0.82, 0.36).normalize();
    this.pieceMat = this.makePieceMat(L);
    for (const t of TYPES) {
      const src = pieces.scene.getObjectByName(t) as THREE.Mesh;
      const g = src.geometry.clone();
      const n = 20;
      const side = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      g.setAttribute('side', side);
      const m = new THREE.InstancedMesh(g, this.pieceMat, n);
      m.frustumCulled = false;
      m.count = 0;
      m.name = `men-${t}`;
      this.inst.set(t, m);
      this.side.set(t, side);
      this.group.add(m);
    }
    this.flagTex = new THREE.DataTexture(this.flags, 8, 8);
    this.flagTex.magFilter = this.flagTex.minFilter = THREE.NearestFilter;
    const S = o.px ?? (o.low ? 1024 : 2048);
    this.canvasKey = `${o.skin}|${S}`;
    const have = PAINTED.get(this.canvasKey) ?? { tex: this.paint(S), users: 0 };
    have.users++;
    PAINTED.set(this.canvasKey, have);
    this.canvasTex = have.tex;
    this.boardMat = this.makeBoardMat();
    const w = 8 + FRAME * 2;
    this.board = new THREE.Mesh(o.floor ? new THREE.PlaneGeometry(w, w).rotateX(-Math.PI / 2) : new THREE.BoxGeometry(w, THICK, w).translate(0, -THICK / 2, 0), this.boardMat);
    this.board.name = 'board-top';
    if (o.floor) this.board.renderOrder = 0.5;
    this.group.add(this.board);
    const bg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(
      bg,
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 u; void main(){ u = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
        fragmentShader: 'varying vec2 u; void main(){ float d = length( u ) * 2.0; float a = smoothstep( 1.0, 0.18, d ) * 0.62; if ( a < 0.01 ) discard; gl_FragColor = vec4( 0.05, 0.025, 0.03, a ); }',
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      40,
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    this.group.add(this.blobs);
    this.arrow = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#e8402a') }, uTime: shared.uTime },
        vertexShader: 'attribute float along; varying float a; void main(){ a = along; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: 'uniform vec3 uColor; uniform float uTime; varying float a; void main(){ float k = 0.62 + 0.26 * smoothstep( 0.35, 0.0, abs( fract( a * 0.8 - uTime * 0.9 ) - 0.5 ) ); gl_FragColor = vec4( uColor, k ); \n#include <colorspace_fragment>\n }',
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.arrow.visible = false;
    this.arrow.renderOrder = 9;
    this.arrow.frustumCulled = false;
    this.group.add(this.arrow);
  }

  get flip(): boolean {
    return this.flip_;
  }
  set flip(v: boolean) {
    this.flip_ = v;
    this.group.rotation.y = v ? Math.PI : 0;
    this.boardMat.uniforms.uFlip.value = v ? 1 : 0;
    this.group.updateMatrixWorld(true);
    this.dirty = true;
  }

  // ---------------------------------------------------------------- 材質

  private makePieceMat(L: THREE.Vector3): THREE.ShaderMaterial {
    const own = SKINS[this.o.skin]?.men, trim = own ? new THREE.Color(own.trim) : new THREE.Color().setRGB(0.9, 0.56, 0.17), dark = own ? new THREE.Color(own.dark) : new THREE.Color().setRGB(0.052, 0.074, 0.19);
    return new THREE.ShaderMaterial({
      vertexColors: true,
      uniforms: { uTrim: { value: trim }, uDark: { value: dark }, uL: { value: L }, uLean: { value: this.o.upright ? 0 : LEAN } },
      vertexShader: /* glsl */ `
        attribute float side; uniform float uLean;
        varying vec3 vN; varying vec3 vW; varying vec3 vC; varying float vS; varying float vH;
        void main() {
          mat4 m = modelMatrix * instanceMatrix;
          vec4 w = m * vec4( position, 1.0 );
          w.z -= uLean * position.y * length( m[ 1 ].xyz );
          vN = normalize( mat3( m ) * normal ); vW = w.xyz; vC = color.rgb; vS = side; vH = position.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uL, uTrim, uDark;
        varying vec3 vN; varying vec3 vW; varying vec3 vC; varying float vS; varying float vH;
        void main() {
          vec3 N = normalize( vN ), V = normalize( cameraPosition - vW ), H = normalize( uL + V );
          float nl = dot( N, uL ), nv = max( dot( N, V ), 0.0 ), ao = vC.r;
          vec3 base = mix( vec3( 0.930, 0.835, 0.640 ), uDark, vS );
          vec3 gold = uTrim;
          float g = smoothstep( 0.35, 0.65, vC.g );
          base = mix( base, gold, g );
          float key = smoothstep( -0.25, 0.95, nl );
          vec3 light = mix( vec3( 0.40, 0.40, 0.50 ), vec3( 1.10, 1.03, 0.92 ), key );
          light *= mix( 0.34, 1.0, ao ) * mix( 0.72, 1.0, smoothstep( 0.0, 0.34, vH ) );
          vec3 col = base * light;
          float fr = pow( 1.0 - nv, 2.6 );
          // 白は縁を濃く、黒は縁を明るくして、どちらも盤から浮き上がらせる
          col = mix( mix( col, col * vec3( 0.46, 0.33, 0.24 ), fr * 0.92 ), col + vec3( 0.13, 0.19, 0.40 ) * fr * 1.1, vS );
          float sp = pow( max( dot( N, H ), 0.0 ), mix( 42.0, 64.0, vS ) );
          col += mix( vec3( 0.16, 0.14, 0.10 ), vec3( 0.42, 0.46, 0.60 ), vS ) * sp * ( 1.0 + g ) * ao;
          col += vec3( 0.10, 0.12, 0.17 ) * pow( max( N.y, 0.0 ), 2.0 ) * vS * ao;
          gl_FragColor = vec4( col, 1.0 );
          #include <colorspace_fragment>
        }`,
    });
  }

  /** 盤の絵: 木目・枠・座標。拡大しても文字がにじまない大きさで描く */
  private paint(S: number): THREE.CanvasTexture {
    const k = S / (8 + FRAME * 2), c = document.createElement('canvas'), s = SKINS[this.o.skin] ?? SKINS.walnut;
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true })!; // GPU の外に置く。描画が切れても絵が残る
    let seed = 9;
    const R = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const gr = g.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, s.frame);
    gr.addColorStop(0.5, s.frameDark);
    gr.addColorStop(1, s.frame);
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    const o = FRAME * k;
    g.strokeStyle = s.gold;
    g.lineWidth = k * 0.035;
    g.strokeRect(o - k * 0.06, o - k * 0.06, 8 * k + k * 0.12, 8 * k + k * 0.12);
    g.strokeRect(k * 0.07, k * 0.07, S - k * 0.14, S - k * 0.14);
    for (let r = 0; r < 8; r++)
      for (let f = 0; f < 8; f++) {
        const x = o + f * k, y = o + (7 - r) * k, dark = (f + r) % 2 === 0;
        g.fillStyle = dark ? s.dark : s.light;
        g.fillRect(x, y, k + 1, k + 1);
        g.save();
        g.beginPath();
        g.rect(x, y, k, k);
        g.clip();
        if (s.stone) {
          // 1枚ごとに少しずつ違う濃さと、2、3本のすじ
          g.globalAlpha = R() * 0.09;
          g.fillStyle = R() < 0.5 ? '#000' : '#fff';
          g.fillRect(x, y, k, k);
          g.strokeStyle = dark ? '#c9ccd8' : s.vein;
          for (let i = 0; i < 3; i++) {
            g.globalAlpha = 0.1 + R() * 0.16;
            g.lineWidth = k * (0.006 + R() * 0.014);
            const a = R() * k, b = R() * k, c1 = (R() - 0.5) * k, c2 = (R() - 0.5) * k;
            g.beginPath();
            g.moveTo(x, y + a);
            g.bezierCurveTo(x + k * 0.35, y + a + c1 * 0.6, x + k * 0.6, y + b + c2 * 0.6, x + k, y + b);
            g.stroke();
          }
          g.restore();
          continue;
        }
        // 1マスごとに向きを変えた木目。読みやすさを損なわない薄さに留める
        g.globalAlpha = dark ? 0.16 : 0.1;
        g.strokeStyle = s.vein;
        g.lineWidth = k * 0.018;
        const across = (f * 3 + r * 5) % 2 === 0;
        for (let i = -1; i < 9; i++) {
          const q = (i + R()) * k * 0.13, b = (R() - 0.5) * k * 0.16;
          g.beginPath();
          if (across) {
            g.moveTo(x, y + q);
            g.bezierCurveTo(x + k * 0.3, y + q + b, x + k * 0.7, y + q - b, x + k, y + q + b * 0.4);
          } else {
            g.moveTo(x + q, y);
            g.bezierCurveTo(x + q + b, y + k * 0.3, x + q - b, y + k * 0.7, x + q + b * 0.4, y + k);
          }
          g.stroke();
        }
        g.restore();
      }
    // マスの境目をわずかに沈ませる
    g.globalAlpha = 0.22;
    g.strokeStyle = s.frameDark;
    g.lineWidth = k * 0.014;
    for (let i = 1; i < 8; i++) {
      g.beginPath();
      g.moveTo(o + i * k, o);
      g.lineTo(o + i * k, o + 8 * k);
      g.moveTo(o, o + i * k);
      g.lineTo(o + 8 * k, o + i * k);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = s.gold;
    g.font = `900 ${k * 0.4}px "Zen Maru Gothic", "Trebuchet MS", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const put = (t: string, x: number, y: number, turn = false) => {
      g.save();
      g.translate(x, y);
      if (turn) g.rotate(Math.PI);
      g.fillText(t, 0, k * 0.02);
      g.restore();
    };
    for (let i = 0; i < 8; i++) {
      put('abcdefgh'[i], o + (i + 0.5) * k, S - o / 2 + k * 0.01);
      put('abcdefgh'[i], o + (i + 0.5) * k, o / 2, true);
      put(String(i + 1), o / 2 + k * 0.01, o + (7.5 - i) * k);
      put(String(i + 1), S - o / 2 - k * 0.01, o + (7.5 - i) * k, true);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  private makeBoardMat(): THREE.ShaderMaterial {
    const s = SKINS[this.o.skin] ?? SKINS.walnut, floor = this.o.floor, sun = this.o.sun, flat = Math.hypot(sun.x, sun.z) || 1;
    return new THREE.ShaderMaterial({
      defines: floor ? { FLOOR: '' } : {},
      uniforms: {
        tMap: { value: this.canvasTex }, tFlag: { value: this.flagTex }, uTime: shared.uTime, uFlip: { value: 0 }, uEdge: { value: new THREE.Color(s.frameDark) },
        ...(floor ? { ...floor, ...floorShared, uMen: { value: this.shades }, uMenN: { value: 0 }, uCast: { value: new THREE.Vector2(-sun.x / flat, -sun.z / flat) } } : {}),
      },
      vertexShader: 'varying vec3 p; varying vec3 n; varying vec2 w; void main(){ p = position; n = normal; w = ( modelMatrix * vec4( position, 1.0 ) ).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap, tFlag; uniform float uTime, uFlip; uniform vec3 uEdge; varying vec3 p; varying vec3 n; varying vec2 w;
        #ifdef FLOOR
          ${GRADE} ${FLOOR_LIGHT}
          uniform vec4 uMen[ ${SHADES} ]; uniform int uMenN; uniform vec2 uCast;
          // 立っている駒の影。根もとは太く、先へ行くほど細くて淡い
          float menShade( vec2 a ) {
            float k = 0.0;
            for ( int i = 0; i < ${SHADES}; i ++ ) {
              if ( i >= uMenN ) break;
              vec4 m = uMen[ i ]; vec2 d = a - m.xy; float t = clamp( dot( d, uCast ) / m.z, 0.0, 1.0 );
              float r = m.w * ( 1.0 - 0.42 * smoothstep( 0.1, 0.6, t ) + 0.16 * smoothstep( 0.7, 0.95, t ) ), e = 0.05 + 0.12 * t;
              k = max( k, 1.0 - smoothstep( r - e, r + e, length( d - uCast * m.z * t ) ) );
            }
            return k;
          }
        #endif
        float box( vec2 q, float r ) { vec2 d = abs( q ) - r; return max( d.x, d.y ); }
        void main() {
          if ( n.y < 0.5 ) { gl_FragColor = vec4( uEdge * ( 0.7 + 0.5 * abs( n.z ) ), 1.0 );
            #include <colorspace_fragment>
            return; }
          float W = ${(8 + FRAME * 2).toFixed(3)};
          vec2 uv = vec2( p.x / W + 0.5, 0.5 - p.z / W );
          vec3 c = texture2D( tMap, uv ).rgb;
          #ifdef FLOOR
            c = gradeLin( c * floorLight( w, menShade( uFlip > 0.5 ? - p.xz : p.xz ) ) );
          #endif
          vec2 b = vec2( p.x + 4.0, 4.0 - p.z );
          if ( b.x > 0.0 && b.y > 0.0 && b.x < 8.0 && b.y < 8.0 ) {
            ivec2 cell = ivec2( floor( b ) );
            vec4 fl = texelFetch( tFlag, cell, 0 );
            int f = int( fl.r * 255.0 + 0.5 );
            vec2 q = fract( b ) - 0.5;
            float d = length( q ), aa = max( fwidth( b.x ), fwidth( b.y ) ) * 0.75;
            float pulse = 0.5 + 0.5 * sin( uTime * 4.2 );
            if ( ( f & 1 ) != 0 ) c = mix( c, vec3( 0.98, 0.62, 0.05 ), 0.52 );
            if ( ( f & 64 ) != 0 ) { c = mix( c, vec3( 0.09, 0.50, 0.90 ), 0.38 + 0.18 * pulse ); c = mix( c, vec3( 0.72, 0.93, 1.0 ), smoothstep( 0.42 - aa, 0.42 + aa, box( q, 0.0 ) ) ); }
            if ( ( f & 2 ) != 0 ) { c = mix( c, vec3( 0.02, 0.50, 0.22 ), 0.72 ); c = mix( c, vec3( 0.70, 1.0, 0.72 ), smoothstep( 0.43 - aa, 0.43 + aa, box( q, 0.0 ) ) * ( 0.65 + 0.35 * pulse ) ); }
            if ( ( f & 16 ) != 0 ) c = mix( c, vec3( 0.95, 0.03, 0.01 ), ( 1.0 - smoothstep( 0.18, 0.66, d ) ) * ( 0.72 + 0.28 * pulse ) );
            if ( ( f & 32 ) != 0 ) { float e = smoothstep( 0.375 - aa, 0.375 + aa, box( q, 0.0 ) ); c = mix( c, vec3( 0.86, 0.03, 0.01 ), e * ( 0.75 + 0.25 * pulse ) ); }
            if ( ( f & 4 ) != 0 ) { c = mix( c, vec3( 1.0, 0.98, 0.86 ), ( 1.0 - smoothstep( 0.215 - aa, 0.215 + aa, d ) ) * 0.95 ); c = mix( c, vec3( 0.01, 0.30, 0.12 ), 1.0 - smoothstep( 0.165 - aa, 0.165 + aa, d ) ); }
            if ( ( f & 128 ) != 0 ) {
              vec2 x = fl.g > 0.5 ? ( uFlip > 0.5 ? - q : q ) - vec2( 0.34, -0.34 ) : q; float r = fl.g > 0.5 ? 0.1 : 0.15;
              float l = min( max( abs( x.x - x.y ), abs( x.x + x.y ) - r * 2.0 ), max( abs( x.x + x.y ), abs( x.x - x.y ) - r * 2.0 ) ) * 0.7071;
              c = mix( c, vec3( 1.0, 0.97, 0.90 ), ( 1.0 - smoothstep( 0.075 - aa, 0.075 + aa, l ) ) * 0.92 ); c = mix( c, vec3( 0.12, 0.09, 0.10 ), 1.0 - smoothstep( 0.036 - aa, 0.036 + aa, l ) );
            }
            if ( ( f & 8 ) != 0 ) { float r = abs( d - 0.435 ); c = mix( c, vec3( 1.0, 0.95, 0.86 ), 1.0 - smoothstep( 0.085 - aa, 0.085 + aa, r ) ); c = mix( c, vec3( 0.84, 0.04, 0.01 ), 1.0 - smoothstep( 0.050 - aa, 0.050 + aa, r ) ); }
          }
          #ifndef FLOOR
            // 木かげの、やわらかい明るさ
            vec2 l = uFlip > 0.5 ? - p.xz : p.xz;
            c *= 0.93 + 0.10 * smoothstep( 5.0, -5.0, l.x + l.y * 0.6 );
          #endif
          gl_FragColor = vec4( c, 1.0 );
          #include <colorspace_fragment>
        }`,
    });
  }

  // ---------------------------------------------------------------- 駒

  set(board: readonly (Piece | null)[]): void {
    this.tweens = [];
    this.lifted = null;
    this.men = [];
    board.forEach((p, sq) => {
      if (p) this.men.push({ type: p.type, color: p.color, sq, x: fx(sq), y: 0, z: fz(sq), s: 1, dead: false });
    });
    this.dirty = true;
  }

  private at(sq: Square): Man | undefined {
    return this.men.find((m) => m.sq === sq && !m.dead);
  }

  private glide(man: Man, to: Square, dur: number, arc: number, delay = 0, done?: () => void): void {
    const x0 = man.x, z0 = man.z, y0 = man.y, x1 = fx(to), z1 = fz(to);
    man.sq = to;
    this.tweens.push({
      t: 0,
      delay,
      dur,
      step: (k) => {
        const e = easeInOut(clamp(k * 1.12 - 0.04, 0, 1));
        man.x = lerp(x0, x1, e);
        man.z = lerp(z0, z1, e);
        // 持ち上げて、運んで、置く
        man.y = k < 0.25 ? lerp(y0, arc, easeOut(k / 0.25)) : k > 0.72 ? arc * (1 - ((k - 0.72) / 0.28) ** 2) : arc;
      },
      done: () => {
        man.x = x1;
        man.z = z1;
        man.y = 0;
        done?.();
      },
    });
  }

  move(m: Move): number {
    this.finishTweens();
    const man = this.at(m.from);
    if (!man) return 0;
    if (this.lifted === man) this.lifted = null;
    const far = Math.hypot(fx(m.to) - fx(m.from), fz(m.to) - fz(m.from));
    const dur = clamp(0.3 + far * 0.028, 0.32, 0.5), arc = m.piece === 'n' ? 1.15 : m.captured ? 0.85 : 0.34;
    if (m.capturedSquare !== undefined) {
      const dead = this.at(m.capturedSquare);
      if (dead) {
        dead.dead = true;
        const s = m.color === 'w' ? -1 : 1;
        this.tweens.push({
          t: 0,
          delay: dur * 0.62,
          dur: 0.3,
          step: (k) => {
            dead.y = Math.sin(k * Math.PI * 0.8) * 0.7;
            dead.z += s * 0.018;
            dead.s = 1 - k * k;
          },
          done: () => (this.men = this.men.filter((x) => x !== dead)),
        });
      }
    }
    this.glide(man, m.to, dur, arc, 0, () => {
      if (m.promotion) {
        man.type = m.promotion as PromotionType;
        man.s = 0.4;
        this.tweens.push({ t: 0, delay: 0, dur: 0.34, step: (k) => (man.s = 0.4 + 0.6 * easeOut(k) + Math.sin(k * Math.PI) * 0.18), done: () => (man.s = 1) });
      }
      this.onLand?.(m);
    });
    if (m.castle) {
      const r = m.color === 'w' ? 0 : 56, rook = this.at(r + (m.castle === 'K' ? 7 : 0));
      if (rook) this.glide(rook, r + (m.castle === 'K' ? 5 : 3), 0.36, 1.35, dur * 0.7);
    }
    return dur;
  }

  /** 1マスだけ・駒1つだけの動き（教室用） */
  hop(from: Square, to: Square, eat: boolean): number {
    this.finishTweens();
    const man = this.at(from);
    if (!man) return 0;
    if (eat) {
      const d = this.at(to);
      if (d && d !== man) {
        d.dead = true;
        this.men = this.men.filter((x) => x !== d);
      }
    }
    this.glide(man, to, 0.34, man.type === 'n' ? 1.15 : 0.4);
    return 0.34;
  }

  private finishTweens(): void {
    for (let guard = 0; this.tweens.length && guard < 8; guard++) {
      const l = this.tweens;
      this.tweens = [];
      for (const t of l) {
        t.step(1);
        t.done?.();
      }
    }
  }
  get busy(): boolean {
    return this.tweens.length > 0;
  }

  mark(m: Marks): void {
    const f = this.flags;
    f.fill(0);
    const on = (sq: Square | null | undefined, b: number) => {
      if (sq !== null && sq !== undefined && sq >= 0) f[sq * 4] |= b;
    };
    m.last?.forEach((s) => on(s, FLAG.last));
    on(m.sel, FLAG.sel);
    m.dots?.forEach((s) => on(s, FLAG.dot));
    m.rings?.forEach((s) => on(s, FLAG.ring));
    on(m.check, FLAG.check);
    m.warn?.forEach((s) => on(s, FLAG.warn));
    m.hint?.forEach((s) => on(s, FLAG.hint));
    m.no?.forEach((s) => {
      on(s, FLAG.no);
      if (this.at(s)) f[s * 4 + 1] = 255; // 駒の足もとに隠れないよう、手前のすみへ
    });
    this.flagTex.needsUpdate = true;
    const up = m.sel !== null && m.sel !== undefined ? (this.at(m.sel) ?? null) : null;
    if (up !== this.lifted) {
      if (this.lifted) this.raise(this.lifted, 0);
      this.lifted = up;
      if (up) this.raise(up, 0.22);
    }
    this.arrow.visible = !!m.arrow;
    if (m.arrow) this.drawArrow(m.arrow.from, m.arrow.to, m.arrow.tone === 'warn' ? '#e02a14' : '#1373d8');
  }
  private raise(man: Man, y: number): void {
    const y0 = man.y;
    this.tweens.push({ t: 0, delay: 0, dur: 0.12, step: (k) => (man.y = lerp(y0, y, easeOut(k))) });
  }

  /** この駒だけを残して、ほかの駒を盤から下げる */
  only(sq: Square): void {
    for (const m of this.men) if (m.sq !== sq && !m.dead) this.tweens.push({ t: 0, delay: 0, dur: 0.9, step: (k) => (m.s = 1 - easeInOut(k)) });
  }
  /** 駒を、横に倒す。side は、倒れる向き（盤の +x が 1） */
  topple(sq: Square, side: number): void {
    const man = this.at(sq), turn = this.flip_ ? -1 : 1;
    if (man) this.tweens.push({ t: 0, delay: 0, dur: 0.46, step: (k) => (man.fall = -side * turn * 1.5 * k * k) });
  }

  /** 指に付いてくる駒。戻すときは mark() が元の高さへ下ろす */
  drag(sq: Square, sx: number, sy: number): void {
    const man = this.at(sq);
    if (!man || !this.camera) return;
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2((sx / this.view.w) * 2 - 1, 1 - (sy / this.view.h) * 2), this.camera as THREE.PerspectiveCamera);
    const inv = this.group.matrixWorld.clone().invert(), o = r.ray.origin.clone().applyMatrix4(inv), d = r.ray.direction.clone().transformDirection(inv);
    const k = (0.45 - o.y) / d.y;
    if (!(k > 0)) return;
    this.finishTweens(); // 相手の駒がまだ動いていれば、着いた所まで進めてから
    man.x = clamp(o.x + d.x * k, -4.6, 4.6);
    man.z = clamp(o.z + d.z * k, -4.6, 4.6);
    man.y = 0.45;
    this.dirty = true;
  }
  /** 持ち運んだ駒を、元のマスか行き先へ下ろす */
  drop(sq: Square): void {
    const man = this.at(sq);
    if (!man) return;
    const x0 = man.x, y0 = man.y, z0 = man.z;
    this.tweens.push({ t: 0, delay: 0, dur: 0.16, step: (k) => {
      const e = easeOut(k);
      man.x = lerp(x0, fx(sq), e);
      man.z = lerp(z0, fz(sq), e);
      man.y = lerp(y0, this.lifted === man ? 0.22 : 0, e);
    } });
  }

  /** 教室で集めるチーズ */
  treats(at: readonly Square[]): void {
    if (!this.cheese) {
      if (!at.length) return;
      const g = new THREE.CylinderGeometry(0.44, 0.44, 0.3, 10, 1, false, 0, 0.95).translate(-0.17, 0.17, -0.2);
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime },
        vertexShader: 'uniform float uTime; varying vec3 n; varying vec3 p; void main(){ n = normalize( mat3( modelMatrix * instanceMatrix ) * normal ); p = position; vec4 w = instanceMatrix * vec4( position, 1.0 ); w.y += 0.10 + 0.06 * sin( uTime * 3.4 + w.x * 2.0 ); gl_Position = projectionMatrix * modelViewMatrix * w; }',
        fragmentShader: `varying vec3 n; varying vec3 p; float hole( vec2 q, vec2 c, float r ){ return smoothstep( r, r - 0.03, length( q - c ) ); }
          void main(){ float l = 0.68 + 0.42 * max( dot( n, normalize( vec3( -0.45, 0.82, 0.36 ) ) ), 0.0 ); vec3 c = n.y > 0.9 ? vec3( 1.0, 0.74, 0.16 ) : vec3( 1.0, 0.62, 0.10 );
          float r = length( vec2( p.x + 0.17, p.z + 0.2 ) ); if ( r > 0.425 ) c = vec3( 0.80, 0.20, 0.05 );
          else { vec2 q = n.y > 0.9 ? p.xz : vec2( r * 1.4 - 0.3, p.y * 1.4 - 0.25 ); c *= 1.0 - 0.42 * max( hole( q, vec2( 0.03, -0.01 ), 0.075 ), max( hole( q, vec2( -0.09, 0.05 ), 0.05 ), hole( q, vec2( 0.13, 0.06 ), 0.045 ) ) ); }
          gl_FragColor = vec4( c * l, 1.0 ); \n#include <colorspace_fragment>\n }`,
      });
      this.cheese = new THREE.InstancedMesh(g, m, 8);
      this.cheese.frustumCulled = false;
      this.group.add(this.cheese);
    }
    const q = new THREE.Quaternion().setFromAxisAngle(Board3D.UP, 0.5), v = new THREE.Vector3(), s = new THREE.Vector3(1.05, 1.05, 1.05), M = new THREE.Matrix4();
    at.forEach((sq, i) => this.cheese!.setMatrixAt(i, M.compose(v.set(fx(sq), 0, fz(sq)), q, s)));
    this.cheese.count = at.length;
    this.cheese.instanceMatrix.needsUpdate = true;
  }
  private cheese: THREE.InstancedMesh | null = null;

  private drawArrow(a: Square, b: Square, color: string): void {
    const A = new THREE.Vector2(fx(a), fz(a)), B = new THREE.Vector2(fx(b), fz(b));
    const d = B.clone().sub(A), len = d.length() || 1;
    d.divideScalar(len);
    const n = new THREE.Vector2(-d.y, d.x), s = A.clone().addScaledVector(d, 0.28), e = B.clone().addScaledVector(d, -0.12);
    const h = e.clone().addScaledVector(d, -0.46), w = 0.11, hw = 0.3, y = 0.05;
    const pts = [s.clone().addScaledVector(n, w), s.clone().addScaledVector(n, -w), h.clone().addScaledVector(n, -w), h.clone().addScaledVector(n, w), h.clone().addScaledVector(n, hw), h.clone().addScaledVector(n, -hw), e];
    const g = this.arrow.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, y, p.y]), 3));
    g.setAttribute('along', new THREE.Float32BufferAttribute(pts.map((p) => p.clone().sub(A).dot(d)), 1));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6]);
    (this.arrow.material as THREE.ShaderMaterial).uniforms.uColor.value.set(color);
  }

  // ---------------------------------------------------------------- 画面との対応

  private px(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(this.group.matrixWorld).project(this.camera!);
    return { x: ((v.x + 1) / 2) * this.view.w, y: ((1 - v.y) / 2) * this.view.h };
  }
  screen(sq: Square): { x: number; y: number; size: number } {
    const c = this.px(fx(sq), 0, fz(sq)), l = this.px(fx(sq) - 0.5, 0, fz(sq)), r = this.px(fx(sq) + 0.5, 0, fz(sq));
    return { ...c, size: Math.hypot(r.x - l.x, r.y - l.y) };
  }
  screenTop(sq: Square): { x: number; y: number } {
    const m = this.at(sq), t = m ? HEIGHT[m.type] * 0.9 : 0;
    return this.px(fx(sq), t, fz(sq) - LEAN * t * (this.flip_ ? -1 : 1));
  }
  /** マスの真上、頭の高さの世界座標 */
  world(sq: Square, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(fx(sq), h, fz(sq)).applyMatrix4(this.group.matrixWorld);
  }

  private static M = new THREE.Matrix4();
  private static P = new THREE.Vector3();
  private static Q = new THREE.Quaternion();
  private static S = new THREE.Vector3();
  private static UP = new THREE.Vector3(0, 1, 0);

  update(dt: number): void {
    if (this.tweens.length) {
      this.dirty = true;
      const l = this.tweens;
      this.tweens = [];
      const keep: Tween[] = [];
      for (const t of l) {
        t.t += dt;
        const k = clamp((t.t - t.delay) / t.dur, 0, 1);
        if (t.t >= t.delay) t.step(k);
        if (k >= 1) t.done?.();
        else keep.push(t);
      }
      this.tweens = keep.concat(this.tweens);
    }
    if (!this.dirty || !this.group.visible) return;
    this.dirty = false;
    const { M, P, Q, S, UP } = Board3D;
    const n = new Map<PieceType, number>(TYPES.map((t) => [t, 0]));
    let b = 0;
    for (const m of this.men) {
      const I = this.inst.get(m.type)!, i = n.get(m.type)!;
      if (i >= 20) continue;
      n.set(m.type, i + 1);
      // ナイトは横顔が見えるように、少し斜めへ向ける
      const yaw = m.type === 'n' ? (m.color === 'w' ? Math.PI + 1.05 : 1.05) : m.color === 'w' ? Math.PI : 0;
      Q.setFromAxisAngle(UP, yaw);
      if (m.fall) Q.premultiply(TIP.setFromAxisAngle(FWD, m.fall));
      M.compose(P.set(m.x, m.y + Math.abs(Math.sin(m.fall ?? 0)) * 0.27, m.z), Q, S.setScalar(Math.max(0.001, m.s)));
      I.setMatrixAt(i, M);
      this.side.get(m.type)!.setX(i, m.color === 'b' ? 1 : 0);
      const r = (m.type === 'p' ? 0.82 : 1.0) * m.s * (1 + m.y * 0.35);
      Q.identity();
      M.compose(P.set(m.x + 0.09 + m.y * 0.22, 0.012, m.z - 0.05 - m.y * 0.16), Q, S.set(r * 1.06, 1, r));
      this.blobs.setMatrixAt(b++, M);
    }
    for (const t of TYPES) {
      const I = this.inst.get(t)!;
      I.count = n.get(t)!;
      I.instanceMatrix.needsUpdate = true;
      this.side.get(t)!.needsUpdate = true;
    }
    this.blobs.count = b;
    this.blobs.instanceMatrix.needsUpdate = true;
    if (!this.o.floor) return;
    const { sun } = this.o, long = Math.hypot(sun.x, sun.z) / Math.max(0.2, sun.y), turn = this.flip_ ? -1 : 1;
    let k = 0;
    for (const m of this.men) if (k < SHADES) this.shades[k++].set(m.x * turn, m.z * turn, Math.max(0.05, HEIGHT[m.type] * long * m.s), (m.type === 'p' ? 0.24 : 0.31) * m.s);
    this.boardMat.uniforms.uMenN.value = k;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of this.inst.values()) {
      m.geometry.dispose();
      m.dispose();
    }
    if (this.cheese) {
      this.cheese.geometry.dispose();
      (this.cheese.material as THREE.Material).dispose();
      this.cheese.dispose();
    }
    this.blobs.geometry.dispose();
    (this.blobs.material as THREE.Material).dispose();
    this.blobs.dispose();
    this.board.geometry.dispose();
    this.arrow.geometry.dispose();
    (this.arrow.material as THREE.Material).dispose();
    this.boardMat.dispose();
    this.pieceMat.dispose();
    this.flagTex.dispose();
    const c = PAINTED.get(this.canvasKey);
    if (c && --c.users <= 0) {
      PAINTED.delete(this.canvasKey);
      c.tex.dispose();
    }
  }
}
