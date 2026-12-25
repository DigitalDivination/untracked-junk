import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderSearch,
  HardDrive,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { AppInfo, CacheStats, EngineStatus } from '@shared/types';
import { formatBytes, friendlyErrorMessage } from '@shared/format';
import { engineSourceLabel } from '../lib/engineLabel';
import { Modal } from './Modal';

interface Props {
  engine: EngineStatus | null;
  info: AppInfo | null;
  onClose: () => void;
}

function InstallHints({ platform }: { platform: string | undefined }) {
  if (platform === 'darwin') {
    return (
      <div className="install-steps">
        <p>
          <b>推荐方式</b>：在终端执行 <code>brew install --cask libreoffice</code>，或从官网下载 macOS 安装包并把
          LibreOffice 拖入“应用程序”。
        </p>
        <p>安装完成后点击“自动检测”，应用会自动找到 /Applications 下的 LibreOffice。</p>
        <p>
          开发或便携版：将 LibreOffice.app 放到 <code>resources/engines/darwin/LibreOffice.app</code>，或设置环境变量{' '}
          <code>EASYDOC_SOFFICE_PATH</code> 指向 <code>Contents/MacOS/soffice</code>。
        </p>
      </div>
    );
  }
  if (platform === 'linux') {
    return (
      <div className="install-steps">
        <p>
          <b>Debian / Ubuntu</b>：<code>sudo apt install libreoffice-writer</code>
        </p>
        <p>
          <b>Fedora</b>：<code>sudo dnf install libreoffice-writer</code>，或使用 Flatpak / Snap 安装。
        </p>
        <p>
          安装后点击“自动检测”。便携版可放到 <code>resources/engines/linux/libreoffice/program/soffice</code>，或用{' '}
          <code>EASYDOC_SOFFICE_PATH</code> 指定路径。Linux 下请确保已安装中文字体（如 Noto CJK）。
        </p>
      </div>
    );
  }
  return (
    <div className="install-steps">
      <p>
        <b>推荐方式</b>：在 PowerShell 中执行 <code>winget install --id TheDocumentFoundation.LibreOffice -e</code>
        ，或从 libreoffice.org 下载安装。默认安装到 Program Files 即可自动识别。
      </p>
      <p>
        安装完成后点击“自动检测”。也可以手动选择{' '}
        <code>…\LibreOffice\program\soffice.exe</code>。
      </p>
      <p>
        <b>随包分发</b>：运行 <code>npm run fetch:libreoffice</code> 可下载 Windows 离线引擎到{' '}
        <code>resources/engines/win32/libreoffice/</code>，之后应用会自动优先使用内置引擎。
      </p>
    </div>
  );
}

export function SettingsModal({ engine, info, onClose }: Props) {
  const [busy, setBusy] = useState<'choose' | 'auto' | 'clear' | null>(null);
  const [error, setError] = useState('');
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [cacheNote, setCacheNote] = useState('');

  useEffect(() => {
    let cancelled = false;
    window.easydoc
      .getCacheStats()
      .then((stats) => {
        if (!cancelled) setCache(stats);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const chooseExecutable = async () => {
    setBusy('choose');
    setError('');
    try {
      const picked = await window.easydoc.chooseSofficeExecutable();
      if (picked) {
        await window.easydoc.setSofficePath(picked);
        setCacheNote('');
      }
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const detectAgain = async () => {
    setBusy('auto');
    setError('');
    try {
      await window.easydoc.resetSofficePath();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const clearCache = async () => {
    setBusy('clear');
    setError('');
    try {
      const stats = await window.easydoc.clearCache();
      setCache(stats);
      setCacheNote('缓存已清理');
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const ready = Boolean(engine?.available);

  return (
    <Modal
      title="设置"
      subtitle="转换引擎与本地缓存"
      icon={<Settings2 size={19} strokeWidth={1.8} />}
      onClose={onClose}
      footer={
        <>
          <span className="modal-foot-note">
            EasyDoc {info?.version ?? ''} · 文件只在本机处理
          </span>
          <button type="button" className="btn btn-dark" onClick={onClose}>
            完成
          </button>
        </>
      }
    >
      {error ? (
        <div className="inline-alert inline-alert-error">
          <AlertTriangle size={15} /> {error}
        </div>
      ) : null}

      <section className="settings-section">
        <div className="settings-section-head">
          <div>
            <h3>Word 版式转换引擎</h3>
            <p>用于 Word 版式预览，以及把 Word 文档导出为 PDF 与图片。</p>
          </div>
          <span className={`status-pill ${ready ? 'is-ready' : 'is-missing'}`}>
            <span className="status-dot" />
            {engine === null ? '检测中' : ready ? '已就绪' : '未配置'}
          </span>
        </div>

        <div className={`engine-panel ${ready ? 'is-ready' : 'is-missing'}`}>
          <div className="engine-panel-icon">
            {ready ? <CheckCircle2 size={22} strokeWidth={1.8} /> : <AlertTriangle size={22} strokeWidth={1.8} />}
          </div>
          <div className="engine-panel-main">
            <strong>
              {ready
                ? `LibreOffice${engine?.version ? ` ${engine.version}` : ''}`
                : engine === null
                  ? '正在检测转换引擎…'
                  : '尚未检测到 LibreOffice'}
            </strong>
            {ready ? (
              <>
                <span className="engine-source">{engine ? engineSourceLabel(engine.source) : ''}</span>
                <code className="path-code" title={engine?.path}>
                  {engine?.path}
                </code>
              </>
            ) : (
              <p>{engine?.detail ?? 'PDF、文本与图片预览不受影响；配置引擎后可使用 Word 版式与导出功能。'}</p>
            )}
          </div>
        </div>

        <div className="settings-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void chooseExecutable()}
            disabled={busy !== null}
          >
            {busy === 'choose' ? <RefreshCw size={14} className="spin" /> : <FolderSearch size={15} />}
            选择 soffice 程序…
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void detectAgain()}
            disabled={busy !== null}
          >
            <RefreshCw size={14} className={busy === 'auto' ? 'spin' : ''} />
            自动检测
          </button>
        </div>

        <details className="install-details" open={!ready}>
          <summary>如何安装或配置转换引擎？</summary>
          <InstallHints platform={info?.platform} />
        </details>
      </section>

      <section className="settings-section">
        <div className="settings-section-head">
          <div>
            <h3>本地缓存</h3>
            <p>版式 PDF、缩略图和转换中间结果保存在本机，用于加速再次打开。</p>
          </div>
        </div>
        <div className="cache-panel">
          <div className="cache-info">
            <span className="cache-icon">
              <HardDrive size={18} strokeWidth={1.8} />
            </span>
            <div>
              <strong>{cache ? formatBytes(cache.bytes) : '正在计算…'}</strong>
              <small>
                {cacheNote || (cache ? `${cache.files} 个缓存文件 · 可随时清理` : '仅统计本地缓存')}
              </small>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-danger"
            onClick={() => void clearCache()}
            disabled={busy !== null || !cache || cache.files === 0}
          >
            {busy === 'clear' ? <RefreshCw size={14} className="spin" /> : <Trash2 size={14} />}
            清理缓存
          </button>
        </div>
        {info ? (
          <p className="settings-path">
            数据目录：<code>{info.userDataPath}</code>
          </p>
        ) : null}
      </section>
    </Modal>
  );
}
