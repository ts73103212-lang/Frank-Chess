import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOGS } from './kennel';

/**
 * 3Dモデルの約束。仮モデルを本番のモデルへ差し替えたとき、足りない骨や動きをここで知らせる。
 * 約束の説明は docs/ASSETS.md
 */
interface Gltf {
  scenes: { nodes: number[] }[];
  nodes: { name?: string; mesh?: number; scale?: number[]; extras?: Record<string, unknown> }[];
  meshes: { primitives: { indices: number; material?: number; attributes: Record<string, number> }[] }[];
  materials: { name: string }[];
  accessors: { count: number }[];
  animations?: { name: string }[];
  skins?: { joints: number[] }[];
}
function open(name: string): Gltf {
  const b = readFileSync(new URL(`../../public/assets/models/${name}.glb`, import.meta.url));
  expect(b.toString('latin1', 0, 4), 'GLB 形式').toBe('glTF');
  const n = b.readUInt32LE(12);
  return JSON.parse(b.toString('utf8', 20, 20 + n)) as Gltf;
}
const triangles = (g: Gltf): number => g.nodes.filter((n) => n.mesh !== undefined).reduce((s, n) => s + g.meshes[n.mesh!].primitives.reduce((t, p) => t + g.accessors[p.indices].count / 3, 0), 0);

const BONES = ['head', 'neck', 'jaw', 'ear1_L', 'ear2_L', 'ear1_R', 'ear2_R', 'foot_L', 'foot_R', 'tail1', 'pendant'];
const LOOPS = ['idle', 'talk', 'think', 'wave', 'sad', 'ready', 'sit_idle', 'sit_think', 'sit_happy', 'sit_sad', 'sit_bold'];
const SHOTS = ['cheer', 'surprise', 'kick_R', 'kick_L', 'miss', 'special', 'sit_move', 'sit_surprise'];
/** 仮モデル(v1)は、歩く・走る動きと、振るしっぽの骨も持つ */
const V1 = { bones: ['tail2', 'tail3'], clips: ['walk', 'run'] };
/** 本番の造形(v2)は、手足・まぶた・まゆ・口角の骨を持ち、歩く動きは実行時に作る */
const pair = (...n: string[]): string[] => n.flatMap((x) => [`${x}_L`, `${x}_R`]);
const V2 = ['root', 'hips', 'spine', 'belly', 'chest', 'tongue', 'tongue2', 'teethU', 'teethD', ...pair('arm1', 'arm2', 'hand', 'leg1', 'leg2', 'lidU', 'lidD', 'brow', 'lip', 'lipj')];
type Joint = { p: number[]; q: number[] };
interface Look { v?: number; height: number; fur: { max: number; per: number; tuft: number }; eye: { r: number; open: number; low: number }; brow: number[]; quad: { body: Record<string, Joint>; hind: Joint; fore: Joint; pendant: number[]; nose: [number, number] } }

describe.each(DOGS)('犬のモデル: %s', (id) => {
  const g = open(id), root = g.nodes[g.scenes[0].nodes[0]], v2 = (root.extras as { v?: number }).v === 2;

  it('骨と動きがそろっている', () => {
    const bones = g.skins![0].joints.map((i) => g.nodes[i].name), clips = g.animations!.map((a) => a.name);
    expect(BONES.filter((b) => !bones.includes(b)), '足りない骨').toEqual([]);
    expect([...LOOPS, ...SHOTS].filter((c) => !clips.includes(c)), '足りない動き').toEqual([]);
    expect((v2 ? V2 : V1.bones).filter((b) => !bones.includes(b)), 'この版に要る骨').toEqual([]);
    if (!v2) expect(V1.clips.filter((c) => !clips.includes(c)), 'この版に要る動き').toEqual([]);
  });

  it.runIf(v2)('毛の情報と、4本足の姿勢が書いてある', () => {
    const x = root.extras as unknown as Look, fur = g.meshes[g.nodes.find((n) => n.name === 'body')!.mesh!].primitives[0].attributes;
    expect(Object.keys(fur), '毛の流れと長さ').toContain('_FUR');
    expect(x.fur.max).toBeGreaterThan(0.01);
    expect(x.fur.per * x.fur.tuft).toBeGreaterThan(0);
    expect(x.eye.r).toBeGreaterThan(0.01);
    // 目の開く形: 上のふちと下のふち
    expect(x.eye.open).toBeGreaterThan(x.eye.low);
    expect(x.brow).toHaveLength(2);
    expect(Object.keys(x.quad.body).sort()).toEqual(['belly', 'chest', 'head', 'hips', 'neck', 'spine']);
    // 前足は後ろ足より前に、どちらも床の近くにつく。頭は立ち姿より低い
    expect(x.quad.fore.p[2] - x.quad.hind.p[2], '前足と後ろ足のあいだ(m)').toBeGreaterThan(0.25 * x.height);
    for (const j of [x.quad.fore, x.quad.hind]) expect(j.p[1]).toBeLessThan(0.1 * x.height);
    expect(x.quad.nose[1], '鼻先は前足より前').toBeGreaterThan(x.quad.fore.p[2]);
    for (const j of Object.values(x.quad.body)) expect(Math.hypot(...j.q), '向きの長さ').toBeCloseTo(1, 3);
  });

  it('身長・歩幅・ボールに触れる時刻が書いてある', () => {
    const x = root.extras as { height: number; gait: Record<'walk' | 'run', { speed: number; cycle: number; duty: number }>; contact: Record<string, number> };
    expect(x.height).toBeGreaterThan(0.5);
    for (const k of v2 ? [] : (['walk', 'run'] as const)) {
      expect(x.gait[k].cycle, `${k}: 1周で進む距離(m)`).toBeGreaterThan(0.2);
      expect(x.gait[k].duty, `${k}: 足が接地している割合`).toBeGreaterThan(0.1);
      expect(x.gait[k].duty).toBeLessThan(0.7);
    }
    expect(x.gait.run.speed).toBeGreaterThan(x.gait.walk.speed);
    for (const k of ['kick_R', 'kick_L', 'special', 'sit_move']) expect(x.contact[k], `${k}: 触れる時刻(秒)`).toBeGreaterThan(0);
  });

  it('目が左右に分かれ、材質の名前で描き方を選べる', () => {
    expect(g.materials.map((m) => m.name)).toEqual(expect.arrayContaining(['fur', 'eye']));
    const names = g.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
    expect(names).toEqual(expect.arrayContaining(['eye_L', 'eye_R']));
  });

  it('左右反転で作っていない', () => {
    for (const n of g.nodes) for (const s of n.scale ?? []) expect(s, `${n.name} の拡大率`).toBeGreaterThan(0);
  });

  it('スマートフォンで動かせる重さに収まっている', () => {
    expect(triangles(g), '三角形の数').toBeLessThan(20_000);
    expect(statSync(new URL(`../../public/assets/models/${id}.glb`, import.meta.url)).size).toBeLessThan(1_600_000);
  });
});

it('駒のモデル: 6種類が名前でそろっている', () => {
  const g = open('pieces'), names = g.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
  expect(names).toEqual(expect.arrayContaining(['k', 'q', 'r', 'b', 'n', 'p']));
  expect(triangles(g)).toBeLessThan(12_000);
});
