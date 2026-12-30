import type { CatId, DogId, Mood } from '../src/characters/dog';

/** 見本ページの、犬ごとに変わる所。DOG=<犬> npm run build:viewer で、その犬のページになる */
export interface Sample {
  name: string;
  /** どんな犬か。ページの説明文に入る */
  who: string;
  /** 動きを選んだときの顔。手本の絵の表情に合わせる */
  moods: { stand: Mood; walk: Mood; run: Mood; wave: Mood };
  /** 「歩く」で、スティックを倒す量 0..1。書かなければ 0.52（小走り）。手本が、3本の足を床に着けたゆっくり歩きなら 0.12 */
  walk?: number;
  /** 原画（portraits/<犬>_full.webp）の説明と、ならべるときの動き・見る向き(rad) */
  art: { alt: string; act: '立つ' | '手をふる'; yaw: number };
}

export const SAMPLES: Record<Exclude<DogId, CatId>, Sample> = {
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
};
