import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { EngineSource, EngineStatus } from '../../shared/types';
import type { Store } from './store';

const execFileAsync = promisify(execFile);

interface Candidate {
  path: string;
  source: EngineSource;
}

function bundledCandidates(): Candidate[] {
  const base = app.isPackaged
    ? path.join(process.resourcesPath, 'engines')
    : path.join(app.getAppPath(), 'resources', 'engines');
  if (process.platform === 'win32') {
    return [
      {
        path: path.join(base, 'win32', 'libreoffice', 'program', 'soffice.exe'),
        source: 'bundled',
      },
    ];
  }
  if (process.platform === 'darwin') {
    return [
      {
        path: path.join(base, 'darwin', 'LibreOffice.app', 'Contents', 'MacOS', 'soffice'),
        source: 'bundled',
      },
    ];
  }
  return [
    { path: path.join(base, 'linux', 'libreoffice', 'program', 'soffice'), source: 'bundled' },
  ];
}

function systemCandidates(): Candidate[] {
  const candidates: Candidate[] = [];
  const add = (p: string, source: EngineSource = 'system') => {
    if (p) candidates.push({ path: p, source });
  };

  if (process.platform === 'win32') {
    const programFiles = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432];
    for (const dir of programFiles) {
      if (dir) add(path.join(dir, 'LibreOffice', 'program', 'soffice.exe'));
    }
    if (process.env.LOCALAPPDATA) {
      add(path.join(process.env.LOCALAPPDATA, 'Programs', 'LibreOffice', 'program', 'soffice.exe'));
    }
  } else if (process.platform === 'darwin') {
    add('/Applications/LibreOffice.app/Contents/MacOS/soffice');
    if (process.env.HOME) add(path.join(process.env.HOME, 'Applications/LibreOffice.app/Contents/MacOS/soffice'));
  } else {
    add('/usr/bin/soffice');
    add('/usr/local/bin/soffice');
    add('/usr/lib/libreoffice/program/soffice');
    add('/snap/bin/libreoffice');
    add('/var/lib/flatpak/exports/bin/org.libreoffice.LibreOffice');
  }

  const pathEntries = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const names =
    process.platform === 'win32' ? ['soffice.exe', 'soffice.com'] : ['soffice', 'libreoffice'];
  for (const dir of pathEntries) {
    for (const name of names) add(path.join(dir, name));
  }
  return candidates;
}

function versionProbeBinary(binary: string): string {
  if (process.platform !== 'win32') return binary;
  const com = path.join(path.dirname(binary), 'soffice.com');
  if (/soffice\.exe$/i.test(binary) && fs.existsSync(com)) return com;
  return binary;
}

