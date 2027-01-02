// 撮影のときだけ、画面の中で働く裏方。舞台の犬とカメラを、台本どおりに動かす
window.SHOTS = {};
window.T = (() => {
  const st = () => fc.stage, V3 = fc.stage.rig.cam.position.constructor;
  const v = (x, y, z) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (k) => k * k * (3 - 2 * k), mix = (a, b, k) => a + (b - a) * k;
  let t = 0, run = () => undefined;
  const SEAT = { daniele: 'garden', luca: 'molo', fabio: 'torre', ale: 'ponte', marco: 'tavolone', rino: 'pontile', gianluigi: 'cancello', andrea: 'tavola', tito: 'tito' };
  const aim = (f) => (T.own ?? st().rig.to.bind(st().rig))(f, 0);
  const T = {
    v, clamp, ease, mix,
    quality(fur) { const s = fc.save.data.settings; s.quality = 'high'; s.fur = fur; s.fps = false; s.master = 0; fc.persist = () => undefined; fc.save.save = () => undefined; fc.applySettings();
      // 会話や対局では、スマホのために毛を軽くするしくみがある。撮影では使わない
      if (fur !== 'low') Object.defineProperty(st(), 'plain', { get: () => false, set: () => undefined });
      fc.gfx.tuners.throttle.feed = () => undefined;
      // 鳴った音と時刻を書きとめる。あとで、同じ音を同じ所へ重ねる
      const was = fc.audio.sfx.bind(fc.audio); fc.audio.sfx = (n, o) => { T.log.push([+t.toFixed(3), n, { gain: o?.gain, pan: o?.pan, rate: o?.rate, delay: o?.delay }]); return was(n, o); };
    },
    /** 街の場所へ移り、台本どおりに動かせる場面にする */
    async go(city, area) {
      T.land(); T.unlock(); T.css(''); fc.ui.style.visibility = 'hidden';
      for (const e of document.querySelectorAll('.title')) e.remove();
      t = 0; run = () => undefined; T.rolling = false;
      await st().go(city, area);
      // 街を出るときに、ゲームが場面を入れ替える。こちらの場面は、着いてから
      fc.setMode(() => ({ name: 'scene', update(dt) { if (!T.rolling) return; t += dt; run(t, dt); }, exit() {} }));
      await st().gather().catch(() => undefined);
      st().ball.visible = false;
      st().daniele.setVisible(false); st().frank.setVisible(false);
      await T.around();
      await st().ready();
    },
    /** 見える所が、みんな建つまで待つ。ゲームは待たせすぎない所で切り上げるので、そのままだと、撮っている途中で建物が現れる */
    async around() {
      const w = st().world, all = () => w.reach(w.area).every((n) => !w.fits([n]) || w.places.has(n)) && !w.jobs.length;
      for (let i = 0; i < 8 && !all(); i++) await w.gather();
      if (!all()) throw new Error('まわりの場所が、そろいません: ' + w.area);
    },
    get t() { return t; },
    /** 時計をまわし始める。pre 秒の助走のあと、写り始めが 0 になる */
    start(pre) { T.log = []; t = -pre; T.rolling = true; },
    /** 画面の文字やボタンの、見せ方を変える */
    css(x) { (T.sheet ??= document.head.appendChild(document.createElement('style'))).textContent = x; },
    sheet: null, log: [],
    /** 毎こま呼ぶ台本。時刻は0から */
    play(f) { t = 0; run = f; },
    /** カメラを、つぎの構図へすぐに置く */
    cam(ex, ey, ez, ax, ay, az, fov = 35, cut) { const d = { eye: v(ex, ey, ez), at: v(ax, ay, az), fov, cut }; aim(() => d); },
    /** 時刻から構図を決めるカメラ。f(t) は [目, 目, 目, 先, 先, 先, 画角] */
    fly(f) { aim(() => { const q = f(t); return { eye: v(q[0], q[1], q[2]), at: v(q[3], q[4], q[5]), fov: q[6] ?? 40, cut: q[7] }; }); },
    /** a から b へ、sec 秒で動くカメラ。[目, 目, 目, 先, 先, 先, 画角] */
    dolly(a, b, sec, e = ease) { aim(() => { const k = e(clamp(t / sec)), q = a.map((x, i) => mix(x, b[i], k)); return { eye: v(q[0], q[1], q[2]), at: v(q[3], q[4], q[5]), fov: q[6] ?? 35, cut: q[7] }; }); },
    async dog(id, x, z, yaw = 0, mood = 'smile') { const d = await st().bring(id); d.stopShot(); d.lookAt = d.gaze = null; d.setPose('idle', 0); d.place(x, z, yaw); d.mood = mood; d.setVisible(true); T.cast.add(d); return d; },
    /** 盤のむこうの席に、友だちをすわらせる。対局はローマのまま、相手だけを替える */
    async sit(id, x, z, y = 0.29) { const d = await T.dog(id, x, z - 1.06, 0, 'normal'); d.place(x, z - 1.06, 0, y); d.setPose('sit_idle', 0); return d; },
    /** 目線をカメラへ */
    face(d, w = 1) { d.lookAt = st().rig.cam.position; d.lookWeight = w; },
    /** 走らせる・歩かせる。毎こま呼ぶ */
    move(d, vx, vz, dt) { const p = d.root.position; d.going = !!(vx || vz); p.x += vx * dt; p.z += vz * dt; if (vx || vz) { d.yaw = Math.atan2(vx, vz); d.root.rotation.y = d.yaw; } },
    /** 本物の対局の画面。moves まで進んだ所から、フランク（白）の番で始まる */
    async match(foe, moves = [], o = {}) {
      T.land(); T.unlock(); T.css(''); fc.ui.style.visibility = 'hidden';
      for (const e of document.querySelectorAll('.title, .sheet-back')) e.remove();
      fc.save.data.exp = 'rules';
      const g = { opponent: foe, mode: 'free', options: { level: 'normal', side: 'w', handicap: 'none', teacher: false, hints: true, undo: true, base: 0, inc: 0 }, startFen: o.fen, moves, clock: null, seed: 7, undos: 0, hintsUsed: 0, startedAt: Date.now(), venue: o.venue ?? SEAT[foe] };
      await fcStory.match(g, true, 'title');
      await T.until(() => fc.mode?.name === 'match' && fc.mode.s.phase === 'mine' && !fc.mode.intro);
      await st().gather().catch(() => undefined);
      await st().ready();
      T.hooked();
      return fc.mode;
    },
    /** 本物のリフティングの画面。フランクは、ぴったりで蹴りつづける */
    async lift(foe, o = {}) {
      T.land(); T.unlock(); T.css(''); fc.ui.style.visibility = 'hidden';
      for (const e of document.querySelectorAll('.title, .sheet-back')) e.remove();
      fc.save.data.flags.lifted = 1;
      await fcStory.lift('normal', 'title', foe, o.start);
      await T.until(() => fc.mode?.name === 'lift');
      fc.mode.o.auto = () => o.off ?? 0;
      await st().ready();
      T.hooked();
      return fc.mode;
    },
    /** 場面の時計を、ゲームの場面にも付ける */
    hooked() {
      t = 0; run = () => undefined; T.rolling = false;
      const m = fc.mode, was = m.update.bind(m);
      m.update = (dt) => { if (T.rolling) { t += dt; run(t, dt); } was(dt); };
    },
    /** 街を消して、犬と盤だけにする。背景は、すけた絵で残す（あとで、編集台で好きな色を敷く）。l は光: 空の色・地面の色・強さ・日の色・強さ・向き */
    void(l = {}) {
      const s = st(), sc = s.scene;
      const on = new Set([...T.cast].map((d) => d.root)); T.land(true); T.hid = sc.children.filter((c) => c.visible && (c.name === 'land' || c.type === 'Points' || (c.type === 'Group' && !on.has(c) && !['frank', 'board'].includes(c.name)))); T.sky = sc.background;
      for (const c of T.hid) c.visible = false;
      s.hemi.color.set(l.sky ?? '#fff6ea'); s.hemi.groundColor.set(l.ground ?? '#d9b08c'); s.hemi.intensity = l.hemi ?? 2.0;
      s.sun.color.set(l.sun ?? '#ffe2b8'); s.sun.intensity = l.power ?? 2.2; if (l.dir) s.sun.position.set(...l.dir);
      T.alpha = true;
    },
    /** 消した街を、もどす。前のカットの犬は、さがらせる */
    land(keep) { if (!keep) { for (const d of T.cast) d.setVisible(false); T.cast.clear(); } for (const c of T.hid) { if (c.parent) c.visible = true; } if (T.sky) st().scene.background = T.sky; T.hid = []; T.sky = null; T.alpha = false; for (const m of T.extra) m.removeFromParent(); T.extra = []; },
    cast: new Set(), hid: [], sky: null, alpha: false, extra: [],
    /** 舞台の道具を、その場で組む。つくりかたは、もう場面にある物から借りる */
    get kit() {
      const k = {}, sc = st().scene; k.Mesh = st().ball.constructor; k.Color = sc.children[0].color.constructor;
      sc.traverse((o) => { for (const m of [o.material].flat()) if (m?.type === 'MeshBasicMaterial') k.Basic ??= m.constructor; else if (m?.type === 'MeshLambertMaterial') k.Lambert ??= m.constructor; if (o.geometry?.type === 'BufferGeometry') { k.Geometry ??= o.geometry.constructor; k.Attribute ??= o.geometry.attributes.position?.constructor; } for (const m of [o.material].flat()) if (m?.map?.constructor && !m.map.isCompressedTexture) k.Texture ??= Object.getPrototypeOf(m.map.constructor.prototype)?.isTexture ? Object.getPrototypeOf(m.map.constructor.prototype).constructor : m.map.constructor; });
      return k;
    },
    until(f) { return new Promise((r) => { const go = () => (f() ? r() : setTimeout(go, 30)); go(); }); },
    /** ゲームの側に、カメラを動かさせない */
    lock() { const r = st().rig; r.to = () => undefined; T.own = Object.getPrototypeOf(r).to.bind(r); },
    unlock() { delete st().rig.to; T.own = null; },
    /** 助走。描かずに、時計だけ進める */
    async skip(dt) { const r = fc.gfx.renderer, was = r.render; r.render = () => undefined; try { await __v.step(dt); } finally { r.render = was; } },
    /** すけた絵。同じこまを、黒と白の上で2回描くと、すけぐあいが分かる */
    async clear(dt) {
      const c = fc.gfx.canvas, r = fc.gfx.renderer, was = r.render, sc = st().scene, { width: w, height: h } = c, { Color } = T.kit, px = [];
      const pad = (T.pad ??= document.createElement('canvas')); pad.width = w; pad.height = h;
      const g = pad.getContext('2d', { willReadFrequently: true });
      r.render = function (...a) { const o = was.apply(this, a); if (!r.getRenderTarget() && a[0] === sc && !r.getScissorTest()) { g.drawImage(c, 0, 0); px[px.n] = g.getImageData(0, 0, w, h); } return o; };
      try { for (const [i, q] of ['#000', '#fff'].entries()) { px.n = i; sc.background = new Color(q); await __v.step(i ? 0 : dt); } } finally { r.render = was; }
      const [b, e] = px.map((q) => q.data);
      for (let i = 0; i < b.length; i += 4) { const k = 1 - (e[i] - b[i] + e[i + 1] - b[i + 1] + e[i + 2] - b[i + 2]) / 765, q = k > 0.004 ? 1 / k : 0; b[i] = Math.min(255, b[i] * q); b[i + 1] = Math.min(255, b[i + 1] * q); b[i + 2] = Math.min(255, b[i + 2] * q); b[i + 3] = k * 255; }
      g.putImageData(px[0], 0, 0); const u = pad.toDataURL('image/webp', 0.96); return u.slice(u.indexOf(',') + 1);
    },
    async snap(dt, want) {
      if (T.alpha && want) return T.clear(dt);
      const c = fc.gfx.canvas, r = fc.gfx.renderer, was = r.render; let got = null;
      if (want) r.render = function (...a) { const o = was.apply(this, a); if (!r.getRenderTarget() && a[0] === st().scene && !r.getScissorTest()) got = c.toDataURL('image/jpeg', 0.96); return o; };
      try { await __v.step(dt); } finally { r.render = was; }
      return got ? got.slice(got.indexOf(',') + 1) : '';
    },
  };
  return T;
})();
