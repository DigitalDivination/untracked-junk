import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { friendlyErrorMessage } from '@shared/format';
import { isSafeExternalUrl } from '@shared/markdown';

interface Props {
  bytes: Uint8Array;
}

export function DocxQuickView({ bytes }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const styleRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'rendering' | 'ready' | 'error'>('rendering');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const body = bodyRef.current;
    const style = styleRef.current;
    if (!body || !style) return;
    body.innerHTML = '';
    style.innerHTML = '';
    setStatus('rendering');
    setError('');

    const run = async () => {
      try {
        // Yield one frame so the header and skeleton paint before parsing starts.
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (cancelled) return;
        await renderAsync(bytes.slice(), body, style, {
          className: 'docx',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          experimental: false,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          renderComments: false,
          renderChanges: false,
          useBase64URL: true,
        });
        if (cancelled) return;
        if (!body.querySelector('section, .docx')) {
          throw new Error('没有从文档中读取到可显示的内容');
        }
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setError(friendlyErrorMessage(err) || '无法解析这个 Word 文档');
        setStatus('error');
      }
    };
    void run();

    return () => {
      cancelled = true;
      body.innerHTML = '';
      style.innerHTML = '';
    };
  }, [bytes, attempt]);

  const handleClick = (event: React.MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a');
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute('href') ?? '';
    if (isSafeExternalUrl(href)) void window.easydoc.openExternal(href).catch(() => undefined);
  };

  return (
    <div className="docx-scroll">
      <div className="docx-styles" ref={styleRef} />
      <div
        ref={bodyRef}
        className={`docx-content ${status === 'ready' ? 'is-ready' : ''}`}
        onClick={handleClick}
      />
      {status === 'rendering' ? (
        <div className="docx-skeleton" aria-hidden="true">
          <div className="skeleton-page">
            <span className="sk-line w42 sk-title" />
            <span className="sk-line w88" />
            <span className="sk-line w94" />
            <span className="sk-line w76" />
            <span className="sk-gap" />
            <span className="sk-line w90" />
            <span className="sk-line w86" />
            <span className="sk-line w58" />
          </div>
          <div className="docx-skeleton-label">正在展开文档…</div>
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="center-state">
          <div className="state-icon state-icon-error">
            <AlertTriangle size={24} strokeWidth={1.7} />
          </div>
          <h3>无法快速预览这份文档</h3>
          <p>{error}</p>
          <div className="state-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw size={14} /> 重新解析
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
