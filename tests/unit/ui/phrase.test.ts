import { describe, expect, it } from 'vitest';
import { phrase } from '../../../src/ui/phrase';

const cut = (s: string) => phrase(s).split('\u200b');

describe('文節の区切り', () => {
  it('かなから漢字・カタカナへ移る所と、句読点のあとで切れる', () => {
    expect(cut('ナイトは、2マス進んで1マス曲がる。')).toEqual(['ナイトは、', '2マス進んで', '1マス曲がる。']);
    expect(cut('前に仲間がいても、とびこえていくぞ。')).toEqual(['前に', '仲間がいても、', 'とびこえていくぞ。']);
    expect(cut('キングを狙っている。「チェック」だ。')).toEqual(['キングを', '狙っている。', '「チェック」だ。']);
  });
  it('「お兄」「ご褒美」は切り離さない', () => {
    expect(cut('その、お兄さん')).toEqual(['その、', 'お兄さん']);
    expect(cut('白いご飯')).toEqual(['白い', 'ご飯']);
  });
  it('閉じかっこや続く句読点の前では切れない。文字は一つも失わない', () => {
    expect(cut('「逃げる」。……よし！？')).toEqual(['「逃げる」。……', 'よし！？']);
    const s = 'チェックされたら、この3つを思い出せばいい。\n逃げる・間に入る・取る。';
    expect(phrase(s).replaceAll('\u200b', '')).toBe(s);
    expect(phrase(s)).toContain('。\n');
  });
  it('「ー」は前の文字の仲間とみなし、カタカナの言葉を割らない', () => {
    expect(cut('すると、ルークもいっしょに動く')).toEqual(['すると、', 'ルークもいっしょに', '動く']);
    expect(cut('くるくるボール！')).toEqual(['くるくる', 'ボール！']);
    expect(cut('すーっと消える')).toEqual(['すーっと', '消える']);
    expect(cut('ねーフランク')).toEqual(['ねー', 'フランク']);
  });
});
