# 第6章 トリノ（ジャンルイジ）

作り方は making-cities スキル。物語の元は [STORY.md](../STORY.md)。ここに書いた数字と名前は出発点で、面白くなるなら変えてよい（わけを書く）。

**ひとことで**: 朝もやの王宮と、まばたきもしない番犬。あきらめないことを、静かに教わる街。
**大会**: 準決勝の日。街は落ち着いて見えるが、窓という窓に旗。
**むずかしさ**: 旅の後半。ここからは、ひと通りおぼえた人の相手。

## かならず入れる

8つの敷石を進む「ポーンの行進」、朝もやの王宮前の白いゴールの前のリフティング、喫茶店通り、アルプスの山なみ、牛の水飲み場、食べ物4つ。

## 町割り

| 場所 | 名札 | 光 | 見える物 | 盤 |
|---|---|---|---|---|
| `palazzo` | 王宮前の広場 / Piazza Reale | `morning` | 横に長い白い王宮、鉄のさくと門、8つの大きな敷石、白い線のゴール | `cancello`（机、ジャンルイジ） |
| `galleria` | ガラス屋根の喫茶店通り / Galleria | `day` | ガラスと鉄の屋根、喫茶店の窓、チョコレート屋 | `caffe`（机）`vetrina`（机、ビチェ） |
| `monte` | 川辺の丘 / Monte dei Cappuccini | `day` | 北にとがった塔（モーレ）と街、その向こうに雪のアルプス（遠景） | `belvedere`（床の盤）`fiume`（机） |

**高さ**（本人の希望「高低のあるマップ」。書き方は map.md「高さをつける」）: `monte` は、川岸から丘のてっぺんへ、つづら折りではなく、北へまっすぐ登る石段と坂（合わせて 4 m ほど、とちゅうに踊り場1つ）。登るほど、塔とアルプスが見えてくる。`fiume` の盤は下の川岸、`belvedere` の盤はてっぺんの平らな広場。王宮前の8つの敷石は、平らなまま。

朝もやは、`morning` の光と、遠景の白っぽい地平で出す（もやの板を重ねない。重いうえに、ちらつく）。`palazzo` と `galleria` の間は、建物の下の暗い通り。

## 用事

| id | kind | goal | 先に | 中身 |
|---|---|---|---|---|
| `marcia` | play | 8つの敷石を進もう | | ポーンの行進（下） |
| `guardia` | talk | 番犬に話しかけよう | marcia | 「……8つ目まで来た者は、ひさしぶりだ」 |
| `belvedere` | puzzle `torino-1` | 丘の上の盤を見よう | guardia | 8つ目のマスで、クイーンに |
| `caffe` | puzzle `torino-2` | 喫茶店の盤を見よう | guardia | クイーンより、ルークがいいとき |
| `fiume` | puzzle `torino-3` | 川辺の盤を見よう | belvedere | 3手。ポーンの行進 |
| `cat` | cat | 喫茶店のねこと一局 | guardia | ビチェ |
| `duel` | match | 王宮の門で一局 | caffe, fiume, cat | 追いつめても、あきらめない |
| `ball` | lift | ゴールを破ろう | duel | ゴールを守るジャンルイジ。救出（`rescue`） |

**ポーンの行進**: 番犬が、ゆっくり左右を見る（顔の向きと、足もとの光の帯で分かる）。こちらを見ていない間に画面をたたくと、1つ進む。見られている間に進むと「もどれ」と1つもどるだけ（はじめからにはしない）。8つ目で、胸の白いポーンが光る。番犬が見るすき間は、3回もどされたら長くする。
**兄のうわさ**: 「彼は、城の門の前で足を止めた。何かを、待つ目だった」。

## 友だち: ジャンルイジ（1.30 m）

「わたし」。口数は少なく、ひとことが重い。ほめるときは、ひとことだけ。強さ `gianluigi-story`（用意してあるが、強さの手ざわりは**未検証**。長引きすぎるようなら `patience` を小さく、と主のチャットへ）。駒は青いキング。得意技は、一度の救出（`rescue`）。

- モデルも会話の顔も、できている（`gianluigi`）
- 大型犬。机・会話のカメラ・歩く範囲を、いちばん背の高い犬（ルカ 1.30 m）と同じ気持ちで見る

## リフティングの場所

