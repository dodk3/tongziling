/* Fluid Cloud V19 · 样式切换中心（Style Studio）
   独立覆盖层：只负责挑选外观，切换交给 FluidStage.selectStyle；
   原版 #player、音频实例、队列与进度都不动。 */
(function () {
  'use strict';

  var KEY = 'fc.playerStyle';
  var MODES = [
    {
      id: 'classic', name: '原版', en: 'Classic',
      desc: '经典播放器布局，保留歌词、评论与全部原有控制。',
      components: ['Original Player'], img: 'assets/style-previews/classic.jpg?v=192', accent: '#b8c4ff'
    },
    {
      id: 'aurora', name: '流光', en: 'Aurora',
      desc: '原版三段式歌词布局，流光渐变随封面流动，暖金主光点缀。',
      components: ['LyricPlayer', 'MeshGradientRenderer'], img: 'assets/style-previews/aurora.jpg?v=192', accent: '#ffae78'
    },
    {
      id: 'titanium', name: '钛空', en: 'Titanium',
      desc: '原版三段式歌词布局，冷银金属场景与青蓝高光，细线控制台。',
      components: ['LyricPlayer', 'TitaniumRenderer'], img: 'assets/style-previews/titanium.jpg?v=192', accent: '#b6c6e8'
    },
    {
      id: 'prism', name: '幻彩', en: 'Prism',
      desc: '原版三段式歌词布局，专辑取色铺满全屏，幻彩渐变最抓眼。',
      components: ['LyricPlayer', 'PixiRenderer'], img: 'assets/style-previews/prism.jpg?v=192', accent: '#ff86bd'
    },
    {
      id: 'glass', name: '浮窗', en: 'Glass',
      desc: '原版三段式歌词布局，三段收进一整块毛玻璃浮窗卡片，通透有层次。',
      components: ['LyricPlayer', 'IsolationRenderer'], img: 'assets/style-previews/glass.jpg?v=192', accent: '#93d8ff'
    },
    {
      id: 'mono', name: '墨白', en: 'Mono',
      desc: '原版三段式歌词布局，去掉彩色装饰，只留黑白排版与墨色场景。',
      components: ['LyricPlayer'], img: 'assets/style-previews/mono.jpg?v=192', accent: '#f4f4f5'
    },
    {
      id: 'fireworks', name: '烟花', en: 'Fireworks',
      desc: '2027 城市夜空舞台，烟花随节奏绽放，可点屏幕燃放。',
      components: ['Fireworks Stage'], img: 'assets/style-previews/fireworks.jpg?v=192', accent: '#ffd166'
    }
  ];

  var layer = null;
  var selected = 'classic';
  var closingTimer = 0;
  var imgTimer = 0;

  function normalize(v) {
    if (v === 'vinyl-v14') return 'aurora';
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === v) return v;
    return 'classic';
  }
  function currentMode() {
    var v = '';
    try { v = localStorage.getItem(KEY) || ''; } catch (e) {}
    return normalize(v);
  }
  function metaOf(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i];
    return MODES[0];
  }
  function indexOf(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return i;
    return 0;
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function chipsHTML(list) {
    return (list || []).map(function (c) { return '<span class="fsc-chip">' + c + '</span>'; }).join('');
  }

  function build() {
    if (layer) return layer;
    layer = document.createElement('section');
    layer.id = 'fcStyleCenter';
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', '播放器样式');
    layer.setAttribute('tabindex', '-1');
    layer.innerHTML =
      '<div class="fsc-shell">' +
        '<header class="fsc-head">' +
          '<div class="fsc-brand">' +
            '<span class="fsc-brand-mark">✦</span>' +
            '<div><small>FLUID STYLE STUDIO</small><b>播放器样式</b></div>' +
          '</div>' +
          '<div class="fsc-head-right">' +
            '<span class="fsc-now">当前 <b data-fsc-now>原版</b></span>' +
            '<button type="button" class="fsc-close" aria-label="关闭样式中心">' +
              '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>' +
            '</button>' +
          '</div>' +
        '</header>' +
        '<div class="fsc-content">' +
          '<div class="fsc-preview" data-fsc-preview>' +
            '<div class="fsc-preview-bg" aria-hidden="true">' +
              '<span data-fsc-bgword>CLASSIC</span>' +
              '<i class="fsc-orb fsc-orb-a"></i><i class="fsc-orb fsc-orb-b"></i>' +
              '<i class="fsc-spot"></i>' +
            '</div>' +
            '<div class="fsc-phone">' +
              '<span class="fsc-phone-pill"></span>' +
              '<div class="fsc-phone-screen">' +
                '<img class="fsc-phone-img" data-fsc-img alt="样式预览">' +
                '<span class="fsc-phone-glare"></span>' +
              '</div>' +
            '</div>' +
            '<div class="fsc-preview-caption">' +
              '<div class="fsc-pd-top"><span class="fsc-pd-index" data-fsc-index>01</span><span class="fsc-pd-en" data-fsc-en>CLASSIC</span></div>' +
              '<h3 data-fsc-name>原版</h3>' +
              '<p data-fsc-desc></p>' +
              '<div class="fsc-chips" data-fsc-chips></div>' +
            '</div>' +
          '</div>' +
          '<div class="fsc-side">' +
            '<div class="fsc-side-head"><span>全部样式</span><small data-fsc-count>' + MODES.length + ' 种</small></div>' +
            '<div class="fsc-list" role="radiogroup" aria-label="可选样式">' +
              MODES.map(function (m, i) {
                return '<button type="button" class="fsc-item" role="radio" aria-checked="false" data-mode="' + m.id + '" style="--fsc-i:' + i + ';--fsc-item-accent:' + m.accent + '">' +
                  '<span class="fsc-item-idx">' + pad(i + 1) + '</span>' +
                  '<span class="fsc-item-main"><b>' + m.name + '<em>正在使用</em></b><small>' + m.en + ' · ' + m.components.join(' + ') + '</small></span>' +
                  '<span class="fsc-item-dot"></span>' +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<footer class="fsc-foot">' +
          '<div class="fsc-foot-tip"><kbd>←</kbd><kbd>→</kbd><span>选择</span><kbd>↵</kbd><span>应用</span><i></i><span>共用同一个播放内核，不中断歌曲</span></div>' +
          '<button type="button" class="fsc-apply" data-fsc-apply><span data-fsc-apply-txt>完成</span></button>' +
        '</footer>' +
      '</div>';
    document.body.appendChild(layer);

    layer.addEventListener('click', function (e) {
      if (e.target.closest('.fsc-close')) { close(); return; }
      var item = e.target.closest('.fsc-item');
      if (item) { select(item.dataset.mode); return; }
      if (e.target.closest('[data-fsc-apply]')) apply();
    });

    layer.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'Enter' && e.target === layer) { e.preventDefault(); apply(); }
    });
    document.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') { close(); return; }
      if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.fsc-list')) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); apply(); }
    });

    var preview = layer.querySelector('[data-fsc-preview]');
    preview.addEventListener('pointermove', function (e) {
      var r = preview.getBoundingClientRect();
      var x = (e.clientX - r.left) / Math.max(1, r.width) * 100;
      var y = (e.clientY - r.top) / Math.max(1, r.height) * 100;
      preview.style.setProperty('--mx', x + '%');
      preview.style.setProperty('--my', y + '%');
    });
    preview.addEventListener('pointerleave', function () {
      preview.style.setProperty('--mx', '50%');
      preview.style.setProperty('--my', '42%');
    });

    MODES.forEach(function (m) { var im = new Image(); im.src = m.img; });
    return layer;
  }

  function isOpen() { return !!(layer && layer.classList.contains('show')); }
  function step(dir) {
    var i = indexOf(selected);
    var next = (i + dir + MODES.length) % MODES.length;
    select(MODES[next].id);
  }

  function paintPreview(animate) {
    if (!layer) return;
    var m = metaOf(selected);
    var i = indexOf(selected);
    layer.style.setProperty('--fsc-accent', m.accent);
    var preview = layer.querySelector('[data-fsc-preview]');
    if (preview) preview.style.setProperty('--fsc-accent', m.accent);
    var img = layer.querySelector('[data-fsc-img]');
    var texts = {
      '[data-fsc-bgword]': m.en.toUpperCase(),
      '[data-fsc-index]': pad(i + 1) + ' / ' + pad(MODES.length),
      '[data-fsc-en]': m.en.toUpperCase(),
      '[data-fsc-name]': m.name,
      '[data-fsc-desc]': m.desc
    };
    Object.keys(texts).forEach(function (sel) {
      var node = layer.querySelector(sel);
      if (node) node.textContent = texts[sel];
    });
    var chips = layer.querySelector('[data-fsc-chips]');
    if (chips) chips.innerHTML = chipsHTML(m.components);
    if (img && img.getAttribute('src') !== m.img) {
      img.classList.add('is-swapping');
      clearTimeout(imgTimer);
      imgTimer = setTimeout(function () {
        img.src = m.img;
        img.classList.remove('is-swapping');
      }, 90);
    }
    if (animate && img && img.animate) {
      try {
        img.animate(
          [{ opacity: .2, transform: 'translateY(10px) scale(.97)' }, { opacity: 1, transform: 'none' }],
          { duration: 360, easing: 'cubic-bezier(.2,.85,.25,1)' }
        );
      } catch (e) {}
    }
  }

  function paint() {
    if (!layer) return;
    var cur = currentMode();
    paintPreview(false);
    layer.querySelectorAll('.fsc-item').forEach(function (item) {
      var on = item.dataset.mode === selected;
      item.classList.toggle('on', on);
      item.classList.toggle('is-current', item.dataset.mode === cur);
      item.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var now = layer.querySelector('[data-fsc-now]');
    if (now) now.textContent = metaOf(cur).name;
    var btn = layer.querySelector('[data-fsc-apply]');
    var txt = layer.querySelector('[data-fsc-apply-txt]');
    var same = selected === cur;
    if (btn) btn.classList.toggle('is-done', same);
    if (txt) txt.textContent = same ? '完成' : '使用「' + metaOf(selected).name + '」';
  }

  function select(mode) {
    mode = normalize(mode);
    if (mode === selected) { paint(); return; }
    selected = mode;
    paint();
    paintPreview(true);
    var on = layer.querySelector('.fsc-item.on');
    if (on && on.scrollIntoView && innerWidth < 761) {
      try { on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
    }
  }

  function open() {
    build();
    selected = currentMode();
    clearTimeout(closingTimer);
    paint();
    layer.classList.add('show');
    layer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('fc-style-open');
    try { layer.focus({ preventScroll: true }); } catch (e) {}
  }

  function close() {
    if (!layer) return;
    layer.classList.remove('show');
    layer.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('fc-style-open');
  }

  function apply() {
    var mode = selected;
    if (mode === currentMode()) { close(); return; }
    try {
      if (window.FluidStage && FluidStage.selectStyle) FluidStage.selectStyle(mode);
      else localStorage.setItem(KEY, mode);
    } catch (e) {}
    var btn = layer && layer.querySelector('[data-fsc-apply]');
    if (btn) btn.classList.add('is-applied');
    paint();
    clearTimeout(closingTimer);
    closingTimer = setTimeout(close, 220);
  }

  /* 烟花播放器顶栏补一个「样式」入口，不替换原按钮 */
  function injectFireworksEntry() {
    var fw = document.getElementById('fcFw');
    if (!fw || fw.querySelector('#fcFwStyle')) return;
    var top = fw.querySelector('.fc-fw-top');
    if (!top) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fc-fw-icon';
    btn.id = 'fcFwStyle';
    btn.textContent = '样式';
    btn.setAttribute('aria-label', '选择播放器样式');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      open();
    });
    var closeBtn = top.querySelector('#fcFwClose');
    top.insertBefore(btn, closeBtn || null);
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      build();
      injectFireworksEntry();
      if ('MutationObserver' in window) {
        new MutationObserver(function () { injectFireworksEntry(); })
          .observe(document.body, { childList: true, subtree: false });
      }
    }, 400);
  });

  /* 原版顶栏里的烟花按钮被直接点击时，同步样式偏好（捕获阶段，避免被按钮自身 stopPropagation 拦掉） */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#btnFireworks');
    if (!b) return;
    if (window.FluidStage && FluidStage.selectStyle) FluidStage.selectStyle('fireworks');
    else { try { localStorage.setItem(KEY, 'fireworks'); } catch (err) {} }
  }, true);

  window.FluidStyleCenter = {
    open: open,
    close: close,
    select: select,
    apply: apply,
    mode: currentMode,
    modes: MODES.map(function (m) { return m.id; })
  };
})();
