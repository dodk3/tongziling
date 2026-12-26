/* Fluid Cloud · Fluid Studio 音乐短片工坊 V1
   3 模板（流体歌词 / 唱片旋转 / 像素回忆）· 9:16 / 16:9 / 1:1 · 15 / 30 秒
   纯前端 Canvas 实时渲染 + MediaRecorder 导出 WebM；不改后端与播放引擎。 */
(function () {
  'use strict';
  if (!window.App || window.FCStudio) return;
  var App = window.App;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var DEMO = { id: 'demo-sunset', src: 'demo', name: '晚霞慢拍', artist: 'Fluid Cloud', dur: 163, cover: '', demoLines: ['晚霞把天边调暖了', '晚风替我说了晚安', '把今天装进口袋', '等下一次潮汐'] };
  var TPLS = [
    { id: 'fluid', name: '流体歌词', sub: '清透渐变 · 大字歌词' },
    { id: 'vinyl', name: '唱片旋转', sub: '封面唱片 · 霓虹律动' },
    { id: 'pixel', name: '像素回忆', sub: '低像素 · 复古颗粒' }
  ];
  var PALS = {
    fluid: [
      { name: '晚霞橙', c: ['#152f6e', '#2f6af0', '#ff8a4c'], accent: '#ffd9a0' },
      { name: '夜航紫', c: ['#241a5c', '#6d5cff', '#ff7eb3'], accent: '#ffe2b8' },
      { name: '极光青', c: ['#082f3d', '#129aa0', '#ffd166'], accent: '#d8fff8' }
    ],
    vinyl: [
      { name: '午夜紫', c: ['#171225', '#3b2b63', '#b06a3c'], accent: '#ffd39a' },
      { name: '玫瑰金', c: ['#26141a', '#7a2d4d', '#d68a4f'], accent: '#ffd0a6' },
      { name: '海蓝霓虹', c: ['#101b2c', '#2e4a7a', '#2ea69c'], accent: '#8ff5e6' }
    ],
    pixel: [
      { name: '复古青', c: ['#12343b', '#2f8f8a', '#ff9e7a'], accent: '#ffe8d6' },
      { name: '暮色紫', c: ['#2b2148', '#7d5ba6', '#ffc857'], accent: '#fff0c2' },
      { name: '夜航蓝', c: ['#1b2a4a', '#3e6fb0', '#f7a072'], accent: '#d8f3ff' }
    ]
  };
  var state = {
    open: false, view: 'setup', pickerOpen: false,
    song: null, ratio: '9:16', tpl: 'fluid', dur: 30, palette: 0, bpm: 120,
    lines: [], timedLines: [], lyricEdited: false, lyricLoading: false, lyricFor: '', _alignBase: 0,
    paused: false, previewStart: 0, previewT: 0,
    coverImg: null, coverKey: '', coverPromise: null,
    exporting: false, cancelExport: false, expStart: 0, withAudio: false,
    result: null, caption: '', posterNote: ''
  };
  var rec = null, expStream = null, expCanvas = null, rafOn = false;
  var expAudioCtx = null, expAudioSrc = null, expAudioBase = 0, expPausedMain = false;
  function stopExportAudio() {
    if (expAudioSrc) { try { expAudioSrc.stop(); } catch (e) {} expAudioSrc = null; }
    if (expAudioCtx) { try { expAudioCtx.close(); } catch (e) {} expAudioCtx = null; }
    if (expPausedMain) {
      expPausedMain = false;
      try {
        if (App.audio && sameAsCurrent(state.song)) {
          var el = (performance.now() - (state.expStart || performance.now())) / 1000;
          App.audio.currentTime = Math.max(0, (expAudioBase || 0) + Math.max(0, Math.min(state._expDur || 0, el)));
          var p = App.audio.play(); if (p && p.catch) p.catch(function () {});
        }
      } catch (e) {}
    }
  }
  var toastTimer = 0, lowCv = null;
  var coverCache = {};

  function esc(x) { return App.esc ? App.esc(x) : String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtSize(n) { n = Number(n) || 0; if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(0) + ' KB'; return (n / 1048576).toFixed(1) + ' MB'; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function durText(d) { return pad(Math.floor(d / 60)) + ':' + pad(Math.floor(d % 60)); }
  function toast(t) {
    var el = $('#stToast'); if (!el) return;
    el.textContent = t; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function hexA(hex, a) {
    hex = String(hex || '#fff').replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    var n = parseInt(hex, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function pal() { return PALS[state.tpl][state.palette % PALS[state.tpl].length]; }

  /* ---------------- 歌曲与歌词 ---------------- */
  function songPool() {
    var out = [], seen = {};
    var add = function (s) {
      if (!s || !s.name) return;
      var k = (s.src || '') + ':' + s.id;
      if (seen[k]) return; seen[k] = 1; out.push(s);
    };
    try { add(App.current()); } catch (e) {}
    (App.S.recent || []).forEach(add);
    try { ((window.FCTide && FCTide.state && FCTide.state.list) || []).forEach(add); } catch (e) {}
    try { ((window.LiutiUI && LiutiUI.favs && LiutiUI.favs()) || []).forEach(add); } catch (e) {}
    if (!out.length) out.push(DEMO);
    return out.slice(0, 12);
  }
  function cleanLyricText(s) {
    s = String(s || '').trim();
    if (!s || s === '...' || s === '…') return '';
    if (/^(作词|作曲|编曲|制作人|制作|编配|词|曲|混音|母带|录音|监制|吉他|贝斯|鼓|键盘|合声|和声|艺人统筹|项目统筹|发行|出品|企划|营销|统筹|OP|SP|ISRC|Lyricist|Composer|Arranger|Producer|Mixing|Mastering)\s*[:：]/i.test(s)) return '';
    if (/^(纯音乐|此歌曲为没有填词的纯音乐)/.test(s)) return '';
    // 歌词文件头部的「歌名 - 歌手 (专辑)」标题行不算歌词
    if (state.song && state.song.name) {
      var nm = String(state.song.name).replace(/\s*\(.*?\)\s*/g, '').trim();
      if (nm && s.indexOf(nm) === 0 && /\s[-—–]\s/.test(s) && s.length < nm.length + 32) return '';
    }
    return s;
  }
  function cleanLines(arr) {
    return (arr || []).map(function (x) { return cleanLyricText(typeof x === 'string' ? x : x.s); }).filter(Boolean);
  }
  function normTimed(arr) {
    var out = [];
    (arr || []).forEach(function (x) {
      if (!x) return;
      var text = cleanLyricText(x.s);
      var t = Number(x.t);
      if (!text || !isFinite(t) || t < 0) return;
      out.push({ t: t, s: text });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }
  function songKey(s) { s = s || {}; return String(s.src || '') + ':' + String(s.id || s.name || ''); }
  function sameAsCurrent(s) {
    try { var c = App.current(); return !!(s && c && String(c.id) === String(s.id) && String(c.src || '') === String(s.src || '')); } catch (e) { return false; }
  }
  function defaultLines(song) {
    if (song && song.demoLines && song.demoLines.length) return song.demoLines.slice(0, 10);
    if (song) return [(song.name || '音乐短片') + (song.artist ? ' · ' + song.artist : '')];
    return ['音乐短片'];
  }
  function applyTimed(timed, song, keepEdited) {
    timed = normTimed(timed);
    state.timedLines = timed;
    if (timed.length) {
      state.lines = timed.map(function (x) { return x.s; }).slice(0, 12);
      if (!keepEdited) state.lyricEdited = false;
    } else if (!keepEdited) {
      state.lines = defaultLines(song || state.song);
      state.lyricEdited = false;
    }
  }
  function refreshLyricView() {
    if (!state.open) return;
    if (state.view === 'setup') { render(); return; }
    if (state.view === 'edit' && !state.lyricEdited) {
      var ta = $('#stLyricText');
      if (ta) ta.value = state.lines.join('\n');
      var hint = $('#stLyricHint'); if (hint) hint.textContent = lyricHintText();
      var cv = $('#stCanvas');
      if (cv) {
        var d = dims(state.ratio, false);
        drawAt(cv.getContext('2d'), d[0], d[1], state.previewT || 0, previewMedia(state.previewT || 0));
      }
    }
  }
  function lyricHintText() {
    if (state.lyricLoading) return '正在为《' + (state.song.name || '这首歌') + '》匹配原曲歌词与时间轴…';
    if (state.timedLines && state.timedLines.length) return '已按《' + (state.song.name || '这首歌') + '》原曲时间轴同步 · 切换播放歌曲会自动替换';
    return '未获取到同步歌词：当前只显示歌曲信息，可手动输入文案；不会用不相关的占位句冒充原曲。';
  }
  function loadLyricsFor(song, tok) {
    song = song || {};
    state.lyricLoading = true;
    state.timedLines = [];
    state.lines = defaultLines(song);
    state.lyricEdited = false;
    state.lyricFor = songKey(song);
    var curLines = (sameAsCurrent(song) && App.lyric && App.lyric()) ? App.lyric() : [];
    var p;
    if (curLines && curLines.length) p = Promise.resolve(curLines);
    else if (song.demoLines && song.demoLines.length) p = Promise.resolve([]);
    else if (App.fetchLyric) p = App.fetchLyric(song);
    else p = Promise.resolve([]);
    return Promise.resolve(p).then(function (arr) {
      if (!state.song || songKey(state.song) !== state.lyricFor || tok !== state._lyricTok) return;
      state.lyricLoading = false;
      if (state.lyricEdited) return; // 用户已经手动改过，不覆盖
      if (song.demoLines && song.demoLines.length && !(arr && arr.length)) {
        state.timedLines = [];
        state.lines = song.demoLines.slice(0, 10);
      } else {
        applyTimed(arr || [], song, false);
      }
      refreshLyricView();
    }).catch(function () {
      if (tok !== state._lyricTok) return;
      state.lyricLoading = false;
      if (!state.lyricEdited) { state.timedLines = []; state.lines = defaultLines(song); }
      refreshLyricView();
    });
  }
  function chooseSong(s) {
    state.song = s || DEMO;
    state.lyricEdited = false;
    state.pickerOpen = false;
    state.palette = 0;
    state.previewT = 0; state.previewStart = performance.now();
    // 短片要配这首歌：用户主动换歌时把播放器切过去，保证导出时画面、歌词与听到的音频一致
    var switched = false;
    if (state.open && state.song.src !== 'demo' && !sameAsCurrent(state.song) && App.playList) {
      try { App.playList([state.song], 0); switched = true; } catch (e) {}
    }
    state._alignBase = (!switched && sameAsCurrent(state.song) && App.audio) ? (App.audio.currentTime || 0) : 0;
    state._lyricTok = (state._lyricTok || 0) + 1;
    loadLyricsFor(state.song, state._lyricTok);
    loadCover(state.song);
  }
  function ensureSong() {
    if (state.song) return;
    chooseSong(songPool()[0] || DEMO);
  }

  /* ---------------- 封面预载（CORS 安全） ---------------- */
  function loadCover(song) {
    var key = String(song.cover || '');
    if (key && coverCache[key]) {
      state.coverImg = coverCache[key].img; state.coverKey = key;
      return Promise.resolve(state.coverImg);
    }
    state.coverImg = null; state.coverKey = '';
    if (!key) return Promise.resolve(null);
    if (coverCache[key] && coverCache[key].promise) return coverCache[key].promise.then(function () { if (state.coverKey === key || true) { state.coverImg = coverCache[key].img; state.coverKey = key; } return state.coverImg; });
    var p = new Promise(function (res) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var done = function (ok) {
        coverCache[key] = { img: ok ? img : null, promise: null };
        if (state.song && String(state.song.cover || '') === key) {
          state.coverImg = ok ? img : null; state.coverKey = key;
        }
        res(ok ? img : null);
      };
      img.onload = function () { done(true); };
      img.onerror = function () { done(false); };
      img.src = key;
    });
    coverCache[key] = { img: null, promise: p };
    return p;
  }

  /* ---------------- 绘图基础 ---------------- */
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function font(px, w) { return (w || 800) + ' ' + px + 'px -apple-system,"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif'; }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function ease(p) { p = Math.max(0, Math.min(1, p)); return 1 - Math.pow(1 - p, 3); }
  function beatPulse(t, bpm) { var b = 60 / bpm; var f = (t % b) / b; return Math.max(0, 1 - f * 4.2); }
  function wrapLines(ctx, text, maxW, maxLines) {
    var out = [], paras = String(text || '').split('\n');
    for (var p = 0; p < paras.length; p++) {
      var s = paras[p].trim(); if (!s) continue;
      var cur = '';
      for (var i = 0; i < s.length; i++) {
        var ch = s[i], test = cur + ch;
        if (ctx.measureText(test).width > maxW && cur) { out.push(cur); cur = ch; }
        else cur = test;
        if (maxLines && out.length >= maxLines) break;
      }
      if (cur && (!maxLines || out.length < maxLines)) out.push(cur);
      if (maxLines && out.length >= maxLines) break;
    }
    return out.length ? out : [String(text || '')];
  }
  function fitSingle(ctx, text, maxW, base, weight) {
    var size = base;
    ctx.font = font(size, weight);
    while (size > base * 0.45 && ctx.measureText(text).width > maxW) { size -= Math.max(1, base * 0.035); ctx.font = font(size, weight); }
    return size;
  }
  function blob(ctx, x, y, r, color, alpha) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hexA(color, alpha)); g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  var curMediaT = null;
  function phrase(t, dur, lines, bpm) {
    // 有时间轴歌词且用户没有手改时：严格按原曲时间戳与当前音乐位置出词
    if (!state.lyricEdited && state.timedLines && state.timedLines.length && curMediaT != null) {
      var arr = state.timedLines, mt = curMediaT;
      if (mt + 0.08 < arr[0].t) return { idx: 0, local: 0, pd: 4, line: '', a: 0, b: 1, timed: true };
      var idx = 0;
      for (var i = 0; i < arr.length; i++) { if (arr[i].t <= mt + 0.08) idx = i; else break; }
      var cur = arr[idx], nxt = arr[idx + 1];
      var local = Math.max(0, mt - cur.t);
      var pd = nxt ? Math.max(1.2, nxt.t - cur.t) : Math.max(2.6, Math.min(6, Math.max(2.6, dur - cur.t)));
      var a = Math.min(1, 0.25 + local / 0.24);
      var b = nxt ? Math.min(1, Math.max(0, (pd - local) / 0.26)) : 1;
      return { idx: idx, local: local, pd: pd, line: cur.s || '', a: Math.max(0, Math.min(1, a)), b: Math.max(0, Math.min(1, b)), timed: true };
    }
    var n = Math.max(1, lines.length);
    var beat = 60 / bpm;
    var beats = Math.max(2, Math.round((dur / n) / beat));
    var pd2 = beats * beat;
    if (pd2 * n > dur + 0.05) pd2 = dur / n;
    var idx2 = Math.min(n - 1, Math.max(0, Math.floor(t / pd2)));
    var local2 = t - idx2 * pd2;
    return { idx: idx2, local: local2, pd: pd2, line: lines[idx2] || '', a: Math.min(1, local2 / 0.26), b: Math.min(1, (pd2 - local2) / 0.2) };
  }
  function drawWave(ctx, W, H, t, bpm, accent, yBase, maxH, count) {
    var bp = beatPulse(t, bpm), beat = 60 / bpm, g = ctx.createLinearGradient(0, yBase - maxH, 0, yBase);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, hexA(accent, .75));
    ctx.fillStyle = g;
    var total = W * .8, x0 = W * .1, gap = total / count * .36, bw = total / count - gap;
    for (var i = 0; i < count; i++) {
      var c = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
      var env = 1 - c * .62;
      var s1 = .5 + .5 * Math.sin(i * .62 + t * (3.2 + bpm / 90) + Math.sin(i * .27 + t * .7) * 1.3);
      var s2 = .5 + .5 * Math.sin(i * 1.7 - t * 2.1);
      var v = .22 + s1 * .48 + s2 * .2;
      var h = Math.max(maxH * .08, v * env * (.55 + .45 * bp) * maxH);
      rr(ctx, x0 + i * (bw + gap), yBase - h, bw, h, Math.min(bw / 2, maxH * .05)); ctx.fill();
    }
  }

  /* ---------------- 模板 A · 流体歌词 ---------------- */
  function drawFluid(ctx, W, H, t) {
    var p = pal(), S = Math.min(W, H), song = state.song, bp = beatPulse(t, state.bpm);
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, p.c[0]); g.addColorStop(.56, p.c[1]); g.addColorStop(1, p.c[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    blob(ctx, W * .2 + Math.sin(t * .45) * W * .1, H * .2 + Math.cos(t * .32) * H * .04, S * .62, p.accent, .22 + bp * .08);
    blob(ctx, W * .86 + Math.sin(t * .3 + 1) * W * .06, H * .7 + Math.cos(t * .35) * H * .05, S * .5, '#ffffff', .12);
    blob(ctx, W * .36 + Math.cos(t * .28) * W * .1, H * .9, S * .55, p.c[2], .35);
    // 流光曲线
    ctx.lineWidth = Math.max(1.2, S * .0022);
    for (var k = 0; k < 4; k++) {
      ctx.strokeStyle = hexA('#ffffff', .14 - k * .025);
      ctx.beginPath();
      for (var x = -20; x <= W + 20; x += W / 40) {
        var y = H * (.58 + k * .035) + Math.sin(x / W * 5.2 + t * .75 + k * 1.3) * H * .022 + Math.cos(x / W * 2.4 - t * .5 + k) * H * .014;
        if (x <= -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 顶部标识
    ctx.globalAlpha = .82; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.font = font(S * .024, 800); ctx.textAlign = 'left';
    ctx.fillText('FLUID STUDIO', S * .08, S * .075);
    ctx.textAlign = 'right';
    ctx.fillText((state.ratio === '16:9' ? '16:9 横屏' : state.ratio === '1:1' ? '1:1 方形' : '9:16 竖屏') + ' · ' + state.dur + 's', W - S * .08, S * .075);
    ctx.globalAlpha = 1;

    // 标题
    var wide = W > H * 1.15;
    var titleBase = S * .105, titleMaxW = wide ? W * .62 : W * .84;
    ctx.textAlign = wide ? 'left' : 'center'; ctx.textBaseline = 'top';
    var tx = wide ? W * .08 : W * .5;
    var ty = H * (wide ? .2 : .2);
    ctx.font = font(titleBase, 850);
    var titleLines = wrapLines(ctx, song.name || '音乐短片', titleMaxW, 2);
    if (titleLines.length === 1) titleBase = fitSingle(ctx, titleLines[0], titleMaxW, titleBase, 850);
    var lineH = titleBase * 1.16;
    ctx.shadowColor = 'rgba(8,16,40,.28)'; ctx.shadowBlur = S * .02; ctx.shadowOffsetY = S * .005;
    titleLines.forEach(function (ln, i) {
      var a = ease(Math.min(1, (t + .15) / .5));
      ctx.globalAlpha = a;
      ctx.fillText(ln, tx, ty + i * lineH + (1 - a) * S * .03);
    });
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    var afterTitle = ty + titleLines.length * lineH + S * .022;
    ctx.globalAlpha = .82; ctx.font = font(S * .036, 700); ctx.textAlign = wide ? 'left' : 'center';
    ctx.fillText((song.artist || 'Fluid Cloud') + ' · ' + durText(song.dur || 0), tx, afterTitle);
    ctx.globalAlpha = 1;

    // 歌词
    var lines = state.lines.length ? state.lines : [song.name];
    var pi = phrase(t, state.dur, lines, state.bpm);
    var alpha = Math.min(pi.a, pi.b);
    var lyY = wide ? H * .52 : H * .6;
    // 拍点光晕
    var glowR = S * (.22 + bp * .035);
    blob(ctx, W * .5, lyY + S * .05, glowR, p.accent, .14 + bp * .1);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var lySize = S * .074;
    ctx.font = font(lySize, 850);
    var lyLines = wrapLines(ctx, pi.line, W * .84, 2);
    if (lyLines.length === 1) lySize = fitSingle(ctx, lyLines[0], W * .84, lySize, 850);
    var lyLH = lySize * 1.32;
    var slide = (1 - ease(pi.a)) * S * .035;
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(4,10,28,.35)'; ctx.shadowBlur = S * .025; ctx.shadowOffsetY = S * .006;
    lyLines.forEach(function (ln, i) {
      var yy = lyY + (i - (lyLines.length - 1) / 2) * lyLH + slide;
      if (i === 0) ctx.fillStyle = p.accent; else ctx.fillStyle = '#fff';
      ctx.fillText(ln, W * .5, yy);
    });
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.globalAlpha = 1;
    // 引号装饰
    ctx.globalAlpha = alpha * .5; ctx.fillStyle = '#fff'; ctx.font = font(S * .1, 900); ctx.textAlign = 'center';
    ctx.fillText('“', W * .5 - Math.min(W * .38, lySize * Math.max.apply(null, lyLines.map(function (l) { return l.length; })) * .33), lyY - lySize * 1.15);
    ctx.globalAlpha = 1;

    // 音频波形
    var waveY = wide ? H * .87 : H * .835;
    drawWave(ctx, W, H, t, state.bpm, p.accent, waveY, S * .12, W > H ? 52 : 34);

    // 底部信息 & 细进度条
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(W * .1, H * .925, W * .8, Math.max(1.5, S * .003));
    ctx.fillStyle = p.accent; ctx.fillRect(W * .1, H * .925, W * .8 * (t / state.dur), Math.max(1.5, S * .003));
    ctx.globalAlpha = .75; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = font(S * .025, 700);
    ctx.fillText('FLUID CLOUD', W * .1, H * .952);
    ctx.textAlign = 'right'; ctx.fillText('把这一刻，做成短片', wide ? W * .68 : W * .68, H * .952);
    ctx.globalAlpha = 1;
  }

  /* ---------------- 模板 B · 唱片旋转 ---------------- */
  function drawVinyl(ctx, W, H, t) {
    var p = pal(), S = Math.min(W, H), song = state.song, bp = beatPulse(t, state.bpm), wide = W > H * 1.15;
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, p.c[0]); g.addColorStop(.58, p.c[1]); g.addColorStop(1, p.c[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    blob(ctx, W * .5, H * .42, S * .7, p.accent, .12 + bp * .06);
    // 暗角
    var vg = ctx.createRadialGradient(W * .5, H * .45, S * .2, W * .5, H * .45, S * .85);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.4)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    var cx = wide ? W * .27 : W * .5;
    var cy = wide ? H * .5 : H * .365;
    var R = wide ? H * .33 : Math.min(W * .34, H * .245);
    var beat = 60 / state.bpm;

    // 环形律动条
    var N = 58;
    for (var i = 0; i < N; i++) {
      var a = (i / N) * Math.PI * 2 - Math.PI / 2;
      var v = .25 + .55 * Math.abs(Math.sin(i * .8 + t * (2.6 + state.bpm / 100) + Math.sin(i * .3 + t) * 1.4));
      v *= (.55 + .45 * bp);
      var r0 = R * 1.08, r1 = R * (1.1 + v * .13);
      ctx.strokeStyle = hexA(i % 5 === 0 ? p.accent : '#ffffff', .28 + v * .5);
      ctx.lineWidth = Math.max(1.6, R * .016);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
    }
    // 唱片光晕
    blob(ctx, cx, cy, R * 1.45, p.accent, .18 + bp * .08);
    // 唱片主体
    var rot = t * (Math.PI * 2) * (state.bpm / 60) * .5;
    ctx.save(); ctx.translate(cx, cy);
    var dg = ctx.createRadialGradient(-R * .25, -R * .3, R * .05, 0, 0, R);
    dg.addColorStop(0, '#383043'); dg.addColorStop(.55, '#15121d'); dg.addColorStop(1, '#09070e');
    ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
    // 纹理沟槽
    ctx.strokeStyle = 'rgba(255,255,255,.065)';
    for (var r = R * .56; r < R * .98; r += R * .026) {
      ctx.lineWidth = Math.max(.7, R * .004);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    }
    // 高光弧
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = R * .02; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, R * .82, -2.4, -1.5); ctx.stroke();
    ctx.strokeStyle = hexA(p.accent, .28); ctx.beginPath(); ctx.arc(0, 0, R * .82, .65, 1.3); ctx.stroke();
    // 封面 / 标签
    ctx.save(); ctx.rotate(rot);
    var lr = R * .43;
    if (state.coverImg) {
      ctx.save(); ctx.beginPath(); ctx.arc(0, 0, lr, 0, 7); ctx.clip();
      var im = state.coverImg, side = Math.min(im.width, im.height);
      ctx.drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, -lr, -lr, lr * 2, lr * 2);
      ctx.restore();
    } else {
      var lg = ctx.createLinearGradient(-lr, -lr, lr, lr);
      lg.addColorStop(0, p.c[2]); lg.addColorStop(1, p.c[1]);
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(0, 0, lr, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = font(lr * .62, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((song.name || '♪').slice(0, 1), 0, lr * .04);
    }
    ctx.restore();
    // 中心孔
    ctx.fillStyle = 'rgba(8,7,14,.9)'; ctx.beginPath(); ctx.arc(0, 0, R * .045, 0, 7); ctx.fill();
    ctx.strokeStyle = p.accent; ctx.lineWidth = Math.max(1.2, R * .012); ctx.stroke();
    // 外圈描边
    ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = Math.max(1.2, R * .008); ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke();
    ctx.restore();

    // 文字区
    var lines = state.lines.length ? state.lines : [song.name];
    var pi = phrase(t, state.dur, lines, state.bpm);
    var alpha = Math.min(pi.a, pi.b);
    var tx = wide ? W * .54 : W * .5;
    var align = wide ? 'left' : 'center';
    var titleSize = S * .085;
    ctx.textAlign = align; ctx.textBaseline = 'top';
    var titleY = wide ? H * .27 : H * .655;
    ctx.font = font(titleSize, 850);
    var tlines = wrapLines(ctx, song.name || '音乐短片', wide ? W * .4 : W * .84, 2);
    if (tlines.length === 1) titleSize = fitSingle(ctx, tlines[0], wide ? W * .4 : W * .84, titleSize, 850);
    ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = S * .02;
    tlines.forEach(function (ln, i) { ctx.fillText(ln, tx, titleY + i * titleSize * 1.18); });
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    var metaY = titleY + tlines.length * titleSize * 1.18 + S * .014;
    ctx.font = font(S * .034, 700); ctx.fillStyle = hexA('#ffffff', .72);
    ctx.fillText((song.artist || 'Fluid Cloud') + ' · ' + durText(song.dur || 0), tx, metaY);

    var lyY = wide ? H * .61 : H * .795;
    ctx.globalAlpha = alpha * .95; ctx.fillStyle = p.accent; ctx.font = font(S * .05, 800);
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = S * .02;
    var lyr = wrapLines(ctx, pi.line, wide ? W * .4 : W * .84, 2);
    lyr.forEach(function (ln, i) { ctx.fillText(ln, tx, lyY + i * S * .068 + (1 - ease(pi.a)) * S * .02); });
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.globalAlpha = 1;

    // 顶部与底部
    ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = font(S * .024, 800); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText('FLUID STUDIO · NOW PLAYING', S * .07, S * .065);
    ctx.textAlign = 'right'; ctx.fillText(state.dur + 's · ' + state.ratio, W - S * .07, S * .065);
    ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(W * .08, H * .925, W * .84, Math.max(1.5, S * .003));
    ctx.fillStyle = p.accent; ctx.fillRect(W * .08, H * .925, W * .84 * (t / state.dur), Math.max(1.5, S * .003));
  }

  /* ---------------- 模板 C · 像素回忆 ---------------- */
  var HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
  function drawPixel(ctx, W, H, t) {
    var p = pal(), song = state.song, bp = beatPulse(t, state.bpm), wide = W > H * 1.15;
    if (!lowCv) lowCv = document.createElement('canvas');
    var lw = Math.round(W / 4), lh = Math.round(H / 4);
    if (lowCv.width !== lw || lowCv.height !== lh) { lowCv.width = lw; lowCv.height = lh; }
    var c = lowCv.getContext('2d');
    c.imageSmoothingEnabled = false;
    var ls = Math.min(lw, lh);
    var g = c.createLinearGradient(0, 0, lw, lh);
    g.addColorStop(0, p.c[0]); g.addColorStop(.58, p.c[1]); g.addColorStop(1, p.c[2]);
    c.fillStyle = g; c.fillRect(0, 0, lw, lh);
    // 像素网格
    var cell = Math.max(8, Math.round(ls * .075));
    for (var gy = 0; gy < lh / cell; gy++) for (var gx = 0; gx < lw / cell; gx++) {
      var hv = hash(gx * 13.7 + gy * 7.3), tw = .5 + .5 * Math.sin(t * 1.6 + hv * 9);
      if (hv > .78 && tw > .55) { c.fillStyle = hexA(p.accent, .11 + tw * .1); c.fillRect(gx * cell + 2, gy * cell + 2, cell - 4, cell - 4); }
    }
    // 像素太阳 / 月亮
    var sunX = wide ? lw * .76 : lw * .5, sunY = wide ? lh * .42 : lh * .2, sunR = ls * .17;
    c.fillStyle = hexA(p.accent, .92);
    c.beginPath(); c.arc(sunX, sunY, sunR, 0, Math.PI * 2); c.fill();
    c.fillStyle = hexA(p.c[0], .22);
    for (var b = 0; b < 3; b++) c.fillRect(sunX - sunR * .72, sunY - sunR * .3 + b * (sunR * .34), sunR * (1.25 - b * .24), Math.max(1, sunR * .12));
    // 像素波浪 / 山
    var waveBase = lh * .78;
    c.fillStyle = hexA(p.c[0], .45);
    for (var x = 0; x < lw; x += cell) {
      var h = 2 + Math.round((Math.sin(x * .09 + t * 1.5) * .5 + .5) * 4) + Math.round((1 - Math.abs(x / lw - .5) * 2) * 3);
      for (var k = 0; k < h; k++) {
        if (hash(x * .11 + k * 3.1 + Math.floor(t * 2)) > .35) c.fillRect(x, lh - (k + 1) * cell * .6, cell - 1, cell * .6 - 1);
      }
    }
    // 像素心（随拍点跳）
    var px = Math.max(2, Math.round(ls * .024));
    var hx = wide ? lw * .78 : lw * .8, hy = wide ? lh * .78 : lh * .71;
    var jump = Math.round(bp * 2) * px;
    c.fillStyle = bp > .3 ? '#fff' : p.accent;
    for (var r = 0; r < HEART.length; r++) for (var col = 0; col < HEART[r].length; col++) {
      if (HEART[r][col] === '1') c.fillRect(hx + col * px, hy + r * px - jump, px, px);
    }
    // 像素星
    for (var st = 0; st < 6; st++) {
      var sx = Math.round(hash(st * 3.7) * (lw - 8) / px) * px, sy2 = Math.round(hash(st * 5.1 + 2) * (lh * .34) / px) * px;
      if (Math.sin(t * 2.2 + st * 1.7) > -.2) { c.fillStyle = hexA('#fff', .8); c.fillRect(sx, sy2, px, px); c.fillRect(sx - px, sy2, px * 3, px); c.fillRect(sx, sy2 - px, px, px * 3); }
    }
    // 顶部文字
    c.fillStyle = hexA('#fff', .82); c.textBaseline = 'middle'; c.textAlign = 'left';
    c.font = font(Math.max(6, Math.round(ls * .027)), 800);
    c.fillText('FLUID STUDIO · PIXEL MEMORY', Math.round(lw * .07), Math.round(lh * .055));
    c.textAlign = 'right'; c.fillText(state.dur + 's', lw - Math.round(lw * .07), Math.round(lh * .055));
    // 标题
    var titleSize = Math.round(ls * .105);
    c.textBaseline = 'top'; c.textAlign = wide ? 'left' : 'center';
    var tx = wide ? lw * .07 : lw * .5, ty = wide ? lh * .22 : lh * .34;
    c.font = font(titleSize, 900); c.fillStyle = '#fff';
    var tl = wrapLines(c, song.name || '音乐短片', wide ? lw * .48 : lw * .84, 2);
    c.shadowColor = hexA(p.c[0], .9); c.shadowOffsetX = Math.max(1, Math.round(px * .5)); c.shadowOffsetY = Math.max(1, Math.round(px * .5)); c.shadowBlur = 0;
    tl.forEach(function (ln, i) { c.fillText(ln, tx, ty + i * titleSize * 1.16); });
    c.shadowColor = 'transparent'; c.shadowOffsetX = 0; c.shadowOffsetY = 0;
    var by = ty + tl.length * titleSize * 1.16 + Math.round(ls * .025);
    c.font = font(Math.round(ls * .036), 800); c.fillStyle = hexA('#fff', .85); c.fillText(song.artist || 'Fluid Cloud', tx, by);

    // 歌词（深色像素底）
    var lines = state.lines.length ? state.lines : [song.name];
    var pi = phrase(t, state.dur, lines, state.bpm);
    var alpha = Math.min(pi.a, pi.b);
    var lsize = Math.max(9, Math.round(ls * .054));
    c.font = font(lsize, 900); c.textAlign = wide ? 'left' : 'center'; c.textBaseline = 'middle';
    var ll = wrapLines(c, pi.line, wide ? lw * .55 : lw * .82, 2);
    var lyY = wide ? lh * .64 : lh * .585;
    var maxw = 0; ll.forEach(function (l) { maxw = Math.max(maxw, c.measureText(l).width); });
    c.globalAlpha = alpha;
    var pad = Math.max(3, Math.round(ls * .02));
    var boxW = maxw + pad * 2, boxH = ll.length * lsize * 1.35 + pad * 2;
    var bx = wide ? tx - pad : (lw - boxW) / 2, byy = lyY - boxH / 2;
    c.fillStyle = hexA(p.c[0], .68); c.fillRect(Math.round(bx), Math.round(byy), Math.round(boxW), Math.round(boxH));
    c.fillStyle = p.accent; c.fillRect(Math.round(bx), Math.round(byy), Math.max(2, Math.round(px * .45)), Math.round(boxH));
    c.fillStyle = '#fff'; c.shadowColor = hexA(p.c[0], .9); c.shadowOffsetX = Math.max(1, Math.round(px * .35)); c.shadowOffsetY = Math.max(1, Math.round(px * .35));
    ll.forEach(function (ln, i) { c.fillText(ln, wide ? tx : lw * .5, lyY + (i - (ll.length - 1) / 2) * lsize * 1.35); });
    c.shadowColor = 'transparent'; c.shadowOffsetX = 0; c.shadowOffsetY = 0; c.globalAlpha = 1;

    // 底部像素均衡器
    var bars = wide ? 40 : 22, bw = Math.max(3, Math.round(lw * .75 / bars * .66)), gap = Math.round(bw * .55), bx0 = Math.round((lw - bars * (bw + gap)) / 2), baseY = Math.round(lh * .9);
    for (var j = 0; j < bars; j++) {
      var env = 1 - Math.abs(j - (bars - 1) / 2) / ((bars - 1) / 2) * .55;
      var v = .25 + .55 * Math.abs(Math.sin(j * .72 + t * 4 + Math.sin(j * .3 + t) * 1.5));
      var bh = Math.max(1, Math.round(v * env * (.6 + .4 * bp) * ls * .12 / 2) * 2);
      c.fillStyle = j % 4 === 0 ? p.accent : '#fff';
      c.fillRect(bx0 + j * (bw + gap), baseY - bh, bw, bh);
    }
    // 像素边框
    c.strokeStyle = hexA('#fff', .22); c.lineWidth = Math.max(1, Math.round(px * .35));
    c.strokeRect(3, 3, lw - 6, lh - 6);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lowCv, 0, 0, lw, lh, 0, 0, W, H);
  }

  function currentAudioPos() {
    try {
      if (sameAsCurrent(state.song) && App.audio && isFinite(App.audio.currentTime)) return App.audio.currentTime || 0;
    } catch (e) {}
    return null;
  }
  function previewMedia(t) {
    var pos = currentAudioPos();
    if (pos != null && App.audio && !App.audio.paused && !App.audio.ended) return pos;
    if (pos != null) return (state._alignBase || 0) + t;
    return t;
  }
  function drawAt(ctx, W, H, t, mediaT) {
    t = Math.max(0, Math.min(state.dur, t));
    curMediaT = (mediaT == null) ? null : Math.max(0, mediaT);
    ctx.save();
    if (state.tpl === 'vinyl') drawVinyl(ctx, W, H, t);
    else if (state.tpl === 'pixel') drawPixel(ctx, W, H, t);
    else drawFluid(ctx, W, H, t);
    ctx.restore();
    curMediaT = null;
  }
  function dims(ratio, full) {
    if (ratio === '16:9') return full ? [1920, 1080] : [960, 540];
    if (ratio === '1:1') return full ? [1080, 1080] : [720, 720];
    return full ? [1080, 1920] : [540, 960];
  }
  function aspectNum(ratio) { return ratio === '16:9' ? '16 / 9' : ratio === '1:1' ? '1 / 1' : '9 / 16'; }

  /* ---------------- 渲染界面 ---------------- */
  function navHtml(title, sub, pill) {
    return '<div class="st-nav"><button type="button" class="st-back" data-act="' + (state.view === 'setup' ? 'close' : state.view === 'edit' ? 'setup' : 'setup') + '" aria-label="返回">←</button>'
      + '<div class="st-navt"><b>' + title + '</b><small>' + sub + '</small></div>'
      + (pill ? '<span class="st-navpill">' + pill + '</span>' : '') + '</div>';
  }
  function songCardHtml() {
    var s = state.song;
    return '<div class="st-song"><span class="st-song-cov"' + (s.cover ? ' style="background-image:url(\'' + esc(s.cover).replace(/'/g, '%27') + '\')"' : '') + '>' + (s.cover ? '' : '♪') + '</span>'
      + '<span class="st-song-t"><b>' + esc(s.name || '未命名') + '</b><small>' + esc(s.artist || 'Fluid Cloud') + ' · ' + durText(s.dur || 0) + ' · ' + (s.src === 'demo' ? '演示曲目' : '当前曲库') + '</small></span>'
      + '<button type="button" class="st-link" data-act="picker">' + (state.pickerOpen ? '收起' : '换一首') + '</button></div>';
  }
  function pickerHtml() {
    if (!state.pickerOpen) return '';
    var pool = songPool();
    return '<div class="st-picker">' + pool.map(function (s, i) {
      var on = state.song && String(state.song.id) === String(s.id);
      return '<button type="button" class="st-picker-row' + (on ? ' on' : '') + '" data-pick="' + i + '">'
        + '<span class="pc"' + (s.cover ? ' style="background-image:url(\'' + esc(s.cover).replace(/'/g, '%27') + '\')"' : '') + '>' + (s.cover ? '' : '♪') + '</span>'
        + '<span class="pt"><b>' + esc(s.name || '未命名') + '</b><small>' + esc(s.artist || '未知歌手') + ' · ' + durText(s.dur || 0) + '</small></span>'
        + '<span class="pchk">' + (on ? '✓' : '') + '</span></button>';
    }).join('') + '</div>';
  }
  function tplGridHtml() {
    return '<div class="st-tpl-grid">' + TPLS.map(function (tp) {
      return '<button type="button" class="st-tpl' + (state.tpl === tp.id ? ' on' : '') + '" data-act="tpl" data-tpl="' + tp.id + '">'
        + '<span class="chk">✓</span><span class="st-tpl-thumb t-' + tp.id + '"></span>'
        + '<span class="st-tpl-name">' + tp.name + '<small>' + tp.sub + '</small></span></button>';
    }).join('') + '</div>';
  }
  function swatchHtml() {
    return PALS[state.tpl].map(function (p, i) {
      var bg = 'linear-gradient(135deg,' + p.c[0] + ',' + p.c[1] + ' 55%,' + p.c[2] + ')';
      return '<button type="button" class="st-swatch' + (state.palette === i ? ' on' : '') + '" data-act="pal" data-pal="' + i + '" style="background:' + bg + '"><i style="background:' + bg + '"></i><span>' + p.name + '</span></button>';
    }).join('');
  }
  function setupHtml() {
    var h = navHtml('音乐短片工坊', '选歌 · 模板 · 自动卡点', '30 秒出片');
    h += songCardHtml() + pickerHtml();
    h += '<div class="st-label">画面比例 <small>导出 1080p</small></div><div class="st-chips">'
      + [['9:16', '9:16 竖屏'], ['16:9', '16:9 横屏'], ['1:1', '1:1 方形']].map(function (r) {
        return '<button type="button" class="st-chip' + (state.ratio === r[0] ? ' on' : '') + '" data-act="ratio" data-ratio="' + r[0] + '">' + r[1] + '</button>';
      }).join('') + '</div>';
    h += '<div class="st-label">选个模板 <small>点一下切换风格</small></div>' + tplGridHtml();
    h += '<div class="st-label">短片时长 <small>从歌曲当前进度开始</small></div><div class="st-chips">'
      + [15, 30].map(function (d) { return '<button type="button" class="st-chip' + (state.dur === d ? ' on' : '') + '" data-act="dur" data-dur="' + d + '">' + d + ' 秒</button>'; }).join('') + '</div>';
    h += '<div class="st-label">自动卡点节拍 <small>歌词按拍点切换</small></div>'
      + '<div class="st-bpm"><input type="range" min="70" max="170" step="1" value="' + state.bpm + '" data-bpm="setup"><b><span id="stBpmTxt">' + state.bpm + '</span> BPM<small>每拍 ' + (60 / state.bpm).toFixed(2) + 's</small></b></div>';
    h += '<div class="st-tip"><b>会自动完成：</b>拆歌词短句、按节拍卡点、套用模板配色。下一步还能改歌词、配色和节拍。</div>';
    h += '<button type="button" class="st-primary" data-act="edit">下一步 · 编辑短片</button>';
    h += '<div class="st-fine">只导出当前可播放的歌曲画面；不下载、不搬运版权曲库。</div>';
    return h;
  }
  function editHtml() {
    var s = state.song;
    var h = navHtml('编辑短片', '《' + (s.name || '未命名') + '》· ' + state.dur + ' 秒 · ' + state.ratio, '自动卡点 · 开');
    h += '<div class="st-stage">'
      + '<div class="st-canvas-wrap ' + (state.ratio === '16:9' ? 'wide' : state.ratio === '1:1' ? 'sq' : '') + '" id="stCanvasWrap" style="aspect-ratio:' + aspectNum(state.ratio) + '"><canvas id="stCanvas" width="540" height="960"></canvas>'
      + '<button type="button" class="st-playbtn" data-act="togglePrev" id="stPlayBtn">' + (state.paused ? '▶' : '❚❚') + '</button></div>'
      + '<div class="st-progress"><i id="stProgBar"></i></div>'
      + '<div class="st-stage-meta"><span><i></i>' + (state.withAudio ? '将录制当前播放声音' : '导出声轨：当前歌曲正在播放时自动录入') + '</span><span id="stProgTxt">00:00 / ' + durText(state.dur) + '</span></div>'
      + '<div class="st-exporting" id="stExporting"><div class="st-exp-ring"></div><b>正在导出短片</b><small id="stExpTxt">0% · 请保持页面在前台</small><button type="button" class="st-link" data-act="cancelExport">取消导出</button></div>'
      + '</div>';
    h += '<div class="st-tools-row">' + TPLS.map(function (tp) {
      return '<button type="button" class="st-tool-chip' + (state.tpl === tp.id ? ' on' : '') + '" data-act="tpl" data-tpl="' + tp.id + '">' + tp.name + '</button>';
    }).join('') + '</div>';
    h += '<div class="st-label">配色 <small>点一下立刻换</small></div><div class="st-swatches">' + swatchHtml() + '</div>';
    h += '<div class="st-label">歌词 / 字幕 <small>' + (state.timedLines && state.timedLines.length ? '已按原曲时间轴同步' : '每行一句，自动按拍轮播') + '</small></div>'
      + '<textarea class="st-textarea" id="stLyricText" maxlength="240" placeholder="写一句想放进短片里的话…">' + esc(state.lines.join('\n')) + '</textarea>'
      + '<div class="st-fine" id="stLyricHint">' + esc(lyricHintText()) + '</div>';
    h += '<div class="st-label">卡点节拍 <small>跟着歌曲 BPM 调</small></div>'
      + '<div class="st-bpm"><input type="range" min="70" max="170" step="1" value="' + state.bpm + '" data-bpm="edit"><b><span id="stBpmTxt">' + state.bpm + '</span> BPM<small>每拍 ' + (60 / state.bpm).toFixed(2) + 's</small></b></div>';
    h += '<div class="st-actions"><button type="button" class="st-primary" data-act="export" id="stExportBtn">导出 ' + state.dur + ' 秒短片 · 1080p</button></div>';
    h += '<div class="st-fine">' + (state.ratio === '9:16' ? '9:16 竖屏 · ' : state.ratio === '16:9' ? '16:9 横屏 · ' : '1:1 方形 · ') + 'WebM 视频；先播放这首歌再导出可录入声音。</div>';
    return h;
  }
  function resultHtml() {
    var r = state.result || {};
    var h = navHtml('短片已生成', (r.isImage ? 'PNG 封面' : 'WebM 短片') + ' · ' + state.dur + ' 秒 · ' + state.ratio, '本地导出');
    h += '<div class="st-video-wrap">';
    if (r.url) {
      if (r.isImage) h += '<img src="' + r.url + '" alt="短片封面" style="aspect-ratio:' + aspectNum(state.ratio) + '">';
      else h += '<video src="' + r.url + '" controls autoplay loop muted playsinline style="aspect-ratio:' + aspectNum(state.ratio) + '"></video>';
    }
    h += '</div>';
    h += '<div class="st-done"><span class="st-done-ic">✓</span><div><b>' + (r.isImage ? '已生成封面图' : '短片已生成，可下载或发到社区') + '</b><small>' + (r.isImage ? '当前浏览器不支持视频录制，已导出 PNG' : (r.withAudio ? '已包含当前播放声音' : '无声视频 · 先播放歌曲再导出可带声音')) + '</small></div></div>';
    h += '<div class="st-meta-grid">'
      + '<span><b>' + (TPLS.filter(function (x) { return x.id === state.tpl; })[0] || {}).name + '</b>模板</span>'
      + '<span><b>' + fmtSize(r.size || 0) + '</b>文件大小</span>'
      + '<span><b>' + state.bpm + ' BPM</b>卡点</span></div>';
    if (!state.caption) state.caption = '把《' + (state.song.name || '这首歌') + '》做成了一条 ' + state.dur + ' 秒短片 · #FluidStudio';
    h += '<div class="st-label">发到社区说点什么 <small>会带上歌曲卡片</small></div>'
      + '<textarea class="st-textarea" id="stCaption" maxlength="200">' + esc(state.caption) + '</textarea>';
    h += '<div class="st-actions">'
      + (r.url ? '<a class="st-primary" href="' + r.url + '" download="FluidStudio-' + esc((state.song.name || 'short').replace(/[\\/:*?"<>|]/g, '_')) + '-' + state.dur + 's.' + (r.type || 'webm') + '">下载短片</a>' : '')
      + '<button type="button" class="st-secondary" data-act="post">发到社区</button></div>';
    h += '<div class="st-row2" style="margin-top:8px"><button type="button" class="st-secondary" data-act="copy">复制文案</button><button type="button" class="st-secondary" data-act="again">再做一条</button></div>';
    h += '<div class="st-fine">社区帖子会带上文案与歌曲卡片；视频文件请用「下载短片」保存后上传。</div>';
    return h;
  }
  function render() {
    var ov = $('#studioOv'); if (!ov) return;
    var wrap = $('#stWrap', ov); if (!wrap) return;
    var body = state.view === 'edit' ? editHtml() : state.view === 'result' ? resultHtml() : setupHtml();
    wrap.innerHTML = body;
    if (state.view === 'edit') {
      if (!state.previewStart) state.previewStart = performance.now();
      var cv = $('#stCanvas'); if (cv) {
        var d = dims(state.ratio, false);
        cv.width = d[0]; cv.height = d[1];
        drawAt(cv.getContext('2d'), d[0], d[1], state.previewT || 0, previewMedia(state.previewT || 0));
      }
      var ex = $('#stExporting'); if (ex && state.exporting) ex.classList.add('show');
    }
  }

  /* ---------------- 预览循环 ---------------- */
  function loop() {
    if (state.open && state.view === 'edit' && !state.paused && !state.exporting) {
      var cv = $('#stCanvas');
      if (cv) {
        var el = (performance.now() - state.previewStart) / 1000;
        var t = el % state.dur;
        state.previewT = t;
        drawAt(cv.getContext('2d'), cv.width, cv.height, t, previewMedia(t));
        var bar = $('#stProgBar'); if (bar) bar.style.width = (t / state.dur * 100) + '%';
        var txt = $('#stProgTxt'); if (txt) txt.textContent = durText(t) + ' / ' + durText(state.dur);
      }
    }
    requestAnimationFrame(loop);
  }
  function ensureLoop() { if (rafOn) return; rafOn = true; requestAnimationFrame(loop); }

  /* ---------------- 导出 ---------------- */
  function pickMime() {
    if (!window.MediaRecorder) return '';
    var list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4'];
    for (var i = 0; i < list.length; i++) { try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {} }
    return '';
  }
  function updateExportUI(pct, txt) {
    var el = $('#stExpTxt'); if (el) el.textContent = (txt || (pct + '%')) + ' · 请保持页面在前台';
    var btn = $('#stExportBtn'); if (btn) btn.textContent = '导出中 ' + pct + '% · 点击取消';
  }
  function finishExportWithBlob(blob, mime) {
    if (state.result && state.result.url) { try { URL.revokeObjectURL(state.result.url); } catch (e) {} }
    state.result = { url: URL.createObjectURL(blob), size: blob.size, type: mime.indexOf('mp4') >= 0 ? 'mp4' : 'webm', isImage: false, withAudio: state.withAudio, dur: state.dur };
    state.exporting = false; state.cancelExport = false; state.view = 'result';
    state.caption = '';
    render(); toast('短片已导出');
  }
  function fallbackPng(cv) {
    state.exporting = false; state.cancelExport = false;
    try {
      cv.toBlob(function (b) {
        if (!b) { toast('导出失败，请重试'); render(); return; }
        if (state.result && state.result.url) { try { URL.revokeObjectURL(state.result.url); } catch (e) {} }
        state.result = { url: URL.createObjectURL(b), size: b.size, type: 'png', isImage: true, withAudio: false, dur: state.dur };
        state.view = 'result'; state.caption = ''; render(); toast('已生成封面图');
      }, 'image/png');
    } catch (e) { state.exporting = false; toast('导出失败：' + (e.message || '画布不可用')); render(); }
  }
  function startExport() {
    if (state.exporting) { cancelExport(); return; }
    var mime = pickMime();
    state.cancelExport = false;
    var song = state.song || DEMO;
    var exportDur = state.dur;
    var resumeAudio = null;
    try {
      if (sameAsCurrent(song) && App.audio && App.audio.paused && !App.audio.ended) resumeAudio = App.audio.play();
    } catch (e) {}
    Promise.resolve(resumeAudio && resumeAudio.catch ? resumeAudio.catch(function () {}) : resumeAudio).then(function () { return loadCover(song); }).catch(function () {}).then(function () {
      setTimeout(function () {
        var d = dims(state.ratio, true);
        var cv = document.createElement('canvas'); cv.width = d[0]; cv.height = d[1];
        expCanvas = cv;
        var baseMedia = 0;
        var audioPos = currentAudioPos();
        if (audioPos != null && App.audio && !App.audio.paused) baseMedia = audioPos;
        else if (audioPos != null) baseMedia = state._alignBase || 0;
        var curDur = exportDur;
        try {
          if (sameAsCurrent(song) && App.audio && isFinite(App.audio.duration) && App.audio.duration > 0) {
            var remain = App.audio.duration - (audioPos != null ? baseMedia : 0);
            if (remain > 0.4) curDur = Math.max(1, Math.min(exportDur, remain));
          }
        } catch (e) {}
        state._expDur = curDur;
        drawAt(cv.getContext('2d'), cv.width, cv.height, 0, baseMedia);
        if (!mime || !cv.captureStream) { fallbackPng(cv); return; }
        var stream;
        try { stream = cv.captureStream(30); } catch (e) { fallbackPng(cv); return; }
        state.withAudio = false;
        var matched = sameAsCurrent(song);
        // 优先直接用媒体元素的音轨（同源 / 本地 blob 音源可用）
        if (matched && App.audio && App.audio.captureStream && !App.audio.paused) {
          try {
            var as = App.audio.captureStream();
            var ats = as && as.getAudioTracks ? as.getAudioTracks() : [];
            ats.forEach(function (tr) { try { stream.addTrack(tr); state.withAudio = true; } catch (e) {} });
          } catch (e) { state.withAudio = false; }
        }
        var startRec = function (bm, dur) {
          if (state.cancelExport) { state.cancelExport = false; state.exporting = false; state.view = 'edit'; render(); return; }
          baseMedia = bm; curDur = Math.max(1, dur); state._expDur = curDur;
          drawAt(cv.getContext('2d'), cv.width, cv.height, 0, baseMedia);
          var chunks = [];
          try {
            rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
          } catch (e) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e2) {} fallbackPng(cv); return; }
          expStream = stream;
          state.exporting = true; state.expStart = performance.now();
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onerror = function () {
            stopExportAudio();
            try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
            state.exporting = false; rec = null; toast('录制出错，已改为导出封面'); fallbackPng(cv);
          };
          rec.onstop = function () {
            stopExportAudio();
            try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
            var cancelled = state.cancelExport;
            state.exporting = false; state.cancelExport = false; rec = null; expStream = null;
            if (cancelled) { state.view = 'edit'; render(); toast('已取消导出'); return; }
            var blob = new Blob(chunks, { type: mime.split(';')[0] || 'video/webm' });
            if (!blob.size) { fallbackPng(cv); return; }
            state.dur = curDur;
            finishExportWithBlob(blob, mime);
          };
          var ex = $('#stExporting'); if (ex) ex.classList.add('show');
          updateExportUI(0);
          try { rec.start(250); } catch (e) { stopExportAudio(); state.exporting = false; fallbackPng(cv); return; }
          var tick = function () {
            if (!state.exporting || !rec) return;
            var el = (performance.now() - state.expStart) / 1000;
            if (state.cancelExport) { try { rec.stop(); } catch (e) {} return; }
            var t = Math.min(el, curDur);
            drawAt(cv.getContext('2d'), cv.width, cv.height, t, baseMedia + t);
            updateExportUI(Math.min(100, Math.round(t / curDur * 100)));
            if (el >= curDur) { try { rec.stop(); } catch (e) {} return; }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        };
        var tryDecoded = function () {
          if (!matched || state.withAudio) { startRec(baseMedia, curDur); return; }
          var srcUrl = '';
          try { srcUrl = (App.audio && (App.audio.currentSrc || App.audio.src)) || ''; } catch (e) {}
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!srcUrl || !window.fetch || !AC) { startRec(baseMedia, curDur); return; }
          var done = false;
          var tm = setTimeout(function () { if (done) return; done = true; startRec(baseMedia, curDur); }, 5500);
          fetch(srcUrl, { mode: 'cors', credentials: 'omit' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.arrayBuffer();
          }).then(function (ab) {
            if (done) return null;
            return new Promise(function (res, rej) {
              var c = null;
              try { c = new AC(); } catch (e) { rej(e); return; }
              var settled = false;
              function ok(buf) { if (settled) return; settled = true; res({ c: c, buf: buf }); }
              function bad(e) { if (settled) return; settled = true; try { c.close(); } catch (e2) {} rej(e); }
              try {
                var ret = c.decodeAudioData(ab.slice(0), ok, bad);
                if (ret && ret.then) ret.then(ok, bad);
              } catch (e) { bad(e); }
            });
          }).then(function (o) {
            if (!o) return;
            if (done) { try { o.c.close(); } catch (e) {} return; }
            done = true; clearTimeout(tm);
            if (!(sameAsCurrent(song) && App.audio && !App.audio.paused)) { try { o.c.close(); } catch (e) {} startRec(baseMedia, curDur); return; }
            var base2 = Math.max(0, App.audio.currentTime || 0);
            var left = Math.min(curDur, Math.max(1, (o.buf.duration || curDur) - base2));
            try { App.audio.pause(); expPausedMain = true; } catch (e) {}
            try {
              var srco = o.c.createBufferSource(); srco.buffer = o.buf;
              var dest = o.c.createMediaStreamDestination();
              var gain = o.c.createGain(); gain.gain.value = 1;
              srco.connect(gain); gain.connect(o.c.destination); gain.connect(dest);
              if (o.c.state === 'suspended') { try { o.c.resume(); } catch (e) {} }
              srco.start(0, base2, left + 0.08);
              var dts = dest.stream.getAudioTracks() || [];
              dts.forEach(function (tr) { try { stream.addTrack(tr); } catch (e) {} });
              state.withAudio = dts.length > 0;
              expAudioCtx = o.c; expAudioSrc = srco; expAudioBase = base2;
              startRec(base2, left);
            } catch (e) {
              try { o.c.close(); } catch (e2) {}
              expPausedMain = false;
              try { var pp = App.audio.play(); if (pp && pp.catch) pp.catch(function () {}); } catch (e3) {}
              startRec(baseMedia, curDur);
            }
          }).catch(function () {
            if (done) return; done = true; clearTimeout(tm);
            startRec(baseMedia, curDur);
          });
        };
        tryDecoded();
      }, 30);
    });
  }
  function cancelExport() {
    if (!state.exporting) return;
    state.cancelExport = true;
    var el = $('#stExpTxt'); if (el) el.textContent = '正在停止…';
  }

  /* ---------------- 社区 / 复制 ---------------- */
  function postCommunity() {
    var song = state.song || DEMO;
    var capEl = $('#stCaption'); if (capEl) state.caption = capEl.value.trim();
    var text = state.caption || ('把《' + (song.name || '这首歌') + '》做成了一条 ' + state.dur + ' 秒短片 · #FluidStudio');
    if (!App.user || !App.user()) { toast('请先登录后再发到社区'); return; }
    toast('正在发布…');
    App.commPost(text, song, { kind: 'music' }).then(function () {
      toast('已发到社区 · 附歌曲卡片（视频已保存在本机）');
    }).catch(function (e) {
      toast('发布失败：' + (e && e.message ? e.message : '网络异常'));
    });
  }
  function copyCaption() {
    var capEl = $('#stCaption'); if (capEl) state.caption = capEl.value.trim();
    var text = state.caption || '';
    var done = function () { toast('文案已复制'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(function () { toast('复制失败，请手动选择'); });
    else { try { var ta = $('#stCaption'); if (ta) { ta.select(); document.execCommand('copy'); done(); } } catch (e) { toast('复制失败'); } }
  }

  /* ---------------- 浮层与事件 ---------------- */
  function ensureOverlay() {
    if ($('#studioOv')) return;
    var d = document.createElement('div');
    d.id = 'studioOv'; d.className = 'st-ov'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="st-wrap" id="stWrap"></div>';
    document.body.appendChild(d);
    var t = document.createElement('div'); t.id = 'stToast'; document.body.appendChild(t);

    d.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-act],[data-pick],.st-picker-row') : null;
      if (!el) return;
      if (e.target.closest('#stExportBtn') && state.exporting) { cancelExport(); return; }
      if (e.target.closest('[data-act="cancelExport"]')) { cancelExport(); return; }
      var act = el.getAttribute('data-act');
      if (act === 'close') {
        if (state.exporting) { toast('正在导出，请先取消或等待完成'); return; }
        close(); return;
      }
      if (act === 'setup') {
        if (state.exporting) { toast('正在导出，请先取消或等待完成'); return; }
        state.view = 'setup'; state.paused = false; render(); return;
      }
      if (act === 'picker') { state.pickerOpen = !state.pickerOpen; render(); return; }
      var pick = el.getAttribute('data-pick');
      if (pick != null) {
        var pool = songPool(); var s = pool[Number(pick)];
        if (s) { chooseSong(s); render(); }
        return;
      }
      if (act === 'ratio') { state.ratio = el.getAttribute('data-ratio'); state.previewStart = performance.now(); render(); return; }
      if (act === 'dur') { state.dur = Number(el.getAttribute('data-dur')) || 30; render(); return; }
      if (act === 'tpl') {
        state.tpl = el.getAttribute('data-tpl'); state.palette = 0;
        if (state.view === 'edit') {
          var tchips = document.querySelectorAll('.st-tool-chip');
          tchips.forEach(function (c) { c.classList.toggle('on', c.getAttribute('data-tpl') === state.tpl); });
          var sw = $('.st-swatches'); if (sw) sw.innerHTML = swatchHtml();
          state.previewStart = performance.now();
        } else render();
        return;
      }
      if (act === 'pal') {
        state.palette = Number(el.getAttribute('data-pal')) || 0;
        var sws = document.querySelectorAll('.st-swatch');
        sws.forEach(function (c) { c.classList.toggle('on', Number(c.getAttribute('data-pal')) === state.palette); });
        return;
      }
      if (act === 'edit') {
        state.view = 'edit'; state.paused = false; state.previewStart = performance.now(); state.previewT = 0;
        state._alignBase = sameAsCurrent(state.song) && App.audio ? (App.audio.currentTime || 0) : 0;
        loadCover(state.song);
        render(); return;
      }
      if (act === 'togglePrev') {
        state.paused = !state.paused;
        if (!state.paused) state.previewStart = performance.now() - state.previewT * 1000;
        var pb = $('#stPlayBtn'); if (pb) pb.textContent = state.paused ? '▶' : '❚❚';
        return;
      }
      if (act === 'export') { startExport(); return; }
      if (act === 'post') { postCommunity(); return; }
      if (act === 'copy') { copyCaption(); return; }
      if (act === 'again') {
        if (state.result && state.result.url) { try { URL.revokeObjectURL(state.result.url); } catch (e) {} }
        state.result = null; state.caption = ''; state.view = 'setup'; state.pickerOpen = false;
        state._lyricTok = (state._lyricTok || 0) + 1;
        loadLyricsFor(state.song, state._lyricTok);
        render(); return;
      }
    });
    d.addEventListener('input', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'stLyricText') {
        state.lines = t.value.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
        if (!state.lines.length) state.lines = [state.song.name || '音乐短片'];
        state.lyricEdited = true;
        var hint0 = $('#stLyricHint'); if (hint0) hint0.textContent = '已改为手动文案：不再跟随原曲时间轴，按 BPM 节拍轮播。';
        return;
      }
      if (t.id === 'stCaption') { state.caption = t.value; return; }
      if (t.getAttribute && t.getAttribute('data-bpm')) {
        state.bpm = Math.max(70, Math.min(170, Number(t.value) || 120));
        var lbl = $('#stBpmTxt'); if (lbl) lbl.textContent = state.bpm;
        var small = $('.st-bpm b small'); if (small) small.textContent = '每拍 ' + (60 / state.bpm).toFixed(2) + 's';
      }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.open && !state.exporting) close(); });
  }
  function injectHome() {
    if ($('#studioCard')) return true;
    var anchor = $('#offlineCard') || $('#timeCard') || $('#tideCard');
    if (!anchor || !anchor.parentNode) return false;
    var card = document.createElement('button');
    card.id = 'studioCard'; card.type = 'button'; card.className = 'st-home';
    card.setAttribute('aria-label', '打开音乐短片工坊');
    card.innerHTML = '<span class="st-fx"><i></i><i></i></span>'
      + '<span class="st-home-top"><span>FLUID STUDIO · 音乐短片工坊</span><span class="st-home-pill">30 秒出片</span></span>'
      + '<span class="st-home-mid"><span><b>把一首歌，变成能发出去的短片。</b><small>3 个模板 · 自动卡点 · 竖屏 / 横屏 / 方形</small></span><span class="st-home-go">开始制作 →</span></span>'
      + '<span class="st-home-foot"><span>流体歌词</span><span>唱片旋转</span><span>像素回忆</span></span>';
    card.addEventListener('click', open);
    anchor.parentNode.insertBefore(card, anchor.nextSibling);
    return true;
  }
  function open() {
    ensureOverlay();
    var ov = $('#studioOv'); if (!ov) return;
    state.open = true;
    var curNow = null;
    try { curNow = App.current(); } catch (e) {}
    if (curNow) {
      if (!state.song || String(state.song.id) !== String(curNow.id) || String(state.song.src || '') !== String(curNow.src || '')) {
        chooseSong(curNow);
        state.caption = '';
      } else if (!state.lyricEdited && !state.lyricLoading && !(state.timedLines && state.timedLines.length)) {
        state._lyricTok = (state._lyricTok || 0) + 1;
        loadLyricsFor(state.song, state._lyricTok);
      }
    } else if (!state.song) {
      chooseSong(songPool()[0] || DEMO);
      state.caption = '';
    }
    ov.classList.add('show'); ov.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('st-open');
    ov.scrollTop = 0;
    render(); ensureLoop();
  }
  function close() {
    var ov = $('#studioOv'); if (!ov) return;
    state.open = false; state.paused = false;
    ov.classList.remove('show'); ov.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('st-open');
  }
  function init() {
    ensureOverlay();
    var tries = 0;
    (function place() {
      if (injectHome()) return;
      if (tries++ < 18) setTimeout(place, 250);
    })();
    try {
      App.on('lyric', function () {
        if (!state.open || state.lyricEdited || state.exporting) return;
        if (state.view !== 'setup' && state.view !== 'edit') return;
        if (!state.song || !sameAsCurrent(state.song)) return;
        var arr = normTimed(App.lyric() || []);
        if (!arr.length) return;
        state.lyricLoading = false;
        applyTimed(arr, state.song, false);
        refreshLyricView();
      });
      App.on('song', function () {
        if (!state.open || state.lyricEdited || state.exporting) return;
        if (state.view !== 'setup' && state.view !== 'edit') return;
        var cur = null; try { cur = App.current(); } catch (e) {}
        if (!cur) return;
        if (!state.song || String(state.song.id) !== String(cur.id) || String(state.song.src || '') !== String(cur.src || '')) {
          chooseSong(cur);
          state.caption = '';
          refreshLyricView();
        }
      });
    } catch (e) {}
  }
  window.FCStudio = {
    open: open, close: close, state: state, render: render,
    startExport: startExport, cancelExport: cancelExport,
    setDurForTest: function (d) { state.dur = Number(d) || 30; }
  };
  init();
})();