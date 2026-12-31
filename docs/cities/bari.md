# 第1章 バーリ（ルカ）

作り方は making-cities スキル。物語の元は [STORY.md](../STORY.md)。ここに書いた数字と名前は出発点で、面白くなるなら変えてよい（わけを書く）。

**ひとことで**: 白い石と青い海。ボールが先、あいさつはあと。明るくて、少しせっかちな街。
**大会**: 初戦の日。旗はまだ少なく、みんなそわそわしている。

## かならず入れる

波打ちぎわのリフティング、とりかえっこ市場、聖ニコラ教会、海辺の城、食べ物4つ（下の表）、クイーンが飛び出してくるルカとの一局。

## 町割り

| 場所 | 名札 | 光 | 見える物 | 盤 |
|---|---|---|---|---|
| `lungomare` | 白い海岸通り / Lungomare | `day` | 北いっぱいに海。白い手すり、ふるい鉄の街灯の列、つり人の小舟。西に駅 | リフティング（床の盤なし） |
| `vecchia` | 白い迷路 / Bari Vecchia | `day` | 白い石灰の壁、アーチ、洗たく物、パスタを干す木の台。奥に聖ニコラ教会の正面。まん中の小さな広場が市場 | `pasta`（机）`mercato`（机、ニコラ）`chiesa`（床の盤） |
| `porto` | 夕方の古い港 / Porto Vecchio | `sunset` | 舟と網、たるの机、北に城の影と夕日の海 | `barca`（机。詰めチェス）`molo`（机、ルカ） |

西から東へ、海ぞいに一列。下は、歩ける範囲の下書き（plan.py の座標。x=東、y=北。変えてよい）:

| 範囲 | 持ち主 | x | y | 北に見える物 | `seen` に入れる場所 |
|---|---|---|---|---|---|
| `lungomare` | lungomare | −12〜12 | −3〜5 | 手すり（y 6）と海。駅は x −11 | lungomare |
| `vicolo` | vecchia | 11〜21 | −3〜2.75 | 白い壁と洗たく物（短い路地） | lungomare、vecchia |
| `vecchia` | vecchia | 20〜40 | −3〜8 | 白い家なみ（y 11〜）、x 27〜34 に教会 | vecchia |
| `arco` | porto | 39〜49 | −3〜2.2 | 屋根の下の暗い壁（光が替わる所） | vecchia、porto |
| `porto` | porto | 48〜68 | −3〜6 | 岸（y 7）と夕日の海、城の影は遠景 | porto |

`near`: lungomare–vecchia、vecchia–porto。海の水は `water` の色を青に。

## 用事

| id | kind | goal | 先に | 中身 |
|---|---|---|---|---|
| `ball` | lift | ルカとボールで遊ぼう | | 着くとボールが転がってきて、ルカが追いかけてくる。あいさつより先に「けって！」 |
| `swap` | play | 市場をのぞこう | ball | とりかえっこ市場（下） |
| `pasta` | puzzle `bari-1` | パスタの台の盤へ | swap | クイーンは、仲間に支えられると強い |
| `chiesa` | puzzle `bari-2` | 教会の前の盤へ | swap | 早く出たクイーンの、ねらいを知る（ルカが使う手） |
| `cat` | cat | 市場のねこと一局 | swap | ニコラ |
| `barca` | puzzle `bari-3` | 港の盤を見よう | swap | 取り合いの数を数える |
| `duel` | match | 港でルカと一局 | pasta, chiesa, cat, barca | 「ぼくのクイーン、すっごく速いよ！」 |

**とりかえっこ市場**: 台の上に、貝（ポーン1）、魚（ナイト3・ビショップ3）、カゴ（ルーク5）、大きなタコ（クイーン9）。「どっちが得？」に、大きなボタン3つ（左・右・おなじ）で答える。①貝4つとカゴ1つ（4 と 5）②魚3びきとタコ1ぱい（9 と 9。「おなじ」が正解）③タコ1ぱいとカゴ2つ（9 と 10）。まちがえても「おしい！ もう一度数えてみよう」。最後に、値打ちの表を画面に大きく1枚（手帳には入れない）。

