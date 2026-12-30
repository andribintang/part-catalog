#!/usr/bin/env bash
# Memasang versi terbaru. Jalankan sebagai pengguna aplikasi: bash deploy/perbarui.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Ada berkas aplikasi yang diubah langsung di server. Batalkan perubahannya lebih dulu:" >&2
  git status --short --untracked-files=no >&2
  exit 1
fi

before=$(git rev-parse --short HEAD)
npm run -s backup:create
git pull --ff-only
npm ci --no-audit --no-fund
npm run build
npm run -s db:migrate
pm2 startOrReload deploy/ecosystem.config.cjs --update-env

port=$(sed -n 's/^PORT=//p' .env | tail -1)
for _ in $(seq 20); do
  if curl -fsS "http://127.0.0.1:${port:-4000}/health" >/dev/null 2>&1; then
    pm2 save >/dev/null
    echo "Selesai: $before -> $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 1
done
echo "Aplikasi belum merespons. Periksa: pm2 logs pkh-api" >&2
echo "Versi sebelumnya: $before. Cara kembali ada di docs/DEPLOYMENT.md." >&2
exit 1
