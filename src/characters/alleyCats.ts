import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp, smooth, Spring } from '../core/math';
import { CASTER_LAYER } from './dog';
import { furStrands } from './fur';
import { dogLook } from './materials';

/**
 * 街の背景にいる猫（cats.glb）。香箱ずわり・丸まって眠る・行儀よくすわるの3匹。
 * 絵も骨も持たない。体の色と柄は頂点に、目・鼻・口は頭の座標で描き、息・耳・しっぽ・頭の動きは頂点シェーダーで動かす。
 * 1匹の描画は、皮と毛の2回（setFur(0) なら1回）
 */
export type AlleyKind = 'loaf' | 'sleep' | 'sit';
export interface AlleyPlace {
  kind: AlleyKind;
  x: number;
  y?: number;
  z: number;
  /** 0 で南(+z)を向く(rad) */
  yaw?: number;
  size?: number;
}

const { sin, cos, abs, PI } = Math, D = PI / 180;
/** 頂点の 1.0 が表す毛の長さ(m)と、毛の柄の1辺(m) */
const FURMAX = 0.04, TILE = 0.17;
/** フランクに気づく距離(m) */
const NEAR = 2.8;

interface Extras {
  /** モデルの座標 → 頭の座標（頭の横幅の半分を 1 とする） */
  face: number[];
  head: number[];
  pivot: number[];
  per: number;
  mark: string;
  iris: string;
  nose: string;
  lid: number;
  stripe: number;
  breath: [number, number];
  height: number;
  size: number;
  /** 床に着く範囲 [x0, z0, x1, z1] */
  foot: [number, number, number, number];
}

