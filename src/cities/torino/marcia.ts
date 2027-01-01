// ポーンの行進。門の番犬が、ゆっくり左右を見る。こちらを見ていない間に画面をたたくと、敷石を1つ進む。見られている間に進むと、1つもどる。
// 足もとの光の帯が、番犬の見ている所。はじめからやり直しには、ならない。
import * as THREE from 'three';
import type { Journey } from '../journey';
import { fresh, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { shot } from '../../world/camera';

export const SLABS = 8;
/** 敷石 n 枚目のまん中（0 は、1枚目の手前） */
export const slabZ = (n: number): number => 2.9 - 1.45 * (n - 0.5);
/** 番犬の立つ所 */
export const GUARD = { x: 0, z: -9.8 };
/** 左右を見る角度(rad)と、敷石の列が光の帯に入る角度 */
export const SWING = 1.05, SIGHT = 0.42;
/** 見まわす1往復の秒。3回もどされたら、ゆっくりになる */
export const period = (back: number): number => (back >= 3 ? 9 : 6.4);
export interface March { n: number; back: number; phase: number }
/** 番犬は、よそを向いた所から始まる */
export const begin = (): March => ({ n: 0, back: 0, phase: 0.08 });
/** 顔の向き。正面の近くでは、ゆっくりになる */
export function look(phase: number): number {
  const s = Math.sin(phase * Math.PI * 2);
  return SWING * Math.sign(s) * Math.min(1, Math.abs(s) ** 1.6 * 1.1);
}
/** 3回もどされたら、よそを見ている間も長くなる */
export const seen = (m: March): boolean => Math.abs(look(m.phase)) < (m.back >= 3 ? SIGHT * 0.8 : SIGHT);
export const tick = (m: March, dt: number): void => void (m.phase = (m.phase + dt / period(m.back)) % 1);
/** たたいた。進めたら true、見つかってもどされたら false */
export function advance(m: March): boolean {
  if (seen(m)) {
    m.n = Math.max(0, m.n - 1);
    m.back++;
    return false;
  }
  m.n = Math.min(SLABS, m.n + 1);
  return true;
}

const REACH = 13;
/** 足もとの光の帯。番犬の前にのびる、おうぎ形 */
function beam(): { mesh: THREE.Mesh; tint(hot: number): void; dispose(): void } {
  const g = new THREE.BufferGeometry(), p: number[] = [], a: number[] = [], ix: number[] = [], N = 14, R = 6;
  for (let r = 0; r <= R; r++)
    for (let i = 0; i <= N; i++) {
      const q = (i / N - 0.5) * 2, d = 0.7 + (REACH - 0.7) * (r / R), t = q * 0.33;
      p.push(Math.sin(t) * d, 0, Math.cos(t) * d);
      a.push((1 - q ** 4) * (1 - (r / R) ** 2 * 0.75) * Math.min(1, r * 0.8 + 0.2));
    }
  for (let r = 0; r < R; r++) for (let i = 0; i < N; i++) {
    const k = r * (N + 1) + i;
    ix.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('a', new THREE.Float32BufferAttribute(a, 1));
  g.setIndex(ix);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { c: { value: new THREE.Color('#ffd257') }, k: { value: 0.62 } },
    vertexShader: 'attribute float a; varying float v; void main(){ v = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 c; uniform float k; varying float v; void main(){ gl_FragColor = vec4(c, v * k); }',
  });
  const mesh = new THREE.Mesh(g, m), cool = new THREE.Color('#ffd257'), hot = new THREE.Color('#ff6a3c');
  mesh.position.set(GUARD.x, 0.03, GUARD.z);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return { mesh, tint: (t) => void (m.uniforms.c.value as THREE.Color).copy(cool).lerp(hot, t), dispose: () => (mesh.removeFromParent(), g.dispose(), m.dispose()) };
}

/** 胸の白いポーンの光 */
function spark(): { mesh: THREE.Sprite; dispose(): void } {
  const c = h('canvas', { width: 64, height: 64 }), g = c.getContext('2d')!, l = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  l.addColorStop(0, 'rgba(255,255,255,1)');
  l.addColorStop(0.25, 'rgba(255,240,190,.75)');
  l.addColorStop(1, 'rgba(255,220,130,0)');
  g.fillStyle = l;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c), m = new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0 }), mesh = new THREE.Sprite(m);
  mesh.renderOrder = 9;
  return { mesh, dispose: () => (mesh.removeFromParent(), t.dispose(), m.dispose()) };
}

