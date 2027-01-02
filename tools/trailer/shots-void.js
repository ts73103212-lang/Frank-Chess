// 友だちと、暗い盤の場面。街を消して撮る。どの子がどの街にいるかは、遊ぶ人のおたのしみなので、背景からも順番からも分からないようにする
(() => {
  const { go, dog, play, move, face, fly, clamp, ease, mix, match, v } = T, st = fc.stage, f = st.frank, GAP = 1.06;
  const SQ = (n) => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 8, W = (s) => s.split(' ');
  const cue = (list) => { const l = [...list].sort((a, b) => a[0] - b[0]); return (t) => { while (l.length && t >= l[0][0]) l.shift()[1](); }; };
  const DAY = { dir: [-4, 7, 9], hemi: 2.1, power: 2.3 }, DIM = { sky: '#8d93c4', ground: '#5a3d52', hemi: 1.05, sun: '#ffc98c', power: 3.0, dir: [-7, 6, 5] };

  // ---- 友だち。side は、犬を画面のどちらへ寄せるか（-1 左、1 右）
  const pal = (id, who, yaw, side, mood, act) => (SHOTS[id] = { sec: 1.8, pre: 0.4, async setup() {
    await go('roma', 'garden');
    const d = await dog(who, 0, -1, yaw, mood), H = d.height, D = 1.38 * H, y = H * 0.72, lx = -side * 0.245 * D;
    T.void(DAY); face(d); act(d);
    fly((t) => { const k = clamp(t / 1.8); return [lx + side * D * mix(0.17, 0.1, k), y * 0.95, -1 + D, lx, y + 0.05, -1, 38]; });
  } });
  pal('p_marco', 'marco', -0.15, -1, 'joy', (d) => d.play('cheer', { speed: 1.05 }));
  pal('p_andrea', 'andrea', 0.15, 1, 'smile', (d) => d.setPose('idle', 0));
  pal('p_rino', 'rino', -0.2, -1, 'grin', (d) => d.play('surprise', { speed: 1.3 }));
  pal('p_fabio', 'fabio', 0.2, 1, 'grin', (d) => { d.setPose('ready', 0); d.play('wave', { speed: 1.2 }); });
  pal('p_ale', 'ale', -0.25, -1, 'smile', (d) => d.setPose('think', 0));
  pal('p_gigi', 'gianluigi', 0.1, 1, 'bold', (d) => d.setPose('idle', 0));
  pal('p_luca', 'luca', -0.15, -1, 'joy', (d) => d.play('cheer', { speed: 1.1 }));

  /** 首にさげた駒を、大きく立てて回す。影のとなりにならべる */
  const jewel = (id, yaw) => (SHOTS['k_' + id] = { sec: 1.4, pre: 0.1, async setup() {
    const m = await match('daniele'); T.lock(); m.frankOff = 0; st.actor('daniele').setVisible(false); f.setVisible(false); m.table.b3.group.visible = false; T.void(DAY);
    const o = await T.gem(id, 1); o.position.set(0, 0, -1);
    play((t) => { o.rotation.y = yaw + 0.5 * (t - 0.9) - 5.5 * (1 - clamp(t / 0.75)) ** 3; });
    fly(() => [0, 0.92, 1.9, 0, 0.5, -1, 23.5]);
  } });
  jewel('marco', 0.5); jewel('andrea', 0.2); jewel('rino', 0); jewel('fabio', 0.3); jewel('ale', -0.9); jewel('gigi', 0.35); jewel('luca', 0.3);

  /** 7匹の影。1匹ずつ、下からぴょこんと出る。色は、編集台で消す */
  SHOTS.p_line = { sec: 1.8, async setup() {
    await go('roma', 'garden');
    const ids = ['rino', 'gianluigi', 'luca', 'ale', 'marco', 'fabio', 'andrea'], all = [];
    for (const [i, id] of ids.entries()) all.push(await dog(id, (i - 3) * 0.72, -1, 0.06 * (i - 3), 'joy'));
    T.void(DAY);
    const back = (k) => { k = clamp(k) - 1; return 1 + 2.4 * k * k * k + 1.4 * k * k; };
    play((t) => all.forEach((d, i) => { d.root.position.y = mix(-2.2, 0, back((t - 0.05 - 0.06 * i) / 0.36)); }));
    for (const [i, d] of all.entries()) if (i % 2) d.play('wave', { speed: 0.9 });
    fly((t) => [0.25 - 0.14 * t, 0.95, 4.3 - 0.08 * t, 0, 0.93, -1, 30]);
  } };

  // ---- 暗い盤。相手は、写さない
  const night = (id, sec, o, build) => (SHOTS[id] = { sec, pre: o.pre ?? 0.5, async setup() {
    const m = await match('daniele', W(o.moves ?? '').filter(Boolean)); T.lock(); m.frankOff = 0;
    const { x, z } = m.table.venue, b = m.table.b3;
    st.actor('daniele').setVisible(false); f.setVisible(false);
    const d = o.foe ? await T.sit(o.foe, x, z) : null;
    T.void(DIM);
    build({ m, b, x, z, d, at: (sq, h = 0) => b.world(SQ(sq), h) });
  } });
  const lone = (b, sq) => { const a = Array(64).fill(null); a[SQ(sq)] = { type: 'p', color: 'w' }; b.set(a); };

  /** 大きな盤の上を、奥へ歩く。むこうに、見上げるような駒の影 */
  SHOTS.t_walk = { sec: 2.5, pre: 0.6, async setup() {
    const m = await match('daniele'); T.lock(); m.frankOff = 0; st.actor('daniele').setVisible(false);
    const men = Object.fromEntries(m.table.b3.group.children.filter((o) => o.name.startsWith('men-')).map((o) => [o.name.slice(4), o.geometry]));
    m.table.b3.group.visible = false;
    T.void({ ...DIM, hemi: 0.75, dir: [3, 6, -5] });
    const { Mesh, Basic, Geometry, Attribute, Texture } = T.kit, S = 1.05;
    const quad = (w, d, map) => { const g = new Geometry(); g.setAttribute('position', new Attribute(new Float32Array([-w, 0, d, w, 0, d, w, 0, -d, -w, 0, -d]), 3)); g.setAttribute('uv', new Attribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return new Mesh(g, new Basic({ map, transparent: true, toneMapped: false })); };
    const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 2048 }), g = c.getContext('2d'), N = 12, M = 24, q = 1024 / N;
    for (let y = 0; y < M; y++) for (let x = 0; x < N; x++) { g.fillStyle = (x + y) % 2 ? '#d8c294' : '#4a2f22'; g.fillRect(x * q, (y * 2048) / M, q + 1, 2048 / M + 1); }
    g.globalCompositeOperation = 'source-atop';
    const dark = g.createRadialGradient(512, 1500, 60, 512, 1380, 900); dark.addColorStop(0, '#0a0c2200'); dark.addColorStop(0.35, '#0a0c2299'); dark.addColorStop(1, '#070818ff'); g.fillStyle = dark; g.fillRect(0, 0, 1024, 2048);
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, 0, 0, 2048); fade.addColorStop(0, '#0000'); fade.addColorStop(0.3, '#000'); g.fillStyle = fade; g.fillRect(0, 0, 1024, 2048);
    const map = new Texture(c); map.needsUpdate = true; map.anisotropy = 8; map.colorSpace = 'srgb';
    const floor = quad((N / 2) * S, (M / 2) * S, map); floor.position.set(0, -0.002, -6); T.extra.push(floor); st.scene.add(floor);
    // ずらりとならぶ、大きな影。まん中に、王さまと女王さま
    const ink = new Basic({ color: '#05060f', toneMapped: false });
    for (const [i, k] of [...'rnbqkbnr'].entries()) { const o = new Mesh(men[k], ink); o.scale.setScalar(4.2); o.position.set((i - 3.5) * 3.1, 0, -13); T.extra.push(o); st.scene.add(o); }
    f.place(0, 1.6, Math.PI); f.setVisible(true); f.mood = 'think'; f.lookAt = null;
    play((t, dt) => move(f, 0, -0.95, dt));
    fly((t) => [0.05 - 0.02 * t, 0.34 + 0.05 * t, 4.0 - 0.62 * t, 0, 1.75 + 0.1 * t, -6, 46]);
  } };
  night('t_move', 1.4, { moves: 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7 e1g1 e8g8' }, ({ m, at }) => {
    play(cue([[0.42, () => m.table.move({ from: SQ('b7'), to: SQ('g2'), piece: 'b', color: 'b', captured: 'b', capturedSquare: SQ('g2') })]]));
    const p = at('f4', 0); fly((t) => [p.x + 0.5, p.y + 0.34 + 0.02 * t, p.z + 0.62, p.x + 0.02, p.y + 0.02, p.z - 0.1, 40, 0.03]);
  });
  /** 相手の席にすわる、だれか。影と、目だけを使う。色のついた姿は、見せない */
  const think = (id, foe, pose, mood, o = {}) => {
    const scene = (after) => ({ b, d, x, z }) => {
      b.group.visible = false; d.setPose(pose, 0); d.mood = mood; face(d, 0.9); const y = o.y ?? 1.1, s = o.s ?? 1; after?.(d);
      fly((t) => [x + s * (0.42 - 0.12 * t), y + 0.08, z + (o.d ?? 0.34) - 0.1 * t, x, y, z - GAP, 30]);
    };
    night('q_' + id, 1.1, { foe }, scene());
    // 同じ場面を、体はまっ黒、目だけ色つきで。暗がりで、目だけが光る絵に使う（毛はいらないので FUR=low で速い）
    night('e_' + id, 1.1, { foe }, scene((d) => { const { Basic } = T.kit, ink = new Basic({ color: '#03040b', toneMapped: false }); d.root.traverse((m) => { if (m.isMesh && !/^eye_/.test(m.name)) m.material = ink; }); }));
  };
  think('gigi', 'gianluigi', 'sit_think', 'think', { y: 1.2 });
  think('luca', 'luca', 'sit_bold', 'bold', { s: -1, y: 1.14, d: 0.5 });
  think('rino', 'rino', 'sit_bold', 'bold', { y: 1.0 });
  think('andrea', 'andrea', 'sit_bold', 'bold', { s: -1, y: 1.12, d: 0.44 });
  think('marco', 'marco', 'sit_bold', 'bold', { y: 1.15 });
  think('ale', 'ale', 'sit_think', 'think', { s: -1, y: 0.84 });
  think('fabio', 'fabio', 'sit_think', 'bold', { y: 0.97 });
  night('t_frank', 3, {}, ({ b, x, z }) => {
    b.group.visible = false; f.place(x, z - GAP, 0, 0.295); f.setPose('sit_idle', 0); f.setVisible(true); f.mood = 'think'; f.lookAt = null; face(f, 0.5);
    play(cue([[1.5, () => { f.perk(); f.mood = 'bold'; face(f, 1); }]]));
    fly((t) => { const k = ease(clamp(t / 3)); return [x + 0.16 - 0.1 * k, 1.1, z + mix(0.62, 0.36, k), x, mix(1.03, 1.06, k), z - GAP, 30]; }); // 耳が立っても、上の黒い帯にかからない寄り
  });

  // ---- 8つめのマス
  night('c_promo', 3.2, {}, ({ b, at }) => {
    lone(b, 'e7');
    play(cue([[0.74, () => b.move({ from: SQ('e7'), to: SQ('e8'), piece: 'p', color: 'w', promotion: 'q' })]]));
    const p = at('e8', 0); fly((t) => { const k = ease(clamp(t / 3)); return [p.x + mix(0.24, 0.1, k), p.y + 0.09, p.z + mix(0.46, 0.4, k), p.x, p.y + 0.075, p.z, 34, 0.03]; });
  });
})();
