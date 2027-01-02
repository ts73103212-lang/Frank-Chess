// 始まり・寄り道・緊張・しめくくりの場面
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
  SHOTS.d_tram = { sec: BAR + 0.2, pre: 0.4, async setup() { await go('milano', 'navigli'); f.mood = 'joy'; walkTo([18.4, -1.2], [27, -1.2], 3.4); fly((t) => [20.6 + 2.2 * t, 0.75, 3.4, 20.4 + 2.5 * t, 1.5, -5, 46]); } };
  SHOTS.d_cat = { sec: BAR + 0.2, pre: 0.5, async setup() {
    const m = await match('tito', W('e2e4 e7e5 g1f3 b8c6')); T.lock(); const { x, z } = m.table.venue, c = st.actor('tito');
    c.mood = 'grin'; play(cue([[0.3, () => c.play('sit_move', { speed: 1.1 })]]));
    fly((t) => [x + 0.5 - 0.1 * t, 1.25, z + 0.95 - 0.06 * t, x, 0.84, z - 0.75, 40]);
  } };
  SHOTS.d_bridge = { sec: BAR + 0.2, pre: 0.4, async setup() { await go('venezia', 'calli'); f.mood = 'joy'; walkTo([-3.1, -0.6], [6, -0.6], 2.9); fly((t) => [-0.4 + 1.5 * t, 1.5, 4.2, -0.9 + 2.0 * t, 1.5, -4, 46]); } };

  // ---- 緊張。夜の大聖堂
  SHOTS.t_night = { sec: 2.5, pre: 0.5, async setup() { await go('milano', 'navata'); f.mood = 'think'; walkTo([120, -117.4], [120, -124], 0.9); fly((t) => [120.35 - 0.06 * t, 0.5 + 0.1 * t, -113.4 - 0.55 * t, 120, 1.7, -130, 46]); } };
  const A = { moves: 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7 e1g1 e8g8' };
  cine('t_andrea', 2.6, 'andrea', A, ({ x, z, foe }) => { foe.mood = 'normal'; face(foe, 0.8); fly((t) => [x + 0.34 - 0.06 * t, 1.22, z + 0.42 - 0.1 * t, x, 1.12, z - GAP, 30]); play(cue([[1.1, () => (foe.mood = 'bold')]])); });
  cine('t_move', 1.6, 'andrea', A, ({ m, b, x, z, foe, at }) => {
    foe.play('sit_move', { speed: 1.25, at: [[foe.contact.sit_move ?? 0.42, () => m.table.move({ from: SQ('b7'), to: SQ('g2'), piece: 'b', color: 'b', captured: 'b', capturedSquare: SQ('g2') })]] });
    const p = at('f4', 0); fly((t) => [p.x + 0.5, p.y + 0.34 + 0.02 * t, p.z + 0.62, p.x + 0.02, p.y + 0.02, p.z - 0.1, 40, 0.03]);
  });
  const think = (id, foe, pose, mood, o = {}) => cine(id, 1.1, foe, { moves: o.moves ?? 'e2e4 e7e5 g1f3 b8c6' }, ({ x, z, foe: d }) => { d.setPose(pose, 0); d.mood = mood; face(d, 0.9); const y = o.y ?? 1.1, s = o.s ?? 1; fly((t) => [x + s * (0.42 - 0.12 * t), y + 0.08, z + 0.34 - 0.1 * t, x, y, z - GAP, 30]); });
  think('q_luca', 'luca', 'sit_bold', 'bold', { s: -1, y: 1.12 });
  think('q_fabio', 'fabio', 'sit_think', 'bold', { y: 0.97 });
  think('q_ale', 'ale', 'sit_think', 'think', { s: -1, y: 0.84 });
  think('q_marco', 'marco', 'sit_bold', 'bold', { s: 1.9, y: 1.15 });
  think('q_rino', 'rino', 'sit_bold', 'bold', { s: -1, y: 1.04 });
  think('q_gigi', 'gianluigi', 'sit_think', 'think', { y: 1.2 });
  cine('t_frank', 3, 'andrea', A, ({ x, z, foe }) => {
    swap(x, z, foe); f.mood = 'think'; f.lookAt = null; face(f, 0.5);
    play(cue([[1.5, () => { f.perk(); f.mood = 'bold'; face(f, 1); }]]));
    fly((t) => { const k = ease(clamp(t / 3)); return [x + 0.16 - 0.1 * k, 1.1, z + mix(0.62, 0.36, k), x, mix(1.03, 1.06, k), z - GAP, 30]; }); // 耳が立っても、上の黒い帯にかからない寄り
  });

  // ---- 8つめのマス
  cine('c_promo', 3.2, 'andrea', {}, ({ m, b, x, z, foe, at }) => {
    foe.setVisible(false); f.setVisible(false); lone(b, 'e7');
    play(cue([[0.74, () => b.move({ from: SQ('e7'), to: SQ('e8'), piece: 'p', color: 'w', promotion: 'q' })]]));
    const p = at('e8', 0); fly((t) => { const k = ease(clamp(t / 3)); return [p.x + mix(0.24, 0.1, k), p.y + 0.09, p.z + mix(0.46, 0.4, k), p.x, p.y + 0.075, p.z, 34, 0.03]; });
  });
  SHOTS.c_group = { sec: 8.2, pre: 0.5, async setup() {
    await go('roma', 'garden');
    const C = { x: -1, z: -0.9 }, ids = ['frank', 'daniele', 'luca', 'fabio', 'ale', 'marco', 'rino', 'gianluigi', 'andrea'];
    const at = { frank: [0, 0.85], daniele: [-0.9, 0.6], rino: [0.9, 0.65], luca: [-1.72, -0.5], fabio: [-2.5, 0], andrea: [-0.5, -0.65], gianluigi: [0.5, -0.7], marco: [1.55, -0.5], ale: [2.4, 0] };
    const all = [];
    for (const id of ids) { const [dx, dz] = at[id], d = await dog(id, C.x + dx, C.z + dz, -0.1 * dx, id === 'frank' || id === 'luca' || id === 'marco' ? 'joy' : 'smile'); face(d, 0.8); all.push(d); }
    st.shadowFocus = v(C.x, 0, C.z);
    const acts = { frank: 'cheer', luca: 'cheer', marco: 'cheer', fabio: 'wave', rino: 'cheer', daniele: 'wave' };
    play(cue(Object.entries(acts).flatMap(([id, a], i) => [[0.15 + 0.13 * i, () => all[ids.indexOf(id)].play(a)], [3.4 + 0.2 * i, () => all[ids.indexOf(id)].play(a)]])));
    fly((t) => { const k = 1 - (1 - clamp(t / 5)) ** 3; return [C.x + mix(0.5, 0, k), mix(0.8, 1.5, k), mix(2.9, 5.9, k), C.x, mix(0.9, 1.72, k), -1.0, 36]; });
  } };
  SHOTS.s_radio = { sec: 2.8, pre: 0.5, async setup() {
    await go('napoli', 'spacca'); f.mood = 'normal'; f.place(2.25, -11.75, 1.25); f.setVisible(true); f.setPose('idle', 0);
    play(cue([[0.55, () => f.perk()], [1.35, () => { face(f); f.mood = 'surprise'; f.perk(); }]])); f.lookAt = v(3.4, 1.0, -11.7);
    fly((t) => [2.3 - 0.03 * t, 0.95, -8.8 - 0.06 * t, 2.75, 0.74, -12, 34]);
  } };
})();
