/**
 * End-to-end smoke test for EasyDoc (built output in out/).
 *
 *   npm run build && npm test
 *
 * Launches the real Electron app against a temporary user data directory,
 * drives the UI through TXT / Markdown / DOCX / PDF / image flows and verifies
 * exported files on disk. Screenshots are written to test-output/smoke/.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright-core';
import JSZip from 'jszip';
import { createFixtures } from './make-fixtures.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(root, 'test-output', 'smoke');
const fixturesDir = path.join(outputDir, 'fixtures');
const exportDir = path.join(outputDir, 'exports');
const shotsDir = path.join(outputDir, 'shots');
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'easydoc-smoke-userdata-'));

const report = {
  startedAt: new Date().toISOString(),
  engine: null,
  checks: [],
  screenshots: [],
  consoleErrors: [],
  pageErrors: [],
  ok: false,
};

function check(name) {
  report.checks.push(name);
  console.log(`  ✓ ${name}`);
}

function step(title) {
  console.log(`\n▶ ${title}`);
}

const hasPdfHeader = (buf) => buf.subarray(0, 5).toString('latin1') === '%PDF-';
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const hasPngHeader = (buf) => buf.subarray(0, 8).equals(PNG_SIG);

async function main() {
  if (!fs.existsSync(path.join(root, 'out', 'main', 'index.js')) || !fs.existsSync(path.join(root, 'out', 'renderer', 'index.html'))) {
    throw new Error('未找到构建产物 out/，请先运行 npm run build');
  }
  await fsp.rm(outputDir, { recursive: true, force: true });
  await fsp.mkdir(shotsDir, { recursive: true });
  await fsp.mkdir(exportDir, { recursive: true });

  const { files } = await createFixtures(fixturesDir);

  const env = { ...process.env, EASYDOC_USER_DATA_DIR: userDataDir, EASYDOC_SMOKE: '1' };
  delete env.VITE_DEV_SERVER_URL;
  delete env.EASYDOC_SOFFICE_PATH;

  const app = await electron.launch({
    executablePath: require('electron'),
    args: ['.'],
    cwd: root,
    env,
    timeout: 60_000,
  });

  let page;
  try {
    page = await app.firstWindow({ timeout: 60_000 });
    page.setDefaultTimeout(20_000);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Expected when the test deliberately opens a missing file is handled via toast, not console.
        report.consoleErrors.push(text);
        console.log(`  [renderer error] ${text}`);
      }
    });
    page.on('pageerror', (err) => {
      report.pageErrors.push(err.message);
      console.log(`  [pageerror] ${err.message}`);
    });

    const shot = async (name) => {
      await page.waitForTimeout(180);
      const target = path.join(shotsDir, `${name}.png`);
      await page.screenshot({ path: target });
      report.screenshots.push(path.relative(root, target).replace(/\\/g, '/'));
    };

    const stubSaveDialog = async (target) => {
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, target);
    };
    const stubOpenDialog = async (target) => {
      await app.evaluate(({ dialog }, folderPath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folderPath] });
      }, target);
    };

    const sendExternal = async (filePath) => {
      await app.evaluate(({ BrowserWindow }, p) => {
        const wins = BrowserWindow.getAllWindows();
        const win = wins.find((w) => w.webContents.getURL().startsWith('easydoc://bundle')) ?? wins[0];
        if (!win) throw new Error('EasyDoc 窗口不存在');
        win.webContents.send('file:external-open', p);
      }, filePath);
    };

    const waitHeader = async (filePath) => {
      await page.waitForFunction(
        (p) => document.querySelector('.doc-header h1')?.getAttribute('title') === p,
        filePath,
      );
    };

    const openDoc = async (filePath) => {
      await sendExternal(filePath);
      await waitHeader(filePath);
    };

    const waitToast = async (text, tone = 'success', timeout = 60_000) => {
      await page.waitForFunction(
        ({ text, tone }) =>
          Array.from(document.querySelectorAll('.toast')).some(
            (el) => el.classList.contains(`toast-${tone}`) && el.textContent?.includes(text),
          ),
        { text, tone },
        { timeout },
      );
    };

    const dismissToast = async () => {
      await page.evaluate(() => {
        document.querySelectorAll('.toast-close').forEach((el) => el.click());
      });
      await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 3000 }).catch(() => undefined);
    };

    const closeSettings = async () => {
      await page.locator('.modal-foot .btn-dark').click();
      await page.waitForFunction(() => !document.querySelector('.modal-backdrop'));
    };

    const waitExportSummary = async () => {
      await page.waitForFunction(() => /将生成 \d+ 张/.test(document.querySelector('.export-summary')?.textContent ?? ''));
    };

    /* ------------------------------------------------------------------ */
    step('1. 欢迎页与引擎探测');
    await page.waitForSelector('.welcome');
    await page.waitForFunction(() => {
      const card = document.querySelector('.engine-card');
      return card !== null && !card.textContent.includes('正在检测');
    });
    const engine = await page.evaluate(() => window.easydoc.getEngineStatus());
    report.engine = engine;
    console.log(`  引擎状态：${engine.available ? `可用 ${engine.version ?? ''} (${engine.source})` : '未配置（将验证缺失提示）'}`);
    assert.equal(await page.evaluate(() => typeof window.easydoc), 'object');
    assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
    check('欢迎页渲染、preload API 注入、contextIsolation 生效');
    await shot('01-welcome');

    /* ------------------------------------------------------------------ */
    step('2. 纯文本：预览、导出 PDF、导出图片到文件夹');
    const txtPath = files['本地演示.txt'];
    await openDoc(txtPath);
    await page.waitForSelector('.plain-body');
    const plainText = await page.locator('.plain-body').innerText();
    assert.ok(plainText.includes('EasyDoc 本地文档阅览室'));
    assert.ok(plainText.includes('把所有文档上传到云端'));
    check('TXT 文本解码与纸张排版预览');
    await shot('02-text');

    const txtPdfOut = path.join(exportDir, '本地演示-导出.pdf');
    await stubSaveDialog(txtPdfOut);
    await page.getByRole('button', { name: '导出 PDF', exact: true }).click();
    await waitToast('PDF 已导出');
    const txtPdfBytes = await fsp.readFile(txtPdfOut);
    assert.ok(txtPdfBytes.length > 1000 && hasPdfHeader(txtPdfBytes));
    check(`TXT → PDF 导出成功（${txtPdfBytes.length} bytes）`);
    await dismissToast();

    await page.getByRole('button', { name: '导出图片', exact: true }).click();
    await page.waitForSelector('.modal-backdrop');
    await page.waitForFunction(
      () => document.querySelector('.modal-heading h2')?.textContent?.includes('导出图片') === true,
    );
    await waitExportSummary();
    const summary = await page.locator('.export-summary').innerText();
    const txtPageCount = Number(/将生成 (\d+) 张/.exec(summary)?.[1] ?? '0');
    assert.ok(txtPageCount >= 1, `unexpected summary: ${summary}`);
    await page.locator('.option-card', { hasText: '96 DPI' }).click();
    const txtFolder = path.join(exportDir, 'txt-pages');
    await stubOpenDialog(txtFolder);
    await shot('03-export-modal');
    await page.getByRole('button', { name: '导出到文件夹', exact: true }).click();
    await waitToast(`已导出 ${txtPageCount} 张 PNG 图片`);
    const txtFiles = (await fsp.readdir(txtFolder)).filter((name) => name.endsWith('.png')).sort();
    assert.equal(txtFiles.length, txtPageCount);
    for (const name of txtFiles) {
      assert.ok(hasPngHeader(await fsp.readFile(path.join(txtFolder, name))), `${name} is not PNG`);
    }
    assert.ok(txtFiles[0].startsWith('本地演示-001'));
    check(`TXT → ${txtPageCount} 张 PNG 输出到文件夹（96 DPI）`);
    await dismissToast();

    /* ------------------------------------------------------------------ */
    step('3. Markdown：渲染、导出 PDF、导出 ZIP 图片');
    const mdPath = files['使用指南.md'];
    await openDoc(mdPath);
    await page.waitForSelector('.markdown-body h1');
    assert.ok((await page.locator('.markdown-body h1').innerText()).includes('EasyDoc 使用指南'));
    assert.ok((await page.locator('.markdown-body h2').count()) >= 5);
    assert.ok((await page.locator('.markdown-body table').count()) === 1);
    assert.ok((await page.locator('.markdown-body pre code').count()) >= 1);
    assert.ok((await page.locator('.markdown-body blockquote').count()) >= 2);
    check('Markdown 标题、表格、代码块、引用渲染');
    await shot('04-markdown');

    const mdPdfOut = path.join(exportDir, '使用指南-导出.pdf');
    await stubSaveDialog(mdPdfOut);
    await page.getByRole('button', { name: '导出 PDF', exact: true }).click();
    await waitToast('PDF 已导出');
    const mdPdfBytes = await fsp.readFile(mdPdfOut);
    assert.ok(mdPdfBytes.length > 5000 && hasPdfHeader(mdPdfBytes));
    check(`Markdown → PDF 导出成功（${mdPdfBytes.length} bytes）`);
    await dismissToast();

    await page.getByRole('button', { name: '导出图片', exact: true }).click();
    await page.waitForSelector('.modal-backdrop');
    await waitExportSummary();
    await page.getByRole('tab', { name: '自定义范围' }).click();
    const rangeInput = page.locator('.range-input');
    await rangeInput.fill('9-2');
    await page.waitForSelector('.field-hint.is-error');
    assert.equal(await page.getByRole('button', { name: '导出为 ZIP', exact: true }).isDisabled(), true);
    await rangeInput.fill('1-2');
    await page.waitForFunction(
      () => (document.querySelector('.export-summary')?.textContent ?? '').includes('将生成 2 张 PNG 图片'),
    );
    await page.locator('.option-card', { hasText: '96 DPI' }).click();
    await shot('05-export-range');

    const zipBase = path.join(exportDir, 'guide-images');
    await stubSaveDialog(zipBase); // intentionally without .zip: the main process should append it
    await page.getByRole('button', { name: '导出为 ZIP', exact: true }).click();
    await waitToast('已导出 2 张 PNG 图片');
    const zipPath = `${zipBase}.zip`;
    assert.ok(fs.existsSync(zipPath), 'ZIP 未生成或未自动追加 .zip 扩展名');
    const zip = await JSZip.loadAsync(await fsp.readFile(zipPath));
    const zipNames = Object.keys(zip.files).filter((name) => !zip.files[name].dir).sort();
    assert.deepEqual(zipNames, ['使用指南-001.png', '使用指南-002.png']);
    for (const name of zipNames) {
      assert.ok(hasPngHeader(await zip.file(name).async('nodebuffer')), `${name} inside zip is not PNG`);
    }
    check('Markdown → 自定义范围 1-2 → ZIP（自动追加 .zip，校验 PNG 内容）');
    await dismissToast();

    /* ------------------------------------------------------------------ */
    step('4. PDF：生成文档、懒加载渲染、缩放、翻页、另存');
    const pdfInfo = await page.evaluate((p) => window.easydoc.ensurePdf(p), mdPath);
    assert.equal(pdfInfo.engine, 'text');
    assert.ok(fs.existsSync(pdfInfo.pdfPath));
    await openDoc(pdfInfo.pdfPath);
    await page.waitForSelector('.pdf-viewer');
    await page.waitForFunction(
      () => {
        const pages = document.querySelectorAll('.pdf-pages .pdf-page');
        return pages.length >= 2 && document.querySelector('.pdf-page.is-rendered canvas') !== null;
      },
      null,
      { timeout: 30_000 },
    );
    const pdfPages = await page.locator('.pdf-pages .pdf-page').count();
    assert.equal((await page.locator('.dock-total').innerText()).replace(/\s+/g, ' '), `/ ${pdfPages}`);
    const canvasInfo = await page.evaluate(() => {
      const c = document.querySelector('.pdf-page canvas');
      return { w: c?.width ?? 0, h: c?.height ?? 0 };
    });
    assert.ok(canvasInfo.w > 400 && canvasInfo.h > 600, `canvas too small: ${JSON.stringify(canvasInfo)}`);
    check(`PDF.js 渲染成功（共 ${pdfPages} 页，首页画布 ${canvasInfo.w}×${canvasInfo.h}）`);
    await page.waitForTimeout(500);
    await shot('06-pdf');

    const percentBefore = (await page.locator('.dock-percent').innerText()).trim();
    await page.locator('.dock-btn[title="放大"]').click();
    await page.waitForFunction(
      (before) => (document.querySelector('.dock-percent')?.textContent ?? '').trim() !== before,
      percentBefore,
    );
    const percentAfter = (await page.locator('.dock-percent').innerText()).trim();
    assert.notEqual(percentAfter, percentBefore);
    await page.locator('.dock-btn[title="适应页宽"]').click();
    check(`PDF 缩放 ${percentBefore} → ${percentAfter}，适应页宽恢复`);

    const pageInput = page.locator('.dock-input');
    await pageInput.fill('2');
    await pageInput.press('Enter');
    await page.waitForFunction(() => document.querySelector('.dock-input')?.value === '2');
    await page.waitForSelector('.pdf-page[data-page="2"].is-rendered');
    await shot('06b-pdf-page2');
    check('PDF 页码输入跳转到第 2 页并完成渲染');

    const pdfCopyOut = path.join(exportDir, 'pdf-copy.pdf');
    await stubSaveDialog(pdfCopyOut);
    await page.getByRole('button', { name: '另存 PDF', exact: true }).click();
    await waitToast('PDF 已导出');
    assert.ok(hasPdfHeader(await fsp.readFile(pdfCopyOut)));
    check('PDF 另存为复制成功');
    await dismissToast();

    /* ------------------------------------------------------------------ */
    step('5. Word：DOCX 快速预览与引擎状态提示');
    const docxPath = files['示例文档.docx'];
    await openDoc(docxPath);
    await page.waitForSelector('.docx-content.is-ready', { timeout: 30_000 });
    await page.waitForSelector('.docx-content .docx');
    const docxText = await page.locator('.docx-content').innerText();
    assert.ok(docxText.includes('EasyDoc 示例文档'));
    assert.ok(docxText.includes('本地 Word 快速预览'));
    assert.ok((await page.locator('.docx-content table').count()) >= 1);
    assert.ok((await page.locator('.docx-content .docx-wrapper > section.docx').count()) >= 1);
    check('DOCX 快速预览渲染标题、正文、加粗与表格');

    if (!engine.available) {
      const layoutTab = page.locator('.doc-switch button').nth(1);
      assert.equal(await layoutTab.isDisabled(), true);
      await page.locator('.notice-strip.notice-warn').waitFor();
      assert.ok((await page.locator('.notice-strip.notice-warn').innerText()).includes('未检测到 LibreOffice'));
      check('缺少 LibreOffice：版式预览按钮禁用并显示提示条');
      await shot('07-docx-quick');

      await page.getByRole('button', { name: '导出 PDF', exact: true }).click();
      await page.waitForSelector('.modal-backdrop');
      assert.ok((await page.locator('.modal-heading h2').innerText()).includes('设置'));
      await closeSettings();
      check('缺少引擎时点击导出 PDF 会打开设置引导');

      await page.getByRole('button', { name: '导出图片', exact: true }).click();
      await page.waitForSelector('.modal-backdrop');
      assert.ok((await page.locator('.modal-heading h2').innerText()).includes('设置'));
      await closeSettings();
      check('缺少引擎时点击导出图片也会打开设置引导');
    } else {
      const layoutTab = page.locator('.doc-switch button').nth(1);
      await page.waitForFunction(
        () => {
          const b = document.querySelectorAll('.doc-switch button')[1];
          return b !== undefined && !b.disabled;
        },
        null,
        { timeout: 60_000 },
      );
      await layoutTab.click();
      await page.waitForSelector('.pdf-page.is-rendered', { timeout: 90_000 });
      await page.locator('.pdf-pages .pdf-page').first().scrollIntoViewIfNeeded();
      await shot('07b-docx-layout');
      check('LibreOffice 可用：DOCX 版式预览生成 PDF 并显示');
      await page.locator('.doc-switch button').first().click();
      await page.waitForSelector('.docx-content.is-ready');
      await shot('07-docx-quick');

      const docxPdfOut = path.join(exportDir, '示例文档-导出.pdf');
      await stubSaveDialog(docxPdfOut);
      await page.getByRole('button', { name: '导出 PDF', exact: true }).click();
      await waitToast('PDF 已导出', 'success', 90_000);
      const docxPdfBytes = await fsp.readFile(docxPdfOut);
      assert.ok(docxPdfBytes.length > 5000 && hasPdfHeader(docxPdfBytes), 'DOCX export PDF is invalid');
      check(`DOCX → PDF 导出成功（${docxPdfBytes.length} bytes）`);
      await dismissToast();

      await page.getByRole('button', { name: '导出图片', exact: true }).click();
      await page.waitForSelector('.modal-backdrop');
      await waitExportSummary();
      await page.locator('.option-card', { hasText: 'JPG' }).click();
      await page.locator('.option-card', { hasText: '96 DPI' }).click();
      await page.getByRole('tab', { name: '自定义范围' }).click();
      await page.locator('.range-input').fill('1');
      await page.waitForFunction(
        () => (document.querySelector('.export-summary')?.textContent ?? '').includes('将生成 1 张 JPG 图片'),
      );
      const docxZipBase = path.join(exportDir, 'docx-images');
      await stubSaveDialog(docxZipBase);
      await shot('07d-docx-export-images');
      await page.getByRole('button', { name: '导出为 ZIP', exact: true }).click();
      await waitToast('已导出 1 张 JPG 图片', 'success', 90_000);
      const docxZipPath = `${docxZipBase}.zip`;
      assert.ok(fs.existsSync(docxZipPath), 'DOCX 图片 ZIP 未生成');
      const docxZip = await JSZip.loadAsync(await fsp.readFile(docxZipPath));
      const docxZipNames = Object.keys(docxZip.files).filter((name) => !docxZip.files[name].dir).sort();
      assert.deepEqual(docxZipNames, ['示例文档-001.jpg']);
      const jpgBytes = await docxZip.file(docxZipNames[0]).async('nodebuffer');
      assert.ok(jpgBytes.length > 3000 && jpgBytes[0] === 0xff && jpgBytes[1] === 0xd8, 'not a JPEG');
      check(`DOCX → JPG 图片 ZIP 导出成功（${jpgBytes.length} bytes）`);
      await dismissToast();
    }

    const rtfPath = files['旧版-示例.rtf'];
    await openDoc(rtfPath);
    if (!engine.available) {
      await page.waitForFunction(() =>
        (document.querySelector('.center-state h3')?.textContent ?? '').includes('需要 LibreOffice 转换引擎'),
      );
      await shot('07c-rtf-missing-engine');
      const failure = await page.evaluate(
        (p) => window.easydoc.ensurePdf(p).then(() => 'ok', (e) => String(e?.message ?? e)),
        rtfPath,
      );
      assert.ok(failure.includes('未检测到 LibreOffice'), `unexpected ensurePdf error: ${failure}`);
      check('缺少 LibreOffice：打开 RTF 显示引擎引导，ensurePdf 返回明确错误');
    } else {
      await page.waitForSelector('.pdf-page.is-rendered', { timeout: 90_000 });
      await page.locator('.pdf-pages .pdf-page').first().scrollIntoViewIfNeeded();
      await shot('07c-rtf-layout');
      const rtfInfo = await page.evaluate((p) => window.easydoc.ensurePdf(p), rtfPath);
      assert.equal(rtfInfo.engine, 'libreoffice');
      assert.equal(rtfInfo.cacheHit, true);
      const rtfPdfBytes = await fsp.readFile(rtfInfo.pdfPath);
      assert.ok(rtfPdfBytes.length > 2000 && hasPdfHeader(rtfPdfBytes), 'RTF converted PDF is invalid');
      check(`LibreOffice 旧版格式转换：RTF → PDF（${rtfPdfBytes.length} bytes）并完成版式渲染`);
    }

    /* ------------------------------------------------------------------ */
    step('6. 设置弹窗与缓存信息');
    await page.locator('.titlebar-btn[aria-label="设置"]').click();
    await page.waitForSelector('.modal-backdrop');
    await page.waitForFunction(
      () => {
        const el = document.querySelector('.cache-info strong');
        return el !== null && !el.textContent.includes('正在计算');
      },
      null,
      { timeout: 10_000 },
    );
    const settingsText = await page.locator('.modal').innerText();
    assert.ok(settingsText.includes('Word 版式转换引擎'));
    assert.ok(settingsText.includes(engine.available ? '已就绪' : '尚未检测到 LibreOffice'));
    assert.ok(settingsText.includes('本地缓存'));
    await shot('08-settings');
    check('设置弹窗展示引擎状态、安装引导与缓存统计');
    await closeSettings();

    /* ------------------------------------------------------------------ */
    step('7. 图片：查看器、信息面板、同目录翻页、缩放、另存');
    const img1 = files['images/山景-01.png'];
    const img2 = files['images/山景-02.png'];
    const img3 = files['images/山景-03.png'];
    await openDoc(img1);
    await page.waitForSelector('.image-main.is-loaded');
    const imgMeta = await page.evaluate(() => {
      const img = document.querySelector('.image-main');
      return { w: img?.naturalWidth ?? 0, h: img?.naturalHeight ?? 0, alt: img?.alt ?? '' };
    });
    assert.deepEqual(imgMeta, { w: 1600, h: 1000, alt: '山景-01.png' });
    assert.equal(await page.locator('.rail-thumb').count(), 3);
    assert.equal((await page.locator('.rail-counter').innerText()).trim(), '1 / 3');
    check('图片加载（自定义协议）与同目录缩略图条');
    await page.waitForTimeout(350);
    await shot('09-image');

    await page.locator('.image-tool-btn[aria-label="图片信息"]').click();
    await page.waitForSelector('.image-info');
    const infoText = await page.locator('.image-info').innerText();
    assert.ok(infoText.includes('1600 × 1000 px'));
    assert.ok(infoText.includes('PNG'));
    await shot('10-image-info');
    check('图片信息面板显示尺寸、格式、大小与路径');

    await page.locator('.rail-thumb').nth(1).click();
    await waitHeader(img2);
    await page.waitForFunction(() => {
      const img = document.querySelector('.image-main');
      return img?.classList.contains('is-loaded') && img.alt === '山景-02.png';
    });
    assert.equal((await page.locator('.rail-counter').innerText()).trim(), '2 / 3');
    check('点击缩略图切换到同目录第 2 张图片');

    await page.keyboard.press('ArrowRight');
    await waitHeader(img3);
    await page.waitForFunction(() => {
      const img = document.querySelector('.image-main');
      return img?.classList.contains('is-loaded') && img.alt === '山景-03.png';
    });
    assert.equal((await page.locator('.rail-counter').innerText()).trim(), '3 / 3');
    check('方向键 → 切换下一张图片');

    await page.keyboard.press('ArrowLeft');
    await waitHeader(img2);
    await page.waitForFunction(() => {
      const img = document.querySelector('.image-main');
      return img?.classList.contains('is-loaded') && img.alt === '山景-02.png';
    });
    const imgPercentBefore = (await page.locator('.image-tool-percent').innerText()).trim();
    await page.locator('.image-tool-btn[aria-label="放大"]').click();
    await page.waitForFunction(
      (before) => (document.querySelector('.image-tool-percent')?.textContent ?? '').trim() !== before,
      imgPercentBefore,
    );
    const imgPercentAfter = (await page.locator('.image-tool-percent').innerText()).trim();
    assert.notEqual(imgPercentAfter, imgPercentBefore);
    await shot('11-image-zoom');
    check(`图片查看器缩放 ${imgPercentBefore} → ${imgPercentAfter}`);

    await page.locator('.image-tool-btn[aria-label="适应窗口"]').click();
    const copyOut = path.join(exportDir, '山景-02-copy.png');
    await stubSaveDialog(copyOut);
    await page.getByRole('button', { name: '另存为', exact: true }).click();
    await waitToast('图片已保存');
    assert.deepEqual(await fsp.readFile(copyOut), await fsp.readFile(img2));
    check('图片“另存为”写出内容一致的文件');
    await dismissToast();

    const svgPath = files['single/logo.svg'];
    await openDoc(svgPath);
    await page.waitForFunction(() => {
      const img = document.querySelector('.image-main');
      return img?.classList.contains('is-loaded') && img.alt === 'logo.svg' && img.naturalWidth === 240;
    });
    assert.equal(await page.locator('.image-rail').count(), 0);
    await page.waitForTimeout(250);
    await shot('12-image-svg');
    check('SVG 图片正常显示（单张时隐藏缩略图条）');

    /* ------------------------------------------------------------------ */
    step('8. 错误处理与最近列表');
    const missing = path.join(fixturesDir, '不存在的文件.txt');
    await sendExternal(missing);
    await waitToast('文件不存在', 'error', 10_000);
    assert.equal(await page.locator('.doc-header h1').getAttribute('title'), svgPath);
    check('打开不存在的文件时显示错误提示且保留当前文档');
    await dismissToast();

    const recentBefore = await page.evaluate(() => window.easydoc.getRecent());
    const recentPaths = recentBefore.map((r) => r.path);
    for (const expected of [txtPath, mdPath, docxPath, rtfPath, img1, img2, img3, svgPath, pdfInfo.pdfPath]) {
      assert.ok(recentPaths.includes(expected), `最近列表缺少 ${expected}`);
    }
    assert.equal(await page.locator('.recent-item').count(), recentBefore.length);
    check(`最近打开列表记录 ${recentBefore.length} 项并与侧栏同步`);

    /* ------------------------------------------------------------------ */
    step('9. 清理缓存');
    await page.locator('.engine-card').click();
    await page.waitForSelector('.modal-backdrop');
    await page.waitForFunction(
      () => {
        const el = document.querySelector('.cache-info strong');
        return el !== null && !el.textContent.includes('正在计算');
      },
      null,
      { timeout: 10_000 },
    );
    const statsBefore = await page.evaluate(() => window.easydoc.getCacheStats());
    assert.ok(statsBefore.files > 0, '缓存应包含已生成的文件');
    await page.getByRole('button', { name: '清理缓存', exact: true }).click();
    await page.waitForFunction(
      () => (document.querySelector('.cache-info small')?.textContent ?? '').includes('缓存已清理'),
    );
    const statsAfter = await page.evaluate(() => window.easydoc.getCacheStats());
    assert.equal(statsAfter.files, 0);
    assert.equal(statsAfter.bytes, 0);
    check(`缓存清理成功（${statsBefore.files} 个文件 → 0）`);
    await closeSettings();

    /* ------------------------------------------------------------------ */
    step('10. 渲染进程错误汇总');
    assert.deepEqual(report.pageErrors, [], 'renderer 抛出未捕获异常');
    assert.deepEqual(report.consoleErrors, [], 'renderer 输出了 console.error');
    check('全程没有未捕获异常或 console.error');

    report.finishedAt = new Date().toISOString();
    report.ok = true;
    console.log(`\n✅ EasyDoc 冒烟测试全部通过（${report.checks.length} 项检查）`);
    console.log(`   截图与导出文件：${path.relative(root, outputDir)}`);
  } catch (err) {
    report.error = err instanceof Error ? `${err.message}\n${err.stack}` : String(err);
    if (page) {
      await page.screenshot({ path: path.join(shotsDir, '99-failure.png') }).catch(() => undefined);
      report.screenshots.push(path.relative(root, path.join(shotsDir, '99-failure.png')).replace(/\\/g, '/'));
      console.error('\n[debug] 当前页面标题:', await page.title().catch(() => 'n/a'));
      console.error('[debug] body 文本片段:', (await page.locator('body').innerText().catch(() => '')).slice(0, 1200));
    }
    throw err;
  } finally {
    await app.close().catch(() => undefined);
    await fsp.writeFile(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8').catch(() => undefined);
    await fsp.rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('\n❌ 冒烟测试失败：', err instanceof Error ? err.stack ?? err.message : err);
  process.exitCode = 1;
});
