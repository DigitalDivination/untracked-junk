import { build } from 'esbuild';
import { build as viteBuild } from 'vite';
import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function syncPdfAssets() {
  const source = path.join(root, 'node_modules', 'pdfjs-dist');
  const target = path.join(root, 'src', 'renderer', 'public', 'pdfjs');
  await mkdir(target, { recursive: true });
  for (const dir of ['cmaps', 'standard_fonts']) {
    const from = path.join(source, dir);
    const to = path.join(target, dir);
    if (!existsSync(from)) continue;
    await rm(to, { recursive: true, force: true });
    await cp(from, to, { recursive: true });
  }
}

export async function buildMainAndPreload(mode = 'production') {
  const common = {
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    sourcemap: mode === 'development',
    minify: mode === 'production',
    external: ['electron'],
    logLevel: 'warning',
    define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
  };
  await Promise.all([
    build({
      ...common,
      entryPoints: [path.join(root, 'src/main/index.ts')],
      outfile: path.join(root, 'out/main/index.js'),
    }),
    build({
      ...common,
      entryPoints: [path.join(root, 'src/preload/index.ts')],
      outfile: path.join(root, 'out/preload/index.js'),
    }),
  ]);
}

async function main() {
  await syncPdfAssets();
  await viteBuild({ configFile: path.join(root, 'vite.config.mts') });
  await buildMainAndPreload('production');
  console.log('EasyDoc build complete → out/');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
