// 3Dモデルの、2つの入れ物のあいだの変換。
//   .glb        … ふだんの形。小さい
//   .gltf.json  … データを JSON に埋め込んだ、標準の glTF 2.0。.glb を配れない置き場所で使う

export interface GltfJson {
  buffers?: { byteLength: number; uri?: string }[];
  [key: string]: unknown;
}

const GLB = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const PREFIX = 'data:application/octet-stream;base64,';

export function glbToJson(glb: Uint8Array): GltfJson {
  const v = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (v.getUint32(0, true) !== GLB) throw new Error('GLB ではありません');
  const n = v.getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as GltfJson;
  const bin = glb.subarray(28 + n, 28 + n + v.getUint32(20 + n, true));
  let s = '';
  for (let i = 0; i < bin.length; i += 0x8000) s += String.fromCharCode(...bin.subarray(i, i + 0x8000));
  g.buffers![0].uri = PREFIX + btoa(s);
  return g;
}

/** GLTFLoader に data: の番地を読みに行かせると、通信の制限で止まる置き場所がある。先に .glb の形へ戻して渡す */
export function jsonToGlb(g: GltfJson): ArrayBuffer {
  const b = g.buffers?.[0];
  if (!b?.uri?.startsWith(PREFIX)) throw new Error('データが埋め込まれていない glTF です');
  const raw = atob(b.uri.slice(PREFIX.length)), size = (raw.length + 3) & ~3;
  const { uri: _, ...plain } = b;
  const json = new TextEncoder().encode(JSON.stringify({ ...g, buffers: [plain] })), n = (json.length + 3) & ~3;
  const out = new ArrayBuffer(28 + n + size), v = new DataView(out), bytes = new Uint8Array(out);
  [GLB, 2, out.byteLength, n, JSON_CHUNK].forEach((x, i) => v.setUint32(i * 4, x, true));
  bytes.fill(0x20, 20, 20 + n); // 決まりで、JSON の余りは空白で埋める
  bytes.set(json, 20);
  v.setUint32(20 + n, size, true);
  v.setUint32(24 + n, BIN_CHUNK, true);
  for (let i = 0, at = 28 + n; i < raw.length; i++) bytes[at + i] = raw.charCodeAt(i);
  return out;
}
