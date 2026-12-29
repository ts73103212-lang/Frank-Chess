import { expect, seed, test } from './helpers';

declare const fc: any; // eslint-disable-line @typescript-eslint/no-explicit-any

// 途中から始めるとき（つづきから が増えて、いちばん縦に長い）で確かめる
for (const [w, h] of [[360, 600], [390, 844], [360, 780], [820, 1180], [568, 320], [640, 360], [844, 390], [932, 430], [1024, 768], [1280, 720]] as const) {
  test(`題名 ${w}x${h} › ボタンが画面に収まり、仮のモデルだと書いてあり、犬の顔が隠れない`, async ({ game: p }) => {
    await seed(p, { started: true, exp: 'rules', step: 'after', flags: { ticket: 1 }, place: { x: 0, z: 2.5, yaw: 0 } });
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(900);
    await expect(p.locator('.title-foot')).toContainText('仮');
    const r = await p.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const inside = (a: DOMRect, x0: number, y0: number, x1: number, y1: number) => a.left >= x0 - 0.6 && a.top >= y0 - 0.6 && a.right <= x1 + 0.6 && a.bottom <= y1 + 0.6;
      const out: string[] = [];
      for (const e of document.querySelectorAll('.title-menu button, .title-foot, .logo')) if (!inside(box(e), 0, 0, innerWidth, innerHeight)) out.push(`画面の外: ${e.textContent}`);
      for (const e of document.querySelectorAll('.tile')) {
        // 箱ではなく、文字そのものの幅を測る
        const text = document.createRange();
        text.selectNodeContents(e.lastElementChild!); // 1つめは絵、2つめが文字
        const t = text.getBoundingClientRect(), b = box(e);
        if (!inside(t, b.left, b.top, b.right, b.bottom)) out.push(`文字がはみ出す: ${e.textContent}`);
        if (b.width < 36 || b.height < 44) out.push(`小さい: ${e.textContent} ${b.width.toFixed(0)}x${b.height.toFixed(0)}`);
      }
      // フランクの体のいちばん左
      const { frank, rig } = fc.stage, menu = Math.max(...[...document.querySelectorAll('.title-menu button')].map((e) => box(e).right));
      const body = frank.meshes.find((m: { name: string }) => m.name === 'body');
      let left = Infinity;
      for (const n of ['arm1_R', 'arm1_L', 'hand_R', 'leg_R', 'ear2_R', 'ear2_L', 'tail3']) {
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
