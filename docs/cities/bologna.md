# 第4章 ボローニャ（マルコ）

作り方は making-cities スキル。物語の元は [STORY.md](../STORY.md)。ここに書いた数字と名前は出発点で、面白くなるなら変えてよい（わけを書く）。

**ひとことで**: 赤れんがと柱の回廊と、おいしいにおい。声だけの大きな犬に、おやつをゆずるところから始まる。
**大会**: 決勝トーナメントの最初の日。負けたら終わり。市場の客も、試合の話ばかり。

## かならず入れる

声だけで登場するマルコ（ささやきの丸天井）、柱の回廊の下のリフティング、二本の塔の下の対局、「ゆずると、もっと良い物が返ってくる」流れ、食べ物4つ。

## 町割り

| 場所 | 名札 | 光 | 見える物 | 盤 |
|---|---|---|---|---|
| `portici` | 柱の回廊 / I Portici | `day` | 赤とオレンジの壁、どこまでも続くアーチ。すみに、ささやきの丸天井。運河の見える小窓 | `voltone`（机） |
| `mercato` | 食べ物の市場 / Quadrilatero | `day` | せまい通りに、ハム・チーズ・パスタの店先、色の日よけ、つるした旗 | `salumi`（机）`banco`（机、モルタ） |
| `torri` | 二本の塔 / Le Due Torri | `sunset` | 高い塔とかたむいた塔（下のほうだけ形。上は遠景）、ネプチューンの噴水 | `torre`（床の盤）`tavolone`（机、マルコ。大きな木の食卓） |

**高さ**（本人の希望。書き方は map.md「高さをつける」）: 回廊の片側は、丘の上の聖堂へ登る、本物の長い回廊をまねた、ゆるい石段の登り（2 m ほど。登った先に、街を見おろす小窓か丸天井）。塔の広場には、低い段の上に大きな食卓。塔の上まで登る案は、別の場所を `moveTo` でつなげば作れる（作るなら、広さは小さく）。

赤れんがの素材を街のファイルで足す。塔の高さは見せ方で: 縦の画面では `lift` を 2 にし、上は遠景の絵へつなぐ。塔への道は、低いアーチの下（光が替わる所）。

## 用事

| id | kind | goal | 先に | 中身 |
|---|---|---|---|---|
| `voce` | play | 声のするほうへ | | 丸天井のすみで耳をすますと、向かいのすみから「……腹が、へった」。フォカッチャを1つ、ゆずる |
| `voltone` | puzzle `bologna-1` | 回廊の盤を見よう | voce | 大きな駒を、さし出す |
| `salumi` | puzzle `bologna-2` | 肉屋の前の盤へ | voce | さし出して、にげ道をふさいでもらう |
| `cat` | cat | 市場のねこと一局 | voce | モルタ |
| `ball` | lift | 回廊でボールを蹴ろう | voltone | マルコが、はじめて姿を見せる。天井が低い |
| `torre` | puzzle `bologna-3` | 塔の下の盤を見よう | ball | 門をこじあける |
| `duel` | match | 塔の下で一局 | torre, salumi, cat | 食卓で。おしげもなく駒を捨ててくる |

**ゆずりっこ**: フォカッチャ → チーズ → パスタの包み → 大きな食卓のまん中の席。詰めチェスを解くたびに、ゆずった物が、もっと良い物になって返ってくる（せりふと、手に入れた物の札だけでよい）。「先に、さし出す。あとで、もっと大きくなって返ってくる」が、この章の戦術。
**兄のうわさ**: 「借りは返す男だ。だが、あいつに本気を借りたことは、まだねえ」。

## 友だち: マルコ（1.25 m）

「おれ」。大きな声、大きな笑い、義理がたい。食べ物の話が多い。強さ `marco-story`。駒は深紅のビショップ。得意技は低弾道（`bullet`）。

