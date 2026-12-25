import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { CacheStats } from '../../shared/types';

export class CacheManager {
  readonly cacheRoot: string;
  readonly pdfRoot: string;
  readonly tempRoot: string;

  constructor(readonly userDataDir: string) {
    // Keep EasyDoc data under its own folder. Chromium already uses
    // `<userData>/Cache` / `<userData>/cache` for its HTTP disk cache.
    const dataRoot = path.join(userDataDir, 'easydoc-data');
    this.cacheRoot = path.join(dataRoot, 'cache');
    this.pdfRoot = path.join(this.cacheRoot, 'pdf');
    this.tempRoot = path.join(dataRoot, 'temp');
  }

  async init() {
    await fsp.mkdir(this.pdfRoot, { recursive: true });
    await fsp.mkdir(this.tempRoot, { recursive: true });
  }

  async createJobDir(prefix = 'job'): Promise<string> {
    await fsp.mkdir(path.join(this.tempRoot, 'jobs'), { recursive: true });
    const dir = await fsp.mkdtemp(path.join(this.tempRoot, 'jobs', `${prefix}-`));
    return dir;
  }

  async hashFile(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('error', reject);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
    });
  }

  pdfPaths(contentHash: string, fingerprint: string): { dir: string; pdfPath: string; metaPath: string } {
    const key = createHash('sha256').update(`${contentHash}:${fingerprint}`).digest('hex').slice(0, 28);
    const dir = path.join(this.pdfRoot, `${contentHash.slice(0, 12)}-${key}`);
    return { dir, pdfPath: path.join(dir, 'document.pdf'), metaPath: path.join(dir, 'meta.json') };
  }

  async writePdfAtomic(dir: string, metaPath: string, pdfBytesOrSource: Buffer | string, meta: Record<string, unknown>) {
    await fsp.mkdir(dir, { recursive: true });
    const target = path.join(dir, 'document.pdf');
    const tmp = path.join(dir, `document.${process.pid}.${Date.now()}.tmp`);
    if (typeof pdfBytesOrSource === 'string') {
      await fsp.copyFile(pdfBytesOrSource, tmp);
    } else {
      await fsp.writeFile(tmp, pdfBytesOrSource);
    }
    await fsp.rename(tmp, target);
    await fsp.writeFile(metaPath, JSON.stringify({ ...meta, createdAt: Date.now() }, null, 2), 'utf8');
  }

  async getCacheStats(): Promise<CacheStats> {
    let bytes = 0;
    let files = 0;
    async function walk(dir: string) {
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.isFile()) {
          try {
            const stat = await fsp.stat(full);
            bytes += stat.size;
            files += 1;
          } catch {
            /* ignore */
          }
        }
      }
    }
    await walk(this.cacheRoot);
    return { bytes, files };
  }

  async clearCache(): Promise<CacheStats> {
    await fsp.rm(this.pdfRoot, { recursive: true, force: true });
    await fsp.mkdir(this.pdfRoot, { recursive: true });
    return this.getCacheStats();
  }

  async prune(maxBytes = 2 * 1024 * 1024 * 1024): Promise<void> {
    let entries;
    try {
      entries = await fsp.readdir(this.pdfRoot, { withFileTypes: true });
    } catch {
      return;
    }
    const dirs: Array<{ dir: string; mtime: number; bytes: number }> = [];
    let total = 0;
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(this.pdfRoot, entry.name);
      try {
        const stat = await fsp.stat(path.join(dir, 'document.pdf'));
        dirs.push({ dir, mtime: stat.mtimeMs, bytes: stat.size });
        total += stat.size;
      } catch {
        /* incomplete cache dir, remove later */
        await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    if (total <= maxBytes) return;
    dirs.sort((a, b) => a.mtime - b.mtime);
    for (const d of dirs) {
      if (total <= maxBytes) break;
      await fsp.rm(d.dir, { recursive: true, force: true }).catch(() => undefined);
      total -= d.bytes;
    }
  }

  async cleanupOldJobs(maxAgeMs = 24 * 60 * 60 * 1000): Promise<void> {
    const jobsDir = path.join(this.tempRoot, 'jobs');
    let entries;
    try {
      entries = await fsp.readdir(jobsDir);
    } catch {
      return;
    }
    const now = Date.now();
    for (const name of entries) {
      const full = path.join(jobsDir, name);
      try {
        const stat = await fsp.stat(full);
        if (now - stat.mtimeMs > maxAgeMs) await fsp.rm(full, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
}
