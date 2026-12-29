const HEAD = /[\u4e00-\u9fff々\u30a1-\u30fa「『（A-Za-z0-9]/, STOP = /[、。！？…]/, TAIL = /[、。！？…」』）・\n\s]/;

/**
 * 日本語の文に、折り返してよい目印（幅のない空白）を入れる。
 * 「曲が/る」のような切れ方を防ぎ、狭い画面でも読みやすくする。CSS の word-break: keep-all と組で使う。
 */
export function phrase(s: string): string {
  const c = [...s];
  // 「ー」は前の文字の仲間。「ルーク」の途中では切らず、「ねー/フランク」では切る
  const kana = (i: number): boolean => i >= 0 && (c[i] === 'ー' ? kana(i - 1) : c[i] >= '\u3041' && c[i] <= '\u309f');
  let out = '';
  for (let i = 0; i < c.length; i++) {
    out += c[i];
    const a = c[i], b = c[i + 1];
    if (b === undefined || a === '\n' || TAIL.test(b)) continue;
    if (STOP.test(a)) out += '\u200b';
    else if (kana(i) && HEAD.test(b)) {
      const prefix = (a === 'お' || a === 'ご') && !kana(i + 1);
      if (!prefix) out += '\u200b';
      else if (kana(i - 1)) out = `${out.slice(0, -1)}\u200b${a}`; // 「白い/ご飯」
    }
  }
  return out;
}
