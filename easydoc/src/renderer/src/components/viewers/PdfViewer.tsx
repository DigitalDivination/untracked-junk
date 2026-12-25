import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { PDFDocumentProxy } from '../../lib/pdf';
import { describePdfError, loadPdfDocument } from '../../lib/pdf';

interface PdfViewerProps {
  bytes: Uint8Array;
}

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  baseWidth: number;
  baseHeight: number;
  scrollEl: HTMLDivElement | null;
  registerRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

function PdfPage({ pdf, pageNumber, scale, baseWidth, baseHeight, scrollEl, registerRef }: PdfPageProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [failed, setFailed] = useState(false);

  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      wrapperRef.current = el;
      registerRef(pageNumber, el);
    },
    [pageNumber, registerRef],
  );

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || !scrollEl) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setNear(entry.isIntersecting);
      },
      { root: scrollEl, rootMargin: '900px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollEl]);

  useEffect(() => {
    if (!near) {
      setRendered(false);
      setFailed(false);
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      return;
    }
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    setFailed(false);
    const run = async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const renderTask = page.render({
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          background: '#ffffff',
        });
        task = renderTask;
        await renderTask.promise;
        if (!cancelled) setRendered(true);
      } catch (err) {
        const name = (err as { name?: string } | null)?.name;
        if (cancelled || name === 'RenderingCancelledException') return;
        console.error('[pdf] page render failed', pageNumber, err);
        setFailed(true);
      }
    };
    void run();
    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        /* ignore */
      }
    };
  }, [pdf, pageNumber, scale, near]);

  const width = Math.max(1, Math.floor(baseWidth * scale));
  const height = Math.max(1, Math.floor(baseHeight * scale));

  return (
    <div
      ref={setRefs}
      className={`pdf-page ${rendered ? 'is-rendered' : ''} ${failed ? 'is-failed' : ''}`}
      style={{ width, height }}
      data-page={pageNumber}
    >
      {!rendered && !failed ? <div className="pdf-page-placeholder" /> : null}
      {failed ? (
        <div className="pdf-page-failed">
          <AlertTriangle size={20} />
          <span>第 {pageNumber} 页渲染失败</span>
        </div>
      ) : null}
      <canvas ref={canvasRef} className="pdf-canvas" aria-label={`第 ${pageNumber} 页`} />
    </div>
  );
}

