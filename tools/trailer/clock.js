// ゲームの時計を、撮る側で1こまずつ進める。止めている間は、画面も音もタイマーも進まない（読み込みだけは、本物の時間で進む）
(() => {
  const real = { raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), now: performance.now.bind(performance), st: setTimeout.bind(window), ct: clearTimeout.bind(window), si: setInterval.bind(window), ci: clearInterval.bind(window), date: Date.now.bind(Date) };
  const V = (window.__v = { on: false, t: 0, skew: 0, rafs: new Map(), timers: new Map(), id: 1e7, seen: new WeakSet(), real });
  const now = () => (V.on ? V.t : real.now() + V.skew);
  performance.now = now;
  const d0 = real.date() - real.now();
  Date.now = () => d0 + now();
  window.requestAnimationFrame = (f) => {
    const id = ++V.id;
    if (V.on) V.rafs.set(id, f);
    else {
      V.rafs.set(id, f);
      real.raf(() => { if (V.on) return; if (V.rafs.delete(id)) f(now()); });
    }
    return id;
  };
  window.cancelAnimationFrame = (id) => V.rafs.delete(id);
  const arm = (id) => {
    const q = V.timers.get(id);
    q.real = real.st(() => { if (V.on) return; fire(id); if (V.timers.has(id)) arm(id); }, Math.max(0, q.at - now()));
  };
  const fire = (id) => {
    const q = V.timers.get(id);
    if (!q) return;
    if (q.every) q.at += Math.max(1, q.every); else V.timers.delete(id);
    q.f(...q.a);
  };
  const add = (f, ms, a, every) => {
    if (typeof f !== 'function') return 0;
    const id = ++V.id;
    V.timers.set(id, { f, a, at: now() + Math.max(0, +ms || 0), every: every ? Math.max(1, +ms || 0) : 0 });
    if (!V.on) arm(id);
    return id;
  };
  window.setTimeout = (f, ms, ...a) => add(f, ms, a, false);
  window.setInterval = (f, ms, ...a) => add(f, ms, a, true);
  window.clearTimeout = window.clearInterval = (id) => { const q = V.timers.get(id); if (q) { real.ct(q.real); V.timers.delete(id); } else real.ct(id); };
  V.hold = () => { if (V.on) return; V.t = now(); V.on = true; for (const q of V.timers.values()) real.ct(q.real); };
  V.free = () => {
    if (!V.on) return;
    V.skew = V.t - real.now(); V.on = false;
    for (const id of V.timers.keys()) arm(id);
    for (const [id, f] of [...V.rafs]) real.raf(() => { if (!V.on && V.rafs.delete(id)) f(now()); });
    for (const a of document.getAnimations()) if (a.playState === 'paused') a.play();
  };
  V.step = async (sec) => {
    const end = V.t + sec * 1000;
    for (let n = 0; n < 400; n++) {
      let best = null, bt = end;
      for (const [id, q] of V.timers) if (q.at <= bt) (best = id), (bt = q.at);
      if (best === null) break;
      V.t = Math.max(V.t, bt);
      fire(best);
      await null;
    }
    V.t = end;
    for (const a of document.getAnimations()) {
      if (!V.seen.has(a)) { V.seen.add(a); a.pause(); a.currentTime = 0; }
      const e = a.effect?.getComputedTiming().endTime ?? Infinity, t = (+a.currentTime || 0) + sec * 1000;
      if (t >= e) a.finish(); else a.currentTime = t;
    }
    const list = [...V.rafs.values()];
    V.rafs.clear();
    for (const f of list) f(V.t);
    await new Promise((r) => real.st(r, 0));
  };
})();
