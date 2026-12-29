import * as THREE from 'three';

// 街の材質。光は事前に焼き込んであり、実行時の計算は最小限にする。
// 色調(gradeLin)は tools/world/rome.py の grade() と同じ式。片方を変えたら両方を直すこと。

export const GRADE = /* glsl */ `
  vec3 gradeLin( vec3 x ) {
    x *= 0.92;
    x = x * ( 1.0 + x / 6.0 ) / ( 1.0 + x );
    x = clamp( x * 1.62, 0.0, 1.0 );
    float l = dot( x, vec3( 0.2126, 0.7152, 0.0722 ) );
    return clamp( mix( vec3( l ), x, 1.16 ), 0.0, 1.0 );
  }`;

/** すべての材質が共有する値 */
export const shared = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  /** 揺すられた木: xyz=中心, w=強さ */
  uShake: { value: new THREE.Vector4(0, 0, 0, 0) },
  uDetail: { value: null as THREE.Texture | null },
  /** 全体の明るさの色（夜・演出用）。既定は白 */
  uTint: { value: new THREE.Color(1, 1, 1) },
};

/** 焼き込み済みの建物・小物。細かなざらつきだけを足して、寄ったときのぼけを和らげる */
export function bakedMaterial(map: THREE.Texture, detailRepeat = 26): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDetail = shared.uDetail;
    s.uniforms.uTint = shared.uTint;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uDetail; uniform vec3 uTint;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float dt = texture2D( uDetail, vMapUv * ${detailRepeat.toFixed(1)} ).r;
        diffuseColor.rgb *= ( 0.84 + 0.32 * dt ) * uTint;`,
      );
  };
  return m;
}

const WIND = /* glsl */ `
  uniform float uTime; uniform float uWind; uniform vec4 uShake;
  vec3 sway( vec3 p, float w ) {
    float a = uTime * 1.35 + p.x * 0.55 + p.z * 0.40;
    float g = 0.55 + 0.45 * sin( uTime * 0.31 + p.x * 0.09 );
    vec3 d = vec3( sin( a ) + 0.45 * sin( a * 2.3 + p.y * 2.0 ), 0.35 * sin( a * 1.7 + 1.0 ), 0.6 * cos( a * 0.9 + p.y ) );
    vec3 o = d * 0.034 * w * g * uWind;
    float k = uShake.w * smoothstep( 2.3, 0.4, distance( p, uShake.xyz ) );
    o += vec3( sin( uTime * 38.0 + p.y * 5.0 ), 0.4 * sin( uTime * 31.0 + p.x * 4.0 ), cos( uTime * 34.0 + p.z * 5.0 ) ) * 0.055 * k * ( 0.4 + w );
    return p + o;
  }`;

/** 葉: 頂点色に光、アルファに揺れの重み */
export function leafMaterial(map: THREE.Texture, colorScale: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: map }, uScale: { value: colorScale }, uTint: shared.uTint, uTime: shared.uTime, uWind: shared.uWind, uShake: shared.uShake },
    vertexShader: /* glsl */ `
      attribute vec4 color; varying vec2 vUv; varying vec3 vC; uniform float uScale; ${WIND}
      void main() {
        vUv = uv; vC = color.rgb * color.rgb * uScale;
        vec4 w = modelMatrix * vec4( position, 1.0 );
        w.xyz = sway( w.xyz, color.a * 1.6 );
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform vec3 uTint; varying vec2 vUv; varying vec3 vC; ${GRADE}
      void main() {
        vec4 t = texture2D( tMap, vUv );
        // 遠くで葉がやせないよう、縁の幅を画素に合わせてから抜く
        float a = clamp( ( t.a - 0.42 ) / max( fwidth( t.a ), 0.0001 ) + 0.5, 0.0, 1.0 );
        if ( a < 0.35 ) discard;
        gl_FragColor = vec4( gradeLin( t.rgb * vC ) * uTint, a );
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });
}

