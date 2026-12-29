// 絵を画素で調べる道具。ブラウザーの中で動く（look.mjs が dev/dog.html の中へ読み込む）

export async function read(url) {
  const im = new Image();
  im.src = url;
  await im.decode();
  const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0);
  return g.getImageData(0, 0, im.width, im.height);
}
export async function png(data) {
  const c = new OffscreenCanvas(data.width, data.height);
  c.getContext('2d').putImageData(data, 0, 0);
  return toUrl(c, 'image/png');
}

/** 何枚かを、名前を付けて1枚に並べる。cells: [{url, label}]。高さは high にそろえる */
export async function sheet(cells, cols, high, ground = '#ffffff') {
  const im = await Promise.all(cells.map(async (c) => {
    const i = new Image();
    i.src = c.url;
    await i.decode();
    return i;
  }));
  const text = Math.max(15, Math.round(high * 0.034)), band = cells.some((c) => c.label) ? Math.round(text * 1.5) : 0, gap = 6, tall = high + band + gap;
  const wide = im.map((i) => Math.round((i.width / i.height) * high)), left = (n) => wide.slice(n - (n % cols), n).reduce((a, b) => a + b + gap, gap);
  const c = new OffscreenCanvas(Math.max(...wide.map((w, n) => left(n) + w + gap)), Math.ceil(im.length / cols) * tall + gap), g = c.getContext('2d');
  g.fillStyle = ground;
  g.fillRect(0, 0, c.width, c.height);
  g.font = `700 ${text}px sans-serif`;
  g.textBaseline = 'middle';
  g.fillStyle = '#1c1c28';
  im.forEach((i, n) => {
    const x = left(n), y = gap + Math.floor(n / cols) * tall;
    g.fillText(cells[n].label ?? '', x + 4, y + band / 2, wide[n] - 8);
    g.drawImage(i, x, y + band, wide[n], high);
  });
  return toUrl(c, 'image/jpeg', 0.92);
}
/** 四角く切り抜く。絵からはみ出した所は白 */
export async function crop(url, [x, y, w, h]) {
  const i = new Image();
  i.src = url;
  await i.decode();
  const c = new OffscreenCanvas(Math.round(w), Math.round(h)), g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(i, -Math.round(x), -Math.round(y));
  return toUrl(c, 'image/png');
}
/** 段ごとの絵を、幅をそろえて縦に重ねる */
export async function stack(urls, wide) {
  const im = await Promise.all(urls.map(async (u) => {
    const i = new Image();
    i.src = u;
    await i.decode();
    return i;
  }));
  const tall = im.map((i) => Math.round((i.height * wide) / i.width)), c = new OffscreenCanvas(wide, tall.reduce((a, b) => a + b, 0)), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  im.forEach((i, n) => g.drawImage(i, 0, tall.slice(0, n).reduce((a, b) => a + b, 0), wide, tall[n]));
  return toUrl(c, 'image/jpeg', 0.92);
}
async function toUrl(c, type, quality) {
  const b = await c.convertToBlob({ type, quality });
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.readAsDataURL(b);
  });
}

/** 上下左右へ n 画素ふとらせる(on=1) / やせさせる(on=0) */
function spread(m, w, h, n, on) {
  for (let k = 0; k < n; k++) {
    const o = m.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (o[i] === on) continue;
        if ((x > 0 && o[i - 1] === on) || (x < w - 1 && o[i + 1] === on) || (y > 0 && o[i - w] === on) || (y < h - 1 && o[i + w] === on)) m[i] = on;
      }
  }
  return m;
}
/** つながった島ごとに番号を付ける。[番号の図, 大きさと枠の一覧] */
function islands(m, w, h, want = 1) {
  const id = new Int32Array(m.length).fill(-1), list = [], st = new Int32Array(m.length);
  for (let s = 0; s < m.length; s++) {
    if (m[s] !== want || id[s] >= 0) continue;
    const n = list.length, b = { n: 0, x0: w, x1: 0, y0: h, y1: 0 };
    let top = 0;
    st[top++] = s;
    id[s] = n;
    while (top) {
      const i = st[--top], x = i % w, y = (i / w) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]]) if (ok && m[j] === want && id[j] < 0) (id[j] = n), (st[top++] = j);
    }
    list.push(b);
  }
  return [id, list];
}

