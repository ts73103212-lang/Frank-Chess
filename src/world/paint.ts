// 頂点の色だけで塗る、小さな生きものや置き物のための道具。絵を読まずに、1回で描ける。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, smooth } from '../core/math';

/** 上を向いた面は top、下を向いた面は low。from から to は、色が移りかわる面の向き（-1 が真下、1 が真上） */
export function paint(g: THREE.BufferGeometry, top: string, low = top, from = -0.6, to = 0.5): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, c = new Float32Array(n * 3), a = new THREE.Color(top), b = new THREE.Color(low), nm = g.getAttribute('normal');
  for (let i = 0; i < n; i++) {
    const k = smooth(from, to, nm.getY(i));
    c.set([lerp(b.r, a.r, k), lerp(b.g, a.g, k), lerp(b.b, a.b, k)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}
/** 塗った形を、ひとつにまとめる */
export const fuse = (l: readonly THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!;
