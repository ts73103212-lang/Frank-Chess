# 第2章 ナポリ（ファビオ）

作り方は making-cities スキル。物語の元は [STORY.md](../STORY.md)。ここに書いた数字と名前は出発点で、面白くなるなら変えてよい（わけを書く）。

**ひとことで**: 洗たく物と大声と、火山の見える湾。ばらばらの仲間が、ひとつのチームになる街。
**大会**: 2試合目の日。バルコニーに旗が増え、窓からラジオの声。

## かならず入れる

**青の洞窟**（本人の希望。遠くに見えるしかけでよい）、目かくしで2頭の馬の間を歩く遊び、卵城での対局と「王さまを城に入れる」手、食べ物4つ。
青の洞窟はポンペイではなくカプリ島にある。望遠鏡で、左にヴェスヴィオ山とポンペイ、右にカプリ島の洞窟、と見せる。

## 町割り

| 場所 | 名札 | 光 | 見える物 | 盤 |
|---|---|---|---|---|
| `spacca` | 下町の一本道 / Spaccanapoli | `day` | 奥までまっすぐの細い道。頭の上に洗たく物と旗。ピザ窯の火、パイ屋、お守りの屋台 | `forno`（机、ペッペ）`cortile`（机、チーロ） |
| `plebiscito` | 馬の広場 / Piazza del Plebiscito | `day` | 半円の柱の列と丸屋根の教会、馬の像2つ | `cavallo`（床の盤）`capitano`（机、ジェンナロ） |
| `ovo` | 卵城 / Castel dell'Ovo | `sunset` | 海の上の城へ渡る石の橋、城の大きな門、望遠鏡。遠景にヴェスヴィオ山とカプリ島 | `torre`（机、ファビオ） |

`spacca`（駅は南の端）→ `plebiscito` → 城の門の下の暗い通り → `ovo` の見晴らし台。
下町の一本道は、**細く見せるだけ**。歩ける幅は 5 m 以上（バーリで、本人が「入り口が狭くて入りにくい」）。暗い通りは、バーリの `arco` と同じ形で。

## 用事

| id | kind | goal | 先に | 中身 |
|---|---|---|---|---|
| `team` | talk | ファビオの話を聞こう | | 「試合だってのに、3匹足りねえ」。仲間のねこ探し |
| `forno` | puzzle `napoli-1` | ピザ窯の前の盤へ | team | ペッペ。小さなポーンが、クイーンを支える |
| `cortile` | puzzle `napoli-2` | 中庭の盤を見よう | team | チーロ。キングも仲間 |
| `cavallo` | puzzle `napoli-3` | 馬の像の前の盤へ | team | キャスリングが、そのままメイトになる |
| `cat` | cat | ジェンナロと一局 | team | 副キャプテン。「おれに勝ったら、もどってやる」 |
| `ball` | lift | みんなで輪になろう | forno, cortile, cavallo, cat | 3匹がそろい、街のみんなが輪になる |
| `duel` | match | 卵城で一局 | ball | 城の門の前で「王さまは、城に入れとけ」 |

目かくし歩きは、用事ではなく、広場のお楽しみ（手帳の play のほかの、おまけ）。望遠鏡は `ovo` の物。

**目かくし歩き**: 画面を暗くし、足音と鈴の音だけ。フランクはまっすぐ歩いているつもりで、少しずつ左右にそれる。画面の左右をたたいて直す。15秒。通れたら、拍手。
**兄のうわさ**: 「あいつは強え。でもな、まだ何か、かくしてやがる」。

## 友だち: ファビオ（1.0 m）

「おれ」。口は悪いが、仲間のことをいちばんに考える主将。3匹の仲間（盤2つとジェンナロ）がもどり、輪のリフティングがすむまで、一局は待ってもらう（`early`）。強さ `fabio-story`（早くキャスリングする）。駒は銀のルーク。得意技は吸収（`absorb`）。
すわる途中（0.4〜0.6秒）に、右手が口の前を通る。カメラを引くか、幕の間にすわらせる。

## リフティングの場所

`plebiscito` の2頭の馬の間。灰色の大きな石だたみ。3匹のねこと鳩が、3.2 m より外で輪になって見物する（ねこは `parts` で、`strays` と同じ寝そべり・すわりの形を並べる）。ラリーが続くと、旗が大きくゆれる。

## ねこ（3匹とも、仲間）

| id | 名前 | もと・色 | 役 |
|---|---|---|---|
| `napoli_gennaro` | ジェンナロ | adriano・`tuxedo` | 副キャプテン。守りの名人。一局の相手（`profile: 'adriano'`） |
| `napoli_ciro` | チーロ | tito・`black` | 歌がうまい。中庭の盤 |
| `napoli_peppe` | ペッペ | tito・`cream` | ピザに夢中。窯の前の盤 |

