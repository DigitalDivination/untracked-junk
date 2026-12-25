import { escapeHtml, renderMarkdown } from '../../shared/markdown';

const PDF_CSS = `
  @page { size: A4; margin: 19mm 17mm 18mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #211e1a; }
  body {
    font-family: "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", "Times New Roman", serif;
    font-size: 11.2pt;
    line-height: 1.86;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    word-break: break-word;
    overflow-wrap: anywhere;
  }
  .md > :first-child { margin-top: 0; }
  .md h1, .md h2, .md h3, .md h4, .md h5, .md h6 {
    font-family: "Noto Sans CJK SC", "Source Han Sans SC", "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;
    color: #1d1a16;
    line-height: 1.4;
    font-weight: 700;
    break-after: avoid;
    page-break-after: avoid;
    margin: 1.55em 0 0.6em;
  }
  .md h1 { font-size: 22pt; letter-spacing: -0.01em; padding-bottom: 0.42em; border-bottom: 1.5pt solid #d24b2a; margin-top: 0; }
  .md h2 { font-size: 16pt; padding-bottom: 0.25em; border-bottom: 0.6pt solid #ddd4c6; }
  .md h3 { font-size: 13pt; }
  .md h4, .md h5, .md h6 { font-size: 11.5pt; }
  .md p { margin: 0.72em 0; text-align: justify; }
  .md a { color: #b53d20; text-decoration: underline; text-underline-offset: 2pt; }
  .md strong { font-weight: 700; color: #14110e; }
  .md ul, .md ol { margin: 0.65em 0; padding-left: 1.6em; }
  .md li { margin: 0.25em 0; }
  .md li > p { margin: 0.2em 0; }
  .md blockquote {
    margin: 1em 0; padding: 0.35em 0 0.35em 0.95em; border-left: 2.5pt solid #d24b2a;
    color: #5d564d; background: #faf6f0; break-inside: avoid;
  }
  .md blockquote p { margin: 0.25em 0; }
  .md code {
    font-family: "Cascadia Code", "JetBrains Mono", Consolas, "Courier New", monospace;
    font-size: 9.2pt; background: #f3efe8; border: 0.5pt solid #e5ddd1; border-radius: 2.5pt; padding: 0.08em 0.34em;
  }
  .md pre {
    margin: 0.95em 0; padding: 10pt 12pt; background: #f6f3ed; border: 0.6pt solid #e4dcd0; border-radius: 4pt;
    white-space: pre-wrap; word-break: break-word; break-inside: avoid; line-height: 1.6;
  }
  .md pre code { background: transparent; border: none; padding: 0; font-size: 9.1pt; }
  .md hr { border: none; border-top: 0.7pt solid #d9d0c3; margin: 1.5em 0; }
  .md table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 10pt; }
  .md th, .md td { border: 0.6pt solid #d7cec1; padding: 5pt 7pt; text-align: left; }
  .md th { background: #f6f2eb; }
  .md img { max-width: 100%; }
  .md input[type="checkbox"] { margin-right: 0.4em; }
  .md-image-placeholder { color: #8b8174; font-style: italic; font-size: 9.5pt; }
  .plain {
    margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
    font-family: "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", "Times New Roman", serif;
    font-size: 11.2pt; line-height: 1.86;
  }
  .doc-footer {
    margin-top: 2.2em; padding-top: 0.6em; border-top: 0.6pt solid #e6dfd4;
    font-family: "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;
    font-size: 8pt; color: #a0978a; letter-spacing: 0.04em;
    display: flex; justify-content: space-between;
  }
`;

export function buildTextPdfHtml(input: {
  text: string;
  kind: 'markdown' | 'text';
  title: string;
}): string {
  const body =
    input.kind === 'markdown'
      ? `<article class="md">${renderMarkdown(input.text)}</article>`
      : `<pre class="plain">${escapeHtml(input.text)}</pre>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:" />
<title>${escapeHtml(input.title)}</title>
<style>${PDF_CSS}</style>
</head>
<body>
${body}
<div class="doc-footer"><span>EasyDoc</span><span>${escapeHtml(input.title)}</span></div>
</body>
</html>`;
}
