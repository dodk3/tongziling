/* ============================================================
   Fluid Cloud 标准版 V13.0 · 2027 新年大更新（仅 data-skin="std"）
   - 切歌过渡视觉 + 设置面板（后端播放器淡入淡出在 app-core.js）
   - 烟花播放器（Canvas 2D，四类烟花，跟歌节奏/点屏燃放）
   - 2027 新年季 5 个活动（许愿烟花 / 年度报告 / 新年第一首票根 / 集五音 / 共创歌单）
   - Bug 补丁辅助：主题切换锁、角标与入口、空队列状态
   ============================================================ */
(function () {
  'use strict';
  var App = window.App;
  var html = document.documentElement;
  if (!App) return;
  function isStd() { return html.getAttribute('data-skin') === 'std'; }
  if (!isStd()) return;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function timeLabel(ts) {
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function loadJSON(k, def) {
    try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (e) { return def; }
  }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var toastTimer = 0;
  function toast(msg) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2300);
  }
  function reduceMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function coverHTML(cover, fallback) {
    return cover ? '<img src="' + esc(cover) + '" alt="">' : (fallback || '♪');
  }

  /* ================= 主题切换锁（B10） ================= */
  var themeLockTimer = 0;
  function bindThemeLock() {
    App.on('theme', function () {
      html.classList.add('fc-theme-lock');
      clearTimeout(themeLockTimer);
      themeLockTimer = setTimeout(function () { html.classList.remove('fc-theme-lock'); }, 380);
    });
  }

  /* ================= 切歌过渡设置 ================= */
  var XF_OPTIONS = [
    { k: 'melt', ico: '≈', name: '流体溶解', desc: '淡出 180ms + 交接 20ms + 淡入 220ms，共 420ms（默认）' },
    { k: 'flip', ico: '◐', name: '唱片翻面', desc: '封面 3D 翻面 + 文本轻滑，淡出 240ms + 淡入 350ms，共 620ms' },
    { k: 'cut',  ico: '›', name: '轻切', desc: '短促干净，淡出 70ms + 淡入 150ms，共 240ms' },
    { k: 'off',  ico: '○', name: '关闭过渡动画', desc: '换源即切，适合极低性能设备或省电' }
  ];
  var xfTimer = 0;
  function buildXfSheet() {
    if ($('#fcXfSheet')) return;
    var app = $('#app'); if (!app) return;
    var el = document.createElement('div');
    el.className = 'fc-xf-sheet'; el.id = 'fcXfSheet';
    el.innerHTML =
      '<div class="fc-xf-panel" role="dialog" aria-modal="true" aria-label="切歌过渡动画">' +
        '<div class="fc-xf-grab"></div>' +
        '<div class="fc-xf-head"><b>切歌过渡动画</b><span>后端播放器 · 音量与画面同帧交接</span></div>' +
        XF_OPTIONS.map(function (o) {
          return '<button type="button" class="fc-xf-opt" data-xf="' + o.k + '">' +
            '<span class="fc-xf-ico">' + o.ico + '</span>' +
            '<span class="fc-xf-txt"><b>' + o.name + '</b><small>' + o.desc + '</small></span>' +
            '<span class="fc-xf-check">✓</span></button>';
        }).join('') +
      '</div>';
    app.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el) { el.classList.remove('on'); return; }
      var opt = e.target.closest('[data-xf]'); if (!opt) return;
      var k = opt.dataset.xf;
      App.setTransition(k);
      syncXfSheet();
      el.classList.remove('on');
      toast('切歌过渡：' + (XF_OPTIONS.filter(function (x) { return x.k === k; })[0] || {}).name);
    });
  }
  function syncXfSheet() {
    var cur = App.transition ? App.transition() : 'melt';
    $$('#fcXfSheet .fc-xf-opt').forEach(function (b) { b.classList.toggle('on', b.dataset.xf === cur); });
  }
  function openXfSheet() {
    buildXfSheet();
    var el = $('#fcXfSheet'); if (!el) return;
    syncXfSheet();
    el.classList.add('on');
  }
  function bindTransition() {
    var pl = $('#player'); if (!pl) return;
    App.on('song', function () {
      var style = App.transition ? App.transition() : 'melt';
      var cls = 'fc-xf-' + style;
      pl.classList.remove('fc-xf-melt', 'fc-xf-flip', 'fc-xf-cut');
      if (style === 'off' || reduceMotion()) return;
      /* 下一帧添加，确保 app-ui 已经完成标题/封面替换，动画作用在新内容上 */
      requestAnimationFrame(function () {
        pl.classList.add(cls);
      });
      clearTimeout(xfTimer);
      xfTimer = setTimeout(function () { pl.classList.remove(cls); }, style === 'flip' ? 720 : 500);
    });
  }

  /* ================= 烟花播放器（全屏真实烟花） ================= */
  var FW = {
    open: false, wrap: null, canvas: null, ctx: null,
    bg: null, bgCtx: null, fg: null, fgCtx: null, trail: null, tctx: null,
    w: 0, h: 0, dpr: 1, horizon: 0,
    parts: [], rockets: [], sparks: [], smokes: [], flashes: [], stars: [], meteors: [], rings: [],
    liveWindows: [], beacons: [], traffic: [],
    sprites: {}, smokeSprites: {},
    raf: 0, lastFrame: 0, lastAuto: 0, lastUI: 0, count: 0,
    auto: true, type: 'all', low: false, startedAt: 0, seed: 2027, nextTextAt: 0
  };
  var FW_TYPES = ['peony', 'gold', 'heart', 'ring'];
  var FW_COLORS = ['#ffd166', '#ffb020', '#ff4d6d', '#ff7aa2', '#a78bfa', '#7b61ff', '#4cc9f0', '#ffffff', '#ff8a5c'];
  var FW_RGB = {
    '#ffd166': '255,209,102', '#ffb020': '255,176,32', '#fff0c2': '255,240,194', '#ffc46b': '255,196,107',
    '#ff4d6d': '255,77,109', '#ff7aa2': '255,122,162', '#a78bfa': '167,139,250', '#7b61ff': '123,97,255',
    '#4cc9f0': '76,201,240', '#ffffff': '255,255,255', '#ff8a5c': '255,138,92'
  };
  function fwRgb(c) {
    if (!c) return '255,255,255';
    if (FW_RGB[c]) return FW_RGB[c];
    var m = /^#?([0-9a-f]{6})$/i.exec(c);
    if (m) {
      var n = parseInt(m[1], 16);
      return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
    }
    return '255,255,255';
  }
  function pickArr(a) { return a[Math.floor(Math.random() * a.length)]; }
  function fwClamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function fwMax() {
    if (FW.low) return 360;
    if (FW.w && FW.w < 720) return 720;
    return 1480;
  }
  function fwRand() {
    FW.seed = (FW.seed * 1664525 + 1013904223) >>> 0;
    return FW.seed / 4294967296;
  }
  function glowSprite(rgb) {
    var k = 'g' + rgb;
    if (FW.sprites[k]) return FW.sprites[k];
    var sp = document.createElement('canvas'); sp.width = sp.height = 64;
    var g = sp.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,.98)');
    gr.addColorStop(0.14, 'rgba(' + rgb + ',.96)');
    gr.addColorStop(0.38, 'rgba(' + rgb + ',.42)');
    gr.addColorStop(0.72, 'rgba(' + rgb + ',.10)');
    gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    FW.sprites[k] = sp;
    return sp;
  }
  function drawGlow(c, x, y, r, rgb, alpha) {
    if (r <= 0.2 || alpha <= 0.01) return;
    var sp = glowSprite(rgb);
    c.globalAlpha = alpha;
    c.drawImage(sp, x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  }
  function smokeSprite(rgb) {
    var k = 's' + rgb;
    if (FW.smokeSprites[k]) return FW.smokeSprites[k];
    var sp = document.createElement('canvas'); sp.width = sp.height = 128;
    var g = sp.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(' + rgb + ',.55)');
    gr.addColorStop(0.38, 'rgba(' + rgb + ',.24)');
    gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    FW.smokeSprites[k] = sp;
    return sp;
  }
  function buildFireworks() {
    if (FW.wrap) return;
    FW.low = (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
      window.innerWidth < 340;
    var el = document.createElement('div');
    el.className = 'fc-fw'; el.id = 'fcFw';
    el.innerHTML =
      '<canvas id="fcFwCanvas"></canvas>' +
      '<div class="fc-fw-vig"></div>' +
      '<div class="fc-fw-ui">' +
        '<div class="fc-fw-top">' +
          '<div class="fc-fw-brand"><span class="mark">✦</span><div><b>烟花现场</b><small>FLUID FIREWORKS · 2027</small></div></div>' +
          '<div class="fc-fw-badge" id="fcFwCount">已燃放 0</div>' +
          '<button type="button" class="fc-fw-icon on" id="fcFwAuto" aria-pressed="true">自动</button>' +
          '<button type="button" class="fc-fw-icon" id="fcFwFull" aria-pressed="false">全屏</button>' +
          '<button type="button" class="fc-fw-icon" id="fcFwClose" aria-label="收起烟花播放器">收起</button>' +
        '</div>' +
        '<div class="fc-fw-bottom">' +
          '<div class="fc-fw-lyric ph" id="fcFwLyric">点屏幕任意位置，放一束烟花</div>' +
          '<div class="fc-fw-song">' +
            '<div class="fc-fw-cover" id="fcFwCover">♪</div>' +
            '<div class="fc-fw-meta"><b id="fcFwTitle">未播放</b><small id="fcFwArtist">选一首歌开始</small></div>' +
            '<button type="button" class="fc-fw-play" id="fcFwPlay" aria-label="播放或暂停">▶</button>' +
          '</div>' +
          '<div class="fc-fw-prog"><i id="fcFwProg"></i></div>' +
          '<div class="fc-fw-types" id="fcFwTypes">' +
            '<button type="button" data-ty="all" class="on">全部</button>' +
            '<button type="button" data-ty="peony">牡丹</button>' +
            '<button type="button" data-ty="gold">金柳</button>' +
            '<button type="button" data-ty="heart">爱心</button>' +
            '<button type="button" data-ty="ring">星环</button>' +
            '<button type="button" class="fc-fw-textbtn" data-text="2027">2027</button>' +
          '</div>' +
          '<div class="fc-fw-tip">轻点夜空燃放 · 点 2027 观看数字烟花 · 退出恢复播放</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    FW.wrap = el;
    FW.canvas = $('#fcFwCanvas', el);
    FW.ctx = FW.canvas.getContext('2d');
    FW.bg = document.createElement('canvas');
    FW.bgCtx = FW.bg.getContext('2d');
    FW.fg = document.createElement('canvas');
    FW.fgCtx = FW.fg.getContext('2d');
    FW.trail = document.createElement('canvas');
    FW.tctx = FW.trail.getContext('2d');
    FW.fullBtn = $('#fcFwFull', el);
    $('#fcFwClose', el).addEventListener('click', closeFw);
    $('#fcFwPlay', el).addEventListener('click', function () {
      App.toggle();
      setTimeout(updateFwUI, 80);
    });
    $('#fcFwFull', el).addEventListener('click', function (e) {
      e.stopPropagation();
      toggleFwFullscreen();
    });
    $('#fcFwAuto', el).addEventListener('click', function () {
      FW.auto = !FW.auto;
      this.classList.toggle('on', FW.auto);
      this.classList.toggle('off', !FW.auto);
      this.setAttribute('aria-pressed', FW.auto ? 'true' : 'false');
      this.textContent = FW.auto ? '自动' : '手动';
      toast(FW.auto ? '烟花自动燃放已开启' : '烟花自动燃放已关闭，点夜空手动燃放');
    });
    $('#fcFwTypes', el).addEventListener('click', function (e) {
      var tb = e.target.closest('[data-text]');
      if (tb) { launchText2027(); return; }
      var b = e.target.closest('[data-ty]'); if (!b) return;
      FW.type = b.dataset.ty;
      $$('#fcFwTypes button', el).forEach(function (x) { x.classList.toggle('on', x === b); });
      if (FW.open && FW.w > 0) {
        var px = FW.w * (0.4 + Math.random() * 0.2);
        var py = FW.horizon * (0.3 + Math.random() * 0.14);
        launchAt(px, py, FW.type === 'all' ? null : FW.type);
      }
    });
    FW.canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      launchAt(e.clientX, e.clientY);
    });
    window.addEventListener('resize', function () { if (FW.open) resizeFw(); });
    document.addEventListener('fullscreenchange', fwFullscreenChange);
    document.addEventListener('webkitfullscreenchange', fwFullscreenChange);
    document.addEventListener('visibilitychange', function () {
      if (!FW.open) return;
      if (document.hidden) stopFwLoop(); else { FW.lastFrame = performance.now(); startFwLoop(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && FW.open && document.fullscreenElement !== FW.wrap) closeFw();
    });
  }
  function fwFullscreenChange() {
    if (!FW.wrap) return;
    var on = document.fullscreenElement === FW.wrap || document.webkitFullscreenElement === FW.wrap;
    if (FW.fullBtn) {
      FW.fullBtn.textContent = on ? '退出全屏' : '全屏';
      FW.fullBtn.classList.toggle('on', on);
      FW.fullBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (FW.open) setTimeout(resizeFw, 120);
  }
  function toggleFwFullscreen() {
    if (!FW.wrap) return;
    var doc = document, el = FW.wrap;
    var isFull = doc.fullscreenElement === el || doc.webkitFullscreenElement === el;
    if (isFull) {
      (doc.exitFullscreen || doc.webkitExitFullscreen || function () {}).call(doc);
      return;
    }
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { toast('当前浏览器不支持原生全屏，已全屏铺满页面'); return; }
    try {
      var ret = req.call(el, { navigationUI: 'hide' });
      if (ret && ret.catch) ret.catch(function () { toast('已全屏铺满页面'); });
    } catch (e) { toast('已全屏铺满页面'); }
  }
  function ensureNativeFullscreen() {
    var el = FW.wrap;
    if (!el || document.fullscreenElement === el || document.webkitFullscreenElement === el) return;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      var ret = req.call(el, { navigationUI: 'hide' });
      if (ret && ret.catch) ret.catch(function () {});
    } catch (e) {}
  }
  function resizeFw() {
    if (!FW.canvas) return;
    FW.w = window.innerWidth; FW.h = window.innerHeight;
    FW.dpr = Math.min(window.devicePixelRatio || 1, FW.low ? 1.2 : 2);
    var pw = Math.floor(FW.w * FW.dpr), ph = Math.floor(FW.h * FW.dpr);
    [FW.canvas, FW.bg, FW.fg, FW.trail].forEach(function (c) {
      if (!c) return;
      c.width = pw; c.height = ph;
    });
    FW.ctx.setTransform(FW.dpr, 0, 0, FW.dpr, 0, 0);
    FW.bgCtx.setTransform(FW.dpr, 0, 0, FW.dpr, 0, 0);
    FW.fgCtx.setTransform(FW.dpr, 0, 0, FW.dpr, 0, 0);
    FW.tctx.setTransform(FW.dpr, 0, 0, FW.dpr, 0, 0);
    FW.tctx.clearRect(0, 0, FW.w, FW.h);
    FW.seed = 2027;
    buildBackdrops();
    FW.parts = []; FW.rockets = []; FW.sparks = []; FW.smokes = []; FW.flashes = []; FW.meteors = []; FW.rings = [];
  }
  function buildBackdrops() {
    var w = FW.w, h = FW.h, b = FW.bgCtx, f = FW.fgCtx;
    var horizon = Math.round(h * (w > h * 1.25 ? 0.76 : 0.77));
    FW.horizon = horizon;
    FW.liveWindows = [];
    FW.beacons = [];
    FW.traffic = [];
    b.clearRect(0, 0, w, h);
    f.clearRect(0, 0, w, h);
    /* 夜空纵深渐变 */
    var sky = b.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#02040c');
    sky.addColorStop(0.22, '#050a1c');
    sky.addColorStop(0.5, '#0a1028');
    sky.addColorStop(0.78, '#12142b');
    sky.addColorStop(0.93, '#261a2c');
    sky.addColorStop(1, '#3b2426');
    b.fillStyle = sky;
    b.fillRect(0, 0, w, horizon + 2);
    /* 银河光带 */
    var band = b.createLinearGradient(0, horizon * 0.05, w, horizon * 0.7);
    band.addColorStop(0, 'rgba(70,86,160,0)');
    band.addColorStop(0.42, 'rgba(88,104,184,.10)');
    band.addColorStop(0.58, 'rgba(130,108,190,.08)');
    band.addColorStop(1, 'rgba(60,70,140,0)');
    b.save();
    b.translate(w * 0.5, horizon * 0.36);
    b.rotate(-0.38);
    b.fillStyle = band;
    b.fillRect(-w, -horizon * 0.13, w * 2, horizon * 0.26);
    b.restore();
    /* 星星 */
    var rnd = fwRand;
    var starN = FW.low ? 100 : 195;
    for (var i = 0; i < starN; i++) {
      var sx = rnd() * w, sy = rnd() * horizon * 0.93;
      var mag = Math.pow(rnd(), 5.2);
      var sr = 0.28 + mag * 1.0;
      var sa = 0.16 + mag * 0.62;
      var col = rnd() < 0.25 ? '215,228,255' : (rnd() < 0.4 ? '255,242,218' : '235,238,255');
      b.fillStyle = 'rgba(' + col + ',' + sa.toFixed(3) + ')';
      b.beginPath(); b.arc(sx, sy, sr, 0, 6.2832); b.fill();
      if (mag > 0.72) {
        var gr = b.createRadialGradient(sx, sy, 0, sx, sy, sr * 3.2);
        gr.addColorStop(0, 'rgba(' + col + ',' + (sa * 0.30).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(' + col + ',0)');
        b.fillStyle = gr;
        b.beginPath(); b.arc(sx, sy, sr * 3.2, 0, 6.2832); b.fill();
      }
    }
    /* 月晕与月面 */
    var mx = w * (w > 560 ? 0.82 : 0.78);
    var my = h * (w > 560 ? 0.14 : 0.12);
    var mr = Math.max(15, Math.min(w, h) * 0.052);
    var mg = b.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 5.4);
    mg.addColorStop(0, 'rgba(210,220,255,.20)');
    mg.addColorStop(0.35, 'rgba(180,195,255,.08)');
    mg.addColorStop(1, 'rgba(150,170,255,0)');
    b.fillStyle = mg;
    b.beginPath(); b.arc(mx, my, mr * 5.4, 0, 6.2832); b.fill();
    var moon = b.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.1, mx, my, mr);
    moon.addColorStop(0, '#fffaf0');
    moon.addColorStop(0.62, '#f4ecd8');
    moon.addColorStop(1, '#cfc4ad');
    b.fillStyle = moon;
    b.beginPath(); b.arc(mx, my, mr, 0, 6.2832); b.fill();
    b.fillStyle = 'rgba(176,164,143,.09)';
    b.beginPath(); b.ellipse(mx - mr * 0.28, my - mr * 0.18, mr * 0.25, mr * 0.18, -0.4, 0, 6.2832); b.fill();
    b.beginPath(); b.ellipse(mx + mr * 0.22, my + mr * 0.25, mr * 0.3, mr * 0.2, 0.5, 0, 6.2832); b.fill();
    b.beginPath(); b.ellipse(mx - mr * 0.05, my + mr * 0.38, mr * 0.16, mr * 0.11, 0.2, 0, 6.2832); b.fill();
    b.beginPath(); b.ellipse(mx + mr * 0.42, my - mr * 0.3, mr * 0.14, mr * 0.1, 0.3, 0, 6.2832); b.fill();
    b.beginPath(); b.arc(mx - mr * 0.48, my + mr * 0.2, mr * 0.08, 0, 6.2832); b.fill();
    /* 薄云 */
    var cloudN = FW.low ? 5 : 10;
    for (var c = 0; c < cloudN; c++) {
      var cx = rnd() * w, cy = horizon * (0.42 + rnd() * 0.55);
      var cw = w * (0.18 + rnd() * 0.28), chh = 16 + rnd() * 28;
      var cg = b.createRadialGradient(cx, cy, 0, cx, cy, cw);
      cg.addColorStop(0, 'rgba(58,68,112,.075)');
      cg.addColorStop(0.55, 'rgba(52,62,104,.035)');
      cg.addColorStop(1, 'rgba(48,58,98,0)');
      b.save(); b.translate(cx, cy); b.scale(1, chh / cw); b.translate(-cx, -cy);
      b.fillStyle = cg; b.beginPath(); b.arc(cx, cy, cw, 0, 6.2832); b.fill();
      b.restore();
    }
    /* 海面 */
    var sea = b.createLinearGradient(0, horizon, 0, h);
    sea.addColorStop(0, '#1d1828');
    sea.addColorStop(0.16, '#0d1122');
    sea.addColorStop(0.55, '#060812');
    sea.addColorStop(1, '#010206');
    b.fillStyle = sea;
    b.fillRect(0, horizon, w, h - horizon);
    /* 地平线城市辉光 */
    var hg = b.createLinearGradient(0, horizon - 26, 0, horizon + 30);
    hg.addColorStop(0, 'rgba(255,150,96,0)');
    hg.addColorStop(0.52, 'rgba(255,150,96,.12)');
    hg.addColorStop(1, 'rgba(255,120,80,0)');
    b.fillStyle = hg;
    b.fillRect(0, horizon - 26, w, 56);
    /* 海面波纹与月光倒影 */
    var seaH = h - horizon;
    var refl = b.createLinearGradient(0, horizon, 0, h);
    refl.addColorStop(0, 'rgba(255,156,104,.16)');
    refl.addColorStop(0.28, 'rgba(255,140,90,.05)');
    refl.addColorStop(1, 'rgba(255,140,90,0)');
    b.fillStyle = refl;
    b.fillRect(0, horizon, w, seaH);
    var mr2 = b.createLinearGradient(mx - mr, 0, mx + mr, 0);
    mr2.addColorStop(0, 'rgba(235,230,210,0)');
    mr2.addColorStop(0.5, 'rgba(235,230,210,.13)');
    mr2.addColorStop(1, 'rgba(235,230,210,0)');
    b.fillStyle = mr2;
    b.fillRect(mx - mr * 1.6, horizon, mr * 3.2, seaH * 0.72);
    var ripN = FW.low ? 26 : 52;
    for (var r = 0; r < ripN; r++) {
      var ry = horizon + 3 + Math.pow(rnd(), 1.35) * (seaH - 5);
      var rx = rnd() * w, rl = 10 + rnd() * (30 + (ry - horizon) * 0.4);
      var ra = 0.035 + rnd() * 0.075;
      b.strokeStyle = 'rgba(155,172,220,' + ra.toFixed(3) + ')';
      b.lineWidth = 0.7;
      b.beginPath();
      b.moveTo(rx - rl / 2, ry);
      b.quadraticCurveTo(rx, ry + (rnd() - 0.5) * 2.2, rx + rl / 2, ry);
      b.stroke();
    }
    /* 前景城市剪影（覆盖在烟花轨迹之上，让烟花像从城市后面升起） */
    b.setLineDash && b.setLineDash([]);
    drawSkyline(f, w, horizon, rnd);
  }
  function drawSkyline(f, w, horizon, rnd) {
    /* 远景楼群 */
    var x = -8, fill = '#0a0b19';
    f.fillStyle = fill;
    while (x < w + 8) {
      var bw = 14 + rnd() * 24;
      var bh = 12 + rnd() * 44;
      f.fillRect(x, horizon - bh, bw, bh + 1);
      if (rnd() < 0.22) f.fillRect(x + bw * 0.45, horizon - bh - 7 - rnd() * 8, 1.4, 12);
      x += bw + 1 + rnd() * 7;
    }
    /* 近景楼群 + 亮窗 */
    x = -12;
    while (x < w + 12) {
      var nbw = 20 + rnd() * 34;
      var nbh = 24 + Math.pow(rnd(), 1.35) * 76;
      if (rnd() < 0.09) nbh += 26;
      var top = horizon - nbh;
      f.fillStyle = '#03040b';
      f.fillRect(x, top, nbw, nbh + 1);
      /* 屋顶结构 */
      if (rnd() < 0.34) f.fillRect(x + nbw * 0.2, top - 3.5, nbw * 0.6, 3.5);
      if (rnd() < 0.25) {
        var beaconY = top - 12 - rnd() * 8;
        f.fillRect(x + nbw * 0.48, top - 11 - rnd() * 9, 1.4, 14);
        f.fillStyle = 'rgba(255,80,96,.75)';
        f.beginPath(); f.arc(x + nbw * 0.48 + 0.7, beaconY, 1.1, 0, 6.2832); f.fill();
        FW.beacons.push({ x: x + nbw * 0.48 + 0.7, y: beaconY, phase: rnd() * 6.2832 });
      }
      var cols = Math.max(2, Math.floor(nbw / 7.5));
      var rows = Math.max(2, Math.floor(nbh / 9));
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          if (rnd() > 0.34) continue;
          var wx = x + 4 + c * ((nbw - 8) / cols);
          var wy = top + 6 + r * 8.5;
          if (wy > horizon - 3) continue;
          var warm = rnd() < 0.74;
          var winA = warm ? (0.3 + rnd() * 0.52) : (0.22 + rnd() * 0.4);
          f.fillStyle = warm
            ? 'rgba(255,205,142,' + winA.toFixed(3) + ')'
            : 'rgba(155,205,255,' + winA.toFixed(3) + ')';
          f.fillRect(wx, wy, 2.1, 2.7);
          if (rnd() < (FW.low ? 0.08 : 0.15)) {
            FW.liveWindows.push({
              x: wx, y: wy, w: 2.1, h: 2.7,
              rgb: warm ? '255,214,158' : '176,214,255',
              a: 0.35 + rnd() * 0.45,
              phase: rnd() * 6.2832,
              speed: 0.00045 + rnd() * 0.0011
            });
          }
        }
      }
      x += nbw + 1 + rnd() * 7;
    }
    /* 左侧东方塔影（灯塔式宝塔，增加海边城市辨识度） */
    var px = w * 0.18, base = horizon + 1, tiers = 5, tw = Math.min(34, w * 0.085);
    f.fillStyle = '#02030a';
    for (var t = 0; t < tiers; t++) {
      var ty = base - (t + 1) * 11;
      var ww = tw * (1 - t * 0.13);
      f.fillRect(px - ww * 0.3, ty, ww * 0.6, 12);
      /* 飞檐 */
      f.beginPath();
      f.moveTo(px - ww * 0.62, ty + 1);
      f.quadraticCurveTo(px - ww * 0.5, ty - 2, px - ww * 0.34, ty - 2);
      f.lineTo(px + ww * 0.34, ty - 2);
      f.quadraticCurveTo(px + ww * 0.5, ty - 2, px + ww * 0.62, ty + 1);
      f.quadraticCurveTo(px + ww * 0.42, ty + 3.2, px + ww * 0.32, ty + 3);
      f.lineTo(px - ww * 0.32, ty + 3);
      f.quadraticCurveTo(px - ww * 0.42, ty + 3.2, px - ww * 0.62, ty + 1);
      f.closePath(); f.fill();
      /* 塔窗暖光 */
      f.fillStyle = 'rgba(255,196,120,.7)';
      f.fillRect(px - 1.4, ty + 4, 2.8, 4.2);
      f.fillStyle = '#02030a';
    }
    f.fillRect(px - 1, base - tiers * 11 - 22, 2, 23);
    /* 右侧信号塔 */
    var tx = w * 0.82, tb = horizon + 1;
    f.fillStyle = '#02030a';
    f.beginPath();
    f.moveTo(tx - 7, tb); f.lineTo(tx - 1.5, tb - 94); f.lineTo(tx + 1.5, tb - 94); f.lineTo(tx + 7, tb);
    f.closePath(); f.fill();
    f.beginPath(); f.arc(tx, tb - 62, 7, 0, 6.2832); f.fill();
    f.fillRect(tx - 0.9, tb - 124, 1.8, 32);
    f.fillStyle = 'rgba(255,80,96,.8)';
    f.beginPath(); f.arc(tx, tb - 124, 1.7, 0, 6.2832); f.fill();
    f.fillStyle = 'rgba(255,209,102,.6)';
    f.fillRect(tx - 2.4, tb - 66, 4.8, 1.4);

    /* 岸线车流：用时间驱动循环，不改动建筑剪影主画布。 */
    f.fillStyle = 'rgba(255,170,110,.10)';
    f.fillRect(0, horizon - 1, w, 1);
    var carN = FW.low ? 4 : 9;
    FW.traffic = [];
    for (var ci = 0; ci < carN; ci++) {
      var dir = rnd() < 0.5 ? -1 : 1;
      FW.traffic.push({
        offset: rnd() * (w + 180),
        speed: 0.018 + rnd() * 0.035,
        dir: dir,
        len: 10 + rnd() * 22,
        y: horizon - 1.4 - rnd() * 1.2,
        rgb: dir > 0 ? '255,232,190' : '255,82,96'
      });
    }
  }
  function drawCityLife(ctx, now, w, horizon) {
    if (!FW.liveWindows.length && !FW.beacons.length && !FW.traffic.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (var i = 0; i < FW.liveWindows.length; i++) {
      var win = FW.liveWindows[i];
      var pulse = 0.5 + 0.5 * Math.sin(now * win.speed + win.phase);
      var alpha = win.a * (0.34 + 0.66 * pulse);
      if (alpha < 0.03) continue;
      ctx.fillStyle = 'rgba(' + win.rgb + ',' + alpha.toFixed(3) + ')';
      ctx.fillRect(win.x, win.y, win.w, win.h);
    }

    for (var b = 0; b < FW.beacons.length; b++) {
      var beacon = FW.beacons[b];
      var blink = Math.pow(Math.max(0, Math.sin(now * 0.0022 + beacon.phase)), 4);
      if (blink > 0.02) drawGlow(ctx, beacon.x, beacon.y, 4.5 + blink * 4, '255,80,96', 0.18 + blink * 0.55);
    }

    var span = w + 180;
    for (var c = 0; c < FW.traffic.length; c++) {
      var car = FW.traffic[c];
      var raw = (car.offset + now * car.speed * car.dir) % span;
      if (raw < 0) raw += span;
      var x = raw - 90;
      var tailX = x - car.dir * car.len;
      var grad = ctx.createLinearGradient(tailX, car.y, x, car.y);
      grad.addColorStop(0, 'rgba(' + car.rgb + ',0)');
      grad.addColorStop(1, 'rgba(' + car.rgb + ',.42)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(tailX, car.y);
      ctx.lineTo(x, car.y);
      ctx.stroke();
      drawGlow(ctx, x, car.y, 3.2, car.rgb, 0.34);
    }

    ctx.restore();
  }
  function updateFwCount() {
    var c = $('#fcFwCount'); if (c) c.textContent = '已燃放 ' + FW.count;
  }
  function updateFwSong() {
    if (!FW.wrap) return;
    var s = App.current();
    var title = $('#fcFwTitle'), artist = $('#fcFwArtist'), cv = $('#fcFwCover');
    if (title) title.textContent = s ? s.name : '未播放';
    if (artist) artist.textContent = s ? (s.artist || '未知歌手') : '选一首歌开始';
    if (cv) cv.innerHTML = s ? coverHTML(s.cover, '♪') : '♪';
  }
  function updateFwUI() {
    if (!FW.wrap || !FW.open) return;
    updateFwSong();
    var audio = App.audio;
    var playing = !!(audio && !audio.paused && !audio.ended);
    var pb = $('#fcFwPlay'); if (pb) pb.textContent = playing ? '❚❚' : '▶';
    var pr = $('#fcFwProg');
    var d = 0, t = 0;
    try {
      d = (App.S && App.S.trial && App.S.cap) ? App.S.cap : (audio.duration || 0);
      t = audio.currentTime || 0;
      if (App.S && App.S.trial && App.S.cap) t = Math.min(t, App.S.cap);
    } catch (e) {}
    if (pr) pr.style.width = (d && isFinite(d) ? Math.max(0, Math.min(100, t / d * 100)) : 0) + '%';
    var ly = $('#fcFwLyric'); if (!ly) return;
    var line = '';
    try { if (window.LiutiLyric && typeof window.LiutiLyric.currentLine === 'function') line = window.LiutiLyric.currentLine() || ''; } catch (e) {}
    if (line) {
      if (ly.textContent !== line) ly.textContent = line;
      ly.classList.remove('ph');
    } else if (!App.current()) {
      ly.textContent = '点屏幕任意位置，放一束烟花'; ly.classList.add('ph');
    } else {
      ly.textContent = playing ? '♪ 烟花正跟着节奏升起' : '点屏幕任意位置，放一束烟花'; ly.classList.add('ph');
    }
  }
  function openFw() {
    if (FW.open) return;
    buildFireworks();
    FW.open = true;
    FW.wrap.classList.add('on');
    html.classList.add('fc-fw-open');
    FW.startedAt = Date.now(); FW.lastAuto = 0; FW.lastFrame = performance.now();
    FW.parts = []; FW.rockets = []; FW.sparks = []; FW.smokes = []; FW.flashes = []; FW.meteors = []; FW.rings = [];
    FW.count = 0;
    FW.nextTextAt = performance.now() + 5200;
    resizeFw();
    updateFwSong(); updateFwUI(); updateFwCount();
    startFwLoop();
    ensureNativeFullscreen();
    /* 初开时先放四束不同花型，画面不空 */
    if (!reduceMotion()) {
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.3, FW.horizon * 0.34, 'peony'); }, 140);
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.7, FW.horizon * 0.3, 'heart'); }, 500);
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.48, FW.horizon * 0.24, 'ring'); }, 860);
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.22, FW.horizon * 0.42, 'gold'); }, 1220);
    }
  }
  function closeFw() {
    if (!FW.open) return;
    stopFwLoop();
    FW.open = false;
    FW.wrap.classList.remove('on');
    html.classList.remove('fc-fw-open');
    FW.parts = []; FW.rockets = []; FW.sparks = []; FW.smokes = []; FW.flashes = []; FW.meteors = []; FW.rings = [];
    if (document.fullscreenElement === FW.wrap || document.webkitFullscreenElement === FW.wrap) {
      try { (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document); } catch (e) {}
    }
  }
  function startFwLoop() {
    if (FW.raf) return;
    FW.raf = requestAnimationFrame(fwLoop);
  }
  function stopFwLoop() {
    if (FW.raf) { cancelAnimationFrame(FW.raf); FW.raf = 0; }
  }
  function launchAt(x, y, type) {
    if (!FW.open || !FW.w) return;
    var ty = type || (FW.type === 'all' ? pickArr(FW_TYPES) : FW.type);
    var tx = fwClamp(x, FW.w * 0.1, FW.w * 0.9);
    var targetY = fwClamp(y, Math.max(56, FW.h * 0.06), FW.horizon * 0.66);
    var sx = fwClamp(tx + (Math.random() * 34 - 17), 18, FW.w - 18);
    var startY = FW.horizon + 2;
    var dist = Math.max(80, startY - targetY);
    var dur = fwClamp(dist / (FW.low ? 8 : 9.2), 26, 58);
    var col = ty === 'gold' ? '#ffd166' : ty === 'heart' ? '#ff7aa2' : ty === 'ring' ? '#a78bfa' : pickArr(FW_COLORS);
    FW.rockets.push({
      x: sx, y: startY, px: sx, py: startY,
      x0: sx, y0: startY, tx: tx, ty: targetY,
      t: 0, dur: dur, type: ty, color: col,
      wob: (Math.random() * 10 - 5)
    });
    addSmoke(sx, startY - 4, '#ffd166', 24);
  }
  function sampleText2027() {
    var W = 1000, H = 280;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 224px "Arial Black", Impact, "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText('2027', W / 2, H / 2 + 10);
    var data = g.getImageData(0, 0, W, H).data;
    var gap = FW.low ? 8 : 4;
    var pts = [];
    for (var y = 18; y < H - 14; y += gap) {
      for (var x = 18; x < W - 14; x += gap) {
        if (data[(y * W + x) * 4 + 3] > 132) {
          pts.push({ x: x, y: y, d: x / W });
        }
      }
    }
    var limit = FW.low ? 430 : 1180;
    if (pts.length > limit) {
      var stride = pts.length / limit;
      var picked = [];
      for (var i = 0; i < limit; i++) picked.push(pts[Math.floor(i * stride)]);
      pts = picked;
    }
    var scale = Math.min((FW.w * 0.88) / W, (FW.h * 0.235) / H);
    var cx = FW.w / 2;
    var cy = FW.horizon * (FW.w < 620 ? 0.295 : 0.315);
    return pts.map(function (p) {
      return { x: cx + (p.x - W / 2) * scale, y: cy + (p.y - H / 2) * scale, d: p.d };
    });
  }
  function launchText2027() {
    if (!FW.open || !FW.w || reduceMotion()) return;
    var tx = FW.w / 2;
    var ty = FW.horizon * (FW.w < 620 ? 0.295 : 0.315);
    var sx = fwClamp(tx + (Math.random() * 28 - 14), 24, FW.w - 24);
    var startY = FW.horizon + 2;
    var dist = Math.max(100, startY - ty);
    FW.rockets.push({
      x: sx, y: startY, px: sx, py: startY,
      x0: sx, y0: startY, tx: tx, ty: ty,
      t: 0, dur: fwClamp(dist / (FW.low ? 7.4 : 8.4), 30, 64),
      type: 'peony', color: '#ffd166', kind: 'text',
      wob: Math.random() * 8 - 4
    });
    addSmoke(sx, startY - 4, '#ffd166', 28);
  }
  function formText2027(cx, cy) {
    FW.count++;
    updateFwCount();
    var targets = sampleText2027();
    var rgbList = ['255,209,102', '255,122,162', '167,139,250', '76,201,240'];
    var textMinX = targets.length ? Math.min.apply(null, targets.map(function (q) { return q.x; })) : cx;
    var textMaxX = targets.length ? Math.max.apply(null, targets.map(function (q) { return q.x; })) : cx + 1;
    var textSpan = Math.max(1, textMaxX - textMinX);
    var textR = Math.min(FW.w, FW.h) * 0.34;
    FW.flashes.push({ x: cx, y: cy, r: 34, max: textR * 1.25, life: 1, rgb: '255,224,168' });
    addShock(cx, cy, '255,224,168', textR);
    addSmoke(cx, cy, '#ffd166', Math.min(FW.w, FW.h) * 0.28);
    addSpark(cx, cy, 0, 0, 10, '255,250,235', 4.2, 0, 1);
    targets.forEach(function (q) {
      var ang = Math.random() * 6.2832;
      var sp = 0.8 + Math.random() * 3.4;
      var digitIndex = Math.max(0, Math.min(rgbList.length - 1, Math.floor(((q.x - textMinX) / textSpan) * rgbList.length)));
      var rgb = rgbList[digitIndex];
      addStar(cx, cy, Math.cos(ang) * sp, Math.sin(ang) * sp, {
        g: 0, drag: 0.94, life: 372 + Math.random() * 54, max: 426,
        size: 1.7 + Math.random() * 1.05, rgb: rgb, glitter: true, crackle: 0.16,
        twSpeed: 0.055 + Math.random() * 0.09,
        text: true, tx: q.x, ty: q.y
      });
    });
    if (!FW.low) {
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.16, FW.horizon * 0.34, 'gold'); }, 260);
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.84, FW.horizon * 0.32, 'ring'); }, 430);
    }
  }
  function addStar(x, y, vx, vy, o) {
    var jx = x + (Math.random() - 0.5) * 2.2, jy = y + (Math.random() - 0.5) * 2.2;
    FW.parts.push({
      x: jx, y: jy, px: jx, py: jy, vx: vx, vy: vy,
      g: o.g, drag: o.drag, life: o.life, max: o.max || o.life,
      size: o.size, rgb: o.rgb, glitter: o.glitter !== false, ring: o.ring || 0,
      crackle: o.crackle == null ? (o.glitter ? 0.07 : 0.025) : o.crackle,
      tail: o.tail == null ? 1 : o.tail,
      twSpeed: o.twSpeed || (0.08 + Math.random() * 0.16),
      text: !!o.text, tx: o.tx, ty: o.ty, textAge: 0,
      tw: Math.random() * 6.2832, flick: 0.7 + Math.random() * 0.5
    });
  }
  function addSpark(x, y, vx, vy, life, rgb, size, g, drag) {
    if (FW.sparks.length > (FW.low ? 220 : 520)) return;
    FW.sparks.push({
      x: x, y: y, px: x, py: y, vx: vx, vy: vy,
      life: life, max: life, size: size || 1, rgb: rgb || '255,220,160',
      g: g == null ? 0.018 : g, drag: drag == null ? 0.985 : drag
    });
  }
  function addSmoke(x, y, colorHex, R) {
    var rgb = fwRgb(colorHex);
    var n = FW.low ? 3 : 7;
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * 6.2832, sp = Math.random() * 0.85;
      FW.smokes.push({
        x: x + Math.cos(ang) * R * 0.08, y: y + Math.sin(ang) * R * 0.06,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.5 - 0.14,
        r: 14 + Math.random() * 16, maxR: R * (0.62 + Math.random() * 0.55),
        life: 1, decay: 0.0024 + Math.random() * 0.002, rgb: rgb
      });
    }
    if (FW.smokes.length > 72) FW.smokes.splice(0, FW.smokes.length - 72);
  }
  function addShock(x, y, rgb, R) {
    if (FW.rings.length > 18) FW.rings.shift();
    FW.rings.push({ x: x, y: y, r: R * 0.08, max: R * (1.08 + Math.random() * 0.22), life: 1, rgb: rgb, w: 1.1 + Math.random() * 1.1 });
  }
  function explode(x, y, type, color) {
    FW.count++;
    updateFwCount();
    var R = Math.min(FW.w, FW.h * 1.06) * (0.15 + Math.random() * 0.058);
    R = fwClamp(R, 68, Math.min(FW.w, FW.h) * 0.3);
    var room = Math.max(0, fwMax() - FW.parts.length);
    if (room < 14) room = 14;
    var maxParts = fwMax();
    var baseHex;
    if (type === 'heart') baseHex = color || pickArr(['#ff4d6d', '#ff7aa2', '#ffd166']);
    else if (type === 'gold') baseHex = pickArr(['#ffd166', '#ffb020', '#fff0c2', '#ffc46b']);
    else if (type === 'ring') baseHex = color || pickArr(['#4cc9f0', '#a78bfa', '#ffffff', '#ffd166']);
    else baseHex = color || pickArr(['#ffd166', '#ffb020', '#ff4d6d', '#ff7aa2', '#a78bfa', '#7b61ff', '#4cc9f0', '#ff8a5c', '#ffffff']);
    var coreRgb = fwRgb(baseHex);
    FW.flashes.push({ x: x, y: y, r: R * 0.2, max: R * 2.35, life: 1, rgb: coreRgb });
    addShock(x, y, coreRgb, R);
    addSmoke(x, y, baseHex, R);
    /* 爆点核心闪光 */
    addSpark(x, y, 0, 0, 10, '255,252,240', 5.2, 0, 1);
    addSpark(x, y, 0, 0, 16, coreRgb, 3.4, 0, 1);
    var i, ang, sp, n, roomUse;
    if (type === 'heart') {
      var tilt = (Math.random() - 0.5) * 0.26;
      var ct = Math.cos(tilt), st = Math.sin(tilt);
      var n1 = Math.min(FW.low ? 78 : 168, maxParts - FW.parts.length);
      for (i = 0; i < n1; i++) {
        var t = (i / n1) * 6.2832 + (Math.random() - 0.5) * 0.035;
        var hx = 16 * Math.pow(Math.sin(t), 3);
        var hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        var nx = hx / 16, ny = hy / 16;
        var vx0 = nx * (R / 31), vy0 = ny * (R / 31);
        var vxr = vx0 * ct - vy0 * st, vyr = vx0 * st + vy0 * ct;
        addStar(x, y, vxr + (Math.random() - 0.5) * 0.16, vyr + (Math.random() - 0.5) * 0.16, {
          g: 0.018, drag: 0.98, life: 66 + Math.random() * 22, max: 88,
          size: 1.5 + Math.random() * 0.9,
          rgb: fwRgb(pickArr(['#ff4d6d', '#ff7aa2', '#ffd166', '#ff8a5c'])),
          glitter: Math.random() < 0.24
        });
      }
      var n2 = Math.min(FW.low ? 28 : 58, maxParts - FW.parts.length);
      for (i = 0; i < n2; i++) {
        var t2 = (i / n2) * 6.2832;
        var hx2 = 16 * Math.pow(Math.sin(t2), 3) * 0.52;
        var hy2 = -(13 * Math.cos(t2) - 5 * Math.cos(2 * t2) - 2 * Math.cos(3 * t2) - Math.cos(4 * t2)) * 0.52;
        var vx02 = (hx2 / 16) * (R / 31), vy02 = (hy2 / 16) * (R / 31);
        addStar(x, y, vx02 * ct - vy02 * st, vx02 * st + vy02 * ct, {
          g: 0.014, drag: 0.98, life: 48 + Math.random() * 14, max: 62,
          size: 1.3 + Math.random() * 0.7, rgb: fwRgb('#ffd166'), glitter: true
        });
      }
    } else if (type === 'ring') {
      var ringTilt = (Math.random() - 0.5) * 0.86;
      var rct = Math.cos(ringTilt), rst = Math.sin(ringTilt);
      var ryFactor = 0.3 + Math.random() * 0.14;
      var rn = Math.min(FW.low ? 54 : 112, maxParts - FW.parts.length);
      var ringCol1 = pickArr(['#4cc9f0', '#a78bfa', '#ffd166', '#ff8a5c']);
      var ringCol2 = pickArr(['#ffffff', '#ffd166', '#ff7aa2', '#4cc9f0']);
      for (i = 0; i < rn; i++) {
        ang = (i / rn) * 6.2832 + (Math.random() - 0.5) * 0.02;
        var ex = Math.cos(ang) * R, ey = Math.sin(ang) * R * ryFactor;
        addStar(x, y, (ex * rct - ey * rst) / 31, (ex * rst + ey * rct) / 31, {
          g: 0.024, drag: 0.977, life: 62 + Math.random() * 16, max: 78,
          size: 1.5 + Math.random() * 0.8, rgb: fwRgb(i % 5 === 0 ? ringCol2 : ringCol1),
          glitter: Math.random() < 0.18, ring: 1
        });
      }
      var rn2 = Math.min(FW.low ? 32 : 64, maxParts - FW.parts.length);
      for (i = 0; i < rn2; i++) {
        ang = (i / rn2) * 6.2832;
        var ex2 = Math.cos(ang) * R * 0.54, ey2 = Math.sin(ang) * R * ryFactor * 0.54;
        addStar(x, y, (ex2 * rct - ey2 * rst) / 31, (ex2 * rst + ey2 * rct) / 31, {
          g: 0.022, drag: 0.977, life: 52 + Math.random() * 14, max: 66,
          size: 1.25 + Math.random() * 0.7, rgb: fwRgb(ringCol1 === '#ffffff' ? '#a78bfa' : '#ffffff'), ring: 2
        });
      }
      var cn = Math.min(22, maxParts - FW.parts.length);
      for (i = 0; i < cn; i++) {
        ang = Math.random() * 6.2832; sp = (R / 31) * (0.08 + Math.random() * 0.26);
        addStar(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, {
          g: 0.02, drag: 0.975, life: 40 + Math.random() * 20, max: 60,
          size: 1.2 + Math.random() * 0.8, rgb: fwRgb('#ffd166'), glitter: true
        });
      }
    } else if (type === 'gold') {
      var gn = Math.min(FW.low ? 82 : 178, maxParts - FW.parts.length);
      for (i = 0; i < gn; i++) {
        ang = Math.random() * 6.2832;
        sp = (R / 30) * (0.34 + Math.pow(Math.random(), 0.55) * 0.74);
        addStar(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp - R / 30 * 0.08, {
          g: 0.042, drag: 0.984, life: 80 + Math.random() * 32, max: 112,
          size: 1.3 + Math.random() * 1.05,
          rgb: fwRgb(pickArr(['#ffd166', '#ffb020', '#fff0c2', '#ffc46b'])),
          glitter: Math.random() < 0.42
        });
      }
      var coreN = Math.min(FW.low ? 16 : 30, maxParts - FW.parts.length);
      for (i = 0; i < coreN; i++) {
        ang = Math.random() * 6.2832; sp = (R / 32) * (0.1 + Math.random() * 0.32);
        addStar(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, {
          g: 0.03, drag: 0.978, life: 50 + Math.random() * 26, max: 76,
          size: 1.2 + Math.random() * 0.8, rgb: fwRgb('#fff0c2'), glitter: true
        });
      }
    } else {
      var pn = Math.min(FW.low ? 96 : 238, maxParts - FW.parts.length);
      var primary = baseHex;
      if (primary === '#ffffff') primary = pickArr(['#ffd166', '#ff7aa2', '#a78bfa', '#4cc9f0']);
      var secondary = pickArr(['#ffd166', '#ff4d6d', '#ff7aa2', '#a78bfa', '#7b61ff', '#4cc9f0', '#ff8a5c']);
      for (i = 0; i < pn; i++) {
        ang = Math.random() * 6.2832;
        sp = (R / 33) * (0.68 + Math.pow(Math.random(), 0.55) * 0.36);
        addStar(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, {
          g: 0.032, drag: 0.978, life: 64 + Math.random() * 28, max: 92,
          size: 1.45 + Math.random() * 1.05,
          rgb: fwRgb(Math.random() < 0.82 ? primary : secondary),
          glitter: Math.random() < 0.24
        });
      }
      var innerN = Math.min(FW.low ? 38 : 86, maxParts - FW.parts.length);
      for (i = 0; i < innerN; i++) {
        ang = Math.random() * 6.2832;
        sp = (R / 33) * (0.26 + Math.pow(Math.random(), 0.7) * 0.28);
        addStar(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, {
          g: 0.026, drag: 0.978, life: 46 + Math.random() * 20, max: 66,
          size: 1.15 + Math.random() * 0.75,
          rgb: fwRgb(secondary === primary ? '#ffd166' : secondary),
          glitter: Math.random() < 0.3
        });
      }
    }
  }
  function stepFw(now, dt) {
    var f = Math.min(2.2, dt / 16.67);
    FW.f = f;
    if (!FW.w || !FW.h) return;
    /* 自动燃放 */
    if (FW.auto && !reduceMotion()) {
      var audio = App.audio;
      var playing = !!(audio && !audio.paused && !audio.ended);
      var interval = playing ? (FW.low ? 1080 : 720) + Math.random() * 260 : (FW.low ? 3800 : 2500);
      if (!FW.lastAuto) FW.lastAuto = now - interval * 0.55;
      if (now - FW.lastAuto >= interval) {
        FW.lastAuto = now;
        var tx = FW.w * (0.12 + Math.random() * 0.76);
        var ty = FW.horizon * (0.14 + Math.random() * 0.4);
        launchAt(tx, ty, FW.type === 'all' ? null : FW.type);
        if (playing && Math.random() < 0.26) {
          setTimeout(function () {
            if (FW.open) launchAt(FW.w * (0.16 + Math.random() * 0.68), FW.horizon * (0.16 + Math.random() * 0.34), FW.type === 'all' ? null : FW.type);
          }, 110 + Math.random() * 150);
        }
      }
    }
    /* 2027 数字烟花定期压轴 */
    if (FW.auto && !reduceMotion() && now >= FW.nextTextAt) {
      launchText2027();
      FW.nextTextAt = now + (FW.low ? 36000 : 25000) + Math.random() * 9000;
    }
    /* 流星 */
    if (!FW.low && FW.meteors.length < 2 && Math.random() < 0.0022 * f) {
      var fromLeft = Math.random() < 0.5;
      FW.meteors.push({
        x: fromLeft ? -40 : FW.w + 40,
        y: FW.h * (0.06 + Math.random() * 0.24),
        vx: (fromLeft ? 1 : -1) * (5.2 + Math.random() * 2.4),
        vy: 1.5 + Math.random() * 1.1,
        life: 58 + Math.random() * 22, max: 80
      });
    }
    for (var mt = FW.meteors.length - 1; mt >= 0; mt--) {
      var me = FW.meteors[mt];
      me.x += me.vx * f; me.y += me.vy * f; me.life -= f;
      if (me.life <= 0 || me.y > FW.horizon * 0.8) FW.meteors.splice(mt, 1);
    }
    /* 火箭升空 */
    for (var i = FW.rockets.length - 1; i >= 0; i--) {
      var r = FW.rockets[i];
      r.px = r.x; r.py = r.y;
      r.t += (1 / r.dur) * f;
      var e = 1 - Math.pow(1 - Math.min(1, r.t), 1.55);
      r.x = r.x0 + (r.tx - r.x0) * e + Math.sin(Math.min(1, r.t) * 3.1416) * r.wob;
      r.y = r.y0 + (r.ty - r.y0) * e;
      /* 高密度尾焰：亮芯、金橙火星和少量白烟 */
      for (var rs = 0; rs < (FW.low ? 1 : 2); rs++) {
        if (Math.random() < 0.94) {
          addSpark(
            r.x + (Math.random() - 0.5) * 2.8, r.y + 2 + Math.random() * 5,
            (Math.random() - 0.5) * 0.72, 0.7 + Math.random() * 1.45,
            10 + Math.random() * 15, fwRgb(pickArr(['#fff4c8', '#ffd166', '#ffb020', '#ff8a3d'])),
            0.55 + Math.random() * 0.8, 0.022, 0.982
          );
        }
      }
      if (Math.random() < 0.16 * f) {
        addSmoke(r.x, r.y + 5, '#c9c4d6', 10 + Math.random() * 8);
      }
      if (r.t >= 1) {
        FW.rockets.splice(i, 1);
        if (r.kind === 'text') formText2027(r.x, r.y);
        else explode(r.x, r.y, r.type, r.color);
      }
    }
    /* 粒子 */
    var maxParts = fwMax();
    if (FW.parts.length > maxParts) FW.parts.splice(0, FW.parts.length - maxParts);
    for (var j = FW.parts.length - 1; j >= 0; j--) {
      var p = FW.parts[j];
      p.px = p.x; p.py = p.y;
      if (p.text) {
        p.textAge += f;
        if (p.life < 48) {
          p.vx *= Math.pow(0.986, f);
          p.vy = p.vy * Math.pow(0.992, f) + 0.018 * f;
        } else {
          var ax = (p.tx - p.x) * 0.026;
          var ay = (p.ty - p.y) * 0.026;
          p.vx = (p.vx + ax * f) * Math.pow(0.82, f);
          p.vy = (p.vy + ay * f) * Math.pow(0.82, f);
        }
        p.x += p.vx * f; p.y += p.vy * f;
        p.life -= f;
        if (p.glitter && p.textAge > 56 && p.life > 64 && Math.random() < 0.02 * f && FW.sparks.length < (FW.low ? 180 : 440)) {
          addSpark(p.x + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 3,
            (Math.random() - 0.5) * 0.42, -0.15 - Math.random() * 0.35,
            8 + Math.random() * 10, p.rgb, 0.55 + Math.random() * 0.45, 0.006, 0.992);
        }
        if (p.life <= 0 || p.y > FW.h + 90) FW.parts.splice(j, 1);
        continue;
      }
      p.vx *= Math.pow(p.drag, f);
      p.vy = p.vy * Math.pow(p.drag, f) + p.g * f;
      p.x += p.vx * f; p.y += p.vy * f;
      p.life -= f;
      var lateK = p.life / p.max;
      if (p.glitter && lateK < 0.52 && Math.random() < (0.028 + (1 - lateK) * 0.05) * f && FW.sparks.length < (FW.low ? 260 : 760)) {
        addSpark(p.x + (Math.random() - 0.5) * 3.4, p.y + (Math.random() - 0.5) * 3.4,
          (Math.random() - 0.5) * 1.15, (Math.random() - 0.5) * 1.15 + 0.16,
          7 + Math.random() * 11, Math.random() < 0.45 ? '255,248,224' : p.rgb,
          0.55 + Math.random() * 0.65, 0.012, 0.988);
      }
      if (p.crackle && lateK < 0.34 && Math.random() < p.crackle * 0.12 * f && FW.sparks.length < (FW.low ? 260 : 760)) {
        for (var ck = 0; ck < 2; ck++) {
          addSpark(p.x, p.y,
            (Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 2.2,
            5 + Math.random() * 7, pickArr(['255,255,255', '255,232,170', '255,196,120']),
            0.45 + Math.random() * 0.5, 0.02, 0.96);
        }
      }
      if (p.life <= 0 || p.x < -90 || p.x > FW.w + 90 || p.y > FW.h + 90) FW.parts.splice(j, 1);
    }
    /* 火星 */
    for (var k = FW.sparks.length - 1; k >= 0; k--) {
      var sp = FW.sparks[k];
      sp.px = sp.x; sp.py = sp.y;
      sp.vx *= Math.pow(sp.drag, f);
      sp.vy = sp.vy * Math.pow(sp.drag, f) + sp.g * f;
      sp.x += sp.vx * f; sp.y += sp.vy * f;
      sp.life -= f;
      if (sp.life <= 0) FW.sparks.splice(k, 1);
    }
    /* 烟雾 */
    for (var sm = FW.smokes.length - 1; sm >= 0; sm--) {
      var s = FW.smokes[sm];
      s.x += s.vx * f; s.y += s.vy * f;
      s.vx *= 0.994; s.vy *= 0.994;
      s.r += (s.maxR - s.r) * 0.012 * f;
      s.life -= s.decay * f;
      if (s.life <= 0) FW.smokes.splice(sm, 1);
    }
    /* 爆点闪光 */
    for (var fl = FW.flashes.length - 1; fl >= 0; fl--) {
      var ff = FW.flashes[fl];
      ff.r += (ff.max - ff.r) * 0.22 * f;
      ff.life -= 0.085 * f;
      if (ff.life <= 0) FW.flashes.splice(fl, 1);
    }
    /* 冲击波环 */
    for (var ri = FW.rings.length - 1; ri >= 0; ri--) {
      var rg = FW.rings[ri];
      rg.r += (rg.max - rg.r) * 0.16 * f;
      rg.life -= 0.045 * f;
      if (rg.life <= 0) FW.rings.splice(ri, 1);
    }
  }
  function drawFw(now) {
    var ctx = FW.ctx, tctx = FW.tctx, w = FW.w, h = FW.h;
    var horizon = FW.horizon;
    /* 背景夜空 + 海面 */
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(FW.bg, 0, 0, w, h);
    /* 流星 */
    ctx.globalCompositeOperation = 'lighter';
    for (var mi = 0; mi < FW.meteors.length; mi++) {
      var meteor = FW.meteors[mi];
      var mk = Math.max(0, meteor.life / meteor.max);
      var mx2 = meteor.x - meteor.vx * 13, my2 = meteor.y - meteor.vy * 13;
      var mg = ctx.createLinearGradient(mx2, my2, meteor.x, meteor.y);
      mg.addColorStop(0, 'rgba(180,210,255,0)');
      mg.addColorStop(0.72, 'rgba(210,228,255,' + (0.22 * mk).toFixed(3) + ')');
      mg.addColorStop(1, 'rgba(255,255,255,' + (0.72 * mk).toFixed(3) + ')');
      ctx.strokeStyle = mg;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(mx2, my2); ctx.lineTo(meteor.x, meteor.y); ctx.stroke();
      drawGlow(ctx, meteor.x, meteor.y, 5, '210,228,255', 0.34 * mk);
    }
    /* 爆点闪光 / 天空染色（单帧叠加，不累积） */
    ctx.globalCompositeOperation = 'lighter';
    for (var fi = 0; fi < FW.flashes.length; fi++) {
      var fl = FW.flashes[fi], fr = Math.max(10, fl.r), fal = Math.max(0, fl.life);
      var fgr = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fr * 1.9);
      fgr.addColorStop(0, 'rgba(' + fl.rgb + ',' + (0.16 * fal).toFixed(3) + ')');
      fgr.addColorStop(0.3, 'rgba(' + fl.rgb + ',' + (0.09 * fal).toFixed(3) + ')');
      fgr.addColorStop(0.66, 'rgba(' + fl.rgb + ',' + (0.028 * fal).toFixed(3) + ')');
      fgr.addColorStop(1, 'rgba(' + fl.rgb + ',0)');
      ctx.fillStyle = fgr;
      ctx.beginPath(); ctx.arc(fl.x, fl.y, fr * 1.9, 0, 6.2832); ctx.fill();
    }
    /* 爆炸冲击波 */
    for (var rgi = 0; rgi < FW.rings.length; rgi++) {
      var ring = FW.rings[rgi], ra = Math.max(0, ring.life);
      ctx.strokeStyle = 'rgba(' + ring.rgb + ',' + (0.22 * ra).toFixed(3) + ')';
      ctx.lineWidth = ring.w * (0.7 + ra * 1.5);
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.10 * ra).toFixed(3) + ')';
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.r * 0.92, 0, 6.2832); ctx.stroke();
    }
    /* 烟雾：很薄的一层，只在爆点周围留下一点余韵 */
    ctx.globalCompositeOperation = 'source-over';
    for (var si = 0; si < FW.smokes.length; si++) {
      var sm = FW.smokes[si];
      var ssp = smokeSprite(sm.rgb);
      var sa = Math.pow(Math.max(0, sm.life), 1.8) * 0.075;
      ctx.globalAlpha = sa;
      ctx.drawImage(ssp, sm.x - sm.r, sm.y - sm.r, sm.r * 2, sm.r * 2);
    }
    ctx.globalAlpha = 1;
    /* 海面霞光：爆点所在位置的水面泛光 */
    ctx.globalCompositeOperation = 'lighter';
    for (var wf = 0; wf < FW.flashes.length; wf++) {
      var ff = FW.flashes[wf], fa = Math.max(0, ff.life) * 0.13;
      if (fa <= 0) continue;
      var wg = ctx.createLinearGradient(0, horizon, 0, h);
      wg.addColorStop(0, 'rgba(' + ff.rgb + ',' + fa.toFixed(3) + ')');
      wg.addColorStop(0.42, 'rgba(' + ff.rgb + ',' + (fa * 0.32).toFixed(3) + ')');
      wg.addColorStop(1, 'rgba(' + ff.rgb + ',0)');
      ctx.fillStyle = wg;
      ctx.fillRect(0, horizon, w, h - horizon);
    }
    /* 轨迹层：只画细线拖尾，不把大光晕反复叠加，避免糊成白块 */
    var fwBusy = FW.rockets.length || FW.parts.length || FW.sparks.length;
    if (!fwBusy) {
      tctx.clearRect(0, 0, w, h);
    } else {
      tctx.globalCompositeOperation = 'destination-out';
      var fwFade = 1 - Math.pow(FW.low ? 0.86 : 0.94, FW.f || 1);
      tctx.fillStyle = 'rgba(0,0,0,' + fwFade.toFixed(3) + ')';
      tctx.fillRect(0, 0, w, h);
    }
    tctx.globalCompositeOperation = 'lighter';
    /* 火箭尾迹 */
    for (var i = 0; i < FW.rockets.length; i++) {
      var r = FW.rockets[i];
      tctx.strokeStyle = 'rgba(255,236,196,.62)';
      tctx.lineWidth = 1.5;
      tctx.beginPath(); tctx.moveTo(r.px, r.py); tctx.lineTo(r.x, r.y); tctx.stroke();
    }
    /* 烟花粒子：细拖尾线 */
    for (var j = 0; j < FW.parts.length; j++) {
      var p = FW.parts[j];
      var k = Math.max(0, Math.min(1, p.life / p.max));
      var fadeIn = Math.min(1, (1 - k) * 10 + 0.35);
      var alpha = Math.max(0, Math.min(1, k * 1.55)) * fadeIn;
      if (p.glitter && k < 0.42) alpha *= (0.55 + 0.45 * Math.sin(p.tw + now * 0.045));
      if (alpha <= 0.01) continue;
      if (!(p.ring === 2 || (p.ring === 1 && k > 0.62))) {
        var tw = 0.72 + 0.28 * Math.sin(p.tw + now * (p.text ? 0.006 : (p.twSpeed || 0.012)));
        var trailA = alpha * (p.text ? 0.82 : 0.62) * (p.glitter ? tw : 1);
        tctx.strokeStyle = 'rgba(' + p.rgb + ',' + Math.min(0.96, trailA).toFixed(3) + ')';
        tctx.lineWidth = Math.max(p.text ? 0.9 : 0.72, p.size * (p.text ? 0.82 : 0.62) * (p.tail || 1));
        tctx.beginPath(); tctx.moveTo(p.px, p.py); tctx.lineTo(p.x, p.y); tctx.stroke();
      }
    }
    /* 火星：短亮线 */
    for (var s = 0; s < FW.sparks.length; s++) {
      var q = FW.sparks[s];
      var qk = Math.max(0, Math.min(1, q.life / q.max));
      var qa = qk * (0.7 + 0.3 * Math.sin(q.life * 1.7 + q.x));
      if (qa <= 0.01) continue;
      tctx.strokeStyle = 'rgba(' + q.rgb + ',' + Math.min(0.85, qa * 0.66).toFixed(3) + ')';
      tctx.lineWidth = Math.max(0.55, q.size * 0.82);
      tctx.beginPath(); tctx.moveTo(q.px, q.py); tctx.lineTo(q.x, q.y); tctx.stroke();
    }
    /* 把轨迹层加到夜空上 */
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(FW.trail, 0, 0, w, h);
    /* 当前帧的发光头部：只画在实时画面上，不进入持久轨迹层 */
    for (var ri = 0; ri < FW.rockets.length; ri++) {
      var rr = FW.rockets[ri];
      drawGlow(ctx, rr.x, rr.y, 6.5, '255,224,168', 0.52);
    }
    for (var pj = 0; pj < FW.parts.length; pj++) {
      var pp = FW.parts[pj];
      var pk = Math.max(0, Math.min(1, pp.life / pp.max));
      var pa = Math.max(0, Math.min(1, pk * 1.55)) * Math.min(1, (1 - pk) * 10 + 0.35);
      if (pp.glitter && pk < 0.42) pa *= (0.55 + 0.45 * Math.sin(pp.tw + now * 0.045));
      if (pa <= 0.015) continue;
      if (pp.text) {
        var textPulse = 0.76 + 0.24 * Math.sin(pp.tw + now * 0.0045);
        var textGlowA = Math.min(0.46, pa * 0.34 * textPulse);
        drawGlow(ctx, pp.x, pp.y, pp.size * 4.4, pp.rgb, textGlowA);
        ctx.fillStyle = 'rgba(255,252,244,' + Math.min(0.96, pa * 0.92 * textPulse).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(pp.x, pp.y, Math.max(0.72, pp.size * 0.62), 0, 6.2832); ctx.fill();
      } else {
        var starTw = pp.glitter && pk < 0.5 ? (0.58 + 0.42 * Math.sin(pp.tw + now * (pp.twSpeed || 0.018))) : 1;
        var headA = Math.min(0.52, pa * (0.34 + 0.18 * pp.flick) * starTw);
        drawGlow(ctx, pp.x, pp.y, pp.size * (4.6 + pk * 2.4), pp.rgb, headA);
        ctx.fillStyle = 'rgba(255,252,244,' + Math.min(0.95, pa * (0.5 + 0.38 * starTw)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(pp.x, pp.y, Math.max(0.45, pp.size * 0.52), 0, 6.2832); ctx.fill();
      }
    }
    for (var sk = 0; sk < FW.sparks.length; sk++) {
      var qq = FW.sparks[sk];
      if (qq.size < 1.25) continue;
      var qqk = Math.max(0, Math.min(1, qq.life / qq.max));
      drawGlow(ctx, qq.x, qq.y, qq.size * 3.2, qq.rgb, qqk * 0.3);
    }
    /* 海面倒影：把天空烟花镜像到水面 */
    var kRef = 0.46;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, horizon + 1, w, h - horizon); ctx.clip();
    ctx.globalAlpha = 0.30;
    ctx.translate(0, horizon * (1 + kRef));
    ctx.scale(1, -kRef);
    ctx.drawImage(FW.trail, 0, 0, w, h);
    ctx.globalAlpha = 0.14;
    ctx.translate(Math.sin(now * 0.0016) * 4 / Math.max(0.01, kRef), 0);
    ctx.drawImage(FW.trail, 0, 0, w, h);
    ctx.restore();
    /* 前景城市剪影盖住地平线，让烟花像从城市后面升起 */
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(FW.fg, 0, 0, w, h);
    drawCityLife(ctx, now, w, horizon);
  }
  function fwLoop(now) {
    if (!FW.open) { FW.raf = 0; return; }
    FW.raf = requestAnimationFrame(fwLoop);
    if (document.hidden) return;
    var dt = FW.lastFrame ? Math.min(36, now - FW.lastFrame) : 16.67;
    FW.lastFrame = now;
    stepFw(now, dt);
    drawFw(now);
    if (now - FW.lastUI > 200) { FW.lastUI = now; updateFwUI(); }
  }

  /* ================= 初始化 ================= */
  function injectPlayerButtons() {
    var top = $('#player .p-top');
    if (!top || $('#btnXf')) return;
    top.insertAdjacentHTML('afterbegin',
      '<button type="button" class="pbtn fc-pbtn" id="btnXf" aria-label="切歌过渡动画" title="切歌过渡动画">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 16c3-3 6 3 9 0s6 3 9 0"/></svg>' +
      '</button>');
    var fwBtn = '<button type="button" class="pbtn fc-pbtn" id="btnFireworks" aria-label="烟花播放器" title="烟花播放器">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M18.4 5.6l-3.2 3.2M8.8 15.2l-3.2 3.2"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/></svg>' +
      '</button>';
    var closeBtn = $('#pClose', top);
    if (closeBtn) closeBtn.insertAdjacentHTML('beforebegin', fwBtn);
    else top.insertAdjacentHTML('beforeend', fwBtn);
    $('#btnXf').addEventListener('click', function (e) { e.stopPropagation(); openXfSheet(); });
    $('#btnFireworks').addEventListener('click', function (e) { e.stopPropagation(); openFw(); });
  }

  function init() {
    if (!isStd()) return;
    injectPlayerButtons();
    bindThemeLock();
    bindTransition();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.FluidStd2027 = {
    openFireworks: openFw, closeFireworks: closeFw, launch2027: launchText2027
  };
})();
