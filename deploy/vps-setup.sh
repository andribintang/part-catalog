#!/usr/bin/env bash
# Memasang Part Katalog di VPS bersama (Ubuntu, root). Aman diulang.
#   git clone https://github.com/andribintang/part-catalog.git /var/www/part-katalog
#   bash /var/www/part-katalog/deploy/vps-setup.sh
#
# Tidak menyentuh aplikasi lain: port, site Nginx, database, pengguna, dan Node.js-nya terpisah.
# Rahasia dibuat acak di server dan hanya disimpan di server.
set -euo pipefail
main() {
. /var/www/part-katalog/deploy/umum.sh
DOMAIN=${DOMAIN:-app.partcatalog.my.id}
PORT=${PORT:-3020}
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@partcatalog.my.id}
SITE=/etc/nginx/sites-available/$DOMAIN
CREDENTIALS=/root/part-katalog-admin.txt
# NEEDRESTART_MODE=l: apt hanya mendaftar, tidak menyalakan ulang layanan milik aplikasi lain.
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l

log() { echo -e "\n\033[1;32m==> $*\033[0m"; }
warn() { echo -e "\033[1;33m[!] $*\033[0m"; }
die() { echo -e "\033[1;31m[GAGAL] $*\033[0m"; exit 1; }

log "1/8 Pemeriksaan awal"
[ "$(id -u)" = 0 ] || die "Jalankan sebagai root."
cd "$APP_DIR"
if [ -f .env ]; then PORT=$(env_value PORT); fi
command -v pm2 >/dev/null || die "PM2 tidak ditemukan. Jalankan dari akun root yang sama dengan aplikasi lain."
command -v nginx >/dev/null || die "Nginx tidak ditemukan."
command -v mysql >/dev/null || die "Program mysql tidak ditemukan di server ini."
# Akses admin MySQL: root tanpa kata sandi, akun pemeliharaan bawaan Ubuntu, atau kata sandi root yang diketik.
MYSQL_ARGS=(-uroot) ROOT_PASSWORD=
mysql_admin() {
  if [ -n "$ROOT_PASSWORD" ]; then MYSQL_PWD=$ROOT_PASSWORD mysql "${MYSQL_ARGS[@]}" "$@"; else mysql "${MYSQL_ARGS[@]}" "$@"; fi
}
can_login() { mysql_admin -e 'SELECT 1' >/dev/null 2>&1 </dev/null; }
if ! can_login; then
  MYSQL_ARGS=(--defaults-file=/etc/mysql/debian.cnf)
  if ! can_login; then
    MYSQL_ARGS=(-uroot)
    [ -t 0 ] || die "MySQL meminta kata sandi root. Jalankan skrip ini langsung dari terminal."
    read -rsp "Kata sandi root MySQL (tidak ditampilkan dan tidak disimpan): " ROOT_PASSWORD; echo
    can_login || die "Tidak bisa masuk ke MySQL: $(mysql_admin -e 'SELECT 1' 2>&1 </dev/null | tail -1)"
  fi
fi
MYSQL_VERSION=$(mysql_admin -N -e 'SELECT VERSION()')
case $MYSQL_VERSION in
  *MariaDB*) die "Server memakai MariaDB ($MYSQL_VERSION), sedangkan aplikasi ini membutuhkan MySQL 8. Tidak ada yang diubah." ;;
  8.*|9.*) echo "MySQL $MYSQL_VERSION" ;;
  *) die "MySQL $MYSQL_VERSION terlalu lama; dibutuhkan versi 8." ;;
esac
if ss -ltn | grep -q ":$PORT " && ! pm2 describe part-katalog-api >/dev/null 2>&1; then
  die "Port $PORT sudah dipakai aplikasi lain. Pilih port lain: PORT=3021 bash deploy/vps-setup.sh"
fi
# Domain yang sama di dua situs membuat Nginx diam-diam mengabaikan salah satunya.
other=$(grep -lsE "server_name[^;]*[[:space:]]${DOMAIN//./\\.}[[:space:];]" /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf | grep -vxF "/etc/nginx/sites-enabled/$DOMAIN" || true)
[ -z "$other" ] || die "$DOMAIN sudah dipakai di $other. Hapus dari sana dulu."
FREE_GB=$(df -BG --output=avail /var | tail -1 | tr -dc 0-9)
echo "Sisa disk: $FREE_GB GB, RAM: $(free -m | awk '/^Mem/{print $2}') MB"
[ "$FREE_GB" -ge 5 ] || die "Sisa disk kurang dari 5 GB."

log "2/8 Program pengolah PDF"
apt-get update -qq || warn "Daftar paket tidak sepenuhnya diperbarui."
apt-get install -y -qq --no-upgrade qpdf poppler-utils ocrmypdf tesseract-ocr-ind certbot curl xz-utils openssl git logrotate >/dev/null
command -v mysqldump >/dev/null || die "Program mysqldump tidak ditemukan."
ocrmypdf --version >/dev/null 2>&1 || warn "ocrmypdf tidak berjalan. Aplikasi tetap jalan, tetapi teks PDF hasil scan tidak bisa dibaca."

log "3/8 Node.js khusus aplikasi"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) die "Arsitektur $(uname -m) belum didukung." ;; esac
  tmp=$(mktemp -d)
  curl -fsS https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$tmp/sums"
  file=$(awk '{print $2}' "$tmp/sums" | grep -E "^node-v[0-9.]+-linux-$arch\.tar\.xz$")
  curl -fsS "https://nodejs.org/dist/latest-v24.x/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" sums | sha256sum -c --quiet -)
  mkdir -p "$NODE_DIR" && tar -xJf "$tmp/$file" -C "$NODE_DIR" --strip-components=1
  rm -rf "$tmp"