/** 手本の絵で、犬が描いてある所。白い紙 = 明るくて色みがない所 */
export function figure(img) {
  const { data: d, width: w, height: h } = img, m = new Uint8Array(w * h);
  let top = h, low = 0;
  for (let i = 0; i < m.length; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    m[i] = d[i * 4 + 3] > 40 && (hi - lo > 16 || hi < 150) ? 1 : 0;
    if (m[i]) (top = Math.min(top, (i / w) | 0)), (low = (i / w) | 0);
  }
  shadow(d, m, w, h, top, low);
  spread(m, w, h, 4, 1);
  spread(m, w, h, 4, 0);
  // 外とつながっていない白い所は、犬の白い毛
  const [id, list] = islands(m, w, h, 0);
  list.forEach((b, n) => (b.out = b.x0 === 0 || b.y0 === 0 || b.x1 === w - 1 || b.y1 === h - 1));
  for (let i = 0; i < m.length; i++) if (!m[i] && !list[id[i]].out) m[i] = 1;
  spread(m, w, h, 2, 0);
  spread(m, w, h, 2, 1);
  return m;
}
/** 床の影を外す。床に触れる所にはいちばん暗い線があり、その下は影。足の外や間に渡った薄い帯も影（足なら、上の脚までつながって厚い） */
function shadow(d, m, w, h, top, low) {
  const tall = low - top, thick = 0.055 * tall, gap = 0.012 * tall, touch = [], v = (i) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  for (let x = 0; x < w; x++) {
    let dark = -1;
    for (let y = low; y > low - 0.035 * tall && y > 0; y--) if (v(y * w + x) < 130 && (dark < 0 || v(y * w + x) < v(dark * w + x))) dark = y;
    if (dark >= 0) for (let y = (touch.push(dark), dark + 1); y <= low; y++) m[y * w + x] = 0;
    // 下から上へ、つながった所の厚みを測る。毛の白い光で切れた小さなすき間は、つながっていると見なす
    for (let y = low; y > low - 0.09 * tall && y > 0; y--) {
      if (!m[y * w + x]) continue;
      let n = y, miss = 0;
      for (let u = y - 1; u >= 0 && miss <= gap; u--) m[u * w + x] ? ((n = u), (miss = 0)) : miss++;
      if (y - n < thick) for (let u = n; u <= y; u++) m[u * w + x] = 0;
      y = n;
    }
  }
  // いちばん手前の足が床に触れている高さより下には、何も無い
  const floor = touch.sort((a, b) => a - b)[Math.floor(touch.length * 0.95)];
  if (touch.length > 0.05 * tall) m.fill(0, (floor + 1) * w);
}
/** 決まった色の地に描いた、モデルの形 */
export function cut(img, key = [0, 255, 0]) {
  const { data: d } = img, m = new Uint8Array(img.width * img.height);
  for (let i = 0; i < m.length; i++) m[i] = Math.abs(d[i * 4] - key[0]) + Math.abs(d[i * 4 + 1] - key[1]) + Math.abs(d[i * 4 + 2] - key[2]) > 90 ? 1 : 0;
  return m;
}
export function biggest(m, w, h, n) {
  const [id, list] = islands(m, w, h);
  const top = list.map((b, i) => ({ ...b, i })).sort((a, b) => b.n - a.n).slice(0, n);
  return { id, top };
}

/** 1枚に並んだ手本を、犬ごとに切り分ける。左から順に [絵(PNG), 大きさ] */
export async function split(url, count) {
  const img = await read(url), { width: w, height: h } = img, m = figure(img), { id, top } = biggest(m, w, h, count), out = [];
  if (top.length < count || top[count - 1].n < top[0].n * 0.25) throw new Error(`犬を ${count} 匹に分けられない（見つかった島の大きさ: ${top.map((b) => b.n).join(', ')}）`);
  for (const b of top.sort((a, c) => a.x0 - c.x0)) {
    const pad = 20, x0 = Math.max(0, b.x0 - pad), y0 = Math.max(0, b.y0 - pad), cw = Math.min(w, b.x1 + pad) - x0, ch = Math.min(h, b.y1 + pad) - y0, o = new ImageData(cw, ch);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const i = (y + y0) * w + x + x0, j = (y * cw + x) * 4, own = id[i] < 0 || id[i] === b.i;    // となりの犬は消す
        for (let k = 0; k < 3; k++) o.data[j + k] = own ? img.data[i * 4 + k] : 253;
        o.data[j + 3] = 255;
      }
    out.push({ url: await png(o), w: cw, h: ch });
  }
  return out;
}

