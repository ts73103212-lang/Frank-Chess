/** 名前つきの出来事を配る、小さな放送局 */
export class Emitter<T extends Record<string, unknown>> {
  private map = new Map<keyof T, Set<(v: never) => void>>();
  on<K extends keyof T>(k: K, f: (v: T[K]) => void): () => void {
    let s = this.map.get(k);
    if (!s) this.map.set(k, (s = new Set()));
    s.add(f as (v: never) => void);
    return () => s.delete(f as (v: never) => void);
  }
  emit<K extends keyof T>(k: K, v: T[K]): void {
    for (const f of [...(this.map.get(k) ?? [])]) (f as (v: T[K]) => void)(v);
  }
}
