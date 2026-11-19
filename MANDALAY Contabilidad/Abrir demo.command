#!/bin/zsh
# MANDALAY · Contabilidad — doble clic para abrir la DEMO (datos ficticios) en http://localhost:5181
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Necesitas Node.js 22.13 o superior (https://nodejs.org). Presiona Enter para salir."; read; exit 1
fi
( for i in {1..120}; do curl -s -m 1 http://127.0.0.1:5181/api/status >/dev/null 2>&1 && open "http://localhost:5181" && exit; sleep 1; done ) &
echo "Abriendo la demo (la primera vez tarda unos segundos en generar los datos)… Ctrl+C para apagarla."
node server/main.mjs --demo
