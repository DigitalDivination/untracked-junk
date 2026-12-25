import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { FileInfo, RecentEntry } from '../../shared/types';

interface StoreData {
  version: 1;
  sofficePath?: string;
  recent: RecentEntry[];
}

const MAX_RECENT = 12;

export class Store {
  private readonly file: string;
  private data: StoreData = { version: 1, recent: [] };
  private writeChain: Promise<void> = Promise.resolve();

  constructor(userDataDir: string) {
    this.file = path.join(userDataDir, 'store.json');
    this.load();
  }

  private load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      this.data = {
        version: 1,
        sofficePath: typeof parsed.sofficePath === 'string' ? parsed.sofficePath : undefined,
        recent: Array.isArray(parsed.recent)
          ? parsed.recent.filter(
              (r): r is RecentEntry =>
                !!r && typeof r.path === 'string' && typeof r.name === 'string' && typeof r.kind === 'string',
            )
          : [],
      };
    } catch {
      this.data = { version: 1, recent: [] };
    }
  }

  private persist() {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeChain = this.writeChain
      .then(async () => {
        await fsp.mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp`;
        await fsp.writeFile(tmp, snapshot, 'utf8');
        await fsp.rename(tmp, this.file);
      })
      .catch((err) => {
        console.error('[store] failed to persist', err);
      });
  }

  getSofficePath(): string | undefined {
    return this.data.sofficePath;
  }

  setSofficePath(value: string | undefined) {
    this.data.sofficePath = value;
    this.persist();
  }

  getRecent(): RecentEntry[] {
    return [...this.data.recent];
  }

  addRecent(file: FileInfo): RecentEntry[] {
    const entry: RecentEntry = {
      path: file.path,
      name: file.name,
      ext: file.ext,
      kind: file.kind,
      size: file.size,
      lastOpened: Date.now(),
    };
    this.data.recent = [entry, ...this.data.recent.filter((r) => r.path !== entry.path)].slice(0, MAX_RECENT);
    this.persist();
    return this.getRecent();
  }

  removeRecent(filePath: string): RecentEntry[] {
    this.data.recent = this.data.recent.filter((r) => r.path !== filePath);
    this.persist();
    return this.getRecent();
  }

  clearRecent(): RecentEntry[] {
    this.data.recent = [];
    this.persist();
    return [];
  }
}
