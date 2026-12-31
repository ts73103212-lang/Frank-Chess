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

/** 川の水。さざ波で向きをゆらし、遠景の絵を映す。日の当たる側だけ、きらきら光る */
/** 川の色。深い所と、波のあたま */
const RIVER = [new THREE.Color(0.045, 0.105, 0.075), new THREE.Color(0.105, 0.19, 0.125)] as const;
export function waterMaterial(o: { pano: THREE.Texture; sun: THREE.Vector3; color?: readonly [string, string] }): THREE.ShaderMaterial {
  const [deep, crest] = o.color?.map((c) => new THREE.Color(c)) ?? RIVER;
  return new THREE.ShaderMaterial({
    uniforms: { tPano: { value: o.pano }, uDetail: shared.uDetail, uSun: { value: o.sun }, uTime: shared.uTime, uTint: shared.uTint, uDeep: { value: deep }, uCrest: { value: crest } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tPano, uDetail; uniform vec3 uSun, uTint, uDeep, uCrest; uniform float uTime; varying vec3 vW;
      float wave( vec2 p ) {
        return texture2D( uDetail, p * vec2( 0.055, 0.105 ) + vec2( uTime * 0.012, uTime * 0.005 ) ).r
             + texture2D( uDetail, p.yx * vec2( 0.085, 0.045 ) + vec2( - uTime * 0.009, uTime * 0.014 ) ).r * 0.7;
      }
      void main() {
        vec3 e = cameraPosition - vW; float far = length( e ); vec3 v = e / far;
        float d = 0.18, h = wave( vW.xz );
        // 遠くの波は細かすぎて粒になるので、だんだん平らにする
        float k = 0.55 * smoothstep( 90.0, 8.0, far );
        vec3 n = normalize( vec3( ( h - wave( vW.xz + vec2( d, 0.0 ) ) ) * k, 1.0, ( h - wave( vW.xz + vec2( 0.0, d ) ) ) * k * 1.6 ) );
        vec3 r = reflect( - v, n ); r.y = abs( r.y );
        float lat = degrees( asin( clamp( r.y, 0.0, 1.0 ) ) ), lon = degrees( atan( r.x, - r.z ) );
        vec3 sky = texture2D( tPano, vec2( clamp( ( lon + 84.0 ) / 168.0, 0.002, 0.998 ), clamp( ( 34.0 - lat ) / 52.0, 0.004, 0.99 ) ) ).rgb;
        float f = 0.10 + 0.90 * pow( 1.0 - max( dot( n, v ), 0.0 ), 4.0 );
        vec3 deep = mix( uDeep, uCrest, smoothstep( 0.6, 1.15, h ) );
        vec3 c = mix( deep, sky * vec3( 0.94, 0.98, 0.92 ), f );
        float gl = pow( max( dot( r, uSun ), 0.0 ), 90.0 ) + 0.35 * pow( max( dot( r, normalize( vec3( 0.2, 0.42, - 1.0 ) ) ), 0.0 ), 220.0 );
        c += vec3( 1.0, 0.86, 0.62 ) * gl * smoothstep( 60.0, 12.0, far );
        gl_FragColor = vec4( min( c, vec3( 1.0 ) ) * uTint, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
}

/** 動くものの影と足もとの暗がり。床の材質がまとめて受け取る */
export const floorShared = {
  tShadow: { value: null as THREE.Texture | null },
  /** 影の絵が覆う範囲: x0, z0, 1/幅, 1/奥行 */
  uShadowRegion: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** 高さ 1m あたり、影が伸びる向きと長さ */
  uShadowLean: { value: new THREE.Vector2() },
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
  /** 坂や階段がある街。段の立ち上がりを、横を向いた面として描く */
  hill?: boolean;
}

/** 床に当たる光を受けとるための uniform の組。FLOOR_LIGHT と一緒に使う */
export type FloorLight = Record<'tSun' | 'tAmb' | 'uRegion' | 'uSunE' | 'uAmbScale', THREE.IUniform>;
/** 床の点 at に当たる光。日ざし・空の明かり・犬の影・足もとの暗がりを合わせる。dark は、ほかの物が落とす影 0..1 */
export const FLOOR_LIGHT = /* glsl */ `
  uniform sampler2D tSun, tAmb, tShadow; uniform vec4 uRegion, uShadowRegion; uniform vec4 uBlob[ 4 ]; uniform vec3 uSunE; uniform float uAmbScale;
  vec3 floorLight( vec2 at, float dark ) {
    vec2 r = clamp( ( at - uRegion.xy ) * uRegion.zw, 0.002, 0.998 );
    vec3 amb = texture2D( tAmb, r ).rgb; amb *= amb * uAmbScale;
    vec2 q = ( at - uShadowRegion.xy ) * uShadowRegion.zw;
    vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.03 ), q ) * smoothstep( vec2( 1.0 ), vec2( 0.97 ), q );
    float dyn = max( texture2D( tShadow, q ).r * e.x * e.y, dark ), ao = 1.0;
    for ( int i = 0; i < 4; i ++ ) { float d = length( at - uBlob[ i ].xy ) / uBlob[ i ].z; ao *= 1.0 - uBlob[ i ].w * exp( - d * d * 2.2 ); }
    return amb * ao + uSunE * texture2D( tSun, r ).r * ( 1.0 - dyn * 0.92 ) * mix( ao, 1.0, 0.45 );
  }`;

export function floorMaterial(o: FloorOptions): THREE.ShaderMaterial {
  const defines: Record<string, string> = {};
  if (o.gloss) defines.GLOSS = '';
  if (o.glow) defines.GLOW = '';
  if (o.hill) defines.HILL = '';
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
      uniform vec4 uMap, uRegion, uShadowRegion, uBoard; uniform vec4 uBlob[ 4 ]; uniform vec2 uShadowLean;
      uniform vec3 uSunE, uTint; uniform float uAmbScale, uTime, uTone;
      varying vec3 vW; ${GRADE}
      void main() {
        vec2 uv = ( vW.xz - uMap.xy ) * uMap.zw;
        #ifdef HILL
          // 段の立ち上がり: 絵を縦に貼り、空からの光が少ない分だけ暗くする。これで、下から見上げても段が読める
          vec3 up = cross( dFdx( vW ), dFdy( vW ) );
          float wall = step( abs( up.y ), 0.3 * length( up ) );
          uv = mix( uv, vec2( abs( up.x ) > abs( up.z ) ? vW.z : vW.x, vW.y ) * uMap.zw, wall );
          float tone = uTone * mix( 1.0, 0.62, wall );
        #else
          float tone = uTone;
        #endif
        vec3 albedo = texture2D( tAlbedo, uv ).rgb * tone;
        vec2 r = clamp( ( vW.xz - uRegion.xy ) * uRegion.zw, 0.002, 0.998 );
        float s = texture2D( tSun, r ).r;
        vec3 amb = texture2D( tAmb, r ).rgb; amb *= amb * uAmbScale;
        vec2 q = ( vW.xz - uShadowLean * vW.y - uShadowRegion.xy ) * uShadowRegion.zw;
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
