import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

/* ---------- tiny PNG encoder (RGB, no external deps) ---------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const mix = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

function sceneSunset(width, height) {
  const rgb = Buffer.alloc(width * height * 3);
  const sunX = width * 0.67;
  const sunY = height * 0.34;
  const sunR = Math.min(width, height) * 0.115;
  for (let y = 0; y < height; y += 1) {
    const v = y / height;
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      // Sky gradient: deep plum top -> coral -> warm apricot horizon.
      let r = v < 0.55 ? mix(52, 226, v / 0.55) : mix(226, 250, (v - 0.55) / 0.45);
      let g = v < 0.55 ? mix(44, 128, v / 0.55) : mix(128, 186, (v - 0.55) / 0.45);
      let b = v < 0.55 ? mix(86, 98, v / 0.55) : mix(98, 116, (v - 0.55) / 0.45);
      // Soft sun glow.
      const dSun = Math.hypot(x - sunX, y - sunY);
      const glow = Math.exp(-Math.pow(dSun / (sunR * 3.6), 2));
      r += glow * 42;
      g += glow * 34;
      b += glow * 8;
      // Distant mountain ridge 1.
      const ridge1 =
        height * (0.58 + 0.11 * Math.sin(u * 6.2 + 0.6) + 0.045 * Math.sin(u * 17 + 1.3));
      if (y > ridge1) {
        const t = Math.min(1, (y - ridge1) / (height * 0.12));
        r = mix(172, 128, t);
        g = mix(92, 66, t);
        b = mix(92, 76, t);
      }
      // Mid mountain ridge 2.
      const ridge2 =
        height * (0.69 + 0.065 * Math.sin(u * 9.5 + 2.1) + 0.028 * Math.sin(u * 25 + 0.4));
      if (y > ridge2) {
        const t = Math.min(1, (y - ridge2) / (height * 0.16));
        r = mix(112, 70, t);
        g = mix(58, 42, t);
        b = mix(64, 54, t);
      }
      // Lake at the bottom.
      const shore = height * 0.8 + Math.sin(u * 5) * 6;
      if (y > shore) {
        const t = (y - shore) / (height - shore);
        const ripple = Math.sin(y * 0.38 + Math.sin(x * 0.01) * 2) * 5;
        r = mix(42, 18, t) + glow * 60 * (1 - t) + ripple * 0.4;
        g = mix(47, 24, t) + glow * 44 * (1 - t) + ripple * 0.2;
        b = mix(72, 42, t) + glow * 22 * (1 - t) + ripple * 0.3;
        // Sun reflection column.
        const col = Math.exp(-Math.pow((x - sunX) / (sunR * 0.9), 2));
        if (col > 0.03) {
          const shimmer = 0.5 + 0.5 * Math.sin(y * 0.42 + Math.sin(y * 0.07) * 3);
          const k = col * (1 - t * 0.75) * (0.45 + 0.4 * shimmer);
          r = mix(r, 255, k);
          g = mix(g, 196, k);
          b = mix(b, 128, k * 0.8);
        }
      }
      // Sun disc with soft limb.
      if (dSun < sunR + 2) {
        const k = Math.max(0, Math.min(1, (sunR - dSun) / 2.5 + 0.5));
        r = mix(r, 255, k);
        g = mix(g, 240, k);
        b = mix(b, 206, k);
      }
      // Birds.
      const birds = [
        [0.3, 0.25, 0.018],
        [0.36, 0.2, 0.013],
        [0.41, 0.27, 0.011],
      ];
      for (const [bx, by, bs] of birds) {
        const px = u - bx;
        const py = v - by - Math.pow(Math.abs(px) * 4.2, 0.8) * 0.11 - Math.cos(px * 190) * 0.004;
        if (Math.abs(px) < bs && Math.abs(py) < 0.004) {
          r = mix(r, 44, 0.75);
          g = mix(g, 32, 0.75);
          b = mix(b, 42, 0.75);
        }
      }
      const idx = (y * width + x) * 3;
      rgb[idx] = clamp(r);
      rgb[idx + 1] = clamp(g);
      rgb[idx + 2] = clamp(b);
    }
  }
  return rgb;
}

function sceneBotanical(width, height) {
  const rgb = Buffer.alloc(width * height * 3);
  const circles = [
    { x: 0.3, y: 0.26, r: 0.24, c: [238, 198, 154] },
    { x: 0.72, y: 0.36, r: 0.31, c: [196, 98, 67] },
    { x: 0.42, y: 0.66, r: 0.27, c: [94, 126, 106] },
    { x: 0.7, y: 0.8, r: 0.2, c: [236, 223, 200] },
    { x: 0.2, y: 0.83, r: 0.16, c: [80, 58, 48] },
  ];
  for (let y = 0; y < height; y += 1) {
    const v = y / height;
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const dx = (u - 0.5) * (width / height);
      const dy = v - 0.5;
      const vignette = Math.min(1, Math.hypot(dx, dy) * 1.2);
      let r = mix(244, 214, v * 0.7) - vignette * 24;
      let g = mix(236, 200, v * 0.7) - vignette * 20;
      let b = mix(220, 184, v * 0.7) - vignette * 18;
      for (const c of circles) {
        const dxc = (u - c.x) * (width / height);
        const dyc = v - c.y;
        const d = Math.hypot(dxc, dyc);
        const k = Math.max(0, Math.min(1, (c.r - d) / 0.006));
        if (k > 0) {
          const shade = 1 - d * 0.28;
          r = mix(r, c.c[0] * shade, k * 0.9);
          g = mix(g, c.c[1] * shade, k * 0.9);
          b = mix(b, c.c[2] * shade, k * 0.9);
        }
      }
      // Paper grain.
      const grain = Math.sin(x * 0.37 + y * 0.19) * Math.sin(y * 0.41 - x * 0.13) * 4;
      r += grain;
      g += grain;
      b += grain;
      const idx = (y * width + x) * 3;
      rgb[idx] = clamp(r);
      rgb[idx + 1] = clamp(g);
      rgb[idx + 2] = clamp(b);
    }
  }
  return rgb;
}

function sceneArches(width, height) {
  const rgb = Buffer.alloc(width * height * 3);
  const bg = [232, 223, 206];
  const colors = [
    [210, 75, 42],
    [236, 190, 138],
    [47, 111, 87],
    [38, 34, 30],
  ];
  const arches = [
    { x: 0.24, w: 0.26, h: 0.62, color: 0 },
    { x: 0.5, w: 0.26, h: 0.76, color: 1 },
    { x: 0.76, w: 0.26, h: 0.52, color: 2 },
  ];
  for (let y = 0; y < height; y += 1) {
    const v = y / height;
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];
      const grain = Math.sin(x * 0.23 + y * 0.31) * 3.2;
      r += grain;
      g += grain;
      b += grain;
      // Floor band.
      if (v > 0.82) {
        const t = (v - 0.82) / 0.18;
        r = mix(94, 58, t);
        g = mix(78, 48, t);
        b = mix(66, 42, t);
      }
      for (const a of arches) {
        const cx = a.x;
        const base = 0.82;
        const top = base - a.h;
        const halfW = a.w / 2;
        const aspect = width / height;
        // Rounded arch = rectangle below top+halfW, semicircle above.
        let inside = false;
        if (v <= base && u >= cx - halfW && u <= cx + halfW) {
          if (v >= top + halfW) inside = true;
          else if (Math.hypot((u - cx) * aspect, v - (top + halfW)) <= halfW * aspect) inside = true;
        }
        if (inside) {
          const c = colors[a.color];
          const shade = 0.86 + 0.18 * (1 - v);
          r = c[0] * shade;
          g = c[1] * shade;
          b = c[2] * shade;
        }
      }
      const idx = (y * width + x) * 3;
      rgb[idx] = clamp(r);
      rgb[idx + 1] = clamp(g);
      rgb[idx + 2] = clamp(b);
    }
  }
  return rgb;
}

/* ---------- minimal but valid DOCX ---------- */

