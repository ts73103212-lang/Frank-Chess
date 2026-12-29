# 素材の差し替えと作り直し

**いまの3Dモデルは、フランクもダニエレも仮モデル**（プログラムで生成）。
題名画面と設定にも「仮のモデルです」と出している。本番のモデルができたら、同じ名前のファイルを置き換えるだけで入れ替わる。

| 素材 | 置き場所 | 状態 |
|---|---|---|
| 犬 | `public/assets/models/frank.glb` `daniele.glb` | **仮**。`tools/characters/` が生成 |
| 駒 | `public/assets/models/pieces.glb`、真上表示の絵 `ui/pieces.webp` | 生成（`tools/pieces/`） |
| ローマの街 | `models/rome_garden.glb` `rome_alley.glb` `rome.json`、`textures/` | 生成（`tools/world/`） |
| 顔の表情・立ち絵 | `public/assets/portraits/` | いただいた絵を縮めたもの（`tools/art/`） |
| 曲・効果音 | `public/assets/audio/` | 合成（`tools/audio/`） |
| 書体 | `public/assets/fonts/` | Zen Maru Gothic から使う字だけ抜いたもの（`tools/fonts/`） |

## 犬のモデルを差し替える

1. 下の約束を満たす GLB（glTF 2.0）を書き出し、`public/assets/models/frank.glb` を置き換える
2. `npx vitest run tests/unit/models.test.ts` を回す。足りない骨・動き・重さの超過を、名前で教えてくれる
3. `npm run dev` のあと `http://localhost:5173/dev/viewer.html?model=frank&views=front,q,side,back` で四方から見る。
   動きは `&anim=walk&t=0,0.12,0.24,0.36&strip=1`、顔は `&zoom=head`
4. `npm run e2e -- walk measure` を回す。白い耳の左右と、足の滑りを測る

いまの GLB も標準の形式なので、Blender で開いて骨組みの下敷きにできる。
公開用の組み立て（`npm run build:artifact`）も、差し替えた GLB から自動で作られる。手で変換する必要はない。

### 約束

**向きと大きさ**: +Y が上、+Z が正面。足もとが原点。単位は m（フランクは頭のてっぺんまで 1.0、ダニエレは 1.1）。
`+X が本人の左`。**左右反転（マイナスの拡大率）で作らない**。フランクの白い毛は本人の右耳（−X 側）の先だけ。

**骨の名前**（この名前で探す。ほかの骨が増えても構わない）

| 骨 | 使いみち |
|---|---|
| `head` `neck` | 視線。相手やカメラの方を向く |
| `jaw`（`tongue` は任意） | 話すとき・笑うときに開く |
| `ear1_L/R` `ear2_L/R` | 根もとと先。気分と動きで揺れる |
| `foot_L` `foot_R` | 接地した足を床に留める。**足首ではなく、親をたどっても動かない骨の直下**に置く（いまは `root` の直下） |
| `tail1`〜`tail3` `pendant` | 揺れ |

**動き（アニメーション）の名前**

| 種類 | 名前 |
|---|---|
| くり返し | `walk` `run` `idle` `talk` `think` `wave` `sad` `ready` / 椅子の上: `sit_idle` `sit_think` `sit_happy` `sit_sad` `sit_bold` |
| 1回きり | `cheer` `surprise` `kick_R` `kick_L` `miss` `special`（得意技） / 椅子の上: `sit_move`（駒を動かす） `sit_surprise` |

`walk` と `run` は「左足の接地が 0、右足が半周ずれ」のその場歩き。前へ進む動きは入れない。

**いちばん上の節の `extras`**（Blender ならカスタムプロパティ）

```json
{
  "height": 1.0,
  "gait": {
    "walk": { "speed": 1.15, "cycle": 0.4762, "duty": 0.42 },
    "run":  { "speed": 2.6,  "cycle": 0.85,   "duty": 0.30 }
  },
  "contact": { "kick_R": 0.2, "kick_L": 0.2, "special": 0.46, "sit_move": 0.42 }
}
```

- `cycle` … 1周（左右1歩ずつ）で進む距離(m)。**足が滑るかどうかは、ほぼこの値で決まる**
- `duty` … 1周のうち、片足が接地している割合
- `contact` … 動きが始まってから、ボールに触れる・駒を放すまでの秒数

**材質の名前**で描き方が変わる

| 名前 | 描き方 |
|---|---|
| `fur` | 色の絵1枚。逆光で輪郭が光り、日かげで暗くなる |
| `hard` | 頂点色。アルファがつや。鼻・革ひも・ペンダント |
| `eye` | 絵を使わず計算で描く。メッシュは `eye_L` `eye_R` に分け、UV は目の中心が (0.5, 0.5)。まばたき・視線・表情はここで付く |
| それ以外 | GLB に書いた材質のまま（日なた・日かげの変化は付かない） |

**重さ**: 1匹 2万三角形・1.6MB まで。色の絵は 1024×1024 が目安。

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
| 犬 | `python tools/characters/build.py frank daniele` | 数分 |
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
| 曲・効果音・街・駒・仮モデル | このリポジトリのプログラムで生成 | 外の素材は使っていない |
| 犬の絵（`portraits/`） | ご提供いただいた絵 | 縮小のみ |
