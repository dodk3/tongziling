/* Fluid Cloud · 声音时间胶囊 V1
   一句话 + 今天的歌单 + 城市天气 → 封存 → 到期解锁
   纯前端 / localStorage 本地存储；只读潮汐场景与播放器状态，不改后端、不改播放引擎。 */
(function () {
  'use strict';
  if (!window.App || window.FCTime) return;
  var App = window.App;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var KEY = 'fc.time.capsules';
  var MAX_TEXT = 60;
  var MAX_SONGS = 5;
  var DEFAULT_SONGS = 3;
  var toastTimer = null;
  var state = {
    open: false, view: 'timeline', activeId: null, draft: null,
    focusText: false, justOpened: false
  };
  var CITY_NAMES = {
    zhoushan: '舟山', shanghai: '上海', hangzhou: '杭州', ningbo: '宁波', nanjing: '南京',
    beijing: '北京', qingdao: '青岛', xiamen: '厦门', shenzhen: '深圳', guangzhou: '广州',
    chengdu: '成都', chongqing: '重庆', wuhan: '武汉', xian: '西安', harbin: '哈尔滨'
  };

  function rd(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function rdJ(k, d) { try { var v = JSON.parse(rd(k, '')); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }
  function esc(x) { return App.esc ? App.esc(x) : String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function d2(ts) { var d = new Date(ts); return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }
  function startOfDay(ts) { var d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function addDays(base, n) { var d = new Date(base); d.setDate(d.getDate() + n); return d.getTime(); }
  function addMonthsSafe(base, n) {
    var d = new Date(base), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    var dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, dim));
    return d.getTime();
  }
  function daysLeft(ts) { return Math.ceil((startOfDay(ts) - startOfDay(Date.now())) / 86400000); }
  function isUnlocked(c) { return c && startOfDay(c.unlockAt) <= startOfDay(Date.now()); }
  function uid() { return 'cap' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function keyOf(s) { return (s.src || 'netease') + ':' + s.id; }

  function load() {
    var arr = [];
    try { var j = JSON.parse(rd(KEY, '[]')); if (Array.isArray(j)) arr = j; } catch (e) {}
    return arr.filter(function (c) { return c && typeof c === 'object' && typeof c.unlockAt === 'number' && typeof c.text === 'string'; });
  }
  function save(arr) { wr(KEY, JSON.stringify(arr)); }
  function byId(id) { var a = load(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }

  /* ---------------- 今日上下文（只读潮汐 / 听歌记录） ---------------- */
  function cityName() {
    var el = $('#tcCity'), t = el ? String(el.textContent || '').trim() : '';
    if (t) return t.split('·')[0].trim() || '本地';
    var id = rd('fc.tide.city', 'zhoushan');
    return CITY_NAMES[id] || '舟山';
  }
  function todayCtx() {
    var sc = null;
    try { if (window.FCTide && typeof FCTide.scene === 'function') sc = FCTide.scene(); } catch (e) {}
    var diary = rdJ('fc.tide.diary', {});
    var rec = diary[dayStr()];
    var count = rec && typeof rec.count === 'number' ? rec.count : 0;
    var temp = sc && typeof sc.temp === 'number' ? sc.temp : null;
    return {
      date: dayStr(), city: cityName(),
      cond: sc ? sc.cond : '', condName: sc ? sc.condName : '',
      temp: temp, sceneTitle: sc ? sc.title : '今天的流体',
      listened: count, slotName: sc ? sc.slotName : ''
    };
  }
  function weatherText(c) {
    if (!c) return '';
    var p = [c.city || '本地'];
    if (c.condName) p.push(c.condName);
    if (typeof c.temp === 'number') p.push(c.temp + '°C');
    return p.join(' · ');
  }
  function todaySongs() {
    var out = [], seen = {};
    function add(s) {
      if (!s || !s.id || !s.name) return;
      var src = s.src || s.source || 'netease';
      var k = src + ':' + s.id; if (seen[k]) return; seen[k] = 1;
      out.push({
        id: s.id, mid: s.mid || '', src: src, name: String(s.name),
        artist: String(s.artist || '未知歌手'), cover: String(s.cover || s.pic || ''),
        dur: s.dur || 0
      });
    }
    try { if (window.FCTide && FCTide.state && Array.isArray(FCTide.state.list)) FCTide.state.list.forEach(add); } catch (e) {}
    try { var daily = JSON.parse(rd('fc7.daily.' + dayStr(), '[]')); if (Array.isArray(daily)) daily.forEach(add); } catch (e) {}
    try { (App.S && App.S.recent || []).forEach(add); } catch (e) {}
    return out.slice(0, 8);
  }
  function coverStyle(s) {
    var u = String((s && s.cover) || '').replace(/["'\\)\r\n]/g, '');
    return u ? ' style="background-image:url(\'' + esc(u) + '\')"' : '';
  }

  /* ---------------- 首页入口卡 ---------------- */
  function renderHome() {
    var card = $('#timeCard'); if (!card) return;
    var arr = load(), now = Date.now();
    var unread = arr.filter(function (c) { return isUnlocked(c) && !c.opened; }).length;
    var future = arr.filter(function (c) { return !isUnlocked(c); }).sort(function (a, b) { return a.unlockAt - b.unlockAt; });
    var next = future[0];
    var foot;
    if (unread) foot = '<span class="has-new">● 有 ' + unread + ' 封来信已解锁 · 点开看看</span>';
    else if (next) foot = '<span>已封存 <b>' + arr.length + '</b> 枚</span><span>下一枚还有 <b>' + daysLeft(next.unlockAt) + '</b> 天</span>';
    else foot = '<span>还没有胶囊</span><span>今天就可以写第一枚</span>';
    card.innerHTML =
      '<span class="cap-home-fx"><i></i><i></i></span>' +
      '<span class="cap-home-top"><span>SOUND TIME CAPSULE · 声音时间胶囊</span><span class="cap-home-date">' + d2(now) + '</span></span>' +
      '<span class="cap-home-mid"><span><b>把今天，寄给以后的自己</b><small>一句话 + 今天的歌单 + 天气，封存成一枚胶囊</small></span><span class="cap-home-go">封存今天 →</span></span>' +
      '<span class="cap-home-foot">' + foot + '</span>';
  }
  function injectHome() {
    if (!$('#timeCard')) {
      var tide = $('#tideCard');
      if (!tide) return false;
      var card = document.createElement('button');
      card.id = 'timeCard'; card.type = 'button'; card.className = 'cap-home';
      card.setAttribute('aria-label', '声音时间胶囊');
      card.addEventListener('click', open);
      tide.parentNode.insertBefore(card, tide.nextSibling);
    }
    renderHome();
    return true;
  }

  /* ---------------- 弹层 ---------------- */
  function ensureOverlay() {
    if ($('#timeOv')) return;
    var ov = document.createElement('div');
    ov.id = 'timeOv'; ov.className = 'cap-ov'; ov.setAttribute('aria-hidden', 'true');
    ov.addEventListener('click', onClick);
    ov.addEventListener('input', onInput);
    ov.addEventListener('change', onInput);
    document.body.appendChild(ov);
    var tt = document.createElement('div');
    tt.id = 'capToast'; document.body.appendChild(tt);
  }
  function capToast(msg) {
    var t = $('#capToast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2300);
  }
  function open() {
    ensureOverlay();
    state.view = 'timeline'; state.activeId = null; state.justOpened = false;
    render();
    var ov = $('#timeOv'); if (!ov) return;
    ov.classList.add('show'); ov.setAttribute('aria-hidden', 'false'); ov.scrollTop = 0;
    state.open = true;
  }
  function close() {
    var ov = $('#timeOv'); if (ov) { ov.classList.remove('show'); ov.setAttribute('aria-hidden', 'true'); }
    state.open = false; renderHome();
  }
  function openLetter(id) {
    var arr = load(), c = null;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) c = arr[i];
    if (!c) return;
    if (!isUnlocked(c)) { capToast('还有 ' + daysLeft(c.unlockAt) + ' 天才能打开'); return; }
    state.justOpened = !c.opened;
    c.opened = true; if (!c.openedAt) c.openedAt = Date.now();
    save(arr);
    state.activeId = id; state.view = 'letter';
    render();
    var ov = $('#timeOv'); if (ov) ov.scrollTop = 0;
    renderHome();
  }

  /* ---------------- 草稿 ---------------- */
  function defaultCustom() {
    var base = startOfDay(Date.now());
    return dayStr(new Date(addMonthsSafe(base, 12)));
  }
  function startCompose() {
    var songs = todaySongs();
    var selected = {};
    songs.slice(0, DEFAULT_SONGS).forEach(function (s) { selected[keyOf(s)] = 1; });
    state.draft = {
      text: '', preset: 'month', custom: defaultCustom(), shareable: true,
      selected: selected, candidates: songs
    };
    state.view = 'compose'; state.activeId = null; state.focusText = true;
    render();
    var ov = $('#timeOv'); if (ov) ov.scrollTop = 0;
  }
  function targetFromDraft(d) {
    var base = startOfDay(Date.now());
    if (d.preset === 'month') return addMonthsSafe(base, 1);
    if (d.preset === 'd100') return addDays(base, 100);
    if (d.preset === 'year') return addMonthsSafe(base, 12);
    if (d.preset === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(d.custom || '')) {
      var p = d.custom.split('-');
      var t = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getTime();
      if (t > base) return t;
    }
    return null;
  }
  function targetText(d) {
    var t = targetFromDraft(d);
    if (!t) return '请选择一个晚于今天的日期';
    var n = daysLeft(t);
    return '将在 <b>' + d2(t) + '</b> 打开 · 还有 <b>' + n + '</b> 天';
  }
  function selectedSongs(d) {
    var s = d.selected || {};
    return (d.candidates || []).filter(function (x) { return s[keyOf(x)]; }).slice(0, MAX_SONGS);
  }
  function saveDraft() {
    var d = state.draft; if (!d) return;
    var text = String(d.text || '').replace(/\s+/g, ' ').trim();
    if (!text) { capToast('先写一句话，再封存'); var ta = $('#capText'); if (ta) ta.focus(); return; }
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
    var unlock = targetFromDraft(d);
    if (!unlock) { capToast('请选择一个晚于今天的日期'); return; }
    var ctx = todayCtx();
    var c = {
      id: uid(), createdAt: Date.now(), unlockAt: unlock, text: text,
      songs: selectedSongs(d), city: ctx.city, cond: ctx.cond, condName: ctx.condName,
      temp: ctx.temp, listened: ctx.listened, sceneTitle: ctx.sceneTitle,
      shareable: !!d.shareable, opened: false
    };
    var arr = load(); arr.push(c); save(arr);
    state.view = 'timeline'; state.activeId = null; state.draft = null;
    render(); renderHome();
    var ov = $('#timeOv'); if (ov) ov.scrollTop = 0;
    capToast('已封存 · ' + d2(unlock) + ' 打开');
  }

  /* ---------------- 视图：时间轴 ---------------- */
  function navHtml(mode) {
    var title = mode === 'compose' ? '封存今天' : (mode === 'letter' ? '来自过去的信' : '声音时间胶囊');
    var sub = mode === 'compose' ? (todayCtx().date + ' · ' + weatherText(todayCtx())) : (mode === 'letter' ? 'A LETTER FROM YOURSELF' : '把今天，寄给以后的自己');
    var backAct = mode === 'timeline' ? 'close' : 'timeline';
    var right = mode === 'timeline' ? '<button type="button" class="cap-new" data-act="new">封存今天 ＋</button>' : '';
    return '<div class="cap-nav"><button type="button" class="cap-back" data-act="' + backAct + '" aria-label="返回">←</button>' +
      '<div class="cap-navt"><b>' + title + '</b><small>' + esc(sub) + '</small></div>' + right + '</div>';
  }
  function timelineHtml() {
    var ctx = todayCtx();
    var arr = load(), now = Date.now();
    var unread = arr.filter(function (c) { return isUnlocked(c) && !c.opened; }).sort(function (a, b) { return b.unlockAt - a.unlockAt; });
    var unreadOne = unread[0];
    var unlocked = arr.filter(function (c) { return isUnlocked(c); }).sort(function (a, b) { return b.unlockAt - a.unlockAt; });
    var locked = arr.filter(function (c) { return !isUnlocked(c); }).sort(function (a, b) { return a.unlockAt - b.unlockAt; });
    var weather = weatherText(ctx);
    var h = navHtml('timeline') +
      '<div class="cap-today">' +
        '<div class="cap-today-top"><span>TODAY · ' + d2(now) + ' · ' + ['周日','周一','周二','周三','周四','周五','周六'][new Date().getDay()] + '</span><span class="cap-weather">' + esc(ctx.city + (ctx.condName ? ' · ' + ctx.condName : '') + (typeof ctx.temp === 'number' ? ' ' + ctx.temp + '°C' : '')) + '</span></div>' +
        '<h2>今天的天气，<br>适合封存。</h2>' +
        '<p>' + (ctx.listened ? '今天已记录 ' + ctx.listened + ' 首歌' : (ctx.sceneTitle ? '今日场景 · ' + esc(ctx.sceneTitle) : '把今天的声音留在这里')) + ' · 写一句话 + 今日歌单 + 天气</p>' +
        '<div class="cap-today-bot"><small>只保存在本机 · 到期自动打开</small><button type="button" class="cap-today-btn" data-act="new">封存今天 ＋</button></div>' +
      '</div>';
    if (unreadOne) {
      h += '<button type="button" class="cap-unlock-note" data-act="open" data-id="' + esc(unreadOne.id) + '">' +
        '<span class="cu-ico">✉</span><div class="cu-t"><b>有一封来自过去的信已解锁</b><small>' + d2(unreadOne.createdAt) + ' 封存 · 点击打开这枚胶囊</small></div><span class="cu-arrow">›</span></button>';
    }
    h += '<div class="cap-sec-h"><span>我的胶囊时间轴</span><small>' + (arr.length ? '共 ' + arr.length + ' 枚 · 本机保存' : '本机保存') + '</small></div>';
    if (!arr.length) {
      h += '<div class="cap-empty">还没有胶囊。<br>封存今天的一句话、今天的歌和天气，<br>等未来的某一天再打开。</div>';
    } else {
      h += '<div class="cap-axis">';
      unlocked.forEach(function (c) {
        h += '<button type="button" class="cap-item" data-act="open" data-id="' + esc(c.id) + '">' +
          '<div class="ci-top"><span>' + d2(c.unlockAt) + ' · 解锁</span><span class="ci-st">' + (c.opened ? '已打开' : '已解锁') + '</span></div>' +
          '<span class="ci-quote">“' + esc(c.text) + '”</span>' +
          '<div class="ci-meta"><span class="ci-pill">' + esc(weatherText(c)) + '</span><span class="ci-pill">' + (c.songs && c.songs.length ? c.songs.length + ' 首歌' : '没有附歌') + '</span><span class="ci-arrow">›</span></div></button>';
      });
      locked.forEach(function (c) {
        var n = daysLeft(c.unlockAt);
        h += '<button type="button" class="cap-item locked" data-act="open" data-id="' + esc(c.id) + '">' +
          '<div class="ci-top"><span>' + d2(c.unlockAt) + ' · ' + (n === 1 ? '明天' : '还有 ' + n + ' 天') + '</span><span class="ci-st">● 已封存</span></div>' +
          '<span class="ci-quote">“' + esc(c.text) + '”</span>' +
          '<div class="ci-meta"><span class="ci-pill">封存于 ' + d2(c.createdAt) + '</span><span class="ci-pill">到期前不可查看</span><span class="ci-arrow">›</span></div></button>';
      });
      h += '</div>';
    }
    h += '<div class="cap-foot-note">胶囊只保存在这台设备上，不会上传服务器；清除浏览器数据会一并删除。</div>';
    return h;
  }

  /* ---------------- 视图：封存 ---------------- */
  function composeHtml() {
    var d = state.draft; if (!d) { state.view = 'timeline'; return timelineHtml(); }
    var ctx = todayCtx();
    var picks = d.candidates || [];
    var sel = selectedSongs(d);
    var pickHtml = '';
    if (!picks.length) {
      pickHtml = '<div class="cap-no-songs">今天还没有听歌记录。可以先不附歌，或者播放几首后再来封存。</div>';
    } else {
      picks.forEach(function (s) {
        var on = !!(d.selected && d.selected[keyOf(s)]);
        pickHtml += '<button type="button" class="cap-pick' + (on ? ' on' : '') + '" data-act="pick" data-key="' + esc(keyOf(s)) + '">' +
          '<span class="cp-ck">✓</span>' +
          '<span class="cp-cover"' + coverStyle(s) + '>' + (s.cover ? '' : '♪') + '</span>' +
          '<span class="cp-t"><b>' + esc(s.name) + '</b><small>' + esc(s.artist) + '</small></span>' +
          '<span class="cp-dur">' + (s.dur ? App.fmt(s.dur) : '') + '</span></button>';
      });
    }
    var presets = [['month', '1 个月后'], ['d100', '100 天后'], ['year', '明年今天'], ['custom', '自定义']];
    var optHtml = presets.map(function (p) {
      return '<button type="button" class="cap-opt' + (d.preset === p[0] ? ' on' : '') + '" data-act="preset" data-preset="' + p[0] + '">' + p[1] + '</button>';
    }).join('');
    var target = targetFromDraft(d);
    var minDate = dayStr(new Date(addDays(startOfDay(Date.now()), 1)));
    return navHtml('compose') +
      '<div class="cap-compose-wrap">' +
        '<div class="cap-compose-head"><b>把今天封进去</b><small>' + d2(Date.now()) + ' · ' + esc(weatherText(ctx)) + '</small></div>' +
        '<div class="cap-letter">' +
          '<div class="cap-letter-top"><span>写给未来打开这枚胶囊的你</span><span id="capCount">' + String(d.text || '').length + ' / ' + MAX_TEXT + '</span></div>' +
          '<textarea id="capText" maxlength="' + MAX_TEXT + '" placeholder="“写一句话给未来的自己…”">' + esc(d.text || '') + '</textarea>' +
          '<div class="cap-letter-sign">—— ' + d2(Date.now()) + ' 的你</div>' +
        '</div>' +
        '<div class="cap-ctx"><span id="capCtxSongs">附件：今日歌单（已选 ' + sel.length + ' 首）</span><span>' + esc(weatherText(ctx)) + '</span></div>' +
        '<div class="cap-card">' +
          '<div class="cap-card-h"><span>这一天的歌</span><small>已选 <b id="capPickN">' + sel.length + '</b> / ' + MAX_SONGS + ' 首</small></div>' +
          pickHtml +
        '</div>' +
        '<div class="cap-sec-h"><span>什么时候打开</span><small>到期前不可提前查看</small></div>' +
        '<div class="cap-opts">' + optHtml + '</div>' +
        '<div class="cap-custom' + (d.preset === 'custom' ? ' show' : '') + '"><label for="capCustom">选择日期</label><input id="capCustom" type="date" min="' + minDate + '" value="' + esc(d.custom || defaultCustom()) + '"></div>' +
        '<div class="cap-target" id="capTarget">' + targetText(d) + '</div>' +
        '<div class="cap-switch-row"><div><b>到期后可以生成纪念卡</b><small>只展示这句话和歌单，不显示隐私数据</small></div><button type="button" class="cap-switch' + (d.shareable ? ' on' : '') + '" data-act="shareToggle" role="switch" aria-checked="' + (d.shareable ? 'true' : 'false') + '"><i></i></button></div>' +
        '<button type="button" class="cap-primary" data-act="save">封存这枚胶囊</button>' +
        '<div class="cap-fine">内容只保存在本机，不会上传到服务器</div>' +
      '</div>';
  }

  /* ---------------- 视图：解锁信 ---------------- */
  function letterHtml() {
    var c = byId(state.activeId);
    if (!c) { state.view = 'timeline'; return timelineHtml(); }
    var songs = Array.isArray(c.songs) ? c.songs : [];
    var started = d2(c.createdAt), unlocked = d2(c.unlockAt);
    var held = Math.max(1, Math.round((startOfDay(c.unlockAt) - startOfDay(c.createdAt)) / 86400000));
    var stamp = new Date(c.unlockAt);
    var h = navHtml('letter') +
      '<div class="cap-letter-page">' +
        '<div class="cap-envelope">' +
          '<div class="cap-stamp"><small>UNLOCK</small>' + pad2(stamp.getMonth() + 1) + '<br>' + pad2(stamp.getDate()) + '</div>' +
          '<div class="ce-k">A LETTER FROM YOURSELF · 封存于 ' + started + '</div>' +
          '<h2>' + started + ' 的你，<br>寄来一封声音信。</h2>' +
          '<div class="ce-text">“' + esc(c.text) + '”</div>' +
          '<div class="ce-meta"><span>' + esc(weatherText(c)) + '</span>' + (c.listened ? '<span>那天听了 ' + c.listened + ' 首歌</span>' : '') + '<span>封存 ' + held + ' 天</span></div>' +
        '</div>';
    if (songs.length) {
      h += '<div class="cap-sec-h"><span>那天的 ' + songs.length + ' 首歌</span><small>点一首就能重播</small></div><div class="cap-letter-songs">';
      songs.forEach(function (s, i) {
        h += '<button type="button" class="cap-song-row" data-act="play" data-idx="' + i + '">' +
          '<span class="cs-cover"' + coverStyle(s) + '>' + (s.cover ? '' : '♪') + '</span>' +
          '<span class="cs-t"><b>' + esc(s.name) + '</b><small>' + esc(s.artist || '未知歌手') + '</small></span>' +
          '<span class="cs-play">▶ 播放</span></button>';
      });
      h += '</div>';
    } else {
      h += '<div class="cap-empty" style="margin-bottom:12px">那天没有附上歌曲，只留下了这句话。</div>';
    }
    h += '<div class="cap-actions">' +
      (songs.length ? '<button type="button" class="cap-primary" data-act="replay">▶ 重播那天的歌单</button>' : '') +
      '<button type="button" class="cap-secondary" data-act="reply">回一封信给现在的自己</button>' +
      (c.shareable ? '<button type="button" class="cap-linkbtn" data-act="sharecard">生成 1 张纪念卡 ›</button>' : '') +
      '</div>' +
      '<div class="cap-foot-note">这枚胶囊在 ' + unlocked + ' 解锁' + (c.shareable ? ' · 纪念卡只展示这句话和歌单' : ' · 已设置为仅自己可见') + '</div>' +
      '</div>';
    return h;
  }

  function render() {
    var ov = $('#timeOv'); if (!ov) return;
    var body;
    if (state.view === 'compose') body = composeHtml();
    else if (state.view === 'letter') body = letterHtml();
    else body = timelineHtml();
    ov.innerHTML = '<div class="cap-wrap">' + body + '</div>';
    if (state.view === 'compose' && state.focusText) {
      state.focusText = false;
      var ta = $('#capText');
      if (ta) { try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {} }
    }
  }

  /* ---------------- 事件 ---------------- */
  function onInput(e) {
    var t = e.target; if (!t || !state.draft) return;
    if (t.id === 'capText') {
      state.draft.text = t.value;
      var c = $('#capCount'); if (c) c.textContent = t.value.length + ' / ' + MAX_TEXT;
    } else if (t.id === 'capCustom') {
      state.draft.custom = t.value;
      var tg = $('#capTarget'); if (tg) tg.innerHTML = targetText(state.draft);
    }
  }
  function replaySongs(songs, idx) {
    if (!songs || !songs.length) { capToast('那天的歌单没有留下歌曲'); return; }
    var list = songs.map(function (s) {
      return { id: s.id, mid: s.mid || '', src: s.src || 'netease', name: s.name, artist: s.artist || '未知歌手', cover: s.cover || '', dur: s.dur || 0 };
    });
    try {
      App.playList(list, Math.max(0, Math.min(list.length - 1, idx || 0)));
      close();
    } catch (e) { capToast('播放失败，请稍后再试'); }
  }
  function makeShareCard(c) {
    var cv = document.createElement('canvas'); cv.width = 720; cv.height = 960;
    var g = cv.getContext && cv.getContext('2d');
    if (!g) { capToast('当前浏览器不支持生成图片'); return; }
    var grd = g.createLinearGradient(0, 0, 720, 960);
    grd.addColorStop(0, '#241d3e'); grd.addColorStop(0.55, '#483a7d'); grd.addColorStop(1, '#d47c62');
    g.fillStyle = grd; g.fillRect(0, 0, 720, 960);
    g.fillStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.arc(600, 120, 110, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,216,155,.92)'; g.beginPath(); g.arc(600, 120, 42, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.ellipse(160, 920, 360, 150, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.72)'; g.font = '700 18px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('FLUID CLOUD · 声音时间胶囊', 56, 78);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = '800 26px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(d2(c.createdAt), 56, 132);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.font = '600 17px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('封存于那天 · ' + d2(c.unlockAt) + ' 打开', 56, 164);
    // 正文引号
    g.fillStyle = 'rgba(255,255,255,.28)'; g.font = '700 110px Georgia,serif'; g.fillText('“', 42, 274);
    g.fillStyle = '#fff'; g.font = '700 40px "Songti SC","STSong","Noto Serif SC",serif';
    var text = '“' + c.text + '”', line = '', lines = [], maxW = 580, y = 300;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (g.measureText(line + ch).width > maxW) { lines.push(line); line = ch; } else line += ch;
    }
    if (line) lines.push(line);
    lines.slice(0, 4).forEach(function (ln) { g.fillText(ln, 56, y); y += 62; });
    // 歌单
    var sy = Math.max(y + 36, 604);
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '700 16px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('那天的歌', 56, sy); sy += 34;
    var songs = (c.songs || []).slice(0, 5);
    g.font = '700 21px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    if (!songs.length) { g.fillStyle = 'rgba(255,255,255,.68)'; g.fillText('那天没有附上歌曲', 56, sy); }
    songs.forEach(function (s, idx) {
      g.fillStyle = 'rgba(255,255,255,.5)'; g.fillText('0' + (idx + 1), 56, sy);
      g.fillStyle = '#fff'; g.fillText(String(s.name).slice(0, 16), 98, sy);
      sy += 34;
    });
    // 底部
    g.fillStyle = 'rgba(255,255,255,.62)'; g.font = '600 16px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(weatherText(c) + ' · ' + (c.songs && c.songs.length ? c.songs.length + ' 首歌' : '只留下了这句话'), 56, 898);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '600 13px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('Fluid Cloud · 把今天，寄给以后的自己', 56, 926);
    var name = 'Fluid时间胶囊-' + dayStr(new Date(c.createdAt)).replace(/-/g, '') + '.png';
    function done(blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      capToast('纪念卡已生成，开始下载');
    }
    if (cv.toBlob) cv.toBlob(function (b) { if (b) done(b); else { capToast('生成失败，请重试'); } }, 'image/png');
    else { capToast('当前浏览器不支持生成图片'); }
  }
  function onClick(e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'close') { close(); return; }
    if (act === 'timeline') { state.view = 'timeline'; state.activeId = null; state.draft = null; render(); var o = $('#timeOv'); if (o) o.scrollTop = 0; return; }
    if (act === 'new') { startCompose(); return; }
    if (act === 'open') { openLetter(el.getAttribute('data-id')); return; }
    if (act === 'preset') {
      if (!state.draft) return;
      state.draft.preset = el.getAttribute('data-preset');
      render(); return;
    }
    if (act === 'pick') {
      if (!state.draft) return;
      var key = el.getAttribute('data-key');
      var sel = state.draft.selected || {};
      if (sel[key]) delete sel[key];
      else {
        var n = Object.keys(sel).length;
        if (n >= MAX_SONGS) { capToast('最多附上 ' + MAX_SONGS + ' 首歌'); return; }
        sel[key] = 1;
      }
      state.draft.selected = sel;
      render(); return;
    }
    if (act === 'shareToggle') {
      if (!state.draft) return;
      state.draft.shareable = !state.draft.shareable;
      render(); return;
    }
    if (act === 'save') { saveDraft(); return; }
    if (act === 'reply') { startCompose(); return; }
    if (act === 'replay') {
      var cc = byId(state.activeId); if (cc) replaySongs(cc.songs || [], 0); return;
    }
    if (act === 'play') {
      var c2 = byId(state.activeId); if (c2) replaySongs(c2.songs || [], Number(el.getAttribute('data-idx')) || 0); return;
    }
    if (act === 'sharecard') {
      var c3 = byId(state.activeId); if (c3) makeShareCard(c3); return;
    }
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    ensureOverlay();
    var tries = 0;
    (function place() {
      if (injectHome()) return;
      if (tries++ < 12) setTimeout(place, 250);
    })();
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) close();
    });
    // 跨天后刷新首页日期 / 解锁状态；页面重新可见时也刷新一次
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { renderHome(); if (state.open && state.view === 'timeline') render(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.FCTime = {
    open: open, close: close, load: load, add: function (c) { var a = load(); a.push(c); save(a); renderHome(); },
    remove: function (id) { save(load().filter(function (c) { return c.id !== id; })); renderHome(); },
    state: state
  };
})();