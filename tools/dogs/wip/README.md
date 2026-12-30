# 作りかけのファビオとアーレ — 引き継ぎ

2匹を、別々のチャットで並行して作っている。ここには、決まりと始め方。犬ごとの測りと言葉は `fabio.md` `ale.md`、
「どこまで・次にやること・残っているちがい」は設計書 `tools/dogs/<犬>.py` の頭の注釈にある。
手本の絵は公開しない決まりなので、ここには無い。本人だけが開けるページ「ファビオの手本」「アーレの手本」にある。

| | ファビオ | アーレ | まとめ役 |
|---|---|---|---|
| 枝 | `claude/fabio-3d` | `claude/ale-3d` | `claude/luca-3d`（2匹の出発点。ルカのチャット） |
| 設計書 | `tools/dogs/fabio.py` | `tools/dogs/ale.py` | |

## 始め方

```bash
[ -d node_modules ] || npm ci
uv venv --python 3.13 .cache/venv && uv pip install -p .cache/venv -r tools/requirements.txt
.cache/venv/bin/python tools/dogs/vault.py                    # 決定済みの3匹が、決まった版のままか
git apply tools/dogs/wip/<犬>.patch && git rm -q --cached tools/dogs/wip/<犬>.patch && rm tools/dogs/wip/<犬>.patch   # 名前の登録（dog.ts・looks.ts・viewer/dogs.ts）
# 手本のページのファイルを .cache/look/<犬>/ へ: src/tachi.png src/aruki.png kao.jpg ref/refs.json ref/s_*.png
.cache/venv/bin/python tools/dogs/build.py <犬> --draft && node tools/look/look.mjs compare <犬>
```

最後の compare と同じ数字（設計書の頭の注釈）が出れば、引き継ぎは成功している。`refs` をかけ直すのは、形が大きく変わってからでよい（`refs.json` は目で合わせ直してある）。

名前の登録を先に分けてあるのは、試験が、名前のある犬すべてのモデルを読むから。できあがったモデルを入れるまで、`npm test` は手もとの下書きで通す。

## 守ること

1. **決定済みの3匹（フランク・ダニエレ・ルカ）は1画素も変えない。** `build.py` は、この3匹を書きかえずに止まる（`vault.json`）。`tools/dogs/` か `src/characters/` の共通の所を直したら、コミットの前に必ず:
   ```bash
   for d in frank daniele luca; do .cache/venv/bin/python tools/dogs/build.py $d --check & done; wait
   for d in frank daniele luca; do node tools/look/look.mjs same $d; done
   .cache/venv/bin/python tools/dogs/vault.py
   ```
   こわれたら `vault.py restore <犬>`。控えは、git の決まった版と、本人だけが開けるページ「完成した犬の保管庫」にある。
2. 共通の道具に足すのは「書かなければ今までと同じ」項目だけ。もう1匹のチャットも同じファイルを触るので、ほかの行の並べかえや書き直しをしない。足した項目は、設計書の頭の注釈に書く。
3. 手本の絵と、手本が写った見くらべの絵は、コミットしない。`git add` はファイル名で。できあがる前の GLB（`--draft`）もコミットしない。
4. 触ってよい所: `tools/dogs/` `src/characters/` `viewer/` `tools/look/`、犬の試験（tests/unit の dogs・models・kennel・gait・walker、tests/e2e/viewer.spec.ts）、自分の犬の `public/assets/models/<犬>.glb` と `public/assets/portraits/<犬>_*.webp`、新しいファイル。
5. 触らない所: `src/chess` `src/lifting` `src/match` `src/game` `src/world` `src/ui` `src/core` `src/data` `src/styles`、`tools/chess` `tools/world` `tools/common` `tools/cats`、`src/characters/cat.ts` `alleyCats.ts`、`dev/`、`public/assets/fonts`、`.claude/skills/`、`docs/`、`README.md`。要るときは直さずに「本編へ頼むこと」として書きためる。
6. 本編の枝 `claude/youthful-rubin-u1o5a2` には push しない。プルリクエストは作らない。「フランクチェス」と、フランク・ダニエレ・ルカの見本ページは更新しない。
7. 見本ページの新しい字で書体の試験が落ちたら、書体を作り直さず、使える字に言いかえる（「茶」「灰」は無い）。
8. 2匹とも立つだけ（looks の `upright: true`）。歩く・走るはフランクとダニエレだけ、が本人の方針。

## できたら

本組み → 試験（`tsc`、`npm test`、`DOG=<犬> npm run e2e -- viewer`）→ 初見の目 → 本人だけが開ける「<犬>の見本」のページ → 本人の OK。
OK のあと: `vault.py add <犬> <決まった版>` と、`tools/look/look.mjs` の `DECIDED` に足す → 自分の枝に push → ルカのチャットへ1通。2匹を合わせて確かめ、本編へ渡すのはルカのチャットの役目。

## 2匹を合わせるとき（まとめ役）

`dog.ts` の `DogId`、`looks.ts` の `LOOKS`、`viewer/dogs.ts` の `SAMPLES` は、同じ所に1項ずつ足すので必ずぶつかる。両方を残せばよい（順番は frank・daniele・luca・fabio・ale）。
共通の道具は、5匹とも `--check` と `same` を通す。`f53bdc8` のあと2匹が足した項目は、いちど合わせて3匹が変わらないことを確かめてある。

本編の側で、いま分かっている失敗: `tests/unit/walker.test.ts` の「画面をたたけば…」が1つ（川辺の本屋台。`docs/ROME.md` の10節）。犬とは関係ない。