/** 旗・洗濯物・果実・木の芯（頂点色だけ） */
export function vertexMaterial(colorScale: number, double: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: colorScale }, uTint: shared.uTint, uTime: shared.uTime, uWind: shared.uWind, uShake: shared.uShake },
    vertexShader: /* glsl */ `
      attribute vec4 color; varying vec3 vC; uniform float uScale; ${WIND}
      void main() {
        vec4 w = modelMatrix * vec4( position, 1.0 );
        vec3 p = sway( w.xyz, color.a * 3.4 );
        vC = color.rgb * color.rgb * uScale * ( 1.0 + ( p.x - w.x ) * 1.6 );
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; varying vec3 vC; ${GRADE}
      void main() { gl_FragColor = vec4( gradeLin( vC ) * uTint, 1.0 ); 
        #include <colorspace_fragment>
      }`,
    side: double ? THREE.DoubleSide : THREE.FrontSide,
  });
}

/** 動くものの影と足もとの暗がり。床の材質がまとめて受け取る */
export const floorShared = {
  tShadow: { value: null as THREE.Texture | null },
  /** 影の絵が覆う範囲: x0, z0, 1/幅, 1/奥行 */
  uShadowRegion: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** x, z, 半径, 濃さ */
  uBlob: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0.3, 0)) },
};

export interface FloorOptions {
  albedo: THREE.Texture;
  gloss?: THREE.Texture;
  /** 世界座標(x,z) → 絵の座標: u = (x - x0) * sx, v = (z - z0) * sz */
  map: [number, number, number, number];
  sun: THREE.Texture;
  amb: THREE.Texture;
  region: [number, number, number, number];
  sunE: THREE.Vector3;
  ambScale: number;
  glow?: THREE.Texture;
  /** 盤の範囲: x0, z0(北端), 1/幅, 1/奥行 */
  board?: [number, number, number, number];
  tone?: number;
}

