import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const exe = path.join(root, 'release', 'win-unpacked', 'EasyDoc.exe');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easydoc-pkdbg-'));
const env = { ...process.env, EASYDOC_USER_DATA_DIR: path.join(tmp, 'ud') };
delete env.EASYDOC_SOFFICE_PATH;
delete env.VITE_DEV_SERVER_URL;
const app = await electron.launch({ executablePath: exe, args: [], env, timeout: 60_000 });
const proc = app.process();
proc.on('exit', (code, signal) => console.log('PROC_EXIT', code, signal));
const output = [];
proc.stdout?.on('data', (d) => console.log('[proc out]', String(d).trim()));
proc.stderr?.on('data', (d) => console.log('[proc err]', String(d).trim()));
try {
  await app.evaluate(({ app, BrowserWindow }) => {
    const log = (m) => process.stdout.write(`[main] ${m}\n`);
    app.on('before-quit', () => log('app before-quit'));
    app.on('will-quit', () => log('app will-quit'));
    app.on('window-all-closed', () => log('app window-all-closed'));
    app.on('child-process-gone', (_e, d) => log(`child-process-gone ${JSON.stringify(d)}`));
    app.on('render-process-gone', (_e, _wc, d) => log(`render-process-gone ${JSON.stringify(d)}`));
    const hook = (win) => {
      log(`window created ${win.id}`);
      win.on('closed', () => log('window closed'));
      win.on('unresponsive', () => log('window unresponsive'));
      win.webContents.on('render-process-gone', (_e, d) => log(`wc render-process-gone ${JSON.stringify(d)}`));
      win.webContents.on('did-fail-load', (_e, code, desc) => log(`did-fail-load ${code} ${desc}`));
      win.webContents.on('console-message', (e, level, msg) => log(`console ${level}: ${msg}`));
      win.once('ready-to-show', () => log('ready-to-show'));
    };
    BrowserWindow.getAllWindows().forEach(hook);
    app.on('browser-window-created', (_e, win) => hook(win));
  });
  const page = await app.firstWindow({ timeout: 30_000 });
  page.on('close', () => console.log('PAGE_CLOSE'));
  page.on('crash', () => console.log('PAGE_CRASH'));
  page.on('console', (m) => console.log('[page console]', m.type(), m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('requestfailed', (r) => console.log('[reqfailed]', r.url().slice(0, 140), r.failure()?.errorText));
  await page.waitForSelector('.welcome');
  console.log('PAGE', page.url(), 'welcome visible');
  const engine = await page.evaluate(() => window.easydoc.getEngineStatus());
  console.log('ENGINE', engine.available, engine.source, engine.version, engine.path);
  await page.waitForTimeout(6000);
  console.log('still alive after 6s?', proc.exitCode === null);
  console.log('engine card:', (await page.locator('.engine-card').innerText()).replace(/\s+/g, ' '));
  await page.screenshot({ path: path.join(tmp, 'pkg.png') });
  console.log('DONE', tmp);
} catch (e) {
  console.log('ERR', e.message.split('\n')[0]);
} finally {
  await app.close().catch(() => undefined);
}
