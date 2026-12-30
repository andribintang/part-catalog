#!/usr/bin/env bash
# Dipanggil timer systemd tiap menit: memasang versi baru bila ada commit baru di main.
set -uo pipefail
. /var/www/part-katalog/deploy/umum.sh
LOG=/var/log/part-katalog/deploy.log
FAILED="$DATA_DIR/deploy-gagal"
cd "$APP_DIR" || exit 1
git fetch --quiet origin "$BRANCH" || exit 0
new=$(git rev-parse FETCH_HEAD)
[ "$(git rev-parse HEAD)" = "$new" ] && exit 0
# Commit yang pernah gagal tidak dicoba terus; tunggu commit berikutnya.
[ "$(cat "$FAILED" 2>/dev/null)" = "$new" ] && exit 0
{
  echo "===== $(date '+%F %T') ${new:0:7}"
  if bash deploy/update.sh; then rm -f "$FAILED"; else echo "$new" > "$FAILED"; echo "GAGAL, versi lama tetap berjalan."; fi
} >> "$LOG" 2>&1
