# 素材の差し替えと作り直し

| 素材 | 置き場所 | 状態 |
|---|---|---|
| フランク | `public/assets/models/frank.glb` | **作り直した造形**。`tools/dogs/` が生成。いただいた手本（立ち姿3面・歩く姿3面）に、輪郭・色・顔つきを合わせてある |
| ダニエレ | `public/assets/models/daniele.glb` | **仮モデル**（尻尾だけ短くした）。`tools/characters/` が生成。題名画面と設定にも、仮だと書いてある |
| 駒 | `public/assets/models/pieces.glb`、真上表示の絵 `ui/pieces.webp` | 生成（`tools/pieces/`） |
| ローマの街 | `models/rome_garden.glb` `rome_alley.glb` `rome.json`、`textures/` | 生成（`tools/world/`） |
| 顔の表情・立ち絵 | `public/assets/portraits/` | いただいた絵を縮めたもの（`tools/art/`） |
| 曲・効果音 | `public/assets/audio/` | 合成（`tools/audio/`） |
| 書体 | `public/assets/fonts/` | Zen Maru Gothic から使う字だけ抜いたもの（`tools/fonts/`） |

## 犬のモデル

犬には2つの版がある。モデルに書いた番号（いちばん上の節の `extras.v`）を見て、`src/characters/create.ts` が合う動かし方を選ぶ。

| 版 | いまの犬 | ちがい |
|---|---|---|
| 2 | フランク | 止まると立ち、動くと4本足になる。毛は薄い層を重ねて描く。歩く動きはモデルに入れず、進んだ距離から実行時に作る（`furDog.ts` `gait.ts` `fur.ts` `eyes.ts`） |
| 1 | ダニエレ | 2本足のまま歩く。毛は絵だけ（`oldDog.ts` `materials.ts`） |

作り直した犬から順に2へ移す。最後の1匹が移ったら、`oldDog.ts` と `tools/characters/` はまるごと消せる。

### 犬を直す・ふやす

1. 寸法と色は `tools/dogs/<名前>.py` にまとめてある。新しい犬は `frank.py` を写して書きかえる。
   体の形（`sculpt.py`）、毛の流れと色分け（`groom.py`）、鼻・舌・まぶた・ペンダント（`parts.py`）はコーギー用なので、ほかの犬種では耳・口先・足の長さ・毛の長さの分だけ手を入れる
   絵と見くらべるときは、「横」と描かれた絵が真横とは限らないことに注意する（フランクの手本は、横の絵も16〜24度ほど前を向いていた）
2. 組み立てる。下書きは約15秒、仕上げは約50秒

   ```bash
   python tools/dogs/build.py frank --draft
   ```

3. 新しい犬は、目の色と耳の硬さを `src/characters/furDog.ts` の `SPECS` に足す
4. `npm run dev` のあと、次のページで四方から見る

   | 見たいもの | `http://localhost:5173/dev/dog.html` に付けるもの |
   |---|---|
   | 立ち姿と歩き | `?model=frank&act=stand,walk,run&views=front,q,side,back` |
   | 表情 | `?model=frank&zoom=head&views=front,q&mood=normal,smile,grin,joy,surprise,sad,think` |
   | 立つ→歩く、歩く→止まる | `?model=frank&act=start&t=0.4,0.5,0.6,0.7,0.8,1&views=side`（`act=stop` も） |
   | 毛の細かさと長さ | `?model=frank&layers=0,12,24&fluff=1.35` |

5. `npx vitest run tests/unit/models.test.ts` を回す。足りない骨・動き・重さの超過を、名前で教えてくれる
6. `npm run e2e -- walk measure` を回す。白い耳の左右と、足の滑りを測る

公開用の組み立て（`npm run build:artifact`）は、差し替えた GLB から自動で JSON に直す。手で変換する必要はない。

### 見本ページ（`viewer/`）

細かさ・毛の長さ・動きを切り替えて見くらべる、1匹だけのページ。ゲームと同じ庭・光・描き方を使う。

```bash
npm run viewer
```

