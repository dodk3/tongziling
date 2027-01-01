/* Fluid Cloud V19 · Fluid Play 播放助手
   睡眠定时（渐出暂停） / 倍速播放（保持音调） / A-B 复读 / 按歌曲收藏时间书签
   独立模块：只监听和操作 #audio，不改动后端播放器与播放链路 */
(function (w, d) {
  'use strict';
  var App = w.App;
  if (!App) return;
  var audio = App.audio || d.getElementById('audio');
  if (!audio) return;

  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt(t) {
    t = Math.max(0, t || 0); var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function toast(msg) {
    try {
      var t = d.getElementById('toast'); if (!t) return;
      t.textContent = msg; t.classList.add('on');
      clearTimeout(toast._t);
      toast._t = setTimeout(function () { t.classList.remove('on'); }, 2000);
    } catch (e) {}
  }
  function lsGet(k, dflt) { try { var v = localStorage.getItem(k); return v == null ? dflt : JSON.parse(v); } catch (e) { return dflt; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function current() { try { return App.current ? App.current() : null; } catch (e) { return null; } }

  /* ================= 状态 ================= */
  var SPEED_KEY = 'fc.play.speed';
  var PITCH_KEY = 'fc.play.pitchShift';
  var VOICE_KEY = 'fc.play.voice';
  var MARK_KEY = 'fc.play.marks';
  var VOICE_RATE = { off: 1, male: 0.86, female: 1.16 };
  var VOICE_LABEL = { off: '原声', male: '男声', female: '女声' };
  var speed = clamp(Number(lsGet(SPEED_KEY, 1)) || 1, 0.5, 2);
  var pitchShift = !!lsGet(PITCH_KEY, false);
  var savedVoice = lsGet(VOICE_KEY, 'off');
  var voice = VOICE_RATE[savedVoice] ? savedVoice : 'off';
  if (voice !== 'off') pitchShift = true;
  var sleep = { endAt: 0, total: 0, timer: 0 };
  var ab = { a: null, b: null, on: false };
  var FADE_MS = 8000;

  /* ================= 倍速 ================= */
  function voiceFactor() { return VOICE_RATE[voice] || 1; }
  function effectiveRate() {
    return Math.round(clamp(speed * voiceFactor(), 0.5, 2) * 1000) / 1000;
  }
  function applyPitchMode() {
    var preserve = !pitchShift && voice === 'off';
    try {
      audio.preservesPitch = preserve;
      audio.mozPreservesPitch = preserve;
      audio.webkitPreservesPitch = preserve;
    } catch (e) {}
  }
  function applySpeed(silent) {
    speed = Math.round(clamp(speed, 0.5, 2) * 100) / 100;
    try {
      applyPitchMode();
      audio.playbackRate = effectiveRate();
    } catch (e) {}
    if (!silent) lsSet(SPEED_KEY, speed);
    paintSpeed();
    paintStatus();
  }
  function setSpeed(v, silent) {
    speed = Number(v) || 1;
    applySpeed(true);
    lsSet(SPEED_KEY, speed);
    if (!silent) toast(speed === 1 ? '已恢复正常速度 1.00×' : '播放速度 ' + speed.toFixed(2).replace(/0$/, '') + '× · ' + (pitchShift ? '随速变调' : '保持原音调'));
  }
  function setPitchShift(v, silent) {
    pitchShift = !!v;
    if (!pitchShift && voice !== 'off') setVoice('off', true);
    lsSet(PITCH_KEY, pitchShift);
    applySpeed(true);
    if (!silent) toast(pitchShift ? '已开启变调：速度越快音调越高（像磁带加速）' : '已恢复原声：变速保持原音调');
  }
  function setVoice(v, silent) {
    voice = VOICE_RATE[v] ? v : 'off';
    lsSet(VOICE_KEY, voice);
    if (voice !== 'off') {
      pitchShift = true;
      lsSet(PITCH_KEY, true);
    }
    applySpeed(true);
    if (!silent) toast(voice === 'off' ? '已恢复原声' : '已切换为' + VOICE_LABEL[voice] + '变声');
  }
  ['loadedmetadata', 'play', 'playing'].forEach(function (ev) {
    audio.addEventListener(ev, function () { if (Math.abs((audio.playbackRate || 1) - effectiveRate()) > 0.005) applySpeed(true); });
  });
  function paintSpeed() {
    var v = $('#ptSpeedVal'); if (!v) return;
    v.textContent = speed.toFixed(2).replace(/0$/, '');
    var rg = $('#ptSpeedRange'); if (rg && Math.abs(Number(rg.value) - speed) > 0.01) rg.value = speed;
    $$('.pt-speed').forEach(function (b) { b.classList.toggle('on', Math.abs(Number(b.getAttribute('data-speed')) - speed) < 0.011); });
    $$('.pt-voice').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-voice') === voice); });
    var sw = $('#ptPitchSwitch'); if (sw) { sw.classList.toggle('on', pitchShift || voice !== 'off'); sw.setAttribute('aria-checked', (pitchShift || voice !== 'off') ? 'true' : 'false'); }
    var ph = $('#ptPitchHint');
    if (ph) ph.textContent = voice === 'male'
      ? '男声变声：降低音高，速度会略微变慢'
      : voice === 'female'
        ? '女声变声：升高音高，速度会略微变快'
        : pitchShift ? '开启：随速度升降调（像磁带加速 / 减速）' : '关闭：保持原音调，不变声';
  }

  /* ================= 睡眠定时 ================= */
  function restoreVol() {
    var v = (App.S && typeof App.S.vol === 'number') ? App.S.vol : 1;
    try { audio.volume = clamp(v, 0, 1); } catch (e) {}
  }
  function clearSleepTimer() {
    if (sleep.timer) { clearInterval(sleep.timer); sleep.timer = 0; }
  }
  function cancelSleep(silent) {
    var had = !!sleep.endAt;
    clearSleepTimer();
    sleep.endAt = 0; sleep.total = 0;
    restoreVol();
    paintSleep(0);
    if (had && !silent) toast('已取消睡眠定时');
  }
  function startSleep(min) {
    cancelSleep(true);
    min = Math.max(1, Number(min) || 0);
    if (!min) return;
    sleep.total = min * 60000;
    sleep.endAt = Date.now() + sleep.total;
    sleep.timer = setInterval(tickSleep, 250);
    paintSleep(sleep.endAt - Date.now());
    toast(min + ' 分钟后自动暂停 · 最后 8 秒渐出');
  }
  function tickSleep() {
    if (!sleep.endAt) return;
    var left = sleep.endAt - Date.now();
    if (left <= 0) { finishSleep(); return; }
    /* 最后 8 秒直接在元素音量上做淡出，不改 App.S.vol，取消/结束即可恢复 */
    if (left <= FADE_MS) {
      var base = (App.S && typeof App.S.vol === 'number') ? App.S.vol : 1;
      try { audio.volume = clamp(base * (left / FADE_MS), 0, 1); } catch (e) {}
    }
    paintSleep(left);
  }
  function finishSleep() {
    clearSleepTimer();
    try { audio.pause(); } catch (e) {}
    if (App.S) App.S.wantPlay = false;
    sleep.endAt = 0; sleep.total = 0;
    restoreVol();
    paintSleep(0);
    toast('睡眠定时已到 · 已渐出并暂停播放');
  }
  function paintSleep(left) {
    var active = !!sleep.endAt && left > 0;
    var big = $('#ptSleepLeft'); if (big) big.textContent = active ? fmt(Math.ceil(left / 1000)) : '--:--';
    var bar = $('#ptSleepBar'); if (bar) bar.style.width = active ? clamp((left / sleep.total) * 100, 2, 100) + '%' : '0%';
    var st = $('#ptSleepState');
    if (st) st.textContent = active
      ? (left <= FADE_MS ? '正在渐出，马上暂停…' : '将在 ' + fmt(Math.ceil(left / 1000)) + ' 后自动暂停 · 最后 8 秒渐出')
      : '未开启 · 到点自动暂停，最后 8 秒平缓淡出';
    var cancel = $('#ptSleepCancel'); if (cancel) cancel.disabled = !active;
    $$('.pt-pill[data-min]').forEach(function (b) { b.classList.toggle('on', active && Number(b.getAttribute('data-min')) === Math.round(sleep.total / 60000)); });
    paintStatus();
  }

  /* ================= A-B 复读 ================= */
  function setA() {
    var t = audio.currentTime || 0;
    ab.a = t;
    if (ab.b != null && ab.b <= ab.a + 0.25) ab.b = null;
    ab.on = false;
    paintAB();
    toast('A 点已设在 ' + fmt(ab.a) + (ab.b == null ? ' · 再点「设 B 点」开始循环' : ''));
  }
  function setB() {
    var t = audio.currentTime || 0;
    if (ab.a == null) { toast('先点「设 A 点」，再设 B 点'); return; }
    if (t <= ab.a + 0.3) { toast('B 点要在 A 点之后（至少晚 0.3 秒）'); return; }
    ab.b = t; ab.on = true;
    if ((audio.currentTime || 0) >= ab.b) { try { audio.currentTime = ab.a; } catch (e) {} }
    paintAB();
    toast('A-B 复读已开启：' + fmt(ab.a) + ' → ' + fmt(ab.b));
  }
  function clearAB(silent) {
    ab.a = null; ab.b = null; ab.on = false;
    paintAB();
    if (!silent) toast('已关闭 A-B 复读');
  }
  audio.addEventListener('timeupdate', function () {
    if (ab.on && ab.a != null && ab.b != null) {
      if ((audio.currentTime || 0) >= ab.b - 0.015) {
        try { audio.currentTime = ab.a; } catch (e) {}
      }
    }
    if (sheetOpen()) paintABTime();
  });
  function paintABTime() {
    var now = $('#ptAbNow'); if (now) now.textContent = fmt(audio.currentTime || 0);
    var dur = (isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
    var head = $('#ptAbHead'); if (head) head.style.left = dur ? clamp((audio.currentTime / dur) * 100, 0, 100) + '%' : '0%';
    var ma = $('#ptAbMarkA'), mb = $('#ptAbMarkB'), rg = $('#ptAbRange');
    if (ma) { ma.classList.toggle('on', ab.a != null && dur > 0); if (dur && ab.a != null) ma.style.left = clamp((ab.a / dur) * 100, 0, 100) + '%'; }
    if (mb) { mb.classList.toggle('on', ab.b != null && dur > 0); if (dur && ab.b != null) mb.style.left = clamp((ab.b / dur) * 100, 0, 100) + '%'; }
    if (rg) {
      rg.classList.toggle('on', ab.a != null && ab.b != null && dur > 0);
      if (dur && ab.a != null && ab.b != null) { rg.style.left = clamp((ab.a / dur) * 100, 0, 100) + '%'; rg.style.width = clamp(((ab.b - ab.a) / dur) * 100, 0.5, 100) + '%'; }
    }
  }
  function paintAB() {
    var sa = $('#ptSetA'), sb = $('#ptSetB'), sc = $('#ptClearAB');
    if (sa) { sa.classList.toggle('on', ab.a != null); sa.innerHTML = ab.a != null ? 'A 点 ' + fmt(ab.a) + ' · 重点' : '设 A 点（当前 ' + fmt(audio.currentTime || 0) + '）'; }
    if (sb) { sb.classList.toggle('on', ab.on); sb.innerHTML = ab.b != null ? 'B 点 ' + fmt(ab.b) + ' · 重点' : '设 B 点（当前 ' + fmt(audio.currentTime || 0) + '）'; }
    if (sc) sc.disabled = ab.a == null && ab.b == null;
    var st = $('#ptAbState');
    if (st) {
      if (ab.on && ab.b != null) st.innerHTML = '<b style="color:#8ff7e1">复读中</b> · ' + fmt(ab.a) + ' → ' + fmt(ab.b) + ' · ' + (ab.b - ab.a).toFixed(1) + ' 秒';
      else if (ab.a != null && ab.b != null) st.textContent = '已设 A ' + fmt(ab.a) + ' → B ' + fmt(ab.b) + '（未开启）';
      else if (ab.a != null) st.textContent = 'A 点 ' + fmt(ab.a) + ' · 播放到终点后点「设 B 点」';
      else st.textContent = '未设置 · 先设 A 点，再设 B 点';
    }
    paintABTime();
    paintStatus();
  }

  /* ================= 时间书签 ================= */
  function songKey() {
    var s = current(); if (!s) return '';
    return String(s.src || 'song') + ':' + String(s.id || s.mid || s.name || '') ;
  }
  function songTitle() { var s = current(); return s ? (s.name || '未命名歌曲') : ''; }
  function allMarks() { var o = lsGet(MARK_KEY, {}); return (o && typeof o === 'object') ? o : {}; }
  function marksOf(key) { if (!key) return []; var o = allMarks(); var a = o[key]; return Array.isArray(a) ? a : []; }
  function saveMarks(key, arr) {
    var o = allMarks();
    if (arr && arr.length) o[key] = arr.slice(0, 50); else delete o[key];
    /* 防止长期使用撑爆本地存储：最多保留 80 首歌的标记 */
    var keys = Object.keys(o); if (keys.length > 80) { keys.sort(function (a, b) { return (o[b][0] && o[b][0].at || 0) - (o[a][0] && o[a][0].at || 0); }); keys.slice(80).forEach(function (k) { delete o[k]; }); }
    lsSet(MARK_KEY, o);
  }
  function addMark() {
    var key = songKey();
    if (!key) { toast('播放一首歌后才能添加时间书签'); return; }
    var t = audio.currentTime || 0;
    var input = $('#ptMarkNote');
    var note = input ? input.value.trim().slice(0, 24) : '';
    var arr = marksOf(key);
    if (arr.some(function (m) { return Math.abs(m.t - t) < 1.2 && (m.note || '') === note; })) { toast('这个位置已经有书签了'); return; }
    arr.push({ t: Math.round(t * 10) / 10, note: note || '', at: Date.now() });
    arr.sort(function (a, b) { return a.t - b.t; });
    saveMarks(key, arr);
    if (input) input.value = '';
    paintMarks();
    toast('已收藏 ' + fmt(t) + (note ? ' · ' + note : '') + '，点书签即可跳转');
  }
  function paintMarks() {
    var key = songKey(), arr = marksOf(key);
    var nm = $('#ptMarkSong'); if (nm) nm.textContent = key ? ('当前：' + songTitle()) : '当前没有播放歌曲';
    var add = $('#ptMarkAdd'); if (add) add.disabled = !key;
    var input = $('#ptMarkNote'); if (input) input.disabled = !key;
    var box = $('#ptMarksList'); if (!box) return;
    if (!arr.length) { box.innerHTML = '<div class="pt-empty">还没有书签。<br>播放到想记住的位置，点「收藏当前时间」。</div>'; return; }
    box.innerHTML = '';
    arr.forEach(function (m, i) {
      var row = d.createElement('div'); row.className = 'pt-mark';
      var go = d.createElement('button'); go.type = 'button'; go.className = 'pt-mark-go'; go.setAttribute('data-i', i);
      go.innerHTML = '<b>' + fmt(m.t) + '</b><span>' + (m.note ? String(m.note).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }) : '未命名片段') + '</span>';
      var del = d.createElement('button'); del.type = 'button'; del.className = 'pt-mark-del'; del.setAttribute('data-del', i); del.setAttribute('aria-label', '删除书签'); del.textContent = '✕';
      row.appendChild(go); row.appendChild(del); box.appendChild(row);
    });
  }
  function bindMarks() {
    var box = $('#ptMarksList'); if (!box) return;
    box.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]');
      if (del) {
        var key = songKey(); if (!key) return;
        var arr = marksOf(key); var i = Number(del.getAttribute('data-del'));
        if (i >= 0 && i < arr.length) { arr.splice(i, 1); saveMarks(key, arr); paintMarks(); toast('已删除书签'); }
        return;
      }
      var go = e.target.closest('.pt-mark-go');
      if (go) {
        var arr2 = marksOf(songKey()); var m = arr2[Number(go.getAttribute('data-i'))];
        if (m) { try { if (App.setSeek) App.setSeek(m.t); else audio.currentTime = m.t; } catch (err) { try { audio.currentTime = m.t; } catch (e2) {} } toast('已跳到 ' + fmt(m.t)); if (sheetOpen()) paintABTime(); }
      }
    });
  }

  /* ================= 状态栏 ================= */
  function sheetOpen() { var s = $('#ptSheet'); return !!(s && s.classList.contains('show')); }
  function paintStatus() {
    var song = $('#ptStatusSong'); if (song) song.textContent = current() ? songTitle() : '未播放歌曲';
    var cSpeed = $('#ptChipSpeed'), cSleep = $('#ptChipSleep'), cAB = $('#ptChipAB'), cPitch = $('#ptChipPitch');
    var changed = Math.abs(speed - 1) > 0.011;
    if (cSpeed) { cSpeed.classList.toggle('on', changed || voice !== 'off'); cSpeed.textContent = (voice !== 'off' ? effectiveRate() : speed).toFixed(2).replace(/0$/, '') + '× 倍速'; }
    if (cPitch) {
      cPitch.classList.toggle('on', (changed && pitchShift) || voice !== 'off');
      cPitch.textContent = voice === 'male' ? '男声变声' : voice === 'female' ? '女声变声' : '随速变调';
    }
    var left = sleep.endAt ? Math.max(0, sleep.endAt - Date.now()) : 0;
    if (cSleep) { cSleep.classList.toggle('on', left > 0); cSleep.textContent = '定时 ' + fmt(Math.ceil(left / 1000)); }
    if (cAB) cAB.classList.toggle('on', ab.on);
    var active = changed || left > 0 || ab.on || voice !== 'off';
    $$('.pt-btn-dot').forEach(function (b) { b.classList.toggle('on', active); });
  }

  /* ================= 界面注入 ================= */
  function buildSheet() {
    var host = d.createElement('div'); host.id = 'ptSheet'; host.setAttribute('aria-hidden', 'true');
    host.innerHTML =
      '<div class="pt-mask" data-pt-close></div>' +
      '<div class="pt-panel" role="dialog" aria-modal="true" aria-label="播放助手">' +
        '<div class="pt-head"><div><small>FLUID PLAY · V19</small><b>播放助手</b></div><button type="button" class="pt-x" data-pt-close aria-label="关闭">✕</button></div>' +
        '<div class="pt-status"><b id="ptStatusSong">未播放歌曲</b><div class="pt-chips"><span class="pt-chip blue" id="ptChipSpeed"></span><span class="pt-chip amber" id="ptChipPitch">随速变调</span><span class="pt-chip amber" id="ptChipAB">A-B 复读</span><span class="pt-chip" id="ptChipSleep"></span></div></div>' +
        '<div class="pt-tabs" role="tablist">' +
          '<button type="button" class="pt-tab on" data-tab="sleep">睡眠定时</button>' +
          '<button type="button" class="pt-tab" data-tab="speed">播放速度</button>' +
          '<button type="button" class="pt-tab" data-tab="ab">A-B 复读</button>' +
          '<button type="button" class="pt-tab" data-tab="marks">时间书签</button>' +
        '</div>' +
        '<section class="pt-pane on" data-pane="sleep">' +
          '<p class="pt-lead">听着歌入睡不用再摸手机：到点后<b>先渐出 8 秒再暂停</b>，不会突然静音吓醒。</p>' +
          '<div class="pt-box"><div class="pt-row pt-between"><div><div class="pt-label">距离自动暂停</div><div class="pt-big" id="ptSleepLeft">--:--</div></div><button type="button" class="pt-btn danger" id="ptSleepCancel" disabled>取消定时</button></div>' +
          '<div style="height:4px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden;margin:12px 0 8px"><i id="ptSleepBar" style="display:block;height:100%;width:0;background:linear-gradient(90deg,#5ff3d0,#7c9bff);transition:width .25s linear"></i></div>' +
          '<div class="pt-sub" id="ptSleepState">未开启 · 到点自动暂停，最后 8 秒平缓淡出</div></div>' +
          '<div class="pt-grid">' +
            '<button type="button" class="pt-pill" data-min="5">5<small>分钟</small></button>' +
            '<button type="button" class="pt-pill" data-min="15">15<small>分钟</small></button>' +
            '<button type="button" class="pt-pill" data-min="30">30<small>分钟</small></button>' +
            '<button type="button" class="pt-pill" data-min="45">45<small>分钟</small></button>' +
            '<button type="button" class="pt-pill" data-min="60">60<small>分钟</small></button>' +
          '</div>' +
          '<div class="pt-sub">选一个时长后立即开始计时；切歌不影响定时，到点自动暂停当前歌曲。</div>' +
        '</section>' +
        '<section class="pt-pane" data-pane="speed">' +
          '<p class="pt-lead">听长歌、播客或外语歌时用：<b>0.5×～2.0× 倍速播放</b>；默认保持原音调，需要时打开「变速变调」，像磁带一样随速度升降调。</p>' +
          '<div class="pt-box"><div class="pt-row pt-between"><div><div class="pt-label">当前速度</div><div class="pt-big"><span id="ptSpeedVal">1</span><small>×</small></div></div><button type="button" class="pt-btn" id="ptSpeedReset">恢复 1.0×</button></div>' +
          '<input type="range" class="pt-range" id="ptSpeedRange" min="0.5" max="2" step="0.05" value="1" aria-label="播放速度">' +
          '<div class="pt-speeds">' +
            '<button type="button" class="pt-speed" data-speed="0.5">0.5×</button>' +
            '<button type="button" class="pt-speed" data-speed="0.75">0.75×</button>' +
            '<button type="button" class="pt-speed" data-speed="1">1.0×</button>' +
            '<button type="button" class="pt-speed" data-speed="1.25">1.25×</button>' +
            '<button type="button" class="pt-speed" data-speed="1.5">1.5×</button>' +
            '<button type="button" class="pt-speed" data-speed="1.75">1.75×</button>' +
            '<button type="button" class="pt-speed" data-speed="2">2.0×</button>' +
          '</div>' +
          '<div class="pt-label" style="margin-top:14px">声音变性</div>' +
          '<div class="pt-voices">' +
            '<button type="button" class="pt-voice" data-voice="off">原声</button>' +
            '<button type="button" class="pt-voice" data-voice="male">男声</button>' +
            '<button type="button" class="pt-voice" data-voice="female">女声</button>' +
          '</div>' +
          '<div class="pt-switchrow"><div><b>变速变调</b><small id="ptPitchHint">关闭：保持原音调，不变声</small></div><button type="button" class="pt-switch" id="ptPitchSwitch" role="switch" aria-checked="false" aria-label="变速变调"><i></i></button></div></div>' +
          '<div class="pt-sub" style="margin-top:9px">速度、变调和声音变性都会自动记忆；变声通过音高偏移实现，会轻微影响播放速度。</div>' +
        '</section>' +
        '<section class="pt-pane" data-pane="ab">' +
          '<p class="pt-lead">把一首歌的某一段（比如<b>副歌、solo、难唱的一句</b>）圈起来反复听，适合扒谱、练唱和学外语歌。</p>' +
          '<div class="pt-box"><div class="pt-ab-view"><div class="pt-ab-now" id="ptAbNow">00:00</div><div class="pt-ab-state" id="ptAbState">未设置</div></div>' +
          '<div class="pt-ab-track"><div class="pt-ab-range" id="ptAbRange"></div><i class="pt-ab-markA" id="ptAbMarkA"></i><i class="pt-ab-markB" id="ptAbMarkB"></i><i class="pt-ab-head" id="ptAbHead"></i></div>' +
          '<div class="pt-row"><button type="button" class="pt-btn" id="ptSetA">设 A 点</button><button type="button" class="pt-btn" id="ptSetB">设 B 点</button><button type="button" class="pt-btn danger" id="ptClearAB" disabled>关闭复读</button></div></div>' +
          '<div class="pt-sub" style="margin-top:9px">用法：播到起点按「设 A 点」，播到终点按「设 B 点」，播放头到 B 点会自动跳回 A 点循环。切歌会自动关闭复读。</div>' +
        '</section>' +
        '<section class="pt-pane" data-pane="marks">' +
          '<p class="pt-lead">给正在听的歌记下<b>时间点 + 备注</b>，下次一点直接跳过去，不用再拖进度条找人声/间奏。</p>' +
          '<div class="pt-box"><div class="pt-label" id="ptMarkSong">当前没有播放歌曲</div>' +
          '<div class="pt-row pt-mark-form"><input type="text" class="pt-input" id="ptMarkNote" maxlength="24" placeholder="备注，如：副歌 / 第二段主歌（可选）"><button type="button" class="pt-btn primary" id="ptMarkAdd">＋ 收藏当前时间</button></div>' +
          '<div class="pt-marks" id="ptMarksList"></div></div>' +
          '<div class="pt-sub" style="margin-top:9px">书签保存在本机浏览器，按歌曲分开保存，不上传。</div>' +
        '</section>' +
      '</div>';
    d.body.appendChild(host);
    return host;
  }

  function inject() {
    if (d.getElementById('ptSheet')) return;
    var times = d.querySelector('#player .p-progress .times') || d.querySelector('#player .times');
    if (times) {
      var open = d.createElement('button');
      open.type = 'button'; open.id = 'ptOpen'; open.className = 'pt-timebtn pt-btn-dot';
      open.setAttribute('aria-label', '打开播放工具'); open.title = '播放工具：睡眠定时 / 倍速变速变调 / A-B 复读 / 时间书签';
      open.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg><span>播放工具</span><i class="pt-dot"></i>';
      var allEl = times.querySelector('#tAll');
      times.insertBefore(open, allEl || null);
    }
    var mini = d.getElementById('mini');
    if (mini) {
      var mb = d.createElement('button');
      mb.type = 'button'; mb.id = 'ptMini'; mb.className = 'mbtn pt-mini-btn pt-btn-dot'; mb.setAttribute('aria-label', '播放助手'); mb.title = '播放助手';
      mb.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg><i class="pt-dot"></i>';
      var nxt = mini.querySelector('#miniNext');
      mini.insertBefore(mb, nxt || null);
    }
    buildSheet();
    bindUI();
    applySpeed(true);
    paintSleep(0);
    paintAB();
    paintMarks();
    paintStatus();
  }

  function switchTab(name) {
    if (!name) name = 'sleep';
    $$('.pt-tab').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    $$('.pt-pane').forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-pane') === name); });
  }
  function openSheet(tab) {
    var s = d.getElementById('ptSheet'); if (!s) return;
    s.classList.add('show'); s.setAttribute('aria-hidden', 'false');
    switchTab(tab || (s.getAttribute('data-tab') || 'sleep'));
    paintSpeed(); paintSleep(sleep.endAt ? sleep.endAt - Date.now() : 0); paintAB(); paintMarks(); paintStatus();
  }
  function closeSheet() {
    var s = d.getElementById('ptSheet'); if (!s) return;
    s.classList.remove('show'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('data-tab', (function () { var on = s.querySelector('.pt-tab.on'); return on ? on.getAttribute('data-tab') : 'sleep'; })());
  }

  function bindUI() {
    var s = d.getElementById('ptSheet');
    s.addEventListener('click', function (e) {
      if (e.target.closest('[data-pt-close]')) { closeSheet(); return; }
      var tab = e.target.closest('.pt-tab');
      if (tab) { switchTab(tab.getAttribute('data-tab')); return; }
      var min = e.target.closest('.pt-pill[data-min]');
      if (min) { startSleep(Number(min.getAttribute('data-min'))); return; }
      var sp = e.target.closest('.pt-speed');
      if (sp) { setSpeed(Number(sp.getAttribute('data-speed'))); return; }
      var vc = e.target.closest('.pt-voice');
      if (vc) { setVoice(vc.getAttribute('data-voice')); return; }
    });
    s.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'ptSpeedRange') setSpeed(Number(e.target.value), true);
    });
    var sc = $('#ptSleepCancel'); if (sc) sc.addEventListener('click', function () { cancelSleep(false); });
    var sr = $('#ptSpeedReset'); if (sr) sr.addEventListener('click', function () { setSpeed(1); });
    var ps = $('#ptPitchSwitch'); if (ps) ps.addEventListener('click', function () { setPitchShift(!pitchShift); });
    var sa = $('#ptSetA'); if (sa) sa.addEventListener('click', setA);
    var sb = $('#ptSetB'); if (sb) sb.addEventListener('click', setB);
    var sx = $('#ptClearAB'); if (sx) sx.addEventListener('click', function () { clearAB(false); });
    var ma = $('#ptMarkAdd'); if (ma) ma.addEventListener('click', addMark);
    var mn = $('#ptMarkNote'); if (mn) mn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addMark(); } });
    function onOpen(e) { e.stopPropagation(); openSheet(); }
    var po = $('#ptOpen'); if (po) po.addEventListener('click', onOpen);
    var pm = $('#ptMini'); if (pm) pm.addEventListener('click', function (e) { e.stopPropagation(); openSheet(); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });
    if (App.on) {
      App.on('song', function () {
        clearAB(true);
        paintMarks();
        paintStatus();
      });
      App.on('playing', function () { paintStatus(); });
    }
    /* 播放/切歌状态变化时同步一下状态栏 */
    audio.addEventListener('play', paintStatus);
    audio.addEventListener('pause', paintStatus);
    /* 每秒刷新睡眠状态点（即使没有打开面板，让入口按钮的亮点状态正确） */
    setInterval(function () {
      if (!sleep.endAt) return;
      if (!sheetOpen()) { paintStatus(); }
    }, 1000);
  }

  w.FluidPlay = {
    open: openSheet, close: closeSheet,
    setSpeed: function (v) { setSpeed(Number(v)); },
    setPitchShift: function (v) { setPitchShift(v); },
    setVoice: function (v) { setVoice(v); },
    startSleep: function (min) { startSleep(Number(min)); },
    cancelSleep: function () { cancelSleep(false); },
    setA: setA, setB: setB, clearAB: function () { clearAB(false); },
    state: function () {
      return { speed: speed, pitchShift: pitchShift, voice: voice, rate: effectiveRate(), sleepLeft: sleep.endAt ? Math.max(0, sleep.endAt - Date.now()) : 0, ab: { a: ab.a, b: ab.b, on: ab.on }, marks: marksOf(songKey()).length };
    }
  };

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', inject); else inject();
})(window, document);