import * as THREE from 'three';
import { dogLook } from './materials';

/**
 * 毛。皮の上に薄い層を何枚も重ね、層ごとに毛の断面だけを残して描く。
 * 層の数を変えるだけで細かさを選べる。0 枚のときは、皮をふくらませて毛並みの陰影だけを描く。
 */

/** 毛の柄の1辺が、体の上で何 m にあたるか */
const TILE = 0.17;
const STRANDS = 84;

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

/** R=毛の高さ(円すい) G=毛ごとの乱数。1枚をすべての犬で使い回す */
export function furStrands(): THREE.DataTexture {
  if (strandMap) return strandMap;
  const S = 512, pts = scatter(STRANDS, 0.95, 7), cell = S / STRANDS, a = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / cell, v = (y + 0.5) / cell, cx = Math.floor(u), cy = Math.floor(v);
      let best = 0, id = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const gx = (cx + i + STRANDS) % STRANDS, gy = (cy + j + STRANDS) % STRANDS, k = (gy * STRANDS + gx) * 4;
          const dx = pts[k] - gx + cx + i - u, dy = pts[k + 1] - gy + cy + j - v;
          const h = (0.62 + 0.38 * pts[k + 2]) * (1 - Math.sqrt(dx * dx + dy * dy) / 0.98);
          if (h > best) {
            best = h;
            id = pts[k + 3];
          }
        }
      const o = (y * S + x) * 4;
      a[o] = best * 255;
      a[o + 1] = id * 255;
      a[o + 3] = 255;
    }
  return (strandMap = texture(a, S, 4));
}

