import { LIP_GLSL, type LipUniforms } from './mouth';
import * as THREE from 'three';
import type { FurTint } from './looks';
import { dogLook } from './materials';

/**
 * 毛。皮の上に薄い層を何枚も重ね、層ごとに毛の断面だけを残して描く。
 * 層の数を変えるだけで細かさを選べる。0 枚のときは、皮をふくらませて毛並みの陰影だけを描く。
 */

/** 毛の柄の1辺が、体の上で何 m にあたるか */
const TILE = 0.17;
const STRANDS = 54;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** つなぎ目のない点の並び。[x, y, 乱数, 乱数] を並べる */
function scatter(n: number, jitter: number, seed: number): Float32Array {
  const r = rng(seed), a = new Float32Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      a[i] = x + 0.5 + (r() - 0.5) * jitter + (y % 2 ? 0.25 : -0.25);
      a[i + 1] = y + 0.5 + (r() - 0.5) * jitter;
      a[i + 2] = r();
      a[i + 3] = r();
    }
  return a;
}

function texture(data: Uint8Array, size: number, aniso: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

let strandMap: THREE.DataTexture | null = null;

/** 円すい形の毛を並べた高さの図に、[毛の数(1辺), 太さ, 高さの下限, 上限, 高い毛の少なさ, 種] の毛を重ねる */
function plant(S: number, top: Float32Array, id: Float32Array, n: number, wide: number, lo: number, hi: number, rare: number, seed: number): void {
  const pts = scatter(n, 0.95, seed), cell = S / n;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / cell, v = (y + 0.5) / cell, cx = Math.floor(u), cy = Math.floor(v), o = y * S + x;
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const gx = (cx + i + n) % n, gy = (cy + j + n) % n, k = (gy * n + gx) * 4;
          const dx = pts[k] - gx + cx + i - u, dy = pts[k + 1] - gy + cy + j - v;
          const h = (lo + (hi - lo) * Math.pow(pts[k + 2], rare)) * (1 - Math.sqrt(dx * dx + dy * dy) / wide);
          if (h > top[o]) {
            top[o] = h;
            id[o] = pts[k + 3];
          }
        }
    }
}

/**
 * R=長い毛の高さ(円すい) G=長い毛ごとの乱数 B=短い毛の高さ A=短い毛ごとの乱数。1枚をすべての犬で使い回す。
 * 長い毛はまばらに立て、その下に短い毛を敷く。高さがそろっていると、毛先しか見えず、のっぺりする。
 * 顔や足先の短い毛は、長い毛と同じ太さだとうろこに見えるので、細くそろえる
 */
export function furStrands(): THREE.DataTexture {
  if (strandMap) return strandMap;
  const S = 512, n = S * S, a = new Uint8Array(n * 4);
  const top = new Float32Array(n), id = new Float32Array(n), top2 = new Float32Array(n), id2 = new Float32Array(n);
  plant(S, top, id, STRANDS, 1.10, 0.36, 1, 2.4, 7);
  plant(S, top, id, STRANDS * 2, 1.05, 0.22, 0.50, 1, 19);
  plant(S, top2, id2, STRANDS * 2, 1.15, 0.55, 1, 1, 31);
  for (let o = 0; o < n; o++) {
    a[o * 4] = top[o] * 255;
    a[o * 4 + 1] = id[o] * 255;
    a[o * 4 + 2] = top2[o] * 255;
    a[o * 4 + 3] = id2[o] * 255;
  }
  return (strandMap = texture(a, S, 4));
}

export interface FurUniforms {
  /** 毛先のゆれ。モデルの座標で、毛の長さに対する割合 */
  uSway: { value: THREE.Vector3 };
  /** 毛の寝かせ具合。1=作ったまま、小さくすると逆立つ（驚いた猫） */
  uComb: { value: number };
  /** まゆ [x, y, 傾き, 曲がり] 左右。目の正面から見て、眼球の半径を 1 とした位置 */
  uBrowL: { value: THREE.Vector4 };
  uBrowR: { value: THREE.Vector4 };
  /** まぶたの縁 [上の仰角, 上の傾き, 下の仰角, 下の傾き](rad) 左右。目のまわりの線を、開いている所だけに引く */
  uLidL: { value: THREE.Vector4 };
  uLidR: { value: THREE.Vector4 };
  /** 耳の折れ具合 0..1（本人の左、右）。折れ目からのぞく耳の内側を、外の毛と同じ色にする */
  uFold: { value: THREE.Vector2 };
  /** 目の閉じ具合 0..1（本人の左、右）。閉じた目では、まわりの輪をまぶたの高さまで沈めて、丸い縁を消す */
  uShut: { value: THREE.Vector2 };
  /** 口角の位置(本人の左)と、口をへの字に小さく結ぶ具合 0..1。口角のまわりに残る黒い線を、毛の色で消す */
  uPout: { value: THREE.Vector4 };
}

