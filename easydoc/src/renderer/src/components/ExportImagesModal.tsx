import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FolderOpen, Images, Info, Loader2, X } from 'lucide-react';
import type { FileInfo } from '@shared/types';
import { baseNameOf, formatBytes, friendlyErrorMessage, parsePageRange } from '@shared/format';
import { canvasToBytes, loadPdfDocument } from '../lib/pdf';
import type { PDFDocumentProxy } from '../lib/pdf';
import { Modal } from './Modal';
import type { Notify } from './Toast';

interface Props {
  file: FileInfo;
  bytes: Uint8Array;
  onClose: () => void;
  notify: Notify;
}

type ImageFormat = 'png' | 'jpg';
type Dpi = 96 | 150 | 300;
type PageMode = 'all' | 'custom';
type Phase = 'setup' | 'exporting';

export function ExportImagesModal({ file, bytes, onClose, notify }: Props) {
  const [numPages, setNumPages] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');
  const [format, setFormat] = useState<ImageFormat>('png');
  const [dpi, setDpi] = useState<Dpi>(150);
  const [pageMode, setPageMode] = useState<PageMode>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [phase, setPhase] = useState<Phase>('setup');
  const [exportError, setExportError] = useState('');
  const [destinationMode, setDestinationMode] = useState<'zip' | 'folder'>('zip');
  const [progress, setProgress] = useState({ done: 0, total: 0, saving: false });
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const fullBytesRef = useRef(bytes);

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    loadPdfDocument(fullBytesRef.current)
      .then((loaded) => {
        if (cancelled) {
          void loaded.destroy();
          return;
        }
        doc = loaded;
        pdfRef.current = loaded;
        setNumPages(loaded.numPages);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(friendlyErrorMessage(err));
      });
    return () => {
      cancelled = true;
      pdfRef.current = null;
      if (doc) void doc.destroy().catch(() => undefined);
    };
  }, []);

  const range = useMemo(() => {
    if (numPages === null) return { pages: [] as number[], error: '' };
    if (pageMode === 'all') return { pages: Array.from({ length: numPages }, (_, i) => i + 1), error: '' };
    return parsePageRange(rangeInput, numPages);
  }, [numPages, pageMode, rangeInput]);

  const pagesToExport = range.pages;
  const pageError = pageMode === 'custom' && rangeInput.trim() ? range.error : '';
  const canExport = phase === 'setup' && numPages !== null && pagesToExport.length > 0 && !range.error;
  const exporting = phase === 'exporting';
  const busyTitle = pageMode === 'all' ? `全部 ${numPages ?? '…'} 页` : '自定义范围';

  const runExport = async (destinationMode: 'zip' | 'folder') => {
    if (!canExport) return;
    const baseName = baseNameOf(file.name);
    let destination: string | null = null;
    try {
      destination = await window.easydoc.chooseImageDestination(destinationMode, baseName);
    } catch (err) {
      setExportError(friendlyErrorMessage(err));
      return;
    }
    if (!destination) return;

    setExportError('');
    setDestinationMode(destinationMode);
    setPhase('exporting');
    setProgress({ done: 0, total: pagesToExport.length, saving: false });
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const scale = dpi / 72;
    try {
      let doc = pdfRef.current;
      if (!doc) {
        doc = await loadPdfDocument(fullBytesRef.current);
        pdfRef.current = doc;
      }
      const pages: Array<{ pageNumber: number; data: Uint8Array }> = [];
      for (let i = 0; i < pagesToExport.length; i += 1) {
        const pageNumber = pagesToExport[i];
        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale });
        if (viewport.width > 12000 || viewport.height > 12000) {
          throw new Error(`第 ${pageNumber} 页在 ${dpi} DPI 下尺寸过大，请降低分辨率后重试`);
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('无法创建画布，请降低分辨率后重试');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, viewport, background: '#ffffff' }).promise;
        const data = await canvasToBytes(canvas, mime, format === 'jpg' ? 0.92 : undefined);
        canvas.width = 0;
        canvas.height = 0;
        pages.push({ pageNumber, data });
        setProgress({ done: i + 1, total: pagesToExport.length, saving: false });
      }
      setProgress({ done: pagesToExport.length, total: pagesToExport.length, saving: true });
      const result = await window.easydoc.saveImages({
        mode: destinationMode,
        destination,
        baseName,
        ext: format,
        pages,
      });
      notify(`已导出 ${result.count} 张 ${format.toUpperCase()} 图片`, 'success', {
        label: '显示位置',
        onClick: () => void window.easydoc.revealInFolder(result.outputPath).catch(() => undefined),
      });
      onClose();
    } catch (err) {
      setExportError(friendlyErrorMessage(err));
      setPhase('setup');
    }
  };

  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <Modal
      title="导出图片"
      subtitle={`将 ${file.name} 逐页渲染为高清图片`}
      icon={<Images size={19} strokeWidth={1.8} />}
      onClose={onClose}
      canClose={!exporting}
      footer={
        exporting ? undefined : (
          <>
            <button type="button" className="btn btn-ghost modal-cancel" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!canExport}
              onClick={() => void runExport('folder')}
              title="选择文件夹，直接写入图片文件"
            >
              <FolderOpen size={15} /> 导出到文件夹
            </button>
            <button
              type="button"
              className="btn btn-accent"
              disabled={!canExport}
              onClick={() => void runExport('zip')}
              title="将图片打包为一个 ZIP 压缩包"
            >
              <Images size={15} /> 导出为 ZIP
            </button>
          </>
        )
      }
    >
      {exporting ? (
        <div className="export-progress">
          <div className="export-progress-orb">
            <Loader2 size={26} className="spin" />
          </div>
          <h3>{progress.saving ? '正在打包图片…' : `正在渲染第 ${Math.min(progress.done + 1, progress.total)} / ${progress.total} 页`}</h3>
          <p>
            {format.toUpperCase()} · {dpi} DPI · 输出为{destinationMode === 'zip' ? ' ZIP 压缩包' : '所选文件夹'}
          </p>
          <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <div className="progress-meta">
            <span>
              已完成 {progress.done} / {progress.total} 页
            </span>
            <span>{percent}%</span>
          </div>
          <div className="export-tip">
            <Info size={13} /> 正在本地生成图片，请保持窗口开启
          </div>
        </div>
      ) : (
        <>
          {loadError ? (
            <div className="inline-alert inline-alert-error">
              <X size={15} /> 无法读取 PDF 页面：{loadError}
            </div>
          ) : null}
          {exportError ? (
            <div className="inline-alert inline-alert-error">
              <X size={15} /> {exportError}
            </div>
          ) : null}

          <section className="form-section">
            <div className="form-label">
              <span>图片格式</span>
              <small>PNG 更清晰，JPG 体积更小</small>
            </div>
            <div className="option-grid option-grid-2" role="radiogroup" aria-label="图片格式">
              <button
                type="button"
                role="radio"
                aria-checked={format === 'png'}
                className={`option-card ${format === 'png' ? 'is-selected' : ''}`}
                onClick={() => setFormat('png')}
              >
                <span className="option-title">PNG</span>
                <span className="option-sub">无损 · 文字与线条更锐利</span>
                {format === 'png' ? (
                  <span className="option-check">
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={format === 'jpg'}
                className={`option-card ${format === 'jpg' ? 'is-selected' : ''}`}
                onClick={() => setFormat('jpg')}
              >
                <span className="option-title">JPG</span>
                <span className="option-sub">有损压缩 · 适合分享与预览</span>
                {format === 'jpg' ? (
                  <span className="option-check">
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : null}
              </button>
            </div>
          </section>

          <section className="form-section">
            <div className="form-label">
              <span>分辨率</span>
              <small>数值越高，细节越清晰，文件也越大</small>
            </div>
            <div className="option-grid option-grid-3" role="radiogroup" aria-label="分辨率">
              {(
                [
                  { value: 96, title: '96 DPI', sub: '屏幕预览' },
                  { value: 150, title: '150 DPI', sub: '日常分享' },
                  { value: 300, title: '300 DPI', sub: '高清印刷' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={dpi === item.value}
                  className={`option-card option-card-center ${dpi === item.value ? 'is-selected' : ''}`}
                  onClick={() => setDpi(item.value)}
                >
                  <span className="option-title">{item.title}</span>
                  <span className="option-sub">{item.sub}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="form-section">
            <div className="form-label">
              <span>导出页面</span>
              <small>{busyTitle}</small>
            </div>
            <div className="range-tabs">
              <div className="segmented" role="tablist" aria-label="页面范围">
                <button
                  type="button"
                  role="tab"
                  aria-selected={pageMode === 'all'}
                  className={pageMode === 'all' ? 'is-active' : ''}
                  onClick={() => setPageMode('all')}
                >
                  全部页面
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={pageMode === 'custom'}
                  className={pageMode === 'custom' ? 'is-active' : ''}
                  onClick={() => setPageMode('custom')}
                >
                  自定义范围
                </button>
              </div>
              {pageMode === 'custom' ? (
                <input
                  className={`text-input range-input ${pageError ? 'has-error' : ''}`}
                  value={rangeInput}
                  onChange={(event) => setRangeInput(event.target.value)}
                  placeholder={`例如 1-3, 5（共 ${numPages ?? '…'} 页）`}
                  autoFocus
                  aria-label="页码范围"
                  aria-invalid={Boolean(pageError)}
                />
              ) : null}
            </div>
            {pageMode === 'custom' ? (
              <p className={`field-hint ${pageError ? 'is-error' : ''}`}>
                {pageError || (rangeInput.trim() ? '用逗号分隔多段，用短横线表示连续页码' : '输入要导出的页码，例如 1-3, 5')}
              </p>
            ) : null}
          </section>

          <div className="export-summary">
            <Info size={15} />
            <span>
              {pagesToExport.length > 0
                ? `将生成 ${pagesToExport.length} 张 ${format.toUpperCase()} 图片 · ${dpi} DPI`
                : numPages === null
                  ? '正在读取文档页面…'
                  : '请填写有效的页码范围'}
              <em>
                {pagesToExport.length > 0 ? ` · 文件大小约 ${estimateSize(pagesToExport.length, format, dpi)}` : ''}
              </em>
            </span>
          </div>
        </>
      )}
    </Modal>
  );
}

function estimateSize(count: number, format: ImageFormat, dpi: Dpi): string {
  const factor = dpi === 96 ? 0.4 : dpi === 150 ? 1 : 3.6;
  const perPageKb = format === 'png' ? 420 * factor : 150 * factor;
  return formatBytes(Math.round(count * perPageKb * 1024));
}
