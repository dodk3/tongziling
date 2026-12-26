/* Fluid Cloud TV · 遥控器 D-pad 空间焦点导航（不改业务逻辑） */
(function () {
  if (document.documentElement.getAttribute('data-tv') !== '1') return;
  var FOCUS = '.tv-focus';
  var SEL = 'button:not([disabled]), input:not([disabled]), select, textarea, a[href], .card, .row, .dt-list .row, .mini, .avatar, .chip, .tcard';
  var cur = null;

  function visible(el) {
    if (!el || el.disabled) return false;
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.06) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
    if (el.closest('[hidden]')) return false;
    return true;
  }
  function candidates() {
    var all = Array.prototype.slice.call(document.querySelectorAll(SEL));
    var list = [];
    all.forEach(function (el) {
      if (!visible(el)) return;
      /* 若子孙中已有可点按钮，卡片本身就不抢焦点（避免重复） */
      if (!/^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(el.tagName) && el.querySelector('button, input, a[href]') && !el.classList.contains('mini')) return;
      list.push(el);
    });
    return list;
  }
  function rect(el) { return el.getBoundingClientRect(); }
  function setFocus(el, scroll) {
    if (!el) return;
    if (cur && cur !== el) cur.classList.remove('tv-focus');
    cur = el;
    el.classList.add('tv-focus');
    if (scroll !== false) {
      try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); }
    }
  }
  function clearFocus() { if (cur) { cur.classList.remove('tv-focus'); cur = null; } }
  function current() {
    if (cur && document.body.contains(cur) && visible(cur)) return cur;
    clearFocus();
    return null;
  }
  function defaultFocus() {
    var on = document.querySelector('.view.on .grid .card, .view.on .rows .row, .view.on .dt-list .row, .view.on .card, #detail.on .row, #player.on .playbtn, .grid .card');
    if (on && visible(on)) return on;
    var tb = document.querySelector('.tabbar button.on');
    return tb && visible(tb) ? tb : null;
  }
  function move(dir) {
    var list = candidates();
    if (!list.length) return;
    var from = current();
    if (!from) { setFocus(defaultFocus() || list[0]); return; }
    var a = rect(from), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, bestScore = 1e12;
    list.forEach(function (el) {
      if (el === from) return;
      var b = rect(el), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var dx = bx - ax, dy = by - ay, score;
      if (dir === 'left') { if (dx > -8) return; score = -dx + Math.abs(dy) * 2.4 + (a.top < b.bottom && a.bottom > b.top ? 0 : 260); }
      else if (dir === 'right') { if (dx < 8) return; score = dx + Math.abs(dy) * 2.4 + (a.top < b.bottom && a.bottom > b.top ? 0 : 260); }
      else if (dir === 'up') { if (dy > -8) return; score = -dy + Math.abs(dx) * 2.4 + (a.left < b.right && a.right > b.left ? 0 : 260); }
      else { if (dy < 8) return; score = dy + Math.abs(dx) * 2.4 + (a.left < b.right && a.right > b.left ? 0 : 260); }
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best) setFocus(best);
  }
  function activate() {
    var el = current();
    if (!el) { el = defaultFocus(); if (el) setFocus(el); return; }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') { el.focus(); el.click(); return; }
    el.click();
    /* 点击后页面可能切换（进详情/开播放器）：延迟给新画面一个默认焦点 */
    setTimeout(function () {
      if (!cur || !document.body.contains(cur) || !visible(cur)) {
        clearFocus();
        var d = defaultFocus();
        if (d) setFocus(d);
      }
    }, 520);
  }
  function back() {
    var pop = document.getElementById('fcQPop');
    if (pop && pop.parentNode) { pop.parentNode.removeChild(pop); return true; }
    var p = document.getElementById('player');
    if (p && p.classList.contains('on')) { var c = document.getElementById('pClose'); if (c) c.click(); return true; }
    var det = document.getElementById('detail');
    if (det && det.classList.contains('on')) { var bk = document.getElementById('dtBack'); if (bk) bk.click(); return true; }
    var mask = document.querySelector('.sheet.on .mask, .v14-sheet.on .mask, .mask.on');
    if (mask) { mask.click(); return true; }
    var closed = document.querySelector('#player .lyr-set-pop:not([hidden])');
    if (closed) { closed.hidden = true; return true; }
    if (history.length > 1) history.back();
    return true;
  }
  function key(k) {
    if (k === 'up' || k === 'ArrowUp') move('up');
    else if (k === 'down' || k === 'ArrowDown') move('down');
    else if (k === 'left' || k === 'ArrowLeft') move('left');
    else if (k === 'right' || k === 'ArrowRight') move('right');
    else if (k === 'ok' || k === 'enter' || k === 'center') activate();
    else if (k === 'back') back();
  }
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    var editing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);
    if (editing) {
      if (e.key === 'Escape') { e.target.blur(); e.preventDefault(); }
      return;
    }
    var map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back', Backspace: 'back', GoBack: 'back', BrowserBack: 'back' };
    var k = map[e.key] || map[e.keyCode === 13 ? 'Enter' : e.keyCode === 27 ? 'Escape' : e.key];
    if (!k) return;
    e.preventDefault(); e.stopPropagation();
    key(k);
  }, true);

  /* 页面切换 / 弹层出现时把焦点拉回可见区域 */
  var timer = 0;
  function refocusSoon() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (!current()) { var d = defaultFocus(); if (d) setFocus(d, false); }
      else setFocus(current(), false);
    }, 360);
  }
  var mo = new MutationObserver(function () { refocusSoon(); });
  window.addEventListener('DOMContentLoaded', function () {
    try { mo.observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true }); } catch (e) {}
    setTimeout(function () { var d = defaultFocus(); if (d) setFocus(d, false); }, 1200);
  });
  if (document.readyState !== 'loading') { try { mo.observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true }); } catch (e) {} setTimeout(function () { var d = defaultFocus(); if (d) setFocus(d, false); }, 1200); }

  window.TV = { key: key, back: back, refocus: refocusSoon, move: move, activate: activate };
})();