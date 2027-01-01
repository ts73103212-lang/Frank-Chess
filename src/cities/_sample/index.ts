// 街の書き方の見本。ローマの地図を借りて、ルカとひととおりの用事をする。新しい街は、この1枚を写して書きかえる。
// ゲームには入らない。試験と、?sample を付けて開いたときだけ現れる。
import { COATS } from '../../characters/coat';
import { REMEMBER } from '../../data/foes';
import type { CityDef } from '../types';

export const city: CityDef = {
  id: '_sample',
  friend: 'luca',
  areas: {
    garden: { name: ['見本の庭', 'Giardino di prova'], bgm: 'rome_walk' },
    alley: { name: ['見本の路地', 'Vicolo di prova'], bgm: 'rome_walk' },
    arena: { name: ['見本の広場', 'Piazza di prova'], bgm: 'rome_walk' },
    river: { name: ['見本の川辺', 'Lungofiume di prova'], bgm: 'rome_walk' },
    castle: { name: ['見本の城', 'Castello di prova'], bgm: 'rome_walk' },
    terrace: { name: ['見本の丘', 'Colle di prova'], bgm: 'rome_walk' },
  },
  arrive: { area: 'alley', x: 28.4, z: 1.6, yaw: -1.4 },
  station: { area: 'alley', at: [31.4, 1.7], r: 1.4, h: 1.9 },
  stand: [
    { area: 'alley', x: 22.4, z: 0.6, yaw: 1.2 },
    { after: 'cafe', area: 'garden', x: 0.9, z: -0.9, yaw: -0.35 },
  ],
  places: [{ id: 'pine', area: 'alley', at: [28.6, -4.2], r: 1.7, h: 1.6, label: 'ながめる', icon: 'eye', say: [{ who: 'frank', face: 'smile', text: 'いいにおいの木だ。' }], find: '_sample_pine' }],
  finds: [{ id: '_sample_pine', kind: 'story', name: '見本の木', hint: '路地の先。', text: '見本の木。' }],
  radio: { area: 'alley', at: [18, 5.1], yaw: 3.14, voice: [['——見本の声が、聞こえます。'], ['——入ったあ！', 'goal']], frank: { who: 'frank', face: 'check', text: 'いまの、だれだろう？' }, hint: '路地のすみ。' },
  cats: [
    { id: '_sample_cat', base: 'tito', coat: COATS.tuxedo, voice: 0.9, venue: 'tito', hello: { who: '_sample_cat', face: 'smile', text: 'また来たね。' }, chats: [[{ who: '_sample_cat', face: 'thinking', text: '魚の夢を見てたんだ。' }]] },
    // 用事の無いねこ。詰めチェスの盤の前にすわっていて、解いたあとに話せる
    { id: '_sample_old', base: 'adriano', coat: COATS.smoke, venue: 'cafe', hello: { who: '_sample_old', face: 'smile', text: '解けたようだね。' }, chats: [[{ who: '_sample_old', face: 'thinking', text: 'むかし、にた盤を見たよ。' }]] },
  ],
  foes: [
    {
      id: 'luca', name: 'ルカ', color: '#c98a2b', venue: 'garden', seatY: 0.2, headY: 1.15,
      say: { start: ['よーし、いくよ！'], capture: ['もらった！'], captured: ['わわっ。'], check: ['チェック！'], checked: ['えっ、ほんと？'], behind: ['むむむ……。'], ahead: ['いい調子！'] },
      lines: { mine: '続きからだね。きみの番！', foe: '続きからだね。ぼくの番！', save: '先に、キングを助けてあげて。', stuck: 'その駒は、いまは動けないよ。', undo: 'いいよ、もう一回！', slow: 'ゆっくりでいいよ。' },
      warn: REMEMBER,
    },
    {
      id: '_sample_cat', name: 'ミホン', color: '#3a3f4a', venue: 'tito', seatY: 0.5, headY: 0.98,
      say: { start: ['どうぞ。'], capture: ['もらうね。'], captured: ['あれ？'], check: ['チェック。'], checked: ['にゃっ。'], behind: ['こまったな。'], ahead: ['いいかんじ。'] },
      lines: { mine: '続きだね。きみの番。', foe: '続きだね。わたしの番。', save: '先に、キングを助けて。', stuck: 'その駒は、動けないよ。', undo: 'いいよ、もう一度。', slow: 'ゆっくりね。' },
      warn: REMEMBER,
    },
    {
      id: '_sample_old', name: 'ムカシ', color: '#5a6472', venue: 'cafe', seatY: 0.5, headY: 1.1,
      say: { start: ['うむ。'], capture: ['もらうよ。'], captured: ['ほう。'], check: ['チェック。'], checked: ['おっと。'], behind: ['ふむ。'], ahead: ['よし。'] },
      lines: { mine: '続きだね。きみの番。', foe: '続きだね。わしの番。', save: '先に、キングを助けて。', stuck: 'その駒は、動けないよ。', undo: 'いいとも。', slow: 'ゆっくりね。' },
      warn: REMEMBER,
    },
  ],
  games: { _sample_cat: { profile: 'tito' }, _sample_old: { profile: 'adriano' } },
  tasks: [
    { id: 'cafe', kind: 'puzzle', goal: 'カフェの盤を見よう', venue: 'cafe', puzzle: 'bari-1', before: [{ who: 'frank', face: 'thinking', text: '盤が、とちゅうのままだ。' }], after: [{ who: 'frank', face: 'win', text: '解けた！' }] },
    { id: 'ball', kind: 'lift', goal: 'ルカとボールで遊ぼう', needs: ['cafe'], before: [{ who: 'luca', face: 'smile', text: 'ボール、持ってきたよ！' }], ask: { who: 'luca', face: 'win', text: 'やる？' }, after: { win: [{ who: 'luca', face: 'win', text: 'つよいね！' }], loss: [{ who: 'luca', face: 'win', text: 'やったあ！' }], skip: [{ who: 'luca', face: 'smile', text: 'じゃあ、またあとで！' }] } },
    { id: 'cat', kind: 'cat', goal: '広場のねこに会おう', needs: ['cafe'], cat: '_sample_cat', before: [{ who: '_sample_cat', face: 'smile', text: '一局、どう？' }], after: { win: [{ who: '_sample_cat', face: 'loss', text: 'まけた。' }], loss: [{ who: '_sample_cat', face: 'win', text: 'かった。' }], draw: [{ who: '_sample_cat', face: 'smile', text: 'ひきわけ。' }], give: [{ who: '_sample_cat', face: 'smile', text: 'がんばったね。\nはい、足あと。' }] } },
    { id: 'pine', kind: 'play', goal: '木の下で耳をすまそう', needs: ['cafe'], area: 'alley', at: [28.6, -3.4], r: 1.2, h: 1.6, label: '耳をすます', icon: 'eye', run: async (j) => (await j.walking.speak([{ who: 'frank', face: 'thinking', text: '……せみの声だ。' }]), true) },
    { id: 'duel', kind: 'match', goal: 'ルカと一局', needs: ['ball', 'cat', 'pine'], before: [{ who: 'luca', face: 'check', text: 'いよいよ、一局だね！' }], after: { win: [{ who: 'luca', face: 'loss', text: 'まけちゃった！' }], loss: [{ who: 'luca', face: 'win', text: 'かった！ もう一回やる？' }], draw: [{ who: 'luca', face: 'smile', text: 'ひきわけ！' }], give: [{ who: 'luca', face: 'smile', text: 'すごく、いい勝負だった！' }] } },
  ],
  lift: { area: 'garden', x: -1, z: -0.95 },
  opening: ['見本の街に、着いた。'],
  hello: [{ who: 'luca', face: 'win', text: 'ようこそ、見本の街へ！' }],
  chats: [[{ who: 'luca', face: 'smile', text: '見本の話だよ。' }]],
  farewell: { before: [{ who: 'luca', face: 'smile', text: 'これ、あげる。' }], after: [{ who: 'frank', face: 'win', text: 'ありがとう！' }] },
  life: { ball: [24, 2], flocks: [[21.6, -3.6], [22.4, -4.2]], sounds: [{ name: 'birds_loop', level: 0.4 }], fires: [{ area: 'castle', at: 'fire1' }], strays: { area: 'arena', cats: [{ at: 'cat1', kind: 'loaf', yaw: 0.35 }] } },
};
