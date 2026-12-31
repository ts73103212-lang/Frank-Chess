// 旅の8都市。1段=1都市で、白いポーンが盤の奥まで歩いていく。

export interface City {
  no: number;
  id: string;
  name: string;
  latin: string;
  friend: string;
  /** 影絵の名前。まだ会っていない相手は影だけを見せる */
  shade: string;
  lon: number;
  lat: number;
  /**
   * 用意に少しかかるときの、幕の上のひとこと（src/ui/trail.ts）。ふりと落ちの3組。来るたびに、つぎの組から始まる。
   * 1つは18字まで。街の話は、出典のあること（docs/cities/<街>.md）だけを下じきにする
   */
  wait: readonly [Quip, Quip, Quip];
}
/** ふりと、落ち */
export type Quip = readonly [string, string];
export const CITIES: City[] = [
  { no: 1, id: 'roma', name: 'ローマ', latin: 'Roma', friend: 'ダニエレ', shade: 'daniele', lon: 12.5, lat: 41.9, wait: [['石だたみを、みがいています…', 'みがきすぎて、つるんと すべりました。'], ['大きい足あとは、兄ちゃんの。', 'ぼくの三歩で、やっと一歩。'], ['ねこを、日なたに ならべています…', 'ならべても、すぐ どこかへ行きます。']] },
  { no: 2, id: 'bari', name: 'バーリ', latin: 'Bari', friend: 'ルカ', shade: 'luca', lon: 16.87, lat: 41.12, wait: [['波を、よせたり返したりしています…', 'ときどき、ボールも 返ってきます。'], ['パスタを、指で はじいています…', 'ぜんぶ、小さな耳に なりました。'], ['だれかが、もう ボールを けっています…', 'まだ、幕は あいてませんよー！']] },
  { no: 3, id: 'napoli', name: 'ナポリ', latin: 'Napoli', friend: 'ファビオ', shade: 'fabio', lon: 14.27, lat: 40.85, wait: [['せんたく物を、ほしています…', 'フランク、くつしたを 返してください。'], ['火山が、ねているので……', 'しーっ。つまさきで、そーっと。'], ['ピザは、九十秒で 焼けるそうです。', 'この幕は、もっと早く あきます。']] },
  { no: 4, id: 'firenze', name: 'フィレンツェ', latin: 'Firenze', friend: 'アーレ', shade: 'ale', lon: 11.25, lat: 43.77, wait: [['絵の具を、といています…', 'しっぽの先が、青くなりました。'], ['子ぶたの鼻を、みがいています…', 'みんなが なでるので、もう ぴかぴか。'], ['二歩で、兄ちゃんの 一歩。', 'ちょっとだけ、近づいたかな？']] },
  { no: 5, id: 'bologna', name: 'ボローニャ', latin: 'Bologna', friend: 'マルコ', shade: 'marco', lon: 11.34, lat: 44.49, wait: [['柱を、かぞえています…', '……あれ、どこまで かぞえたっけ。'], ['かたむいた塔を、ささえています…', 'まっすぐにしたら、しかられました。'], ['ソースを、ことこと にています…', 'においだけで、おなかが なりました。']] },
  { no: 6, id: 'venezia', name: 'ヴェネツィア', latin: 'Venezia', friend: 'リーノ', shade: 'rino', lon: 12.33, lat: 45.44, wait: [['運河に、水を入れています…', '……海と、つながっていました。'], ['本を、舟に つんでいます…', 'ねこも、いっしょに つみました。'], ['道しるべを、立てています…', 'ぜんぶ、ちがう方を さしています。']] },
  { no: 7, id: 'torino', name: 'トリノ', latin: 'Torino', friend: 'ジャンルイジ', shade: 'gianluigi', lon: 7.69, lat: 45.07, wait: [['チョコレートを、とかしています…', '味見が、なかなか おわりません。'], ['水のみ場の牛を、かぞえています…', '八百こえて、ねむくなりました。'], ['山に、雪を かけています…', 'こなざとうじゃ ありませんよ。']] },
  { no: 8, id: 'milano', name: 'ミラノ', latin: 'Milano', friend: 'アンドレア', shade: 'andrea', lon: 9.19, lat: 45.46, wait: [['街のあかりを、ともしています…', 'てっぺんの一つに、手が とどきません。'], ['お米を、金色に そめています…', 'お皿まで、金色に なりました。'], ['あれ？ ぼくの足あとが……。', '兄ちゃんのと、ぴったり！']] },
];
const MAIN: [number, number][] = [
  [7.5, 43.8], [8.0, 43.9], [8.5, 44.3], [8.95, 44.4], [9.8, 44.05], [10.25, 43.87], [10.3, 43.5], [10.5, 42.95], [11.05, 42.55], [11.8, 42.1], [12.25, 41.72], [12.65, 41.45], [13.05, 41.24], [13.6, 41.22], [14.1, 40.8], [14.45, 40.62],
  [14.8, 40.62], [15.2, 40.05], [15.75, 39.95], [16.0, 39.35], [16.1, 38.8], [15.85, 38.62], [15.65, 38.05], [16.1, 37.93], [16.55, 38.4], [16.65, 38.82], [17.15, 39.0], [17.0, 39.5], [16.55, 39.7], [16.75, 40.3], [17.2, 40.45], [17.95, 40.08], [18.35, 39.8], [18.5, 40.15],
  [18.0, 40.65], [16.9, 41.13], [16.05, 41.4], [15.95, 41.65], [16.18, 41.85], [15.4, 41.93], [14.75, 42.1], [14.2, 42.5], [13.9, 42.95], [13.55, 43.6], [12.6, 44.05], [12.28, 44.45], [12.5, 44.95], [12.3, 45.3], [13.05, 45.62], [13.75, 45.6],
  [13.5, 46.1], [13.65, 46.5], [12.4, 46.72], [12.1, 47.05], [11.15, 46.95], [10.45, 46.85], [10.05, 46.45], [9.3, 46.45], [9.0, 45.9], [8.45, 46.4], [7.85, 45.95], [7.0, 45.88], [6.75, 45.15], [7.0, 44.7], [6.9, 44.3], [7.55, 44.12],
];
const SICILY: [number, number][] = [[15.6, 38.25], [15.1, 38.13], [14.0, 38.03], [13.35, 38.17], [12.5, 38.0], [12.5, 37.65], [13.55, 37.25], [14.3, 37.03], [15.1, 36.68], [15.28, 37.1], [15.1, 37.5]];
const SARDINIA: [number, number][] = [[9.2, 41.25], [9.62, 40.9], [9.75, 40.4], [9.68, 39.85], [9.5, 39.12], [9.05, 39.2], [8.65, 38.9], [8.42, 39.15], [8.45, 39.9], [8.28, 40.5], [8.25, 40.93], [8.75, 40.93]];

