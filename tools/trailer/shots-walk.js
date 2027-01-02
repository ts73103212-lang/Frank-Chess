// 街の場面。1つずつ、場所・カメラの台本を書く。時刻の単位は秒。友だちは写さない（shots-void.js）
(() => {
  const { dolly, go, move, play } = T, f = fc.stage.frank, BAR = 1.6;
  /** 街を走るフランク。from から to へ sec 秒。まえもって少し走らせて、走りだしのぎこちなさを写さない */
  const run = (from, to, v, also) => {
    const dx = to[0] - from[0], dz = to[1] - from[1], n = Math.hypot(dx, dz), ux = dx / n, uz = dz / n;
    f.place(from[0], from[1], Math.atan2(ux, uz));
    f.setVisible(true);
    play((t, dt) => { move(f, ux * v, uz * v, dt); also?.(t, dt); });
  };
  const city = (id, c, area, o) => (SHOTS[id] = { sec: BAR + 0.2, pre: 0.5, async setup() { await go(c, area); f.mood = 'joy'; f.lookAt = null; o(); } });

  city('roma', 'roma', 'arena', () => { run([23.4, -27.2], [27.6, -20.4], 3.2); dolly([29.3, 0.55, -18.9, 25.3, 2.1, -31, 50], [29.0, 0.95, -17.9, 25.9, 2.0, -31, 50], 2.0); });
  city('bari', 'bari', 'lungomare', () => { run([-7.4, 0.3], [4, 0.3], 3.7); T.fly((t) => [-6.9 + 3.75 * t, 0.7, 4.3, -5.0 + 3.8 * t, 1.1, -4, 42]); });
  city('napoli', 'napoli', 'spacca', () => { run([0.6, -9.5], [0.1, -20], 3.7); T.fly((t) => [1.25, 0.5 + 0.25 * t, -5.9 - 3.3 * t, 0.1, 2.9, -32, 56]); });
  city('firenze', 'firenze', 'colle', () => { run([60.2, -4.6], [59.7, -14], 3.1); T.fly((t) => [61.6 - 0.5 * t, 0.7 + 0.75 * t, 0.6 - 2.9 * t, 59.6, 1.9 + 0.1 * t, -18, 48]); });
  city('bologna', 'bologna', 'mercato', () => { run([15.4, -0.6], [26, -0.6], 3.7); T.fly((t) => [19.4 + 3.3 * t, 0.6, 3.3, 17.8 + 3.7 * t, 1.45, -4.4, 46]); });
  city('venezia', 'venezia', 'canale', () => { run([85.6, -1.9], [76, -1.9], 3.4); T.fly((t) => [83.2 - 2.9 * t, 0.7, 2.6, 83.4 - 3.5 * t, 1.75, -8, 46]); });
  city('torino', 'torino', 'monte', () => { run([65.1, -19.5], [65.1, -30], 3.2); T.fly((t) => [66.5 - 0.5 * t, 0.7 + 0.6 * t, -14.9 - 2.5 * t, 65, 2.0, -40, 46]); });
  city('milano', 'milano', 'tetto', () => { run([80.3, -128], [80.1, -136], 2.6, (t, dt) => undefined); T.fly((t) => [81.5 - 0.3 * t, 0.6 + 0.25 * t, -123.4 - 1.9 * t, 80, 2.4 + 0.35 * t, -139, 50]); });
})();