## 手帳

| id | 種類 | 名前 | 置く所 |
|---|---|---|---|
| `napoli_margherita` | gourmet | ピッツァ・マルゲリータ | 窯の前 |
| `napoli_sfogliatella` | gourmet | スフォリアテッラ | パイ屋の窓 |
| `napoli_baba` | gourmet | ババ | 広場のカフェ |
| `napoli_taralli` | gourmet | タラッリ | 海ぞいの屋台 |
| `napoli_vesuvio` | story | ヴェスヴィオ山とポンペイ | 望遠鏡（左） |
| `napoli_ovo` | story | 卵城 | 城の門 |
| `napoli_plebiscito` | story | プレビシート広場 | 馬の像 |
| `napoli_azzurra` | story | 青の洞窟 | 望遠鏡（右）。岩かげの入口から、青い光がもれる絵 |
| `napoli_corno` | play | 赤い角のお守り | 屋台・窓・ねこの首など、道の3か所にかくれた角を見つける |

望遠鏡は、丸い窓の中の横長の絵1枚（`napoli_golfo.webp`、2048×512、72 KB。`tools/world/cities/napoli/golfo.py` で描く）を左右に動かす。左のはしに山とポンペイ、右のはしに青く光る洞窟。

**夏のラジオ**（`radio`。2026-12-31 に、主のチャットで足した）: 下町の一本道の入り口、東の壁ぎわ（丸いすの上）。声と、フランクのひとことは `index.ts`。

## 音

曲（「どの街もほとんど同じに聞こえる」との感想で、2回作り直した）: 歩く曲 `napoli_walk` は、街角の手回しピアノ（少し狂った弦が、うなる）の揺れる歌。まん中は短調で、ふるえるマンドリンの二重唱。ギター・口笛・タンバリンは使わない。卵城は夕方の舟歌 `napoli_ovo`、ファビオとの一局 `napoli_duel` は、はじめから張りつめた曲（手回しピアノの低い刻みが半音だけのぞき、上で同じ音がふるえつづける。まん中は低音が1段ずつ登って壁になる）で、勝負がせまると `napoli_duel_hot` が重なる。環境音: `amb_square`、窓のラジオ `radio_murmur`、しずかな湾 `napoli_sea`。目かくし歩きの鈴 `napoli_bell`。

## 変えたこと（わけ）

| はじめの案 | いま | わけ |
|---|---|---|
| 手帳の「ヴェスヴィオ山」は望遠鏡だけ | 見晴らし台からながめても書ける | 山は遠景にも大きく見えるので、見えた所で書きたい |
| 赤い角は、屋台・窓・ねこの首 | 屋台・バルコニーから下りたカゴ・中庭の門の柱 | ねこの見た目は変えない決まり。カゴは、ナポリらしい見せ場にもなる |
| 見物はねこ3匹と鳩 | 町のねこもまじった5匹 | 輪に見える数。盤の3匹は、用事がすむと盤のそばに残る |
| 目かくし歩きは音だけ | 足あとと、鈴の波紋も見える | 音を出さずに遊ぶ人にも分かる |
| 光の絵は6枚とも 2048 | 細かい4枚は 1536（焼いた元の絵から縮めた） | 馬の広場で、絵の持ち分が 93 MB になり、上限 90 MB をこえた。いまは 83 MB |
| お守りの屋台は奥行き 0.8 m | 0.66 m、ひさしも短く | 歩くカメラが上を通るとき、赤い屋根がフランクをかくした |

## 出典（手帳と小話）

