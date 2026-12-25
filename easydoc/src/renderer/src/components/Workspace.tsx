import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileDown,
  Images,
  Info,
  Loader2,
  RefreshCw,
  Save,
  Settings2,
} from 'lucide-react';
import type { EngineStatus, FileInfo } from '@shared/types';
import { formatBytes, friendlyErrorMessage, kindLabel } from '@shared/format';
import { ExportImagesModal } from './ExportImagesModal';
import { KindIcon, kindColorClass } from './KindIcon';
import type { Notify } from './Toast';
import { DocxQuickView } from './viewers/DocxQuickView';
import { ImageViewer } from './viewers/ImageViewer';
import { PdfViewer } from './viewers/PdfViewer';
import { TextViewer } from './viewers/TextViewer';

interface Props {
  file: FileInfo;
  engine: EngineStatus | null;
  notify: Notify;
  onOpenSettings: () => void;
  onOpenPath: (path: string) => void;
}

type PdfStatus = 'idle' | 'loading' | 'ready' | 'error';

function CenterState({
  loading,
  error,
  title,
  message,
  children,
}: {
  loading?: boolean;
  error?: boolean;
  title: string;
  message?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="center-state center-state-fill">
      {loading ? (
        <div className="spinner" />
      ) : (
        <div className={`state-icon ${error ? 'state-icon-error' : ''}`}>
          <AlertTriangle size={24} strokeWidth={1.7} />
        </div>
      )}
      <h3>{title}</h3>
      {message ? <p>{message}</p> : null}
      {children ? <div className="state-actions">{children}</div> : null}
    </div>
  );
}

