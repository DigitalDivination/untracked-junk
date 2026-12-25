import type { FileKind } from './types';

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'svg', 'avif'];
export const WORD_EXTENSIONS = ['docx', 'doc', 'rtf', 'odt'];
export const DOCUMENT_EXTENSIONS = [...WORD_EXTENSIONS, 'pdf', 'txt', 'md', 'markdown'];

export const ALL_SUPPORTED_EXTENSIONS = [...DOCUMENT_EXTENSIONS, ...IMAGE_EXTENSIONS];

export function kindFromExtension(extWithDot: string): FileKind | null {
  const ext = extWithDot.replace(/^\./, '').toLowerCase();
  if (ext === 'docx') return 'docx';
  if (ext === 'doc' || ext === 'rtf' || ext === 'odt') return 'word';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'txt') return 'text';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (IMAGE_EXTENSIONS.includes(ext)) return 'image';
  return null;
}

export function kindLabel(kind: FileKind): string {
  switch (kind) {
    case 'docx':
    case 'word':
      return 'Word 文档';
    case 'pdf':
      return 'PDF 文档';
    case 'text':
      return '纯文本';
    case 'markdown':
      return 'Markdown';
    case 'image':
      return '图片';
  }
}

export function shortKindLabel(kind: FileKind): string {
  switch (kind) {
    case 'docx':
      return 'DOCX';
    case 'word':
      return 'WORD';
    case 'pdf':
      return 'PDF';
    case 'text':
      return 'TXT';
    case 'markdown':
      return 'MD';
    case 'image':
      return '图片';
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unit]}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  const date = new Date(timestamp);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  if (sameDay) return `今天 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return `昨天 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

export function formatDateTime(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function baseNameOf(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

export function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(idx + 1).toUpperCase() : '';
}

/** Parse "1-3, 5, 8" into a sorted, unique, in-range page list. */
export function parsePageRange(input: string, total: number): { pages: number[]; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) return { pages: [], error: '请输入要导出的页码，例如 1-3, 5' };
  const pages = new Set<number>();
  const parts = trimmed.split(/[,，;；\s]+/).filter(Boolean);
  for (const part of parts) {
    const m = /^(\d+)(?:\s*[-–—~]\s*(\d+))?$/.exec(part);
    if (!m) return { pages: [], error: `无法识别页码 “${part}”` };
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : start;
    if (start < 1 || end < 1) return { pages: [], error: '页码必须从 1 开始' };
    if (start > end) return { pages: [], error: `页码范围 ${part} 的起始页大于结束页` };
    if (end > total) return { pages: [], error: `页码 ${end} 超出文档总页数（共 ${total} 页）` };
    for (let p = start; p <= end; p += 1) pages.add(p);
  }
  if (!pages.size) return { pages: [], error: '请至少选择一页' };
  return { pages: [...pages].sort((a, b) => a - b) };
}

export function friendlyErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  let msg = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^(Error|UnhandledPromiseRejection):\s*/i, '')
    .trim();
  if (/ENOENT|no such file/i.test(msg)) msg = '文件不存在或已被移动';
  if (/EACCES|EPERM/i.test(msg)) msg = '没有权限访问该文件或目录';
  if (/ENOSPC/i.test(msg)) msg = '磁盘空间不足，无法写入文件';
  return msg || '发生未知错误';
}
