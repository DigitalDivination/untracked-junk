import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFixtures } from './make-fixtures.mjs';

const root = process.cwd();
const exe = path.join(root, 'release', 'win-unpacked', 'EasyDoc.exe');
if (!fs.existsSync(exe)) throw new Error(`missing ${exe}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easydoc-packaged-'));
const { files } = await createFixtures(path.join(tmp, 'fixtures'));
const outDir = path.join(tmp, 'out');
await fsp.mkdir(outDir, { recursive: true });

const env = { ...process.env, EASYDOC_USER_DATA_DIR: path.join(tmp, 'ud') };
delete env.EASYDOC_SOFFICE_PATH;
delete env.VITE_DEV_SERVER_URL;

const app = await electron.launch({ executablePath: exe, args: [files['本地演示.txt']], env, timeout: 60_000 });
let page;
const errors = [];
try {
  page = await app.firstWindow({ timeout: 60_000 });
  page.setDefaultTimeout(45_000);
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
  page.on('requestfailed', (r) => console.log('[reqfailed]', r.url().slice(0, 140), r.failure()?.errorText));

  // Startup argv file should open once the renderer is ready.
  await page.waitForFunction(
    (p) => document.querySelector('.doc-header h1')?.getAttribute('title') === p,
    files['本地演示.txt'],
  );
  await page.waitForSelector('.plain-body');
  console.log('PAGE_URL', page.url());
  console.log('TITLE', await page.title());
  console.log('STARTUP_ARGV_OPEN', (await page.locator('.plain-body').innerText()).includes('EasyDoc 本地文档阅览室'));

  const info = await page.evaluate(() => window.easydoc.getAppInfo());
  console.log('APP_INFO', JSON.stringify(info));
  const engine = await page.evaluate(() => window.easydoc.getEngineStatus());
  console.log('ENGINE', engine.available, engine.source, engine.version, engine.path);

  const send = (p) =>
    app.evaluate(({ BrowserWindow }, filePath) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('easydoc://bundle')) ?? BrowserWindow.getAllWindows()[0];
      win.webContents.send('file:external-open', filePath);
    }, p);
  const waitHeader = (p) => page.waitForFunction((x) => document.querySelector('.doc-header h1')?.getAttribute('title') === x, p);
  const stubSave = (target) =>
    app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, target);

  // Image via easydoc://asset inside packaged app.
  await send(files['images/山景-01.png']);
  await waitHeader(files['images/山景-01.png']);
  await page.waitForFunction(() => {
    const img = document.querySelector('.image-main');
    return img?.classList.contains('is-loaded') && img.naturalWidth === 1600;
  });
  console.log('PACKAGED_IMAGE_OK true');

  // Markdown -> PDF via hidden window, then PDF.js worker from asar.
  const mdPdfOut = path.join(outDir, 'md.pdf');
  await send(files['使用指南.md']);
  await waitHeader(files['使用指南.md']);
  await page.waitForSelector('.markdown-body h1');
  await stubSave(mdPdfOut);
  await page.getByRole('button', { name: '导出 PDF', exact: true }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some((t) => t.textContent?.includes('PDF 已导出')), null, {
    timeout: 60_000,
  });
  const mdPdf = await fsp.readFile(mdPdfOut);
  console.log('TEXT_PDF_OK', mdPdf.subarray(0, 5).toString('latin1') === '%PDF-', mdPdf.length);
  await page.evaluate(() => document.querySelectorAll('.toast-close').forEach((b) => b.click()));

  const mdInfo = await page.evaluate((p) => window.easydoc.ensurePdf(p), files['使用指南.md']);
  await send(mdInfo.pdfPath);
  await waitHeader(mdInfo.pdfPath);
  await page.waitForSelector('.pdf-page.is-rendered canvas', { timeout: 60_000 });
  const pdfCanvas = await page.evaluate(() => {
    const c = document.querySelector('.pdf-page canvas');
    return { w: c?.width, h: c?.height };
  });
  console.log('PDFJS_OK', JSON.stringify(pdfCanvas));

  // DOCX quick preview + LibreOffice layout preview in packaged app.
  await send(files['示例文档.docx']);
  await waitHeader(files['示例文档.docx']);
  await page.waitForSelector('.docx-content.is-ready');
  await page.waitForSelector('.docx-content .docx');
  console.log('DOCX_QUICK_OK', (await page.locator('.docx-content').innerText()).includes('EasyDoc 示例文档'));
  if (!engine.available) {
    console.log('SKIP_LO_PACKAGED (engine unavailable)');
  } else {
    await page.waitForFunction(() => {
      const b = document.querySelectorAll('.doc-switch button')[1];
      return b !== undefined && !b.disabled;
    });
    await page.locator('.doc-switch button').nth(1).click();
    await page.waitForSelector('.pdf-page.is-rendered canvas', { timeout: 120_000 });
    await page.waitForFunction(() => {
      const c = document.querySelector('.pdf-page canvas');
      return c && c.width > 400 && c.height > 400;
    });
    const layout = await page.evaluate(() => {
      const c = document.querySelector('.pdf-page canvas');
      return { w: c.width, h: c.height };
    });
    await page.locator('.pdf-pages .pdf-page').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, 'packaged-docx-layout.png') });
    console.log('DOCX_LAYOUT_OK', JSON.stringify(layout));
  }
  console.log('ERRORS', JSON.stringify(errors));
  console.log('PACKAGED_PROBE_DONE', tmp);
} finally {
  await app.close().catch(() => undefined);
}
