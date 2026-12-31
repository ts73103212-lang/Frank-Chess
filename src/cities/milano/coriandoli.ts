// 祭りの紙ふぶき。左右から打ち上がり、くるくる回りながら落ちて、しばらく石だたみに残る。1回の描画で済む
import * as THREE from 'three';

const N = 170, FUORI = new THREE.Matrix4().makeScale(0, 0, 0);
interface Foglio { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; g: number; rest: number }

export class Coriandoli {
  readonly mesh: THREE.InstancedMesh;
  private f: Foglio[] = [];
  private on = false;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private one = new THREE.Vector3(1, 1, 1);

  /** x, z: まん中。ground: その所の床の高さ。calm: 動きをひかえる設定（半分の枚数を、上から静かに） */
  constructor(private x: number, private z: number, private ground: (x: number, z: number) => number, private calm: boolean, colors: readonly string[]) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.085, 0.055), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), calm ? N >> 1 : N);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < this.mesh.count; i++) {
      this.f.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), g: 0, rest: 0 });
      this.mesh.setColorAt(i, c.set(colors[i % colors.length]));
      this.mesh.setMatrixAt(i, FUORI);
    }
  }

  private spin(f: Foglio): void {
    f.r.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    f.w.set(3 + Math.random() * 6, 1 + Math.random() * 3, Math.random() * 4 - 2);
    f.rest = 0;
  }
  private above(f: Foglio, low: number): void {
    f.p.set(this.x + (Math.random() - 0.5) * 9, 0, this.z - 0.6 + Math.random() * 5.6);
    f.g = this.ground(f.p.x, f.p.z);
    f.p.y = this.ground(this.x, this.z) + low + Math.random() * 3.4;
    f.v.set(0, -1, 0);
    this.spin(f);
  }

  /** 左右から打ち上げる。このあとは、落ちた紙が上からまた降ってくる */
  fire(): void {
    this.on = true;
    const y = this.ground(this.x, this.z);
    this.f.forEach((f, i) => {
      if (this.calm) return this.above(f, 1.6 + (i % 3));
      const s = i % 2 ? 1 : -1;
      f.p.set(this.x + s * 3.1, y + 0.3, this.z + 0.4 + Math.random());
      f.v.set(-s * (Math.random() * 13 - 1.5), 9 + Math.random() * 11, (Math.random() - 0.3) * 7);
      f.g = y;
      this.spin(f);
    });
  }

  update(dt: number): void {
    if (!this.on) return;
    const k = Math.exp(-3.2 * dt);
    this.f.forEach((f, i) => {
      if (f.rest > 0) {
        if ((f.rest -= dt) <= 0) this.above(f, 4.6);
        return;
      }
      f.v.y -= 4 * dt;
      f.v.multiplyScalar(k);
      f.p.addScaledVector(f.v, dt);
      f.r.addScaledVector(f.w, dt);
      f.p.x += Math.sin(f.r.y * 1.3 + i) * 0.35 * dt;
      if (f.v.y < 0 && f.p.y < f.g + 0.5) f.g = this.ground(f.p.x, f.p.z);
      if (f.v.y < 0 && f.p.y <= f.g + 0.02) {
        f.p.y = f.g + 0.012 + (i % 7) * 0.001;
        f.r.set(-Math.PI / 2, 0, f.r.z);
        f.rest = 1 + Math.random() * 5;
      }
      this.mesh.setMatrixAt(i, this.m.compose(f.p, this.q.setFromEuler(this.e.set(f.r.x, f.r.y, f.r.z)), this.one));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