async function makeDocx() {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="SimSun"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:color w:val="D24B2A"/><w:sz w:val="48"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="221F1A"/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CFC6B8"/><w:left w:val="single" w:sz="4" w:color="CFC6B8"/><w:bottom w:val="single" w:sz="4" w:color="CFC6B8"/><w:right w:val="single" w:sz="4" w:color="CFC6B8"/><w:insideH w:val="single" w:sz="4" w:color="CFC6B8"/><w:insideV w:val="single" w:sz="4" w:color="CFC6B8"/></w:tblBorders></w:tblPr></w:style>
</w:styles>`,
  );

  const p = (text, opts = {}) => {
    const style = opts.style ? `<w:pStyle w:val="${opts.style}"/>` : '';
    const spacing = opts.spacing ? `<w:spacing ${opts.spacing}/>` : '';
    const aligns = opts.align ? `<w:jc w:val="${opts.align}"/>` : '';
    const rPr = `${opts.bold ? '<w:b/>' : ''}${opts.color ? `<w:color w:val="${opts.color}"/>` : ''}${
      opts.size ? `<w:sz w:val="${opts.size}"/>` : ''
    }`;
    const runs = text
      .split(/(\*\*[^*]+\*\*)/g)
      .filter(Boolean)
      .map((part) => {
        const bold = part.startsWith('**') && part.endsWith('**');
        const content = bold ? part.slice(2, -2) : part;
        const runProps = bold ? `<w:rPr>${rPr.includes('<w:b/>') ? rPr : `<w:b/>${rPr}`}</w:rPr>` : rPr ? `<w:rPr>${rPr}</w:rPr>` : '';
        return `<w:r>${runProps}<w:t xml:space="preserve">${content
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')}</w:t></w:r>`;
      })
      .join('');
    return `<w:p><w:pPr>${style}${aligns}${spacing}</w:pPr>${runs}</w:p>`;
  };

  const bullet = (text) =>
    `<w:p><w:pPr><w:ind w:left="420" w:hanging="240"/><w:spacing w:after="80"/></w:pPr><w:r><w:t xml:space="preserve">•  ${text}</w:t></w:r></w:p>`;

  const cell = (text, bold = false, fill) =>
    `<w:tc><w:tcPr><w:tcW w:w="2600" w:type="dxa"/>${
      fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''
    }</w:tcPr><w:p><w:pPr><w:spacing w:after="40" w:line="260" w:lineRule="auto"/></w:pPr><w:r>${
      bold ? '<w:rPr><w:b/></w:rPr>' : ''
    }<w:t>${text}</w:t></w:r></w:p></w:tc>`;

  const row = (a, b, c, header = false) =>
    `<w:tr>${cell(a, header, header ? 'F3EEE5' : undefined)}${cell(b, header, header ? 'F3EEE5' : undefined)}${cell(
      c,
      header,
      header ? 'F3EEE5' : undefined,
    )}</w:tr>`;

  const body = [
    p('EasyDoc 示例文档', { style: 'Title' }),
    p('这是一份用于验证本地 Word 快速预览的示例 DOCX。文件由脚本生成，不包含任何远程资源。', {
      color: '5E574C',
    }),
    p('一、它可以做什么', { style: 'Heading1' }),
    bullet('打开即读：无需等待 LibreOffice，直接解析文档结构并渲染。'),
    bullet('版式预览：配置本地 LibreOffice 后，可切换为高保真 PDF 版式。'),
    bullet('导出分享：一键导出 PDF，或逐页渲染为 PNG / JPG 图片。'),
    p('二、功能对照', { style: 'Heading1' }),
    `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>${row(
      '能力',
      '输入格式',
      '是否依赖引擎',
      true,
    )}${row('快速预览', 'DOCX', '否')}${row('版式 / 导出', 'DOC / DOCX / RTF / ODT', '是，需要 LibreOffice')}${row(
      'PDF 阅读',
      'PDF',
      '否',
    )}</w:tbl>`,
    p('三、版式示例', { style: 'Heading1' }),
    p('下面是一段较长的正文，用来观察行距、首行缩进和中文字体的排版效果。EasyDoc 会尽量保留段落样式、标题层级、表格与对齐方式；在快速预览中，字体替换可能导致细微差异，若需要与打印一致的版式，请切换到“版式预览”。', {
      spacing: 'w:line="360" w:lineRule="auto" w:after="180"',
    }),
    p('加粗文字示例：这一段中的 **EasyDoc** 为加粗强调，红色文字示例为 **导出 PDF**。', {
      spacing: 'w:line="360" w:lineRule="auto"',
    }),
    p('—— 示例文档结束 ——', { align: 'center', color: '8E8577', spacing: 'w:before="360"' }),
  ].join('');

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${body}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>
  </w:body>