const VERT = /* glsl */ `
attribute vec4 _rig; attribute vec4 _fur; attribute vec2 _mark;   // _rig: 息, 頭, 耳(左 0..0.5 右 0.5..1), しっぽ
uniform float uCount, uTile, uBreath; uniform mat3 uTurn; uniform vec3 uPivot, uTail, uEarL, uEarR;
varying vec3 vBind; varying vec2 vMark, vTile; varying float vH, vLen, vHead;`;
const FRAG = /* glsl */ `
uniform sampler2D uStrandMap; uniform mat4 uFace; uniform float uCount, uStripe, uSolid, uPupil; uniform vec2 uLid, uGaze; uniform vec3 uMark, uIris, uNose;
uniform vec3 uRimColor, uSunView; uniform float uRimStrength, uWrap, uSunVis;
varying vec3 vBind; varying vec2 vMark, vTile; varying float vH, vLen, vHead;
float gH, gSkin = 0.0;
float inside( float d, float w ) { return 1.0 - smoothstep( - w, w, d ); }
// 目・鼻・口。q は頭の座標。戻り値の a は、塗る度合い。毛の層では、塗った所の毛を抜く
vec4 feature( vec3 q, float px ) {
  vec4 c = vec4( 0.0 );
  float sd = q.x > 0.0 ? 1.0 : - 1.0, lid = q.x > 0.0 ? uLid.x : uLid.y, ax = abs( q.x );
  vec3 p = vec3( ax - 0.40, q.y - 0.02, q.z - 0.80 );
  vec2 e = vec2( p.x * 0.934 - p.z * 0.358, p.y ) / vec2( 0.250, 0.235 );
  float w = px / 0.24, arc = sqrt( max( 1.0 - e.x * e.x, 0.0 ) );
  e.y -= 0.10 * e.x;                                                       // 目尻を少し上げる
  float up = mix( 0.98, -0.46, lid ) * arc, dn = mix( -0.92, -0.50, lid * lid ) * arc;
  float d = max( max( e.y - up, dn - e.y ), abs( e.x ) - 1.0 );
  float rim = inside( d - 0.17, w ) * step( abs( e.x ), 1.12 );
  c = vec4( 0.055, 0.040, 0.045, rim );
  vec2 g = e - uGaze * vec2( sd, 1.0 );
  float r = length( g * vec2( 1.0, 0.94 ) );
  vec3 ir = mix( uIris * 1.18, uIris * 0.42, smoothstep( 0.45, 1.05, r ) ) * mix( 1.15, 0.55, smoothstep( -0.5, 0.95, e.y ) );
  ir = mix( ir, vec3( 0.020, 0.016, 0.018 ), inside( abs( g.x ) - uPupil * sqrt( max( 1.0 - g.y * g.y * 1.45, 0.0 ) ), w ) );
  vec2 h = vec2( e.x * sd, e.y ) - vec2( 0.24, min( 0.34, up - 0.42 ) );
  ir = mix( ir, vec3( 1.0 ), inside( length( h ) - 0.20, w ) );
  c.rgb = mix( c.rgb, ir, inside( d, w ) * smoothstep( 0.02, 0.12, up - dn ) );
  // 鼻と口
  vec2 n = vec2( ax, q.y + 0.190 );
  float wide = mix( 0.018, 0.112, smoothstep( -0.085, 0.045, n.y ) );
  float nose = max( n.x - wide, max( n.y - 0.055, - 0.090 - n.y ) );
  vec3 nc = mix( uNose, uNose * 0.30, inside( length( ( n - vec2( 0.058, -0.022 ) ) * vec2( 0.8, 1.5 ) ) - 0.020, px ) );
  float line = max( ax - 0.011, max( q.y + 0.27, - 0.385 - q.y ) );
  float t = clamp( ax / 0.30, 0.0, 1.0 ), my = -0.375 - 0.075 * sin( min( t / 0.62, 1.0 ) * 3.1416 ) + 0.095 * t * t;
  line = min( line, max( abs( q.y - my ) - 0.013, ax - 0.31 ) );
  float on = inside( line, px ) * smoothstep( 0.45, 0.60, q.z );
  c = mix( c, vec4( 0.10, 0.055, 0.060, 0.80 ), on * step( c.a, 0.5 ) );
  on = inside( nose, px ) * smoothstep( 0.60, 0.75, q.z );
  return mix( c, vec4( nc * ( 0.85 + 2.2 * max( n.y, 0.0 ) ), 1.0 ), on );
}
// 頭の柄: とらの額の「M」とほほの筋、白黒の鼻づら
float headMark( vec3 q, float j ) {
  float ax = abs( q.x );
  if ( uStripe > 0.5 ) {
    float top = smoothstep( 0.30, 0.46, q.y ) * smoothstep( 0.70, 0.52, ax ) * smoothstep( 0.02, 0.10, q.z + 0.35 );
    float m = top * smoothstep( 0.05, 0.75, cos( ax * 24.0 ) + j );
    float ch = smoothstep( 0.62, 0.76, ax ) * smoothstep( -0.62, -0.50, q.y ) * smoothstep( 0.16, 0.05, q.y );
    return 0.85 * max( m, ch * smoothstep( 0.10, 0.75, cos( ( q.y + 0.30 * ax + 0.10 ) * 21.0 ) + j ) );
  }
  float d = max( 0.43 - length( vec2( q.x, ( q.y + 0.42 ) * 1.12 ) ), mix( 0.15, 0.035, smoothstep( -0.10, 0.55, q.y ) ) - ax - 2.0 * max( q.y - 0.50, 0.0 ) );
  d = max( d, - 0.50 - q.y - 0.25 * ax );
  return smoothstep( -0.05, 0.05, d + 0.10 * j ) * smoothstep( -0.10, 0.15, q.z );
}`;