async function probeEngine(binary: string): Promise<{ valid: boolean; version?: string; error?: string }> {
  if (!binary || !path.isAbsolute(binary)) return { valid: false, error: '路径必须是绝对路径' };
  let stat;
  try {
    stat = await fs.promises.stat(binary);
  } catch {
    return { valid: false, error: '找不到该文件' };
  }
  if (!stat.isFile()) return { valid: false, error: '目标不是可执行文件' };

  try {
    const { stdout, stderr } = await execFileAsync(versionProbeBinary(binary), ['--version'], {
      timeout: 10_000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    const output = `${stdout}\n${stderr}`;
    const match = /LibreOffice\s+([\d.]+)/i.exec(output);
    if (match) return { valid: true, version: match[1] };
    if (/LibreOffice/i.test(output)) return { valid: true, version: '已安装' };
    return { valid: false, error: '该程序没有返回 LibreOffice 版本信息' };
  } catch (error) {
    const e = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
    const output = `${e.stdout ?? ''}\n${e.stderr ?? ''}`;
    const match = /LibreOffice\s+([\d.]+)/i.exec(output);
    if (match) return { valid: true, version: match[1] };
    return { valid: false, error: '无法启动该程序，可能不是有效的 LibreOffice 可执行文件' };
  }
}

export class EngineManager extends EventEmitter {
  private status: EngineStatus = {
    available: false,
    source: 'missing',
    detail: '尚未检测转换引擎',
  };
  private detecting: Promise<EngineStatus> | null = null;

  constructor(private readonly store: Store) {
    super();
  }

  getStatus(): EngineStatus {
    return { ...this.status };
  }

  private setStatus(next: EngineStatus) {
    this.status = next;
    this.emit('change', this.getStatus());
  }

  async init(): Promise<EngineStatus> {
    const manual = this.store.getSofficePath();
    if (manual) return this.detectManual(manual, false);
    return this.detectAuto(false);
  }

  private async detectManual(binary: string, emit = true): Promise<EngineStatus> {
    const result = await probeEngine(binary);
    if (result.valid) {
      const next: EngineStatus = {
        available: true,
        path: path.resolve(binary),
        version: result.version,
        source: 'manual',
      };
      if (emit) this.setStatus(next);
      else this.status = next;
      return next;
    }
    const next: EngineStatus = {
      available: false,
      source: 'missing',
      detail: `手动指定的 LibreOffice 无效：${result.error ?? '未知原因'}`,
    };
    if (emit) this.setStatus(next);
    else this.status = next;
    return next;
  }

  private async detectAuto(emit = true): Promise<EngineStatus> {
    const candidates: Candidate[] = [];
    const envPath = process.env.EASYDOC_SOFFICE_PATH;
    if (envPath) candidates.push({ path: path.resolve(envPath), source: 'env' });
    candidates.push(...bundledCandidates(), ...systemCandidates());

    const seen = new Set<string>();
    for (const candidate of candidates) {
      const key = path.resolve(candidate.path).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (!fs.existsSync(candidate.path)) continue;
      const result = await probeEngine(candidate.path);
      if (!result.valid) continue;
      const next: EngineStatus = {
        available: true,
        path: path.resolve(candidate.path),
        version: result.version,
        source: candidate.source,
      };
      if (emit) this.setStatus(next);
      else this.status = next;
      return next;
    }

    const next: EngineStatus = {
      available: false,
      source: 'missing',
      detail: '未找到 LibreOffice。可安装后自动识别，或手动指定 soffice 程序。',
    };
    if (emit) this.setStatus(next);
    else this.status = next;
    return next;
  }

  /** Detect using the saved manual path (if any), keeping the same priority as startup. */
  async redetect(): Promise<EngineStatus> {
    if (this.detecting) return this.detecting;
    this.detecting = (async () => {
      const manual = this.store.getSofficePath();
      const result = manual ? await this.detectManual(manual, true) : await this.detectAuto(true);
      this.detecting = null;
      return result;
    })();
    return this.detecting;
  }

  /** Keep the current status fresh without starting parallel probes. */
  async ensureFresh(): Promise<EngineStatus> {
    if (this.status.source !== 'missing' || this.status.detail !== '尚未检测转换引擎') return this.getStatus();
    return this.redetect();
  }

  async setManual(binary: string): Promise<EngineStatus> {
    const result = await probeEngine(binary);
    if (!result.valid) {
      throw new Error(`无法使用该程序：${result.error ?? '不是有效的 LibreOffice'}`);
    }
    const resolved = path.resolve(binary);
    this.store.setSofficePath(resolved);
    const next: EngineStatus = {
      available: true,
      path: resolved,
      version: result.version,
      source: 'manual',
    };
    this.setStatus(next);
    return next;
  }

  async resetToAuto(): Promise<EngineStatus> {
    this.store.setSofficePath(undefined);
    return this.detectAuto(true);
  }

  async requireEngine(): Promise<EngineStatus> {
    await this.ensureFresh();
    if (!this.status.available || !this.status.path) {
      throw new Error('未检测到 LibreOffice 转换引擎，请先在“设置”中安装或指定 soffice 程序');
    }
    return this.getStatus();
  }
}

export function engineSourceLabel(source: EngineSource): string {
  switch (source) {
    case 'bundled':
      return '应用内置引擎';
    case 'env':
      return '环境变量指定';
    case 'system':
      return '系统安装';
    case 'manual':
      return '手动指定';
    default:
      return '未找到';
  }
}
