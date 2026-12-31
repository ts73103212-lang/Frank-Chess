import * as THREE from 'three';
import { GLTFLoader, type GLTF, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Dye } from '../characters/coat';
import { jsonToGlb, type GltfJson } from './gltfjson';
import { openPicture } from './pictures';
import type { Shape } from './pictures.worker';

/** 配信場所。相対パスなので、どの階層に置いても動く */
export const ASSET_BASE = './assets/';

/** .glb を配れない置き場所のための組み立て（npm run build:artifact）では、同じ中身を JSON で受け取る */
const modelBytes = async (path: string): Promise<ArrayBuffer> =>
  import.meta.env.MODE === 'artifact'
    ? jsonToGlb((await (await fetchOk(ASSET_BASE + path.replace(/\.glb$/, '.gltf.json'))).json()) as GltfJson)
    : (await fetchOk(ASSET_BASE + path)).arrayBuffer();

export interface TextureOptions {
  repeat?: boolean;
  srgb?: boolean;
  anisotropy?: number;
  mipmaps?: boolean;
  /** 画質「軽い」で縦横を半分にしてよい絵か */
  shrink?: boolean;
  /** 縮めて持ってよい絵の種類。白黒の絵（日なたの地図など）は gray で、赤の値として読む */
  shape?: Shape;
}

interface GltfPictures {
  textures: { source?: number; sampler?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
  images: { bufferView: number; mimeType: string }[];
  samplers?: { wrapS?: number }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
}
/** モデルに入っている絵も、街の絵と同じ持ち方にする。squeeze なら、色の絵を縮めて持つ。dye は、色の絵の染めかえ */
const pictures = (squeeze: boolean, half: boolean, dye?: Dye) => (parser: GLTFParser) => ({
  name: 'EXT_texture_webp', // もとからある読み方と入れ替わる名前
  loadTexture: async (i: number): Promise<THREE.Texture> => {
    const j = parser.json as GltfPictures, d = j.textures[i], im = j.images[d.extensions?.EXT_texture_webp?.source ?? d.source!];
    const color = !!j.materials?.some((m) => m.pbrMetallicRoughness?.baseColorTexture?.index === i);
    const bytes = (await parser.getDependency('bufferView', im.bufferView)) as ArrayBuffer;
    const t = await openPicture(new Blob([bytes], { type: im.mimeType }), { shape: squeeze && color ? 'solid' : undefined, mips: true, half, dye: color ? dye : undefined });
    t.flipY = false;
    t.wrapS = t.wrapT = j.samplers?.[d.sampler ?? -1]?.wrapS === 33071 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    parser.associations.set(t, { textures: i });
    return t;
  },
});

/**
 * 街ごとの資源の入れ物。dispose() で GPU の資源をまとめて返すので、
 * 次の街へ移る前の街の絵や形が残り続けることがない。
 */
export class AssetScope {
  private textures = new Map<string, Promise<THREE.Texture>>();
  private models = new Map<string, Promise<GLTF>>();
  private disposables: { dispose(): void }[] = [];
  private static gltf = [0, 1, 2, 3].map((q) => new GLTFLoader().register(pictures(!!(q & 1), q > 1)));
  bytes = 0;
  disposed = false;

  constructor(
    readonly name: string,
    private lowRes = false,
    private onItem?: (done: number, total: number) => void,
  ) {}

  private total = 0;
  private done = 0;
  private track<T>(p: Promise<T>): Promise<T> {
    this.total++;
    return p.then((v) => {
      this.done++;
      this.onItem?.(this.done, this.total);
      return v;
    });
  }

  /** 読めなかった物は忘れる。覚えたままだと、電波が戻っても二度と読めない */
  private keep<T>(map: Map<string, Promise<T>>, path: string, p: Promise<T>): Promise<T> {
    map.set(path, p);
    p.catch(() => map.get(path) === p && map.delete(path));
    return p;
  }

  texture(path: string, o: TextureOptions = {}): Promise<THREE.Texture> {
    return this.textures.get(path) ?? this.keep(this.textures, path, this.track(this.loadTexture(path, o)));
  }

  private async loadTexture(path: string, o: TextureOptions): Promise<THREE.Texture> {
    const blob = await retry(() => fetchOk(ASSET_BASE + path).then((r) => r.blob()));
    this.bytes += blob.size;
    const t = await openPicture(blob, { shape: o.shape, mips: o.mipmaps !== false, half: this.lowRes && o.shrink });
    t.flipY = false;
    t.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = o.anisotropy ?? 1;
    if (this.disposed) t.dispose();
    return t;
  }

  /** squeeze は、模様の絵を縮めて持つ（犬のように、大きな絵を持つモデル）。half は、絵の縦横を半分にする。dye は、街のねこの毛の色 */
  model(path: string, squeeze = false, half = false, dye?: Dye): Promise<GLTF> {
    const hit = this.models.get(path);
    if (hit) return hit;
    return this.keep(this.models, path, this.track(
      retry(() => modelBytes(path)).then((buf) => {
        this.bytes += buf.byteLength;
        const by = dye ? new GLTFLoader().register(pictures(squeeze, half, dye)) : AssetScope.gltf[+squeeze + (half ? 2 : 0)];
        return by.parseAsync(buf, '');
      }),
    ));
  }

  json<T>(path: string): Promise<T> {
    return this.track(retry(() => fetchOk(ASSET_BASE + path).then((r) => r.json() as Promise<T>)));
  }

  /** dispose() の対象に加える */
  own<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.textures.values()) void p.then((t) => t.dispose()).catch(() => undefined);
    for (const p of this.models.values()) void p.then((g) => disposeTree(g.scene)).catch(() => undefined);
    for (const d of this.disposables) d.dispose();
    this.textures.clear();
    this.models.clear();
    this.disposables = [];
  }
}

export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose();
  });
}

async function fetchOk(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

async function retry<T>(f: () => Promise<T>, times = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= times - 1) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** i));
    }
  }
}
