// 名前だけの台帳。街のファイル(src/cities/<街>/index.ts)が、読みこまれたときに自分の分を書き足す。
// 保存の読み直しが、知らない街や相手の記録を見分けるのに使う。
export const KNOWN = {
  foes: new Set<string>(['daniele', 'tito', 'adriano']),
  cities: new Set<string>(['roma']),
};