/** 行進のはじめから、8つ目の敷石まで */
export async function march(j: Journey): Promise<void> {
  const { app } = j, { stage } = app, { frank } = stage, guard = stage.actor('gianluigi')!, m = begin(), light = beam(), glow = spark();
  const calm = app.save.data.settings.calm, old = guard.lookAt, { x: gx, z: gz } = guard.root.position, gy = guard.yaw;
  const say = h('p', { class: 'torino-hint', role: 'status' }, phrase('番犬がよそを見ている間に、たたこう')), dots = h('div', { class: 'torino-dots', 'aria-hidden': 'true' }, Array.from({ length: SLABS }, () => h('i')));
  const el = h('div', { class: 'torino-march', role: 'button', tabindex: '0', 'aria-label': '1つ進む', data: fresh() }, dots, say);
  let busy = true, alive = true, z = frank.root.position.z, called = 0;
  stage.scene.add(light.mesh, glow.mesh);
  frank.lookAt = guard;
  void app.face(frank, guard);
  stage.rig.to((tall) => (tall ? shot(0, 3.3, z + 5.6, 0, 1.0, z - 4.2, 52) : shot(1.7, 2.6, z + 5.2, 0.5, 1.0, z - 4.2, 40)), 0.9);
  const paint = () => {
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i < m.n));
    el.dataset.n = String(m.n);
  };
  /** 1つ先（後ろ）の敷石へ、とことこ歩く */
  const walkTo = async (n: number, back = false): Promise<void> => {
    const from = frank.root.position.z, to = slabZ(n), sec = back ? 0.5 : 0.56, t0 = performance.now();
    for (let k = 0; k < 1;) {
      await new Promise(requestAnimationFrame);
      k = Math.min(1, (performance.now() - t0) / 1000 / sec);
      const e = k * k * (3 - 2 * k);
      frank.place(0, from + (to - from) * e, Math.PI, calm ? 0 : Math.sin(k * Math.PI) * 0.16);
    }
    app.audio.sfx('step_stone', { gain: 0.7, rate: back ? 0.8 : 1.05 + n * 0.03 });
  };
  const step = async (): Promise<void> => {
    if (busy || !alive) return;
    busy = true;
    const was = m.n, ok = advance(m);
    paint();
    if (ok) {
      say.textContent = phrase(m.n === SLABS ? '8つ目の、敷石！' : m.n === 4 ? 'あと、はんぶん' : '');
      app.vibrate(10);
      await walkTo(m.n);
      if (m.n < SLABS) busy = false;
      else alive = false;
      return;
    }
    say.textContent = phrase(m.back === 3 ? '「もどれ。……ゆっくり、見るとしよう」' : '「もどれ」');
    el.classList.remove('caught');
    void el.offsetWidth;
    if (!calm) el.classList.add('caught');
    app.audio.sfx('illegal');
    app.vibrate(24);
    frank.play('surprise', { speed: 1.3 });
    if (was) await walkTo(m.n, true);
    await wait(260);
    busy = false;
  };
  const key = (e: KeyboardEvent) => {
    if (e.repeat || ![' ', 'Enter', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    void step();
  };
  el.addEventListener('pointerdown', (e) => (e.preventDefault(), void step()));
  addEventListener('keydown', key);
  paint();
  app.ui.append(el);
  void wait(700).then(() => (busy = false));
  try {
    await new Promise<void>((done) => {
      let last = performance.now();
      const frame = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (alive) tick(m, dt);
        const y = look(m.phase), hot = Math.max(0, 1 - Math.abs(y) / (SIGHT * 1.25));
        // 体は少しだけ、顔と目は、見ているほうへ
        guard.lookAt = null;
        guard.gaze = [Math.sin(y), 0];
        guard.place(GUARD.x, GUARD.z, y);
        light.mesh.rotation.y = y;
        light.tint(Math.min(1, hot * 2));
        el.dataset.seen = seen(m) ? '1' : '';
        if (seen(m) !== !!called) {
          called = seen(m) ? 1 : 0;
          app.audio.sfx('point', { gain: called ? 0.28 : 0.16, rate: called ? 0.6 : 1.3 });
        }
        z += (frank.root.position.z - z) * Math.min(1, dt * 4);
        if (!alive && !busy) return done();
        if (!alive) return void wait(420).then(done);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  } finally {
    removeEventListener('keydown', key);
    guard.gaze = null;
    guard.lookAt = old;
    guard.place(gx, gz, gy); // もう一度遊んだときは、門の前ではなく、いつもの所に立っている
    light.dispose();
  }
  // 8つ目。胸の白いポーンが、朝もやの中で光る
  void leave(el, 260);
  z = frank.root.position.z;
  stage.rig.to((tall) => (tall ? shot(0.9, 1.0, z + 2.7, 0, 0.85, z, 48) : shot(1.0, 0.9, z + 2.5, 0.45, 0.72, z, 38)), 0.9);
  frank.lookAt = null;
  frank.place(0, z, 0.3);
  frank.mood = 'joy';
  app.jingle('paw');
  app.vibrate(30);
  const p = new THREE.Vector3(), t0 = performance.now();
  await new Promise<void>((done) => {
    const frame = () => {
      const t = (performance.now() - t0) / 1900;
      frank.bone('pendant').getWorldPosition(p);
      glow.mesh.position.copy(p);
      const s = calm ? 0.45 : 0.2 + 0.3 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) + 0.04 * Math.sin(t * 22);
      glow.mesh.scale.setScalar(s);
      glow.mesh.material.opacity = Math.sin(Math.min(1, t) * Math.PI) ** 0.6;
      if (t >= 1) return done();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  glow.dispose();
  frank.mood = 'normal';
}
