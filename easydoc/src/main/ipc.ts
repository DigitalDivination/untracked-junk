import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type {
  AppInfo,
  CacheStats,
  EngineStatus,
  ExportPdfResult,
  FileInfo,
  ImageSiblingsResult,
  OpenFileResult,
  RecentEntry,
  SaveImagesPayload,
  SaveImagesResult,
  TextContent,
} from '../shared/types';
import { DOCUMENT_EXTENSIONS, IMAGE_EXTENSIONS } from '../shared/format';
import { isSafeExternalUrl } from '../shared/markdown';
import type { CacheManager } from './core/cache';
import type { EngineManager } from './core/engine';
import { chooseImageDestination, saveImageAs, saveImages } from './core/exports';
import {
  inspectFile,
  listImageSiblings,
  readFileBytes,
  readTextFile,
} from './core/files';
import type { PdfService } from './core/pdf';
import type { Store } from './core/store';

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label}无效`);
  return value;
}

export interface IpcContext {
  store: Store;
  cache: CacheManager;
  engines: EngineManager;
  pdf: PdfService;
  getWindow: () => BrowserWindow | null;
}

export function registerIpc(ctx: IpcContext) {
  const { store, cache, engines, pdf, getWindow } = ctx;
  const parent = () => getWindow();

  ipcMain.handle('dialog:open', async () => {
    const win = parent();
    const options: Electron.OpenDialogOptions = {
      title: '打开文件',
      properties: ['openFile'],
      filters: [
        { name: '所有支持的文件', extensions: [...DOCUMENT_EXTENSIONS, ...IMAGE_EXTENSIONS] },
        { name: 'Word 文档', extensions: ['docx', 'doc', 'rtf', 'odt'] },
        { name: 'PDF 文档', extensions: ['pdf'] },
        { name: '文本与 Markdown', extensions: ['txt', 'md', 'markdown'] },
        { name: '图片', extensions: [...IMAGE_EXTENSIONS] },
      ],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle('file:open', async (_event, rawPath: unknown): Promise<OpenFileResult> => {
    const filePath = requireString(rawPath, '文件路径');
    try {
      const file: FileInfo = await inspectFile(filePath);
      const recent = store.addRecent(file);
      return { file, recent };
    } catch (err) {
      const resolved = path.resolve(filePath);
      const message = err instanceof Error ? err.message : String(err);
      if (/不存在|已被移动/.test(message)) {
        store.removeRecent(resolved);
      }
      throw err;
    }
  });

  ipcMain.handle('recent:get', (): RecentEntry[] => store.getRecent());
  ipcMain.handle('recent:remove', (_event, rawPath: unknown): RecentEntry[] =>
    store.removeRecent(requireString(rawPath, '文件路径')),
  );
  ipcMain.handle('recent:clear', (): RecentEntry[] => store.clearRecent());

  ipcMain.handle('file:read-bytes', async (_event, rawPath: unknown): Promise<Uint8Array> =>
    readFileBytes(requireString(rawPath, '文件路径')),
  );
  ipcMain.handle('file:read-text', async (_event, rawPath: unknown): Promise<TextContent> =>
    readTextFile(requireString(rawPath, '文件路径')),
  );

  ipcMain.handle('pdf:ensure', async (_event, rawPath: unknown) => {
    return pdf.ensurePdf(requireString(rawPath, '文件路径'));
  });
  ipcMain.handle('pdf:export', async (_event, rawPath: unknown): Promise<ExportPdfResult> => {
    return pdf.exportPdf(requireString(rawPath, '文件路径'), parent());
  });

  ipcMain.handle('images:choose-destination', async (_event, mode: unknown, baseName: unknown) => {
    if (mode !== 'zip' && mode !== 'folder') throw new Error('无效的导出方式');
    return chooseImageDestination(mode, requireString(baseName, '文件名'), parent());
  });
  ipcMain.handle('images:save', async (_event, payload: unknown): Promise<SaveImagesResult> => {
    if (!payload || typeof payload !== 'object') throw new Error('导出参数无效');
    const p = payload as SaveImagesPayload;
    const normalized: SaveImagesPayload = {
      mode: p.mode,
      destination: requireString(p.destination, '输出位置'),
      baseName: typeof p.baseName === 'string' ? p.baseName : 'EasyDoc',
      ext: p.ext,
      pages: Array.isArray(p.pages)
        ? p.pages.map((page) => ({
            pageNumber: page.pageNumber,
            data: page.data instanceof Uint8Array ? page.data : new Uint8Array(page.data ?? []),
          }))
        : [],
    };
    return saveImages(normalized);
  });
  ipcMain.handle('images:save-as', async (_event, rawPath: unknown, rawName: unknown) => {
    return saveImageAs(
      requireString(rawPath, '图片路径'),
      typeof rawName === 'string' && rawName.trim() ? rawName : path.basename(String(rawPath)),
      parent(),
    );
  });
  ipcMain.handle('images:siblings', async (_event, rawPath: unknown): Promise<ImageSiblingsResult> => {
    return listImageSiblings(requireString(rawPath, '图片路径'));
  });

  ipcMain.handle('engine:get', async (): Promise<EngineStatus> => engines.redetect());
  ipcMain.handle('engine:choose', async (): Promise<string | null> => {
    const win = parent();
    const options: Electron.OpenDialogOptions = {
      title: '选择 LibreOffice 的 soffice 可执行文件',
      properties: ['openFile'],
      filters:
        process.platform === 'win32'
          ? [{ name: 'LibreOffice 程序', extensions: ['exe', 'com'] }, { name: '所有文件', extensions: ['*'] }]
          : [{ name: '所有文件', extensions: ['*'] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.handle('engine:set', async (_event, rawPath: unknown): Promise<EngineStatus> => {
    return engines.setManual(requireString(rawPath, '程序路径'));
  });
  ipcMain.handle('engine:reset', async (): Promise<EngineStatus> => engines.resetToAuto());

  ipcMain.handle('cache:stats', async (): Promise<CacheStats> => cache.getCacheStats());
  ipcMain.handle('cache:clear', async (): Promise<CacheStats> => cache.clearCache());

  ipcMain.handle('app:info', (): AppInfo => ({
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
    userDataPath: app.getPath('userData'),
  }));
  ipcMain.handle('app:open-external', async (_event, rawUrl: unknown) => {
    const url = requireString(rawUrl, '链接');
    if (!isSafeExternalUrl(url)) throw new Error('出于安全考虑，只能打开 http、https 或 mailto 链接');
    await shell.openExternal(url);
  });
  ipcMain.handle('app:reveal', async (_event, rawPath: unknown) => {
    const target = path.resolve(requireString(rawPath, '路径'));
    const stat = await fsp.stat(target).catch(() => null);
    if (!stat) throw new Error('目标文件或文件夹不存在');
    if (stat.isDirectory()) await shell.openPath(target);
    else shell.showItemInFolder(target);
  });
}
