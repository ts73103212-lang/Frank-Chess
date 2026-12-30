#!/bin/bash
# town.mjs と flow.mjs で見るために、いまのプログラムを .cache/www へ組み立てる（15秒ほど）
cd "$(dirname "$0")/../../.." || exit 1
npx vite build --base ./ --outDir .cache/www/game --emptyOutDir > .cache/www.log 2>&1 && echo できた || { tail -20 .cache/www.log; exit 1; }
