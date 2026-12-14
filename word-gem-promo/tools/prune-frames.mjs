#!/usr/bin/env node
// 删掉宣传片镜头表（index.html 里的 SHOTS）没用到的实机帧，减小体积。用法：node tools/prune-frames.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const m = html.match(/const SHOTS = \[([\s\S]*?)\n\];/);
const SHOTS = eval('[' + m[1] + '\n]');
const keep = new Set();
for (const s of SHOTS) for (let i = s.a; i < s.b; i++) keep.add(`${s.seg}_${String(i).padStart(3, '0')}.webp`);
const dir = path.join(ROOT, 'assets', 'frames');
let removed = 0;
for (const f of fs.readdirSync(dir)) if (!keep.has(f)) { fs.rmSync(path.join(dir, f)); removed++; }
console.log('kept', keep.size, 'removed', removed);
