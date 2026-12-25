#!/usr/bin/env node
/**
 * Prepares a bundled LibreOffice engine for EasyDoc on Windows (x64).
 *
 *   npm run fetch:libreoffice                download, verify SHA-256, extract
 *   npm run fetch:libreoffice -- --dry-run   show what would be downloaded
 *   npm run fetch:libreoffice -- --force     replace an existing engine
 *   npm run fetch:libreoffice -- --keep-msi  keep the MSI in resources/engines/.cache
 *   npm run fetch:libreoffice -- --msi <file> use a local copy of the official MSI
 *
 * The official MSI is extracted with `msiexec /a` (no admin rights and no
 * system-wide install) into `resources/engines/win32/libreoffice`. EasyDoc
 * detects that folder automatically in development and, once packaged,
 * through extraResources (`process.resourcesPath/engines`).
 *
 * macOS / Linux: install LibreOffice through your package manager, or place
 * the app bundle manually under resources/engines/darwin or resources/engines/linux.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Pinned to the current stable release (see https://www.libreoffice.org/download/).
// Pinned URLs + SHA-256 keep the bundle reproducible even after newer versions ship.
const VERSION = '26.8.4';
const FILE_NAME = `LibreOffice_${VERSION}_Win_x86-64.msi`;
const EXPECTED_BYTES = 376_360_960;
const EXPECTED_SHA256 = 'ee44cbdb322e78eb730ccc4f6a3363443f71918b8ac7970dd3297a44da4588db';

const MIRRORS = [
  `https://download.documentfoundation.org/libreoffice/stable/${VERSION}/win/x86_64/${FILE_NAME}`,
  `https://mirrors.osuosl.org/pub/tdf/libreoffice/stable/${VERSION}/win/x86_64/${FILE_NAME}`,
];

const enginesRoot = path.join(root, 'resources', 'engines');
const cacheDir = path.join(enginesRoot, '.cache');
const cachedMsi = path.join(cacheDir, FILE_NAME);
const targetDir = path.join(enginesRoot, 'win32', 'libreoffice');
const targetBinary = path.join(targetDir, 'program', 'soffice.exe');

function parseArgs(argv) {
  const opts = { force: false, keepMsi: false, dryRun: false, msi: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--force') opts.force = true;
    else if (arg === '--keep-msi') opts.keepMsi = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--msi') {
      const value = argv[i + 1];
      if (!value) throw new Error('--msi 需要一个 MSI 文件路径');
      opts.msi = path.resolve(value);
      i += 1;
    } else {
      throw new Error(`未知参数：${arg}（使用 --help 查看用法）`);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`用法：npm run fetch:libreoffice -- [选项]

下载官方 LibreOffice ${VERSION}（Windows x64）MSI，校验 SHA-256 后解包到：
  ${path.relative(root, targetDir)}

选项：
  --dry-run    仅显示下载地址与目标目录，不下载
  --force      目标已存在时重新下载并解包
  --keep-msi   下载完成后保留 MSI 缓存（resources/engines/.cache）
  --msi <文件> 使用已下载到本地的官方 MSI（仍会校验 SHA-256）
  -h, --help   显示本帮助

说明：解包使用 \`msiexec /a\`（管理安装），不需要管理员权限，也不会在系统中安装 LibreOffice。
MSI 大小约 ${(EXPECTED_BYTES / 1024 / 1024).toFixed(0)} MB，解包后约 1 GB。`);
}

function fmtMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function fileExists(p) {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function verifyMsi(filePath) {
  const stat = await fsp.stat(filePath);
  if (stat.size !== EXPECTED_BYTES) {
    throw new Error(
      `MSI 大小不符：期望 ${EXPECTED_BYTES} bytes（${fmtMB(EXPECTED_BYTES)}），实际 ${stat.size} bytes`,
    );
  }
  process.stdout.write('正在校验 SHA-256… ');
  const digest = await sha256File(filePath);
  if (digest !== EXPECTED_SHA256) {
    throw new Error(`SHA-256 不匹配！\n  期望 ${EXPECTED_SHA256}\n  实际 ${digest}\n请删除该文件后重新下载。`);
  }
  console.log('通过');
}

function requestOnce(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('http:') ? http : https;
    const req = lib.get(
      url,
      {
        timeout: 25_000,
        headers: { 'User-Agent': 'EasyDoc-fetch-libreoffice/1.0', Accept: 'application/octet-stream' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirects <= 0) {
            reject(new Error('重定向次数过多'));
            return;
          }
          const next = new URL(res.headers.location, url).toString();
          resolve(requestOnce(next, dest, redirects - 1));
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`HTTP ${status}`));
          return;
        }

        const total = Number(res.headers['content-length'] ?? 0) || EXPECTED_BYTES;
        let received = 0;
        let lastLog = Date.now();
        const started = Date.now();
        const meter = new Transform({
          transform(chunk, _enc, callback) {
            received += chunk.length;
            const now = Date.now();
            if (now - lastLog > 2000) {
              lastLog = now;
              const secs = Math.max(0.001, (now - started) / 1000);
              const speed = received / 1024 / 1024 / secs;
              const pct = Math.min(100, (received / total) * 100);
              process.stdout.write(
                `\r  已下载 ${fmtMB(received)} / ${fmtMB(total)}（${pct.toFixed(1)}%，${speed.toFixed(1)} MB/s）   `,
              );
            }
            callback(null, chunk);
          },
        });
        pipeline(res, meter, fs.createWriteStream(dest))
          .then(() => {
            process.stdout.write('\r');
            console.log(`  下载完成：${fmtMB(received)}`);
            if (received !== EXPECTED_BYTES && received < 100_000) {
              reject(new Error(`下载内容过小（${received} bytes），可能不是 MSI`));
              return;
            }
            resolve();
          })
          .catch(reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('连接超时')));
    req.on('error', reject);
  });
}

async function downloadMsi(dest) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const errors = [];
  for (const url of MIRRORS) {
    console.log(`尝试下载：${url}`);
    await fsp.rm(dest, { force: true }).catch(() => undefined);
    try {
      await requestOnce(url, dest);
      return;
    } catch (error) {
      errors.push(`${new URL(url).host}: ${error instanceof Error ? error.message : String(error)}`);
      console.log(`  该镜像失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  await fsp.rm(dest, { force: true }).catch(() => undefined);
  throw new Error(`所有镜像均下载失败：\n  ${errors.join('\n  ')}\n可手动下载 ${FILE_NAME} 后运行：npm run fetch:libreoffice -- --msi <路径>`);
}

async function findEngineRoot(dir, depth = 0) {
  if (depth > 5) return null;
  if (await fileExists(path.join(dir, 'program', 'soffice.exe'))) return dir;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = await findEngineRoot(path.join(dir, entry.name), depth + 1);
    if (found) return found;
  }
  return null;
}

async function extractMsi(msiPath) {
  const parent = path.dirname(targetDir);
  await fsp.mkdir(parent, { recursive: true });
  const stage = await fsp.mkdtemp(path.join(parent, '.extract-'));
  console.log('正在用 msiexec /a 解包（无需管理员权限，通常需要 1–3 分钟）…');
  try {
    const result = spawnSync(
      'msiexec.exe',
      ['/a', msiPath, '/qn', '/norestart', `TARGETDIR=${stage}`],
      { stdio: 'inherit', windowsHide: true },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`msiexec 解包失败（退出码 ${result.status}）。请确认磁盘空间充足后重试。`);
    }
    const engineRoot = await findEngineRoot(stage);
    if (!engineRoot) throw new Error('MSI 已解包，但没有找到 program/soffice.exe');
    await fsp.rm(targetDir, { recursive: true, force: true });
    await fsp.rename(engineRoot, targetDir);
  } finally {
    await fsp.rm(stage, { recursive: true, force: true }).catch(() => undefined);
  }
}

function probeVersion() {
  const com = path.join(targetDir, 'program', 'soffice.com');
  const binary = fs.existsSync(com) ? com : targetBinary;
  const result = spawnSync(binary, ['--version'], {
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true,
  });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
  const match = /LibreOffice\s+([\w.\-]+)/i.exec(output);
  if (!match) {
    throw new Error(
      `已解包但无法运行 soffice --version。\n${output || result.error?.message || '（无输出）'}\n可能需要安装 Microsoft Visual C++ 运行库（x64）。`,
    );
  }
  return match[1];
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (process.platform !== 'win32') {
    console.error('此脚本仅适用于 Windows（用于准备随包分发的 LibreOffice 引擎）。');
    console.error('macOS：安装 LibreOffice 后由 EasyDoc 自动识别，或将 LibreOffice.app 放入 resources/engines/darwin/。');
    console.error('Linux：通过系统包管理器安装 LibreOffice，或放入 resources/engines/linux/libreoffice/。');
    process.exitCode = 1;
    return;
  }
  if (process.arch !== 'x64') {
    console.warn(`提示：当前 Node 架构为 ${process.arch}，脚本下载的是 Windows x64 引擎。`);
  }

  console.log('EasyDoc · LibreOffice 转换引擎准备工具');
  console.log(`  版本：${VERSION}（Windows x64）`);
  console.log(`  目标：${targetDir}`);
  console.log(`  SHA-256：${EXPECTED_SHA256}`);

  if (opts.dryRun) {
    console.log('\n[--dry-run] 将要尝试的下载地址：');
    for (const url of MIRRORS) console.log(`  - ${url}`);
    console.log('未执行下载或解包。');
    return;
  }

  if (opts.msi) {
    if (!(await fileExists(opts.msi))) throw new Error(`找不到指定的 MSI：${opts.msi}`);
  }

  if ((await fileExists(targetBinary)) && !opts.force) {
    console.log(`\n已存在转换引擎：${targetBinary}`);
    try {
      console.log(`已安装版本：LibreOffice ${probeVersion()}`);
    } catch {
      console.log('（未能读取版本号，可能文件不完整；可加 --force 重新解包）');
    }
    console.log('无需重复下载；如需重新准备，请加 --force。');
    return;
  }

  let msiPath = opts.msi;
  if (msiPath) {
    console.log(`\n使用本地 MSI：${msiPath}`);
  } else {
    if (await fileExists(cachedMsi)) {
      console.log(`\n发现已缓存的 MSI：${cachedMsi}`);
      try {
        await verifyMsi(cachedMsi);
        msiPath = cachedMsi;
      } catch (error) {
        console.log(`缓存不可用（${error instanceof Error ? error.message.split('\n')[0] : error}），将重新下载。`);
        await fsp.rm(cachedMsi, { force: true });
      }
    }
    if (!msiPath) {
      console.log('\n开始下载官方 MSI（约 359 MB）。若网络较慢，可先手动下载后使用 --msi <路径>。');
      await downloadMsi(cachedMsi);
      msiPath = cachedMsi;
    }
  }

  await verifyMsi(msiPath);
  await extractMsi(msiPath);
  if (!(await fileExists(targetBinary))) throw new Error('解包结束但未找到目标文件，请重试。');

  const version = probeVersion();
  console.log(`\n✅ 内置转换引擎已就绪：LibreOffice ${version}`);
  console.log(`   位置：${targetBinary}`);
  console.log('   重新启动 EasyDoc 后会自动识别为“应用内置引擎”。');
  if (!opts.keepMsi && !opts.msi) {
    await fsp.rm(cacheDir, { recursive: true, force: true }).catch(() => undefined);
    console.log('   MSI 缓存已清理（下次可使用 --keep-msi 保留）。');
  }
}

main().catch((error) => {
  console.error(`\n❌ 准备内置引擎失败：${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
