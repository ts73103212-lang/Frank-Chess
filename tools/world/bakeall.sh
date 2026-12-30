#!/bin/bash
# 街の光を本番の質で焼き、見取り図を書き出す。4コアで1か所およそ15分、ぜんぶで1時間半ほど。
#   ./bakeall.sh                 … ぜんぶ
#   ./bakeall.sh "arena river"   … 書いた場所だけ
# となりの場所の影も落とすので、ひとつの場所の形を変えたら、plan.py の near でつながる場所も焼き直す。
#   CITY=bari ./bakeall.sh "porto vecchia"   … ほかの街（場所の名前は必ず書く）
cd "$(dirname "$0")" || exit 1
for c in ${1:-garden alley arena river castle terrace}; do python bake.py "$c" 2048 1 2>&1 | grep -E "^\[ *[0-9.]+s\]|Error|error|Trace|line"; done
python bake.py meta
