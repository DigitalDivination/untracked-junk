import fsp from 'node:fs/promises';
import path from 'node:path';
import { dialog } from 'electron';
import JSZip from 'jszip';
import type { ExportPdfResult, SaveImagesPayload, SaveImagesResult } from '../../shared/types';
import { baseNameOf } from '../../shared/format';

export function sanitizeBaseName(name: string): string {
  const cleaned = baseNameOf(name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return (cleaned || 'EasyDoc').slice(0, 80);
}

export async function chooseImageDestination(
  mode: 'zip' | 'folder',
  baseName: string,
  parent?: Electron.BrowserWindow | null,
): Promise<string | null> {
  const safe = sanitizeBaseName(baseName);
  if (mode === 'zip') {
    const options = {
      title: '导出图片为 ZIP',
      defaultPath: `${safe}-图片.zip`,
      filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }],
    };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    return result.filePath.toLowerCase().endsWith('.zip') ? result.filePath : `${result.filePath}.zip`;
  }
  const options = {
    title: '选择图片输出文件夹',
    properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>,
  };
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths[0]) return null;
  return result.filePaths[0];
}

export async function saveImages(payload: SaveImagesPayload): Promise<SaveImagesResult> {
  const { mode, destination, ext, pages } = payload;
  if (typeof destination !== 'string' || !destination.trim()) throw new Error('无效的输出位置');
  if (ext !== 'png' && ext !== 'jpg') throw new Error('仅支持 PNG 或 JPG 格式');
  if (!Array.isArray(pages) || pages.length === 0) throw new Error('没有可导出的页面');
  if (pages.length > 1000) throw new Error('单次最多导出 1000 页图片');

  const base = sanitizeBaseName(payload.baseName);
  const maxNumber = Math.max(...pages.map((p) => p.pageNumber));
  const pad = Math.max(3, String(maxNumber).length);
  const entries: Array<{ name: string; data: Buffer }> = [];
  for (const page of pages) {
    if (!Number.isInteger(page.pageNumber) || page.pageNumber < 1) throw new Error('页码数据无效');
    const data = Buffer.from(page.data);
    if (!data.length) throw new Error(`第 ${page.pageNumber} 页图片为空`);
    if (data.length > 80 * 1024 * 1024) throw new Error(`第 ${page.pageNumber} 页图片过大，请降低分辨率`);
    entries.push({ name: `${base}-${String(page.pageNumber).padStart(pad, '0')}.${ext}`, data });
  }

  if (mode === 'folder') {
    await fsp.mkdir(destination, { recursive: true });
    for (const entry of entries) {
      await fsp.writeFile(path.join(destination, entry.name), entry.data);
    }
    return { saved: true, outputPath: destination, count: entries.length };
  }

  if (mode !== 'zip') throw new Error('无效的导出方式');
  const zip = new JSZip();
  for (const entry of entries) {
    zip.file(entry.name, entry.data, { binary: true });
  }
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 3 },
  });
  await fsp.writeFile(destination, buffer);
  return { saved: true, outputPath: destination, count: entries.length };
}

export async function saveImageAs(
  sourcePath: string,
  name: string,
  parent?: Electron.BrowserWindow | null,
): Promise<ExportPdfResult> {
  const absolute = path.resolve(sourcePath);
  const stat = await fsp.stat(absolute).catch(() => null);
  if (!stat?.isFile()) throw new Error('图片文件不存在或已被移动');
  const ext = path.extname(absolute).slice(1).toLowerCase() || 'png';
  const options = {
    title: '图片另存为',
    defaultPath: name || path.basename(absolute),
    filters: [{ name: `${ext.toUpperCase()} 图片`, extensions: [ext] }],
  };
  const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return { saved: false };
  const target = path.resolve(result.filePath);
  if (target === absolute) return { saved: true, path: target };
  await fsp.copyFile(absolute, target);
  return { saved: true, path: target };
}
