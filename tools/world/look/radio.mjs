// 会話の窓と手帳に出る、ラジオの絵を作る。街に置くのと同じ形（src/world/radio.ts）を、そのまま写す。
//   node tools/world/look/radio.mjs        → public/assets/portraits/radio_smile.webp
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
const root = new URL('../../..', import.meta.url).pathname, out = `${root}public/assets/portraits/radio_smile.webp`;
const vite = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false } });
await vite.listen();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('例外', e.message));
await p.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>.</title>' }));
await p.goto(`${vite.resolvedUrls.local[0]}blank`);
const data = await p.evaluate(async () => {
  const THREE = await import('/@id/three'), { RadioSet } = await import('/src/world/radio.ts');
  const px = 1536, size = 384, gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.setSize(px, px, false);
  gl.setClearColor(0, 0);
  const scene = new THREE.Scene(), set = new RadioSet(0), body = set.group.children[0];
  body.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0 });
  set.group.rotation.set(0.13, 0.42, 0);
  set.group.position.set(-0.035, -0.247, 0);
  const sun = new THREE.DirectionalLight('#fff1d8', 3.1), side = new THREE.DirectionalLight('#bcd8ff', 0.9);
  sun.position.set(-1.6, 2.4, 2.6);
  side.position.set(2.5, 0.6, 1);
  scene.add(set.group, sun, side, new THREE.HemisphereLight('#fff8ee', '#c08a70', 1.55));
  const cam = new THREE.PerspectiveCamera(16, 1, 0.1, 10);
  cam.position.set(0, 0, 2.06);
  gl.render(scene, cam);
  // 大きく描いてから、なめらかに縮める
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(gl.domElement, 0, 0, size, size);
  return c.toDataURL('image/webp', 0.9);
});
writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
console.log(out);
await b.close();
await vite.close();