**兄のうわさ**: 「ダニエレ？ 前に指したよ！ ずーっと、にこにこしてた」（世間話に）。

## 友だち: ルカ（1.30 m）

「ぼく」。声が大きく、思いついたらすぐ動く。負けても笑う。強さ `luca-story`、`bgm` は `bari_duel`（熱くなると `bari_duel_hot` が重なる）。
駒は赤いルーク。背が高いので、頭と耳が切れないか、会話・机・リフティングで見る。得意技はヘディング（`header`）。モデルの `special` の動きはフランクの写しなので、**頭で打つ動きを足せるとよい**（`tools/dogs/` はさわれないので、むずかしければ、球を頭の高さで返す見せ方だけにして、主のチャットへ書き送る）。

## リフティングの場所

`lungomare` の海ぎわ。白い石だたみに、うすい水の膜がときどき足もとまで来て引く（`parts` で、半透明の板1枚を奥から手前へ動かす。影とボールをかくさない明るさで）。はねる音は、水のときだけ `splash` を小さく重ねる。

## ねこ

| id | 名前 | もと・色 | 役 |
|---|---|---|---|
| `bari_nicola` | ニコラ | tito・`rust` | 市場の番。計算が早く、口も早い。一局の相手（`profile: 'tito'`） |
| `bari_polpo` | ポルポ | adriano・`smoke` | 舟の上の老いた漁師ねこ。`barca` の盤の前にいて、問題のことばを言う |

## 手帳

| id | 種類 | 名前 | 置く所 |
|---|---|---|---|
| `bari_focaccia` | gourmet | フォカッチャ・バレーゼ | 白い迷路のパン屋の窓 |
| `bari_orecchiette` | gourmet | オレキエッテ | パスタの台 |
| `bari_panzerotti` | gourmet | パンツェロッティ | 揚げ物の屋台 |
| `bari_sgagliozze` | gourmet | スガリオッツェ | 路地の大なべ |
| `bari_nicola_chiesa` | story | 聖ニコラ教会 | 教会の正面 |
| `bari_castello` | story | スヴェヴォ城 | 港から見る |
| `bari_lungomare` | story | 白い海岸通り | 手すりの前 |
| `bari_porto` | story | 古い港 | 舟のそば |
| `bari_pasta` | play | おばあちゃんのパスタ | 台の前。親指ではじくように、画面をはらって3つ作る |

## 音

曲（はじめの曲は、ローマに似て聞こえたので作り直した）: 歩く曲 `bari_walk` はイ短調・6/8 の速い踊り（`RANKS_HERE = 3`）、港は夕方のゆっくりした `bari_porto`、ルカとの一局は `bari_duel` と、重ねる `bari_duel_hot`。環境音: 波（新しく作る。`amb_river` を写し、ゆっくり寄せて引く形に）、かもめを少し。

## 変えたこと（わけ）

| はじめの案 | いま | わけ |
|---|---|---|
| 見取り図の遠景は場所ごと | `lungomare` の1枚を、昼の2か所で使う | 場所が替わっても、空と水平線がとぎれない |
| `arco` はまっすぐな通り | まん中でカメラを左から右へ振る | 横長の画面でも、昼の広場と夕方の港がいっしょに写らない |
| 港の出入り口は、両がわに柱 | 手前（南）の柱をなくし、上のはりだけ | 手前の柱が、紙のようにうすく見えて道をかくした |
| ポルポは、いすの上 | 地面にすわる（`seatY: 0`） | 背が高く、しっぽが盤の奥の段にかぶった |
| 市場の札は、画面のまん中 | 縦では店の下、横では右。カメラも寄る | 何を売っているか見ながら答えられる |
| 路地は幅 3 m、屋根の通りは 2.6 m | 5.75 m と 5.2 m。天井も 3.4 → 3.9 m | 本人が iPhone で「三つのエリアの入り口が狭くて入りにくい」。広場の南はし（y −3）とそろっていなかったので、何も無い所で見えない壁に当たっていた |
| ルカとは、話しかければいつでも「一局」できた | 詰めチェス3つとニコラの一局がすむまで、待ってもらう（`early`） | 本人の希望。どの街も同じ決まりにした |
| 海岸と港の光の絵は 2048 | 1536。長い岸壁を短く分け、すき間（8割が空き）をなくした | iPhone で絵が 93 MB になり、上限 90 MB をこえた。ぬり重ねの細かさは、前とほぼ同じ |