</w:document>`;
  zip.file('word/document.xml', document);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const TEXT_FIXTURE = `EasyDoc 本地文档阅览室
========================

这是一个纯文本示例文件，用来验证 TXT 的读取、中文显示与 PDF 导出。

一、为什么选择本地处理
把所有文档上传到云端，既慢，也让人心里不踏实。EasyDoc 把文件读取、排版和转换都放在这台电脑上完成：断网也能用，文件不会离开本机。

二、支持的文件类型
- Word：.docx（快速预览 + 版式预览）、.doc / .rtf / .odt（通过 LibreOffice 转 PDF）
- PDF：.pdf
- 文本：.txt、.md / .markdown
- 图片：PNG、JPG、WebP、GIF、BMP、ICO、SVG、AVIF

三、键盘与操作
在图片查看器中：方向键切换上一张 / 下一张，加减号缩放，R 旋转，0 适应窗口，1 查看 100%，双击切换适应与原始大小。

四、导出
点击顶部的“导出 PDF”把当前文档保存为 PDF；点击“导出图片”可以把每一页渲染为 PNG 或 JPG，并打包成 ZIP 或直接输出到文件夹。

—— 示例文本结束 ——
`;

const MARKDOWN_FIXTURE = `# EasyDoc 使用指南

> 把文档摊开来看：本地、安静、利落。