export function PdfViewer({ bytes }: PdfViewerProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [baseSize, setBaseSize] = useState<{ width: number; height: number } | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [fitWidth, setFitWidth] = useState(true);
  const [manualScale, setManualScale] = useState(1.2);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const pendingScalePage = useRef<number | null>(null);
  const scrollRaf = useRef<number | null>(null);

  const setScrollRef = useCallback((el: HTMLDivElement | null) => {
    setScrollEl(el);
  }, []);

  const registerPage = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) pageRefs.current.set(pageNumber, el);
    else pageRefs.current.delete(pageNumber);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    setPdf(null);
    setBaseSize(null);
    setError('');
    setCurrentPage(1);
    setPageInput('1');
    setFitWidth(true);
    pendingScalePage.current = null;

    (async () => {
      try {
        const doc = await loadPdfDocument(bytes);
        if (cancelled) {
          void doc.destroy();
          return;
        }
        loaded = doc;
        const first = await doc.getPage(1);
        const viewport = first.getViewport({ scale: 1 });
        if (cancelled) return;
        setBaseSize({ width: viewport.width, height: viewport.height });
        setPdf(doc);
      } catch (err) {
        if (!cancelled) setError(describePdfError(err));
      }
    })();

    return () => {
      cancelled = true;
      pageRefs.current.clear();
      if (loaded) void loaded.destroy().catch(() => undefined);
    };
  }, [bytes, reloadKey]);

  useEffect(() => {
    if (!scrollEl) return;
    const update = () => setViewportWidth(scrollEl.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scrollEl);
    return () => observer.disconnect();
  }, [scrollEl]);

  const fitScale = useMemo(() => {
    if (!baseSize) return 1;
    if (viewportWidth <= 0) return 0.9;
    const raw = (viewportWidth - 64) / baseSize.width;
    return Math.min(Math.max(raw, 0.25), 2.2);
  }, [baseSize, viewportWidth]);

  const actualScale = fitWidth ? fitScale : manualScale;

  const scrollToPage = useCallback(
    (page: number, behavior: ScrollBehavior = 'smooth') => {
      const el = scrollEl;
      const target = pageRefs.current.get(page);
      if (!el || !target) return;
      el.scrollTo({ top: Math.max(0, target.offsetTop - 20), behavior });
    },
    [scrollEl],
  );

  const handleScroll = useCallback(() => {
    if (scrollRaf.current !== null) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = null;
      const el = scrollEl;
      if (!el) return;
      const threshold = el.scrollTop + 110;
      let page = 1;
      for (const [num, node] of pageRefs.current) {
        if (node.offsetTop <= threshold) page = num;
      }
      setCurrentPage((prev) => (prev === page ? prev : page));
    });
  }, [scrollEl]);

  useEffect(() => {
    return () => {
      if (scrollRaf.current !== null) cancelAnimationFrame(scrollRaf.current);
    };
  }, []);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    const page = pendingScalePage.current;
    if (page === null || !scrollEl) return;
    pendingScalePage.current = null;
    const raf = requestAnimationFrame(() => scrollToPage(page, 'auto'));
    return () => cancelAnimationFrame(raf);
  }, [actualScale, scrollEl, scrollToPage]);

  const applyZoom = (next: number, anchorPage = currentPage) => {
    const clamped = Math.min(4, Math.max(0.25, Number(next.toFixed(3))));
    pendingScalePage.current = anchorPage;
    setFitWidth(false);
    setManualScale(clamped);
  };

  const commitPage = (value: string) => {
    if (!pdf) return;
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(currentPage));
      return;
    }
    const target = Math.min(pdf.numPages, Math.max(1, parsed));
    setCurrentPage(target);
    setPageInput(String(target));
    scrollToPage(target, 'smooth');
  };

  const stepPage = (delta: number) => {
    if (!pdf) return;
    const target = Math.min(pdf.numPages, Math.max(1, currentPage + delta));
    setCurrentPage(target);
    setPageInput(String(target));
    scrollToPage(target, 'smooth');
  };

  if (error) {
    return (
      <div className="center-state center-state-fill">
        <div className="state-icon state-icon-error">
          <AlertTriangle size={24} strokeWidth={1.7} />
        </div>
        <h3>无法打开这份 PDF</h3>
        <p>{error}</p>
        <div className="state-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((n) => n + 1)}>
            <RefreshCw size={14} /> 重新加载
          </button>
        </div>
      </div>
    );
  }

  if (!pdf || !baseSize) {
    return (
      <div className="center-state center-state-fill">
        <div className="spinner" />
        <h3>正在加载 PDF…</h3>
        <p>页面就绪后会按需渲染，长文档也不会一次占用大量内存。</p>
      </div>
    );
  }

  return (
    <div className="pdf-viewer">
      <div className="pdf-scroll" ref={setScrollRef} onScroll={handleScroll}>
        <div className="pdf-pages">
          {Array.from({ length: pdf.numPages }, (_, index) => (
            <PdfPage
              key={index + 1}
              pdf={pdf}
              pageNumber={index + 1}
              scale={actualScale}
              baseWidth={baseSize.width}
              baseHeight={baseSize.height}
              scrollEl={scrollEl}
              registerRef={registerPage}
            />
          ))}
        </div>
      </div>

      <div className="pdf-dock" role="toolbar" aria-label="PDF 翻页与缩放">
        <button
          type="button"
          className="dock-btn"
          onClick={() => stepPage(-1)}
          disabled={currentPage <= 1}
          title="上一页"
          aria-label="上一页"
        >
          <ChevronLeft size={16} />
        </button>
        <input
          className="dock-input"
          value={pageInput}
          onChange={(event) => setPageInput(event.target.value.replace(/[^\d]/g, ''))}
          onBlur={(event) => commitPage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitPage((event.target as HTMLInputElement).value);
              (event.target as HTMLInputElement).blur();
            }
            if (event.key === 'Escape') setPageInput(String(currentPage));
          }}
          aria-label="当前页码"
          inputMode="numeric"
        />
        <span className="dock-total">/ {pdf.numPages}</span>
        <span className="dock-sep" />
        <button
          type="button"
          className="dock-btn"
          onClick={() => applyZoom(actualScale / 1.15)}
          title="缩小"
          aria-label="缩小"
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="dock-percent"
          onClick={() => {
            if (Math.abs(actualScale - 1) < 0.01) {
              pendingScalePage.current = currentPage;
              setFitWidth(true);
            } else {
              applyZoom(1);
            }
          }}
          title="在 100% 与适应页宽之间切换"
        >
          {Math.round(actualScale * 100)}%
        </button>
        <button
          type="button"
          className="dock-btn"
          onClick={() => applyZoom(actualScale * 1.15)}
          title="放大"
          aria-label="放大"
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className={`dock-btn ${fitWidth ? 'is-active' : ''}`}
          onClick={() => {
            pendingScalePage.current = currentPage;
            setFitWidth(true);
          }}
          title="适应页宽"
          aria-label="适应页宽"
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
