import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };

const PDF_LOAD_OPTIONS = {
  cMapUrl: 'pdfjs/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: 'pdfjs/standard_fonts/',
  isEvalSupported: false,
};

export async function loadPdfDocument(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const data = new Uint8Array(bytes);
  const task = pdfjsLib.getDocument({ data, ...PDF_LOAD_OPTIONS });
  return task.promise;
}

export function describePdfError(error: unknown): string {
  const err = error as { name?: string; message?: string; code?: number } | null;
  const name = err?.name ?? '';
  const message = err?.message ?? String(error);
  if (name === 'PasswordException' || err?.code === 1) {
    return '这份 PDF 受密码保护，暂不支持打开加密文档';
  }
  if (name === 'InvalidPDFException') {
    return 'PDF 文件已损坏，或不是有效的 PDF 文档';
  }
  if (name === 'MissingPDFException') {
    return '找不到 PDF 内容';
  }
  if (/worker/i.test(message) && /failed|load|fetch/i.test(message)) {
    return 'PDF 渲染组件加载失败，请重新启动应用后再试';
  }
  if (/out of memory|allocation/i.test(message)) {
    return '文档过大，渲染时内存不足';
  }
  return message || 'PDF 加载失败';
}

export async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg',
  quality?: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('生成图片失败，画布可能过大'))),
      mime,
      quality,
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}
