import type { Page } from '@playwright/test';
import { expect, mode, pick, seed, test, walking } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const here = (p: Page): Promise<number[]> => p.evaluate(() => [fc.stage.frank.root.position.x, fc.stage.frank.root.position.z]);
async function enter(p: Page, place: { x: number; z: number; yaw: number }): Promise<void> {
  await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1, lifted: 1 }, place });
  await p.locator('#continue').tap();
  // 場面が替わってから幕が上がるまで、1秒ほどある。その間に押しても、幕に当たるだけ
  await walking(p);
}
async function goTo(p: Page, x: number, z: number): Promise<void> {
  await p.evaluate(([a, b]) => fc.mode.walker.goTo(a, b), [x, z]);
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 25_000 });
}
async function readOut(p: Page): Promise<void> {
  for (let i = 0; i < 40 && (await p.evaluate(() => fc.talk.open || fc.mode.busy)); i++) {
    await p.touchscreen.tap(195, 700);
    await p.waitForTimeout(220);
  }
}

test('床を押した所まで歩き、指をすべらせた向きへ動き、離すと止まる', async ({ game: p }) => {
  await enter(p, { x: -3, z: 2.4, yaw: 1.57 });
  const a = await here(p);
  const spot = await p.evaluate(() => {
    const v = fc.stage.frank.root.position.clone();
    v.x += 1.1;
    v.z -= 0.6;
    const to = [v.x, v.z];
    v.y = 0;
    v.project(fc.stage.rig.cam);
    return { px: [((v.x + 1) / 2) * fc.gfx.width, ((1 - v.y) / 2) * fc.gfx.height], to };
  });
  await p.touchscreen.tap(spot.px[0], spot.px[1]);
  await p.waitForTimeout(300);
  await p.waitForFunction(() => !fc.mode.walker.walking, null, { timeout: 15_000 });
  const b = await here(p);
  expect(Math.hypot(b[0] - spot.to[0], b[1] - spot.to[1]), '押した所との差(m)').toBeLessThan(0.45);
  expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeGreaterThan(0.6);

  const cdp = await p.context().newCDPSession(p);
  const touch = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await touch('touchStart', 110, 640);
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', 110 + i * 10, 640);
    await p.waitForTimeout(40);
  }
  await p.waitForTimeout(700);
  const c = await here(p);
  await touch('touchEnd');
  await p.waitForTimeout(700);
  const d = await here(p);
  await p.waitForTimeout(500);
  const e = await here(p);
  expect(Math.hypot(c[0] - b[0], c[1] - b[1]), '指をすべらせている間に進んだ距離').toBeGreaterThan(0.3);
  expect(Math.hypot(e[0] - d[0], e[1] - d[1]), '離したあとは動かない').toBeLessThan(0.02);
});

test('会話を早く送りすぎて余ったタップでは、歩き出さず、話しかけ直しもしない', async ({ game: p }) => {
  await enter(p, { x: -0.15, z: -0.72, yaw: 1.45 });
  await expect(p.locator('#action')).toHaveText('話す');
  const a = await here(p);
  // 会話が終わったその瞬間に押す。外から押すと、描画の重さで遅れて届くことがあるので、画面の中で起こす
  const early = await p.evaluate(async () => {
    const talk = fc.mode.speak([{ who: 'daniele', text: 'いい天気だな。' }]);
    fc.talk.skip();
    await talk;
    const end = performance.now();
    for (const type of ['pointerdown', 'pointerup']) fc.gfx.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', clientX: 195, clientY: 700 }));
    let seen = false;
    while (performance.now() - end < 400) {
      await new Promise(requestAnimationFrame);
      seen ||= performance.now() - end < 400 && !!document.getElementById('action');
    }
    return seen;
  });
  expect(early, '会話の窓と同じ場所に「話す」がすぐ出る').toBe(false);
  await p.waitForTimeout(800);
  const b = await here(p);
  expect(Math.hypot(b[0] - a[0], b[1] - a[1]), '余ったタップで進んだ距離').toBeLessThan(0.02);
  // 少したてば、いつもどおり話しかけられる
  await p.locator('#action').tap();
  await expect(p.locator('.talk-text')).toBeVisible({ timeout: 10_000 });
});

