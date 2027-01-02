/* Fluid Cloud V14 搜索增强
 * 1. 听歌识曲：未配置授权识别服务时只提供官方 App/网页入口，不伪造识别结果。
 * 2. B站：当前版本为官方搜索/视频跳转适配，不抓取、转码或破解 B 站音视频。
 */
(function () {
  'use strict';
  if (window.__fcV14Search) return;
  window.__fcV14Search = true;

  var BILI_SEARCH = 'https://search.bilibili.com/all?keyword=';
  var BILI_VIDEO = 'https://www.bilibili.com/video/';
  var NETEASE_OFFICIAL = 'https://music.163.com/';
  var QQ_OFFICIAL = 'https://y.qq.com/';

  function $(sel, root) { return (root || document).querySelector(sel); }

  function el(tag, className, html) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function currentKeyword() {
    var input = $('#kw');
    return input ? String(input.value || '').trim() : '';
  }

  function openUrl(url) {
    if (!url) return;
    var a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    if (a.parentNode) a.parentNode.removeChild(a);
  }

  function extractBvid(text) {
    text = String(text || '');
    var m = text.match(/BV[0-9A-Za-z]{10}/);
    if (m) return m[0];
    if (/^https?:\/\/(?:b23\.tv|(?:www\.)?bilibili\.com)\//i.test(text.trim())) return text.trim();
    return '';
  }

  /* ---------------- 听歌识曲弹窗 ---------------- */
  function buildRecognizeModal() {
    var mask = el('div', 'v14-recognize-mask');
    mask.innerHTML =
      '<div class="v14-recognize-modal" role="dialog" aria-modal="true" aria-label="听歌识曲">' +
        '<div class="v14-rec-wave"><i></i></div>' +
        '<h3>听歌识曲需要授权服务</h3>' +
        '<p>Fluid Cloud 当前没有可直接使用的商用音频指纹服务，不能在本地伪造识别结果。你可以先用 QQ 音乐或网易云音乐官方识曲，再回到 Fluid Cloud 搜索歌名。</p>' +
        '<div class="v14-rec-actions">' +
          '<a class="v14-pill-btn primary" target="_blank" rel="noopener noreferrer" href="' + QQ_OFFICIAL + '">QQ 音乐</a>' +
          '<a class="v14-pill-btn blue" target="_blank" rel="noopener noreferrer" href="' + NETEASE_OFFICIAL + '">网易云音乐</a>' +
          '<button type="button" class="v14-pill-btn v14-rec-cancel" data-close>稍后再说</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(mask);

    function close() {
      mask.classList.remove('show');
      document.removeEventListener('keydown', onKey, true);
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-close]')) close();
    });

    return {
      open: function () {
        mask.classList.add('show');
        document.addEventListener('keydown', onKey, true);
      },
      close: close
    };
  }

  /* ---------------- B 站面板 ---------------- */
  function buildBiliPanel() {
    var section = $('#v-search');
    var body = $('#searchBody');
    if (!section || !body || $('#v14BiliPanel')) return null;

    var panel = el('div', '',
      '<div class="v14-bili-card">' +
        '<div class="v14-bili-head">' +
          '<div class="v14-bili-logo">B</div>' +
          '<div><b>B站来源 · 官方跳转</b><small>搜索、BV 号和视频链接均打开 B 站官方页面</small></div>' +
        '</div>' +
        '<div class="v14-bili-query" data-query></div>' +
        '<div class="v14-bili-actions">' +
          '<button type="button" class="v14-pill-btn primary" data-search-bili>在 B 站搜索当前关键词</button>' +
          '<button type="button" class="v14-pill-btn" data-open-bili>打开 B 站首页</button>' +
        '</div>' +
        '<div class="v14-bili-linkrow">' +
          '<input data-bv placeholder="粘贴 BV 号 / bilibili 链接" autocomplete="off">' +
          '<button type="button" class="v14-pill-btn primary" data-play-video>播放</button>' +
          '<button type="button" class="v14-pill-btn" data-open-video>网页</button>' +
        '</div>' +
        '<div class="v14-note"><b>播放说明：</b>使用 B 站官方播放器内嵌播放；b23 短链、会员/充电/地区限制内容需在官方页面打开。不提取音频、不绕过登录或付费限制。</div>' +
      '</div>');
    panel.id = 'v14BiliPanel';
    body.parentNode.insertBefore(panel, body.nextSibling);

    var queryNode = $('[data-query]', panel);
    var bvInput = $('[data-bv]', panel);

    function syncQuery() {
      var q = currentKeyword();
      queryNode.innerHTML = q
        ? '<span>当前搜索词：</span>' + escapeHtml(q)
        : '<span>先在顶部输入歌名、歌手、BV 号或 B 站链接。</span>';
      if (q && !bvInput.value && extractBvid(q)) bvInput.value = q;
    }

    panel.addEventListener('click', function (e) {
      var searchBtn = e.target.closest('[data-search-bili]');
      var homeBtn = e.target.closest('[data-open-bili]');
      var videoBtn = e.target.closest('[data-open-video]');
      var playBtn = e.target.closest('[data-play-video]');
      if (searchBtn) {
        var q = currentKeyword();
        if (!q) {
          syncQuery();
          var input = $('#kw');
          if (input) input.focus();
          return;
        }
        openUrl(BILI_SEARCH + encodeURIComponent(q));
      } else if (homeBtn) {
        openUrl('https://www.bilibili.com/');
      } else if (playBtn || videoBtn) {
        var raw = bvInput.value.trim() || currentKeyword();
        var idOrUrl = extractBvid(raw);
        var bvMatch = String(raw).match(/BV[0-9A-Za-z]{10}/);
        if (!idOrUrl) {
          bvInput.focus();
          bvInput.style.borderColor = '#fb7299';
          setTimeout(function () { bvInput.style.borderColor = ''; }, 1200);
          return;
        }
        if (playBtn && bvMatch && openBiliPlayer(bvMatch[0])) return;
        if (/^https?:\/\//i.test(idOrUrl)) openUrl(idOrUrl);
        else if (bvMatch) openUrl(BILI_VIDEO + encodeURIComponent(bvMatch[0]));
        else openUrl(BILI_SEARCH + encodeURIComponent(raw));
      }
    });

    bvInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('[data-play-video]', panel).click();
      }
    });

    return { syncQuery: syncQuery };
  }

  function openBiliPlayer(bvid) {
    if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) return false;
    var old = $('#v14BiliPlayer');
    if (old) old.remove();
    var mask = el('div', 'v14-bili-player-mask');
    mask.id = 'v14BiliPlayer';
    mask.innerHTML =
      '<div class="v14-bili-player-box" role="dialog" aria-modal="true" aria-label="B站视频播放">' +
        '<div class="v14-bili-player-head">' +
          '<b>B站官方播放器</b>' +
          '<div><a target="_blank" rel="noopener noreferrer" href="' + BILI_VIDEO + bvid + '">网页打开</a>' +
          '<button type="button" data-close aria-label="关闭播放器">×</button></div>' +
        '</div>' +
        '<div class="v14-bili-framewrap">' +
          '<iframe title="B站视频播放器" allowfullscreen="allowfullscreen" ' +
            'allow="fullscreen; encrypted-media; picture-in-picture" ' +
            'src="https://player.bilibili.com/player.html?bvid=' + encodeURIComponent(bvid) + '&autoplay=1&high_quality=1"></iframe>' +
        '</div>' +
      '</div>';
    document.body.appendChild(mask);
    requestAnimationFrame(function () { mask.classList.add('show'); });
    function close() {
      mask.classList.remove('show');
      setTimeout(function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }, 180);
      document.removeEventListener('keydown', onKey, true);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-close]')) close();
    });
    document.addEventListener('keydown', onKey, true);
    return true;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /* ---------------- 注入入口和 Tab ---------------- */
  function init() {
    var section = $('#v-search');
    var sbox = $('.sbox', section || document);
    var tabs = $('#srcTabs');
    if (!section || !sbox || !tabs) return;

    var recognize = buildRecognizeModal();
    var biliPanel = buildBiliPanel();

    if (!$('.v14-recognize', sbox)) {
      var mic = el('button', 'v14-recognize',
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a4 4 0 0 0-4 4v5a4 4 0 0 0 8 0V7a4 4 0 0 0-4-4Z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>');
      mic.type = 'button';
      mic.setAttribute('aria-label', '听歌识曲');
      mic.addEventListener('click', function (e) {
        e.preventDefault();
        recognize.open();
      });
      var go = $('#btnSearch', sbox);
      if (go) sbox.insertBefore(mic, go);
      else sbox.appendChild(mic);
    }

    function setBiliActive(active) {
      section.classList.toggle('v14-bili-active', !!active);
      var biliTab = $('[data-v14-bili]', tabs);
      if (biliTab) biliTab.classList.toggle('on', !!active);
      if (active && biliPanel) biliPanel.syncQuery();
    }

    function syncTabs() {
      var biliTab = $('[data-v14-bili]', tabs);
      if (!biliTab) {
        biliTab = el('button', '', 'B站<em>↗</em>');
        biliTab.type = 'button';
        biliTab.setAttribute('data-v14-bili', '1');
        tabs.appendChild(biliTab);
      }
      biliTab.classList.toggle('on', section.classList.contains('v14-bili-active'));
    }

    tabs.addEventListener('click', function (e) {
      var biliTab = e.target.closest('[data-v14-bili]');
      if (biliTab) {
        e.preventDefault();
        e.stopPropagation();
        setBiliActive(true);
        return;
      }
      if (e.target.closest('[data-src]')) setBiliActive(false);
    }, true);

    var kw = $('#kw');
    if (kw) {
      kw.addEventListener('input', function () {
        if (section.classList.contains('v14-bili-active') && biliPanel) biliPanel.syncQuery();
      });
      kw.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && section.classList.contains('v14-bili-active') && biliPanel) {
          setTimeout(function () { biliPanel.syncQuery(); }, 0);
        }
      });
    }
    var searchBtn = $('#btnSearch');
    if (searchBtn) {
      searchBtn.addEventListener('click', function () {
        if (section.classList.contains('v14-bili-active') && biliPanel) {
          setTimeout(function () { biliPanel.syncQuery(); }, 0);
        }
      });
    }

    var observer = new MutationObserver(syncTabs);
    observer.observe(tabs, { childList: true });
    syncTabs();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
