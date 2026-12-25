import { LockKeyhole, Settings2 } from 'lucide-react';

export function TitleBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <header className="titlebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <span>E</span>
        </div>
        <span className="brand-name">EasyDoc</span>
        <span className="brand-divider" />
        <span className="brand-tagline">本地文档阅览室</span>
      </div>
      <div className="titlebar-center">
        <LockKeyhole size={12} strokeWidth={2} />
        <span>本地处理 · 文件不会离开这台设备</span>
      </div>
      <div className="titlebar-actions">
        <button
          type="button"
          className="titlebar-btn"
          onClick={onOpenSettings}
          title="设置"
          aria-label="设置"
        >
          <Settings2 size={16} strokeWidth={1.9} />
        </button>
      </div>
    </header>
  );
}
