#!/usr/bin/env node
/*
 * 词晶矿脉宣传片 · 实机画面采集
 * ------------------------------------------------------------------
 * 用无头 Chromium 打开真实 App（app/index.html，即 APK 里的 assets/index.html），
 * 注入「虚拟时钟」把时间切成 1/15 秒一帧：每推进一帧就整屏截图，
 * 因此得到的帧序列与机器性能无关，可逐帧对齐到宣传片时间线。
 *
 * 用法：cd tools && npm i && npx playwright install chromium && node capture.mjs
 * 产物：assets/frames/*.webp、assets/gems/*.webp、assets/manifest.js
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRAMES = path.join(ROOT, 'assets', 'frames');
const GEMS = path.join(ROOT, 'assets', 'gems');
const FPS = 15, DT = 1000 / FPS;
const W = 390, H = 844, DPR = 2;          // 390×844 的手机视口，2 倍采样后缩回 1 倍，任意缩放都干净
const RANDOM_SEED = 20261215;

for (const d of [FRAMES, GEMS]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }

/* ---------- 虚拟时钟：Date / performance / 定时器 / rAF / CSS 动画全部由 __advance(dt) 驱动 ---------- */
function installClock(seed) {
  const RealDate = Date;
  const BASE = Date.UTC(2026, 11, 15, 4, 30, 0);          // 2026-12-15 12:30（Asia/Shanghai）
  let vt = 0;
  class VDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(BASE + vt); else super(...a); }
    static now() { return BASE + vt; }
  }
  window.Date = VDate;
  window.performance.now = () => vt;
  let seq = 0;
  const timers = new Map();
  let rafQ = [];
  window.setTimeout = (fn, ms = 0, ...args) => { const id = ++seq; timers.set(id, { fn, at: vt + Math.max(0, +ms || 0), args, every: 0 }); return id; };
  window.setInterval = (fn, ms = 0, ...args) => { const id = ++seq; timers.set(id, { fn, at: vt + Math.max(1, +ms || 0), args, every: Math.max(1, +ms || 0) }); return id; };
  window.clearTimeout = window.clearInterval = id => { timers.delete(id); };
  window.requestAnimationFrame = fn => { const id = ++seq; rafQ.push({ id, fn }); return id; };
  window.cancelAnimationFrame = id => { rafQ = rafQ.filter(r => r.id !== id); };
  let s = seed | 0;                                       // 固定随机序列：每次录制结果一致
  Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  window.__reseed = v => { s = v | 0; };
  const tracked = new WeakMap();
  const stepAnims = dt => {
    let list = [];
    try { list = document.getAnimations(); } catch (e) { return; }
    for (const a of list) {
      let st = tracked.get(a);
      if (!st) { st = { t: 0 }; tracked.set(a, st); try { a.pause(); } catch (e) { } }
      let end = Infinity;
      try { end = a.effect ? a.effect.getComputedTiming().endTime : Infinity; } catch (e) { }
      st.t += dt;
      try { if (st.t >= end) a.finish(); else a.currentTime = st.t; } catch (e) { }
    }
  };
  window.__advance = dt => {
    const target = vt + dt;
    for (let guard = 0; guard < 20000; guard++) {
      let pickId = 0, pickT = null;
      for (const [id, t] of timers) if (t.at <= target && (!pickT || t.at < pickT.at)) { pickId = id; pickT = t; }
      if (!pickT) break;
      if (pickT.at > vt) vt = pickT.at;
      if (pickT.every) pickT.at += pickT.every; else timers.delete(pickId);
      try { pickT.fn(...pickT.args); } catch (e) { console.error('[timer]', e); }
    }
    vt = target;
    const q = rafQ; rafQ = [];
    for (const r of q) { try { r.fn(vt); } catch (e) { console.error('[raf]', e); } }
    stepAnims(dt);
    return vt;
  };
  try {                                                    // 固定存档盐值：词序、宝石外观可复现
    localStorage.setItem('word-gem-mine-v2', JSON.stringify({ salt: 'promo26', tut: true, set: { sfx: false, bgm: false, tts: false, listen: false, haptic: false } }));
  } catch (e) { }
}

