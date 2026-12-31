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

  /* ================= 烟花播放器 ================= */
  var FW = {
    open: false, wrap: null, canvas: null, ctx: null, w: 0, h: 0, dpr: 1,
    parts: [], rockets: [], flashes: [], stars: [],
    raf: 0, lastFrame: 0, lastAuto: 0, lastUI: 0, count: 0,
    auto: true, type: 'all', low: false, startedAt: 0
  };
  var FW_TYPES = ['peony', 'gold', 'heart', 'ring'];
  var FW_COLORS = ['#ffd166', '#ffb020', '#ff4d6d', '#ff7aa2', '#a78bfa', '#7b61ff', '#4cc9f0', '#ffffff'];
  var FW_RGB = {
    '#ffd166': '255,209,102', '#ffb020': '255,176,32', '#ff4d6d': '255,77,109',
    '#ff7aa2': '255,122,162', '#a78bfa': '167,139,250', '#7b61ff': '123,97,255',
    '#4cc9f0': '76,201,240', '#ffffff': '255,255,255'
  };
  function fwRgb(c) { return FW_RGB[c] || '255,255,255'; }
  function pickArr(a) { return a[Math.floor(Math.random() * a.length)]; }
  function fwMax() { return FW.low ? 180 : 480; }
  function buildFireworks() {
    if (FW.wrap) return;
    FW.low = (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
    var el = document.createElement('div');
    el.className = 'fc-fw'; el.id = 'fcFw';
    el.innerHTML =
      '<canvas id="fcFwCanvas"></canvas>' +
      '<div class="fc-fw-vig"></div>' +
      '<div class="fc-fw-ui">' +
        '<div class="fc-fw-top">' +
          '<div class="fc-fw-brand"><span class="mark">✦</span><div><b>烟花播放器</b><small>FLUID FIREWORKS · 2027</small></div></div>' +
          '<div class="fc-fw-badge" id="fcFwCount">已燃放 0</div>' +
          '<button type="button" class="fc-fw-icon on" id="fcFwAuto" aria-pressed="true">自动</button>' +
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
          '<div class="fc-fw-tip">轻点夜空手动燃放 · 退出自动恢复原主题与播放进度</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    FW.wrap = el;
    FW.canvas = $('#fcFwCanvas', el);
    FW.ctx = FW.canvas.getContext('2d');
    $('#fcFwClose', el).addEventListener('click', closeFw);
    $('#fcFwPlay', el).addEventListener('click', function () {
      App.toggle();
      setTimeout(updateFwUI, 80);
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
    });
    FW.canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      launchAt(e.clientX, e.clientY);
    });
    window.addEventListener('resize', function () { if (FW.open) resizeFw(); });
    document.addEventListener('visibilitychange', function () {
      if (!FW.open) return;
      if (document.hidden) stopFwLoop(); else { FW.lastFrame = performance.now(); startFwLoop(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && FW.open) closeFw();
    });
  }
  function resizeFw() {
    FW.w = window.innerWidth; FW.h = window.innerHeight;
    FW.dpr = Math.min(window.devicePixelRatio || 1, FW.low ? 1.25 : 2);
    FW.canvas.width = Math.floor(FW.w * FW.dpr);
    FW.canvas.height = Math.floor(FW.h * FW.dpr);
    FW.ctx.setTransform(FW.dpr, 0, 0, FW.dpr, 0, 0);
    var count = FW.low ? 44 : 84, arr = [];
    for (var i = 0; i < count; i++) {
      arr.push({
        x: Math.random() * FW.w, y: Math.random() * FW.h * 0.86,
        r: 0.5 + Math.random() * 1.3, phase: Math.random() * 6.28,
        speed: 0.0007 + Math.random() * 0.0012
      });
    }
    FW.stars = arr;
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
    FW.parts = []; FW.rockets = []; FW.flashes = [];
    resizeFw();
    updateFwSong(); updateFwUI(); updateFwCount();
    startFwLoop();
    award('羽');
    /* 初开时先放三束不同花型，画面不空 */
    if (!reduceMotion()) {
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.32, FW.h * 0.34, 'peony'); }, 160);
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.68, FW.h * 0.28, 'heart'); }, 460);
      setTimeout(function () { if (FW.open) launchAt(FW.w * 0.5, FW.h * 0.22, 'ring'); }, 760);
    }
  }
  function closeFw() {
    if (!FW.open) return;
    stopFwLoop();
    FW.open = false;
    FW.wrap.classList.remove('on');
    html.classList.remove('fc-fw-open');
    FW.parts = []; FW.rockets = []; FW.flashes = [];
  }
  function startFwLoop() {
    if (FW.raf) return;
    FW.raf = requestAnimationFrame(fwLoop);
  }
  function stopFwLoop() {
    if (FW.raf) { cancelAnimationFrame(FW.raf); FW.raf = 0; }
  }
  function launchAt(x, y, type) {
    var ty = type || (FW.type === 'all' ? pickArr(FW_TYPES) : FW.type);
    var sx = x + (Math.random() * 36 - 18);
    FW.rockets.push({
      x: sx, y: FW.h + 8, tx: x, ty: Math.max(44, y),
      vx: (x - sx) / 34, vy: (y - (FW.h + 8)) / 34,
      type: ty, age: 0, dur: 28 + Math.floor(Math.random() * 8),
      color: ty === 'gold' ? '#ffd166' : ty === 'heart' ? '#ff7aa2' : ty === 'ring' ? '#a78bfa' : pickArr(FW_COLORS)
    });
  }
  function explode(x, y, type, color) {
    FW.count++;
    updateFwCount();
    var baseColor = color || pickArr(FW_COLORS);
    if (type === 'heart') baseColor = pickArr(['#ff4d6d', '#ff7aa2', '#ffd166']);
    if (type === 'gold') baseColor = pickArr(['#ffd166', '#ffb020', '#fff0c2']);
    if (type === 'ring') baseColor = pickArr(['#4cc9f0', '#a78bfa', '#ffffff', '#ffd166']);
    FW.flashes.push({ x: x, y: y, r: 0, max: type === 'ring' ? 140 : 110, life: 1, color: baseColor });
    var maxParts = fwMax();
    var room = maxParts - FW.parts.length;
    if (room <= 0) return;
    var n = FW.low ? 42 : (type === 'heart' ? 96 : type === 'ring' ? 64 : 88);
    n = Math.min(n, room);
    for (var i = 0; i < n; i++) {
      var ang, sp, vx, vy, c = baseColor;
      if (type === 'heart') {
        var t = (i / n) * Math.PI * 2;
        var hx = 16 * Math.pow(Math.sin(t), 3);
        var hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        var sc = (0.25 + Math.random() * 0.04);
        vx = hx * sc; vy = hy * sc;
        if (Math.random() < 0.22) { vx *= 0.45; vy *= 0.45; }
        c = pickArr(['#ff4d6d', '#ff7aa2', '#ffd166']);
      } else if (type === 'ring') {
        ang = (i / n) * Math.PI * 2 + Math.random() * 0.05;
        sp = (i % 2 ? 3.9 : 2.5) + Math.random() * 0.35;
        vx = Math.cos(ang) * sp; vy = Math.sin(ang) * sp;
        c = pickArr(['#4cc9f0', '#a78bfa', '#ffffff', '#ffd166']);
      } else if (type === 'gold') {
        ang = -Math.PI * (0.1 + Math.random() * 0.8);
        sp = 1.6 + Math.random() * 3.6;
        vx = Math.cos(ang) * sp + (Math.random() - 0.5) * 0.8;
        vy = Math.sin(ang) * sp * 0.7 + 0.4;
        c = pickArr(['#ffd166', '#ffb020', '#fff0c2']);
      } else {
        ang = Math.random() * Math.PI * 2;
        sp = Math.pow(Math.random(), 0.55) * 4.6 + 0.4;
        vx = Math.cos(ang) * sp; vy = Math.sin(ang) * sp;
      }
      FW.parts.push({
        x: x, y: y, px: x, py: y, vx: vx, vy: vy,
        g: type === 'gold' ? 0.052 : 0.036,
        drag: type === 'gold' ? 0.988 : 0.972,
        life: type === 'gold' ? (FW.low ? 70 : 112) : (type === 'ring' ? 62 : 72 + Math.random() * 26),
        max: type === 'gold' ? 112 : 92,
        size: type === 'gold' ? 1.7 : (FW.low ? 1.8 : 2.0 + Math.random() * 1.1),
        rgb: fwRgb(c), trail: type === 'gold' && !FW.low,
        tw: Math.random() * 6.28
      });
    }
  }
  function stepFw(now, dt) {
    var f = Math.min(2.2, dt / 16.67);
    /* 自动燃放：播放中约 0.7s 一束；暂停时放慢到 2.6s 一束 */
    if (FW.auto && !reduceMotion()) {
      var audio = App.audio;
      var playing = !!(audio && !audio.paused && !audio.ended);
      var interval = playing ? 650 + Math.random() * 220 : 2500;
      if (!FW.lastAuto) FW.lastAuto = now - interval * 0.5;
      if (now - FW.lastAuto >= interval) {
        FW.lastAuto = now;
        var tx = FW.w * (0.14 + Math.random() * 0.72);
        var ty = FW.h * (0.1 + Math.random() * 0.42);
        launchAt(tx, ty, FW.type === 'all' ? null : FW.type);
        if (playing && Math.random() < 0.24) {
          setTimeout(function () {
            if (FW.open) launchAt(FW.w * (0.18 + Math.random() * 0.64), FW.h * (0.12 + Math.random() * 0.34), FW.type === 'all' ? null : FW.type);
          }, 130 + Math.random() * 120);
        }
      }
    }
    /* 火箭升空 */
    for (var i = FW.rockets.length - 1; i >= 0; i--) {
      var r = FW.rockets[i];
      r.age += f;
      r.x += r.vx * f; r.y += r.vy * f; r.vy += 0.025 * f;
      if (FW.low) {
        if (Math.random() < 0.5) FW.parts.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: 0, vy: 0.3, g: 0, drag: 1, life: 14, max: 14, size: 1.2, rgb: fwRgb(FW_COLORS[0]), trail: false, tw: 0 });
      } else {
        FW.parts.push({ x: r.x + (Math.random() - 0.5) * 2, y: r.y, px: r.x, py: r.y + 2, vx: (Math.random() - 0.5) * 0.3, vy: 0.4, g: 0.02, drag: 0.98, life: 18, max: 18, size: 1.1, rgb: fwRgb(r.color), trail: false, tw: 0 });
      }
      if (r.age >= r.dur || r.y <= r.ty) {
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
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g * f;
      p.x += p.vx * f; p.y += p.vy * f;
      p.life -= f;
      if (p.life <= 0 || p.x < -60 || p.x > FW.w + 60 || p.y > FW.h + 60) FW.parts.splice(j, 1);
    }
    for (var k = FW.flashes.length - 1; k >= 0; k--) {
      var fl = FW.flashes[k];
      fl.r += (fl.max - fl.r) * 0.2 * f;
      fl.life -= 0.075 * f;
      if (fl.life <= 0) FW.flashes.splice(k, 1);
    }
  }
  function drawFw(now) {
    var ctx = FW.ctx, w = FW.w, h = FW.h;
    ctx.clearRect(0, 0, w, h);
    /* 夜空星点 */
    ctx.globalCompositeOperation = 'source-over';
    for (var s = 0; s < FW.stars.length; s++) {
      var st = FW.stars[s];
      var a = 0.22 + 0.3 * (0.5 + 0.5 * Math.sin(now * st.speed + st.phase));
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 6.2832); ctx.fill();
    }
    /* 爆炸闪光 */
    ctx.globalCompositeOperation = 'lighter';
    for (var k = 0; k < FW.flashes.length; k++) {
      var fl = FW.flashes[k];
      var g = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, Math.max(8, fl.r));
      g.addColorStop(0, 'rgba(' + fwRgb(fl.color) + ',' + (0.36 * fl.life).toFixed(3) + ')');
      g.addColorStop(0.45, 'rgba(' + fwRgb(fl.color) + ',' + (0.12 * fl.life).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(fl.x, fl.y, Math.max(8, fl.r), 0, 6.2832); ctx.fill();
    }
    /* 火箭 */
    for (var i = 0; i < FW.rockets.length; i++) {
      var r = FW.rockets[i];
      ctx.strokeStyle = 'rgba(' + fwRgb(r.color) + ',.65)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - r.vx * 2.6, r.y - r.vy * 2.6); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath(); ctx.arc(r.x, r.y, 2.2, 0, 6.2832); ctx.fill();
    }
    /* 粒子 */
    for (var j = 0; j < FW.parts.length; j++) {
      var p = FW.parts[j];
      var lifeK = Math.max(0, Math.min(1, p.life / p.max));
      var alpha = p.tw ? lifeK * (0.7 + 0.3 * Math.sin(p.tw + now * 0.03)) : lifeK;
      if (p.trail && !FW.low) {
        ctx.strokeStyle = 'rgba(' + p.rgb + ',' + (alpha * 0.78).toFixed(3) + ')';
        ctx.lineWidth = p.size * 0.85;
        ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(' + p.rgb + ',' + alpha.toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.2832); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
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
