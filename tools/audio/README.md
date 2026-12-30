# 音の工房

曲と効果音をすべて Python で合成し、`public/assets/audio` へ書き出します。録音素材、音源集、既存の旋律は使っていません。

## 作り直す

```sh
pip install numpy scipy numba pillow            # pillow は図を描くときだけ。ほかに libmp3lame 入りの ffmpeg
python tools/audio/build.py                     # 全部（2並列で3〜4分）
python tools/audio/build.py --only rome_walk    # 名前か種類(bgm / jingle / sfx)で絞る。--list で一覧
python tools/audio/build.py --only bgm/castle   # 曲と効果音に同じ名前があるときは、種類も書く（castle は城の曲と、キャスリングの音）
python tools/audio/analyze.py                   # できた MP3 の音量、ピーク、継ぎ目、立ち上がり、合計サイズを検査
python tools/audio/analyze.py --score           # 楽譜の半音のぶつかりと、合成した旋律の音程を検査（約5分。後ろに曲名を書くとその曲だけ）
```

乱数の種は音の名前から決まるので、同じ環境なら何度作っても同じファイルになります。
確認した環境: Python 3.13、numpy 2.5、scipy 1.18、numba 0.68、ffmpeg 6.1。

## 隠した主題

ポーンが8つのマスを歩いて別の駒になるように、フランクは8つの街を旅します。音名も Do Re Mi Fa Sol La Si Do の8つ。
主題には「1段ずつ上がる8つの音」を隠してあります（`fcaudio/motifs.py`）。

- 旅のはじまり: 8段すべてを登りきる
- ローマの散歩: まだ Do と Re の2段だけ。3段目の手前で転がり落ちて遊ぶ
- 対局: 17小節目から1小節に1段ずつ登り、25小節目で高い Do に着く
- 城の門（`castle`）: 足あとのしるしが5つなので、登るのも Do から Sol の5段まで。ホルンが長い音で歌う。しるしがそろったときの `gate` も同じ5つの音で光る
- 城の上の一局（`terrace`）: 兄の節もフランクの節も、同じ2つの音（Do Si）から始まる。兄はそのまま下り、フランクは Do に戻って登る。まん中で、フランクは8段を登りきり、その間に兄は1オクターブ下りる
- ねこ（`cats`）: 同じ足どりを半音にすると、忍び足になる。ティトは、それを上下さかさまにしてからかう
- 次の街: バーリは Mi まで、ナポリは Fa まで…と1段ずつ伸ばす

## 次の街の曲を足す

街の音は、街ごとに1ファイル `fcaudio/cities/<街>.py` に書き、`python tools/audio/build.py --city <街>` で作る（書き方は `fcaudio/cities/__init__.py`）。
できるのは `public/assets/audio/<街>.json` と `<街>/`。街の `index.ts` に `audio: true` と書くと、着いたときに読まれる。検査は `FC_CITY=<街> python tools/audio/analyze.py`。
下の手順の 4〜6（`catalog.py` と `audio.ts` への追加）は、街の曲では要らない。

1. `fcaudio/songs/rome_walk.py` を写して `bari_walk.py` を作り、`RANKS_HERE` を 3 にする。足どり `city_hook(3)` は3小節になり、続く返事（`ANSWER_…`。クラリネットと、2回目のあとの口笛）に1小節ぶん重なる。返事を1小節に縮め、1小節うしろから始める。
2. 和音 `CH_A` などを、新しい段の音に合うように書き直す。`perform(…, "r.wh", …)` の `r.` は演奏の揺れの種なので、街ごとに変える。
3. 街の色は編成とリズムで出す。楽器は `strings.py`（ギター、マンドリン、ベース、ピチカート、ハープ）、`winds.py`（口笛、クラリネット、ホルン、ファゴット、チェロ、アコーディオン、弦）、`mallets.py`、`perc.py`（大太鼓とチェス時計も）、伴奏の型は `arrange.py` にある。響きは `Mix(…, room="courtyard")` が中庭、`room="hall"` が石の広間。
4. `fcaudio/catalog.py` の `BGM` に `Track("bari_walk", "bari_walk", quality=7.5, out_sr=24000)` を1行足す。`out_sr` は書き出すときだけ標本化周波数を落とす印で、11.5 kHz より上に音の無い曲なら、粗さはほぼ同じまま3割小さくなる。
5. `build.py --only bari_walk` のあと、`analyze.py` と `analyze.py --score` で確かめる。返事の重なりが残っていれば「音程の外れ」として見つかる。1曲で 0.5〜0.8 MB 増えるので、合計の上限 `BUDGET`（`analyze.py`、今は 8.1 MB）も広げる。
6. ゲーム側の `src/audio/audio.ts` の `BgmName` に名前を足す。

効果音は `fcaudio/sfx/` に `@sfx("名前", 鳴らすときの大きさ)` を付けた関数を1つ書けば登録されます。新しいファイルを作ったら、`sfx/__init__.py` の `load_all` にも足します。

## 鳴らすときの約束

- 曲も環境音も `source.loop = true` では繰り返さない。`loopLength` 秒ごとに、同じ音をもう1つ重ねて始める。1周のうしろに余韻（環境音は 0.06 秒のつなぎ）が付いているため。
- `match_calm` と `match_tense` は同時に始め、音量だけを入れ替える。長さも小節も和音も同じで、`gain` も必ずそろえる。
- `gate` には、門の沈むうなりと「ずん」が入っている。門の絵が動く長さ（`src/world/props.ts` の `SINK_SEC`、3.6 秒）に合わせてあるので、絵の長さを変えたら `jingles.py` の `sink` もそろえる。
- 展開した曲は1分で約 21 MB になる。場面ごとに読み、使い終えたら手放す。
- `gain` は、曲の音量つまみの初期値 0.8（実際は 0.8^1.6 倍）を掛けたあとで釣り合う値。`audio.ts` の音量の計算を変えたら `catalog.py` も見直す。

## 直したいとき

この音は耳ではなく、数値とスペクトログラムだけで調整しました。実機で聴いて気になったら、ここを変えます。

- 曲全体の大きさ: `catalog.py` の `gain`
- 楽器ごとの大きさ: 各曲の `mix.add(名前, 音, 大きさ, …)`
- 効果音の大きさ: `@sfx` の2つ目の値