`palazzo` の白い線のゴールの前。相手のうしろ（奥 3 m より向こう）にゴールの枠を置く。床は灰色の大きな石に、白い線。朝の光で、影がやわらかいので、足もとの影が見えるか特に確かめる。

## ねこ

| id | 名前 | もと・色 | 役 |
|---|---|---|---|
| `torino_bice` | ビチェ | tito・`brown` | 喫茶店の看板ねこ。甘い物の話が止まらない。一局の相手。後半なので `profile` は `'adriano'` でもよい（もとの声と動きは tito のまま） |
| `torino_toretto` | トレット | adriano・`black` | 水飲み場の番。`fiume` の盤の前 |

## 手帳

| id | 種類 | 名前 | 置く所 |
|---|---|---|---|
| `torino_gianduiotto` | gourmet | ジャンドゥイオット | チョコレート屋 |
| `torino_bicerin` | gourmet | ビチェリン | 喫茶店の卓 |
| `torino_grissini` | gourmet | グリッシーニ | 窓辺のびん |
| `torino_agnolotti` | gourmet | アニョロッティ | 川辺の食堂の札 |
| `torino_palazzo` | story | 王宮 | 門のさく |
| `torino_mole` | story | モーレ・アントネッリアーナ | 丘から |
| `torino_toret` | story | 牛の水飲み場トレット | 1つ目の水飲み場 |
| `torino_alpi` | story | アルプスの山なみ | 丘の手すり |
| `torino_toret3` | play | 牛をさがせ | 3か所の水飲み場を全部見つける（`trip.flags` に数える） |

## 音

散歩の曲: **金管のひびき**（ホルンの合わせ、弱音器のトランペット、低い金管）と小太鼓の、まっすぐで品のよい行進。弦・ギター・マンドリン・アコーディオンは主役にしない（ほかの街の音）。朝もやの中で、遠くの楽隊が近づいてくるように始める。
ジャンルイジとの一局（`torino_duel` と `_hot`）: 時計のこち、こち。低い金管が同じ音のまま、びくとも動かず、その上の和音だけが、1つずつせまってくる。はじめから緊張させる（game.md「張りつめた曲の作り方」）。
`RANKS_HERE = 8` の主題は、8段すべてを登りきる、はじめての街。ただし足どりの節 `city_hook` をそのまま鳴らさず、ファンファーレの形に書きかえる。環境音: `birds_loop`、`amb_wind`。

**待つ間の絵**: 歩いてつながらない所へ移る場面を作るなら、丘を登る小さな登山電車の絵と「のぼっています…」のような、この街だけの物を出す。

## 作りながら変えたこと

| 変えたこと | わけ |
|---|---|
| 場所を4つにした（川岸 `riva` を `monte` から分けた） | 1か所の形と絵の上限におさめるため。丘を登る道は、`riva` の `piede` から切れ目なく続く |
| 王宮前と川辺を、路面電車でも行き来できるようにした（丘の盤のあとから） | 丘から王宮まで、歩くと約80 m もどることになる。はじめは歩いて登ってもらいたいので、電車はそのあと。待つ間は、窓の外を街と塔とアルプスが流れる、この街だけの絵（`tram.ts`） |
| 番犬は、行進と `guardia` のあと、一局の机の横へ移る | 門のまん中に立ったままだと、王宮の目玉（門と紋章）をかくす |
| 行進の見張りは、1往復 6.4 秒のうち約3分の1。一歩 0.56 秒 | はじめの案は、一息で8枚渡りきれてしまった |
| 喫茶店の盤（クイーンより、ルーク）は、丘より先でも解ける | 道の順に出会うので、もどらなくてよい |

**電車の落とし穴**: `moveTo` で場所を読んでいる間に、歩きの自動の記録（4秒ごと）が、行き先をもとの場所に書きもどすことがある。`tram.ts` は、移る前に `walking.hold()` で止めている。ほかの街の `moveTo` でも、読むのに時間がかかると起こりうる。

## 出典

