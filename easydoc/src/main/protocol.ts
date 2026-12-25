import { protocol } from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { mimeForImage, resolveAsset } from './core/files';

const BUNDLE_HOST = 'bundle';
const ASSET_HOST = 'asset';

export const BUNDLE_URL = 'easydoc://bundle/index.html';

const BUNDLE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: easydoc:",
  "font-src 'self' data:",
  "connect-src 'self' easydoc: blob: data:",
  "worker-src 'self' blob:",
  "media-src 'self' blob: easydoc:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
].join('; ');

const ASSET_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.afm': 'text/plain; charset=utf-8',
};

function mimeForBundle(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME[ext] ?? 'application/octet-stream';
}

function notFound(message = 'Not Found', status = 404): Response {
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/** Must run before app.whenReady(). */
export function registerSchemePrivileges() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'easydoc',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true,
      },
    },
  ]);
}

export function setupProtocol(rendererDir: string) {
  const root = path.resolve(rendererDir);

  protocol.handle('easydoc', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.host === BUNDLE_HOST) return serveBundle(url, root);
      if (url.host === ASSET_HOST) return serveAsset(url);
      return notFound();
    } catch (err) {
      console.error('[protocol] error', err);
      return notFound('Internal Error', 500);
    }
  });
}

async function serveBundle(url: URL, root: string): Promise<Response> {
  let rel: string;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return notFound('Bad Request', 400);
  }
  rel = rel.replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  const full = path.resolve(root, rel);
  const within = full === root || full.startsWith(root + path.sep);
  if (!within) return notFound('Forbidden', 403);
  let stat;
  try {
    stat = await fsp.stat(full);
  } catch {
    return notFound();
  }
  const target = stat.isDirectory() ? path.join(full, 'index.html') : full;
  let data: Buffer;
  try {
    data = await fsp.readFile(target);
  } catch {
    return notFound();
  }
  const headers: Record<string, string> = {
    'content-type': mimeForBundle(target),
    'content-length': String(data.length),
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
  };
  if (path.extname(target).toLowerCase() === '.html') {
    headers['content-security-policy'] = BUNDLE_CSP;
  }
  return new Response(new Uint8Array(data), { status: 200, headers });
}

async function serveAsset(url: URL): Promise<Response> {
  let token: string;
  try {
    token = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  } catch {
    return notFound('Bad Request', 400);
  }
  const filePath = resolveAsset(token);
  if (!filePath) return notFound('Asset expired', 404);
  const mime = mimeForImage(filePath);
  if (!mime) return notFound('Unsupported asset', 415);
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return notFound('Asset missing', 404);
  }
  if (!stat.isFile() || stat.size > 250 * 1024 * 1024) return notFound('Asset too large', 413);
  let data: Buffer;
  try {
    data = await fsp.readFile(filePath);
  } catch {
    return notFound('Asset unreadable', 404);
  }
  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      'content-type': mime,
      'content-length': String(data.length),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': ASSET_CSP,
    },
  });
}
