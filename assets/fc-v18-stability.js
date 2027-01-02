/* Fluid Cloud V18 · 播放稳定性与手机手感增强
   只复用 App / App.audio，不创建第二音频实例，不修改播放内核。 */
(function () {
  'use strict';
  if (window.__fcV18Stability) return;
  window.__fcV18Stability = true;

  var QUEUE_KEY = 'fc.v18.queue-resume.v1';
  var REDUCE_KEY = 'fc.v18.reduce-motion';
  var TRANS_KEY = 'fc.v18.show-translation';
  var BILI_KEY = 'fc.v18.bili.last';
  var SAVE_INTERVAL = 2000;

  var lastSave = 0;
  var lastBr = 0;
  var pendingSeek = 0;
  var resumeData = null;
  var toastTimer = 0;
  var queueDragIndex = -1;

  function $ (s, r) { return (r || document).querySelector(s); }
  function $$ (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function songKey (s) {
    if (!s) return '';
    return String(s.src || '') + ':' + String(s.id || s.mid || '') + ':' + String(s.name || '');
  }
  function initialOf (s) {
    var n = s && (s.name || s.title || '');
    n = String(n).trim();
    return n ? n[0] : '♪';
  }
  function cleanSong (s) {
    if (!s || typeof s !== 'object') return null;
    var out = {};
    Object.keys(s).forEach(function (k) {
      if (/url|cookie|ck|token|sign|params|lyric|comment|playurl|audio/i.test(k)) return;
      var v = s[k];
      if (v == null || ['string', 'number', 'boolean'].indexOf(typeof v) !== -1) out[k] = v;
    });
    if (!out.name && !out.id && !out.mid) return null;
    return out;
  }
  function clamp (n, min, max) { return Math.max(min, Math.min(max, n)); }

  function loadJSON (k) {
    try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; }
  }
  function saveJSON (k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  function validSaved (d) {
    return !!(d && Array.isArray(d.queue) && d.queue.length && d.queue[d.qi || 0]);
  }

  function persistQueue (force) {
    var App = window.App;
    if (!App || !App.S || !Array.isArray(App.S.queue) || !App.S.queue.length) return;
    var now = Date.now();
    if (!force && now - lastSave < SAVE_INTERVAL) return;
    var a0 = App.audio || {};
    if (resumeData && (!a0.src || a0.paused) && (Number(a0.currentTime) || 0) < 2) return;
    lastSave = now;
    var a = App.audio || {};
    var t = Number(a.currentTime) || 0;
    var d = Number(a.duration) || 0;
    if (App.S.trial && App.S.cap) d = Math.min(d || App.S.cap, App.S.cap);
    var data = {
      v: 1,
      qi: clamp(App.S.qi || 0, 0, App.S.queue.length - 1),
      t: t,
      d: d,
      updated: now,
      queue: App.S.queue.map(cleanSong).filter(Boolean)
    };
    if (data.queue.length !== App.S.queue.length) return;
    saveJSON(QUEUE_KEY, data);
  }

  function clearSavedPosition () {
    var d = loadJSON(QUEUE_KEY);
    if (d) {
      d.t = 0;
      d.dismissed = true;
      saveJSON(QUEUE_KEY, d);
    }
    resumeData = null;
    updateResumeUI();
  }

  function restoreQueueOnce () {
    var App = window.App;
    if (!App || !App.S || App.current()) return;
    var d = loadJSON(QUEUE_KEY);
    if (!validSaved(d) || d.dismissed) return;
    d.qi = clamp(d.qi || 0, 0, d.queue.length - 1);
    App.S.queue = d.queue.slice();
    App.S.qi = d.qi;
    try { App.emit('queue', App.S.queue.length); App.emit('meta'); } catch (e) {}
    if (d.t > 5 && (!d.d || d.t < d.d - 5)) {
      resumeData = d;
      pendingSeek = d.t;
    }
    updateResumeUI();
  }

  function seekAfterPlay (t) {
    var App = window.App;
    if (!App || !App.audio || !(t > 0)) return;
    var a = App.audio;
    var done = false;
    function trySeek () {
      if (done) return;
      if (isFinite(a.duration) && a.duration > 0 && a.readyState >= 1) {
        try { a.currentTime = Math.min(t, a.duration - .4); } catch (e) {}
        done = true;
        pendingSeek = 0;
        a.removeEventListener('loadedmetadata', trySeek);
      }
    }
    a.addEventListener('loadedmetadata', trySeek);
    var timer = setInterval(function () {
      trySeek();
      if (done) clearInterval(timer);
    }, 250);
    setTimeout(function () { clearInterval(timer); }, 10000);
  }

  function continueResume () {
    var App = window.App;
    if (!App || !resumeData) return;
    var d = resumeData;
    var same = App.current() && songKey(App.current()) === songKey(d.queue[d.qi]);
    if (same) {
      if (App.setSeek) App.setSeek(d.t);
      if (App.audio && App.audio.paused && App.toggle) App.toggle();
    } else {
      if (Array.isArray(App.S.queue) && App.S.queue.length && App.playAt) {
        App.playAt(App.S.qi);
      } else if (App.playList) {
        App.playList(d.queue, d.qi);
      }
      pendingSeek = d.t;
      seekAfterPlay(d.t);
    }
    d.t = 0;
    d.dismissed = true;
    saveJSON(QUEUE_KEY, d);
    resumeData = null;
    updateResumeUI();
    renderQueue();
  }

  function moveToNext (i) {
    var App = window.App;
    if (!App || !App.S || !Array.isArray(App.S.queue)) return;
    var q = App.S.queue, qi = App.S.qi || 0;
    if (i === qi || i < 0 || i >= q.length) return;
    var item = q.splice(i, 1)[0];
    var target = qi + 1;
    if (i < target) target -= 1;
    q.splice(clamp(target, 0, q.length), 0, item);
    App.emit('queue', q.length);
    persistQueue(true);
    renderQueue();
  }

  function removeAt (i) {
    var App = window.App;
    if (!App || !App.S || !Array.isArray(App.S.queue)) return;
    var q = App.S.queue, qi = App.S.qi || 0;
    if (i === qi) return;
    q.splice(i, 1);
    if (i < qi) App.S.qi = qi - 1;
    App.emit('queue', q.length);
    persistQueue(true);
    renderQueue();
  }

  function playAt (i) {
    var App = window.App;
    if (App && App.playAt) App.playAt(i);
  }

  function queueRowsHTML () {
    var App = window.App;
    if (!App || !App.S || !Array.isArray(App.S.queue) || !App.S.queue.length) {
      return '<div class="fv18-empty">队列还是空的。<br>播放一首歌后，可在这里插队、切歌和移除。</div>';
    }
    var qi = App.S.qi || 0;
    return App.S.queue.map(function (s, i) {
      var active = i === qi;
      var artist = esc(s.artist || s.singer || '未知歌手');
      var name = esc(s.name || '未命名');
      return '<div class="fv18-qrow' + (active ? ' playing' : '') + '" draggable="true" data-i="' + i + '">' +
        '<span class="fv18-qidx">' + (active ? '♫' : (i + 1)) + '</span>' +
        '<span class="fv18-qcover">' + esc(initialOf(s)) + '</span>' +
        '<span class="fv18-qmeta" data-play="' + i + '">' +
          '<b>' + name + (active ? '<em class="fv18-qtag">当前</em>' : '') + '</b>' +
          '<small>' + artist + (s.src ? ' · ' + esc(sourceName(s.src)) : '') + '</small>' +
        '</span>' +
        '<span class="fv18-qactions">' +
          (active ? '' : '<button class="fv18-mini" data-next="' + i + '" title="设为下一首">插队</button>') +
          (active ? '' : '<button class="fv18-mini danger" data-del="' + i + '" title="移除">删</button>') +
        '</span>' +
      '</div>';
    }).join('');
  }

  function sourceName (src) {
    if (src === 'qq') return 'QQ';
    if (src === 'netease' || src === 'ncm') return '网易云';
    if (src === 'local') return '本地';
    return 'Fluid';
  }

  function renderQueue () {
    var box = $('#fv18QueueList');
    if (!box) return;
    box.innerHTML = queueRowsHTML();
    var count = $('#fv18QueueCount');
    if (count && window.App && App.S) count.textContent = '共 ' + (App.S.queue || []).length + ' 首';
    updateResumeUI();
  }

  function updateResumeUI () {
    var root = $('#fcStage');
    if (!root) return;
    var banner = $('#fv18Resume');
    var dot = $('#fv18QueueDot');
    var d = resumeData || loadJSON(QUEUE_KEY);
    if (d && (!d.queue || !d.queue.length || d.dismissed || !(d.t > 5))) d = null;
    if (d && !resumeData) resumeData = d;
    if (banner) {
      banner.hidden = !d;
      if (d) {
        var s = d.queue[d.qi || 0] || {};
        $('.cover', banner).textContent = initialOf(s);
        $('b', banner).textContent = '上次听到 ' + fmtTime(d.t);
        $('small', banner).textContent = (s.name || '未命名') + ' · ' + (s.artist || s.singer || '');
      }
    }
    if (dot) dot.style.display = d ? 'block' : 'none';
  }

  function fmtTime (t) {
    t = Math.max(0, Math.floor(Number(t) || 0));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }

  function badgesHTML () {
    var App = window.App;
    if (!App || !App.S) return '';
    var out = [];
    var br = Number(App.S.br) || 0;
    if (App.S.trial) out.push('<span class="fv18-badge warn">试听片段</span>');
    if (br >= 320000) out.push('<span class="fv18-badge">HQ ' + Math.round(br / 1000) + 'k</span>');
    if (App.S.offlineWait) out.push('<span class="fv18-badge warn">等待网络</span>');
    return out.join('');
  }

  function renderBadges () {
    var box = $('#fv18Badges');
    if (!box) return;
    box.innerHTML = badgesHTML();
  }

  function setStatus (text, loading) {
    var node = $('#fv18Status');
    if (!node) return;
    if (!text) {
      node.classList.remove('show');
      node.innerHTML = '';
      return;
    }
    node.innerHTML = (loading ? '<i class="fv18-spinner"></i>' : '') + '<span>' + esc(text) + '</span>';
    node.classList.add('show');
  }

  function toast (title, msg, actions, sticky) {
    var root = $('#fcStage');
    if (!root || !root.classList.contains('show')) return;
    var box = $('#fv18Toast');
    if (!box) return;
    clearTimeout(toastTimer);
    var btns = (actions || []).map(function (a, i) {
      return '<button type="button" data-toast="' + i + '" class="' + (a.primary ? 'primary' : '') + '">' + esc(a.label) + '</button>';
    }).join('');
    box.innerHTML = '<b>' + esc(title) + '</b>' + (msg ? '<p>' + esc(msg) + '</p>' : '') +
      '<div class="fv18-toast-actions">' + btns + '<button type="button" data-toast-close>知道了</button></div>';
    box.classList.add('show');
    box._actions = actions || [];
    if (!sticky) {
      toastTimer = setTimeout(function () { box.classList.remove('show'); }, 5200);
    }
  }
  function hideToast () {
    var box = $('#fv18Toast');
    if (box) box.classList.remove('show');
  }

  function openSheet (name) {
    var queue = $('#fv18QueueMask');
    var tools = $('#fv18ToolsMask');
    if (queue) queue.hidden = name !== 'queue';
    if (tools) tools.hidden = name !== 'tools';
    if (name === 'queue') renderQueue();
  }
  function closeSheets () {
    ['#fv18QueueMask', '#fv18ToolsMask'].forEach(function (sel) {
      var n = $(sel); if (n) n.hidden = true;
    });
  }

  function injectVinylUI () {
    var root = $('#fcStage');
    var top = $('.fv-top', root);
    if (!root || !top || $('#fv18QueueBtn')) return;

    var qBtn = document.createElement('button');
    qBtn.className = 'fv18-topbtn';
    qBtn.id = 'fv18QueueBtn';
    qBtn.type = 'button';
    qBtn.setAttribute('aria-label', '播放队列');
    qBtn.innerHTML = '队列<i class="dot" id="fv18QueueDot" style="display:none"></i>';
    qBtn.addEventListener('click', function () { openSheet('queue'); });

    var tBtn = document.createElement('button');
    tBtn.className = 'fv18-topbtn';
    tBtn.id = 'fv18ToolsBtn';
    tBtn.type = 'button';
    tBtn.setAttribute('aria-label', '播放增强设置');
    tBtn.textContent = '助手';
    tBtn.addEventListener('click', function () { openSheet('tools'); });

    top.appendChild(qBtn);
    top.appendChild(tBtn);

    var info = $('.fv-info', root);
    if (info && !$('#fv18Badges')) {
      var titleRow = $('.fv-title-row', info);
      var badges = document.createElement('div');
      badges.id = 'fv18Badges';
      badges.className = 'fv18-badges';
      if (titleRow && titleRow.parentNode) titleRow.parentNode.insertBefore(badges, titleRow.nextSibling);
    }
    if (info && !$('#fv18Status')) {
      var st = document.createElement('div');
      st.id = 'fv18Status';
      st.className = 'fv18-status';
      var progress = $('.fv-progress', info);
      if (progress && progress.parentNode) progress.parentNode.insertBefore(st, progress);
    }

    root.insertAdjacentHTML('beforeend',
      '<div class="fv18-mask" id="fv18QueueMask" hidden>' +
        '<section class="fv18-sheet" role="dialog" aria-modal="true" aria-label="播放队列与续播">' +
          '<div class="fv18-grip"></div>' +
          '<div class="fv18-head"><div><b>队列与续播</b><small id="fv18QueueCount">共 0 首</small></div>' +
          '<button class="fv18-iconx" data-close-sheet="1" aria-label="关闭">×</button></div>' +
          '<div class="fv18-resume" id="fv18Resume" hidden>' +
            '<span class="cover">残</span>' +
            '<span class="meta"><b>继续上次播放</b><small></small></span>' +
            '<button type="button" data-resume="1">继续</button>' +
            '<button class="discard" type="button" data-resume-discard="1">清除</button>' +
          '</div>' +
          '<div class="fv18-list" id="fv18QueueList"></div>' +
        '</section>' +
      '</div>' +
      '<div class="fv18-mask" id="fv18ToolsMask" hidden>' +
        '<section class="fv18-sheet" role="dialog" aria-modal="true" aria-label="播放助手与体验设置">' +
          '<div class="fv18-grip"></div>' +
          '<div class="fv18-head"><div><b>播放助手</b><small>睡眠、倍速、A-B、书签沿用原模块</small></div>' +
          '<button class="fv18-iconx" data-close-sheet="1" aria-label="关闭">×</button></div>' +
          '<button class="fv18-open-tools" type="button" data-open-playtools="1">打开睡眠 / 倍速 / A-B / 书签</button>' +
          '<div class="fv18-tool-line"><div><b>歌词翻译</b><small>有翻译数据时显示译文；关闭后只看原文。</small></div>' +
            '<button class="fv18-switch" id="fv18TransSwitch" type="button"><i></i></button></div>' +
          '<div class="fv18-tool-line"><div><b>降低动效</b><small>低端机或晕动时关闭唱片、唱针和过渡动画。</small></div>' +
            '<button class="fv18-switch" id="fv18ReduceSwitch" type="button"><i></i></button></div>' +
          '<div class="fv18-info-box">锁屏、耳机按键、蓝牙和进度控制由同一个播放内核的 Media Session 处理；来电或外部音频打断后请手动恢复，避免突然外放。</div>' +
          '<div class="fv18-info-box">B站打开时会暂停 Fluid 主播放器；分 P 与当前视频保存在本机，受限内容走 B 站官方页面。</div>' +
        '</section>' +
      '</div>' +
      '<div class="fv18-toast" id="fv18Toast" role="status"></div>'
    );

    root.addEventListener('click', onVinylClick);
    root.addEventListener('dragstart', onDragStart);
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('drop', onDrop);

    applyPrefs();
    renderQueue();
    updateResumeUI();
    renderBadges();
  }

  function onVinylClick (e) {
    if (e.target.closest('[data-close-sheet]')) { closeSheets(); return; }
    if (e.target.classList.contains('fv18-mask')) { closeSheets(); return; }

    var resumeBtn = e.target.closest('[data-resume]');
    if (resumeBtn) { continueResume(); return; }
    var discardBtn = e.target.closest('[data-resume-discard]');
    if (discardBtn) { clearSavedPosition(); return; }

    var nextBtn = e.target.closest('[data-next]');
    if (nextBtn) { moveToNext(Number(nextBtn.dataset.next)); return; }
    var delBtn = e.target.closest('[data-del]');
    if (delBtn) { removeAt(Number(delBtn.dataset.del)); return; }
    var playMeta = e.target.closest('[data-play]');
    if (playMeta) { playAt(Number(playMeta.dataset.play)); return; }

    var openTools = e.target.closest('[data-open-playtools]');
    if (openTools) {
      closeSheets();
      try { if (window.FluidPlay && FluidPlay.open) FluidPlay.open(); } catch (err) {}
      return;
    }

    var sw = e.target.closest('.fv18-switch');
    if (sw) {
      if (sw.id === 'fv18ReduceSwitch') {
        var on = !sw.classList.contains('on');
        try { localStorage.setItem(REDUCE_KEY, on ? '1' : '0'); } catch (err) {}
        applyPrefs();
      } else if (sw.id === 'fv18TransSwitch') {
        var tr = !sw.classList.contains('on');
        try { localStorage.setItem(TRANS_KEY, tr ? '1' : '0'); } catch (err) {}
        applyPrefs();
      }
      return;
    }

    var toastBtn = e.target.closest('[data-toast]');
    if (toastBtn) {
      var box = $('#fv18Toast');
      var act = box && box._actions[Number(toastBtn.dataset.toast)];
      hideToast();
      if (act && typeof act.onClick === 'function') act.onClick();
      return;
    }
    if (e.target.closest('[data-toast-close]')) hideToast();
  }

  function onDragStart (e) {
    var row = e.target.closest('.fv18-qrow[data-i]');
    if (!row || !e.dataTransfer) return;
    queueDragIndex = Number(row.dataset.i);
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(queueDragIndex)); } catch (err) {}
  }
  function onDragOver (e) {
    var row = e.target.closest('.fv18-qrow[data-i]');
    if (!row || queueDragIndex < 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }
  function onDrop (e) {
    var row = e.target.closest('.fv18-qrow[data-i]');
    if (!row || queueDragIndex < 0 || !window.App) return;
    e.preventDefault();
    var target = Number(row.dataset.i);
    var from = queueDragIndex;
    queueDragIndex = -1;
    $$('.fv18-qrow.dragging').forEach(function (n) { n.classList.remove('dragging'); });
    if (from === target) return;
    var q = App.S.queue;
    var qi = App.S.qi || 0;
    var item = q.splice(from, 1)[0];
    q.splice(target, 0, item);
    if (from === qi) App.S.qi = target;
    else if (from < qi && target >= qi) App.S.qi = qi - 1;
    else if (from > qi && target <= qi) App.S.qi = qi + 1;
    App.emit('queue', q.length);
    persistQueue(true);
    renderQueue();
  }

  function applyPrefs () {
    var root = $('#fcStage');
    if (!root) return;
    var reduce = false, trans = true;
    try {
      reduce = localStorage.getItem(REDUCE_KEY) === '1' ||
        (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && localStorage.getItem(REDUCE_KEY) !== '0');
      trans = localStorage.getItem(TRANS_KEY) !== '0';
    } catch (e) {}
    root.classList.toggle('fv18-reduce', reduce);
    root.classList.toggle('fv18-no-tr', !trans);
    var rs = $('#fv18ReduceSwitch');
    var ts = $('#fv18TransSwitch');
    if (rs) rs.classList.toggle('on', reduce);
    if (ts) ts.classList.toggle('on', trans);
  }

  function bindAppEvents () {
    var App = window.App;
    if (!App || App.__fv18Bound) return;
    App.__fv18Bound = true;

    App.on('queue', function () { persistQueue(true); renderQueue(); });
    App.on('song', function () {
      pendingSeek = 0;
      lastBr = 0;
      renderBadges();
      renderQueue();
      setTimeout(renderBadges, 900);
    });
    App.on('meta', function () { renderBadges(); renderQueue(); });
    App.on('playing', function () { setStatus('', false); renderBadges(); });
    App.on('pause', function () { setStatus('', false); persistQueue(true); });
    App.on('loading', function (on) {
      if (on) setStatus('缓冲中，进度不会提前推进', true);
      else setStatus('', false);
    });
    App.on('netmsg', function (msg) {
      if (msg) toast('网络状态', String(msg), [], false);
    });
    App.on('error', function (err) {
      var msg = typeof err === 'string' ? err : ((err && err.message) || '播放失败');
      var fatal = !!(err && err.fatal);
      toast(fatal ? '播放已停止自动切歌' : '播放遇到问题', msg, [
        { label: '重试当前', primary: true, onClick: function () {
          if (App.S && App.current()) App.playAt(App.S.qi);
        } },
        { label: '下一首', onClick: function () { if (App.next) App.next(false); } }
      ], true);
    });
    App.on('needtap', function () {
      toast('需要手动播放', '浏览器限制自动播放，点播放器中央播放键继续。', [
        { label: '播放', primary: true, onClick: function () { if (App.toggle) App.toggle(); } }
      ]);
    });

    if (App.audio) {
      App.audio.addEventListener('timeupdate', function () {
        var now = Date.now();
        if (now - lastSave > SAVE_INTERVAL) persistQueue(false);
        if (pendingSeek > 0 && App.audio.readyState >= 1 && isFinite(App.audio.duration)) {
          try { App.audio.currentTime = Math.min(pendingSeek, App.audio.duration - .4); } catch (e) {}
          pendingSeek = 0;
        }
      });
      window.addEventListener('beforeunload', function () { persistQueue(true); });
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) persistQueue(true);
      });
    }

    setInterval(function () {
      if ($('#fcStage.show')) {
        renderQueue();
        if (window.App && App.S && Number(App.S.br) !== lastBr) {
          lastBr = Number(App.S.br) || 0;
          renderBadges();
        }
      }
    }, 4000);
  }

  function enhanceBiliMask (mask) {
    if (!mask || mask.__fv18) return;
    mask.__fv18 = true;
    var App = window.App;

    try {
      if (App && App.audio && !App.audio.paused && App.toggle) App.toggle();
    } catch (e) {}

    var box = $('.v14-bili-player-box', mask) || mask;
    var frame = $('iframe', box);
    var head = $('.v14-bili-player-head', box);
    if (head) {
      var pause = document.createElement('div');
      pause.className = 'v14-bili-fc-pause';
      pause.innerHTML = '<span>⏸</span><span><b>Fluid 主播放器已暂停</b><small>关闭视频后不会自动外放续播</small></span>' +
        '<button type="button" data-fc-resume-song>继续歌曲</button>';
      head.parentNode.insertBefore(pause, head.nextSibling);
      pause.addEventListener('click', function (e) {
        if (!e.target.closest('[data-fc-resume-song]')) return;
        try { mask.classList.remove('show'); setTimeout(function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }, 180); } catch (err) {}
        if (App && App.audio && App.audio.paused && App.toggle) App.toggle();
      });
    }

    if (frame) {
      var current = parseBiliFrame(frame.src);
      if (current.bvid) saveBili(current);
      var pager = document.createElement('div');
      pager.className = 'v14-bili-fc-pager';
      pager.innerHTML = '<button type="button" data-p="prev">上一 P</button><button type="button" data-p="next">下一 P</button>';
      frame.parentNode.insertBefore(pager, frame.nextSibling);
      pager.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-p]');
        if (!btn || !current.bvid) return;
        current.page = Math.max(1, current.page + (btn.dataset.p === 'next' ? 1 : -1));
        if (frame) frame.src = biliEmbed(current);
        var title = $('.v14-bili-player-head b', box);
        if (title) title.textContent = 'B站官方播放器' + (current.page > 1 ? ' · P' + current.page : '');
        saveBili(current);
        updatePager();
      });
      function updatePager () {
        var prev = $('[data-p="prev"]', pager);
        if (prev) prev.disabled = current.page <= 1;
      }
      updatePager();
    }
  }

  function parseBiliFrame (src) {
    try {
      var u = new URL(src, location.href);
      return { bvid: u.searchParams.get('bvid') || '', page: Math.max(1, parseInt(u.searchParams.get('page'), 10) || 1) };
    } catch (e) { return { bvid: '', page: 1 }; }
  }
  function biliEmbed (t) {
    return 'https://www.bilibili.com/blackboard/html5mobileplayer.html?bvid=' +
      encodeURIComponent(t.bvid) + (t.page > 1 ? '&page=' + t.page : '') + '&as_wide=1&autoplay=1';
  }
  function saveBili (t) {
    if (!t || !t.bvid) return;
    try { localStorage.setItem(BILI_KEY, JSON.stringify(t)); } catch (e) {}
  }

  function observeBili () {
    var obs = new MutationObserver(function () {
      var mask = $('#v14BiliPlayer');
      if (mask) enhanceBiliMask(mask);
    });
    obs.observe(document.body, { childList: true, subtree: false });
  }

  function boot () {
    observeBili();
    var timer = setInterval(function () {
      if (!window.App || !$('#fcStage')) return;
      clearInterval(timer);
      restoreQueueOnce();
      bindAppEvents();
      var uiTimer = setInterval(function () {
        if (!$('.fv-top', $('#fcStage'))) return;
        clearInterval(uiTimer);
        injectVinylUI();
        applyPrefs();
      }, 120);
    }, 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