- **王宮**: サヴォイア家の住まい（1865年まで）。門のさくはパラージョ・パラージの設計（1835〜39年）。1997年から世界遺産「サヴォイア王家の王宮群」。[arte.it](https://www.arte.it/luogo/palazzo-reale-torino-550) [italia.it](https://www.italia.it/it/piemonte/torino/palazzo-reale) [Musei Reali](https://museireali.beniculturali.it/en/royal-palace/)
- **モーレ**: 1863年に会堂（シナゴーグ）として着工、市が買い取って1889年に完成。167.5 m。いまは国立映画博物館。[museocinema.it](https://www.museocinema.it/en/museum-and-ma-prolo-foundation/mole-antonelliana)
- **丘の眺め**: モンテ・デイ・カップチーニから、モンヴィーゾ〜モンテ・ローザのアルプス。[telepass](https://moveo.telepass.com/torino-dallalto-10-punti-panoramici/) [immobiliare.it](https://www.immobiliare.it/news/vivere-a/torino/cosa-vedere-al-monte-dei-cappuccini-e-come-salire-244879/)
- **ビチェリン**: コーヒー・チョコレート・ミルクのクリームの3層。名前は「小さなグラス」。[italia.it](https://www.italia.it/en/piedmont/turin/caffe-al-bicerin)
- **ジャンドゥイオット**: 1865年のカーニバルでおひろめ。だれが発明したかは、説が分かれるので書かない。[italia.it](https://www.italia.it/it/piemonte/torino/cosa-fare/torino-e-il-cioccolato)
- **グリッシーニ**: 1679年ごろ、おなかの弱い王子のために宮廷のパン職人が焼いた、という言い伝え（「〜といわれる」と書く）。[guidatorino.com](https://www.guidatorino.com/?p=9744) [meetpiemonte.com](https://meetpiemonte.com/en?p=10935)
- **アニョロッティ**: 焼いた肉をつめる。`plin` は「つまむ」。[dissapore.com](https://www.dissapore.com/ricette/agnolotti-piemontesi/) [linkiesta.it](https://www.linkiesta.it/2020/12/gli-agnolotti-ai-tre-arrosti/)
- **ガラス屋根の通り**: ガッレリア・スバルピーナ（1874年、ピエトロ・カッレーラ）を下じきにした。[italia.it](https://www.italia.it/it/piemonte/galleria-subalpina)
- **トレット**: 「小さな牡牛」。緑の鋳鉄、800こ以上、1862年から。[idealista.it](https://www.idealista.it/news/node/183382) [guidatorino.com](https://www.guidatorino.com/?p=1408)
- **路面電車**: 絵の下じきは、サッシ＝スペルガ線の古い車両（1934年から）。本物は別の丘を登るので、名前は出していない。[Wikipedia](https://en.wikipedia.org/wiki/Sassi%E2%80%93Superga_tramway)

## でき具合

| | 状態 |
|---|---|
| 町割り・物語・形 | できた（最後の切符まで通した） |
| 光・遠景 | できた。本番の光4か所と遠景2枚。焼き直したら、`tools/world/cities/torino/shrink.py` で縮める |
| 大きさ | 絵の持ち分は、いちばん重い喫茶店通りで 84 MB（縮める前は 91 MB）。形と絵のファイルは合わせて約 4 MB。1こまは 42回・9.4万三角形まで |
| 音 | できた。散歩・一局・重ねの3つ。ほかの街との音色の差は、散歩が最小 2.0（バーリ）、一局が最小 1.9（ナポリ）。目安は 2 以上。耳では確かめていない |
| 試験 | `torino.test.ts` と `torino.spec.ts`。2026-12-31 に全部で単体 802、画面 125 が通った |
| 見本ページ | https://claude.ai/artifact/W4PWhy5nsy4RRDBYTdH1Cp （本人だけが開ける）。感想待ち |
| 未検証 | iPhone での速さ、音の聞こえ方、ジャンルイジの強さの手ざわり、行進のむずかしさ |

## つぎの街へ

- `moveTo` で別の場所へ移る前に `j.walking.hold()` を呼ぶ。読みこみ中に、4秒ごとの自動の記録が「前にいた所」を書きもどし、着いた先が元の場所になることがある（`tram.ts`）。共通の `journey.ts` の側で直すほうがよい。
- 店の奥の暗がりのように、せまいすき間からしか見えない面は、1枚の大きな面にしない。焼くときに「見えない面」として捨てられ、すき間から遠くの川が見えた。幅 12 cm ほどに分ける（`galleria.py` の `bottega`）。
- 遠景を焼くときの名前は `monte`（`torino_monte` ではない）。まちがえても下書きが残っているので気づきにくい。焼いたあとに日付と大きさを見る。
