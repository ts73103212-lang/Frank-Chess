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
}

export function makeEyeball(iris: string, dark: string, glow: string, open: number): THREE.ShaderMaterial & { uniforms: EyeballUniforms } {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uGaze: { value: new THREE.Vector2(0, 0) },
      uPupil: { value: 0.58 },
      uLid: { value: new THREE.Vector2(0.9, 0) },
      uLight: { value: new THREE.Color(1, 1, 1) },
      uIris: { value: new THREE.Color(iris) },
      uDark: { value: new THREE.Color(dark) },
      uGlow: { value: new THREE.Color(glow) },
      uSun: dogLook.sunView,
      uSize: { value: Math.sin((open * Math.PI) / 180) * 0.86 },
      uRim: { value: Math.cos((open * Math.PI) / 180) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec3 vE; varying vec3 vL;
      uniform vec3 uSun;
      void main() {
        vP = normalize( position );
        mat4 inv = inverse( modelViewMatrix );
        vE = ( inv * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz - position;
        vL = ( inv * vec4( uSun, 0.0 ) ).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uGaze, uLid; uniform float uPupil, uSize, uRim;
      uniform vec3 uIris, uDark, uGlow, uLight;
      varying vec3 vP; varying vec3 vE; varying vec3 vL;
      float aa( float d, float w ) { return 1.0 - smoothstep( -w, w, d ); }
      void main() {
        vec3 d = normalize( vP ), e = normalize( vE );
        vec3 g = normalize( vec3( uGaze, 1.0 ) );
        vec3 rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), g ) ), up = cross( g, rt );
        vec2 s = vec2( dot( d, rt ), dot( d, up ) ) / uSize;          // 1 = 虹彩の縁
        vec2 ev = vec2( dot( e, rt ), dot( e, up ) );
        float front = step( 0.0, dot( d, g ) );
        float rs = length( s );
        float px = max( fwidth( rs ), 0.004 ) * 1.1;
        // 白目: 縁へ向かって少し沈む
        float lim = smoothstep( uRim + 0.02, uRim + 0.34, d.z );
        vec3 c = mix( vec3( 0.80, 0.74, 0.72 ), vec3( 0.985, 0.975, 0.965 ), lim );
        c = mix( c, c * vec3( 0.90, 0.80, 0.76 ), ( 1.0 - smoothstep( 0.98, 1.30, rs ) ) * 0.45 );
        // 虹彩: 角膜の奥にあるので、見る向きで少しずれる
        vec2 q = s - ev * ( 0.22 * ( 1.0 - smoothstep( 0.6, 1.0, rs ) ) );
        float r = length( q ), an = atan( q.y, q.x );
        float ray = sin( an * 31.0 + sin( an * 9.0 ) * 1.7 ) * 0.5 + sin( an * 53.0 + 1.3 ) * 0.3;
        vec3 ir = mix( uIris, uDark, smoothstep( 0.62, 1.0, r + ray * 0.05 ) );
        ir = mix( ir, uGlow, ( 1.0 - smoothstep( -0.85, 0.15, q.y ) ) * ( 1.0 - smoothstep( 0.70, 1.02, r ) ) * 0.85 );   // 下側に光がたまる
        ir *= 1.0 + 0.16 * ray * smoothstep( uPupil * 0.8, uPupil + 0.2, r );
        ir = mix( ir, uDark * 0.55, smoothstep( 0.80, 1.0, r ) * 0.75 );
        c = mix( c, ir, aa( rs - 1.0, px ) * front );
        c = mix( c, vec3( 0.012, 0.008, 0.008 ), aa( r - uPupil, px * 1.6 + 0.02 ) * front );
        // まぶたの落ち影
        float cr = cos( -uLid.y ), sr = sin( -uLid.y );
        vec3 dr = vec3( d.x * cr - d.y * sr, d.x * sr + d.y * cr, d.z );
        float el = atan( dr.y, max( dr.z, 1e-3 ) );
        c *= mix( vec3( 1.0 ), vec3( 0.50, 0.42, 0.42 ), smoothstep( uLid.x - 0.42, uLid.x - 0.02, el ) * 0.85 );
        c *= uLight;
        // 瞳の光: 太陽の側に大きくひとつ、反対側に小さくひとつ
        vec2 l2 = normalize( vec2( vL.x, max( vL.y, 0.35 ) * 1.25 ) + vec2( 0.0001 ) );
        vec2 h = s - ev * 0.10;
        vec2 k1 = h - l2 * 0.50, k2 = h + l2 * vec2( 0.46, 0.44 );
        c = mix( c, vec3( 1.0 ), aa( length( k1 ) - 0.235, px * 0.8 + 0.02 ) * 0.97 );
        c = mix( c, vec3( 1.0 ), aa( length( k2 ) - 0.095, px * 0.8 + 0.02 ) * 0.70 );
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  return m as unknown as THREE.ShaderMaterial & { uniforms: EyeballUniforms };
}