export function Workspace({ file, engine, notify, onOpenSettings, onOpenPath }: Props) {
  const isDocx = file.kind === 'docx';
  const isWord = file.kind === 'word';
  const isText = file.kind === 'text' || file.kind === 'markdown';
  const isImage = file.kind === 'image';
  const needsEngine = isDocx || isWord;

  const [view, setView] = useState<'quick' | 'pdf'>('quick');
  const [quickBytes, setQuickBytes] = useState<Uint8Array | null>(null);
  const [quickError, setQuickError] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfStatus, setPdfStatus] = useState<PdfStatus>('idle');
  const [pdfError, setPdfError] = useState('');
  const [busyAction, setBusyAction] = useState<'pdf' | 'images' | 'save' | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const pdfPromiseRef = useRef<Promise<Uint8Array> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const ensurePdfBytes = useCallback((): Promise<Uint8Array> => {
    if (pdfPromiseRef.current) return pdfPromiseRef.current;
    setPdfStatus('loading');
    setPdfError('');
    const task = (async () => {
      const result = await window.easydoc.ensurePdf(file.path);
      const bytes = await window.easydoc.readFileBytes(result.pdfPath);
      if (mountedRef.current) {
        setPdfBytes(bytes);
        setPdfStatus('ready');
      }
      return bytes;
    })().catch((err) => {
      if (mountedRef.current) {
        setPdfStatus('error');
        setPdfError(friendlyErrorMessage(err));
      }
      pdfPromiseRef.current = null;
      throw err;
    });
    pdfPromiseRef.current = task;
    return task;
  }, [file.path]);

  const retryPdf = useCallback(() => {
    pdfPromiseRef.current = null;
    setPdfBytes(null);
    void ensurePdfBytes().catch(() => undefined);
  }, [ensurePdfBytes]);

  // Load Word bytes for the instant preview.
  useEffect(() => {
    if (!isDocx) return;
    let cancelled = false;
    setQuickBytes(null);
    setQuickError('');
    window.easydoc
      .readFileBytes(file.path)
      .then((bytes) => {
        if (!cancelled) setQuickBytes(bytes);
      })
      .catch((err) => {
        if (!cancelled) setQuickError(friendlyErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [file.path, isDocx]);

  // Start PDF generation as soon as a usable path exists.
  useEffect(() => {
    if (file.kind === 'pdf') {
      void ensurePdfBytes().catch(() => undefined);
    } else if (needsEngine && engine?.available) {
      void ensurePdfBytes().catch(() => undefined);
    }
  }, [file.kind, file.path, needsEngine, engine?.available, engine?.path, engine?.version, ensurePdfBytes]);

  const notifyReveal = (path: string) => {
    void window.easydoc.revealInFolder(path).catch(() => undefined);
  };

  const handleExportPdf = useCallback(async () => {
    if (busyAction) return;
    if (needsEngine && !engine?.available) {
      onOpenSettings();
      return;
    }
    setBusyAction('pdf');
    try {
      await ensurePdfBytes();
      const result = await window.easydoc.exportPdf(file.path);
      if (result.saved && result.path) {
        notify('PDF 已导出', 'success', { label: '显示文件', onClick: () => notifyReveal(result.path!) });
      }
    } catch (err) {
      notify(friendlyErrorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  }, [busyAction, engine?.available, ensurePdfBytes, file.path, needsEngine, notify, onOpenSettings]);

  const handleExportImages = useCallback(async () => {
    if (busyAction) return;
    if (needsEngine && !engine?.available) {
      onOpenSettings();
      return;
    }
    setBusyAction('images');
    try {
      await ensurePdfBytes();
      if (mountedRef.current) setExportModalOpen(true);
    } catch (err) {
      notify(friendlyErrorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  }, [busyAction, engine?.available, ensurePdfBytes, file.path, needsEngine, notify, onOpenSettings]);

  const handleSaveImage = useCallback(async () => {
    if (busyAction) return;
    setBusyAction('save');
    try {
      const result = await window.easydoc.saveImageAs(file.path, file.name);
      if (result.saved && result.path) {
        notify('图片已保存', 'success', { label: '显示文件', onClick: () => notifyReveal(result.path!) });
      }
    } catch (err) {
      notify(friendlyErrorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setBusyAction(null);
    }
  }, [busyAction, file.name, file.path, notify]);

  useEffect(() => {
    return window.easydoc.onMenuAction((action) => {
      if (action === 'export-pdf') void handleExportPdf();
      else if (action === 'export-images') void handleExportImages();
    });
  }, [handleExportPdf, handleExportImages]);

  const engineMissing = needsEngine && engine !== null && !engine.available;
  const engineDetecting = needsEngine && engine === null;

  const exportPdfBusy = busyAction === 'pdf';
  const exportImagesBusy = busyAction === 'images' || (pdfStatus === 'loading' && view === 'pdf' && isDocx);

  const renderQuick = () => {
    if (quickError) {
      return <CenterState error title="无法读取 Word 文档" message={quickError} />;
    }
    if (!quickBytes) {
      return <CenterState loading title="正在准备文档…" message="马上就好，正在读取本地文件。" />;
    }
    return <DocxQuickView bytes={quickBytes} />;
  };

  const renderPdfView = () => {
    if (pdfBytes) return <PdfViewer bytes={pdfBytes} />;
    if (pdfStatus === 'error') {
      return (
        <CenterState error title={isDocx ? '版式预览生成失败' : '无法生成版式视图'} message={pdfError}>
          {engineMissing ? (
            <button type="button" className="btn btn-accent" onClick={onOpenSettings}>
              <Settings2 size={15} /> 配置转换引擎
            </button>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={retryPdf}>
            <RefreshCw size={14} /> 重试
          </button>
          {isDocx ? (
            <button type="button" className="btn btn-ghost" onClick={() => setView('quick')}>
              返回快速预览
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onOpenSettings}>
            <Settings2 size={15} /> 引擎设置
          </button>
        </CenterState>
      );
    }
    if (engineMissing) {
      return (
        <CenterState
          error
          title="需要 LibreOffice 转换引擎"
          message={`查看 .${file.ext} 文档需要先将其转换为 PDF。安装或指定 LibreOffice 后即可自动继续，PDF、文本与图片预览不受影响。`}
        >
          <button type="button" className="btn btn-accent" onClick={onOpenSettings}>
            <Settings2 size={15} /> 配置转换引擎
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void window.easydoc.resetSofficePath().catch(() => undefined)}>
            <RefreshCw size={14} /> 自动检测
          </button>
        </CenterState>
      );
    }
    if (engineDetecting) {
      return <CenterState loading title="正在检测转换引擎…" message="检测完成后会自动开始生成版式视图。" />;
    }
    const loadingMessage = isText
      ? '正在排版并生成 PDF，通常只需要一两秒。'
      : isDocx
        ? '正在生成高保真版式，首次转换需要几秒；完成后会自动切换到版式视图。'
        : '首次转换需要几秒，之后再次打开会直接使用本地缓存。';
    return <CenterState loading title="正在生成版式预览…" message={loadingMessage} />;
  };

  let body: React.ReactNode;
  let notice: React.ReactNode = null;

  if (isImage) {
    body = <ImageViewer file={file} onOpenPath={onOpenPath} />;
  } else if (isText) {
    body = <TextViewer file={file} />;
  } else if (isDocx) {
    if (view === 'quick') {
      body = renderQuick();
      if (pdfStatus === 'error' && pdfBytes === null && !engineMissing) {
        notice = (
          <div className="notice-strip notice-error">
            <AlertTriangle size={14} />
            <span>版式预览生成失败：{pdfError}</span>
            <button type="button" className="strip-btn" onClick={retryPdf}>
              重试
            </button>
            <button type="button" className="strip-btn" onClick={onOpenSettings}>
              设置
            </button>
          </div>
        );
      } else if (engineMissing) {
        notice = (
          <div className="notice-strip notice-warn">
            <Info size={14} />
            <span>未检测到 LibreOffice，当前仅支持快速预览。版式预览与导出需要转换引擎。</span>
            <button type="button" className="strip-btn" onClick={onOpenSettings}>
              配置引擎
            </button>
          </div>
        );
      }
    } else {
      body = renderPdfView();
    }
  } else if (file.kind === 'word') {
    body = renderPdfView();
  } else {
    // PDF source
    if (pdfStatus === 'error' && !pdfBytes) {
      body = (
        <CenterState error title="无法读取 PDF 文件" message={pdfError}>
          <button type="button" className="btn btn-secondary" onClick={retryPdf}>
            <RefreshCw size={14} /> 重试
          </button>
        </CenterState>
      );
    } else if (!pdfBytes) {
      body = <CenterState loading title="正在读取 PDF…" message="正在从本地加载文档内容。" />;
    } else {
      body = <PdfViewer bytes={pdfBytes} />;
    }
  }

  const pdfToggleDisabled = engineMissing || (pdfStatus === 'error' && pdfBytes === null && !engineMissing);
  const pdfToggleLoading = pdfStatus === 'loading' && !pdfBytes;

  return (
    <section className="workspace">
      <header className="doc-header">
        <div className="file-identity">
          <span className={`kind-tile kind-tile-lg ${kindColorClass(file.kind)}`}>
            <KindIcon kind={file.kind} size={18} />
          </span>
          <div className="file-identity-text">
            <h1 title={file.path}>{file.name}</h1>
            <div className="file-meta">
              <span>{kindLabel(file.kind)}</span>
              <span className="meta-dot" />
              <span>{formatBytes(file.size)}</span>
              {isDocx ? (
                <>
                  <span className="meta-dot" />
                  <span className="file-mode-chip">{view === 'quick' ? '快速预览' : '版式预览'}</span>
                </>
              ) : null}
              {isText ? (
                <>
                  <span className="meta-dot" />
                  <span className="file-mode-chip">文本排版</span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="doc-actions">
          {isDocx ? (
            <div className="segmented doc-switch" role="tablist" aria-label="预览模式">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'quick'}
                className={view === 'quick' ? 'is-active' : ''}
                onClick={() => setView('quick')}
              >
                快速预览
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'pdf'}
                className={view === 'pdf' ? 'is-active' : ''}
                disabled={pdfToggleDisabled}
                title={
                  engineMissing
                    ? '需要先配置 LibreOffice 转换引擎'
                    : pdfStatus === 'error' && !pdfBytes
                      ? '生成失败，请先重试或检查引擎设置'
                      : '查看高保真版式'
                }
                onClick={() => {
                  setView('pdf');
                  if (pdfStatus === 'error' && !pdfBytes) retryPdf();
                }}
              >
                版式预览
                {pdfToggleLoading ? <Loader2 size={12} className="spin" /> : null}
              </button>
            </div>
          ) : null}

          {isImage ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleSaveImage()}
              disabled={busyAction !== null}
            >
              {busyAction === 'save' ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              另存为
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleExportImages()}
                disabled={busyAction === 'pdf' || exportImagesBusy}
                title="将每页渲染为 PNG / JPG，可打包 ZIP 或输出到文件夹"
              >
                {exportImagesBusy ? <Loader2 size={15} className="spin" /> : <Images size={15} />}
                导出图片
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => void handleExportPdf()}
                disabled={exportPdfBusy}
                title={file.kind === 'pdf' ? '将当前 PDF 另存一份' : '生成 PDF 并保存到指定位置'}
              >
                {exportPdfBusy ? <Loader2 size={15} className="spin" /> : <FileDown size={15} />}
                {file.kind === 'pdf' ? '另存 PDF' : '导出 PDF'}
              </button>
            </>
          )}
        </div>
      </header>

      {notice}

      <div className={`viewer-area ${isImage ? 'viewer-area-image' : ''}`}>{body}</div>

      {exportModalOpen && pdfBytes ? (
        <ExportImagesModal
          file={file}
          bytes={pdfBytes}
          onClose={() => setExportModalOpen(false)}
          notify={notify}
        />
      ) : null}
    </section>
  );
}
