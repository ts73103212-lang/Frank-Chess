# 素材の差し替えと作り直し

| 素材 | 置き場所 | 状態 |
|---|---|---|
| フランク | `public/assets/models/frank.glb` | **作り直した造形**。`tools/dogs/` が生成。いただいた手本（立ち姿3面・歩く姿3面）に、輪郭・色・顔つきを合わせてある |
| ダニエレ | `public/assets/models/daniele.glb` | **作り直した造形**。フランクと同じ道具で、手本（立ち姿3面・歩く姿3面）に合わせてある |
| ルカ・ファビオ・アーレ・マルコ・リーノ・ジャンルイジ・アンドレア | `public/assets/models/<犬>.glb` | できている（見本ページで決定ずみ）。同じ道具で、手本（立ち姿3面）に合わせてある。**立つだけで、4本足の動きは持たない**。ゲームには、その犬の街を作るときに出す |
| ねこ（ティト、アドリアーノ、路地のねこ） | `public/assets/models/tito.glb` `adriano.glb` `cats.glb` | 生成（`tools/cats/`）。犬と同じ毛の描き方で、いすに座ったままの仕草だけを持つ。顔の小さな絵も、この3Dから撮ったもの |
| 駒 | `public/assets/models/pieces.glb`、真上表示の絵 `ui/pieces.webp` | 生成（`tools/pieces/`） |
| ローマの街 | `models/rome_<場所>.glb` 6つと `rome_map.json`（町割りと当たり判定）、`textures/rome_*` `pano_*` と床の絵 | 生成（`tools/world/`）。設計は [ROME.md](ROME.md) |
| 顔の表情・立ち絵 | `public/assets/portraits/` | 犬は、いただいた絵を縮めたもの（`tools/art/`）。ねこは3Dから撮ったもの |
| 夏のラジオ | 形は `src/world/radio.ts`（絵を読まず、頂点の色だけ）。会話の絵 `portraits/radio_smile.webp` は、その形を写したもの（`node tools/world/look/radio.mjs`） | 生成 |
| 曲・効果音 | `public/assets/audio/` | 合成（`tools/audio/`） |
| 書体 | `public/assets/fonts/` | Zen Maru Gothic から使う字だけ抜いたもの（`tools/fonts/`） |

## 犬のモデル

止まると立ち、動くと4本足になる。毛は薄い層を重ねて描く。歩く動きはモデルに入れず、進んだ距離から実行時に作る（`furDog.ts` `gait.ts` `fur.ts` `eyes.ts`）。

### 犬を直す・ふやす

手順・合格の線・数字の引き方は、スキル [`making-dogs`](../.claude/skills/making-dogs/SKILL.md) にまとめてある。新しいチャットでは、犬の名前を挙げて頼めば読み込まれる。
ここには、どこに何があるかだけを書く。

| 直すもの | 場所 |
|---|---|
| 形・毛・模様・色・4本足の姿勢・ペンダント | `tools/dogs/<犬>.py`（設計書）。新しい犬は、いちばん似た犬の設計書から `derive` して、ちがう所だけを書く |
| 組み立てる道具（どの犬にも共通） | `tools/dogs/` の残り。形 `sculpt.py` `implicit.py`、毛と色分け `groom.py`、目・口・歯 `parts.py`、ペンダント `pendant.py`、骨 `rig.py`、仕草 `clips.py` |
| 表情・瞳の色・まゆ・歩幅・耳の硬さ | `src/characters/looks.ts`（組み立て直さなくてよい） |
| 動かし方（どの犬にも共通） | `src/characters/furDog.ts` `gait.ts` `fur.ts` `eyes.ts` |
| 手本と見くらべる写真 | `node tools/look/look.mjs`（使い方は `help`）。できた絵は `.cache/look/`（git には入らない） |
| 見本ページの犬ごとの設定 | `viewer/dogs.ts` |

```bash
python tools/dogs/build.py frank --draft
```