/* ---------- 预置一份「已经学了一个多月」的存档 ---------- */
function seedSave() {
  const DAY = 86400000, now = Date.now();
  S.xp = 1420; S.ore = 12; S.book = 4; S.open = [1, 0];
  S.streak = { cur: 7, best: 7, last: dstr() };
  S.newDay = { date: dstr(), n: 18 };                      // 今天已学 18 个，剩 7 个新词 → 整局只铸出 1 块原石
  S.tips = { en2cn: 1, cn2en: 1, spell: 1, cloze: 1, listen: 1 };
  S.stats = { asked: 612, correct: 571, bestCombo: 9, stages: 11, bosses: 1, perfect: 4, smelt: 2, dailies: 5, trials: 0 };
  S.revDone = 120; S.gemEarned = 18; S.gemNext = 100; S.pity = 0; S.daily = { date: '', score: 0 };
  S.rough = []; S.log = {};
  S.ach = {}; ['first', 'stage1', 'perfect', 'boss1', 'gems50', 'grad1', 'streak3', 'streak7', 'daily'].forEach(k => { S.ach[k] = 1; });
  S.stars = { L0: [3, 3, 2, 3, 1, 3, 2, 3, 3, 2, 3], L1: [], L2: [], L3: [], L4: [], L5: [] };
  for (let i = 0; i < 6; i++) { const n = unitCount(i) + 1; while (S.stars['L' + i].length < n) S.stars['L' + i].push(0); }
  S.stars.L0[unitCount(0)] = 3;

  // 词记录：前 129 个词已学会，2 个今天到期（到期词固定为 abandon / capacity）；其余分布在记忆曲线各节点
  S.words = {};
  const due2 = [BYWORD.abandon, BYWORD.capacity].filter(Boolean);
  const ws = due2.concat(BOOK[4].filter(w => !due2.includes(w)).slice(0, 129 - due2.length)), dist = [6, 9, 12, 15, 14, 12, 10, 8, 6, 5, 30];
  ws.forEach((w, i) => {
    let st, due, grad = 0;
    if (i < 2) { st = 2; due = now - 2 * 3600000; }
    else { let k = i - 2; st = 0; while (k >= dist[st]) { k -= dist[st]; st++; } if (st === 10) { grad = 1; st = 9; due = now + 60 * DAY; } else due = now + (st + 1) * 1.3 * DAY; }
    S.words[w.w] = { n: 1 + (i % 4), x: i % 7 === 0 ? 1 : 0, st, due, lp: 0, hard: 0, grad, seen: now - (st + 1) * DAY };
  });

  // 宝石收藏：按色板挑种子，凑出 12 颗不同颜色 / 切工 / 词条的宝石
  const findId = (pal, tier) => { for (let id = 1; id < 6000; id++) { if (forge('gem', 0, id, S.salt, tier, []).palette.id === pal) return id; } return 1; };
  const want = [['ruby', 0, 'round', []], ['sapphire', 0, 'oval', []], ['emerald', 0, 'emerald', []], ['citrine', 0, 'cushion', []],
    ['aquamarine', 1, 'pear', []], ['tanzanite', 1, 'princess', []], ['diamond', 1, 'octagon', ['halo']],
    ['paraiba', 2, 'marquise', ['glow']], ['padparadscha', 2, 'heart', ['bi']], ['fireopal', 2, 'trillion', []],
    ['blackopal', 3, 'column', ['dust']], ['alexandrite', 3, 'crystal', ['shift']]];
  S.gems = want.map(([pal, tier, cut, traits]) => [findId(pal, tier), tier, traits, cut]);

  // 主角宝石：传说 · 星光紫水晶，且原石自带的创新切工是「日冕王冠 / 八芒星 / 莲华」之一
  let hero = 1;
  for (let id = 1; id < 20000; id++) {
    const g = forge('gem', 0, id, S.salt, 4, ['star']), cuts = roughCuts(id);
    if (g.palette.id === 'amethyst' && ['crown', 'star8', 'lotus'].includes(cuts[0])) { hero = id; break; }
  }
  window.__heroId = hero;
  recount(); save(); refreshHome();

  // 今日新词是随机抽取的：换随机种子，直到第一个新词是画面上好看的高频词
  const nice = ['efficient', 'ambition', 'academic', 'abundant', 'accurate', 'achieve', 'acquire', 'advocate', 'appreciate', 'approach', 'appropriate', 'atmosphere', 'available', 'challenge', 'commit', 'concentrate', 'consequence', 'considerable', 'contribute', 'crucial', 'cultivate', 'demonstrate', 'distinguish', 'dominant', 'emphasis', 'encounter', 'enhance', 'essential', 'evaluate', 'evidence', 'fundamental', 'generate', 'guarantee', 'inevitable', 'initial', 'interpret', 'investigate', 'maintain', 'motivate', 'negotiate', 'objective', 'obstacle', 'perspective', 'phenomenon', 'potential', 'priority', 'promote', 'pursue', 'significant', 'strategy', 'substantial', 'sustainable', 'transform', 'tremendous', 'ultimate', 'universal', 'valuable', 'vulnerable'].filter(w => BYWORD[w] && BYWORD[w].lv === 4);
  for (let seed = 1; seed < 5000; seed++) { window.__reseed(seed); plan(); if (nice.includes(plan().nw[0].w)) break; }   // 第二次 plan() 才是开局真正抽到的题

  // 这一局铸出的原石固定为主角宝石（传说 · 星光紫水晶），结算页与开石结果一致
  window.newRough = () => { S.rough.push([window.__heroId, ['star'], 4]); return 4; };
  window.__answerCurrent = () => {
    const q = B.q;
    if (q.type === 'spell') { const els = [...document.querySelectorAll('#b-act .tile')]; for (const ch of q.need) { const el = els.find(e => e.textContent === ch && !e.classList.contains('used')); if (el) el.click(); } }
    else answer(q.ans);
  };
  return { hero, gems: S.gems.length, learned: ws.length };
}

