import type { FurDogId, Mood } from '../src/characters/dog';

/** 見本ページの、犬ごとに変わる所。DOG=<犬> npm run build:viewer で、その犬のページになる */
export interface Sample {
  name: string;
  /** どんな犬か。ページの説明文に入る */
  who: string;
  /** 動きを選んだときの顔。手本の絵の表情に合わせる */
  moods: { stand: Mood; walk: Mood; run: Mood; wave: Mood };
  /** 「歩く」で、スティックを倒す量 0..1。書かなければ 0.52（小走り）。手本が、3本の足を床に着けたゆっくり歩きなら 0.12 */
  walk?: number;
  /** 選べる動きを、説明文でどう言うか。書かなければ「立つ・歩く・走る」 */
  acts?: string;
  /** 原画（portraits/<犬>_full.webp）の説明と、ならべるときの動き・見る向き(rad)。まだ無い犬は書かない（「原画とならべる」を出さない） */
  art?: { alt: string; act: '立つ' | '手をふる'; yaw: number };
}

export const SAMPLES: Record<FurDogId, Sample> = {
  frank: {
    name: 'フランク',
    who: '主人公、オレンジと白のコーギー',
    moods: { stand: 'smile', walk: 'grin', run: 'grin', wave: 'grin' },
    art: { alt: '原画のフランク。石だたみの広場に立ち、手を上げて笑っている', act: '手をふる', yaw: -0.5 },
  },
  daniele: {
    name: 'ダニエレ',
    who: '主人公の兄、濃紺と白銀のコーギー',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'smile' },
    walk: 0.12,
    art: { alt: '原画のダニエレ。石だたみの広場に立ち、両手を腰に当て、口を閉じたまま笑っている', act: '立つ', yaw: 0.2 },
  },
  luca: {
    name: 'ルカ',
    who: 'バーリの友だち、こがね色のゴールデンレトリバー',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'grin', walk: 'grin', run: 'grin', wave: 'grin' },
  },
  fabio: {
    name: 'ファビオ',
    who: 'ナポリの友だち、赤と白のスタッフォードシャー・ブルテリア',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'smile' },
  },
  ale: {
    name: 'アーレ',
    who: 'フィレンツェの友だち、グレーと白のイタリアングレーハウンド',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'smile' },
  },
  marco: {
    name: 'マルコ',
    who: 'ボローニャの友だち、黒い口もとのボクサー',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'smile' },
  },
  rino: {
    name: 'リーノ',
    who: 'ヴェネツィアの友だち、白とブラウンのジャックラッセルテリア',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'grin' },
  },
  gianluigi: {
    name: 'ジャンルイジ',
    who: 'トリノの友だち、黒と黄色のジャーマンシェパード',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'smile' },
  },
  andrea: {
    name: 'アンドレア',
    who: 'ミラノの友だち、黒と白のボーダーコリー',
    acts: '立つ・手をふる・よろこぶ',
    moods: { stand: 'normal', walk: 'normal', run: 'normal', wave: 'smile' },
  },
};
