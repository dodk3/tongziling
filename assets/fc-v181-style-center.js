/* Fluid Cloud V18.1 · 样式中心增强层
   只改造现有样式 sheet 的展示，不接管播放、不重写选择逻辑。 */
(function () {
  'use strict';

  var META = {
    classic: {
      name: '原版',
      desc: '歌词、评论与全部控制',
      preview: '<span class="fv181-pv fv181-pv-classic"><i class="c-cover">残</i><i class="c-l1"></i><i class="c-l2"></i></span>'
    },
    'vinyl-v14': {
      name: '黑胶',
      desc: '暖金唱机与左对齐歌词',
      preview: '<span class="fv181-pv fv181-pv-vinyl"><i class="v-disc"></i><i class="v-arm"></i></span>'
    },
    fireworks: {
      name: '烟花',
      desc: '城市夜景沉浸播放场景',
      preview: '<span class="fv181-pv fv181-pv-fire"><i class="f-dot f-d1"></i><i class="f-dot f-d2"></i><i class="f-dot f-d3"></i><i class="f-fw"></i><i class="f-fw f-fw2"></i><i class="f-city"></i></span>'
    }
  };

  var CHECK = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';

  function enhanceSheet(sheet) {
    if (!sheet || sheet.dataset.fv181Center === '1') return;
    var buttons = sheet.querySelectorAll('[data-style]');
    if (!buttons.length) return;

    sheet.dataset.fv181Center = '1';
    sheet.classList.add('fv181-center');

    var title = sheet.querySelector('.fv-sheet-title');
    if (title) {
      title.classList.add('fv181-title');
      title.innerHTML =
        '<span class="fv181-title-row">' +
          '<span><b>播放器样式</b><small>切换不会中断当前歌曲、队列和进度</small></span>' +
          '<span class="fv181-title-badge">FLUID PLAYER</span>' +
        '</span>';
    }

    var grid = document.createElement('div');
    grid.className = 'fv181-grid';

    buttons.forEach(function (btn) {
      var mode = btn.dataset.style;
      var meta = META[mode] || {
        name: btn.querySelector('b') ? btn.querySelector('b').textContent : mode,
        desc: btn.querySelector('span') ? btn.querySelector('span').textContent : '',
        preview: '<span class="fv181-pv fv181-pv-classic"></span>'
      };

      btn.classList.add('fv181-card');

      var oldName = btn.querySelector('b');
      var oldDesc = btn.querySelector('span:not(.fv181-check)');
      if (oldName) oldName.textContent = meta.name;
      if (oldDesc) oldDesc.textContent = meta.desc;

      if (!btn.querySelector('.fv181-thumb')) {
        var thumb = document.createElement('span');
        thumb.className = 'fv181-thumb';
        thumb.innerHTML = meta.preview;
        btn.insertBefore(thumb, btn.firstChild);
      }

      if (!btn.querySelector('.fv181-check')) {
        var check = document.createElement('i');
        check.className = 'fv181-check';
        check.innerHTML = CHECK;
        btn.appendChild(check);
      }

      grid.appendChild(btn);
    });

    sheet.appendChild(grid);
  }

  function scan() {
    document.querySelectorAll('#fv14 .fv-sheet').forEach(enhanceSheet);
  }

  scan();
  document.addEventListener('DOMContentLoaded', scan);
  window.addEventListener('fc:boot-done', function () { setTimeout(scan, 300); });

  if ('MutationObserver' in window) {
    var observer = new MutationObserver(function () { scan(); });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  /* 情绪树洞使用站内覆盖层打开，避免跳页中断主播放器。 */
  var shelterLayer = null;
  var shelterFrame = null;

  function closeShelter() {
    if (!shelterLayer) return;
    shelterLayer.classList.remove('show');
    document.body.classList.remove('fc-shelter-open');
    setTimeout(function () {
      if (shelterFrame && !shelterLayer.classList.contains('show')) {
        shelterFrame.src = 'about:blank';
      }
    }, 240);
  }

  function openShelter(href) {
    if (!shelterLayer) {
      shelterLayer = document.createElement('div');
      shelterLayer.id = 'fcShelterLayer';
      shelterLayer.setAttribute('aria-hidden', 'true');
      shelterFrame = document.createElement('iframe');
      shelterFrame.title = 'Fluid Cloud 情绪树洞';
      shelterFrame.loading = 'lazy';
      shelterLayer.appendChild(shelterFrame);
      document.body.appendChild(shelterLayer);
    }
    var url = href + (href.indexOf('?') >= 0 ? '&' : '?') + 'embed=1';
    if (shelterFrame.src.indexOf('shelter.html') < 0) shelterFrame.src = url;
    shelterLayer.classList.add('show');
    shelterLayer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('fc-shelter-open');
  }

  document.addEventListener('click', function (e) {
    var entry = e.target.closest && e.target.closest('.fc-sh-entry');
    if (!entry) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openShelter(entry.href);
  });

  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'fc-shelter-close') closeShelter();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && shelterLayer && shelterLayer.classList.contains('show')) closeShelter();
  });
})();
