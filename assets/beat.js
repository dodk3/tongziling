/* Fluid Beat v13 · 官方 1:1 风格音游引擎（非官方同人）
   - 九屏结构：大厅 → 选歌 → 双源搜索 → AI 打谱报告 → 横屏引导 → 多判定线游玩 → 连点两次暂停 → 官方结算
   - 双源搜索：网易云 App.ncm('/cloudsearch') + QQ App.qqSearch；取流 App.songURL
   - 打击音效：TeamFlos/Phira 默认资源 click/drag/flick（assets/beat-hit-*.ogg），WebAudio 低延迟解码播放，GPL-3.0 来源标注
   - 官方规则：Perfect ±80ms / Good ±80~160ms / Bad ±160~180ms；Drag ±100ms 只出 P/Miss；Flick ±140ms 只出 P/Miss
     ACC=(P+0.65G)/N；Score=round(900000*ACC+100000*MaxCombo/N)；Bad/Miss 0 分
   - 官方 .pec 本地导入优先，否则 AI 四难度现场打谱并标「AI 生成 · 非官方」；试听 TRIAL 不计定数、不记成绩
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
      HS.ctx = new AC();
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
    ready: null, readyTok: 0, prepLoading: false, recent: readRecent()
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
    var n = $('#profName'); if (n) n.textContent = profileName();
    var r = rksValue();
    var e = $('#profRks'); if (e) e.textContent = r > 0 ? ('RKS ' + r.toFixed(2)) : 'RKS --';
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
  function renderLobbyRecent() {
    state.recent = readRecent();
    var m = $('#lobbyRecentMeta'); if (m) m.textContent = state.recent.length ? ('最近 ' + state.recent.length + ' 首 · 继续上次的谱面') : '还没有记录';
  }

  /* ================= 双源搜索 ================= */
  function srcLabel(src) { return src === 'qq' ? 'QQ 音乐' : '网易云'; }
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
      $('#selDiffs').innerHTML = ''; $('#selDiffName').textContent = 'EZ 1.0 →'; $('#selBest').textContent = '选择难度后现场打谱';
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

      return '<button type="button" class="bt-db ' + DIFFS[d].cls + (d === state.selDiff ? ' on' : '') + (lock ? ' lock' : '') + '" data-diff="' + d + '"><b>' + d + (lock ? ' 🔒' : '') + '</b><small>' + (best && best.level ? 'Lv.' + best.level.toFixed(1) : (lock ? '未解锁' : 'AI')) + '</small></button>';
    }).join('');
    var bd = DIFFS[state.selDiff];
    $('#selDiffName').textContent = state.selDiff + ' · ' + bd.sub;
    var bestSel = bestFor(s, state.selDiff);
    $('#selBest').textContent = bestSel ? ('最高分 ' + padScore(bestSel.score) + ' · ' + gradeOf(bestSel.score, bestSel).label + (bestSel.level ? ' · Lv.' + bestSel.level.toFixed(1) : '')) : '尚未游玩 · 点击开始现场 AI 打谱';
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
  function interpKeys(keys, t) {
    if (t <= keys[0][0]) return keys[0].slice(1);
    var last = keys[keys.length - 1];
    if (t >= last[0]) return last.slice(1);
    for (var i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i][0] && t <= keys[i + 1][0]) {
        var a = keys[i], b = keys[i + 1], u = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
        var out = [];
        for (var k = 1; k < a.length; k++) out.push(a[k] + (b[k] - a[k]) * u);
        return out;
      }
    }
    return last.slice(1);
  }
  function buildLines(diff, endT) {
    var D = Math.max(18, endT);
    var P = {
      EZ: { x: [.5], y: [.79], ang: [0], span: [.84] },
      HD: { x: [.5, .52, .5, .48, .5], y: [.80, .78, .81, .77, .80], ang: [0, .02, -.02, .03, 0], span: [.84, .84, .86, .84, .84] },
      IN: { x: [.5, .46, .54, .49, .52, .47, .5], y: [.80, .76, .82, .74, .81, .77, .80], ang: [0, -.06, .07, -.1, .08, .11, 0], span: [.84, .82, .86, .82, .86, .84, .84] },
      AT: { x: [.5, .44, .55, .48, .53, .45, .52, .48, .5], y: [.79, .72, .82, .66, .79, .70, .84, .74, .79], ang: [0, -.14, .16, -.2, .18, .22, -.16, .12, 0], span: [.84, .78, .88, .78, .88, .78, .88, .80, .84] }
    };
    function keyed(arr, fn) {
      var n = arr.x.length, out = [];
      if (n === 1) return [[0, arr.x[0], arr.y[0], arr.ang[0], arr.span[0]], [D, arr.x[0], arr.y[0], arr.ang[0], arr.span[0]]];
      for (var i = 0; i < n; i++) out.push([D * i / (n - 1), arr.x[i], arr.y[i], arr.ang[i], arr.span[i]]);
      return out;
    }
    function k2(arr, mulY, spanScale, angMul) {
      var n = arr.x.length, out = [];
      if (n === 1) return [[0, arr.x[0], arr.y[0], arr.ang[0], arr.span[0]], [D, arr.x[0], arr.y[0], arr.ang[0], arr.span[0]]];
      for (var i = 0; i < n; i++) out.push([D * i / (n - 1), arr.x[i], arr.y[i] * mulY, arr.ang[i] * angMul, arr.span[i] * spanScale]);
      return out;
    }
    var lines = [{ keys: keyed(P[diff], null), bg: 0, base: 1 }];
    if (diff !== 'EZ') {
      lines.push({ keys: k2({ x: [.5, .57, .43, .5], y: [.36, .31, .41, .36], ang: [-.16, -.1, -.2, -.16], span: [.68, .68, .7, .68] }, 1, 1, 1), bg: 0, base: .82 });
    }
    if (diff === 'IN' || diff === 'AT') {
      lines.push({ keys: k2({ x: [.5, .44, .56, .5], y: [.58, .53, .62, .56], ang: [-.48, -.36, -.58, -.48], span: [.66, .64, .68, .66] }, 1, 1, 1), bg: 0, base: .82 });
    }
    if (diff === 'AT') {
      lines.push({ keys: k2({ x: [.63, .58, .67, .63], y: [.56, .5, .6, .56], ang: [-1.24, -1.16, -1.32, -1.24], span: [.58, .56, .6, .58] }, 1, 1, 1), bg: 0, base: .78 });
    }
    return lines;
  }
  function pickLineForBar(diff, bar) {
    if (diff === 'EZ') return 0;
    if (diff === 'HD') return (bar % 8 === 5 || bar % 8 === 6) ? 1 : 0;
    if (diff === 'IN') { var m = bar % 16; if (m >= 8 && m <= 10) return 1; if (m >= 12 && m <= 14) return 2; return 0; }
    var a = bar % 16;
    if (a >= 12 && a <= 13) return 2;
    if (a >= 14) return 3;
    if (a >= 7 && a <= 8) return 1;
    return 0;
  }
  var DENSITY = {
    soft: { label: '保守', mult: 0.72 },
    std: { label: '标准', mult: 1.0 },
    hard: { label: '狂暴', mult: 1.35 }
  };
  function buildChart(rd, diffKey, endT, density, salt) {
    endT = Math.max(4, Math.min(endT, rd.dur || 600));
    var bpm = rd.analysis && rd.analysis.bpm ? rd.analysis.bpm : 120;
    var beat = 60 / bpm;
    var beats = (rd.analysis && rd.analysis.ok && rd.analysis.beats && rd.analysis.beats.length) ? rd.analysis.beats.slice() : [];
    if (beats.length < 8) { beats = []; for (var s = 0.35; s < Math.min(rd.dur || 600, 240); s += beat) beats.push(Math.round(s * 1000) / 1000); }
    var firstIdx = 0; while (firstIdx < beats.length && beats[firstIdx] < 1.0) firstIdx++;
    var startBeatTime = beats[firstIdx] || 1.0;
    var lineCount = diffKey === 'EZ' ? 1 : (diffKey === 'HD' ? 2 : (diffKey === 'IN' ? 3 : 4));
    if (density !== 'soft' && density !== 'std' && density !== 'hard') density = (rd && rd.density) || 'std';
    if (salt == null) salt = (rd && rd.seedSalt) || 0;
    var densMul = DENSITY[density].mult;
    var saltMix = salt ? (Math.imul((salt + 7) | 0, 2654435761) >>> 0) : 0;
    var bank = PAT[diffKey], notes = [];
    var rand = mulberry32((hashStr(songKey(rd.song)) + diffKey.charCodeAt(0) * 97 + saltMix) >>> 0);
    // 加花使用独立随机序列：避免密度档位不同导致基础音符 U 轴错位，确保 狂暴 >= 标准 >= 保守
    var fillRand = mulberry32((hashStr(songKey(rd.song)) + diffKey.charCodeAt(0) * 193 + saltMix + 977) >>> 0);
    var bars = Math.floor((endT - startBeatTime - 0.35) / (beat * 4));
    function nearSame(line, u, t) {
      for (var i = 0; i < notes.length; i++) {
        var o = notes[i];
        if (o.line !== line) continue;
        if (o.type === 'hold' && t > o.t - 0.07 && t < o.t + o.dur + 0.07 && Math.abs(o.u - u) < 0.05) return true;
        if (Math.abs(o.t - t) < 0.07 && Math.abs(o.u - u) < 0.05) return true;
      }
      return false;
    }
    function pushNote(type, t, dur, line, u) {
      if (t < 0.6 || t > endT - 0.16) return null;
      line = clamp(Math.round(line), 0, lineCount - 1);
      u = clamp(u, U_POS[0], U_POS[U_POS.length - 1]);
      if (nearSame(line, u, t)) return null;
      if (type === 'hold') { dur = Math.max(0.25, Math.min(dur || 0.4, endT - t - 0.08)); if (dur < 0.2) return null; }
      var n = { type: type, t: Math.round(t * 1000) / 1000, dur: type === 'hold' ? Math.round(dur * 1000) / 1000 : 0, line: line, u: Math.round(u * 1000) / 1000, judged: false, done: false, result: null, holding: false };
      notes.push(n); return n;
    }
    var barMeta = [];
    for (var bar = 0; bar < bars; bar++) {
      var barT = startBeatTime + bar * beat * 4;
      var line = pickLineForBar(diffKey, bar) % lineCount;
      var pat = bank[(bar + (salt ? (Math.abs(salt) % bank.length) : 0)) % bank.length];
      var uBase = (bar * 2 + Math.floor(rand() * 2)) % U_POS.length;
      var barHasHold = false;
      for (var j = 0; j < pat.length; j++) {
        var it = pat[j];
        if (it.type === 'hold') barHasHold = true;
        // 密度：保守抽掉部分非 Hold 音符；标准保持原密度；狂暴全保留并在第二阶段加花
        if (density === 'soft' && it.type !== 'hold' && !it.chord && pat.length > 5 && (j % 4 === 3)) continue;
        var t = barT + it.b * beat;
        if (t < 0.7 || t > endT - 0.22) continue;
        var dur = it.dur ? it.dur * beat : 0;
        if (it.type === 'hold') {
          dur = Math.max(0.3, Math.min(dur, endT - t - 0.1));
          if (t + dur > endT - 0.03) dur = Math.max(0.2, endT - 0.03 - t);
        }
        var u;
        if (it.type === 'hold') u = U_POS[(uBase + bar + j) % U_POS.length];
        else if (it.type === 'drag') u = U_POS[(uBase + 1 + (j % 2)) % U_POS.length];
        else {
          u = U_POS[(uBase + Math.floor(rand() * U_POS.length)) % U_POS.length];
          if (it.chord) {
            var u2 = U_POS[(U_POS.indexOf(u) + 2) % U_POS.length];
            pushNote(it.type, t, 0, line, u2);
            u = U_POS[(U_POS.indexOf(u) + 4) % U_POS.length];
          }
        }
        pushNote(it.type, t, dur, line, u);
      }
      // 跨线组合键：主判定线与副判定线同时出键，贴近 Phigros 多线手感
      if (diffKey !== 'EZ' && line !== 0 && bar % 8 === 0 && bar > 0) {
        var ct = barT + 2 * beat;
        pushNote('tap', ct, 0, 0, U_POS[(bar + 2) % U_POS.length]);
        pushNote('tap', ct, 0, line, U_POS[(bar + 5) % U_POS.length]);
      }
      barMeta.push({ barT: barT, bar: bar, line: line, hold: barHasHold });
    }
    // 第二阶段：官方常见组合键型加花（楼梯 / 交互 / 黄键 Drag 链 / 双押阵 / Flick 群）
    // 所有基础音符先生成完毕，加花只追加不删除，并每小节固定消耗 8 次随机数，保证 狂暴 ⊇ 标准 ⊇ 保守
    var fillBase = diffKey === 'EZ' ? 0 : diffKey === 'HD' ? 0.34 : diffKey === 'IN' ? 0.52 : 0.7;
    for (var bi = 0; bi < barMeta.length; bi++) {
      var meta = barMeta[bi];
      var roll = fillRand(), style = Math.floor(fillRand() * 5);
      var r1 = fillRand(), r2 = fillRand(), r3 = fillRand(), r4 = fillRand(), r5 = fillRand(), r6 = fillRand();
      if (diffKey === 'EZ' || (meta.hold && lineCount < 2) || roll >= fillBase * densMul) continue;
      var fillLine = (lineCount > 1 && !meta.hold) ? ((meta.line + 1) % lineCount) : meta.line;
      var fs = meta.barT + 2 * beat;
      if (style === 0) {
        // 楼梯：等距上行，判定线不动、音符在线上平移
        var cnt = diffKey === 'HD' ? 4 : 6;
        var step = diffKey === 'HD' ? beat * 0.5 : beat * 0.25;
        var startU = Math.floor(r1 * 3);
        for (var q = 0; q < cnt; q++) { if (fs + q * step > endT - 1.3) break; pushNote('tap', fs + q * step, 0, fillLine, U_POS[(startU + q) % U_POS.length]); }
      } else if (style === 1) {
        // 交互 / 颤音：左右两列快速交替
        var ua = U_POS[2 + Math.floor(r1 * 2)], ub = U_POS[4 + Math.floor(r2 * 3)];
        if (ub === ua) ub = U_POS[(U_POS.indexOf(ua) + 2) % U_POS.length];
        var ccnt = diffKey === 'HD' ? 4 : 8, cstep = beat * 0.25;
        for (var q2 = 0; q2 < ccnt; q2++) { if (fs + q2 * cstep > endT - 1.0) break; pushNote('tap', fs + q2 * cstep, 0, fillLine, q2 % 2 ? ub : ua); }
      } else if (style === 2) {
        // 黄键 Drag 链：蛇形滑过，自动 Perfect 不中断连击
        var dcnt = diffKey === 'HD' ? 4 : 6, dstep = beat * 0.25, dir = r1 < 0.5 ? 1 : -1, du0 = dir > 0 ? 1 : U_POS.length - 2;
        for (var q3 = 0; q3 < dcnt; q3++) { var du = U_POS[clamp(du0 + dir * q3, 0, U_POS.length - 1)]; if (fs + q3 * dstep > endT - 1.1) break; pushNote('drag', fs + q3 * dstep, 0, fillLine, du); }
      } else if (style === 3) {
        // 双押阵：蓝键 + 红 Flick 叠押（HD 用双蓝）
        var chordCnt = diffKey === 'IN' || diffKey === 'AT' ? 2 : 1;
        for (var q4 = 0; q4 < chordCnt; q4++) {
          var ct2 = fs + q4 * beat;
          if (ct2 > endT - 1.2) break;
          var ubc = U_POS[Math.floor((q4 ? r4 : r3) * U_POS.length)];
          pushNote('tap', ct2, 0, fillLine, ubc);
          pushNote(diffKey === 'HD' ? 'tap' : 'flick', ct2, 0, fillLine, U_POS[(U_POS.indexOf(ubc) + 3) % U_POS.length]);
        }
      } else {
        // Flick 群：连续红键划键，AT 更密
        var fcnt = diffKey === 'HD' ? 2 : (diffKey === 'IN' ? 3 : 4), fstep = beat * (diffKey === 'AT' ? 0.25 : 0.5);
        var fu = Math.floor(r1 * 2);
        for (var q5 = 0; q5 < fcnt; q5++) { if (fs + q5 * fstep > endT - 1.0) break; pushNote('flick', fs + q5 * fstep, 0, fillLine, U_POS[(fu + q5 * 2) % U_POS.length]); }
      }
    }
    notes.sort(function (a, b) { return a.t - b.t || a.line - b.line || a.u - b.u; });
    var lv = rd.constMap ? rd.constMap[diffKey] : 1;
    // 密度对体感定数做小幅修正，并保持官方常用区间：EZ 1–7 / HD 3–12 / IN 7–15 / AT 13–16.5
    var lvAdj = density === 'hard' ? (diffKey === 'EZ' ? 0.2 : diffKey === 'AT' ? 0.1 : 0.3) : density === 'soft' ? (diffKey === 'EZ' ? -0.1 : -0.3) : 0;
    var lvMin = diffKey === 'AT' ? 13 : diffKey === 'IN' ? 7 : diffKey === 'HD' ? 3.5 : 1;
    var lvMax = diffKey === 'AT' ? 16.5 : diffKey === 'IN' ? 15 : diffKey === 'HD' ? 12 : 7;
    lv = Math.round(clamp(lv + lvAdj, lvMin, lvMax) * 10) / 10;
    return { diff: diffKey, notes: notes, lines: buildLines(diffKey, endT), endT: endT, count: notes.length, level: lv, source: 'ai', ai: true, trial: !!rd.trial, density: density };
  }

  /* ================= .pec 官方谱面本地导入 ================= */
  function toNum(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function parsePec(text, rd, diffKey) {
    var raw = String(text || '').trim();
    var obj = null;
    try { obj = JSON.parse(raw); } catch (e) {
      var i = raw.indexOf('{');
      if (i >= 0) { try { obj = JSON.parse(raw.slice(i)); } catch (e2) { obj = null; } }
    }
    if (!obj) throw new Error('不是可解析的 .pec JSON（官方新版可能经过加密/压缩）');
    var bpm = toNum(obj.BPM, toNum(obj.bpm, 120));
    var linesRaw = obj.judgeLineList || [];
    if (!linesRaw.length) throw new Error('没有 judgeLineList');
    var offset = toNum(obj.offset, 0);
    var lines = [], notes = [], maxT = 0, maxX = 0;
    linesRaw.forEach(function (ln) { (ln.Notes || []).forEach(function (nt) { var px = Math.abs(toNum(nt.positionX, 0)); if (px > maxX) maxX = px; }); });
    linesRaw.slice(0, 4).forEach(function (ln, li) {
      var lb = toNum(ln.bpm, bpm) || bpm, lbBeat = 60 / lb;
      var pose = li === 0 ? { x: .5, y: .79, ang: 0, span: .84 } : li === 1 ? { x: .5, y: .36, ang: -.16, span: .68 } : li === 2 ? { x: .5, y: .57, ang: -.48, span: .66 } : { x: .63, y: .56, ang: -1.24, span: .58 };
      lines.push({ keys: [[0, pose.x, pose.y, pose.ang, pose.span], [1e6, pose.x, pose.y, pose.ang, pose.span]] });
      (ln.Notes || []).forEach(function (nt) {
        var ty = Number(nt.type);
        var type = ty === 2 ? 'drag' : ty === 3 ? 'hold' : ty === 4 ? 'flick' : 'tap';
        var t = offset + toNum(nt.beat, 0) * lbBeat;
        var dur = type === 'hold' ? Math.max(0.15, toNum(nt.holdTime, 0) * lbBeat) : 0;
        if (t < 0 || t > (rd.dur || 600) - 0.05) return;
        var px = toNum(nt.positionX, 0);
        var u = maxX > 1.5 ? clamp(.5 + px / (maxX * 2) * .8, .08, .92) : clamp(.5 + px * .38, .08, .92);
        notes.push({ type: type, t: Math.round(t * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, line: li, u: Math.round(u * 1000) / 1000, judged: false, done: false, result: null, holding: false });
        maxT = Math.max(maxT, t + dur);
      });
    });
    if (!notes.length) throw new Error('谱面里没有可用的音符（版本不受支持或超出曲长）');
    notes.sort(function (a, b) { return a.t - b.t || a.line - b.line || a.u - b.u; });
    var endT = Math.min(rd.dur || 600, Math.max(4, Math.ceil(maxT + 1.2)));
    return { diff: diffKey, notes: notes, lines: lines.concat(buildLines(diffKey, endT).slice(lines.length)), endT: endT, count: notes.length, level: rd.constMap ? rd.constMap[diffKey] : 1, source: 'pec', ai: false, trial: !!rd.trial };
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
    if (!rd.trial && !isUnlocked(rd.song, rd.diff, rd) && !rd.pecImport) rd.diff = defaultDiff(rd.song, rd);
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
    if (!App) { toast('App 未加载，请刷新'); return; }
    unlockHit();
    var rd = { song: song, url: '', trial: false, cap: 0, dur: 0, analysis: null, charts: {}, diff: preferredDiff || 'IN', len: 'full', constMap: {}, pecImport: null, loading: true, coverErr: false, density: 'std', seedSalt: 0 };
    state.ready = rd;
    App.songURL(song).then(function (u) {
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
          rd.diff = (rd.trial ? (preferredDiff || 'IN') : (preferredDiff && isUnlocked(song, preferredDiff, rd) ? preferredDiff : defaultDiff(song, rd)));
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
      (rd.charts[rd.diff] && rd.charts[rd.diff].ai ? '<span class="bt-rbadge ai">AI 生成 · 非官方</span> ' : '<span class="bt-rbadge">官方 .pec · 本地导入</span> ') +
      (rd.trial ? '<span class="bt-pill trial">TRIAL 试听 ' + Math.round(chartLen(rd, 'cap')) + 's · 不计定数 · 不记成绩</span>' : '');
    var rows = DIFF_KEYS.map(function (d) {
      var ch = getChart(rd, d); if (!ch) return '';
      var lock = !rd.trial && !isUnlocked(s, d, rd) && !(rd.pecImport && rd.pecImport.diff === d);
      var on = rd.diff === d;
      var srcTag = ch.ai ? 'AI 生成 · 非官方' : '官方 .pec · 本地导入';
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
    var statLine = cur ? ('当前 ' + rd.diff + ' · ' + cur.count + ' notes · ' + chartStat(cur) + (cur.ai ? ' · 密度 ' + DENSITY[rd.density || 'std'].label + (rd.seedSalt ? ' · 重打谱 #' + rd.seedSalt : '') : ' · 官方 .pec')) : '';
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
          '<div class="bt-panel"><h3>游玩长度</h3><div class="bt-lenrow">' + lenChips + '</div>' +
            '<div class="bt-rnote">' + (rd.trial ? '试听片段仅生成对应试听长度的谱面，不会记录最佳成绩与 RKS。' : '长度只截取谱面，不改变原曲速度；全曲谱面最长 600 秒。') + '</div></div>' +
          '<div class="bt-panel" style="margin-top:14px"><h3>判定与计分</h3>' +
            '<div class="bt-rnote">Perfect ±80ms · Good ±160ms · Bad ±180ms · Drag 自动 ±100ms · Flick ±140ms<br>ACC=(P+0.65G)/N · Score=900000×ACC+100000×MaxCombo/N · Bad/Miss 0 分</div>' +
            '<div class="bt-rnote">打击音效：Phira 同源 Tap / Drag / Flick 采样，WebAudio 低延迟播放；可在暂停或大厅右上角 ⚙ 调节音量与谱面延时。</div></div>' +
          '<div class="bt-pecbox"><b>官方 .pec 谱面（本地导入优先）</b><small>选一个 .pec 文件替换当前 ' + rd.diff + ' 谱面；解析失败不会改动 AI 谱。</small>' +
            '<input type="file" id="pecFile" accept=".pec,.json,application/json,text/plain"><div class="bt-fine" id="pecMsg">' + (rd.pecImport ? ('已载入 .pec · ' + rd.pecImport.chart.count + ' notes · 覆盖 ' + rd.pecImport.diff) : '未导入，使用 AI 生成 · 非官方谱面') + '</div></div>' +
        '</div>' +
      '</div>';
    bindReadyCancel();
    $$('#readyBody [data-rdens]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-rdens');
        if (rd.density === k) return;
        rd.density = k;
        if (rd.pecImport && rd.pecImport.diff === rd.diff) toast('当前难度正在使用官方 .pec 谱，密度仅影响 AI 谱');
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
        if (!rd.trial && !isUnlocked(s, d, rd) && !(rd.pecImport && rd.pecImport.diff === d)) { toast(lockHint(d)); return; }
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
          toast('已载入官方 .pec · ' + chart.count + ' notes');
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
    var W = window.innerWidth || 960, H = window.innerHeight || 540;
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
    var v = interpKeys(line.keys, t);
    return { x: v[0], y: v[1], ang: v[2], span: v[3] };
  }
  function lineColor() {
    var c = G.counts;
    if (c.perfect > 0 && c.good === 0 && c.bad === 0 && c.miss === 0) return '#ffe08a';
    if (c.perfect + c.good > 0 && c.bad === 0 && c.miss === 0) return '#6db8ff';
    return '#ffffff';
  }
  function currentT() {
    if (!G.playing || G.paused || G.ended) return G.lastT || 0;
    var at = 0;
    try { at = audio.currentTime || 0; } catch (e) {}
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
    G.active = true; G.playing = false; G.paused = false; G.ended = false; G.finished = false;
    G.rd = rd; G.diff = diff; G.len = lenKey; G.chart = chart;
    G.notes = cloneNotes(chart.notes); G.lines = chart.lines; G.total = G.notes.length;
    G.counts = { perfect: 0, good: 0, bad: 0, miss: 0 }; G.combo = 0; G.maxCombo = 0; G.early = 0; G.late = 0;
    G.fx = []; G.holds = {}; G.pointers = {}; G.lastT = 0; G.pauseArmedAt = 0; G.trial = !!rd.trial; G.result = null;
    G.judgeFx = null; G.hudCombo = -1; G.fpsAcc = 0; G.fpsN = 0; G.fpsLast = 0;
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
    var at = 0; try { at = audio.currentTime || 0; } catch (e) {}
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
    var p = hitPose({ type: 'tap', t: n.t + (n.dur || 0), line: n.line, u: n.u }, t);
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
      var len = lp.span * W, dx = Math.cos(lp.ang), dy = Math.sin(lp.ang);
      var x1 = lp.x * W - dx * len / 2, y1 = lp.y * H - dy * len / 2;
      var x2 = lp.x * W + dx * len / 2, y2 = lp.y * H + dy * len / 2;
      c.save();
      c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 14 * sBlur; c.globalAlpha = li === 0 ? 1 : (G.lines[li].base || .8);
      c.lineWidth = Math.max(2, W * .0036); c.lineCap = 'butt';
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      // 中心小方块
      c.translate(lp.x * W, lp.y * H); c.rotate(lp.ang); c.fillStyle = col; c.globalAlpha = .9;
      c.fillRect(-5 * s, -9 * s, 10 * s, 18 * s);
      c.restore();
    }
    // 音符（先 Hold 身体，再头部与其他）
    var i, n, p;
    for (i = 0; i < G.notes.length; i++) {
      n = G.notes[i]; if (n.done || n.type !== 'hold') continue;
      if (n.t - t > APPROACH + 1.2 || n.t + n.dur < t - 0.2) continue;
      var lp0 = poseAt(G.lines[n.line] || G.lines[0], t);
      var ln0 = lp0.span * W, dx0 = Math.cos(lp0.ang), dy0 = Math.sin(lp0.ang), nx0 = Math.sin(lp0.ang), ny0 = -Math.cos(lp0.ang);
      var cx0 = lp0.x * W + dx0 * (n.u - .5) * ln0, cy0 = lp0.y * H + dy0 * (n.u - .5) * ln0;
      var hd = (n.t - t) / APPROACH * (H * .92);
      var td = (n.t + n.dur - t) / APPROACH * (H * .92);
      var hx = cx0 + nx0 * hd, hy = cy0 + ny0 * hd, tx = cx0 + nx0 * td, ty = cy0 + ny0 * td;
      c.save();
      c.strokeStyle = n.holding ? 'rgba(150,245,255,.96)' : 'rgba(94,230,208,.82)';
      c.shadowColor = '#5ee6d0'; c.shadowBlur = 10 * sBlur; c.lineCap = 'round';
      c.lineWidth = 12 * s; c.beginPath(); c.moveTo(hx, hy); c.lineTo(tx, ty); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.shadowBlur = 0; c.lineWidth = 2 * s;
      c.beginPath(); c.moveTo(hx, hy); c.lineTo(tx, ty); c.stroke();
      // 尾端小横杠
      c.save(); c.translate(tx, ty); c.rotate(lp0.ang); c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(-15 * s, -2.5 * s, 30 * s, 5 * s); c.restore();
      c.restore();
    }
    for (i = 0; i < G.notes.length; i++) {
      n = G.notes[i];
      if (n.done) continue;
      if (n.t - t > APPROACH + .5 || n.t - t < -0.3) continue;
      p = hitPose(n, t);
      if (p.x < -140 || p.x > W + 140 || p.y < -160 || p.y > H + 130) continue;
      c.save();
      c.translate(p.x, p.y); c.rotate(p.ang);
      if (n.type === 'tap' || n.type === 'hold') {
        c.shadowColor = '#45c8ff'; c.shadowBlur = 14 * s * sBlur; c.fillStyle = '#45c8ff';
        rr(c, -22 * s, -6.5 * s, 44 * s, 13 * s, 4 * s); c.fill();
        c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.88)';
        rr(c, -15 * s, -2.5 * s, 30 * s, 5 * s, 2 * s); c.fill();
      } else if (n.type === 'drag') {
        c.shadowColor = '#ffd84a'; c.shadowBlur = 12 * s * sBlur; c.fillStyle = '#ffd84a';
        c.rotate(Math.PI / 4); c.fillRect(-8.5 * s, -8.5 * s, 17 * s, 17 * s);
        c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(-4 * s, -4 * s, 8 * s, 8 * s);
      } else if (n.type === 'flick') {
        c.shadowColor = '#ff4f6e'; c.shadowBlur = 14 * s * sBlur; c.fillStyle = '#ff4f6e';
        rr(c, -24 * s, -6.5 * s, 48 * s, 13 * s, 4 * s); c.fill();
        c.shadowBlur = 0; c.strokeStyle = '#fff'; c.lineWidth = 2.4 * s; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-13 * s, 3 * s); c.lineTo(-3 * s, -3 * s); c.lineTo(7 * s, 3 * s); c.stroke();
        c.beginPath(); c.moveTo(-5 * s, 3.5 * s); c.lineTo(5 * s, -3 * s); c.lineTo(15 * s, 3.5 * s); c.stroke();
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
      } else {
        // 方形命中特效（官方单线四键方形反馈）
        var sq = (26 + 130 * k) * s, sq2 = (13 + 46 * k) * s;
        c.globalAlpha = a * .9; c.fillStyle = f.res === 'perfect' ? 'rgba(255,255,255,.16)' : (f.res === 'good' ? 'rgba(95,190,255,.16)' : 'rgba(160,170,190,.14)');
        c.fillRect(-sq / 2, -sq / 2, sq, sq);
        c.strokeStyle = f.res === 'perfect' ? '#fff' : (f.res === 'good' ? '#8fd4ff' : '#b8c0d0');
        c.shadowColor = c.strokeStyle; c.shadowBlur = 12 * sBlur; c.lineWidth = 2.2 * s;
        c.strokeRect(-sq / 2, -sq / 2, sq, sq);
        c.globalAlpha = a * .8; c.lineWidth = 1.6 * s;
        c.strokeRect(-sq2 / 2, -sq2 / 2, sq2, sq2);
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
    var credits = (ch.ai ? 'Chart Design · Fluid AI（AI 生成 · 非官方）' : 'Chart Design · 官方 .pec 本地导入') + '<br>Music · ' + esc(s.artist || '未知歌手') + ' · Illustration · ' + (s.cover ? '原曲绘' : 'Fluid Beat') + (r.trial ? '<br>TRIAL：试听谱不参与定数与 RKS' : '');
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
      if (!p || typeof p !== 'object') return;
      var dx = (e.clientX || 0) - p.x, dy = (e.clientY || 0) - p.y;
      if (!p.moved && dx * dx + dy * dy > 900 && performance.now() - p.t < 650) {
        p.moved = true;
        // 快速划动：只尝试命中 Flick
        if (G.playing && !G.paused) {
          var t = currentT(), best = null, bd = 1e9;
          for (var i = 0; i < G.notes.length; i++) {
            var n = G.notes[i]; if (n.done || n.judged || n.type !== 'flick') continue;
            var d = Math.abs(t - n.t); if (d <= 0.141 && d < bd) { bd = d; best = n; }
          }
          if (best) {
            playHit('flick'); judgeByPress(best, 'perfect', t, t - best.t); spawnFX(best, t, 'flick', 'perfect', false); updateHUD(t);
          }
        }
      }
    }, { passive: true });
    function up(e) {
      var pid = e.pointerId != null ? ('p' + e.pointerId) : 'mouse';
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
    // 大厅
    $('#lobbyPlay').onclick = function () { unlockHit(); enterSelect('recent'); };
    $('#lobbySearch').onclick = function () { unlockHit(); enterSelect('search'); openSearch(state.lastQuery || '嘘月 ヨルシカ'); };
    $$('.bt-ch').forEach(function (b) {
      b.onclick = function () {
        unlockHit();
        var k = b.getAttribute('data-open');
        if (k === 'search') { enterSelect('search'); openSearch(state.lastQuery || '嘘月 ヨルシカ'); }
        else if (k === 'recent') enterSelect('recent');
        else if (k === 'pec') { enterSelect('recent'); toast('在打谱报告页选择 .pec 文件导入'); }
        else if (k === 'practice') openSettings();
      };
    });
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
    // 直接进入音游：选歌界面（无最近记录时自动打开搜索），不再经过实验室介绍页；竖屏手机先由横屏门拦截
    enterSelect('recent');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // 调试 / 自动化测试接口（只读状态与测试入口）
  window.FCBeat = {
    state: state, G: G, settings: settings,
    enterSelect: enterSelect, openSearch: openSearch, layerQuery: layerQuery, pickFromLayer: pickFromLayer,
    prepareSong: prepareSong, renderReady: renderReady, startGameFromReady: startGameFromReady,
    startGame: startGame, pauseGame: pauseGame, resumeGame: resumeGame, finishGame: finishGame, quitGame: quitGame,
    pressHit: pressHit, releaseHold: releaseHold, playHit: playHit, rksValue: rksValue, bestFor: bestFor, allBests: allBests,
    getChart: getChart, buildChart: buildChart, parsePec: parsePec, analyzeBuffer: analyzeBuffer, analyze: analyze,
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