#!/bin/bash
# 予告編を、始めから終わりまで作る。 tools/trailer/make.sh <作業場所> [build|shoot|music|reel|all]
#   PY=numpy・scipy・numba の入った python   FONT=Zen Maru Gothic の Bold と Black（ttf）のある所
# 4コアの作業場（GPU なし）で、撮影に約1時間、曲に約5分、仕上げに約10分。撮れているカットは飛ばすので、撮り直すカットのフォルダだけを消せばよい
set -euo pipefail
W=$(realpath -m "$1"); STEP=${2:-all}; cd "$(dirname "$0")/../.."
export WWW=$W/www SHOTS=$W/f PHONE=$W/fp; PY=${PY:-python3}; mkdir -p "$W"/{f,fp,m,reel}
on() { [ "$STEP" = all ] || [ "$STEP" = "$1" ]; }

if on build; then NODE_ENV=development npx vite build --base ./ --outDir "$W/www/game" --emptyOutDir; fi
if on shoot; then
  xargs -P 4 -I{} bash -c 'set -- {}; d=$SHOTS; if [ "$1" = phone ]; then shift; d=$PHONE; export W=390 H=844; else unset W H; fi; if [ "$1" = low ]; then shift; export FUR=low; fi; node tools/trailer/film.mjs "$d" "$@"' <<'L'
c_frank s_radio
phone g_move g_hint
o_pawn o_ears p_frank
l_special g_check g_mate
roma bari napoli firenze
p_line p_marco p_andrea p_rino
bologna venezia torino milano
p_fabio p_ale p_gigi p_luca
t_frank c_promo o_bro o_walk
t_walk t_move d_books d_cat
q_gigi q_luca q_rino q_andrea
q_marco q_ale q_fabio
low e_gigi e_luca e_rino e_andrea e_marco e_ale e_fabio
k_marco k_andrea k_rino k_fabio k_ale k_gigi k_luca
L
fi
if on music; then
  printf '%s\n' "open hush tail" "trip" "play" "dark last" | xargs -P 4 -I{} bash -c "$PY tools/trailer/music.py $W/m {}"
fi
if on reel; then
  $PY tools/trailer/sound.py "$W/m" "$W/f" "$W/sound.wav"
  printf '%s\n' "0 640" "640 1280" "1280 1920" "1920 2560" | xargs -P 4 -I{} bash -c "node --no-warnings tools/trailer/reel.mjs $W/reel {}"
  ffmpeg -v error -y -framerate 30 -i "$W/reel/%05d.jpg" -i "$W/sound.wav" -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" \
    -c:v libx264 -preset slow -crf 20 -maxrate 5M -bufsize 10M -profile:v high -level 4.1 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
    -c:a aac -b:a 224k -movflags +faststart -shortest "$W/trailer.mp4"
  ls -la "$W/trailer.mp4"
fi
