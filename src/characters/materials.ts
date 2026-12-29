import * as THREE from 'three';

/** 犬に当たる光の見え方。街ごとに焼き込み済みの背景と色を合わせるための共有値 */
export interface DogLook {
  rimColor: THREE.Color;
  rimStrength: number;
  wrap: number;
}

export const dogLook = {
  rimColor: { value: new THREE.Color('#ffd9a0') },
  rimStrength: { value: 0.85 },
  wrap: { value: 0.45 },
  /** 視点空間での太陽の向き。逆光側の輪郭だけを光らせる */
  sunView: { value: new THREE.Vector3(0.3, 0.6, -0.7) },
};

/** 毛: ランバートに「回り込む光」と「逆光で光る輪郭」を足した軽いもの */
export function makeFurMaterial(map: THREE.Texture | null, sunVis = { value: 1 }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ map });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSunVis = sunVis;
    s.uniforms.uRimColor = dogLook.rimColor;
    s.uniforms.uRimStrength = dogLook.rimStrength;
    s.uniforms.uWrap = dogLook.wrap;
    s.uniforms.uSunView = dogLook.sunView;
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor; uniform float uRimStrength; uniform float uWrap; uniform vec3 uSunView; uniform float uSunVis;`,
      )
      .replace(
        '#include <lights_lambert_pars_fragment>',
        `varying vec3 vViewPosition;
        struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          float d = dot( geometryNormal, directLight.direction );
          float dotNL = saturate( ( d + uWrap ) / ( 1.0 + uWrap ) );
          // 影側へ回り込む所は少し赤みを足して、毛の透け感を出す
          vec3 tint = mix( vec3( 1.06, 0.93, 0.86 ), vec3( 1.0 ), smoothstep( 0.0, 0.7, dotNL ) );
          vec3 irradiance = dotNL * directLight.color * tint * uSunVis;
          reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
        }
        void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
        }
        #define RE_Direct RE_Direct_Lambert
        #define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 vdir = normalize( vViewPosition );
        float fres = pow( 1.0 - saturate( dot( normal, vdir ) ), 2.6 );
        float back = 0.35 + 0.65 * saturate( dot( normal, uSunView ) * 0.5 + 0.5 );
        outgoingLight += uRimColor * ( fres * back * uRimStrength * ( 0.45 + 0.55 * uSunVis ) ) * ( 0.25 + 0.75 * diffuseColor.rgb );
        #include <opaque_fragment>`,
      );
  };
  return m;
}

/** 鼻・革ひも・金具・ペンダント。頂点色のアルファがつや。soft のときは、つやの弱い所ほど光を広くぼかす */
export function makeHardMaterial(sunVis = { value: 1 }, soft = false): THREE.MeshPhongMaterial {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0xffffff });
  m.customProgramCacheKey = () => (soft ? 'hard-soft' : 'hard');
  m.onBeforeCompile = (s) => {
    s.uniforms.uSunVis = sunVis;
    if (soft) s.fragmentShader = s.fragmentShader.replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nmaterial.specularShininess = mix( 9.0, 90.0, vColor.a * vColor.a );');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSunVis;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.25 + 0.75 * uSunVis; reflectedLight.directSpecular *= 0.3 + 0.7 * uSunVis;')
      .replace('#include <specularmap_fragment>', 'float specularStrength = vColor.a * 0.85;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a = 1.0;\n#include <opaque_fragment>');
  };
  return m;
}

export interface EyeUniforms {
  uGaze: { value: THREE.Vector2 };
  /** 上まぶた 0=全開 1=閉じる */
  uUpper: { value: number };
  /** 下まぶた 0=なし 1=閉じる */
  uLower: { value: number };
  /** まぶたの傾き。+で強気、-で悲しげ */
  uSlant: { value: number };
  /** 1 で「にっこり閉じ目」 */
  uHappy: { value: number };
  uPupil: { value: number };
  uSide: { value: number };
  uIris: { value: THREE.Color };
  uIrisDark: { value: THREE.Color };
  uLid: { value: THREE.Color };
  uLight: { value: THREE.Color };
}

