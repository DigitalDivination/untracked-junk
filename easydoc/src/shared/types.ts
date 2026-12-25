export type FileKind = 'docx' | 'word' | 'pdf' | 'text' | 'markdown' | 'image';

export interface FileInfo {
  path: string;
  name: string;
  ext: string;
  kind: FileKind;
  size: number;
  mtimeMs: number;
  assetUrl?: string;
}

export interface RecentEntry {
  path: string;
  name: string;
  ext: string;
  kind: FileKind;
  size: number;
  lastOpened: number;
}

export type EngineSource = 'bundled' | 'env' | 'system' | 'manual' | 'missing';

export interface EngineStatus {
  available: boolean;
  path?: string;
  version?: string;
  source: EngineSource;
  detail?: string;
}

export interface EnsurePdfResult {
  pdfPath: string;
  engine: 'libreoffice' | 'text' | 'original';
  cacheHit: boolean;
}

export interface ImageSibling {
  path: string;
  name: string;
  assetUrl: string;
}

export interface ImageSiblingsResult {
  items: ImageSibling[];
  index: number;
}

export interface CacheStats {
  bytes: number;
  files: number;
}

export interface AppInfo {
  version: string;
  platform: NodeJS.Platform;
  isPackaged: boolean;
  userDataPath: string;
}

export interface OpenFileResult {
  file: FileInfo;
  recent: RecentEntry[];
}

export interface ExportPdfResult {
  saved: boolean;
  path?: string;
}

export interface TextContent {
  text: string;
  encoding: string;
  truncated: boolean;
}

export interface SaveImagesPayload {
  mode: 'zip' | 'folder';
  destination: string;
  baseName: string;
  ext: 'png' | 'jpg';
  pages: Array<{ pageNumber: number; data: Uint8Array }>;
}

export interface SaveImagesResult {
  saved: boolean;
  outputPath: string;
  count: number;
}

export type MenuAction = 'open' | 'export-pdf' | 'export-images' | 'settings';

export interface EasyDocApi {
  platform: NodeJS.Platform;
  openFileDialog(): Promise<string | null>;
  openPath(path: string): Promise<OpenFileResult>;
  getRecent(): Promise<RecentEntry[]>;
  removeRecent(path: string): Promise<RecentEntry[]>;
  clearRecent(): Promise<RecentEntry[]>;
  readFileBytes(path: string, maxBytes?: number): Promise<Uint8Array>;
  readTextFile(path: string): Promise<TextContent>;
  getPathForFile(file: File): string;
  ensurePdf(path: string): Promise<EnsurePdfResult>;
  exportPdf(path: string): Promise<ExportPdfResult>;
  chooseImageDestination(mode: 'zip' | 'folder', baseName: string): Promise<string | null>;
  saveImages(payload: SaveImagesPayload): Promise<SaveImagesResult>;
  saveImageAs(path: string, name: string): Promise<ExportPdfResult>;
  getImageSiblings(path: string): Promise<ImageSiblingsResult>;
  getEngineStatus(): Promise<EngineStatus>;
  chooseSofficeExecutable(): Promise<string | null>;
  setSofficePath(path: string): Promise<EngineStatus>;
  resetSofficePath(): Promise<EngineStatus>;
  getCacheStats(): Promise<CacheStats>;
  clearCache(): Promise<CacheStats>;
  getAppInfo(): Promise<AppInfo>;
  openExternal(url: string): Promise<void>;
  revealInFolder(path: string): Promise<void>;
  rendererReady(): void;
  onExternalOpen(callback: (path: string) => void): () => void;
  onMenuAction(callback: (action: MenuAction) => void): () => void;
  onEngineChanged(callback: (status: EngineStatus) => void): () => void;
}
