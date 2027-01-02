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
    /** 友だちの首にさげた駒を、大きくした物。色は首の駒と同じ。h は高さ(m)。そろえるときは unit に、キングを1とした大きさ */
    async gem(id, h, unit) {
      const [kind, col, metal] = { daniele: ['k', '#2b2f47', 0], marco: ['b', '#9c1834', 0], andrea: ['q', '#f2a81e', 1], rino: ['p', '#1f8f4a', 0], fabio: ['r', '#b9c4d4', 1], ale: ['n', '#7a3fc4', 0], gigi: ['k', '#2a5fd0', 0], luca: ['r', '#dc3526', 0] }[id];
      const { THREE } = fcStory.debug, g = (await fc.pieces()).scene.getObjectByName(kind).geometry; g.computeBoundingBox();
      // 金の輪の高さ。点の色で分けると、縁がぎざぎざになる
      const rings = { k: [0.622, 0.718, 1.02], q: [0.590, 0.674, 9], r: [0.434, 0.500, 9], b: [0.444, 0.530, 0.877], n: [9, 9, 9], p: [0.344, 0.437, 9] }[kind];
      const mat = new THREE.ShaderMaterial({
        vertexColors: true, uniforms: { uCol: { value: new THREE.Color(col) }, uMetal: { value: metal }, uRing: { value: new THREE.Vector3(...rings) } },
        vertexShader: 'varying vec3 vN, vW; varying float vA, vH; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vN = mat3( modelMatrix ) * normal; vW = w.xyz; vA = color.r; vH = position.y; gl_Position = projectionMatrix * viewMatrix * w; }',
        // つやは、頭の中の撮影室（左に大きな明かり、右に細い明かり）を映して出す
        fragmentShader: `uniform vec3 uCol, uRing; uniform float uMetal; varying vec3 vN, vW; varying float vA, vH;
          vec3 room( vec3 r ) { float a = atan( r.x, r.z ); vec3 c = mix( vec3( 0.13, 0.11, 0.20 ), vec3( 0.62, 0.66, 0.86 ), smoothstep( -0.5, 0.95, r.y ) );
            c += vec3( 1.9, 1.75, 1.5 ) * smoothstep( 0.52, 0.34, abs( a + 0.95 ) ) * smoothstep( 0.85, 0.55, abs( r.y - 0.25 ) );
            return c + vec3( 0.9, 1.0, 1.35 ) * smoothstep( 0.20, 0.10, abs( a - 1.35 ) ) * smoothstep( 0.9, 0.6, abs( r.y - 0.1 ) ); }
          float band( float a, float b ) { float w = max( fwidth( vH ), 0.0015 ); return smoothstep( a - w, a + w, vH ) * ( 1.0 - smoothstep( b - w, b + w, vH ) ); }
          void main() { vec3 N = normalize( vN ), V = normalize( cameraPosition - vW ), L = normalize( vec3( -0.55, 0.75, 0.55 ) ); float nv = max( dot( N, V ), 0.0 );
            vec3 R = room( reflect( -V, N ) ); float k = smoothstep( -0.35, 1.0, dot( N, L ) );
            vec3 enamel = uCol * mix( vec3( 0.26, 0.24, 0.38 ), vec3( 1.20, 1.13, 1.04 ), k ) + R * ( 0.05 + 0.55 * pow( 1.0 - nv, 3.5 ) ) + vec3( 0.9 ) * pow( max( dot( N, normalize( L + V ) ), 0.0 ), 90.0 );
            vec3 shine = uCol * ( 0.22 + 0.95 * R ), ring = vec3( 0.90, 0.56, 0.17 ) * ( 0.25 + 0.95 * R );
            float g = max( max( band( 0.117, 0.160 ), band( uRing.x, uRing.y ) ), band( uRing.z, 9.0 ) ) * ( 1.0 - uMetal );
            gl_FragColor = vec4( mix( mix( enamel, shine, uMetal ), ring, g ) * mix( 0.42, 1.0, vA ), 1.0 );
            #include <colorspace_fragment>
          }`,
      });
      const o = new THREE.Mesh(g, mat); o.scale.setScalar(unit ?? h / g.boundingBox.max.y); o.frustumCulled = false; o.layers.enable(1); // 1 は、影を落とす物の層
      T.extra.push(o); st().scene.add(o); return o;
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
