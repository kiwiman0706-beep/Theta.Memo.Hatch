// Browser test of the shared UI with the platform mocked (NODE_PATH=$(npm root -g) node android/tests/ui.test.cjs).
// Serves android/app/src/main/assets, plays the Native bridge, and checks the main flows plus
// layout at phone widths. Screenshots go to $SHOTS (default: android/build/ui-shots).
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
const SHOTS = process.env.SHOTS || path.join(__dirname, '..', 'build', 'ui-shots');
fs.mkdirSync(SHOTS, { recursive: true });

// A tiny PNG for media/ and thumb/ requests.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  if (/^\/(media|thumb)\//.test(p)) {
    if (/\.(png|jpg)$/.test(p)) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(PNG); }
    res.writeHead(404); return res.end();
  }
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(f).pipe(res);
});

const now = Date.now();
const errors = [];
const NOTES = [
  { id: 'n1', title: '買い物', body: '- [ ] 牛乳\n- [ ] パン\n- [x] 卵', color: 'yellow', pinned: true, archived: false, trashed: 0, labels: ['家'], created: now - 5e6, updated: now - 1000 },
  { id: 'n2', title: '', body: '![[Memo/_files/a1.jpg]]\n\n旅行の写真', color: '', pinned: false, archived: false, trashed: 0, labels: [], created: now - 4e6, updated: now - 2000 },
  { id: 'n3', title: '会議メモ', body: '## 議題\n**予算**について\n\n| 項目 | 金額 |\n| --- | ---: |\n| 機材 | 3000 |', color: 'blue', pinned: false, archived: false, trashed: 0, labels: ['仕事'], created: now - 3e6, updated: now - 3000 },
  { id: 'n4', title: '録音', body: '![[Memo/_files/r1.m4a]]\n> 明日の打ち合わせは10時から', color: 'green', pinned: false, archived: false, trashed: 0, labels: [], created: now - 2e6, updated: now - 4000 },
  { id: 'n5', title: '見積書', body: '![[Memo/_files/q1.pdf|見積書.pdf]]', color: '', pinned: false, archived: false, trashed: 0, labels: ['仕事'], created: now - 1e6, updated: now - 5000, source: 'https://example.com/x' },
  { id: 'n6', title: '昔のメモ', body: 'アーカイブ済み', color: '', pinned: false, archived: true, trashed: 0, labels: [], created: now - 9e6, updated: now - 9e6 },
  { id: 'n7', title: '消したメモ', body: 'ゴミ箱', color: '', pinned: false, archived: false, trashed: now - 1e5, labels: [], created: now - 9e6, updated: now - 9e6 }
];
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const TOMORROW = ymd(new Date(now + 864e5)), PAST = ymd(new Date(now - 3 * 864e5)), TODAY = ymd(new Date(now));
NOTES.push(
  { id: 'g1', title: '請求書の件', body: '経理から連絡あり', color: '', pinned: false, archived: false, trashed: 0, labels: [], created: now - 100, updated: now - 100, gtd: 'inbox' },
  { id: 'g2', title: '引っ越し', body: '新居へ', color: 'teal', pinned: false, archived: false, trashed: 0, labels: [], created: now - 200, updated: now - 200, gtd: 'project', important: true },
  { id: 'g3', title: '見積もり依頼', body: '', color: '', pinned: false, archived: false, trashed: 0, labels: [], created: now - 300, updated: now - 300, gtd: 'next', important: true, due: TOMORROW, parent: 'g2' },
  { id: 'g4', title: '家事', body: '- [ ] 洗濯 #重要\n- [ ] 掃除 📅 ' + PAST + '\n- [ ] 買い物', color: '', pinned: false, archived: false, trashed: 0, labels: [], created: now - 400, updated: now - 400 },
  { id: 'g5', title: '企画', body: '## 目的\n\n- 売上\n- 認知 ![[Memo/_files/a1.jpg]]\n\n## 手段\n\n- SNS', color: '', pinned: false, archived: false, trashed: 0, labels: [], created: now - 500, updated: now - 500, view: 'mindmap' }
);
for (let i = 0; i < 30; i++) NOTES.push({ id: 'm' + i, title: i % 3 ? '' : 'メモ ' + i, body: 'テキスト ' + i + '\n'.repeat(i % 4) + '続き', color: ['', 'red', 'teal', 'purple'][i % 4], pinned: false, archived: false, trashed: 0, labels: [], created: now - 1e7 - i, updated: now - 1e7 - i });