test('会話は、窓が開く前から軽い描き方になり、終わると、歩くときの描き方にもどる', async ({ game: p }) => {
  await enter(p, { x: -0.15, z: -0.72, yaw: 1.45 });
  // この環境はいつも重いので、本当の間隔のかわりに 60fps を渡し、自動の段が動かないようにする
  await p.evaluate(() => {
    fc.save.data.settings.fur = 'high';
    fc.gfx.setQuality('auto');
    fc.applySettings();
    const begin = fc.gfx.begin.bind(fc.gfx);
    fc.gfx.begin = () => begin(16.7);
  });
  const now = (): Promise<{ scale: number; plain: boolean }> => p.evaluate(() => ({ scale: fc.gfx.fineness, plain: fc.stage.plain }));
  await expect.poll(now).toEqual({ scale: 1, plain: false });
  await expect(p.locator('#action')).toBeVisible({ timeout: 15_000 }); // 幕が上がりきるまで、ボタンは出ない
  const seen = await p.evaluate(async () => {
    document.getElementById('action')!.click();
    while (!fc.talk.open) await new Promise(requestAnimationFrame);
    return { scale: fc.gfx.fineness, plain: fc.stage.plain };
  });
  expect(seen, '会話の窓が開いたとき').toEqual({ scale: 0.62, plain: true });
  await pick(p, 'またあとで');
  await expect.poll(now, { timeout: 15_000 }).toEqual({ scale: 1, plain: false });
  // 画質を自分で選んだ人には、選んだ細かさのまま話す
  await p.evaluate(() => fc.gfx.setQuality('high'));
  await p.evaluate(() => fc.closeUp());
  await expect.poll(() => p.evaluate(() => fc.stage.plain)).toBe(true);
  expect((await now()).scale).toBe(1);
});

test('低電力モードの端末では、数こま描かずに確かめて、fps の行に「上限」と出す。その間も、画面は消えない', async ({ game: p }) => {
  // 低電力モードのまね: 画面の書きかえの、1回おきにしか呼ばれない
  await p.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window), line = new Map<number, FrameRequestCallback>(), w = window as unknown as { low: boolean };
    let id = 0, beat = 0;
    w.low = true;
    window.requestAnimationFrame = (f) => (line.set(++id, f), id);
    window.cancelAnimationFrame = (n) => void line.delete(n);
    const run = (t: number): void => {
      real(run);
      if (w.low && ++beat % 2) return;
      const now = [...line.values()];
      line.clear();
      for (const f of now) f(t);
    };
    real(run);
  });
  await enter(p, { x: 1, z: 0, yaw: 1.5 });
  await p.evaluate(() => {
    fc.save.data.settings.fps = true;
    fc.applySettings();
  });
  const line = p.locator('.fps');
  await expect.poll(() => p.evaluate(() => fc.gfx.capped), { timeout: 30_000 }).toBe(true);
  await expect(line).toHaveText(/^\d+fps上限 \d+draw /);
  // 描くのを休んでいる間も、前の絵が残る。まっさらな絵なら、ずっと小さい
  const seen = (await p.locator('#stage').screenshot()).length;
  await p.evaluate(() => Object.defineProperty(fc.gfx, 'resting', { get: () => true, configurable: true }));
  await p.waitForTimeout(500);
  expect((await p.locator('#stage').screenshot()).length).toBeGreaterThan(seen * 0.7);
  // 低電力モードを切って、さくさく動けば、印は消える（この環境は描くのが遅いので、描かせない）
  await p.evaluate(() => {
    Object.defineProperty(fc.gfx, 'resting', { get: () => false, configurable: true });
    fc.stage.render = () => undefined;
    (window as unknown as { low: boolean }).low = false;
  });
  await expect.poll(() => p.evaluate(() => fc.gfx.capped), { timeout: 15_000 }).toBe(false);
  await expect(line).toHaveText(/^\d+fps \d+draw /);
});

test('路地 → 広場 → 駅。小話と見本版の終わりまで行ける', async ({ game: p }) => {
  test.setTimeout(150_000);
  await enter(p, { x: 6.2, z: 1.6, yaw: 1.5 });
  // スマホの標準は毛が「軽い」（0枚）。いちばん重い「きれい」で数える
  await p.evaluate(() => { fc.save.data.settings.fur = 'high'; fc.applySettings(); });
  const load: number[][] = [];
  // 毛は、同じ皮を層の数だけ重ねて描く。層の数は端末の速さで変わるので、毛とそれ以外を分けて数える
  const see = async () =>
    load.push(await p.evaluate(() => {
      const { calls, triangles } = fc.gfx.renderer.info.render, s = fc.stage;
      const dogs = [s.frank, s.daniele].filter((d) => d.root.visible && d.fur.shells.visible).map((d) => [d.fur.layers, d.fur.shells.geometry.index.count / 3]);
      const fur = dogs.reduce((n, [layers, one]) => n + layers * one, 0);
      return [calls, triangles - fur, fur, Math.max(0, ...dogs.map((x) => x[1])), Math.max(0, ...dogs.map((x) => x[0]))];
    }));
  await goTo(p, 10.3, 1.0);
  await p.waitForTimeout(400);
  await see();
  await p.locator('#action').tap();
  await p.waitForTimeout(700);
  await readOut(p);
  await goTo(p, 17, 1.2);
  await see();
  await goTo(p, 24.6, -1.1);
  await p.waitForTimeout(400);
  await see();
  await p.locator('#action').tap();
  await p.waitForTimeout(900);
  await readOut(p);
  await goTo(p, 30.6, 1.6);
  await p.waitForTimeout(400);
  await see();
  await p.locator('#action').tap();
  // 1つの街だけの見本では、ここまでの札。本編では列車が出る
  await expect.poll(async () => (await p.locator('.endcard').count()) > 0 || (await p.evaluate(() => fc.save.data.city)) !== 'roma', { timeout: 10_000 }).toBe(true);
  if (await p.locator('.endcard').count()) {
    await expect(p.locator('.endcard')).toContainText('見本');
    await p.waitForTimeout(400);
    await p.locator('.endcard .btn.orange').tap();
    await p.waitForTimeout(700);
    expect(await mode(p)).toMatch(/walk|title/);
    expect(await p.evaluate(() => fc.save.data.step)).toBe('done');
  }
  console.log(`  描画: ${load.map((x) => `${x[0]}回/${(x[1] / 1000).toFixed(0)}k三角形 + 毛${(x[2] / 1000).toFixed(0)}k（最大${x[4]}層）`).join('、')}`);
  // 犬の毛を除いた描く量。ローマを3倍に広げ、ねこ・街角の盤・となりの場所が加わって、いちばん多い広場で 58 回・17.8万三角形
  // （広げる前は 23 回・7.2万）。物や犬を足して、ここから大きく増えたら気づく
  expect(Math.max(...load.map((x) => x[0]))).toBeLessThan(62);
  expect(Math.max(...load.map((x) => x[1]))).toBeLessThan(195_000);
  // 毛は、1匹あたり標準の24層で36万三角形まで（1層1.5万まで）。標準の層数は、それより増やさない
  expect(Math.max(...load.map((x) => x[3]))).toBeLessThan(15_000);
  expect(Math.max(...load.map((x) => x[4]))).toBeLessThanOrEqual(24);
});

