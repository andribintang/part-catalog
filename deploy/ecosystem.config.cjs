// Dijalankan oleh PM2 milik root di VPS bersama, tetapi prosesnya sendiri berjalan sebagai pengguna "pkh".
// Tepat satu proses untuk masing-masing: pembatasan login dan antrean tugas bergantung pada itu.
const app = (name, script, extra) => ({
  name,
  cwd: '/var/www/part-katalog',
  // setpriv mengganti pengguna lalu menjadi proses Node itu sendiri. Opsi uid milik PM2 tidak dipakai karena
  // gagal bila PM2 terpasang di dalam /root (nvm), yang tidak bisa dibaca pengguna lain.
  script: '/usr/bin/setpriv',
  args: ['--reuid=pkh', '--regid=pkh', '--init-groups', '--no-new-privs', '/opt/part-katalog-node/bin/node', script],
  interpreter: 'none',
  exec_mode: 'fork',
  instances: 1,
  exp_backoff_restart_delay: 500,
  out_file: `/var/log/part-katalog/${name.replace('part-katalog-', '')}.log`,
  error_file: `/var/log/part-katalog/${name.replace('part-katalog-', '')}-error.log`,
  ...extra,
  env: { NODE_ENV: 'production', HOME: '/var/lib/part-katalog', PATH: '/usr/local/bin:/usr/bin:/bin' },
});

module.exports = {
  apps: [
    app('part-katalog-api', 'apps/api/dist/server.js', { max_memory_restart: '600M', kill_timeout: 12_000 }),
    // Diberi waktu menyelesaikan tugas yang sedang berjalan sebelum dimatikan.
    app('part-katalog-worker', 'apps/api/dist/worker.js', { max_memory_restart: '1200M', kill_timeout: 60_000 }),
  ],
};