/* ---------- 静态服务 ---------- */
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}/app/index.html`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, timezoneId: 'Asia/Shanghai', locale: 'zh-CN', hasTouch: true, isMobile: true, colorScheme: 'dark' });
await context.addInitScript(installClock, RANDOM_SEED);
const page = await context.newPage();
page.on('pageerror', e => console.error('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('[console]', m.text()); });
await page.goto(URL_, { waitUntil: 'load' });
await page.evaluate(() => { for (let i = 0; i < 40; i++) window.__advance(33); });
console.log('seeded', await page.evaluate(seedSave));
await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__advance(33); });

/* ---------- 逐帧录制 ---------- */
const manifest = { fps: FPS, width: W, height: H, segments: [], taps: [], questions: [], forge: [], notes: {} };
let frameIdx = 0, cur = null;

async function tick() {
  await page.evaluate(dt => window.__advance(dt), DT);
  frameIdx++;
  if (cur && cur.name === 'forge') manifest.forge.push([cur.count, await page.evaluate(() => window.FORGE.phase)]);   // 记录琢晶仪式各阶段起始帧
  if (cur) {
    const buf = await page.screenshot({ type: 'png' });
    const name = `${cur.name}_${String(cur.count++).padStart(3, '0')}.webp`;
    await sharp(buf).resize(W, H, { kernel: 'lanczos3' }).webp({ quality: 86, effort: 5 }).toFile(path.join(FRAMES, name));
  }
}
async function run(sec) { const n = Math.round(sec * FPS); for (let i = 0; i < n; i++) await tick(); }
function seg(name) { cur = { name, start: frameIdx, count: 0 }; manifest.segments.push(cur); console.log('▶', name, 'frame', frameIdx); }
function endSeg() { cur.end = frameIdx; cur = null; }
async function tap(sel, label, at) {
  let x, y;
  if (at) { [x, y] = at; }
  else { const loc = (typeof sel === 'string' ? page.locator(sel) : sel).first(); const box = await loc.boundingBox(); if (!box) throw new Error('tap target not found: ' + (typeof sel === 'string' ? sel : label)); x = Math.round(box.x + box.width / 2); y = Math.round(box.y + box.height / 2); }
  manifest.taps.push({ frame: frameIdx, seg: cur ? cur.name : null, x, y, label: label || sel });
  await page.touchscreen.tap(x, y);
}
const qInfo = () => page.evaluate(() => ({ w: B.q.word.w, ipa: B.q.word.ipa, cn: B.q.word.cn, sent: B.q.word.sent || '', zh: B.q.word.zh || '', type: B.q.type, k: B.queue[B.idx].k, idx: B.idx, combo: B.combo, total: B.queue.length, opts: B.q.opts || null, ans: B.q.ans }));
async function answerNow(read, fb, note) {
  const q = await qInfo();
  q.frame = frameIdx; q.seg = cur ? cur.name : null; if (note) q.note = note;
  manifest.questions.push(q);
  await run(read);
  if (q.type === 'spell') await page.evaluate(() => window.__answerCurrent());
  else await tap(`#b-act .btn[data-i="${q.ans}"]`, 'answer');
  await run(fb);
  return q;
}
const ff = n => page.evaluate(n => { for (let i = 0; i < n; i++) { window.__answerCurrent(); window.__advance(700); const b = document.querySelector('#fb-next'); if (b) b.click(); window.__advance(500); } }, n);

