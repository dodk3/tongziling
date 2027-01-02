/* Fluid Cloud · 首页情绪树洞站内覆盖层（不改动播放内核） */
(function () {
  'use strict';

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