/** 手本に、犬と見なした所の輪郭を赤く描く。影や紙の汚れを犬と間違えていないかを見る */
export async function lined(url) {
  const R = await read(url), { width: w, height: h } = R, m = figure(R), fat = spread(m.slice(), w, h, 1, 1), thin = spread(m.slice(), w, h, 1, 0);
  for (let i = 0; i < m.length; i++) if (fat[i] && !thin[i]) R.data.set([230, 0, 40, 255], i * 4);
  return png(R);
}

const lin = Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
/** 見た目の差を測りやすい色の座標(OKLab)。[明るさ, 緑-赤, 青-黄] */
function lab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.4825313126 * m - 0.7936177850 * s];
}

const box = (m, w, h) => biggest(m, w, h, 1).top[0];

/**
 * 手本の輪郭に、モデルのどの写真がいちばん重なるか。
 * shots: 緑の地で撮った写真 [{url, tag}]。px: 写真の1mの画素数。床は写真の下から floor 画素、体の中心は写真のまん中
 * coat: モデルの模様が手本と同じ犬なら true。輪郭だけでなく、顔の白い筋や胸の白が同じ所に来るかも見る
 * 返すのは、よく合う順に { tag, iou, px: 手本の1mの画素数, floor: 手本の床の y, x: 手本の体の中心の x }
 */
export async function fit(refUrl, shots, px, floor, coat = false) {
  const R = (figures[refUrl.length] ??= await read(refUrl).then((i) => ({ w: i.width, h: i.height, d: i.data, m: figure(i) }))), rb = (R.box ??= box(R.m, R.w, R.h)), out = [];
  for (const s of shots) {
    const M = await read(s.url), w = M.width, h = M.height, mm = cut(M), mb = box(mm, w, h);
    let best = { iou: -1, k: 1, dx: 0 };
    const look = (every, ks, dxs) => {
      for (const k of ks)
        for (const dx of dxs) {
          const z = ((rb.y1 - rb.y0) / (mb.y1 - mb.y0)) * k;      // 手本の画素 / 写真の画素
          const cx = (rb.x0 + rb.x1) / 2 - ((mb.x0 + mb.x1) / 2 + dx - w / 2) * z;
          let both = 0, any = 0;
          for (let y = 0; y < h; y += every) {
            const v = Math.round(rb.y1 + (y - mb.y1) * z), on = v >= 0 && v < R.h;
            for (let x = 0, u = cx - (w / 2) * z + 0.5; x < w; x += every, u += every * z) {
              const a = mm[y * w + x], b = on && u >= 0 && u < R.w ? R.m[v * R.w + (u | 0)] : 0;
              both += a & b;
              any += a | b;
            }
          }
          if (both / any > best.iou) best = { iou: both / any, k, dx, z, px: px * z, floor: rb.y1 + (h - floor - mb.y1) * z, x: cx };
        }
    };
    look(4, [0.97, 1, 1.03], [-24, -16, -8, 0, 8, 16, 24]);
    const { k, dx } = best;
    best.iou = -1;
    look(2, [k - 0.015, k, k + 0.015], [dx - 4, dx - 2, dx, dx + 2, dx + 4]);
    out.push({ tag: s.tag, ...best, score: best.iou - (coat ? 1.5 * apart(R, M, mm, best, (y) => rb.y1 + (y - mb.y1) * best.z) : 0) });
  }
  return out.sort((a, b) => b.score - a.score);
}
/** 重なった所の色のちがいの平均（0 = 同じ）。毛の筋にまどわされないように、8画素四方の平均どうしを比べる */
function apart(R, M, mm, { z, x: cx }, row) {
  const w = M.width, h = M.height, N = 8;
  let sum = 0, n = 0;
  for (let y0 = 0; y0 + N <= h; y0 += N)
    for (let x0 = 0; x0 + N <= w; x0 += N) {
      const a = [0, 0, 0], b = [0, 0, 0];
      let k = 0;
      for (let y = y0; y < y0 + N; y += 2)
        for (let x = x0; x < x0 + N; x += 2) {
          const i = y * w + x, u = Math.round(cx + (x - w / 2) * z), v = Math.round(row(y)), j = v * R.w + u;
          if (!mm[i] || u < 0 || v < 0 || u >= R.w || v >= R.h || !R.m[j]) continue;
          k++;
          for (let c = 0; c < 3; c++) (a[c] += lin[M.data[i * 4 + c]]), (b[c] += lin[R.d[j * 4 + c]]);
        }
      if (k < 10) continue;
      const p = lab(...a.map((v) => v / k)), q = lab(...b.map((v) => v / k));
      sum += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      n++;
    }
  return n ? sum / n : 1;
}
const figures = {};

