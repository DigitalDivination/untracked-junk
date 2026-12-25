import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFixtures } from './make-fixtures.mjs';

const require = createRequire(import.meta.url);
const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easydoc-cache-'));
const { files } = await createFixtures(path.join(tmp, 'fixtures'));
const ud = path.join(tmp, 'ud');
const app = await electron.launch({
  executablePath: require('electron'),
  args: ['.'],
  cwd: root,
  env: { ...process.env, EASYDOC_USER_DATA_DIR: ud },
});
try {
  const page = await app.firstWindow();
  await page.waitForSelector('.welcome');
  const beforeGen = await page.evaluate(() => window.easydoc.getCacheStats());
  console.log('beforeGen', beforeGen);
  const info = await page.evaluate((p) => window.easydoc.ensurePdf(p), files['使用指南.md']);
  console.log('pdf', info);
  const before = await page.evaluate(() => window.easydoc.getCacheStats());
  console.log('before clear', before);
  const walk = (d) => {
    let out = [];
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) out = out.concat(walk(f));
      else out.push(f);
    }
    return out;
  };
  console.log('cache files before', walk(path.join(ud, 'cache')));
  const res = await page.evaluate(() => window.easydoc.clearCache());
  console.log('clear result', res);
  const after = await page.evaluate(() => window.easydoc.getCacheStats());
  console.log('after clear', after);
  console.log('cache tree after', fs.existsSync(path.join(ud, 'cache')) ? walk(path.join(ud, 'cache')) : 'MISSING');
} finally {
  await app.close().catch(() => undefined);
}
