import MarkdownIt from 'markdown-it';

/**
 * Shared, HTML-safe Markdown renderer.
 * Raw HTML is disabled and remote images are reduced to a readable placeholder,
 * so the output can be used both in the preview and in the print-to-PDF window.
 */
export function renderMarkdown(source: string): string {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false,
    typographer: false,
  });

  md.renderer.rules.image = (tokens, idx) => {
    const alt = tokens[idx].content || '未命名图片';
    return `<span class="md-image-placeholder">［图片：${escapeHtml(alt)}］</span>`;
  };

  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    token.attrSet('rel', 'noreferrer noopener');
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  return md.render(source);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeExternalUrl(url: string): boolean {
  return /^(https?:|mailto:)/i.test(url.trim());
}
