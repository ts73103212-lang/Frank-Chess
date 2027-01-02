// 対局とリフティングの場面。友だちの街が分からないよう、みんなローマで指す
(() => {
  const { play, fly, match, lift } = T, BAR = 1.6;
  const SQ = (n) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8;
  /** 決まった時刻に1回だけ */
  const cue = (list) => { const l = [...list]; return (t) => { while (l.length && t >= l[0][0]) l.shift()[1](); }; };
  /** 画面に出る相手の名前を、言いかえる。名前は、遊んだ人のおたのしみ */
  const mask = () => { const swap = () => { const w = document.createTreeWalker(fc.ui, 4); for (let n; (n = w.nextNode()); ) { const x = n.data.replace(/ダニエレ/g, '兄ちゃん').replace(/ティト/g, 'ねこ'); if (x !== n.data) n.data = x; } }; swap(); new MutationObserver(swap).observe(fc.ui, { subtree: true, childList: true, characterData: true }); };
  const game = (id, sec, foe, moves, list, o) => (SHOTS[id] = { sec, ui: true, async setup() { const m = await match(foe, moves, o); mask(); play(cue(list(m))); } });
  const W = (s) => s.split(' ');

  game('g_move', BAR * 1.5 + 0.2, 'daniele', W('e2e4 e7e5'), (m) => [[0.35, () => m.table.select(SQ('g1'))], [1.15, () => m.tryPlay(SQ('g1'), SQ('f3'))]]);
  game('g_hint', BAR * 1.5 + 0.2, 'tito', W('e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5'), (m) => [[0.2, () => void m.askThreat()]]);
  /** 相手の顔ごしに盤を見るカメラ。出てくる大写しの帯だけは、そのまま見せる */
  const face2 = (id, sec, who, [seat, y], moves, list, cam) => (SHOTS[id] = { sec, ui: true, async setup() {
    const m = await match(seat, moves); T.lock(); T.css('.layer.mt{display:none!important}');
    const { x, z } = m.table.venue; fc.stage.actor(seat).setVisible(false);
    const d = await T.sit(who, x, z, y); play(cue(list(m, d))); fly((t) => cam(t, x, z));
  } });
  // イタリア生まれの、いちばん有名な攻めの形
  face2('g_check', BAR * 1.5 + 0.2, 'fabio', ['daniele', 0.29], W('e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7 e8f7'), (m, d) => [[0.05, () => m.table.select(SQ('d1'))], [0.35, () => m.tryPlay(SQ('d1'), SQ('f3'))], [0.95, () => { d.mood = 'surprise'; d.play('sit_surprise'); }]],
    (t, x, z) => [x + 0.62 - 0.08 * t, 1.42 - 0.02 * t, z + 1.0 - 0.06 * t, x + 0.04, 0.72, z - 0.42, 42]);
  // クイーンを捨てて、小さな駒だけで決める
  face2('g_mate', BAR * 1.5 + 0.4, 'marco', ['tito', 0.29], W('e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5 g4d1 c4f7 e8e7'), (m, d) => [[-0.3, () => m.table.select(SQ('c3'))], [0.1, () => m.tryPlay(SQ('c3'), SQ('d5'))], [0.7, () => { d.mood = 'surprise'; d.play('sit_surprise'); }]],
    (t, x, z) => [x - 0.62 + 0.08 * t, 1.4 - 0.02 * t, z + 1.12 - 0.06 * t, x - 0.04, 0.86, z - 0.5, 46]);

  /** リフティングを、少し近くから。球が高く上がったら、見上げる */
  const rally = (id, sec, pre, foe, from, cam) => (SHOTS[id] = { sec, pre, ui: true, async setup() {
    const m = await lift(foe, { start: { from } }); T.lock(); T.css('.lf-pause,.lf-hint,.lf-mid,.lf-grade small{display:none!important}');
    let y = 1; const C = m.C;
    // 観客の鳩は、奥にだけ、はじめからいる。カメラが近いので、飛んでくると犬の前を横切ってしまう
    for (const b of m.crowd.birds) b.mode = b.z < C.z - 0.5 ? 'sit' : 'away';
    m.crowd.gather = () => undefined;
    play((t, dt) => { y += (m.pos.y - y) * Math.min(1, dt * 3); }); fly((t) => cam(t, C, y));
  } });
  rally('l_special', BAR * 3 + 0.3, 7.5, 'daniele', 4, (t, C, y) => [C.x + 0.5 - 0.1 * t, 1.1, C.z + 4.5 - 0.05 * t, C.x, 0.95 + 0.14 * y, C.z, 40]);
})();
