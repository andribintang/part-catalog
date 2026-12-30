// pm2 start deploy/ecosystem.config.cjs
// Tepat satu proses untuk masing-masing: pembatasan login dan antrean tugas bergantung pada itu.
const { join } = require('node:path');

const app = (name, script, extra) => ({
  name,
  cwd: join(__dirname, '..'),
  script,
  exec_mode: 'fork',
  instances: 1,
  exp_backoff_restart_delay: 500,
  env: { NODE_ENV: 'production' },
  ...extra,
});

module.exports = {
  apps: [
    app('pkh-api', 'apps/api/dist/server.js', { max_memory_restart: '700M', kill_timeout: 12_000 }),
    // Diberi waktu menyelesaikan tugas yang sedang berjalan sebelum dimatikan.
    app('pkh-worker', 'apps/api/dist/worker.js', { max_memory_restart: '1500M', kill_timeout: 120_000 }),
  ],
};
