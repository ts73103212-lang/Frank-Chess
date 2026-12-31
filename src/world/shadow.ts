import * as THREE from 'three';
import { CASTER_LAYER } from '../characters/dog';
import { floorShared } from './shaders';

/**
 * 犬とボールの影。地面だけが受けるので、太陽の向きに押しつぶした影絵を小さな絵に描き、
 * ぼかして床の材質へ渡す。床側は「日なたの光」だけを弱めるので、もともとの日かげと二重に暗くならない。
 */
export class DropShadow {
  private size: number;
  private rt: THREE.WebGLRenderTarget;
  private tmp: THREE.WebGLRenderTarget | null = null;
  private cam = new THREE.Camera();
  private mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  private quad: THREE.Mesh | null = null;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private blurMat: THREE.ShaderMaterial | null = null;
  private clear = new THREE.Color();
  span = 9;
  enabled = true;

  constructor(high: boolean) {
    this.size = high ? 512 : 256;
    const o = { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(this.size, this.size, o);
    this.cam.matrixAutoUpdate = false;
    this.cam.layers.set(CASTER_LAYER);
    if (high) {
      this.tmp = new THREE.WebGLRenderTarget(256, 256, o);
      this.blurMat = new THREE.ShaderMaterial({
        uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
        fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 u;
          void main(){ float s = texture2D( t, u ).r * 0.294;
            s += ( texture2D( t, u + d * 1.35 ).r + texture2D( t, u - d * 1.35 ).r ) * 0.235;
            s += ( texture2D( t, u + d * 3.1 ).r + texture2D( t, u - d * 3.1 ).r ) * 0.118;
            gl_FragColor = vec4( s, s, s, 1.0 ); }`,
        depthTest: false,
        depthWrite: false,
      });
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blurMat);
      this.quad.frustumCulled = false;
      this.quadScene.add(this.quad);
    }
    floorShared.tShadow.value = this.rt.texture;
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cx: number, cz: number, sun: THREE.Vector3): void {
    const S = this.span;
    // 画素の刻みに合わせて動かし、影の縁のちらつきを抑える
    const px = S / this.size;
    const x0 = Math.round((cx - S / 2) / px) * px, z0 = Math.round((cz - S / 2) / px) * px;
    floorShared.uShadowRegion.value.set(x0, z0, 1 / S, 1 / S);
    // 夕日のように低い光では、影が絵の外まで伸びてしまう。向きはそのままに、長さだけを抑える
    const long = Math.hypot(sun.x, sun.z) / sun.y, cut = Math.min(1, 2.2 / long) / sun.y;
    const kx = sun.x * cut, kz = sun.z * cut, a = 2 / S;
    // 坂の上の床は、同じ傾きで高さ 0 まで下ろした所の影を受ける
    floorShared.uShadowLean.value.set(kx, kz);
    this.cam.projectionMatrix.set(a, -a * kx, 0, -a * x0 - 1, 0, -a * kz, a, -a * z0 - 1, 0, -0.05, 0, 0, 0, 0, 0, 1);
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    const bg = scene.background, ov = scene.overrideMaterial, alpha = r.getClearAlpha();
    r.getClearColor(this.clear);
    scene.background = null;
    scene.overrideMaterial = this.mat;
    r.setClearColor(0x000000, 1);
    r.setRenderTarget(this.rt);
    r.clear();
    if (this.enabled) r.render(scene, this.cam);
    scene.overrideMaterial = ov;
    scene.background = bg;
    if (this.enabled && this.tmp && this.blurMat) {
      const d = this.blurMat.uniforms;
      d.t.value = this.rt.texture;
      d.d.value.set(1.3 / this.size, 0);
      r.setRenderTarget(this.tmp);
      r.render(this.quadScene, this.quadCam);
      d.t.value = this.tmp.texture;
      d.d.value.set(0, 1.3 / this.size);
      r.setRenderTarget(this.rt);
      r.render(this.quadScene, this.quadCam);
    }
    r.setRenderTarget(null);
    r.setClearColor(this.clear, alpha);
  }

  /** cam に映る物の、影絵の描き方を用意しておく。切り抜き（scissor）は、呼ぶ側で狭めておく */
  prime(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera): void {
    const bg = scene.background, ov = scene.overrideMaterial;
    scene.background = null;
    scene.overrideMaterial = this.mat;
    r.setRenderTarget(this.rt);
    r.render(scene, cam);
    r.setRenderTarget(null);
    scene.overrideMaterial = ov;
    scene.background = bg;
  }

  dispose(): void {
    this.rt.dispose();
    this.tmp?.dispose();
    this.mat.dispose();
    this.blurMat?.dispose();
    this.quad?.geometry.dispose();
  }
}
