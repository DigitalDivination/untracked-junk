import { ArrowUpRight, FileDown, Images, ShieldCheck, Upload, ZoomIn } from 'lucide-react';

export function Welcome({ onOpenDialog }: { onOpenDialog: () => void }) {
  const shortcut = window.easydoc.platform === 'darwin' ? '⌘ O' : 'Ctrl O';
  return (
    <div className="welcome">
      <div className="welcome-glow welcome-glow-a" />
      <div className="welcome-glow welcome-glow-b" />
      <div className="welcome-inner">
        <div className="hero-grid">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-dot" />
              LOCAL-FIRST · 本地处理，不上传云端
            </div>
            <h1>
              把文档，
              <br />
              <em>摊开来看。</em>
            </h1>
            <p className="hero-sub">
              打开即读 Word、PDF、纯文本与图片。需要时，一键把版式变成 PDF 或高清图片——全程在本机完成，安静、利落。
            </p>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="art-card art-back">
              <span className="art-line w40" />
              <span className="art-line w78" />
              <span className="art-line w64" />
              <span className="art-line w80" />
              <span className="art-line w52" />
            </div>
            <div className="art-photo">
              <span className="art-sun" />
              <span className="art-mountain art-mountain-a" />
              <span className="art-mountain art-mountain-b" />
            </div>
            <div className="art-card art-front">
              <span className="art-kicker">EASYDOC / 001</span>
              <span className="art-title-line w72" />
              <span className="art-title-line w48" />
              <span className="art-line w88" />
              <span className="art-line w84" />
              <span className="art-line w70" />
              <span className="art-line w56" />
              <span className="art-seal">阅</span>
            </div>
          </div>
        </div>

        <button type="button" className="drop-card" onClick={onOpenDialog}>
          <span className="drop-icon">
            <Upload size={22} strokeWidth={1.8} />
          </span>
          <span className="drop-copy">
            <strong>把文件拖到这里，立即打开</strong>
            <small>或点击选择文件 · DOCX / DOC / PDF / TXT / Markdown / PNG / JPG / WebP / GIF …</small>
          </span>
          <kbd className="drop-kbd">{shortcut}</kbd>
        </button>

        <div className="feature-grid">
          <article className="feature">
            <div className="feature-top">
              <span className="feature-num">01</span>
              <ZoomIn size={17} strokeWidth={1.8} />
            </div>
            <h3>Word 快速预览</h3>
            <p>打开即读，不必等整页转换。版式预览在后台安静生成，就绪后一键切换。</p>
          </article>
          <article className="feature">
            <div className="feature-top">
              <span className="feature-num">02</span>
              <FileDown size={17} strokeWidth={1.8} />
            </div>
            <h3>版式 PDF 与图片</h3>
            <p>Word、文本一键导出 PDF；逐页渲染为 PNG / JPG，按需打包为 ZIP。</p>
          </article>
          <article className="feature">
            <div className="feature-top">
              <span className="feature-num">03</span>
              <Images size={17} strokeWidth={1.8} />
            </div>
            <h3>图片随手可看</h3>
            <p>缩放、拖拽、旋转与同目录翻页。文档与图片，在同一个窗口里安放。</p>
          </article>
        </div>

        <footer className="welcome-foot">
          <span>
            <ShieldCheck size={14} /> 所有内容仅在本机处理
          </span>
          <span className="dot-sep">·</span>
          <span>Word 版式转换与导出由本地 LibreOffice 引擎完成</span>
          <span className="welcome-foot-link">
            <ArrowUpRight size={12} /> v0.1
          </span>
        </footer>
      </div>
    </div>
  );
}
