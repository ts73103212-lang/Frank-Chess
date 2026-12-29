const KANA = /[\u3041-\u309fー]/, HEAD = /[\u4e00-\u9fff々\u30a1-\u30fa「『（A-Za-z0-9]/, STOP = /[、。！？…]/, TAIL = /[、。！？…」』）・\n\s]/;

/**
 * 日本語の文に、折り返してよい目印（幅のない空白）を入れる。
 * 「曲が/る」のような切れ方を防ぎ、狭い画面でも読みやすくする。CSS の word-break: keep-all と組で使う。
 */
export function phrase(s: string): string {
  const c = [...s];
  let out = '';
  for (let i = 0; i < c.length; i++) {
    out += c[i];
    const a = c[i], b = c[i + 1];
    if (b === undefined || a === '\n' || TAIL.test(b)) continue;
    if (STOP.test(a)) out += '\u200b';
    else if (KANA.test(a) && HEAD.test(b)) {
      const prefix = (a === 'お' || a === 'ご') && !KANA.test(b);
      if (!prefix) out += '\u200b';
      else if (i > 0 && KANA.test(c[i - 1])) out = `${out.slice(0, -1)}\u200b${a}`; // 「白い/ご飯」
    }
  }
  return out;
}