- `--draft`（約15秒）は下書き。付けなければ本組み（約50秒）。**どちらも `public/assets/models/<犬>.glb` を書きかえる**
- `--check` は、組み立て直した結果が、いまの GLB と同じかだけを調べる（書きかえない）。共通の道具を直したら、決定済みの犬で回す
- 共通の道具や `src/characters/` を直したら、`node tools/look/look.mjs same frank` と `same daniele` で、決まった犬の見た目が1画素も変わっていないことを確かめる
- `npx vitest run tests/unit/models.test.ts` が、足りない骨・動き・重さの超過を、名前で教えてくれる
- いただいた手本の絵は、リポジトリに入れない（公開の場所なので）

公開用の組み立て（`npm run build:artifact`）は、差し替えた GLB から自動で JSON に直す。手で変換する必要はない。

### 見本ページ（`viewer/`）

細かさ・毛の長さ・動きを切り替えて見くらべる、1匹だけのページ。ゲームと同じ庭・光・描き方を使う。
どの犬のページにするかは `DOG` で選ぶ（書かなければフランク）。

```bash
npm run viewer
```

```bash
DOG=daniele npm run build:viewer
```

置き場所と同じ制限をかけて、電話の大きさで開いて確かめるところまでは、次の1行で済む。

```bash
node tools/look/look.mjs page daniele
```

`dist-viewer/` に書き出したものを、ゲームとは別のページとして置いている（→ [DESIGN.md](DESIGN.md) の「遊べるページの更新」）。

### Blender で手直しするとき

`frank.glb` は Blender で開ける（5.3 で確認。形・骨・19の動き・表情用の骨・色の絵がそろう）。ただし、**書き出したファイルをそのまま置き換えることは、まだできない。**

- 毛の流れと長さ（`_FUR`）は、Blender が読み込むときに捨てる
- 骨の基準の姿勢が、皮を張る姿勢（立ち姿と4本足の中間）に変わって書き出される。ゲームは立ち姿を基準にしている

手直しすると決めたら、「直した形と色だけを取り込み、骨・動き・毛の情報は元のまま残す」小さな道具を先に作る。
手直しした後に `build.py` を回すと上書きされるので、どちらを元にするかは犬ごとに決める。

### 約束

**向きと大きさ**: +Y が上、+Z が正面。足もとが原点。単位は m（フランクは頭のてっぺんまで 1.0、ダニエレは 1.1）。
`+X が本人の左`。**左右反転（マイナスの拡大率）で作らない**。フランクの白い毛は本人の右耳（−X 側）の先だけ。

**重さ**: 1匹 2万三角形・1.6MB まで。フランクは 19,073 三角形・1.54MB、ダニエレは 18,489 三角形・1.54MB で、ほぼ上限。ほかの5匹も 1.4〜1.55MB。
向きや形の差分は整数に縮めてある（glTF の標準の拡張 `KHR_mesh_quantization`）。

**骨の名前**（この名前で探す。ほかの骨が増えても構わない）

| 骨 | 使いみち |
|---|---|
| `head` `neck` | 視線。相手やカメラの方を向く |
| `jaw` `tongue` | 話すとき・笑うときに開く |
| `ear1_L/R` `ear2_L/R` | 根もとと先。気分と動きで揺れる |
| `foot_L/R` | 接地した足を床に留める。`root` の直下に置く |
| `tail1` `pendant` | 揺れ |
| `hips` `spine` `belly` `chest` | 立つ⇔4本足をつなぐ |
| `leg1/2_L/R` `arm1/2_L/R` `hand_L/R` | ひざ・ひじを解いて、足先を床に置く |
| `lidU/D_L/R` `brow_L/R` `lip_L/R` `lipj_L/R` | まぶた・まゆ・口角 |
| `teethU` `teethD` `tongue2` `tongueB` | 歯と舌先と、舌の根もと。口を少しだけ開けたときに、根もとを上に残して、すき間を見せない |

骨は、立ち姿を基準に、どれも回っていない状態で書く（位置は足し算だけで求める）。

**動き（アニメーション）の名前**

| 種類 | 名前 |
|---|---|
| くり返し | `idle` `talk` `think` `wave` `sad` `ready` / 椅子の上: `sit_idle` `sit_think` `sit_happy` `sit_sad` `sit_bold` |
| 1回きり | `cheer` `surprise` `kick_R` `kick_L` `miss` `special`（得意技） / 椅子の上: `sit_move`（駒を動かす） `sit_surprise` |

