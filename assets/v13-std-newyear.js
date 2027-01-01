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

  /* ================= 2027 新年季数据 ================= */
  var NY_KEY = 'fc3.ny2027';
  function defaultNy() {
    return {
      badges: {}, wishes: [], wishDay: { d: '', n: 0 }, wishDraft: '',
      first: null, draw: null,
      votesDay: { d: '', used: 0, ids: {} }, extraVotes: {},
      rec: null, activeTab: 'wish'
    };
  }
  var NY = defaultNy();
  (function () {
    var saved = loadJSON(NY_KEY, null);
    if (saved && typeof saved === 'object') {
      Object.keys(saved).forEach(function (k) { NY[k] = saved[k]; });
    }
    if (!NY.badges) NY.badges = {};
    if (!Array.isArray(NY.wishes)) NY.wishes = [];
    if (!NY.wishDay) NY.wishDay = { d: '', n: 0 };
    if (!NY.votesDay) NY.votesDay = { d: '', used: 0, ids: {} };
    if (!NY.extraVotes) NY.extraVotes = {};
  })();
  function saveNy() { saveJSON(NY_KEY, NY); }

  var TONES = [
    { k: '宫', task: '打开 2027 新年季', hint: '进入活动页' },
    { k: '商', task: '听歌满 10 秒', hint: '让音乐响起来' },
    { k: '角', task: '切换一首歌', hint: '点一次下一首' },
    { k: '徵', task: '点亮一束烟花', hint: '在许愿墙许个愿' },
    { k: '羽', task: '开启烟花播放器', hint: '播放器右上角 ✦' }
  ];
  var PRIZES = [
    '烟花播放器「星夜」限定皮肤',
    '新年限定头像挂件「雪落」',
    '限定封面边框「金色回声」',
    '7 天高音质体验券',
    '新年限定歌词卡片'
  ];
  var SEED_WALL = [
    { id: 'W2027010101', wish: '2027，希望每一场想看的演出都不缺席', song: '冬与你 pt2', artist: '烬挽風', name: '海风', likes: 186, ts: Date.now() - 3600 * 1000 },
    { id: 'W2027010102', wish: '把去年没听完的歌，今年慢慢听完', song: '残花', artist: '航线', name: '晚舟', likes: 142, ts: Date.now() - 7200 * 1000 },
    { id: 'W2027010103', wish: '希望新的一年，耳机里永远有好歌', song: '偏见', artist: '烬挽風 / JING', name: '小岛', likes: 97, ts: Date.now() - 10800 * 1000 }
  ];
  var SEED_CO = [
    { id: 'co1', name: '冬与你 pt2', artist: '烬挽風', cover: '', base: 2481, by: '云友 · 海风' },
    { id: 'co2', name: '残花', artist: '航线', cover: '', base: 1968, by: '云友 · 晚舟' },
    { id: 'co3', name: '偏见', artist: '烬挽風 / JING', cover: '', base: 1543, by: '云友 · 小岛' },
    { id: 'co4', name: '一束光', artist: 'Fluid 新年企划', cover: '', base: 1207, by: '云友 · 阿澈' },
    { id: 'co5', name: '夜航', artist: 'Fluid 新年企划', cover: '', base: 982, by: '云友 · 北纬' }
  ];

  function badgeCount() { return TONES.filter(function (t) { return !!NY.badges[t.k]; }).length; }
  function isFirstWindow() {
    var n = new Date();
    var s = new Date(2027, 0, 1, 0, 0, 0).getTime();
    var e = new Date(2027, 0, 3, 23, 59, 59).getTime();
    return n.getTime() >= s && n.getTime() <= e;
  }
  function award(k) {
    if (!NY.badges[k]) {
      NY.badges[k] = Date.now();
      saveNy();
      updateNyEntry();
      if ($('#fcNy') && $('#fcNy').classList.contains('on')) {
        renderNyTabs();
        if (NY.activeTab === 'five') renderNyBody();
        else updateNyHeroStats();
      }
      toast('点亮五音「' + k + '」');
      return true;
    }
    return false;
  }

  /* ================= 首页入口卡 ================= */
  function updateNyEntry() {
    var bar = $('#fcNyEntryBar'); var txt = $('#fcNyEntryTxt');
    var n = badgeCount();
    if (bar) bar.style.width = (n / 5 * 100) + '%';
    if (txt) txt.textContent = n >= 5 ? '五音集齐 · 可抽开年签' : ('五音进度 ' + n + ' / 5 · 收集抽开年签');
  }
  function injectHomeEntry() {
    var home = $('#v-home');
    if (!home || $('#fcNyEntry')) return;
    var hero = home.querySelector('.hero');
    var htmlStr =
      '<div class="fc-ny-entry" id="fcNyEntry" role="button" tabindex="0" aria-label="进入 2027 新年季">' +
        '<div class="fc-ny-e-top"><span class="fc-ny-e-tag">✦ 2027 NEW YEAR</span><span class="fc-ny-e-date">01.01 — 01.15</span>' +
          '<span class="fc-ny-e-go">进入新年季 <span aria-hidden="true">›</span></span></div>' +
        '<div class="fc-ny-e-title">把 2027 <em>听成一场烟花</em></div>' +
        '<p class="fc-ny-e-sub">许愿烟花 · 年度回声 · 新年第一首 · 集五音 · 共创歌单</p>' +
        '<div class="fc-ny-e-chips">' +
          '<span class="fc-ny-e-chip"><i>✦</i>烟花许愿夜</span>' +
          '<span class="fc-ny-e-chip"><i>◈</i>年度听歌报告</span>' +
          '<span class="fc-ny-e-chip"><i>▣</i>新年第一首</span>' +
          '<span class="fc-ny-e-chip"><i>♪</i>集五音</span>' +
          '<span class="fc-ny-e-chip"><i>♡</i>共创歌单</span>' +
        '</div>' +
        '<div class="fc-ny-e-prog"><span class="fc-ny-e-bar"><i id="fcNyEntryBar"></i></span><span id="fcNyEntryTxt">五音进度 0 / 5</span></div>' +
      '</div>';
    if (hero && hero.parentNode) hero.insertAdjacentHTML('afterend', htmlStr);
    else home.insertAdjacentHTML('afterbegin', htmlStr);
    var entry = $('#fcNyEntry');
    if (entry) {
      entry.addEventListener('click', openNy);
      entry.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNy(); } });
    }
    updateNyEntry();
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
    parts: [], rockets: [], sparks: [], smokes: [], flashes: [], stars: [],
    sprites: {}, smokeSprites: {},
    raf: 0, lastFrame: 0, lastAuto: 0, lastUI: 0, count: 0,
    auto: true, type: 'all', low: false, startedAt: 0, seed: 2027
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
  function fwMax() { return FW.low ? 240 : 760; }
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
          '</div>' +
          '<div class="fc-fw-tip">轻点夜空手动燃放 · 全屏真实烟花 · 退出恢复原主题与播放进度</div>' +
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
    FW.parts = []; FW.rockets = []; FW.sparks = []; FW.smokes = []; FW.flashes = [];
  }
  function buildBackdrops() {
    var w = FW.w, h = FW.h, b = FW.bgCtx, f = FW.fgCtx;
    var horizon = Math.round(h * (w > h * 1.25 ? 0.76 : 0.77));
    FW.horizon = horizon;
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
        f.fillRect(x + nbw * 0.48, top - 11 - rnd() * 9, 1.4, 14);
        f.fillStyle = 'rgba(255,80,96,.75)';
        f.beginPath(); f.arc(x + nbw * 0.48 + 0.7, top - 12 - rnd() * 8, 1.1, 0, 6.2832); f.fill();
      }
      var cols = Math.max(2, Math.floor(nbw / 7.5));
      var rows = Math.max(2, Math.floor(nbh / 9));
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          if (rnd() > 0.34) continue;
          var wx = x + 4 + c * ((nbw - 8) / cols);
          var wy = top + 6 + r * 8.5;
          if (wy > horizon - 3) continue;
          if (rnd() < 0.74) {
            f.fillStyle = 'rgba(255,205,142,' + (0.3 + rnd() * 0.52).toFixed(3) + ')';
          } else {
            f.fillStyle = 'rgba(155,205,255,' + (0.22 + rnd() * 0.4).toFixed(3) + ')';
          }
          f.fillRect(wx, wy, 2.1, 2.7);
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
    FW.parts = []; FW.rockets = []; FW.sparks = []; FW.smokes = []; FW.flashes = [];
    FW.count = 0;
    resizeFw();
    updateFwSong(); updateFwUI(); updateFwCount();
    startFwLoop();
    award('羽');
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
    FW.parts = []; FW.rockets = []; FW.sparks = []; FW.smokes = []; FW.flashes = [];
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
  }
  function addStar(x, y, vx, vy, o) {
    var jx = x + (Math.random() - 0.5) * 2.2, jy = y + (Math.random() - 0.5) * 2.2;
    FW.parts.push({
      x: jx, y: jy, px: jx, py: jy, vx: vx, vy: vy,
      g: o.g, drag: o.drag, life: o.life, max: o.max || o.life,
      size: o.size, rgb: o.rgb, glitter: !!o.glitter, ring: o.ring || 0,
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
    FW.flashes.push({ x: x, y: y, r: R * 0.2, max: R * 2.25, life: 1, rgb: fwRgb(baseHex) });
    addSmoke(x, y, baseHex, R);
    /* 爆点核心闪光 */
    addSpark(x, y, 0, 0, 8, '255,250,235', 4, 0, 1);
    var i, ang, sp, n, roomUse;
    if (type === 'heart') {
      var tilt = (Math.random() - 0.5) * 0.26;
      var ct = Math.cos(tilt), st = Math.sin(tilt);
      var n1 = Math.min(FW.low ? 58 : 116, maxParts - FW.parts.length);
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
      var n2 = Math.min(FW.low ? 18 : 34, maxParts - FW.parts.length);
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
      var rn = Math.min(FW.low ? 38 : 68, maxParts - FW.parts.length);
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
      var rn2 = Math.min(FW.low ? 22 : 38, maxParts - FW.parts.length);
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
      var gn = Math.min(FW.low ? 54 : 102, maxParts - FW.parts.length);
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
      var pn = Math.min(FW.low ? 66 : 148, maxParts - FW.parts.length);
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
      var innerN = Math.min(FW.low ? 24 : 48, maxParts - FW.parts.length);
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
    /* 火箭升空 */
    for (var i = FW.rockets.length - 1; i >= 0; i--) {
      var r = FW.rockets[i];
      r.px = r.x; r.py = r.y;
      r.t += (1 / r.dur) * f;
      var e = 1 - Math.pow(1 - Math.min(1, r.t), 1.55);
      r.x = r.x0 + (r.tx - r.x0) * e + Math.sin(Math.min(1, r.t) * 3.1416) * r.wob;
      r.y = r.y0 + (r.ty - r.y0) * e;
      /* 尾焰火星 */
      if (Math.random() < 0.88) {
        addSpark(
          r.x + (Math.random() - 0.5) * 2.4, r.y + 2 + Math.random() * 4,
          (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 1.1,
          9 + Math.random() * 12, fwRgb(pickArr(['#ffd166', '#ffb020', '#fff0c2'])),
          0.7 + Math.random() * 0.7, 0.018, 0.982
        );
      }
      if (r.t >= 1) {
        FW.rockets.splice(i, 1);
        explode(r.x, r.y, r.type, r.color);
      }
    }
    /* 粒子 */
    var maxParts = fwMax();
    if (FW.parts.length > maxParts) FW.parts.splice(0, FW.parts.length - maxParts);
    for (var j = FW.parts.length - 1; j >= 0; j--) {
      var p = FW.parts[j];
      p.px = p.x; p.py = p.y;
      p.vx *= Math.pow(p.drag, f);
      p.vy = p.vy * Math.pow(p.drag, f) + p.g * f;
      p.x += p.vx * f; p.y += p.vy * f;
      p.life -= f;
      if (p.glitter && p.life < p.max * 0.38 && Math.random() < 0.035 * f && FW.sparks.length < (FW.low ? 180 : 440)) {
        addSpark(p.x + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 3,
          (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9 + 0.12,
          7 + Math.random() * 9, p.rgb, 0.65 + Math.random() * 0.5, 0.012, 0.99);
      }
      if (p.life <= 0 || p.x < -80 || p.x > FW.w + 80 || p.y > FW.h + 80) FW.parts.splice(j, 1);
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
  }
  function drawFw(now) {
    var ctx = FW.ctx, tctx = FW.tctx, w = FW.w, h = FW.h;
    var horizon = FW.horizon;
    /* 背景夜空 + 海面 */
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(FW.bg, 0, 0, w, h);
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
      var fwFade = 1 - Math.pow(FW.low ? 0.83 : 0.905, FW.f || 1);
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
        tctx.strokeStyle = 'rgba(' + p.rgb + ',' + Math.min(0.75, alpha * 0.52).toFixed(3) + ')';
        tctx.lineWidth = Math.max(0.65, p.size * 0.56);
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
      var headA = Math.min(0.32, pa * (0.22 + 0.12 * pp.flick));
      drawGlow(ctx, pp.x, pp.y, pp.size * (2.1 + pk * 1.15), pp.rgb, headA);
      /* 星芯：细小高光点 */
      ctx.fillStyle = 'rgba(255,250,240,' + Math.min(0.82, headA * 1.1).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(pp.x, pp.y, Math.max(0.4, pp.size * 0.46), 0, 6.2832); ctx.fill();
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

  /* ================= 新年季 UI ================= */
  var NY_TABS = [
    { id: 'wish', no: '01', icon: '✦', name: '烟花许愿夜', range: '01.01 — 01.07' },
    { id: 'report', no: '02', icon: '◈', name: '年度听歌报告', range: '01.01 — 01.15' },
    { id: 'first', no: '03', icon: '▣', name: '新年第一首', range: '01.01 — 01.03' },
    { id: 'five', no: '04', icon: '♪', name: '集五音', range: '01.01 — 01.10' },
    { id: 'co', no: '05', icon: '♡', name: '共创歌单', range: '01.01 — 01.05' }
  ];
  function nyDaysLeft() {
    var now = new Date();
    var start = new Date(2027, 0, 1, 0, 0, 0).getTime();
    var end = new Date(2027, 0, 15, 23, 59, 59).getTime();
    if (now.getTime() < start) return '即将开始';
    if (now.getTime() > end) return '已结束 · 可回看';
    return '距结束 ' + Math.max(1, Math.ceil((end - now.getTime()) / 86400000)) + ' 天';
  }
  function buildNy() {
    if ($('#fcNy')) return;
    var app = $('#app'); if (!app) return;
    var el = document.createElement('div');
    el.className = 'fc-ny'; el.id = 'fcNy';
    el.innerHTML =
      '<div class="fc-ny-head">' +
        '<button type="button" class="fc-ny-back" id="fcNyBack" aria-label="返回首页">‹</button>' +
        '<div class="fc-ny-head-txt"><b>2027 新年季</b><small>FLUID CLOUD · 01.01 — 01.15</small></div>' +
        '<span class="fc-ny-days" id="fcNyDays">' + esc(nyDaysLeft()) + '</span>' +
      '</div>' +
      '<div class="fc-ny-scroll" id="fcNyScroll">' +
        '<div class="fc-ny-hero">' +
          '<span class="fc-ny-kicker"><i></i>2027 NEW YEAR SEASON</span>' +
          '<h2>把 2027 听成一场烟花</h2>' +
          '<p>五个新年活动，从跨年夜一直陪你到 1 月 15 日。所有记录只保存在你的设备，不上传、不打扰。</p>' +
          '<div class="fc-ny-hero-stats" id="fcNyHeroStats"></div>' +
        '</div>' +
        '<div class="fc-ny-tabs" id="fcNyTabs"></div>' +
        '<div class="fc-ny-body" id="fcNyBody"></div>' +
        '<div class="fc-ny-foot">Fluid Cloud 标准版 V13.0 · 2027 新年季<br>活动数据保存在本机浏览器，清除缓存会一并清空</div>' +
      '</div>';
    app.appendChild(el);
    $('#fcNyBack', el).addEventListener('click', closeNy);
    $('#fcNyTabs', el).addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]'); if (!b) return;
      NY.activeTab = b.dataset.tab; saveNy(); renderNyTabs();
      renderNyBody();
      var sc = $('#fcNyScroll'); if (sc) sc.scrollTop = Math.min(sc.scrollTop, 220);
    });
    $('#fcNyBody', el).addEventListener('click', onNyBodyClick);
    $('#fcNyBody', el).addEventListener('input', onNyBodyInput);
  }
  function updateNyHeroStats() {
    var box = $('#fcNyHeroStats'); if (!box) return;
    var wc = Math.max(0, 3 - (NY.wishDay.d === todayKey() ? NY.wishDay.n : 0));
    box.innerHTML =
      '<div class="fc-ny-stat"><small>五音进度</small><b>' + badgeCount() + '<em>/ 5 枚</em></b></div>' +
      '<div class="fc-ny-stat"><small>今日烟花</small><b>' + wc + '<em>/ 3 束</em></b></div>' +
      '<div class="fc-ny-stat"><small>我的愿望</small><b>' + NY.wishes.length + '<em>条</em></b></div>';
  }
  function renderNyTabs() {
    var box = $('#fcNyTabs'); if (!box) return;
    box.innerHTML = NY_TABS.map(function (t) {
      return '<button type="button" class="fc-ny-tab' + (NY.activeTab === t.id ? ' on' : '') + '" data-tab="' + t.id + '">' +
        '<i>' + t.no + '</i>' + esc(t.name) + '</button>';
    }).join('');
    updateNyHeroStats();
  }
  function openNy() {
    buildNy();
    var el = $('#fcNy'); if (!el) return;
    el.classList.add('on');
    award('宫');
    var days = $('#fcNyDays'); if (days) days.textContent = nyDaysLeft();
    renderNyTabs();
    renderNyBody();
    var sc = $('#fcNyScroll'); if (sc) sc.scrollTop = 0;
  }
  function closeNy() {
    var el = $('#fcNy'); if (el) el.classList.remove('on');
    updateNyEntry();
  }
  function renderNyBody() {
    var box = $('#fcNyBody'); if (!box) return;
    var t = NY.activeTab || 'wish';
    if (t === 'wish') box.innerHTML = nyWishHTML();
    else if (t === 'report') box.innerHTML = nyReportHTML();
    else if (t === 'first') box.innerHTML = nyFirstHTML();
    else if (t === 'five') box.innerHTML = nyFiveHTML();
    else box.innerHTML = nyCoHTML();
  }

  /* ---------- 01 烟花许愿夜 ---------- */
  function wishTodayCount() {
    var d = todayKey();
    if (NY.wishDay.d !== d) { NY.wishDay = { d: d, n: 0 }; saveNy(); }
    return NY.wishDay.n;
  }
  function nyWishHTML() {
    var cur = App.current();
    var songHtml = cur
      ? '<div class="cv">' + coverHTML(cur.cover, '♪') + '</div><div class="mt"><b>' + esc(cur.name) + '</b><small>' + esc(cur.artist || '') + '</small></div><span class="tag">正在播放</span>'
      : '<div class="cv">♪</div><div class="mt"><b>还没有播放歌曲</b><small>去首页选一首，让愿望有背景音乐</small></div><span class="tag">待选歌</span>';
    var used = wishTodayCount();
    var left = Math.max(0, 3 - used);
    var wall = NY.wishes.slice().reverse().concat(SEED_WALL);
    var wallHtml = wall.map(function (w, idx) {
      var mine = String(w.id || '').indexOf('W20') === 0 && w.ts && w.local;
      return '<div class="fc-ny-wishitem' + (w.local ? ' mine' : '') + '">' +
        '<span class="no">' + (w.local ? '我' : '#' + pad(idx + 1)) + '</span>' +
        '<div class="bd"><p>' + esc(w.wish) + '</p>' +
        '<small><b>' + esc(w.song || '未选歌曲') + '</b>' + (w.artist ? ' · ' + esc(w.artist) : '') + ' · ' + esc(w.name || '云友') + ' · ' + esc(w.local ? timeLabel(w.ts) : '刚刚') + '</small>' +
        (w.local ? '<button type="button" class="fc-ny-btn ghost sm" style="margin-top:7px" data-wish-save="' + esc(w.id) + '">保存许愿卡</button>' : '') +
        '</div></div>';
    }).join('');
    return '' +
      '<div class="fc-ny-banner"><i>✦</i><div><b>点亮 2027 · 烟花许愿夜</b>（' + '01.01 — 01.07' + '）<br>选正在听的歌写下不超过 24 字的愿望。每晚 20:00–23:00 集中燃放；其余时段也可许愿，将在下一场次点亮。每天最多 3 束，上墙 1 小时。</div></div>' +
      '<div class="fc-ny-card">' +
        '<div class="fc-ny-label"><span>此刻正在听</span><span>背景音乐</span></div>' +
        '<div class="fc-ny-song">' + songHtml + '</div>' +
        '<div class="fc-ny-label"><span>写下你的 2027 愿望</span><span>今日剩余 ' + left + ' / 3 束</span></div>' +
        '<div class="fc-ny-wishrow"><input id="nyWishInput" maxlength="24" placeholder="希望 2027 的每一场演出都不缺席" value="' + esc(NY.wishDraft || '') + '"><span id="nyWishCount">' + String((NY.wishDraft || '').length) + '/24</span></div>' +
        '<button type="button" class="fc-ny-btn primary" id="nyWishBtn">✦ 点亮专属烟花</button>' +
      '</div>' +
      '<div class="fc-ny-card">' +
        '<div class="fc-ny-card-h"><b>许愿墙</b><small>上墙 1 小时 · 实时点亮</small></div>' +
        '<div class="fc-ny-wishwall">' + wallHtml + '</div>' +
      '</div>';
  }
  function submitWish() {
    var inp = $('#nyWishInput'); if (!inp) return;
    var text = (inp.value || '').trim();
    if (!text) { toast('先写下一句 2027 愿望'); inp.focus(); return; }
    if (text.length > 24) { toast('愿望最多 24 个字'); return; }
    var used = wishTodayCount();
    if (used >= 3) { toast('今天已经点亮 3 束烟花，明天再来'); return; }
    var cur = App.current();
    var wish = {
      id: 'W' + Date.now().toString(36).toUpperCase(),
      wish: text,
      song: cur ? cur.name : '未选歌曲',
      artist: cur ? (cur.artist || '') : '',
      name: '我',
      ts: Date.now(), local: true
    };
    NY.wishes.push(wish);
    NY.wishDay.n = used + 1;
    NY.wishDraft = '';
    saveNy();
    award('徵');
    renderNyBody();
    var body = $('#fcNyBody');
    if (body) {
      var burst = document.createElement('div');
      burst.className = 'fc-ny-burst';
      for (var i = 0; i < 22; i++) {
        var ang = (i / 22) * Math.PI * 2;
        var dist = 46 + Math.random() * 60;
        var sp = document.createElement('i');
        sp.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
        sp.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
        sp.style.background = ['#ff4d6d', '#ffd166', '#7b61ff', '#4cc9f0', '#ffffff'][i % 5];
        sp.style.animationDelay = (Math.random() * 60) + 'ms';
        burst.appendChild(sp);
      }
      body.appendChild(burst);
      setTimeout(function () { if (burst.parentNode) burst.parentNode.removeChild(burst); }, 980);
    }
    toast('愿望已点亮 · 已加入许愿墙');
    updateNyHeroStats();
  }
  function saveWishCard(id) {
    var w = null;
    for (var i = 0; i < NY.wishes.length; i++) if (NY.wishes[i].id === id) w = NY.wishes[i];
    if (!w) return;
    makePoster({
      kicker: 'FLUID CLOUD · 2027 NEW YEAR',
      title: '2027 烟花许愿卡',
      big: '“' + w.wish + '”',
      lines: [
        '正在听：' + (w.song || '未选歌曲') + (w.artist ? ' — ' + w.artist : ''),
        '编号：' + w.id,
        '许愿时间：' + timeLabel(w.ts)
      ],
      footer: '把 2027 听成一场烟花'
    }, 'fluid-2027-wish-' + w.id + '.png');
  }

  /* ---------- 02 年度听歌报告 ---------- */
  function listenStats() {
    var st = loadJSON('fc3.listenStats', null) || {};
    if (!st.songs) st.songs = {};
    if (!st.artists) st.artists = {};
    return st;
  }
  function reportData() {
    var rec = (App.S && App.S.recent) || [];
    var favs = [];
    try { if (window.LiutiUI && typeof window.LiutiUI.favs === 'function') favs = window.LiutiUI.favs() || []; } catch (e) {}
    var st = listenStats();
    var topSong = rec[0] || App.current() || null;
    var artistCount = {}, songCount = {};
    rec.forEach(function (s) {
      if (s.artist) artistCount[s.artist] = (artistCount[s.artist] || 0) + 1;
      songCount[s.name] = (songCount[s.name] || 0) + 1;
    });
    var topArtist = '', best = 0;
    Object.keys(artistCount).forEach(function (k) { if (artistCount[k] > best) { best = artistCount[k]; topArtist = k; } });
    if (!topArtist && topSong) topArtist = topSong.artist || '未知歌手';
    if (st.artists) {
      Object.keys(st.artists).forEach(function (k) {
        if ((st.artists[k] || 0) > (artistCount[k] || 0) * 30) { topArtist = topArtist || k; }
      });
    }
    var hours = (Number(st.seconds) || 0) / 3600;
    var keywords = ['回声', '循环', '夜航', '一束光', '慢慢听'];
    var kw = keywords[(rec.length + (topSong ? String(topSong.name || '').length : 0)) % keywords.length];
    return {
      hasData: !!(rec.length || App.current() || favs.length || (st.seconds > 0)),
      topSong: topSong ? topSong.name : '还没有记录',
      topArtist: topArtist || '还没有记录',
      hours: hours,
      favCount: favs.length,
      recentCount: rec.length,
      plays: Number(st.plays) || rec.length,
      keyword: kw,
      topSongArtist: topSong ? (topSong.artist || '') : '',
      topSongCover: topSong ? (topSong.cover || '') : '',
      full: hours >= 10
    };
  }
  function nyReportHTML() {
    var d = reportData();
    if (!d.hasData) {
      return '<div class="fc-ny-banner"><i>◈</i><div><b>2026 年度听歌报告 · 回声</b>（01.01 — 01.15）<br>用你的听歌数据生成 12 张报告卡，本机记录不足 10 小时时展示精简版。</div></div>' +
        '<div class="fc-ny-ticket-empty"><i>◈</i><b>还没有足够的听歌记录</b><small>先去听几首歌，再回来生成你的年度回声报告。</small><div class="fc-ny-btn-row" style="justify-content:center"><button type="button" class="fc-ny-btn blue" data-act="goListen">去听几首歌</button></div></div>';
    }
    var hoursText = d.hours.toFixed(1) + ' h';
    return '<div class="fc-ny-banner"><i>◈</i><div><b>2026 年度听歌报告 · 回声</b>（01.01 — 01.15）<br>根据本机最近播放、收藏和 V13.0 起累计的听歌时长生成；' + (d.full ? '已生成完整版 12 张报告卡。' : '当前不足 10 小时，展示精简版。') + '</div></div>' +
      '<div class="fc-ny-report-head"><h3>我的 2026 回声</h3><span>本机数据 · 实时更新</span></div>' +
      '<div class="fc-ny-report-grid">' +
        '<div class="fc-ny-rcard wide"><small>年度单曲 · TOP SONG</small><div><b>' + esc(d.topSong) + '</b><em>' + esc(d.topSongArtist || '—') + ' · 最先想起的一首</em></div><span class="num">01</span></div>' +
        '<div class="fc-ny-rcard"><small>常听歌手</small><b>' + esc(d.topArtist) + '</b><em>出现最多的声音</em></div>' +
        '<div class="fc-ny-rcard"><small>年度时长</small><b>' + esc(hoursText) + '</b><em>本机累计听歌</em></div>' +
        '<div class="fc-ny-rcard"><small>收藏歌曲</small><b>' + d.favCount + ' 首</b><em>留在心里的旋律</em></div>' +
        '<div class="fc-ny-rcard"><small>最近播放</small><b>' + d.recentCount + ' 首</b><em>最近听过的足迹</em></div>' +
        '<div class="fc-ny-rcard wide"><small>年度关键词 · KEYWORD</small><div><b>' + esc(d.keyword) + '</b><em>把这一年听成四个字，收进新年的耳机里。</em></div><span class="num">2027</span></div>' +
      '</div>' +
      '<div class="fc-ny-btn-row"><button type="button" class="fc-ny-btn primary" data-act="reportPoster">生成本报告 9:16 长图</button></div>';
  }
  function saveReportPoster() {
    var d = reportData();
    makePoster({
      kicker: 'FLUID CLOUD · 2026 ANNUAL REPORT',
      title: '我的 2026 年度听歌报告',
      big: '年度单曲\n' + d.topSong + (d.topSongArtist ? '\n— ' + d.topSongArtist : ''),
      lines: [
        '常听歌手：' + d.topArtist,
        '年度时长：' + d.hours.toFixed(1) + ' 小时',
        '收藏歌曲：' + d.favCount + ' 首 · 最近播放：' + d.recentCount + ' 首',
        '年度关键词：' + d.keyword
      ],
      footer: '2026 回声 · 收录于 Fluid Cloud 2027 新年季'
    }, 'fluid-2026-report.png');
  }

  /* ---------- 03 新年第一首 ---------- */
  function moodOf(ts) {
    var h = new Date(ts || Date.now()).getHours();
    if (h < 5) return '深夜';
    if (h < 9) return '清晨';
    if (h < 12) return '上午';
    if (h < 14) return '午后';
    if (h < 18) return '傍晚';
    if (h < 23) return '夜晚';
    return '深夜';
  }
  function captureFirst() {
    if (NY.first) return;
    if (!isFirstWindow()) return;
    var audio = App.audio;
    if (!audio || audio.paused || audio.ended) return;
    if ((audio.currentTime || 0) < 10) return;
    var cur = App.current(); if (!cur) return;
    NY.first = {
      song: { id: cur.id, mid: cur.mid, src: cur.src, name: cur.name, artist: cur.artist || '', cover: cur.cover || '', dur: cur.dur || 0 },
      ts: Date.now(),
      no: 'FC-2027-000001',
      mood: moodOf(Date.now())
    };
    saveNy();
    if ($('#fcNy') && $('#fcNy').classList.contains('on') && NY.activeTab === 'first') renderNyBody();
  }
  function nyFirstHTML() {
    var f = NY.first;
    if (!f) {
      return '<div class="fc-ny-banner"><i>▣</i><div><b>新年第一首 · 2027 纪念票根</b>（01.01 — 01.03）<br>播放任意歌曲满 10 秒，自动记录新年第一条有效播放，生成带编号的纪念票根，永久保存在「我的新年记忆」。</div></div>' +
        '<div class="fc-ny-ticket-empty"><i>▣</i><b>还没有记录到新年第一首</b><small>去播放任意歌曲 10 秒以上，票根会自动生成并出现在这里。</small><div class="fc-ny-btn-row" style="justify-content:center"><button type="button" class="fc-ny-btn blue" data-act="goListen">去播放歌曲</button></div></div>';
    }
    var s = f.song || {};
    return '<div class="fc-ny-banner"><i>▣</i><div><b>新年第一首 · 2027 纪念票根</b><br>已记录到你的第一条有效播放，票根永久保存在本机「我的新年记忆」。</div></div>' +
      '<div class="fc-ny-ticket">' +
        '<div class="fc-ny-ticket-top"><span>2027 NEW YEAR FIRST PLAY</span><span>✦ FLUID CLOUD</span></div>' +
        '<div class="fc-ny-ticket-no">NO. ' + esc(f.no) + '</div>' +
        '<h3>' + esc(s.name || '未知歌曲') + '</h3>' +
        '<div class="ar">' + esc(s.artist || '未知歌手') + '</div>' +
        '<div class="fc-ny-ticket-line"></div>' +
        '<div class="fc-ny-ticket-row"><span>记录时间</span><b>' + esc(timeLabel(f.ts)) + '</b></div>' +
        '<div class="fc-ny-ticket-row"><span>心情关键词</span><b>' + esc(f.mood || moodOf(f.ts)) + '</b></div>' +
        '<div class="fc-ny-ticket-row"><span>保存位置</span><b>我的新年记忆</b></div>' +
      '</div>' +
      '<div class="fc-ny-btn-row">' +
        '<button type="button" class="fc-ny-btn primary" data-act="ticketPoster">保存纪念票根 9:16</button>' +
        '<button type="button" class="fc-ny-btn ghost" data-act="replayFirst">再听一遍</button>' +
      '</div>';
  }
  function saveTicketPoster() {
    var f = NY.first; if (!f) return;
    var s = f.song || {};
    makePoster({
      kicker: 'FLUID CLOUD · 2027 NEW YEAR FIRST PLAY',
      title: '2027 新年第一首纪念票根',
      big: s.name || '未知歌曲',
      lines: [
        s.artist ? '歌手：' + s.artist : '歌手：未知歌手',
        '编号：' + f.no,
        '时间：' + timeLabel(f.ts),
        '心情：' + (f.mood || moodOf(f.ts))
      ],
      footer: 'NO. ' + f.no + ' · 我的新年记忆'
    }, 'fluid-2027-first-ticket.png');
  }
  function replayFirst() {
    var f = NY.first; if (!f || !f.song) return;
    var s = f.song;
    App.playList([{
      id: s.id, mid: s.mid, src: s.src, name: s.name, artist: s.artist,
      album: '', cover: s.cover, dur: s.dur || 0
    }], 0);
    closeNy();
    setTimeout(function () {
      var pl = $('#player');
      if (pl && !pl.classList.contains('on')) {
        var mini = $('#mini');
        if (mini) mini.click();
      }
    }, 160);
    toast('正在播放：' + s.name);
  }

  /* ---------- 04 集五音 ---------- */
  function nyFiveHTML() {
    var n = badgeCount();
    var all = n >= 5;
    var tonesHtml = TONES.map(function (t) {
      var on = !!NY.badges[t.k];
      return '<div class="fc-ny-tone' + (on ? ' on' : '') + '"><div class="pc">' + t.k + '</div><small>' + esc(t.hint) + '</small></div>';
    }).join('');
    var tasksHtml = TONES.map(function (t) {
      var on = !!NY.badges[t.k];
      return '<div class="fc-ny-task' + (on ? ' done' : '') + '">' +
        '<span class="ic">' + (on ? '✓' : t.k) + '</span>' +
        '<span class="tx"><b>' + t.k + '音</b>' + esc(t.task) + '</span>' +
        '<span class="st">' + (on ? '已点亮' : '待完成') + '</span></div>';
    }).join('');
    var drawHtml = '';
    if (NY.draw) {
      drawHtml = '<div class="fc-ny-draw"><b>开年开运签 · 已抽取</b><small>签文已存入「我的新年记忆」，愿 2027 顺顺利利。</small>' +
        '<div class="fc-ny-prize"><i>✦</i><div><b>' + esc(NY.draw.prize) + '</b><small>' + esc(timeLabel(NY.draw.ts)) + ' 抽取</small></div></div></div>';
    } else {
      drawHtml = '<div class="fc-ny-draw"><b>开年开运签</b><small>' + (all ? '五音已集齐，可以抽签了。奖池含烟花播放器「星夜」限定皮肤、新年挂件、限定封面边框、7 天高音质体验券。' : '集齐宫、商、角、徵、羽五枚徽章即可抽签，还差 ' + (5 - n) + ' 枚。') + '</small>' +
        '<button type="button" class="fc-ny-btn ' + (all ? 'primary' : 'ghost') + '" data-act="draw"' + (all ? '' : ' aria-disabled="true"') + '>' + (all ? '✦ 抽开年开运签' : '还差 ' + (5 - n) + ' 枚五音') + '</button></div>';
    }
    return '<div class="fc-ny-banner"><i>♪</i><div><b>集五音 · 开年开运签</b>（01.01 — 01.10）<br>宫、商、角、徵、羽五音徽章，对应五件小事；每达成一件点亮一枚，集齐即可抽一次开年开运签。</div></div>' +
      '<div class="fc-ny-card">' +
        '<div class="fc-ny-card-h"><b>我的五音</b><small>' + n + ' / 5 已点亮</small></div>' +
        '<div class="fc-ny-five">' + tonesHtml + '</div>' +
        '<div class="fc-ny-prog"><span class="bar"><i style="width:' + (n / 5 * 100) + '%"></i></span><span>' + n + ' / 5</span></div>' +
        '<div class="fc-ny-card-h" style="margin-top:4px"><b>点亮任务</b><small>每项限点亮一次</small></div>' +
        tasksHtml +
        drawHtml +
      '</div>';
  }
  function doDraw() {
    if (NY.draw) return;
    if (badgeCount() < 5) { toast('五音还没集齐，还差 ' + (5 - badgeCount()) + ' 枚'); return; }
    var pool = PRIZES.slice();
    if (NY.lastPrize && pool.length > 1) pool = pool.filter(function (x) { return x !== NY.lastPrize; });
    var prize = pool[Math.floor(Math.random() * pool.length)];
    NY.draw = { prize: prize, ts: Date.now() };
    NY.lastPrize = prize;
    saveNy();
    renderNyBody();
    toast('抽中：' + prize);
  }

  /* ---------- 05 跨年歌单共创 ---------- */
  function coList() {
    var list = [];
    var rec = (App.S && App.S.recent) || [];
    if (rec.length >= 2) {
      rec.slice(0, 5).forEach(function (s, i) {
        list.push({
          id: 'recent_' + (s.id || s.mid || i), name: s.name, artist: s.artist || '',
          cover: s.cover || '', base: 2600 - i * 370, by: '我的最近播放'
        });
      });
    } else {
      list = SEED_CO.map(function (x) { return { id: x.id, name: x.name, artist: x.artist, cover: x.cover, base: x.base, by: x.by }; });
    }
    if (NY.rec) {
      list.unshift({
        id: NY.rec.id, name: NY.rec.name, artist: NY.rec.artist || '',
        cover: NY.rec.cover || '', base: 1, by: '我的推荐'
      });
    }
    list.forEach(function (x) { x.votes = (x.base || 0) + (Number(NY.extraVotes[x.id]) || 0); });
    list.sort(function (a, b) { return b.votes - a.votes; });
    return list;
  }
  function coVoteState() {
    var d = todayKey();
    if (NY.votesDay.d !== d) {
      NY.votesDay = { d: d, used: 0, ids: {} };
      saveNy();
    }
    return NY.votesDay;
  }
  function nyCoHTML() {
    var vs = coVoteState();
    var list = coList();
    var rows = list.map(function (s, i) {
      var voted = !!(vs.ids && vs.ids[s.id]);
      return '<div class="fc-ny-co">' +
        '<span class="rank">' + pad(i + 1) + '</span>' +
        '<div class="cv">' + coverHTML(s.cover, '♪') + '</div>' +
        '<div class="bd"><b>' + esc(s.name) + '</b><small>' + esc(s.artist || '') + (s.by ? ' · <em>' + esc(s.by) + '</em>' : '') + '</small></div>' +
        '<button type="button" class="fc-ny-vote' + (voted ? ' on' : '') + '" data-vote-id="' + esc(s.id) + '"' + (voted ? ' aria-disabled="true"' : '') + '><i>♥</i>' + s.votes + '</button>' +
      '</div>';
    }).join('');
    var form = NY.rec
      ? '<div class="fc-ny-song" style="margin-bottom:12px"><div class="cv">' + coverHTML(NY.rec.cover, '♪') + '</div><div class="mt"><b>' + esc(NY.rec.name) + '</b><small>' + esc(NY.rec.artist || '') + '</small></div><span class="tag">已推荐</span></div>'
      : '<div class="fc-ny-coform"><input id="nyCoName" maxlength="24" placeholder="歌名"><input id="nyCoArtist" maxlength="16" placeholder="歌手（选填）"><button type="button" class="fc-ny-btn blue sm" data-act="coAdd">推荐一首</button></div>';
    return '<div class="fc-ny-banner"><i>♡</i><div><b>跨年歌单共创 · 2027 第一张公共歌单</b>（01.01 — 01.05）<br>每人推荐 1 首「代表你的 2027」歌曲，每天 3 票；活动结束后 Top 50 自动组成公共歌单，推荐人署名。</div></div>' +
      '<div class="fc-ny-card">' +
        '<div class="fc-ny-card-h"><b>推荐一首代表你的 2027</b><small>每人 1 首 · 今日剩余 ' + Math.max(0, 3 - vs.used) + ' 票</small></div>' +
        form +
        '<div class="fc-ny-card-h" style="margin-top:4px"><b>实时共创榜</b><small>Top 50 活动后成单</small></div>' +
        rows +
      '</div>';
  }
  function addCoRec() {
    if (NY.rec) { toast('你已经推荐过一首，每人限 1 首'); return; }
    var n = $('#nyCoName'), a = $('#nyCoArtist');
    var name = n ? n.value.trim() : '', artist = a ? a.value.trim() : '';
    if (!name) { toast('先写下歌名'); if (n) n.focus(); return; }
    NY.rec = { id: 'mine_' + Date.now().toString(36), name: name.slice(0, 24), artist: artist.slice(0, 16), cover: '' };
    saveNy();
    renderNyBody();
    toast('已推荐：' + NY.rec.name);
  }
  function voteCo(id) {
    var vs = coVoteState();
    if (vs.ids && vs.ids[id]) { toast('这首歌今天已经支持过'); return; }
    if (vs.used >= 3) { toast('今日 3 票已投完，明天再来'); return; }
    NY.extraVotes[id] = (Number(NY.extraVotes[id]) || 0) + 1;
    vs.ids[id] = 1; vs.used++;
    saveNy();
    renderNyBody();
    toast('已投出第 ' + vs.used + ' / 3 票');
  }

  /* ---------- 通用事件 ---------- */
  function onNyBodyClick(e) {
    var wishBtn = e.target.closest('#nyWishBtn');
    if (wishBtn) { submitWish(); return; }
    var saveW = e.target.closest('[data-wish-save]');
    if (saveW) { saveWishCard(saveW.dataset.wishSave); return; }
    var vote = e.target.closest('[data-vote-id]');
    if (vote) { voteCo(vote.dataset.voteId); return; }
    var act = e.target.closest('[data-act]');
    if (!act) return;
    var a = act.dataset.act;
    if (a === 'goListen') {
      closeNy();
      var hb = document.querySelector('.tabbar button[data-v="home"]');
      if (hb) hb.click();
      toast('选一首歌开始播放，满 10 秒自动记录');
    } else if (a === 'reportPoster') saveReportPoster();
    else if (a === 'ticketPoster') saveTicketPoster();
    else if (a === 'replayFirst') replayFirst();
    else if (a === 'draw') doDraw();
    else if (a === 'coAdd') addCoRec();
  }
  function onNyBodyInput(e) {
    if (e.target && e.target.id === 'nyWishInput') {
      var v = e.target.value || '';
      var c = $('#nyWishCount'); if (c) c.textContent = v.length + '/24';
      NY.wishDraft = v; saveNy();
    }
  }

  /* ---------- 9:16 海报/票根/报告长图 ---------- */
  function wrapText(g, text, x, y, maxW, lh, maxLines) {
    var lines = [];
    String(text || '').split('\n').forEach(function (seg) {
      if (!seg) { lines.push(''); return; }
      var line = '';
      for (var i = 0; i < seg.length; i++) {
        var test = line + seg[i];
        if (g.measureText(test).width > maxW && line) { lines.push(line); line = seg[i]; }
        else line = test;
      }
      if (line) lines.push(line);
    });
    var out = lines.slice(0, maxLines || 99);
    for (var j = 0; j < out.length; j++) g.fillText(out[j], x, y + j * lh);
    return y + out.length * lh;
  }
  function makePoster(o, filename) {
    try {
      var W = 720, H = 1080;
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d');
      var grd = g.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#171b36'); grd.addColorStop(0.5, '#231a45'); grd.addColorStop(1, '#070a17');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      var glow = g.createRadialGradient(W * 0.82, H * 0.12, 0, W * 0.82, H * 0.12, 460);
      glow.addColorStop(0, 'rgba(255,77,109,.34)'); glow.addColorStop(1, 'rgba(255,77,109,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, H);
      var glow2 = g.createRadialGradient(W * 0.12, H * 0.9, 0, W * 0.12, H * 0.9, 520);
      glow2.addColorStop(0, 'rgba(123,97,255,.34)'); glow2.addColorStop(1, 'rgba(123,97,255,0)');
      g.fillStyle = glow2; g.fillRect(0, 0, W, H);
      for (var i = 0; i < 120; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.12 + Math.random() * 0.55).toFixed(2) + ')';
        g.beginPath(); g.arc(Math.random() * W, Math.random() * H * 0.8, Math.random() * 1.7 + 0.4, 0, 6.2832); g.fill();
      }
      /* 烟花线条装饰 */
      function firework(cx, cy, R, color) {
        g.strokeStyle = color; g.globalAlpha = 0.55; g.lineWidth = 2;
        for (var k = 0; k < 28; k++) {
          var a = k / 28 * Math.PI * 2;
          g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.28, cy + Math.sin(a) * R * 0.28);
          g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
        }
        g.globalAlpha = 0.9;
        for (var q = 0; q < 28; q++) {
          var a2 = q / 28 * Math.PI * 2;
          g.fillStyle = color; g.beginPath(); g.arc(cx + Math.cos(a2) * R, cy + Math.sin(a2) * R, 3, 0, 6.2832); g.fill();
        }
        g.globalAlpha = 1;
      }
      firework(W - 120, 150, 88, '#ffd166');
      firework(112, 240, 62, '#ff7aa2');
      g.fillStyle = 'rgba(255,255,255,.62)';
      g.font = '700 20px "Noto Sans SC", system-ui, sans-serif';
      g.fillText(o.kicker || 'FLUID CLOUD · 2027', 54, 86);
      g.fillStyle = '#ffffff';
      g.font = '900 48px "Noto Serif SC", Georgia, serif';
      wrapText(g, o.title || 'Fluid Cloud', 54, 190, W - 108, 60, 2);
      g.fillStyle = '#ffd166';
      g.font = '900 58px "Noto Serif SC", Georgia, serif';
      var y = wrapText(g, o.big || '', 54, 370, W - 108, 76, 5);
      g.fillStyle = 'rgba(255,255,255,.88)';
      g.font = '500 25px "Noto Sans SC", system-ui, sans-serif';
      var lines = o.lines || [];
      for (var j = 0; j < lines.length; j++) {
        y = wrapText(g, lines[j], 54, Math.max(y + 50, 520 + j * 46), W - 108, 36, 2) + 10;
      }
      g.strokeStyle = 'rgba(255,255,255,.2)'; g.setLineDash([8, 8]); g.beginPath();
      g.moveTo(54, H - 116); g.lineTo(W - 54, H - 116); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.font = '600 22px "Noto Sans SC", system-ui, sans-serif';
      g.fillText(o.footer || 'Fluid Cloud 2027 新年季', 54, H - 62);
      g.fillStyle = 'rgba(255,255,255,.4)';
      g.font = '700 20px "JetBrains Mono", monospace';
      g.textAlign = 'right'; g.fillText('2027', W - 54, H - 62); g.textAlign = 'left';
      c.toBlob(function (blob) {
        if (!blob) { toast('图片生成失败'); return; }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a'); a.href = url; a.download = filename || 'fluid-cloud-2027.png';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        toast('已保存 ' + (filename || '长图'));
      }, 'image/png');
    } catch (e) { toast('当前浏览器不支持生成图片'); }
  }

  /* ================= 听歌统计 / 新年第一首 / 五音 ================= */
  var STATS_KEY = 'fc3.listenStats';
  var stats = loadJSON(STATS_KEY, null) || { seconds: 0, plays: 0, songs: {}, artists: {} };
  if (!stats.songs) stats.songs = {};
  if (!stats.artists) stats.artists = {};
  var statsDirty = 0, sessionListen = 0, lastSongKey = '';
  function saveStats() { saveJSON(STATS_KEY, stats); statsDirty = 0; }
  function bindStats() {
    App.on('song', function (s) {
      if (!s) return;
      var key = (s.src || '') + ':' + (s.id || s.mid || s.name);
      if (lastSongKey && lastSongKey !== key) award('角');
      lastSongKey = key;
      if (FW.open) updateFwSong();
      if ($('#fcNy') && $('#fcNy').classList.contains('on') && NY.activeTab === 'wish') renderNyBody();
    });
    App.on('playing', function (on) {
      if (on) { stats.plays = (Number(stats.plays) || 0) + 1; statsDirty = 1; }
      if (FW.open) updateFwUI();
    });
    setInterval(function () {
      if (document.hidden) return;
      var audio = App.audio;
      if (!audio || audio.paused || audio.ended || !(audio.currentTime > 0)) return;
      stats.seconds = (Number(stats.seconds) || 0) + 1;
      sessionListen++;
      statsDirty++;
      var cur = App.current();
      if (cur) {
        var k = String(cur.id || cur.mid || cur.name);
        stats.songs[k] = (Number(stats.songs[k]) || 0) + 1;
        var ar = cur.artist || '';
        if (ar) stats.artists[ar] = (Number(stats.artists[ar]) || 0) + 1;
      }
      if (sessionListen >= 10) award('商');
      if (isFirstWindow() && (audio.currentTime || 0) >= 10) captureFirst();
      if (statsDirty >= 5) saveStats();
    }, 1000);
    window.addEventListener('pagehide', function () { if (statsDirty) saveStats(); });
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
    injectHomeEntry();
    buildNy();
    bindThemeLock();
    bindTransition();
    bindStats();
    /* 让 .fc-ny 与按钮等只在标准版有样式，Pro 即使复用脚本也会被 isStd 拦下 */
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.FluidStd2027 = {
    openNy: openNy, closeNy: closeNy, openFireworks: openFw, closeFireworks: closeFw,
    ny: function () { return NY; }, stats: function () { return stats; }
  };
})();
