/* ============================================================
   Fluid Cloud · 2027.0 「白昼 × 夜航」 — v27-2027.js
   只做前端表现层：开机动画、场景布局、主题令牌、空图/闪屏修复。
   不修改 App 播放器、歌词、登录、搜索等业务逻辑。
   ============================================================ */
(function () {
  'use strict';
  if (window.Fluid27 && window.Fluid27.installed) return;

  var root = document.documentElement;
  var skin = root.getAttribute('data-skin') === 'pro' ? 'pro' : 'std';
  var VERSION = '27.0';
  var LS_SCENE = 'fc.scene';
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
  var lowEnd = reduceMotion || (conn && conn.saveData) || (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function storeGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function storeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- 0. 旧启动层清理（修复多套 splash 叠加、闪屏、卡启动） ---------- */
  var oldSplash = document.getElementById('splash');
  if (oldSplash && oldSplash.parentNode) oldSplash.parentNode.removeChild(oldSplash);
  // 历史上可能残留的旧版启动节点
  $$('.b12-cv,.b12-veil,.b12-mid,.b12-foot,.b9-cv,.b115-cv').forEach(function (n) {
    if (n && n.parentNode && !n.closest('#fc27Boot')) n.parentNode.removeChild(n);
  });

  /* ---------- 1. 开机动画 2027 ---------- */
  var params = new URLSearchParams(location.search);
  var noBoot = params.get('noboot') === '1' || params.get('noboot') === 'true';
  var bootEl = null, bootClosed = false, bootTimer = 0, bootCleanTimer = 0;

  function bootMarkup() {
    var pro = skin === 'pro';
    return '' +
      '<div class="fb-paper" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="fb-pro" aria-hidden="true"><div class="fb-stars"></div><div class="fb-beams"><i></i><i></i><i></i><i></i></div><div class="fb-ring"></div></div>' +
      '<div class="fb-core">' +
        '<div class="fb-mark"></div>' +
        '<div class="fb-word">Fluid Cloud' + (pro ? ' <em>PRO</em>' : '') + '</div>' +
        '<div class="fb-sub">' + (pro ? '夜航 2027 · Flow, two ways.' : '白昼 2027 · 每一次打开，都是新的一天') + '</div>' +
      '</div>' +
      '<div class="fb-foot"><span class="fb-ver">V 27.0 · 2027</span><div class="fb-track"><i></i></div><span class="fb-en">' + (pro ? 'TUNING THE NIGHT' : 'FLUID CLOUD MUSIC') + '</span></div>' +
      '<button class="fb-skip" type="button" aria-label="跳过开机动画">跳过</button>';
  }

  function cleanupBoot() {
    if (bootEl && bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);
    bootEl = null;
    try { document.dispatchEvent(new CustomEvent('fc27:booted')); } catch (e) {}
  }

  function closeBoot(skipped) {
    if (bootClosed || !bootEl) return;
    bootClosed = true;
    clearTimeout(bootTimer);
    if (bootEl.classList.contains('lite')) {
      bootEl.classList.add('out');
      bootCleanTimer = setTimeout(cleanupBoot, 420);
      return;
    }
    bootEl.classList.remove('play');
    bootEl.classList.add('done');
    bootCleanTimer = setTimeout(function () {
      if (bootEl) bootEl.classList.add('out');
      bootCleanTimer = setTimeout(cleanupBoot, 620);
    }, skipped ? 90 : 150);
  }

  function playBoot() {
    if (bootEl) cleanupBoot();
    bootClosed = false;
    bootEl = document.createElement('div');
    bootEl.id = 'fc27Boot';
    bootEl.setAttribute('role', 'dialog');
    bootEl.setAttribute('aria-label', 'Fluid Cloud 2027 开机动画');
    bootEl.innerHTML = bootMarkup();
    if (lowEnd) bootEl.classList.add('lite');
    document.body.appendChild(bootEl);
    // 跳过按钮 + 点击任意位置跳过（0.45s 后允许）
    var canSkip = false;
    setTimeout(function () { canSkip = true; }, 350);
    bootEl.addEventListener('click', function (e) {
      if (!canSkip) return;
      if (e && e.target && e.target.closest && e.target.closest('.fb-skip')) e.preventDefault();
      closeBoot(true);
    });
    function onKey(e) {
      if (!canSkip) return;
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { closeBoot(true); }
    }
    document.addEventListener('keydown', onKey, { once: true, passive: true });

    if (lowEnd) {
      bootTimer = setTimeout(cleanupBoot, 1100);
      // 让隐藏后的键盘监听自然失效
      setTimeout(function () { bootClosed = true; }, 1150);
      return;
    }
    // 触发重排后再播放，兼容旧 WebView
    void bootEl.offsetWidth;
    bootEl.classList.add('play');
    var dur = skin === 'pro' ? 2480 : 2280;
    bootTimer = setTimeout(function () { closeBoot(false); }, dur);
  }

  if (!noBoot) {
    if (document.body) playBoot();
    else document.addEventListener('DOMContentLoaded', playBoot, { once: true });
  }
  // 清理旧样式未覆盖的 #splash（防止任何后续脚本重新插入）
  try {
    new MutationObserver(function () {
      var sp = document.getElementById('splash');
      if (sp && sp.parentNode) sp.parentNode.removeChild(sp);
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  /* ---------- 2. 场景布局 ---------- */
  var SCENES = {
    commute: { name: '通勤路上', code: 'COMMUTE', desc: '大播放键 / 单列卡片 / 拇指区操作', badge: '通勤模式 · 单指可达' },
    study:   { name: '晚自习',   code: 'STUDY',   desc: '隐藏推荐流 / 突出潮汐与时间胶囊', badge: '自习模式 · 专注 45:00' },
    night:   { name: '深夜睡前', code: 'NIGHT',   desc: '暖色纸灯 / 降低亮度 / 30 分钟后停止', badge: '深夜模式 · 30 分钟后停止' },
    rain:    { name: '雨天雾天', code: 'RAIN',    desc: '潮汐电台置顶 / 冰蓝光场', badge: '雨天雾天 · 潮汐优先' },
    'class': { name: '上课中',   code: 'CLASS',   desc: 'ClassIsland 顶栏胶囊 / 自动暂停', badge: 'ClassIsland 上课中 · 已自动暂停' }
  };
  var SCENE_KEYS = ['commute', 'study', 'night', 'rain', 'class'];
  var scenePref = storeGet(LS_SCENE) || 'auto';
  var bannerEl = null, sceneBtn = null, sheetEl = null;

  function currentHour() { return new Date().getHours(); }

  function tideIsWet() {
    var txt = '';
    var tc = document.getElementById('tideCard');
    if (tc) txt = tc.textContent || '';
    if (!txt) {
      var city = document.getElementById('tcCity');
      if (city) txt = city.textContent || '';
    }
    return /雨|雾|雪|storm|rain|fog|snow/i.test(txt);
  }

  function resolveAuto() {
    var h = currentHour();
    if (h >= 23 || h < 6) return 'night';
    if (h >= 9 && h < 17) return 'study';
    if ((h >= 6 && h < 9) || (h >= 17 && h < 19)) return 'commute';
    if (tideIsWet()) return 'rain';
    return 'study';
  }

  function paintBanner() {
    if (!bannerEl) return;
    var pref = root.getAttribute('data-fc-scene-mode') === 'auto' ? 'auto' : 'manual';
    var scene = root.getAttribute('data-fc-scene');
    var meta = SCENES[scene];
    if (!meta) return;
    var txt = bannerEl.querySelector('.fc27-scene-txt');
    var mode = bannerEl.querySelector('.fc27-scene-mode');
    if (txt) txt.textContent = meta.badge;
    if (mode) mode.textContent = (pref === 'auto' ? 'AUTO' : 'MANUAL') + ' · ' + meta.code;
  }

  function applyScene(pref, opts) {
    opts = opts || {};
    if (pref !== 'auto' && !SCENES[pref]) pref = 'auto';
    scenePref = pref;
    if (!opts.silent) storeSet(LS_SCENE, pref);
    var resolved = pref === 'auto' ? resolveAuto() : pref;
    root.setAttribute('data-fc-scene', resolved);
    root.setAttribute('data-fc-scene-mode', pref === 'auto' ? 'auto' : 'manual');
    paintBanner();
    if (sceneBtn) {
      sceneBtn.classList.toggle('auto', pref === 'auto');
      sceneBtn.classList.toggle('on', pref !== 'auto');
      sceneBtn.setAttribute('aria-label', '切换场景，当前：' + SCENES[resolved].name + (pref === 'auto' ? '（自动）' : ''));
      sceneBtn.setAttribute('title', '场景 · ' + SCENES[resolved].name);
    }
    if (sheetEl) {
      $$('.fc27-sc-item', sheetEl).forEach(function (b) {
        var v = b.getAttribute('data-fc-scene-pick');
        b.classList.toggle('on', v === pref);
      });
    }
    try { window.dispatchEvent(new CustomEvent('fc27:scene', { detail: { pref: pref, scene: resolved } })); } catch (e) {}
    return resolved;
  }

  function labelHomeSections() {
    var home = document.getElementById('v-home');
    if (!home) return;
    var pairs = [['hotPl', 'hot'], ['newRow', 'new'], ['recentBox', 'recent'], ['tideCard', 'tide'], ['timeCard', 'time']];
    pairs.forEach(function (p) {
      var el = document.getElementById(p[0]);
      if (!el) return;
      var prev = el.previousElementSibling;
      if (prev && prev.classList && prev.classList.contains('sec')) prev.setAttribute('data-fc-sec', p[1]);
    });
  }

  function buildSceneUI() {
    // 场景按钮：插在主题按钮前（.hd 里）
    var hd = $('.hd');
    if (hd && !document.getElementById('fc27SceneBtn')) {
      sceneBtn = document.createElement('button');
      sceneBtn.id = 'fc27SceneBtn';
      sceneBtn.type = 'button';
      sceneBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/><circle cx="12" cy="12" r="2.4"/></svg>';
      var themeBtn = document.getElementById('btnTheme') || document.getElementById('liTheme');
      if (themeBtn && themeBtn.parentNode === hd) hd.insertBefore(sceneBtn, themeBtn);
      else hd.appendChild(sceneBtn);
      sceneBtn.addEventListener('click', openSceneSheet);
    }
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.className = 'fc27-scene-banner';
      bannerEl.id = 'fc27SceneBanner';
      bannerEl.innerHTML = '<i></i><span class="fc27-scene-txt"></span><span class="fc27-scene-mode"></span>';
      document.body.appendChild(bannerEl);
    }
    if (!sheetEl) {
      sheetEl = document.createElement('div');
      sheetEl.id = 'fc27SceneSheet';
      var list = SCENE_KEYS.map(function (k) {
        var m = SCENES[k];
        return '<button type="button" class="fc27-sc-item" data-fc-scene-pick="' + k + '">' +
          '<em style="--c:' + ({ commute: '#4C6FFF', study: '#9C8CFF', night: '#FFB86B', rain: '#6ED6FF', 'class': '#FF6B7A' }[k]) + '"><i></i>' + m.code + '</em>' +
          '<b>' + m.name + '</b><small>' + m.desc + '</small></button>';
      }).join('');
      sheetEl.innerHTML =
        '<div class="fc27-sc-mask" data-fc27-close></div>' +
        '<div class="fc27-sc-panel" role="dialog" aria-label="切换场景布局">' +
          '<div class="fc27-sc-h"><div><b>场景布局</b><small>同一套界面，五种信息排布；只改前端布局，不改播放业务。</small></div><button type="button" class="fc27-sc-x" data-fc27-close aria-label="关闭">✕</button></div>' +
          '<div class="fc27-sc-list">' +
            '<button type="button" class="fc27-sc-item auto" data-fc-scene-pick="auto"><em style="--c:#10131A"><i></i>AUTO</em><b>自动（按时间 / 天气）</b><small>23–6 深夜 · 9–17 自习 · 通勤早晚高峰</small></button>' +
            list +
          '</div>' +
          '<div class="fc27-sc-foot">场景会立即改变首页布局、迷你播放条和强调色；随时可切回自动。Pro 版保持深 / 浅双主题与零绿色。</div>' +
        '</div>';
      document.body.appendChild(sheetEl);
      sheetEl.addEventListener('click', function (e) {
        if (e.target.closest('[data-fc27-close]')) { closeSceneSheet(); return; }
        var pick = e.target.closest('[data-fc-scene-pick]');
        if (pick) {
          applyScene(pick.getAttribute('data-fc-scene-pick'));
          closeSceneSheet();
        }
      });
    }
  }

  function openSceneSheet() {
    if (!sheetEl) buildSceneUI();
    if (sheetEl) sheetEl.classList.add('on');
  }
  function closeSceneSheet() { if (sheetEl) sheetEl.classList.remove('on'); }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSceneSheet();
  });

  /* ---------- 3. 主题 / PWA 细节修复 ---------- */
  function syncThemeColor() {
    var theme = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) return;
    var scene = root.getAttribute('data-fc-scene');
    var color = theme === 'light' ? (skin === 'pro' ? '#F2F3F8' : '#F5F7FB') : (scene === 'night' && skin === 'std' ? '#0E0D14' : '#0B0E16');
    m.setAttribute('content', color);
  }

  function fixEmptyImages() {
    $$('img').forEach(function (img) {
      var src = img.getAttribute('src');
      if (src == null || src === '' || src === 'null' || src === 'undefined') {
        img.style.display = 'none';
        img.setAttribute('data-fc27-empty', '1');
        // 占位透明像素：JS 之后写入真实 src 会自动覆盖，避免浏览器裂图与空 src 报错
        img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      }
    });
  }

  function decorateStandard() {
    if (skin !== 'std') return;
    var brandSmall = $('.brand small');
    if (brandSmall && /^(V|v)\d/.test((brandSmall.textContent || '').trim())) brandSmall.textContent = '2027';
    var hero = $('#v-home .hero');
    if (hero && !hero.querySelector('.v27-kicker')) {
      var k = document.createElement('div');
      k.className = 'v27-kicker';
      k.textContent = 'FLUID CLOUD · 2027 · 白昼 DAYBREAK';
      var h2 = hero.querySelector('h2');
      if (h2) hero.insertBefore(k, h2); else hero.insertBefore(k, hero.firstChild);
    }
  }

  function start() {
    var qScene = params.get('scene');
    if (qScene && (qScene === 'auto' || SCENES[qScene])) scenePref = qScene;
    buildSceneUI();
    decorateStandard();
    labelHomeSections();
    applyScene(scenePref, { silent: true });
    syncThemeColor();
    fixEmptyImages();

    // 主题切换、场景变化时同步状态栏颜色
    try {
      new MutationObserver(function () { syncThemeColor(); paintBanner(); })
        .observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-skin', 'data-fc-scene'] });
    } catch (e) {}

    // 首页内容变化时重新标注分区（潮汐卡/时间胶囊异步插入）
    var home = document.getElementById('v-home');
    if (home && window.MutationObserver) {
      var markTimer = 0;
      new MutationObserver(function () {
        if (markTimer) return;
        markTimer = setTimeout(function () { markTimer = 0; labelHomeSections(); }, 120);
      }).observe(home, { childList: true, subtree: false });
    }
    // 空图清理（延迟几次，覆盖异步渲染）
    setTimeout(fixEmptyImages, 1200);
    setTimeout(fixEmptyImages, 3600);

    // 自动场景每分钟重算一次；潮汐卡更新后也重算
    setInterval(function () {
      if (scenePref === 'auto') applyScene('auto', { silent: true });
    }, 60000);
    var tide = document.getElementById('tideCard');
    if (tide && window.MutationObserver) {
      var tideTimer = 0;
      new MutationObserver(function () {
        if (scenePref !== 'auto' || tideTimer) return;
        tideTimer = setTimeout(function () { tideTimer = 0; applyScene('auto', { silent: true }); }, 900);
      }).observe(tide, { childList: true, subtree: true });
    }
    // 跨标签页同步场景
    window.addEventListener('storage', function (e) {
      if (e.key === LS_SCENE && e.newValue) applyScene(e.newValue, { silent: true });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();

  /* ---------- 4. 对外 API（仅表现层） ---------- */
  window.Fluid27 = {
    installed: true,
    version: VERSION,
    setScene: function (s) { return applyScene(s); },
    getScene: function () { return root.getAttribute('data-fc-scene'); },
    openScenes: openSceneSheet,
    replayBoot: playBoot
  };
})();