**いちばん上の節の `extras`**（Blender ならカスタムプロパティ）

| 名前 | 中身 |
|---|---|
| `v` | 約束の版の番号。いまは 2 |
| `height` | 身長(m) |
| `gait.walk.speed` `gait.run.speed` | 歩く・走る速さ(m/s) |
| `contact` | 動きが始まってから、ボールに触れる・駒を放すまでの秒数（`kick_R` `kick_L` `special` `sit_move`） |
| `quad` | 4本足の姿勢。胴の骨ごとの位置と向き、後ろ足・前足を置く所、駒の下がる所、鼻先の位置（`nose` = [高さ, 前]） |
| `fur` | 毛の長さの最大値(m)、1m あたりの UV の長さ、毛束の図が表す長さ |
| `eye` `brow` | 目玉の半径とまぶたの開き、まゆの位置 |

**材質の名前**で描き方が変わる

| 名前 | 中身 |
|---|---|
| `fur` | メッシュは `body`。色の絵（2048）と毛束の図（1024）。頂点ごとの `_FUR` に、毛の流れ(xyz)と長さ(w) |
| `hard` | メッシュは `accessory`。頂点色で、アルファがつや。革ひもは、4本足用の形（`quad`）も持つ |
| `eye` | `eye_L` `eye_R`。本物の玉で、向きを変えて視線を作る |

## 顔の表情を足す（次の街の相手）

名前を書いて実行すると、その犬の表情6枚と全身の絵だけを作る。いただいた絵のフォルダは、読むだけで書き換えない。

```bash
python -I tools/art/build.py <絵のフォルダ> Luca
```

名前を書かなければ、`CAST` の犬を全部作り直す。

`smile` `thinking` `check` `in-check` `win` `loss` の6枚を 384px に縮めて書き出す。左右反転はしない。
本気のダニエレ（`Daniele-EX`）も同じ手順で足せる。

## 作り直しに使う道具

ゲームを動かすだけなら要らない。街や犬を作り直すときだけ使う。Python は 3.13（bpy が版を選ぶ）。

```bash
uv venv --python 3.13 .cache/venv
```

```bash
uv pip install -p .cache/venv -r tools/requirements.txt
```

下の `python` は、`.cache/venv/bin/python` のこと。

| 作るもの | 命令 | 目安 |
|---|---|---|
| 犬 | `python tools/dogs/build.py frank`（`daniele`） | 約50秒（`--draft` で約15秒） |
| 駒 | `python tools/pieces/build.py` | 1分ほど |
| ローマの街 | `tools/world/bakeall.sh`（光の焼き込み。場所の名前を書けば、そこだけ） | 4コアで1か所 約15分 |
| 遠景 | `python tools/world/panorama.py garden far` など（`garden` `arena` `river` `terrace`） | 1枚 数分 |
| 書体 | `python -I tools/fonts/build.py <ZenMaruGothic の ttf のフォルダ>` | 数秒 |
| 音 | [../tools/audio/README.md](../tools/audio/README.md)（街の音は `--city <街>`） | 約2分 |
| バーリからの街 | スキル [`making-cities`](../.claude/skills/making-cities/SKILL.md)。`bash tools/world/setup.sh` で道具と書体をそろえ、`CITY=<街>` を付けて焼く | 1か所 約15分 |
| その街から始まる見本 | `VITE_START=<街> npm run build:artifact` → `dist-artifact/` | 1分ほど |

看板の文字に使う書体（Limelight、Caveat Brush、Playfair Display SC、Zen Maru Gothic。すべて SIL OFL）は、
`tools/world/.cache/fonts` に置くか、環境変数 `FC_FONTS` で場所を渡す。できあがった街の絵には文字が焼き込まれているので、遊ぶときには要らない。

## 使っているもののライセンス

| もの | ライセンス | 入れ方 |
|---|---|---|
| three.js | MIT | プログラムの中 |
| Zen Maru Gothic | SIL Open Font License 1.1（`public/assets/fonts/OFL.txt`） | 使う字だけを抜いて同梱 |
| 曲・効果音・街・駒・犬のモデル | このリポジトリのプログラムで生成 | 外の素材は使っていない |
| 犬の絵（`portraits/`） | ご提供いただいた絵 | 縮小のみ |
