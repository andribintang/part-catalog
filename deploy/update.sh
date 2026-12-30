#!/usr/bin/env bash
# Memasang versi terbaru dari GitHub. Jalankan sebagai root: bash /var/www/part-katalog/deploy/update.sh
# Versi baru dibangun di folder terpisah, jadi aplikasi yang berjalan tidak tersentuh sampai siap.
# Bila setelah ditukar aplikasinya tidak sehat, versi sebelumnya dipasang kembali.
set -Eeuo pipefail
# Dibungkus main() agar bash membaca seluruh skrip sebelum git mengubah file ini.
main() {
  . /var/www/part-katalog/deploy/umum.sh
  cd "$APP_DIR"
  exec 9>/run/part-katalog-deploy.lock
  flock -n 9 || { echo "Deploy lain sedang berjalan, dilewati."; exit 0; }

  local stage="$APP_DIR-build" old="$APP_DIR-prev" prev new item
  prev=$(git rev-parse HEAD)
  git fetch --quiet origin "$BRANCH"
  new=$(git rev-parse FETCH_HEAD)
  git merge-base --is-ancestor "$prev" "$new" || { echo "GAGAL: kode di server bercabang dari origin/$BRANCH."; exit 1; }
  echo "Deploy ${prev:0:7} -> ${new:0:7}"

  # 1. Siapkan versi baru
  trap 'echo "GAGAL disiapkan. Versi ${prev:0:7} tetap berjalan."; exit 1' ERR
  rm -rf "$stage"
  git worktree prune
  git worktree add --quiet --detach "$stage" "$new"
  cd "$stage"
  with_node nice -n 10 npm ci --no-audit --no-fund
  with_node nice -n 10 npm run build
  test -s apps/web/dist/index.html && test -s apps/api/dist/server.js && test -s apps/api/dist/worker.js
  ln -s "$APP_DIR/.env" .env
  # Struktur database akan berubah: simpan isinya dulu.
  if ! git diff --quiet "$prev" "$new" -- apps/api/src/database/migrations; then app_cli create-backup; fi
  app_cli migrate
  # Uji nyala di port cadangan, supaya versi yang langsung mati tidak sempat menggantikan yang berjalan.
  local trial trial_port=$(($(env_value PORT) + 1000))
  PORT=$trial_port "${AS_APP[@]}" apps/api/dist/server.js > /tmp/part-katalog-uji.log 2>&1 &
  trial=$!
  sleep 2
  if ! kill -0 "$trial" 2>/dev/null || ! healthy "$trial_port"; then
    kill "$trial" 2>/dev/null || true
    tail -20 /tmp/part-katalog-uji.log
    false
  fi
  kill "$trial"
  wait "$trial" || true
  cd "$APP_DIR"

  # 2. Tukar, lalu nyalakan ulang
  rollback() {
    trap - ERR
    echo "Versi baru bermasalah. Kembali ke ${prev:0:7}."
    git reset --quiet --hard "$prev"
    for item in "${OUTPUT[@]}"; do
      if [ -d "$old/$item" ]; then rm -rf "./$item"; mv "$old/$item" "./$item"; fi
    done
    restart_app && healthy || echo "Versi sebelumnya juga tidak merespons. Lihat: pm2 logs part-katalog-api"
    exit 1
  }
  rm -rf "$old"
  trap rollback ERR
  git merge --quiet --ff-only "$new"
  for item in "${OUTPUT[@]}"; do
    if [ -d "./$item" ]; then mkdir -p "$(dirname "$old/$item")"; mv "./$item" "$old/$item"; fi
    if [ -d "$stage/$item" ]; then mv "$stage/$item" "./$item"; fi
  done
  restart_app
  healthy || rollback
  pm2 save >/dev/null

  trap - ERR
  git worktree remove --force "$stage" || true
  echo "Selesai: ${new:0:7} berjalan dan sehat."
  exit 0
}
main "$@"
