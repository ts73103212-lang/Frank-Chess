#!/bin/bash
# 庭→路地の順に本番品質で焼く（4コアで15〜25分）。
cd "$(dirname "$0")"
for c in ${1:-garden alley}; do python bake.py $c 2048 1 2>&1 | grep -E "^\[ *[0-9.]+s\]|Error|error|Trace|line"; done
