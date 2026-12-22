#!/bin/sh
# scripts/blender/render.sh --render frente --ancho 1280 --muestras 128
exec /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P "$(dirname "$0")/build-scene.py" -- "$@"
