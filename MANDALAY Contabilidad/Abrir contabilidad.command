#!/bin/zsh
# MANDALAY · Contabilidad — doble clic para abrir la base REAL en http://localhost:5180
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Necesitas Node.js 22.13 o superior (https://nodejs.org). Presiona Enter para salir."; read; exit 1
fi
( for i in {1..60}; do curl -s -m 1 http://127.0.0.1:5180/api/status >/dev/null 2>&1 && open "http://localhost:5180" && exit; sleep 1; done ) &
echo "Abriendo MANDALAY · Contabilidad… (cierra esta ventana o presiona Ctrl+C para apagarlo)"
node server/main.mjs
