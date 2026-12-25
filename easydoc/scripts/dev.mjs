import { createServer } from 'vite';
import { context } from 'esbuild';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { syncPdfAssets } from './build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let electronProcess = null;
let restartQueued = false;
let restartTimer = null;
let shuttingDown = false;
let ctxMain = null;
let ctxPreload = null;
let server = null;
let devUrl = '';

/** Start Electron. Any previously running instance must already have exited. */
function spawnElectron() {
  if (shuttingDown) return;
  const child = spawn(electronPath, ['.'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: devUrl, EASYDOC_DEV: '1' },
  });
  electronProcess = child;

  child.on('error', (error) => {
    console.error(`[dev] 无法启动 Electron：${error.message}`);
    if (electronProcess === child) electronProcess = null;
    void shutdown(1);
  });

  child.on('exit', (code) => {
    if (electronProcess === child) electronProcess = null;
    if (shuttingDown) return;
    if (restartQueued) {
      restartQueued = false;
      spawnElectron();
      return;
    }
    // The user closed the EasyDoc window: stop the dev session cleanly.
    void shutdown(code ?? 0);
  });
}

/**
 * Restart Electron after a main/preload rebuild. We wait for the old process
 * to exit before spawning the next one so the single-instance lock is free.
 */
function requestRestart() {
  if (shuttingDown) return;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  if (electronProcess) {
    restartQueued = true;
    electronProcess.kill();
  } else {
    spawnElectron();
  }
}

function scheduleRestart() {
  if (shuttingDown) return;
  if (restartTimer) clearTimeout(restartTimer);
  // Small debounce so a rebuild that touches both main and preload only restarts once.
  restartTimer = setTimeout(() => {
    restartTimer = null;
    requestRestart();
  }, 140);
}

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (restartTimer) clearTimeout(restartTimer);
  try {
    await ctxMain?.dispose();
  } catch {
    /* ignore */
  }
  try {
    await ctxPreload?.dispose();
  } catch {
    /* ignore */
  }
  try {
    await server?.close();
  } catch {
    /* ignore */
  }
  if (electronProcess) {
    const child = electronProcess;
    electronProcess = null;
    child.kill();
  }
  process.exit(code);
}

async function main() {
  await syncPdfAssets();
  server = await createServer({ configFile: path.join(root, 'vite.config.mts') });
  await server.listen();
  devUrl = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5183/';

  const initialBuilt = new Set();
  const makePlugin = (label) => ({
    name: 'restart-electron',
    setup(build) {
      let first = true;
      build.onEnd((result) => {
        if (result.errors.length) return;
        if (first) {
          first = false;
          initialBuilt.add(label);
          // Start Electron only after both main and preload have compiled once.
          if (initialBuilt.size === 2) requestRestart();
          return;
        }
        scheduleRestart();
      });
    },
  });

  const common = {
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    sourcemap: true,
    external: ['electron'],
    logLevel: 'warning',
  };

  ctxMain = await context({
    ...common,
    entryPoints: [path.join(root, 'src/main/index.ts')],
    outfile: path.join(root, 'out/main/index.js'),
    plugins: [makePlugin('main')],
  });
  ctxPreload = await context({
    ...common,
    entryPoints: [path.join(root, 'src/preload/index.ts')],
    outfile: path.join(root, 'out/preload/index.js'),
    plugins: [makePlugin('preload')],
  });

  await Promise.all([ctxMain.watch(), ctxPreload.watch()]);
  console.log(`[dev] Vite ready at ${devUrl} — waiting for Electron to launch…`);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));

main().catch((error) => {
  console.error('[dev] 启动失败：', error);
  void shutdown(1);
});
