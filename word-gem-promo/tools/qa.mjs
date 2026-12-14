#!/usr/bin/env node
// 逐时间点截图检查：node tools/qa.mjs [输出目录] [t1,t2,...]
// 用 file:// 直接打开 index.html（与双击预览一致），在每个时间点调用 __seek(t) 冻结画面后截图。
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || '/tmp/qa');
const times = (process.argv[3] || '0.6,1.6,2.5,3.3,4.6,6.2,7.4,8.6,9.6,10.6,12.2,13.6,15.2,16.6,18.0,19.0,20.3,21.3,22.4,23.0,23.8,24.6,25.6,26.6,27.6,29.0').split(',').map(Number);
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));
await page.goto(pathToFileURL(path.join(ROOT, 'index.html')).href + '?t=0', { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
for (const t of times) {
  await page.evaluate(t => window.__seek(t), t);
  await page.waitForTimeout(60);
  await page.screenshot({ path: path.join(out, `t_${t.toFixed(1).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 80 });
}
console.log(errors.length ? errors.join('\n') : 'no errors', '| shots:', times.length, '→', out);
await browser.close();
