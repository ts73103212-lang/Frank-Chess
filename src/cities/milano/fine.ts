// 旅のおわり。最後のひと蹴り → 花火に染まる絵と色ガラス、フランクがとびはねる → まっしろな札 → 花火の広場をひとりで走る → 街のラジオ → 夜明けの屋上と星 → 朝の列車。
// よろこぶのはフランクだけ。友だちは、声も姿も出さない（本人の希望）。
// とちゅうで閉じても、アンドレアに話しかければ、はじめから見られる。
import * as THREE from 'three';
import { CITY, ROUTE } from '../index';
import type { Journey } from '../journey';
import type { Dog } from '../../characters/dog';
import { shot, type ShotFn } from '../../world/camera';
import { Sparks } from '../../world/fx';
import { Walker } from '../../world/walker';
import { button, h, leave, wait } from '../../ui/dom';
import { phrase } from '../../ui/phrase';
import { faceUrl, type Line } from '../../ui/talk';
import { NX, TAV, notte } from './notte';
import { card } from './carte';
import { Coriandoli } from './coriandoli';
import { passa } from './passaggi';
import { QUADRO, VISO } from './prologo';
import { titoli } from './titoli';

/** 広場の、とびらの前 */
const FESTA = { x: 82, z: -15.3 };
const COLORI = ['#ff5a3c', '#ffd04a', '#5aa8ff', '#6fe08a', '#ff8ad0', '#ffffff'];

/** 旅で聞いたラジオの声を、旅の順に1つずつ。聞いていない街は null（ザー……） */
export const voci = (trips: Readonly<Record<string, { flags: Record<string, number> }>>): (readonly [string, string?] | null)[] =>
  ROUTE.filter((c) => c !== 'roma' && c !== 'milano' && !c.startsWith('_')).map((c) => {
    const v = CITY.get(c)!.radio.voice;
    return trips[c]?.flags.radio ? (v.find((x) => x[1] === 'goal') ?? v[v.length - 1]) : null;
  });

class Fermo extends Error {}