| 書いたこと | 出典 |
|---|---|
| 目かくしで2頭の馬の間をぬける遊び | [Napoli Sotterranea](https://www.napolisotterranea.org/en/the-well-known-legend-of-piazza-del-plebiscito/)、[napolike](https://www.napolike.it/piazza-del-plebiscito-napoli) |
| 広場と、柱の列の教会（サン・フランチェスコ・ディ・パオラ聖堂）、19世紀のはじめ | [Wikipedia](https://en.wikipedia.org/wiki/San_Francesco_di_Paola,_Naples)、[italia.it](https://www.italia.it/en/campania/naples/piazza-del-plebiscito) |
| 卵城の名前と、卵の言い伝え | [ナポリ市](https://www.comune.napoli.it/flex/cm/pages/ServeBLOB.php/L/EN/IDPagina/4867)、[Wikipedia](https://en.wikipedia.org/wiki/Castel_dell%27Ovo)、[Lonely Planet](https://www.lonelyplanet.com/points-of-interest/castel-dellovo/422523) |
| ナポリの岸からカプリ島が見える | [SkylineWebcams](https://www.skylinewebcams.com/webcam/italia/campania/napoli/napoli-penisola-sorrentina.html) |
| 青の洞窟（カプリ島。水の下からの光、入口は高さ約1 m） | [Wikipedia](https://en.wikipedia.org/wiki/Blue_Grotto_(Capri))、[Lonely Planet](https://www.lonelyplanet.com/points-of-interest/grotta-azzurra/1015465) |
| 79年の噴火とポンペイ | [UNESCO](https://whc.unesco.org/en/list/829)、[HISTORY](https://www.history.com/articles/pompeii) |
| マルゲリータの名前（うたがう説もあるので「〜といわれる」） | [National Geographic](https://www.nationalgeographic.com/history/history-magazine/article/pizza-margherita-may-be-fit-for-a-queen-but-was-it-named-after-one) |
| ピザは60〜90秒で焼く（待ち画面のことば「九十秒で 焼けるそうです」） | [ナポリピッツァ協会の規則](https://www.pizzanapoletana.org/public/pdf/Disciplinare_AVPN_2022.pdf)、[Fanpage](https://www.fanpage.it/napoli/pizza-napoletana-forno-legna/) |
| ババ、もとはポーランドの王さま | [Gambero Rosso](https://www.gamberorossointernational.com/?p=363278)、[カンパニア州](https://agricoltura.regione.campania.it/Tipici/tradizionali/baba.htm) |
| スフォリアテッラ、修道院で生まれた | [Atlas Obscura](https://www.atlasobscura.com/foods/sfogliatella)、[カンパニア州](https://agricoltura.regione.campania.it/tipici/tradizionali/sfogliatella.htm) |
| タラッリ、あまったパン生地にラードとこしょう | [Gambero Rosso](https://www.gamberorosso.it/notizie/storie/taralli-pugliesi-e-napoletani-storia-caratteristiche-e-differenze/) |
| 赤い角、もらうほうがよい | [greenMe](https://www.greenme.it/lifestyle/costume-e-societa/cornetto-napoletano-origini-simbologia-e-storia-del-famoso-amuleto-portafortuna/)、[Geopop](https://www.geopop.it/perche-il-cornetto-napoletano-porta-fortuna-ed-e-a-forma-di-peperoncino-il-significato-del-simbolo-storia/) |
| スパッカナポリ（町をまっすぐ割る道） | [Wikipedia](https://en.wikipedia.org/wiki/Spaccanapoli_(street)) |

ピザを8つに切る話、ラジオの話は、ねことファビオの軽口。手帳には書いていない。

## つぎの街へ

- 3か所が一度に読まれる所（まん中の広場）で、絵の持ち分が一番多くなる。焼く前に、記録の「平均 px/m」が 50 をこえる絵は 1536 で足りる。焼いたあとでも、`tools/world/.cache/<街>/` の PNG から縮められる（焼き直しはいらない）。
- 本番の光は、いまの作業場では1か所 7〜9分だった。

## でき具合

| | 状態 |
|---|---|
| 町割り・物語・形 | できた |
| 光（本番）・遠景（本番） | できた。歩きの描画は 22〜64回・5万〜18万三角、絵の持ち分は作業場ではかって、いちばん多い馬の広場で 83 MB。旗と布は下町で 1,509三角（目安 1,200 を少しこえる）。街のファイルの合計 4.8 MB |
| 音（曲4、海、鈴） | できた。検査は通った。曲は**本人 OK（12-31「素晴らしい。これでOK」）** |
| 試験 | 会話と走る速さを直した版で、単体の全部（715）と e2e の全部（105。うちナポリ9）が通った。そのあと「高さのある地図」を取り込み、tsc と単体（724）が通った。本体に取り込んだあと、e2e の全部（106）も通った |
| 見本ページ | [ナポリの見本](https://claude.ai/artifact/L1S13yn23Pe5iBRGiPifkj)（本人だけが開ける）。会話と走る速さを直した版 |
| 本人の iPhone での速さ | 街歩きは「快適に歩ける」。馬の広場の会話は 60〜62fps・33回・12.6万三角・83 MB。ただし出だしは 17fps（「10fps になる時があった」）。共通の部品を直した。**直したあとの会話の速さは未検証** |
| 本人の感想（2026-12-31） | 「街は快適に歩ける」「目隠し歩きは楽しいね、難しくないよ」「走った速度は1.4倍が最適。これで速さの調整は完了」 |