/** 手本と、同じ大きさ・同じ向きで撮ったモデルを比べる。寸法の単位は身長 */
export async function compare(refUrl, shotUrl, greenUrl, { px, floor, x }) {
  const R = await read(refUrl), S = await read(shotUrl), G = await read(greenUrl), { width: w, height: h } = R, rm = figure(R), mm = cut(G);
  const fat = spread(rm.slice(), w, h, 2, 1), thin = spread(rm.slice(), w, h, 1, 0), over = new ImageData(new Uint8ClampedArray(S.data), w, h);
  let both = 0, any = 0;
  for (let i = 0; i < rm.length; i++) {
    both += rm[i] & mm[i];
    any += rm[i] | mm[i];
    if (fat[i] && !thin[i]) over.data.set([230, 0, 40, 255], i * 4);
  }
  // 高さごとの、いちばん左と右
  const ends = (m, y) => {
    let a = -1, b = -1;
    for (let u = 0; u < w; u++) if (m[y * w + u]) (a = a < 0 ? u : a), (b = u);
    return a < 0 ? null : [(a - x) / px, (b - x) / px];
  };
  const rows = [];
  for (let k = 26; k >= 1; k--) {
    const y = Math.round(floor - k * 0.05 * px);
    if (y < 0 || y >= h) continue;
    const a = ends(rm, y), b = ends(mm, y);
    if (a && b) rows.push([+(k * 0.05).toFixed(2), b[0] - a[0], b[1] - a[1]]);
    else if (a || b) rows.push([+(k * 0.05).toFixed(2), null, a ? '手本だけにある' : '3Dだけにある']);
  }
  // 背中のように平らな所では、わずかな高さのちがいで左右の端が大きく飛ぶ。上下の高さがどちらも合っていれば、ずれではない
  rows.forEach((q, i) => [1, 2].forEach((s) => {
    const near = [rows[i - 1], rows[i + 1]];
    if (Math.abs(q[s]) > 0.1 && near.every((n) => n && typeof n[s] === 'number' && Math.abs(n[s]) < 0.06)) q[s] = 0;
  }));
  const top = (m) => { const i = m.indexOf(1); return i < 0 ? 0 : (floor - Math.floor(i / w)) / px; };
  const heat = colours(R, S, rm, mm, { px, floor, x });
  return { over: await png(over), heat: await png(heat.img), spots: heat.spots, many: heat.many, light: heat.light, iou: both / any, rows, top: [top(rm), top(mm)], ref: palette(R, rm), model: palette(S, mm) };
}

const hex = (c) => '#' + c.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('').toUpperCase();

/**
 * 同じ場所どうしの色の差。img は差の大きい所ほど赤い絵（模様の境目のずれも赤くなる）。
 * spots は、まわり（身長の3%以内）のどこにも近い色が無い所だけを、差の大きい順に [高さ, 横, 手本の色, 3Dの色, 差(100=白と黒)]。many はその数。
 * 濃い毛と白い毛の犬は、境目が少しずれただけで差が大きく出るので、色そのもののちがいと分けて見る
 */
