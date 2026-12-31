// node lens.mjs <名前>   兄の顔へ寄って、銀のモノクルのかかりぐあいを見る（正面・ななめ・横）
import { launch, open, seed, serve } from './srv.mjs';
const [name] = process.argv.slice(2), S = await serve(), b = await launch(), p = await open(b, S.url, '560x560');
await seed(p, { started: true, exp: 'rules', step: 'done', flags: { ticket: 1, lifted: 1, home: 1 }, place: { x: -5.7, z: -1.15, yaw: 1.35 } });
await p.locator('.btn', { hasText: 'つづきから' }).first().tap();
await p.waitForFunction(() => fc.mode?.name === 'walk' && !document.querySelector('.veil.on'), null, { timeout: 60000 });
await p.evaluate(() => { fc.setMode(() => ({ name: 'scene', update() {}, exit() {} })); const d = fc.stage.daniele; fc.stage.frank.setVisible(false); d.place(-4, 1, 0); d.setVisible(true); d.setPose('idle', 0); d.mood = 'bold'; d.lookAt = null; fc.stage.lens.wear(d); fc.ui.hidden = true; });
for (const [n, a, up] of [['front', 0, 0], ['toward', -0.6, 0], ['side', -1.35, 0], ['top', -0.3, 0.45]]) {
  await p.evaluate(([a, up]) => { const h = fc.stage.daniele.headPosition(), c = Math.cos(a) * 1.15, s = Math.sin(a) * 1.15; fc.stage.rig.to(() => { const q = fc.stage.rig.cam.position.clone(); return { eye: q.set(h.x + s, h.y + 0.08 + up, h.z + c), at: q.clone().set(h.x, h.y + 0.02, h.z + 0.05), fov: 26 }; }, 0); }, [a, up]);
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${name}_${n}.png` });
}
await b.close(); S.close();