const MOCK = `
  window.__calls = [];
  window.Native = { call: function (s) {
    var q = JSON.parse(s); window.__calls.push(q);
    var send = function (type, data) { setTimeout(function () { window.onNative({ type: type, data: data }); }, 0); };
    if (q.action === 'boot') {
      send('state', { version: '0.1.0', platform: 'android', layout: 'grid', syncEnabled: true, lastSync: Date.now(), transcribe: 'auto', appPackage: 'app.thetahatch.memo', appSha1: 'AA:BB' });
      send('notes', ${JSON.stringify(NOTES)});
    }
    if (q.action === 'camera') send('attached', { note: q.note, files: [{ name: 'cam1.jpg', label: '', mime: 'image/jpeg' }] });
    if (q.action === 'attach' && /^mm/.test(q.req || '')) send('attached', { note: q.note, req: q.req, files: [{ name: 'pic1.jpg', label: '', mime: 'image/jpeg' }] });
    if (q.action === 'record') send('recording', { note: q.note, start: Date.now() });
    if (q.action === 'stopRecord') { var n = window.__calls.filter(function (c) { return c.action === 'record'; }).pop().note; send('recording', { note: '', start: 0, saving: true }); if (window.__holdSave) return; send('recorded', { note: n, name: 'rec2.m4a', duration: 3000 }); send('recording', { note: '', start: 0, saving: false });
      setTimeout(function () { window.onNative({ type: 'transcript', data: { note: n, name: 'rec2.m4a', text: '書き起こしのテスト' } }); }, 30); }
    if (q.action === 'scan') send('attached', { note: q.note, files: [{ name: 'scan1.pdf', label: 'スキャン 2026-11-12 1000（3ページ）.pdf', mime: 'application/pdf' }] });
    if (q.action === 'nasSave') send('nasStatus', { state: 'otp', message: '2 段階認証のコードを入れてください' });
    if (q.action === 'nasOtp') send('nasStatus', { state: q.code === '123456' ? 'ok' : 'error', message: 'x' });
    if (q.action === 'saveInk') send('inkSaved', { note: q.note, req: q.req, name: 'ink1.ink.png' });
  } };
`;

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  errors.length = 0;
  let passed = 0;
  async function page(width, height, theme) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, colorScheme: theme || 'light' });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await p.addInitScript(MOCK);
    await p.goto(url);
    await p.waitForSelector('.card');
    return p;
  }
  const saves = p => p.evaluate(() => window.__calls.filter(c => c.action === 'save').map(c => c.note));

  // Wall of notes
  const p = await page(390, 844);
  assert.strictEqual(await p.locator('.masonry').first().locator('.col').count(), 2, 'two columns on a phone');
  assert.ok(await p.locator('.sec', { hasText: '固定' }).count());
  assert.ok(!(await p.locator('.card', { hasText: '昔のメモ' }).count()), 'archived hidden');
  assert.ok(!(await p.locator('.card', { hasText: '消したメモ' }).count()), 'trash hidden');
  assert.strictEqual(await p.locator('.card[data-id="n1"] .card-item').count(), 2);
  assert.ok(await p.locator('.card[data-id="n3"] .card-table').count());
  assert.ok(await p.locator('.card[data-id="n4"] .chip-audio', { hasText: '明日の打ち合わせ' }).count());
  assert.ok(await p.locator('.card[data-id="n5"] .badge', { hasText: 'PDF' }).count());
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, 'no sideways scroll: ' + overflow);
  await p.screenshot({ path: path.join(SHOTS, 'wall-phone.png') });
  passed++;

  // Search with type chips
  await p.fill('#search', 'よさん');
  await p.waitForTimeout(300);
  assert.strictEqual(await p.locator('.card').count(), 0, 'kana is not kanji');
  await p.fill('#search', '予算');
  await p.waitForTimeout(300);
  assert.strictEqual(await p.locator('.card').count(), 1);
  await p.click('#search-close');
  await p.focus('#search');
  await p.click('.type-chip:has-text("音声")');
  assert.strictEqual(await p.locator('.card').count(), 1);
  await p.click('#search-close');
  passed++;

  // Editor: check a list item, add an item, rich text
  await p.click('.card[data-id="n1"]');
  await p.waitForSelector('.editor');
  await p.locator('.editor .item').first().locator('input[type=checkbox]').check();
  await p.click('.it-add');
  await p.keyboard.type('バター');
  await p.waitForTimeout(900);
  let s = (await saves(p)).pop();
  assert.ok(s.body.includes('- [x] 牛乳'), s.body);
  assert.ok(s.body.includes('- [ ] バター'), s.body);
  await p.screenshot({ path: path.join(SHOTS, 'editor-list.png') });
  await p.click('.ed-head .icon >> nth=0');
  assert.ok(!(await p.locator('.editor').count()));
  passed++;

  // New note: title, text with bold, a table, a photo, a recording with its transcript
  await p.click('#new-text');
  await p.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('rt'));
  await p.keyboard.type('テスト');
  await p.click('.ed-title');
  await p.keyboard.type('新しいメモ');
  await p.click('.blk-text .rt');
  await p.keyboard.press('End');
  await p.keyboard.type(' ');
  await p.click('.fmt[title="太字"]');
  await p.keyboard.type('強調');
  await p.click('.ed-foot .icon[title="追加"]');
  await p.click('.menu button:has-text("表")');
  await p.locator('.tbl td').first().click();
  await p.keyboard.type('値');
  await p.click('.ed-foot .icon[title="追加"]');
  await p.click('.menu button:has-text("写真を撮る")');
  await p.click('.ed-foot .icon[title="録音"]');
  await p.waitForSelector('.rec-bar.on');
  await p.click('.rec-bar .stop');
  await p.waitForSelector('.quote:has-text("書き起こしのテスト")');
  await p.waitForTimeout(900);
  s = (await saves(p)).pop();
  if (s.title !== '新しいメモ') console.log('DEBUG', await p.evaluate(() => document.querySelector('.ed-title').textContent), (await saves(p)).map(x => x.title + '|' + x.body.slice(0, 30)));
  assert.strictEqual(s.title, '新しいメモ');
  assert.ok(/テスト \*\*強調\*\*/.test(s.body), s.body);
  assert.ok(s.body.includes('| 値 |'), s.body);
  assert.ok(s.body.includes('![[Memo/_files/cam1.jpg]]'), s.body);
  assert.ok(s.body.includes('![[Memo/_files/rec2.m4a]]\n> 書き起こしのテスト'), s.body);
  await p.screenshot({ path: path.join(SHOTS, 'editor-new.png') });
  await p.click('.ed-head .icon >> nth=0');
  passed++;

  // Handwriting with a pen
  await p.click('#new-ink');
  await p.waitForSelector('.ink-canvas');
  const box = await p.locator('.ink-canvas').boundingBox();
  await p.evaluate(({ x, y }) => {
    const c = document.querySelector('.ink-canvas');
    const ev = (type, dx, dy, pr) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'pen', clientX: x + dx, clientY: y + dy, pressure: pr, buttons: type === 'pointerup' ? 0 : 1, bubbles: true }));
    ev('pointerdown', 20, 40, 0.3);
    for (let i = 1; i < 30; i++) ev('pointermove', 20 + i * 6, 40 + Math.sin(i / 3) * 20, 0.3 + i / 50);
    ev('pointerup', 200, 40, 0);
  }, { x: box.x, y: box.y });
  await p.screenshot({ path: path.join(SHOTS, 'ink.png') });
  // Undo, redo and the eraser are on screen on a phone (the bar wraps), and an erase can be undone
  for (const t of ['元に戻す', 'やり直す', '消しゴム']) {
    const b = await p.locator('.ink-btn[title="' + t + '"]').boundingBox();
    assert.ok(b && b.x >= 0 && b.x + b.width <= 390, t + ' is on screen');
  }
  await p.click('.ink-btn[title="消しゴム"]');
  {
    const cb = await p.locator('.ink-canvas').boundingBox();
    await p.evaluate(() => {
      const c = document.querySelector('.ink-canvas'), r = c.getBoundingClientRect();
      const ev = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', pressure: .5, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, bubbles: true }));
      ev('pointerdown', 20, 20); for (let x = 20; x < 360; x += 4) ev('pointermove', x, 20 + (x % 80)); ev('pointerup', 360, 60);
    });
  }
  await p.click('.ink-btn[title="元に戻す"]');
  // Pens and any colour: a brush-pen stroke in a picked colour, and a highlighter under it
  await p.click('.ink-btn[title="筆ペン"]');
  await p.click('.ink-btn[title="色"].ink-color');
  await p.waitForSelector('.ink-pick');
  await p.locator('.ink-pick .grid .ink-swatch').nth(17).click();
  await p.click('.ink-pick .primary');
  const pen = async (dy) => p.evaluate((dy) => {
    const c = document.querySelector('.ink-canvas'), r = c.getBoundingClientRect();
    const ev = (type, x, y, pr) => c.dispatchEvent(new PointerEvent(type, { pointerId: 11, pointerType: 'pen', pressure: pr, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    ev('pointerdown', 30, dy, .2); for (let i = 1; i < 40; i++) ev('pointermove', 30 + i * 7, dy + Math.sin(i / 4) * 12, .2 + i / 50); ev('pointerup', 310, dy, 0);
  }, dy);
  await pen(120);
  await p.click('.ink-btn[title="蛍光ペン"]');
  await pen(125);
  await p.click('.ink-btn[title="万年筆"]');
  await pen(200);
  await p.click('.ink-btn[title="鉛筆"]');
  await pen(260);
  await p.click('.ink-btn[title="エアブラシ"]');
  await pen(330);
  await p.click('.ink-btn[title="水彩"]');
  await pen(335);
  // A stamp: pick 済 and tap the page
  await p.click('.ink-btn[title="スタンプ"]');
  await p.click('.ink-stamp[title="済"]');
  await p.evaluate(() => {
    const c = document.querySelector('.ink-canvas'), r = c.getBoundingClientRect();
    const ev = (type) => c.dispatchEvent(new PointerEvent(type, { pointerId: 12, pointerType: 'pen', pressure: .5, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + 300, clientY: r.top + 30, bubbles: true }));
    ev('pointerdown'); ev('pointerup');
  });
  // The lasso around the stamp, then drag the selection
  await p.click('.ink-btn[title="投げ縄"]');
  await p.evaluate(() => {
    const c = document.querySelector('.ink-canvas'), r = c.getBoundingClientRect();
    const ev = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 13, pointerType: 'pen', pressure: .5, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    ev('pointerdown', 270, 5); ev('pointermove', 335, 5); ev('pointermove', 335, 60); ev('pointermove', 270, 60); ev('pointerup', 270, 6);
  });
  await p.waitForSelector('.ink-selbar', { state: 'visible' });
  await p.evaluate(() => {
    const c = document.querySelector('.ink-canvas'), r = c.getBoundingClientRect();
    const ev = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 14, pointerType: 'pen', pressure: .5, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, bubbles: true }));
    ev('pointerdown', 300, 30); ev('pointermove', 280, 60); ev('pointerup', 280, 60);
  });
  // Paper: grid
  await p.click('.ink-btn[title="紙"]');
  for (const t of ['ボールペン', '万年筆', '筆ペン', '鉛筆', '蛍光ペン', 'エアブラシ', '水彩', '消しゴム', '投げ縄', 'スタンプ', '紙', '元に戻す', '完了']) {
    const b = await p.locator('.ink-btn[title="' + t + '"]').boundingBox();
    assert.ok(b && b.x >= 0 && b.x + b.width <= 390, t + ' is on screen');
  }
  await p.screenshot({ path: path.join(SHOTS, 'ink-pens.png') });
  await p.click('.ink-btn[title="ボールペン"]');
  await p.click('.ink-done');
  await p.waitForSelector('.blk-file.k-ink');
  const ink = await p.evaluate(() => window.__calls.filter(c => c.action === 'saveInk').pop());
  assert.ok(ink.png.startsWith('data:image/png;base64,'));
  const st = JSON.parse(ink.strokes).strokes;
  assert.deepStrictEqual(st.map(x => x.tool), ['pen', 'brush', 'marker', 'fountain', 'pencil', 'airbrush', 'water', 'stamp']);
  assert.strictEqual(st[7].text, '済');
  assert.ok(st[7].pts[0][1] > 40, 'the stamp was moved with the lasso: ' + st[7].pts[0][1]);
  assert.strictEqual(JSON.parse(ink.strokes).paper, 'grid');
  assert.strictEqual(st[1].color, '#d93025', 'the picked colour');
  assert.ok(!('straight' in st[1]));
  await p.waitForTimeout(900);
  assert.ok((await saves(p)).pop().body.includes('![[Memo/_files/ink1.ink.png]]'));
  await p.click('.ed-head .icon >> nth=0');
  passed++;

  // Selection: long press, pin, archive section, trash section
  await p.locator('.card[data-id="n2"]').dispatchEvent('pointerdown', { clientX: 50, clientY: 300 });
  await p.waitForTimeout(600);
  await p.locator('.card[data-id="n2"]').dispatchEvent('pointerup');
  assert.ok(await p.evaluate(() => document.body.classList.contains('selecting')));
  await p.click('#sel-pin');
  const many = await p.evaluate(() => window.__calls.filter(c => c.action === 'saveMany').pop());
  assert.strictEqual(many.notes[0].pinned, true);
  await p.click('#menu');
  await p.click('.drawer-item:has-text("アーカイブ")');
  assert.ok(await p.locator('.card', { hasText: '昔のメモ' }).count());
  await p.click('#menu');
  await p.click('.drawer-item:has-text("ゴミ箱")');
  assert.ok(await p.locator('.card', { hasText: '消したメモ' }).count());
  await p.screenshot({ path: path.join(SHOTS, 'trash.png') });
  passed++;

  // Settings and the Keep import sheet open without errors
  // A long list of sync problems is folded: a summary, the same cause counted once
  await p.evaluate(() => {
    var e = [];
    for (var i = 0; i < 60; i++) e.push('Google ドライブ：メモ' + i + '：Unable to resolve host "www.googleapis.com": No address associated with hostname');
    e.push('Google ドライブ：電話線：Software caused connection abort');
    window.onNative({ type: 'state', data: Object.assign({}, App.state, { syncError: e.join('\n') }) });
  });
  await p.click('#menu');
  await p.click('.drawer-item:has-text("設定")');
  await p.waitForSelector('.sheet .settings');
  assert.strictEqual(await p.locator('.sync-errors > p').count(), 3, 'summary + one line per cause');
  assert.ok((await p.locator('.sync-errors > p >> nth=1').textContent()).includes('（60 件）'));
  assert.ok(!(await p.locator('.sync-more .error-text').isVisible()), 'the full list is folded');
  // Work in progress sits near the bottom and lets taps through to the menus
  await p.evaluate(() => window.onNative({ type: 'busy', data: 'Google ドライブ：Theta Vaultと同期中 2630 / 2631' }));
  const bb = await p.locator('#busy').boundingBox();
  assert.ok(bb.y > 400, 'not over the top bar');
  assert.strictEqual(await p.locator('#busy').evaluate(e => getComputedStyle(e).pointerEvents), 'none');
  await p.screenshot({ path: path.join(SHOTS, 'settings.png') });
  await p.evaluate(() => window.onNative({ type: 'busy', data: '' }));
  await p.click('.sheet-buttons button:has-text("閉じる")');
  await p.click('#menu');
  await p.click('.drawer-item:has-text("Keepから")');
  await p.waitForSelector('.sheet .steps');
  await p.click('.sheet-buttons button:has-text("閉じる")');
  passed++;

  // GTD: child notes stay inside their parent; the matrix sorts actions into four quadrants
  {
    const g = await page(390, 844);
    assert.ok(!(await g.locator('.card[data-id="g3"]').count()), 'child note hidden on the wall');
    assert.ok(await g.locator('.card[data-id="g2"] .chip.kids', { hasText: '子メモ 1' }).count());
    assert.ok(await g.locator('.card[data-id="g4"] .it-marks', { hasText: '★' }).count());
    await g.click('#menu');
    await g.click('.drawer-item:has-text("マトリクス")');
    await g.waitForSelector('.matrix');
    const quad = q => g.locator('.quad.q' + q + ' .act-text');
    assert.deepStrictEqual(await quad(1).allTextContents(), ['見積もり依頼'], 'due tomorrow makes it urgent');
    assert.deepStrictEqual((await quad(2).allTextContents()).sort(), ['引っ越し', '洗濯'].sort());
    assert.deepStrictEqual(await quad(3).allTextContents(), ['掃除'], 'overdue counts as urgent');
    assert.ok(!(await g.locator('.act-text', { hasText: '買い物' }).count()), 'unmarked items of ordinary notes stay out');
    await g.waitForTimeout(350);
    await g.screenshot({ path: path.join(SHOTS, 'matrix.png') });
    await g.locator('.act', { hasText: '洗濯' }).locator('.act-move').click();
    await g.click('.menu button:has-text("今すぐやる")');
    let sv = (await saves(g)).pop();
    assert.ok(sv.body.includes('- [ ] 洗濯 #重要 #緊急'), sv.body);
    await g.waitForTimeout(400);
    await g.locator('.act', { hasText: '掃除' }).locator('input').check();
    await g.waitForTimeout(500);
    sv = (await saves(g)).pop();
    assert.ok(sv.body.includes('- [x] 掃除 📅 ' + PAST + ' ✅ ' + TODAY), sv.body);

    // Inbox: clarify asks the GTD questions
    await g.click('#menu');
    await g.click('.drawer-item:has-text("受信箱")');
    await g.click('.card[data-id="g1"]');
    await g.click('.ed-gtd .primary-chip:has-text("整理する")');
    for (const answer of ['はい', 'いいえ', 'はい', '自分', '決まっていない']) await g.click('.clarify .choice:has-text("' + answer + '")');
    await g.waitForTimeout(300);
    sv = (await saves(g)).filter(n => n.id === 'g1').pop();
    assert.strictEqual(sv.gtd, 'next');
    await g.click('.ed-head .icon >> nth=0');
    passed++;

    // Nesting: a project's child notes, the breadcrumb, and back to the parent
    await g.click('#menu');
    await g.click('.drawer-item:has-text("プロジェクト")');
    await g.click('.card[data-id="g2"]');
    await g.waitForSelector('.ed-kids .kid');
    assert.ok(await g.locator('.kids-head', { hasText: '0 / 1 完了' }).count());
    await g.click('.kid:has-text("見積もり依頼")');
    await g.waitForSelector('.ed-crumbs .crumb:has-text("引っ越し")');
    await g.screenshot({ path: path.join(SHOTS, 'child-note.png') });
    await g.click('.ed-head .icon >> nth=0');
    await g.waitForSelector('.ed-kids .kid');
    assert.strictEqual(await g.locator('.ed-title').textContent(), '引っ越し', 'closing a child returns to its parent');
    await g.click('.ed-head .icon >> nth=0');
    passed++;

    // Mind map: opens by itself for this note; adding a branch rewrites the Markdown
    await g.click('#menu');
    await g.click('.drawer-item:has-text("メモ")');
    await g.click('.card[data-id="g5"]');
    await g.waitForSelector('.mindmap .mm-node');
    assert.strictEqual(await g.locator('.mm-node').count(), 6);
    await g.screenshot({ path: path.join(SHOTS, 'mindmap.png') });
    await g.locator('.mm-node text', { hasText: '売上' }).click();
    await g.click('.mm-tool[title="子を追加"]');
    // Typed right on the map: Enter makes the next branch beside it, Esc on an empty one stops
    await g.fill('.mm-edit', '数値目標');
    await g.press('.mm-edit', 'Enter');
    await g.fill('.mm-edit', '期限');
    await g.press('.mm-edit', 'Enter');
    await g.press('.mm-edit', 'Escape');
    await g.waitForTimeout(900);
    sv = (await saves(g)).filter(n => n.id === 'g5').pop();
    assert.ok(sv && sv.body.includes('- 売上\n  - 数値目標\n  - 期限\n- 認知 ![[Memo/_files/a1.jpg]]'), sv && sv.body);
    assert.strictEqual(await g.locator('.mm-node').count(), 8);
    // Callout on a branch
    await g.locator('.mm-node text', { hasText: '認知' }).click();
    await g.click('.mm-tool[title="吹き出し"]');
    await g.fill('.sheet textarea', 'SNS で広げる');
    await g.click('.sheet-buttons button:has-text("決定")');
    assert.strictEqual(await g.locator('.mm-bubble').count(), 1);
    // Link two branches, then a brace over two branches with a comment
    await g.locator('.mm-node text', { hasText: '数値目標' }).click();
    await g.click('.mm-tool[title="ほかの枝とつなぐ"]');
    await g.locator('.mm-node text', { hasText: 'SNS' }).first().click();
    await g.fill('.sheet input', '効果を測る');
    await g.click('.sheet-buttons button:has-text("決定")');
    assert.strictEqual(await g.locator('.mm-link').count(), 1);
    await g.locator('.mm-node text', { hasText: '数値目標' }).click();
    await g.click('.mm-tool[title="枝をまとめてコメント"]');
    await g.locator('.mm-node text', { hasText: '期限' }).click();
    await g.fill('.sheet input', '測り方');
    await g.click('.sheet-buttons button:has-text("決定")');
    assert.strictEqual(await g.locator('.mm-group').count(), 1);
    await g.waitForTimeout(900);
    sv = (await saves(g)).filter(n => n.id === 'g5').pop();
    assert.ok(/- 認知[^\n]*!\[\[Memo\/_files\/a1\.jpg\]\][^\n]*\n  > SNS で広げる/.test(sv.body), sv.body);
    assert.strictEqual(await g.locator('.mm-img').count(), 1, 'the picture shows in its branch');
    assert.ok(sv.extra && sv.extra.map_links.length === 1 && / -> m[a-z0-9]+ \| 効果を測る$/.test(sv.extra.map_links[0]), JSON.stringify(sv.extra));
    assert.ok(sv.extra.map_groups.length === 1 && / \.\. m[a-z0-9]+ \| 測り方$/.test(sv.extra.map_groups[0]), JSON.stringify(sv.extra));
    await g.screenshot({ path: path.join(SHOTS, 'mindmap-links.png') });
    // Undo takes back the brace
    await g.click('.mm-bar .icon[title="元に戻す"]');
    assert.strictEqual(await g.locator('.mm-group').count(), 0);
    // Long press and drag 期限 onto 認知 (as its child)
    const from = await g.locator('.mm-node:has(text:text-is("期限")) rect').boundingBox();
    const to = await g.locator('.mm-node:has(text:text-is("認知")) rect').boundingBox();
    await g.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await g.mouse.down();
    await g.waitForTimeout(600);
    await g.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await g.mouse.up();
    await g.waitForTimeout(900);
    sv = (await saves(g)).filter(n => n.id === 'g5').pop();
    assert.ok(/- 認知[^\n]*\n  > SNS で広げる\n  - 期限/.test(sv.body), sv.body);
    await g.click('.mm-bar .icon >> nth=0');
    assert.ok(await g.locator('.editor', { hasText: '数値目標' }).count(), 'editor shows the new branch');
    await g.context().close();
    passed++;
  }

  // Card DB: one note, cards side by side; new cards start with the fields already in use
  {
    const d = await page(390, 844);
    await d.click('#new-more');
    await d.click('.menu button:has-text("カード DB")');
    await d.fill('.sheet input', '取引先');
    await d.click('.sheet-buttons button:has-text("決定")');
    await d.fill('.cv-name', '山田さん');
    await d.fill('.cv-field .k', '会社');
    await d.fill('.cv-field .v', '○○商事');
    await d.click('.cv-addf:has-text("項目")');
    await d.locator('.cv-field .k').nth(1).fill('売上');
    await d.locator('.cv-field .v').nth(1).fill('1200');
    await d.fill('.cv-text', 'よく電話する');
    await d.click('.sheet-buttons button:has-text("決定")');
    await d.click('.cv-bar .icon[title="カードを足す"]');
    assert.deepStrictEqual(await d.locator('.cv-field .k').evaluateAll(es => es.map(e => e.value)), ['会社', '売上'], 'a new card has the fields the others use');
    await d.fill('.cv-name', '佐藤さん');
    await d.locator('.cv-field .v').nth(0).fill('△△');
    await d.locator('.cv-field .v').nth(1).fill('300');
    await d.click('.sheet-buttons button:has-text("決定")');
    assert.strictEqual(await d.locator('.cv-card').count(), 2);
    await d.screenshot({ path: path.join(SHOTS, 'cards.png') });
    await d.selectOption('.cv-sort', '<売上');
    assert.strictEqual(await d.locator('.cv-card h3').first().textContent(), '佐藤さん', 'sorted by 売上 as numbers');
    await d.fill('.cv-search', '電話');
    assert.strictEqual(await d.locator('.cv-card').count(), 1);
    await d.fill('.cv-search', '');
    await d.click('.cv-bar .icon[title="表で見る"]');
    assert.strictEqual(await d.locator('.cv-table tr').count(), 3);
    await d.screenshot({ path: path.join(SHOTS, 'cards-table.png') });
    await d.waitForTimeout(900);
    const sv = (await saves(d)).pop();
    assert.strictEqual(sv.title, '取引先');
    assert.strictEqual(sv.view, 'cards');
    assert.strictEqual(sv.body, '## 山田さん\n- 会社: ○○商事\n- 売上: 1200\n\nよく電話する\n\n## 佐藤さん\n- 会社: △△\n- 売上: 300');
    const overflow = await d.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.ok(!overflow, 'no sideways scroll');
    await d.context().close();
    passed++;
  }

  // Spreadsheet: a Markdown table edited as a grid, totals shown but not written
  {
    const q = await page(390, 844);
    await q.click('#new-more');
    await q.click('.menu button:has-text("表計算")');
    await q.fill('.sheet input', '予算');
    await q.click('.sheet-buttons button:has-text("決定")');
    const cellIn = (r, c) => q.locator(`.sv-grid input[data-r="${r}"][data-c="${c}"]`);
    await cellIn(-1, 0).fill('項目');
    await cellIn(-1, 1).fill('金額');
    await cellIn(0, 0).fill('機材');
    await cellIn(0, 1).fill('3,000');
    await cellIn(0, 1).press('Enter');
    assert.strictEqual(await q.evaluate(() => document.activeElement.dataset.r + ',' + document.activeElement.dataset.c), '1,1', 'Enter goes down');
    await cellIn(1, 0).fill('交通');
    await cellIn(1, 1).fill('1200');
    await cellIn(2, 0).fill('宿');
    await cellIn(2, 1).fill('500');
    await cellIn(2, 1).press('Enter');
    assert.strictEqual(await q.locator('.sv-grid tr').count(), 2 + 4 + 1, 'Enter on the last row adds a row');
    assert.strictEqual(await q.locator('.sv-agg[data-c="1"]').textContent(), '合計 4,700');
    await q.click('.sv-agg[data-c="1"]');
    assert.ok((await q.locator('.sv-agg[data-c="1"]').textContent()).startsWith('平均'));
    await q.click('.sv-col[data-c="1"]');
    await q.click('.menu button:has-text("小さい順")');
    assert.strictEqual(await cellIn(0, 0).inputValue(), '宿', 'sorted by 金額 as numbers');
    await q.click('.sv-num[data-r="3"]');
    await q.click('.menu button:has-text("行を消す")');
    await q.click('.sv-col[data-c="2"]');
    await q.click('.menu button:has-text("列を消す")');
    await q.screenshot({ path: path.join(SHOTS, 'sheet.png') });
    await q.click('.sv-bar .icon[title="元に戻す"]');
    assert.strictEqual(await q.locator('.sv-col').count(), 3, 'undo brings the column back');
    await cellIn(0, 2).click();
    await q.click('.sv-bar .icon[title="選んだマスに写真を入れる"]');
    await q.waitForSelector('.sv-grid td.pic img');
    await q.screenshot({ path: path.join(SHOTS, 'sheet-picture.png') });
    await q.click('.sv-grid td.pic img');
    await q.click('.menu button:has-text("写真を消す")');
    assert.strictEqual(await q.locator('.sv-grid td.pic').count(), 0);
    await q.click('.sv-bar .icon[title="閉じる"]');
    await q.waitForTimeout(900);
    const sv = (await saves(q)).pop();
    assert.strictEqual(sv.title, '予算');
    assert.strictEqual(sv.view, 'sheet');
    assert.strictEqual(sv.body, '| 項目 | 金額 | 列3 |\n| --- | --- | --- |\n| 宿 | 500 |  |\n| 交通 | 1200 |  |\n| 機材 | 3,000 |  |');
    await q.context().close();
    passed++;
  }

  // Slides: "---" between slides, pictures fill a slide or sit beside its text; play full screen
  {
    const w = await page(390, 844);
    await w.click('#new-more');
    await w.click('.menu button:has-text("スライド")');
    await w.fill('.sheet input', '発表');
    await w.click('.sheet-buttons button:has-text("決定")');
    await w.fill('.sl-etitle', '企画の説明');
    await w.click('.sheet-buttons button:has-text("決定")');
    await w.click('.sl-bar .icon[title="スライドを足す"]');
    await w.fill('.sl-etitle', '目的');
    await w.fill('.sl-etext', '- 売上を伸ばす\n- 知ってもらう');
    await w.click('.sl-etools button:has-text("写真")');
    await w.waitForSelector('.sl-preview .sl-pics img');
    await w.click('.sheet-buttons button:has-text("決定")');
    assert.strictEqual(await w.locator('.sl-thumb').count(), 2);
    await w.waitForSelector('.sl-thumb >> nth=1 >> .sl-slide');
    assert.strictEqual(await w.locator('.sl-thumb >> nth=1').locator('.sl-slide.with-pics').count(), 1, 'text and picture side by side');
    await w.screenshot({ path: path.join(SHOTS, 'slides.png') });
    await w.click('.sl-play');
    await w.waitForSelector('.sl-show .sl-slide');
    assert.strictEqual(await w.locator('.sl-count').textContent(), '1 / 2');
    await w.mouse.click(350, 400);
    assert.strictEqual(await w.locator('.sl-count').textContent(), '2 / 2');
    await w.screenshot({ path: path.join(SHOTS, 'slides-show.png') });
    await w.click('.sl-close');
    await w.waitForTimeout(900);
    const sv = (await saves(w)).pop();
    assert.strictEqual(sv.title, '発表');
    assert.strictEqual(sv.view, 'slides');
    assert.strictEqual(sv.body, '# 企画の説明\n\n---\n\n## 目的\n\n- 売上を伸ばす\n- 知ってもらう\n\n![[Memo/_files/pic1.jpg]]');
    await w.context().close();
    passed++;
  }

  // A recording goes on after leaving its note: a bar on the wall shows it and stops it; after 停止
  // it says "saving" at once
  {
    const r = await page(390, 844);
    await r.click('.card[data-id="n1"]');
    await r.click('.ed-foot .icon[title="録音"]');
    await r.waitForSelector('.rec-bar.on');
    assert.ok(!(await r.locator('.rec-global.on').count()), 'no second bar inside the note');
    await r.click('.ed-head .icon >> nth=0');
    await r.waitForSelector('.rec-global.on');
    assert.ok((await r.locator('.rec-global .time').textContent()).startsWith('録音中'));
    await r.evaluate(() => { window.__holdSave = true; });
    await r.click('.rec-global .stop');
    await r.waitForSelector('.rec-global.on .time:has-text("保存中")');
    await r.screenshot({ path: path.join(SHOTS, 'recording-saving.png') });
    await r.evaluate(() => { window.onNative({ type: 'recording', data: { note: '', start: 0, saving: false } }); });
    await r.waitForSelector('.rec-global.on', { state: 'detached' }).catch(() => {});
    assert.strictEqual(await r.locator('.rec-global.on').count(), 0);
    await r.context().close();
    passed++;
  }

  // Scan mode and a note placed on the home screen
  {
    const c = await page(390, 844);
    await c.click('#new-text');
    await c.click('.ed-foot .icon[title="追加"]');
    await c.click('.menu button:has-text("スキャン")');
    await c.waitForSelector('.blk-file.k-pdf');
    await c.waitForTimeout(900);
    const sv = (await saves(c)).pop();
    assert.ok(sv.body.includes('![[Memo/_files/scan1.pdf|スキャン 2026-11-12 1000（3ページ）.pdf]]'), sv.body);
    await c.click('.ed-foot .icon[title="その他"]');
    await c.click('.menu button:has-text("ホーム画面に置く")');
    const pin = await c.evaluate(() => window.__calls.filter(x => x.action === 'pinWidget').pop());
    assert.strictEqual(pin.note, sv.id);
    await c.context().close();
    passed++;
  }

  // One tap: the camera button opens the camera, the picture button the picker; the editor footer fits at 320px
  {
    const c = await page(320, 640);
    await c.click('#new-camera');
    await c.waitForSelector('.editor');
    await c.waitForTimeout(200);
    assert.ok(await c.evaluate(() => window.__calls.some(x => x.action === 'camera')), 'camera opens at once');
    const foot = await c.evaluate(() => { const f = document.querySelector('.ed-foot'); return f.scrollWidth - f.clientWidth; });
    assert.ok(foot <= 0, 'editor footer overflow ' + foot);
    await c.click('.ed-head .icon >> nth=0');
    await c.click('#new-image');
    await c.waitForTimeout(200);
    assert.ok(await c.evaluate(() => window.__calls.some(x => x.action === 'attach')), 'picker opens at once');
    await c.context().close();
    passed++;
  }

  // Series skins: every skin renders without sideways scroll or errors; NAS setup asks for the 2-step code
  {
    const k = await page(390, 844);
    for (const skin of ['dark', 'light', 'pop', 'alert', 'scifi', 'term', 'braun', 'soft', 'window', 'lcd', 'system']) {
      await k.evaluate(sk => window.onNative({ type: 'state', data: Object.assign({}, App.state, { skin: sk }) }), skin);
      assert.strictEqual(await k.evaluate(() => document.documentElement.getAttribute('data-theta-skin')), skin);
      const o = await k.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(o <= 0, skin + ' overflow ' + o);
      if (['dark', 'pop', 'scifi'].includes(skin)) await k.screenshot({ path: path.join(SHOTS, 'skin-' + skin + '.png') });
    }
    assert.strictEqual(await k.evaluate(() => { window.onNative({ type: 'state', data: Object.assign({}, App.state, { skin: 'dark' }) }); return document.documentElement.hasAttribute('data-dark'); }), true, 'dark skin uses dark note colours');
    await k.click('#menu');
    await k.click('.drawer-item:has-text("設定")');
    await k.click('.vault-row button:has-text("NAS を設定する")');
    await k.locator('.sheet').last().locator('input').nth(0).fill('100.64.0.5');
    await k.locator('.sheet').last().locator('input').nth(1).fill('taro');
    await k.locator('.sheet').last().locator('input').nth(2).fill('secret');
    await k.locator('.sheet').last().locator('input').nth(3).fill('/home/Obsidian');
    k.once('dialog', d => d.accept('123456'));
    await k.locator('.sheet').last().locator('.sheet-buttons button:has-text("保存して同期を始める")').click();
    await k.waitForTimeout(300);
    const calls = await k.evaluate(() => window.__calls.filter(c => /^nas/.test(c.action)));
    assert.deepStrictEqual(calls.map(c => c.action), ['nasSave', 'nasOtp']);
    assert.strictEqual(calls[0].root, '/home/Obsidian');
    assert.strictEqual(calls[1].code, '123456');
    assert.strictEqual(calls[1].start, true);
    await k.context().close();
    passed++;
  }

  // Narrow phone, tablet and dark theme
  for (const [w, h, theme, name] of [[320, 640, 'light', 'narrow'], [1024, 768, 'dark', 'tablet-dark']]) {
    const q = await page(w, h, theme);
    const o = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(o <= 0, name + ' overflow ' + o);
    await q.screenshot({ path: path.join(SHOTS, name + '.png') });
    await q.click('.card[data-id="n3"]');
    await q.waitForSelector('.editor .tbl');
    await q.screenshot({ path: path.join(SHOTS, name + '-editor.png') });
    await q.context().close();
  }
  passed++;

  assert.deepStrictEqual(errors, []);
  console.log(passed + ' UI checks passed; screenshots in ' + SHOTS);
  await browser.close();
  server.close();
})().catch(e => { console.error(e); console.error('page errors:', errors); process.exit(1); });
