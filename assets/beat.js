/* Fluid Beat v13 · 官方 1:1 风格音游引擎（非官方同人）
   - 九屏结构：大厅 → 选歌 → 双源搜索 → AI 打谱报告 → 横屏引导 → 多判定线游玩 → 连点两次暂停 → 官方结算
   - 双源搜索：网易云 App.ncm('/cloudsearch') + QQ App.qqSearch；取流 App.songURL
   - 打击音效：TeamFlos/Phira 默认资源 click/drag/flick（assets/beat-hit-*.ogg），WebAudio 低延迟解码播放，GPL-3.0 来源标注
   - 官方规则：Perfect ±80ms / Good ±80~160ms / Bad ±160~180ms；Drag ±100ms 只出 P/Miss；Flick ±140ms 只出 P/Miss
     ACC=(P+0.65G)/N；Score=round(900000*ACC+100000*MaxCombo/N)；Bad/Miss 0 分
   - 本地 .pec 导入优先，否则 AI 四难度现场打谱并标「AI 生成 · 非官方」；试听 TRIAL 不计定数、不记成绩
   只保存谱面与成绩，不缓存/导出/分发音频。 */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var App = window.App || null;
  var audio = document.getElementById('audio');
  var previewAudio = document.getElementById('previewAudio');
  var preview = { key: '', tok: 0, timer: 0, stopTimer: 0, active: false };
  var entrySkip = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function padScore(n) {
    n = Math.max(0, Math.min(1000000, Math.round(Number(n) || 0)));
    return ('0000000' + n).slice(-7);
  }
  function hashStr(s) {
    var h = 2166136261 >>> 0; s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var toastT = 0;
  function toast(msg) {
    var el = $('#btToast'); if (!el) return;
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {} }

  /* ================= 设置 + 打击音效引擎 ================= */
  var SET_KEY = 'fc.beat.v3.settings';
  function readSettings() {
    var d = { hit: true, vol: 85, offset: 0, lite: false };
    var o = lsJSON(SET_KEY, null) || {};
    if (typeof o.hit === 'boolean') d.hit = o.hit;
    if (typeof o.vol === 'number') d.vol = clamp(o.vol, 0, 100);
    if (typeof o.offset === 'number') d.offset = clamp(o.offset, -100, 100);
    if (typeof o.lite === 'boolean') d.lite = o.lite;
    return d;
  }
  var settings = readSettings();
  function saveSettings() { lsSet(SET_KEY, settings); }
  function applyHitVolume() { if (HS.master) { try { HS.master.gain.value = settings.hit ? settings.vol / 100 : 0; } catch (e) {} } }

  var HS = { ctx: null, master: null, comp: null, buffers: {}, loading: false, loaded: false };
  function ensureHitCtx() {
    if (HS.ctx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      try { HS.ctx = new AC({ latencyHint: 'interactive' }); } catch (e1) { HS.ctx = new AC(); }
      HS.comp = HS.ctx.createDynamicsCompressor();
      try { HS.comp.threshold.value = -10; HS.comp.knee.value = 8; HS.comp.ratio.value = 5; HS.comp.attack.value = 0.002; HS.comp.release.value = 0.12; } catch (e) {}
      HS.master = HS.ctx.createGain();
      HS.master.gain.value = settings.hit ? settings.vol / 100 : 0;
      HS.master.connect(HS.comp); HS.comp.connect(HS.ctx.destination);
    } catch (e) { HS.ctx = null; }
  }
  function hitBuffersReady() { return !!(HS.buffers.tap && HS.buffers.drag && HS.buffers.flick); }
  function loadHitBuffers() {
    ensureHitCtx(); if (!HS.ctx || HS.loading || HS.loaded) return;
    HS.loading = true;
    var map = { tap: 'assets/beat-hit-tap.ogg', drag: 'assets/beat-hit-drag.ogg', flick: 'assets/beat-hit-flick.ogg' };
    Object.keys(map).forEach(function (k) {
      if (HS.buffers[k]) return;
      fetch(map[k]).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (ab) {
        return new Promise(function (res, rej) { try { HS.ctx.decodeAudioData(ab, res, rej); } catch (e) { rej(e); } });
      }).then(function (buf) { HS.buffers[k] = buf; if (hitBuffersReady()) { HS.loaded = true; HS.loading = false; } }).catch(function () {});
    });
    // 仅在所有采样都解码成功后才标记 loaded；超时后允许下一次手势自动重试缺失项，不再永久降级到合成音
    setTimeout(function () { HS.loading = false; HS.loaded = hitBuffersReady(); }, 1500);
  }
  function unlockHit() {
    ensureHitCtx();
    if (HS.ctx && HS.ctx.state === 'suspended') { try { HS.ctx.resume().catch(function () {}); } catch (e) {} }
    loadHitBuffers();
  }
  function synthHit(kind) {
    ensureHitCtx(); if (!HS.ctx) return;
    try {
      var t = HS.ctx.currentTime, o = HS.ctx.createOscillator(), g = HS.ctx.createGain();
      o.type = 'triangle';
      var f0 = kind === 'flick' ? 3400 : kind === 'drag' ? 2500 : 1900;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.38, t + 0.085);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(kind === 'drag' ? 0.28 : 0.42, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'drag' ? 0.12 : 0.085));
      o.connect(g); g.connect(HS.master); o.start(t); o.stop(t + 0.16);
    } catch (e) {}
  }
  function playHit(kind) {
    if (!settings.hit || settings.vol <= 0) return;
    ensureHitCtx(); if (!HS.ctx) return;
    if (HS.ctx.state === 'suspended') { try { HS.ctx.resume().catch(function () {}); } catch (e) {} }
    applyHitVolume();
    var buf = HS.buffers[kind];
    if (buf) {
      try {
        var s = HS.ctx.createBufferSource(); s.buffer = buf;
        var g = HS.ctx.createGain(); g.gain.value = kind === 'drag' ? 0.9 : 1.0;
        s.connect(g); g.connect(HS.master); s.start(0); return;
      } catch (e) {}
    }
    synthHit(kind);
  }

  /* ================= 15s 试听 / 横屏前置门 ================= */
  function syncEntryRotate() {
    var g = $('#entryRotate'); if (!g) return;
    if (!needLandscape()) entrySkip = false; // 横过来后重置一次，下一次竖屏仍会提示
    var show = needLandscape() && !G.active && !entrySkip;
    g.classList.toggle('on', !!show);
    g.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  function syncPreviewBtn() {
    var b = $('#selPreview'); if (!b) return;
    var s = selectedSong();
    var on = !!(s && preview.active && preview.key === songKey(s));
    b.classList.toggle('playing', on);
    b.disabled = !s;
    var ic = b.querySelector('i'); if (ic) ic.textContent = on ? '❚❚' : '▶';
    var sp = b.querySelector('span'); if (sp) sp.textContent = on ? '试听中 · 点此停止' : '试听 15 秒';
  }
  function stopPreview() {
    preview.tok++;
    clearInterval(preview.timer); clearTimeout(preview.stopTimer);
    preview.timer = 0; preview.stopTimer = 0;
    try { if (previewAudio) { previewAudio.pause(); previewAudio.removeAttribute('src'); previewAudio.load(); } } catch (e) {}
    preview.active = false; preview.key = '';
    var bar = $('#selPreview .bt-prevbar i'); if (bar) bar.style.width = '0%';
    syncPreviewBtn();
  }
  function previewSong(s, force) {
    if (!s || !previewAudio) return;
    var k = songKey(s);
    if (preview.active && preview.key === k && !force) return; // 已经在播这首，不打断
    if (preview.active && preview.key === k && force) { stopPreview(); return; }
    stopPreview();
    if (s.src === 'local' && s.localUrl) {
      preview.tok++;
      preview.key = k; preview.active = true;
      try { previewAudio.pause(); } catch (e) {}
      previewAudio.src = s.localUrl; previewAudio.currentTime = 0; previewAudio.volume = 0.9;
      var lp = previewAudio.play(); if (lp && lp.catch) lp.catch(function () { stopPreview(); toast('点击试听按钮再播放本地音频'); });
      var pb = $('#selPreview'); if (pb) pb.classList.add('playing');
      return;
    }
    if (!App || !App.songURL) return;
    var tok = ++preview.tok;
    preview.key = k; preview.active = true;
    var sp = $('#selPreview span'); if (sp) sp.textContent = '正在取流…';
    var bar = $('#selPreview .bt-prevbar i'); if (bar) bar.style.width = '0%';
    var b = $('#selPreview'); if (b) { b.classList.add('playing'); var ic = b.querySelector('i'); if (ic) ic.textContent = '…'; }
    App.songURL(s).then(function (u) {
      if (tok !== preview.tok) return;
      if (!u || !u.url) throw new Error('no url');
      try { previewAudio.pause(); } catch (e) {}
      previewAudio.src = u.url; previewAudio.currentTime = 0; previewAudio.volume = 0.9;
      var p = previewAudio.play();
      if (p && p.catch) p.catch(function () { if (tok === preview.tok) { stopPreview(); toast('试听被浏览器拦截，点一下试听按钮再播'); } });
      syncPreviewBtn();
      preview.timer = setInterval(function () {
        if (tok !== preview.tok) return;
        var ct = previewAudio.currentTime || 0;
        var bar2 = $('#selPreview .bt-prevbar i'); if (bar2) bar2.style.width = Math.min(100, ct / 15 * 100).toFixed(1) + '%';
      }, 160);
      clearTimeout(preview.stopTimer);
      preview.stopTimer = setTimeout(function () { if (tok === preview.tok) stopPreview(); }, 15000);
    }).catch(function () {
      if (tok !== preview.tok) return;
      stopPreview(); toast('这首歌暂时无法试听');
    });
  }

  /* ================= 本地成绩 / 最近 / RKS ================= */
  var RECENT_KEY = 'fc.beat.recent';
  var BEST_KEY = 'fc.beat.v3.best';
  function readRecent() {
    var a = lsJSON(RECENT_KEY, []);
    return Array.isArray(a) ? a.filter(function (x) { return x && x.name && x.src; }).slice(0, 12) : [];
  }
  function remember(song) {
    if (!song || song.src === 'local') return readRecent(); // 本地文件 objectURL 刷新即失效，不写入最近
    var item = { id: song.id, mid: song.mid || '', src: song.src, name: song.name, artist: song.artist || '', album: song.album || '', cover: song.cover || '', dur: song.dur || 0, vip: !!song.vip };
    var list = readRecent().filter(function (x) { return !(x.src === item.src && String(x.id) === String(item.id)); });
    list.unshift(item); list = list.slice(0, 12);
    lsSet(RECENT_KEY, list);
    return list;
  }
  function songKey(s) { return String(s.src || '') + ':' + String(s.id || s.mid || s.name || ''); }
  var FAV_KEY = 'fc.beat.favs';
  function readFavs() { var a = lsJSON(FAV_KEY, []); return Array.isArray(a) ? a.filter(function (x) { return x && x.name && x.src; }) : []; }
  function isFavSong(s) { if (!s) return false; var k = songKey(s); return readFavs().some(function (x) { return songKey(x) === k; }); }
  function toggleFavSong(s) {
    if (!s) return false;
    var list = readFavs(), k = songKey(s), idx = -1;
    for (var i = 0; i < list.length; i++) { if (songKey(list[i]) === k) { idx = i; break; } }
    if (idx >= 0) list.splice(idx, 1);
    else list.unshift({ id: s.id || s.mid || s.name, mid: s.mid || '', src: s.src, name: s.name, artist: s.artist || '', album: s.album || '', cover: s.cover || '', dur: s.dur || 0 });
    lsSet(FAV_KEY, list.slice(0, 50));
    return idx < 0;
  }
  function allBests() { var o = lsJSON(BEST_KEY, {}); return o && typeof o === 'object' ? o : {}; }
  function bestFor(song, diff) {
    var b = allBests()[songKey(song)];
    return (b && b[diff]) || null;
  }
  function bestAny(song) {
    var b = allBests()[songKey(song)] || {}, out = null;
    ['AT', 'IN', 'HD', 'EZ'].forEach(function (d) { if (b[d] && (!out || (b[d].score || 0) > (out.score || 0))) out = b[d]; });
    return out;
  }
  function saveBest(song, diff, rec) {
    var all = allBests(), k = songKey(song);
    if (!all[k]) all[k] = {};
    var old = all[k][diff];
    var isNew = false;
    if (!old || rec.score > (old.score || 0)) { all[k][diff] = rec; isNew = true; }
    lsSet(BEST_KEY, all);
    return { isNew: isNew, old: old || null };
  }
  function gradeOf(score, c) {
    c = c || {};
    if ((c.bad || 0) === 0 && (c.miss || 0) === 0 && (c.good || 0) === 0 && (c.perfect || 0) > 0) return { key: 'phi', label: 'φ', cls: 'ph', flag: 'ALL PERFECT' };
    if ((c.bad || 0) === 0 && (c.miss || 0) === 0 && (c.perfect || 0) + (c.good || 0) > 0) return { key: 'fc', label: 'V', cls: 'v-blue', flag: 'FULL COMBO' };
    if (score >= 960000) return { key: 'v', label: 'V', cls: 'v-white', flag: '' };
    if (score >= 920000) return { key: 's', label: 'S', cls: 's', flag: '' };
    if (score >= 880000) return { key: 'a', label: 'A', cls: 'a', flag: '' };
    if (score >= 820000) return { key: 'b', label: 'B', cls: 'b', flag: '' };
    if (score >= 700000) return { key: 'c', label: 'C', cls: 'c', flag: '' };
    return { key: 'f', label: 'F', cls: 'f', flag: '' };
  }
  function rksValue() {
    var all = allBests(), arr = [], aps = [];
    Object.keys(all).forEach(function (k) {
      var o = all[k] || {};
      Object.keys(o).forEach(function (d) {
        var e = o[d]; if (!e || !e.acc || !e.level) return;
        if (e.acc < 0.70) return;
        var r = Math.pow((e.acc * 100 - 55) / 45, 2) * e.level;
        if (!isFinite(r)) return;
        arr.push(r); if (e.ap) aps.push(r);
      });
    });
    arr.sort(function (a, b) { return b - a; }); aps.sort(function (a, b) { return b - a; });
    var top = arr.slice(0, 27).concat(aps.slice(0, 3));
    if (!top.length) return 0;
    return Math.round((top.reduce(function (s, v) { return s + v; }, 0) / top.length) * 100) / 100;
  }
  function isUnlocked(song, diff, rd) {
    if (diff === 'EZ' || diff === 'HD') return true;
    if (rd && rd.trial) return true;
    var b = allBests()[songKey(song)] || {};
    if (diff === 'IN') {
      var hd = b.HD, inAny = null;
      if (hd && hd.score >= 920000) return true;
      if (rksValue() >= 11) return true;
      Object.keys(allBests()).forEach(function (k) {
        var e = allBests()[k].IN; if (e && e.score >= 880000 && (!inAny || e.score > inAny)) inAny = e.score;
      });
      return !!inAny;
    }
    if (diff === 'AT') {
      var inb = b.IN; return !!(inb && inb.score >= 920000);
    }
    return false;
  }
  function lockHint(diff) {
    return diff === 'IN' ? '未解锁 · 同曲 HD 达到 S（920000），或 RKS ≥ 11' : '未解锁 · 同曲 IN 达到 S（920000）';
  }

  /* ================= 页面状态 ================= */
  var state = {
    view: 'lobby', src: 'all', listMode: 'recent', list: [], selIndex: 0, selDiff: 'IN',
    layerList: [], layerOpen: false, lastQuery: '', results: { ncm: [], qq: [] }, query: '', searching: false, searchTok: 0,
    ready: null, readyTok: 0, prepLoading: false, recent: readRecent(), lobbyIdx: 0
  };
  var DIFFS = {
    EZ: { key: 'EZ', cls: 'ez', name: 'EZ', sub: '轻松 · 入门' },
    HD: { key: 'HD', cls: 'hd', name: 'HD', sub: '进阶 · 标准' },
    IN: { key: 'IN', cls: 'in', name: 'IN', sub: '高难 · 燃' },
    AT: { key: 'AT', cls: 'at', name: 'AT', sub: '隐藏 · 极限 · 非官方 AI 补缺' }
  };
  var DIFF_KEYS = ['EZ', 'HD', 'IN', 'AT'];
  var LEN_LABEL = { '30': '30 秒', '60': '60 秒', 'full': '全曲', 'cap': '试听片段' };

  /* ================= 顶栏 / 大厅 ================= */
  function profileName() {
    try {
      var q = App && App.qqAccount ? App.qqAccount() : null;
      if (q && q.nick) return q.nick;
      var u = App && App.user ? App.user() : null;
      if (u && (u.nickname || u.name || u.nick)) return u.nickname || u.name || u.nick;
    } catch (e) {}
    return '访客';
  }
  function renderProfile() {
    var nm = profileName();
    var n = $('#profName'); if (n) n.textContent = nm;
    var r = rksValue();
    var e = $('#profRks'); if (e) e.textContent = r > 0 ? ('RKS ' + r.toFixed(2)) : 'RKS --';
    var ln = $('#lobbyName'); if (ln) ln.textContent = nm;
    var la = $('#lobbyAv'); if (la) la.textContent = (nm || 'F').charAt(0).toUpperCase();
    var lr = $('#lobbyRks'); if (lr) lr.textContent = r > 0 ? r.toFixed(2) : '--';
  }
  function renderProfileModal() {
    var box = $('#profileBody'); if (!box) return;
    var all = allBests(), bests = 0, fc = 0, ap = 0;
    Object.keys(all).forEach(function (k) {
      var o = all[k] || {};
      Object.keys(o).forEach(function (d) { var e = o[d]; if (!e) return; bests++; if (e.fc) fc++; if (e.ap) ap++; });
    });
    var st = lsJSON('fc.beat.stats', { plays: 0 });
    var rks = rksValue(), favs = readFavs();
    var achs = [
      { n: '初次登台', d: '完成第一首曲目', ok: (st.plays || 0) >= 1 || bests > 0 },
      { n: '全连新星', d: '任意谱面达成 FULL COMBO', ok: fc > 0 },
      { n: 'φ 完美主义者', d: '任意谱面达成 ALL PERFECT', ok: ap > 0 },
      { n: '多线探索者', d: 'RKS 达到 11 或解锁 IN', ok: rks >= 11 },
      { n: '节奏常客', d: '累计完成 10 次演奏', ok: (st.plays || 0) >= 10 },
      { n: '曲库收藏家', d: '收藏 5 首歌曲', ok: favs.length >= 5 }
    ];
    var achHtml = achs.map(function (a) { return '<div class="pf-achitem' + (a.ok ? ' on' : '') + '"><i>' + (a.ok ? '✓' : '○') + '</i><div><b>' + a.n + '</b><small>' + a.d + '</small></div></div>'; }).join('');
    var favHtml = favs.length ? favs.map(function (s, i) {
      return '<div class="pf-favrow"><div><b>' + esc(s.name) + '</b><small>' + esc(s.artist || '未知歌手') + ' · ' + srcLabel(s.src) + '</small></div><button type="button" data-unfav="' + i + '">移除</button></div>';
    }).join('') : '<div class="pf-empty">还没有收藏。在选歌页点「☆ 收藏」，常玩的歌就会出现在这里。</div>';
    box.innerHTML = '<div class="pf-top"><b>' + esc(profileName()) + '</b><span>RKS ' + (rks > 0 ? rks.toFixed(2) : '--') + '</span></div>' +
      '<div class="pf-grid"><div class="pf-box"><b>' + (st.plays || 0) + '</b><small>演奏次数</small></div><div class="pf-box"><b>' + bests + '</b><small>最佳成绩</small></div><div class="pf-box"><b>' + fc + '</b><small>全连</small></div><div class="pf-box"><b>' + ap + '</b><small>ALL PERFECT</small></div></div>' +
      '<div class="pf-h">成就</div><div class="pf-ach">' + achHtml + '</div>' +
      '<div class="pf-h">我的收藏 · ' + favs.length + ' 首</div><div>' + favHtml + '</div>' +
      '<div class="pf-h">说明</div><div class="pf-empty">演奏次数、成就与收藏保存在本机；试听 TRIAL 不计入演奏次数与最佳成绩。</div>';
    box.querySelectorAll('[data-unfav]').forEach(function (b) {
      b.onclick = function () {
        var i = Number(b.getAttribute('data-unfav')), list = readFavs();
        if (!list[i]) return;
        list.splice(i, 1); lsSet(FAV_KEY, list);
        renderProfileModal();
        if (state.view === 'select') { if (state.listMode === 'fav') { state.list = readFavs(); state.selIndex = Math.min(state.selIndex, Math.max(0, state.list.length - 1)); renderSelect(); } else renderSelectRight(); }
        toast('已从收藏移除');
      };
    });
  }
  function openProfile() { if (preview.active) stopPreview(); renderProfileModal(); $('#profileModal').classList.add('on'); }
  function closeProfile() { $('#profileModal').classList.remove('on'); }
  var LOBBY_CARDS = [
    { key: 'recent', title: '最近游玩', sub: 'RECENT PLAY · FLUID BEAT' },
    { key: 'search', title: '双源曲库', sub: 'NETEASE + QQ · SEARCH TO CHART' },
    { key: 'fav', title: '我的收藏', sub: 'MY FAVORITES · SINGLE COLLECTION' }
  ];
  function lobbyOpenSearch() {
    unlockHit();
    enterSelect('search');
    openSearch(state.lastQuery || '');
  }
  function shiftLobby(delta) {
    var n = LOBBY_CARDS.length;
    state.lobbyIdx = ((state.lobbyIdx + delta) % n + n) % n;
    renderLobbyRecent();
  }
  function lobbyAction(idx) {
    var c = LOBBY_CARDS[idx]; if (!c) return;
    unlockHit();
    if (c.key === 'recent') {
      if (readRecent().length) enterSelect('recent'); else lobbyOpenSearch();
    } else if (c.key === 'search') {
      lobbyOpenSearch();
    } else if (c.key === 'fav') {
      state.listMode = 'fav'; state.src = 'fav'; state.list = readFavs(); state.selIndex = 0;
      state.results = { ncm: [], qq: [] }; state.layerList = []; state.layerOpen = false;
      showView('select'); renderSelect();
      if (state.list.length) { state.selDiff = defaultDiff(selectedSong()); renderSelectRight(); }
      else { toast('还没有收藏 · 在选歌页点「收藏」'); renderSelectRight(); }
    }
  }
  function renderLobbyRecent() {
    state.recent = readRecent();
    renderProfile();
    var n = LOBBY_CARDS.length;
    if (state.lobbyIdx < 0 || state.lobbyIdx >= n) state.lobbyIdx = 0;
    var idx = state.lobbyIdx, c = LOBBY_CARDS[idx], favs = readFavs();
    var title = $('#lobbyCardTitle'), sub = $('#lobbyCardSub'), art = $('#lobbyArt'), stats = $('#lobbyCardStats'), main = $('#lobbyMain');
    if (!c || !title) return;
    title.textContent = c.title; sub.textContent = c.sub;
    var cover = '', nums;
    if (c.key === 'recent') { cover = state.recent[0] && state.recent[0].cover || ''; nums = [state.recent.length + ' 首', '最近游玩', '即点即打']; }
    else if (c.key === 'fav') { cover = favs[0] && favs[0].cover || ''; nums = [favs.length + ' 首', '我的收藏', '本地保存']; }
    else { nums = ['网易云', 'QQ 音乐', '双源搜歌']; }
    if (art) {
      art.className = 'fb-ch-art art' + idx;
      art.style.backgroundImage = cover ? 'url("' + String(cover).replace(/"/g, '%22') + '")' : '';
    }
    if (stats) stats.innerHTML = nums.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
    if (main) main.setAttribute('aria-label', '进入 ' + c.title);
    var l1 = $('#lobbySideL1'), r1 = $('#lobbySideR1'), r2 = $('#lobbySideR2'), r3 = $('#lobbySideR3');
    if (l1) l1.textContent = LOBBY_CARDS[(idx - 1 + n) % n].title;
    if (r1) r1.textContent = LOBBY_CARDS[(idx + 1) % n].title;
    if (r2) r2.textContent = LOBBY_CARDS[(idx + 2) % n].title;
    if (r3) r3.textContent = 'Chapter 7';
    var dots = $$('#lobbyDots i');
    dots.forEach(function (d, i) { d.classList.toggle('on', i === idx); });
  }

  /* ================= 双源搜索 ================= */
  function srcLabel(src) { return src === 'qq' ? 'QQ 音乐' : src === 'local' ? '本地音频' : '网易云'; }
  function layerQuery(q) {
    q = String(q == null ? ($('#searchInput') ? $('#searchInput').value : '') : q).trim();
    if (!q) { toast('输入歌名或歌手再搜'); return; }
    state.query = q; state.lastQuery = q;
    var inp = $('#searchInput'); if (inp) inp.value = q;
    state.searching = true; state.results = { ncm: [], qq: [] };
    var my = ++state.searchTok;
    renderLayer();
    if (!App) { state.searching = false; $('#searchResults').innerHTML = '<div class="bt-loadingline">App 未加载，请刷新页面</div>'; return; }
    var pN = App.ncm('/cloudsearch', { keywords: q, limit: 30 }).then(function (j) {
      var arr = (j && j.result && j.result.songs) || [];
      return arr.map(App.mapNcmSong).filter(function (s) { return s && s.name; });
    }).catch(function () { return []; });
    var pQ = App.qqSearch(q, 20, 1).catch(function () { return []; });
    Promise.all([pN, pQ]).then(function (res) {
      if (my !== state.searchTok) return;
      state.searching = false;
      state.results.ncm = res[0] || [];
      state.results.qq = res[1] || [];
      // 双源交错
      var out = [], a = state.results.ncm, b = state.results.qq, n = Math.max(a.length, b.length);
      for (var i = 0; i < n; i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
      state.layerList = out;
      renderLayer();
    });
  }
  function renderLayer() {
    var meta = $('#searchMeta'), box = $('#searchResults'), btn = $('#searchSubmit');
    if (btn) { btn.disabled = state.searching; btn.textContent = state.searching ? '搜索中…' : '搜索双源'; }
    var S = (App && App.S) || {};
    var srcTxt = '网易云 ' + (S.ncmCk ? '已登录' : '未登录') + ' · QQ ' + (S.qqCk ? '已登录' : '未登录（部分试听 60s）');
    if (state.searching) {
      if (meta) meta.textContent = '正在同时搜索网易云与 QQ 音乐 · ' + srcTxt;
      box.innerHTML = '<div class="bt-loadingline">搜索中…</div>';
      return;
    }
    if (meta) meta.textContent = '网易云 ' + state.results.ncm.length + ' 首 · QQ ' + state.results.qq.length + ' 首 · ' + srcTxt + ' · 试听标 TRIAL，不计定数、不记成绩';
    if (!state.layerList.length) {
      box.innerHTML = '<div class="bt-empty">' + (state.query ? ('没有找到「' + esc(state.query) + '」相关曲目，换个关键词，或点上方热词试试。<br>QQ 未登录时部分曲目可能受限。') : '搜一首歌，现场生成 Phigros 式 AI 谱面。') + '</div>';
      return;
    }
    box.innerHTML = state.layerList.map(function (s, i) {
      var cov = s.cover ? '<img class="rc" src="' + esc(s.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '<span class="rc fb">♪</span>';
      var rr = s.src === 'qq' ? '<span class="rs qq">QQ · 试听/会员</span>' : '<span class="rs ncm">网易云</span>';
      return '<button type="button" class="bt-resrow" data-li="' + i + '">' + cov +
        '<span class="rt"><b>' + esc(s.name) + '</b><small>' + esc(s.artist || '未知歌手') + (s.album ? ' · ' + esc(s.album) : '') + (s.dur ? ' · ' + fmtDur(s.dur) : '') + '</small></span>' + rr + '</button>';
    }).join('');
  }
  function openSearch(q) {
    if (preview.active) stopPreview();
    state.layerOpen = true;
    var layer = $('#vSearchLayer'); layer.classList.add('on'); layer.setAttribute('aria-hidden', 'false');
    var inp = $('#searchInput');
    if (q != null) { inp.value = q; layerQuery(q); return; }
    if (state.query && state.layerList.length) { inp.value = state.query; renderLayer(); return; }
    var auto = state.lastQuery || '嘘月 ヨルシカ';
    inp.value = auto; layerQuery(auto);
  }
  function closeSearch() {
    state.layerOpen = false;
    var layer = $('#vSearchLayer'); layer.classList.remove('on'); layer.setAttribute('aria-hidden', 'true');
  }
  function pickFromLayer(song) {
    state.list = state.layerList.slice();
    state.layerList = state.layerList.slice();
    state.listMode = 'search'; state.src = 'all';
    state.selIndex = Math.max(0, state.list.indexOf(song));
    state.recent = remember(song);
    closeSearch();
    showView('select');
    renderSelect();
    state.selDiff = defaultDiff(song);
    renderSelectRight();
    prepareSong(song, state.selDiff);
  }

  /* ================= 选歌 ================= */
  function getFilteredList() {
    if (state.listMode === 'fav') return state.list.slice();
    if (state.listMode === 'search' && state.results.ncm.length + state.results.qq.length > 0 && state.layerList.length) {
      // 搜索模式：切顶栏来源时按双源结果筛选（与弹层同一批）
      var a = state.layerList;
      if (state.src === 'netease' || state.src === 'ncm') return a.filter(function (s) { return s.src !== 'qq'; });
      if (state.src === 'qq') return a.filter(function (s) { return s.src === 'qq'; });
      return a;
    }
    if (state.src === 'netease' || state.src === 'ncm') return state.list.filter(function (s) { return s.src !== 'qq'; });
    if (state.src === 'qq') return state.list.filter(function (s) { return s.src === 'qq'; });
    return state.list;
  }
  function selectedSong() {
    var fl = getFilteredList();
    if (state.listMode === 'search' && state.src !== 'all') {
      var cur = state.list[state.selIndex];
      if (cur && fl.indexOf(cur) >= 0) return cur;
      return fl[0] || null;
    }
    return state.list[state.selIndex] || fl[0] || null;
  }
  function defaultDiff(song, rd) {
    if (isUnlocked(song, 'AT', rd)) return 'AT';
    if (isUnlocked(song, 'IN', rd)) return 'IN';
    return 'HD';
  }
  function showView(v) {
    state.view = v;
    var app = $('#beatApp'); if (app) app.classList.toggle('lobby-mode', v === 'lobby');
    if (v !== 'select' && preview.active) stopPreview();
    ['lobby', 'select', 'ready'].forEach(function (k) {
      var el = $('#v' + k.charAt(0).toUpperCase() + k.slice(1));
      if (el) el.classList.toggle('on', k === v);
    });
    window.scrollTo(0, 0);
  }
  function enterSelect(mode) {
    state.listMode = mode || 'recent';
    state.layerList = []; state.results = { ncm: [], qq: [] };
    state.src = 'all';
    if (state.listMode === 'recent') {
      state.list = readRecent().slice();
      state.selIndex = 0;
    }
    showView('select');
    renderSelect();
    if (state.list.length) {
      state.selDiff = defaultDiff(selectedSong());
      renderSelectRight();
    } else {
      openSearch();
    }
  }
  function renderTabs() {
    $$('#srcTabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-src') === state.src); });
  }
  function renderSelect() {
    renderTabs();
    var fl = getFilteredList();
    if (state.listMode === 'recent' && fl.length) {
      var cur = state.list[state.selIndex];
      if (!cur || fl.indexOf(cur) < 0) state.selIndex = state.list.indexOf(fl[0]);
    }
    var box = $('#songList'), foot = $('#listFoot');
    if (!fl.length) {
      box.innerHTML = '<div class="bt-empty">' + (state.listMode === 'fav' ? '还没有收藏。<br>在选歌页点「☆ 收藏」，常玩的歌就会出现在这里。' : (state.listMode === 'recent' ? '还没有最近游玩记录。<br>点右上角「搜索歌曲」，搜网易云或 QQ 音乐，选一首歌现场打谱。' : '当前来源下没有歌曲，切回「双源」或重新搜索。')) + '</div>';
      if (foot) foot.textContent = '搜索网易云或 QQ 音乐，选一首歌现场打谱';
    } else {
      var curSel = selectedSong();
      box.innerHTML = fl.map(function (s, i) {
        var on = curSel && songKey(curSel) === songKey(s);
        var best = bestAny(s);
        var gd = best ? gradeOf(best.score, best).label : '—';
        var gcls = best ? gradeOf(best.score, best).cls : '';
        var lv = best ? (best.level ? best.level.toFixed(1) : '') : '';
        var cov = s.cover ? '<img class="rthumb" src="' + esc(s.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '<span class="rthumb fb">♪</span>';
        return '<button type="button" class="bt-row' + (on ? ' on' : '') + '" data-ri="' + i + '">' +
          cov +
          '<span class="tt"><b><em class="ridx">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</em>' + esc(s.name) + '</b><small>' + esc(s.artist || '未知歌手') + ' · ' + srcLabel(s.src) + ' · ' + (s.dur ? fmtDur(s.dur) : '--:--') + '</small></span>' +
          '<span class="rr"><span class="gd ' + gcls + '">' + gd + '</span><span class="lv">' + (lv ? 'Lv.' + lv : 'AI') + '</span></span></button>';
      }).join('');
      if (foot) foot.textContent = (state.listMode === 'search' ? '双源搜索结果' : state.listMode === 'fav' ? '我的收藏' : '最近演奏') + ' · 共 ' + fl.length + ' 首 · 选中后点大白三角现场打谱';
    }
    renderSelectRight();
  }
  function renderSelectRight() {
    var s = selectedSong();
    var img = $('#selCover'), fb = $('#selCoverFb');
    if (!s) {
      if (img) { img.classList.remove('on'); img.removeAttribute('src'); }
      $('#selName').textContent = '—'; $('#selArtist').textContent = '—'; $('#selSource').textContent = 'WAITING FOR A SONG';
      $('#selBadge').textContent = 'NETEASE / QQ';
      $('#selDiffs').innerHTML = '';
      var scb0 = $('#selScoreBig'); if (scb0) scb0.textContent = '-------';
      var sca0 = $('#selAccBig'); if (sca0) sca0.textContent = '--.--%';
      var scr0 = $('#selRankBig'); if (scr0) scr0.textContent = '—';
      $('#selDiffName').textContent = 'EZ 1.0 →'; $('#selBest').textContent = '选择难度后现场打谱';
      var fbtn0 = $('#selFav'); if (fbtn0) { fbtn0.classList.remove('on'); fbtn0.textContent = '☆ 收藏'; fbtn0.setAttribute('aria-pressed', 'false'); }
      if (preview.active) stopPreview(); else syncPreviewBtn();
      return;
    }
    if (preview.active && preview.key !== songKey(s)) stopPreview();
    if (s.cover) {
      img.onload = function () { img.classList.add('on'); if (fb) fb.style.display = 'none'; };
      img.onerror = function () { img.classList.remove('on'); if (fb) fb.style.display = 'grid'; };
      img.src = s.cover; img.classList.remove('on');
    } else { img.classList.remove('on'); img.removeAttribute('src'); if (fb) fb.style.display = 'grid'; }
    $('#selSource').textContent = (s.src === 'qq' ? 'QQ MUSIC' : 'NETEASE CLOUD MUSIC') + ' · SEARCH RESULT';
    $('#selName').textContent = s.name || '—';
    $('#selArtist').textContent = (s.artist || '未知歌手') + (s.album ? ' · ' + s.album : '') + (s.dur ? ' · ' + fmtDur(s.dur) : '');
    $('#selBadge').textContent = s.src === 'qq' ? 'QQ MUSIC' : 'NETEASE CLOUD';
    $('#selDiffs').innerHTML = DIFF_KEYS.map(function (d) {
      var best = bestFor(s, d), lock = !isUnlocked(s, d);
      var lv = best && best.level ? best.level : (s.constMap && s.constMap[d] != null ? Number(s.constMap[d]) : null);
      var num = lock ? '—' : (lv != null && isFinite(lv) ? lv.toFixed(1) : '--');
      return '<button type="button" class="bt-db ' + DIFFS[d].cls + (d === state.selDiff ? ' on' : '') + (lock ? ' lock' : '') + '" data-diff="' + d + '" aria-label="' + d + ' ' + num + '"><b>' + num + '</b><small>' + d + (lock ? ' · 锁' : '') + '</small></button>';
    }).join('');
    var bd = DIFFS[state.selDiff];
    $('#selDiffName').textContent = state.selDiff + ' · ' + bd.sub;
    var bestSel = bestFor(s, state.selDiff);
    $('#selBest').textContent = bestSel ? ('最高分 ' + padScore(bestSel.score) + ' · ' + gradeOf(bestSel.score, bestSel).label + (bestSel.level ? ' · Lv.' + bestSel.level.toFixed(1) : '')) : '尚未游玩 · 点击开始现场 AI 打谱';
    var scb = $('#selScoreBig'), sca = $('#selAccBig'), scr = $('#selRankBig');
    if (scb) scb.textContent = bestSel ? padScore(bestSel.score) : '-------';
    if (sca) sca.textContent = bestSel && bestSel.acc != null ? (bestSel.acc * 100).toFixed(2) + '%' : '--.--%';
    if (scr) scr.textContent = bestSel ? (bestSel.grade || gradeOf(bestSel.score, bestSel).label) : '—';
    var fbtn = $('#selFav'); if (fbtn) { var favOn = isFavSong(s); fbtn.classList.toggle('on', favOn); fbtn.setAttribute('aria-pressed', favOn ? 'true' : 'false'); fbtn.textContent = favOn ? '★ 已收藏' : '☆ 收藏'; }
    syncPreviewBtn();
  }
  function pickSelectRow(i) {
    var fl = getFilteredList();
    var s = fl[i]; if (!s) return;
    var same = selectedSong() && songKey(selectedSong()) === songKey(s);
    state.selIndex = state.list.indexOf(s);
    if (!same) state.selDiff = defaultDiff(s);
    renderSelect();
    // 选中即试听 15 秒（同一首不打断；点试听按钮可暂停/继续）
    previewSong(s, false);
  }
  function pickLayerRow(i) {
    var s = state.layerList[i]; if (s) pickFromLayer(s);
  }

  /* ================= 取流 / 探测 / 节奏分析 ================= */
  function probeDur(url, timeout) {
    return new Promise(function (resolve) {
      var a = new Audio(), done = false;
      var t = setTimeout(function () { fin(0); }, timeout || 6000);
      function fin(v) { if (done) return; done = true; clearTimeout(t); try { a.src = ''; } catch (e) {} resolve(v || 0); }
      a.preload = 'metadata';
      a.onloadedmetadata = function () { var d = a.duration; fin(isFinite(d) && d > 0 ? d : 0); };
      a.onerror = function () { fin(0); };
      try { a.src = url; } catch (e) { fin(0); }
    });
  }
  function fallbackAnalysis(why) { return { ok: false, bpm: 120, beats: [], why: why || '未能分析音频节拍', conf: 0 }; }
  function analyzeBuffer(buf, maxDur) {
    try {
      var sr = buf.sampleRate, dur = Math.min(buf.duration || 0, maxDur || 180, 180);
      if (dur < 4) return fallbackAnalysis('音频过短，无法分析节拍');
      var target = 11025, step = Math.max(1, Math.floor(sr / target)), rate = sr / step;
      var N = Math.floor(dur * rate), ch0 = buf.getChannelData(0), ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
      var mono = new Float32Array(N);
      for (var i = 0; i < N; i++) { var j = i * step; mono[i] = ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j]; }
      var hop = Math.max(64, Math.round(rate * 0.0232)), F = Math.floor(N / hop);
      if (F < 100) return fallbackAnalysis('音频过短，无法分析节拍');
      var frameDur = hop / rate, env = new Float32Array(F);
      for (var f = 0; f < F; f++) {
        var s = 0, base = f * hop;
        for (var k = 0; k < hop; k++) { var v = mono[base + k] || 0; s += v * v; }
        env[f] = Math.sqrt(s / hop);
      }
      var flux = new Float32Array(F);
      for (var x = 3; x < F; x++) { var d = (env[x] + env[x - 1]) - (env[x - 2] + env[x - 3]); flux[x] = d > 0 ? d : 0; }
      var fm = 0; for (var b = 0; b < F; b++) fm += flux[b]; fm /= F;
      var f2 = 0; for (var c = 0; c < F; c++) { flux[c] = Math.max(0, flux[c] - fm); f2 += flux[c] * flux[c]; }
      if (f2 <= 1e-9) return fallbackAnalysis('节奏信号不明显');
      var lagMin = Math.max(2, Math.floor(60 / 185 / frameDur)), lagMax = Math.min(F - 2, Math.ceil(60 / 70 / frameDur));
      var bestLag = -1, bestSc = -1, scores = {};
      for (var lag = lagMin; lag <= lagMax; lag++) {
        var sc = 0, cnt = 0;
        for (var n = 0; n + lag < F; n++) { sc += flux[n] * flux[n + lag]; cnt++; }
        sc = cnt ? sc / cnt : 0;
        var bpm0 = 60 / (lag * frameDur);
        sc *= 0.75 + 0.25 * Math.exp(-Math.pow((bpm0 - 125) / 55, 2));
        scores[lag] = sc; if (sc > bestSc) { bestSc = sc; bestLag = lag; }
      }
      if (bestLag < 0) return fallbackAnalysis('未找到稳定节拍');
      var l0 = scores[bestLag - 1], l1 = scores[bestLag], l2 = scores[bestLag + 1], frac = 0;
      if (l0 != null && l2 != null) { var den = l0 - 2 * l1 + l2; if (Math.abs(den) > 1e-9) frac = clamp(0.5 * (l0 - l2) / den, -0.5, 0.5); }
      var lagF = bestLag + frac, bpm = 60 / (lagF * frameDur);
      while (bpm < 85) bpm *= 2; while (bpm > 185) bpm /= 2;
      if (!isFinite(bpm) || bpm < 60 || bpm > 200) bpm = 120;
      var stepF = 60 / bpm / frameDur, phase = 0, bestPh = -1;
      for (var ph = 0; ph < stepF; ph += 0.25) {
        var sum = 0, c2 = 0;
        for (var tt = ph; tt < F; tt += stepF) { var idx = Math.round(tt); if (idx < F) { sum += flux[idx]; c2++; } }
        sum = c2 ? sum / c2 : 0; if (sum > bestPh) { bestPh = sum; phase = ph; }
      }
      var beats = [], t0 = phase * frameDur;
      while (t0 < 0.2) t0 += 60 / bpm;
      for (var bt = t0; bt < dur; bt += 60 / bpm) beats.push(Math.round(bt * 1000) / 1000);
      var conf = clamp(bestSc / (f2 / F * 1.5), 0, 1);
      return { ok: true, bpm: Math.round(bpm * 10) / 10, beats: beats, conf: conf, why: '', dur: dur };
    } catch (e) { return fallbackAnalysis('节拍分析出错'); }
  }
  function analyze(url, maxDur) {
    return new Promise(function (resolve) {
      var done = false, ctrl = (window.AbortController ? new AbortController() : null), ctx = null, abortT = 0, hardT = 0;
      function finish(res) {
        if (done) return; done = true;
        clearTimeout(abortT); clearTimeout(hardT);
        try { if (ctx && ctx.close) ctx.close(); } catch (e) {}
        resolve(res || fallbackAnalysis('音频分析超时，已降级 120 BPM 网格'));
      }
      abortT = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, 6500);
      hardT = setTimeout(function () { finish(fallbackAnalysis('音频分析超时，已降级 120 BPM 网格')); }, 9000);
      if (!window.fetch || !(window.AudioContext || window.webkitAudioContext)) { finish(fallbackAnalysis('浏览器不支持节拍分析')); return; }
      fetch(url, { mode: 'cors', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(function (ab) {
        if (done) return;
        var AC = window.AudioContext || window.webkitAudioContext;
        try { ctx = new AC(); } catch (e) { finish(fallbackAnalysis('音频分析上下文不可用')); return; }
        clearTimeout(abortT);
        var p;
        try {
          p = new Promise(function (res2, rej2) {
            var ret = null;
            try { ret = ctx.decodeAudioData(ab.slice(0), res2, rej2); } catch (e) { rej2(e); }
            if (ret && ret.then) ret.then(res2, rej2);
          });
        } catch (e) { finish(fallbackAnalysis('音频解码失败，已降级 120 BPM 网格')); return; }
        p.then(function (buf) { finish(analyzeBuffer(buf, maxDur)); }, function () { finish(fallbackAnalysis('音频解码失败，已降级 120 BPM 网格')); });
      }).catch(function (e) {
        finish(fallbackAnalysis((e && e.name === 'AbortError') ? '音频分析超时，已降级 120 BPM 网格' : ((e && e.message) || '音频跨域受限，已降级 120 BPM 网格')));
      });
    });
  }

  /* ================= 谱面生成 ================= */
  var APPROACH = 1.25;
  var U_POS = [0.14, 0.30, 0.50, 0.70, 0.86];
  var PAT = {
    EZ: [
      [{ b: 0, type: 'tap' }, { b: 2, type: 'tap' }],
      [{ b: 0, type: 'tap' }, { b: 1.5, type: 'tap' }, { b: 3, type: 'tap' }],
      [{ b: 0, type: 'hold', dur: 2 }, { b: 2.5, type: 'tap' }],
      [{ b: 0, type: 'tap' }, { b: 2, type: 'tap' }]
    ],
    HD: [
      [{ b: 0, type: 'tap' }, { b: 1, type: 'tap' }, { b: 2, type: 'tap' }, { b: 3, type: 'tap' }],
      [{ b: 0, type: 'tap' }, { b: 1, type: 'drag' }, { b: 1.5, type: 'drag' }, { b: 2, type: 'tap' }, { b: 3, type: 'tap' }],
      [{ b: 0, type: 'hold', dur: 1.5 }, { b: 2, type: 'tap' }, { b: 3, type: 'tap' }],
      [{ b: 0, type: 'tap' }, { b: 1.5, type: 'tap' }, { b: 2, type: 'flick' }, { b: 3, type: 'tap' }]
    ],
    IN: [
      [{ b: 0, type: 'tap' }, { b: 0.5, type: 'drag' }, { b: 1, type: 'tap' }, { b: 1.5, type: 'drag' }, { b: 2, type: 'tap' }, { b: 2.5, type: 'drag' }, { b: 3, type: 'tap' }],
      [{ b: 0, type: 'tap' }, { b: 0, type: 'tap', chord: true }, { b: 1, type: 'flick' }, { b: 2, type: 'tap' }, { b: 2.5, type: 'drag' }, { b: 3, type: 'drag' }],
      [{ b: 0, type: 'hold', dur: 2 }, { b: 0.5, type: 'drag' }, { b: 1.5, type: 'tap' }, { b: 2.5, type: 'tap' }, { b: 3, type: 'tap' }],
      [{ b: 0, type: 'tap' }, { b: 0.5, type: 'tap' }, { b: 1, type: 'flick' }, { b: 1.5, type: 'drag' }, { b: 2, type: 'tap' }, { b: 2.5, type: 'tap' }, { b: 3, type: 'flick' }]
    ],
    AT: [
      [{ b: 0, type: 'tap' }, { b: 0.25, type: 'tap' }, { b: 0.5, type: 'drag' }, { b: 0.75, type: 'tap' }, { b: 1, type: 'flick' }, { b: 1.5, type: 'tap' }, { b: 1.75, type: 'drag' }, { b: 2, type: 'tap' }, { b: 2.5, type: 'flick' }, { b: 2.75, type: 'tap' }, { b: 3, type: 'drag' }, { b: 3.5, type: 'tap' }],
      [{ b: 0, type: 'hold', dur: 2 }, { b: 0.5, type: 'drag' }, { b: 1, type: 'tap' }, { b: 1.5, type: 'drag' }, { b: 2, type: 'flick' }, { b: 2.5, type: 'tap' }, { b: 2.75, type: 'tap' }, { b: 3, type: 'drag' }, { b: 3.5, type: 'flick' }],
      [{ b: 0, type: 'tap' }, { b: 0, type: 'tap', chord: true }, { b: 0.5, type: 'tap' }, { b: 0.75, type: 'drag' }, { b: 1.25, type: 'tap' }, { b: 1.5, type: 'flick' }, { b: 2, type: 'tap' }, { b: 2, type: 'tap', chord: true }, { b: 2.5, type: 'drag' }, { b: 2.75, type: 'tap' }, { b: 3.25, type: 'flick' }, { b: 3.5, type: 'tap' }],
      [{ b: 0, type: 'flick' }, { b: 0.5, type: 'tap' }, { b: 0.75, type: 'tap' }, { b: 1, type: 'drag' }, { b: 1.5, type: 'tap' }, { b: 1.75, type: 'flick' }, { b: 2, type: 'tap' }, { b: 2.25, type: 'tap' }, { b: 2.5, type: 'drag' }, { b: 3, type: 'flick' }, { b: 3.25, type: 'tap' }, { b: 3.5, type: 'drag' }]
    ]
  };
  // PEC / RPE 缓动编号（1=Linear, 2=OutSine … 与 Phira 文档一致）
  function pecEase(type, t) {
    t = clamp(t, 0, 1);
    switch (Number(type) || 1) {
      case 2: return Math.sin(t * Math.PI / 2);
      case 3: return 1 - Math.cos(t * Math.PI / 2);
      case 4: return 1 - (1 - t) * (1 - t);
      case 5: return t * t;
      case 6: return -(Math.cos(Math.PI * t) - 1) / 2;
      case 7: return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      case 8: return 1 - Math.pow(1 - t, 3);
      case 9: return t * t * t;
      case 10: return 1 - Math.pow(1 - t, 4);
      case 11: return t * t * t * t;
      case 12: return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      case 13: return t < .5 ? 8 * Math.pow(t, 4) : 1 - Math.pow(-2 * t + 2, 4) / 2;
      case 14: return 1 - Math.pow(1 - t, 5);
      case 15: return Math.pow(t, 5);
      case 16: return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
      case 17: return t <= 0 ? 0 : Math.pow(2, 10 * t - 10);
      case 18: return Math.sqrt(Math.max(0, 1 - Math.pow(t - 1, 2)));
      case 19: return 1 - Math.sqrt(Math.max(0, 1 - t * t));
      case 20: return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
      case 21: return 2.70158 * t * t * t - 1.70158 * t * t;
      case 22: return t < .5 ? (1 - Math.sqrt(Math.max(0, 1 - 4 * t * t))) / 2 : (Math.sqrt(Math.max(0, 1 - Math.pow(-2 * t + 2, 2))) + 1) / 2;
      case 24: return t <= 0 ? 0 : (t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * Math.PI / 3)) + 1);
      case 25: return t <= 0 ? 0 : (t >= 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * (2 * Math.PI / 3)));
      case 26: { var x = t; if (x < 1 / 2.75) return 7.5625 * x * x; if (x < 2 / 2.75) { x -= 1.5 / 2.75; return 7.5625 * x * x + .75; } if (x < 2.5 / 2.75) { x -= 2.25 / 2.75; return 7.5625 * x * x + .9375; } x -= 2.625 / 2.75; return 7.5625 * x * x + .984375; }
      case 27: return 1 - pecEase(26, 1 - t);
      case 28: return t < .5 ? (1 - pecEase(26, 1 - 2 * t)) / 2 : (1 + pecEase(26, 2 * t - 1)) / 2;
      case 29: return t <= 0 ? 0 : (t >= 1 ? 1 : (t < .5 ? -Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * (2 * Math.PI / 4.5)) / 2 : Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * (2 * Math.PI / 4.5)) / 2 + 1));
      default: return t;
    }
  }
  function interpKeys(keys, t) {
    if (!keys || !keys.length) return [0.5, 0.79, 0, 0.84, 1];
    if (t <= keys[0][0]) return keys[0].slice(1);
    var last = keys[keys.length - 1];
    if (t >= last[0]) return last.slice(1);
    var lo = 0, hi = keys.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (keys[mid][0] <= t) lo = mid; else hi = mid; }
    var a = keys[lo], b = keys[hi], rawU = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
    var smooth = rawU * rawU * (3 - 2 * rawU); // AI 谱沿用缓入缓出
    var hasEase = a.length > 6 && a[6] != null;
    var uxy = hasEase ? pecEase(a[6], rawU) : smooth;
    var urot = hasEase && a[7] != null ? pecEase(a[7], rawU) : smooth;
    var ua = hasEase && a[8] != null ? pecEase(a[8], rawU) : (hasEase ? uxy : smooth);
    function lv(k, u) { var av = a[k] == null ? 1 : a[k], bv = b[k] == null ? 1 : b[k]; return av + (bv - av) * u; }
    return [lv(1, uxy), lv(2, uxy), lv(3, urot), lv(4, uxy), lv(5, ua)];
  }
  // 各难度副判定线的登场小节（与 buildChart 的排键窗口保持一致）
  var LINE_FROM = { EZ: [0], HD: [0, 2], IN: [0, 2, 4], AT: [0, 2, 4, 6] };
  function buildLines(diff, endT, salt, bpm) {
    var D = Math.max(6, endT);
    var beat = 60 / (bpm || 120), barSec = beat * 4;
    var key = diff === 'AT' ? 3 : diff === 'IN' ? 2 : diff === 'HD' ? 1 : 0;
    var saltPh = ((Number(salt) || 0) * 0.63) % 6.283;
    var defs = [];
    // 主判定线：全程稳定托底，小幅平移 / 倾斜 / 缩放
    defs.push({ x: .5, y: .79, ang: 0, span: .86, mx: .045, my: .03, ma: key === 0 ? .035 : key === 1 ? .07 : key === 2 ? .11 : .15, ms: .02, phase: saltPh, freq: .85, base: 1 });
    if (key >= 1) defs.push({ x: .5, y: .29, ang: key === 1 ? .10 : -.12, span: key === 1 ? .74 : .70, mx: .09, my: .07, ma: key === 1 ? .22 : .34, ms: .05, phase: 1.6 + saltPh, freq: 1.12, base: .86 });
    if (key >= 2) defs.push({ x: .64, y: .54, ang: -.52, span: .64, mx: .08, my: .09, ma: .58, ms: .05, phase: 3.1 + saltPh, freq: 1.27, base: .82 });
    if (key >= 3) defs.push({ x: .35, y: .55, ang: 1.12, span: .58, mx: .09, my: .08, ma: .78, ms: .06, phase: 4.7 + saltPh, freq: 1.4, base: .78 });
    var fromArr = LINE_FROM[diff] || [0];
    var lines = [];
    for (var li = 0; li < defs.length; li++) {
      var d = defs[li], fromBar = fromArr[li] || 0;
      var keys = [], maxK = Math.ceil(D / barSec) + 1;
      for (var k = 0; k <= maxK; k++) {
        var ts = Math.min(D, k * barSec);
        var w1 = Math.sin(k * d.freq + d.phase), w2 = Math.cos(k * d.freq * .63 + d.phase * 1.7);
        var x = d.x + (w1 * d.mx + w2 * d.mx * .35) * (key === 0 ? 1 : (0.7 + Math.min(1, k / 6) * .5));
        var y = d.y + (w2 * d.my + w1 * d.my * .25);
        var ang = d.ang + w1 * d.ma + w2 * d.ma * .18;
        var span = d.span + w2 * d.ms;
        if (li === 0) { ang = clamp(ang, -.24, .24); y = clamp(y, .72, .84); x = clamp(x, .42, .58); }
        else { ang = clamp(ang, -1.45, 1.45); y = clamp(y, .2, .82); x = clamp(x, .2, .8); }
        var alpha = 1;
        if (fromBar > 0) {
          if (k < fromBar) alpha = 0;
          else if (k === fromBar) alpha = .25;
          else if (k === fromBar + 1) alpha = .7;
          else alpha = 1;
        }
        keys.push([Math.round(ts * 1000) / 1000, Math.round(clamp(x, .1, .9) * 1000) / 1000, Math.round(clamp(y, .14, .88) * 1000) / 1000, Math.round(ang * 1000) / 1000, Math.round(clamp(span, .42, 1.02) * 1000) / 1000, alpha]);
      }
      lines.push({ keys: keys, base: d.base, alphaFrom: fromBar });
    }
    return lines;
  }
  var DENSITY = {
    soft: { label: '保守', mult: 0.78 },
    std: { label: '标准', mult: 1.0 },
    hard: { label: '狂暴', mult: 1.30 }
  };
  function buildChart(rd, diffKey, endT, density, salt) {
    endT = Math.max(4, Math.min(endT, rd.dur || 600));
    var bpm = rd.analysis && rd.analysis.bpm ? rd.analysis.bpm : 120;
    var beat = 60 / bpm, barSec = beat * 4;
    var beats = (rd.analysis && rd.analysis.ok && rd.analysis.beats && rd.analysis.beats.length) ? rd.analysis.beats.slice() : [];
    if (beats.length < 8) { beats = []; for (var s0 = 0.35; s0 < Math.min(rd.dur || 600, 240); s0 += beat) beats.push(Math.round(s0 * 1000) / 1000); }
    var firstIdx = 0; while (firstIdx < beats.length && beats[firstIdx] < 1.0) firstIdx++;
    var startBeatTime = beats[firstIdx] || 1.0;
    if (diffKey !== 'EZ' && diffKey !== 'HD' && diffKey !== 'IN' && diffKey !== 'AT') diffKey = 'HD';
    var lvl = diffKey === 'EZ' ? 0 : diffKey === 'HD' ? 1 : diffKey === 'IN' ? 2 : 3;
    var lineCount = lvl + 1;
    var activeFrom = LINE_FROM[diffKey] || [0];
    if (density !== 'soft' && density !== 'std' && density !== 'hard') density = (rd && rd.density) || 'std';
    if (salt == null) salt = (rd && rd.seedSalt) || 0;
    var densMul = DENSITY[density].mult;
    var saltMix = salt ? (Math.imul((salt + 7) | 0, 2654435761) >>> 0) : 0;
    var seedBase = hashStr(songKey(rd.song)) + diffKey.charCodeAt(0) * 97 + saltMix;
    var rand = mulberry32((seedBase) >>> 0);
    var notes = [], bars = Math.max(0, Math.floor((endT - startBeatTime - 0.45) / barSec));
    var UG = [0.08, 0.16, 0.25, 0.34, 0.43, 0.50, 0.57, 0.66, 0.75, 0.84, 0.92];
    function uc(f) { return 0.10 + 0.80 * clamp(f, 0, 1); }
    function nearSame(line, u, t, dur) {
      for (var i = 0; i < notes.length; i++) {
        var o = notes[i];
        if (o.line !== line) continue;
        if (o.type === 'hold' && t > o.t - 0.065 && t < o.t + o.dur + 0.065 && Math.abs(o.u - u) < 0.055) return true;
        if (dur > 0 && t <= o.t && t + dur > o.t - 0.065 && Math.abs(o.u - u) < 0.055) return true;
        if (Math.abs(o.t - t) < 0.065 && Math.abs(o.u - u) < 0.048) return true;
      }
      return false;
    }
    function pushNote(type, t, dur, line, u) {
      if (t < 0.55 || t > endT - 0.14) return null;
      if (!isFinite(u)) u = 0.5;
      line = clamp(Math.round(line), 0, lineCount - 1);
      if (rd && rd.analysis && rd.analysis.ok && beats.length) {
        // 保持判定线有效窗口：不往尚未登场的副线上排键
      }
      u = clamp(u, 0.07, 0.93);
      if (nearSame(line, u, t, dur || 0)) return null;
      if (type === 'hold') {
        dur = Math.max(0.22, Math.min(dur || 0.4, endT - t - 0.06));
        if (dur < 0.2) return null;
      } else dur = 0;
      var n = { type: type, t: Math.round(t * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, line: line, u: Math.round(u * 1000) / 1000, judged: false, done: false, result: null, holding: false };
      notes.push(n); return n;
    }
    // 每个小节根据段落能量与密度生成官方常见短语
    for (var bar = 0; bar < bars; bar++) {
      var barT = startBeatTime + bar * barSec;
      if (barT > endT - 1.2) break;
      var fpos = bars > 1 ? bar / (bars - 1) : 0;
      var sec = fpos < 0.10 ? 0 : fpos < 0.37 ? 1 : fpos < 0.66 ? 2 : fpos < 0.80 ? 3 : 4; // 前奏/主歌/副歌/间奏/高潮
      var mainLine = 0;
      if (lvl >= 1) {
        var rLine = rand();
        if (lvl >= 3) { mainLine = rLine < 0.52 ? 0 : rLine < 0.74 ? 1 : rLine < 0.9 ? 2 : 3; }
        else if (rLine < 0.58) mainLine = 0;
        else if (rLine < 0.8) mainLine = 1;
        else mainLine = Math.min(lineCount - 1, 2);
      }
      var line = clamp(mainLine, 0, lineCount - 1);
      var alt = (line + 1) % lineCount, alt2 = (line + 2) % lineCount;
      var useAlt = lineCount > 1 && bar >= (activeFrom[alt] || 0) + 1;
      var useAlt2 = lineCount > 2 && bar >= (activeFrom[alt2] || 0) + 1;
      function okLine(ln) { return (ln < lineCount) && bar >= (activeFrom[ln] || 0); }
      // 当前小节内绝对时间
      function add(type, b, durBeats, ln, u) {
        ln = ln % lineCount; if (!okLine(ln)) ln = 0;
        var t = barT + b * beat;
        if (t >= endT - 0.2) return null;
        return pushNote(type, t, (durBeats || 0) * beat, ln, u);
      }
      var ph = null;
      // ---- 短语实现 ----
      function phrStair(dir) {
        var n = lvl === 0 ? 4 : lvl === 1 ? 6 : lvl === 2 ? 8 : 12;
        var step = lvl >= 2 ? 0.25 : 0.5;
        var hardAccent = 0;
        for (var i = 0; i < n; i++) {
          var b = i * step; if (b > 3.72) break;
          if (density === 'soft' && lvl >= 1 && i % 4 === 3) continue;
          var fr = i / (n - 1); if (dir < 0) fr = 1 - fr;
          var u = uc(fr);
          var ty = (i === n - 1 && (lvl >= 1 || bar % 3 === 0)) ? 'flick' : 'tap';
          add(ty, b, 0, line, u);
          if (lvl >= 2 && i % 4 === 0 && useAlt) add('tap', b, 0, alt, 1 - u);
          if (density === 'hard' && lvl >= 1 && i % 4 === 1 && useAlt) add('tap', b, 0, alt, 0.16 + 0.68 * ((i / 3 + bar) % 1));
        }
        if (density === 'hard' && lvl === 0) { add('tap', 1.5, 0, 0, 0.72); add('tap', 3.25, 0, 0, 0.28); }
        return true;
      }
      function phrTrill(three) {
        var n = lvl === 0 ? 4 : lvl === 1 ? 6 : lvl === 2 ? 8 : 12;
        var step = lvl >= 2 ? 0.25 : 0.5;
        var us = three ? [0.28, 0.72, 0.50] : [0.30, 0.70];
        for (var i = 0; i < n; i++) {
          var b = i * step; if (b > 3.72) break;
          if (density === 'soft' && i % 4 === 3) continue;
          add((i >= n - 2 && lvl >= 2 && i === n - 1) ? 'flick' : 'tap', b, 0, line, us[i % us.length]);
          if (density === 'hard' && lvl >= 1 && i % 4 === 2 && useAlt) add('tap', b, 0, alt, 1 - us[i % us.length]);
          if (lvl >= 2 && i % 4 === 0 && useAlt && !three) add('drag', b + step * 0.5, 0, alt, 0.5);
        }
        return true;
      }
      function phrChord() {
        var seq = lvl === 0 ? [0, 2] : lvl === 1 ? [0, 1, 2, 3] : [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
        for (var i = 0; i < seq.length; i++) {
          var b = seq[i]; if (b > 3.72) break;
          if (density === 'soft' && i % 4 === 3) continue;
          var u1 = UG[(i * 2 + bar + 1) % UG.length], u2 = 1 - u1;
          var isFlick = (lvl >= 2 && (i % 4 === 2 || i === seq.length - 1));
          add(isFlick ? 'flick' : 'tap', b, 0, line, u1);
          if (lvl === 0) { if (i % 2 === 0) add('tap', b, 0, line, clamp(u2 + 0.1, 0.1, 0.9)); }
          else if (useAlt) add(lvl >= 2 && i % 4 === 3 ? 'flick' : 'tap', b, 0, alt, u2);
          else add('tap', b, 0, line, clamp(u2 + 0.08, 0.1, 0.9));
          if (density === 'hard' && useAlt2 && i % 2 === 1) add('tap', b, 0, alt2, 0.25 + 0.5 * ((i + bar) % 2));
        }
        return true;
      }
      function phrHoldMix() {
        var hu = bar % 2 ? 0.30 : 0.70;
        var durBeats = lvl === 0 ? 3.0 : lvl === 1 ? 3.2 : 3.6;
        var h = add('hold', 0, durBeats, line, hu); if (!h) return false;
        var melodyLine = useAlt ? alt : line;
        var count = lvl === 0 ? 4 : lvl === 1 ? 6 : 7;
        for (var i = 1; i <= count; i++) {
          var b = i * 0.5; if (b > durBeats - 0.15) break;
          if (density === 'soft' && i % 4 === 3) continue;
          var mu;
          if (melodyLine === line) mu = hu < 0.5 ? 0.62 + 0.2 * ((i % 2)) : 0.18 + 0.2 * ((i % 2));
          else mu = 0.16 + 0.68 * ((i * 2 + bar) % 5) / 4;
          var ty = (i === count && lvl >= 2) ? 'flick' : (i % 3 === 0 ? 'drag' : 'tap');
          add(ty, b, 0, melodyLine, mu);
          if (lvl >= 2 && i % 4 === 2) add('drag', b + 0.25, 0, line, hu < 0.5 ? 0.72 : 0.28);
          if (density === 'hard' && lvl >= 1 && i % 2 === 1 && useAlt) add('tap', b, 0, alt, clamp(1 - mu, 0.12, 0.88));
        }
        return true;
      }
      function phrFlickRun() {
        if (lvl < 1) return phrStair(bar % 2 ? -1 : 1);
        var n = lvl === 1 ? 4 : lvl === 2 ? 6 : 8;
        for (var i = 0; i < n; i++) {
          var b = i * 0.5; if (b > 3.72) break;
          if (density === 'soft' && i % 3 === 2) continue;
          var u = i % 2 ? 0.74 : 0.26;
          add('flick', b, 0, line, u);
          if (i % 2 === 1) add('tap', b + 0.25, 0, useAlt ? alt : line, 0.5);
          else if (lvl >= 1) add('tap', b + 0.25, 0, line, 0.5);
          if (lvl >= 2 && i % 2 === 0 && useAlt) add('flick', b, 0, alt, 1 - u);
          if (density === 'hard' && i % 2 === 0 && useAlt2) add('tap', b + 0.25, 0, alt2, 0.35 + 0.3 * (i % 2));
        }
        return true;
      }
      function phrDragArc() {
        var n = lvl === 0 ? 6 : lvl === 1 ? 8 : lvl === 2 ? 12 : 16;
        var step = lvl === 0 ? 0.5 : 0.25;
        var inv = (bar % 2 === 1);
        for (var i = 0; i < n; i++) {
          var b = i * step; if (b > 3.72) break;
          if (density === 'soft' && i % 4 === 3) continue;
          var fr = i / (n - 1);
          var arc = Math.sin(fr * Math.PI);
          var u = inv ? 0.88 - 0.76 * arc : 0.12 + 0.76 * arc;
          add('drag', b, 0, line, u);
          if (i % 4 === 0) add('tap', b, 0, useAlt ? alt : line, 1 - u);
          if (density === 'hard' && lvl >= 1 && i % 4 === 2 && useAlt) add('tap', b, 0, alt, clamp(0.5 + (i % 3 - 1) * 0.22, 0.15, 0.85));
        }
        return true;
      }
      function phrStream() {
        if (lvl === 0) return phrStair(bar % 2 ? -1 : 1);
        var n = lvl === 1 ? 8 : 16;
        var step = lvl === 1 ? 0.5 : 0.25;
        var dir = rand() < 0.5 ? 1 : -1;
        var cyc = lvl === 1 ? 8 : 8;
        for (var i = 0; i < n; i++) {
          var b = i * step; if (b > 3.72) break;
          if (density === 'soft' && i % 4 === 3) continue;
          var k = i % cyc, fr = k / (cyc - 1); if (dir < 0) fr = 1 - fr;
          var u = uc(fr);
          add((i === n - 1) ? 'flick' : 'tap', b, 0, line, u);
          if (lvl >= 2 && i % 4 === 0 && useAlt) add('tap', b, 0, alt, clamp(1 - u, 0.1, 0.9));
          if (density === 'hard' && lvl >= 1 && i % 8 === 4 && useAlt) add('drag', b + step * 0.5, 0, alt, 0.3 + 0.4 * rand());
          if (lvl >= 2 && i === 0 && useAlt2 && bar % 2 === 0) add('hold', 0, 3.4, alt2, 0.5);
        }
        return true;
      }
      function phrDoubleHold() {
        if (lvl === 0) return phrHoldMix();
        var h1 = add('hold', 0, 3.6, line, 0.26); if (!h1) return false;
        if (useAlt) add('hold', 0, 3.6, alt, 0.74);
        var melodyLine = useAlt2 ? alt2 : (useAlt ? alt : line);
        for (var i = 1; i <= 6; i++) {
          var b = i * 0.5; if (b > 3.5) break;
          if (density === 'soft' && i % 3 === 0) continue;
          var ty = i === 6 ? 'flick' : (i % 2 === 0 ? 'drag' : 'tap');
          add(ty, b, 0, melodyLine, 0.16 + 0.68 * ((i * 3 + bar) % 5) / 4);
          if (density === 'hard' && i % 2 === 1) add('tap', b, 0, line, 0.62);
        }
        return true;
      }
      function phrMixed() {
        // 前半：楼梯交互；后半：双押 + Flick + Drag 尾杀
        var first = bar % 2 ? 1 : -1;
        var n = lvl >= 2 ? 8 : 6, step = lvl >= 2 ? 0.25 : 0.5;
        for (var i = 0; i < n; i++) {
          var b = i * step; if (b > 1.9) break;
          if (density === 'soft' && i % 4 === 3) continue;
          var fr = i / (n - 1); if (first < 0) fr = 1 - fr;
          var u = uc(fr);
          add(i === n - 1 ? 'flick' : 'tap', b, 0, line, u);
          if (lvl >= 2 && i % 4 === 0 && useAlt) add('tap', b, 0, alt, 1 - u);
        }
        // 后半小节
        var b2 = 2.0;
        add('tap', b2, 0, line, 0.24);
        add('tap', b2, 0, useAlt ? alt : line, 0.76);
        add('flick', b2 + 0.5, 0, line, 0.36);
        add('flick', b2 + 0.5, 0, useAlt ? alt : line, 0.64);
        if (density !== 'soft') { add('drag', b2 + 0.75, 0, line, 0.5); add('drag', b2 + 1.0, 0, useAlt ? alt : line, 0.4); add('drag', b2 + 1.25, 0, line, 0.6); }
        if (density === 'hard' && useAlt2) add('hold', b2 + 0.75, 1.0, alt2, 0.5);
        return true;
      }
      // ---- 按段落选择短语（官方曲目常见：前奏稀、主歌稳、副歌密、间奏呼吸、高潮爆发） ----
      var pools = {
        EZ: [
          ['stair', 'dragArc'],
          ['stair', 'holdMix', 'dragArc', 'trill'],
          ['stair', 'chord', 'holdMix', 'dragArc'],
          ['dragArc', 'holdMix'],
          ['chord', 'stair', 'holdMix']
        ],
        HD: [
          ['stair', 'holdMix'],
          ['stair', 'chord', 'dragArc', 'holdMix', 'trill'],
          ['stream', 'chord', 'holdMix', 'flickRun', 'dragArc'],
          ['dragArc', 'holdMix', 'trill'],
          ['stream', 'mixed', 'flickRun', 'chord', 'holdMix']
        ],
        IN: [
          ['holdMix', 'dragArc', 'stair'],
          ['stair', 'trill', 'chord', 'holdMix', 'dragArc', 'stream'],
          ['stream', 'mixed', 'chord', 'holdMix', 'flickRun', 'doubleHold', 'dragArc'],
          ['dragArc', 'holdMix', 'trill'],
          ['stream', 'mixed', 'flickRun', 'doubleHold', 'chord', 'stair']
        ],
        AT: [
          ['holdMix', 'dragArc', 'stair'],
          ['stair', 'trill', 'chord', 'holdMix', 'dragArc', 'stream'],
          ['stream', 'mixed', 'chord', 'holdMix', 'flickRun', 'doubleHold', 'dragArc'],
          ['dragArc', 'holdMix', 'trill', 'doubleHold'],
          ['stream', 'mixed', 'flickRun', 'doubleHold', 'chord', 'stair']
        ]
      };
      var pool = pools[diffKey][sec];
      // 前奏/收尾留白一点，避免一上来就糊脸
      if (sec === 0 && bar === 0) ph = 'holdMix';
      else if (sec === 4 && bar === bars - 1) ph = lvl >= 1 ? 'phrFinal' : 'chord';
      else ph = pool[Math.floor(rand() * pool.length) % pool.length];
      // 密度：保守也偶尔跳过整小节前半部分？不跳过，保持可玩
      if (density === 'hard' && lvl >= 1 && ph !== 'stream' && ph !== 'mixed') {
        // 狂暴档在每小节补 1~2 个副线叠键
        if (useAlt) add('tap', 1.0 + (bar % 2) * 0.5, 0, alt, 0.14 + 0.72 * rand());
        if (useAlt2) add('tap', 2.5, 0, alt2, 0.18 + 0.64 * rand());
      }
      if (ph === 'stair') phrStair(bar % 2 ? -1 : 1);
      else if (ph === 'trill') phrTrill(bar % 3 === 0);
      else if (ph === 'chord') phrChord();
      else if (ph === 'holdMix') phrHoldMix();
      else if (ph === 'flickRun') phrFlickRun();
      else if (ph === 'dragArc') phrDragArc();
      else if (ph === 'stream') phrStream();
      else if (ph === 'doubleHold') phrDoubleHold();
      else if (ph === 'mixed') phrMixed();
      else {
        // 尾杀：双押 + flick 收束
        add('tap', 0, 0, line, 0.3); add('tap', 0, 0, useAlt ? alt : line, 0.7);
        add('flick', 0.5, 0, line, 0.4); add('flick', 0.5, 0, useAlt ? alt : line, 0.6);
        add('hold', 1.0, 2.6, line, 0.5);
        if (useAlt) add('drag', 1.25, 0, alt, 0.25), add('drag', 1.75, 0, alt, 0.75), add('drag', 2.25, 0, alt, 0.35), add('drag', 2.75, 0, alt, 0.65);
      }
    }
    notes.sort(function (a, b) { return a.t - b.t || a.line - b.line || a.u - b.u; });
    var lv = rd.constMap ? rd.constMap[diffKey] : 1;
    // 密度对体感定数做小幅修正，并保持官方常用区间：EZ 1–7 / HD 3–12 / IN 7–15 / AT 13–16.5
    var lvAdj = density === 'hard' ? (diffKey === 'EZ' ? 0.2 : diffKey === 'AT' ? 0.1 : 0.3) : density === 'soft' ? (diffKey === 'EZ' ? -0.1 : -0.3) : 0;
    var lvMin = diffKey === 'AT' ? 13 : diffKey === 'IN' ? 7 : diffKey === 'HD' ? 3.5 : 1;
    var lvMax = diffKey === 'AT' ? 16.5 : diffKey === 'IN' ? 15 : diffKey === 'HD' ? 12 : 7;
    lv = Math.round(clamp(lv + lvAdj, lvMin, lvMax) * 10) / 10;
    return { diff: diffKey, notes: notes, lines: buildLines(diffKey, endT, salt, bpm), endT: endT, count: notes.length, level: lv, source: 'ai', ai: true, trial: !!rd.trial, density: density };
  }

  /* ================= .pec 本地谱面导入（真实 PEC 文本 + 官方 JSON） ================= */
  function toNum(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function trackLerp(a, b, f) {
    if (Array.isArray(a)) { var out = []; for (var i = 0; i < a.length; i++) out.push(a[i] + ((b[i] == null ? a[i] : b[i]) - a[i]) * f); return out; }
    return a + (b - a) * f;
  }
  // PEC 通道：events 已换算成秒；instant 为瞬时事件，其余按 ease 从当前值缓动到目标值
  function pecTrack(events, defVal) {
    var evs = (events || []).slice().sort(function (a, b) { return a.s - b.s || (a.inst ? -1 : 1); });
    var segs = [], cur = defVal, prev = 0;
    for (var i = 0; i < evs.length; i++) {
      var ev = evs[i], st = Math.max(0, ev.s), en = ev.inst ? st : Math.max(st, ev.e);
      if (st > prev + 0.0005) segs.push({ s: prev, e: st, v0: cur, v1: cur, ease: 1 });
      if (ev.inst) {
        cur = ev.to; if (st > prev) prev = st;
      } else if (ev.s < 0 && ev.e > 0) {
        // 负偏移事件：先求出 0 秒时的缓动值，再从 0 秒继续到终点
        var rawD = Math.max(0.0001, ev.e - ev.s), v0 = trackLerp(cur, ev.to, pecEase(ev.ease, (0 - ev.s) / rawD));
        if (en > 0.0005) segs.push({ s: 0, e: en, v0: v0, v1: ev.to, ease: Number(ev.ease) || 1 });
        cur = ev.to; if (en > prev) prev = en;
      } else {
        if (st < prev) st = prev;
        if (en > st + 0.0005) segs.push({ s: st, e: en, v0: cur, v1: ev.to, ease: Number(ev.ease) || 1 });
        cur = ev.to; if (en > prev) prev = en;
      }
    }
    return { segs: segs, tail: prev, val: cur };
  }
  function trackVal(track, t) {
    if (track == null) return 0;
    if (typeof track !== 'object' || !track.segs) return track;
    var segs = track.segs;
    if (!segs.length) return track.val;
    if (t <= segs[0].s) return segs[0].v0;
    var last = segs[segs.length - 1];
    if (t >= last.e) return last.v1;
    var lo = 0, hi = segs.length - 1, idx = 0;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (segs[mid].s <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    var g = segs[idx];
    if (t <= g.s) return g.v0;
    if (t >= g.e) return g.v1;
    var f = pecEase(g.ease, (t - g.s) / Math.max(0.0001, g.e - g.s));
    return trackLerp(g.v0, g.v1, f);
  }
  function parsePec(text, rd, diffKey) {
    var raw = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!raw) throw new Error('谱面文件是空的');
    if (raw.charAt(0) === '{' || raw.charAt(0) === '[') return parsePecJson(raw, rd, diffKey);
    return parsePecText(raw, rd, diffKey);
  }
  // 官方 JSON（formatVersion 1/3 的 judgeLineList，精简兼容旧导入）
  function parsePecJson(raw, rd, diffKey) {
    var obj = null;
    try { obj = JSON.parse(raw); } catch (e) {
      var i = raw.indexOf('{');
      if (i >= 0) { try { obj = JSON.parse(raw.slice(i)); } catch (e2) { obj = null; } }
    }
    if (!obj) throw new Error('不是可解析的 PEC 文本或 JSON 谱面');
    if (!obj.judgeLineList && obj.chart && obj.chart.judgeLineList) obj = obj.chart;
    var bpm = toNum(obj.BPM, toNum(obj.bpm, 120));
    var linesRaw = obj.judgeLineList || [];
    if (!linesRaw.length) throw new Error('JSON 里没有 judgeLineList（PEC 纯文本请直接选 .pec 文件）');
    var offset = toNum(obj.offset, 0);
    var lines = [], notes = [], maxT = 0, maxX = 0;
    linesRaw.forEach(function (ln) { (ln.Notes || []).concat(ln.notesAbove || [], ln.notesBelow || []).forEach(function (nt) { var px = Math.abs(toNum(nt.positionX, 0)); if (px > maxX) maxX = px; }); });
    linesRaw.slice(0, 4).forEach(function (ln, li) {
      var lb = toNum(ln.bpm, bpm) || bpm, lbBeat = 60 / lb;
      var pose = li === 0 ? { x: .5, y: .79, ang: 0, span: .84 } : li === 1 ? { x: .5, y: .36, ang: -.16, span: .68 } : li === 2 ? { x: .5, y: .57, ang: -.48, span: .66 } : { x: .63, y: .56, ang: -1.24, span: .58 };
      lines.push({ keys: [[0, pose.x, pose.y, pose.ang, pose.span, 1], [1e6, pose.x, pose.y, pose.ang, pose.span, 1]], base: 1 });
      var list = (ln.Notes || []).concat(ln.notesAbove || [], ln.notesBelow || []);
      list.forEach(function (nt) {
        var ty = Number(nt.type);
        var type = ty === 2 ? 'drag' : ty === 3 ? 'hold' : ty === 4 ? 'flick' : 'tap';
        var t = offset + toNum(nt.beat, toNum(nt.time, 0)) * lbBeat;
        var dur = type === 'hold' ? Math.max(0.15, toNum(nt.holdTime, 0) * lbBeat) : 0;
        if (t < 0 || t > (rd.dur || 600) - 0.05) return;
        var px = toNum(nt.positionX, 0);
        var u = maxX > 1.5 ? clamp(.5 + px / (maxX * 2) * .8, .08, .92) : clamp(.5 + px * .38, .08, .92);
        notes.push({ type: type, t: Math.round(t * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, line: li, u: Math.round(u * 1000) / 1000, below: false, judged: false, done: false, result: null, holding: false });
        maxT = Math.max(maxT, t + dur);
      });
    });
    if (!notes.length) throw new Error('谱面里没有可用的音符（版本不受支持或超出曲长）');
    notes.sort(function (a, b) { return a.t - b.t || a.line - b.line || a.u - b.u; });
    var endT = Math.min(rd.dur || 600, Math.max(4, Math.ceil(maxT + 1.2)));
    return { diff: diffKey, notes: notes, lines: lines.concat(buildLines(diffKey, endT).slice(lines.length)), endT: endT, count: notes.length, level: rd.constMap ? rd.constMap[diffKey] : 1, source: 'pec', ai: false, trial: !!rd.trial };
  }
  // PEC 纯文本：offset 首行、bp 多 BPM、cp/cm/d、ca/cf 判定线轨迹、n1~n4 音符、#/& 倍率
  function parsePecText(raw, rd, diffKey) {
    var srcLines = raw.split(/\r?\n/);
    var offsetMs = 0, offsetRead = false;
    var bpmRaw = [], evMap = {}, noteRaw = [], pending = null;
    var numRe = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
    function ensureEv(li) {
      li = Math.max(0, Math.min(63, li | 0));
      if (!evMap[li]) evMap[li] = { pos: [], rot: [], alpha: [] };
      return evMap[li];
    }
    for (var i = 0; i < srcLines.length; i++) {
      var ln = srcLines[i].replace(/^\uFEFF/, '').trim();
      if (!ln) continue;
      if (!offsetRead && numRe.test(ln)) { offsetMs = Number(ln); offsetRead = true; continue; }
      if (ln.charAt(0) === '#') { if (pending) { var sv = parseFloat(ln.slice(1).trim()); if (isFinite(sv)) pending.spd = sv; } continue; }
      if (ln.charAt(0) === '&') { if (pending) { var wv = parseFloat(ln.slice(1).trim()); if (isFinite(wv)) pending.w = wv; } continue; }
      var tok = ln.split(/\s+/);
      var cmd = tok[0];
      if (cmd === 'bp') {
        var bbeat = toNum(tok[1], 0), bbpm = toNum(tok[2], 0);
        if (bbpm > 0) bpmRaw.push({ beat: bbeat, bpm: bbpm });
      } else if (cmd === 'cp' || cmd === 'cd' || cmd === 'ca') {
        var li = parseInt(tok[1], 10); if (!isFinite(li) || li < 0) continue;
        var beat = toNum(tok[2], 0), ev = ensureEv(li);
        if (cmd === 'cp') ev.pos.push({ s: beat, e: beat, to: [toNum(tok[3], 1024), toNum(tok[4], 700)], ease: 1, inst: true });
        else if (cmd === 'cd') ev.rot.push({ s: beat, e: beat, to: toNum(tok[3], 0), ease: 1, inst: true });
        else ev.alpha.push({ s: beat, e: beat, to: toNum(tok[3], 255), ease: 1, inst: true });
      } else if (cmd === 'cm' || cmd === 'cr' || cmd === 'cf') {
        var cli = parseInt(tok[1], 10); if (!isFinite(cli) || cli < 0) continue;
        var cs = toNum(tok[2], 0), ce = toNum(tok[3], cs), cev = ensureEv(cli);
        if (cmd === 'cm') cev.pos.push({ s: cs, e: ce, to: [toNum(tok[4], 1024), toNum(tok[5], 700)], ease: toNum(tok[6], 1), inst: false });
        else if (cmd === 'cr') cev.rot.push({ s: cs, e: ce, to: toNum(tok[4], 0), ease: toNum(tok[5], 1), inst: false });
        else cev.alpha.push({ s: cs, e: ce, to: toNum(tok[4], 255), ease: 1, inst: false });
      } else if (cmd === 'cv') {
        // 流速事件只做兼容读取：本引擎按时间伸缩轨道，不影响判定时刻
      } else if (/^n[1-4]$/.test(cmd)) {
        if (tok.length < 6) continue;
        var kind = cmd.charAt(1), nli = parseInt(tok[1], 10);
        if (!isFinite(nli) || nli < 0) continue;
        var sB, eB, nx, aboveRaw, fakeRaw;
        if (kind === '2') { sB = toNum(tok[2], 0); eB = toNum(tok[3], sB); nx = toNum(tok[4], 0); aboveRaw = tok[5]; fakeRaw = tok[6]; }
        else { sB = toNum(tok[2], 0); eB = sB; nx = toNum(tok[3], 0); aboveRaw = tok[4]; fakeRaw = tok[5]; }
        var aboveN = parseInt(aboveRaw, 10); if (!isFinite(aboveN)) aboveN = 1;
        var spec = { line: nli, kind: kind, sBeat: sB, eBeat: eB, x: nx, above: aboveN, fake: parseInt(fakeRaw, 10) === 1, spd: 1, w: 1 };
        noteRaw.push(spec); pending = spec;
      }
      // 其它未知指令忽略，保持对导出器扩展的兼容
    }
    if (!noteRaw.length) throw new Error('没有找到 PEC 音符行（n1/n2/n3/n4），请确认文件是 PEC 文本');
    // 多 BPM 拍→秒换算
    var bpmMap = {};
    bpmRaw.forEach(function (x) { var k = Math.round(x.beat * 1e6) / 1e6; if (isFinite(k) && x.bpm > 0) bpmMap[k] = x.bpm; });
    var bpmKeys = Object.keys(bpmMap).map(Number).sort(function (a, b) { return a - b; });
    if (!bpmKeys.length) { bpmMap[0] = 120; bpmKeys = [0]; }
    if (!Object.prototype.hasOwnProperty.call(bpmMap, 0)) { bpmMap[0] = bpmMap[bpmKeys[0]]; bpmKeys.push(0); bpmKeys.sort(function (a, b) { return a - b; }); }
    var bpSegs = [], bpSec = 0, bpPrev = bpmKeys[0], bpBpm = bpmMap[bpmKeys[0]];
    for (var bi = 0; bi < bpmKeys.length; bi++) {
      var bkB = bpmKeys[bi]; if (bkB > bpPrev) { bpSegs.push({ beat: bpPrev, sec: bpSec, bpm: bpBpm }); bpSec += (bkB - bpPrev) * 60 / bpBpm; bpPrev = bkB; }
      bpBpm = bpmMap[bkB];
    }
    bpSegs.push({ beat: bpPrev, sec: bpSec, bpm: bpBpm });
    function beatToSec(b) {
      if (b <= bpSegs[0].beat) return (b - bpSegs[0].beat) * 60 / bpSegs[0].bpm;
      var lo = 0, hi = bpSegs.length - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (bpSegs[mid].beat <= b) lo = mid; else hi = mid; }
      var sg = bpSegs[lo]; return sg.sec + (b - sg.beat) * 60 / sg.bpm;
    }
    var offsetSec = (offsetMs - 175) / 1000; // PEC 首行毫秒偏移，Phira 同源算法减 175ms
    function tAt(beat) { return beatToSec(beat) + offsetSec; }
    function mkTrack(evs, defVal, conv) {
      var arr = (evs || []).map(function (ev) {
        return { s: tAt(ev.s), e: ev.inst ? tAt(ev.s) : tAt(ev.e), to: conv(ev.to), ease: ev.ease || 1, inst: !!ev.inst };
      });
      return pecTrack(arr, defVal);
    }
    // 音符
    var notes = [], maxT = 0, maxLine = 0;
    var durLim = (rd.dur || 600) - 0.03;
    noteRaw.forEach(function (sp) {
      if (sp.line > maxLine) maxLine = sp.line;
      if (sp.fake) return; // 假音符不计分、不判定，与官方规则一致，导入时过滤
      var type = sp.kind === '1' ? 'tap' : sp.kind === '2' ? 'hold' : sp.kind === '3' ? 'flick' : 'drag';
      var t0 = tAt(sp.sBeat), t1 = tAt(sp.eBeat);
      if (!isFinite(t0)) return;
      if (t0 < -0.08) {
        if (type === 'hold' && t1 < 0) return;
        t0 = 0;
      }
      if (t0 > durLim) return;
      var dur = 0;
      if (type === 'hold') { t1 = Math.min(t1, durLim); dur = Math.max(0.05, t1 - t0); }
      var u = clamp(0.5 + sp.x / 2048, 0, 1);
      notes.push({ type: type, t: Math.round(t0 * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, line: sp.line, u: Math.round(u * 10000) / 10000, below: sp.above !== 1, judged: false, done: false, result: null, holding: false });
      if (t0 + dur > maxT) maxT = t0 + dur;
    });
    if (!notes.length) throw new Error('谱面里没有可用的真音符（可能全是假音符或超出曲长）');
    notes.sort(function (a, b) { return a.t - b.t || a.line - b.line || a.u - b.u; });
    Object.keys(evMap).forEach(function (k) { if (Number(k) > maxLine) maxLine = Number(k); });
    var endT = Math.min(rd.dur || 600, Math.max(4, Math.ceil(maxT + 1.5)));
    // 判定线：每条线独立 pos / rot / alpha 轨迹，坐标系 PEC 2048×1400 → 归一化舞台
    var lines = [];
    for (var li = 0; li <= maxLine; li++) {
      var ev = evMap[li] || { pos: [], rot: [], alpha: [] };
      var tracks = {
        pos: mkTrack(ev.pos, [0.5, 0.5], function (v) { return [v[0] / 2048, 1 - v[1] / 1400]; }),
        rot: mkTrack(ev.rot, 0, function (v) { return v * Math.PI / 180; }),
        alpha: mkTrack(ev.alpha, 1, function (v) { return v < 0 ? 0 : clamp(v / 255, 0, 1); })
      };
      lines.push({ keys: [], tracks: tracks, span: 1, base: 1 });
    }
    var speedTag = noteRaw.filter(function (n) { return n.spd !== 1 || n.w !== 1; }).length;
    return { diff: diffKey, notes: notes, lines: lines, endT: endT, count: notes.length, level: rd.constMap ? rd.constMap[diffKey] : 1, source: 'pec', format: 'pec', ai: false, trial: !!rd.trial, bpm: bpSegs[0] ? bpSegs[0].bpm : 120, fakeSkipped: noteRaw.length - notes.length, speedTag: speedTag };
  }

  /* ================= 准备页 / 打谱报告 ================= */
  function buildConstMap(rd) {
    var conf = rd.analysis && rd.analysis.ok ? rd.analysis.conf : 0;
    var bpm = rd.analysis && rd.analysis.bpm ? rd.analysis.bpm : 120;
    var dur = rd.dur || 120;
    var dens = (bpm / 120) * (0.86 + 0.28 * conf) + clamp(dur / 120, 0.4, 2) * 0.55;
    var ez = clamp(1.6 + (dens - 1) * 2.8, 1.0, 7.0);
    var hd = clamp(ez + 2.8, 3.5, 12.0);
    var inn = clamp(hd + 3.3, 7.0, 15.0);
    var at = clamp(inn + 2.6, 13.0, 16.5);
    function r1(v) { return Math.round(v * 10) / 10; }
    return { EZ: r1(ez), HD: r1(hd), IN: r1(inn), AT: r1(at) };
  }
  function chartLen(rd, lenKey) {
    var d = rd.dur || 120;
    if (lenKey === '30') return Math.min(30, d);
    if (lenKey === '60') return Math.min(60, d);
    if (lenKey === 'cap') return Math.min(rd.cap || 30, d || 30, 60);
    return Math.min(d, 600);
  }
  function defaultLen(rd) {
    if (rd.trial) return 'cap';
    return (rd.dur || 0) <= 420 ? 'full' : '60';
  }
  function rebuildReadyCharts() {
    var rd = state.ready; if (!rd) return;
    var endT = chartLen(rd, rd.len);
    rd.charts = {};
    DIFF_KEYS.forEach(function (d) { rd.charts[d] = buildChart(rd, d, endT, rd.density || 'std', rd.seedSalt || 0); });
    if (rd.pecImport && rd.pecImport.diff) rd.charts[rd.pecImport.diff] = rd.pecImport.chart;
    // 锁定状态可能因成绩变化：重新判断当前难度
    if (!rd.trial && !rd.localAudio && !isUnlocked(rd.song, rd.diff, rd) && !rd.pecImport) rd.diff = defaultDiff(rd.song, rd);
  }
  function getChart(rd, diff) { return rd.charts[diff]; }
  function cancelReady() {
    state.readyTok++; state.ready = null;
    if (state.list && state.list.length) { showView('select'); renderSelect(); }
    else enterSelect('recent');
  }
  function bindReadyCancel() {
    var rb = $('#readyBack'); if (rb) rb.onclick = cancelReady;
  }
  function renderReadyLoading(msg) {
    var box = $('#readyBody');
    box.innerHTML = '<button type="button" class="bt-backlink" id="readyBack">‹ 返回选歌</button>' +
      '<div class="bt-panel" style="margin-top:20px"><div class="bt-kicker"><i></i> ANALYZING</div><h3>' + esc(msg || '正在取流并分析节奏…') + '</h3><div class="bt-rnote">先探测音频时长与试听标记，再分析真实 BPM 与拍点相位；跨域受限时会降级到 120 BPM 网格并明确标注。</div></div>';
    bindReadyCancel();
  }
  function chartStat(ch) {
    var st = { tap: 0, drag: 0, flick: 0, hold: 0 };
    ((ch && ch.notes) || []).forEach(function (n) { if (st[n.type] != null) st[n.type]++; });
    return 'Tap ' + st.tap + ' · Drag ' + st.drag + ' · Flick ' + st.flick + ' · Hold ' + st.hold;
  }
  function prepareSong(song, preferredDiff) {
    if (!song) return;
    if (preview.active) stopPreview();
    var my = ++state.readyTok;
    state.ready = null;
    showView('ready');
    renderReadyLoading('正在准备《' + (song.name || '歌曲') + '》…');
    var isLocal = song && song.src === 'local' && song.localUrl;
    if (!App && !isLocal) { toast('App 未加载，请刷新'); return; }
    unlockHit();
    var rd = { song: song, url: '', trial: false, cap: 0, dur: 0, analysis: null, charts: {}, diff: preferredDiff || 'IN', len: 'full', constMap: {}, pecImport: null, loading: true, coverErr: false, density: 'std', seedSalt: 0, localAudio: !!isLocal };
    state.ready = rd;
    var urlP = isLocal ? Promise.resolve({ url: song.localUrl, trial: false, cap: 0 }) : App.songURL(song);
    urlP.then(function (u) {
      if (my !== state.readyTok) return;
      if (!u || !u.url) throw new Error('没有取到播放地址');
      rd.url = u.url;
      return probeDur(u.url, 6500).then(function (md) {
        if (my !== state.readyTok) return;
        var reported = Number(song.dur) || 0;
        var guessedTrial = !!u.trial || (reported > 0 && md > 0 && reported > md + 8 && md <= 80);
        rd.dur = Math.round((md > 0 ? md : (reported || (guessedTrial ? (u.cap || 30) : 120))) * 10) / 10;
        rd.trial = guessedTrial;
        rd.cap = u.cap || (guessedTrial ? Math.min(md || 60, 60) : 0);
        if (rd.trial && !rd.cap) rd.cap = Math.min(rd.dur, 60);
        if (rd.dur < 3) throw new Error('音频时长异常，换一首试试');
        rd.len = defaultLen(rd);
        rd.analysis = fallbackAnalysis('正在分析…');
        var pA = analyze(rd.url, 180).catch(function () { return fallbackAnalysis('音频分析失败'); });
        return pA.then(function (an) {
          if (my !== state.readyTok) return;
          rd.analysis = an || fallbackAnalysis('音频分析失败');
          rd.constMap = buildConstMap(rd);
          rd.diff = (rd.trial ? (preferredDiff || 'IN') : (preferredDiff && (rd.localAudio || isUnlocked(song, preferredDiff, rd)) ? preferredDiff : defaultDiff(song, rd)));
          rebuildReadyCharts();
          rd.loading = false;
          // 封面 CORS 预载（失败不影响游玩）
          rd.coverImg = null;
          if (song.cover) {
            try {
              var im = new Image(); im.crossOrigin = 'anonymous';
              im.onload = function () { if (state.ready === rd) { rd.coverImg = im; renderReady(); } };
              im.src = song.cover;
            } catch (e) {}
          }
          state.recent = remember(song);
          renderProfile(); renderLobbyRecent();
          renderReady();
        });
      });
    }).catch(function (e) {
      if (my !== state.readyTok) return;
      var msg = (e && e.message) || '取流失败';
      var box = $('#readyBody');
      box.innerHTML = '<button type="button" class="bt-backlink" id="readyBack">‹ 返回选歌</button>' +
        '<div class="bt-panel" style="margin-top:20px"><div class="bt-kicker"><i></i> CANNOT START</div><h3>这首歌暂时不能开打</h3>' +
        '<div class="bt-rnote">' + esc(msg) + ' · 换一首歌，或先在 Fluid Cloud 登录网易云 / QQ 音乐后再来。</div>' +
        '<div class="bt-rgo"><button type="button" class="bt-chip on" id="readyRetry">重试</button><button type="button" class="bt-chip" id="readyToSearch">搜索别的歌</button></div></div>';
      bindReadyCancel();
      var rt = $('#readyRetry'); if (rt) rt.onclick = function () { prepareSong(song, preferredDiff); };
      var rs = $('#readyToSearch'); if (rs) rs.onclick = function () { enterSelect('search'); openSearch(state.lastQuery || (song.name || '') + ' ' + (song.artist || '')); };
    });
  }
  function renderReady() {
    var rd = state.ready; if (!rd) return;
    var s = rd.song, an = rd.analysis || fallbackAnalysis('');
    var cov = s.cover ? '<img src="' + esc(s.cover) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '';
    var bpmTxt = an.ok ? (an.bpm + ' BPM') : ('降级 120 BPM · ' + esc(an.why || '未分析'));
    var confTxt = an.ok ? ('拍点置信度 ' + Math.round((an.conf || 0) * 100) + '%') : '固定网格 · 可正常游玩';
    var badges = '<span class="bt-rbadge' + (an.ok ? '' : ' ai') + '">' + (an.ok ? 'AI 节奏分析 · 真实拍点' : 'AI 降级打谱 · 固定网格') + '</span> ' +
      (rd.charts[rd.diff] && rd.charts[rd.diff].ai ? '<span class="bt-rbadge ai">AI 生成 · 非官方</span> ' : '<span class="bt-rbadge">本地 .pec · 真实解析</span> ') +
      (rd.trial ? '<span class="bt-pill trial">TRIAL 试听 ' + Math.round(chartLen(rd, 'cap')) + 's · 不计定数 · 不记成绩</span>' : '');
    var rows = DIFF_KEYS.map(function (d) {
      var ch = getChart(rd, d); if (!ch) return '';
      var lock = !rd.trial && !rd.localAudio && !isUnlocked(s, d, rd) && !(rd.pecImport && rd.pecImport.diff === d);
      var on = rd.diff === d;
      var srcTag = ch.ai ? 'AI 生成 · 非官方' : '本地 .pec · 真实解析';
      return '<div class="bt-diffrow' + (on ? ' on' : '') + '">' +
        '<div class="dl ' + DIFFS[d].cls + '">' + d + '</div>' +
        '<div class="dm"><b>' + esc(ch.level.toFixed(1)) + ' <span style="font:700 11px Space Grotesk,monospace;color:#8b93a3">定数约 · ' + ch.count + ' notes</span></b>' +
          '<small>' + DIFFS[d].sub + ' · ' + srcTag + (lock ? ' · ' + lockHint(d) : '') + '</small></div>' +
        '<button type="button" class="dpick' + (lock ? ' lock' : '') + '" data-rdiff="' + d + '">' + (lock ? '未解锁' : (on ? '已选择' : '选择')) + '</button></div>';
    }).join('');
    var lenChips = '';
    if (rd.trial) {
      lenChips = '<button type="button" class="bt-chip on">试听片段 ' + Math.round(chartLen(rd, 'cap')) + ' 秒</button>';
    } else {
      var lens = [];
      if (rd.dur > 35) { lens.push('30'); if (rd.dur > 65) lens.push('60'); }
      lens.push('full');
      lenChips = lens.map(function (l) {
        var dis = (l === '30' && rd.dur <= 35) || (l === '60' && rd.dur <= 61 && l !== '60' && rd.dur <= 35);
        return '<button type="button" class="bt-chip' + (rd.len === l ? ' on' : '') + '" data-rlen="' + l + '">' + (l === 'full' ? ('全曲 ' + Math.round(rd.dur) + 's') : LEN_LABEL[l]) + '</button>';
      }).join('');
    }
    var cur = getChart(rd, rd.diff);
    var canGo = !!cur;
    var densChips = ['soft', 'std', 'hard'].map(function (k) {
      return '<button type="button" class="bt-chip' + ((rd.density || 'std') === k ? ' on' : '') + '" data-rdens="' + k + '">' + DENSITY[k].label + '</button>';
    }).join('');
    var statLine = cur ? ('当前 ' + rd.diff + ' · ' + cur.count + ' notes · ' + chartStat(cur) + (cur.ai ? ' · 密度 ' + DENSITY[rd.density || 'std'].label + (rd.seedSalt ? ' · 重打谱 #' + rd.seedSalt : '') : ' · 本地 .pec')) : '';
    var box = $('#readyBody');
    box.innerHTML =
      '<button type="button" class="bt-backlink" id="readyBack">‹ 返回选歌</button>' +
      '<div class="bt-rhead">' +
        '<div class="jacket">' + cov + '<div class="jfb" style="display:' + (s.cover ? 'none' : 'grid') + '">FLUID BEAT</div></div>' +
        '<div><div class="bt-kicker"><i></i> CHART GENERATION REPORT</div><h2>' + esc(s.name || '—') + '</h2>' +
          '<p>' + esc(s.artist || '未知歌手') + ' · ' + srcLabel(s.src) + ' · 时长 ' + fmtDur(rd.dur) + ' · ' + bpmTxt + ' · ' + confTxt + '</p>' +
          '<div style="margin-top:7px">' + badges + '</div></div>' +
      '</div>' +
      '<div class="bt-rgrid">' +
        '<div class="bt-panel"><h3>AI 四难度打谱报告</h3>' + rows +
          '<div class="bt-rnote">难度区间遵循官方常用范围：EZ 1–7 / HD 3–12 / IN 7–15 / AT 13–16.5；定数由 BPM、能量与时长估算。' + (rd.trial ? ' 试听谱不参与定数、不写最佳成绩与 RKS。' : '') + '</div>' +
          '<div class="bt-density"><b>AI 打谱密度</b><div class="bt-lenrow">' + densChips + '</div><button type="button" class="bt-chip" id="readyRegen">↻ 重新打谱</button><button type="button" class="bt-chip" id="readyExport">导出谱面 JSON</button></div>' +
          '<div class="bt-rnote" id="chartStat">' + esc(statLine) + '</div>' +
          '<div class="bt-rgo">' +
            '<button type="button" class="bt-bigplay" id="readyPlay" ' + (canGo ? '' : 'disabled') + '><i>▷</i><b>开始游玩 ' + rd.diff + (rd.trial ? ' · TRIAL' : ' Lv.' + (cur ? cur.level.toFixed(1) : '—')) + '</b></button>' +
            '<span class="bt-fine">' + (rd.trial ? 'TRIAL：不计定数 · 不记成绩' : '开始前会先确认横屏；支持键盘 / 触屏 / 鼠标') + '</span>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<div class="bt-pecbox" style="margin-top:0;margin-bottom:12px"><b>本地谱面 .pec（真实 PEC 文本解析）</b><small>支持 cp/cm/cd/cr/ca/cf 判定线事件、多 BPM、n1~n4 全部键型、背面下落、假音符过滤与缓动；旧版 JSON（judgeLineList/Notes）也兼容。音乐从选歌页「本地音频」选，或在当前歌曲上直接替换 ' + rd.diff + ' 谱面；解析失败不会改动 AI 谱。</small>' +
            '<input type="file" id="pecFile" accept=".pec,.txt,.json,application/json,text/plain"><div class="bt-fine" id="pecMsg">' + (rd.pecImport ? ('已载入 ' + (rd.pecImport.chart.format === 'pec' ? 'PEC 文本' : 'JSON') + ' · ' + rd.pecImport.chart.count + ' notes' + (rd.pecImport.chart.fakeSkipped ? '（跳过 ' + rd.pecImport.chart.fakeSkipped + ' 假音符）' : '') + ' · 覆盖 ' + rd.pecImport.diff) : '未导入，使用 AI 生成 · 非官方谱面') + '</div></div>' +
          '<div class="bt-panel"><h3>游玩长度</h3><div class="bt-lenrow">' + lenChips + '</div>' +
            '<div class="bt-rnote">' + (rd.trial ? '试听片段仅生成对应试听长度的谱面，不会记录最佳成绩与 RKS。' : '长度只截取谱面，不改变原曲速度；全曲谱面最长 600 秒。') + '</div></div>' +
          '<div class="bt-panel" style="margin-top:14px"><h3>判定与计分</h3>' +
            '<div class="bt-rnote">Perfect ±80ms · Good ±160ms · Bad ±180ms · Drag 自动 ±100ms · Flick ±140ms<br>ACC=(P+0.65G)/N · Score=900000×ACC+100000×MaxCombo/N · Bad/Miss 0 分</div>' +
            '<div class="bt-rnote">打击音效：Phira 同源 Tap / Drag / Flick 采样，WebAudio 低延迟播放；可在暂停或大厅右上角 ⚙ 调节音量与谱面延时。</div></div>' +
        '</div>' +
      '</div>';
    bindReadyCancel();
    $$('#readyBody [data-rdens]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-rdens');
        if (rd.density === k) return;
        rd.density = k;
        if (rd.pecImport && rd.pecImport.diff === rd.diff) toast('当前难度正在使用本地 .pec 谱，密度仅影响 AI 谱');
        rebuildReadyCharts(); renderReady();
      };
    });
    var rg = $('#readyRegen'); if (rg) rg.onclick = function () {
      rd.seedSalt = (rd.seedSalt || 0) + 1;
      rebuildReadyCharts(); renderReady();
      toast(rd.pecImport && rd.pecImport.diff === rd.diff ? '已重新生成 AI 谱 · 当前仍使用 .pec' : '已重新打谱 · 新种子 #' + rd.seedSalt);
    };
    var exb = $('#readyExport'); if (exb) exb.onclick = function () {
      var c2 = getChart(rd, rd.diff); if (!c2) return;
      try {
        var pack = { format: 'fluid-beat-chart', version: 1, exportedAt: new Date().toISOString(), song: { name: s.name, artist: s.artist || '', src: s.src }, diff: rd.diff, level: c2.level, ai: !!c2.ai, density: c2.density || rd.density || '', count: c2.notes.length, endT: c2.endT, notes: c2.notes.map(function (n) { return { type: n.type, t: n.t, dur: n.dur, line: n.line, u: n.u }; }), lines: c2.lines };
        var blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = 'fluid-beat-' + String(s.name || 'chart').replace(/[\\/:*?"<>|]/g, '_').slice(0, 24) + '-' + rd.diff + '.json';
        document.body.appendChild(a); a.click();
        setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 400);
        toast('谱面 JSON 已导出（仅谱面数据，不含音频）');
      } catch (e) { toast('导出失败'); }
    };
    $$('#readyBody [data-rdiff]').forEach(function (b) {
      b.onclick = function () {
        var d = b.getAttribute('data-rdiff');
        if (!rd.trial && !rd.localAudio && !isUnlocked(s, d, rd) && !(rd.pecImport && rd.pecImport.diff === d)) { toast(lockHint(d)); return; }
        rd.diff = d; renderReady();
      };
    });
    $$('#readyBody [data-rlen]').forEach(function (b) {
      b.onclick = function () {
        var l = b.getAttribute('data-rlen');
        if (rd.len === l) return;
        rd.len = l; rebuildReadyCharts(); renderReady();
      };
    });
    var pb = $('#readyPlay'); if (pb) pb.onclick = function () { startGameFromReady(); };
    var pf = $('#pecFile'); if (pf) pf.onchange = function () {
      var f = pf.files && pf.files[0]; if (!f) return;
      var msg = $('#pecMsg'); if (msg) msg.textContent = '正在解析 ' + f.name + ' …';
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var chart = parsePec(String(fr.result || ''), rd, rd.diff);
          rd.pecImport = { diff: rd.diff, chart: chart };
          rd.charts[rd.diff] = chart;
          renderReady();
          toast('已载入本地 .pec · ' + chart.count + ' notes');
        } catch (e) {
          if (msg) msg.textContent = '导入失败：' + ((e && e.message) || '格式不支持') + '（仍使用 AI 谱）';
          toast('导入失败：' + ((e && e.message) || '格式不支持'));
        }
      };
      fr.onerror = function () { toast('文件读取失败'); };
      fr.readAsText(f);
    };
  }

  /* ================= 音效设置弹层 + 自动延迟校准 ================= */
  var cal = { active: false, beats: [], taps: [], timers: [], finishTimer: 0, count: 6 };
  function playCalTick() {
    ensureHitCtx(); if (!HS.ctx) return;
    try {
      var t = HS.ctx.currentTime, o = HS.ctx.createOscillator(), g = HS.ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(1320, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      o.connect(g); g.connect(HS.ctx.destination); o.start(t); o.stop(t + 0.08);
    } catch (e) { synthHit('tap'); }
  }
  function updateCalUI() {
    var cnt = $('#calTap small'); if (cnt) cnt.textContent = '已记录 ' + Math.min(cal.taps.length, cal.count) + ' / ' + cal.count;
  }
  function stopCalibration(msg) {
    cal.active = false;
    cal.timers.forEach(clearTimeout); cal.timers = [];
    clearTimeout(cal.finishTimer); cal.finishTimer = 0;
    var pad = $('#calPad'); if (pad) { pad.classList.remove('on'); pad.setAttribute('aria-hidden', 'true'); }
    var btn = $('#setCalibrate'); if (btn) btn.textContent = '开始校准';
    if (msg) { var tip = $('#calTip'); if (tip) tip.textContent = msg; }
  }
  function finishCalibration() {
    if (!cal.active) return;
    var deltas = [], used = {};
    cal.taps.forEach(function (tp) {
      for (var i = 0; i < cal.beats.length; i++) {
        if (used[i]) continue;
        var d = tp - cal.beats[i];
        if (d >= -90 && d <= 520) { used[i] = 1; deltas.push(d); break; }
      }
    });
    if (deltas.length < 3) { stopCalibration('校准取消：有效敲击不足 3 次，请再试一次。'); return; }
    var use = deltas.slice();
    if (use.length >= 5) { use.sort(function (a, b) { return a - b; }); use = use.slice(1, -1); }
    var avg = 0; use.forEach(function (d) { avg += d; }); avg /= use.length;
    var off = clamp(Math.round(avg / 5) * 5, -100, 100);
    settings.offset = off; saveSettings(); syncSettingsUI();
    stopCalibration('校准完成：平均偏差 ' + (avg >= 0 ? '+' : '') + Math.round(avg) + ' ms，谱面延时已设为 ' + (off > 0 ? '+' : '') + off + ' ms（可再用滑杆微调）。');
    toast('自动校准完成 · 谱面延时 ' + (off > 0 ? '+' : '') + off + ' ms');
  }
  function startCalibration() {
    unlockHit(); stopCalibration();
    cal.active = true; cal.beats = []; cal.taps = [];
    var pad = $('#calPad'); if (pad) { pad.classList.add('on'); pad.setAttribute('aria-hidden', 'false'); }
    var btn = $('#setCalibrate'); if (btn) btn.textContent = '取消校准';
    var tip = $('#calTip'); if (tip) tip.textContent = '准备… 听到「哒」声立刻点下方按钮，共 6 下。';
    updateCalUI();
    var lead = 1000, iv = 620;
    for (var i = 0; i < 6; i++) {
      (function (idx) {
        cal.timers.push(setTimeout(function () {
          if (!cal.active) return;
          cal.beats.push(performance.now()); playCalTick();
          var tp = $('#calTip'); if (tp) tp.textContent = '第 ' + (idx + 1) + ' / 6 拍 · 听到「哒」声就点按钮';
        }, lead + idx * iv));
      })(i);
    }
    cal.finishTimer = setTimeout(function () { if (cal.active) finishCalibration(); }, lead + 5 * iv + 900);
  }
  function calibrationTap() {
    if (!cal.active) return;
    if (!cal.beats.length) { updateCalUI(); return; }
    cal.taps.push(performance.now());
    updateCalUI();
    if (cal.taps.length >= cal.count) {
      clearTimeout(cal.finishTimer);
      cal.finishTimer = setTimeout(function () { if (cal.active) finishCalibration(); }, 420);
    }
  }
  function syncSettingsUI() {
    var tog = $('#setHitToggle'); if (tog) { tog.classList.toggle('on', settings.hit); tog.setAttribute('aria-checked', settings.hit ? 'true' : 'false'); }
    var lt = $('#setLiteToggle'); if (lt) { lt.classList.toggle('on', !!settings.lite); lt.setAttribute('aria-checked', settings.lite ? 'true' : 'false'); }
    var vol = $('#setVol'); if (vol) vol.value = settings.vol;
    var vv = $('#setVolVal'); if (vv) vv.textContent = settings.vol;
    var off = $('#setOffset'); if (off) off.value = settings.offset;
    var ov = $('#setOffsetVal'); if (ov) ov.textContent = settings.offset;
    applyHitVolume();
  }
  function openSettings() { if (preview.active) stopPreview(); syncSettingsUI(); $('#settingsModal').classList.add('on'); }
  function closeSettings() { if (cal.active) stopCalibration('已取消校准。'); $('#settingsModal').classList.remove('on'); }

  /* ================= 游戏引擎 ================= */
  var G = {
    active: false, playing: false, paused: false, ended: false, finished: false, waitingRotate: false,
    rd: null, diff: 'IN', len: 'full', chart: null, notes: [], lines: [], total: 0, duration: 0,
    counts: { perfect: 0, good: 0, bad: 0, miss: 0 }, combo: 0, maxCombo: 0, early: 0, late: 0,
    fx: [], holds: {}, pointers: {}, lastT: 0, raf: 0, startedAt: 0, pauseArmedAt: 0, pauseHintTimer: 0,
    bg: null, bgImg: null, coverImg: null, W: 0, H: 0, dpr: 1, autoPlayTried: 0, trial: false, result: null,
    judgeFx: null, hudCombo: -1, lite: false, autoLite: false, fpsAcc: 0, fpsN: 0, fpsLast: 0
  };
  var canvas = null, ctx = null;

  function isTouch() {
    try { return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''); } catch (e) { return false; }
  }
  function needLandscape() { return isTouch() && window.innerHeight > window.innerWidth; }
  function tryFullscreenLandscape() {
    try {
      var el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(function () {});
      if (screen.orientation && screen.orientation.lock) { try { var p = screen.orientation.lock('landscape'); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    } catch (e) {}
  }
  function resizeCanvas() {
    if (!canvas) return;
    var stg = document.getElementById('gameStage') || (canvas && canvas.parentElement);
    var W = (stg && stg.clientWidth) || window.innerWidth || 960;
    var H = (stg && stg.clientHeight) || window.innerHeight || 540;
    G.W = W; G.H = H;
    G.lite = !!(settings.lite || G.autoLite);
    G.dpr = G.lite ? 1 : Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(W * G.dpr));
    canvas.height = Math.max(1, Math.round(H * G.dpr));
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    if (G.bgImg) buildGameBg();
  }
  function buildGameBg() {
    if (!G.W || !G.H) return;
    var im = G.bgImg;
    if (!im) { G.bg = null; return; }
    try {
      var c = document.createElement('canvas'); c.width = Math.round(G.W); c.height = Math.round(G.H);
      var x = c.getContext('2d');
      x.fillStyle = '#07080d'; x.fillRect(0, 0, c.width, c.height);
      var s = Math.max(c.width / im.naturalWidth, c.height / im.naturalHeight);
      var w = im.naturalWidth * s, h = im.naturalHeight * s;
      x.save();
      try { x.filter = 'blur(28px) brightness(.36) saturate(1.15)'; } catch (e) {}
      // 边缘多画一圈避免模糊黑边
      x.drawImage(im, (c.width - w) / 2 - 40, (c.height - h) / 2 - 40, w + 80, h + 80);
      x.restore();
      var g = x.createLinearGradient(0, 0, 0, c.height);
      g.addColorStop(0, 'rgba(5,7,12,.42)'); g.addColorStop(1, 'rgba(4,5,9,.72)');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      G.bg = c;
    } catch (e) { G.bg = null; }
  }
  function poseAt(line, t) {
    if (line && line.tracks) {
      var pos = trackVal(line.tracks.pos, t), rot = trackVal(line.tracks.rot, t), al = trackVal(line.tracks.alpha, t);
      return { x: pos[0], y: pos[1], ang: rot, span: line.span == null ? 1 : line.span, a: al };
    }
    var v = interpKeys(line.keys, t);
    return { x: v[0], y: v[1], ang: v[2], span: v[3], a: v[4] == null ? 1 : v[4] };
  }
  function lineColor() {
    var c = G.counts;
    if (c.perfect > 0 && c.good === 0 && c.bad === 0 && c.miss === 0) return '#ffe08a';
    if (c.perfect + c.good > 0 && c.bad === 0 && c.miss === 0) return '#6db8ff';
    return '#ffffff';
  }
  // 平滑播放时钟：audio.currentTime 在安卓 WebView / 移动浏览器上粒度很粗（会一顿一顿跳），
  // 用 performance.now() 在两帧之间推进并用 currentTime 缓慢纠偏，音符滚动与判定都走这条时钟。
  var CLK = { lastAt: -1, lastPerf: 0, smooth: 0 };
  function resetClock(at) { CLK.lastAt = (at == null ? -1 : at); CLK.lastPerf = performance.now(); CLK.smooth = at == null ? 0 : at; }
  function readSmoothAudioTime() {
    var raw = 0;
    try { raw = audio.currentTime || 0; } catch (e) {}
    var now = performance.now();
    if (CLK.lastAt < 0 || Math.abs(raw - CLK.lastAt) > 0.22 || raw < CLK.smooth - 0.08) {
      CLK.lastAt = raw; CLK.lastPerf = now; CLK.smooth = raw; return raw;
    }
    CLK.smooth += (now - CLK.lastPerf) / 1000; CLK.lastPerf = now;
    var drift = raw - CLK.smooth;
    if (Math.abs(drift) > 0.10) CLK.smooth = raw;
    else CLK.smooth += drift * 0.06;
    CLK.lastAt = raw;
    return Math.max(0, CLK.smooth);
  }
  function currentT() {
    if (!G.playing || G.paused || G.ended) return G.lastT || 0;
    var at = readSmoothAudioTime();
    return Math.max(0, at - (settings.offset || 0) / 1000);
  }
  function liveAcc() {
    var c = G.counts, j = c.perfect + c.good + c.bad + c.miss;
    if (!j) return 1;
    return (c.perfect + 0.65 * c.good) / j;
  }
  function liveScore() {
    if (!G.total) return 0;
    var c = G.counts;
    var acc = (c.perfect + 0.65 * c.good) / G.total;
    return Math.round(900000 * acc + 100000 * G.maxCombo / G.total);
  }
  function cloneNotes(src) {
    return (src || []).map(function (n) { return { type: n.type, t: n.t, dur: n.dur || 0, line: n.line, u: n.u, judged: false, done: false, result: null, holding: false, holdEnd: n.type === 'hold' ? n.t + (n.dur || 0) : 0 }; });
  }
  function startGameFromReady() {
    var rd = state.ready; if (!rd || rd.loading) return;
    var ch = getChart(rd, rd.diff); if (!ch) { toast('请选择难度'); return; }
    unlockHit();
    startGame(rd, rd.diff, rd.len, ch);
  }
  function startGame(rd, diff, lenKey, chart) {
    cancelAnimationFrame(G.raf);
    var _t = document.getElementById('btToast'); if (_t) _t.classList.remove('on');
    G.active = true; G.playing = false; G.paused = false; G.ended = false; G.finished = false;
    G.rd = rd; G.diff = diff; G.len = lenKey; G.chart = chart;
    G.notes = cloneNotes(chart.notes); G.lines = chart.lines; G.total = G.notes.length;
    G.counts = { perfect: 0, good: 0, bad: 0, miss: 0 }; G.combo = 0; G.maxCombo = 0; G.early = 0; G.late = 0;
    G.fx = []; G.holds = {}; G.pointers = {}; G.lastT = 0; G.pauseArmedAt = 0; G.trial = !!rd.trial; G.result = null;
    G.judgeFx = null; G.hudCombo = -1; G.fpsAcc = 0; G.fpsN = 0; G.fpsLast = 0; resetClock(0);
    if (preview.active) stopPreview();
    G.duration = Math.min(chart.endT, rd.dur || chart.endT); G.startT = 0;
    G.bgImg = rd.coverImg || null; buildGameBg();
    var ov = $('#gameOv'); ov.classList.add('on'); ov.setAttribute('aria-hidden', 'false');
    $('#pauseWrap').classList.remove('on'); $('#resultWrap').classList.remove('on');
    $('#rotateGate').classList.remove('on'); $('#pauseHint').classList.remove('on');
    var pb = $('#btnPause'); if (pb) pb.classList.remove('armed');
    canvas = $('#beatCanvas'); ctx = canvas.getContext('2d');
    resizeCanvas();
    // 重置 HUD
    $('#hudSong').textContent = (rd.song.name || '—');
    $('#hudDiff').textContent = diff + ' Lv.' + (chart.level || 0).toFixed(1) + ' · ' + (chart.ai ? 'AI' : 'PEC') + (G.trial ? ' · TRIAL' : '');
    $('#hudScore').textContent = '0000000'; $('#hudAcc').textContent = '100.00%'; $('#hudCombo').textContent = '0';
    $('#hudTip').style.opacity = '1';
    $('#hudProg').style.width = '0%';
    G.hudCache = {};
    try { audio.pause(); audio.src = rd.url; audio.load(); audio.currentTime = 0; } catch (e) {}
    G.waitingRotate = needLandscape();
    if (G.waitingRotate) {
      $('#rotateGate').classList.add('on');
      tryFullscreenLandscape();
      drawFrame(0); updateHUD(0);
      G.active = true;
    } else {
      beginPlay();
    }
  }
  function beginPlay() {
    if (!G.active || G.paused || G.ended) return;
    $('#rotateGate').classList.remove('on');
    G.waitingRotate = false;
    unlockHit();
    try { audio.currentTime = 0; } catch (e) {}
    resetClock(0);
    G.playing = true; G.lastT = 0; G.startedAt = performance.now(); G.fpsAcc = 0; G.fpsN = 0; G.fpsLast = 0;
    try {
      var p = audio.play();
      if (p && p.catch) p.catch(function () { onAudioBlocked(); });
    } catch (e) { onAudioBlocked(); }
    cancelAnimationFrame(G.raf);
    G.raf = requestAnimationFrame(tick);
  }
  function onAudioBlocked() {
    G.playing = false; G.waitingRotate = false;
    var tip = $('#hudTip');
    if (tip) { tip.style.opacity = '1'; tip.textContent = '点击屏幕任意位置开始播放'; }
    $('#rotateGate').classList.remove('on');
  }
  function ensureAudioPlaying() {
    if (!G.active || G.ended || G.paused) return;
    unlockHit();
    G.playing = true; G.waitingRotate = false;
    var tip = $('#hudTip'); if (tip) tip.style.opacity = '0';
    resetClock(audio.currentTime || 0);
    var p = null;
    try {
      if (audio.paused) p = audio.play();
    } catch (e) {}
    if (p && p.catch) p.catch(function () { G.playing = false; onAudioBlocked(); });
  }
  function tick() {
    if (!G.active || G.finished) return;
    G.raf = requestAnimationFrame(tick);
    if (G.waitingRotate) { drawFrame(0); return; }
    if (G.paused) return;
    if (!G.playing) {
      // 自动播放被浏览器拦截：等一次用户手势
      drawFrame(G.lastT || 0);
      return;
    }
    // 自动低端机模式：连续 90 帧平均帧间隔 > 27ms（<37fps）时切到流畅渲染
    var pnow = performance.now();
    if (G.fpsLast) {
      G.fpsAcc += pnow - G.fpsLast; G.fpsN++;
      if (G.fpsN >= 90) {
        var avgF = G.fpsAcc / G.fpsN; G.fpsAcc = 0; G.fpsN = 0;
        if (avgF > 27 && !G.lite && !G.autoLite) { G.autoLite = true; resizeCanvas(); toast('检测到掉帧，已自动开启流畅渲染'); }
      }
    }
    G.fpsLast = pnow;
    var at = readSmoothAudioTime();
    var t = Math.max(0, at - (settings.offset || 0) / 1000);
    if (at === 0 && audio.paused && !audio.ended) {
      G.autoPlayTried++;
      if (G.autoPlayTried > 45) { onAudioBlocked(); G.autoPlayTried = 0; }
    } else G.autoPlayTried = 0;
    if ((audio.ended || t >= G.duration + 0.35) && G.playing) { finishGame(); return; }
    processAuto(t);
    G.lastT = t;
    drawFrame(t);
    updateHUD(t);
    if (t > 0.6) { var ht = $('#hudTip'); if (ht && ht.style.opacity !== '0') { ht.style.opacity = '0'; } }
  }
  function hitPose(n, t) {
    var lp = poseAt(G.lines[n.line] || G.lines[0], t);
    var len = lp.span * G.W, dx = Math.cos(lp.ang), dy = Math.sin(lp.ang), nx = Math.sin(lp.ang), ny = -Math.cos(lp.ang);
    var cx = lp.x * G.W + dx * (n.u - 0.5) * len, cy = lp.y * G.H + dy * (n.u - 0.5) * len;
    var dist = (n.t - t) / APPROACH * (G.H * 0.92);
    if (n.below) dist = -dist;
    return { x: cx + nx * dist, y: cy + ny * dist, nx: nx, ny: ny, dx: dx, dy: dy, ang: lp.ang, dist: dist, lineY: cy + ny * dist };
  }
  function spawnFX(n, t, kind, res, auto) {
    var p = hitPose(n, t);
    G.fx.push({ x: p.x, y: p.y, ang: p.ang, born: t, kind: kind, res: res || 'perfect', auto: !!auto });
    if (G.fx.length > 60) G.fx.splice(0, G.fx.length - 60);
  }
  function addCombo(res) {
    if (res === 'miss' || res === 'bad') { G.combo = 0; return; }
    G.combo++; if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  }
  function judgeByPress(n, res, t, dt) {
    n.judged = true; n.result = res; n.judgedResult = res;
    if (res === 'perfect') G.counts.perfect++;
    else if (res === 'good') G.counts.good++;
    else if (res === 'bad') G.counts.bad++;
    if (res === 'perfect' || res === 'good' || res === 'bad') { if (dt < 0) G.early++; else G.late++; }
    addCombo(res);
    G.judgeFx = { res: res, born: t, kind: n.type };
    if (n.type === 'hold' && res !== 'bad') {
      n.holding = true; n.done = false; n.holdEnd = n.t + (n.dur || 0.2);
    } else {
      n.done = true; n.holding = false;
    }
  }
  function pressHit(pid, x, y, opts) {
    if (!G.active || G.ended || G.finished || G.waitingRotate) return;
    if (!G.playing) { ensureAudioPlaying(); return; }
    if (G.paused) return;
    var t = currentT();
    var allowFlick = !(opts && opts.noFlick); // 触屏/鼠标按下不判定 Flick，必须划动；键盘与测试接口可替代划动
    var best = null, bd = 1e9;
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i];
      if (n.judged || n.done) continue;
      if (n.type !== 'tap' && n.type !== 'hold' && !(allowFlick && n.type === 'flick')) continue;
      var dt = t - n.t;
      if (dt > 0.19) continue;
      if (dt < -0.181) continue;
      var ad = Math.abs(dt);
      if (n.type === 'flick' && ad > 0.141) continue;
      if (n.type !== 'flick' && ad > 0.181) continue;
      // 多押时优先未占用时间最近的音符
      if (ad < bd) { bd = ad; best = n; }
    }
    if (!best) return;
    var dt2 = t - best.t, ad2 = Math.abs(dt2), res;
    if (best.type === 'flick') { if (ad2 > 0.141) return; res = 'perfect'; }
    else { if (ad2 <= 0.08) res = 'perfect'; else if (ad2 <= 0.16) res = 'good'; else if (ad2 <= 0.18) res = 'bad'; else return; }
    playHit(best.type === 'flick' ? 'flick' : (best.type === 'hold' ? 'tap' : 'tap'));
    judgeByPress(best, res, t, dt2);
    if (best.type === 'hold' && best.holding) { G.holds[pid] = best; G.pointers[pid] = best; }
    spawnFX(best, t, best.type, res, false);
    updateHUD(t);
  }
  function releaseHold(pid, silent) {
    var n = G.holds[pid]; if (!n) return;
    delete G.holds[pid]; delete G.pointers[pid];
    if (!n || n.done || !n.holding) return;
    var t = currentT();
    if (t < n.holdEnd - 0.055) {
      // 提前松手：Hold 直接 Miss（把头判的 P/G/B 扣回，计 Miss）
      var prev = n.judgedResult;
      if (prev && G.counts[prev] > 0) G.counts[prev]--;
      G.counts.miss++; G.combo = 0;
      n.result = 'miss'; n.done = true; n.holding = false;
      G.judgeFx = { res: 'miss', born: t, kind: 'hold' };
      if (!silent) spawnFX(n, t, 'miss', 'miss', false);
      updateHUD(t);
    } else completeHold(n, t);
  }
  function completeHold(n, t) {
    if (n.done) return;
    n.done = true; n.holding = false; n.result = n.judgedResult || 'perfect';
    // 尾部小提示方块
    var p = hitPose({ type: 'tap', t: n.t + (n.dur || 0), line: n.line, u: n.u, below: n.below }, t);
    G.fx.push({ x: p.x, y: p.y, ang: p.ang, born: t, kind: 'holdend', res: 'perfect', auto: true });
  }
  function missNote(n, t) {
    if (n.done || (n.type === 'hold' && n.holding)) return;
    n.judged = true; n.done = true; n.result = 'miss'; n.holding = false;
    G.counts.miss++; G.combo = 0;
    G.judgeFx = { res: 'miss', born: t, kind: n.type };
  }
  function processAuto(t) {
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i];
      if (n.done) continue;
      if (n.type === 'drag') {
        if (!n.judged && t >= n.t) {
          n.judged = true; n.done = true; n.result = 'perfect';
          G.counts.perfect++; G.combo++; if (G.combo > G.maxCombo) G.maxCombo = G.combo;
          playHit('drag'); spawnFX(n, t, 'drag', 'perfect', true);
        }
      } else if (n.type === 'hold') {
        if (!n.judged && t > n.t + 0.18) missNote(n, t);
        else if (n.holding && t >= n.holdEnd - 0.015) completeHold(n, t);
      } else {
        var win = n.type === 'flick' ? 0.14 : 0.18;
        if (!n.judged && t > n.t + win) missNote(n, t);
      }
    }
    // 清理已结束但还挂在 holds 里的引用
    Object.keys(G.holds).forEach(function (pid) { var n = G.holds[pid]; if (!n || n.done) { delete G.holds[pid]; delete G.pointers[pid]; } });
  }

  /* ---------------- 绘制 ---------------- */
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function drawFrame(t) {
    if (!ctx) return;
    var W = G.W, H = G.H, c = ctx;
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (G.bg) { try { c.drawImage(G.bg, 0, 0, W, H); } catch (e) {} }
    else { var bgGrad = c.createLinearGradient(0, 0, W * .7, H); bgGrad.addColorStop(0, '#0a0d15'); bgGrad.addColorStop(1, '#05060a'); c.fillStyle = bgGrad; c.fillRect(0, 0, W, H); }
    var sBlur = G.lite ? 0 : 1;
    // 官方斜切光束（流畅模式跳过）
    if (!G.lite) {
      c.save(); c.globalAlpha = .055; c.fillStyle = '#fff';
      c.translate(W * .58 + Math.sin(t * .22) * W * .14, H * .5); c.rotate(-0.34);
      c.fillRect(-W, -H * .08, W * 2, H * .16);
      c.globalAlpha = .035; c.fillRect(-W, H * .16, W * 2, H * .1);
      c.restore();
    }
    // 判定线
    var col = lineColor();
    var s = clamp(W / 900, .72, 1.25);
    for (var li = 0; li < G.lines.length; li++) {
      var lp = poseAt(G.lines[li], t);
      var la = lp.a == null ? 1 : lp.a;
      if (la <= 0.012) continue;
      var len = lp.span * W, dx = Math.cos(lp.ang), dy = Math.sin(lp.ang);
      var x1 = lp.x * W - dx * len / 2, y1 = lp.y * H - dy * len / 2;
      var x2 = lp.x * W + dx * len / 2, y2 = lp.y * H + dy * len / 2;
      c.save();
      c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 14 * sBlur; c.globalAlpha = (li === 0 ? 1 : (G.lines[li].base || .8)) * la;
      c.lineWidth = Math.max(2, W * .0036); c.lineCap = 'butt';
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      // 中心小方块
      c.translate(lp.x * W, lp.y * H); c.rotate(lp.ang); c.fillStyle = col; c.globalAlpha = .9 * la;
      c.fillRect(-5 * s, -9 * s, 10 * s, 18 * s);
      c.restore();
    }
    // 音符（先 Hold 身体，再头部与其他）
    var i, n, p;
    for (i = 0; i < G.notes.length; i++) {
      n = G.notes[i]; if (n.done || n.type !== 'hold') continue;
      if (n.t - t > APPROACH + 1.2 || n.t + n.dur < t - 0.2) continue;
      var lp0 = poseAt(G.lines[n.line] || G.lines[0], t);
      if (lp0.a != null && lp0.a <= 0.03) continue;
      var ln0 = lp0.span * W, dx0 = Math.cos(lp0.ang), dy0 = Math.sin(lp0.ang), nx0 = Math.sin(lp0.ang), ny0 = -Math.cos(lp0.ang);
      var cx0 = lp0.x * W + dx0 * (n.u - .5) * ln0, cy0 = lp0.y * H + dy0 * (n.u - .5) * ln0;
      var hdir = n.below ? -1 : 1;
      var hd = hdir * (n.t - t) / APPROACH * (H * .92);
      var td = hdir * (n.t + n.dur - t) / APPROACH * (H * .92);
      var hx = cx0 + nx0 * hd, hy = cy0 + ny0 * hd, tx = cx0 + nx0 * td, ty = cy0 + ny0 * td;
      c.save();
      // 官方 Hold：淡蓝渐变长条 + 白描边（靠近判定线最亮，尾端渐隐）
      var bw = 9 * s;
      var hg = c.createLinearGradient(hx, hy, tx, ty);
      hg.addColorStop(0, n.holding ? 'rgba(214,249,255,.96)' : 'rgba(150,235,255,.9)');
      hg.addColorStop(.55, 'rgba(96,205,255,.42)');
      hg.addColorStop(1, 'rgba(96,205,255,.05)');
      c.shadowColor = '#54cbff'; c.shadowBlur = (G.lite ? 0 : 12 * sBlur);
      c.beginPath();
      c.moveTo(hx + dx0 * bw, hy + dy0 * bw); c.lineTo(tx + dx0 * bw, ty + dy0 * bw);
      c.lineTo(tx - dx0 * bw, ty - dy0 * bw); c.lineTo(hx - dx0 * bw, hy - dy0 * bw); c.closePath();
      c.fillStyle = hg; c.fill();
      c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.88)'; c.lineWidth = 1.7 * s; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2.2 * s; c.lineCap = 'round';
      c.beginPath(); c.moveTo(hx + dx0 * (bw - 3.5 * s), hy + dy0 * (bw - 3.5 * s)); c.lineTo(tx + dx0 * (bw - 3.5 * s), ty + dy0 * (bw - 3.5 * s)); c.stroke();
      // 尾端横杠
      c.save(); c.translate(tx, ty); c.rotate(lp0.ang); c.fillStyle = 'rgba(255,255,255,.82)'; c.fillRect(-14 * s, -1.6 * s, 28 * s, 3.2 * s); c.restore();
      c.restore();
    }
    for (i = 0; i < G.notes.length; i++) {
      n = G.notes[i];
      if (n.done) continue;
      if (n.t - t > APPROACH + .5 || n.t - t < -0.3) continue;
      var nl0 = G.lines[n.line] || G.lines[0]; var nla = poseAt(nl0, t).a;
      if (nla != null && nla <= 0.03) continue;
      p = hitPose(n, t);
      if (p.x < -140 || p.x > W + 140 || p.y < -160 || p.y > H + 130) continue;
      c.save();
      c.translate(p.x, p.y); c.rotate(p.ang);
      if (n.type === 'tap' || n.type === 'hold') {
        // 官方 Tap / Hold 头：蓝白胶囊渐变 + 白描边 + 高光
        var tg = c.createLinearGradient(0, -7 * s, 0, 7 * s);
        tg.addColorStop(0, '#e4fcff'); tg.addColorStop(.48, '#74d9ff'); tg.addColorStop(1, '#2299e6');
        c.shadowColor = '#54cbff'; c.shadowBlur = 12 * s * sBlur;
        c.fillStyle = tg; rr(c, -24 * s, -7 * s, 48 * s, 14 * s, 7 * s); c.fill();
        c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = 1.8 * s; c.stroke();
        c.fillStyle = 'rgba(255,255,255,.55)'; rr(c, -16 * s, -3.9 * s, 32 * s, 3 * s, 1.5 * s); c.fill();
      } else if (n.type === 'drag') {
        // 官方 Drag：带白描边的黄色菱形
        c.rotate(Math.PI / 4);
        var dg = c.createLinearGradient(-8 * s, -8 * s, 8 * s, 8 * s);
        dg.addColorStop(0, '#fff7c2'); dg.addColorStop(1, '#ffd84d');
        c.shadowColor = '#ffd84a'; c.shadowBlur = 10 * s * sBlur;
        c.fillStyle = dg; c.beginPath(); c.rect(-7.5 * s, -7.5 * s, 15 * s, 15 * s); c.fill();
        c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = 1.7 * s; c.stroke();
      } else if (n.type === 'flick') {
        // 官方 Flick：红白胶囊 + 白色双箭头
        var fg = c.createLinearGradient(0, -7 * s, 0, 7 * s);
        fg.addColorStop(0, '#ffd9e0'); fg.addColorStop(.5, '#ff6a82'); fg.addColorStop(1, '#e52446');
        c.shadowColor = '#ff4f6e'; c.shadowBlur = 12 * s * sBlur;
        c.fillStyle = fg; rr(c, -24 * s, -7 * s, 48 * s, 14 * s, 7 * s); c.fill();
        c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.92)'; c.lineWidth = 1.8 * s; c.stroke();
        c.fillStyle = '#fff';
        c.beginPath(); c.moveTo(-16 * s, 0); c.lineTo(-9 * s, -4.2 * s); c.lineTo(-9 * s, 4.2 * s); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(16 * s, 0); c.lineTo(9 * s, -4.2 * s); c.lineTo(9 * s, 4.2 * s); c.closePath(); c.fill();
        c.save(); c.rotate(Math.PI / 4); c.fillRect(-2.3 * s, -2.3 * s, 4.6 * s, 4.6 * s); c.restore();
      }
      c.restore();
    }
    // 判定特效
    var nowT = t;
    for (i = G.fx.length - 1; i >= 0; i--) {
      var f = G.fx[i], life = f.kind === 'flick' ? .38 : (f.kind === 'miss' ? .22 : (f.kind === 'holdend' ? .26 : .42));
      var age = nowT - f.born;
      if (age < 0) { if (-age > 0.5) G.fx.splice(i, 1); continue; }
      if (age > life) { G.fx.splice(i, 1); continue; }
      var k = age / life, a = 1 - k;
      c.save(); c.translate(f.x, f.y); c.rotate(f.ang);
      if (f.kind === 'miss') {
        c.globalAlpha = a * .9; c.strokeStyle = '#aab2c2'; c.lineWidth = 2.2 * s;
        var ms = 13 * s + k * 8 * s; c.beginPath(); c.moveTo(-ms, -ms); c.lineTo(ms, ms); c.moveTo(ms, -ms); c.lineTo(-ms, ms); c.stroke();
      } else if (f.kind === 'flick') {
        c.globalAlpha = a; c.strokeStyle = f.res === 'perfect' ? '#fff' : '#8fe3ff';
        c.shadowColor = '#ff6b84'; c.shadowBlur = 16 * sBlur; c.lineWidth = 3.2 * s; c.lineCap = 'round';
        var sl = (60 + 170 * k) * s;
        c.beginPath(); c.moveTo(-sl * .5, 18 * s * (1 - k)); c.lineTo(sl * .5, -18 * s * (1 - k)); c.stroke();
        c.strokeStyle = 'rgba(255,90,120,.85)'; c.lineWidth = 1.6 * s;
        c.beginPath(); c.moveTo(-sl * .36, 26 * s * (1 - k)); c.lineTo(sl * .64, -10 * s * (1 - k)); c.stroke();
      } else if (f.kind === 'drag') {
        c.globalAlpha = a * .95; c.strokeStyle = '#ffd84a'; c.shadowColor = '#ffd84a'; c.shadowBlur = 10 * sBlur; c.lineWidth = 2.4 * s;
        var ds = (14 + 62 * k) * s; c.rotate(Math.PI / 4); c.strokeRect(-ds / 2, -ds / 2, ds, ds);
      } else if (f.kind === 'holdend') {
        c.globalAlpha = a * .85; c.strokeStyle = '#9af4ff'; c.shadowColor = '#9af4ff'; c.shadowBlur = 12 * sBlur; c.lineWidth = 2 * s;
        var hs = (9 + 26 * k) * s; c.strokeRect(-hs, -hs * .45, hs * 2, hs * .9);
      } else if (f.res === 'perfect') {
        // 官方命中反馈：金色旋转方框 + 圆弧 + 碎粒
        var sq = (24 + 104 * k) * s;
        c.globalAlpha = a; c.rotate(Math.PI / 4 + k * 1.15);
        c.strokeStyle = '#fff1bd'; c.shadowColor = '#ffe08a'; c.shadowBlur = 12 * sBlur; c.lineWidth = 2 * s;
        c.strokeRect(-sq / 2, -sq / 2, sq, sq);
        c.shadowBlur = 0; c.globalAlpha = a * .9; c.lineWidth = 2.2 * s;
        var arcR = (17 + 44 * k) * s;
        c.beginPath(); c.arc(0, 0, arcR, -2.6, -0.6); c.stroke();
        c.beginPath(); c.arc(0, 0, arcR * .86, 0.55, 2.55); c.stroke();
        c.fillStyle = '#fff6cf';
        for (var pi = 0; pi < 4; pi++) {
          var pa = pi * 1.5708 + k * 2.2 + 0.4, pr = (16 + 62 * k) * s;
          c.beginPath(); c.arc(Math.cos(pa) * pr, Math.sin(pa) * pr, 1.7 * s * (1 - k * .5), 0, 6.283); c.fill();
        }
      } else {
        // Good / Bad 蓝色或灰色方框反馈
        var sq3 = (22 + 84 * k) * s;
        c.globalAlpha = a * .85; c.strokeStyle = f.res === 'good' ? '#8fd4ff' : '#b8c0d0';
        c.shadowColor = c.strokeStyle; c.shadowBlur = 10 * sBlur; c.lineWidth = 2 * s;
        c.strokeRect(-sq3 / 2, -sq3 / 2, sq3, sq3);
      }
      c.restore();
    }
    // 判定字：PERFECT / GOOD / BAD / MISS（贴近 Phigros 判定线中心反馈）
    if (G.judgeFx) {
      var jf = G.judgeFx, ja = t - jf.born, jlife = jf.res === 'miss' ? 0.42 : 0.36;
      if (ja >= 0 && ja <= jlife) {
        var jk = ja / jlife, jalpha = 1 - jk * jk;
        var jtxt = jf.res === 'perfect' ? 'PERFECT' : jf.res === 'good' ? 'GOOD' : jf.res === 'bad' ? 'BAD' : 'MISS';
        var jcol = jf.res === 'perfect' ? '#ffe7a6' : jf.res === 'good' ? '#8fd4ff' : jf.res === 'bad' ? '#ffb35c' : '#aab2c2';
        c.save();
        c.globalAlpha = jalpha; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 ' + Math.round((30 + 10 * (1 - jk)) * s) + 'px "Saira Condensed", "Space Grotesk", sans-serif';
        c.fillStyle = jcol; c.shadowColor = jcol; c.shadowBlur = G.lite ? 0 : 18;
        c.fillText(jtxt, W * 0.5, H * 0.64 - jk * 18 * s);
        c.restore();
      }
    }
  }
  function setHudText(id, val) {
    if (G.hudCache[id] === val) return;
    G.hudCache[id] = val; var el = document.getElementById(id); if (el) el.textContent = val;
  }
  function updateHUD(t) {
    var N = G.total || 1, c = G.counts, j = c.perfect + c.good + c.bad + c.miss;
    setHudText('hudCombo', String(G.combo));
    setHudText('hudScore', padScore(liveScore()));
    setHudText('hudAcc', (Math.max(0, j ? (c.perfect + .65 * c.good) / j : 1) * 100).toFixed(2) + '%');
    var pw = Math.min(100, Math.max(0, t / (G.duration || 1) * 100));
    var pr = $('#hudProg'); if (pr) pr.style.width = pw.toFixed(2) + '%';
    var cw = $('#hudComboWrap'); if (cw) {
      cw.style.opacity = G.combo > 0 ? '1' : '.38';
      if (G.hudCombo !== G.combo) {
        G.hudCombo = G.combo;
        if (G.combo > 0) { cw.classList.remove('pop'); void cw.offsetWidth; cw.classList.add('pop'); }
      }
    }
  }

  /* ---------------- 暂停 / 重开 / 退出 / 结算 ---------------- */
  function armPause() {
    if (!G.active || G.ended || G.finished || G.paused || G.waitingRotate) return;
    var now = performance.now();
    if (now - G.pauseArmedAt < 1700) {
      G.pauseArmedAt = 0; $('#btnPause').classList.remove('armed'); $('#pauseHint').classList.remove('on');
      pauseGame(false);
    } else {
      G.pauseArmedAt = now; $('#btnPause').classList.add('armed'); $('#pauseHint').classList.add('on');
      clearTimeout(G.pauseHintTimer);
      G.pauseHintTimer = setTimeout(function () {
        G.pauseArmedAt = 0; var b = $('#btnPause'); if (b) b.classList.remove('armed'); var h = $('#pauseHint'); if (h) h.classList.remove('on');
      }, 1800);
    }
  }
  function pauseGame(silent) {
    if (!G.active || G.paused || G.ended || G.finished) return;
    if (!G.playing && !silent) return;
    G.paused = true; try { audio.pause(); } catch (e) {}
    var w = $('#pauseWrap'); w.classList.add('on');
    $('#pauseSub').textContent = silent ? '已自动暂停：切到后台或离开页面时不会丢进度。' : '休息一下，节奏等你回来。';
    // 松手所有 Hold，但按暂停不扣判定：清掉指针映射，继续时这些 Hold 视作仍按住直到松或超时
    Object.keys(G.holds).forEach(function (pid) { var n = G.holds[pid]; if (n && !n.done) { delete G.holds[pid]; delete G.pointers[pid]; /* 在暂停时松手不算 Miss，恢复后保持按住判定 */ G.resumeHolds = G.resumeHolds || []; G.resumeHolds.push(n); } });
  }
  function resumeGame() {
    if (!G.paused) return;
    $('#pauseWrap').classList.remove('on');
    G.paused = false; unlockHit();
    if (G.resumeHolds && G.resumeHolds.length) {
      G.resumeHolds.forEach(function (n) { if (n && !n.done && n.holding) { var pid = 'resume:' + Math.random(); G.holds[pid] = n; } });
      G.resumeHolds = [];
    }
    resetClock(audio.currentTime || 0);
    try { var p = audio.play(); if (p && p.catch) p.catch(function () { onAudioBlocked(); }); } catch (e) {}
    if (G.waitingRotate) return;
    G.playing = true;
  }
  function restartGame() {
    if (!G.active) return;
    var rd = G.rd, diff = G.diff, len = G.len, ch = G.chart;
    $('#pauseWrap').classList.remove('on'); $('#resultWrap').classList.remove('on');
    G.paused = false; G.ended = false; G.finished = false; G.resumeHolds = [];
    startGame(rd, diff, len, ch);
  }
  function quitGame() {
    G.active = false; G.playing = false; G.paused = false; G.finished = true; G.ended = true;
    cancelAnimationFrame(G.raf); G.raf = 0;
    try { audio.pause(); } catch (e) {}
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {}); } catch (e) {}
    $('#gameOv').classList.remove('on'); $('#gameOv').setAttribute('aria-hidden', 'true');
    $('#pauseWrap').classList.remove('on'); $('#resultWrap').classList.remove('on'); $('#rotateGate').classList.remove('on');
    G.holds = {}; G.pointers = {}; G.resumeHolds = [];
    syncEntryRotate();
    renderProfile(); renderLobbyRecent();
    if (state.view === 'ready' && state.ready) renderReady();
    if (state.view === 'select') renderSelect();
  }
  function finalizeRemaining() {
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i];
      if (n.done) continue;
      if (n.type === 'hold' && n.holding && n.judged) { completeHold(n, G.duration); continue; }
      if (!n.judged) {
        if (n.type === 'drag' && n.t <= G.chart.endT + 0.06) {
          n.judged = true; n.done = true; n.result = 'perfect';
          G.counts.perfect++; G.combo++; if (G.combo > G.maxCombo) G.maxCombo = G.combo;
        } else if (n.t <= G.chart.endT + 0.08) {
          n.judged = true; n.done = true; n.result = 'miss'; G.counts.miss++; G.combo = 0;
        }
      }
    }
  }
  function finishGame() {
    if (G.finished || G.ended) return;
    G.finished = true; G.ended = true; G.playing = false; G.paused = false;
    cancelAnimationFrame(G.raf); G.raf = 0;
    finalizeRemaining();
    // 暂停中松手映射清空
    G.holds = {}; G.pointers = {}; G.resumeHolds = [];
    try { audio.pause(); } catch (e) {}
    var c = G.counts, N = G.total || 1;
    var acc = (c.perfect + 0.65 * c.good) / N;
    var score = Math.round(900000 * acc + 100000 * G.maxCombo / N);
    acc = clamp(acc, 0, 1); score = clamp(score, 0, 1000000);
    var grade = gradeOf(score, c);
    var rksBefore = rksValue();
    var oldBest = null, isNew = false;
    if (!G.trial && G.rd && G.rd.song) {
      var rec = { score: score, acc: acc, level: G.chart.level || 0, diff: G.diff, grade: grade.label, fc: grade.key === 'fc', ap: grade.key === 'phi', ts: Date.now(), len: G.len, count: N };
      var saved = saveBest(G.rd.song, G.diff, rec);
      oldBest = saved.old; isNew = saved.isNew;
      var st = lsJSON('fc.beat.stats', { plays: 0 }); st.plays = (st.plays || 0) + 1; lsSet('fc.beat.stats', st);
    }
    var rksAfter = rksValue();
    G.result = { score: score, acc: acc, grade: grade, counts: c, maxCombo: G.maxCombo, N: N, early: G.early, late: G.late, oldBest: oldBest, isNew: isNew, trial: G.trial, rksBefore: rksBefore, rksAfter: rksAfter, rksDelta: rksAfter - rksBefore };
    showResult(G.result);
    renderProfile();
  }
  function showResult(r) {
    var rd = G.rd, s = rd.song, ch = G.chart;
    var cov = s.cover ? '<img src="' + esc(s.cover) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '';
    var bestLine = r.trial ? 'TRIAL 试听 · 不计定数 · 不计 RKS · 不记录最佳成绩' : (r.isNew ? ('NEW BEST! 原最佳 ' + (r.oldBest && r.oldBest.score ? padScore(r.oldBest.score) : '—')) : ('BEST ' + (r.oldBest ? padScore(r.oldBest.score) : '—')));
    var flag = r.grade.key === 'phi' ? '<span class="rs-flag ap">ALL PERFECT</span>' : (r.grade.key === 'fc' ? '<span class="rs-flag fc">FULL COMBO</span>' : (r.score >= 700000 ? '<span class="rs-flag">CLEAR</span>' : '<span class="rs-flag">NOT CLEAR</span>'));
    var rks = rksValue();
    var deltaLine = r.trial ? 'TRIAL · 不计定数 · 不计 RKS' : (r.rksAfter > 0 ? ('RKS ' + r.rksBefore.toFixed(2) + ' → ' + r.rksAfter.toFixed(2) + (Math.abs(r.rksDelta || 0) >= 0.005 ? (' (' + (r.rksDelta > 0 ? '+' : '') + r.rksDelta.toFixed(2) + ')') : ' · 持平')) : 'RKS -- · 完成第一首曲目后生成');
    var credits = (ch.ai ? 'Chart Design · Fluid AI（AI 生成 · 非官方）' : 'Chart Design · 本地 .pec 导入（非官方）') + '<br>Music · ' + esc(s.artist || '未知歌手') + ' · Illustration · ' + (s.cover ? '原曲绘' : 'Fluid Beat') + (r.trial ? '<br>TRIAL：试听谱不参与定数与 RKS' : '');
    var html = '<div class="rs-wrap">' +
      '<div class="rs-top"><button type="button" class="rs-retry" id="rsRetry" aria-label="重新开始">↻</button><div class="rs-profile">' + esc(profileName()) + '<br>RKS ' + (rks > 0 ? rks.toFixed(2) : '--') + '</div></div>' +
      '<div class="rs-main">' +
        '<div class="rs-jacket">' + cov + '</div>' +
        '<div class="rs-info"><div class="bt-kicker">RESULT · ' + (ch.ai ? 'AI CHART' : 'PEC CHART') + (r.trial ? ' · TRIAL' : '') + '</div><h2>' + esc(s.name || '—') + '</h2><small>' + esc(s.artist || '未知歌手') + '</small><div><span class="rs-diff ' + DIFFS[G.diff].cls + '">' + G.diff + ' Lv.' + (ch.level || 0).toFixed(1) + ' · ' + (r.trial ? 'TRIAL' : '定数 ' + (ch.level || 0).toFixed(1)) + '</span></div><div class="rs-credits">' + credits + '</div></div>' +
        '<div class="rs-scorebox"><div class="rs-rank ' + r.grade.cls + '">' + r.grade.label + '</div><div class="rs-score">' + padScore(r.score) + '</div><div class="rs-best' + (r.isNew ? ' new' : '') + '">' + bestLine + '</div>' + flag + '<div class="rs-delta">' + deltaLine + '</div></div>' +
      '</div>' +
      '<div class="rs-bottom">' +
        '<div class="rs-col"><b>JUDGEMENT</b><small><span>Perfect</span><span>' + r.counts.perfect + '</span></small><small><span>Good</span><span>' + r.counts.good + '</span></small><small><span>Bad</span><span>' + r.counts.bad + '</span></small><small><span>Miss</span><span>' + r.counts.miss + '</span></small></div>' +
        '<div class="rs-col"><b>COMBO / ACC</b><small><span>Max Combo</span><span>' + r.maxCombo + ' / ' + r.N + '</span></small><small><span>Accuracy</span><span>' + (r.acc * 100).toFixed(2) + '%</span></small><small><span>Early / Late</span><span>' + r.early + ' / ' + r.late + '</span></small><div class="rs-reward"><i style="width:' + Math.min(100, r.score / 10000) + '%"></i></div></div>' +
        '<div class="rs-col" style="text-align:right"><b>FLUID BEAT · 非官方</b><small><span></span><span>' + (r.grade.key === 'phi' ? '1000000 · ALL PERFECT' : (r.grade.key === 'fc' ? 'FULL COMBO · 蓝 V' : (r.score >= 960000 ? '白色 V' : '通关线 700000'))) + '</span></small><small><span></span><span>Tap / Drag / Flick / Hold</span></small></div>' +
      '</div>' +
      '<div class="rs-actions"><button type="button" class="rs-share" id="rsShare">生成分享卡 PNG</button><button type="button" class="rs-back" id="rsBack">返回选歌</button><button type="button" class="rs-next" id="rsNext">继续下一首 ▸</button></div>' +
    '</div>';
    var rw = $('#resultWrap'), card = $('#resultCard');
    card.innerHTML = html; rw.classList.add('on');
    $('#rsRetry').onclick = function () { startGame(G.rd, G.diff, G.len, G.chart); };
    $('#rsBack').onclick = function () { quitGame(); showView('select'); renderSelect(); };
    $('#rsNext').onclick = function () { quitGame(); enterSelect('recent'); };
    var shb = $('#rsShare'); if (shb) shb.onclick = function () { makeShareCard(G.result || r); };
  }
  function makeShareCard(r) {
    if (!r) return;
    var rd = G.rd || {}, s = rd.song || {}, ch = G.chart || {};
    var c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, '#0d1018'); g.addColorStop(.55, '#161d2c'); g.addColorStop(1, '#0a0c12'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.save(); x.translate(780, 120); x.rotate(-0.36); x.fillStyle = 'rgba(64,201,255,.16)'; x.fillRect(-900, -70, 1800, 140); x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(-900, 120, 1800, 70); x.restore();
    // 品牌
    x.fillStyle = '#fff'; x.font = '900 74px "Saira Condensed","Arial Narrow",sans-serif'; x.fillText('FLUID BEAT', 70, 130);
    x.fillStyle = '#8b93a3'; x.font = '700 26px "Space Grotesk",monospace'; x.fillText('RESULT CARD · 非官方同人音游', 72, 176);
    // 评级
    var gcol = r.grade.key === 'phi' ? '#ffd76a' : (r.grade.key === 'fc' ? '#6db8ff' : '#fff');
    x.fillStyle = gcol; x.font = '900 280px "Saira Condensed","Arial Narrow",sans-serif'; x.textAlign = 'right'; x.fillText(r.grade.label, 1010, 480); x.textAlign = 'left';
    // 歌名两行折行
    function wrap(txt, maxW, font) { x.font = font; var lines = [], cur = ''; for (var i = 0; i < txt.length; i++) { var t2 = cur + txt[i]; if (x.measureText(t2).width > maxW && cur) { lines.push(cur); cur = txt[i]; } else cur = t2; } if (cur) lines.push(cur); return lines.slice(0, 2); }
    var nameLines = wrap(String(s.name || '—'), 900, '900 64px "Noto Sans SC","PingFang SC",sans-serif');
    x.fillStyle = '#fff'; x.font = '900 64px "Noto Sans SC","PingFang SC",sans-serif';
    nameLines.forEach(function (l, i) { x.fillText(l, 72, 290 + i * 76); });
    var afterName = 290 + nameLines.length * 76;
    x.fillStyle = '#c7cfdd'; x.font = '600 32px "Noto Sans SC","PingFang SC",sans-serif'; x.fillText(String(s.artist || '未知歌手').slice(0, 32), 72, afterName);
    x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(72, afterName + 26, 330, 52);
    x.fillStyle = '#fff'; x.font = '800 28px "Space Grotesk",monospace'; x.fillText(G.diff + ' Lv.' + (ch.level || 0).toFixed(1) + (r.trial ? ' · TRIAL' : '') + ' · ' + (ch.ai ? 'AI 谱' : 'PEC 谱'), 92, afterName + 62);
    // 分数
    x.fillStyle = '#fff'; x.font = '900 150px "Saira Condensed","Arial Narrow",sans-serif'; x.fillText(padScore(r.score), 64, 780);
    x.fillStyle = '#40c9ff'; x.font = '700 34px "Space Grotesk",monospace'; x.fillText('ACC ' + (r.acc * 100).toFixed(2) + '%  ·  MAX COMBO ' + r.maxCombo + '/' + r.N, 72, 832);
    // 判定统计
    var counts = [['Perfect', r.counts.perfect, '#ffe7a6'], ['Good', r.counts.good, '#8fd4ff'], ['Bad', r.counts.bad, '#ffb35c'], ['Miss', r.counts.miss, '#ff6b84']];
    counts.forEach(function (it, i) {
      var yy = 922 + i * 62;
      x.fillStyle = it[2]; x.font = '800 38px "Space Grotesk",monospace'; x.fillText(it[0], 72, yy);
      x.textAlign = 'right'; x.fillText(String(it[1]), 1008, yy); x.textAlign = 'left';
      x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(72, yy + 18, 936, 2);
    });
    var rksTxt = r.trial ? 'TRIAL · 不计定数 / 不计 RKS' : ('RKS ' + (r.rksAfter > 0 ? r.rksAfter.toFixed(2) : '--') + (Math.abs(r.rksDelta || 0) >= 0.005 ? ('  (' + (r.rksDelta > 0 ? '+' : '') + r.rksDelta.toFixed(2) + ')') : ''));
    x.fillStyle = '#ffd76a'; x.font = '700 30px "Space Grotesk",monospace'; x.fillText(rksTxt, 72, 1210);
    x.fillStyle = '#7f8899'; x.font = '600 22px "Noto Sans SC",sans-serif'; x.fillText('AI 生成谱面 · 非官方同人 · 分享卡仅含成绩，不含音频与谱面', 72, 1270);
    try {
      var url = c.toDataURL('image/png');
      G.lastShare = url;
      var a = document.createElement('a'); a.href = url;
      a.download = 'fluid-beat-' + String(s.name || 'result').replace(/[\\/:*?"<>|]/g, '_').slice(0, 24) + '.png';
      document.body.appendChild(a); a.click(); setTimeout(function () { try { document.body.removeChild(a); } catch (e) {} }, 300);
      toast('分享卡已生成 · 已开始下载 PNG');
    } catch (e) { toast('分享卡生成失败'); }
  }

  /* ================= 输入 ================= */
  function stageXY(e) {
    var rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
    return { x: (e.clientX || 0) - rect.left, y: (e.clientY || 0) - rect.top };
  }
  function clearPointer(pid) { if (G.pointers[pid]) delete G.pointers[pid]; }
  function tryFlickSwipe(p) {
    if (!p || !G.playing || G.paused) return false;
    var t = currentT(), best = null, bd = 1e9;
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i]; if (n.done || n.judged || n.type !== 'flick') continue;
      var d = Math.abs(t - n.t); if (d <= 0.141 && d < bd) { bd = d; best = n; }
    }
    if (!best) return false;
    p.moved = true;
    playHit('flick'); judgeByPress(best, 'perfect', t, t - best.t);
    spawnFX(best, t, 'flick', 'perfect', false); updateHUD(t);
    return true;
  }
  function bindGameInput() {
    var stage = $('#gameStage');
    stage.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest && e.target.closest('button,#pauseWrap,#resultWrap,#rotateGate')) return;
      e.preventDefault();
      if (G.waitingRotate) return;
      unlockHit();
      if (!G.playing || (audio.paused && !G.ended && !G.paused)) { ensureAudioPlaying(); }
      if (e.pointerId != null) { try { stage.setPointerCapture(e.pointerId); } catch (er) {} }
      var pid = e.pointerId != null ? ('p' + e.pointerId) : 'mouse';
      if (G.pointers[pid]) return;
      G.pointers[pid] = { t: performance.now(), x: e.clientX, y: e.clientY, moved: false };
      var pt = stageXY(e);
      pressHit(pid, pt.x, pt.y, { noFlick: true });
    }, { passive: false });
    stage.addEventListener('pointermove', function (e) {
      if (e.pointerId == null) return; var pid = 'p' + e.pointerId, p = G.pointers[pid];
      if (!p || typeof p !== 'object' || typeof p.x !== 'number') return;
      var dx = (e.clientX || 0) - p.x, dy = (e.clientY || 0) - p.y;
      if (!p.moved && dx * dx + dy * dy > 625 && performance.now() - p.t < 650) {
        // 快速划动：只尝试命中 Flick；即使没命中 Flick 也标记 moved，避免同一手势反复检测
        if (!tryFlickSwipe(p)) p.moved = true;
      }
    }, { passive: true });
    function up(e) {
      var pid = e.pointerId != null ? ('p' + e.pointerId) : 'mouse';
      var pp = G.pointers[pid];
      if (pp && typeof pp === 'object' && typeof pp.x === 'number' && !pp.moved) {
        var ux = (e.clientX || 0) - pp.x, uy = (e.clientY || 0) - pp.y;
        if (ux * ux + uy * uy > 625) tryFlickSwipe(pp);
      }
      releaseHold(pid, false);
      clearPointer(pid);
    }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    window.addEventListener('keydown', function (e) {
      if (!G.active || G.ended || G.finished) return;
      if (e.code === 'Escape') { if (G.paused) resumeGame(); else if (G.playing) pauseGame(false); return; }
      if (e.code === 'KeyP') { pauseGame(false); return; }
      var isKey = e.code === 'Space' || e.code === 'Enter' || /^Key[DFJKLAS]$/.test(e.code);
      if (!isKey) return;
      e.preventDefault(); if (e.repeat) return;
      if (G.waitingRotate) { $('#rotateSkip') && $('#rotateSkip').click(); return; }
      if (G.paused) { if (e.code === 'Space' || e.code === 'Enter') resumeGame(); return; }
      unlockHit();
      if (!G.playing || (audio.paused && !G.ended)) { ensureAudioPlaying(); }
      var pid = 'k:' + e.code;
      if (G.pointers[pid]) return; G.pointers[pid] = { t: performance.now(), x: 0, y: 0 };
      pressHit(pid, 0, 0);
    });
    window.addEventListener('keyup', function (e) {
      var pid = 'k:' + e.code; releaseHold(pid, false); clearPointer(pid);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && G.active && !G.paused && !G.ended && !G.finished && G.playing) pauseGame(true);
    });
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('orientationchange', function () { setTimeout(onWindowResize, 120); });
    window.addEventListener('pointerdown', function () { unlockHit(); }, { once: true, capture: true });
  }
  var resizeTimer = 0;
  function onWindowResize() {
    syncEntryRotate();
    if (!G.active) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!G.active) return;
      resizeCanvas();
      if (G.waitingRotate && !needLandscape() && !G.paused && !G.ended) {
        beginPlay();
      } else if (G.waitingRotate) { drawFrame(0); }
    }, 60);
  }

  /* ================= 事件绑定 ================= */
  function bindUI() {
    canvas = $('#beatCanvas');
    // 大厅（官方章节主界面）
    var lm = $('#lobbyMain'); if (lm) lm.onclick = function () { lobbyAction(state.lobbyIdx); };
    var lf = $('#lobbyFolder'), lmenu = $('#lobbyMenu');
    if (lf) lf.onclick = function () { lobbyOpenSearch(); };
    if (lmenu) lmenu.onclick = function () { lobbyOpenSearch(); };
    var ls = $('#lobbySettings'); if (ls) ls.onclick = function () { unlockHit(); openSettings(); };
    var lp = $('#lobbyProfileBtn'); if (lp) lp.onclick = function () { openProfile(); };
    $$('.fb-ch.side').forEach(function (b) {
      b.onclick = function () { shiftLobby(Number(b.getAttribute('data-card')) || 1); };
    });
    $$('#lobbyDots i').forEach(function (d, i) {
      d.onclick = function () { state.lobbyIdx = i; renderLobbyRecent(); };
    });
    var lob = $('#fbLobby');
    if (lob) {
      var sw = null;
      lob.addEventListener('touchstart', function (e) { sw = e.touches && e.touches[0] ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
      lob.addEventListener('touchend', function (e) {
        if (!sw || !e.changedTouches || !e.changedTouches[0]) { sw = null; return; }
        var dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y;
        if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) shiftLobby(dx < 0 ? 1 : -1);
        sw = null;
      }, { passive: true });
    }
    // 设置
    $('#btnSettings').onclick = openSettings;
    $('#btnSettings2').onclick = openSettings;
    $('#btnSettings3').onclick = openSettings;
    $('#closeSettings').onclick = closeSettings;
    $('#settingsModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'settingsModal') closeSettings(); });
    $('#setHitToggle').onclick = function () { settings.hit = !settings.hit; saveSettings(); syncSettingsUI(); if (settings.hit) { unlockHit(); playHit('tap'); } };
    $('#setVol').oninput = function () { settings.vol = clamp(Number(this.value) || 0, 0, 100); saveSettings(); syncSettingsUI(); };
    $('#setVol').onchange = function () { if (settings.hit) { unlockHit(); playHit('tap'); } };
    $('#setOffset').oninput = function () { settings.offset = clamp(Number(this.value) || 0, -100, 100); saveSettings(); syncSettingsUI(); };
    $$('[data-testsnd]').forEach(function (b) { b.onclick = function () { unlockHit(); settings.hit = true; saveSettings(); syncSettingsUI(); playHit(b.getAttribute('data-testsnd')); }; });
    $('#setReset').onclick = function () { stopCalibration('已恢复默认音效与延时。'); settings = { hit: true, vol: 85, offset: 0, lite: settings.lite }; saveSettings(); syncSettingsUI(); toast('已恢复默认音效与延时'); };
    $('#setCalibrate').onclick = function () { if (cal.active) { stopCalibration('已取消校准，可以随时重来。'); } else startCalibration(); };
    $('#calTap').onclick = function (e) { e.stopPropagation(); calibrationTap(); };
    $('#setLiteToggle').onclick = function () { settings.lite = !settings.lite; saveSettings(); syncSettingsUI(); if (G.active) resizeCanvas(); toast('流畅优先（低端机）：' + (settings.lite ? '已开启' : '已关闭')); };
    $('#selPreview').onclick = function (e) { e.stopPropagation(); unlockHit(); var sx = selectedSong(); if (!sx) { toast('先搜索并选择一首歌'); return; } previewSong(sx, true); };
    $('#selFav').onclick = function (e) {
      e.stopPropagation(); var sx = selectedSong(); if (!sx) { toast('先搜索并选择一首歌'); return; }
      var added = toggleFavSong(sx);
      toast(added ? '已收藏 · ' + sx.name : '已取消收藏 · ' + sx.name);
      if (state.listMode === 'fav') { state.list = readFavs(); state.selIndex = Math.min(state.selIndex, Math.max(0, state.list.length - 1)); renderSelect(); if (state.list.length) renderSelectRight(); }
      else renderSelectRight();
    };
    $('#entryRotateSkip').onclick = function (e) { e.stopPropagation(); entrySkip = true; syncEntryRotate(); };
    $('#btnProfile').onclick = openProfile;
    $('#closeProfile').onclick = closeProfile;
    $('#profileModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'profileModal') closeProfile(); });
    // 选歌
    $('#selBack').onclick = function () { closeSearch(); openSearch(state.lastQuery || '嘘月 ヨルシカ'); };
    $('#openSearch').onclick = function () { unlockHit(); openSearch(state.lastQuery || '嘘月 ヨルシカ'); };
    var localBtn = $('#openLocalAudio'), localFile = $('#localAudioFile');
    if (localBtn && localFile) {
      localBtn.onclick = function () { unlockHit(); localFile.value = ''; localFile.click(); };
      localFile.onchange = function () {
        var f = localFile.files && localFile.files[0]; if (!f) return;
        if (!/^audio\//.test(f.type || '') && !/\.(mp3|ogg|wav|m4a|flac|aac)$/i.test(f.name || '')) { toast('请选择音频文件（mp3 / ogg / wav / m4a / flac）'); return; }
        try { if (state.localSong && state.localSong.localUrl) URL.revokeObjectURL(state.localSong.localUrl); } catch (e) {}
        var url = URL.createObjectURL(f);
        var base = String(f.name || '本地音频').replace(/\.[^.]+$/, '');
        var song = { id: 'local:' + Date.now(), src: 'local', name: base || '本地音频', artist: '本地音频 · ' + String(f.name || '').split('.').pop().toUpperCase(), album: '本地导入', dur: 0, cover: '', localUrl: url };
        state.localSong = song;
        prepareSong(song, 'IN');
      };
    }
    $$('#srcTabs button').forEach(function (b) {
      b.onclick = function () {
        var t = b.getAttribute('data-src');
        if (t === 'fav') {
          if (state.listMode === 'fav') return;
          if (preview.active) stopPreview();
          state.listMode = 'fav'; state.src = 'fav'; state.list = readFavs(); state.selIndex = 0;
          state.results = { ncm: [], qq: [] }; state.layerList = []; state.layerOpen = false;
          showView('select'); renderSelect();
          if (state.list.length) { state.selDiff = defaultDiff(selectedSong()); renderSelectRight(); }
          return;
        }
        // 从收藏页切回曲库：先恢复最近演奏列表（无记录时可再搜索）
        if (state.listMode === 'fav') {
          if (preview.active) stopPreview();
          state.listMode = 'recent'; state.src = 'all'; state.list = readRecent(); state.selIndex = 0;
          state.results = { ncm: [], qq: [] }; state.layerList = [];
          renderSelect();
          if (state.list.length) { state.selDiff = defaultDiff(selectedSong()); renderSelectRight(); }
          return;
        }
        state.src = t;
        var cur = selectedSong();
        var fl = getFilteredList();
        if (cur && fl.indexOf(cur) >= 0) state.selIndex = state.list.indexOf(cur);
        else if (fl.length) { state.selIndex = state.list.indexOf(fl[0]); state.selDiff = defaultDiff(fl[0]); }
        renderSelect();
      };
    });
    $('#songList').addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-ri]') : null;
      if (row) pickSelectRow(Number(row.getAttribute('data-ri')));
    });
    $('#selDiffs').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-diff]') : null; if (!b) return;
      var s = selectedSong(); if (!s) return;
      var d = b.getAttribute('data-diff');
      if (!isUnlocked(s, d)) { toast(lockHint(d)); return; }
      state.selDiff = d; renderSelectRight();
    });
    $('#selPlay').onclick = function () {
      var s = selectedSong(); if (!s) { toast('先搜索并选择一首歌'); return; }
      if (!isUnlocked(s, state.selDiff)) { toast(lockHint(state.selDiff)); return; }
      state.list = state.listMode === 'search' ? (getFilteredList().length ? getFilteredList() : state.list) : state.list;
      state.selIndex = Math.max(0, state.list.indexOf(s));
      prepareSong(s, state.selDiff);
    };
    // 搜索层
    $('#closeSearch').onclick = closeSearch;
    $('#vSearchLayer').addEventListener('click', function (e) { if (e.target && e.target.id === 'vSearchLayer') closeSearch(); });
    $('#searchForm').addEventListener('submit', function (e) { e.preventDefault(); unlockHit(); layerQuery(); });
    $$('#searchChips [data-q]').forEach(function (b) { b.onclick = function () { var q = b.getAttribute('data-q'); var inp = $('#searchInput'); if (inp) inp.value = q; layerQuery(q); }; });
    $('#searchResults').addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-li]') : null;
      if (row) pickLayerRow(Number(row.getAttribute('data-li')));
    });
    // 游戏内
    $('#btnPause').onclick = function (e) { e.stopPropagation(); armPause(); };
    $('#btnResume').onclick = function (e) { e.stopPropagation(); resumeGame(); };
    $('#btnRestart').onclick = function (e) { e.stopPropagation(); restartGame(); };
    $('#btnQuit').onclick = function (e) { e.stopPropagation(); quitGame(); };
    $('#rotateSkip').onclick = function (e) { e.stopPropagation(); if (G.active && G.waitingRotate) beginPlay(); };
    $('#btnFullscreen').onclick = function (e) {
      e.stopPropagation();
      try {
        if (!document.fullscreenElement) { var p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(function () {}); }
        else if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
      } catch (er) {}
    };
    // 首页入口：音游卡直接指向本页；首页由 beat-entry.js 注入
    bindGameInput();
  }

  function init() {
    try { if (!App) App = window.App || null; } catch (e) {}
    loadHitBuffers();
    bindUI();
    renderProfile(); renderLobbyRecent(); syncSettingsUI(); syncEntryRotate();
    // 官方 1:1：先进入章节主界面（Phigros 主界面），点 PLAY 再进选歌；竖屏手机由横屏门拦截
    showView('lobby');
    renderLobbyRecent();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // 调试 / 自动化测试接口（只读状态与测试入口）
  window.FCBeat = {
    state: state, G: G, settings: settings,
    enterSelect: enterSelect, openSearch: openSearch, layerQuery: layerQuery, pickFromLayer: pickFromLayer,
    prepareSong: prepareSong, renderReady: renderReady, startGameFromReady: startGameFromReady,
    startGame: startGame, pauseGame: pauseGame, resumeGame: resumeGame, finishGame: finishGame, quitGame: quitGame,
    pressHit: pressHit, releaseHold: releaseHold, playHit: playHit, rksValue: rksValue, bestFor: bestFor, allBests: allBests,
    getChart: getChart, buildChart: buildChart, parsePec: parsePec, poseAt: poseAt, trackVal: trackVal, analyzeBuffer: analyzeBuffer, analyze: analyze,
    drawFrame: drawFrame, currentT: currentT,
    hitState: function () { return { ctxState: HS.ctx && HS.ctx.state, buffers: Object.keys(HS.buffers), loaded: HS.loaded, master: HS.master && HS.master.gain.value, settings: settings }; },
    setSelDiff: function (d) { state.selDiff = d; renderSelectRight(); },
    showLobby: function () { showView('lobby'); },
    previewSong: previewSong, stopPreview: stopPreview, syncEntryRotate: syncEntryRotate, makeShareCard: makeShareCard,
    startCalibration: startCalibration, stopCalibration: stopCalibration, finishCalibration: finishCalibration, calibrationTap: calibrationTap,
    DENSITY: DENSITY, chartStat: chartStat, readFavs: readFavs, toggleFavSong: toggleFavSong, renderProfileModal: renderProfileModal, openProfile: openProfile,
    _internal: { gradeOf: gradeOf, buildConstMap: buildConstMap, probeDur: probeDur, rebuildReadyCharts: rebuildReadyCharts, renderSelect: renderSelect }
  };
})();