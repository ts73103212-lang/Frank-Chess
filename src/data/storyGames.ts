// 物語の対局。相手の設定と、はじめの局面だけをここに置く。強さの中身は chess/profiles.ts。

/** 盤の選び方。few は、相手ごとに用意した、駒の少ない局面 */
export type Odds = 'few' | 'queen' | 'rook' | 'none';

/** 物語の一局。相手の設定と、はじめの局面 */
export interface StoryGame {
  /** `profileFor` に渡すID。難易度の選択では変わらない */
  profile: string;
  /** 駒の少ない、はじめの局面。省略した相手とは、ふつうの初期配置で指す */
  startFen?: string;
  /** 2回負けたあとに使う、もっとやさしい局面 */
  easierFen?: string;
}

export const STORY_GAMES: Record<string, StoryGame> = {
  /** ナイトとポーンは同じ数。こちらだけ塔が2つあり、開いた端の列から「はしご」をかけられる */
  tito: {
    profile: 'tito',
    startFen: '4k3/3pp3/2n2n2/8/8/2N2N2/3PP3/R3K2R w KQ - 0 1',
    easierFen: '4k3/3pp3/2n5/8/8/2N2N2/3PP3/R3K2R w KQ - 0 1',
  },
  /** 駒は半分ずつ。こちらのクイーンに対して、相手は塔が1つ多い。城にこもった王を、クイーンと仲間でくずす */
  adriano: {
    profile: 'adriano',
    startFen: 'r1b2rk1/pp3ppp/8/8/8/8/PP3PPP/2BQ1RK1 w - - 0 1',
    easierFen: 'r4rk1/pp3ppp/8/8/8/8/PP3PPP/2BQ1RK1 w - - 0 1',
  },
  /** 旅の終わりの、城の上の一局。難易度を変えても、いつも本気 */
  daniele: { profile: 'daniele-ex' },
  luca: { profile: 'luca-story' },
  fabio: { profile: 'fabio-story' },
  ale: { profile: 'ale-story' },
  marco: { profile: 'marco-story' },
  rino: { profile: 'rino-story' },
  gianluigi: { profile: 'gianluigi-story' },
  andrea: { profile: 'andrea-story' },
};
