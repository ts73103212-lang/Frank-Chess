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

## 第0章の先生モード（`mercyLeadCp` を持つ設定）

`daniele-first` と `daniele-easy` だけが使う。勝ちすぎる手と詰みを見送り、ときどき隙を見せ、長引いたら普通に指して終わらせる。

- `mercyLeadCp` … 先生が保ってよいリードの上限
- `oversight` … 先生モードでは「隙を見せる頻度」。上げるほど初心者が勝ちやすい
- 手加減をいつまで続けるかは `engine/personality.ts` の `PATIENCE` / `EXTRA_PATIENCE` / `FADE`

変えたら必ず確かめる。`child`（今日はじめて触った人の代わり）が半分前後、`novice`（数局指した人の代わり）が8割前後勝てるのが目安。
`thrownPer100` は、動かした駒をその場でただ取られる手の割合で、増えるとわざとらしく見える。

```
... teach.mjs daniele-first child 100
... teach.mjs daniele-first novice 100 --show          # 棋譜を読む
... teach.mjs daniele-first child 100 --set=oversight:0.7
```

## 道具

| ファイル | 用途 |
|---|---|
| `spar.mjs <A> <B> <局数> [--time=ms] [--seed=n] [--pgn=file]` | 対局させて Elo 差を出す。相手に `sf:1500@50`（Stockfish を UCI_Elo 1500、1手50ms で）も書ける |
| `teach.mjs <相手> <ボット> <局数> [--show] [--black] [--set=項目:値]` | 先生モードの勝率・長さ・自然さ |
| `gen-data.mjs` → `tune.mjs` → `match-params.mjs` | 自己対局から評価関数の重みを調整し、対局で新旧を比べる |
| `soak.mjs [--minutes=5] [--jobs=3] [--seed=1] [--only=番号]` | 人のまねをした対局（待った・閉じて開き直す・時間切れ・投了も）を最後まで回し続け、まれな不具合を探す。見つかったら番号と棋譜が残り、その対局だけを再現できる |
| `repeat.mjs [--minutes=20] [--busy=2] [--path=tests/unit/chess] [--seed=1]` | 同じ試験を、順番を入れかえ、CPUを取り合わせながらくり返し、まれに落ちる試験を落ち方ごとに数える。これだけは `ts-hooks.mjs` なしで `node tools/chess/repeat.mjs` と動かす |

`tune.mjs` の出力は `src/chess/engine/evalParams.ts` に置く。学習誤差が下がっても強くなるとは限らないので、`match-params.mjs` で勝ってから採用する。

Stockfish は強さを測る外部の相手としてだけ使う（`apt-get install stockfish`）。コードも数表も取り込まない。
UCI_Elo の数字はコンピュータ同士の物差しで、人間のレーティングと同じではない。
