/* Fluid Cloud · MBTI 情绪收容所 + 氛围音树洞 */
(function () {
  'use strict';

  var DATA = window.FC_SHELTER_DATA || { moods: {}, mbti: {} };
  var FAV_KEY = 'fc.shelter.favorites.v2';
  var NOTE_KEY = 'fc.shelter.treehole.v1';

  var MOODS = [
    { id: 'sad', label: '难过', crisis: false },
    { id: 'anxious', label: '焦虑', crisis: false },
    { id: 'ruminate', label: '内耗', crisis: false },
    { id: 'lonely', label: '孤独', crisis: false },
    { id: 'pressure', label: '压力大', crisis: false },
    { id: 'praise', label: '想被肯定', crisis: false },
    { id: 'crisis', label: '撑不住了', crisis: true }
  ];

  var MBTI_NAMES = {
    INTJ: '建筑师', INTP: '逻辑学家', ENTJ: '指挥官', ENTP: '辩论家',
    INFJ: '提倡者', INFP: '调停者', ENFJ: '主人公', ENFP: '竞选者',
    ISTJ: '物流师', ISFJ: '守卫者', ESTJ: '总经理', ESFJ: '执政官',
    ISTP: '鉴赏家', ISFP: '探险家', ESTP: '企业家', ESFP: '表演者'
  };

  var FLOW_WORDS = ['你已经很好了', '允许自己慢一点', '不是你的错', '你值得被爱', '先呼吸', '会慢慢过去的', '不用一直坚强', '我在这里陪你'];

  var state = {
    tab: 'words',
    mood: 'sad',
    mbti: 'INFP',
    moodIndex: 0,
    mbtiIndex: 0,
    favorites: load(FAV_KEY, []),
    notes: load(NOTE_KEY, [])
  };
  var lastMood = -1;
  var lastMbti = -1;

  function $(id) { return document.getElementById(id); }
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      var value = raw ? JSON.parse(raw) : fallback;
      return Array.isArray(value) ? value : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function toast(text) {
    var el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }
  function pickIndex(length, last) {
    if (length <= 1) return 0;
    var i;
    do { i = Math.floor(Math.random() * length); } while (i === last);
    return i;
  }
  function moodLines() { return DATA.moods[state.mood] || []; }
  function mbtiLines() { return DATA.mbti[state.mbti] || []; }

  function renderMoods() {
    $('moodGrid').innerHTML = MOODS.map(function (m) {
      return '<button type="button" class="' + (m.id === state.mood ? 'on ' : '') + (m.crisis ? 'crisis' : '') + '" data-mood="' + m.id + '">' + m.label + '</button>';
    }).join('');
  }
  function renderMbti() {
    $('mbtiGrid').innerHTML = Object.keys(DATA.mbti).map(function (code) {
      return '<button type="button" class="' + (code === state.mbti ? 'on' : '') + '" data-mbti="' + code + '" title="' + code + ' · ' + (MBTI_NAMES[code] || '') + '">' +
        '<b>' + code + '</b><small>' + (MBTI_NAMES[code] || '') + '</small></button>';
    }).join('');
  }

  function chooseLines(animate) {
    var ml = moodLines(), bl = mbtiLines();
    state.moodIndex = pickIndex(ml.length, lastMood);
    state.mbtiIndex = pickIndex(bl.length, lastMbti);
    lastMood = state.moodIndex;
    lastMbti = state.mbtiIndex;
    renderQuote(animate);
  }

  function currentQuote() {
    var mood = MOODS.filter(function (m) { return m.id === state.mood; })[0] || MOODS[0];
    return {
      id: state.mbti + '-' + state.mbtiIndex + '-' + state.mood + '-' + state.moodIndex,
      moodId: state.mood,
      mood: mood.label,
      mbti: state.mbti,
      mbtiName: MBTI_NAMES[state.mbti] || '',
      main: mbtiLines()[state.mbtiIndex] || '',
      echo: moodLines()[state.moodIndex] || '',
      at: new Date().toISOString()
    };
  }

  function renderQuote(animate) {
    var card = $('quoteCard');
    function paint() {
      var q = currentQuote();
      $('quoteFor').textContent = '给 ' + q.mbti + ' · ' + q.mbtiName + ' 的你';
      $('quoteMain').textContent = q.main;
      $('quoteEcho').textContent = q.echo;
      $('crisisBox').classList.toggle('show', q.moodId === 'crisis');
      updateFavButton(q);
      card.classList.remove('swap');
    }
    if (!animate) return paint();
    card.classList.add('swap');
    setTimeout(paint, 180);
  }

  function isFav(q) {
    q = q || currentQuote();
    return state.favorites.some(function (f) { return f.main === q.main && f.echo === q.echo; });
  }
  function updateFavButton(q) {
    var btn = $('favBtn');
    if (isFav(q)) {
      btn.classList.add('saved');
      btn.textContent = '✓ 已收藏';
    } else {
      btn.classList.remove('saved');
      btn.textContent = '☆ 收藏';
    }
  }
  function renderFavorites() {
    $('favCount').textContent = state.favorites.length + ' 组';
    if (!state.favorites.length) {
      $('favList').innerHTML = '<div class="sh-empty">还没有收藏。遇到想留下来的一组话，点“收藏”即可保存在这里。</div>';
      return;
    }
    $('favList').innerHTML = state.favorites.map(function (f) {
      return '<article class="sh-fav-item">' +
        '<small>' + f.mbti + ' · ' + f.mbtiName + ' / ' + f.mood + '</small>' +
        '<p></p><p class="echo"></p><button type="button" data-remove="' + f.id + '">移除</button></article>';
    }).join('');
    var nodes = $('favList').querySelectorAll('.sh-fav-item');
    state.favorites.forEach(function (f, i) {
      nodes[i].querySelector('p').textContent = f.main;
      nodes[i].querySelector('.echo').textContent = f.echo;
    });
  }

  function spawnHeart(x, y, big) {
    var stage = $('stage');
    if (!stage) return;
    var rect = stage.getBoundingClientRect();
    var h = document.createElement('span');
    h.className = 'sh-heart';
    h.textContent = Math.random() > .45 ? '♥' : '♡';
    h.style.cssText = 'position:absolute;z-index:3;pointer-events:none;color:#ff9ebb;text-shadow:0 0 18px rgba(255,158,187,.65);left:' + (x - rect.left) + 'px;top:' + (y - rect.top) + 'px;font-size:' + (big ? 22 + Math.random() * 18 : 14 + Math.random() * 14) + 'px;animation:shHeart 1.9s ease-out forwards;';
    h.style.setProperty('--dx', (Math.random() * 90 - 45) + 'px');
    stage.appendChild(h);
    setTimeout(function () { h.remove(); }, 2000);
  }
  function burst() {
    var r = $('stage').getBoundingClientRect();
    for (var i = 0; i < 14; i++) {
      setTimeout(function () {
        spawnHeart(r.left + r.width * (.28 + Math.random() * .44), r.top + r.height * (.42 + Math.random() * .24), true);
      }, i * 50);
    }
  }
  function buildFlow() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    FLOW_WORDS.forEach(function (word, i) {
      var s = document.createElement('i');
      s.textContent = word;
      s.style.top = (8 + Math.random() * 84) + '%';
      s.style.left = (-10 - Math.random() * 30) + '%';
      s.style.fontSize = (18 + Math.random() * 26) + 'px';
      s.style.animationDuration = (24 + Math.random() * 22) + 's';
      s.style.animationDelay = (-Math.random() * 24) + 's';
      $('flowLayer').appendChild(s);
    });
  }

  /* 氛围音：全部由 WebAudio 实时合成，不使用外部音频。 */
  var audio = { ctx: null, master: null, nodes: {}, timer: null, stopAt: 0 };
  function audioCtx() {
    if (audio.ctx) return audio.ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = Number($('volume').value) / 100 * .55;
    audio.master.connect(audio.ctx.destination);
    return audio.ctx;
  }
  function noiseBuffer(ctx, brown) {
    var len = ctx.sampleRate * 2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + .02 * white) / 1.02;
        data[i] = last * 3.2;
      } else {
        data[i] = white;
      }
    }
    return buf;
  }
  function stopSound(name) {
    var n = audio.nodes[name];
    if (!n) return;
    try {
      if (n.lfo) n.lfo.stop();
      if (n.src) n.src.stop();
      if (n.osc) n.osc.forEach(function (o) { o.stop(); });
    } catch (e) {}
    clearTimeout(n.stopTimer);
    delete audio.nodes[name];
    var btn = document.querySelector('[data-sound="' + name + '"]');
    if (btn) btn.classList.remove('on');
  }
  function startRain(ctx) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, false); src.loop = true;
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 850;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6800;
    var g = ctx.createGain(); g.gain.value = .20;
    src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(audio.master); src.start();
    audio.nodes.rain = { src: src, gain: g };
  }
  function startWind(ctx) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, true); src.loop = true;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 430;
    var g = ctx.createGain(); g.gain.value = .26;
    var lfo = ctx.createOscillator(); lfo.frequency.value = .075;
    var lfoGain = ctx.createGain(); lfoGain.gain.value = 170;
    lfo.connect(lfoGain); lfoGain.connect(lp.frequency);
    src.connect(lp); lp.connect(g); g.connect(audio.master);
    src.start(); lfo.start();
    audio.nodes.wind = { src: src, lfo: lfo, gain: g };
  }
  function startNight(ctx) {
    var g = ctx.createGain(); g.gain.value = .075; g.connect(audio.master);
    var freqs = [174.61, 220, 261.63];
    var osc = freqs.map(function (f, i) {
      var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = i * 4 - 4;
      o.connect(g); o.start(); return o;
    });
    var lfo = ctx.createOscillator(); lfo.frequency.value = .05;
    var lg = ctx.createGain(); lg.gain.value = .025;
    lfo.connect(lg); lg.connect(g.gain); lfo.start();
    audio.nodes.night = { osc: osc, lfo: lfo, gain: g };
  }
  function toggleSound(name) {
    var ctx = audioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    if (audio.nodes[name]) { stopSound(name); return; }
    if (name === 'rain') startRain(ctx);
    if (name === 'wind') startWind(ctx);
    if (name === 'night') startNight(ctx);
    document.querySelector('[data-sound="' + name + '"]').classList.add('on');
  }
  function stopAll() {
    Object.keys(audio.nodes).forEach(stopSound);
    clearInterval(audio.timer);
    audio.stopAt = 0;
    $('timerStatus').textContent = '';
    document.querySelectorAll('#timerChips button').forEach(function (b) { b.classList.toggle('on', b.dataset.min === '0'); });
  }

  function renderNotes() {
    if (!state.notes.length) {
      $('noteList').innerHTML = '<div class="sh-empty">还没有树洞留言。写下一句放不下的话，封进去；它只留在这个浏览器里。</div>';
      return;
    }
    $('noteList').innerHTML = state.notes.map(function (n) {
      return '<article class="sh-note"><time></time><p></p><button type="button" data-release="' + n.id + '">释放并删除</button></article>';
    }).join('');
    var nodes = $('noteList').querySelectorAll('.sh-note');
    state.notes.forEach(function (n, i) {
      nodes[i].querySelector('time').textContent = new Date(n.at).toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      nodes[i].querySelector('p').textContent = n.text;
    });
  }

  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    document.querySelectorAll('.sh-panel').forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
  }

  var backLink = document.querySelector('.sh-back');
  if (backLink && window.parent !== window) {
    backLink.textContent = '↓ 关闭树洞';
    backLink.addEventListener('click', function (e) {
      e.preventDefault();
      stopAll();
      try { window.parent.postMessage({ type: 'fc-shelter-close' }, '*'); } catch (err) {}
    });
  }

  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab);
  });
  $('moodGrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mood]'); if (!b) return;
    state.mood = b.dataset.mood; state.moodIndex = 0;
    renderMoods(); chooseLines(true);
  });
  $('mbtiGrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mbti]'); if (!b) return;
    state.mbti = b.dataset.mbti; state.mbtiIndex = 0;
    renderMbti(); chooseLines(true);
  });
  $('nextBtn').addEventListener('click', function () { chooseLines(true); });
  $('heartBtn').addEventListener('click', burst);
  $('stage').addEventListener('pointerdown', function (e) {
    if (e.target.closest('button,a')) return;
    spawnHeart(e.clientX, e.clientY, false);
  });
  $('favBtn').addEventListener('click', function () {
    var q = currentQuote();
    if (isFav(q)) {
      state.favorites = state.favorites.filter(function (f) { return !(f.main === q.main && f.echo === q.echo); });
      toast('已取消收藏');
    } else {
      state.favorites.unshift(q);
      state.favorites = state.favorites.slice(0, 50);
      toast('已放进收藏'); burst();
    }
    save(FAV_KEY, state.favorites); renderFavorites(); updateFavButton(q);
  });
  $('copyBtn').addEventListener('click', function () {
    var q = currentQuote();
    var text = q.main + '\n\n' + q.echo;
    function ok() { toast('文案已复制'); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok).catch(fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { toast('复制失败，请长按选择文本'); }
      ta.remove();
    }
  });
  $('favList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-remove]'); if (!b) return;
    state.favorites = state.favorites.filter(function (f) { return f.id !== b.dataset.remove; });
    save(FAV_KEY, state.favorites); renderFavorites(); updateFavButton();
  });
  $('trustBtn').addEventListener('click', function () { toast('可以先发给信任的人：我现在很难受，能不能陪我一会儿？'); });

  document.querySelectorAll('[data-sound]').forEach(function (b) {
    b.addEventListener('click', function () { toggleSound(b.dataset.sound); });
  });
  $('volume').addEventListener('input', function () {
    $('volumeText').textContent = $('volume').value + '%';
    if (audio.master && audio.ctx) audio.master.gain.setTargetAtTime(Number($('volume').value) / 100 * .55, audio.ctx.currentTime, .03);
  });
  $('timerChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-min]'); if (!b) return;
    document.querySelectorAll('#timerChips button').forEach(function (x) { x.classList.toggle('on', x === b); });
    var min = Number(b.dataset.min);
    clearInterval(audio.timer);
    if (!min) { audio.stopAt = 0; $('timerStatus').textContent = ''; return; }
    audio.stopAt = Date.now() + min * 60000;
    $('timerStatus').textContent = '将在 ' + min + ' 分钟后渐弱停止';
    audio.timer = setInterval(function () {
      var left = Math.max(0, audio.stopAt - Date.now());
      if (left <= 0) {
        clearInterval(audio.timer);
        if (audio.master && audio.ctx) audio.master.gain.setTargetAtTime(0, audio.ctx.currentTime, .8);
        setTimeout(stopAll, 2500);
      } else {
        var m = Math.ceil(left / 60000);
        $('timerStatus').textContent = '剩余约 ' + m + ' 分钟';
      }
    }, 1000);
  });

  var input = $('holeInput');
  input.addEventListener('input', function () { $('charCount').textContent = input.value.length + '/200'; });
  $('sealBtn').addEventListener('click', function () {
    var text = input.value.trim();
    if (!text) return toast('先写一句话再封入树洞');
    state.notes.unshift({ id: 'n' + Date.now() + Math.random().toString(16).slice(2, 7), text: text, at: new Date().toISOString() });
    state.notes = state.notes.slice(0, 100);
    save(NOTE_KEY, state.notes);
    input.value = ''; $('charCount').textContent = '0/200';
    renderNotes(); toast('已封进本机树洞');
  });
  $('noteList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-release]'); if (!b) return;
    state.notes = state.notes.filter(function (n) { return n.id !== b.dataset.release; });
    save(NOTE_KEY, state.notes); renderNotes(); toast('已释放并删除');
  });

  renderMoods(); renderMbti(); chooseLines(false); renderFavorites(); renderNotes(); buildFlow();
})();