export interface FurUniforms {
  /** 毛先のゆれ。モデルの座標で、毛の長さに対する割合 */
  uSway: { value: THREE.Vector3 };
  /** まゆ [x, y, 傾き, 曲がり] 左右 */
  uBrowL: { value: THREE.Vector4 };
  uBrowR: { value: THREE.Vector4 };
  /** まぶたの縁 [上の仰角, 上の傾き, 下の仰角, 下の傾き](rad) 左右。目のまわりの線を、開いている所だけに引く */
  uLidL: { value: THREE.Vector4 };
  uLidR: { value: THREE.Vector4 };
  /** 耳の折れ具合 0..1（本人の左、右）。折れ目からのぞく耳の内側を、外の毛と同じ色にする */
  uFold: { value: THREE.Vector2 };
  /** 目の閉じ具合 0..1（本人の左、右）。閉じた目では、まわりの輪をまぶたの高さまで沈めて、丸い縁を消す */
  uShut: { value: THREE.Vector2 };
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
  /** 左耳の付け根と折れ目の位置。右耳は左右を返して使う */
  ear: { base: THREE.Vector3; fold: THREE.Vector3 };
  /** 左目の中心・向き・半径と、まわりの輪の仰角(度)。右目は左右を返して使う */
  eye: { p: THREE.Vector3; q: THREE.Quaternion; r: number; open: number };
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

const VERT_PARS = /* glsl */ `
attribute vec4 _fur;
uniform float uMax, uCount, uBase;
uniform vec3 uSway;
uniform vec4 uEyeP; uniform mat3 uEyeM; uniform float uEyeOpen; uniform vec2 uShut;
varying float vH; varying float vLen; varying vec3 vStrand; varying vec3 vBind;`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uStrandMap, uTuftMap;
uniform float uTile, uTuft, uCount, uSolid;
uniform vec3 uRimColor, uSunView; uniform float uRimStrength, uWrap, uSunVis;
varying float vH; varying float vLen; varying vec3 vStrand; varying vec3 vBind;
uniform vec4 uBrowL, uBrowR, uLidL, uLidR, uEar; uniform vec2 uFold;
uniform vec4 uEyeP; uniform mat3 uEyeM; uniform float uEyeOpen;
float gH, gRel, gLong; vec3 gT; vec2 gCv;
float brow( vec2 p, vec4 b ) {
  vec2 q = p - b.xy;
  float c = cos( b.z ), s = sin( b.z );
  q = vec2( c * q.x + s * q.y, c * q.y - s * q.x );
  float u = q.x * sign( b.x ) / 0.040, y = q.y + b.w * u * u;   // u: -1=目頭 1=目尻
  float th = 0.0112 * mix( 1.0, 0.26, smoothstep( -0.35, 1.05, u ) ) * smoothstep( -1.25, -0.55, u );
  return ( 1.0 - smoothstep( 0.55, 1.0, abs( y ) / max( th, 0.0012 ) ) ) * ( 1.0 - smoothstep( 0.90, 1.10, abs( u ) ) );
}`;

function patch(m: THREE.MeshLambertMaterial, uniforms: Record<string, { value: unknown }>, shell: boolean): void {
  m.defines = { ...(m.defines ?? {}), ...(shell ? { FUR_SHELL: '' } : {}) };
  m.customProgramCacheKey = () => (shell ? 'fur-shell' : 'fur-skin');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        vec3 sink = vec3( 0.0 );
        float shut = position.x > 0.0 ? uShut.x : uShut.y;
        if ( shut > 0.0 && position.y > 0.6 && position.z > 0.0 ) {
          vec3 ev = vec3( abs( position.x ), position.yz ) - uEyeP.xyz, out1 = normalize( ev );
          float er = length( ev ) / uEyeP.w, th = degrees( acos( clamp( ( out1 * uEyeM ).z, -1.0, 1.0 ) ) ) - uEyeOpen;
          float on = shut * step( 1.0, er ) * ( 1.0 - smoothstep( 1.08, 1.12, er ) ) * ( 1.0 - smoothstep( 12.0, 26.0, th ) );
          out1.x *= sign( position.x );
          sink = out1 * ( on * max( er - 1.026, 0.0 ) * uEyeP.w );
          objectNormal = normalize( mix( objectNormal, out1, on ) );
        }
        // このあと objectNormal は骨で回される。毛を伸ばす向きは、位置と一緒にあとで1度だけ回すので、回す前のものを残す
        vec3 furN = objectNormal;`,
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
        vec3 comb = _fur.xyz;
        float lean = length( comb );
        // 根もとは立ち、先へ行くほど流れに沿って寝る
        vec3 transformed = position - sink + ( furN * ( vH * ( 1.0 - 0.68 * lean * pow( vH, 0.7 ) ) ) + comb * pow( vH, 1.25 ) ) * vLen;
        vec3 strand = normalize( furN * ( 1.0 - 0.95 * lean * vH ) + comb * ( 0.25 + 1.2 * vH ) );`,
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
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        gLong = smoothstep( 0.004, 0.022, vLen );
        vec3 cl = texture2D( uTuftMap, vMapUv ).rgb;
        gCv = cl.yz * 2.0 - 1.0;
        // 毛先ほど束の中心へ寄り、束の先がとがる
        vec2 shift = gCv * ( uTuft * mix( 0.12, 0.62, gLong ) * vH * vH );
        vec2 fuv = vMapUv * uTile;
        vec4 st = texture2D( uStrandMap, fuv + shift * uTile, 0.5 );
        // 束の中心ほど長く、束の境目は短い
        float tall = st.r * mix( 1.10, 0.66 + 0.62 * sqrt( cl.r ), gLong );
        // 1本の毛が画素より細くなったら、点々にならないよう柄を弱める
        vec2 fp = fwidth( fuv );
        float fine = smoothstep( 0.25, 1.0, max( fp.x, fp.y ) * ${STRANDS.toFixed(1)} );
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
        // 毛の短い所や口の中は、柄の影響を受けない
        float has = smoothstep( 0.0006, 0.0030, vLen );
        float lum = dot( tx.rgb, vec3( 0.30, 0.55, 0.15 ) );
        vec3 root = mix( vec3( 0.52, 0.34, 0.24 ), vec3( 0.70, 0.57, 0.48 ), smoothstep( 0.30, 0.75, lum ) );
        float gapS = smoothstep( -0.10, 0.75, gH ), gapC = 0.80 + 0.20 * smoothstep( 0.0, 0.55, cl.r * 0.80 + 0.50 * gH );
        gapS = mix( gapS, 0.70 + 0.30 * gapS, max( fine, 0.35 ) );
        gRel = mix( 0.92, mix( 0.74 + 0.26 * gapS, gapS * 0.55 + gapC * 0.45, gLong ), has );
        vec3 tone = mix( root, vec3( 1.04, 1.03, 1.02 ), gRel );
        tone *= 1.0 + has * ( st.g - 0.5 ) * 0.13 * ( 1.0 - 0.7 * fine );
        // 折れた耳のすき間からのぞく内側は、桃色のままだと切れこみに見える
        float fold = vBind.x > 0.0 ? uFold.x : uFold.y;
        if ( fold > 0.01 && vBind.y > uEar.y ) {
          float eu = dot( vec2( abs( vBind.x ), vBind.y ) - uEar.xy, uEar.zw );   // 0=付け根 1=折れ目
          float pink = smoothstep( 0.40, 0.75, tx.b / max( tx.g, 0.01 ) ) * smoothstep( 1.3, 1.9, tx.r / max( tx.g, 0.01 ) );
          tx.rgb = mix( tx.rgb, vec3( 0.66, 0.215, 0.030 ), fold * pink * ( 1.0 - smoothstep( 0.95, 1.30, eu ) ) );
        }
        // まゆ: 毛そのものを濃く染める
        if ( vBind.y > 0.6 && vBind.z > 0.0 ) {
          float bw = brow( vBind.xy, uBrowL ) + brow( vBind.xy, uBrowR );
          tone *= mix( vec3( 1.0 ), vec3( 0.34, 0.20, 0.15 ), min( bw, 1.0 ) * 0.88 );
          // 目のまわりの線: 上下のまぶたの間だけ。目尻は太く、少しはねる
          vec3 ev = vec3( abs( vBind.x ), vBind.yz ) - uEyeP.xyz;
          float er = length( ev );
          if ( er < uEyeP.w * 1.12 && er > uEyeP.w * 1.0232 ) {
            vec3 ed = ( ev * uEyeM ) / er;
            float th = degrees( acos( clamp( ed.z, -1.0, 1.0 ) ) ) - uEyeOpen, an = atan( ed.x, ed.y );
            float tail = ( an - 1.35 ) / 0.42, w = 1.5 + 2.4 * pow( max( 0.5 + 0.5 * cos( an ), 0.0 ), 1.5 ) + 2.6 * exp( - tail * tail );
            vec4 ld = vBind.x > 0.0 ? uLidL : uLidR;
            float eu = atan( cos( ld.y ) * ed.y - sin( ld.y ) * ed.x, ed.z ), el = atan( cos( ld.w ) * ed.y - sin( ld.w ) * ed.x, ed.z );
            float line = ( 1.0 - smoothstep( w - 0.7, w + 0.7, th ) ) * ( 1.0 - smoothstep( ld.x + 0.02, ld.x + 0.10, eu ) ) * smoothstep( ld.z - 0.08, ld.z, el );
            tx.rgb = mix( tx.rgb, vec3( 0.017, 0.007, 0.005 ), line );
            tone = mix( tone, vec3( 1.0 ), line );
          }
        }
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
        outgoingLight += uRimColor * ( fres * back * uRimStrength * ( 0.45 + 0.55 * uSunVis ) * ( 0.35 + 0.65 * gRel ) ) * ( 0.25 + 0.75 * diffuseColor.rgb );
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
    uBrowL: { value: new THREE.Vector4() },
    uBrowR: { value: new THREE.Vector4() },
    uLidL: { value: new THREE.Vector4(0.8, 0, -0.8, 0) },
    uLidR: { value: new THREE.Vector4(0.8, 0, -0.8, 0) },
    uFold: { value: new THREE.Vector2() },
    uShut: { value: new THREE.Vector2() },
  };
  const count = { value: 1 }, solid = { value: 1 }, base = { value: 0.55 }, max = { value: o.max };
  const ex = o.ear.fold.x - o.ear.base.x, ey = o.ear.fold.y - o.ear.base.y, e2 = ex * ex + ey * ey;
  const uniforms = {
    ...own,
    uEar: { value: new THREE.Vector4(o.ear.base.x, o.ear.base.y, ex / e2, ey / e2) },
    uEyeP: { value: new THREE.Vector4(o.eye.p.x, o.eye.p.y, o.eye.p.z, o.eye.r) }, uEyeOpen: { value: o.eye.open },
    uEyeM: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(o.eye.q)) },
    uStrandMap: { value: furStrands() }, uTuftMap: { value: o.tufts }, uTuft: { value: o.tuft * o.per },
    uTile: { value: 1 / (o.per * TILE) }, uMax: max, uCount: count, uSolid: solid, uBase: base,
    uRimColor: dogLook.rimColor, uRimStrength: dogLook.rimStrength, uWrap: dogLook.wrap, uSunView: dogLook.sunView, uSunVis: o.sunVis,
  };
  const a = new THREE.MeshLambertMaterial({ map: o.map });
  a.name = 'fur-skin';
  patch(a, uniforms, false);
  const b = new THREE.MeshLambertMaterial({ map: o.map, alphaToCoverage: true });
  // 透け具合は「どの標本点を塗るか」にだけ使い、画面の不透明度には書き込まない（書くとページの背景が透ける）
  b.blending = THREE.CustomBlending;
  b.blendSrc = THREE.OneFactor;
  b.blendDst = THREE.ZeroFactor;
  b.blendSrcAlpha = THREE.ZeroFactor;
  b.blendDstAlpha = THREE.OneFactor;
  b.name = 'fur-shell';
  patch(b, uniforms, true);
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
  ig.instanceCount = 0;
  const shells = new THREE.SkinnedMesh(ig, b);
  shells.name = 'fur-shells';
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
    },
  };
}
