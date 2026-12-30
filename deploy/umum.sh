# shellcheck shell=bash disable=SC2034
# Dipakai bersama oleh skrip di folder ini.
APP_DIR=/var/www/part-katalog
DATA_DIR=/var/lib/part-katalog
NODE_DIR=/opt/part-katalog-node
APP_USER=pkh
BRANCH=main

# Node.js khusus aplikasi ini, supaya tidak bergantung pada versi milik aplikasi lain di server.
with_node() { env PATH="$NODE_DIR/bin:$PATH" "$@"; }
# Menjalankan perintah aplikasi (migrate, create-admin, create-backup, restore-backup) tanpa hak root.
AS_APP=(setpriv "--reuid=$APP_USER" "--regid=$APP_USER" --init-groups env "HOME=$DATA_DIR" "$NODE_DIR/bin/node")
app_cli() {
  local name=$1; shift
  INIT_CWD="$PWD" "${AS_APP[@]}" "apps/api/dist/$name.js" "$@"
}
env_value() { sed -n "s/^$1=//p" "$APP_DIR/.env" | tail -1; }
# Hapus lalu mulai, bukan reload: hanya dengan begitu perubahan ecosystem.config.cjs pasti ikut diterapkan.
restart_app() {
  pm2 delete part-katalog-api >/dev/null 2>&1 || true
  pm2 delete part-katalog-worker >/dev/null 2>&1 || true
  pm2 start "$APP_DIR/deploy/ecosystem.config.cjs" >/dev/null
}
healthy() {
  local port=${1:-$(env_value PORT)}
  for _ in $(seq 30); do
    if curl -fsS "http://127.0.0.1:$port/health" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}
# Hasil instalasi dan build; ditukar utuh saat versi baru dipasang.
OUTPUT=(node_modules apps/api/node_modules apps/web/node_modules apps/api/dist apps/web/dist)
