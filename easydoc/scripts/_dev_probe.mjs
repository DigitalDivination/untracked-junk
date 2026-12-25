import { createServer } from 'vite';
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFixtures } from './make-fixtures.mjs';

const require = createRequire(import.meta.url);
const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easydoc-devprobe-'));
const { files } = await createFixtures(path.join(tmp, 'fixtures'));

const server = await createServer({ configFile: path.join(root, 'vite.config.mts') });
await server.listen();
const devUrl = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5183/';
console.log('vite dev url:', devUrl);

const env = { ...process.env, VITE_DEV_SERVER_URL: devUrl, EASYDOC_USER_DATA_DIR: path.join(tmp, 'ud'), EASYDOC_DEV: '1' };
delete env.EASYDOC_SOFFICE_PATH;

const app = await electron.launch({
  executablePath: require('electron'),
  args: ['.'],
  cwd: root,
  env,
});
const errors = [];
try {
  const page = await app.firstWindow({ timeout: 60_000 });
  page.setDefaultTimeout(30_000);
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.log('[console.error]', m.text());
    }
  });
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('[pageerror]', e.message);
  });
  page.on('requestfailed', (r) => console.log('[reqfailed]', r.url().slice(0, 160), r.failure()?.errorText));
  const send = (p) =>
    app.evaluate(({ BrowserWindow }, filePath) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('http')) ?? BrowserWindow.getAllWindows()[0];
      win.webContents.send('file:external-open', filePath);
    }, p);
  const waitHeader = (p) => page.waitForFunction((x) => document.querySelector('.doc-header h1')?.getAttribute('title') === x, p);

  await page.waitForSelector('.welcome');
  console.log('page.url:', page.url());
  console.log('title:', await page.title());

  // Markdown + PDF.js worker in dev (Vite serves the worker module URL).
  await send(files['使用指南.md']);
  await waitHeader(files['使用指南.md']);
  await page.waitForSelector('.markdown-body h1');
  console.log('markdown h1:', await page.locator('.markdown-body h1').innerText());
  const pdfInfo = await page.evaluate((p) => window.easydoc.ensurePdf(p), files['使用指南.md']);
  await send(pdfInfo.pdfPath);
  await waitHeader(pdfInfo.pdfPath);
  await page.waitForSelector('.pdf-page.is-rendered canvas', { timeout: 60_000 });
  const canvas = await page.evaluate(() => {
    const c = document.querySelector('.pdf-page canvas');
    return { w: c?.width, h: c?.height };
  });
  console.log('pdf rendered:', JSON.stringify(canvas));

  // Image through easydoc:// asset from an http:// origin.
  await send(files['images/山景-01.png']);
  await waitHeader(files['images/山景-01.png']);
  await page.waitForFunction(
    () => {
      const img = document.querySelector('.image-main');
      return img?.classList.contains('is-loaded') && img.naturalWidth === 1600;
    },
    null,
    { timeout: 30_000 },
  );
  console.log('image loaded:', await page.evaluate(() => document.querySelector('.image-main')?.getAttribute('src')?.slice(0, 34)));

  // DOCX quick preview in dev.
  await send(files['示例文档.docx']);
  await waitHeader(files['示例文档.docx']);
  await page.waitForSelector('.docx-content.is-ready', { timeout: 30_000 });
  await page.waitForSelector('.docx-content .docx');
  console.log('docx text includes title:', (await page.locator('.docx-content').innerText()).includes('EasyDoc 示例文档'));

  await page.screenshot({ path: path.join(tmp, 'dev.png') });
  console.log('errors:', JSON.stringify(errors));
  console.log('DEV_PROBE_OK', errors.length === 0);
} finally {
  await app.close().catch(() => undefined);
  await server.close().catch(() => undefined);
}
