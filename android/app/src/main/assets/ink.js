'use strict';
// Handwriting canvas (S Pen and other styluses). Pens: ballpoint (pressure), fountain pen (the
// width follows the direction), brush pen (pressure and tapered ends), pencil (grainy, darker with
// pressure) and highlighter (see-through, under the other strokes). Any colour with opacity, a size
// slider, an eraser that takes whole strokes or only what it touches (also the S Pen button),
// undo / redo, holding still straightens the line, a page that grows as you write. Strokes are kept
// as JSON (re-editable) next to a white PNG that Obsidian and every other app can show.
(function (root) {
  var W = 1000; // logical width; strokes are stored in these units
  var PENS = [
    { t: 'pen', name: 'ボールペン', icon: '🖊', size: 4 },
    { t: 'fountain', name: '万年筆', icon: '✒', size: 6 },
    { t: 'brush', name: '筆ペン', icon: '🖌', size: 9 },
    { t: 'pencil', name: '鉛筆', icon: '✏', size: 4 },
    { t: 'marker', name: '蛍光ペン', icon: '▮', size: 26 },
    { t: 'airbrush', name: 'エアブラシ', icon: '💨', size: 22 },
    { t: 'water', name: '水彩', icon: '💧', size: 24 }
  ];
  var STAMPS = ['✓', '★', '◎', '○', '✕', '△', '？', '！', '→', '←', '↑', '↓', '♥', '☺', '済', '重要', '確認', '保留', '至急', 'OK', 'NG', 'メモ'];
  var HANKO = /^(済|重要|確認|保留|至急|OK|NG|メモ|\d{1,2}\/\d{1,2})$/;
  var PAPERS = [['rule', '罫線'], ['grid', '方眼'], ['dot', 'ドット'], ['plain', '白紙']];
  var DEFAULT_COLORS = ['#202124', '#1a73e8', '#d93025', '#188038', '#f9ab00', '#a142f4'];
  var HIGHLIGHT = ['#fff176', '#ff8ab3', '#7fdbff', '#b2f27f', '#ffb74d'];
  var PALETTE = ['#000000', '#5f6368', '#9aa0a6', '#ffffff', '#7b1fa2', '#a142f4', '#3949ab', '#1a73e8', '#039be5', '#00897b',
    '#188038', '#7cb342', '#c0ca33', '#fdd835', '#f9ab00', '#fb8c00', '#f4511e', '#d93025', '#e91e63', '#6d4c41',
    '#fff176', '#ff8ab3', '#7fdbff', '#b2f27f', '#ffb74d'];

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function load() { try { return JSON.parse(localStorage.getItem('ink.prefs') || '{}') || {}; } catch (e) { return {}; } }
  function store(p) { try { localStorage.setItem('ink.prefs', JSON.stringify(p)); } catch (e) {} }

  // ---- colours --------------------------------------------------------------------------------
  function hexToRgb(h) { var n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgbToHex(r, g, b) { return '#' + [r, g, b].map(function (x) { return ('0' + Math.round(x).toString(16)).slice(-2); }).join(''); }
  function hsvToRgb(h, s, v) {
    var f = function (n) { var k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
  }

  // Grain for the pencil: a small noise tile in the stroke's colour (cached).
  var grains = {};
  function grain(c, color) {
    if (grains[color]) return c.createPattern(grains[color], 'repeat');
    var t = document.createElement('canvas');
    t.width = t.height = 48;
    var x = t.getContext('2d'), img = x.createImageData(48, 48), rgb = hexToRgb(color), seed = 7;
    for (var i = 0; i < img.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      var a = (seed % 1000) / 1000;
      img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2];
      img.data[i + 3] = a < 0.35 ? 0 : Math.round(120 + a * 135);
    }
    x.putImageData(img, 0, 0);
    grains[color] = t;
    return c.createPattern(t, 'repeat');
  }

  // ---- drawing one stroke ---------------------------------------------------------------------
  function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }

  // The width at point j of a stroke (pressure, direction, tapered ends).
  function widthAt(s, j, done) {
    var pts = s.pts, p = pts[j][2] == null ? 0.5 : pts[j][2], base = s.size;
    switch (s.tool) {
      case 'pen': return base * (0.35 + 0.95 * p);
      case 'fountain': {
        var a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
        var ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        return base * (0.25 + 0.95 * Math.abs(Math.sin(ang - Math.PI / 4))) * (0.75 + 0.5 * p);
      }
      case 'brush': {
        var w = base * (0.12 + 1.9 * Math.pow(p, 1.4));
        var head = Math.min(1, (j + 1) / 6), tail = done ? Math.min(1, (pts.length - j) / 8) : 1;
        return Math.max(0.4, w * Math.min(head, tail));
      }
      case 'pencil': return base * (0.55 + 0.6 * p);
      default: return base;
    }
  }

  function rnd(seed) { seed = (seed * 16807 + 11) % 2147483647; return (seed % 10000) / 10000; }

  // Airbrush: a spray of fine dots around the path (the same dots every time it is drawn).
  function drawAir(c, s, k) {
    c.save();
    c.fillStyle = s.color;
    var a = s.a == null ? 1 : s.a;
    s.pts.forEach(function (p, j) {
      var pr = p[2] == null ? 0.5 : p[2], n = Math.round(5 + pr * 12);
      c.globalAlpha = a * (0.06 + 0.14 * pr);
      for (var i = 0; i < n; i++) {
        var u = rnd(j * 7919 + i * 104729 + 1), v = rnd(j * 3571 + i * 2741 + 7), ang = u * Math.PI * 2, d = Math.sqrt(v) * s.size / 2;
        c.beginPath();
        c.arc((p[0] + Math.cos(ang) * d) * k, (p[1] + Math.sin(ang) * d) * k, Math.max(0.5, s.size * 0.05) * k, 0, Math.PI * 2);
        c.fill();
      }
    });
    c.restore();
  }

  // Watercolour: a soft, see-through band; where bands cross, the colours mix.
  function drawWater(c, s, k) {
    var pts = s.pts;
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.globalAlpha = 0.32 * (s.a == null ? 1 : s.a);
    try { c.filter = 'blur(' + Math.max(1, s.size * k * 0.12).toFixed(1) + 'px)'; } catch (e) {}
    c.strokeStyle = c.fillStyle = s.color;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = s.size * k;
    c.beginPath();
    c.moveTo(pts[0][0] * k, pts[0][1] * k);
    for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0] * k, pts[i][1] * k);
    if (pts.length === 1) c.lineTo(pts[0][0] * k + 0.1, pts[0][1] * k);
    c.stroke();
    c.restore();
  }

  // A stamp: a mark or word at one point; words like 済・重要 in a red seal.
  function drawStamp(c, s, k) {
    var p = s.pts[0], f = s.size * k;
    c.save();
    c.globalAlpha = s.a == null ? 1 : s.a;
    c.font = 'bold ' + f + 'px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = c.strokeStyle = s.color;
    if (HANKO.test(s.text)) {
      var w = Math.max(c.measureText(s.text).width, f) + f * 0.5, h = f * 1.3, x = p[0] * k, y = p[1] * k;
      c.lineWidth = Math.max(1, f * 0.08);
      c.beginPath();
      if (s.text.length <= 1) c.arc(x, y, h / 2 + f * 0.05, 0, Math.PI * 2);
      else if (c.roundRect) c.roundRect(x - w / 2, y - h / 2, w, h, h * 0.3);
      else c.rect(x - w / 2, y - h / 2, w, h);
      c.stroke();
    }
    c.fillText(s.text, p[0] * k, p[1] * k + f * 0.04);
    c.restore();
  }

  function drawStroke(c, s, k, done) {
    var pts = s.pts;
    if (!pts.length) return;
    if (s.tool === 'airbrush') return drawAir(c, s, k);
    if (s.tool === 'water') return drawWater(c, s, k);
    if (s.tool === 'stamp') return drawStamp(c, s, k);
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    var alpha = s.a == null ? 1 : s.a;
    if (s.tool === 'pencil') { c.strokeStyle = c.fillStyle = grain(c, s.color); alpha *= 0.55 + 0.45 * avgPressure(s); }
    else c.strokeStyle = c.fillStyle = s.color;
    if (s.tool === 'marker') { alpha *= 0.4; c.globalCompositeOperation = 'multiply'; }
    c.globalAlpha = alpha;
    if (pts.length === 1) {
      c.beginPath();
      c.arc(pts[0][0] * k, pts[0][1] * k, widthAt(s, 0, done) * k / 2, 0, Math.PI * 2);
      c.fill();
    } else if (s.tool === 'marker' || (alpha < 1 && s.tool === 'pen')) {
      // One path (no darker joints where segments overlap).
      c.lineWidth = (s.tool === 'marker' ? s.size : widthAt(s, 0, done)) * k;
      if (s.tool === 'marker') c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(pts[0][0] * k, pts[0][1] * k);
      for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0] * k, pts[i][1] * k);
      c.stroke();
    } else {
      // The width changes along the stroke: short smoothed segments.
      for (var j = 1; j < pts.length; j++) {
        var a = pts[j - 1], b = pts[j], m0 = j > 1 ? mid(pts[j - 2], a) : a, m1 = mid(a, b);
        c.lineWidth = Math.max(0.3, (widthAt(s, j - 1, done) + widthAt(s, j, done)) / 2) * k;
        c.beginPath();
        c.moveTo(m0[0] * k, m0[1] * k);
        c.quadraticCurveTo(a[0] * k, a[1] * k, m1[0] * k, m1[1] * k);
        c.stroke();
      }
      var last = pts[pts.length - 1], pm = mid(pts[pts.length - 2], last);
      c.lineWidth = widthAt(s, pts.length - 1, done) * k;
      c.beginPath();
      c.moveTo(pm[0] * k, pm[1] * k);
      c.lineTo(last[0] * k, last[1] * k);
      c.stroke();
    }
    c.restore();
  }
  function avgPressure(s) {
    var t = 0;
    s.pts.forEach(function (p) { t += p[2] == null ? 0.5 : p[2]; });
    return s.pts.length ? t / s.pts.length : 0.5;
  }

  // Highlighter and watercolour under everything else, then the rest in the order written.
  function under(s) { return s.tool === 'marker' || s.tool === 'water'; }
  function drawAll(c, strokes, k) {
    strokes.forEach(function (s) { if (under(s)) drawStroke(c, s, k, true); });
    strokes.forEach(function (s) { if (!under(s)) drawStroke(c, s, k, true); });
  }

  // ---- the screen ------------------------------------------------------------------------------

  function open(opts) {
    var data = { v: 1, w: W, h: 1400, strokes: [] };
    try {
      if (opts.strokes) {
        var d = JSON.parse(opts.strokes);
        if (d && d.strokes) data = d;
      }
    } catch (e) {}
    var pref = load();
    var tool = pref.tool || 'pen', eraseMode = pref.eraseMode || 'part';
    var sizes = pref.sizes || {};
    PENS.forEach(function (p) { if (!sizes[p.t]) sizes[p.t] = p.size; });
    if (!sizes.eraser) sizes.eraser = 30;
    if (!sizes.stamp) sizes.stamp = 40;
    var stamp = pref.stamp || '';
    if (!data.paper) data.paper = 'rule';
    var sel = null; // the strokes picked with the lasso: { list, box }
    var color = pref.color || DEFAULT_COLORS[0], hl = pref.hl || HIGHLIGHT[0], alpha = pref.alpha || 1;
    var recent = pref.recent || DEFAULT_COLORS.slice();
    var redo = [], undo = [], penSeen = false, fingerDraws = opts.fingerDraws !== false;
    function save() { store({ tool: tool, eraseMode: eraseMode, sizes: sizes, color: color, hl: hl, alpha: alpha, recent: recent, stamp: stamp }); }

    var wrap = el('div', 'ink');
    var bar = el('div', 'ink-bar');
    var tools = el('div', 'ink-bar ink-tools');
    var scroller = el('div', 'ink-scroll');
    var canvas = el('canvas', 'ink-canvas');
    var cursor = el('div', 'ink-cursor');
    scroller.appendChild(canvas);
    scroller.appendChild(cursor);
    wrap.appendChild(bar);
    wrap.appendChild(tools);
    wrap.appendChild(scroller);
    document.body.appendChild(wrap);
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1), scale = 1;

    function button(label, title, on, into) {
      var b = el('button', 'ink-btn', label);
      b.title = title;
      b.setAttribute('aria-label', title);
      b.onclick = on;
      (into || bar).appendChild(b);
      return b;
    }
    // Row 1: done, undo / redo, colour, size, the rest. Row 2: the pens and the eraser.
    var bDone = button('✓', '完了', function () { finish(true); });
    bDone.classList.add('ink-done');
    // Undo / redo whole steps (a stroke, an erase, "clear all"): the list of strokes before each.
    var bUndo = button('↶', '元に戻す', function () { if (undo.length) { redo.push(data.strokes); data.strokes = undo.pop(); redraw(); paintBar(); } });
    var bRedo = button('↷', 'やり直す', function () { if (redo.length) { undo.push(data.strokes); data.strokes = redo.pop(); redraw(); paintBar(); } });
    var bColor = button('', '色', function () { picker(); });
    bColor.classList.add('ink-color');
    var quick = el('span', 'ink-quick');
    bar.appendChild(quick);
    var sizeBox = el('label', 'ink-size');
    var sizeDot = el('span', 'dot');
    var sizeIn = el('input');
    sizeIn.type = 'range';
    sizeIn.min = 1;
    sizeIn.max = 100;
    sizeIn.title = '太さ';
    sizeIn.setAttribute('aria-label', '太さ');
    sizeIn.oninput = function () { sizes[sizeKey()] = fromSlider(+sizeIn.value); paintSize(); save(); };
    sizeBox.appendChild(sizeDot);
    sizeBox.appendChild(sizeIn);
    bar.appendChild(sizeBox);
    var bPaper = button('', '紙', function () {
      var i = PAPERS.findIndex(function (x) { return x[0] === data.paper; });
      data.paper = PAPERS[(i + 1) % PAPERS.length][0];
      redraw();
      paintBar();
    });
    bPaper.classList.add('ink-tool');
    var bFinger = button('☝', '指で描く（オフ：指はスクロール）', function () { fingerDraws = !fingerDraws; if (fingerDraws) penSeen = false; paintBar(); });
    button('🗑', 'すべて消す', function () {
      if (!data.strokes.length || !confirm('手書きをすべて消しますか？')) return;
      undo.push(data.strokes);
      redo = [];
      data.strokes = [];
      redraw();
      paintBar();
    });
    button('✕', '保存せずに閉じる', function () {
      if (data.strokes.length && !confirm('変更を保存せずに閉じますか？')) return;
      finish(false);
    });

    function toolButton(icon, name, t) {
      var b = button('', name, function () {
        // The eraser tapped again: whole strokes ⇄ only what it touches.
        if (t === 'eraser' && tool === 'eraser') { eraseMode = eraseMode === 'part' ? 'stroke' : 'part'; save(); paintBar(); return; }
        setTool(t);
      }, tools);
      b.classList.add('ink-tool');
      b.dataset.t = t;
      b.appendChild(el('span', '', icon));
      b.appendChild(el('small', '', name));
      return b;
    }
    var toolBtns = PENS.map(function (p) { return toolButton(p.icon, p.name, p.t); });
    var bEraser = toolButton('◫', '消しゴム', 'eraser');
    var bLasso = toolButton('➰', '投げ縄', 'lasso');
    var bStamp = toolButton('★', 'スタンプ', 'stamp');

    function setTool(t) {
      if (t === 'stamp' && (tool === 'stamp' || !stamp)) { tool = 'stamp'; stampChooser(); }
      tool = t;
      if (t !== 'lasso') clearSel();
      save();
      paintBar();
    }
    function sizeKey() { return tool === 'lasso' ? 'pen' : tool; }
    // The slider runs 1–100; sizes go 0.5–80 (fine control for thin pens).
    function fromSlider(v) { return Math.round(Math.pow(v / 100, 2) * 80 * 10) / 10 + 0.5; }
    function toSlider(s) { return Math.round(Math.sqrt(Math.max(0, s - 0.5) / 80) * 100); }
    function curColor() { return tool === 'marker' ? hl : color; }
    function sized() { return tool !== 'lasso'; }
    function paintSize() {
      var s = sizes[sizeKey()], px = Math.max(3, Math.min(26, s * scale * (tool === 'eraser' ? 1 : 1.2)));
      sizeDot.style.width = sizeDot.style.height = px + 'px';
      sizeDot.style.background = tool === 'eraser' ? 'transparent' : curColor();
      sizeDot.style.border = tool === 'eraser' ? '1.5px solid #5f6368' : '0';
    }
    function paintBar() {
      toolBtns.forEach(function (b) { b.classList.toggle('on', b.dataset.t === tool); });
      bEraser.classList.toggle('on', tool === 'eraser');
      bEraser.querySelector('small').textContent = tool === 'eraser' ? (eraseMode === 'part' ? '部分消し' : '線ごと') : '消しゴム';
      bLasso.classList.toggle('on', tool === 'lasso');
      bStamp.classList.toggle('on', tool === 'stamp');
      bStamp.querySelector('span').textContent = stamp && stamp.length <= 2 ? stamp : '★';
      bPaper.innerHTML = '<span>📄</span><small>' + PAPERS.find(function (x) { return x[0] === data.paper; })[1] + '</small>';
      sizeBox.style.visibility = sized() ? '' : 'hidden';
      bFinger.classList.toggle('on', fingerDraws && !penSeen);
      bColor.style.background = curColor();
      bColor.style.opacity = tool === 'marker' ? 1 : Math.max(0.35, alpha);
      quick.innerHTML = '';
      (tool === 'marker' ? HIGHLIGHT : recent.slice(0, 5)).forEach(function (c) {
        var q = el('button', 'ink-swatch' + (c === curColor() ? ' on' : ''));
        q.title = '色';
        q.style.background = c;
        q.onclick = function () { pick(c); };
        quick.appendChild(q);
      });
      sizeIn.value = toSlider(sizes[sizeKey()]);
      paintSize();
      bUndo.disabled = !undo.length;
      bRedo.disabled = !redo.length;
    }
    function pick(c) {
      if (sel) { recolor(c); return; }
      if (tool === 'eraser' || tool === 'lasso') tool = 'pen';
      if (tool === 'marker') hl = c;
      else {
        color = c;
        recent = [c].concat(recent.filter(function (x) { return x !== c; })).slice(0, 8);
      }
      save();
      paintBar();
    }

    // Any colour: hue bar, saturation / brightness square, opacity, a palette and the recent ones.
    function picker(done) {
      var back = el('div', 'ink-pick-back');
      var box = el('div', 'ink-pick');
      var start = hexToRgb(curColor()), hsv = rgbToHsv(start[0], start[1], start[2]);
      var sq = el('canvas', 'sv'), hue = el('canvas', 'hue');
      sq.width = 240; sq.height = 150; hue.width = 240; hue.height = 18;
      var preview = el('div', 'pv');
      var op = el('input');
      op.type = 'range'; op.min = 10; op.max = 100; op.value = Math.round(alpha * 100);
      var opLabel = el('label', 'op');
      opLabel.appendChild(el('span', '', '濃さ'));
      opLabel.appendChild(op);
      var grid = el('div', 'grid');
      (tool === 'marker' ? HIGHLIGHT : PALETTE).concat(tool === 'marker' ? [] : recent).forEach(function (c) {
        var b = el('button', 'ink-swatch');
        b.style.background = c;
        b.title = c;
        b.onclick = function () { var r = hexToRgb(c); hsv = rgbToHsv(r[0], r[1], r[2]); paint(); };
        grid.appendChild(b);
      });
      box.appendChild(sq);
      box.appendChild(hue);
      if (tool !== 'marker') box.appendChild(opLabel);
      box.appendChild(grid);
      var row = el('div', 'row');
      row.appendChild(preview);
      var ok = el('button', 'primary', '決定');
      var no = el('button', '', 'キャンセル');
      row.appendChild(no);
      row.appendChild(ok);
      box.appendChild(row);
      back.appendChild(box);
      wrap.appendChild(back);
      function hex() { var r = hsvToRgb(hsv[0], hsv[1], hsv[2]); return rgbToHex(r[0], r[1], r[2]); }
      function paint() {
        var x = sq.getContext('2d'), hr = hsvToRgb(hsv[0], 1, 1);
        x.fillStyle = rgbToHex(hr[0], hr[1], hr[2]);
        x.fillRect(0, 0, 240, 150);
        var g1 = x.createLinearGradient(0, 0, 240, 0); g1.addColorStop(0, '#fff'); g1.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g1; x.fillRect(0, 0, 240, 150);
        var g2 = x.createLinearGradient(0, 0, 0, 150); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, '#000');
        x.fillStyle = g2; x.fillRect(0, 0, 240, 150);
        x.strokeStyle = hsv[2] > 0.5 ? '#000' : '#fff'; x.lineWidth = 2;
        x.beginPath(); x.arc(hsv[1] * 240, (1 - hsv[2]) * 150, 7, 0, Math.PI * 2); x.stroke();
        var h = hue.getContext('2d'), gh = h.createLinearGradient(0, 0, 240, 0);
        for (var i = 0; i <= 6; i++) { var c = hsvToRgb(i * 60, 1, 1); gh.addColorStop(i / 6, rgbToHex(c[0], c[1], c[2])); }
        h.fillStyle = gh; h.fillRect(0, 0, 240, 18);
        h.strokeStyle = '#000'; h.lineWidth = 2; h.strokeRect(hsv[0] / 360 * 240 - 2, 1, 4, 16);
        preview.style.background = hex();
        preview.style.opacity = tool === 'marker' ? 1 : op.value / 100;
      }
      function drag(cv, f) {
        var on = false;
        var at = function (e) { var r = cv.getBoundingClientRect(); f(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))); paint(); };
        cv.addEventListener('pointerdown', function (e) { on = true; try { cv.setPointerCapture(e.pointerId); } catch (x2) {} at(e); });
        cv.addEventListener('pointermove', function (e) { if (on) at(e); });
        cv.addEventListener('pointerup', function () { on = false; });
      }
      drag(sq, function (x, y) { hsv[1] = x; hsv[2] = 1 - y; });
      drag(hue, function (x) { hsv[0] = x * 360; });
      op.oninput = paint;
      no.onclick = function () { back.remove(); };
      back.onclick = function (e) { if (e.target === back) back.remove(); };
      ok.onclick = function () {
        if (done) { done(hex(), op.value / 100); back.remove(); return; }
        if (tool !== 'marker') alpha = op.value / 100;
        pick(hex());
        back.remove();
      };
      paint();
    }

    // ---- stamps ----
    function today() { var d = new Date(); return (d.getMonth() + 1) + '/' + d.getDate(); }
    function stampChooser() {
      var back = el('div', 'ink-pick-back');
      var box = el('div', 'ink-pick ink-stamps');
      box.appendChild(el('b', '', 'スタンプ（選んで、置きたいところをタップ）'));
      var grid = el('div', 'grid');
      STAMPS.concat([today()]).forEach(function (t) {
        var b = el('button', 'ink-stamp' + (t === stamp ? ' on' : ''), MD_esc(t));
        b.title = t;
        b.onclick = function () { stamp = t; tool = 'stamp'; save(); paintBar(); back.remove(); };
        grid.appendChild(b);
      });
      box.appendChild(grid);
      var row = el('div', 'row');
      var input = el('input');
      input.placeholder = '好きな文字';
      input.maxLength = 12;
      var ok = el('button', 'primary', '使う');
      ok.onclick = function () { var v = input.value.trim(); if (!v) return; stamp = v; tool = 'stamp'; save(); paintBar(); back.remove(); };
      row.appendChild(input);
      row.appendChild(ok);
      box.appendChild(row);
      back.appendChild(box);
      back.onclick = function (e) { if (e.target === back) back.remove(); };
      wrap.appendChild(back);
    }
    function MD_esc(t) { return String(t).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }

    // ---- the lasso: pick strokes, then move, resize, recolour, copy or delete them ----
    var selBar = el('div', 'ink-selbar');
    wrap.appendChild(selBar);
    function selButton(t, title, f) { var b = el('button', '', t); b.title = title; b.onclick = f; selBar.appendChild(b); }
    selButton('🎨', '選んだものの色', function () { picker(function (c, a) { recolor(c, a); }); });
    selButton('⧉', '複製', function () { if (!sel) return; step(); var copies = sel.list.map(function (x) { var c = clone(x); c.pts.forEach(function (q) { q[0] += 20; q[1] += 20; }); return c; }); data.strokes = data.strokes.concat(copies); select(copies); });
    selButton('🗑', '選んだものを消す', function () { if (!sel) return; step(); var gone = sel.list; data.strokes = data.strokes.filter(function (x) { return gone.indexOf(x) < 0; }); clearSel(); });
    selButton('✕', '選択をやめる', function () { clearSel(); });
    function clone(x) { var c = JSON.parse(JSON.stringify(x)); return c; }
    function step() { undo.push(data.strokes.slice()); if (undo.length > 200) undo.shift(); redo = []; }
    // Edits work on copies, so undo keeps the strokes as they were.
    function own() {
      var copies = sel.list.map(clone);
      data.strokes = data.strokes.map(function (x) { var i = sel.list.indexOf(x); return i < 0 ? x : copies[i]; });
      sel.list = copies;
    }
    function boxOf(list) {
      var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      list.forEach(function (x) {
        var r = x.tool === 'stamp' ? x.size * Math.max(1, String(x.text).length * 0.6) : x.size / 2;
        x.pts.forEach(function (q) { b.x0 = Math.min(b.x0, q[0] - r); b.y0 = Math.min(b.y0, q[1] - r); b.x1 = Math.max(b.x1, q[0] + r); b.y1 = Math.max(b.y1, q[1] + r); });
      });
      return b;
    }
    function select(list) {
      sel = list.length ? { list: list, box: boxOf(list) } : null;
      redraw();
      paintBar();
      placeSelBar();
    }
    function clearSel() { if (!sel) return; sel = null; redraw(); placeSelBar(); }
    function placeSelBar() {
      if (!sel) { selBar.style.display = 'none'; return; }
      var r = canvas.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      selBar.style.display = 'flex';
      selBar.style.left = Math.max(4, Math.min(w.width - 200, r.left - w.left + sel.box.x0 * scale)) + 'px';
      selBar.style.top = Math.max(r.top - w.top, r.top - w.top + sel.box.y0 * scale - 50) + 'px';
    }
    function recolor(c, a) {
      if (!sel) return;
      step();
      own();
      sel.list.forEach(function (x) { x.color = c; if (a != null && x.tool !== 'marker') { if (a < 1) x.a = a; else delete x.a; } });
      if (sel.list.every(function (x) { return x.tool !== 'marker'; })) recent = [c].concat(recent.filter(function (y) { return y !== c; })).slice(0, 8);
      save();
      redraw();
      paintBar();
    }
    function inside(q, poly) {
      var c = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var a = poly[i], b = poly[j];
        if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
      }
      return c;
    }
    function lassoEnd(poly) {
      if (poly.length < 3) { clearSel(); return; }
      select(data.strokes.filter(function (x) {
        var n = 0;
        x.pts.forEach(function (q) { if (inside(q, poly)) n++; });
        return n >= Math.max(1, x.pts.length / 2);
      }));
    }

    // ---- shapes: a closed loop held still becomes a circle / ellipse or a rectangle ----
    function shape(pts) {
      var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      pts.forEach(function (q) { b.x0 = Math.min(b.x0, q[0]); b.y0 = Math.min(b.y0, q[1]); b.x1 = Math.max(b.x1, q[0]); b.y1 = Math.max(b.y1, q[1]); });
      var w = b.x1 - b.x0, h = b.y1 - b.y0, diag = Math.hypot(w, h), f = pts[0], l = pts[pts.length - 1];
      if (diag < 30 || Math.hypot(l[0] - f[0], l[1] - f[1]) > diag * 0.25) return null;
      var edge = 0;
      pts.forEach(function (q) { edge += Math.min(q[0] - b.x0, b.x1 - q[0], q[1] - b.y0, b.y1 - q[1]) / diag; });
      var pr = 0.5, out = [];
      if (edge / pts.length < 0.045) {
        [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]].forEach(function (q, i, all) {
          if (!i) { out.push([q[0], q[1], pr]); return; }
          var a = all[i - 1];
          for (var t = 1; t <= 12; t++) out.push([a[0] + (q[0] - a[0]) * t / 12, a[1] + (q[1] - a[1]) * t / 12, pr]);
        });
      } else {
        var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
        for (var i = 0; i <= 64; i++) { var ang = i / 64 * Math.PI * 2; out.push([cx + Math.cos(ang) * w / 2, cy + Math.sin(ang) * h / 2, pr]); }
      }
      return out;
    }

    function resize() {
      var cs = getComputedStyle(scroller);
      var cssW = scroller.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      scale = cssW / W;
      canvas.style.width = cssW + 'px';
      canvas.style.height = Math.round(data.h * scale) + 'px';
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(data.h * scale * dpr);
      redraw();
      paintSize();
    }

    function redraw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // The paper to write on: faint ruled lines, a grid or dots (not part of the saved picture).
      var k = scale * dpr;
      ctx.strokeStyle = ctx.fillStyle = 'rgba(26,115,232,0.13)';
      ctx.lineWidth = 1;
      if (data.paper === 'rule' || data.paper === 'grid') {
        var gap = data.paper === 'grid' ? 40 : 60;
        for (var y = gap; y < data.h; y += gap) { ctx.beginPath(); ctx.moveTo(0, y * k); ctx.lineTo(canvas.width, y * k); ctx.stroke(); }
        if (data.paper === 'grid') for (var x = gap; x < W; x += gap) { ctx.beginPath(); ctx.moveTo(x * k, 0); ctx.lineTo(x * k, canvas.height); ctx.stroke(); }
      } else if (data.paper === 'dot') {
        ctx.fillStyle = 'rgba(26,115,232,0.35)';
        for (var dy = 40; dy < data.h; dy += 40) for (var dx = 40; dx < W; dx += 40) { ctx.beginPath(); ctx.arc(dx * k, dy * k, Math.max(1, 1.6 * k), 0, Math.PI * 2); ctx.fill(); }
      }
      drawAll(ctx, data.strokes, k);
      if (sel) {
        var b = sel.box;
        ctx.save();
        ctx.setLineDash([6 * dpr, 4 * dpr]);
        ctx.strokeStyle = '#1a73e8';
        ctx.lineWidth = 1.5 * dpr;
        ctx.strokeRect(b.x0 * k, b.y0 * k, (b.x1 - b.x0) * k, (b.y1 - b.y0) * k);
        ctx.setLineDash([]);
        ctx.fillStyle = '#1a73e8';
        ctx.beginPath();
        ctx.arc(b.x1 * k, b.y1 * k, 9 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    function point(e) {
      var r = canvas.getBoundingClientRect();
      var p = e.pointerType === 'pen' || e.pressure > 0 && e.pressure !== 0.5 ? e.pressure : 0.5;
      return [Math.round((e.clientX - r.left) / scale * 10) / 10, Math.round((e.clientY - r.top) / scale * 10) / 10, Math.round(p * 100) / 100];
    }

    // The eraser: whole strokes it touches, or ("部分消し") only the part under it — the stroke is cut
    // in two where it passes.
    function eraseAt(p, mode) {
      var rad = sizes.eraser / 2, hit = false, out = [];
      data.strokes.forEach(function (s) {
        var r = rad + (s.tool === 'marker' || s.tool === 'stamp' || s.tool === 'water' ? s.size / 2 : 0), r2 = r * r;
        var touch = function (q) { var dx = q[0] - p[0], dy = q[1] - p[1]; return dx * dx + dy * dy < r2; };
        if (mode !== 'part') {
          var r3 = (rad + s.size / 2) * (rad + s.size / 2);
          if (s.pts.some(function (q) { var dx = q[0] - p[0], dy = q[1] - p[1]; return dx * dx + dy * dy < r3; })) { hit = true; return; }
          out.push(s);
          return;
        }
        var pts = dense(s.pts);
        if (!pts.some(touch)) { out.push(s); return; }
        hit = true;
        var run = [];
        var flush = function () { if (run.length > 1) out.push(Object.assign({}, s, { pts: run })); run = []; };
        pts.forEach(function (q) { if (touch(q)) flush(); else run.push(q); });
        flush();
      });
      if (hit) { data.strokes = out; redraw(); }
    }
    // Points no more than 3 apart (a straightened line has only two).
    function dense(pts) {
      var out = [pts[0]];
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(d / 3);
        for (var j = 1; j < n; j++) { var t = j / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + ((b[2] || 0) - (a[2] || 0)) * t]); }
        out.push(b);
      }
      return out;
    }

    function showCursor(e, on) {
      if (!on) { cursor.style.display = 'none'; return; }
      var r = canvas.getBoundingClientRect(), sr = scroller.getBoundingClientRect(), d = sizes.eraser * scale;
      cursor.style.display = 'block';
      cursor.style.width = cursor.style.height = d + 'px';
      cursor.style.left = (e.clientX - sr.left + scroller.scrollLeft - d / 2) + 'px';
      cursor.style.top = (e.clientY - sr.top + scroller.scrollTop - d / 2) + 'px';
      void r;
    }

    function capture(id) { try { canvas.setPointerCapture(id); } catch (x) {} }
    var gesture = null;
    function moveGesture(p) {
      var g = gesture;
      if (g.kind === 'lasso') {
        g.pts.push(p);
        redraw();
        var k = scale * dpr;
        ctx.save();
        ctx.setLineDash([5 * dpr, 4 * dpr]);
        ctx.strokeStyle = '#1a73e8';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        g.pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0] * k, q[1] * k); else ctx.moveTo(q[0] * k, q[1] * k); });
        ctx.stroke();
        ctx.restore();
        return;
      }
      var dx = p[0] - g.start[0], dy = p[1] - g.start[1], b = g.box;
      var f = g.kind === 'scale' ? Math.max(0.1, Math.max((b.x1 - b.x0 + dx) / (b.x1 - b.x0), (b.y1 - b.y0 + dy) / (b.y1 - b.y0))) : 1;
      sel.list.forEach(function (x, i) {
        var o = g.base[i];
        x.pts = o.pts.map(function (q) {
          return g.kind === 'move' ? [q[0] + dx, q[1] + dy, q[2]] : [b.x0 + (q[0] - b.x0) * f, b.y0 + (q[1] - b.y0) * f, q[2]];
        });
        if (g.kind === 'scale') x.size = Math.max(0.5, o.size * f);
      });
      sel.box = g.kind === 'move' ? { x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy } : { x0: b.x0, y0: b.y0, x1: b.x0 + (b.x1 - b.x0) * f, y1: b.y0 + (b.y1 - b.y0) * f };
      redraw();
      placeSelBar();
    }
    var cur = null, curTool = null, curMode = null, pointerId = null, panId = null, panY = 0, still = null, lastAt = null;
    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'pen' && !penSeen) { penSeen = true; paintBar(); }
      // Once a pen is used, fingers (and the palm) scroll the page instead of drawing.
      if (e.pointerType === 'touch' && !(fingerDraws && !penSeen)) {
        if (panId == null) { panId = e.pointerId; panY = e.clientY; capture(e.pointerId); }
        return;
      }
      if (pointerId != null) return;
      e.preventDefault();
      pointerId = e.pointerId;
      capture(e.pointerId);
      // S Pen side button (barrel, buttons & 2) or the eraser end (buttons & 32) erases.
      var side = (e.buttons & 2) || (e.buttons & 32) || e.button === 5;
      curTool = side ? 'eraser' : tool;
      curMode = side ? 'part' : eraseMode;
      var p = point(e);
      // A selection: drag inside it to move, the round handle to resize; elsewhere lets it go.
      if (sel && !side) {
        var b = sel.box;
        if (Math.hypot(p[0] - b.x1, p[1] - b.y1) < 16 / scale) { step(); own(); gesture = { kind: 'scale', start: p, box: b, base: sel.list.map(clone) }; return; }
        if (p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1) { step(); own(); gesture = { kind: 'move', start: p, box: b, base: sel.list.map(clone) }; return; }
        clearSel();
      }
      if (curTool === 'lasso') { gesture = { kind: 'lasso', pts: [p] }; return; }
      if (curTool === 'stamp') {
        pointerId = null;
        if (!stamp) { stampChooser(); return; }
        step();
        data.strokes.push({ tool: 'stamp', text: stamp, color: color, size: sizes.stamp, pts: [[p[0], p[1], 0.5]] });
        redraw();
        paintBar();
        return;
      }
      undo.push(data.strokes.slice());
      if (undo.length > 200) undo.shift();
      redo = [];
      if (curTool === 'eraser') { showCursor(e, true); eraseAt(p, curMode); return; }
      cur = { tool: curTool, color: curTool === 'marker' ? hl : color, size: sizes[curTool], pts: [p] };
      if (curTool !== 'marker' && alpha < 1) cur.a = alpha;
      data.strokes.push(cur);
      drawStroke(ctx, cur, scale * dpr, false);
      lastAt = p;
    });
    canvas.addEventListener('pointermove', function (e) {
      if (e.pointerId === panId) { scroller.scrollTop -= e.clientY - panY; panY = e.clientY; return; }
      // The S Pen hovering with the eraser: show where it will erase.
      if (pointerId == null) { showCursor(e, tool === 'eraser' && e.pointerType !== 'touch'); return; }
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      if (gesture) { moveGesture(point(e)); return; }
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (!evs.length) evs = [e];
      if (curTool === 'eraser') showCursor(e, true);
      for (var i = 0; i < evs.length; i++) {
        var p = point(evs[i]);
        if (curTool === 'eraser') { eraseAt(p, curMode); continue; }
        if (cur.shaped) continue;
        if (cur.straight) { cur.pts[1] = p; continue; }
        var last = cur.pts[cur.pts.length - 1];
        if (Math.abs(last[0] - p[0]) + Math.abs(last[1] - p[1]) < 0.8) continue;
        cur.pts.push(p);
        var n = cur.pts.length;
        drawStroke(ctx, { tool: cur.tool, color: cur.color, size: cur.size, a: cur.a, pts: cur.pts.slice(Math.max(0, n - 3)) }, scale * dpr, false);
      }
      if (cur && cur.straight) redraw();
      // Holding still for a moment straightens the line (then it follows the pen as a ruler).
      if (cur && !cur.straight) {
        var q = cur.pts[cur.pts.length - 1];
        if (Math.hypot(q[0] - lastAt[0], q[1] - lastAt[1]) > 4) {
          lastAt = q;
          clearTimeout(still);
          still = setTimeout(function () {
            if (!cur || cur.straight || cur.shaped || cur.pts.length < 6) return;
            var sh = cur.pts.length > 12 ? shape(cur.pts) : null;
            if (sh) { cur.pts = sh; cur.shaped = true; redraw(); return; }
            cur.pts = [cur.pts[0], cur.pts[cur.pts.length - 1]];
            cur.straight = true;
            redraw();
          }, 550);
        }
      }
      // Writing near the bottom: the page grows.
      if (cur && cur.pts[cur.pts.length - 1][1] > data.h - 250) {
        data.h += 700;
        var keep = scroller.scrollTop;
        resize();
        scroller.scrollTop = keep;
      }
    });
    canvas.addEventListener('pointerleave', function (e) { if (pointerId == null && e.pointerType !== 'touch') showCursor(e, false); });
    function end(e) {
      if (e.pointerId === panId) { panId = null; return; }
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      clearTimeout(still);
      if (gesture) {
        var g = gesture;
        gesture = null;
        if (g.kind === 'lasso') lassoEnd(g.pts);
        else { sel.box = boxOf(sel.list); redraw(); placeSelBar(); paintBar(); }
        return;
      }
      if (cur) { delete cur.straight; delete cur.shaped; redraw(); }
      if (curTool === 'eraser' && e.pointerType === 'touch') showCursor(e, false);
      // An erase that touched nothing is not a step to undo.
      var before = undo[undo.length - 1];
      if (!cur && before && before.length === data.strokes.length && before.every(function (s, i) { return s === data.strokes[i]; })) undo.pop();
      cur = null;
      paintBar();
    }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function bounds() {
      var maxY = 0;
      data.strokes.forEach(function (s) { s.pts.forEach(function (p) { maxY = Math.max(maxY, p[1] + s.size); }); });
      return maxY;
    }

    function exportPng() {
      var h = Math.min(data.h, Math.max(200, Math.ceil(bounds() + 40)));
      var k = 1.2; // 1200 px wide
      var c = document.createElement('canvas');
      c.width = Math.round(W * k);
      c.height = Math.round(h * k);
      var x = c.getContext('2d');
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, c.width, c.height);
      drawAll(x, data.strokes, k);
      return c.toDataURL('image/png');
    }

    function finish(save) {
      window.removeEventListener('resize', resize);
      root.Ink.current = null;
      if (save && data.strokes.length) {
        var copy = { v: 1, w: W, h: Math.max(700, Math.ceil(bounds() + 200)), paper: data.paper, strokes: data.strokes };
        opts.onDone(exportPng(), JSON.stringify(copy));
      } else if (save && opts.onEmpty) opts.onEmpty();
      else if (opts.onCancel) opts.onCancel();
      wrap.remove();
    }

    window.addEventListener('resize', resize);
    scroller.addEventListener('scroll', placeSelBar);
    paintBar();
    resize();
    root.Ink.current = { close: function () { finish(true); } };
  }

  root.Ink = { open: open, current: null };
})(window);