/** 目はすべて計算で描く。どれだけ寄っても瞳の光がにじまない */
export function makeEyeMaterial(iris: string, irisDark: string, lid: string, side: 1 | -1): THREE.ShaderMaterial & { uniforms: EyeUniforms } {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uGaze: { value: new THREE.Vector2(0, 0.05) },
      uUpper: { value: 0.12 },
      uLower: { value: 0 },
      uSlant: { value: 0 },
      uHappy: { value: 0 },
      uPupil: { value: 0.40 },
      uSide: { value: side },
      uIris: { value: new THREE.Color(iris) },
      uIrisDark: { value: new THREE.Color(irisDark) },
      uLid: { value: new THREE.Color(lid) },
      uLight: { value: new THREE.Color(1, 1, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vP; varying vec3 vN; varying vec3 vV;
      void main() {
        vP = uv * 2.0 - 1.0;
        vN = normalize( normalMatrix * normal );
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vV = normalize( -mv.xyz );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uGaze; uniform float uUpper, uLower, uSlant, uHappy, uPupil, uSide;
      uniform vec3 uIris, uIrisDark, uLid, uLight;
      varying vec2 vP; varying vec3 vN; varying vec3 vV;
      float aa( float d, float w ) { return smoothstep( w, -w, d ); }
      void main() {
        vec2 p = vP; // x: 本人の左が +
        float px = max( fwidth( p.x ), fwidth( p.y ) ) * 0.9 + 0.004;
        // 白目。上はまぶたの影で少し暗い
        vec3 c = mix( vec3( 0.95, 0.93, 0.92 ), vec3( 1.0, 0.995, 0.98 ), smoothstep( -0.2, 0.5, 0.5 - p.y * 0.7 ) );
        c *= 0.86 + 0.14 * smoothstep( 1.02, 0.55, length( p * vec2( 1.0, 0.92 ) + vec2( 0.0, -0.05 ) ) );
        // 虹彩
        vec2 q = p - uGaze;
        float r = length( q );
        float ir = 0.70;
        float ang = atan( q.y, q.x );
        float ray = 0.5 + 0.5 * sin( ang * 23.0 + sin( ang * 7.0 ) * 2.0 );
        vec3 iris = mix( uIris, uIrisDark, smoothstep( 0.34, 0.66, r ) );
        iris *= 0.85 + 0.75 * smoothstep( 0.35, -0.80, q.y / ir );          // 下側ほど明るい
        iris *= 0.94 + 0.10 * ray * smoothstep( 0.30, 0.50, r );
        c = mix( c, iris, aa( r - ir, px ) );
        c = mix( c, uIrisDark * 0.45, aa( abs( r - ir ) - 0.028, px * 1.4 ) * 0.70 );
        c = mix( c, vec3( 0.018, 0.012, 0.012 ), aa( r - uPupil, px * 1.3 ) );
        // 光: 大きな映り込みと、対角の小さな光
        vec2 h1 = q - vec2( -0.20, 0.27 ) + uGaze * 0.25;
        vec2 h2 = q - vec2( 0.24, -0.27 ) + uGaze * 0.25;
        c = mix( c, vec3( 1.0 ), aa( length( h1 * vec2( 1.0, 0.92 ) ) - 0.165, px * 1.4 ) );
        c = mix( c, vec3( 1.0 ), aa( length( h2 ) - 0.070, px * 1.4 ) * 0.85 );
        c *= uLight;
        // まぶた
        float inner = -p.x * uSide;                      // +1 が目頭側
        float up = 1.02 - uUpper * 1.75 - uSlant * inner * 0.55 - 0.16 * p.x * p.x * ( 1.0 - uUpper );
        float lo = -1.04 + uLower * 1.30 + 0.10 * p.x * p.x;
        vec3 lid = uLid * uLight * ( 0.86 + 0.14 * smoothstep( -0.6, 0.9, p.y ) );
        lid *= 1.0 - 0.28 * smoothstep( 0.80, 1.0, length( p ) );
        float edge = 0.085;
        float inUp = aa( up - p.y, px ), inLo = aa( p.y - lo, px );
        vec3 line = vec3( 0.075, 0.040, 0.035 );
        c = mix( c, c * 0.55, aa( up - 0.16 - p.y, 0.13 ) * step( 0.001, uUpper ) );  // まぶたの落ち影
        c = mix( c, line, aa( up - edge - p.y, px ) );
        c = mix( c, lid, inUp );
        c = mix( c, line, aa( p.y - lo - edge * 0.6, px ) * step( 0.02, uLower ) );
        c = mix( c, lid, inLo * step( 0.02, uLower ) );
        // にっこり閉じ目（⌒）
        if ( uHappy > 0.01 ) {
          float arc = 0.26 - 0.62 * p.x * p.x;
          vec3 hc = mix( lid, line, aa( abs( p.y - arc ) - 0.085 * ( 1.0 - 0.45 * abs( p.x ) ), px ) * smoothstep( 0.98, 0.84, abs( p.x ) ) );
          float open = 1.0 - uHappy;
          float k = max( aa( arc + open * 1.4 - p.y, px ), aa( p.y - ( arc - open * 1.6 ), px ) );
          c = mix( c, hc, k );
        }
        // 縁
        c = mix( c, line, smoothstep( 0.86, 0.93, length( p ) + 0.03 * clamp( p.y, 0.0, 1.0 ) ) * ( 1.0 - max( inUp * step( 0.6, uUpper ), uHappy ) ) );
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  return m as unknown as THREE.ShaderMaterial & { uniforms: EyeUniforms };
}