export async function finale(j: Journey, seated = false): Promise<void> {
  const { app } = j, { stage } = app, { rig, frank } = stage, n = notte!, off = new AbortController(), calm = app.save.data.settings.calm;
  const stop = new Promise<never>((_, no) => off.signal.addEventListener('abort', () => no(new Fermo()), { once: true }));
  stop.catch(() => undefined);
  const s = <T>(p: Promise<T>): Promise<T> => Promise.race([p, stop]), nap = (ms: number) => s(wait(ms));
  const kill: (() => void)[] = [], skip = button('スキップ', { class: 'chip nar-skip', icon: 'skip', id: 'fine-skip', onTap: () => off.abort() });
  const showSkip = window.setTimeout(() => app.ui.append(skip), 3000);
  const dog = (id: string): Dog => stage.actor(id)!;
  /** 下のほうに出る語り。盤の前にすわったまま読む */
  const tell = async (t: string, ms = 2600): Promise<void> => {
    const el = h('div', { class: 'milano-nar', role: 'status' }, h('p', null, phrase(t)));
    app.ui.append(el);
    kill.push(() => el.remove());
    await nap(ms);
    await s(leave(el, 300));
  };
  const say = (l: Line[]) => s(app.converse(l));
  const put = (d: Dog, x: number, z: number, yaw: number, y = 0): void => {
    d.stopShot();
    d.place(x, z, yaw, y);
    d.setPose('idle', 0);
    d.mood = 'grin';
    d.lookAt = d.gaze = null;
    d.setVisible(true);
  };
  n.staged = true;
  j.trip.outcome = null;

  const chiesa = async (): Promise<void> => {
    if (!seated) {
      await s(app.veil(true, 350, true));
      j.scene();
      await s(stage.travel('navata'));
      await s(Promise.all([stage.bring('andrea'), n.quadro()]));
      n.trono(dog('andrea'));
      dog('andrea').setVisible(true);
      frank.place(TAV.x, TAV.z + 1.06, Math.PI, 0.295);
      frank.setPose('sit_idle', 0);
      frank.setVisible(true);
      rig.to((tall) => (tall ? shot(NX + 1.15, 1.6, TAV.z + 2.9, NX - 0.05, 1.0, TAV.z - 0.4, 60) : shot(NX + 1.1, 1.5, TAV.z + 2.73, NX - 0.4, 0.84, TAV.z - 0.25, 44)), 0);
      await s(app.settle(700));
      await s(app.veil(false, 500, true));
    }
    n.candles = 12;
    app.audio.bgm(null, 0.5);
    // 静けさ。外の、最後のひと蹴り
    await nap(1300);
    await tell('とびらの外が、\nしんと、しずまりかえる。', 2500);
    await tell('さいごの球をまかされたのは、\nいちばん目立たない ひとり。', 3300);
    for (let i = 0; i < 4; i++) app.audio.sfx('step_stone', { gain: 0.28, delay: 0.3 + i * 0.62 });
    await tell('ゆっくり歩いて、\n球を置いた。', 2900);
    await say([{ who: 'frank', face: 'thinking', text: '……ポーンみたいだ。' }]);
    await nap(1500);
    app.audio.sfx('kick_perfect', { gain: 0.45, rate: 0.85 });
    await nap(460);
    app.audio.sfx('milano_net', { gain: 0.8 });
    await nap(620);
    app.audio.sfx('milano_roar', { gain: 1 });
    app.vibrate([40, 40, 80, 40, 160]);
    rig.shake(0.05);
    void n.volto('frank', '', 1500);
    n.fire = 1;
    n.scoppio('#ffd04a', 1);
    await nap(1500);
    // 絵も、色ガラスも、花火の色に染まる。あいた席の前で、フランクがとびはねる
    await s(app.veil(true, 260));
    if (app.mode?.name === 'match') j.scene();
    const a = dog('andrea');
    put(frank, TAV.x + 0.2, TAV.z + 2.3, -0.05);
    n.trono(a), a.setVisible(true), (a.mood = 'smile');
    rig.to(QUADRO, 0);
    await s(app.veil(false, 300));
    app.audio.sfx('milano_bells', { gain: 0.8 });
    rig.to((tall) => (tall ? shot(NX, 1.5, -119.9, NX, 2.35, -130, 62) : shot(NX, 1.5, -120.4, NX, 2.0, -130, 46)), calm ? 0.01 : 4.6);
    for (const c of ['#ff5a3c', '#5aa8ff', '#ffd04a', '#6fe08a']) {
      n.scoppio(c);
      frank.play('cheer');
      await nap(1200);
    }
    n.fire = 0.45;
    // まっしろな札
    put(frank, TAV.x, TAV.z + 1.06, Math.PI, 0.295), frank.setPose('sit_idle', 0);
    frank.setVisible(false);
    rig.to(VISO, 1.4);
    const seal = card('　');
    seal.classList.add('bianca');
    kill.push(() => seal.remove());
    await say([
      { who: 'frank', face: 'thinking', text: '札だ。封を、\n開けるよ……。' },
      { who: 'frank', face: 'in-check', text: '……まっしろだ。\nなにも、書いてない。', act: () => (app.ui.append(seal), app.audio.sfx('paper')) },
      { who: 'andrea', face: 'thinking', text: '……ここだけは、\n書けなかった。' },
      { who: 'andrea', face: 'thinking', text: '限りはある。でも、\n終わりまで読んだものは、\nまだ、だれもいない。', act: () => void leave(seal, 250) },
      { who: 'andrea', face: 'check', text: '……わたしもだ。' },
      { who: 'andrea', face: 'thinking', text: '限りがあるから、\n一局は、終わる。' },
      { who: 'andrea', face: 'smile', text: '……終わるから、\nまた、はじめられる。' },
      { who: 'andrea', face: 'win', text: 'いい一局だった。きみに\nチェスを教えたのは、だれ？' },
    ]);
    frank.setVisible(true);
    frank.mood = 'grin';
    rig.to((tall) => shot(NX + 0.15, 1.05, TAV.z - 0.75, NX, 0.92, TAV.z + 1.06, tall ? 40 : 30), 0);
    frank.lookAt = rig.cam.position;
    await nap(2300);
  };

  /** 花火の広場。だれもいない石だたみを、フランクがひとりで走る */
  const festa = async (): Promise<void> => {
    const fx = new Sparks(720), carta = new Coriandoli(FESTA.x, FESTA.z, (x, z) => stage.world.ground(x, z), calm, COLORI);
    stage.land.add(fx.points, carta.mesh);
    const lampo = h('div', { class: 'milano-lampo', 'aria-hidden': 'true' });
    app.ui.prepend(lampo);
    kill.push(() => lampo.remove());
    let quick = 0, party = 0.35, alto = true, no = 0, runner: Walker | null = null;
    kill.push(() => (runner?.halt(), carta.dispose(), fx.dispose()));
    const _p = new THREE.Vector3(), qua = new THREE.Vector3();
    j.scene((dt) => {
      runner?.update(dt, 0, 0);
      if (no) {
        // 首をふりながら走る。信じられない、というように
        const a = frank.yaw + Math.sin((no += dt) * 11) * 1.3;
        qua.copy(frank.root.position).add(_p.set(Math.sin(a) * 2, 0.55, Math.cos(a) * 2));
      }
      quick -= dt;
      if (quick < 0) {
        quick = 0.8 - party * 0.45;
        const c = COLORI[(Math.random() * 5) | 0], sky = alto && Math.random() < 0.7, far = rig.cam.position.z - FESTA.z > 11;
        if (sky || far) _p.set(FESTA.x + (Math.random() - 0.5) * 15, 14 + Math.random() * 7, FESTA.z - 1);
        else _p.set(FESTA.x + (Math.random() - 0.5) * 7.5, 5.2 + Math.random() * 3.6, FESTA.z - 0.6);
        const big = sky || far ? 2.1 : 1;
        for (const [n, v] of [[34, 1], [18, 0.55]] as const) fx.burst(_p, n, [c, c, '#fff6d8'], { speed: 3.6 * big * v, up: 0.3, life: 1.35, size: 0.34 * big, gravity: 1.5 * big });
        app.audio.sfx('milano_boom', { gain: 0.25 + Math.random() * 0.3, rate: 0.85 + Math.random() * 0.3 });
        lampo.style.setProperty('--c', c);
        lampo.style.transition = 'none';
        lampo.style.opacity = calm ? '0.12' : '0.34';
        void lampo.offsetWidth;
        lampo.style.transition = '';
        lampo.style.opacity = '0';
      }
      carta.update(dt);
      fx.update(dt, app.gfx.scale * (app.gfx.height / 844) * 900);
    }, () => undefined);
    /** 正面のてっぺんと、その上の夜空まで */
    const LARGO: ShotFn = (tall) => (tall ? shot(FESTA.x, 1.5, FESTA.z + 15.5, FESTA.x, 8.4, FESTA.z, 66) : shot(FESTA.x, 1.5, FESTA.z + 15.5, FESTA.x, 7.0, FESTA.z, 58));
    /** 走るフランクを、低い所から追う。会話の札より上に、体がぜんぶ入るように */
    const CORSA: ShotFn = (tall) => {
      const { x, z } = frank.root.position, y = stage.world.ground(x, z) - stage.level;
      return tall ? shot(x * 0.8 + FESTA.x * 0.2, y + 0.85, z + 3.4, x, y + 0.52, z, 52) : shot(x * 0.8 + FESTA.x * 0.2, y + 0.8, z + 3.6, x, y + 0.42, z, 42);
    };
    /** 広場を、右へ左へ走りつづける */
    let lato = 1;
    const corri = (): void => void runner?.goTo(FESTA.x + lato * 4.4, FESTA.z + 3.8, { onArrive: () => ((lato = -lato), corri()) });
    put(frank, FESTA.x - 4.4, FESTA.z + 3.0, 1.4);
    rig.to(LARGO, 0);
    await s(app.settle(900));
    // とびらの絵が開いてから
    void (async () => {
      await wait(700);
      runner = new Walker(frank, stage.world.colliders, stage.nav);
      runner.dash = 1.4;
      corri();
    })();
    ready();
    app.audio.sfx('milano_roar', { gain: 1 });
    app.audio.sfx('milano_bells', { gain: 0.6, delay: 0.8 });
    app.audio.ambience('crowd_loop_big', 0.5);
    kill.push(() => app.audio.ambience('crowd_loop_big', 0));
    await nap(2600);
    alto = false;
    rig.to(CORSA, calm ? 0 : 1);
    carta.fire();
    await nap(700);
    no = 0.001, (frank.lookAt = qua);
    await say([{ who: 'frank', face: 'win', text: 'うそだ、うそだ、\nうそだ！' }]);
    runner!.goTo(FESTA.x, FESTA.z + 4.2);
    for (let i = 0; i < 24 && Math.abs(frank.root.position.x - FESTA.x) > 0.4; i++) await nap(100);
    no = 0, (frank.lookAt = null);
    runner!.halt(), (runner = null);
    // とびはねるフランクから、大聖堂と花火まで引く
    party = 1, (alto = true);
    app.audio.sfx('milano_roar', { gain: 1 });
    app.audio.sfx('milano_bells', { gain: 0.8 });
    app.vibrate([60, 40, 120]);
    put(frank, frank.root.position.x, frank.root.position.z, 0);
    for (let k = 0; k < 5; k++) {
      frank.play('cheer');
      if (k === 1) rig.to(LARGO, calm ? 0 : 3.4);
      await nap(1400);
    }
    await s(app.veil(true, 900, true));
  };

  const alba = async (): Promise<void> => {
    app.audio.ambience('crowd_loop_big', 0);
    n.fire = 0;
    // 人のいなくなった広場で、だれかのラジオが、夏をはじめから話している。1つも聞いていなければ、出さない
    const told = (async () => {
      await app.narrate(['祭りの、あと。'], { skip: false });
      const all = voci(app.save.data.trips);
      if (!all.some(Boolean)) return;
      const text = h('p'), el = h('div', { class: 'milano-onde', role: 'status' }, h('img', { src: faceUrl('radio', 'smile'), alt: '' }), text);
      app.ui.append(el);
      kill.push(() => el.remove());
      app.audio.sfx('radio_murmur', { gain: 0.5 });
      await nap(700);
      for (const v of all) {
        text.replaceChildren(phrase(v ? v[0] : 'ザー……'));
        text.classList.toggle('off', !v);
        if (v) app.blip('radio');
        if (v?.[1]) app.audio.sfx(`radio_${v[1]}`, { gain: 0.4 });
        await nap(v ? 2500 : 700);
      }
      text.replaceChildren();
      await nap(500);
      await s(leave(el, 400));
    })();
    told.catch(() => undefined);
    j.scene();
    n.stars = 3;
    await s(Promise.all([stage.travel('alba'), told]));
    const a = dog('andrea'), z = -257.4, film = h('div', { class: `milano-alba${calm ? ' calm' : ''}`, 'aria-hidden': 'true' });
    app.ui.prepend(film);
    n.stars = 0; // 星は、暗い空の幕の上に描く
    const stella = (k: number, neu = false): void => {
      const v = new THREE.Vector3(80 + (k - 1.5) * 1.15, 11.3 - Math.abs(k - 1.5) * 0.3, z - 5.2).project(rig.cam);
      film.append(h('i', { class: neu ? 'new' : '', style: { left: `${(v.x + 1) * 50}%`, top: `${(1 - v.y) * 50}%` } }));
    };
    kill.push(() => film.remove(), () => (n.stars = 3));
    put(frank, 79.45, z, Math.PI), put(a, 80.65, z - 0.1, Math.PI);
    frank.mood = a.mood = 'smile';
    rig.to((tall) => (tall ? shot(80, 1.2, z + 7.4, 80, 4.9, z - 4, 60) : shot(80, 1.0, z + 7.4, 80, 4.6, z - 4, 54)), 0);
    await s(app.settle(900));
    rig.cam.updateMatrixWorld();
    [0, 1, 2].forEach((k) => stella(k));
    app.audio.ambience('amb_wind', 0.3);
    kill.push(() => app.audio.ambience('amb_wind', 0));
    await s(app.veil(false, 1600, true));
    await nap(1800);
    stella(3, true);
    app.audio.sfx('milano_stella', { gain: 0.8 });
    await nap(2600);
    film.classList.add('go');
    await nap(3600);
    rig.to((tall) => (tall ? shot(80, 1.15, z + 4.3, 80, 1.75, z - 4, 54) : shot(80, 1.1, z + 3.8, 80, 1.5, z - 4, 46)), 3);
    await nap(2200);
    await say([{ who: 'frank', face: 'smile', text: '……空が、青い。' }]);
    await nap(1500);
    a.lookAt = frank, frank.lookAt = a;
    await Promise.race([Promise.all([app.face(frank, a), app.face(a, frank)]), stop]);
    await say([{ who: 'andrea', face: 'smile', text: '……これを。\n金の、クイーンだ。' }]);
    app.jingle('paw');
    await say([{ who: 'andrea', face: 'win', text: 'また、指そう。\nフランク。' }, { who: 'frank', face: 'win', text: 'うん！' }]);
    await s(app.veil(true, 900));
  };
  let ready: () => void = () => undefined;

  try {
    if (!j.trip.flags.credits) {
      await chiesa();
      // とびらの絵の裏で、広場の用意をする
      let party!: Promise<void>;
      await passa(j, 'aperto', async () => {
        await stage.travel('duomo');
        dog('andrea').setVisible(false);
        await new Promise<void>((ok, no) => {
          ready = ok;
          party = festa();
          party.catch(no);
        });
      }, 2600);
      await party;
      await alba();
    }
  } catch (e) {
    if (!(e instanceof Fermo)) console.warn(e); // 読みこめない場面があっても、おわりまで進める
    app.talk.skip();
    await app.talk.close();
  }
  // 朝の列車
  clearTimeout(showSkip);
  const cut = new AbortController();
  skip.remove();
  await app.veil(true, 300);
  kill.forEach((f) => f());
  j.scene();
  rig.cam.layers.mask = 0; // 列車の絵のうしろの街は描かない
  const again = button('スキップ', { class: 'chip nar-skip', icon: 'skip', id: 'titoli-skip', onTap: () => cut.abort() }), late = window.setTimeout(() => app.ui.append(again), 3000);
  try {
    await titoli(j, cut.signal);
  } finally {
    clearTimeout(late);
    again.remove();
    rig.cam.layers.mask = 1;
    n.staged = false;
    n.fire = 0;
  }
  delete j.trip.flags.credits;
  await j.host.epilogue(['つぎの朝。', '列車は、ローマに着いた。', '「ただいま！」']);
}