test('フランクの白い毛は、本人の右耳の先だけにある。画面でも左右が入れ替わらない', async ({ game: p }) => {
  const r = await p.evaluate(() => {
    const dog = fc.stage.frank, body = dog.meshes.find((m: any) => m.name === 'body'); // eslint-disable-line @typescript-eslint/no-explicit-any
    // 絵は縮めた形で GPU にだけあるので、GPU が実際に映す色を、1点ずつ読み返す
    const R = fc.gfx.renderer, gl: WebGL2RenderingContext = R.getContext(), prog = gl.createProgram()!;
    for (const [kind, src] of [
      [gl.VERTEX_SHADER, 'void main(){ gl_Position = vec4( float( gl_VertexID & 1 ) * 4. - 1., float( gl_VertexID >> 1 ) * 4. - 1., 0., 1. ); }'],
      [gl.FRAGMENT_SHADER, 'precision highp float; uniform sampler2D t; uniform vec2 at; out vec4 c; void main(){ c = vec4( pow( textureLod( t, at, 0. ).rgb, vec3( 1. / 2.2 ) ), 1. ); }'],
    ] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, `#version 300 es\n${src}`);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    const out = gl.createTexture(), fb = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, out);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
    gl.bindTexture(gl.TEXTURE_2D, R.properties.get(body.material.map).__webglTexture);
    gl.bindSampler(0, null);
    gl.bindVertexArray(null);
    for (const x of [gl.DEPTH_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(x);
    gl.colorMask(true, true, true, true);
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(prog);
    const at = gl.getUniformLocation(prog, 'at'), px4 = new Uint8Array(4);
    const color = (u: number, v: number): number[] => {
      gl.uniform2f(at, u, v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px4);
      return [...px4];
    };
    const P = body.geometry.attributes.position, U = body.geometry.attributes.uv;
    // 休んでいる姿の、左右それぞれの耳のいちばん上。本人の右は x がマイナス
    const tip = (side: number) => {
      const v = [...Array(P.count).keys()].filter((i) => P.getX(i) * side > 0.02), top = Math.max(...v.map((i) => P.getY(i)));
      const px = v.filter((i) => P.getY(i) > top - 0.025).map((i) => color(U.getX(i), U.getY(i)));
      return [0, 1, 2].map((k) => Math.round(px.reduce((s, d) => s + d[k], 0) / px.length));
    };
    // 骨の位置でも確かめる: 右耳の骨は、本人の右側にある
    const side = (n: string) => dog.root.worldToLocal(dog.bone(n).getWorldPosition(dog.root.position.clone())).x;
    const seen = { right: tip(-1), left: tip(1), err: gl.getError() };
    R.resetState();
    return { ...seen, boneR: side('ear2_R'), boneL: side('ear2_L'), det: body.matrixWorld.determinant() };
  });
  console.log(`  耳の先の色 右 ${r.right}・左 ${r.left}`);
  expect(r.err).toBe(0);
  expect(r.boneR).toBeLessThan(0);
  expect(r.boneL).toBeGreaterThan(0);
  expect(r.det, '鏡写しになっていない').toBeGreaterThan(0);
  // 白は青みまで明るく、オレンジは青みが暗い
  expect(r.right[2]).toBeGreaterThan(170);
  expect(r.left[2]).toBeLessThan(120);
});