export interface FurOptions {
  map: THREE.Texture | null;
  /** 毛束の図。R=束の中心ほど 1、GB=中心へのずれ（uv の向き、1.0 が tuft メートル） */
  tufts: THREE.Texture;
  tuft: number;
  sunVis: { value: number };
  /** 毛の長さの最大値(m) と、1m あたりの uv の長さ */
  max: number;
  per: number;
  /** 左の口角の位置 */
  mouth: THREE.Vector3;
  /** 左耳の付け根と折れ目の位置。右耳は左右を返して使う */
  ear: { base: THREE.Vector3; fold: THREE.Vector3 };
  /** 左目の中心・向き・半径と、開きの縁の角度(度)、下側だけ浅くする角度、目頭と目尻へ広げる角度（猫）。右目は左右を返して使う。
   * 切れ長の目だけ: rim=上側を浅くする角度・目頭を広げる角度・その向き・幅(度) / arch=上まぶたの縁の反り(目尻側の量・効き方、目頭側の量・効き方) */
  eye: { p: THREE.Vector3; q: THREE.Quaternion; r: number; open: number; low: number; wide?: number; rim?: [number, number, number, number]; arch?: [number, number, number, number] };
  /** まぶたの骨の番号 */
  lids: [number, number, number, number];
  /** 作図の姿勢で、これより上だけを顔として扱う高さ(m) */
  chin: number;
  tint: FurTint;
  /** 口のまわりを曲げる犬だけ（mouth.ts） */
  lips?: LipUniforms;
}

export interface Fur {
  mesh: THREE.SkinnedMesh;
  shells: THREE.SkinnedMesh;
  uniforms: FurUniforms;
  /** 層の数を変える */
  setLayers(n: number): void;
  /** 毛の長さ。1 が作ったときの長さ */
  setLength(k: number): void;
  readonly layers: number;
  dispose(): void;
}

/** 目の開きの縁からの角度(度)。d は目の正面から見た向きの単位ベクトル。tools/dogs/sculpt.py の eye_open と同じ式 */
const EYE_RIM = /* glsl */ `
uniform vec4 uEyeP; uniform mat3 uEyeM; uniform vec2 uEyeOpen, uShut; uniform float uChin, uEyeWide; uniform vec4 uEyeRim;
float eyeRim( vec3 d ) {
  float th = degrees( acos( clamp( d.z, -1.0, 1.0 ) ) ) - uEyeOpen.x + uEyeOpen.y * pow( max( - d.y / max( length( d.xy ), 1e-4 ), 0.0 ), 1.5 );
  if ( uEyeRim.x + uEyeRim.y > 0.0 ) {
    float q = ( degrees( atan( - d.x, d.y ) ) - uEyeRim.z ) / uEyeRim.w;
    th += uEyeRim.x * pow( max( d.y / max( length( d.xy ), 1e-4 ), 0.0 ), 1.5 ) - uEyeRim.y * exp( - q * q );
  }
  return uEyeWide > 0.0 ? th - uEyeWide * pow( abs( d.x ) / max( length( d.xy ), 1e-4 ), 3.0 ) : th;
}`;

