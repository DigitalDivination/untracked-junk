import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Runs async tasks strictly one after another. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

export const loQueue = new SerialQueue();

function killProcessTree(child: ReturnType<typeof spawn>) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }
}

export interface LoConversionResult {
  pdfPath: string;
}

/**
 * Convert one Office document to PDF with an isolated LibreOffice profile.
 * The output PDF is placed in `outDir`; the caller is responsible for cleanup.
 */
export async function convertWithLibreOffice(options: {
  binary: string;
  version?: string;
  sourcePath: string;
  jobDir: string;
  timeoutMs?: number;
}): Promise<LoConversionResult> {
  const { binary, sourcePath, jobDir } = options;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const outDir = path.join(jobDir, 'out');
  const profileDir = path.join(jobDir, 'profile');
  await fsp.mkdir(outDir, { recursive: true });
  await fsp.mkdir(profileDir, { recursive: true });

  const profileUrl = pathToFileURL(profileDir).href;
  const args = [
    '--headless',
    '--nologo',
    '--nodefault',
    '--nofirststartwizard',
    '--norestore',
    '--nolockcheck',
    `-env:UserInstallation=${profileUrl}`,
    '--convert-to',
    'pdf:writer_pdf_Export',
    '--outdir',
    outDir,
    sourcePath,
  ];

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    const child = spawn(binary, args, {
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };

    const timer = setTimeout(() => {
      killProcessTree(child);
      finish(new Error(' LibreOffice 转换超时（超过 3 分钟），已终止任务'));
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdout = (stdout + chunk.toString()).slice(-8000);
    });
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-8000);
    });
    child.on('error', (err) => {
      finish(new Error(`无法启动 LibreOffice：${err.message}`));
    });
    child.on('close', (code) => {
      if (code === 0) finish();
      else {
        const detail = (stderr || stdout).trim().slice(-400);
        finish(new Error(`LibreOffice 转换失败（退出码 ${code ?? '未知'}）${detail ? `：${detail}` : ''}`));
      }
    });
  });

  const files = await fsp.readdir(outDir);
  const pdfName = files.find((f) => f.toLowerCase().endsWith('.pdf'));
  if (!pdfName) {
    throw new Error('LibreOffice 没有生成 PDF，文件可能已加密、损坏或包含不支持的内容');
  }
  const pdfPath = path.join(outDir, pdfName);
  const stat = await fsp.stat(pdfPath);
  if (stat.size < 5) throw new Error('生成的 PDF 为空，转换未成功');
  return { pdfPath };
}