- すわる途中に、右手が口の前を通る（ファビオと同じ）
- はじめは声だけなので、`stand[0]` は丸天井のかげの、歩いて行けるが見えない所に。姿が見えるのは `ball` のとき

## リフティングの場所

`portici` のいちばん広い回廊。床は大理石の市松ではなく、赤と灰の石だたみ（ローマの庭と似せない）。天井は 3.6 m に見せるが、球が通る高さには何も置かない（虹や滞空の技を、あとでほかの友だちと遊ぶため、当たり判定も作らない）。柱は、まん中から左右 3.2 m の外。はねる音が、少し響く。

## ねこ

| id | 名前 | もと・色 | 役 |
|---|---|---|---|
| `bologna_morta` | モルタ | adriano・`cream` | ハム屋の番。まるまるとして、動かない。一局の相手（`profile: 'adriano'`） |
| `bologna_tigella` | ティジェ | tito・`brown` | 使い走り。`salumi` の盤の前 |

## 手帳

| id | 種類 | 名前 | 置く所 |
|---|---|---|---|
| `bologna_ragu` | gourmet | タリアテッレのラグー | 市場の窓 |
| `bologna_tortellini` | gourmet | トルテッリーニ | 手で包む台 |
| `bologna_mortadella` | gourmet | モルタデッラ | ハム屋 |
| `bologna_lasagne` | gourmet | 緑のラザニア | 塔の下の食卓 |
| `bologna_torri` | story | 二本の塔 | 塔の足もと |
| `bologna_portici` | story | 柱の回廊 | 回廊 |
| `bologna_nettuno` | story | ネプチューンの噴水 | 広場（犬の姿の海の神） |
| `bologna_finestrella` | story | 運河が見える小窓 | 小窓を開ける |
| `bologna_voltone` | play | ささやきの丸天井 | もう一度行くと、ないしょ話が3つ聞ける |

**夏のラジオ**（`radio`。2026-12-31 に、主のチャットで足した）: 回廊の窓の下（丸いすの上）。声と、フランクのひとことは `index.ts`。

## 音

曲: 低い木管とアコーディオンの、どっしりした足どり（`RANKS_HERE = 6`）。マルコとの一局には `bologna_duel` と `bologna_duel_hot`（game.md「音」）。環境音: `amb_square`。丸天井の声は、いつもの声を小さく、響かせて（新しい効果音でも、`gain` を下げるだけでもよい）。

## 出発点から変えたこと

- **用事の順**: `voce` → `voltone`（盤）→ `ball`・`salumi`・`cat` → `torre`（`ball` のあと）→ `duel`。声の主がだれか分からないまま盤をひとつ解き、ふり向くと姿がある、という出会いにした
- **聞き耳の遊び**（`voce`）: 柱に耳を当て、上下に動かして、声のよく通る高さをさがす。3つのことばが聞きとれたら、おしまい。負けは無い。もう一度行くと、ないしょ話が3つ
- **登る所は4つ**: 丘へ登る石段（14段、2.2 m。上が丸天井）、運河のまるい橋（1.15 m）、マルコの食卓の台（0.6 m）、塔のてっぺんの見はらし台（0.45 m）
- **塔のてっぺん**（`cima`）: `torre` がすむと、塔の赤いとびらから、幕をはさんで登れる。寄り道なので、用事には入れない
- **塔の待ち時間**: 塔の広場に着いたら、てっぺんを先に読む（`near`）。のこる待ちは、手すりの向こうをフランクが498段かぞえて登る絵（`stairs.ts`）。下りも同じ絵で、動きだけ逆
- **一局の曲**: 本人の「もう少し緊張感を」で作り直した。132BPM、3+3+2 の休まない刻み、ふるえる弦、うしろの半分は低音と足どりが半音ずつ登る。`_hot` の重なりはそのまま
- 運河の小窓は `portici` ではなく、`mercato` の橋の上。戸が本当に開いて、奥に水と家が見える
- 緑のラザニアは、塔の広場の食卓。食卓の台の西のはしは段差なので、歩ける所を `piede` と `palco` に分けた

