import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Info,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Scan,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FileInfo, ImageSibling } from '@shared/types';
import { formatBytes, formatDateTime } from '@shared/format';

interface Props {
  file: FileInfo;
  onOpenPath: (path: string) => void;
}

interface Point {
  x: number;
  y: number;
}

const MIN_ZOOM = 0.02;
const MAX_ZOOM = 8;

export function ImageViewer({ file, onOpenPath }: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [siblings, setSiblings] = useState<ImageSibling[]>([]);
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);

  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });

  const [fitMode, setFitMode] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [infoOpen, setInfoOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; origin: Point } | null>(null);
  const thumbRefs = useRef(new Map<number, HTMLButtonElement>());

  const active = siblings[index] ?? null;

  // Build sibling list (same folder, natural sort) before showing the image.
  // Layout effect (not passive) so a cached <img> cannot finish loading before we reset state.
  useLayoutEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setLoadError(false);
    setNatural(null);
    setFitMode(true);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    setInfoOpen(false);

    // If the browser already had this image decoded (e.g. it was a thumbnail or was
    // just viewed), the load event may have fired before this effect ran.
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setLoaded(true);
    }

    window.easydoc
      .getImageSiblings(file.path)
      .then((res) => {
        if (cancelled) return;
        if (res.items.length) {
          setSiblings(res.items);
          setIndex(Math.max(0, Math.min(res.items.length - 1, res.index)));
        } else if (file.assetUrl) {
          setSiblings([{ path: file.path, name: file.name, assetUrl: file.assetUrl }]);
          setIndex(0);
        }
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        if (file.assetUrl) setSiblings([{ path: file.path, name: file.name, assetUrl: file.assetUrl }]);
        setIndex(0);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [file.path, file.name, file.assetUrl]);

  // Track stage size, including fullscreen transitions and window resize.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStageSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const btn = thumbRefs.current.get(index);
    btn?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [index, siblings.length]);

  const rotated = useMemo(() => {
    if (!natural) return { w: 1, h: 1 };
    return rotation % 180 === 0
      ? { w: natural.w, h: natural.h }
      : { w: natural.h, h: natural.w };
  }, [natural, rotation]);

  const fitScale = useMemo(() => {
    if (!natural || stageSize.w === 0 || stageSize.h === 0) return 0.5;
    const railReserve = siblings.length > 1 ? 78 : 24;
    const availW = Math.max(160, stageSize.w - 88);
    const availH = Math.max(160, stageSize.h - 116 - railReserve);
    const raw = Math.min(availW / rotated.w, availH / rotated.h, 1);
    return Math.max(MIN_ZOOM, Number(raw.toFixed(4)));
  }, [natural, stageSize, rotated, siblings.length]);

  const actualZoom = fitMode ? fitScale : zoom;
  const busy = !ready || (!loaded && !loadError);

  const clampOffset = useCallback(
    (zoomValue: number, x: number, y: number): Point => {
      if (!natural || stageSize.w === 0 || stageSize.h === 0) return { x, y };
      const w = (rotation % 180 === 0 ? natural.w : natural.h) * zoomValue;
      const h = (rotation % 180 === 0 ? natural.h : natural.w) * zoomValue;
      const maxX = Math.max(0, (w - stageSize.w) / 2 + 28);
      const maxY = Math.max(0, (h - stageSize.h) / 2 + 28);
      return {
        x: Math.min(maxX, Math.max(-maxX, x)),
        y: Math.min(maxY, Math.max(-maxY, y)),
      };
    },
    [natural, rotation, stageSize],
  );

  const zoomTo = useCallback(
    (next: number, focal?: Point) => {
      if (!natural || loadError) return;
      const fit = fitScale;
      const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
      if (clamped <= fit + 0.001) {
        setFitMode(true);
        setOffset({ x: 0, y: 0 });
        return;
      }
      const prev = fitMode ? fit : zoom;
      const ratio = clamped / prev;
      setFitMode(false);
      setZoom(clamped);
      setOffset((old) => {
        if (!focal) return clampOffset(clamped, old.x * ratio, old.y * ratio);
        return clampOffset(clamped, focal.x - (focal.x - old.x) * ratio, focal.y - (focal.y - old.y) * ratio);
      });
    },
    [clampOffset, fitMode, fitScale, loadError, natural, zoom],
  );

  const resetFit = useCallback(() => {
    setFitMode(true);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const toggleActual = useCallback(() => {
    if (!natural) return;
    if (fitMode || Math.abs(actualZoom - 1) > 0.01) zoomTo(1);
    else resetFit();
  }, [actualZoom, fitMode, natural, resetFit, zoomTo]);

  const rotate = useCallback(
    (delta: number) => {
      setOffset({ x: 0, y: 0 });
      setRotation((r) => (r + delta + 360) % 360);
    },
    [],
  );

  const navigate = useCallback(
    (delta: number) => {
      const target = index + delta;
      if (target < 0 || target >= siblings.length) return;
      const next = siblings[target];
      if (next) onOpenPath(next.path);
    },
    [index, onOpenPath, siblings],
  );

  // Wheel: Ctrl/⌘ + wheel zooms around the pointer; two-finger/wheel otherwise pans.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!natural || loadError || !loaded) return;
      if ((event.target as HTMLElement | null)?.closest('.image-rail')) return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = el.getBoundingClientRect();
        const focal = {
          x: event.clientX - rect.left - rect.width / 2,
          y: event.clientY - rect.top - rect.height / 2,
        };
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        zoomTo((fitMode ? fitScale : zoom) * factor, focal);
      } else if (!fitMode) {
        const dx = event.shiftKey ? event.deltaY : event.deltaX;
        const dy = event.shiftKey ? 0 : event.deltaY;
        setOffset((old) => clampOffset(zoom, old.x - dx, old.y - dy));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampOffset, fitMode, fitScale, loadError, loaded, natural, zoom, zoomTo]);

  // Keyboard shortcuts (ignored while a modal is open).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop')) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!loaded) return;
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          navigate(-1);
          break;
        case 'ArrowRight':
          event.preventDefault();
          navigate(1);
          break;
        case '+':
        case '=':
          event.preventDefault();
          zoomTo(actualZoom * 1.25);
          break;
        case '-':
        case '_':
          event.preventDefault();
          zoomTo(actualZoom / 1.25);
          break;
        case '0':
          event.preventDefault();
          resetFit();
          break;
        case '1':
          event.preventDefault();
          zoomTo(1);
          break;
        case 'r':
        case 'R':
          event.preventDefault();
          rotate(90);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actualZoom, loaded, navigate, resetFit, rotate, zoomTo]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || fitMode || !natural || loadError) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, .image-rail, .image-info')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: offset,
    };
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset(
      clampOffset(zoom, drag.origin.x + (event.clientX - drag.startX), drag.origin.y + (event.clientY - drag.startY)),
    );
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      /* ignore */
    }
  };

  const pannable = Boolean(natural) && !fitMode && !loadError;

  return (
    <div
      ref={stageRef}
      className={`image-stage ${dragging ? 'is-dragging' : ''} ${pannable ? 'is-pannable' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest('button, .image-rail, .image-info')) return;
        if (!natural || loadError) return;
        if (fitMode) zoomTo(1);
        else resetFit();
      }}
      onDragStart={(event) => event.preventDefault()}
    >
      <img
        ref={imgRef}
        className={`image-main ${loaded ? 'is-loaded' : ''} ${dragging ? '' : 'is-smooth'}`}
        src={active?.assetUrl ?? file.assetUrl}
        alt={active?.name ?? file.name}
        draggable={false}
        onLoad={(event) => {
          const img = event.currentTarget;
          setNatural({ w: img.naturalWidth, h: img.naturalHeight });
          setLoaded(true);
          setLoadError(false);
        }}
        onError={() => {
          setLoadError(true);
          setLoaded(false);
        }}
        style={{
          transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${actualZoom})`,
          visibility: loaded ? 'visible' : 'hidden',
        }}
      />

      {busy ? (
        <div className="image-loading">
          <div className="spinner spinner-light" />
          <span>正在读取图片…</span>
        </div>
      ) : null}

      {loadError ? (
        <div className="image-error">
          <div className="state-icon state-icon-dark">
            <AlertTriangle size={24} strokeWidth={1.7} />
          </div>
          <h3>无法显示这张图片</h3>
          <p>文件可能已损坏，或使用了当前不支持的编码格式。</p>
        </div>
      ) : null}

      {loaded && !loadError ? (
        <>
          <div className="image-toolbar" role="toolbar" aria-label="图片工具栏">
            <button
              type="button"
              className="image-tool-btn"
              onClick={() => zoomTo(actualZoom / 1.25)}
              title="缩小 (-)"
              aria-label="缩小"
            >
              <ZoomOut size={17} />
            </button>
            <button
              type="button"
              className="image-tool-percent"
              onClick={toggleActual}
              title="切换 100% 与适应窗口"
            >
              {Math.round(actualZoom * 100)}%
            </button>
            <button
              type="button"
              className="image-tool-btn"
              onClick={() => zoomTo(actualZoom * 1.25)}
              title="放大 (+)"
              aria-label="放大"
            >
              <ZoomIn size={17} />
            </button>
            <span className="image-tool-sep" />
            <button
              type="button"
              className={`image-tool-btn ${fitMode ? 'is-active' : ''}`}
              onClick={resetFit}
              title="适应窗口 (0)"
              aria-label="适应窗口"
            >
              <Scan size={17} />
            </button>
            <button
              type="button"
              className="image-tool-btn"
              onClick={() => rotate(-90)}
              title="向左旋转"
              aria-label="向左旋转"
            >
              <RotateCcw size={17} />
            </button>
            <button
              type="button"
              className="image-tool-btn"
              onClick={() => rotate(90)}
              title="向右旋转 (R)"
              aria-label="向右旋转"
            >
              <RotateCw size={17} />
            </button>
            <span className="image-tool-sep" />
            <button
              type="button"
              className={`image-tool-btn ${infoOpen ? 'is-active' : ''}`}
              onClick={() => setInfoOpen((v) => !v)}
              title="图片信息"
              aria-label="图片信息"
            >
              <Info size={17} />
            </button>
            <button
              type="button"
              className="image-tool-btn"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? '退出全屏 (Esc)' : '全屏查看'}
              aria-label={isFullscreen ? '退出全屏' : '全屏查看'}
            >
              {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </div>

          {infoOpen ? (
            <aside className="image-info">
              <h3 title={active?.name ?? file.name}>{active?.name ?? file.name}</h3>
              <dl>
                <div>
                  <dt>格式</dt>
                  <dd>{file.ext.toUpperCase()}</dd>
                </div>
                <div>
                  <dt>尺寸</dt>
                  <dd>
                    {natural?.w} × {natural?.h} px
                  </dd>
                </div>
                <div>
                  <dt>大小</dt>
                  <dd>{formatBytes(file.size)}</dd>
                </div>
                <div>
                  <dt>修改时间</dt>
                  <dd>{formatDateTime(file.mtimeMs)}</dd>
                </div>
                <div>
                  <dt>显示比例</dt>
                  <dd>{Math.round(actualZoom * 100)}%</dd>
                </div>
              </dl>
              <p className="image-info-path" title={file.path}>
                {file.path}
              </p>
            </aside>
          ) : null}

          {siblings.length > 1 ? (
            <div className="image-rail" role="listbox" aria-label="同文件夹图片">
              <button
                type="button"
                className="rail-nav"
                onClick={() => navigate(-1)}
                disabled={index <= 0}
                title="上一张 (←)"
                aria-label="上一张"
              >
                <ChevronLeft size={17} />
              </button>
              <div className="rail-thumbs">
                {siblings.map((item, i) => (
                  <button
                    key={item.path}
                    ref={(el) => {
                      if (el) thumbRefs.current.set(i, el);
                      else thumbRefs.current.delete(i);
                    }}
                    type="button"
                    className={`rail-thumb ${i === index ? 'is-active' : ''}`}
                    onClick={() => {
                      if (i !== index) onOpenPath(item.path);
                    }}
                    title={item.name}
                    aria-label={item.name}
                    aria-selected={i === index}
                    role="option"
                  >
                    <img src={item.assetUrl} alt="" loading="lazy" draggable={false} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="rail-nav"
                onClick={() => navigate(1)}
                disabled={index >= siblings.length - 1}
                title="下一张 (→)"
                aria-label="下一张"
              >
                <ChevronRight size={17} />
              </button>
              <span className="rail-counter">
                {index + 1} / {siblings.length}
              </span>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