export function floorMaterial(o: FloorOptions): THREE.ShaderMaterial {
  const defines: Record<string, string> = {};
  if (o.gloss) defines.GLOSS = '';
  if (o.glow) defines.GLOW = '';
  return new THREE.ShaderMaterial({
    defines,
    uniforms: {
      tAlbedo: { value: o.albedo },
      tGloss: { value: o.gloss ?? null },
      tSun: { value: o.sun },
      tAmb: { value: o.amb },
      tGlow: { value: o.glow ?? null },
      uMap: { value: new THREE.Vector4(...o.map) },
      uRegion: { value: new THREE.Vector4(...o.region) },
      uBoard: { value: new THREE.Vector4(...(o.board ?? [0, 0, 0, 0])) },
      uSunE: { value: o.sunE },
      uAmbScale: { value: o.ambScale },
      uTone: { value: o.tone ?? 1 },
      uTint: shared.uTint,
      uTime: shared.uTime,
      ...floorShared,
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tAlbedo, tGloss, tSun, tAmb, tShadow, tGlow;
      uniform vec4 uMap, uRegion, uShadowRegion, uBoard; uniform vec4 uBlob[ 4 ];
      uniform vec3 uSunE, uTint; uniform float uAmbScale, uTime, uTone;
      varying vec3 vW; ${GRADE}
      void main() {
        vec2 uv = ( vW.xz - uMap.xy ) * uMap.zw;
        vec3 albedo = texture2D( tAlbedo, uv ).rgb * uTone;
        vec2 r = clamp( ( vW.xz - uRegion.xy ) * uRegion.zw, 0.002, 0.998 );
        float s = texture2D( tSun, r ).r;
        vec3 amb = texture2D( tAmb, r ).rgb; amb *= amb * uAmbScale;
        vec2 q = ( vW.xz - uShadowRegion.xy ) * uShadowRegion.zw;
        vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.03 ), q ) * smoothstep( vec2( 1.0 ), vec2( 0.97 ), q );
        float dyn = texture2D( tShadow, q ).r * e.x * e.y;
        float ao = 1.0;
        for ( int i = 0; i < 4; i ++ ) {
          float d = length( vW.xz - uBlob[ i ].xy ) / uBlob[ i ].z;
          ao *= 1.0 - uBlob[ i ].w * exp( - d * d * 2.2 );
        }
        float sun = s * ( 1.0 - dyn * 0.92 );
        vec3 c = gradeLin( albedo * ( amb * ao + uSunE * sun * mix( ao, 1.0, 0.45 ) ) );
        #ifdef GLOSS
          vec3 v = normalize( cameraPosition - vW );
          float g = texture2D( tGloss, uv ).r;
          float f = 0.03 + 0.97 * pow( 1.0 - v.y, 5.0 );
          vec3 sky = mix( vec3( 1.0, 0.80, 0.60 ), vec3( 0.42, 0.62, 0.96 ), smoothstep( 0.02, 0.55, v.y ) );
          vec3 rf = vec3( - v.x, v.y, - v.z );
          float gl = pow( max( dot( rf, normalize( vec3( -0.42, 0.40, -1.0 ) ) ), 0.0 ), 18.0 );
          c += sky * g * f * ( 0.30 + 0.35 * s ) * ao * ( 1.0 - 0.5 * dyn );
          c += vec3( 1.0, 0.74, 0.44 ) * gl * g * g * 0.20 * ( 0.25 + 0.75 * sun ) * ao;
        #endif
        #ifdef GLOW
          vec2 b = ( vW.xz - uBoard.xy ) * uBoard.zw;
          if ( b.x > 0.0 && b.x < 1.0 && b.y > 0.0 && b.y < 1.0 ) {
            vec3 gw = texture2D( tGlow, b ).rgb;
            vec2 t = abs( fract( b * 8.0 ) - 0.5 );
            float edge = max( t.x, t.y );
            float shape = 0.35 + 0.65 * smoothstep( 0.30, 0.47, edge ) * smoothstep( 0.500, 0.480, edge );
            c += gw * shape;
          }
        #endif
        gl_FragColor = vec4( min( c, vec3( 1.0 ) ) * uTint, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
}

/** 遠景。画像は緯度経度に等間隔なので、球の一部にそのまま貼れる */
export const PANO = { lon: 84, latMin: -18, latMax: 34 };

export function panoMesh(map: THREE.Texture, radius: number, transparent: boolean): THREE.Mesh {
  const phi = THREE.MathUtils.degToRad(PANO.lon * 2);
  const t0 = THREE.MathUtils.degToRad(90 - PANO.latMax);
  const t1 = THREE.MathUtils.degToRad(90 - PANO.latMin);
  const seg = 36, rings = 10;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  // 最後の1段は絵の下端の色を足もとまで引きのばす（手すりのすき間から空が見えないように）
  for (let j = 0; j <= rings + 1; j++) {
    const th = j > rings ? t1 + 0.95 : t0 + ((t1 - t0) * j) / rings;
    for (let i = 0; i <= seg; i++) {
      const a = -phi / 2 + (phi * i) / seg; // 0 = 北(-z)、+ が東(+x)
      pos.push(Math.sin(a) * Math.sin(th) * radius, Math.cos(th) * radius, -Math.cos(a) * Math.sin(th) * radius);
      uv.push(i / seg, Math.min(1, j / rings) * 0.998);
    }
  }
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i;
      idx.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, depthWrite: false, transparent });
  m.color = shared.uTint.value;
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = transparent ? -9 : -10;
  mesh.frustumCulled = false;
  return mesh;
}

/** 壁のざらつき用の継ぎ目ない雑音 */
export function detailTexture(size = 256): THREE.Texture {
  const n = new Float32Array(size * size);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [cells, amp] of [[64, 0.5], [32, 0.35], [128, 0.35], [16, 0.2]] as const) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = rnd() - 0.5;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, fy = (y / size) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0;
        const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
        const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
        const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        n[y * size + x] += (a * (1 - ty) + b * ty) * amp;
      }
  }
  const d = new Uint8Array(size * size * 4);
  for (let i = 0; i < n.length; i++) {
    const v = Math.max(0, Math.min(255, 128 + n[i] * 300));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
