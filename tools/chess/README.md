# チェスAIの調整メモ

エンジン本体は `src/chess/engine/`、相手ごとの設定は `src/chess/profiles.ts`、テストは `tests/unit/chess/`。
このフォルダは、強さや自然さを**数えて確かめる**ための道具置き場で、ゲームには含まれない。

どれもリポジトリの直下で、次の形で動かす（Node 22.18 以上。拡張子なしの import を解決するために `ts-hooks.mjs` を挟む）。

```
node --import ./tools/chess/ts-hooks.mjs tools/chess/<道具>.mjs <引数>
```

## 相手を足す・調整する手順

1. **棋風**を決める（`profiles.ts` の `STYLES`。強化再戦は `GROWN`）。
   15種類の重みを -1〜1 で付ける。意味は `types.ts` の `StyleWeights`、見分け方は `engine/style.ts` の説明を参照。
   3〜6個に絞ると個性が出る。全部に付けると互いに打ち消し合う。
2. **実力**を決める（`LEVELS` / `EX` の `power(深さ, 局面数, 揺らぎ, 見落とし, 幅, 定跡, 時間上限)`）。

   | 項目 | 効き方 |
   |---|---|
   | 深さ・局面数 | 読みの量。局面数で止めるので、端末の速さで強さは変わらない |
   | 揺らぎ noiseCp | 形勢判断のぶれ（100 = ポーン1つ）。弱くするときの主役 |
   | 見落とし oversight | 1手ごとに、相手の駒を1つ見ていない確率。人間らしいうっかりになる |
   | 幅 marginCp | 最善からこの点差までの手を、棋風で選んでよい。広げるほど個性的で、少し弱くなる |
   | 時間上限 timeMs | 遅い端末のための保険。普段は届かない値にする |

3. **隣の相手と対局させて**、段差を確かめる。隣どうしで +50〜+250 Elo くらいが、物語の階段としてちょうどよい。

   ```
   ... spar.mjs marco-normal ale-normal 100
   ... spar.mjs marco-normal marco-normal~plain 100   # 棋風なしの自分と。±80 以内なら棋風が実力を壊していない
   ```

   100局でも誤差は ±70 Elo ほどある。小さな差を1回の結果で判断しない。
4. `npx vitest run tests/unit/chess` を通す。`engine.test.ts`（反則をしない）と `profiles.test.ts`（設定の約束）は、`PROFILES` にある全員を自動で調べる。
   その子らしさを数で確かめたいときは `personality.test.ts` に比較を1つ足す（ルカとジャンルイジの比較が手本）。

## 先生モード（`mercyLeadCp` を持つ設定）

勝ちすぎる手と詰みを見送り、ときどき隙を見せ、長引いたら普通に指して終わらせる。
使うのは `daniele-first`、`daniele-easy` と、**物語の相手**（`tito`、`adriano`、`luca-story` 〜 `rino-story`）。
物語のどの対局で、だれが、どの局面から始めるかは `src/data/storyGames.ts` にある。

| 項目 | 効き方 |
|---|---|
| `mercyLeadCp` | 先生が保ってよいリードの上限 |
| `oversight` | 先生モードでは「隙を見せる頻度」。上げるほど初心者が勝ちやすい |
| `patience` | しっかり手加減する手数（両者合計）。**決めると対局が短くなる**（下の説明）。減らすほど、あとが手ごわい |
| `snatchCp` | 1手で取り返してよい量。350 なら浮いた小駒まで、1000 なら何にでも飛びつく。省略すると、駒を取れる手はたいてい見送る |

`patience` を決めた相手は、だらだら続く終盤をなくすために、次のようにふるまう（数字は `engine/personality.ts`）。

