import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppInfo, EngineStatus, FileInfo, MenuAction, RecentEntry } from '@shared/types';
import { ALL_SUPPORTED_EXTENSIONS, friendlyErrorMessage } from '@shared/format';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { Toast } from './components/Toast';
import type { Notify, ToastData } from './components/Toast';
import { Welcome } from './components/Welcome';
import { Workspace } from './components/Workspace';

interface ActiveFile {
  file: FileInfo;
  token: number;
}

export default function App() {
  const [active, setActive] = useState<ActiveFile | null>(null);
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const openSeq = useRef(0);
  const dragDepth = useRef(0);

  const dismissToast = useCallback(() => setToast(null), []);

  const notify = useCallback<Notify>((message, tone = 'info', action) => {
    setToast({
      id: Date.now() + Math.random(),
      message,
      tone,
      actionLabel: action?.label,
      onAction: action
        ? () => {
            action.onClick();
          }
        : undefined,
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.actionLabel ? 6500 : 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const openPath = useCallback(
    async (filePath: string) => {
      if (!filePath) return;
      const seq = ++openSeq.current;
      try {
        const result = await window.easydoc.openPath(filePath);
        if (seq !== openSeq.current) return;
        setRecent(result.recent);
        setActive((prev) => ({ file: result.file, token: (prev?.token ?? 0) + 1 }));
      } catch (err) {
        if (seq !== openSeq.current) return;
        notify(friendlyErrorMessage(err), 'error');
        void window.easydoc
          .getRecent()
          .then(setRecent)
          .catch(() => undefined);
      }
    },
    [notify],
  );

  const openDialog = useCallback(async () => {
    try {
      const picked = await window.easydoc.openFileDialog();
      if (picked) await openPath(picked);
    } catch (err) {
      notify(friendlyErrorMessage(err), 'error');
    }
  }, [notify, openPath]);

  const removeRecent = useCallback(async (filePath: string) => {
    try {
      setRecent(await window.easydoc.removeRecent(filePath));
    } catch {
      /* ignore */
    }
  }, []);

  const clearRecent = useCallback(async () => {
    try {
      setRecent(await window.easydoc.clearRecent());
    } catch {
      /* ignore */
    }
  }, []);

  // Bootstrap: subscriptions first, then tell the main process the renderer is ready.
  useEffect(() => {
    document.body.dataset.platform = window.easydoc.platform;
    let disposed = false;

    window.easydoc
      .getRecent()
      .then((items) => {
        if (!disposed) setRecent(items);
      })
      .catch(() => undefined);
    window.easydoc
      .getAppInfo()
      .then((value) => {
        if (!disposed) setInfo(value);
      })
      .catch(() => undefined);

    const offEngine = window.easydoc.onEngineChanged((status) => setEngine(status));
    window.easydoc
      .getEngineStatus()
      .then((status) => {
        if (!disposed) setEngine(status);
      })
      .catch(() => undefined);

    const offExternal = window.easydoc.onExternalOpen((filePath) => {
      void openPath(filePath);
    });

    const offMenu = window.easydoc.onMenuAction((action: MenuAction) => {
      if (action === 'open') void openDialog();
      else if (action === 'settings') setSettingsOpen(true);
    });

    window.easydoc.rendererReady();

    return () => {
      disposed = true;
      offEngine();
      offExternal();
      offMenu();
    };
  }, [openDialog, openPath]);

  useEffect(() => {
    document.title = active ? `${active.file.name} — EasyDoc` : 'EasyDoc — 本地文档阅览室';
  }, [active]);

  // Global drag & drop: drop anywhere to open the first supported file.
  useEffect(() => {
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (dragDepth.current === 0) return;
      event.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event) && dragDepth.current === 0) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragActive(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (!files.length) return;
      const supported = files.find((f) => {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
        return ALL_SUPPORTED_EXTENSIONS.includes(ext);
      });
      const target = supported ?? files[0];
      const filePath = window.easydoc.getPathForFile(target);
      if (!filePath) {
        notify('无法读取拖入的文件，请从本机文件夹拖入文件', 'error');
        return;
      }
      void openPath(filePath);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [notify, openPath]);

  const engineSig = engine
    ? `${engine.available ? 'on' : 'off'}|${engine.path ?? ''}|${engine.version ?? ''}`
    : 'pending';
  const workspaceKey = active
    ? `${active.token}|${active.file.kind === 'docx' || active.file.kind === 'word' ? engineSig : 'static'}`
    : '';

  return (
    <div className={`app ${dragActive ? 'is-dragging-file' : ''}`}>
      <TitleBar onOpenSettings={() => setSettingsOpen(true)} />
      <div className="shell">
        <Sidebar
          recent={recent}
          activePath={active?.file.path}
          engine={engine}
          onOpenDialog={() => void openDialog()}
          onOpenRecent={(filePath) => void openPath(filePath)}
          onRemoveRecent={(filePath) => void removeRecent(filePath)}
          onClearRecent={() => void clearRecent()}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        {active ? (
          <Workspace
            key={workspaceKey}
            file={active.file}
            engine={engine}
            notify={notify}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenPath={(filePath) => void openPath(filePath)}
          />
        ) : (
          <Welcome onOpenDialog={() => void openDialog()} />
        )}
      </div>

      {dragActive ? (
        <div className="drag-overlay" aria-hidden="true">
          <div className="drag-card">
            <div className="drag-icon">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 16V4" />
                <path d="m7 9 5-5 5 5" />
                <path d="M20 16.5v1.6A2.9 2.9 0 0 1 17.1 21H6.9A2.9 2.9 0 0 1 4 18.1v-1.6" />
              </svg>
            </div>
            <strong>松手，即可打开</strong>
            <span>Word 文档、PDF、文本与图片都会在本机直接读取</span>
          </div>
        </div>
      ) : null}

      {settingsOpen ? <SettingsModal engine={engine} info={info} onClose={() => setSettingsOpen(false)} /> : null}

      {toast ? (
        <Toast
          toast={{
            ...toast,
            onAction: toast.onAction
              ? () => {
                  setToast(null);
                  toast.onAction?.();
                }
              : undefined,
          }}
          onDismiss={dismissToast}
        />
      ) : null}
    </div>
  );
}
