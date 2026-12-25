import { Clock, FolderOpen, Upload, X } from 'lucide-react';
import type { EngineStatus, RecentEntry } from '@shared/types';
import { formatRelativeTime, kindLabel } from '@shared/format';
import { KindIcon, kindColorClass } from './KindIcon';

interface SidebarProps {
  recent: RecentEntry[];
  activePath?: string;
  engine: EngineStatus | null;
  onOpenDialog: () => void;
  onOpenRecent: (path: string) => void;
  onRemoveRecent: (path: string) => void;
  onClearRecent: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  recent,
  activePath,
  engine,
  onOpenDialog,
  onOpenRecent,
  onRemoveRecent,
  onClearRecent,
  onOpenSettings,
}: SidebarProps) {
  const shortcut = window.easydoc.platform === 'darwin' ? '⌘O' : 'Ctrl O';

  return (
    <aside className="sidebar">
      <button type="button" className="open-btn" onClick={onOpenDialog}>
        <span className="open-btn-icon">
          <FolderOpen size={16} strokeWidth={2} />
        </span>
        <span className="open-btn-label">打开文件</span>
        <kbd>{shortcut}</kbd>
      </button>
      <p className="sidebar-hint">
        <Upload size={11} /> 或把文件拖到窗口任意位置
      </p>

      <section className="recent-section">
        <div className="section-head">
          <span className="section-eyebrow">最近打开</span>
          {recent.length > 0 ? (
            <button type="button" className="text-btn" onClick={onClearRecent}>
              清空
            </button>
          ) : null}
        </div>
        {recent.length === 0 ? (
          <div className="recent-empty">
            <Clock size={17} strokeWidth={1.6} />
            <span>还没有最近打开的文件</span>
            <small>打开过的文档会出现在这里</small>
          </div>
        ) : (
          <div className="recent-list" role="list">
            {recent.map((item) => {
              const active = activePath === item.path;
              return (
                <div
                  key={item.path}
                  role="listitem"
                  className={`recent-item ${active ? 'is-active' : ''}`}
                  title={item.path}
                >
                  <button
                    type="button"
                    className="recent-main"
                    onClick={() => onOpenRecent(item.path)}
                  >
                    <span className={`kind-tile ${kindColorClass(item.kind)}`}>
                      <KindIcon kind={item.kind} size={15} />
                    </span>
                    <span className="recent-text">
                      <span className="recent-name">{item.name}</span>
                      <span className="recent-meta">
                        {kindLabel(item.kind)} · {formatRelativeTime(item.lastOpened)}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="recent-remove"
                    onClick={(event) => {
                      event.stopPropagation();
                      onRemoveRecent(item.path);
                    }}
                    title="从最近列表中移除"
                    aria-label={`移除 ${item.name}`}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <button
        type="button"
        className={`engine-card ${engine?.available ? 'is-ready' : 'is-missing'}`}
        onClick={onOpenSettings}
        title="查看引擎设置"
      >
        <span className="engine-dot" />
        <span className="engine-text">
          {engine === null ? (
            <>
              <strong>正在检测转换引擎…</strong>
              <small>LibreOffice</small>
            </>
          ) : engine.available ? (
            <>
              <strong>LibreOffice 已就绪</strong>
              <small>版本 {engine.version ?? '已安装'}</small>
            </>
          ) : (
            <>
              <strong>转换引擎未配置</strong>
              <small>配置后解锁版式与导出</small>
            </>
          )}
        </span>
      </button>
    </aside>
  );
}
