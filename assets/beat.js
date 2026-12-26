/* Fluid Beat · 音游实验室
   - 双源搜索：网易云（App.ncm）+ QQ 音乐（App.qqSearch）
   - 取流：App.songURL（QQ 未登录/非 VIP 仅试听，按返回 cap 限制）
   - AI 自动打谱：尝试 Web Audio 解码分析真实 BPM/节拍相位，失败降级 120 BPM 固定网格
   - 游玩：Canvas 白色判定线 + Phigros 四色音符 + 垂直下落 + 组合键型
   只保存谱面与成绩，不缓存/导出/分发音频。 */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var App = window.App || null;
  var audio = document.getElementById('audio');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    s = String(s || '');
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
    clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('on'); }, 2300);
  }

  /* ================= 状态 ================= */
  var state = {
    src: 'all', q: '', results: { netease: [], qq: [] }, shown: [],
    loading: false, errs: {}, searched: false, req: 0,
    recent: readRecent(),
    ready: null, tok: 0
  };

  function readRecent() {
    try {
      var a = JSON.parse(localStorage.getItem('fc.beat.recent') || '[]');
      return Array.isArray(a) ? a.filter(function (x) { return x && x.name && x.src; }).slice(0, 8) : [];
    } catch (e) { return []; }
  }
  function remember(song) {
    try {
      var item = { id: song.id, mid: song.mid || '', src: song.src, name: song.name, artist: song.artist, album: song.album || '', cover: song.cover || '', dur: song.dur || 0, vip: !!song.vip };
      var list = readRecent().filter(function (x) { return !(x.src === item.src && String(x.id) === String(item.id)); });
      list.unshift(item); list = list.slice(0, 8);
      localStorage.setItem('fc.beat.recent', JSON.stringify(list));
      state.recent = list;
    } catch (e) {}
  }

  /* ================= 顶部来源状态 ================= */
  function renderSrcStat() {
    var el = $('#srcStat'); if (!el) return;
    var ncm = !!(App && App.S && App.S.ncmCk);
    var qq = !!(App && App.S && App.S.qqCk);
    el.innerHTML = '<span class="' + (ncm ? 'ok' : '') + '">网易云 ' + (ncm ? '已登录' : '未登录') + '</span>' +
      '<span class="' + (qq ? 'ok' : 'trial') + '">QQ ' + (qq ? '已登录' : '未登录 · 试听 60s') + '</span>';
  }

  /* ================= 搜索 ================= */
  function doSearch(q) {
    q = String(q == null ? $('#btInput').value : q).trim();
    if (!q) { toast('输入歌名或歌手再搜'); return; }
    $('#btInput').value = q;
    state.q = q; state.loading = true; state.searched = true; state.errs = {}; state.results = { netease: [], qq: [] };
    var my = ++state.req;
    renderSearch();
    if (!App) { state.loading = false; state.errs.all = 'App 未加载，请刷新页面'; renderSearch(); return; }
    var pN = App.ncm('/cloudsearch', { keywords: q, limit: 30 }).then(function (j) {
      var arr = (j && j.result && j.result.songs) || [];
      return arr.map(App.mapNcmSong);
    }).catch(function (e) { if (my === state.req) state.errs.netease = (e && e.message) || '网易云搜索失败'; return []; });
    var pQ = App.qqSearch(q, 20, 1).catch(function (e) {
      if (e && e.message === 'empty') return [];
      if (my === state.req) state.errs.qq = (e && e.message) || 'QQ 搜索失败';
      return [];
    });
    Promise.all([pN, pQ]).then(function (res) {
      if (my !== state.req) return;
      state.loading = false;
      state.results.netease = res[0] || [];
      state.results.qq = res[1] || [];
      if (state.src === 'netease') state.results.qq = state.results.qq; // 保持双源都取，仅展示按筛选
      renderSearch();
    });
  }

  function filteredList() {
    if (state.src === 'netease') return state.results.netease;
    if (state.src === 'qq') return state.results.qq;
    var a = state.results.netease, b = state.results.qq, out = [];
    var n = Math.max(a.length, b.length);
    for (var i = 0; i < n; i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
    return out;
  }

  function rowHTML(s, i) {
    var isQQ = s.src === 'qq';
    var cov = s.cover ? '<img src="' + esc(s.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '';
    var sub = esc(s.artist || '未知歌手') + (s.album ? ' · ' + esc(s.album) : '');
    return '<div class="bt-row" data-i="' + i + '">' +
      '<div class="bt-cover">' + cov + (s.cover ? '' : '♪') + '</div>' +
      '<div class="bt-rowmain">' +
        '<div class="bt-rowname"><b>' + esc(s.name) + '</b><span class="bt-tag ' + (isQQ ? 'qq' : 'ne') + '">' + (isQQ ? 'QQ' : '网易云') + '</span>' + (s.vip ? '<span class="bt-tag" style="background:#f5f6f8;color:#6b7280;border-color:#e5e7eb">VIP</span>' : '') + '</div>' +
        '<div class="bt-rowsub">' + sub + '</div>' +
      '</div>' +
      '<span class="bt-rowdur">' + (s.dur ? fmtDur(s.dur) : '--:--') + '</span>' +
      '<button type="button" class="bt-rowgo">打谱</button>' +
    '</div>';
  }

  function renderSearch() {
    renderSrcStat();
    $$('#btFilters button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-src') === state.src); });
    var box = $('#btResults'), title = $('#resTitle'), meta = $('#resMeta');
    var btn = $('#btSearchBtn'); if (btn) { btn.disabled = state.loading; btn.textContent = state.loading ? '搜索中…' : '搜双源'; }
    if (state.loading) {
      title.textContent = '搜索中…';
      meta.textContent = '正在同时搜索网易云音乐与 QQ 音乐';
      box.innerHTML = '<div class="bt-skel"></div><div class="bt-skel"></div><div class="bt-skel"></div><div class="bt-skel"></div>';
      return;
    }
    if (!state.searched) {
      title.textContent = state.recent.length ? '最近打谱' : '双源曲库';
      meta.textContent = state.recent.length ? '继续上次的谱面' : '搜索一首歌，AI 现场生成 Phigros 式谱面';
      var list0 = state.recent.slice(0, 6);
      state.shown = list0;
      box.innerHTML = list0.length ? list0.map(rowHTML).join('') : '<div class="bt-empty"><b>搜一首歌，马上开打</b>网易云音乐与 QQ 音乐双源直搜 · AI 自动打谱<br>也可点上方「试试」里的热词</div>';
      return;
    }
    var errs = [];
    if (state.errs.netease) errs.push('网易云：' + esc(state.errs.netease));
    if (state.errs.qq) errs.push('QQ 音乐：' + esc(state.errs.qq));
    var list = filteredList();
    state.shown = list;
    title.textContent = '搜索结果 · ' + state.q;
    meta.textContent = '共 ' + list.length + ' 首 · 网易云 ' + state.results.netease.length + ' · QQ ' + state.results.qq.length;
    var html = '';
    if (errs.length && (state.results.netease.length + state.results.qq.length === 0 && state.src === 'all' || state.errs[state.src])) {
      html += '<div class="bt-err">' + errs.join('；') + '</div>';
    }
    if (!list.length) {
      html += '<div class="bt-empty"><b>没有找到可用的歌曲</b>' + (state.src === 'all' ? '换个关键词试试，例如「歌名 歌手」；QQ 未登录时部分曲目可能受限。' : '当前来源没有结果，切到「双源」再看看。') + '</div>';
    } else {
      html += list.map(rowHTML).join('');
    }
    box.innerHTML = html;
  }

  /* ================= 取流 / 时长 / 节奏分析 ================= */
  function probeDur(url, timeout) {
    return new Promise(function (resolve) {
      var a = new Audio(); var done = false;
      var t = setTimeout(function () { fin(0); }, timeout || 5200);
      function fin(v) { if (done) return; done = true; clearTimeout(t); try { a.src = ''; } catch (e) {} resolve(v || 0); }
      a.preload = 'metadata';
      a.onloadedmetadata = function () { var d = a.duration; fin(isFinite(d) && d > 0 ? d : 0); };
      a.onerror = function () { fin(0); };
      try { a.src = url; } catch (e) { fin(0); }
    });
  }

  function fallbackAnalysis(why) {
    return { ok: false, bpm: 120, beats: [], why: why || '未能分析音频节拍', conf: 0 };
  }

  function analyzeBuffer(buf, maxDur) {
    try {
      var sr = buf.sampleRate, dur = Math.min(buf.duration || 0, maxDur || 180, 180);
      if (dur < 4) return fallbackAnalysis('音频过短，无法分析节拍');
      var target = 11025;
      var step = Math.max(1, Math.floor(sr / target));
      var rate = sr / step;
      var N = Math.floor(dur * rate);
      var ch0 = buf.getChannelData(0);
      var ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
      var mono = new Float32Array(N);
      for (var i = 0; i < N; i++) {
        var j = i * step;
        mono[i] = ch0[j] + (ch1 ? ch1[j] : 0);
        if (ch1) mono[i] *= 0.5;
      }
      var hop = Math.max(64, Math.round(rate * 0.0232)); // ≈23ms
      var F = Math.floor(N / hop);
      if (F < 100) return fallbackAnalysis('音频过短，无法分析节拍');
      var frameDur = hop / rate;
      var env = new Float32Array(F);
      for (var f = 0; f < F; f++) {
        var s = 0, base = f * hop;
        for (var k = 0; k < hop; k++) { var v = mono[base + k] || 0; s += v * v; }
        env[f] = Math.sqrt(s / hop);
      }
      // 平滑 & 差分得到 onset 强度（正半波）
      var flux = new Float32Array(F);
      var mean = 0; for (var a = 0; a < F; a++) mean += env[a]; mean /= F;
      for (var x = 2; x < F; x++) {
        var d = (env[x] + env[x - 1]) - (env[x - 2] + env[x - 3]);
        flux[x] = d > 0 ? d : 0;
      }
      // 归一化并去均值
      var fm = 0; for (var b = 0; b < F; b++) fm += flux[b]; fm /= F;
      var f2 = 0; for (var c = 0; c < F; c++) { flux[c] = Math.max(0, flux[c] - fm); f2 += flux[c] * flux[c]; }
      if (f2 <= 1e-9) return fallbackAnalysis('节奏信号不明显');
      // 自相关搜索 BPM 70–180
      var lagMin = Math.max(2, Math.floor(60 / 180 / frameDur));
      var lagMax = Math.min(F - 2, Math.ceil(60 / 70 / frameDur));
      var bestLag = -1, bestSc = -1, scores = {};
      for (var lag = lagMin; lag <= lagMax; lag++) {
        var sc = 0, cnt = 0;
        for (var n = 0; n + lag < F; n += 1) { sc += flux[n] * flux[n + lag]; cnt++; }
        sc = cnt ? sc / cnt : 0;
        // 偏好 100–150 BPM 附近，抑制倍频/半频
        var bpm0 = 60 / (lag * frameDur);
        var pref = Math.exp(-Math.pow((bpm0 - 125) / 55, 2)) * 0.25 + 0.75;
        sc *= pref;
        scores[lag] = sc;
        if (sc > bestSc) { bestSc = sc; bestLag = lag; }
      }
      if (bestLag < 0) return fallbackAnalysis('未找到稳定节拍');
      // 抛物线插值细化 lag
      var l0 = scores[bestLag - 1], l1 = scores[bestLag], l2 = scores[bestLag + 1];
      var frac = 0;
      if (l0 != null && l2 != null) { var den = l0 - 2 * l1 + l2; if (Math.abs(den) > 1e-9) frac = 0.5 * (l0 - l2) / den; frac = Math.max(-0.5, Math.min(0.5, frac)); }
      var lagF = bestLag + frac;
      var bpm = 60 / (lagF * frameDur);
      while (bpm < 85) bpm *= 2;
      while (bpm > 185) bpm /= 2;
      if (!isFinite(bpm) || bpm < 60 || bpm > 200) bpm = 120;
      // 找相位：在 [0, lagF) 内让拍点上的 onset 能量之和最大
      var stepF = 60 / bpm / frameDur; // 每拍帧数
      var phase = 0, bestPh = -1;
      for (var ph = 0; ph < stepF; ph += 0.25) {
        var sum = 0, c2 = 0;
        for (var t = ph; t < F; t += stepF) {
          var idx = Math.round(t);
          if (idx < F) { sum += flux[idx]; c2++; }
        }
        sum = c2 ? sum / c2 : 0;
        if (sum > bestPh) { bestPh = sum; phase = ph; }
      }
      var beats = [];
      var t0 = phase * frameDur;
      // 起点落在 0.2–2.0s 之间更自然，不然后面图表会从负时间起
      while (t0 < 0.25) t0 += 60 / bpm;
      for (var bt = t0; bt < dur; bt += 60 / bpm) beats.push(Math.round(bt * 1000) / 1000);
      var conf = Math.max(0, Math.min(1, bestSc / (f2 / F * 1.5)));
      return { ok: true, bpm: Math.round(bpm * 10) / 10, beats: beats, conf: conf, why: '', dur: dur };
    } catch (e) {
      return fallbackAnalysis('节拍分析出错：' + ((e && e.message) || '未知'));
    }
  }

  function analyze(url, maxDur) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !window.fetch) return Promise.resolve(fallbackAnalysis('浏览器不支持音频节拍分析'));
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 13000);
    return fetch(url, { mode: 'cors', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (ab) {
      clearTimeout(timer);
      var ctx = new AC();
      var p = new Promise(function (resolve, reject) {
        try {
          var ret = ctx.decodeAudioData(ab.slice(0), resolve, reject);
          if (ret && ret.then) ret.then(resolve, reject);
        } catch (e) { reject(e); }
      });
      return p.then(function (buf) {
        var res = analyzeBuffer(buf, maxDur);
        try { ctx.close(); } catch (e) {}
        return res;
      }, function (e) {
        try { ctx.close(); } catch (e2) {}
        throw e;
      });
    }).catch(function (e) {
      clearTimeout(timer);
      var why = (e && e.name === 'AbortError') ? '音频分析超时' : ((e && e.message) || '音频跨域受限');
      return fallbackAnalysis(why);
    });
  }

  function defaultLen(rd) {
    if (rd.trial) return 'cap';
    return rd.dur <= 480 ? 'full' : '60';
  }
  function chartEnd(rd, len) {
    var d = rd.dur || 120;
    if (len === '30') return Math.min(30, d);
    if (len === '60') return Math.min(60, d);
    if (len === 'cap') return Math.min(rd.cap || 60, d || rd.cap || 60);
    return Math.min(d, 600);
  }

  /* ================= 谱面生成（AI 节奏打谱） ================= */
  var LINES = [
    { x1: 0.06, y1: 0.79, x2: 0.94, y2: 0.79 },   // 主水平判定线
    { x1: 0.08, y1: 0.46, x2: 0.94, y2: 0.32 },   // 上方斜线
    { x1: 0.14, y1: 0.64, x2: 0.92, y2: 0.54 }    // 中部斜线
  ];
  var DIFFS = {
    EZ: { key: 'EZ', name: 'EZ', sub: '轻松 · 入门', color: '#22c55e' },
    HD: { key: 'HD', name: 'HD', sub: '进阶 · 标准', color: '#2fb8f7' },
    IN: { key: 'IN', name: 'IN', sub: '燃 · 高难', color: '#ff476a' }
  };

  function notesToBeatCount(rd, endT) {
    var bpm = rd.bpm || 120, beat = 60 / bpm;
    var last = 0;
    if (rd.analysis && rd.analysis.beats && rd.analysis.beats.length) last = rd.analysis.beats[rd.analysis.beats.length - 1];
    return last;
  }

  function buildChart(rd, diffKey, lenKey) {
    var bpm = rd.bpm || 120;
    var beat = 60 / bpm;
    var endT = chartEnd(rd, lenKey);
    var d = DIFFS[diffKey] || DIFFS.IN;
    var notes = [];
    var idc = 0;
    var song = rd.song || {};
    var rng = mulberry32(hashStr((song.name || '') + '|' + (song.artist || '') + '|' + diffKey));
    var an = rd.analysis || {};
    var limit = endT - 0.75; // 留出收尾
    if (limit < 5) limit = Math.max(5, endT - 0.3);

    // 用真实节拍相位对齐；无分析结果就按 120 BPM 固定网格
    var gridStart;
    var beatPhase = 0;
    if (an.ok && an.beats && an.beats.length) {
      beatPhase = an.beats[0];
      gridStart = beatPhase;
      while (gridStart < 1.25) gridStart += beat;
    } else {
      beatPhase = 0.5;
      gridStart = beatPhase;
      while (gridStart < 1.25) gridStart += beat;
    }
    // 之后若检测节拍用完了，后半段按同一 BPM 外推
    function extBeats() {
      var arr = (an.ok && an.beats) ? an.beats.slice() : [];
      var last = arr.length ? arr[arr.length - 1] : gridStart - beat;
      while (last + beat < endT + 2) { last += beat; arr.push(+last.toFixed(3)); }
      return arr;
    }
    var beatArr = extBeats();
    // 找最接近 gridStart 的拍点索引，按 4 拍一小节推进（用真实逐拍时间，节奏更贴音频）
    var idx0 = 0, bestD = 1e9;
    for (var i = 0; i < beatArr.length; i++) { var dd = Math.abs(beatArr[i] - gridStart); if (dd < bestD) { bestD = dd; idx0 = i; } }
    // 跳过前面不合适的拍，保证起点 >= 1.25s 且不超过 2.2s
    while (idx0 < beatArr.length && beatArr[idx0] < 1.2) idx0++;
    // 小节起点拍索引（4 拍一小节）

    var U = [0.14, 0.30, 0.50, 0.70, 0.86];
    function add(type, u, t, dur, line) {
      if (!isFinite(t) || t < 0.7 || t > limit + 0.001) return null;
      if (line == null) line = 0;
      // 同一判定线、同一时间、同一位置去重
      for (var q = notes.length - 1; q >= 0 && q >= notes.length - 6; q--) {
        var m = notes[q];
        if (m && m.line === line && Math.abs(m.t - t) < 0.035 && Math.abs(m.u - u) < 0.06 && m.type === type) return null;
      }
      var n = { id: ++idc, type: type, u: Math.max(0.06, Math.min(0.94, u)), t: +t.toFixed(3), dur: dur ? +dur.toFixed(3) : 0, line: line, judged: false, result: '', holding: false };
      notes.push(n);
      return n;
    }

    var bars = 0;
    var idx = idx0;
    var maxBars = 900;
    while (idx < beatArr.length && bars < maxBars) {
      var t0 = beatArr[idx];
      if (t0 > limit - beat * 0.75) break;
      var barBeats = [];
      for (var k = 0; k < 4; k++) {
        var bi = idx + k;
        barBeats.push(bi < beatArr.length ? beatArr[bi] : t0 + k * beat);
      }
      var lastT = barBeats[3];

      // 判定线编排：多判定线随段落切换（IN/HD 更活跃，EZ 始终水平线）
      var pool;
      if (diffKey === 'EZ') pool = [0];
      else if (diffKey === 'HD') pool = [0, 1, 0, 2];
      else pool = [0, 1, 0, 2, 0, 1, 0, 2];
      var li = pool[Math.floor(bars / 2) % pool.length];

      // 选键型
      var pattern;
      var r = rng();
      if (bars === 0) pattern = 'stream';
      else if (bars === 1) pattern = diffKey === 'EZ' ? 'dragChain' : 'stream';
      else if (diffKey === 'EZ') {
        pattern = r < 0.46 ? 'stream' : r < 0.60 ? 'dragChain' : r < 0.72 ? 'double' : r < 0.84 ? 'holdChain' : 'flick';
      } else if (diffKey === 'HD') {
        pattern = r < 0.28 ? 'stream' : r < 0.46 ? 'double' : r < 0.62 ? 'flick' : r < 0.77 ? 'holdChain' : r < 0.92 ? 'dragChain' : 'diagonal';
      } else {
        pattern = r < 0.22 ? 'stream' : r < 0.42 ? 'double' : r < 0.60 ? 'flick' : r < 0.76 ? 'holdChain' : r < 0.90 ? 'dragChain' : 'diagonal';
      }
      // 组合收尾：每 4 小节（HD/IN）在末拍补 Flick 连打 / 双押
      var isFill = (bars % 4 === 3) && diffKey !== 'EZ';

      var uA = U[1 + Math.floor(rng() * 3)];
      var uB = 1 - uA;

      if (pattern === 'stream') {
        // 单键阶梯 & 双押点缀
        var seq = [0.18, 0.36, 0.56, 0.78, 0.62, 0.40, 0.24, 0.46];
        var off = Math.floor(rng() * 3);
        if (diffKey === 'EZ') {
          add('tap', seq[(off) % 8], barBeats[0], 0, li);
          add('tap', seq[(off + 2) % 8], barBeats[2], 0, li);
          if (rng() < 0.35) add('tap', seq[(off + 3) % 8], barBeats[3], 0, li);
        } else if (diffKey === 'HD') {
          for (var s = 0; s < 4; s++) add('tap', seq[(off + s) % 8], barBeats[s], 0, li);
          if (rng() < 0.55) add('tap', 1 - seq[(off + 1) % 8], barBeats[1], 0, li); // 偶发双押
          if (rng() < 0.42) add('tap', seq[(off + 4) % 8], barBeats[0] + (barBeats[1] - barBeats[0]) * 0.5 > limit ? lastT : (barBeats[0] + barBeats[1]) / 2, 0, li);
        } else {
          for (var s2 = 0; s2 < 4; s2++) add('tap', seq[(off + s2) % 8], barBeats[s2], 0, li);
          // 八分音符加密
          for (var e = 0; e < 4; e++) {
            if (rng() < 0.72) {
              var mid = (barBeats[e] + (e < 3 ? barBeats[e + 1] : lastT + beat)) / 2;
              add('tap', seq[(off + e + 4) % 8], mid, 0, li);
            }
          }
          if (rng() < 0.5) add('tap', 1 - seq[(off + 2) % 8], barBeats[2], 0, li); // 双押
        }
      } else if (pattern === 'double') {
        // 双押 / 多押
        if (diffKey === 'EZ') {
          add('tap', 0.3, barBeats[0], 0, li);
          add('tap', 0.3, barBeats[2], 0, li);
        } else {
          add('tap', 0.28, barBeats[0], 0, li); add('tap', 0.72, barBeats[0], 0, li);
          if (diffKey === 'IN') add('tap', 0.5, barBeats[0], 0, li); // 三押
          add('tap', 0.34, barBeats[2], 0, li); add('tap', 0.66, barBeats[2], 0, li);
          if (diffKey === 'IN' && rng() < 0.6) {
            add('tap', 0.22, barBeats[1], 0, li);
            add('tap', 0.78, barBeats[3], 0, li);
          }
          if (rng() < 0.4) add('flick', 0.5, barBeats[3], 0, li);
        }
      } else if (pattern === 'flick') {
        // Flick 连打
        if (diffKey === 'EZ') {
          add('flick', 0.5, barBeats[2], 0, li);
          add('tap', 0.26, barBeats[0], 0, li);
        } else {
          var fseq = [0.22, 0.42, 0.6, 0.8, 0.6, 0.42, 0.24, 0.46];
          var fo = Math.floor(rng() * 4);
          for (var ff = 0; ff < 4; ff++) add('flick', fseq[(fo + ff) % 8], barBeats[ff], 0, li);
          if (diffKey === 'IN') {
            for (var fe = 0; fe < 2; fe++) {
              var ft = (barBeats[fe * 2] + barBeats[fe * 2 + 1]) / 2;
              add('flick', 1 - fseq[(fo + fe * 2 + 1) % 8], ft, 0, li);
            }
          } else if (rng() < 0.5) {
            add('tap', 1 - fseq[(fo + 2) % 8], barBeats[2], 0, li);
          }
        }
      } else if (pattern === 'holdChain') {
        // Hold + Drag 链：一手长按，一手滑 Drag
        var holdU = rng() < 0.5 ? 0.24 : 0.76;
        var dragStart = holdU < 0.5 ? 0.54 : 0.14;
        var dragEnd = holdU < 0.5 ? 0.86 : 0.46;
        var hDur = (diffKey === 'EZ' ? 1.6 : diffKey === 'HD' ? 2.2 : 2.8) * beat;
        hDur = Math.min(hDur, Math.max(beat, limit - barBeats[0] - 0.05));
        if (hDur > beat * 0.75) add('hold', holdU, barBeats[0], hDur, li);
        var steps = diffKey === 'EZ' ? 3 : diffKey === 'HD' ? 5 : 7;
        for (var ds = 0; ds < steps; ds++) {
          var frac = steps <= 1 ? 0 : ds / (steps - 1);
          var du = dragStart + (dragEnd - dragStart) * frac;
          var dt = barBeats[0] + hDur * (ds / steps);
          if (dt < limit) add('drag', du, dt, 0, li);
        }
        add('tap', holdU < 0.5 ? 0.8 : 0.2, lastT, 0, li);
        if (diffKey === 'IN') add('flick', 0.5, lastT + beat * 0.5, 0, li);
      } else if (pattern === 'dragChain') {
        // 黄键蛇形 Drag 链
        var nDrag = diffKey === 'EZ' ? 5 : diffKey === 'HD' ? 7 : 8;
        for (var dg = 0; dg < nDrag; dg++) {
          var ph = dg / (nDrag - 1);
          var uu = 0.16 + 0.68 * (0.5 - 0.5 * Math.cos(ph * Math.PI * 2));
          add('drag', uu, barBeats[0] + (barBeats[3] - barBeats[0]) * (dg / nDrag), 0, li);
        }
        add('tap', 0.2, barBeats[0], 0, li);
        add('tap', 0.8, barBeats[2], 0, li);
        if (diffKey === 'IN') add('tap', 0.5, barBeats[3], 0, li);
      } else if (pattern === 'diagonal') {
        // 斜线判定线上的阶梯 / 横切
        if (diffKey !== 'EZ') li = (bars % 2 === 0) ? 1 : 2;
        var dseq = [0.16, 0.34, 0.52, 0.70, 0.84];
        for (var di = 0; di < 4; di++) add('tap', dseq[di], barBeats[di], 0, li);
        if (diffKey === 'IN') add('flick', dseq[4], lastT + beat * 0.5, 0, li);
        else add('tap', dseq[4], lastT, 0, li);
      }

      // 段落收尾 Fill：Flick 连打 + 双押
      if (isFill) {
        var base = lastT;
        add('flick', 0.6, base, 0, li);
        add('flick', 0.4, base + beat * 0.25, 0, li);
        if (diffKey === 'IN') {
          add('flick', 0.72, base + beat * 0.5, 0, li);
          add('flick', 0.28, base + beat * 0.5, 0, li);
        }
      }
      idx += 4;
      bars++;
    }

    // 保险：至少有一些音符；如果音符太少（超短试听），补一组
    if (notes.length < 4) {
      var tS = Math.max(1.3, gridStart);
      for (var x = 0; x < 4; x++) add(x % 2 ? 'flick' : 'tap', U[1 + (x % 3)], tS + x * beat, 0, 0);
    }
    notes.sort(function (a, b) { return a.t - b.t || a.line - b.line || a.u - b.u; });
    notes.forEach(function (n, i) { n.id = i + 1; });

    var dur = Math.max(endT, 8);
    var counts = { tap: 0, drag: 0, hold: 0, flick: 0 };
    notes.forEach(function (n) { counts[n.type]++; });
    return {
      notes: notes, lines: LINES, bpm: bpm, duration: dur, diff: diffKey, len: lenKey,
      counts: counts, level: Math.max(1, Math.min(16, Math.round(notes.length / dur * 2.2 + 2))),
      analysisOk: !!(an && an.ok)
    };
  }

  function rebuildChart() {
    var rd = state.ready; if (!rd || !rd.bpm) return;
    rd.chart = buildChart(rd, rd.diff, rd.len);
  }

  /* ================= 准备页渲染 ================= */
  function showView(v) {
    $('#vSearch').classList.toggle('on', v === 'search');
    $('#vReady').classList.toggle('on', v === 'ready');
    state.view = v;
    window.scrollTo(0, 0);
  }

  function renderReady() {
    var box = $('#readyBody'); var rd = state.ready;
    if (!box || !rd) return;
    var song = rd.song || {};
    var cov = song.cover ? '<img src="' + esc(song.cover) + '" alt="" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">' : '♪';
    var top = '<div class="bt-ready-top"><div class="bt-ready-cover">' + cov + '</div><div class="bt-readymeta">' +
      '<div class="bt-readyname">' + esc(song.name || '未知歌曲') + '</div>' +
      '<div class="bt-readyartist">' + esc(song.artist || '未知歌手') + (song.album ? ' · ' + esc(song.album) : '') + '</div>' +
      '<div class="bt-badges" id="readyBadges"></div></div></div>';

    if (rd.loading) {
      var step = rd.step || 0;
      box.innerHTML = '<div class="bt-ready">' + top + '<div class="bt-loading"><div class="bt-spin"></div><b>正在为你生成谱面…</b><p>' +
        (step === 0 ? '正在获取播放地址' : step === 1 ? '正在读取音频时长' : 'AI 正在听歌分析节奏与节拍') + '</p>' +
        '<div class="step"><span class="' + (step >= 0 ? 'on' : '') + '">① 取流</span><span class="' + (step >= 1 ? 'on' : '') + '">② 时长</span><span class="' + (step >= 2 ? 'on' : '') + '">③ AI 打谱</span></div>' +
        '</div></div>';
      return;
    }
    if (rd.error) {
      box.innerHTML = '<div class="bt-ready">' + top + '<div class="bt-readyerr"><b>这首暂时打不了</b><p>' + esc(rd.error) + '</p>' +
        '<div class="bt-actions" style="justify-content:center"><button type="button" class="bt-btn bt-btn-ink" id="retryPick">重试</button><button type="button" class="bt-btn" id="errBack">换一首</button></div></div></div>';
      return;
    }
    var ch = rd.chart || buildChart(rd, rd.diff, rd.len);
    rd.chart = ch;
    var badges = '';
    if (rd.clipped) badges += '<span class="bt-badge warn">试听片段 · ' + (rd.cap || 30) + ' 秒</span>';
    else if (rd.trial) badges += '<span class="bt-badge warn">试听版 · ' + (rd.cap || 60) + ' 秒</span>';
    else badges += '<span class="bt-badge good">完整曲目</span>';
    badges += rd.analysisOk ? '<span class="bt-badge cyan">AI 节拍分析 ✓</span>' : '<span class="bt-badge">节奏按 120 BPM 估算</span>';
    badges += '<span class="bt-badge">' + (song.src === 'qq' ? 'QQ 音乐' : '网易云音乐') + '</span>';
    if (rd.note) badges += '<span class="bt-badge">' + esc(rd.note) + '</span>';

    // 难度
    var diffBtns = Object.keys(DIFFS).map(function (k) {
      var d = DIFFS[k];
      return '<button type="button" data-diff="' + k + '" class="' + (rd.diff === k ? 'on' : '') + '"><span class="dot" style="background:' + d.color + '"></span>' + d.name + '<small>' + d.sub + '</small></button>';
    }).join('');

    // 长度
    var lens = [];
    if (rd.trial) {
      var cap = rd.cap || 60;
      lens.push({ v: 'cap', l: '试听 ' + Math.min(cap, rd.dur || cap) + ' 秒', s: rd.note || '未登录 / 非 VIP 上限' });
      if (cap > 32) lens.push({ v: '30', l: '30 秒', s: '短谱练习' });
    } else {
      lens.push({ v: 'full', l: '完整曲目', s: fmtDur(rd.dur) + ' · 全曲' });
      lens.push({ v: '60', l: '60 秒', s: '精选片段' });
      lens.push({ v: '30', l: '30 秒', s: '短谱练习' });
    }
    var lenBtns = lens.map(function (x) {
      return '<button type="button" data-len="' + x.v + '" class="' + (rd.len === x.v ? 'on' : '') + '">' + x.l + '<small>' + esc(x.s) + '</small></button>';
    }).join('');

    var statDur = chartEnd(rd, rd.len);
    var body = '<div class="bt-ready-body">' +
      '<div class="bt-opt"><label>难度</label><div class="bt-seg" id="segDiff">' + diffBtns + '</div></div>' +
      '<div class="bt-opt"><label>谱面长度</label><div class="bt-seg" id="segLen">' + lenBtns + '</div></div>' +
      '<div class="bt-statgrid">' +
        '<div class="bt-stat"><small>BPM</small><b>' + Math.round(rd.bpm * 10) / 10 + '</b></div>' +
        '<div class="bt-stat"><small>物量</small><b>' + ch.notes.length + '</b></div>' +
        '<div class="bt-stat"><small>时长</small><b>' + fmtDur(statDur) + '</b></div>' +
        '<div class="bt-stat"><small>定数</small><b>Lv.' + ch.level + '</b></div>' +
      '</div>' +
      '<div class="bt-actions"><button type="button" class="bt-btn bt-btn-ink" id="btnStart">▶ 开始游玩</button>' +
        '<button type="button" class="bt-btn" id="btnRepick">换一首</button></div>' +
      '<div class="bt-hint">键型：Tap ' + ch.counts.tap + ' · Drag ' + ch.counts.drag + ' · Hold ' + ch.counts.hold + ' · Flick ' + ch.counts.flick +
        '。电脑按 空格 / J / K / D / F 击打，长条按住不松手；手机直接点按屏幕。' +
        (rd.clipped ? ' 当前是网易云试听片段，登录网易云会员账号后自动解锁完整谱。' : (rd.trial ? ' 试听谱只到试听上限，登录 QQ 音乐且为 VIP 后自动解锁完整谱。' : '')) + '</div>' +
    '</div>';

    box.innerHTML = '<div class="bt-ready">' + top + body + '</div>';
    $('#readyBadges').innerHTML = badges;
    var sd = $('#segDiff'), sl = $('#segLen');
    if (sd) sd.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-diff]'); if (!b) return;
      rd.diff = b.getAttribute('data-diff'); rebuildChart(); renderReady();
    });
    if (sl) sl.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-len]'); if (!b) return;
      rd.len = b.getAttribute('data-len'); rebuildChart(); renderReady();
    });
    var st = $('#btnStart'); if (st) st.addEventListener('click', function () { startGame(); });
    var rp = $('#btnRepick'); if (rp) rp.addEventListener('click', backToSearch);
    var rt = $('#retryPick'); if (rt) rt.addEventListener('click', function () { pick(rd.song); });
    var eb = $('#errBack'); if (eb) eb.addEventListener('click', backToSearch);
  }

  function backToSearch() {
    state.tok++;
    state.ready = null;
    showView('search');
    renderSearch();
  }

  function pick(song) {
    if (!song) return;
    if (!App) { toast('App 未加载，请刷新'); return; }
    var tok = ++state.tok;
    remember(song);
    state.ready = { loading: true, step: 0, song: song, tok: tok };
    showView('ready');
    renderReady();

    Promise.resolve().then(function () {
      if (tok !== state.tok) return;
      state.ready.step = 0; renderReady();
      return App.songURL(song);
    }).then(function (res) {
      if (tok !== state.tok) return;
      if (!res || !res.url) throw new Error('这首歌没有可用的播放地址（可能版权受限或需要登录）');
      var rd = state.ready;
      rd.url = res.url; rd.trial = !!res.trial; rd.cap = res.cap || (res.trial ? 60 : 0); rd.note = res.note || '';
      rd.step = 1; renderReady();
      return probeDur(res.url, 5200).then(function (md) {
        if (tok !== state.tok) return;
        var wasTrial = rd.trial;
        var dur = md || song.dur || 0;
        var maxDur = wasTrial ? (rd.cap || 60) : dur;
        if (!maxDur || maxDur < 3) maxDur = wasTrial ? (rd.cap || 60) : 120;
        if (wasTrial) {
          rd.dur = Math.min(maxDur, rd.cap || 60);
          if (md && md < rd.dur) rd.dur = md;
        } else if (md > 0 && (song.dur || 0) > md + 8 && md <= 75) {
          // 网易云未登录 / 非 VIP 时上游只给一段试听片段，按真实时长收窄为试听谱
          rd.trial = true; rd.clipped = true; rd.cap = Math.round(md);
          rd.note = '未登录 / 非 VIP：仅可播放 ' + rd.cap + ' 秒试听片段';
          rd.dur = rd.cap;
        } else {
          rd.dur = Math.min(maxDur, 600);
        }
        rd.step = 2; renderReady();
        return analyze(rd.url, Math.min(rd.dur || 180, 180)).then(function (an) {
          if (tok !== state.tok) return;
          rd.analysis = an; rd.bpm = an.bpm || 120; rd.analysisOk = !!an.ok;
          rd.diff = 'IN'; rd.len = defaultLen(rd);
          // 若完整曲目但时长异常，不超出实际时长
          if (!rd.trial && rd.dur < 15) rd.dur = Math.max(rd.dur, 15);
          rd.step = 3; rd.loading = false;
          rebuildChart();
          renderReady();
        });
      });
    }).catch(function (e) {
      if (tok !== state.tok) return;
      var msg = (e && e.message) || '加载失败，请重试';
      if (song.src === 'qq' && /QQ|曲目|地址/.test(msg)) msg += '。可以换一首，或在 Fluid Cloud 里扫码登录 QQ 音乐。';
      state.ready = { loading: false, error: msg, song: song };
      renderReady();
    });
  }

  /* ================= 游玩引擎 ================= */
  var G = null;
  var raf = 0;
  var SPEED_FACTOR = 1.0;
  var WIN = { perfect: 0.075, good: 0.14, bad: 0.185 };

  function judgeValue(d) {
    if (d <= WIN.perfect) return 'perfect';
    if (d <= WIN.good) return 'good';
    if (d <= WIN.bad) return 'bad';
    return null;
  }

  function countSummary(g) {
    var per = g.perfect, good = g.good, bad = g.bad, miss = g.miss;
    var judged = per + good + bad + miss;
    var total = g.total || 1;
    var acc = judged ? (per + good * 0.65) / judged * 100 : 100;
    var score = Math.round((per + good * 0.65 + bad * 0.3) / total * 1000000);
    if (score > 1000000) score = 1000000;
    return { per: per, good: good, bad: bad, miss: miss, judged: judged, total: total, acc: acc, score: score };
  }

  function finishNote(n, res) {
    if (!G || !n || n.judged) return;
    if (n.type === 'drag' && res !== 'perfect') res = 'perfect';
    n.judged = true; n.result = res;
    if (res === 'perfect') { G.perfect++; G.combo++; }
    else if (res === 'good') { G.good++; G.combo++; }
    else if (res === 'bad') { G.bad++; G.combo = 0; }
    else { G.miss++; G.combo = 0; }
    if (G.combo > G.maxCombo) G.maxCombo = G.combo;
    var pos = noteScreenPos(n); // 判定线位置
    var kind = n.type === 'flick' ? 'flick' : n.type === 'drag' ? 'drag' : n.type === 'hold' ? 'hold' : 'tap';
    if (res === 'perfect' || res === 'good') {
      G.fx.push({ x: pos.x, y: pos.y, at: performance.now(), kind: kind, res: res });
      // 闪光粒子
      for (var i = 0; i < (res === 'perfect' ? 5 : 2); i++) {
        var ang = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 90;
        G.parts.push({ x: pos.x, y: pos.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 20, at: performance.now(), life: 320 + Math.random() * 160, kind: kind });
      }
    }
    if (G.combo >= 3) pulseCombo();
  }

  function noteScreenPos(n) {
    if (!G) return { x: 0, y: 0 };
    var lc = G.chart.lines[n.line] || G.chart.lines[0];
    var g = lineGeom(lc);
    return { x: g.a.x + (g.b.x - g.a.x) * n.u, y: g.a.y + (g.b.y - g.a.y) * n.u };
  }

  function pulseCombo() {
    var el = $('#hudCombo'); if (!el) return;
    el.parentNode.classList.remove('pop'); void el.parentNode.offsetWidth; el.parentNode.classList.add('pop');
  }

  function pressHit() {
    if (!G || !G.running || G.paused || G.ended) return;
    if (G.startAt && performance.now() < G.startAt) return;
    if (G.activeHold) return; // 按着 Hold 时手指占用
    var t = G.audio.currentTime;
    var best = null, bestD = 1e9;
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i];
      if (n.judged) continue;
      if (n.type === 'drag') continue;
      if (n.type === 'hold' && n.holding) continue;
      var d = Math.abs(n.t - t);
      if (d <= WIN.bad && d < bestD) { best = n; bestD = d; }
    }
    if (!best) return;
    if (best.type === 'hold') {
      var dv = judgeValue(t - best.t);
      if (dv === 'bad' && t > best.t) { finishNote(best, 'bad'); return; }
      best.holding = true; G.activeHold = best;
      // 按下即判定头部（Phigros Hold 只看按下与完成）
      var headPos = noteScreenPos(best);
      G.fx.push({ x: headPos.x, y: headPos.y, at: performance.now(), kind: 'hold', res: 'perfect' });
      return;
    }
    // 同时刻（±60ms）的 Tap / Flick 一起判定：双押 / 多押辅助
    var group = [];
    for (var j = 0; j < G.notes.length; j++) {
      var m = G.notes[j];
      if (m.judged || (m.type !== 'tap' && m.type !== 'flick')) continue;
      if (Math.abs(m.t - best.t) <= 0.06 && Math.abs(m.t - t) <= WIN.bad) group.push(m);
    }
    if (!group.length) group = [best];
    for (var k = 0; k < group.length; k++) {
      var gm = group[k];
      var dt = Math.abs(t - gm.t);
      var res = judgeValue(dt);
      if (res) finishNote(gm, res);
    }
  }

  function releaseHold() {
    if (!G || !G.running || G.ended) return;
    var h = G.activeHold; if (!h) return;
    G.activeHold = null; h.holding = false;
    var t = G.audio.currentTime;
    var end = h.t + h.dur;
    if (t >= end - 0.18) finishNote(h, 'perfect');
    else if (t >= end - 0.36) finishNote(h, 'good');
    else finishNote(h, 'bad');
  }

  function startGame() {
    var rd = state.ready;
    if (!rd || !rd.chart || !rd.url) return;
    if (window.innerWidth < 360) { /* 小屏也允许 */ }
    var chart = rd.chart;
    stopLoop();
    if (audio) { try { audio.pause(); audio.src = rd.url; audio.currentTime = 0; audio.volume = 0.86; audio.muted = false; } catch (e) {} }
    G = {
      rd: rd, chart: chart, notes: chart.notes, audio: audio,
      total: chart.notes.length, duration: chart.duration,
      perfect: 0, good: 0, bad: 0, miss: 0, combo: 0, maxCombo: 0,
      running: true, paused: false, ended: false, dragging: false,
      activeHold: null, fx: [], parts: [],
      w: 0, h: 0, dpr: 1, startAt: 0, lastT: 0, hitSeen: 0,
      bg: null, bgImg: null, bgCanvas: null, bgReady: false
    };
    $('#pauseWrap').classList.remove('on');
    $('#resultWrap').classList.remove('on');
    $('#gameOv').classList.add('on');
    $('#gameOv').setAttribute('aria-hidden', 'false');
    $('#btToast').classList.remove('on');
    var tip = $('#hudTip'); tip.classList.remove('hide');
    setTimeout(function () { if (G) tip.classList.add('hide'); }, 5200);
    renderHudMini();
    $('#hudCombo').textContent = '0'; $('#hudScore').textContent = '0000000'; $('#hudAcc').textContent = '100.00%'; $('#hudProg').style.width = '0%';
    resizeStage(true);
    loadBg(rd.song.cover || '', rd.song.name || '');
    var dm = DIFFS[chart.diff] || DIFFS.IN;
    var modeTxt = rd.trial ? '试听谱 · ' + (rd.cap || 60) + 's' : (chart.len === 'full' ? '完整曲目' : chart.len + 's 片段');
    $('#hudDiff').textContent = dm.name + ' Lv.' + chart.level + ' · ' + modeTxt;

    var start = function () {
      if (!G) return;
      G.startAt = performance.now() + 120;
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () { toast('音频播放被拦截，请点一下画面'); });
      G.lastPerf = performance.now();
      raf = requestAnimationFrame(tick);
    };
    start();
  }

  function renderHudMini() {
    var rd = state.ready; if (!rd) return;
    $('#hudSong').textContent = (rd.song && rd.song.name) || '—';
  }

  function stopLoop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function closeGame() {
    stopLoop();
    if (audio) { try { audio.pause(); } catch (e) {} }
    $('#gameOv').classList.remove('on');
    $('#gameOv').setAttribute('aria-hidden', 'true');
    $('#pauseWrap').classList.remove('on');
    $('#resultWrap').classList.remove('on');
    G = null;
  }

  function pauseGame() {
    if (!G || !G.running || G.ended || G.paused) return;
    G.paused = true;
    try { audio.pause(); } catch (e) {}
    $('#pauseWrap').classList.add('on');
  }
  function resumeGame() {
    if (!G || G.ended || !G.paused) return;
    G.paused = false;
    $('#pauseWrap').classList.remove('on');
    G.lastPerf = performance.now();
    var pr = audio.play();
    if (pr && pr.catch) pr.catch(function () { toast('继续播放失败，再点一次'); });
    raf = requestAnimationFrame(tick);
  }

  function resizeStage(force) {
    if (!G) return;
    var c = $('#beatCanvas');
    var w = window.innerWidth, h = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (force || G.w !== w || G.h !== h) {
      G.w = w; G.h = h; G.dpr = dpr;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      G.ctx = c.getContext('2d');
      G.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      G.speed = Math.max(h * 0.92, 560) * SPEED_FACTOR;
      buildBg();
    }
  }

  function loadBg(cover, seed) {
    if (!G) return;
    G.bgSeed = seed || '';
    if (!cover) { buildBg(); return; }
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () { if (G) { G.bgImg = img; buildBg(); } };
    img.onerror = function () { if (G) { G.bgImg = null; buildBg(); } };
    img.src = cover;
  }

  function buildBg() {
    if (!G) return;
    var cw = 480, ch = 270;
    var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    var c = cv.getContext('2d');
    var h = hashStr(G.bgSeed || 'fluid-beat');
    var hue = h % 360, hue2 = (hue + 160 + (h >> 8) % 80) % 360;
    var grd = c.createLinearGradient(0, 0, cw, ch);
    grd.addColorStop(0, 'hsl(' + hue + ',45%,22%)');
    grd.addColorStop(0.55, 'hsl(' + hue2 + ',38%,13%)');
    grd.addColorStop(1, '#070910');
    c.fillStyle = grd; c.fillRect(0, 0, cw, ch);
    if (G.bgImg) {
      try {
        var iw = G.bgImg.naturalWidth || 1, ih = G.bgImg.naturalHeight || 1;
        var scale = Math.max(cw / iw, ch / ih);
        var dw = iw * scale, dh = ih * scale;
        c.save();
        try { c.filter = 'blur(16px) saturate(1.15)'; } catch (e) {}
        c.drawImage(G.bgImg, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        c.restore();
      } catch (e) {}
      // 暗化 + 底部渐变，确保白色判定线清晰
      c.fillStyle = 'rgba(4,6,12,0.62)'; c.fillRect(0, 0, cw, ch);
      var ov = c.createLinearGradient(0, 0, 0, ch);
      ov.addColorStop(0, 'rgba(4,6,12,0.35)'); ov.addColorStop(0.55, 'rgba(4,6,12,0.15)'); ov.addColorStop(1, 'rgba(4,6,12,0.72)');
      c.fillStyle = ov; c.fillRect(0, 0, cw, ch);
    } else {
      // 无封面时的抽象流体背景
      for (var i = 0; i < 7; i++) {
        var gx = (hashStr('g' + i + (G.bgSeed || '')) % cw), gy = (hashStr('y' + i + (G.bgSeed || '')) % ch);
        var rad = 50 + (hashStr('r' + i) % 110);
        var rg = c.createRadialGradient(gx, gy, 0, gx, gy, rad);
        rg.addColorStop(0, 'hsla(' + ((hue + i * 47) % 360) + ',70%,55%,0.22)');
        rg.addColorStop(1, 'hsla(' + ((hue + i * 47) % 360) + ',70%,40%,0)');
        c.fillStyle = rg; c.fillRect(0, 0, cw, ch);
      }
    }
    // 轻纹理点
    c.fillStyle = 'rgba(255,255,255,0.035)';
    for (var p = 0; p < 40; p++) c.fillRect(hashStr('p' + p + (G.bgSeed || '')) % cw, hashStr('q' + p) % ch, 2, 2);
    G.bgCanvas = cv; G.bgReady = true;
  }

  function lineGeom(l) {
    var w = G.w, h = G.h;
    var a = { x: l.x1 * w, y: l.y1 * h }, b = { x: l.x2 * w, y: l.y2 * h };
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    var n = { x: dy / len, y: -dx / len };
    if (n.y > 0) { n.x = -n.x; n.y = -n.y; }
    return { a: a, b: b, dx: dx, dy: dy, len: len, n: n, ang: Math.atan2(dy, dx) };
  }
  function posOn(g, u, off) {
    return { x: g.a.x + g.dx * u + g.n.x * off, y: g.a.y + g.dy * u + g.n.y * off };
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawCapsule(ctx, x, y, ang, w, h, c1, c2, glow) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 14; }
    var grd = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grd.addColorStop(0, c1); grd.addColorStop(0.55, c2); grd.addColorStop(1, c1);
    ctx.fillStyle = grd;
    roundRect(ctx, -w / 2, -h / 2, w, h, h / 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, -w / 2, -h / 2, w, h, h / 2); ctx.stroke();
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    roundRect(ctx, -w / 2 + 6, -h / 2 + 2.4, w - 12, h * 0.26, h * 0.13); ctx.fill();
    ctx.restore();
  }

  function drawNote(ctx, n, t) {
    var l = G.chart.lines[n.line] || G.chart.lines[0];
    var g = lineGeom(l);
    var speed = G.speed;
    var baseW = Math.max(42, Math.min(74, G.w * 0.085));
    var baseH = Math.max(10, baseW * 0.25);

    if (n.type === 'hold') {
      var headOff = (n.t - t) * speed;
      if (n.holding) headOff = Math.max(headOff, 0);
      var tailOff = (n.t + n.dur - t) * speed;
      if (tailOff < -40) return;
      if (headOff > G.h * 1.2) return;
      // 光束身体
      var ph = posOn(g, n.u, headOff), pt = posOn(g, n.u, tailOff);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(80,210,255,0.85)'; ctx.shadowBlur = 16;
      var bodyW = Math.max(8, baseH * 0.78);
      ctx.strokeStyle = 'rgba(150,232,255,0.58)'; ctx.lineWidth = bodyW;
      ctx.beginPath(); ctx.moveTo(ph.x, ph.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.4;
      var nx = g.n.x, ny = g.n.y;
      var hw = bodyW / 2;
      ctx.beginPath();
      ctx.moveTo(ph.x + nx * hw, ph.y + ny * hw); ctx.lineTo(pt.x + nx * hw, pt.y + ny * hw);
      ctx.moveTo(ph.x - nx * hw, ph.y - ny * hw); ctx.lineTo(pt.x - nx * hw, pt.y - ny * hw);
      ctx.stroke();
      ctx.restore();
      drawCapsule(ctx, ph.x, ph.y, g.ang, baseW, baseH, '#57ccff', '#d9f7ff', 'rgba(70,205,255,0.8)');
      return;
    }

    var off = (n.t - t) * speed;
    if (off > G.h * 1.22 || off < -60) return;
    var p = posOn(g, n.u, off);
    if (n.type === 'drag') {
      var s = Math.max(7, baseH * 0.66);
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(g.ang);
      ctx.shadowColor = 'rgba(255,216,74,0.85)'; ctx.shadowBlur = 14;
      ctx.fillStyle = '#ffe259';
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.42); ctx.lineTo(s * 0.42, 0); ctx.lineTo(0, s * 0.42); ctx.lineTo(-s * 0.42, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
      return;
    }
    if (n.type === 'flick') {
      drawCapsule(ctx, p.x, p.y, g.ang, baseW, baseH, '#ff476a', '#ffc2cf', 'rgba(255,71,106,0.85)');
      // 白色上挑箭头（在音符局部坐标的 -y 为接近方向）
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(g.ang);
      ctx.fillStyle = '#fff';
      var aw = baseW * 0.16, ah = baseH * 0.34;
      for (var k = -1; k <= 1; k += 2) {
        ctx.beginPath();
        ctx.moveTo(k * baseW * 0.17, -ah);
        ctx.lineTo(k * baseW * 0.17 - aw, ah * 0.35);
        ctx.lineTo(k * baseW * 0.17 + aw, ah * 0.35);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      return;
    }
    // Tap
    drawCapsule(ctx, p.x, p.y, g.ang, baseW, baseH, '#3fc0ff', '#d9f7ff', 'rgba(63,192,255,0.85)');
  }

  function draw(t, now) {
    if (!G || !G.ctx) return;
    var ctx = G.ctx, w = G.w, h = G.h;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (G.bgCanvas) {
      ctx.drawImage(G.bgCanvas, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#070a12'; ctx.fillRect(0, 0, w, h);
    }
    // 白色判定线
    for (var i = 0; i < G.chart.lines.length; i++) {
      var l = G.chart.lines[i]; var lg = lineGeom(l);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 12;
      var grad = ctx.createLinearGradient(lg.a.x, lg.a.y, lg.b.x, lg.b.y);
      grad.addColorStop(0, 'rgba(255,255,255,0.25)'); grad.addColorStop(0.12, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.88, 'rgba(255,255,255,0.95)'); grad.addColorStop(1, 'rgba(255,255,255,0.25)');
      ctx.strokeStyle = grad; ctx.lineWidth = i === 0 ? 3 : 2.2;
      ctx.beginPath(); ctx.moveTo(lg.a.x, lg.a.y); ctx.lineTo(lg.b.x, lg.b.y); ctx.stroke();
      ctx.restore();
    }
    // Hold 先画（在底层），再画 Tap/Drag/Flick
    for (var a = 0; a < G.notes.length; a++) {
      var n = G.notes[a];
      if (n.judged) continue;
      if (n.t - t > 1.3 && !(n.type === 'hold' && n.holding)) continue;
      if (n.type === 'hold') drawNote(ctx, n, t);
    }
    for (var b = 0; b < G.notes.length; b++) {
      var m = G.notes[b];
      if (m.judged || m.type === 'hold') continue;
      if (m.t - t > 1.3 || m.t - t < -0.12) continue;
      drawNote(ctx, m, t);
    }
    // 命中光环
    for (var f = G.fx.length - 1; f >= 0; f--) {
      var fx = G.fx[f];
      var age = (now - fx.at) / 1000;
      if (age > 0.42) { G.fx.splice(f, 1); continue; }
      var k = age / 0.42;
      var rad = 10 + k * 34;
      var col = fx.res === 'perfect' ? '255,255,255' : '160,235,255';
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.95;
      ctx.strokeStyle = 'rgba(' + col + ',' + (1 - k) + ')';
      ctx.lineWidth = 2.4 * (1 - k) + 0.6;
      ctx.beginPath(); ctx.arc(fx.x, fx.y, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 粒子
    for (var q = G.parts.length - 1; q >= 0; q--) {
      var pt = G.parts[q];
      var pa = (now - pt.at) / 1000;
      if (pa > pt.life / 1000) { G.parts.splice(q, 1); continue; }
      var kk = pa / (pt.life / 1000);
      var px = pt.x + pt.vx * pa, py = pt.y + pt.vy * pa + 120 * pa * pa;
      var pcol = pt.kind === 'flick' ? '255,120,150' : pt.kind === 'drag' ? '255,225,110' : '150,225,255';
      ctx.save();
      ctx.globalAlpha = (1 - kk) * 0.9;
      ctx.fillStyle = 'rgb(' + pcol + ')';
      ctx.beginPath(); ctx.arc(px, py, 2.2 * (1 - kk) + 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function tick() {
    raf = 0;
    if (!G || !G.running || G.paused || G.ended) return;
    var now = performance.now();
    var a = G.audio;
    if (!a) { finishGame(); return; }
    var t = a.currentTime || 0;
    if (a.error) { toast('音频加载失败，已退出'); try { a.pause(); } catch (e) {} exitToReady(); return; }
    // 到时长或试听上限结束
    var stopAt = G.duration;
    if (G.rd.trial && G.rd.cap) stopAt = Math.min(stopAt, G.rd.cap);
    if (t >= stopAt - 0.03) { finishGame(); return; }
    // Hold 完成检测
    if (G.activeHold) {
      var h = G.activeHold;
      if (t >= h.t + h.dur - 0.06) {
        G.activeHold = null; h.holding = false; finishNote(h, 'perfect');
      }
    }
    // Drag 自动判定 + Tap/Flick/Hold 漏键检测
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i];
      if (n.judged) continue;
      if (n.type === 'drag') {
        if (t >= n.t - 0.02) finishNote(n, 'perfect');
      } else if (n.type === 'hold') {
        if (!n.holding && t > n.t + WIN.bad) finishNote(n, 'miss');
      } else if (t > n.t + WIN.bad) {
        finishNote(n, 'miss');
      }
    }
    draw(t, now);
    updateHud(t);
    raf = requestAnimationFrame(tick);
  }

  function updateHud(t) {
    var s = countSummary(G);
    var el;
    el = $('#hudCombo'); var c = G.combo;
    if (el._c !== c) { el._c = c; el.textContent = c; }
    el = $('#hudScore'); var sc = String(s.score); while (sc.length < 7) sc = '0' + sc;
    if (el._s !== sc) { el._s = sc; el.textContent = sc; }
    el = $('#hudAcc'); var ac = s.acc.toFixed(2) + '%';
    if (el._a !== ac) { el._a = ac; el.textContent = ac; }
    var prog = Math.max(0, Math.min(100, t / Math.max(0.1, G.duration) * 100));
    $('#hudProg').style.width = prog.toFixed(1) + '%';
  }

  function finishGame() {
    if (!G || G.ended) return;
    G.ended = true; G.running = false;
    stopLoop();
    try { audio.pause(); } catch (e) {}
    // 未判定音符按 Miss 收尾
    for (var i = 0; i < G.notes.length; i++) {
      var n = G.notes[i];
      if (!n.judged) { n.judged = true; n.result = 'miss'; G.miss++; }
    }
    G.activeHold = null;
    var s = countSummary(G);
    var acc = s.acc;
    var allPerfect = s.good === 0 && s.bad === 0 && s.miss === 0;
    var fullCombo = s.bad === 0 && s.miss === 0;
    var rank = 'C', rcls = '';
    if (allPerfect) { rank = 'φ'; rcls = 'phi'; }
    else if (acc >= 98) { rank = 'V'; rcls = 'v'; }
    else if (acc >= 95) { rank = 'S'; rcls = 's'; }
    else if (acc >= 90) { rank = 'A'; }
    else if (acc >= 80) { rank = 'B'; }
    else if (acc >= 70) { rank = 'C'; }
    else { rank = 'F'; }
    var rd = G.rd, song = rd.song || {}, dm = DIFFS[G.chart.diff] || DIFFS.IN;
    // 记录成绩
    var isBest = false;
    try {
      var key = 'fc.beat.best.' + (song.src || '') + '.' + (song.id || song.name) + '.' + G.chart.diff;
      var old = JSON.parse(localStorage.getItem(key) || 'null');
      if (!old || s.score > old.score) { isBest = true; localStorage.setItem(key, JSON.stringify({ score: s.score, acc: acc, rank: rank, maxCombo: G.maxCombo, at: Date.now() })); }
    } catch (e) {}
    var flags = '';
    if (allPerfect) flags += '<span class="hot">ALL PERFECT</span>';
    else if (fullCombo) flags += '<span class="hot">FULL COMBO</span>';
    if (isBest && G.total > 0) flags += '<span>新纪录</span>';
    if (rd.trial) flags += '<span>试听谱 · ' + (rd.cap || 60) + 's</span>';
    flags += '<span>' + dm.name + ' Lv.' + G.chart.level + '</span>';
    var res = '<div class="bt-res-top"><div class="bt-rank ' + rcls + '">' + rank + '</div><div style="min-width:0"><h3>' + esc(song.name || '未知歌曲') + '</h3><div class="bt-resartist">' + esc(song.artist || '未知歌手') + ' · ' + G.chart.bpm + ' BPM</div><div class="bt-res-flags">' + flags + '</div></div></div>' +
      '<div class="bt-res-score"><b>' + String(s.score).padStart(7, '0') + '</b><span>ACC ' + acc.toFixed(2) + '%</span></div>' +
      '<div class="bt-res-judges"><div class="p"><b>' + s.per + '</b>PERFECT</div><div class="g"><b>' + s.good + '</b>GOOD</div><div class="b"><b>' + s.bad + '</b>BAD</div><div class="m"><b>' + s.miss + '</b>MISS</div></div>' +
      '<div class="bt-res-grid"><div><small>最大连击</small><b>' + G.maxCombo + '</b></div><div><small>总物量</small><b>' + s.total + '</b></div><div><small>定数</small><b>Lv.' + G.chart.level + '</b></div><div><small>曲目时长</small><b>' + fmtDur(G.duration) + '</b></div></div>' +
      '<div class="bt-res-actions"><button type="button" class="bt-btn bt-btn-ink" id="resAgain">再打一次</button><button type="button" class="bt-btn" id="resTune">调整谱面</button><button type="button" class="bt-btn" id="resBack">换一首</button></div>';
    $('#resultCard').innerHTML = res;
    $('#resultWrap').classList.add('on');
    $('#resAgain').addEventListener('click', function () { startGame(); });
    $('#resTune').addEventListener('click', function () { exitToReady(); });
    $('#resBack').addEventListener('click', function () { closeGame(); backToSearch(); });
  }

  function exitToReady() {
    closeGame();
    showView('ready');
    renderReady();
  }

  /* ================= 事件绑定 ================= */
  function bind() {
    renderSrcStat();
    var form = $('#btSearchForm');
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); doSearch(); });
    var filters = $('#btFilters');
    if (filters) filters.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-src]'); if (!b) return;
      state.src = b.getAttribute('data-src');
      renderSearch();
    });
    var quick = $('#btQuick');
    if (quick) quick.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-q]'); if (!b) return;
      doSearch(b.getAttribute('data-q'));
    });
    var heroGo = $('#heroGo');
    if (heroGo) heroGo.addEventListener('click', function () { $('#btInput').focus(); });
    var results = $('#btResults');
    if (results) results.addEventListener('click', function (e) {
      var row = e.target.closest('.bt-row'); if (!row) return;
      var i = Number(row.getAttribute('data-i'));
      var song = state.shown[i];
      if (song) pick(song);
    });
    var rback = $('#readyBack'); if (rback) rback.addEventListener('click', backToSearch);

    // 游玩输入
    var canvas = $('#beatCanvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); if (G && G.paused) return; pressHit(); }, { passive: false });
    }
    window.addEventListener('pointerup', function () { if (G) releaseHold(); });
    window.addEventListener('pointercancel', function () { if (G) releaseHold(); });
    window.addEventListener('keydown', function (e) {
      if (!G || !G.running) return;
      if (e.code === 'Escape') { if (G.paused) resumeGame(); else pauseGame(); return; }
      if (G.paused || G.ended) return;
      var keys = { Space: 1, Enter: 1, KeyJ: 1, KeyK: 1, KeyD: 1, KeyF: 1, KeyA: 1, KeyS: 1, KeyL: 1 };
      if (!keys[e.code]) return;
      e.preventDefault();
      if (e.repeat) return;
      pressHit();
    });
    window.addEventListener('keyup', function (e) {
      if (!G) return;
      var keys = { Space: 1, Enter: 1, KeyJ: 1, KeyK: 1, KeyD: 1, KeyF: 1, KeyA: 1, KeyS: 1, KeyL: 1 };
      if (keys[e.code]) releaseHold();
    });
    window.addEventListener('resize', function () { if (G) resizeStage(false); });
    document.addEventListener('visibilitychange', function () { if (document.hidden && G && G.running && !G.paused && !G.ended) pauseGame(); });

    var bp = $('#btnPause'); if (bp) bp.addEventListener('click', function (e) { e.stopPropagation(); pauseGame(); });
    if (audio) audio.addEventListener('ended', function () { if (G && G.running && !G.ended) finishGame(); });
    var br = $('#btnResume'); if (br) br.addEventListener('click', resumeGame);
    var brt = $('#btnRestart'); if (brt) brt.addEventListener('click', function () { if (G) { var rd = G.rd; $('#pauseWrap').classList.remove('on'); G = null; state.ready = rd; startGame(); } });
    var bq = $('#btnQuit'); if (bq) bq.addEventListener('click', exitToReady);

    // 全屏按钮？游玩时尝试横屏锁定失败可忽略
  }

  function init() {
    bind();
    renderSearch();
    if (!App) {
      state.searched = true; state.errs.all = 'App 未加载';
      renderSearch();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // 调试 / 自动化测试接口（不影响正常使用）
  window.FBeat = {
    state: state,
    search: doSearch,
    pick: pick,
    startGame: startGame,
    press: pressHit,
    release: releaseHold,
    pause: pauseGame,
    resume: resumeGame,
    finish: finishGame,
    exit: exitToReady,
    buildChart: buildChart,
    analyzeBuffer: analyzeBuffer,
    analyze: analyze,
    game: function () { return G; },
    _fallback: fallbackAnalysis
  };
})();