- 五分のまま半分を過ぎたら、小駒だけでなくルークも、終わり近くではクイーンも見逃す
- ポーン3つぶん負けたら（`YIELD`）、狙われた駒にも詰みの筋にも気づかなくなる。ただし、はじめの12手（`CALM`）は普通に指す
- 勝負がついたら、駒が残っていても、盤の端に沿って相手の王へ近づき、詰まされにいく

`patience` を省略した `daniele-first` と `daniele-easy` は、`PATIENCE` / `EXTRA_PATIENCE` / `FADE` のとおり、負けていても長く粘る。

棋風は、手加減で残った手の中から選ぶときに効く。先生モードでは `NATURAL`（ふつうの指し方）の上に重ねるので、消したい癖には 0 と書く。
自分から駒を差し出す棋風（マルコ）や守りの薄い棋風（ルカ）は、同じ数字でも弱くなる。`oversight` は、その差をならすために相手ごとに変えてある。

### 確かめ方

変えたら必ず確かめる。`child`（今日はじめて触った人の代わり）が半分以上、`novice`（数局指した人の代わり）が8割以上勝てるのが目安。
見るのは次の3つ。

- `win` / `draw` / `loss` … ボット（＝遊ぶ人）から見た結果
- `movesToWin` … 勝った対局で、遊ぶ人が指した手の数（平均・中央値・90%の対局が収まる手数）。最後の数字が大きいと、だらだら続く対局がある
- `thrownPer100` … 動かした駒をその場でただ取られる手の割合。増えるとわざとらしく見える（今は 1〜2）

```
... teach.mjs daniele-first child 100
... teach.mjs daniele-first novice 100 --show          # 棋譜を読む
... teach.mjs luca-story child 100 --set=oversight:0.6
... teach.mjs tito child 100 --fen="4k3/3pp3/2n2n2/8/8/2N2N2/3PP3/R3K2R w KQ - 0 1"
```

数字を合わせるのに使った対局で、そのまま出来を測らない。`--seed` を変えると別の対局になるので、最後は新しい種で測り直す。
100局でも5ポイントほどは揺れる。隣の章との差のような小さな違いは、300局以上で比べる。

### 物語の相手の実測

いちばん新しい数字は、`docs/VERIFICATION.md` の「強さの並び」にまとめてある。

## 道具

| ファイル | 用途 |
|---|---|
| `spar.mjs <A> <B> <局数> [--time=ms] [--seed=n] [--pgn=file]` | 対局させて Elo 差を出す。相手に `sf:1500@50`（Stockfish を UCI_Elo 1500、1手50ms で）も書ける |
| `teach.mjs <相手> <ボット> <局数> [--fen="局面"] [--seed=種] [--show] [--black] [--set=項目:値]` | 先生モードの勝率・勝つまでの手数・自然さ。`--fen` で、好きな局面から始められる |
| `gen-data.mjs` → `tune.mjs` → `match-params.mjs` | 自己対局から評価関数の重みを調整し、対局で新旧を比べる |
| `soak.mjs [--minutes=5] [--jobs=3] [--seed=1] [--only=番号]` | 人のまねをした対局（待った・閉じて開き直す・時間切れ・投了も）を最後まで回し続け、まれな不具合を探す。見つかったら番号と棋譜が残り、その対局だけを再現できる |
| `repeat.mjs [--minutes=20] [--busy=2] [--path=tests/unit/chess] [--seed=1]` | 同じ試験を、順番を入れかえ、CPUを取り合わせながらくり返し、まれに落ちる試験を落ち方ごとに数える。これだけは `ts-hooks.mjs` なしで `node tools/chess/repeat.mjs` と動かす |

`tune.mjs` の出力は `src/chess/engine/evalParams.ts` に置く。学習誤差が下がっても強くなるとは限らないので、`match-params.mjs` で勝ってから採用する。

Stockfish は強さを測る外部の相手としてだけ使う（`apt-get install stockfish`）。コードも数表も取り込まない。
UCI_Elo の数字はコンピュータ同士の物差しで、人間のレーティングと同じではない。
