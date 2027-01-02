// 始まり・寄り道・しめくくりの場面
(() => {
  const { go, dog, play, move, face, fly, clamp, ease, mix, match, v } = T, st = fc.stage, f = st.frank, GAP = 1.06, BAR = 1.6;
  const SQ = (n) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8;
  const cue = (list) => { const l = [...list].sort((a, b) => a[0] - b[0]); return (t) => { while (l.length && t >= l[0][0]) l.shift()[1](); }; };
  const W = (s) => s.split(' ');
  /** 盤をはさんだ場面を、自由なカメラで撮る。文字やボタンは写さない */
  const cine = (id, sec, foe, o, build) => (SHOTS[id] = { sec, pre: o.pre ?? 0.5, async setup() {
    const m = await match(foe, W(o.moves ?? '').filter(Boolean), o);
    T.lock(); m.frankOff = 0;
    const { x, z } = m.table.venue;
    build({ m, b: m.table.b3, x, z, foe: st.actor(foe), at: (sq, h = 0) => m.table.b3.world(SQ(sq), h) });
  } });
  /** 相手の席に、フランクがすわる。カメラは南から北しか見られないので、顔を写すにはこちら側 */
  const swap = (x, z, foe) => { foe?.setVisible(false); f.place(x, z - GAP, 0, 0.295); f.setPose('sit_idle', 0); f.setVisible(true); f.lookAt = null; };
  const lone = (b, sq, type = 'p') => { const a = Array(64).fill(null); a[SQ(sq)] = { type, color: 'w' }; b.set(a); };

  // ---- 始まり。盤の上に、いちばん小さな駒がひとつ
  cine('o_pawn', 5, 'daniele', {}, ({ b, x, z, foe, at }) => {
    swap(x, z, foe); lone(b, 'e4');
    const p = at('e4', 0.35); f.lookAt = p; f.mood = 'normal';
    fly((t) => { const k = ease(clamp(t / 5)); return [p.x + mix(0.16, 0.05, k), p.y + mix(0.03, 0.06, k), p.z + mix(0.34, 0.62, k), p.x - 0.02, p.y + mix(0.0, 0.1, k), p.z - 0.3, 34, 0.03]; });
  });
  cine('o_ears', 2.2, 'daniele', {}, ({ b, x, z, foe, at }) => {
    swap(x, z, foe); lone(b, 'e4');
    const p = at('e4', 0.35); f.lookAt = p; f.mood = 'normal';
    play(cue([[0.42, () => { f.perk(); f.mood = 'joy'; }]]));
    fly((t) => { const k = ease(clamp(t / 2.2)); return [x + 0.12, 1.0, z + mix(0.62, 0.5, k), x, 0.93, z - GAP, 33]; });
  });
  cine('o_bro', 4, 'daniele', {}, ({ b, m, x, z, foe }) => {
    b.set(m.s.game.board()); f.setVisible(true); f.lookAt = foe; foe.mood = 'smile'; foe.play('talk', { speed: 0.9 });
    play(cue([[1.9, () => foe.play('talk', { speed: 0.9 })]]));
    fly((t) => { const k = clamp(t / 4); return [x + mix(1.25, 0.95, k), mix(1.32, 1.25, k), z + mix(1.95, 1.7, k), x - 0.02, 0.9, z - 0.55, 40]; });
  });
  // カメラへ、つぎの一手をすすめる
  cine('p_frank', 1.8, 'daniele', { moves: 'e2e4' }, ({ b, x, z, foe }) => {
    swap(x, z, foe); f.mood = 'joy'; face(f); play(cue([[0.1, () => f.play('sit_happy', { speed: 1.1 })], [0.9, () => f.perk()]]));
    fly((t) => [x - 0.5 + 0.12 * t, 1.22, z + 0.95 - 0.08 * t, x - 0.02, 0.86, z - 0.75, 40]);
  });
  // 小さな駒が、1マスずつ歩く
  cine('o_walk', 3.6, 'daniele', {}, ({ b, x, z, foe, at }) => {
    swap(x, z, foe); f.setVisible(false); lone(b, 'e2');
    const hop = (i) => () => b.hop(SQ('e' + i), SQ('e' + (i + 1)), false);
    play(cue([2, 3, 4, 5, 6, 7].map((i, n) => [((n + 1) * 16) / 30 - 0.34, hop(i)])));
    const a = at('e1', 0), c = at('e8', 0);
    fly((t) => { const k = clamp((t - 0.2) / 3.2), zz = mix(a.z, c.z, k * 0.8 + 0.06); return [x + 0.42, a.y + 0.2, zz + 0.3, x + 0.04, a.y + 0.05, zz - 0.06, 36, 0.03]; });
  });

  // ---- 寄り道
  const walkTo = (from, to, sp, also) => { const dx = to[0] - from[0], dz = to[1] - from[1], n = Math.hypot(dx, dz); f.place(from[0], from[1], Math.atan2(dx, dz)); f.setVisible(true); play((t, dt) => { move(f, (dx / n) * sp, (dz / n) * sp, dt); also?.(t, dt); }); };
  SHOTS.d_books = { sec: BAR + 0.2, pre: 0.4, async setup() { await go('venezia', 'libreria'); f.mood = 'joy'; walkTo([45.9, -2.6], [45.9, -8], 1.9); fly((t) => [47.4 - 0.3 * t, 0.9 + 0.5 * t, 0.9 - 0.9 * t, 45.7, 1.35 + 0.3 * t, -6, 46]); } };
  SHOTS.d_cat = { sec: BAR + 0.2, pre: 0.5, async setup() {
    const m = await match('tito', W('e2e4 e7e5 g1f3 b8c6')); T.lock(); const { x, z } = m.table.venue, c = st.actor('tito');
    c.mood = 'grin'; play(cue([[0.3, () => c.play('sit_move', { speed: 1.1 })]]));
    fly((t) => [x + 0.5 - 0.1 * t, 1.25, z + 0.95 - 0.06 * t, x, 0.84, z - 0.75, 40]);
  } };

  // ---- しめくくり
  // 題名の下には、フランクだけ。友だちは、首の駒だけが、うしろに立つ（だれに会えるかは、遊ぶ人のおたのしみ）
  const TEAM = [['daniele', -1, 0], ['andrea', 1, 0], ['gigi', -1, 1], ['marco', 1, 1], ['ale', -1, 2], ['fabio', 1, 2], ['luca', -1, 3], ['rino', 1, 3]];
  SHOTS.c_frank = { sec: 8.2, pre: 0.5, async setup() {
    await go('roma', 'garden');
    const C = { x: -1, z: -0.2 }; f.place(C.x, C.z, 0.05); f.setVisible(true); f.setPose('idle', 0); f.mood = 'joy'; face(f, 0.9); st.shadowFocus = v(C.x, 0, C.z - 0.3);
    const men = []; for (const [id, s, i] of TEAM) { const o = await T.gem(id, 0, 0.58); o.position.set(C.x + s * (0.74 + 0.50 * i), 0, C.z - 0.35 - 0.30 * i); o.rotation.y = -0.25 * s + (id === 'ale' ? 0.9 : 0); men.push(o); }
    const beats = cue([[0.1, () => f.play('cheer')], [1.9, () => { f.mood = 'smile'; }], [2.7, () => f.perk()], [3.3, () => { f.mood = 'joy'; f.play('wave'); }], [6.25, () => f.play('cheer', { speed: 1.1 })]]);
    // 駒は、まん中から外へ、とん、とん、と下りてくる。しめの音で、そろってはねる
    play((t) => { beats(t); men.forEach((o, i) => { const u = t - (8 + 4 * i) / 30, w = t - 6.4 - 0.03 * (i >> 1), hop = w > 0 && w < 0.34 ? 0.16 * 4 * (w / 0.34) * (1 - w / 0.34) : 0; o.visible = u > -0.3; o.position.y = (u < 0 ? 1.1 * (1 - ((u + 0.3) / 0.3) ** 2) : u < 0.2 ? 0.05 * Math.sin((u / 0.2) * Math.PI) : 0) + hop; }); });
    fly((t) => { const k = 1 - (1 - clamp(t / 3.4)) ** 3; return [C.x + mix(0.42, 0, k), mix(0.62, 0.80, k), C.z + mix(1.9, 3.68, k) - 0.03 * t, C.x, mix(0.70, 0.955, k), C.z, 36]; });
  } };
  SHOTS.s_radio = { sec: 2.8, pre: 0.5, async setup() {
    await go('napoli', 'spacca'); f.mood = 'normal'; f.place(2.25, -11.75, 1.25); f.setVisible(true); f.setPose('idle', 0);
    play(cue([[0.55, () => f.perk()], [1.35, () => { face(f); f.mood = 'surprise'; f.perk(); }]])); f.lookAt = v(3.4, 1.0, -11.7);
    fly((t) => [2.3 - 0.03 * t, 0.95, -8.8 - 0.06 * t, 2.75, 0.74, -12, 34]);
  } };
})();
