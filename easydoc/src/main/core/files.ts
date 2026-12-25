import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { FileInfo, FileKind, ImageSibling, ImageSiblingsResult, TextContent } from '../../shared/types';
import { IMAGE_EXTENSIONS, kindFromExtension } from '../../shared/format';

const assetTokens = new Map<string, string>();
const MAX_ASSET_TOKENS = 1200;

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

export function mimeForImage(filePath: string): string | null {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  return IMAGE_MIME[ext] ?? null;
}

export function registerAsset(filePath: string): string {
  const absolute = path.resolve(filePath);
  for (const [token, mapped] of assetTokens) {
    if (mapped === absolute) return `easydoc://asset/${token}`;
  }
  const token = randomBytes(18).toString('hex');
  assetTokens.set(token, absolute);
  if (assetTokens.size > MAX_ASSET_TOKENS) {
    const oldest = assetTokens.keys().next().value;
    if (oldest) assetTokens.delete(oldest);
  }
  return `easydoc://asset/${token}`;
}

export function resolveAsset(token: string): string | null {
  if (!/^[a-f0-9]{24,64}$/i.test(token)) return null;
  return assetTokens.get(token) ?? null;
}

export function classifyPath(filePath: string): FileKind | null {
  return kindFromExtension(path.extname(filePath));
}

export async function inspectFile(inputPath: string): Promise<FileInfo> {
  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    throw new Error('无效的文件路径');
  }
  const filePath = path.resolve(inputPath);
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    throw new Error('文件不存在或已被移动');
  }
  if (!stat.isFile()) throw new Error('请选择一个文件，而不是文件夹');
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const kind = kindFromExtension(ext);
  if (!kind) throw new Error(`暂不支持 .${ext || '未知'} 格式的文件`);

  const info: FileInfo = {
    path: filePath,
    name: path.basename(filePath),
    ext: ext || 'file',
    kind,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
  };
  if (kind === 'image') info.assetUrl = registerAsset(filePath);
  return info;
}

export async function readFileBytes(filePath: string, maxBytes = 300 * 1024 * 1024): Promise<Uint8Array> {
  const absolute = path.resolve(filePath);
  const stat = await fsp.stat(absolute);
  if (!stat.isFile()) throw new Error('目标不是文件');
  if (stat.size > maxBytes) {
    throw new Error(`文件过大（${(stat.size / 1024 / 1024).toFixed(0)} MB），超过预览上限`);
  }
  if (stat.size === 0) throw new Error('文件内容为空');
  const buffer = await fsp.readFile(absolute);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

/** Decode plain text with BOM detection, UTF-8 first, then GB18030 for legacy Chinese files. */
export function decodeTextBuffer(buffer: Buffer): { text: string; encoding: string } {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return { text: buffer.subarray(3).toString('utf8'), encoding: 'UTF-8' };
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(buffer.subarray(2)), encoding: 'UTF-16 LE' };
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(buffer.subarray(2)), encoding: 'UTF-16 BE' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(buffer), encoding: 'UTF-8' };
  } catch {
    try {
      return { text: new TextDecoder('gb18030').decode(buffer), encoding: 'GB18030' };
    } catch {
      return { text: buffer.toString('latin1'), encoding: 'LATIN-1' };
    }
  }
}

const MAX_TEXT_BYTES = 24 * 1024 * 1024;
const MAX_PREVIEW_CHARS = 400_000;

export async function readTextFile(filePath: string): Promise<TextContent> {
  const absolute = path.resolve(filePath);
  const stat = await fsp.stat(absolute);
  if (!stat.isFile()) throw new Error('目标不是文件');
  if (stat.size > MAX_TEXT_BYTES) throw new Error('文本文件超过 24 MB，暂不支持预览');
  const full = decodeTextBuffer(await fsp.readFile(absolute));
  if (full.text.length > MAX_PREVIEW_CHARS) {
    return { text: full.text.slice(0, MAX_PREVIEW_CHARS), encoding: full.encoding, truncated: true };
  }
  return { ...full, truncated: false };
}

/** Read the full text for rendering to PDF (no preview truncation). */
export async function readFullText(filePath: string): Promise<{ text: string; encoding: string }> {
  const absolute = path.resolve(filePath);
  const stat = await fsp.stat(absolute);
  if (!stat.isFile()) throw new Error('目标不是文件');
  if (stat.size > MAX_TEXT_BYTES) throw new Error('文本文件超过 24 MB，暂不支持转换');
  return decodeTextBuffer(await fsp.readFile(absolute));
}

const IMAGE_SET = new Set(IMAGE_EXTENSIONS);

export async function listImageSiblings(filePath: string): Promise<ImageSiblingsResult> {
  const absolute = path.resolve(filePath);
  const dir = path.dirname(absolute);
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return { items: [], index: 0 };
  }
  const candidates = names
    .filter((name) => {
      const ext = path.extname(name).slice(1).toLowerCase();
      return IMAGE_SET.has(ext) && !name.startsWith('.');
    })
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' }));

  const MAX = 300;
  let index = candidates.findIndex((name) => path.join(dir, name) === absolute);
  if (index < 0) {
    candidates.unshift(path.basename(absolute));
    index = 0;
  }
  let start = 0;
  if (candidates.length > MAX) {
    start = Math.max(0, Math.min(index - Math.floor(MAX / 2), candidates.length - MAX));
  }
  const slice = candidates.slice(start, start + MAX);
  const items: ImageSibling[] = [];
  for (const name of slice) {
    const p = path.join(dir, name);
    try {
      const stat = await fsp.stat(p);
      if (!stat.isFile()) continue;
    } catch {
      continue;
    }
    items.push({ path: p, name, assetUrl: registerAsset(p) });
  }
  const activeIndex = items.findIndex((item) => item.path === absolute);
  return { items, index: activeIndex >= 0 ? activeIndex : index };
}
