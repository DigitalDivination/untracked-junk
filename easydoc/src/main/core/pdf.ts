import fsp from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog } from 'electron';
import type { EnsurePdfResult, ExportPdfResult } from '../../shared/types';
import { baseNameOf } from '../../shared/format';
import type { CacheManager } from './cache';
import type { EngineManager } from './engine';
import { inspectFile, readFullText } from './files';
import { convertWithLibreOffice, loQueue } from './lo';
import { buildTextPdfHtml } from './text-pdf';

function withPdfExt(target: string): string {
  return target.toLowerCase().endsWith('.pdf') ? target : `${target}.pdf`;
}

async function printHtmlToPdf(html: string, jobDir: string): Promise<Buffer> {
  const htmlPath = path.join(jobDir, 'render.html');
  await fsp.writeFile(htmlPath, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  try {
    await win.loadFile(htmlPath);
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
    });
    return Buffer.from(pdf);
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

export class PdfService {
  private readonly inFlight = new Map<string, Promise<EnsurePdfResult>>();

  constructor(
    private readonly cache: CacheManager,
    private readonly engines: EngineManager,
  ) {}

  async ensurePdf(inputPath: string): Promise<EnsurePdfResult> {
    const info = await inspectFile(inputPath);
    if (info.kind === 'image') throw new Error('图片不需要转换，可直接预览或另存');
    if (info.kind === 'pdf') {
      return { pdfPath: info.path, engine: 'original', cacheHit: true };
    }

    const contentHash = await this.cache.hashFile(info.path);
    let fingerprint: string;
    let engine: EnsurePdfResult['engine'];
    let loBinary: string | undefined;
    let loVersion: string | undefined;

    if (info.kind === 'docx' || info.kind === 'word') {
      const status = await this.engines.requireEngine();
      loBinary = status.path!;
      loVersion = status.version ?? 'unknown';
      fingerprint = `lo-v1|${loVersion}|${loBinary}`;
      engine = 'libreoffice';
    } else {
      fingerprint = `text-v2|${info.kind}`;
      engine = 'text';
    }

    const paths = this.cache.pdfPaths(contentHash, fingerprint);
    if (await this.fileExists(paths.pdfPath)) {
      return { pdfPath: paths.pdfPath, engine, cacheHit: true };
    }

    const existing = this.inFlight.get(paths.pdfPath);
    if (existing) return existing;

    const task = this.generatePdf({
      sourcePath: info.path,
      kind: info.kind,
      title: info.name,
      paths,
      engine,
      loBinary,
      loVersion,
    }).finally(() => {
      this.inFlight.delete(paths.pdfPath);
    });
    this.inFlight.set(paths.pdfPath, task);
    return task;
  }

  private async fileExists(p: string): Promise<boolean> {
    try {
      const stat = await fsp.stat(p);
      return stat.isFile() && stat.size > 4;
    } catch {
      return false;
    }
  }

  private async generatePdf(input: {
    sourcePath: string;
    kind: string;
    title: string;
    paths: { dir: string; pdfPath: string; metaPath: string };
    engine: EnsurePdfResult['engine'];
    loBinary?: string;
    loVersion?: string;
  }): Promise<EnsurePdfResult> {
    const { paths, sourcePath, title } = input;
    const jobDir = await this.cache.createJobDir(input.engine === 'text' ? 'text' : 'lo');
    try {
      if (input.engine === 'libreoffice') {
        const result = await loQueue.run(async () => {
          if (await this.fileExists(paths.pdfPath)) return null;
          return convertWithLibreOffice({
            binary: input.loBinary!,
            version: input.loVersion,
            sourcePath,
            jobDir,
          });
        });
        if (!result) {
          return { pdfPath: paths.pdfPath, engine: input.engine, cacheHit: true };
        }
        await this.cache.writePdfAtomic(paths.dir, paths.metaPath, result.pdfPath, {
          title,
          sourceKind: input.kind,
          engine: 'libreoffice',
          engineVersion: input.loVersion,
        });
      } else {
        const { text } = await readFullText(sourcePath);
        const isMarkdown = input.kind === 'markdown';
        const html = buildTextPdfHtml({
          text,
          kind: isMarkdown ? 'markdown' : 'text',
          title,
        });
        const pdf = await printHtmlToPdf(html, jobDir);
        if (pdf.length < 100 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
          throw new Error('生成 PDF 失败：排版引擎返回了无效结果');
        }
        await this.cache.writePdfAtomic(paths.dir, paths.metaPath, pdf, {
          title,
          sourceKind: input.kind,
          engine: 'text-renderer',
          engineVersion: 'v2',
        });
      }
      return { pdfPath: paths.pdfPath, engine: input.engine, cacheHit: false };
    } finally {
      await fsp.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async exportPdf(sourcePath: string, parent?: BrowserWindow | null): Promise<ExportPdfResult> {
    const info = await inspectFile(sourcePath);
    if (info.kind === 'image') throw new Error('图片可通过“另存为”保存，无需导出 PDF');
    const result = await this.ensurePdf(info.path);
    const options = {
      title: '导出 PDF',
      defaultPath: `${baseNameOf(info.name)}.pdf`,
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    };
    const dialogResult = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options);
    if (dialogResult.canceled || !dialogResult.filePath) return { saved: false };
    const target = withPdfExt(dialogResult.filePath);
    if (path.resolve(target) === path.resolve(info.path)) {
      throw new Error('不能覆盖源文件，请选择其他保存位置');
    }
    if (path.resolve(target) === path.resolve(result.pdfPath)) {
      return { saved: true, path: target };
    }
    await fsp.copyFile(result.pdfPath, target);
    return { saved: true, path: target };
  }
}
