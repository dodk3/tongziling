/* Fluid Cloud V18.2 · 播放器样式中心
   独立覆盖层：只负责选择外观，实际切换交给 FluidVinylV14.selectStyle，
   原版播放器 #player、音频实例、队列与播放进度都不动。 */
(function () {
  'use strict';

  var KEY = 'fc.playerStyle';
  var MODES = [
    {
      id: 'classic', name: '原版', desc: '经典播放器 · 歌词 / 评论 / 全部控制',
      img: 'assets/style-previews/classic.jpg'
    },
    {
      id: 'vinyl-v14', name: '黑胶', desc: '暖金唱机 · 拍立得封套与左对齐歌词',
      img: 'assets/style-previews/vinyl.jpg'
    },
    {
      id: 'fireworks', name: '烟花', desc: '城市夜空 · 随节奏绽放的沉浸舞台',
      img: 'assets/style-previews/fireworks.jpg'
    }
  ];

  var layer = null;
  var selected = 'classic';
  var closingTimer = 0;

  function currentMode() {
    var v = '';
    try { v = localStorage.getItem(KEY) || ''; } catch (e) {}
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === v) return v;
    return 'classic';
  }
  function modeName(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i].name;
    return '原版';
  }

  function build() {
    if (layer) return layer;
    layer = document.createElement('section');
    layer.id = 'fcStyleCenter';
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', '播放器样式');
    layer.innerHTML =
      '<div class="fsc-panel">' +
        '<header class="fsc-head">' +
          '<button type="button" class="fsc-back" aria-label="返回播放器">←</button>' +
          '<div class="fsc-title"><b>播放器样式</b><small>选择喜欢的播放外观，歌曲、队列与进度不会中断</small></div>' +
          '<span class="fsc-now">当前<b data-fsc-now>原版</b></span>' +
        '</header>' +
        '<div class="fsc-body">' +
          '<div class="fsc-grid" role="radiogroup" aria-label="可选样式">' +
            MODES.map(function (m) {
              return '<button type="button" class="fsc-card" role="radio" aria-checked="false" data-mode="' + m.id + '">' +
                '<span class="fsc-shot">' +
                  '<img src="' + m.img + '" alt="' + m.name + '样式预览" loading="lazy" decoding="async">' +
                  '<i class="fsc-check">✓</i>' +
                '</span>' +
                '<span class="fsc-meta">' +
                  '<b>' + m.name + '<em>正在使用</em></b>' +
                  '<small>' + m.desc + '</small>' +
                '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<footer class="fsc-foot">' +
          '<span class="fsc-tip">与原版共用同一个播放内核，切换样式不会重载歌曲</span>' +
          '<button type="button" class="fsc-apply" data-fsc-apply>完成</button>' +
        '</footer>' +
      '</div>';
    document.body.appendChild(layer);

    layer.addEventListener('click', function (e) {
      if (e.target.closest('.fsc-back')) { close(); return; }
      var card = e.target.closest('.fsc-card');
      if (card) { select(card.dataset.mode); return; }
      if (e.target.closest('[data-fsc-apply]')) apply();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) close();
    });
    return layer;
  }

  function isOpen() { return !!(layer && layer.classList.contains('show')); }

  function centerActive() {
    if (!layer) return;
    var grid = layer.querySelector('.fsc-grid');
    var on = layer.querySelector('.fsc-card.on');
    if (!grid || !on || grid.scrollWidth <= grid.clientWidth + 4) return;
    var gr = grid.getBoundingClientRect();
    var cr = on.getBoundingClientRect();
    grid.scrollLeft += (cr.left - gr.left) - (gr.width - cr.width) / 2;
  }

  function paint() {
    if (!layer) return;
    var cur = currentMode();
    layer.querySelectorAll('.fsc-card').forEach(function (c) {
      var on = c.dataset.mode === selected;
      c.classList.toggle('on', on);
      c.classList.toggle('is-current', c.dataset.mode === cur);
      c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var now = layer.querySelector('[data-fsc-now]');
    if (now) now.textContent = modeName(cur);
    var btn = layer.querySelector('[data-fsc-apply]');
    if (btn) btn.textContent = selected === cur ? '完成' : '使用该样式';
  }

  function select(mode) {
    if (!mode) return;
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === mode) { selected = mode; break; }
    paint();
    if (isOpen()) requestAnimationFrame(centerActive);
  }

  function open() {
    build();
    selected = currentMode();
    clearTimeout(closingTimer);
    paint();
    layer.classList.add('show');
    layer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('fc-style-open');
    requestAnimationFrame(function () { requestAnimationFrame(centerActive); });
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
    /* 先在覆盖层背后切换目标场景，再淡出覆盖层，避免露出空白/旧画面 */
    try {
      if (window.FluidVinylV14 && FluidVinylV14.selectStyle) {
        FluidVinylV14.selectStyle(mode);
      } else {
        localStorage.setItem(KEY, mode);
      }
    } catch (e) {}
    paint();
    clearTimeout(closingTimer);
    closingTimer = setTimeout(close, 180);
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

  /* 原版顶栏里的烟花按钮被直接点击时，同步样式偏好 */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#btnFireworks');
    if (!b) return;
    if (window.FluidVinylV14 && FluidVinylV14.selectStyle) {
      FluidVinylV14.selectStyle('fireworks');
    } else {
      try { localStorage.setItem(KEY, 'fireworks'); } catch (err) {}
    }
  }, true);

  window.FluidStyleCenter = {
    open: open,
    close: close,
    select: select,
    mode: currentMode
  };
})();