/* 1. 首页 */
seg('home');
await run(2.4);
endSeg();

/* 2. 今日下井：复习 2 题 → 学会新词（触发「发现原石」） */
await tap('#h-go', '今日下井');
seg('battle');
await run(1.2);
await answerNow(0.9, 1.3, '复习');
await tap('#fb-next', '继续'); await run(0.9);
await answerNow(0.8, 1.2, '复习');
await tap('#fb-next', '继续'); await run(0.9);
await answerNow(0.9, 1.7, '新词 · 发现原石');
endSeg();

/* 3. 快进到第 10 连击：解锁成就 */
await tap('#fb-next', '继续');
await ff(6);
seg('ach');
await answerNow(0.7, 1.9, '连击 ×10 · 成就解锁');
endSeg();

/* 4. 快进答完剩余题目 → 结算 */
await tap('#fb-next', '继续');
await page.evaluate(() => {
  for (let guard = 0; guard < 200 && cur !== 'result'; guard++) { window.__answerCurrent(); window.__advance(700); const b = document.querySelector('#fb-next'); if (b) b.click(); window.__advance(500); }
  if (S.rough.length) { S.rough[0] = [window.__heroId, ['star'], 4]; if (LAST_R && LAST_R.gems && LAST_R.gems.length) LAST_R.gems[0] = [window.__heroId, ['star'], 4]; }
  save();
});
seg('result');
await run(3.2);
endSeg();
manifest.notes.result = await page.evaluate(() => ({ title: document.querySelector('#r-title').textContent, sub: document.querySelector('#r-sub').textContent, stats: [...document.querySelectorAll('#r-stats .stat')].map(e => e.textContent), tags: [...document.querySelectorAll('#r-ach .tag, #r-gems .tag')].map(e => e.textContent) }));

/* 5. 琢晶仪式：择切工 → 落锤三击 → 晶现 */
await tap('#r-forge', '开石');
seg('forge');
await run(1.3);
const cut = await page.evaluate(() => { const pref = ['crown', 'star8', 'lotus']; const els = [...document.querySelectorAll('#gash-cuts .gcut')]; const el = pref.map(c => els.find(e => e.dataset.cut === c)).find(Boolean) || els[0]; return el.dataset.cut; });
manifest.notes.cut = cut;
await tap(`#gash-cuts .gcut[data-cut="${cut}"]`, '择切工');
await run(0.8);
for (let i = 0; i < 3; i++) { await tap(null, 'strike', [195, 380]); await run(0.8); }
await run(4.8);
endSeg();
manifest.notes.gem = await page.evaluate(() => { const e = S.gems[S.gems.length - 1], g = gemOf(e); return { tier: TIER_NAME[g.tier], name: gemName(g), cut: GEMFORGE.CUT_NAMES[g.cut], traits: (g.traits || []).map(t => TRAIT_NAME[t]), total: S.gems.length }; });
await tap(page.getByRole('button', { name: '收入图鉴', exact: true }), '收入图鉴');
await run(0.9);

/* 6. 图鉴（宝石） */
await tap('#r-btn .btn.gold', '回首页');
await run(1.0);
await tap('#scr-home [data-go="dex"]', '图鉴');
await run(1.0);
seg('dex');
await tap('#d-mode button[data-v="g"]', '宝石');
await run(2.3);
endSeg();

/* 7. 成就 */
await tap('#scr-dex [data-go="home"]', '返回');
await run(0.9);
await tap('#scr-home [data-go="ach"]', '成就');
seg('achlist');
await run(2.4);
endSeg();

/* 8. 矿图 */
await tap('#scr-ach [data-go="home"]', '返回');
await run(0.9);
await tap('#scr-home [data-go="map"]', '矿图');
seg('map');
await run(2.4);
endSeg();

