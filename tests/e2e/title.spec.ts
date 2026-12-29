import { expect, savedGame, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

// 途中から始めるとき（つづきから が増えて、いちばん縦に長い）で確かめる。行き先の文字も、いちばん長いもので
const LONG = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8 f1e1 a7a6 b1d2 c8g4 h2h3 g4h5';
for (const [w, h] of [[320, 568], [360, 600], [390, 844], [360, 780], [820, 1180], [568, 320], [640, 360], [844, 390], [932, 430], [1024, 768], [1280, 720]] as const) {
  test(`題名 ${w}x${h} › ボタンが画面に収まり、仮のモデルがあれば書いてあり、犬の顔が隠れない`, async ({ game: p }) => {
    await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1 }, place: { x: 0, z: 2.5, yaw: 0 }, last: 'free', free: savedGame(LONG, {}, { mode: 'free' }) });
    await expect(p.locator('#continue')).toContainText('フリーバトル ダニエレとの対局・10手目');
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(900);
    const temp = await p.evaluate(() => fc.stage.daniele.placeholder as boolean);
    await expect(p.locator('.title-foot')).toHaveText(temp ? /試作版。.*仮/ : /試作版です$/);
    const r = await p.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const inside = (a: DOMRect, x0: number, y0: number, x1: number, y1: number) => a.left >= x0 - 0.6 && a.top >= y0 - 0.6 && a.right <= x1 + 0.6 && a.bottom <= y1 + 0.6;
      const out: string[] = [];
      for (const e of document.querySelectorAll('.title-menu button, .title-foot, .logo')) if (!inside(box(e), 0, 0, innerWidth, innerHeight)) out.push(`画面の外: ${e.textContent}`);
      for (const e of document.querySelectorAll('.tile, #continue')) {
        // 箱ではなく、文字そのものの幅を測る
        const text = document.createRange();
        text.selectNodeContents(e.lastElementChild!); // 絵や見出しの次にある、いちばん下の文字
        const t = text.getBoundingClientRect(), b = box(e);
        if (!inside(t, b.left, b.top, b.right, b.bottom)) out.push(`文字がはみ出す: ${e.textContent}`);
        if (b.width < 36 || b.height < 44) out.push(`小さい: ${e.textContent} ${b.width.toFixed(0)}x${b.height.toFixed(0)}`);
      }
      // フランクの体のいちばん左
      const { frank, rig } = fc.stage, menu = Math.max(...[...document.querySelectorAll('.title-menu button')].map((e) => box(e).right));
      const body = frank.meshes.find((m: { name: string }) => m.name === 'body');
      let left = Infinity;
      for (const n of ['arm1_R', 'arm1_L', 'hand_R', 'leg1_R', 'foot_R', 'ear2_R', 'ear2_L', 'tail1']) {
        const v = frank.bone(n)?.getWorldPosition(body.position.clone())?.project(rig.cam);
        if (v) left = Math.min(left, ((v.x + 1) / 2) * innerWidth);
      }
      // 2匹の足もとと耳の先が、画面の上から何pxにあるか
      const y = (dog: typeof frank, bone: string) => ((1 - dog.bone(bone).getWorldPosition(body.position.clone()).project(rig.cam).y) / 2) * innerHeight;
      const dogs = [frank, fc.stage.daniele], feet = Math.max(...dogs.map((d) => y(d, 'foot_L'))), ears = Math.min(...dogs.map((d) => y(d, 'ear2_L')));
      return { out, menu, left, feet, ears, top: Math.min(...[...document.querySelectorAll('.title-menu button')].map((e) => box(e).top)), logo: box(document.querySelector('.logo')!).bottom };
    });
    expect(r.out).toEqual([]);
    if (w > h) expect(r.left, 'フランクがメニューに隠れない').toBeGreaterThan(r.menu);
    else {
      expect(r.feet, '足もとまで見えている').toBeLessThan(r.top + 4);
      expect(r.ears, '題名の文字に顔が重ならない').toBeGreaterThan(r.logo - 12);
    }
  });
}
