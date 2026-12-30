#!/usr/bin/env bash
# Menyalin backup database, PDF, dan foto ke penyimpanan di luar server dengan rclone.
# Pemakaian: BACKUP_TUJUAN=pkh-aman: bash /var/www/part-katalog/deploy/backup-luar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BACKUP_TUJUAN:?Isi BACKUP_TUJUAN dengan nama tujuan rclone, misalnya pkh-aman:}"

storage=$(sed -n 's/^STORAGE_DIR=//p' .env | tail -1)
storage=${storage:-storage}
today=$(TZ=Asia/Jakarta date +%Y%m%d)

# Tanpa backup baru, menyalin hanya akan memberi rasa aman yang keliru.
if [ -z "$(find "$storage/backups" -name '*.sql.gz' -mmin -1560 -print -quit)" ]; then
  echo "Tidak ada backup database dalam 26 jam terakhir. Periksa menu Pengaturan dan part-katalog-worker." >&2
  exit 1
fi

# File yang hilang atau berubah di server tidak langsung hilang di tujuan, tetapi dipindah ke folder "dihapus".
for folder in backups catalogs images; do
  [ -d "$storage/$folder" ] || continue
  rclone sync "$storage/$folder" "$BACKUP_TUJUAN/$folder" --backup-dir "$BACKUP_TUJUAN/dihapus/$today/$folder"
done

# Isi folder "dihapus" dibuang setelah 60 hari.
limit=$(TZ=Asia/Jakarta date -d '60 days ago' +%Y%m%d)
for day in $(rclone lsf --dirs-only "$BACKUP_TUJUAN/dihapus" 2>/dev/null | tr -d /); do
  if [[ $day =~ ^[0-9]{8}$ && $day < $limit ]]; then rclone purge "$BACKUP_TUJUAN/dihapus/$day"; fi
done
echo "Salinan ke luar server selesai: $today"
