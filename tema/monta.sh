#!/bin/sh
# Monta prototipo/vendor/fundo.js a partir de tema/fundo.js
cd "$(dirname "$0")/.." && npx esbuild tema/fundo.js --bundle --minify --format=iife --global-name=FUNDO --outfile=prototipo/vendor/fundo.js --log-level=error --legal-comments=none "--banner:js=/* Paper Shaders 0.0.84, Copyright 2026 Paper, Apache-2.0 (PAPER-SHADERS-LICENSE.txt). Fonte: tema/fundo.js */"