export const mapXY = (lon: number, lat: number): [number, number] => [(lon - 6.1) * 27.2 + 10, (47.4 - lat) * 36.4 + 8];

/** 点をなめらかにつなぎ、手描きらしく少しだけ揺らす */
function blob(pts: [number, number][], wob: number, seed: number): string {
  let s = seed;
  const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646 - 0.5;
  const p = pts.map(([a, b]) => {
    const [x, y] = mapXY(a, b);
    return [x + R() * wob, y + R() * wob];
  });
  const n = p.length;
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], e = p[(i + 2) % n], k = 0.17;
    d += `C${(b[0] + (c[0] - a[0]) * k).toFixed(1)} ${(b[1] + (c[1] - a[1]) * k).toFixed(1)} ${(c[0] - (e[0] - b[0]) * k).toFixed(1)} ${(c[1] - (e[1] - b[1]) * k).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return d + 'Z';
}
const PAW = '<g fill="#d33d2c"><ellipse cx="0" cy="3.200" rx="5" ry="4.200"/><ellipse cx="-6.600" cy="-1.800" rx="2" ry="2.700"/><ellipse cx="-2.400" cy="-5.800" rx="2.100" ry="2.900"/><ellipse cx="2.400" cy="-5.800" rx="2.100" ry="2.900"/><ellipse cx="6.600" cy="-1.800" rx="2" ry="2.700"/></g>';

/** 手描き風のイタリア地図。いまいる街に肉球、次の街まで点線の線路 */
export function mapSvg(here: string, visited: string[]): string {
  const land = [MAIN, SICILY, SARDINIA];
  const wash = land.map((l, i) => `<path d="${blob(l, 0, 5 + i)}" fill="#f7e3b0"/><path d="${blob(l, 2.4, 11 + i)}" fill="#e9c98a" opacity=".45"/><path d="${blob(l, 1.6, 23 + i)}" fill="none" stroke="#8a6a3c" stroke-width="1.600" stroke-linejoin="round"/><path d="${blob(l, 2.6, 37 + i)}" fill="none" stroke="#8a6a3c" stroke-width=".7" opacity=".6"/>`).join('');
  const hills = ([[10.9, 44.05], [12.0, 43.35], [13.4, 42.45], [14.4, 41.6], [15.8, 40.7], [16.4, 39.3], [14.2, 37.7], [9.1, 40.1]] as [number, number][])
    .map(([a, b]) => {
      const [x, y] = mapXY(a, b);
      return `<path d="M${x - 9} ${y + 4}q5-11 10-1q4-7 8 1" fill="none" stroke="#7d9a4e" stroke-width="1.700" stroke-linecap="round"/>`;
    })
    .join('');
  const alps = ([[7.6, 45.75], [8.7, 46.0], [10.1, 46.05], [11.4, 46.45], [12.7, 46.4]] as [number, number][])
    .map(([a, b]) => {
      const [x, y] = mapXY(a, b);
      return `<path d="M${x - 9} ${y + 6}l8-13 8 13z" fill="#fff" stroke="#8a8fa6" stroke-width="1.400" stroke-linejoin="round"/>`;
    })
    .join('');
  const waves = ([[7.2, 42.2], [10.6, 40.6], [12.2, 39.3], [15.6, 43.2], [17.6, 42.3], [17.9, 38.4], [10.9, 38.0], [14.9, 44.6]] as [number, number][])
    .map(([a, b]) => {
      const [x, y] = mapXY(a, b);
      return `<path d="M${x} ${y}q4-4 8 0t8 0" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round" opacity=".85"/>`;
    })
    .join('');
  const at = new Map(CITIES.map((c) => [c.id, mapXY(c.lon, c.lat)]));
  let rail = '';
  for (let i = 1; i < CITIES.length; i++) {
    const a = at.get(CITIES[i - 1].id)!, b = at.get(CITIES[i].id)!, on = visited.includes(CITIES[i].id);
    const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.14, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.14;
    rail += `<path d="M${a[0]} ${a[1]}Q${mx} ${my} ${b[0]} ${b[1]}" fill="none" stroke="${on || i === 1 ? '#d33d2c' : '#8a6a3c'}" stroke-width="${on || i === 1 ? 2.2 : 1.4}" stroke-dasharray="1 5" stroke-linecap="round" opacity="${i === 1 ? 1 : 0.55}"/>`;
  }
  const left = new Set(['torino', 'milano', 'firenze', 'napoli']);
  const cities = CITIES.map((c) => {
    const [x, y] = at.get(c.id)!, seen = visited.includes(c.id), l = left.has(c.id), now = c.id === here;
    const dx = now ? 15 : 8, lx = l ? x - dx : x + dx;
    return `<g>${now ? `<circle cx="${x}" cy="${y}" r="13" fill="#fffaf0" stroke="#d33d2c" stroke-width="2"/><g transform="translate(${x} ${y + 0.5}) rotate(-14)">${PAW}</g>` : `<circle cx="${x}" cy="${y}" r="4.500" fill="${seen ? '#d33d2c' : '#fffaf0'}" stroke="#6b4a24" stroke-width="1.600"/>`}<text x="${lx}" y="${y + 4.5}" text-anchor="${l ? 'end' : 'start'}" font-size="${now ? 15 : 12.5}" font-weight="900" fill="#4a3418" stroke="#fffaf0" stroke-width="3" paint-order="stroke">${c.name}</text></g>`;
  }).join('');
  return `<svg class="map" viewBox="0 0 370 408" role="img" aria-label="イタリアの地図。いまは${CITIES.find((c) => c.id === here)?.name ?? ''}"><rect width="370" height="408" fill="#bfe0ee"/><path d="M0 60Q90 90 60 200T120 408H0z" fill="#aed6e8" opacity=".6"/><path d="M370 150Q300 200 330 300T290 408H370z" fill="#aed6e8" opacity=".6"/>${waves}${wash}${alps}${hills}${rail}${cities}<g transform="translate(326 52)" fill="none" stroke="#6b4a24" stroke-width="1.500"><circle r="20" fill="#fffaf0b0"/><path d="M0-15L4 0 0 15-4 0z" fill="#d33d2c" stroke="none"/><path d="M-15 0L0-3.500 15 0 0 3.500z" fill="#6b4a24" stroke="none" opacity=".45"/></g><text x="326" y="26" text-anchor="middle" font-size="11" font-weight="900" fill="#6b4a24">N</text></svg>`;
}
