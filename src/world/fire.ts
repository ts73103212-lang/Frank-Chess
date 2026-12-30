import * as THREE from 'three';
import { shared } from './shaders';

/** かがり火の炎。火皿の上に、カメラを向く板を1枚ずつ立てる。1回の描画で済む */
export class Fires {
  readonly mesh: THREE.InstancedMesh;

  constructor(max = 4) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.95, 1.35).translate(0, 0.54, 0),
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime },
        vertexShader: /* glsl */ `
          uniform float uTime; varying vec2 u; varying float s;
          void main() {
            vec3 o = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
            vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), cameraPosition - o ) );
            u = uv; s = fract( o.x * 0.37 + o.z * 0.71 ) * 40.0;
            float up = max( position.y, 0.0 );
            o += side * ( position.x + 0.07 * up * up * sin( uTime * 5.3 + s + up * 3.0 ) ) + vec3( 0.0, position.y, 0.0 );
            gl_Position = projectionMatrix * viewMatrix * vec4( o, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec2 u; varying float s;
          float h( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 43758.5 ); }
          float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h( i + vec2( 0.0, 1.0 ) ), h( i + 1.0 ), f.x ), f.y ); }
          void main() {
            float x = ( u.x - 0.5 ) * 2.0, y = u.y;
            // 下は太く、上へ行くほど細くちぎれる
            float w = n( vec2( x * 2.4 + s, y * 2.6 - uTime * 2.6 ) ) * 0.62 + n( vec2( x * 5.6 - s, y * 5.8 - uTime * 4.6 ) ) * 0.38;
            float body = 1.0 - smoothstep( 0.0, 1.0, abs( x ) / ( 0.80 * pow( 1.0 - y, 0.62 ) * smoothstep( - 0.05, 0.22, y ) + 0.001 ) );
            // ふちに近いほど、ゆらぎを小さくする。火の粉のような切れはしを、横へ飛ばさない
            float f = body * 1.25 + ( w - 0.52 ) * ( 0.55 + 1.3 * y ) * smoothstep( 0.0, 0.42, body ) - y * 0.28;
            float a = smoothstep( 0.10, 0.34, f );
            vec3 c = mix( vec3( 0.95, 0.20, 0.03 ), vec3( 1.0, 0.55, 0.08 ), smoothstep( 0.18, 0.55, f ) );
            c = mix( c, vec3( 1.0, 0.90, 0.52 ), smoothstep( 0.52, 0.98, f ) );
            // まわりの空気も、ほんのり明るむ
            float halo = 0.20 * exp( - 5.5 * ( x * x + ( y - 0.32 ) * ( y - 0.32 ) * 3.0 ) ) * ( 0.88 + 0.12 * sin( uTime * 9.0 + s ) );
            vec3 o = c * a + vec3( 1.0, 0.45, 0.12 ) * halo;
            if ( a + halo < 0.01 ) discard;
            gl_FragColor = vec4( o, a * 0.92 );
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
      max,
    );
    this.mesh.name = 'fires';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** 火皿の場所を決め直す */
  at(list: readonly THREE.Vector3[]): void {
    const m = new THREE.Matrix4();
    this.mesh.count = Math.min(list.length, this.mesh.instanceMatrix.count);
    for (let i = 0; i < this.mesh.count; i++) this.mesh.setMatrixAt(i, m.makeTranslation(list[i]));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.mesh.count > 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
