import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { EngineStatus, MenuAction } from '../shared/types';
import { classifyPath } from './core/files';
import { CacheManager } from './core/cache';
import { EngineManager } from './core/engine';
import { PdfService } from './core/pdf';
import { Store } from './core/store';
import { registerIpc } from './ipc';
import { BUNDLE_URL, registerSchemePrivileges, setupProtocol } from './protocol';

app.setName('EasyDoc');
if (process.env.EASYDOC_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.EASYDOC_USER_DATA_DIR));
}

registerSchemePrivileges();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

const pendingExternalPaths: string[] = [];
let rendererReady = false;
let mainWindow: BrowserWindow | null = null;
let store: Store;
let cache: CacheManager;
let engines: EngineManager;
let pdf: PdfService;

const isDev = !app.isPackaged;

function extractSupportedFileFromArgv(argv: string[]): string | undefined {
  const appPath = path.resolve(app.getAppPath());
  for (const raw of argv.slice(1)) {
    if (!raw || raw.startsWith('-')) continue;
    const resolved = path.resolve(raw);
    if (resolved === appPath) continue;
    if (resolved === path.dirname(process.execPath)) continue;
    try {
      const stat = fs.statSync(resolved);
      if (stat.isFile() && classifyPath(resolved)) return resolved;
    } catch {
      /* ignore non-file arguments */
    }
  }
  return undefined;
}

function deliverExternalPath(filePath: string) {
  if (!mainWindow || !rendererReady) {
    pendingExternalPaths.push(filePath);
    return;
  }
  mainWindow.webContents.send('file:external-open', filePath);
}

function flushPendingPaths() {
  if (!mainWindow) return;
  while (pendingExternalPaths.length) {
    const next = pendingExternalPaths.shift()!;
    mainWindow.webContents.send('file:external-open', next);
  }
}

function sendMenuAction(action: MenuAction) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('menu:action', action);
}

function broadcastEngine(status: EngineStatus) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('engine:changed', status);
  }
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [];
  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about', label: '关于 EasyDoc' },
        { type: 'separator' },
        { label: '设置…', accelerator: 'CmdOrCtrl+,', click: () => sendMenuAction('settings') },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 EasyDoc' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 EasyDoc' },
      ],
    });
  } else {
    template.push({
      label: '文件',
      submenu: [
        { label: '打开文件…', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('open') },
        { type: 'separator' },
        {
          label: '导出 PDF…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendMenuAction('export-pdf'),
        },
        {
          label: '导出图片…',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => sendMenuAction('export-images'),
        },
        { type: 'separator' },
        { label: '设置…', accelerator: 'CmdOrCtrl+,', click: () => sendMenuAction('settings') },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    });
  }

  template.push({
    label: '编辑',
    submenu: [
      { role: 'undo', label: '撤销' },
      { role: 'redo', label: '重做' },
      { type: 'separator' },
      { role: 'cut', label: '剪切' },
      { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' },
      { role: 'selectAll', label: '全选' },
    ],
  });

  if (isMac) {
    template.push({
      label: '文件',
      submenu: [
        { label: '打开文件…', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('open') },
        { type: 'separator' },
        {
          label: '导出 PDF…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendMenuAction('export-pdf'),
        },
        {
          label: '导出图片…',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => sendMenuAction('export-images'),
        },
        { type: 'separator' },
        { role: 'close', label: '关闭窗口' },
      ],
    });
  }

  const viewSubmenu: MenuItemConstructorOptions[] = [
    { role: 'togglefullscreen', label: '切换全屏' },
  ];
  if (isDev) {
    viewSubmenu.push({ type: 'separator' }, { role: 'toggleDevTools', label: '开发者工具' });
  }
  template.push({ label: '视图', submenu: viewSubmenu });

  template.push({
    label: '帮助',
    submenu: [
      {
        label: '关于 EasyDoc',
        click: async () => {
          const parent = mainWindow ?? undefined;
          const options = {
            type: 'info' as const,
            title: '关于 EasyDoc',
            message: `EasyDoc ${app.getVersion()}`,
            detail:
              '本地优先的文档与图片阅览工具。\nWord、PDF、纯文本与图片均在本机处理，不会上传文件。\n\n版式转换使用 LibreOffice（需另行安装或内置引擎）。',
            buttons: ['好的'],
          };
          if (parent) await dialog.showMessageBox(parent, options);
          else await dialog.showMessageBox(options);
        },
      },
    ],
  });

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const iconPath = path.join(app.getAppPath(), 'build', 'icon.ico');
  const hasIcon = process.platform === 'win32' && fs.existsSync(iconPath);
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    backgroundColor: '#f2efe8',
    title: 'EasyDoc',
    autoHideMenuBar: true,
    ...(hasIcon ? { icon: iconPath } : {}),
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 15 } }
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: { color: '#f2efe8', symbolColor: '#2a2620', height: 46 },
        }),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  rendererReady = false;

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    const allowed = url.startsWith(BUNDLE_URL) || (devUrl ? url.startsWith(devUrl) : false);
    if (!allowed) {
      event.preventDefault();
      if (/^https?:|^mailto:/i.test(url)) void shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl && !app.isPackaged) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadURL(BUNDLE_URL);
  }
}

app.on('second-instance', (_event, argv) => {
  const filePath = extractSupportedFileFromArgv(argv);
  if (filePath) deliverExternalPath(filePath);
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (classifyPath(filePath)) deliverExternalPath(path.resolve(filePath));
});

if (gotLock) {
  app.whenReady().then(async () => {
    app.setAppUserModelId('com.easydoc.app');
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });

    store = new Store(userData);
    cache = new CacheManager(userData);
    await cache.init();
    engines = new EngineManager(store);
    pdf = new PdfService(cache, engines);
    engines.on('change', broadcastEngine);

    setupProtocol(path.join(app.getAppPath(), 'out', 'renderer'));

    registerIpc({
      store,
      cache,
      engines,
      pdf,
      getWindow: () => mainWindow,
    });

    ipcMain.on('app:renderer-ready', () => {
      rendererReady = true;
      flushPendingPaths();
    });

    buildAppMenu();
    createWindow();

    const startupFile = extractSupportedFileFromArgv(process.argv);
    if (startupFile) pendingExternalPaths.push(startupFile);

    // Engine detection runs in the background after the window is visible.
    setTimeout(() => {
      void engines.redetect();
    }, 150);

    // Cache housekeeping runs after startup so it never slows down first paint.
    setTimeout(() => {
      void cache.prune().catch(() => undefined);
      void cache.cleanupOldJobs().catch(() => undefined);
    }, 4000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