const VERT_PARS = /* glsl */ `
attribute vec4 _fur; attribute vec2 _flow;
uniform float uMax, uCount, uBase, uFlow;
uniform vec3 uSway; uniform vec4 uLids; uniform float uComb;
varying float vH; varying float vLen; varying float vLid; varying vec3 vStrand; varying vec3 vBind; varying vec2 vStep;`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uStrandMap, uTuftMap;
uniform float uTile, uTuft, uCount, uSolid;
uniform vec3 uRimColor, uSunView; uniform float uRimStrength, uWrap, uSunVis; uniform vec2 uRim;
varying float vH; varying float vLen; varying float vLid; varying vec3 vStrand; varying vec3 vBind; varying vec2 vStep;
uniform vec4 uBrowL, uBrowR, uLidL, uLidR, uEar, uPout; uniform vec2 uFold;
uniform vec3 uRootTint, uRootWhite, uBrowTint, uEarFur, uLine, uMouthFur; uniform vec4 uBrowSize, uBrowPaint; uniform float uLineWide, uBrowKeep; uniform vec4 uSocket; uniform vec3 uGlow;
uniform vec4 uArch; uniform float uLineLow, uLineOut, uLineIn, uSpike;
float gH, gRel, gLong, gLine = 0.0; vec3 gT; vec2 gCv;
// 反った上まぶたの縁が、まん中よりどれだけ下がるか(度)。x: 目の正面から見た向きの、外への成分。tools/dogs/sculpt.py の lid_drop と同じ式
float lidDrop( float x ) {
  float k = max( min( abs( degrees( asin( clamp( x, -1.0, 1.0 ) ) ) ), 62.0 ) / 50.0, 1e-3 );
  return x > 0.0 ? uArch.x * pow( k, uArch.y ) : uArch.z * pow( k, uArch.w );
}
// 長い毛と短い毛の柄を、毛の長さでつなぐ。x=高さ y=毛ごとの乱数
vec2 strandAt( vec2 p, float k ) {
  vec4 t = texture2D( uStrandMap, p, 0.5 );
  return mix( t.ba, t.rg, k );
}
// p: 目の正面から見た位置。眼球の半径を 1 とし、x は外向き、y は上向き
float brow( vec2 p, vec4 b ) {
  vec2 q = p - b.xy;
  float c = cos( b.z ), s = sin( b.z );
  q = vec2( c * q.x + s * q.y, c * q.y - s * q.x );
  float u = q.x / uBrowSize.x, y = q.y + b.w * u * u;   // u: -1=目頭 1=目尻
  float th = uBrowSize.y * smoothstep( -1.15, uBrowSize.w, u ) * mix( 1.0, uBrowSize.z, smoothstep( -0.30, 1.10, u ) );
  return ( 1.0 - smoothstep( 0.30, 1.30, abs( y ) / max( th, 0.03 ) ) ) * ( 1.0 - smoothstep( 0.80, 1.15, abs( u ) ) );
}`;

function patch(m: THREE.MeshLambertMaterial, uniforms: Record<string, { value: unknown }>, shell: boolean, lips: boolean): void {
  m.defines = { ...(m.defines ?? {}), ...(shell ? { FUR_SHELL: '' } : {}) };
  m.customProgramCacheKey = () => (shell ? 'fur-shell' : 'fur-skin') + (lips ? '-lips' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${EYE_RIM}${VERT_PARS}${lips ? LIP_GLSL : ''}`)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        vec3 sink = vec3( 0.0 );
        float shut = position.x > 0.0 ? uShut.x : uShut.y;
        if ( shut > 0.0 && position.y > uChin && position.z > 0.0 ) {
          vec3 ev = vec3( abs( position.x ), position.yz ) - uEyeP.xyz, out1 = normalize( ev );
          float er = length( ev ) / uEyeP.w, th = eyeRim( out1 * uEyeM );
          float on = shut * step( 1.0, er ) * ( 1.0 - smoothstep( 1.08, 1.12, er ) ) * ( 1.0 - smoothstep( 12.0, 26.0, th ) );
          out1.x *= sign( position.x );
          sink = out1 * ( on * max( er - 1.026, 0.0 ) * uEyeP.w );
          objectNormal = normalize( mix( objectNormal, out1, on ) );
        }`,
      )
      .replace(
        '#include <morphnormal_vertex>',
        /* glsl */ `#include <morphnormal_vertex>
        // このあと objectNormal は骨で回される。毛を伸ばす向きは、位置と一緒にあとで1度だけ回すので、回す前のものを残す
        vec3 furN = normalize( objectNormal );`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #ifdef FUR_SHELL
          vH = 1.0 - float( gl_InstanceID ) / uCount;   // 外側の層から先に描く
        #else
          vH = uBase;
        #endif
        vLen = _fur.w * uMax;
        vBind = position;
        bvec4 onLid = equal( vec4( floor( skinIndex.x + 0.5 ) ), uLids );
        vLid = onLid.x || onLid.z ? 2.0 : onLid.y || onLid.w ? 1.0 : 0.0;   // 2=上まぶた 1=下まぶた
        vec3 comb = _fur.xyz * uComb;
        float lean = length( comb );
        // 根もとは立ち、先へ行くほど流れに沿って寝る
        vec3 transformed = position - sink + ( furN * ( vH * ( 1.0 - 0.72 * lean * pow( vH, 0.7 ) ) ) + comb * pow( vH, 1.25 ) ) * vLen;${lips ? '\n        transformed += lipMove( position );' : ''}
        vec3 strand = normalize( furN * ( 1.0 - 0.95 * lean * vH ) + comb * ( 0.25 + 1.2 * vH ) );
        vStep = _flow * ( uFlow * 1.25 * pow( vH, 0.25 ) * vLen / uCount );   // 層ひとつぶん先へ進む毛が、柄の上で動く量`,
      )
      .replace(
        '#include <skinning_vertex>',
        /* glsl */ `#include <skinning_vertex>
        #ifdef USE_SKINNING
          strand = ( skinMatrix * vec4( strand, 0.0 ) ).xyz;
        #endif
        transformed += uSway * ( vH * vH * vLen );
        vStrand = normalMatrix * strand;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${EYE_RIM}${FRAG_PARS}${lips ? LIP_GLSL : ''}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        gLong = smoothstep( 0.004, 0.022, vLen );
        vec3 cl = texture2D( uTuftMap, vMapUv ).rgb;
        gCv = cl.yz * 2.0 - 1.0;
        // 毛先ほど束の中心へ寄り、束の先がとがる
        vec2 shift = gCv * ( uTuft * mix( 0.12, 0.62, gLong ) * vH * vH );
        vec2 fuv = vMapUv * uTile;
        float big = smoothstep( 0.012, 0.030, vLen );
        vec2 st = strandAt( fuv + shift * uTile, big );
        #ifdef FUR_SHELL
          // 層と層のすき間を、半歩だけ根もと側の毛で埋める。埋めないと、1本の毛が粒の列に見える
          st.x = max( st.x, strandAt( fuv + ( shift + vStep * 0.5 ) * uTile, big ).x );
        #endif
        // 束の中心ほど長く、束の境目は短い
        float peak = 0.56 + 0.72 * cl.r;
        if ( uSpike > 0.0 ) peak = mix( peak, 0.14 + 1.22 * cl.r, uSpike );   // ごわごわの毛: 束の境目を深くして、先をとがらせる
        float tall = st.x * mix( 1.15, peak, gLong );
        // 1本の毛が画素より細くなったら、点々にならないよう柄を弱める
        vec2 fp = fwidth( fuv );
        float fine = smoothstep( 0.25, 1.0, max( fp.x, fp.y ) * ${STRANDS.toFixed(1)} * mix( 2.0, 1.0, big ) );
        #ifdef FUR_SHELL
          if ( vLen < 0.0009 ) discard;
          float fw = max( fwidth( tall ), 0.02 );
          float cover = smoothstep( vH - fw * 0.8, vH + fw * 0.8, tall );
          if ( cover < 0.28 ) discard;
          diffuseColor.a = cover;
          // 層の中でも毛の丸みに沿って明るさをつなぎ、層の段を消す
          gH = min( max( tall, vH ), vH + 1.0 / uCount );
        #else
          gH = uSolid * ( 0.30 + 0.60 * cl.r );   // 層を重ねないときは、束の陰だけを付ける
        #endif
        vec4 tx = texture2D( map, vMapUv + shift );
        // まゆ: 毛そのものを濃く染めるか、別の色の毛に塗りかえる。塗りかえるときは、根もとの陰も新しい色に合わせるので、明るさを読む前に塗る
        vec3 ed = vec3( 0.0, 0.0, -1.0 );
        float bw = 0.0;
        if ( vBind.y > uChin && vBind.z > 0.0 ) {
          ed = ( ( vec3( abs( vBind.x ), vBind.yz ) - uEyeP.xyz ) * uEyeM ) / uEyeP.w;
          bw = brow( ed.xy, vBind.x > 0.0 ? uBrowL : uBrowR ) * step( 0.0, ed.z );
          if ( uBrowPaint.a > 0.0 && ( vLid > 0.5 || length( ed ) < 1.085 ) ) bw = 0.0;   // 塗りかえるまゆは、まぶたと目の輪には乗せない。乗せると、目の上に白い弧が浮く
          if ( uBrowPaint.a > 0.0 ) {
            bw = smoothstep( 0.30, 0.70, bw + ( st.y - 0.5 ) * 0.55 + ( cl.r - 0.5 ) * 0.35 );
            tx.rgb = mix( tx.rgb, uBrowPaint.rgb, bw * uBrowPaint.a );
          }
        }
        // 毛の短い所や口の中は、柄の影響を受けない
        float has = smoothstep( 0.0006, 0.0030, vLen );
        float lum = dot( tx.rgb, vec3( 0.30, 0.55, 0.15 ) );
        // 根もとほど濃く、毛先ほど明るい。長い毛では、下の毛の並びと、上に乗った毛先の差をはっきり出す
        vec3 root = mix( uRootTint, uRootWhite, smoothstep( 0.30, 0.75, lum ) );
        float gapS = smoothstep( -0.10, 0.75, gH ), deep = smoothstep( -0.05, 0.80, gH );
        gapS = mix( gapS, 0.70 + 0.30 * gapS, max( fine, 0.35 ) );
        gRel = mix( 0.92, mix( 0.74 + 0.26 * gapS, mix( deep, 0.55 + 0.45 * deep, 0.55 * fine ), gLong ), has );
        vec3 tone = mix( root, vec3( 1.14, 1.13, 1.12 ), gRel );
        tone *= 1.0 + has * ( st.y - 0.5 ) * mix( 0.10, 0.24, gLong ) * ( 1.0 - 0.7 * fine );
        // 折れた耳のすき間からのぞく内側は、桃色のままだと切れこみに見える
        float fold = vBind.x > 0.0 ? uFold.x : uFold.y;
        if ( fold > 0.01 && vBind.y > uEar.y ) {
          float eu = dot( vec2( abs( vBind.x ), vBind.y ) - uEar.xy, uEar.zw );   // 0=付け根 1=折れ目
          float pink = smoothstep( 0.40, 0.75, tx.b / max( tx.g, 0.01 ) ) * smoothstep( 1.3, 1.9, tx.r / max( tx.g, 0.01 ) );
          tx.rgb = mix( tx.rgb, uEarFur, fold * pink * ( 1.0 - smoothstep( 0.95, 1.30, eu ) ) );
        }
        if ( vBind.y > uChin && vBind.z > 0.0 ) {
          if ( uBrowKeep > 0.0 ) bw *= 1.0 - uBrowKeep * smoothstep( 0.42, 0.62, lum );
          tone *= mix( vec3( 1.0 ), uBrowTint, bw );
          // 目のまわりの線。まぶたの縁は上が太く、下は細い。輪には、上下のまぶたの間だけに引く
          if ( uSocket.a > 0.0 && vLid < 0.5 ) {
            float sk = uSocket.a * ( 1.0 - bw ) * ( 1.0 - smoothstep( 1.06, 1.42, length( ed ) ) ) * ( 1.0 - smoothstep( 0.30, 0.60, lum ) );
            tx.rgb = mix( tx.rgb, uSocket.rgb, sk );
            tone = mix( tone, vec3( 1.0 ), 0.7 * sk );
          }
          float er = length( ed ), line = 0.0, gone = 1.0 - ( vBind.x > 0.0 ? uShut.x : uShut.y );   // gone: 目を開いている度合い
          if ( er < 1.12 ) {
            vec4 ld = vBind.x > 0.0 ? uLidL : uLidR;
            vec3 dir = ed / er;
            float th = eyeRim( dir ), eu = atan( cos( ld.y ) * dir.y - sin( ld.y ) * dir.x, dir.z ), el = atan( cos( ld.w ) * dir.y - sin( ld.w ) * dir.x, dir.z );
            // まぶたが下りている所では、輪の線も輪の内側の壁も塗らない。塗ると、まぶたの上に丸い線が浮く
            float top = ld.x + mix( 0.05, 0.24, smoothstep( 0.35, 0.75, ld.x ) );
            float wing = uLineOut * smoothstep( 0.10, 0.75, dir.x );
            if ( uArch.x + uArch.z > 0.0 ) top += radians( wing - lidDrop( cos( ld.y ) * dir.x + sin( ld.y ) * dir.y ) );
            // 下まぶたが輪の奥へ下がっているときは、上から見ると輪の奥の溝まで見える。溝の底まで塗る
            float deep = gone * ( 1.0 - smoothstep( 6.0, 10.0, degrees( ld.z ) + uEyeOpen.x - uEyeOpen.y ) );
            float part = ( 1.0 - smoothstep( top, top + 0.12, eu ) ) * max( smoothstep( ld.z - 0.10, ld.z - 0.02, el ), deep );
            if ( vLid > 0.5 ) {
              // 開いている間は、まぶたの縁から輪の奥まで続けて塗る
              float le = degrees( atan( ed.y, ed.z ) ), w;
              bool upper = le > 0.0;
              if ( uArch.x + uArch.z > 0.0 ) {
                upper = vLid > 1.5;
                if ( upper ) le += lidDrop( dir.x );
              }
              if ( upper ) {
                w = mix( 7.0, 10.0, smoothstep( -0.7, 0.2, ed.x ) );
                w = mix( w, max( w, uEyeOpen.x - uEyeRim.x - degrees( ld.x ) + 4.0 ), smoothstep( 0.64, 0.76, ld.x ) );
              } else w = mix( mix( 2.6, 5.0, gone ), 30.0, deep );
              if ( upper || deep < 0.01 ) w *= mix( 1.0, upper ? uLineWide : uLineLow, gone );   // 閉じた目の線は、細くしない
              if ( upper ) w += wing;
              line = 1.0 - smoothstep( w - 0.9, w + 0.9, abs( le ) );
            } else {
              float an = atan( dir.x, dir.y ), tail = ( an - 1.35 ) / 0.42;   // 輪の線。上が太く、下は細い
              float w = 2.4 + 4.2 * pow( max( 0.5 + 0.5 * cos( an ), 0.0 ), 1.2 ) + 1.0 * exp( - tail * tail );
              w *= uLineWide;
              if ( uLineLow != uLineWide ) w *= mix( 1.0, uLineLow / uLineWide, smoothstep( 0.1, -0.3, dir.y ) );
              // 下のふちは、上から見ると輪と顔の毛の間がのぞく。輪（顔の皮より低い所）は、毛のきわまで塗る
              w += 12.0 * smoothstep( 0.0, 0.5, - dir.y ) * ( 1.0 - smoothstep( 1.074, 1.082, er ) );
              // 目頭の側だけ、線を細くして、輪の壁を黒く塗らない
              float inner = uLineIn * smoothstep( -0.10, -0.45, dir.x );
              w *= 1.0 - 0.45 * inner;
              // 輪の内側の壁は、毛の長さが 0
              line = part * max( 1.0 - smoothstep( w - 0.7, w + 0.7, th ), ( 1.0 - inner ) * gone * ( 1.0 - min( smoothstep( 1.026, 1.036, er ), smoothstep( 0.0002, 0.0008, vLen ) ) ) );
              if ( uEyeWide > 0.0 ) line *= mix( 1.0, smoothstep( 0.70, 1.30, ld.x - ld.z ), smoothstep( 0.5, 0.9, abs( dir.x ) / max( length( dir.xy ), 1e-4 ) ) );   // 猫が目を細めたとき、目尻に縦の棒を残さない
            }
          }
          gLine = line;
          tx.rgb = mix( tx.rgb, uLine, line );
          tone = mix( tone, vec3( 1.0 ), line );
          ${lips ? /* glsl */ `if ( uLipMove.y * uLipK.z > 0.0 ) {
            // すぼめると、口角の横の色のある毛が鼻先へ寄る。口のまわりの毛の色のままに見せる
            vec3 la = lipAt( vBind );
            float up = la.y / uLipK.x, on = smoothstep( 0.45, 0.60, la.x ) * ( 1.0 - smoothstep( 1.08, 1.26, la.x + 0.10 * st.y ) ) * smoothstep( -0.060, -0.040, up ) * ( 1.0 - smoothstep( 0.020, 0.036, up + 0.012 * st.y ) );
            tx.rgb = mix( tx.rgb, uMouthFur, min( 1.0, uLipMove.y * 3.0 ) * uLipK.z * on * smoothstep( 0.0002, 0.0010, vLen ) * ( 1.0 - smoothstep( 0.30, 0.60, lum ) ) );
          }` : ''}
          ${lips ? 'if ( uLipMove.z > 0.0 && vLen < 0.0004 ) tx.rgb = lipTeeth( tx.rgb, vBind );' : ''}
          if ( uPout.w > 0.0 ) {
            float md = distance( vec3( abs( vBind.x ), vBind.yz ), uPout.xyz );
            tx.rgb = mix( tx.rgb, uMouthFur, uPout.w * ( 1.0 - smoothstep( 0.028, 0.040, md ) ) * ( 1.0 - smoothstep( 0.12, 0.35, lum ) ) );
          }
        }
        if ( uGlow.b != 1.0 ) tone *= mix( vec3( 1.0 ), uGlow, smoothstep( 0.30, 0.60, lum ) * smoothstep( 0.30, 0.95, - inverseTransformDirection( normalize( vNormal ), viewMatrix ).y ) );
        diffuseColor.rgb *= tx.rgb * tone;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        {
          // 毛束ごとの丸み: 束の中心から外へ、法線を少し開く
          vec3 px = dFdx( -vViewPosition ), py = dFdy( -vViewPosition );
          vec2 ux = dFdx( vMapUv ), uy = dFdy( vMapUv );
          vec3 a1 = cross( py, normal ), a2 = cross( normal, px );
          vec3 T = a1 * ux.x + a2 * uy.x, B = a1 * ux.y + a2 * uy.y;
          float inv = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-20 ) );
          normal = normalize( normal - ( T * gCv.x + B * gCv.y ) * inv * ( 0.40 * gLong * ( 0.25 + 0.75 * gH ) ) );
          gT = normalize( vStrand );
        }`,
      )
      .replace(
        '#include <lights_lambert_pars_fragment>',
        /* glsl */ `
        varying vec3 vViewPosition;
        struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          float d = dot( geometryNormal, directLight.direction );
          float dotNL = saturate( ( d + uWrap ) / ( 1.0 + uWrap ) );
          vec3 tint = mix( vec3( 1.08, 0.92, 0.84 ), vec3( 1.0 ), smoothstep( 0.0, 0.7, dotNL ) );
          vec3 irradiance = dotNL * directLight.color * tint * uSunVis;
          reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
          // 毛筋に沿ったつや
          vec3 hv = normalize( directLight.direction + geometryViewDir );
          float th = dot( gT, hv ), sh = pow( max( 0.0, 1.0 - th * th ), 14.0 );
          reflectedLight.directDiffuse += directLight.color * uSunVis * ( sh * saturate( d + 0.25 ) * 0.045 * gRel ) * ( 0.35 + material.diffuseColor );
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
        vec3 vdir = normalize( vViewPosition );
        float fres = pow( 1.0 - saturate( dot( normal, vdir ) ), 2.4 );
        float back = 0.35 + 0.65 * saturate( dot( normal, uSunView ) * 0.5 + 0.5 );
        outgoingLight += uRimColor * ( ( 1.0 - 0.85 * gLine ) * fres * back * uRimStrength * ( 0.45 + 0.55 * uSunVis ) * ( uRim.x + uRim.y * gRel ) ) * ( 0.25 + 0.75 * diffuseColor.rgb );
        // 白い毛が日なたで真っ白につぶれないよう、明るい所をゆるやかに抑える
        vec3 over = max( outgoingLight - 0.68, 0.0 );
        outgoingLight = min( outgoingLight, 0.68 ) + 0.30 * ( 1.0 - exp( - over / 0.42 ) );
        #ifndef FUR_SHELL
          diffuseColor.a = 1.0;
        #endif
        gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,
      );
  };
}

/** 皮のメッシュから、皮と毛の層のふたつを作る */
export function growFur(skin: THREE.SkinnedMesh, o: FurOptions): Fur {
  const own: FurUniforms = {
    uSway: { value: new THREE.Vector3() },
    uComb: { value: 1 },
    uBrowL: { value: new THREE.Vector4() },
    uBrowR: { value: new THREE.Vector4() },
    uLidL: { value: new THREE.Vector4(0.8, 0, -0.8, 0) },
    uLidR: { value: new THREE.Vector4(0.8, 0, -0.8, 0) },
    uFold: { value: new THREE.Vector2() },
    uShut: { value: new THREE.Vector2() },
    uPout: { value: new THREE.Vector4(o.mouth.x, o.mouth.y, o.mouth.z, 0) },
  };
  const count = { value: 1 }, solid = { value: 1 }, base = { value: 0.55 }, max = { value: o.max };
  const T = o.tint, b3 = T.brow, rgb = (c: [number, number, number]): { value: THREE.Vector3 } => ({ value: new THREE.Vector3(...c) });
  const dye = b3.tint.map((v) => 1 + (v - 1) * (b3.paint ? 0 : b3.amount)) as [number, number, number];
  const ex = o.ear.fold.x - o.ear.base.x, ey = o.ear.fold.y - o.ear.base.y, e2 = ex * ex + ey * ey;
  const uniforms = {
    ...own,
    uEar: { value: new THREE.Vector4(o.ear.base.x, o.ear.base.y, ex / e2, ey / e2) },
    uEyeP: { value: new THREE.Vector4(o.eye.p.x, o.eye.p.y, o.eye.p.z, o.eye.r) }, uEyeOpen: { value: new THREE.Vector2(o.eye.open, o.eye.low) }, uEyeWide: { value: o.eye.wide ?? 0 }, uEyeRim: { value: new THREE.Vector4(...(o.eye.rim ?? [0, 0, 90, 1])) }, uArch: { value: new THREE.Vector4(...(o.eye.arch ?? [0, 1, 0, 1])) },
    uEyeM: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(o.eye.q)) },
    uChin: { value: o.chin }, uRootTint: rgb(T.root[0]), uRootWhite: rgb(T.root[1]), uEarFur: rgb(T.ear), uLine: rgb(T.line), uLineWide: { value: T.lineWide }, uLineLow: { value: T.lineLow ?? T.lineWide }, uLineOut: { value: T.lineOut ?? 0 }, uLineIn: { value: T.lineIn ?? 0 }, uSpike: { value: T.spike ?? 0 }, uSocket: { value: new THREE.Vector4(...T.socket) }, uGlow: rgb(T.glow), uMouthFur: rgb(T.mouth), uRim: { value: new THREE.Vector2(...T.rim) },
    uBrowTint: rgb(dye), uBrowPaint: { value: new THREE.Vector4(...(b3.paint ?? [0, 0, 0]), b3.paint ? b3.amount : 0) }, uBrowSize: { value: new THREE.Vector4(...b3.size) }, uBrowKeep: { value: b3.keep ?? 0 },
    uStrandMap: { value: furStrands() }, uTuftMap: { value: o.tufts }, uTuft: { value: o.tuft * o.per },
    uLids: { value: new THREE.Vector4(...o.lids) }, uTile: { value: 1 / (o.per * TILE) }, uFlow: { value: 2 * o.per }, uMax: max, uCount: count, uSolid: solid, uBase: base,
    ...(o.lips ?? {}),
    uRimColor: dogLook.rimColor, uRimStrength: dogLook.rimStrength, uWrap: dogLook.wrap, uSunView: dogLook.sunView, uSunVis: o.sunVis,
  };
  const a = new THREE.MeshLambertMaterial({ map: o.map });
  a.name = 'fur-skin';
  patch(a, uniforms, false, !!o.lips);
  const b = new THREE.MeshLambertMaterial({ map: o.map, alphaToCoverage: true });
  // 透け具合は「どの標本点を塗るか」にだけ使い、画面の不透明度には書き込まない（書くとページの背景が透ける）
  b.blending = THREE.CustomBlending;
  b.blendSrc = THREE.OneFactor;
  b.blendDst = THREE.ZeroFactor;
  b.blendSrcAlpha = THREE.ZeroFactor;
  b.blendDstAlpha = THREE.OneFactor;
  b.name = 'fur-shell';
  patch(b, uniforms, true, !!o.lips);
  skin.material = a;
  // 毛のない所（口の中・まぶた・鼻の下）は層を描かない
  const g = skin.geometry, fur = g.getAttribute('_fur') as THREE.BufferAttribute, ix = g.index!;
  const keep: number[] = [];
  for (let i = 0; i < ix.count; i += 3) {
    const p = ix.getX(i), q = ix.getX(i + 1), r = ix.getX(i + 2);
    if (Math.max(fur.getW(p), fur.getW(q), fur.getW(r)) * o.max > 0.0012) keep.push(p, q, r);
  }
  const ig = new THREE.InstancedBufferGeometry();
  for (const n of Object.keys(g.attributes)) ig.setAttribute(n, g.attributes[n]);
  ig.setIndex(keep);
  ig.morphAttributes = g.morphAttributes;
  ig.morphTargetsRelative = g.morphTargetsRelative;
  ig.instanceCount = 0;
  const shells = new THREE.SkinnedMesh(ig, b);
  shells.name = 'fur-shells';
  shells.morphTargetInfluences = skin.morphTargetInfluences; // 4本足のときの形の補正は、皮と一緒に効かせる
  shells.bind(skin.skeleton, skin.bindMatrix);
  shells.frustumCulled = false;
  shells.visible = false;
  // 外の層から手前に描き、皮は最後。見えない所の塗りつぶしを減らす
  shells.renderOrder = -1;
  skin.parent!.add(shells);
  let layers = 0;
  return {
    mesh: skin,
    shells,
    uniforms: own,
    get layers() {
      return layers;
    },
    setLayers(n) {
      layers = Math.max(0, Math.round(n));
      shells.visible = layers > 0;
      ig.instanceCount = layers;
      count.value = Math.max(1, layers);
      solid.value = layers > 0 ? 0 : 1;
      base.value = layers > 0 ? 0 : 0.55;
    },
    setLength(k) {
      max.value = o.max * k;
    },
    dispose() {
      ig.dispose();
      a.dispose();
      b.dispose();
      o.tufts.dispose(); // もとの描き方からは外してあるので、ここで手放さないと、だれも手放さない
    },
  };
}
