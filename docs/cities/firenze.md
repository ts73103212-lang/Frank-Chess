# 第3章 フィレンツェ（アーレ）

作り方は making-cities スキル。物語の元は [STORY.md](../STORY.md)。ここに書いた数字と名前は出発点で、面白くなるなら変えてよい（わけを書く）。

**ひとことで**: どこを見ても絵になる街で、絵の中へ入る。つれない芸術家と、少しずつ仲よくなる。
**大会**: 3試合目の日。橋の店先に旗、広場から遠い歓声。

## かならず入れる

**ランプレドット**と**ダビデ像**（どちらも本人の希望。像は丘の広場に、この世界らしく犬の姿で）、絵の中に入るしかけ、橋の上の対局、丘の夕焼けのリフティング。

## 町割り

| 場所 | 名札 | 光 | 見える物 | 盤 |
|---|---|---|---|---|
| `ponte` | 古い橋 / Ponte Vecchio | `day` | 小さな店がのる橋、川の光、よろい戸。奥に丸屋根。橋の南に子ぶたの像とランプレドットの屋台 | `ponte`（机、アーレ） |
| `uffizi` | 絵の回廊 / Loggiato | `day` | 長い柱の回廊、額縁の絵3枚、画架 | `quadro1` `quadro2` `quadro3`（机。絵の前）`bottega`（机、ペンネッロ） |
| `colle` | 見晴らしの丘 / Piazzale | `sunset` | 街と丸屋根の夕焼けの遠景、手すり、ブロンズ色のダビデ像 | なし（リフティング） |

**高さ**（本人の希望「橋のアーチ」。書き方は map.md「高さをつける」）: 橋は、まん中が 1.5 m ほど高いアーチ（登りきると、丸屋根が見える）。丘へは、広い石段と坂で 3 m ほど登り、いちばん上の平らな広場が、夕焼けのリフティングとダビデ像。

橋と回廊は歩いてつながる。丘へは、糸杉の暗い小道（光が替わる所）を通る。遠景は、丘の `far` に街ぜんたい（丸屋根・塔・川・橋）を。

## 用事

| id | kind | goal | 先に | 中身 |
|---|---|---|---|---|
| `meet` | talk | 絵を描く犬に話そう | | アーレは、画架から目を上げない。「勝ち負けより、美しい手が見たいな」 |
| `quadro1` | puzzle `firenze-1` | 1枚目の絵に入ろう | meet | せまい所でも、ナイトは跳べる |
| `quadro2` | puzzle `firenze-2` | 2枚目の絵に入ろう | meet | 動けない見はり（ピン） |
| `quadro3` | puzzle `firenze-3` | 3枚目の絵に入ろう | meet | 2手。ナイトが道を開ける |
| `cat` | cat | 弟子のねこと一局 | meet | ペンネッロ |
| `duel` | match | 橋の上で一局 | quadro1, quadro2, quadro3, cat | はじめて、アーレがこちらを見る |
| `ball` | lift | 丘の上へ行こう | duel | 「空に、一本ひいてみせよう」 |

**絵の中に入る**: 盤を調べると、額縁へカメラが寄り、白くなって、絵の色に替わる。盤の場面のあいだだけ、画面に色のフィルター（`parts` で、画面の上に重ねる半透明の色と、紙の目の絵。1枚め=青、2枚め=金、3枚め=ばら色）。解くと、街の色へもどる。盤と駒の見やすさを下げない濃さで。
**フォークとピン**のことば: 「1匹で、2つをねらう」「うしろの王さまが心配で、動けない」。
**兄のうわさ**: 「彼の手は、きれいすぎる。わざと弱く描いた絵みたいにね」。

## 友だち: アーレ（1.15 m）

「ぼく」。静かで、すこし気取っていて、美しい物にだけ正直。強さ `ale-story`。駒は紫のナイト。得意技は虹の軌道（`rainbow`。高く上がるので、丘の空を広くあける）。
足が長い。すわる高さは 0.105 m（`seatY`）の見こみ。ひざが机に入るなら、`bl.box` で少し高い机を置き、`foes` の数字で合わせる。

## リフティングの場所