## 出典

| 書いたこと | 出典 |
|---|---|
| 塔の高さ約97 m・約48 m、14世紀に低くした、約4度のかたむき。1109〜1119年ごろの塔なので「九百年」 | [Wikipedia](https://en.wikipedia.org/wiki/Two_Towers,_Bologna)、[Smithsonian](https://www.smithsonianmag.com/smart-news/donations-help-save-bolognas-12th-century-leaning-tower-180983502/)、[CBS News](https://www.cbsnews.com/news/italian-city-bologna-possible-collapse-leaning-tower-garisenda) |
| 塔の中の階だんは498段 | [FAI（イタリアの自然・文化財団）](https://fondoambiente.it/luoghi/torre-degli-asinelli) |
| 回廊は約62 km、2021年に世界遺産。サン・ルカの回廊のアーチは666（664と書く所もあるので「といわれる」） | [Bologna Welcome](https://www.bolognawelcome.com/en/blog/top-6-facts-about-bolognas-unesco-porticoes)、[italia.it](https://www.italia.it/en/emilia-romagna/bologna/things-to-do/porticoes-of-bologna)、[Wikipedia](https://en.wikipedia.org/wiki/Porticoes_of_Bologna) |
| 声の届く丸天井 | [Bologna Welcome](https://www.bolognawelcome.com/en/places/towers-historic-buildings/voltone-del-podesta-en) |
| ピエッラ通りの小窓と運河 | [Bologna Welcome](https://www.bolognawelcome.com/en/places/road-and-paths/finestrella-di-via-piella-en)、[Atlas Obscura](https://atlasobscura.com/places/finestrella-di-via-piella) |
| ネプチューンの噴水（1566年ごろ、銅像はジャンボローニャ、あだ名は巨人） | [Wikipedia](https://en.wikipedia.org/wiki/Fountain_of_Neptune,_Bologna)、[Bologna Welcome](https://www.bolognawelcome.com/en/places/squares-streets-monuments/fontana-del-nettuno-2) |
| タリアテッレの幅8 mm（ゆでたあと。1972年に届け出）とラグー | [ボローニャ商工会議所の記事](https://www.bo.camcom.gov.it/sites/default/files/comunicazione/comunicati/Rassegna/68-70_Bologna.pdf)、[Tagliatelle Errata](https://thepastabbatical.substack.com/p/tagliatelle-errata) |
| トルテッリーニと女神のおへそ（言い伝え） | [NPR](https://www.npr.org/sections/thesalt/2013/08/27/210555719/tortellini-the-dumpling-inspired-by-venus-navel)、[Travel Emilia Romagna](https://www.travelemiliaromagna.it/en/history-recipe-tortellino) |
| モルタデッラ | [Mortadella Bologna](https://mortadellabologna.com/en/mortadella-bologna/)、[italia.it](https://italia.it/en/emilia-romagna/bologna/things-to-do/mortadella-bologna) |
| 緑のラザニア（ほうれん草の生地、ラグー、白いソース） | [Bologna Welcome](https://www.bolognawelcome.com/it/altro/ricette-e-prodotti-tipici/lasagne-verdi-alla-bolognese) |
| ティジェ（丸くてひらたいパン。ボローニャでもこの名でよぶ） | [Wikipedia](https://en.wikipedia.org/wiki/Crescentina_modenese) |

塔は2023年の秋から囲いがされ、中へは入れない。2026年のようすは確かめていない。ゲームの塔は、お話の中の塔として登れる。

## つぎの街へ

- `floors` の四角は、階段の上下の床と**ひと続き**にする。階段の所だけを別の四角に分けると、いちばん下と上の段の縦の面が作られず、床に光の筋が見える（段の面は、同じ四角の中どうしにしか付かない）
- 高い台の横のはしは、`ZONES` を分けて歩けなくする。`all.test.ts` が「急すぎる」で見つけてくれる
- 机の盤は、まわり 3 m が平らでないといけない。台の上に置くなら、上がりきってから 3 m 以上の奥行きがいる
- 橋は、横切る石のすじ（`mercato.py` の `costola`）を付けると、足もとだけで丸い山だと分かる
- 高い所にいるときの `shot()` の高さは、街の高さではなく `stage.rise(x, z)` から数える
- 窓ガラスが1枚の面だと、焼くときの「見えない面を消す」手順で消され、奥に遠景がすけることがある（試す点が桟やはりに重なるため）。下見では分からないので、下書きを焼いたら、ゲームの中で窓を見る。4枚に分ければ直る
- **絵の持ち分（90 MB まで）は、3か所が同時に読まれた所ではかる**。まん中の場所（ここでは市場）がいちばん重い。ボローニャは、はじめ市場で 99 MB あったのを見落として見本に出した。2048 の光の絵を `tools/world/shrink.py` で縮めて 87 MB にした（1m あたり 50〜60点。見た目の差は分からない）
- `moveTo` で行く小さな場所は、入口のある場所の `near` に入れると、待ち時間がほとんど無くなる。せまい場所の光の絵は 1024 で足りる
- 待ち時間の絵は、`moveTo` を包むだけで、街の中の部品として作れる（`stairs.ts`）。動きは CSS の `transform` だけにすると、読みこみ中も止まらない。重なりの順は 9（読みこめなかったときの窓が 10 なので、その下）
- **曲の確認は、いつも3つのファイルで**（本人の決めた方法。2026-12-31「今後はこの確認方法にしよう」）。曲を作ったら・直したら、見本ページのリンクだけでなく、押せばすぐ聞ける mp3 を送る: 1 街の曲、2 一局のもとの曲、3 一局が熱くなると（20秒から `_hot` が重なる例）。3 の作り方: `ffmpeg -i <街>_duel.mp3 -i <街>_duel_hot.mp3 -filter_complex "[1]afade=t=in:st=20:d=2:curve=qsin[h];[0][h]amix=inputs=2:normalize=0,volume=0.66" -c:a libmp3lame -q:a 4 3.mp3`（2つの音の割合は、ゲームの中でいちばん熱いときと同じ）
- `rome.py look` の、フランクのかわりの人形は、高い所では床にうまる（下見だけ。ゲームでは正しい）
- 街を見おろす窓は、ふだんのカメラが上から見るので、空も塔も写らない。`run` で低いカメラへ寄せる

## でき具合

| | 状態 |
|---|---|
| 町割り・物語・形 | できた |
| 光・遠景 | 本番（4か所、遠景3枚）。形と絵で約 4.2 MB（上限 7） |
| 絵の持ち分 | 作業場ではかって、市場 87 MB、塔の広場 81 MB（てっぺんの先読みを含む） |
| 音（曲3） | できた。1.59 MB。検査は「問題なし」。散歩の曲は本人が聞いて「良い感じ」。作り直した一局の曲も、本人が3つのファイルで聞いて OK |
| 描く量 | 本番の光で13か所をはかって、縦の画面 14〜34回・3.9万〜8.4万三角形、横の画面 14〜41回・3.9万〜12.5万（上限 60回・25万） |
| 試験 | 1回目の見本（本体の d1fb1d2 を取り込んだ版）で、単体 755・ブラウザ 113、すべて通過。直したあとの結果は下 |
| 本人の感想（1回目） | 石段・アーチの登り心地、塔に登るしかけ、散歩の曲は良い。塔の待ち時間の見せ方と、一局の曲の緊張感を直した |
| 本人の感想（2回目） | 「ボローニャはこれでOK、主のチャットへ渡して」（2026-12-31） |
| iPhone の速さ・熱 | **未検証** |
