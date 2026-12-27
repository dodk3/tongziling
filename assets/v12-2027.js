/* ============================================================
   V12.0 · 2027 开篇 · 播放器增强（前端）
   1) 歌词样式：流光 / 心象 / 浮名 / 群唱 / 云阶 / 极简（参考 Folia 视觉模式）
   2) 音质选择：标准 / 较高 / 极高 / 无损 / Hi-Res + 自动策略
   只加表现层与设置，不改动播放器原有按钮位置与播放引擎行为。
   ============================================================ */
(function () {
  'use strict';
  var LS_STYLE = 'fc3.lyrStyle', LS_Q = 'fc3.quality';

  function rd(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function rdJ(k, d) { try { var v = JSON.parse(rd(k, '')); return v && typeof v === 'object' ? Object.assign({}, d, v) : Object.assign({}, d); } catch (e) { return Object.assign({}, d); } }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ============ 1. 歌词样式 ============ */
  var STYLES = [
    { id: 'luminous',  name: '流光 LUMINOUS',  desc: '逐字高亮 + 中心冷光，默认、最耐看', pv: 'p1' },
    { id: 'mindscape', name: '心象 MINDSCAPE', desc: '衬线字 + 暖金情绪色雾',             pv: 'p2' },
    { id: 'fume',      name: '浮名 FUME',      desc: '重字 + 景深几何后景',               pv: 'p3' },
    { id: 'cappella',  name: '群唱 CAPPELLA',  desc: '斜体衬线 + 对唱引号，适合合唱',     pv: 'p4' },
    { id: 'cloudstep', name: '云阶 CLOUDSTEP', desc: '更大字号 + 上下阶梯渐隐',           pv: 'p5' },
    { id: 'minimal',   name: '极简 MINIMAL',   desc: '纯色细字，不要任何光效',            pv: 'p6' }
  ];
  var Lyr = {
    state: rdJ(LS_STYLE, { id: 'luminous', auto: true }),
    isWide: function () { try { return window.matchMedia('(min-width: 900px) and (pointer: fine)').matches; } catch (e) { return false; } },
    resolved: function () {
      if (!this.state.auto) return this.state.id;
      /* 按设备自动：手机 / 触屏用流光，电脑宽屏用浮名 */
      if (this.isWide() && this.state.id === 'luminous' && !this._picked) return 'fume';
      return this.state.id;
    },
    current: function () { return STYLES.filter(function (s) { return s.id === this.resolved(); }, this)[0] || STYLES[0]; },
    apply: function () {
      var r = this.resolved();
      document.documentElement.setAttribute('data-fc-lyr', r);
      var box = $('#lyrBox'); if (box) box.setAttribute('data-fc-style', r);
      var btn = $('#lqStyle'); if (btn) { btn.classList.remove('on'); btn.title = '歌词样式 · ' + (this.current().name); }
      var lab = $('#lyrSetStyleName'); if (lab) lab.textContent = this.current().name;
      try { window.dispatchEvent(new CustomEvent('fc:lyrstyle', { detail: r })); } catch (e) {}
    },
    set: function (id) {
      if (!STYLES.some(function (s) { return s.id === id; })) return;
      this.state.id = id; this._picked = true; wr(LS_STYLE, JSON.stringify(this.state)); this.apply();
    },
    setAuto: function (on) {
      this.state.auto = !!on; if (on) this._picked = false; wr(LS_STYLE, JSON.stringify(this.state)); this.apply();
    }
  };

  /* ============ 2. 音质选择 ============ */
  var TIERS = [
    { id: 'standard', name: '标准',   br: 128000, label: '128 kbps · MP3',              sub: '约 3.2 MB/首', tag: '' },
    { id: 'higher',   name: '较高',   br: 192000, label: '192 kbps · MP3',              sub: '约 4.8 MB/首', tag: '' },
    { id: 'extreme',  name: '极高',   br: 320000, label: '320 kbps · MP3',              sub: '约 8.1 MB/首 · 网易云 / QQ 均有', tag: '推荐' },
    { id: 'lossless', name: '无损 FLAC', br: 999000, label: 'FLAC 16bit / 48kHz',         sub: '约 38.2 MB/首 · 需音源无损权限', tag: 'VIP' },
    { id: 'hires',    name: 'Hi-Res', br: 999000,   label: '24bit / 192kHz',            sub: '仅部分曲目有资源 · 接入音源 Hi-Res 时启用', tag: '仅部分曲目', dis: true }
  ];
  var Q = {
    cfg: rdJ(LS_Q, { tier: 'extreme', autoWifi: true, autoWeak: true, dlFollow: true }),
    tier: function (id) { return TIERS.filter(function (t) { return t.id === id; })[0] || TIERS[2]; },
    /* 当前网络类型：wifi / cellular / unknown */
    netType: function () {
      var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      var t = c && c.type ? String(c.type) : '';
      if (t === 'wifi' || t === 'ethernet') return 'wifi';
      if (/^cellular|^\d+g$/.test(t)) return 'cellular';
      return 'unknown';
    },
    /* 业务上的生效档位：受弱网 / Wi-Fi 自动策略影响 */
    effective: function () {
      var info = window.App && App.netInfo ? App.netInfo() : { weak: false };
      var net = this.netType();
      if (this.cfg.autoWeak && info.weak) return 'higher';
      if (this.cfg.autoWifi && net === 'wifi' && !info.weak && this.cfg.tier !== 'hires') return 'lossless';
      return this.cfg.tier;
    },
    effectiveBr: function () { return this.tier(this.effective()).br; },
    /* 徽章文字：S.br 是实际码率（kbps 数值），与设置档位取较高可信者 */
    badge: function (actualBr, src) {
      /* 以当前选择/生效档位为准展示，实际码率只用于「取不到所选档位」时的降级提示 */
      var eff = this.effective();
      var br = actualBr || 0;
      if (eff === 'hires') return 'Hi-Res';
      if (eff === 'lossless') return (br > 0 && br < 320) ? '较高' : '无损 FLAC';
      if (eff === 'extreme') {
        if (br > 0 && br < 160) return '标准';
        if (br > 0 && br < 256) return '较高';
        return 'HQ极高';
      }
      if (eff === 'higher') return (br > 0 && br < 160) ? '标准' : '较高';
      return '标准';
    },
    set: function (tier) {
      if (!TIERS.some(function (t) { return t.id === tier; })) return;
      this.cfg.tier = tier; this.save();
      /* 清掉取流缓存，下一首 / 重播立即按新档位取流 */
      try {
        if (window.App && App.invalidateURL) { var cur = App.current && App.current(); if (cur) App.invalidateURL(cur); }
      } catch (e) {}
      try { if (App.S) App.S._fcQ = 1; } catch (e) {}
      toast('已切换为 ' + this.tier(tier).name + (tier === 'lossless' ? ' · 38.2 MB/首' : ''));
    },
    save: function () { wr(LS_Q, JSON.stringify(this.cfg)); },
    toggle: function (k) { this.cfg[k] = !this.cfg[k]; this.save(); try { window.dispatchEvent(new CustomEvent('fc:quality', { detail: this.cfg })); } catch (e) {} }
  };
  window.FCQuality = Q;

  /* ============ 通用 UI ============ */
  var toastEl = null, toastT = 0;
  function toast(txt) {
    if (!toastEl) {
      toastEl = document.createElement('div'); toastEl.className = 'fc12-toast';
      toastEl.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></i><span></span>';
      document.body.appendChild(toastEl);
    }
    $('span', toastEl).textContent = txt;
    toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
  }
  var maskEl = null;
  function closeSheet() {
    if (!maskEl) return;
    maskEl.classList.remove('on');
    setTimeout(function () { if (maskEl && maskEl.parentNode) { maskEl.parentNode.removeChild(maskEl); maskEl = null; } }, 260);
  }
  function openSheet(html) {
    closeSheet();
    var m = document.createElement('div'); m.className = 'fc12-mask';
    m.innerHTML = '<div class="fc12-sheet" role="dialog" aria-modal="true"><div class="fc12-grab"></div>' + html + '</div>';
    document.body.appendChild(m);
    requestAnimationFrame(function () { requestAnimationFrame(function () { m.classList.add('on'); }); });
    m.addEventListener('click', function (e) { if (e.target === m) closeSheet(); });
    maskEl = m;
    return m;
  }

  function openLyricSheet() {
    var cur = Lyr.current().id;
    var html = '<div class="fc12-h"><b>歌词样式</b><span>即时生效 · 自动记忆</span></div>' +
      STYLES.map(function (s) {
        return '<button type="button" class="fc12-opt' + (s.id === cur ? ' on' : '') + '" data-fc-lyr="' + s.id + '">' +
          '<span class="fc12-pv ' + s.pv + '"><i></i><i></i><i></i></span>' +
          '<span class="fc12-ot"><b>' + s.name + (s.id === 'luminous' ? ' <em>默认</em>' : '') + '</b><span>' + s.desc + '</span></span>' +
          '<span class="fc12-rd"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span></button>';
      }).join('') +
      '<div class="fc12-sep"></div>' +
      '<div class="fc12-row"><div><b>按设备自动选样式</b><small>手机用流光 · 电脑宽屏用浮名</small></div><button type="button" class="fc12-sw' + (Lyr.state.auto ? ' on' : '') + '" id="fc12Auto"></button></div>' +
      '<div class="fc12-note">只改变歌词的表现样式，不改动播放器界面与按钮位置；逐字歌词引擎与时间轴保持原样。</div>';
    var m = openSheet(html);
    m.addEventListener('click', function (e) {
      var opt = e.target.closest('.fc12-opt[data-fc-lyr]');
      if (opt) {
        Lyr.set(opt.getAttribute('data-fc-lyr'));
        $$('.fc12-opt', m).forEach(function (x) { x.classList.toggle('on', x === opt); });
        return;
      }
      if (e.target.closest('#fc12Auto')) { Lyr.setAuto(!Lyr.state.auto); e.target.closest('#fc12Auto').classList.toggle('on', Lyr.state.auto); }
    });
  }

  var qOutsideHandler = null;
  function closeQualityPop() {
    var p = document.getElementById('fcQPop');
    if (p) p.parentNode && p.parentNode.removeChild(p);
    if (qOutsideHandler) { document.removeEventListener('pointerdown', qOutsideHandler, true); qOutsideHandler = null; }
  }
  /* 播放页音质徽章 → 轻量小卡片（VoiceHub 式，就地切换，不做大弹层） */
  function openQualitySheet() {
    if (document.getElementById('fcQPop')) { closeQualityPop(); return; }
    var anchor = document.querySelector('#pBadges [data-badge="q"]');
    var cur = Q.cfg.tier;
    var rows = [
      { id: 'standard', name: '标准', spec: '128k' },
      { id: 'higher',   name: '较高', spec: '192k' },
      { id: 'extreme',  name: '极高', spec: '320k' },
      { id: 'lossless', name: '无损', spec: 'FLAC' }
    ];
    var pop = document.createElement('div');
    pop.id = 'fcQPop'; pop.className = 'fc12-qpop'; pop.setAttribute('role', 'menu');
    pop.innerHTML = '<div class="fc12-qh">音质</div>' + rows.map(function (t) {
      var on = t.id === cur;
      return '<button type="button" class="fc12-qopt' + (on ? ' on' : '') + '" role="menuitemradio" aria-checked="' + on + '" data-fc-q="' + t.id + '">' +
        '<span class="qck"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span>' +
        '<b>' + t.name + '</b><small>' + t.spec + '</small></button>';
    }).join('');
    document.body.appendChild(pop);
    var r = anchor ? anchor.getBoundingClientRect() : null;
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var left = r ? Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), window.innerWidth - pw - 8) : (window.innerWidth - pw) / 2;
    var top = r ? Math.max(8, r.top - ph - 10) : 120;
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
    requestAnimationFrame(function () { pop.classList.add('on'); });
    pop.addEventListener('click', function (e) {
      var opt = e.target.closest('.fc12-qopt[data-fc-q]');
      if (!opt) return;
      e.stopPropagation();
      Q.set(opt.getAttribute('data-fc-q'));
      try { App.emit && App.emit('meta', App.S); } catch (er) {}
      closeQualityPop();
    });
    qOutsideHandler = function (e) {
      var p = document.getElementById('fcQPop');
      if (!p) return;
      if (p.contains(e.target)) return;
      if (e.target.closest && e.target.closest('#pBadges [data-badge="q"]')) return;
      closeQualityPop();
    };
    setTimeout(function () { document.addEventListener('pointerdown', qOutsideHandler, true); }, 0);
  }

  /* ============ 挂载：歌词快捷栏加「样」按钮 ============ */
  function mountLyricBtn() {
    var quick = $('.lyr-quick');
    if (quick && !$('#lqStyle')) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'lqStyle'; b.className = 'fc12-lq'; b.title = '歌词样式'; b.textContent = '样';
      b.addEventListener('click', function (e) { e.stopPropagation(); openLyricSheet(); });
      quick.appendChild(b);
    }
    var pop = $('#lyrSetPop');
    if (pop && !$('#lyrSetStyleRow')) {
      var row = document.createElement('div');
      row.className = 'ls-row'; row.id = 'lyrSetStyleRow';
      row.innerHTML = '<span class="ls-label">歌词样式</span><button type="button" class="fc12-mini" id="lyrSetStyleBtn" style="border:0;border-radius:9px;padding:6px 10px;background:rgba(255,255,255,.12);color:#fff;font-size:12px;cursor:pointer"><span id="lyrSetStyleName">流光 LUMINOUS</span> ▾</button>';
      pop.insertBefore(row, pop.firstChild);
      $('#lyrSetStyleBtn').addEventListener('click', function (e) { e.stopPropagation(); try { pop.hidden = true; } catch (er) {} openLyricSheet(); });
    }
  }

  /* 点击播放页音质徽章 → 音质选择面板（捕获阶段拦截，不触发旧的气泡） */
  document.addEventListener('click', function (e) {
    var q = e.target.closest && e.target.closest('#pBadges [data-badge="q"]');
    if (q) {
      e.stopPropagation(); e.preventDefault();
      openQualitySheet();
    }
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeSheet(); closeQualityPop(); } });

  function boot() {
    mountLyricBtn();
    Lyr.apply();
    /* 徽章高亮：无损档加一层描边色 */
    var badges = $('#pBadges');
    if (badges) {
      new MutationObserver(function () {
        var q = badges.querySelector('[data-badge="q"]');
        if (q) q.classList.toggle('fc12-lossless', /无损|Hi-Res/.test(q.textContent));
      }).observe(badges, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  /* 页面里的模块可能晚一点渲染播放器：再兜底两次 */
  setTimeout(boot, 800); setTimeout(boot, 2200);

  window.FC2027 = { Lyr: Lyr, Quality: Q, openLyricSheet: openLyricSheet, openQualitySheet: openQualitySheet, toast: toast };
})();