`colle`。広い石の広場、手すりの向こうに夕焼けの街。まん中の奥 3 m より向こうにダビデ像（台ふくめて 4 m ほど）。虹のとき、空がいちばん明るい所を球が通る。床は明るい石にして、夕日の長い影を手前に落とさない。

## ねこ

| id | 名前 | もと・色 | 役 |
|---|---|---|---|
| `firenze_pennello` | ペンネッロ | tito・`white` | 画家の弟子。しっぽの先に絵の具。一局の相手（`profile: 'tito'`） |
| `firenze_cinzia` | チンツィア | adriano・`cream` | 橋の店番（世間話だけ。盤は `ponte` を使わず、店先の机を1つ） |

## 手帳

| id | 種類 | 名前 | 置く所 |
|---|---|---|---|
| `firenze_lampredotto` | gourmet | ランプレドット | 橋の南の屋台 |
| `firenze_gelato` | gourmet | ジェラート | 橋の店 |
| `firenze_schiacciata` | gourmet | スキアッチャータ | 回廊のそばの窓口 |
| `firenze_cantucci` | gourmet | カントゥッチ | アーレの画架のわき |
| `firenze_duomo` | story | ドゥオーモの丸屋根 | 橋の奥、丘からも |
| `firenze_ponte` | story | ヴェッキオ橋 | 橋のまん中 |
| `firenze_david` | story | ダビデ像 | 丘の広場。小話で、ここのは写しで、本物は美術館にあると教える |
| `firenze_uffizi` | story | ウフィツィの回廊 | 柱の列 |
| `firenze_porcellino` | play | 子ぶたの像 | 鼻をなでる。コインが下の格子に落ちたら、いいことがある（3回まで） |

## 音

曲: リュートふうのギターと弦（`RANKS_HERE = 5`）。3拍子で、短調の古い踊り。アーレとの一局には `firenze_duel` と `firenze_duel_hot`（game.md「音」）。環境音: `amb_river` を小さく、丘では `amb_wind` と遠い鐘。

## はじめの案から変えたこと

| はじめの案 | いま | わけ |
|---|---|---|
| 絵の中は、盤の場面に色のフィルターを重ねるだけ | 街をまるごとかくし、同じ絵を貼った大きなおわんの中に立つ（`src/cities/firenze/quadri.ts`）。解いている間も絵の中 | 「入った」と分かる。描く物が減るので、むしろ軽い。色のフィルターは、盤の見やすさのため、画面のふちだけにうすく |
| 丘へは、糸杉の暗い小道で光が替わる | 屋根のある古い市門で替わり、そのあとに糸杉の坂 | 屋根のある通りのほうが、昼と夕方がいっしょに写らない |
| 屋台は橋の南 | 着いてすぐの、橋の西の岸 | カメラは北を見るので、南に置くと写らない |
| 丘にも散歩の曲 | 同じ節をゆっくり弾いた `firenze_colle` | 夕焼けで、街の気分が変わる |

## 遊ぶ流れと時間

着く（橋の西の岸）→ 橋を登ってアーレに話す → 回廊で絵3枚とペンネッロ（順番は自由）→ 橋へもどって一局 → 門・坂・石段で丘の上 → リフティング → 紫のナイトと切符 → 駅。
人が読みながら遊んだ時間は、未検証。

## 出典（手帳と小話）

どれも、検索で出た要約で確かめた（ページの全文は読んでいない）。