EasyDoc 是一款**本地优先**的桌面文档阅览工具。它不依赖任何在线服务，文件读取、排版、转换与导出都在本机完成。

## 一、快速开始

1. 拖入文件：把任意受支持的文件拖到窗口任意位置。
2. 最近打开：侧栏会记住最近 12 个文件，下次双击即可继续阅读。
3. 再次打开：按 \`Ctrl+O\`（macOS 为 \`⌘O\`）选择文件。

> **提示**：所有内容仅在本机处理，文件不会上传到任何服务器。

## 二、支持格式一览

| 类型 | 扩展名 | 预览方式 | 导出 |
| --- | --- | --- | --- |
| Word | \`docx\` | 快速预览 / 版式预览 | PDF、PNG、JPG |
| Word（旧格式） | \`doc\` \`rtf\` \`odt\` | 版式预览 | PDF、PNG、JPG |
| PDF | \`pdf\` | 内置 PDF 阅读器 | 另存 PDF、图片 |
| 纯文本 | \`txt\` | 纸张排版预览 | PDF、PNG、JPG |
| Markdown | \`md\` \`markdown\` | 渲染预览 | PDF、PNG、JPG |
| 图片 | \`png\` \`jpg\` \`webp\` \`gif\` … | 图片查看器 | 另存为 |

## 三、Word 文档的两种看法

- **快速预览**：打开即读。基于 \`docx-preview\` 在本地解析 DOCX，不必等待转换，适合快速浏览内容。
- **版式预览**：高保真还原。调用本地 LibreOffice 无头模式生成 PDF，再由内置 PDF.js 渲染，所见即所得。

> 如果尚未安装 LibreOffice，快速预览、PDF、文本与图片预览仍然可用；版式预览与 Word 导出会提示配置引擎。

### 如何配置 LibreOffice

1. 打开 **设置**（右上角齿轮，或按 \`Ctrl+,\`）。
2. 点击 **选择 soffice 程序…**，选中 \`soffice.exe\`（Windows）或 \`soffice\`（macOS / Linux）。
3. 也可以点击 **自动检测**，让 EasyDoc 在系统路径和常见安装位置中查找。

\`\`\`text
Windows 默认位置：C:\\Program Files\\LibreOffice\\program\\soffice.exe
macOS 默认位置：/Applications/LibreOffice.app/Contents/MacOS/soffice
Linux 常见位置：/usr/bin/soffice
\`\`\`

## 四、导出 PDF 与图片

### 导出 PDF

点击顶部 **导出 PDF**，选择保存位置即可。导出的 PDF 与版式预览一致，适合打印或分享。

### 导出图片

点击 **导出图片**，可以选择：

- 图片格式：**PNG**（无损，文字与线条更锐利）或 **JPG**（体积更小）。
- 分辨率：**96 DPI**（屏幕预览）、**150 DPI**（日常分享）、**300 DPI**（高清印刷）。
- 页面范围：全部页面，或自定义范围，例如 \`1-3, 5\`。
- 输出方式：**导出为 ZIP**，或直接写入某个文件夹。

## 五、图片查看器

图片查看器提供缩放、拖拽平移、旋转、全屏、信息面板以及同文件夹缩略图翻页。

- 使用 \`Ctrl + 滚轮\`（macOS 为 \`⌘ + 滚轮\`）以指针为中心缩放。
- 放大后按住鼠标左键拖拽平移；双击在 **适应窗口** 与 **100%** 之间切换。
- 按 \`R\` 向右旋转 90°，按 \`0\` 适应窗口，按 \`1\` 查看原始大小。
- 同目录下的图片会按自然顺序排成缩略图条，方向键即可翻页。

## 六、隐私与缓存

EasyDoc 完全离线运行：

- **不联网**：应用不会发起任何文档相关的网络请求。
- **本地缓存**：版式 PDF 等中间结果保存在本机用户数据目录，可在设置中随时清理。
- **链接安全**：Markdown 中的原始 HTML 会被转义，只允许打开 \`http\`、\`https\` 与 \`mailto\` 链接。

> 更多信息请访问 [LibreOffice 官方网站](https://www.libreoffice.org/)。

## 七、常见问题

**Q：为什么 Word 版式预览按钮是灰色的？**
A：尚未检测到 LibreOffice 转换引擎。请先在设置中安装或指定 \`soffice\` 程序。

**Q：转换后的文件保存在哪里？**
A：保存在本机用户数据目录的缓存中，不会上传。你可以在设置中查看缓存大小并一键清理。

**Q：导出图片时选多少 DPI？**
A：日常分享推荐 150 DPI，打印或存档推荐 300 DPI。分辨率越高，生成时间与文件体积越大。

---

感谢使用 EasyDoc。希望它能让每一次阅读都安静、利落。
`;

