import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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

const BONES = ['head', 'neck', 'jaw', 'ear1_L', 'ear2_L', 'ear1_R', 'ear2_R', 'foot_L', 'foot_R', 'tail1', 'tail2', 'tail3', 'pendant'];
const LOOPS = ['walk', 'run', 'idle', 'talk', 'think', 'wave', 'sad', 'ready', 'sit_idle', 'sit_think', 'sit_happy', 'sit_sad', 'sit_bold'];
const SHOTS = ['cheer', 'surprise', 'kick_R', 'kick_L', 'miss', 'special', 'sit_move', 'sit_surprise'];

describe.each(['frank', 'daniele'])('犬のモデル: %s', (id) => {
  const g = open(id), root = g.nodes[g.scenes[0].nodes[0]];

  it('骨と動きがそろっている', () => {
    const bones = g.skins![0].joints.map((i) => g.nodes[i].name), clips = g.animations!.map((a) => a.name);
    expect(BONES.filter((b) => !bones.includes(b)), '足りない骨').toEqual([]);
    expect([...LOOPS, ...SHOTS].filter((c) => !clips.includes(c)), '足りない動き').toEqual([]);
  });

  it('身長・歩幅・ボールに触れる時刻が書いてある', () => {
    const x = root.extras as { height: number; gait: Record<'walk' | 'run', { speed: number; cycle: number; duty: number }>; contact: Record<string, number> };
    expect(x.height).toBeGreaterThan(0.5);
    for (const k of ['walk', 'run'] as const) {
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
