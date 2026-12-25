import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { EasyDocApi, MenuAction } from '../shared/types';

function subscribe<T extends unknown[]>(channel: string, callback: (...args: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, ...args: unknown[]) => {
    callback(...(args as T));
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: EasyDocApi = {
  platform: process.platform,
  openFileDialog: () => ipcRenderer.invoke('dialog:open'),
  openPath: (path) => ipcRenderer.invoke('file:open', path),
  getRecent: () => ipcRenderer.invoke('recent:get'),
  removeRecent: (path) => ipcRenderer.invoke('recent:remove', path),
  clearRecent: () => ipcRenderer.invoke('recent:clear'),
  readFileBytes: (path) => ipcRenderer.invoke('file:read-bytes', path),
  readTextFile: (path) => ipcRenderer.invoke('file:read-text', path),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  ensurePdf: (path) => ipcRenderer.invoke('pdf:ensure', path),
  exportPdf: (path) => ipcRenderer.invoke('pdf:export', path),
  chooseImageDestination: (mode, baseName) => ipcRenderer.invoke('images:choose-destination', mode, baseName),
  saveImages: (payload) => ipcRenderer.invoke('images:save', payload),
  saveImageAs: (path, name) => ipcRenderer.invoke('images:save-as', path, name),
  getImageSiblings: (path) => ipcRenderer.invoke('images:siblings', path),
  getEngineStatus: () => ipcRenderer.invoke('engine:get'),
  chooseSofficeExecutable: () => ipcRenderer.invoke('engine:choose'),
  setSofficePath: (path) => ipcRenderer.invoke('engine:set', path),
  resetSofficePath: () => ipcRenderer.invoke('engine:reset'),
  getCacheStats: () => ipcRenderer.invoke('cache:stats'),
  clearCache: () => ipcRenderer.invoke('cache:clear'),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  revealInFolder: (path) => ipcRenderer.invoke('app:reveal', path),
  rendererReady: () => ipcRenderer.send('app:renderer-ready'),
  onExternalOpen: (callback) => subscribe<[string]>('file:external-open', callback),
  onMenuAction: (callback) => subscribe<[MenuAction]>('menu:action', callback),
  onEngineChanged: (callback) => subscribe('engine:changed', callback),
};

contextBridge.exposeInMainWorld('easydoc', api);
