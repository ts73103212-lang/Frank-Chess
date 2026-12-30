import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { jsonToGlb, type GltfJson } from './gltfjson';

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
  /** 白黒の絵（日なたの地図など）を、1色分の場所だけで持つ。赤の値として読む */
  single?: boolean;
}

/**
 * 街ごとの資源の入れ物。dispose() で GPU の資源をまとめて返すので、
 * 次の街へ移る前の街の絵や形が残り続けることがない。
 */
export class AssetScope {
  private textures = new Map<string, Promise<THREE.Texture>>();
  private models = new Map<string, Promise<GLTF>>();
  private disposables: { dispose(): void }[] = [];
  private static gltf = new GLTFLoader();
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
    let src: ImageBitmap | HTMLImageElement;
    const shrink = this.lowRes && o.shrink;
    try {
      if (oldWebKit()) throw new Error('img で読む');
      // 展開をメインの処理から切り離し、読み込み中もカクつかせない
      const probe = shrink ? await createImageBitmap(blob) : null;
      src = await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
        ...(probe ? { resizeWidth: probe.width >> 1, resizeHeight: probe.height >> 1, resizeQuality: 'medium' as const } : {}),
      });
      probe?.close();
    } catch {
      src = await imageElement(blob);
    }
    const t = new THREE.Texture(src as unknown as HTMLImageElement);
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.generateMipmaps = o.mipmaps !== false;
    t.minFilter = o.mipmaps === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = o.anisotropy ?? 1;
    if (o.single) t.format = THREE.RedFormat;
    t.needsUpdate = true;
    if (this.disposed) t.dispose();
    return t;
  }

  model(path: string): Promise<GLTF> {
    const hit = this.models.get(path);
    if (hit) return hit;
    return this.keep(this.models, path, this.track(
      retry(() => modelBytes(path)).then((buf) => {
        this.bytes += buf.byteLength;
        return AssetScope.gltf.parseAsync(buf, '');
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
    for (const p of this.textures.values())
      void p.then((t) => {
        t.dispose();
        (t.image as Partial<ImageBitmap> | null)?.close?.();
      }).catch(() => undefined);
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

/**
 * Safari 16 以前は、createImageBitmap が「透明を色に掛けない」指定を守らず、葉のふちが黒ずむ。
 * three.js の GLTFLoader と同じく、17 より前では使わない。
 */
export function oldWebKit(ua = navigator.userAgent): boolean {
  const m = /\bOS (\d+)_\d+(?:_\d+)? like Mac OS X/.exec(ua) ?? (/^((?!chrome|android).)*safari/i.test(ua) ? /Version\/(\d+)/.exec(ua) : null);
  return !!m && Number(m[1]) < 17;
}

function imageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      resolve(im);
    };
    im.onerror = () => reject(new Error('image'));
    im.src = url;
  });
}