/* ---------- minimal RTF (legacy Word format handled by LibreOffice) ---------- */

function rtfEscape(text) {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (ch === '\\' || ch === '{' || ch === '}') out += `\\${ch}`;
    else if (code > 127) out += `\\u${code > 32767 ? code - 65536 : code}?`;
    else out += ch;
  }
  return out;
}

function makeRtf() {
  const p = (text, extra = '') =>
    `\\pard\\sa160\\sl360\\slmult1\\fs24\\cf2 ${extra ? `{${extra}${rtfEscape(text)}}` : rtfEscape(text)}\\par\n`;
  const head = (text) => `\\pard\\sa120\\sb240\\keepn\\fs32\\b\\cf2 ${rtfEscape(text)}\\b0\\par\n`;
  return [
    '{\\rtf1\\ansi\\ansicpg936\\deff0',
    '{\\fonttbl{\\f0\\fnil\\fcharset134 Microsoft YaHei;}{\\f1\\fswiss\\fcharset0 Calibri;}}',
    '{\\colortbl;\\red210\\green75\\blue42;\\red35\\green31\\blue27;}',
    '\\paperw11906\\paperh16838\\margl1440\\margr1440\\margt1440\\margb1440',
    `\\pard\\sa240\\fs44\\b\\cf1 ${rtfEscape('EasyDoc 旧版文档示例（RTF）')}\\b0\\par\n`,
    p('这是一份 RTF 示例文件，用来验证 DOC / RTF / ODT 通过 LibreOffice 转换为 PDF 的版式预览流程。'),
    head('一、转换流程'),
    p('EasyDoc 调用本机 LibreOffice 的无头模式，把文档转换为 PDF，再由内置 PDF.js 渲染，因此版式与打印结果一致。'),
    p('退出码、超时与临时 profile 都由主进程管理，同一时间只运行一个转换任务。'),
    head('二、格式支持'),
    p('RTF、DOC 与 ODT 都会走同一套转换队列，转换结果保存在本地缓存中，再次打开同一文件时可直接命中缓存。'),
    p('如果未配置 LibreOffice，打开这类文件会显示引擎配置引导；DOCX 仍可使用不依赖引擎的快速预览。', '\\b '),
    '\\pard\\qc\\sa120\\sb360\\fs22\\cf2 ' + rtfEscape('—— 示例文档结束 ——') + '\\par',
    '}',
  ].join('\n');
}

export async function createFixtures(targetDir) {
  const dir = path.resolve(targetDir);
  await fsp.mkdir(path.join(dir, 'images'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'single'), { recursive: true });

  const files = {};
  const put = async (rel, data) => {
    const full = path.join(dir, rel);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, data);
    files[rel] = full;
    return full;
  };

  await put('本地演示.txt', TEXT_FIXTURE);
  await put('使用指南.md', MARKDOWN_FIXTURE);
  await put('示例文档.docx', await makeDocx());
  await put('旧版-示例.rtf', makeRtf());
  await put('images/山景-01.png', encodePng(1600, 1000, sceneSunset(1600, 1000)));
  await put('images/山景-02.png', encodePng(900, 1200, sceneBotanical(900, 1200)));
  await put('images/山景-03.png', encodePng(1200, 1200, sceneArches(1200, 1200)));
  await put('single/logo.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" rx="48" fill="#f2efe8"/><circle cx="120" cy="120" r="72" fill="#d24b2a"/><path d="M82 122h76M120 84v76" stroke="#fff8f0" stroke-width="14" stroke-linecap="round"/></svg>`);
  return { dir, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
  const { files } = await createFixtures(out);
  console.log('Fixtures created:');
  for (const [rel, full] of Object.entries(files)) {
    console.log(`  ${rel} (${fs.statSync(full).size} bytes)`);
  }
}
