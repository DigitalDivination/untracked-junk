import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import type { FileInfo, TextContent } from '@shared/types';
import { friendlyErrorMessage } from '@shared/format';
import { isSafeExternalUrl, renderMarkdown } from '@shared/markdown';

export function TextViewer({ file }: { file: FileInfo }) {
  const [content, setContent] = useState<TextContent | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setContent(null);
    setError('');
    window.easydoc
      .readTextFile(file.path)
      .then((res) => {
        if (!cancelled) setContent(res);
      })
      .catch((err) => {
        if (!cancelled) setError(friendlyErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [file.path]);

  const markdownHtml = useMemo(() => {
    if (!content || file.kind !== 'markdown') return '';
    return renderMarkdown(content.text);
  }, [content, file.kind]);

  const handleClick = (event: React.MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a');
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute('href') ?? '';
    if (isSafeExternalUrl(href)) void window.easydoc.openExternal(href).catch(() => undefined);
  };

  if (error) {
    return (
      <div className="center-state center-state-fill">
        <div className="state-icon state-icon-error">
          <AlertTriangle size={24} strokeWidth={1.7} />
        </div>
        <h3>无法读取文本内容</h3>
        <p>{error}</p>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="center-state center-state-fill">
        <div className="spinner" />
        <h3>正在读取文本…</h3>
      </div>
    );
  }

  return (
    <div className="text-view">
      <div className="text-paper">
        {content.truncated ? (
          <div className="paper-notice">
            <Info size={14} /> 预览仅显示前 40 万字符；导出 PDF 与图片时会使用完整内容。
          </div>
        ) : null}
        {file.kind === 'markdown' ? (
          <article
            className="markdown-body"
            onClick={handleClick}
            dangerouslySetInnerHTML={{ __html: markdownHtml }}
          />
        ) : (
          <pre className="plain-body">{content.text}</pre>
        )}
        <div className="paper-end">
          <span>EasyDoc 文本排版预览</span>
          <span>{content.encoding}</span>
        </div>
      </div>
    </div>
  );
}