得意技のヘディングは、共通の部品の動きのまま（頭で打つ形に見える）。

## 遊ぶ流れと時間

着く → ボールをけり返す → リフティング → 市場 → 盤2つとねこ（順番は自由）→ 港の盤 → ルカと一局 → 赤いルークと切符 → 駅。
自分の手順（会話を読まずに送る）で、用事1つは30秒前後。人が読みながら遊んだ時間は、未検証。

## 出典（手帳と小話）

| 書いたこと | 出典 |
|---|---|
| オレキエッテの路地 | [italia.it](https://www.italia.it/en/puglia/bari/bari-vecchia) |
| フォカッチャ、パンツェロッティ、スガリオッツェ（聖ニコラの祭りの食べ物だったという話も） | [Air Dolomiti](https://www.airdolomiti.eu/destinations/bari/what-to-eat/bari-street-food)、[Italo](https://blog.italotreno.com/italia-da-mangiare/dove-mangiare-street-food-a-bari/) |
| 聖ニコラの骨（1087年、船乗りたち）と教会、サンタクロースのもと | [National Geographic](https://www.nationalgeographic.com/culture/article/holidays-saints-religion-tombs-burials)、[Wikipedia](https://en.wikipedia.org/wiki/Basilica_di_San_Nicola) |
| 海岸通りは1920〜30年代、街灯は197本といわれる（手帳では「200本近く」） | [FAI](https://fondoambiente.it/luoghi/lungomare-nazario-sauro-bari)、[The Wom](https://travel.thewom.it/italia/puglia/bari/lungomare-piu-lungo-ditalia.html) |
| 城は1131年にはじまると伝わり、1233〜40年にフェデリコ2世が建て直した | [文化省](https://cultura.gov.it/luogo/castello-svevo-di-bari)、[プーリアの美術館](https://museipuglia.cultura.gov.it/musei-puglia/castello-svevo-di-bari/) |
| 港の朝の魚市（方言の名前 N'derr'a la lanze） | [Do Eat Better](https://doeatbetterexperience.com/blog/nderr-la-lanze-bari-raw-fish/)、[Bari Experience](https://bariexperience.com/en/monumental-places/see-visit-porto-vecchio-molo-san-nicola-bari-puglia) |

「ニコラという名前が、いっぱいいる」は、市場のねこの軽口。手帳には書いていない。

## つぎの街へ

ここで分かったことは、making-cities スキルの「ローマとバーリで何度もつまずいた所」「本人が街を見て言ったこと」と map.md へ移した。

## でき具合

| | 状態 |
|---|---|
| 町割り・物語・形 | できた |
| 光（本番）・遠景（本番） | できた。歩きの描画は 20〜35回・5万〜9万三角、絵の持ち分は、作業場ではかっていちばん多い所で 83 MB（入口を広げる前は 90 MB で、本人の iPhone では 93 MB だった）。横長の画面で屋根の通りのまん中に立つと、昼の広場と夕方の港が両はしに少し見える |
| 音（曲4、波1） | できた。検査は通った。**耳では聞いていない** |
| 試験 | tsc と単体の全部（683）が通った。e2e は全部で 95。入口を通る試験だけ、読みこみを待たない書き方で1回落ち、直してからバーリの6本を通した |
| 見本ページ | [バーリの見本](https://claude.ai/artifact/1KZo191x3UBoXZixBYV9NB)（本人だけが開ける）。1回目の感想（入口・対局の条件）を直した。直したあとは、まだ遊んでもらっていない。本体のページにも入れた |
| 本人の iPhone での速さ | 前の版で、広場 61fps・港 60fps（2026-12-31）。広げたあとは未検証 |
