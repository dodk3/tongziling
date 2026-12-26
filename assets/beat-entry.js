/* Fluid Beat 首页入口卡：插在 Fluid Studio 卡片之后（标准版 / Pro 通用） */
(function () {
  'use strict';
  function inject() {
    if (document.getElementById('beatCard')) return true;
    var anchor = document.getElementById('studioCard') || document.getElementById('offlineCard') || document.getElementById('timeCard') || document.getElementById('tideCard');
    if (!anchor || !anchor.parentNode) return false;
    var a = document.createElement('a');
    a.id = 'beatCard';
    a.className = 'beat-home';
    a.href = 'beat.html';
    a.setAttribute('aria-label', '进入 Fluid Beat 音游');
    a.innerHTML =
      '<div class="bh-top"><span class="bh-k">FLUID BEAT · 音游</span><span class="bh-badge">V17</span></div>' +
      '<div class="bh-main"><div><b>把整个曲库，变成能打的谱。</b>' +
      '<small>本地音频 + 真实 .pec 谱面导入 · 网易云 / QQ 音乐双源搜歌 · Phigros 官方规则 1:1 · 同源打击音效 · 先横屏再开打</small></div>' +
      '<span class="bh-go">进入音游 →</span></div>' +
      '<div class="bh-dots"><i></i><i></i><i></i><i></i></div>';
    a.addEventListener('click', function () { try { sessionStorage.setItem('fc_enter_beat', '1'); } catch (e) {} });
    anchor.parentNode.insertBefore(a, anchor.nextSibling);
    return true;
  }
  function boot() {
    if (inject()) return;
    var n = 0;
    var t = setInterval(function () {
      if (inject() || ++n > 80) clearInterval(t);
    }, 150);
    // 卡片可能随登录/首页重绘被清掉，用 MutationObserver 兜底重插
    try {
      var mo = new MutationObserver(function () {
        if (!document.getElementById('beatCard')) inject();
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();