#!/bin/bash
# Prueba en baja: 640x360 a 12 cuadros por segundo. Se puede cortar y retomar.
set -e
cd "$(dirname "$0")/../.."
for toma in llegada balcones drone agua cierre; do
  scripts/blender/render.sh --hora atardecer --video $toma --cuadros 1-999:2 --ancho 640 --muestras 24 2>&1 | grep -E "CUADRO|Error|line " || true
done
logo=$PWD/public/vivra-logo.png
cd design/vivra-blender/video
args=()
for toma in llegada balcones drone agua cierre; do
  args+=(-framerate 12 -pattern_type glob -i "$toma-640/*.png")
done
# 11 + 5 + 7 + 4 + 6 s, con fundidos de medio segundo y el logo en blanco al final
ffmpeg -v error -y "${args[@]}" -loop 1 -framerate 12 -t 31 -i "$logo" -filter_complex "
  [0][1]xfade=duration=0.5:offset=10.5[a];
  [a][2]xfade=duration=0.5:offset=15[b];
  [b][3]xfade=duration=0.5:offset=21.5[c];
  [c][4]xfade=duration=0.5:offset=25[d];
  [5]format=rgba,scale=250:-1,lutrgb=r=255:g=255:b=255,fade=in:st=27:d=1:alpha=1[l];
  [d][l]overlay=(W-w)/2:(H-h)/2+20:shortest=1,fade=in:d=0.6,fade=out:st=30.2:d=0.8,format=yuv420p" \
  -c:v libx264 -crf 17 -movflags +faststart prueba-baja-2.mp4
ffprobe -v error -show_entries format=duration:stream=width,height,nb_frames -of default=nw=1 prueba-baja-2.mp4