```bash
npm run build:viewer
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

**重さ**: 1匹 2万三角形・1.6MB まで。フランクは 19,073 三角形・1.54MB で、ほぼ上限。
向きや形の差分は整数に縮めてある（glTF の標準の拡張 `KHR_mesh_quantization`）。

**骨の名前**（この名前で探す。ほかの骨が増えても構わない）

| 骨 | 使いみち | 版 |
|---|---|---|
| `head` `neck` | 視線。相手やカメラの方を向く | 1・2 |
| `jaw` `tongue` | 話すとき・笑うときに開く | 1・2（舌は1では任意） |
| `ear1_L/R` `ear2_L/R` | 根もとと先。気分と動きで揺れる | 1・2 |
| `foot_L/R` | 接地した足を床に留める。`root` の直下に置く | 1・2 |
| `tail1` `pendant` | 揺れ。1は `tail2` `tail3` も | 1・2 |
| `hips` `spine` `belly` `chest` | 立つ⇔4本足をつなぐ | 2 |
| `leg1/2_L/R` `arm1/2_L/R` `hand_L/R` | ひざ・ひじを解いて、足先を床に置く | 2 |
| `lidU/D_L/R` `brow_L/R` `lip_L/R` `lipj_L/R` | まぶた・まゆ・口角 | 2 |
| `teethU` `teethD` `tongue2` `tongueB` | 歯と舌先と、舌の根もと。口を少しだけ開けたときに、根もとを上に残して、すき間を見せない | 2 |

版2の骨は、立ち姿を基準に、どれも回っていない状態で書く（位置は足し算だけで求める）。

**動き（アニメーション）の名前**

| 種類 | 名前 |
|---|---|
| くり返し | `idle` `talk` `think` `wave` `sad` `ready` / 椅子の上: `sit_idle` `sit_think` `sit_happy` `sit_sad` `sit_bold` / 版1だけ: `walk` `run` |
| 1回きり | `cheer` `surprise` `kick_R` `kick_L` `miss` `special`（得意技） / 椅子の上: `sit_move`（駒を動かす） `sit_surprise` |

版1の `walk` と `run` は「左足の接地が 0、右足が半周ずれ」のその場歩き。前へ進む動きは入れない。

**いちばん上の節の `extras`**（Blender ならカスタムプロパティ）

| 名前 | 中身 | 版 |
|---|---|---|
| `v` | 版の番号。無ければ 1 | 2 |
| `height` | 身長(m) | 1・2 |
| `gait.walk.speed` `gait.run.speed` | 歩く・走る速さ(m/s) | 1・2 |
| `gait.*.cycle` `gait.*.duty` | 1周で進む距離(m)と、片足が接地している割合。**足が滑るかどうかは、ほぼ `cycle` で決まる** | 1 |
| `contact` | 動きが始まってから、ボールに触れる・駒を放すまでの秒数（`kick_R` `kick_L` `special` `sit_move`） | 1・2 |
| `quad` | 4本足の姿勢。胴の骨ごとの位置と向き、後ろ足・前足を置く所、駒の下がる所、鼻先の位置（`nose` = [高さ, 前]） | 2 |
| `fur` | 毛の長さの最大値(m)、1m あたりの UV の長さ、毛束の図が表す長さ | 2 |
| `eye` `brow` | 目玉の半径とまぶたの開き、まゆの位置 | 2 |

**材質の名前**で描き方が変わる

| 名前 | 版2 | 版1 |
|---|---|---|
| `fur` | メッシュは `body`。色の絵（2048）と毛束の図（1024）。頂点ごとの `_FUR` に、毛の流れ(xyz)と長さ(w) | 色の絵1枚（1024） |
| `hard` | メッシュは `accessory`。頂点色で、アルファがつや。革ひもは、4本足用の形（`quad`）も持つ | 頂点色。アルファがつや |
| `eye` | `eye_L` `eye_R`。本物の玉で、向きを変えて視線を作る | `eye_L` `eye_R`。UV は目の中心が (0.5, 0.5) |

## 顔の表情を足す（次の街の相手）

`tools/art/build.py` の `CAST` に名前を足して実行する。いただいた絵のフォルダは、読むだけで書き換えない。

```bash
python -I tools/art/build.py <絵のフォルダ>
```

`smile` `thinking` `check` `in-check` `win` `loss` の6枚を 384px に縮めて書き出す。左右反転はしない。
本気のダニエレ（`Daniele-EX`）も同じ手順で足せる。

## 作り直しに使う道具

ゲームを動かすだけなら要らない。街や犬を作り直すときだけ使う。

```bash
pip install bpy numpy scipy scikit-image numba pillow fonttools brotli
```

| 作るもの | 命令 | 目安 |
|---|---|---|
| フランク | `python tools/dogs/build.py frank` | 約50秒（`--draft` で約15秒） |
| ダニエレ（仮） | `python tools/characters/build.py daniele` | 約20秒 |
| 駒 | `python tools/pieces/build.py` | 1分ほど |
| ローマの街 | `tools/world/bakeall.sh`（光の焼き込み） | 4コアで15〜25分 |
| 遠景 | `python tools/world/panorama.py garden far` など | 数分 |
| 書体 | `python -I tools/fonts/build.py <ZenMaruGothic の ttf のフォルダ>` | 数秒 |
| 音 | [../tools/audio/README.md](../tools/audio/README.md) | 約2分 |

確認した環境は Python 3.13、bpy 5.3。看板の文字に使う書体（Limelight、Caveat Brush、Playfair Display SC、Zen Maru Gothic。すべて SIL OFL）は、
`tools/world/.cache/fonts` に置くか、環境変数 `FC_FONTS` で場所を渡す。できあがった街の絵には文字が焼き込まれているので、遊ぶときには要らない。

## 使っているもののライセンス

| もの | ライセンス | 入れ方 |
|---|---|---|
| three.js | MIT | プログラムの中 |
| Zen Maru Gothic | SIL Open Font License 1.1（`public/assets/fonts/OFL.txt`） | 使う字だけを抜いて同梱 |
| 曲・効果音・街・駒・犬のモデル | このリポジトリのプログラムで生成 | 外の素材は使っていない |
| 犬の絵（`portraits/`） | ご提供いただいた絵 | 縮小のみ |
