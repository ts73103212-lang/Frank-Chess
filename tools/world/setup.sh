#!/bin/bash
# まっさらな環境で街を作る前に、1回だけ動かす。書体を集め、看板・窓ガラスなどの絵を .cache/paint へ描く（1分ほど）。
# ゲームの文字を作り直すときも、ここで集めた書体を使う: python tools/fonts/build.py tools/world/.cache/fonts
#   ./setup.sh            … python で動く
#   PY=/path/to/python ./setup.sh
cd "$(dirname "$0")" || exit 1
mkdir -p .cache/fonts
G=https://raw.githubusercontent.com/google/fonts/main/ofl
for f in limelight/Limelight-Regular caveatbrush/CaveatBrush-Regular playfairdisplaysc/PlayfairDisplaySC-Bold zenmarugothic/ZenMaruGothic-Bold zenmarugothic/ZenMaruGothic-Black; do
  o=".cache/fonts/${f/\//_}.ttf"
  [ -s "$o" ] || curl -fsSL "$G/$f.ttf" -o "$o" || { echo "書体を取れなかった: $f"; exit 1; }
done
[ -s .cache/fonts/OFL.txt ] || curl -fsSL "$G/zenmarugothic/OFL.txt" -o .cache/fonts/OFL.txt || exit 1
"${PY:-python}" paint.py cache && ls .cache/paint | wc -l
