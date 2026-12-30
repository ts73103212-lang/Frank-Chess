// node town.mjs <名前> <x:z[:yaw]>,<x:z>… [390x844]   街歩きの場面で、決めた所に立って撮る（z はゲームの座標。南が +）
import { launch, open, seed, serve } from './srv.mjs';
const [name, spots, size = '390x844', step = 'done'] = process.argv.slice(2);
const S = await serve(), b = await launch();
const p = await open(b, S.url, size);
await seed(p, { started: true, exp: 'rules', step, flags: { ticket: 1, lifted: 1 }, place: { x: 0, z: 2.5, yaw: 0 } });
await p.waitForTimeout(400);
await p.locator('.btn', { hasText: 'つづきから' }).first().tap();
await p.waitForFunction(() => fc.mode?.name === 'walk', null, { timeout: 30000 });
let i = 0;
for (const s of spots.split(',')) {
  const [x, z, yaw = 0] = s.split(':').map(Number);
  await p.evaluate(async ([x, z, yaw]) => {
    const st = fc.stage, a = st.rome.town.zones.find((q) => (q.disc ? Math.hypot(x - q.disc[0], z - q.disc[1]) <= q.disc[2] : x >= q.rect[0] && x <= q.rect[1] && z >= q.rect[2] && z <= q.rect[3]))?.area;
    if (a) await st.travel(a);
    fc.mode.walker?.halt();
    st.frank.place(x, z, yaw);
    st.follow.snap(st.frank.root.position);
    st.rig.to(st.follow.fn, 0);
  }, [x, z, yaw]);
  await p.waitForTimeout(1600);
  const r = await p.evaluate(() => ({ area: fc.stage.world.area, zones: fc.stage.world.zones.map((q) => q.id).join(' '), calls: fc.gfx.renderer.info.render.calls, tris: fc.gfx.renderer.info.render.triangles, tex: fc.gfx.renderer.info.memory.textures, geo: fc.gfx.renderer.info.memory.geometries, pos: fc.stage.frank.root.position.toArray().map((v) => +v.toFixed(2)) }));
  console.log(s, JSON.stringify(r));
  await p.screenshot({ path: `${name}_${i++}.png` });
}
await b.close(); S.close();
