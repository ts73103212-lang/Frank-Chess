// 海岸通りの、波。うすい水の膜が、石の段からリフティングの足もとまで来て、引いていく。
// 影と球は、かくさない。「画面のゆれや点滅を減らす」のときは、引いたまま。
import * as THREE from 'three';
import type { Journey } from '../journey';

/** ひと波の長さ(秒) */
export const PERIOD = 9;
/** 0 = 引いている、1 = いちばん手前まで来ている。寄せるのは速く、引くのはゆっくり */
export const tide = (t: number): number => {
  const k = (((t % PERIOD) + PERIOD) % PERIOD) / PERIOD;
  if (k < 0.3) return 1 - (1 - k / 0.3) ** 2;
  if (k < 0.42) return 1;
  if (k < 0.85) return (1 + Math.cos(((k - 0.42) / 0.43) * Math.PI)) / 2;
  return 0;
};
/** 水ぎわの z。奥（海）が小さい */
const FAR = -5.9, NEAR = 0.15, LEFT = -0.95, RIGHT = 4.95;
export const edge = (t: number): number => FAR + (NEAR - FAR) * tide(t);

let time = 0, here: Journey | null = null, was = 1;
/** リフティングの球が低い所を通ったとき、足もとに水があれば「ぱしゃ」 */
export function splashBall(ball: THREE.Vector3): void {
  const y = ball.y;
  if (was > 0.2 && y <= 0.2 && here && !calm() && ball.x > LEFT && ball.x < RIGHT && ball.z < edge(time)) here.app.audio.sfx('splash', { gain: 0.35 });
  was = y;
}
const calm = (): boolean => !!here?.app.save.data.settings.calm;

export function waves(j: Journey): { update(dt: number): void; dispose(): void } {
  here = j;
  const geo = new THREE.PlaneGeometry(RIGHT - LEFT, NEAR + 0.5 - FAR), mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: { value: 0 }, line: { value: FAR }, wet: { value: 0 } },
    vertexShader: 'varying vec3 p; void main(){ vec4 w = modelMatrix * vec4( position, 1.0 ); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 p; uniform float t, line, wet;
      void main(){
        float w = line + .16 * sin( p.x * 1.7 + t * .5 ) + .09 * sin( p.x * 4.3 - t * .8 );
        float d = w - p.z;
        float side = smoothstep( ${LEFT.toFixed(2)}, ${(LEFT + 0.5).toFixed(2)}, p.x ) * ( 1.0 - smoothstep( ${(RIGHT - 0.5).toFixed(2)}, ${RIGHT.toFixed(2)}, p.x ) );
        float in_ = smoothstep( 0.0, .05, d );
        float foam = in_ * ( 1.0 - smoothstep( .05, .24, d ) );
        float net = smoothstep( .82, 1.0, sin( p.x * 5.0 + sin( p.z * 3.0 + t ) * 1.4 ) * sin( p.z * 4.6 + sin( p.x * 2.6 - t * .7 ) * 1.5 ) );
        vec3 c = mix( vec3( .42, .74, .84 ), vec3( 1.0 ), max( foam, net * .5 ) );
        float a = ( in_ * .20 + net * in_ * .14 + foam * .5 ) * side * wet;
        gl_FragColor = vec4( c, a );
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((LEFT + RIGHT) / 2, 0.012, (FAR + NEAR + 0.5) / 2);
  m.renderOrder = 1;
  m.name = 'bari-waves';
  j.app.stage.scene.add(m);
  return {
    update(dt) {
      m.visible = j.app.stage.world.isOpen('lungomare') && !calm();
      if (!m.visible) return;
      time += dt;
      mat.uniforms.t.value = time;
      mat.uniforms.line.value = edge(time);
      mat.uniforms.wet.value = Math.min(1, tide(time) * 5);
    },
    dispose() {
      m.removeFromParent();
      geo.dispose();
      mat.dispose();
      if (here === j) here = null;
    },
  };
}
