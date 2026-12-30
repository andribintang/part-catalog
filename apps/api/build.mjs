import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';

let version = 'lokal';
try {
  version = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {
  // Dibangun di luar repo git.
}

await build({
  entryPoints: { server: 'src/server.ts', worker: 'src/worker.ts', migrate: 'src/cli/migrate.ts', 'create-admin': 'src/cli/create-admin.ts', 'create-backup': 'src/cli/create-backup.ts', 'restore-backup': 'src/cli/restore-backup.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  define: { 'process.env.APP_VERSION': JSON.stringify(version) },
  // Dependensi npm tetap diambil dari node_modules; hanya @pkh/shared yang ikut dibundel.
  plugins: [
    {
      name: 'externalize-npm',
      setup: (b) =>
        b.onResolve({ filter: /^[^./]/ }, (args) =>
          args.kind === 'entry-point' || args.path.startsWith('@pkh/') ? null : { path: args.path, external: true },
        ),
    },
  ],
});