| 書いたこと | 出典 |
|---|---|
| ランプレドット、丘のダビデ像は写し | [STORY.md](../STORY.md) の出典のとおり |
| ヴェッキオ橋: むかしは肉屋、16世紀の終わり（1593年の命令とされる）から金細工。上の通路は1565年 | [Visit Tuscany](https://visittuscany.com/en/attractions/ponte-vecchio)、[Smarthistory](https://smarthistory.org/ponte-vecchio-florence) |
| 丸屋根: ブルネレスキ、1420〜1436年、下から支える木の枠なし | [World History Encyclopedia](https://www.worldhistory.org/Filippo_Brunelleschi/)、[National Geographic](https://www.nationalgeographic.com/culture/article/140210-duomo-florence-brunelleschi-cathedral-architecture) |
| ウフィツィは「役所」。1560年にヴァザーリが建てはじめた | [ウフィツィ美術館](https://www.uffizi.it/en/pages/about-us)、[Italy Magazine](https://italymagazine.com/dual-language/why-are-they-called-uffizi) |
| ジェラートとブオンタレンティ（言い伝えなので「〜といわれる」） | [Florence Inferno](https://florenceinferno.com/the-invention-of-ice-cream-in-florence-history-and-legend) |
| カントゥッチ: 二度焼き、甘いワインにひたす | [Visit Tuscany](https://www.visittuscany.com/en/recipes/cantucci/)、[Wikipedia](https://en.wikipedia.org/wiki/Biscotti) |
| スキアッチャータ: 「押しつぶした」 | [Tasting Table](https://www.tastingtable.com/1060049/schiacciata-the-tuscan-flatbread-thats-sure-to-up-your-appetizer-game)、[MasterClass](https://www.masterclass.com/articles/schiacciata-recipe) |
| 子ぶたの像: 本当はイノシシ。鼻をなで、口からコインを格子へ落とす | [Visit Tuscany](https://www.visittuscany.com/en/attractions/porcellino-fountain-in-florence)、[Wikipedia](https://en.wikipedia.org/wiki/Loggia_del_Mercato_Nuovo) |

## つぎの街へ

高さ・曲・同時進行で、気づいたこと。

- **高さのしくみは、`GROUND` を先に書いておけば、取り込んだその日に動いた。** 町割りの数字を1つも直していない
- 坂は、はじめと終わりをまるめると自然に見える（`plan.py` の `dolce`。まん中は、平均の 1.25倍の急さになる）
- 階段の床と、上下の床を別の四角にすると、いちばん下と上の境に、段の高さの半分のすき間があく。下は `kit.steps` のふちでふさがるが、**上は自分で石を1本置く**（`colle.py` の `gradini`）
- 高い広場の南のはしに立つと、カメラは 8 m うしろ、つまり**下の庭の真上**まで下がる。庭の背の高い木は、カメラの前をふさぐ。広場の下の木は 3 m までにし、高い木は、カメラの通らない両はしへ
- 高い広場の南のふちの低い壁は、高さ 0.3 m まで。歩ける範囲も、ふちから 1 m 引っこめる。0.6 m の壁では、足もとがかくれた
- 広場のはしは、横長の画面で横も見る。北の手すりだけでは、東西の床が空中で切れて見えた
- 遠くの橋や岸の家を形で作るなら、`AREAS` の `reach` を、そこまでの距離より長く（40 → 95）。短いと、焼くときに捨てられる
- 街をかくす場面（絵の中など）は、`stage.world.group` と `app.props.group` の `visible` を切るだけでできる。高さ0の場所でなら、足した物の高さも考えなくてよい
- 輪唱にする節は、和音を先に「2小節おくれの自分」に合わせて選ぶと、一局の曲（追いかけ合い）がそのまま作れる
- 形を焼いたあと、`look/build.sh` をもう一度しないと、ゲームには前の形が出る
- 2街同時に進めて困ったのは、書体（`public/assets/fonts/`、`chars.txt`）だけ。漢字を足すたびに、取り込みでかならずぶつかる。相手の版を取って作り直せば直る。取り込む側で1回だけ作り直す決まりにすると、街のチャットは送らなくてすむ

## でき具合

| | 状態 |
|---|---|
| 町割り・物語・形・高さ | できた |
| 光・遠景 | 本番を焼いた。縦と横で、全部の場所のはしに立って見た |
| 重さ | 1こま 19〜43回・5.3万〜12.5万三角形。形と絵で 3.5 MB、音 1.9 MB。**iPhone での速さと、絵の MB は未検証** |
| 試験 | 型 OK。単体 752 通過。`e2e -- firenze cities` 10 通過。全体の e2e は 112 通過（落ちた物なし） |
| 見本ページ | https://claude.ai/artifact/NoGtr4D428Lqd62gzancV1 （本人だけが開ける）。感想待ち |
| 音（曲4、鐘1） | できた。検査は通った。**耳では聞いていない** |
