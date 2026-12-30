import * as THREE from 'three';
import { dogLook } from './materials';

/** 立体の目玉。虹彩は角膜の奥にあるように見せ、瞳の光は太陽の側に置く */
export interface EyeballUniforms {
  /** 視線。目の座標での傾き */
  uGaze: { value: THREE.Vector2 };
  /** 瞳孔の大きさ（虹彩に対する割合） */
  uPupil: { value: number };
  /** 上まぶたの縁の仰角と、まぶたの傾き(rad)。落ち影に使う */
  uLid: { value: THREE.Vector2 };
  uLight: { value: THREE.Color };
  /** 虹彩の大きさ（目の向きに直した正弦）。驚いたときに小さくする */
  uSize: { value: number };
  /** 見る人の側へ黒目を寄せる割合。横から見ても黒目がかくれないようにする。何かを見つめている間は小さくする */
  uView: { value: number };
}

/** open: 目の開き(度)。size: 黒目の大きさ（目の開きに対する割合） */
export function makeEyeball(iris: string, dark: string, glow: string, open: number, size: number): THREE.ShaderMaterial & { uniforms: EyeballUniforms } {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uGaze: { value: new THREE.Vector2(0, 0) },
      uPupil: { value: 0.58 },
      uLid: { value: new THREE.Vector2(0.9, 0) },
      uLight: { value: new THREE.Color(1, 1, 1) },
      uView: { value: 0 },
      uIris: { value: new THREE.Color(iris) },
      uDark: { value: new THREE.Color(dark) },
      uGlow: { value: new THREE.Color(glow) },
      uSun: dogLook.sunView,
      uSize: { value: Math.sin((open * Math.PI) / 180) * size },
      uRim: { value: Math.cos((open * Math.PI) / 180) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec3 vE; varying vec3 vL; varying vec3 vG;
      uniform vec3 uSun; uniform vec2 uGaze; uniform float uView;
      void main() {
        vP = normalize( position );
        mat4 inv = inverse( modelViewMatrix );
        vec3 eye = ( inv * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
        vE = eye - position;
        eye = normalize( eye );
        vec3 g = normalize( vec3( uGaze, 1.0 ) );
        vG = normalize( mix( g, normalize( vec3( eye.x, mix( g.y, eye.y, 0.3 ), max( eye.z, 0.0 ) + 0.001 ) ), uView * smoothstep( -0.45, 0.25, eye.z ) ) );
        vL = ( inv * vec4( uSun, 0.0 ) ).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uLid; uniform float uPupil, uSize, uRim;
      uniform vec3 uIris, uDark, uGlow, uLight;
      varying vec3 vP; varying vec3 vE; varying vec3 vL; varying vec3 vG;
      float aa( float d, float w ) { return 1.0 - smoothstep( -w, w, d ); }
      void main() {
        vec3 d = normalize( vP ), e = normalize( vE );
        vec3 g = normalize( vG );
        vec3 rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), g ) ), up = cross( g, rt );
        vec2 s = vec2( dot( d, rt ), dot( d, up ) ) / uSize;          // 1 = 虹彩の縁
        vec2 ev = vec2( dot( e, rt ), dot( e, up ) );
        float front = step( 0.0, dot( d, g ) );
        float rs = length( s );
        float px = max( fwidth( rs ), 0.004 ) * 1.1;
        // 白目: 縁へ向かって少し沈む
        float lim = smoothstep( uRim + 0.02, uRim + 0.34, d.z );
        vec3 c = mix( vec3( 0.70, 0.60, 0.54 ), vec3( 0.955, 0.925, 0.890 ), lim );
        c = mix( c, c * vec3( 0.90, 0.80, 0.76 ), ( 1.0 - smoothstep( 0.98, 1.30, rs ) ) * 0.45 );
        // 虹彩: 角膜の奥にあるので、見る向きで少しずれる
        vec2 q = s - ev * ( 0.22 * ( 1.0 - smoothstep( 0.6, 1.0, rs ) ) );
        float r = length( q ), an = atan( q.y, q.x );
        float ray = sin( an * 31.0 + sin( an * 9.0 ) * 1.7 ) * 0.5 + sin( an * 53.0 + 1.3 ) * 0.3;
        vec3 ir = mix( uIris, uDark, smoothstep( 0.62, 1.0, r + ray * 0.05 ) );
        ir = mix( ir, uGlow, ( 1.0 - smoothstep( -0.85, 0.15, q.y ) ) * ( 1.0 - smoothstep( 0.70, 1.02, r ) ) * 0.85 );   // 下側に光がたまる
        ir *= ( 1.0 + 0.10 * ray * smoothstep( uPupil * 0.8, uPupil + 0.2, r ) ) * mix( 1.0, 0.40, smoothstep( -0.30, 0.75, q.y ) );   // 上はまぶたの陰で暗い
        ir = mix( ir, uDark * 0.55, smoothstep( 0.80, 1.0, r ) * 0.75 );
        c = mix( c, ir, aa( rs - 1.0, px ) * front );
        c = mix( c, vec3( 0.012, 0.008, 0.008 ), aa( r - uPupil, px * 1.6 + 0.02 ) * front );
        // まぶたの落ち影
        float cr = cos( -uLid.y ), sr = sin( -uLid.y );
        vec3 dr = vec3( d.x * cr - d.y * sr, d.x * sr + d.y * cr, d.z );
        float el = atan( dr.y, max( dr.z, 1e-3 ) );
        c *= mix( vec3( 1.0 ), vec3( 0.50, 0.42, 0.42 ), smoothstep( uLid.x - 0.42, uLid.x - 0.02, el ) * 0.85 );
        c *= uLight;
        // 瞳の光: 太陽の側に大きくひとつ、左右の反対側に小さくひとつ
        vec2 l2 = normalize( vec2( vL.x, max( vL.y, 0.35 ) * 1.25 ) + vec2( 0.0001 ) );
        vec2 h = s - ev * 0.10;
        vec2 k1 = h - l2 * 0.46, k2 = h - l2 * vec2( -0.62, 0.52 );
        c = mix( c, vec3( 1.0 ), aa( length( k1 ) - 0.18, px * 0.8 + 0.055 ) * 0.95 );
        c = mix( c, vec3( 1.0 ), aa( length( k2 ) - 0.075, px * 0.8 + 0.04 ) * 0.60 );
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  return m as unknown as THREE.ShaderMaterial & { uniforms: EyeballUniforms };
}