function colours(R, S, rm, mm, { px, floor, x }) {
  const w = R.width, h = R.height, n = Math.max(6, Math.round(px * 0.03)), img = new ImageData(new Uint8ClampedArray(S.data), w, h), all = [];
  const both = new Uint8Array(rm.length).map((_, i) => rm[i] & mm[i]), ref = means(R, both), own = means(S, both), gap = (p, q) => 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  /** 絵 of の、まわりをふくめて、色 p にいちばん近い所との差 */
  const nearest = (p, of, x0, y0) => {
    let best = 1e9;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const c = of(x0 + Math.round((i * n) / 2), y0 + Math.round((j * n) / 2), n);
      if (c) best = Math.min(best, gap(p, lab(...c)));
    }
    return best;
  };
  let light = 0;
  for (let y0 = 0; y0 + n <= h; y0 += n)
    for (let x0 = 0; x0 + n <= w; x0 += n) {
      const a = [0, 0, 0], b = [0, 0, 0];
      let k = 0;
      for (let y = y0; y < y0 + n; y++)
        for (let u = x0; u < x0 + n; u++) {
          const i = y * w + u;
          if (!rm[i] || !mm[i]) continue;
          k++;
          for (let c = 0; c < 3; c++) (a[c] += lin[R.data[i * 4 + c]]), (b[c] += lin[S.data[i * 4 + c]]);
        }
      if (k < n * n * 0.7) continue;
      const ca = a.map((v) => v / k), cb = b.map((v) => v / k), la = lab(...ca), lb = lab(...cb), d = gap(la, lb);
      light += lb[0] - la[0];
      all.push([(floor - y0 - n / 2) / px, (x0 + n / 2 - x) / px, hex(ca), hex(cb), d > 8 ? Math.max(nearest(la, own, x0, y0), nearest(lb, ref, x0, y0)) : d]);
      const t = Math.min(1, Math.max(0, (d - 5) / 25));
      for (let y = y0; y < y0 + n; y++)
        for (let u = x0; u < x0 + n; u++) {
          const i = (y * w + u) * 4, g = 0.55 * (0.3 * S.data[i] + 0.59 * S.data[i + 1] + 0.11 * S.data[i + 2]) + 110;
          img.data[i] = g + (235 - g) * t;
          img.data[i + 1] = img.data[i + 2] = g + (20 - g) * t;
        }
    }
  const spots = [];
  for (const s of all.slice().sort((a, b) => b[4] - a[4])) {
    if (spots.length === 8 || s[4] < 8) break;
    if (spots.every((q) => Math.hypot(q[0] - s[0], q[1] - s[1]) > 0.1)) spots.push(s);
  }
  return { img, spots, many: all.filter((s) => s[4] > 8).length / Math.max(all.length, 1), light: (100 * light) / Math.max(all.length, 1) };
}
/** 四角の中の平均の色を、どこでもすぐ引けるようにする。m で選んだ画素が7割に満たない四角は null */
function means(img, m) {
  const { width: w, height: h, data: d } = img, W = w + 1, sum = [0, 1, 2, 3].map(() => new Float64Array(W * (h + 1)));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = (y + 1) * W + x + 1;
      for (let c = 0; c < 4; c++) sum[c][o] = sum[c][o - 1] + sum[c][o - W] - sum[c][o - W - 1] + (m[i] ? (c < 3 ? lin[d[i * 4 + c]] : 1) : 0);
    }
  return (x, y, n) => {
    if (x < 0 || y < 0 || x + n > w || y + n > h) return null;
    const [r, g, b, k] = sum.map((s) => s[(y + n) * W + x + n] - s[y * W + x + n] - s[(y + n) * W + x] + s[y * W + x]);
    return k < n * n * 0.7 ? null : [r / k, g / k, b / k];
  };
}

/** 主な色 [#rrggbb, 面積の割合]。明るさで 5 組に分けてから、近い色どうしへ寄せる */
export function palette(img, m, k = 5) {
  const p = [];
  for (let i = 0; i < m.length; i += 3) if (m[i]) p.push([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]]);
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  p.sort((a, b) => lum(a) - lum(b));
  let c = Array.from({ length: k }, (_, i) => p[Math.floor(((i + 0.5) / k) * p.length)].slice()), n = [];
  for (let r = 0; r < 14; r++) {
    const s = c.map(() => [0, 0, 0, 0]);
    for (const q of p) {
      let b = 0, bd = 1e9;
      c.forEach((e, i) => {
        const d = (q[0] - e[0]) ** 2 + (q[1] - e[1]) ** 2 + (q[2] - e[2]) ** 2;
        if (d < bd) (bd = d), (b = i);
      });
      for (let j = 0; j < 3; j++) s[b][j] += q[j];
      s[b][3]++;
    }
    c = s.map((e, i) => (e[3] ? e.slice(0, 3).map((v) => v / e[3]) : c[i]));
    n = s.map((e) => e[3] / p.length);
  }
  return c.map((e, i) => ['#' + e.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase(), n[i]]).sort((a, b) => b[1] - a[1]);
}

/** 2枚の絵の、いちばん大きな差(0..255)と、差のある画素の数。any は 1 でもちがう所、seen は目に見える差（2 より大きい）の所 */
export async function diff(a, b) {
  const [A, B] = [await read(a), await read(b)];
  if (A.width !== B.width || A.height !== B.height) return { max: 255, any: A.width * A.height, seen: A.width * A.height };
  let max = 0, any = 0, seen = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > max) max = d;
    if (d > 0) any++;
    if (d > 2) seen++;
  }
  return { max, any, seen };
}
