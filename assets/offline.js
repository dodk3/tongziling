/* Fluid Cloud · Fluid Offline 离线方舟 V1
   一键打包 今日潮汐 / 我的收藏 / 最近常听；本机导入音频 + LRC；存储仪表盘与清理。
   复用现有 IndexedDB 曲库 LiuOffline（assets/v6.js）与 App.songURL，不改后端和播放引擎。 */
(function () {
  'use strict';
  if (!window.App || window.FCOffline) return;
  var App = window.App;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var AUDIO_RE = /\.(mp3|flac|m4a|aac|wav|ogg|opus)$/i;
  var LRC_RE = /\.(lrc|txt)$/i;
  var state = {
    open: false, ready: false, tracks: [], quota: 0, usage: 0,
    filter: 'all', visible: [],
    pack: null, packCancel: false,
    cleanArmed: false, cleanTimer: 0,
    lyricRec: '', lyricLines: null, lyricTimer: 0, lastLyric: ''
  };
  var toastTimer = 0;

  function esc(x) { return App.esc ? App.esc(x) : String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function baseName(s) {
    s = String(s || '').split(/[\\/]/).pop();
    var i = s.lastIndexOf('.');
    return (i > 0 ? s.slice(0, i) : s).trim();
  }
  function parseLrc(txt) {
    var out = [];
    String(txt || '').split(/\r?\n/).forEach(function (ln) {
      var m = ln.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
      if (!m) return;
      var s = m[3].replace(/\[.*?\]/g, '').trim();
      if (s) out.push({ t: Number(m[1]) * 60 + Number(m[2]), s: s });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  function uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function dispatchChange() { try { window.dispatchEvent(new CustomEvent('fc-offline-change')); } catch (e) {} }
  function toast(t) {
    var el = $('#offToast'); if (!el) return;
    el.textContent = t; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function off() { return window.LiuOffline; }

  /* ---------------- 数据 ---------------- */
  function loadTracks() {
    var o = off(); if (!o) return Promise.resolve([]);
    return o.list().then(function (a) {
      a = (a || []).slice().sort(function (x, y) { return (y.ts || 0) - (x.ts || 0); });
      state.tracks = a;
      return a;
    }).catch(function () { state.tracks = []; return []; });
  }
  function totalSize(a) { return (a || state.tracks).reduce(function (s, x) { return s + (x.size || 0); }, 0); }
  function cachedTracks() { return state.tracks.filter(function (x) { return !x.local; }); }
  function localTracks() { return state.tracks.filter(function (x) { return !!x.local; }); }
  function estimate() {
    var p = (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate() : Promise.resolve({});
    return p.catch(function () { return {}; }).then(function (est) {
      state.quota = Number(est.quota) || 0;
      state.usage = Number(est.usage) || 0;
      paintMeters();
    });
  }
  function songOf(rec) {
    return {
      id: String(rec.id), mid: rec.mid || '', src: rec.local ? 'local' : (rec.src || 'netease'),
      name: rec.name || '未命名', artist: rec.artist || '未知歌手', cover: rec.cover || '', dur: rec.dur || 0
    };
  }
  function packSongs(key) {
    if (key === 'tide') {
      var list = (window.FCTide && window.FCTide.state && window.FCTide.state.list) || [];
      return list.slice(0, 10);
    }
    if (key === 'fav') {
      try { return (window.LiutiUI && window.LiutiUI.favs ? window.LiutiUI.favs() : []).slice(0, 12); } catch (e) { return []; }
    }
    if (key === 'recent') return (App.S.recent || []).slice(0, 12);
    return [];
  }

  /* ---------------- 首页卡片 ---------------- */
  function paintCard() {
    var card = $('#offlineCard'); if (!card) return;
    var n = state.tracks.length, sz = totalSize();
    var stat = $('#offCardStat'); if (stat) stat.innerHTML = '已离线 <b>' + n + '</b> 首';
    var footTxt = $('#offCardFootTxt'); if (footTxt) footTxt.textContent = n ? fmtSize(sz) + ' · 只存本机' : '还没有离线歌曲';
    var bar = $('#offCardBar'); if (bar) {
      var pct = state.quota ? Math.max(0, Math.min(100, sz / state.quota * 100)) : 0;
      bar.style.width = (n ? Math.max(2, pct) : 0) + '%';
    }
  }
  function paintMeters() {
    var sz = totalSize(), n = state.tracks.length;
    var quota = state.quota || 0, usage = state.usage || 0;
    var pct = quota ? Math.max(0, Math.min(100, sz / quota * 100)) : 0;
    var bar = $('#offMeterBar'); if (bar) bar.style.width = (sz ? Math.max(1.5, pct) : 0) + '%';
    var usedEl = $('#offMeterUsed'); if (usedEl) usedEl.textContent = sz ? fmtSize(sz) : '0 MB';
    var quotaEl = $('#offMeterQuota'); if (quotaEl) quotaEl.textContent = quota ? '配额 ' + fmtSize(quota) + (usage ? ' · 浏览器已用 ' + fmtSize(usage) : '') : '按浏览器可用空间';
    var stN = $('#offStatN'); if (stN) stN.textContent = n + ' 首';
    var stSz = $('#offStatSz'); if (stSz) stSz.textContent = fmtSize(sz);
    var stLocal = $('#offStatLocal'); if (stLocal) stLocal.textContent = localTracks().length + ' 首';
    var pctEl = $('#offMeterPct'); if (pctEl) pctEl.textContent = quota ? (pct < 0.1 && sz ? '<0.1' : pct.toFixed(1)) + '% 已用' : '';
  }

  /* ---------------- 渲染 ---------------- */
  function packHint(key) {
    var list = packSongs(key);
    if (!list.length) {
      if (key === 'tide') return '今天的潮汐还没生成，先去首页打开潮汐电台';
      if (key === 'fav') return '还没有收藏歌曲，去点几颗红心';
      return '还没有听歌记录';
    }
    var ids = {}, have = 0;
    state.tracks.forEach(function (t) { ids[String(t.id)] = 1; });
    list.forEach(function (s) { if (ids[String(s.id)]) have++; });
    var names = { tide: '今日潮汐', fav: '我的收藏', recent: '最近常听' };
    if (have >= list.length) return list.length + ' 首已全部离线';
    return '共 ' + list.length + ' 首 · 已离线 ' + have + ' 首';
  }
  function packBtn(key, list) {
    var p = state.pack;
    if (p && p.key === key) {
      return '<button type="button" class="off-pack-btn busy" data-pack="' + key + '">' + (state.packCancel ? '停止中…' : '停止') + '</button>';
    }
    if (p) return '<button type="button" class="off-pack-btn" disabled>等待中</button>';
    if (!list.length) return '<button type="button" class="off-pack-btn" disabled>暂无</button>';
    var ids = {}, have = 0;
    state.tracks.forEach(function (t) { ids[String(t.id)] = 1; });
    list.forEach(function (s) { if (ids[String(s.id)]) have++; });
    if (have >= list.length) return '<button type="button" class="off-pack-btn done" data-pack="' + key + '" data-repack="1">✓ 已完成</button>';
    return '<button type="button" class="off-pack-btn" data-pack="' + key + '">' + (have ? '补齐' : '一键打包') + '</button>';
  }
  function renderBody() {
    var body = $('#offBody'); if (!body) return;
    var tracks = state.tracks;
    var p = state.pack;
    var tideList = packSongs('tide'), favList = packSongs('fav'), recentList = packSongs('recent');
    var h = '';
    h += '<div class="off-hero">'
      + '<div class="off-hero-k">FLUID OFFLINE · 离线方舟</div>'
      + '<h2>出发前，把歌装满。</h2>'
      + '<p>网断了，歌还在。一键打包今天的歌，海上、地铁、飞机上都能接着听。</p>'
      + '<div class="off-meter">'
      +   '<div class="off-meter-h"><span>离线曲库已占</span><b id="offMeterUsed">' + fmtSize(totalSize()) + '</b></div>'
      +   '<div class="off-meter-bar"><i id="offMeterBar"></i></div>'
      +   '<div class="off-meter-f"><span id="offMeterQuota">' + (state.quota ? '配额 ' + fmtSize(state.quota) : '按浏览器可用空间') + '</span><span id="offMeterPct"></span></div>'
      + '</div>'
      + '<div class="off-hero-stats">'
      +   '<span><b id="offStatN">' + tracks.length + ' 首</b>方舟曲目</span>'
      +   '<span><b id="offStatSz">' + fmtSize(totalSize()) + '</b>已占空间</span>'
      +   '<span><b id="offStatLocal">' + localTracks().length + ' 首</b>本机导入</span>'
      + '</div>'
      + '<div class="off-hero-tip">⚡ 已缓存的歌曲，弱网或断网时会自动优先从本机播放。</div>'
      + '</div>';

    h += '<div class="off-sec-h"><b>一键打包</b><small>每包最多 10–12 首 · 完整曲目才离线</small></div><div class="off-packs">';
    var packDefs = [
      { key: 'tide', cls: 'pt-tide', ic: '🌊', name: '今日潮汐', desc: packHint('tide'), list: tideList },
      { key: 'fav', cls: 'pt-fav', ic: '♥', name: '我的收藏', desc: packHint('fav'), list: favList },
      { key: 'recent', cls: 'pt-recent', ic: '↺', name: '最近常听', desc: packHint('recent'), list: recentList }
    ];
    packDefs.forEach(function (d) {
      var busy = p && p.key === d.key;
      var small = busy ? ('正在打包 ' + p.done + '/' + p.total + ' · ' + p.pct + '%') : d.desc;
      var pct = busy ? p.pct : 0;
      h += '<div class="off-pack ' + d.cls + '" data-pack-row="' + d.key + '">'
        + '<span class="off-pack-ic">' + d.ic + '</span>'
        + '<div class="off-pack-t"><b>' + d.name + '</b><small>' + esc(small) + '</small>'
        + '<div class="off-pbar' + (busy ? ' show' : '') + '"><i style="width:' + pct + '%"></i></div></div>'
        + packBtn(d.key, d.list) + '</div>';
    });
    h += '</div>';

    h += '<div class="off-sec-h"><b>本机音乐</b><small>MP3 / FLAC / M4A / WAV + LRC</small></div>'
      + '<div class="off-import">'
      +   '<div class="off-import-ic">⇪</div>'
      +   '<b>把电脑里的歌拖进方舟</b>'
      +   '<small>只保存在这台设备，不上传服务器；同名 .lrc 会自动配成歌词</small>'
      +   '<div class="off-import-btns"><button type="button" class="pri" data-act="file">选择文件</button><button type="button" data-act="dir">导入文件夹</button></div>'
      +   '<div class="off-import-status" id="offImpStatus">' + (state.importStatus || '') + '</div>'
      + '</div>';

    h += '<div class="off-sec-h"><b>方舟曲库</b><small>' + tracks.length + ' 首 · ' + fmtSize(totalSize()) + '</small></div>';
    h += '<div class="off-filters">';
    [['all', '全部 ' + tracks.length], ['cached', '离线缓存 ' + cachedTracks().length], ['local', '本机导入 ' + localTracks().length]].forEach(function (f) {
      h += '<button type="button" class="off-filter' + (state.filter === f[0] ? ' on' : '') + '" data-filter="' + f[0] + '">' + f[1] + '</button>';
    });
    h += '</div>';
    h += '<div class="off-lyric" id="offLyric" style="display:none"><div class="off-lyric-k">本机歌词 · LRC</div><div class="off-lyric-cur" id="offLyCur">—</div><div class="off-lyric-next" id="offLyNext"></div></div>';

    var list = state.filter === 'local' ? localTracks() : state.filter === 'cached' ? cachedTracks() : tracks;
    state.visible = list;
    if (!list.length) {
      h += '<div class="off-card"><div class="off-empty">' + (state.filter === 'local' ? '还没有导入本机音乐。<br>点上面的「选择文件」或「导入文件夹」' : state.filter === 'cached' ? '还没有离线缓存。<br>用上面的「一键打包」把歌曲装进方舟' : '方舟还是空的。<br>打包今日潮汐，或导入本机音乐') + '</div></div>';
    } else {
      var cur = App.current();
      h += '<div class="off-card off-list">';
      list.forEach(function (rec, i) {
        var isCur = cur && String(cur.id) === String(rec.id);
        h += '<div class="off-row' + (isCur ? ' playing' : '') + '" data-idx="' + i + '" data-id="' + esc(rec.id) + '">'
          + '<span class="off-cover"' + (rec.cover ? ' style="background-image:url(\'' + esc(rec.cover).replace(/'/g, '%27') + '\')"' : '') + '>' + (rec.cover ? '' : (rec.local ? '♪' : '♫')) + '</span>'
          + '<span class="off-meta"><b>' + esc(rec.name || '未命名') + '</b><small>' + (rec.local ? '<span class="off-tag loc">本机</span>' : '') + (rec.lrc ? '<span class="off-tag">LRC</span>' : '') + esc(rec.artist || '未知歌手') + '</small></span>'
          + '<span class="off-size">' + fmtSize(rec.size || 0) + '</span>'
          + '<button type="button" class="off-del" data-del="' + esc(rec.id) + '" aria-label="删除">✕</button>'
          + '</div>';
      });
      h += '</div>';
    }

    var cached = cachedTracks();
    h += '<div class="off-sec-h"><b>存储与清理</b><small>本机存储</small></div>'
      + '<div class="off-clean"><div class="off-clean-row"><div><b>清理离线缓存</b><small>删除缓存的在线歌曲，保留本机导入文件</small></div>'
      + '<button type="button" data-act="clean" id="offCleanBtn"' + (cached.length ? '' : ' disabled') + '>' + (state.cleanArmed ? '再点一次确认清空' : '清理 ' + cached.length + ' 首') + '</button></div></div>'
      + '<div class="off-fine">歌曲只保存在当前浏览器，清除浏览器数据会一并删除；换设备不会同步。</div>';

    body.innerHTML = h;
    paintMeters();
    paintCard();
    if (state.filter === 'all') state.visible = tracks;
    tickLyric();
  }

  function paintPackProgress() {
    var p = state.pack; if (!p) return;
    var row = document.querySelector('[data-pack-row="' + p.key + '"]');
    if (!row) return;
    var small = row.querySelector('.off-pack-t small'); if (small) small.textContent = '正在打包 ' + p.done + '/' + p.total + ' · ' + p.pct + '%' + (p.current ? ' · ' + p.current : '');
    var bar = row.querySelector('.off-pbar'); if (bar) { bar.classList.add('show'); var i = bar.querySelector('i'); if (i) i.style.width = p.pct + '%'; }
    var btn = row.querySelector('.off-pack-btn'); if (btn) btn.textContent = state.packCancel ? '停止中…' : '停止';
  }

  /* ---------------- 打包 ---------------- */
  function readBlobWithProgress(res, onPct) {
    var total = +(res.headers.get('content-length') || 0), got = 0, chunks = [];
    if (!res.body || !res.body.getReader) {
      return res.blob().then(function (b) { return b; });
    }
    var reader = res.body.getReader();
    var step = function () {
      return reader.read().then(function (o) {
        if (o.done) return;
        chunks.push(o.value); got += o.value.length;
        if (total) onPct(Math.min(100, Math.round(got / total * 100)));
        return step();
      });
    };
    return step().then(function () { return new Blob(chunks, { type: res.headers.get('content-type') || 'audio/mpeg' }); });
  }
  function startPack(key) {
    if (state.pack) {
      if (state.pack.key === key) state.packCancel = true;
      return;
    }
    var o = off(); if (!o) { toast('当前浏览器不支持离线缓存'); return; }
    var list = packSongs(key);
    if (!list.length) { toast(key === 'tide' ? '今日潮汐还没生成，先去潮汐电台换一批' : '这个列表里还没有歌曲'); return; }
    var seen = {}, ids = {};
    state.tracks.forEach(function (t) { ids[String(t.id)] = 1; });
    list = list.filter(function (s) {
      var id = String(s.id);
      if (!s || !id || seen[id]) return false;
      seen[id] = 1; return true;
    });
    var todo = list.filter(function (s) { return !ids[String(s.id)]; });
    if (!todo.length) { toast('这个歌单里的歌都已经在方舟里了'); return; }
    var pk = { key: key, done: 0, total: todo.length, pct: 0, current: '', ok: 0, skip: 0, fail: 0 };
    state.pack = pk;
    state.packCancel = false;
    renderBody();
    var cur = 0;
    var next = function () {
      if (state.pack !== pk) return;
      if (state.packCancel) { finishPack(); return; }
      if (cur >= todo.length) { finishPack(); return; }
      var s = todo[cur]; cur++;
      pk.current = s.name || '';
      pk.pct = 0;
      paintPackProgress();
      var isTrial = false, url = '';
      Promise.resolve().then(function () { return App.songURL(s); }).then(function (r) {
        if (state.pack !== pk) return null;
        if (!r || !r.url) throw new Error('没有播放地址');
        if (r.trial) { isTrial = true; pk.skip++; return null; }
        url = r.url;
        return fetch(url, { mode: 'cors' });
      }).then(function (res) {
        if (isTrial || !res || state.pack !== pk) return null;
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return readBlobWithProgress(res, function (pct) {
          if (state.pack === pk) { pk.pct = Math.min(99, Math.round(((cur - 1) + pct / 100) / todo.length * 100)); paintPackProgress(); }
        });
      }).then(function (blob) {
        if (isTrial || !blob || state.pack !== pk) return null;
        var rec = {
          id: String(s.id), src: s.src || 'netease', mid: s.mid || '', name: s.name || '未命名', artist: s.artist || '未知歌手',
          cover: s.cover || '', dur: s.dur || 0, size: blob.size, ts: Date.now(), blob: blob
        };
        return o.put(rec).then(function () { if (state.pack === pk) { state.tracks.unshift(rec); pk.ok++; } });
      }).catch(function (err) {
        if (state.pack === pk) pk.fail++;
        try { console.warn('[offline pack]', s && s.name, err && err.message); } catch (e) {}
      }).then(function () {
        if (state.pack !== pk) return;
        pk.done++;
        pk.pct = Math.round(pk.done / todo.length * 100);
        pk.current = '';
        paintPackProgress();
        next();
      });
    };
    next();
  }
  function finishPack() {
    var p = state.pack; state.pack = null; state.packCancel = false;
    if (!p) return;
    loadTracks().then(function () { renderBody(); dispatchChange(); estimate(); });
    var parts = [];
    if (p.ok) parts.push('已打包 ' + p.ok + ' 首');
    if (p.skip) parts.push('跳过 ' + p.skip + ' 首试听');
    if (p.fail) parts.push(p.fail + ' 首受版权/网络限制');
    toast(parts.length ? parts.join(' · ') : '已取消');
  }

  /* ---------------- 本机导入 ---------------- */
  function importFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var o = off(); if (!o) { toast('当前浏览器不支持本机导入'); return; }
    var lrcMap = {};
    files.forEach(function (f) {
      if (LRC_RE.test(f.name)) lrcMap[baseName(f.name).toLowerCase()] = f;
    });
    var audios = files.filter(function (f) { return AUDIO_RE.test(f.name) || /^audio\//.test(f.type || ''); });
    if (!audios.length) {
      state.importStatus = '没有找到音频文件（支持 MP3 / FLAC / M4A / WAV）';
      renderBody(); return;
    }
    var done = 0, ok = 0, withLrc = 0, failed = 0;
    state.importStatus = '正在导入 0/' + audios.length + '…';
    renderBody();
    var seq = function (i) {
      if (i >= audios.length) {
        state.importStatus = '已导入 ' + ok + ' 首' + (withLrc ? ' · ' + withLrc + ' 首带歌词' : '') + (failed ? ' · ' + failed + ' 首失败' : '');
        loadTracks().then(function () { renderBody(); dispatchChange(); estimate(); });
        toast('本机音乐已装入方舟 · ' + ok + ' 首');
        return;
      }
      var f = audios[i];
      var base = baseName(f.name);
      var artist = '本机导入', title = base;
      var sep = base.indexOf(' - ');
      if (sep > 0) { artist = base.slice(0, sep).trim() || '本机导入'; title = base.slice(sep + 3).trim() || base; }
      var lf = lrcMap[base.toLowerCase()];
      var readLrc = lf ? lf.text().catch(function () { return ''; }) : Promise.resolve('');
      readLrc.then(function (lrc) {
        if (lrc) withLrc++;
        var rec = {
          id: uid('local:'), local: true, src: 'local', name: title, artist: artist, cover: '',
          size: f.size || 0, ts: Date.now(), blob: f, lrc: lrc || ''
        };
        return o.put(rec).then(function () { ok++; state.tracks.unshift(rec); });
      }).catch(function (e) { failed++; }).then(function () {
        done++;
        state.importStatus = '正在导入 ' + done + '/' + audios.length + '…';
        var st = $('#offImpStatus'); if (st) st.textContent = state.importStatus;
        seq(i + 1);
      });
    };
    seq(0);
  }

  /* ---------------- 播放 / 删除 / 清理 ---------------- */
  function playRow(idx) {
    var list = state.visible || [];
    var rec = list[idx]; if (!rec) return;
    var songs = list.map(songOf);
    var o = off();
    var go = function () {
      App.playList(songs, idx);
      close();
      toast('正在播放 · ' + (rec.name || '未命名'));
    };
    if (o && !rec.local) {
      /* 先确保 blob URL 已生成（App.srcOf 自己也会查，但这里顺手预热） */
      Promise.resolve(o.blobURL(rec.id)).catch(function () {}).then(go);
    } else go();
  }
  function removeTrack(id) {
    var o = off(); if (!o) return;
    var rec = state.tracks.filter(function (x) { return String(x.id) === String(id); })[0];
    Promise.resolve(o.del(id)).then(function () {
      if (o.memo && o.memo[id]) { try { URL.revokeObjectURL(o.memo[id]); } catch (e) {} delete o.memo[id]; }
      state.tracks = state.tracks.filter(function (x) { return String(x.id) !== String(id); });
      if (rec && rec.local) toast('已移出方舟');
      renderBody(); dispatchChange(); estimate();
    }).catch(function () { toast('删除失败'); });
  }
  function cleanCached() {
    var o = off(); if (!o) return;
    var list = cachedTracks();
    if (!list.length) return;
    if (!state.cleanArmed) {
      state.cleanArmed = true; renderBody();
      clearTimeout(state.cleanTimer);
      state.cleanTimer = setTimeout(function () { state.cleanArmed = false; if (state.open) renderBody(); }, 4000);
      return;
    }
    state.cleanArmed = false; clearTimeout(state.cleanTimer);
    Promise.all(list.map(function (x) {
      if (o.memo && o.memo[x.id]) { try { URL.revokeObjectURL(o.memo[x.id]); } catch (e) {} delete o.memo[x.id]; }
      return o.del(x.id).catch(function () {});
    })).then(function () {
      return loadTracks();
    }).then(function () {
      toast('离线缓存已清理 · 本机导入已保留');
      renderBody(); dispatchChange(); estimate();
    });
  }

  /* ---------------- 歌词条 ---------------- */
  function loadLyricForCurrent() {
    var cur = App.current(); var o = off();
    if (!cur || !o) { state.lyricRec = ''; state.lyricLines = null; return Promise.resolve(); }
    var id = String(cur.id);
    if (state.lyricRec === id) return Promise.resolve();
    state.lyricRec = id; state.lyricLines = null;
    return Promise.resolve(o.get(id)).then(function (rec) {
      if (state.lyricRec !== id) return;
      if (rec && rec.local && rec.lrc) {
        var lines = parseLrc(rec.lrc);
        state.lyricLines = lines.length ? lines : null;
      }
      tickLyric();
    }).catch(function () {});
  }
  function tickLyric() {
    var box = $('#offLyric'); if (!box) return;
    if (!state.lyricLines || !state.lyricLines.length) { box.style.display = 'none'; state.lastLyric = ''; return; }
    var cur = App.current(); if (!cur || String(cur.id) !== state.lyricRec) { box.style.display = 'none'; return; }
    var t = 0; try { t = App.audio.currentTime || 0; } catch (e) {}
    var lines = state.lyricLines, idx = -1;
    for (var i = 0; i < lines.length; i++) { if (lines[i].t <= t + 0.25) idx = i; else break; }
    var a = idx >= 0 ? lines[idx].s : lines[0].s;
    var b = idx >= 0 ? (lines[idx + 1] ? lines[idx + 1].s : '') : (lines[1] ? lines[1].s : '');
    var key = a + '\n' + b;
    if (key === state.lastLyric) { box.style.display = ''; return; }
    state.lastLyric = key;
    box.style.display = '';
    var c = $('#offLyCur'), n = $('#offLyNext');
    if (c) c.textContent = a;
    if (n) n.textContent = b;
  }
  function startLyricLoop() {
    clearInterval(state.lyricTimer);
    state.lyricTimer = setInterval(function () { if (state.open) tickLyric(); }, 400);
    loadLyricForCurrent();
  }
  function stopLyricLoop() { clearInterval(state.lyricTimer); state.lyricTimer = 0; }

  /* ---------------- 浮层 ---------------- */
  function ensureOverlay() {
    if ($('#offlineOv')) return;
    var d = document.createElement('div');
    d.id = 'offlineOv'; d.className = 'off-ov'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="off-wrap">'
      + '<div class="off-nav"><button type="button" class="off-back" data-act="close" aria-label="返回">←</button>'
      + '<div class="off-navt"><b>离线方舟</b><small>断网也能听 · 只保存在本机</small></div>'
      + '<span class="off-net" id="offNet"><i></i><span>在线</span></span></div>'
      + '<div id="offBody"></div>'
      + '</div>'
      + '<input type="file" id="offFile" multiple accept="audio/*,.mp3,.flac,.m4a,.aac,.wav,.ogg,.lrc,.txt" hidden>'
      + '<input type="file" id="offDir" webkitdirectory multiple hidden>';
    document.body.appendChild(d);
    var t = document.createElement('div'); t.id = 'offToast'; document.body.appendChild(t);

    d.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-act],[data-pack],[data-filter],[data-del],.off-row') : null;
      if (!el) return;
      if (e.target.closest('[data-del]')) { e.stopPropagation(); removeTrack(el.getAttribute('data-del')); return; }
      if (el.classList.contains('off-row')) {
        if (el.getAttribute('data-idx') != null) playRow(Number(el.getAttribute('data-idx')));
        return;
      }
      var act = el.getAttribute('data-act');
      if (act === 'close') { close(); return; }
      if (act === 'file') { var f = $('#offFile'); if (f) { f.value = ''; f.click(); } return; }
      if (act === 'dir') { var dir = $('#offDir'); if (dir) { dir.value = ''; dir.click(); } return; }
      if (act === 'clean') { cleanCached(); return; }
      var pk = el.getAttribute('data-pack');
      if (pk) {
        if (el.getAttribute('data-repack')) toast('已经全部离线，无需重复打包');
        else startPack(pk);
        return;
      }
      var fl = el.getAttribute('data-filter');
      if (fl) { state.filter = fl; renderBody(); return; }
    });
    var onPick = function (e) {
      var files = e.target && e.target.files;
      if (files && files.length) importFiles(files);
    };
    var fi = $('#offFile'), di = $('#offDir');
    if (fi) fi.addEventListener('change', onPick);
    if (di) di.addEventListener('change', onPick);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) close();
    });
  }
  function paintNet() {
    var el = $('#offNet'); if (!el) return;
    var on = navigator.onLine !== false;
    var st = 'online';
    try { var n = App.netInfo && App.netInfo(); if (n && (n.mode === 'weak' || n.low || n.saved || n.offline)) st = 'low'; } catch (e) {}
    if (!on) st = 'offline';
    el.className = 'off-net' + (st === 'low' ? ' low' : st === 'offline' ? ' offline' : '');
    var label = el.querySelector('span'); if (label) label.textContent = st === 'low' ? '弱网 · 本地优先' : st === 'offline' ? '离线中' : '在线';
  }
  function open() {
    ensureOverlay();
    var ov = $('#offlineOv'); if (!ov) return;
    state.open = true; state.cleanArmed = false;
    ov.classList.add('show'); ov.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('off-open');
    ov.scrollTop = 0;
    renderBody(); paintNet();
    loadTracks().then(function () { if (state.open) renderBody(); });
    estimate();
    startLyricLoop();
  }
  function close() {
    var ov = $('#offlineOv'); if (!ov) return;
    state.open = false;
    ov.classList.remove('show'); ov.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('off-open');
    stopLyricLoop();
    paintCard();
  }

  /* ---------------- 首页注入 ---------------- */
  function injectHome() {
    if ($('#offlineCard')) return true;
    var anchor = $('#timeCard') || $('#tideCard');
    if (!anchor || !anchor.parentNode) return false;
    var card = document.createElement('button');
    card.id = 'offlineCard'; card.type = 'button'; card.className = 'off-home';
    card.setAttribute('aria-label', '打开离线方舟');
    card.innerHTML = '<span class="off-fx"><i></i><i></i></span>'
      + '<span class="off-home-top"><span>FLUID OFFLINE · 离线方舟</span><span class="off-home-stat" id="offCardStat">已离线 <b>0</b> 首</span></span>'
      + '<span class="off-home-mid"><span><b>网断了，歌还在。</b><small>今日潮汐 · 收藏 · 最近常听，一键打包带走</small></span><span class="off-home-go">打开方舟 →</span></span>'
      + '<span class="off-home-foot"><span class="off-home-bar"><i id="offCardBar"></i></span><b id="offCardFootTxt">还没有离线歌曲</b></span>';
    card.addEventListener('click', open);
    anchor.parentNode.insertBefore(card, anchor.nextSibling);
    loadTracks().then(function () { paintCard(); });
    estimate();
    return true;
  }

  function init() {
    ensureOverlay();
    var tries = 0;
    (function place() {
      if (injectHome()) { loadTracks().then(paintCard); return; }
      if (tries++ < 16) setTimeout(place, 250);
    })();
    window.addEventListener('online', paintNet);
    window.addEventListener('offline', paintNet);
    try {
      App.on('song', function () { state.lyricRec = ''; if (state.open) { loadLyricForCurrent(); if (!state.pack) renderBody(); } });
      App.on('playing', function () { if (state.open) tickLyric(); });
      App.on('net', paintNet);
      App.on('favchange', function () { if (state.open && !state.pack) renderBody(); });
    } catch (e) {}
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      loadTracks().then(function () { paintCard(); if (state.open) renderBody(); });
    });
    window.addEventListener('fc-offline-change', function () { paintCard(); });
  }

  window.FCOffline = {
    open: open, close: close, state: state,
    refresh: function () { return loadTracks().then(function () { renderBody(); paintCard(); }); },
    formatSize: fmtSize
  };
  init();
})();