function patch(m: THREE.MeshLambertMaterial, uniforms: Record<string, { value: unknown }>, shell: boolean): void {
  m.defines = shell ? { FUR_SHELL: '' } : {};
  m.customProgramCacheKey = () => (shell ? 'alley-shell' : 'alley-skin');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 furN = objectNormal;\nobjectNormal = mix( objectNormal, uTurn * objectNormal, _rig.y );')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #ifdef FUR_SHELL
          vH = 1.0 - float( gl_InstanceID ) / uCount;
        #else
          vH = 0.0;
        #endif
        vLen = _fur.w * ${FURMAX.toFixed(3)};
        vBind = position; vMark = _mark; vHead = _rig.y; vTile = uv * uTile;
        float lean = length( _fur.xyz ), er = _rig.z > 0.502 ? ( _rig.z - 0.5 ) * 2.0 : 0.0, el = _rig.z > 0.502 ? 0.0 : _rig.z * 2.0;
        vec3 transformed = position + ( furN * ( vH * ( 1.0 - 0.72 * lean * pow( vH, 0.7 ) ) ) + _fur.xyz * pow( vH, 1.25 ) ) * vLen;
        transformed += furN * ( uBreath * _rig.x ) + uTail * _rig.w + uEarL * el + uEarR * er;
        transformed = mix( transformed, uPivot + uTurn * ( transformed - uPivot ), _rig.y );`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        float big = smoothstep( 0.005, 0.014, vLen );
        vec4 t4 = texture2D( uStrandMap, vTile, 0.4 );
        vec2 st = mix( t4.ba, t4.rg, big );
        vec3 q = ( uFace * vec4( vBind, 1.0 ) ).xyz;
        float hd = smoothstep( 0.40, 0.60, vHead );
        vec4 ft = hd > 0.0 && q.z > 0.1 ? feature( q, clamp( fwidth( q.y ) + fwidth( q.x ) * 0.5, 0.004, 0.05 ) ) : vec4( 0.0 );
        #ifdef FUR_SHELL
          if ( vLen < 0.0009 || ft.a > 0.75 ) discard;
          float fw = max( fwidth( st.x ), 0.02 ), cover = smoothstep( vH - fw * 0.8, vH + fw * 0.8, st.x );
          if ( cover < 0.28 ) discard;
          diffuseColor.a = cover;
          gH = min( max( st.x, vH ), vH + 1.0 / uCount );
        #else
          gH = uSolid * ( 0.35 + 0.55 * st.x );
        #endif
        float j = st.y - 0.5, wh = step( vMark.x, -5.0 );      // wh: ひげ
        float mk = uStripe > 0.5 ? smoothstep( -0.35, 0.65, sin( vMark.y * 6.2832 ) + 0.40 * sin( vMark.y * 3.1416 + 1.3 ) - 0.15 + 0.9 * j ) * max( vMark.x, 0.0 ) : smoothstep( -0.12, 0.12, vMark.x + 0.42 * ( texture2D( uStrandMap, vTile * 0.3 ).g - 0.5 ) + 0.12 * j );
        mk = mix( mk, headMark( q, j ), hd ) * ( 1.0 - wh );
        vec3 coat = mix( vColor.rgb, uMark, clamp( mk, 0.0, 1.0 ) );
        float has = smoothstep( 0.0006, 0.0030, vLen );
        // 根もとは濃く、毛先は明るい。淡い毛の根もとは、あまり暗くしない
        vec3 root = mix( vec3( 0.42, 0.36, 0.36 ), vec3( 0.80, 0.72, 0.68 ), smoothstep( 0.25, 0.75, dot( coat, vec3( 0.30, 0.55, 0.15 ) ) ) );
        coat *= mix( vec3( 1.0 ), mix( root, vec3( 1.12 ), smoothstep( -0.05, 0.80, gH ) ) * ( 1.0 + 0.22 * j ), has );
        coat *= mix( vec3( 0.46, 0.38, 0.38 ), vec3( 1.0 ), vColor.a );
        gSkin = max( ft.a * ( 1.0 - wh ), wh );
        diffuseColor.rgb = mix( mix( coat, ft.rgb, ft.a ), vec3( 0.95, 0.92, 0.86 ), wh );`,
      )
      .replace(
        '#include <lights_lambert_pars_fragment>',
        /* glsl */ `
        varying vec3 vViewPosition;
        struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + uWrap ) / ( 1.0 + uWrap ) );
          vec3 tint = mix( vec3( 1.08, 0.92, 0.84 ), vec3( 1.0 ), smoothstep( 0.0, 0.7, dotNL ) );
          reflectedLight.directDiffuse += dotNL * directLight.color * tint * uSunVis * BRDF_Lambert( material.diffuseColor );
        }
        void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
        }
        #define RE_Direct RE_Direct_Lambert
        #define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float fres = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.4 ), back = 0.35 + 0.65 * saturate( dot( normal, uSunView ) * 0.5 + 0.5 );
        outgoingLight += uRimColor * ( ( 1.0 - gSkin ) * fres * back * uRimStrength * ( 0.45 + 0.55 * uSunVis ) * ( 0.30 + 0.40 * gH ) ) * ( 0.25 + 0.75 * diffuseColor.rgb );
        vec3 over = max( outgoingLight - 0.68, 0.0 );
        outgoingLight = min( outgoingLight, 0.68 ) + 0.30 * ( 1.0 - exp( - over / 0.42 ) );
        #ifndef FUR_SHELL
          diffuseColor.a = 1.0;
        #endif
        gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,
      );
  };
}

/** 体のすぐ下の、やわらかい陰。床から浮いて見えないように */
export const CONTACT = {
  uniforms: { k: { value: 0.62 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: 'uniform float k; varying vec2 u; void main(){ float d = dot( u, u ); if ( d > 1.0 ) discard; float a = 1.0 - d; gl_FragColor = vec4( vec3( 0.10, 0.06, 0.05 ), k * a * a * smoothstep( 0.0, 0.25, a ) ); }',
  transparent: true,
  depthWrite: false,
};

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

export class AlleyCat {
  readonly root = new THREE.Group();
  /** 日なた 1 … 日かげ 0 */
  readonly sunVis = { value: 1 };
  private skin: THREE.Mesh;
  private shells: THREE.Mesh;
  private contact: THREE.Mesh;
  private ig = new THREE.InstancedBufferGeometry();
  private ex: Extras;
  private u;
  private t = Math.random() * 20;
  private earL = new Spring(420, 13);
  private earR = new Spring(420, 13);
  private tip = new Spring(60, 6);
  private yaw = new Spring(26, 9);
  private pitch = new Spring(26, 9);
  private earT = 1 + Math.random() * 4;
  private tailT = 1 + Math.random() * 3;
  private blinkT = 1 + Math.random() * 4;
  private blink = -1;
  private slow = 1;
  /** フランクに気づいている度合い */
  private aware = 0;

  constructor(gltf: GLTF, readonly kind: AlleyKind) {
    const src = gltf.scene.getObjectByName(kind) as THREE.Mesh;
    this.ex = src.userData as Extras;
    const e = this.ex, c = (h: string) => ({ value: new THREE.Color(h) });
    this.u = {
      uStrandMap: { value: furStrands() }, uFace: { value: new THREE.Matrix4().fromArray(e.face) }, uTile: { value: 1 / (e.per * TILE) }, uCount: { value: 1 }, uSolid: { value: 1 },
      uBreath: { value: 0 }, uTurn: { value: new THREE.Matrix3() }, uPivot: { value: new THREE.Vector3(...e.pivot) }, uTail: { value: new THREE.Vector3() }, uEarL: { value: new THREE.Vector3() }, uEarR: { value: new THREE.Vector3() },
      uStripe: { value: e.stripe }, uMark: c(e.mark), uIris: c(e.iris), uNose: c(e.nose), uPupil: { value: 0.2 }, uLid: { value: new THREE.Vector2(e.lid, e.lid) }, uGaze: { value: new THREE.Vector2() },
      uRimColor: dogLook.rimColor, uRimStrength: dogLook.rimStrength, uWrap: dogLook.wrap, uSunView: dogLook.sunView, uSunVis: this.sunVis,
    };
    const a = new THREE.MeshLambertMaterial({ vertexColors: true }), b = new THREE.MeshLambertMaterial({ vertexColors: true, alphaToCoverage: true });
    b.blending = THREE.CustomBlending;          // 透け具合は、どの標本点を塗るかにだけ使う（fur.ts と同じ）
    b.blendSrc = THREE.OneFactor;
    b.blendDst = THREE.ZeroFactor;
    b.blendSrcAlpha = THREE.ZeroFactor;
    b.blendDstAlpha = THREE.OneFactor;
    patch(a, this.u, false);
    patch(b, this.u, true);
    const g = src.geometry;
    for (const n of Object.keys(g.attributes)) this.ig.setAttribute(n, g.attributes[n]);
    this.ig.setIndex(g.index);
    this.ig.instanceCount = 0;
    g.computeBoundingSphere();
    this.ig.boundingSphere = g.boundingSphere;
    this.skin = new THREE.Mesh(g, a);
    this.shells = new THREE.Mesh(this.ig, b);
    this.shells.visible = false;
    this.shells.renderOrder = -1;
    this.skin.layers.enable(CASTER_LAYER);
    this.root.name = kind;
    const [x0, z0, x1, z1] = e.foot, w = (x1 - x0) * 1.42, h = (z1 - z0) * 1.42;
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-PI / 2).translate((x0 + x1) / 2, 0.006, (z0 + z1) / 2), new THREE.ShaderMaterial(CONTACT));
    this.root.add(this.contact, this.skin, this.shells);
    this.setFur(6);
    this.update(0);
  }

  /** 床から頭のてっぺん（耳をふくむ）まで(m) */
  get height(): number {
    return this.ex.height * this.root.scale.y;
  }

  /** 毛の層の数。0 なら皮だけで描く */
  setFur(n: number): void {
    const k = clamp(Math.round(n), 0, 10);
    this.shells.visible = k > 0;
    this.ig.instanceCount = k;
    this.u.uCount.value = Math.max(1, k);
    this.u.uSolid.value = k > 0 ? 0 : 1;
  }

  /** friend: フランクの顔の位置（街の座標）。近づくと、顔を上げてそちらを見る */
  update(dt: number, friend: THREE.Vector3 | null = null): void {
    const e = this.ex, asleep = this.kind === 'sleep', u = this.u;
    this.t += dt;
    let yaw = 0, pitch = 0, near = 0;
    if (friend) {
      this.root.updateWorldMatrix(true, false);
      _v.copy(friend).applyMatrix4(_m.copy(this.root.matrixWorld).invert());
      _v.x -= e.head[0];
      _v.y -= e.head[1];
      _v.z -= e.head[2];
      const flat = Math.hypot(_v.x, _v.z), far = flat * this.root.scale.x;
      near = 1 - smooth(NEAR * 0.75, NEAR, far);
      yaw = Math.atan2(_v.x, _v.z);
      if (abs(yaw) > 125 * D) near *= 0.25;          // 真後ろは、ふり向かない
      yaw = clamp(yaw, -58 * D, 58 * D);
      pitch = clamp(Math.atan2(_v.y, flat), -12 * D, 42 * D);
    }
    const was = this.aware;
    this.aware += (near - this.aware) * damp(3.5, dt);
    if (was < 0.5 && this.aware >= 0.5) {           // 気づくと、耳がぴくりと立つ
      this.earL.v += 14;
      this.earR.v += 14;
      this.blinkT = Math.max(this.blinkT, 0.8);
    }
    const k = asleep ? 0 : this.aware, idle = asleep ? 0 : 1 - this.aware;
    this.yaw.step(yaw * 0.85 * k + idle * 0.22 * sin(this.t * 0.31) * smooth(0.2, 0.9, sin(this.t * 0.17)), dt);
    this.pitch.step(pitch * 0.90 * k + idle * 0.03 * sin(this.t * 0.23), dt);
    const [amp, freq] = e.breath, br = 0.5 - 0.5 * cos(this.t * PI * 2 * freq), breath = br * br * (3 - 2 * br);
    u.uBreath.value = amp * breath;
    _q.setFromEuler(_e.set(-this.pitch.x + 0.012 * breath, this.yaw.x, asleep ? 0.012 * breath : 0, 'YXZ'));
    u.uTurn.value.setFromMatrix4(_m.makeRotationFromQuaternion(_q));
    // 耳としっぽの先は、ときどき、ぴくっと動く
    if ((this.earT -= dt) < 0) {
      (Math.random() < 0.5 ? this.earL : this.earR).v += 16 + Math.random() * 10;
      this.earT = Math.random() < 0.3 ? 0.16 : 2.2 + Math.random() * 6;
    }
    if ((this.tailT -= dt) < 0) {
      this.tip.v += (3.5 + Math.random() * 3) * (0.6 + 0.6 * this.aware);
      this.tailT = Math.random() < 0.4 ? 0.5 : 2.5 + Math.random() * 6 * (1 - 0.6 * this.aware);
    }
    const L = this.earL.step(0, dt), R = this.earR.step(0, dt), s = e.size, tip = this.tip.step(0, dt);
    const fwd = asleep ? 0 : 0.10 * this.aware;
    u.uEarL.value.set(-0.22 * L, -0.10 * abs(L), -0.30 * L + fwd).multiplyScalar(s);
    u.uEarR.value.set(0.22 * R, -0.10 * abs(R), -0.30 * R + fwd).multiplyScalar(s);
    const lift = Math.max(0, tip) + 0.12 * (0.5 + 0.5 * sin(this.t * 0.9)) * (asleep ? 0.2 : 1);
    u.uTail.value.set(0.035 * tip, 0.075 * lift, 0.020 * lift);
    // まばたき。フランクが近いと、ゆっくり閉じて開く（猫のあいさつ）
    if ((this.blinkT -= dt) < 0 && this.blink < 0) {
      this.blink = 0;
      this.slow = this.aware > 0.6 ? 0.28 : 1;
      this.blinkT = 2.5 + Math.random() * 4.5;
    }
    let shut = 0;
    if (this.blink >= 0) {
      this.blink += dt * 5.5 * this.slow;
      shut = this.blink < 1 ? smooth(0, 0.45, this.blink) * (1 - smooth(0.55, 1, this.blink)) : 0;
      if (this.blink >= 1) this.blink = -1;
    }
    if (asleep) {
      // 眠っている猫は、片目だけうすく開けて、また閉じる
      const peek = 0.42 * smooth(0.45, 0.75, this.aware) * smooth(-0.35, 0.2, sin(this.t * 0.75));
      u.uLid.value.set(e.lid - peek, e.lid);
    } else {
      const lid = e.lid * (1 - 0.75 * this.aware);
      u.uLid.value.setScalar(lid + (1 - lid) * shut);
    }
    u.uPupil.value = 0.25 + 0.22 * this.aware;
    u.uGaze.value.set(clamp((yaw - this.yaw.x) * 0.35, -0.2, 0.2) * this.aware, clamp((pitch - this.pitch.x) * 0.35, -0.15, 0.2) * this.aware);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.ig.dispose();
    this.contact.geometry.dispose();
    for (const m of [this.skin, this.shells, this.contact]) (m.material as THREE.Material).dispose();
  }
}

/** 何匹かをまとめて置く。places はメートル、街の座標 */
export class AlleyCats {
  readonly root = new THREE.Group();
  readonly cats: AlleyCat[];
  /** フランクの顔の位置。null なら、だれも見ない */
  lookAt: THREE.Vector3 | null = null;

  constructor(private gltf: GLTF, places: readonly AlleyPlace[]) {
    this.root.name = 'alleyCats';
    this.cats = places.map((p) => {
      const c = new AlleyCat(gltf, p.kind);
      c.root.position.set(p.x, p.y ?? 0, p.z);
      c.root.rotation.y = p.yaw ?? 0;
      c.root.scale.setScalar(p.size ?? 1);
      this.root.add(c.root);
      return c;
    });
  }
  setFur(n: number): void {
    for (const c of this.cats) c.setFur(n);
  }
  update(dt: number): void {
    for (const c of this.cats) c.update(dt, this.lookAt);
  }
  dispose(): void {
    for (const c of this.cats) c.dispose();
    this.gltf.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.root.removeFromParent();
  }
}