fi
"$NODE_DIR/bin/node" --version

log "4/8 Pengguna, folder data, dan konfigurasi"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA_DIR" --shell /usr/sbin/nologin "$APP_USER"
install -d -o "$APP_USER" -g www-data -m 750 "$DATA_DIR"
install -d -o "$APP_USER" -g "$APP_USER" -m 755 "$DATA_DIR/storage"
install -d -m 750 /var/log/part-katalog
cat > /etc/logrotate.d/part-katalog <<'ROTATE'
/var/log/part-katalog/*.log {
  daily
  maxsize 50M
  rotate 14
  compress
  missingok
  notifempty
  copytruncate
}
ROTATE
if [ ! -f .env ]; then
  (umask 077; cat > .env <<ENV
NODE_ENV=production
PORT=$PORT
HOST=127.0.0.1
APP_ORIGIN=https://$DOMAIN
TRUST_PROXY=1
STORAGE_DIR=$DATA_DIR/storage
UPLOAD_MAX_MB=200
API_RATE_LIMIT=600
X_ACCEL=true
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=part_katalog
DB_USER=pkh
DB_PASSWORD=Pkh-$(openssl rand -hex 20)-Z9
ENV
)
fi
chown root:"$APP_USER" .env && chmod 640 .env
DB_NAME=$(env_value DB_NAME) DB_USER=$(env_value DB_USER) DB_PASSWORD=$(env_value DB_PASSWORD)
# Lewat stdin, supaya kata sandinya tidak terlihat di daftar proses.
mysql_admin <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASSWORD';
CREATE USER IF NOT EXISTS '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$DB_PASSWORD';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASSWORD';
ALTER USER '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$DB_PASSWORD';
GRANT ALL ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost', '$DB_USER'@'127.0.0.1';
SQL

log "5/8 Pasang aplikasi"
if pm2 describe part-katalog-api >/dev/null 2>&1; then
  bash deploy/update.sh
else
  with_node npm ci --no-audit --no-fund
  with_node npm run build
  if ! grep -q '^VAPID_PUBLIC_KEY=' .env; then
    with_node npx web-push generate-vapid-keys --json |
      "$NODE_DIR/bin/node" -e 'const k=JSON.parse(require("fs").readFileSync(0));console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`)' >> .env
  fi
  app_cli migrate
  restart_app
fi
healthy || { pm2 logs part-katalog-api --lines 40 --nostream; die "Aplikasi tidak merespons di port $PORT."; }
pm2 save >/dev/null
systemctl is-enabled pm2-root >/dev/null 2>&1 || pm2 startup systemd -u root --hp /root >/dev/null
if [ "$(mysql_admin -N -e "SELECT COUNT(*) FROM \`$DB_NAME\`.users")" = 0 ]; then
  (umask 077; { echo "https://$DOMAIN/admin"; app_cli create-admin --name "Super Admin" --email "$ADMIN_EMAIL"; } > "$CREDENTIALS")
fi

log "6/8 Nginx"
install_site() {
  local new backup=
  new=$(mktemp)
  cat "$@" | sed "s/__DOMAIN__/$DOMAIN/g; s/__PORT__/$PORT/g" > "$new"
  [ -f /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' "$new"
  if [ -f "$SITE" ]; then backup=$(mktemp); cp "$SITE" "$backup"; fi
  install -m 644 "$new" "$SITE"; rm -f "$new"
  ln -sfn "$SITE" "/etc/nginx/sites-enabled/$DOMAIN"
  if ! nginx -t 2>/tmp/part-katalog-nginx.log; then
    if [ -n "$backup" ]; then cp "$backup" "$SITE"; else rm -f "$SITE" "/etc/nginx/sites-enabled/$DOMAIN"; fi
    cat /tmp/part-katalog-nginx.log
    die "Konfigurasi Nginx ditolak dan sudah dikembalikan. Situs lain tidak berubah."
  fi
  [ -z "$backup" ] || rm -f "$backup"
  systemctl reload nginx
}
mkdir -p /var/www/html
if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  install_site deploy/nginx-http.conf
  sleep 1
  echo "Alamat $DOMAIN menurut DNS: $(getent ahostsv4 "$DOMAIN" | awk '{print $1}' | sort -u | tr '\n' ' ')"
  certbot certonly --webroot -w /var/www/html -d "$DOMAIN" --agree-tos -n --register-unsafely-without-email --deploy-hook 'systemctl reload nginx' ||
    die "Sertifikat gagal dibuat. Di Cloudflare, ubah record $DOMAIN menjadi 'DNS only' (awan abu-abu), tunggu beberapa menit, lalu jalankan skrip ini lagi."
fi
install_site deploy/nginx-http.conf deploy/nginx-https.conf

log "7/8 Deploy otomatis"
cat > /etc/systemd/system/part-katalog-deploy.service <<UNIT
[Unit]
Description=Part Katalog - pasang versi baru dari GitHub
After=network-online.target

[Service]
Type=oneshot
Environment=PATH=$PATH
Environment=HOME=/root
ExecStart=/usr/bin/env bash $APP_DIR/deploy/autodeploy.sh
TimeoutStartSec=1200
UNIT
cat > /etc/systemd/system/part-katalog-deploy.timer <<UNIT
[Unit]
Description=Cek versi baru Part Katalog tiap menit

[Timer]
OnBootSec=2min
OnUnitActiveSec=1min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now part-katalog-deploy.timer

log "8/8 Selesai"
curl -s -o /dev/null -w "https://$DOMAIN/health -> %{http_code}\n" "https://$DOMAIN/health" || true
[ ! -f "$CREDENTIALS" ] || echo "Login awal Super Admin: cat $CREDENTIALS (hapus filenya setelah kata sandi diganti)"
exit 0
}
main "$@"
