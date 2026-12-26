/* Fluid Cloud · 潮汐电台 V1
   天气 × 时段 × 环境音 → 今天的流体歌单
   只读取已有曲库/播放器接口，不改后端，不改播放引擎；环境音为本地 Web Audio 合成。 */
(function () {
  'use strict';
  if (!window.App || window.FCTide) return;
  var App = window.App;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function rd(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function rdJ(k, d) { try { var v = JSON.parse(rd(k, '')); return v && typeof v === 'object' ? Object.assign({}, d, v) : Object.assign({}, d); } catch (e) { return Object.assign({}, d); } }
  function esc(x) { return App.esc ? App.esc(x) : String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function hash(str) { var h = 2166136261; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  var LS = {
    city: 'fc.tide.city', env: 'fc.tide.env', slot: 'fc.tide.slot', diary: 'fc.tide.diary',
    weather: 'fc.tide.weather.', list: 'fc.tide.list.'
  };
  var CITIES = [
    { id: 'zhoushan', name: '舟山', lat: 29.9853, lon: 122.2073 },
    { id: 'shanghai', name: '上海', lat: 31.2304, lon: 121.4737 },
    { id: 'hangzhou', name: '杭州', lat: 30.2741, lon: 120.1551 },
    { id: 'ningbo', name: '宁波', lat: 29.8683, lon: 121.5440 },
    { id: 'nanjing', name: '南京', lat: 32.0603, lon: 118.7969 },
    { id: 'beijing', name: '北京', lat: 39.9042, lon: 116.4074 },
    { id: 'qingdao', name: '青岛', lat: 36.0671, lon: 120.3826 },
    { id: 'xiamen', name: '厦门', lat: 24.4798, lon: 118.0894 },
    { id: 'shenzhen', name: '深圳', lat: 22.5431, lon: 114.0579 },
    { id: 'guangzhou', name: '广州', lat: 23.1291, lon: 113.2644 },
    { id: 'chengdu', name: '成都', lat: 30.5728, lon: 104.0668 },
    { id: 'chongqing', name: '重庆', lat: 29.5630, lon: 106.5516 },
    { id: 'wuhan', name: '武汉', lat: 30.5928, lon: 114.3055 },
    { id: 'xian', name: '西安', lat: 34.3416, lon: 108.9398 },
    { id: 'harbin', name: '哈尔滨', lat: 45.8038, lon: 126.5349 }
  ];
  var SLOT_NAMES = { morning: '晨间', afternoon: '午后', dusk: '黄昏', night: '深夜' };
  var COND_NAMES = { fog: '雾', rain: '雨', clear: '晴', cloudy: '多云', snow: '雪', storm: '雷雨' };
  var MOOD_WORDS = ['海', '潮', '雾', '雨', '风', '夜', '月', '雪', '星', '光', '浪', '云', '晚', '梦', 'blue', 'ocean', 'rain', 'night', 'moon', 'sea'];

  var state = {
    city: rd(LS.city, 'zhoushan'),
    slot: rd(LS.slot, 'auto'),
    env: rdJ(LS.env, { wave: 38, fog: 16, rain: 0, on: true }),
    weather: null, scene: null, list: [], loading: false,
    batch: 0, open: false, preview: false, ambSession: false, diaryOpen: false, uid: 'fct' + Date.now()
  };
  if (!CITIES.some(function (c) { return c.id === state.city; })) state.city = 'zhoushan';

  function city() { return CITIES.filter(function (c) { return c.id === state.city; })[0] || CITIES[0]; }
  function nowSlot() { var h = new Date().getHours(); if (h >= 5 && h < 10) return 'morning'; if (h >= 10 && h < 16) return 'afternoon'; if (h >= 16 && h < 19) return 'dusk'; return 'night'; }
  function activeSlot() { return state.slot === 'auto' ? nowSlot() : state.slot; }

  /* ---------------- 天气 ---------------- */
  function condOfCode(code) {
    code = Number(code);
    if (code === 0 || code === 1) return 'clear';
    if (code === 2 || code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return 'rain';
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloudy';
  }
  function weatherFromApi(j) {
    if (!j || !j.current) throw new Error('bad weather');
    var cur = j.current;
    var vis = null;
    try {
      var times = (j.hourly && j.hourly.time) || [];
      var vals = (j.hourly && j.hourly.visibility) || [];
      var hourKey = String(cur.time || '').slice(0, 13);
      var idx = times.indexOf(hourKey);
      if (idx < 0) idx = times.findIndex(function (t) { return String(t).slice(0, 13) === hourKey; });
      if (idx >= 0 && typeof vals[idx] === 'number') vis = vals[idx];
    } catch (e) {}
    return {
      temp: typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) : null,
      hum: typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : null,
      vis: typeof vis === 'number' ? Math.round(vis) : null,
      code: Number(cur.weather_code), cond: condOfCode(cur.weather_code),
      at: Date.now(), source: '实时天气'
    };
  }
  function loadWeather(force) {
    var key = LS.weather + state.city;
    var cached = null;
    try { cached = JSON.parse(rd(key, '')); } catch (e) {}
    if (!force && cached && cached.at && Date.now() - cached.at < 25 * 60 * 1000) {
      state.weather = cached; return Promise.resolve(cached);
    }
    var c = city();
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon +
      '&current=temperature_2m,relative_humidity_2m,weather_code&hourly=visibility&forecast_days=1&timezone=Asia%2FShanghai';
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { try { ctrl && ctrl.abort(); } catch (e) {} }, 6500);
    return fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('weather ' + r.status); return r.json(); })
      .then(function (j) { var w = weatherFromApi(j); wr(key, JSON.stringify(w)); state.weather = w; return w; })
      .catch(function () { if (cached && cached.at) { state.weather = cached; return cached; } state.weather = null; return null; })
      .then(function (w) { clearTimeout(timer); return w; });
  }

  /* ---------------- 场景 ---------------- */
  function titleFor(cond, slot) {
    var m = {
      fog: { morning: '晨雾起航', afternoon: '雾中航行', dusk: '雾里晚潮', night: '雾夜灯塔' },
      rain: { morning: '雨落窗边', afternoon: '雨后慢拍', dusk: '雨夜归航', night: '听雨入夜' },
      clear: { morning: '晴日航线', afternoon: '海面反光', dusk: '晚霞慢拍', night: '星夜漂流' },
      cloudy: { morning: '云下散步', afternoon: '云边放空', dusk: '云隙晚风', night: '云后月色' },
      snow: { morning: '雪落海面', afternoon: '雪后安静', dusk: '雪日暮色', night: '雪夜房间' },
      storm: { morning: '风暴眼', afternoon: '雷雨将至', dusk: '风起潮涌', night: '风暴过境' }
    };
    return (m[cond] && m[cond][slot]) || '今天的流体';
  }
  function descFor(cond, slot, w) {
    if (!w) return '没取到实时天气，先按本地时段为你挑一张歌单。点右上角城市可以换一座城，或稍后重试。';
    var lead = cond === 'clear' ? ({
      morning: '清晨的光很干净，给今天配一张清爽不吵的歌单。',
      afternoon: '阳光落在海面上，适合明亮但松弛的旋律。',
      dusk: '晚霞把天边调暖了，选些有晚风感的歌。',
      night: '夜色很干净，星星比灯光更亮，听点低频和呼吸感。'
    }[slot]) : ({
      fog: '雾把海面收窄了一点，适合慢一点的歌。',
      rain: '雨声刚好盖住世界的杂音，今天听点松弛的。',
      cloudy: '云层把光调柔了，适合不紧不慢的旋律。',
      snow: '外面安静得能听见呼吸，选些温柔的歌陪你。',
      storm: '风有点大，把音量放稳，听点有颗粒感的声音。'
    }[cond] || '给今天配一张不紧不慢的歌单。');
    var tail = cond === 'clear' ? '这 8 首陪你把这一刻拉长一点。' : ({ morning: '早高峰和第一杯热水，都交给这 8 首。', afternoon: '午后容易走神，让歌单替你扶着节奏。', dusk: '天色慢下来，把今天最后一点亮收好。', night: '夜深了，留一点低频和呼吸感。' }[slot]);
    return lead + tail;
  }
  function deriveScene() {
    var cond = state.weather && state.weather.cond ? state.weather.cond : (new Date().getHours() >= 5 && new Date().getHours() < 9 ? 'fog' : 'cloudy');
    var slot = activeSlot();
    var w = state.weather;
    state.scene = {
      cond: cond, slot: slot, title: titleFor(cond, slot), desc: descFor(cond, slot, w),
      vis: w && typeof w.vis === 'number' ? w.vis : null,
      temp: w && typeof w.temp === 'number' ? w.temp : null,
      hum: w && typeof w.hum === 'number' ? w.hum : null,
      source: w ? (w.source || '实时天气') : '本地估算',
      condName: COND_NAMES[cond] || '多云', slotName: SLOT_NAMES[slot]
    };
    return state.scene;
  }
  function sceneClass(sc) { return 'sc-' + (sc ? sc.cond : 'cloudy') + ' sc-' + (sc ? sc.slot : 'afternoon'); }

  /* ---------------- 今日歌单 ---------------- */
  function songKey(s) { return (s.src || 'netease') + ':' + (s.id || ''); }
  function pickList(pool, scene, batch) {
    var seed = dayStr() + '|' + state.city + '|' + scene.cond + '|' + scene.slot + '|' + batch;
    var seen = {}, out = [];
    pool.forEach(function (s) {
      if (!s || !s.name || !s.id) return;
      var k = songKey(s); if (seen[k]) return; seen[k] = 1;
      var text = String(s.name || '') + ' ' + String(s.artist || '') + ' ' + String(s.album || '');
      var mood = 0; MOOD_WORDS.forEach(function (w, i) { if (text.toLowerCase().indexOf(w.toLowerCase()) >= 0) mood += 1; });
      s._tideScore = (hash(k + seed) % 10000) + mood * 1600;
      out.push(s);
    });
    out.sort(function (a, b) { return b._tideScore - a._tideScore; });
    var list = out.slice(0, 8);
    list.forEach(function (s) { try { delete s._tideScore; } catch (e) {} });
    return list;
  }
  function localFallbackPool() {
    var p = [];
    try { var daily = JSON.parse(rd('fc7.daily.' + dayStr(), '[]')); if (Array.isArray(daily)) p = p.concat(daily); } catch (e) {}
    try { var recent = JSON.parse(rd('fc3.recent', '[]')); if (Array.isArray(recent)) p = p.concat(recent); } catch (e) {}
    return p;
  }
  function fetchPool() {
    var daily = localFallbackPool();
    if (!App.topPlaylists || !App.playlistTracks) return Promise.resolve(daily);
    return Promise.resolve().then(function () { return App.topPlaylists(8); }).then(function (pls) {
      pls = (pls || []).filter(function (p) { return p && p.id; });
      if (!pls.length) return daily;
      var seed = hash(dayStr() + '|' + state.city);
      var use = []; var used = {};
      while (use.length < Math.min(3, pls.length)) {
        var idx = (seed + use.length * 3) % pls.length;
        if (!used[idx]) { used[idx] = 1; use.push(pls[idx]); }
        seed = hash(String(seed) + idx);
      }
      return Promise.all(use.map(function (p) { return Promise.resolve().then(function () { return App.playlistTracks(p.id, 18); }).catch(function () { return []; }); }))
        .then(function (sets) { var all = daily.slice(); sets.forEach(function (s2) { if (Array.isArray(s2)) all = all.concat(s2); }); return all; });
    }).catch(function () { return daily; });
  }
  function buildList(force) {
    var sc = deriveScene();
    var key = LS.list + dayStr() + '.' + state.city + '.' + sc.cond + '.' + sc.slot + '.' + state.batch;
    if (!force) {
      try {
        var cached = JSON.parse(rd(key, ''));
        if (Array.isArray(cached) && cached.length) { state.list = cached; state.loading = false; renderList(); renderCard(); return Promise.resolve(cached); }
      } catch (e) {}
    }
    state.loading = true; renderList(); renderCard();
    return fetchPool().then(function (pool) {
      var list = pickList(pool || [], sc, state.batch);
      state.loading = false;
      if (!list.length) { state.list = []; renderList(); renderCard(); return []; }
      state.list = list;
      try { wr(key, JSON.stringify(list)); } catch (e) {}
      renderList(); renderCard(); return list;
    }).catch(function () { state.loading = false; renderList(); renderCard(); return []; });
  }

  /* ---------------- 环境音（Web Audio 本地合成） ---------------- */
  var AC = null, actx = null, master = null, nodes = {}, ambTimer = 0;
  function makeNoise(ctx, type) {
    var len = Math.floor(ctx.sampleRate * 3.5);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
      else { d[i] = w * 0.55; }
    }
    return buf;
  }
  function ensureAudio() {
    if (actx) return actx;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    actx = new Ctx();
    master = actx.createGain(); master.gain.value = 0; master.connect(actx.destination);
    /* 海浪：棕噪声 + 低通 + 0.11Hz 慢涌 */
    var waveSrc = actx.createBufferSource(); waveSrc.buffer = makeNoise(actx, 'brown'); waveSrc.loop = true;
    var waveLp = actx.createBiquadFilter(); waveLp.type = 'lowpass'; waveLp.frequency.value = 480; waveLp.Q.value = 0.6;
    var waveGain = actx.createGain(); waveGain.gain.value = 0.12;
    waveSrc.connect(waveLp); waveLp.connect(waveGain); waveGain.connect(master); waveSrc.start();
    var waveLfo = actx.createOscillator(); waveLfo.frequency.value = 0.11;
    var waveLfoGain = actx.createGain(); waveLfoGain.gain.value = 0.06;
    waveLfo.connect(waveLfoGain); waveLfoGain.connect(waveGain.gain); waveLfo.start();
    /* 细雨：白噪声 + 高通 */
    var rainSrc = actx.createBufferSource(); rainSrc.buffer = makeNoise(actx, 'white'); rainSrc.loop = true;
    var rainHp = actx.createBiquadFilter(); rainHp.type = 'highpass'; rainHp.frequency.value = 1400;
    var rainLp = actx.createBiquadFilter(); rainLp.type = 'lowpass'; rainLp.frequency.value = 6200;
    var rainGain = actx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(rainHp); rainHp.connect(rainLp); rainLp.connect(rainGain); rainGain.connect(master); rainSrc.start();
    /* 雾笛：低频双正弦 + 0.05Hz 潮汐式起伏 */
    var hornGain = actx.createGain(); hornGain.gain.value = 0.05; hornGain.connect(master);
    var h1 = actx.createOscillator(); h1.type = 'sine'; h1.frequency.value = 92;
    var h2 = actx.createOscillator(); h2.type = 'sine'; h2.frequency.value = 138;
    var h2g = actx.createGain(); h2g.gain.value = 0.3;
    var hornLp = actx.createBiquadFilter(); hornLp.type = 'lowpass'; hornLp.frequency.value = 280;
    h1.connect(hornLp); h2.connect(h2g); h2g.connect(hornLp); hornLp.connect(hornGain); h1.start(); h2.start();
    var hornLfo = actx.createOscillator(); hornLfo.frequency.value = 0.055;
    var hornLfoGain = actx.createGain(); hornLfoGain.gain.value = 0.045;
    hornLfo.connect(hornLfoGain); hornLfoGain.connect(hornGain.gain); hornLfo.start();
    nodes = { wave: waveGain, rain: rainGain, horn: hornGain, waveMod: waveLfoGain };
    return actx;
  }
  function ambShouldPlay() {
    if (!state.env.on) return false;
    if (state.preview) return true;
    return state.ambSession && !!(App.S && App.S.playing);
  }
  function applyAmb() {
    var ctx = ensureAudio(); if (!ctx) return;
    var on = ambShouldPlay();
    var wv = Math.max(0, Math.min(1, state.env.wave / 100));
    var rv = Math.max(0, Math.min(1, state.env.rain / 100));
    var fv = Math.max(0, Math.min(1, state.env.fog / 100));
    var t = ctx.currentTime;
    try { if (on) ctx.resume(); } catch (e) {}
    if (nodes.wave) { nodes.wave.gain.setTargetAtTime(wv * 0.32, t, 0.4); if (nodes.waveMod) nodes.waveMod.gain.setTargetAtTime(wv * 0.17, t, 0.4); }
    if (nodes.rain) nodes.rain.gain.setTargetAtTime(rv * 0.11, t, 0.4);
    if (nodes.horn) nodes.horn.gain.setTargetAtTime(fv * 0.055, t, 0.6);
    if (master) master.gain.setTargetAtTime(on ? 1 : 0, t, on ? 0.5 : 0.35);
    updateEnvChip();
  }
  function togglePreview() {
    state.preview = !state.preview;
    if (state.preview) { ensureAudio(); var btn = $('#tideAmbPreview'); if (btn) btn.textContent = '停止试听'; applyAmb(); clearTimeout(ambTimer); ambTimer = setTimeout(function () { state.preview = false; var b = $('#tideAmbPreview'); if (b) b.textContent = '试听环境音'; applyAmb(); }, 12000); }
    else { var b2 = $('#tideAmbPreview'); if (b2) b2.textContent = '试听环境音'; clearTimeout(ambTimer); applyAmb(); }
  }
  function playerOpened() {
    var p = document.getElementById('player'); if (!p) return false;
    return p.classList.contains('on') || p.classList.contains('show') || getComputedStyle(p).visibility === 'visible' && p.getBoundingClientRect().width > 0 && getComputedStyle(p).opacity !== '0' && p.classList.contains('open');
  }
  function updateEnvChip() {
    var chip = $('#tideEnvChip'); if (!chip) return;
    var blocked = !!document.querySelector('.sheet.on, #tideOv.show, #reader.show');
    var show = !blocked && !!(state.ambSession && state.env.on && App.S && App.S.playing);
    chip.classList.toggle('on', show);
    var parts = [];
    if (state.env.wave > 0) parts.push('海浪 ' + Math.round(state.env.wave) + '%');
    if (state.env.fog > 0) parts.push('雾笛 ' + Math.round(state.env.fog) + '%');
    if (state.env.rain > 0) parts.push('细雨 ' + Math.round(state.env.rain) + '%');
    var lab = chip.querySelector('span'); if (lab) lab.textContent = parts.length ? '环境音 · ' + parts.join(' · ') : '环境音 · 已静音';
    document.body.classList.toggle('tide-in-player', playerOpened());
  }

  /* ---------------- 听歌日记 ---------------- */
  function diaryAll() { var d = rdJ(LS.diary, {}); return d && typeof d === 'object' ? d : {}; }
  function recordDiary() {
    var d = diaryAll(); var sc = state.scene || deriveScene();
    var today = dayStr();
    d[today] = { date: today, title: sc.title, cond: sc.cond, slot: sc.slot, city: city().name, count: state.list.length || 8, at: Date.now() };
    wr(LS.diary, JSON.stringify(d)); renderDiary();
  }
  function renderDiary() {
    var box = $('#tideDiary'); if (!box) return;
    var all = diaryAll(); var now = new Date(); var y = now.getFullYear(), m = now.getMonth() + 1, today = now.getDate();
    var days = new Date(y, m, 0).getDate();
    var cells = '';
    for (var i = 1; i <= days; i++) {
      var k = y + '-' + pad2(m) + '-' + pad2(i);
      var rec = all[k];
      cells += '<i class="' + (rec ? 'has' : '') + (i === today ? ' today' : '') + '" title="' + k + '"></i>';
    }
    var recs = Object.keys(all).sort().reverse().slice(0, 3);
    var listHtml = recs.map(function (k) {
      var r = all[k];
      return '<div class="td-row"><b>' + esc(r.title || '今天的流体') + '</b><small>' + esc(r.date || k) + ' · ' + esc(r.city || '') + ' · ' + esc(COND_NAMES[r.cond] || '') + ' · ' + (r.count || 0) + ' 首</small></div>';
    }).join('');
    box.innerHTML = '<div class="td-cal"><div class="td-mh"><b>' + m + ' 月河流</b><small>每天听一点，亮一个点</small></div><div class="td-days">' + cells + '</div></div>' +
      '<div class="td-recs">' + (listHtml || '<div class="td-empty">还没记录。播放一次「今天的流体」，今天的天气和歌单就会留在这里。</div>') + '</div>';
  }

  /* ---------------- 渲染 ---------------- */
  function setVis(id, v) {
    var el = $(id); if (!el) return;
    var unit = el.nextElementSibling;
    if (v == null || isNaN(v)) { el.textContent = '—'; if (unit) unit.textContent = 'm'; return; }
    if (v >= 1000) { el.textContent = (v / 1000).toFixed(v >= 10000 ? 1 : 1); if (unit) unit.textContent = 'km'; }
    else { el.textContent = Math.round(v); if (unit) unit.textContent = 'm'; }
  }
  function coverStyle(s) { var c = (s.cover || s.pic || '').replace(/["\\)]/g, ''); return c ? ' style="background-image:url(\'' + esc(c) + '\')"' : ''; }
  function trackHtml(s, i) {
    var cover = (s.cover || s.pic || '').replace(/["\\)]/g, '');
    return '<button class="tide-track" type="button" data-ti="' + i + '">' +
      '<span class="tt-no">' + (i + 1) + '</span>' +
      '<span class="tt-art' + (cover ? '' : ' noimg') + '"' + (cover ? ' style="background-image:url(\'' + esc(cover) + '\')"' : '') + '>' + (cover ? '' : '♪') + '</span>' +
      '<span class="tt-meta"><b>' + esc(s.name || '') + '</b><small>' + esc(s.artist || '未知歌手') + (s.album ? ' · ' + esc(s.album) : '') + '</small></span>' +
      '<span class="tt-play">▶</span></button>';
  }
  function renderList() {
    var box = $('#tideTracks'); if (!box) return;
    var count = $('#tideCount'); if (count) count.textContent = state.list.length ? state.list.length + ' 首 · 按天气与时段挑选' : '';
    if (state.loading) { box.innerHTML = '<div class="tide-tload"><i></i><i></i><i></i><i></i></div>'; return; }
    if (!state.list.length) { box.innerHTML = '<div class="tide-empty">还没拿到曲库。连上网络后，点「换一批」试试。<button type="button" id="tideRetry">重新生成</button></div>'; return; }
    box.innerHTML = state.list.map(trackHtml).join('');
  }
  function renderCard() {
    var card = $('#tideCard'); if (!card) return;
    var sc = deriveScene(); var cityName = city().name;
    card.setAttribute('data-scene', sc.cond); card.setAttribute('data-slot', sc.slot);
    var cCity = $('#tcCity'), cTitle = $('#tcTitle'), cDesc = $('#tcDesc'), cVis = $('#tcVis'), cMeta = $('#tcMeta'), cPlay = $('#tidePlay'), cCount = $('#tcCount');
    if (cCity) cCity.textContent = cityName + ' · ' + sc.condName + ' · ' + sc.slotName;
    if (cTitle) cTitle.textContent = sc.title;
    if (cDesc) cDesc.textContent = sc.cond === 'fog' && sc.vis ? '能见度 ' + sc.vis + ' 米，雾把海面收窄了一点。' : (sc.cond === 'fog' ? '雾把海面收窄了一点，适合慢一点的歌。' : sc.desc.split('。')[0] + '。');
    setVis('#tcVis', sc.vis);
    if (cMeta) cMeta.innerHTML = '<span>' + (sc.temp != null ? sc.temp + '°C' : '温度 —') + '</span><span>湿度 ' + (sc.hum != null ? sc.hum + '%' : '—') + '</span><span>' + sc.source + '</span>';
    if (cCount) cCount.textContent = state.loading ? '正在挑歌…' : (state.list.length ? '为你挑了 ' + state.list.length + ' 首' : '等待曲库');
    if (cPlay) { cPlay.disabled = state.loading || !state.list.length; cPlay.textContent = state.loading ? '正在挑歌…' : '▶ 播放今日流体'; }
  }
  function renderOverlay() {
    var ov = $('#tideOv'); if (!ov) return;
    var sc = deriveScene();
    var hero = $('#tideHero'); if (hero) { hero.className = 'tide-hero ' + sceneClass(sc); }
    var setT = function (id, txt) { var e = $(id); if (e) e.textContent = txt; };
    setT('#tideCityName', city().name);
    setT('#tideSceneTitle', sc.title);
    setT('#tideSceneDesc', sc.desc);
    setVis('#tideVis', sc.vis);
    setT('#tideTemp', sc.temp != null ? sc.temp + '°C' : '—');
    setT('#tideHum', sc.hum != null ? sc.hum + '%' : '—');
    setT('#tideCond', sc.condName + ' · ' + sc.slotName);
    setT('#tideSource', sc.source);
    var sel = $('#tideCity'); if (sel && sel.value !== state.city) sel.value = state.city;
    $$('#tideSlots button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-slot') === state.slot); });
    ['wave', 'fog', 'rain'].forEach(function (k) {
      var inp = $('#tideRng-' + k); if (inp) inp.value = state.env[k];
      var lab = $('#tideVal-' + k); if (lab) lab.textContent = Math.round(state.env[k]) + '%';
    });
    var sw = $('#tideEnvOn'); if (sw) sw.classList.toggle('on', !!state.env.on);
    renderList(); renderDiary();
  }
  function renderAll() { deriveScene(); renderCard(); renderOverlay(); updateEnvChip(); }

  function refresh(forceWeather) {
    return loadWeather(forceWeather).then(function () { deriveScene(); renderAll(); return buildList(false); }).then(renderAll);
  }
  function selectCity(id) {
    if (!CITIES.some(function (c) { return c.id === id; })) return;
    state.city = id; wr(LS.city, id); state.batch = 0;
    state.weather = null; deriveScene(); renderAll();
    refresh(true).then(function () { if (state.open) renderOverlay(); });
  }
  function setSlot(slot) {
    if (['auto', 'morning', 'afternoon', 'dusk', 'night'].indexOf(slot) < 0) return;
    state.slot = slot; wr(LS.slot, slot); state.batch = 0;
    deriveScene(); renderAll(); buildList(false).then(renderAll);
  }
  function openOverlay() {
    state.open = true; var ov = $('#tideOv'); if (ov) { ov.classList.add('show'); ov.setAttribute('aria-hidden', 'false'); }
    renderOverlay();
  }
  function closeOverlay() {
    state.open = false; var ov = $('#tideOv'); if (ov) { ov.classList.remove('show'); ov.setAttribute('aria-hidden', 'true'); }
    state.preview = false; applyAmb();
  }
  function playTide(index) {
    var go = function () {
      if (!state.list.length) return;
      state.preview = false; state.ambSession = !!state.env.on; state.env.on = state.env.on !== false;
      recordDiary();
      App.playList(state.list.slice(), index || 0);
      ensureAudio(); try { actx && actx.resume(); } catch (e) {}
      applyAmb(); closeOverlay();
    };
    if (state.list.length) return go();
    buildList(false).then(go);
  }
  function shuffle() { state.batch = (state.batch || 0) + 1; buildList(true).then(function () { renderOverlay(); }); }

  /* ---------------- DOM ---------------- */
  function inject() {
    var hero = $('#v-home .hero'); if (!hero) return false;
    if (!$('#tideCard')) {
      var card = document.createElement('section'); card.id = 'tideCard'; card.className = 'tide-card'; card.setAttribute('aria-label', '今天的流体');
      card.innerHTML = '<div class="tc-bg"><i></i><i></i><i></i></div>' +
        '<div class="tc-top"><span class="tc-kicker">TONIGHT’S FLUID · 今天的流体</span><span class="tc-city" id="tcCity">舟山 · 雾 · 晨间</span></div>' +
        '<div class="tc-body"><div class="tc-vis"><span>能见度</span><b id="tcVis">—</b><i>m</i></div><div class="tc-meta" id="tcMeta"><span>温度 —</span><span>湿度 —</span><span>本地估算</span></div></div>' +
        '<div class="tc-title"><b id="tcTitle">今天的流体</b><small id="tcCount">正在挑歌…</small></div>' +
        '<div class="tc-desc" id="tcDesc">正在读取今天的天气…</div>' +
        '<div class="tc-acts"><button type="button" class="tc-primary" id="tidePlay">▶ 播放今日流体</button><button type="button" class="tc-ghost" id="tideOpen">进入潮汐电台 →</button></div>';
      var daily = $('#v7Daily');
      if (daily && daily.parentNode) daily.parentNode.insertBefore(card, daily); else hero.parentNode.insertBefore(card, hero.nextSibling);
      card.addEventListener('click', function (e) { if (e.target.closest('#tidePlay')) return; if (e.target.closest('#tideOpen') || !e.target.closest('button')) openOverlay(); });
      $('#tidePlay', card).addEventListener('click', function (e) { e.stopPropagation(); playTide(0); });
      $('#tideOpen', card).addEventListener('click', function (e) { e.stopPropagation(); openOverlay(); });
    }
    if (!$('#tideOv')) {
      var ov = document.createElement('div'); ov.id = 'tideOv'; ov.className = 'tide-ov'; ov.setAttribute('aria-hidden', 'true');
      ov.innerHTML = '<div class="tide-hero" id="tideHero">' +
          '<div class="th-fx"><i></i><i></i><i></i><b></b><b></b></div>' +
          '<div class="tide-top"><button type="button" class="tide-back" id="tideClose" aria-label="返回">←</button><div class="tide-brand"><b>潮汐电台</b><small>TIDE RADIO · 天气 × 时段 × 环境音</small></div><button type="button" class="tide-diarybtn" id="tideDiaryJump">听歌日记</button></div>' +
          '<div class="th-loc"><label><select id="tideCity" aria-label="选择城市"></select></label><span class="th-src" id="tideSource">实时天气</span></div>' +
          '<div class="th-main"><small>能见度</small><div class="th-vis"><b id="tideVis">—</b><i>m</i></div><h2 id="tideSceneTitle">今天的流体</h2><p id="tideSceneDesc"></p>' +
          '<div class="th-chips"><span id="tideCond">—</span><span>温度 <b id="tideTemp">—</b></span><span>湿度 <b id="tideHum">—</b></span></div></div></div>' +
        '<div class="tide-scroll">' +
          '<section class="tide-panel"><div class="tp-head"><h3>时段</h3><small>手动锁定，或让时间替你决定</small></div><div class="tide-chips tide-slots" id="tideSlots"><button type="button" data-slot="auto" class="on">自动</button><button type="button" data-slot="morning">晨间</button><button type="button" data-slot="afternoon">午后</button><button type="button" data-slot="dusk">黄昏</button><button type="button" data-slot="night">深夜</button></div></section>' +
          '<section class="tide-panel"><div class="tp-head"><h3>环境音混入</h3><small>叠加在音乐上，不影响切歌与歌词</small></div>' +
            '<div class="tide-mixrow"><label>海浪<small>慢涌</small></label><input type="range" min="0" max="100" value="38" id="tideRng-wave"><b id="tideVal-wave">38%</b></div>' +
            '<div class="tide-mixrow"><label>雾笛<small>低频</small></label><input type="range" min="0" max="100" value="16" id="tideRng-fog"><b id="tideVal-fog">16%</b></div>' +
            '<div class="tide-mixrow"><label>细雨<small>白噪</small></label><input type="range" min="0" max="100" value="0" id="tideRng-rain"><b id="tideVal-rain">0%</b></div>' +
            '<div class="tide-mixacts"><button type="button" class="tide-ghost" id="tideAmbPreview">试听环境音</button><button type="button" class="tide-envsw on" id="tideEnvOn" aria-label="环境音开关"><i></i></button></div><div class="tide-cta"><button type="button" class="tide-primarybtn" id="tidePlayTop">▶ 播放今日流体</button><small>开始后环境音会一起混入，可随时在播放页关掉</small></div></section>' +
          '<section class="tide-listsec"><div class="tp-head"><h3>今日歌单</h3><button type="button" id="tideShuffle">换一批 ↻</button></div><div class="tide-count" id="tideCount"></div><div id="tideTracks"></div>' +
            '<div class="tide-playbar"><span>把今天的天气，做成一张歌单</span><button type="button" id="tidePlay2">▶ 播放今日流体</button></div></section>' +
          '<section class="tide-diarysec"><div class="tp-head"><h3>听歌日记</h3><small>本地保存 · 不上传</small></div><div id="tideDiary"></div></section>' +
          '<div class="tide-foot">天气来自 Open-Meteo 城市级数据，不读取精确定位；环境音为本机 Web Audio 合成，无外部音频素材。歌单每天按天气、时段与城市重新挑选。</div>' +
        '</div>';
      document.body.appendChild(ov);
      $('#tideCity', ov).innerHTML = CITIES.map(function (c) { return '<option value="' + c.id + '">' + c.name + '</option>'; }).join('');
      ov.addEventListener('click', function (e) {
        if (e.target === ov || e.target.closest('#tideClose')) return closeOverlay();
        if (e.target.closest('#tideDiaryJump')) { var d = $('.tide-diarysec', ov); if (d && d.scrollIntoView) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        var sl = e.target.closest('#tideSlots button'); if (sl) return setSlot(sl.getAttribute('data-slot'));
        if (e.target.closest('#tideAmbPreview')) return togglePreview();
        if (e.target.closest('#tideEnvOn')) { state.env.on = !state.env.on; saveEnv(); applyAmb(); renderOverlay(); return; }
        if (e.target.closest('#tideShuffle') || e.target.closest('#tideRetry')) return shuffle();
        var tr = e.target.closest('.tide-track'); if (tr) return playTide(Number(tr.getAttribute('data-ti')) || 0);
        if (e.target.closest('#tidePlayTop') || e.target.closest('#tidePlay2')) return playTide(0);
      });
      $('#tideCity', ov).addEventListener('change', function () { selectCity(this.value); });
      ['wave', 'fog', 'rain'].forEach(function (k) {
        var inp = $('#tideRng-' + k, ov); if (!inp) return;
        inp.addEventListener('input', function () {
          state.env[k] = Math.max(0, Math.min(100, Number(this.value) || 0));
          state.env.on = true; saveEnv();
          var lab = $('#tideVal-' + k, ov); if (lab) lab.textContent = Math.round(state.env[k]) + '%';
          var sw = $('#tideEnvOn', ov); if (sw) sw.classList.add('on');
          applyAmb();
        });
      });
    }
    if (!$('#tideEnvChip')) {
      var chip = document.createElement('button'); chip.id = 'tideEnvChip'; chip.type = 'button'; chip.className = 'tide-envchip';
      chip.innerHTML = '<i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 10c2.2-1.8 4.4-1.8 6.6 0s4.4 1.8 6.6 0 4.4-1.8 4.8 0"/><path d="M3 15c2.2-1.8 4.4-1.8 6.6 0s4.4 1.8 6.6 0 4.4-1.8 4.8 0"/></svg></i><span>环境音</span>';
      document.body.appendChild(chip);
      chip.addEventListener('click', function () { openEnvPop(); });
    }
    return true;
  }
  function saveEnv() { wr(LS.env, JSON.stringify(state.env)); }

  function openEnvPop() {
    var old = $('#tideEnvPop'); if (old) { old.parentNode.removeChild(old); return; }
    var pop = document.createElement('div'); pop.id = 'tideEnvPop'; pop.className = 'tide-envpop';
    pop.innerHTML = '<div class="tep-h"><b>环境音混音</b><button type="button" id="tepClose">✕</button></div>' +
      '<div class="tep-row"><label>海浪</label><input type="range" min="0" max="100" value="' + state.env.wave + '" data-env="wave"><b>' + Math.round(state.env.wave) + '%</b></div>' +
      '<div class="tep-row"><label>雾笛</label><input type="range" min="0" max="100" value="' + state.env.fog + '" data-env="fog"><b>' + Math.round(state.env.fog) + '%</b></div>' +
      '<div class="tep-row"><label>细雨</label><input type="range" min="0" max="100" value="' + state.env.rain + '" data-env="rain"><b>' + Math.round(state.env.rain) + '%</b></div>' +
      '<button type="button" class="tep-off" id="tepOff">关闭环境音，只留音乐</button>';
    document.body.appendChild(pop);
    requestAnimationFrame(function () { pop.classList.add('on'); });
    pop.addEventListener('click', function (e) {
      if (e.target.closest('#tepClose')) { pop.parentNode.removeChild(pop); return; }
      if (e.target.closest('#tepOff')) { state.env.on = false; state.preview = false; saveEnv(); applyAmb(); renderOverlay(); pop.parentNode.removeChild(pop); return; }
    });
    pop.addEventListener('input', function (e) {
      var inp = e.target.closest('input[data-env]'); if (!inp) return;
      var k = inp.getAttribute('data-env'); state.env[k] = Number(inp.value) || 0; state.env.on = true; saveEnv(); applyAmb();
      var b = inp.parentNode.querySelector('b'); if (b) b.textContent = Math.round(state.env[k]) + '%';
    });
  }

  /* ---------------- 统一网络状态条 ---------------- */
  var NetBar = (function () {
    var orig = window.fetch ? window.fetch.bind(window) : null;
    var bar = null, timer = 0, lastShow = 0, wrapped = false;
    function hostOf(u) { try { return new URL(String(u), location.href).hostname; } catch (e) { return ''; } }
    function isApi(input) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      if (!u) return false;
      if (/\.(mp3|flac|m4a|aac|ogg|wav|jpg|jpeg|png|webp|gif|svg)(\?|$)/i.test(u)) return false;
      var h = hostOf(u);
      var relayH = '', ncmH = '', qqH = '';
      try { relayH = hostOf(App.relay ? App.relay() : ''); } catch (e) {}
      try { ncmH = hostOf(App.cfg ? App.cfg('netease') : ''); } catch (e) {}
      try { qqH = hostOf(App.cfg ? App.cfg('qqMeta') : ''); } catch (e) {}
      return h && (h === location.hostname || h === relayH || h === ncmH || h === qqH);
    }
    function ensureBar() {
      if (bar) return bar;
      bar = document.createElement('div'); bar.className = 'fc-netbar'; bar.id = 'fcNetbar'; bar.setAttribute('role', 'status');
      bar.innerHTML = '<i></i><span id="fcNetTxt">网络有点慢，已保留上次内容</span><button type="button" id="fcNetRetry">重试</button><button type="button" class="x" id="fcNetX" aria-label="关闭">✕</button>';
      document.body.appendChild(bar);
      bar.querySelector('#fcNetRetry').addEventListener('click', function () { try { window.dispatchEvent(new Event('fc:retry')); } catch (e) {} location.reload(); });
      bar.querySelector('#fcNetX').addEventListener('click', function () { bar.classList.remove('on'); try { sessionStorage.setItem('fc.netbar.off', '1'); } catch (e) {} });
      return bar;
    }
    function show(txt) {
      try { if (sessionStorage.getItem('fc.netbar.off') === '1') return; } catch (e) {}
      var b = ensureBar(); var now = Date.now(); if (now - lastShow < 300) return; lastShow = now;
      var t = b.querySelector('#fcNetTxt'); if (t && txt) t.textContent = txt;
      b.classList.add('on');
      clearTimeout(timer); timer = setTimeout(function () { b.classList.remove('on'); }, 12000);
    }
    function ok() {
      if (!bar || !bar.classList.contains('on')) return;
      clearTimeout(timer); timer = setTimeout(function () { bar.classList.remove('on'); try { sessionStorage.removeItem('fc.netbar.off'); } catch (e) {} }, 1200);
    }
    function install() {
      if (!orig || wrapped) return; wrapped = true;
      window.fetch = function (input, init) {
        var api = isApi(input);
        if (!api) return orig(input, init);
        return orig(input, init).then(function (r) {
          if (r.status >= 500) show('服务暂时不可用，已保留上次内容');
          else if (r.status === 401 && hostOf(typeof input === 'string' ? input : (input && input.url) || '') === hostOf(App.relay ? App.relay() : '') && !/\/api\/(login|auth|qq\/check|qq\/qr|register|email)/.test(String(input && input.url || input))) show('登录状态可能过期，已保留上次内容');
          else if (r.ok) ok();
          return r;
        }, function (err) {
          var aborted = err && (err.name === 'AbortError' || (init && init.signal && init.signal.aborted));
          if (!aborted) show(navigator.onLine === false ? '当前离线 · 已保留上次内容' : '网络有点慢，已保留上次内容');
          throw err;
        });
      };
      window.addEventListener('online', function () { ok(); });
    }
    return { install: install, show: show, ok: ok };
  })();
  NetBar.install();

  /* ---------------- 启动与事件 ---------------- */
  function init() {
    if (!inject()) return;
    var card = $('#tideCard'); if (card) card.style.display = '';
    state.scene = deriveScene(); renderAll();
    /* 先立刻用本地估算渲染，再拉天气与歌单 */
    refresh(false);
    App.on('playing', function (on) { if (!on) { state.preview = false; } updateEnvChip(); if (state.ambSession) applyAmb(); });
    App.on('theme', function () {});
    var pl = document.getElementById('player');
    if (pl && window.MutationObserver) new MutationObserver(function () { document.body.classList.toggle('tide-in-player', playerOpened()); }).observe(pl, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('click', function () { setTimeout(updateEnvChip, 60); }, true);
    window.addEventListener('online', function () { refresh(false); });
    window.addEventListener('fc:retry', function () { refresh(false); });
    setTimeout(function () { if ($('#tideCard')) { renderAll(); } }, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.FCTide = {
    open: openOverlay, close: closeOverlay, play: playTide, refresh: refresh,
    state: state, scene: deriveScene, buildList: buildList, shuffle: shuffle
  };
})();
