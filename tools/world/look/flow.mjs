// node flow.mjs <名前> <390x844> '<記録に上書きするJSON>' '<手順>;<手順>…'   （JSON のかわりに new と書くと、はじめて開いた人と同じ）
// 手順: go（つづきから） / talk（会話を最後まで送る） / pick:<文字> / tap:<選択子> / js:<式> / wait:<ms> / shot[:<名>] / until:<式> / at:<x:z:yaw> / act（近くの用事）
import { launch, open, seed, serve, start } from './srv.mjs';
const [name, size, patch, steps] = process.argv.slice(2);
const S = await serve(), b = await launch();
const p = await open(b, S.url, size, Number(process.env.DPR) || 1);
if (patch !== 'new') await seed(p, { ...(process.env.CITY ? start(null) : { started: true, exp: 'new' }), ...JSON.parse(patch) });
await p.waitForTimeout(500);
let n = 0;
const shot = async (t) => { await p.screenshot({ path: `${name}_${String(n++).padStart(2, '0')}${t ? '_' + t : ''}.png` }); };
const talkOpen = () => p.evaluate(() => fc.talk.open);
for (const s of steps.split(';').map((x) => x.trim()).filter(Boolean)) {
  const [k, ...r] = s.split(':'), v = r.join(':');
  try {
    if (k === 'go') await p.locator('.btn', { hasText: 'つづきから' }).first().tap();
    else if (k === 'talk') {
      const t0 = Date.now();
      while (!(await talkOpen()) && Date.now() - t0 < 12000) await p.waitForTimeout(80);
      const seen = [];
      for (let q = 0; q < 160 && (await talkOpen()); q++) {
        if (await p.locator('.talk-choices .choice').count()) break;
        const l = await p.evaluate(() => (document.querySelector('.talk .live, .talk [aria-live]')?.textContent ?? document.querySelector('.talk')?.textContent ?? '').replace(/\u2060|\u200b/g, ''));
        if (seen.at(-1) !== l) seen.push(l);
        await p.evaluate(() => fc.talk.advance());
        await p.waitForTimeout(60);
      }
      console.log('  台詞', seen.length, seen.filter(Boolean).map((x) => x.replace(/\n/g, ' ').slice(0, 26)).join(' | '));
    } else if (k === 'say') { // n行だけ送る
      for (let q = 0; q < +v; q++) { await p.evaluate(() => fc.talk.advance()); await p.waitForTimeout(120); await p.evaluate(() => fc.talk.advance()); await p.waitForTimeout(250); }
    } else if (k === 'pick') await p.locator('.choice', { hasText: v }).first().tap({ timeout: 15000 });
    else if (k === 'tap') await p.locator(v).first().tap({ timeout: 20000 });
    else if (k === 'js') console.log('  js', JSON.stringify(await p.evaluate(v)));
    else if (k === 'wait') await p.waitForTimeout(+v);
    else if (k === 'until') await p.waitForFunction(v, null, { timeout: 60000 });
    else if (k === 'shot') await shot(v);
    else if (k === 'play') { // 自分の番を待って、盤のマスを押して指す
      await p.waitForFunction(() => { const m = fc.mode; return m?.table?.enabled && !fc.stage.rig.moving && (!m.s || m.s.phase === 'mine'); }, null, { timeout: 40000 });
      const sq = async (n) => { const at = await p.evaluate((n) => { const q = fc.mode.table.locate(n.charCodeAt(0) - 97 + (Number(n[1]) - 1) * 8); return [q.x, q.y]; }, n); await p.touchscreen.tap(at[0], at[1]); };
      await sq(v.slice(0, 2)); await p.waitForFunction(() => fc.mode.table.sel !== null, null, { timeout: 5000 }); await sq(v.slice(2, 4));
    } else if (k === 'info') console.log('  ', JSON.stringify(await p.evaluate(() => ({ mode: fc.mode?.name, area: fc.stage.world.area, open: fc.stage.world.zones.map((q) => q.id).join(' '), step: fc.save.data.step, marks: fc.save.data.flags.marks ?? 0, goal: document.querySelector('.goal')?.textContent.replace(/[\u2060\u200b]/g, ''), act: document.querySelector('.act')?.textContent, pins: [...document.querySelectorAll('.pin')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none').length, col: fc.stage.world.colliders.length, cast: fc.stage.actors.map((d) => d.id + (d.root.visible ? '' : '-')).join(' '), calls: fc.gfx.renderer.info.render.calls, geo: fc.gfx.renderer.info.memory.geometries, tex: fc.gfx.renderer.info.memory.textures }))));
    else if (k === 'go2') { // その場所まで、道を探して歩いていく
      const [x, z] = v.split(':').map(Number);
      const ok = await p.evaluate(([x, z]) => fc.mode.walker.goTo(x, z), [x, z]);
      const t0 = Date.now(); let last = '';
      for (;;) { const q = await p.evaluate(() => [fc.mode?.walker?.walking, ...fc.stage.frank.root.position.toArray()]); if (!q[0] || Date.now() - t0 > 90000) { last = q.slice(1).map((n) => (+n).toFixed(1)).join(','); break; } await p.waitForTimeout(150); }
      console.log('  歩いた', v, ok, '→', last, ((Date.now() - t0) / 1000).toFixed(1) + 's');
    }
    else if (k === 'act') { await p.waitForSelector('.act', { timeout: 15000 }); await p.locator('.act').tap(); }
    else if (k === 'at') {
      const [x, z, yaw = 0] = v.split(':').map(Number);
      await p.evaluate(([x, z, yaw]) => { const st = fc.stage; fc.mode.walker?.halt(); st.frank.place(x, z, yaw); st.follow.snap(st.frank.root.position); st.rig.to(st.follow.fn, 0); }, [x, z, yaw]);
    }
  } catch (e) { console.log('✗', s, String(e).split('\n')[0]); await shot('x'); break; }
}
console.log(JSON.stringify(await p.evaluate(() => ({ mode: fc.mode?.name, area: fc.stage.world.area, step: fc.save.data.step, flags: fc.save.data.flags, place: fc.save.data.place, goal: document.querySelector('.goal')?.textContent }))));
await b.close(); S.close();