/* 9. 回到首页：传说宝石成为镇馆之晶 */
await tap('#scr-map [data-go="home"]', '返回');
seg('home2');
await run(2.6);
endSeg();
manifest.notes.home2 = await page.evaluate(() => ({ lv: document.querySelector('#h-lv').textContent, title: document.querySelector('#h-title').textContent, ore: document.querySelector('#h-ore').textContent, learned: document.querySelector('#h-learned').textContent, goal: document.querySelector('#h-goal').textContent, gemtag: document.querySelector('#home-gemtag').textContent }));

/* ---------- 导出宝石素材（全部来自 App 自己的渲染器） ---------- */
async function saveCanvas(dataUrl, file, size) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  await sharp(buf).resize(size, size, { kernel: 'lanczos3' }).webp({ quality: 92, alphaQuality: 92, effort: 5 }).toFile(path.join(GEMS, file));
}
const hero = await page.evaluate(() => {
  const g = gemOf(S.gems[S.gems.length - 1]), frames = gemFrames(g, 400, 36).map(c => c.toDataURL('image/png'));
  return { frames, info: { tier: g.tier, palette: g.palette.id, cut: g.cut, traits: g.traits } };
});
for (let i = 0; i < hero.frames.length; i++) await saveCanvas(hero.frames[i], `hero_${String(i).padStart(2, '0')}.webp`, 400);
const small = await page.evaluate(() => {
  const picks = [['ruby', 0, 'round', []], ['sapphire', 0, 'oval', []], ['emerald', 0, 'emerald', []], ['citrine', 0, 'cushion', []], ['aquamarine', 1, 'pear', []],
    ['tanzanite', 1, 'princess', []], ['diamond', 1, 'octagon', ['halo']], ['paraiba', 2, 'marquise', ['glow']], ['padparadscha', 2, 'heart', ['bi']], ['fireopal', 2, 'trillion', []],
    ['blackopal', 3, 'column', ['dust']], ['alexandrite', 3, 'crystal', ['shift']], ['kunzite', 1, 'lotus', []], ['tsavorite', 1, 'butterfly', []], ['morganite', 0, 'star8', []], ['iolite', 1, 'crescent', []]];
  const findId = (pal, tier) => { for (let id = 1; id < 6000; id++) { if (forge('gem', 0, id, S.salt, tier, []).palette.id === pal) return id; } return 1; };
  return picks.map(([pal, tier, cut, traits]) => { const g = gemOf([findId(pal, tier), tier, traits, cut]), cv = gemCanvas(g, 160, 20, GEMFORGE.TILT); return { pal, tier, cut, traits, png: cv.toDataURL('image/png') }; });
});
for (let i = 0; i < small.length; i++) await saveCanvas(small[i].png, `gem_${String(i).padStart(2, '0')}.webp`, 160);
manifest.gems = small.map((g, i) => ({ file: `gem_${String(i).padStart(2, '0')}.webp`, pal: g.pal, tier: g.tier, cut: g.cut, traits: g.traits }));
manifest.hero = { frames: 36, size: 400, ...hero.info };
const icons = await page.evaluate(() => Object.fromEntries(['trophy', 'ore', 'gem', 'flame', 'star', 'starOff', 'book', 'cal', 'mapG', 'check', 'cross', 'pick', 'clock', 'heart', 'gear'].filter(k => ICON[k]).map(k => [k, { png: ICON[k], w: ICON_W[k][0], h: ICON_W[k][1] }])));
for (const [k, v] of Object.entries(icons)) fs.writeFileSync(path.join(GEMS, `icon_${k}.png`), Buffer.from(v.png.split(',')[1], 'base64'));
manifest.icons = Object.fromEntries(Object.entries(icons).map(([k, v]) => [k, { w: v.w, h: v.h }]));

for (const s of manifest.segments) { s.frames = s.count; delete s.count; }
fs.writeFileSync(path.join(ROOT, 'assets', 'manifest.json'), JSON.stringify(manifest, null, 1));
fs.writeFileSync(path.join(ROOT, 'assets', 'manifest.js'), 'window.PROMO_MANIFEST = ' + JSON.stringify(manifest) + ';\n');
console.log('done', manifest.segments.map(s => `${s.name}:${s.frames}`).join(' '), 'taps', manifest.taps.length);
console.log(JSON.stringify(manifest.notes, null, 1));

await browser.close();
server.close();
