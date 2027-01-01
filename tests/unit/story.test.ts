import { expect, it, vi } from 'vitest';

// 画面の無いところで、場面の進み方だけを動かす
const { El } = vi.hoisted(() => {
  class El {
    classList = { contains: () => true, add() {}, remove() {}, toggle() {} };
    style = {};
    dataset = {};
    append() {}
    prepend() {}
    remove() {}
    addEventListener() {}
    replaceChildren() {}
    querySelector = () => null;
    querySelectorAll = () => [];
    setAttribute() {}
  }
  const g = globalThis as Record<string, unknown>;
  g.document ??= { createElement: () => new El(), createElementNS: () => new El(), createTextNode: () => new El(), elementFromPoint: () => null, addEventListener() {}, documentElement: new El(), body: new El() };
  g.Node ??= El;
  g.window ??= g;
  g.innerWidth ??= 375;
  g.innerHeight ??= 667;
  g.Image ??= class {};
  g.location ??= { search: '', hash: '', href: '' };
  g.addEventListener ??= () => undefined;
  g.matchMedia ??= () => ({ matches: true, addEventListener() {} });
  return { El };
});
import { newSave, normalize } from '../../src/core/save';
import { Story } from '../../src/game/story';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/* eslint-disable @typescript-eslint/no-explicit-any */
function begin(patch: object) {
  const data = { ...newSave(), started: true, ...patch } as any, written: any[] = [], quiet = new Proxy({}, { get: () => () => undefined });
  const save = { data, save: () => void written.push(structuredClone(data)) };
  const app: any = {
    save, persist: save.save, ui: new El(), toast() {}, veil: async () => undefined, settle: async () => undefined, audio: quiet, jingle() {}, hud: quiet, props: { read() {}, dispose() {} },
    narrate: async () => undefined, converse: async () => undefined, setMode: () => (save.save(), {}), stage: { world: { bound: null, city: 'x', alive: true }, go: async () => undefined, onCity: null },
  };
  const story = new Story(app) as any;
  story.trip.greet = async () => undefined;
  return { story, app, data, written };
}
const AFTER = { city: 'roma', step: 'after', flags: { ticket: 1 } };

it('はじめての列車のとちゅうで閉じても、着いた街は「来たことのある街」に残る', async () => {
  const { story, app, written } = begin(AFTER);
  story.trip.walk = async () => (app.stage.onCity.leave(), wait(30)); // 街を替える瞬間に、記録が書かれる
  const on = story.ride('bari');
  await wait(15);
  expect([written.at(-1).city, written.at(-1).visited]).toEqual(['bari', ['roma', 'bari']]);
  await on;
});

it('その穴のあった記録も、読むときに直す', () => {
  const d = { ...newSave(), city: 'bari', trips: { napoli: { done: {}, flags: {}, place: null, outcome: null } } };
  expect(normalize(JSON.parse(JSON.stringify(d)))!.visited).toEqual(['roma', 'bari', 'napoli']);
});

it('駅で、つづけて2度押しても、乗る列車は1本', async () => {
  const { story, data } = begin(AFTER), went: string[] = [];
  story.trip.walk = async () => void went.push(data.city);
  await Promise.all([story.station(), story.station()]);
  expect([went, data.city]).toEqual([['bari'], 'bari']);
});
