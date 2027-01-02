/* Fluid Cloud V3.2 · 界面层 */
(function () {
  'use strict';
  var App = window.App, S = App.S, LS = App.LS;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = App.esc, fmt = App.fmt;
  var toastTimer = null;

  function toast(msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }

  /* ================= 路由 ================= */
  var views = ['home', 'search', 'pl', 'me'];
  function go(v, silent) {
    if (v === 'comm') v = 'home';
    if (views.indexOf(v) < 0) v = 'home';
    S.view = v;
    views.forEach(function (x) {
      var el = $('#v-' + x); if (el) el.classList.toggle('on', x === v);
    });
    $$('.tabbar button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
    if (v === 'pl') renderPl();
    if (v === 'me') renderMe();
    if (!silent) { try { history.replaceState(null, '', '#view=' + v); } catch (e) {} }
    window.scrollTo(0, 0);
  }

  /* ================= 首页 ================= */
  /* 歌手 / 专辑名做成链接：data-a 歌手，data-b 专辑，data-ai/data-bi 是已有 id，
     没有 id 的（QQ 源）打开时按名字反查。点链接不能触发整行播放。 */
  function aLink(s) {
    var one = String(s.artist || '').split(' / ')[0];
    return '<a class="lnk" data-a="' + esc(one) + '"' + (s.artistId ? ' data-ai="' + esc(s.artistId) + '"' : '') + '>' + esc(s.artist) + '</a>';
  }
  function bLink(s) {
    if (!s.album) return '';
    return ' · <a class="lnk" data-b="' + esc(s.album) + '"' + (s.albumId ? ' data-bi="' + esc(s.albumId) + '"' : '') +
      ' data-ba="' + esc(String(s.artist || '').split(' / ')[0]) + '">' + esc(s.album) + '</a>';
  }

  /* 行 DOM 只存 id/src，长按或点 ⋯ 时从这里取回完整歌曲对象 */
  var rowSongMap = new Map();
  function rememberSong(s) {
    if (!s || s.id == null) return;
    rowSongMap.set(String(s.src) + ':' + String(s.id), s);
    if (rowSongMap.size > 1500) rowSongMap.delete(rowSongMap.keys().next().value);
  }

  function songRow(s, i, opt) {
    opt = opt || {};
    rememberSong(s);
    return '<div class="row' + (opt.cls ? ' ' + opt.cls : '') + '" data-i="' + i + '" data-src="' + s.src + '" data-id="' + esc(s.id) + '">' +
      (opt.handle ? '<span class="fav-handle" aria-label="拖动排序">⋮⋮</span>' : '') +
      '<span class="no">' + (i + 1) + '</span>' +
      '<div class="ck">' + (s.cover ? '<img src="' + esc(s.cover) + '" loading="lazy" alt="">' : '♪') + '</div>' +
      '<div class="ri"><b>' + esc(s.name) + '</b><small>' + aLink(s) + bLink(s) +
      (s.src === 'qq' ? ' <em class="tagq">QQ</em>' : '') + '</small></div>' +
      qStatBadge(s) +
      '<span class="du">' + (s.dur ? fmt(s.dur) : '') + '</span>' +
      '<button class="row-more" data-more aria-label="更多操作">⋯</button></div>';
  }

  function qStatBadge(s) {
    if (!s || s.src !== 'qq') return '';
    if (s._blocked) return '<span class="qstat blocked">不可播</span>';
    if (s.vip === true) return '<span class="qstat vip">VIP</span>';
    if (s.paid === true) return '<span class="qstat vip">付费</span>';
    if (s.vip === false) return '<span class="qstat free">免费</span>';
    return '';
  }
  function syncQQRowState(s) {
    if (!s || s.src !== 'qq') return;
    $$('.row[data-src="qq"]').forEach(function (row) {
      if (String(row.dataset.id) !== String(s.id)) return;
      var el = row.querySelector('.qstat'); if (!el) return;
      el.className = 'qstat ' + (s._blocked ? 'blocked' : (s.vip || s.paid) ? 'vip' : 'free');
      el.textContent = s._blocked ? '不可播' : s.vip ? 'VIP' : s.paid ? '付费' : '免费';
    });
  }

  function paintServerTip() {
    var t = $('#heroTip'); if (!t) return;
    if (App.online()) { t.style.display = 'none'; return; }
    t.style.display = '';
    t.textContent = '未连接后端 · 点这里填地址（账号 / 社区 / QQ 扫码）';
  }

  function renderHome() {
    paintServerTip();
    var last = S.recent[0];
    var hi = $('#hiLast');
    if (last) {
      hi.style.display = '';
      var hiCv = last.cover ? '<img src="' + esc(last.cover) + '" alt="">' : '<span class="hi-ph" aria-hidden="true">♪</span>';
      hi.innerHTML = hiCv + '<div><small>继续听</small><b>' + esc(last.name) + '</b></div><span>▶</span>';
      hi.onclick = function () { App.playList(S.recent, 0); };
    }
    App.newSongs(12).then(function (list) {
      $('#newRow').innerHTML = list.map(function (s, i) {
        return '<div class="card sm" data-new="' + i + '"><div class="cv">' + (s.cover ? '<img src="' + esc(s.cover) + '" loading="lazy" alt="">' : '♪') +
          '<span class="pl">▶</span></div><div class="nm">' + esc(s.name) + '</div><div class="ar">' + aLink(s) + '</div></div>';
      }).join('') || '<div class="empty">新歌没取到，稍后再试</div>';
      $('#newRow').onclick = function (e) {
        var c = e.target.closest('[data-new]'); if (!c) return;
        App.playList(list, Number(c.dataset.new));
      };
    }).catch(function () { $('#newRow').innerHTML = '<div class="empty">新歌没取到（网易云接口）</div>'; });

    App.topPlaylists(12).then(function (list) {
      $('#hotPl').innerHTML = list.map(function (p) {
        return '<div class="card" data-pl="' + p.id + '"><div class="cv">' + (p.cover ? '<img src="' + esc(p.cover) + '" loading="lazy" alt="">' : '♪') +
          '<span class="cnt">' + App.bigNum(p.play) + '</span></div><div class="nm">' + esc(p.name) + '</div><div class="ar">' + p.count + ' 首</div></div>';
      }).join('');
      $('#hotPl').onclick = function (e) {
        var c = e.target.closest('[data-pl]'); if (!c) return;
        openDetail(c.dataset.pl);
      };
    }).catch(function () { $('#hotPl').innerHTML = '<div class="empty">歌单没取到，检查「我的 → 服务与接口」</div>'; });

    paintRecent();
  }

  function paintRecent() {
    var box = $('#recentBox'), sec = $('#recSec');
    if (!S.recent.length) { box.innerHTML = ''; sec.style.display = 'none'; return; }
    sec.style.display = '';
    box.innerHTML = S.recent.map(songRow).join('');
  }

  /* ================= 搜索 ================= */
  function renderTabs() {
    var r = S.search.res, st = S.search;
    var tabs = $('#srcTabs');
    var items = [
      { k: 'netease', label: '网易云', n: r.netease ? r.netease.length : null },
      { k: 'qq', label: 'QQ音乐', n: r.qq ? r.qq.length : null }
    ];
    tabs.innerHTML = items.map(function (t) {
      var on = st.src === t.k ? 'on' : '';
      var num = t.n == null ? (st.loading[t.k] ? '…' : '') : t.n;
      return '<button class="' + on + '" data-src="' + t.k + '">' + t.label +
        (num !== '' ? '<em>' + num + '</em>' : '') + '</button>';
    }).join('');
  }

  /* 搜索历史 */
  var HK = 'fc3.kwHist';
  function histGet() { try { return JSON.parse(localStorage.getItem(HK) || '[]'); } catch (e) { return []; } }
  function histPush(q) {
    var l = histGet().filter(function (x) { return x !== q; });
    l.unshift(q);
    try { localStorage.setItem(HK, JSON.stringify(l.slice(0, 10))); } catch (e) {}
  }
  function histSave(l) { try { localStorage.setItem(HK, JSON.stringify((l || []).slice(0, 10))); } catch (e) {} }
  function paintHist() {
    var h = $('#searchHist'); if (!h) return;
    var l = histGet();
    h.innerHTML = l.length
      ? l.map(function (k) {
          return '<span class="hchip"><button class="chip" data-k="' + esc(k) + '">' + esc(k) +
            '</button><button class="chip-x" data-hist-del="' + esc(k) + '" aria-label="删除这条搜索历史">×</button></span>';
        }).join('') +
        '<button class="chip clr" data-hist="clear">清空</button>'
      : '';
  }

  function paintSearch() {
    renderTabs();
    paintHist();
    var st = S.search, box = $('#searchBody');
    if (!st.q) {
      box.innerHTML = '<div class="empty">搜歌名、歌手、专辑都行。<br><b>网易云</b> 和 <b>QQ音乐</b> 两个源会一起搜，点上面的标签切换。</div>';
      return;
    }
    if (st.loading[st.src] && !(st.res[st.src] || []).length) {
      box.innerHTML = '<div class="empty">正在 ' + (st.src === 'netease' ? '网易云' : 'QQ音乐') + ' 里找「' + esc(st.q) + '」…</div>';
      return;
    }
    var list = st.res[st.src] || [];
    if (st.err[st.src] && !list.length) {
      box.innerHTML = '<div class="empty">' + esc(st.err[st.src]) + '</div>';
      return;
    }
    if (!list.length) { box.innerHTML = '<div class="empty">这个源没有结果，换个词或换下面的标签试试</div>'; return; }

    var bar = '';
    if (st.src === 'qq') {
      bar = '<div class="qtools">' +
        '<button id="qqPlayAll">▶ 播放全部</button>' +
        (st.qqMore ? '<button id="qqMore">加载更多</button>' : '') +
        '</div>';
    }
    box.innerHTML = bar + '<div class="rows">' + list.map(songRow).join('') + '</div>';
    box.onclick = function (e) {
      if (e.target.closest('#qqPlayAll')) { App.playList(list, 0); return; }
      if (e.target.closest('#qqMore')) { loadMoreQQ(); return; }
      var row = e.target.closest('.row'); if (!row) return;
      App.playList(list, Number(row.dataset.i));
    };
  }

  function dedupe(list) {
    var seen = {}, out = [];
    list.forEach(function (s) {
      var k = s.src + ':' + (s.mid || s.id);
      if (seen[k]) return;
      seen[k] = 1; out.push(s);
    });
    return out;
  }

  function doSearch(q) {
    if (!q) return;
    q = String(q).trim(); if (!q) return;
    histPush(q);
    S.search.q = q;
    S.search.res = { netease: null, qq: null };
    S.search.err = { netease: '', qq: '' };
    S.search.loading = { netease: true, qq: true };
    S.search.page = 1; S.search.qqMore = false;
    paintSearch();
    App.ncm('/cloudsearch', { keywords: q, limit: 40 }).then(function (j) {
      S.search.res.netease = (j.result && j.result.songs || []).map(App.mapNcmSong);
      S.search.loading.netease = false; paintSearch();
    }).catch(function (e) { S.search.loading.netease = false; S.search.err.netease = e.message; paintSearch(); });

    App.qqSearch(q, 40, 1).then(function (list) {
      S.search.res.qq = dedupe(list);
      S.search.loading.qq = false;
      S.search.qqMore = list.length >= 20;
      paintSearch();
    }).catch(function (e) { S.search.loading.qq = false; S.search.err.qq = e.message; paintSearch(); });
  }

  var qqMoreBusy = false;
  function loadMoreQQ() {
    if (qqMoreBusy) return;
    qqMoreBusy = true;
    S.search.page = (S.search.page || 1) + 1;
    App.qqSearch(S.search.q, 40, S.search.page).then(function (list) {
      qqMoreBusy = false;
      var merged = dedupe((S.search.res.qq || []).concat(list));
      S.search.res.qq = merged;
      S.search.qqMore = list.length >= 20;
      paintSearch();
      if (!list.length) toast('没有更多了');
    }).catch(function (e) { qqMoreBusy = false; toast(e.message); });
  }

  /* ================= 歌单 ================= */
  function plCard(p, attr) {
    return '<div class="card" data-' + attr + '="' + esc(p.id) + '"><div class="cv">' +
      (p.cover ? '<img src="' + esc(p.cover) + '" loading="lazy" alt="">' : '♪') +
      '</div><div class="nm">' + esc(p.name) + '</div><div class="ar">' + (p.count ? p.count + ' 首' : '') + '</div></div>';
  }

  var IMP_KEY = 'fc3.imported';
  function impGet() {
    try {
      var a = JSON.parse(localStorage.getItem(IMP_KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function impSave(list) {
    try { localStorage.setItem(IMP_KEY, JSON.stringify(list || [])); return true; }
    catch (e) { return false; }
  }
  function impFind(id) { return impGet().filter(function (p) { return p.id === id; })[0] || null; }
  function compactSong(s) {
    return { id: s.id, mid: s.mid, src: s.src, name: s.name, artist: s.artist || s.singer || '', album: s.album || '', cover: s.cover || s.pic || '', dur: s.dur || 0, vip: s.vip, paid: s.paid };
  }
  function localPlCard(p) {
    var cover = p.cover ? '<img src="' + esc(p.cover) + '" loading="lazy" alt="">' : '<span class="local-ic">' + esc(p.icon || '♪') + '</span>';
    return '<div class="card local-card" ' + p.attr + '><div class="cv">' + cover +
      (p.badge ? '<span class="local-badge">' + esc(p.badge) + '</span>' : '') +
      '</div><div class="nm">' + esc(p.name) + '</div><div class="ar">' + esc(p.sub || '') + '</div></div>';
  }

  function renderPl() {
    var box = $('#plBody');
    var hasQQ = !!S.qqCk, hasNCM = !!S.ncmCk;
    var fav = favs(), imps = impGet();
    var localHtml = '<div class="sec"><h3>本机歌单</h3><span class="more">保存在本机</span></div>' +
      '<div class="grid local-grid" id="localPlGrid">' +
      localPlCard({
        attr: 'data-local="fav"', id: 'fav', name: '我的收藏', icon: '♥',
        cover: (fav[0] && fav[0].cover) || '', sub: fav.length + ' 首', badge: fav.length ? String(fav.length) : ''
      }) +
      localPlCard({
        attr: 'data-local="import"', id: 'import', name: '导入歌单', icon: '+',
        sub: '网易云 / QQ 链接', badge: ''
      }) +
      imps.map(function (p) {
        return localPlCard({
          attr: 'data-imp="' + esc(p.id) + '"', id: p.id, name: p.name || '导入歌单',
          cover: p.cover || '', icon: '♪', sub: (p.songs ? p.songs.length : p.count || 0) + ' 首 · ' + (p.source === 'qq' ? 'QQ' : '网易云'),
          badge: p.source === 'qq' ? 'QQ' : '网易云'
        });
      }).join('') +
      '</div>';

    if (!hasQQ && !hasNCM) {
      box.innerHTML = localHtml + '<div class="sec"><h3>平台歌单</h3></div>' +
        '<div class="empty sm">还没登录。<br>右上角「登录」→ 扫码，<b>网易云</b> 或 <b>QQ音乐</b> 随便登一个，这里就列出你自己的歌单。</div>';
      bindPlClick(box);
      return;
    }

    var html = localHtml;
    if (hasQQ) {
      html += '<div class="sec"><h3>QQ 音乐</h3><span class="more" data-qreload="1">刷新</span></div>' +
        '<div class="grid" id="qqPlGrid"><div class="empty sm">读取你的 QQ 歌单…</div></div>';
    }
    if (hasNCM) {
      html += '<div class="sec"><h3>网易云</h3></div>' +
        '<div class="grid" id="ncmPlGrid"><div class="empty sm">读取你的网易云歌单…</div></div>';
    }
    box.innerHTML = html;
    bindPlClick(box);

    if (hasQQ) {
      App.qqPlaylists().then(function (list) {
        var g = $('#qqPlGrid'); if (!g) return;
        g.innerHTML = list.length ? list.map(function (p) { return plCard(p, 'qpl'); }).join('')
          : '<div class="empty sm">' + (list.note ? esc(list.note) : '没读到歌单：这个账号可能没有自建歌单，或登录已过期') +
            '<br><button class="btn-ghost" id="qqPlRetry" style="margin-top:10px">重新读取</button></div>';
        var rt = $('#qqPlRetry');
        if (rt) rt.onclick = function () { renderPl(); };
      }).catch(function (e) {
        var g = $('#qqPlGrid'); if (g) g.innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
      });
    }
    if (hasNCM) {
      App.myPlaylists().then(function (list) {
        var g = $('#ncmPlGrid'); if (!g) return;
        g.innerHTML = list.length ? list.map(function (p) { return plCard(p, 'pl'); }).join('')
          : '<div class="empty sm">你还没有自建歌单</div>';
      }).catch(function (e) {
        var g = $('#ncmPlGrid'); if (g) g.innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
      });
    }
  }

  function bindPlClick(box) {
    box.onclick = function (e) {
      var lf = e.target.closest('[data-local]');
      if (lf) {
        if (lf.dataset.local === 'fav') openFavDetail();
        else if (lf.dataset.local === 'import') openImportSheet();
        return;
      }
      var im = e.target.closest('[data-imp]');
      if (im) { openImportedDetail(im.dataset.imp); return; }
      var rl = e.target.closest('[data-qreload]');
      if (rl) { renderPl(); return; }
      var q = e.target.closest('[data-qpl]');
      if (q) { openQQDetail({ id: q.dataset.qpl, name: q.querySelector('.nm').textContent }); return; }
      var c = e.target.closest('[data-pl]');
      if (c) openDetail(c.dataset.pl);
    };
  }

  /* ================= 歌单详情 ================= */
  var PL_LIMIT = 8000, PL_PAGE = 500;
  var currentPl = null;

  function openDetail(id) {
    var d = $('#detail');
    currentPl = { src: 'netease', id: id, songs: [], page: 0, done: false, busy: false };
    d.classList.add('on');
    $('#dtName').textContent = '歌单'; $('#dtSub').textContent = '正在读取…';
    $('#dtArt').innerHTML = '♪'; $('#dtBg').style.backgroundImage = ''; $('#dtList').innerHTML = '';
    $('#dtCount').textContent = '0 首';
    App.playlistDetail(id).then(function (p) {
      $('#dtName').textContent = p.name;
      $('#dtSub').textContent = (p.creator || '') + (p.desc ? ' · ' + p.desc.slice(0, 60) : '');
      $('#dtArt').innerHTML = p.cover ? '<img src="' + esc(p.cover) + '" alt="">' : '♪';
      $('#dtBg').style.backgroundImage = p.cover ? 'url("' + p.cover + '")' : '';
      $('#dtCount').textContent = Math.min(p.count || 0, PL_LIMIT) + ' 首';
      loadPlPage();
    }).catch(function (e) { $('#dtSub').textContent = e.message; });
  }

  /* QQ 歌单详情：一次 100 首，滚到底继续要 */
  function openQQDetail(p) {
    var d = $('#detail');
    currentPl = { src: 'qq', id: String(p.id), songs: [], page: 1, done: false, busy: false, name: p.name || 'QQ 歌单' };
    d.classList.add('on');
    $('#dtName').textContent = p.name || 'QQ 歌单';
    $('#dtSub').textContent = 'QQ 音乐';
    $('#dtArt').innerHTML = '♪'; $('#dtBg').style.backgroundImage = ''; $('#dtList').innerHTML = '';
    $('#dtCount').textContent = '0 首';
    loadPlPage();
  }

  function openFavDetail() {
    var list = favs();
    dtStack = [];
    currentPl = { src: 'fav', id: 'fav', name: '我的收藏', songs: list.slice(), busy: false, done: true };
    var d = $('#detail');
    d.classList.add('on'); d.dataset.mode = 'fav';
    $('#dtName').textContent = '我的收藏';
    $('#dtSub').textContent = list.length ? '本机歌单 · ' + list.length + ' 首 · 拖动 ⋮⋮ 排序，松手自动保存' : '本机歌单 · 还没有收藏歌曲';
    $('#dtArt').innerHTML = list[0] && list[0].cover ? '<img src="' + esc(list[0].cover) + '" alt="">' : '<span class="fav-heart">♥</span>';
    $('#dtBg').style.backgroundImage = list[0] && list[0].cover ? 'url("' + list[0].cover + '")' : '';
    $('#dtCount').textContent = list.length + ' 首';
    $('#dtExtra').innerHTML = '<div class="local-note"><span>拖动每行左侧 ⋮⋮ 调整顺序，松手自动保存</span></div>';
    $('#dtList').innerHTML = list.length
      ? list.map(function (s, i) { return songRow(s, i, { cls: 'fav-row', handle: true }); }).join('')
      : '<div class="empty sm">还没有收藏歌曲。<br>在播放页点顶栏的 ♥ 就能收藏。</div>';
    $('#dtList').scrollTop = 0;
  }

  function openImportedDetail(id) {
    var p = impFind(id); if (!p) return;
    dtStack = [];
    currentPl = { src: 'imported', id: p.id, name: p.name || '导入歌单', cover: p.cover || '', source: p.source, sourceId: p.sourceId, songs: (p.songs || []).slice(), busy: false, done: true };
    var d = $('#detail');
    d.classList.add('on'); d.dataset.mode = 'imported';
    $('#dtName').textContent = p.name || '导入歌单';
    $('#dtSub').textContent = (p.source === 'qq' ? 'QQ 音乐' : '网易云音乐') + ' · ' + currentPl.songs.length + ' 首 · 拖动 ⋮⋮ 可排序';
    $('#dtArt').innerHTML = p.cover ? '<img src="' + esc(p.cover) + '" alt="">' : '♪';
    $('#dtBg').style.backgroundImage = p.cover ? 'url("' + p.cover + '")' : '';
    $('#dtCount').textContent = currentPl.songs.length + ' 首';
    $('#dtExtra').innerHTML = '<div class="local-note imp-note"><span>已保存在本机，可离线查看</span><button class="btn-ghost" id="impRemove">删除导入</button></div>';
    $('#dtList').innerHTML = currentPl.songs.length
      ? currentPl.songs.map(function (s, i) { return songRow(s, i, { cls: 'fav-row', handle: true }); }).join('')
      : '<div class="empty sm">这个导入歌单里没有歌曲</div>';
    $('#dtList').scrollTop = 0;
  }

  function parseImportLink(raw) {
    raw = String(raw || '').trim();
    if (!raw) return null;
    var m = raw.match(/https?:\/\/[^\s]+/i);
    var url = m ? m[0].replace(/[),.，。）]+$/, '') : raw;
    if (/^\d{5,}$/.test(url)) return { src: 'netease', id: url };
    if (/163cn\.tv|url\.cn|urlshare\.cn/i.test(url)) throw new Error('短链暂不支持，请复制 music.163.com 或 y.qq.com 的完整歌单链接');
    if (/(^|\.)qq\.com/i.test(url)) {
      var qm = url.match(/playlist\/(\d+)/i) || url.match(/[?&](?:id|disstid)=(\d+)/i);
      return qm ? { src: 'qq', id: qm[1] } : null;
    }
    if (/163\.com/i.test(url)) {
      var nm = url.match(/playlist\/(\d+)/i) || url.match(/[?&#]id=(\d+)/i) || url.match(/playlist[^\d]*(\d{5,})/i);
      return nm ? { src: 'netease', id: nm[1] } : null;
    }
    return null;
  }

  function fetchImportPlaylist(p) {
    if (p.src === 'netease') {
      return Promise.all([App.playlistDetail(p.id), App.playlistTracks(p.id, 500, 0)]).then(function (r) {
        var info = r[0] || {}, songs = (r[1] || []).slice(0, 500).map(compactSong);
        if (!songs.length) throw new Error('这个歌单没有读到歌曲（可能版权受限）');
        return { source: 'netease', sourceId: String(p.id), name: info.name || '网易云歌单', cover: info.cover || '', count: info.count || songs.length, songs: songs };
      });
    }
    var all = [], meta = { name: 'QQ 歌单', cover: '', count: 0 };
    function page(n) {
      return App.qqPlaylistSongs(String(p.id), n, 100).then(function (r) {
        if (r.name) meta.name = r.name;
        if (r.cover) meta.cover = r.cover;
        if (r.count) meta.count = r.count;
        var chunk = r.songs || [];
        all = all.concat(chunk);
        if (chunk.length >= 100 && n < 5 && all.length < 500) return page(n + 1);
        return null;
      });
    }
    return page(1).then(function () {
      var songs = all.slice(0, 500).map(compactSong);
      if (!songs.length) throw new Error('这个 QQ 歌单没有读到歌曲（可能版权受限或登录已过期）');
      return { source: 'qq', sourceId: String(p.id), name: meta.name, cover: meta.cover, count: meta.count || songs.length, songs: songs };
    });
  }

  function ensureImportSheet() {
    var s = $('#importSheet');
    if (s) return s;
    s = document.createElement('div');
    s.className = 'sheet';
    s.id = 'importSheet';
    s.innerHTML = '<div class="mask" data-close></div><div class="panel imp-panel">' +
      '<div class="ph"><div><b>导入歌单</b><small>粘贴网易云 / QQ 音乐歌单链接</small></div><button class="x" data-close>✕</button></div>' +
      '<div class="field"><label>歌单链接</label><input id="impUrl" inputmode="url" autocomplete="off" placeholder="music.163.com 或 y.qq.com 歌单链接"></div>' +
      '<div class="imp-tips">支持网易云、QQ 音乐歌单完整链接，也可以直接粘贴分享文案里的链接；导入后保存在本机，最多 500 首。</div>' +
      '<div class="rowbtns"><button class="btn-ghost" id="impCancel">取消</button><button class="btn-primary" id="impGo">导入到本机</button></div>' +
      '<div class="imp-status" id="impStatus"></div></div>';
    document.getElementById('app').appendChild(s);
    s.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]') || e.target.closest('#impCancel')) s.classList.remove('on');
    });
    $('#impGo').onclick = doImport;
    $('#impUrl').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doImport(); } });
    return s;
  }

  function openImportSheet() {
    var s = ensureImportSheet();
    var st = $('#impStatus'); if (st) { st.textContent = ''; st.className = 'imp-status'; }
    var inp = $('#impUrl'); if (inp) inp.value = '';
    var btn = $('#impGo'); if (btn) btn.disabled = false;
    s.classList.add('on');
    setTimeout(function () { var i = $('#impUrl'); if (i) i.focus(); }, 280);
  }

  function doImport() {
    var inp = $('#impUrl'), btn = $('#impGo'), st = $('#impStatus');
    var raw = inp ? inp.value.trim() : '';
    function status(msg, err) { if (st) { st.textContent = msg || ''; st.className = 'imp-status' + (err ? ' err' : ''); } }
    if (!raw) { status('先粘贴歌单链接', true); toast('先粘贴歌单链接'); return; }
    var picked;
    try { picked = parseImportLink(raw); } catch (e) { status(e.message, true); toast(e.message); return; }
    if (!picked) { status('没认出歌单链接：支持网易云 / QQ 音乐歌单链接', true); toast('没认出歌单链接'); return; }
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    status('正在读取歌单…', false);
    fetchImportPlaylist(picked).then(function (p) {
      var list = impGet().filter(function (x) { return !(x.source === p.source && String(x.sourceId) === String(p.sourceId)); });
      list.unshift({ id: 'imp_' + Date.now().toString(36), source: p.source, sourceId: p.sourceId, name: p.name, cover: p.cover, count: p.count, songs: p.songs, ts: Date.now() });
      list = list.slice(0, 12);
      if (!impSave(list)) throw new Error('本机存储空间不足，请先删除旧的导入歌单');
      var sheet = $('#importSheet'); if (sheet) sheet.classList.remove('on');
      renderPl();
      toast('已导入 · ' + p.songs.length + ' 首');
      openImportedDetail(list[0].id);
    }).catch(function (e) {
      status((e && e.message) || '导入失败', true);
      toast((e && e.message) || '导入失败');
    }).then(function () { if (btn) btn.disabled = false; });
  }

  function loadPlPage() {
    var c = currentPl;
    if (!c || c.busy || c.done) return;
    if (c.src === 'artist' || c.src === 'album' || c.src === 'fav' || c.src === 'imported') return;   /* 本机/一次取完，没有分页 */
    if (c.src === 'qq') return loadQQPlPage(c);
    if (c.songs.length >= PL_LIMIT) { c.done = true; return; }
    c.busy = true;
    App.playlistTracks(c.id, PL_PAGE, c.page * PL_PAGE).then(function (list) {
      c.busy = false;
      if (!list.length) { c.done = true; return; }
      var offset = c.songs.length;
      c.songs = c.songs.concat(list).slice(0, PL_LIMIT);
      c.page++;
      var html = list.map(function (s, i) { return songRow(s, offset + i); }).join('');
      $('#dtList').insertAdjacentHTML('beforeend', html);
      $('#dtCount').textContent = c.songs.length + ' 首' + (c.songs.length >= PL_LIMIT ? '（已限流 8000）' : '');
      if (list.length < PL_PAGE) c.done = true;
    }).catch(function () { c.busy = false; c.done = true; });
  }

  function loadQQPlPage(c) {
    c.busy = true;
    App.qqPlaylistSongs(c.id, c.page, 100).then(function (r) {
      c.busy = false;
      if (r.name) { c.name = r.name; $('#dtName').textContent = r.name; }
      if (r.cover) { $('#dtArt').innerHTML = '<img src="' + esc(r.cover) + '" alt="">'; $('#dtBg').style.backgroundImage = 'url("' + r.cover + '")'; }
      if (r.count) $('#dtSub').textContent = 'QQ 音乐 · ' + r.count + ' 首';
      var list = r.songs || [];
      if (!list.length) {
        c.done = true;
        if (!c.songs.length) {
          $('#dtList').innerHTML = '<div class="empty sm">这个歌单没读到歌（可能全是版权受限曲目，或登录已过期）<br><button class="btn-ghost" id="plRetry" style="margin-top:10px">重新读取</button></div>';
          var rt = $('#plRetry');
          if (rt) rt.onclick = function () { c.done = false; c.page = 1; loadQQPlPage(c); };
        }
        return;
      }
      var offset = c.songs.length;
      c.songs = c.songs.concat(list);
      c.page++;
      $('#dtList').insertAdjacentHTML('beforeend', list.map(function (s, i) { return songRow(s, offset + i); }).join(''));
      $('#dtCount').textContent = c.songs.length + ' 首';
      if (list.length < 100) c.done = true;
    }).catch(function (e) {
      c.busy = false; c.done = true;
      if (!c.songs.length) $('#dtList').innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
    });
  }

  /* ================= 歌手 / 专辑 ================= */
  /* 复用歌单详情浮层：同一个 #detail，靠 currentPl.src 区分模式，
     dtStack 记录「歌手 → 专辑 → 再点歌手」的层级，返回时逐层退。 */
  var dtStack = [];

  function dtSnapshot() {
    if (!currentPl) return null;
    if (currentPl.src === 'artist') return { t: 'a', name: currentPl.name, id: currentPl.id };
    if (currentPl.src === 'album') return { t: 'b', name: currentPl.name, id: currentPl.id, artist: currentPl.artist };
    return null;
  }

  function dtReset(mode) {
    var d = $('#detail');
    d.classList.add('on');
    d.dataset.mode = mode;
    $('#dtExtra').innerHTML = '';
    $('#dtList').innerHTML = '';
    $('#dtArt').innerHTML = '♪';
    $('#dtBg').style.backgroundImage = '';
    $('#dtCount').textContent = '读取中…';
    $('#dtName').textContent = '读取中…';
    $('#dtSub').textContent = '';
    $('#dtList').scrollTop = 0;
  }

  /* mode: 'root' 新开一层并清空栈；'push' 压栈；'back' 只出栈不压栈 */
  function openArtist(name, id, mode) {
    if (mode === 'root' || !mode) dtStack = [];
    else if (mode === 'push') { var sn = dtSnapshot(); if (sn) dtStack.push(sn); }
    dtReset('artist');
    currentPl = { src: 'artist', id: id || '', name: name || '歌手', artist: name || '', songs: [], busy: false, done: true };
    $('#dtName').textContent = name || '歌手';
    $('#dtSub').textContent = '正在读取歌手信息…';

    var pid = id ? Promise.resolve(id) : App.findArtistId(name).then(function (r) { return r.id; });
    pid.then(function (aid) {
      currentPl.id = aid;
      return Promise.all([
        App.artistInfo(aid),
        App.artistAlbums(aid, 30).catch(function () { return []; })
      ]);
    }).then(function (res) {
      if (!currentPl || currentPl.src !== 'artist') return;
      renderArtist(res[0], res[1]);
    }).catch(function (e) {
      if (!currentPl || currentPl.src !== 'artist') return;
      $('#dtSub').textContent = e.message;
      $('#dtCount').textContent = '—';
      $('#dtList').innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
    });
  }

  function renderArtist(info, albums) {
    $('#dtName').textContent = info.name;
    $('#dtSub').textContent = (info.musicSize ? info.musicSize + ' 首单曲' : '歌手') +
      (info.albumSize ? ' · ' + info.albumSize + ' 张专辑' : '');
    if (info.pic) {
      $('#dtArt').innerHTML = '<img src="' + esc(info.pic) + '" alt="">';
      $('#dtBg').style.backgroundImage = 'url("' + info.pic + '")';
    }
    currentPl.songs = info.songs || [];
    currentPl.name = info.name;
    $('#dtCount').textContent = currentPl.songs.length + ' 首热门';

    var ex = '';
    if (albums && albums.length) {
      ex += '<div class="sec"><h3>专辑</h3><span class="more">' + albums.length + ' 张</span></div>' +
        '<div class="albrow">' + albums.map(function (a) {
          return '<div class="alb" data-b="' + esc(a.name) + '" data-bi="' + esc(a.id) + '" data-ba="' + esc(info.name) + '">' +
            '<div class="cv">' + (a.cover ? '<img src="' + esc(a.cover) + '" loading="lazy" alt="">' : '♪') + '</div>' +
            '<div class="nm">' + esc(a.name) + '</div>' +
            '<div class="ar">' + [a.year, a.size ? a.size + ' 首' : ''].filter(Boolean).join(' · ') + '</div></div>';
        }).join('') + '</div>';
    }
    if (info.brief) ex += '<div class="abrief">' + esc(info.brief.slice(0, 240)) + '</div>';
    $('#dtExtra').innerHTML = ex;

    $('#dtList').innerHTML = currentPl.songs.length
      ? '<div class="sec"><h3>热门歌曲</h3><span class="more">点歌名直接播</span></div>' +
        currentPl.songs.map(function (s, i) { return songRow(s, i); }).join('')
      : '<div class="empty sm">这个歌手没有取到可播放的歌曲</div>';
  }

  function openAlbum(name, id, artistName, mode) {
    if (mode === 'root' || !mode) dtStack = [];
    else if (mode === 'push') { var sn = dtSnapshot(); if (sn) dtStack.push(sn); }
    dtReset('album');
    currentPl = { src: 'album', id: id || '', name: name || '专辑', artist: artistName || '', songs: [], busy: false, done: true };
    $('#dtName').textContent = name || '专辑';
    $('#dtSub').textContent = artistName || '正在读取专辑…';

    var pid = id ? Promise.resolve(id) : App.findAlbumId(name, artistName).then(function (r) { return r.id; });
    pid.then(function (bid) {
      currentPl.id = bid;
      return App.albumInfo(bid);
    }).then(function (a) {
      if (!currentPl || currentPl.src !== 'album') return;
      currentPl.name = a.name;
      currentPl.artist = a.artist || currentPl.artist;
      currentPl.songs = a.songs || [];
      $('#dtName').textContent = a.name;
      $('#dtSub').innerHTML = (a.artist
        ? '<a class="lnk" data-a="' + esc(a.artist) + '"' + (a.artistId ? ' data-ai="' + esc(a.artistId) + '"' : '') + '>' + esc(a.artist) + '</a>'
        : '') + (a.year ? ' · ' + a.year : '');
      if (a.cover) {
        $('#dtArt').innerHTML = '<img src="' + esc(a.cover) + '" alt="">';
        $('#dtBg').style.backgroundImage = 'url("' + a.cover + '")';
      }
      $('#dtCount').textContent = currentPl.songs.length + ' 首';
      $('#dtExtra').innerHTML = a.desc ? '<div class="abrief">' + esc(a.desc.slice(0, 240)) + '</div>' : '';
      $('#dtList').innerHTML = currentPl.songs.length
        ? currentPl.songs.map(function (s, i) { return songRow(s, i); }).join('')
        : '<div class="empty sm">这张专辑没有取到可播放的曲目</div>';
    }).catch(function (e) {
      if (!currentPl || currentPl.src !== 'album') return;
      $('#dtSub').textContent = e.message;
      $('#dtCount').textContent = '—';
      $('#dtList').innerHTML = '<div class="empty sm">' + esc(e.message) + '</div>';
    });
  }

  function dtBack() {
    var prev = dtStack.pop();
    if (!prev) { $('#detail').classList.remove('on'); return; }
    if (prev.t === 'a') { openArtist(prev.name, prev.id, 'back'); return; }
    openAlbum(prev.name, prev.id, prev.artist, 'back');
  }

  /* 歌手 / 专辑链接的全局点击（捕获阶段，抢在整行播放之前） */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a.lnk[data-a],a.lnk[data-b]') : null;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    var inDetail = !!el.closest('#detail');
    var mode = inDetail && currentPl && (currentPl.src === 'album' || currentPl.src === 'artist') ? 'push' : 'root';
    if (el.hasAttribute('data-a')) openArtist(el.getAttribute('data-a'), el.getAttribute('data-ai') || '', mode);
    else openAlbum(el.getAttribute('data-b'), el.getAttribute('data-bi') || '', el.getAttribute('data-ba') || '', mode);
  }, true);

  /* ================= 社区 ================= */
  var commFilter = 'all', commCache = [];

  var chatPeer = null, chatTimer = null;
  function renderFriends() {
    var box = $('#commBody');
    if (!App.user()) { box.innerHTML = '<div class="empty">登录后可加好友、私聊</div>'; return; }
    box.innerHTML = '<div class="fadd"><input id="fPhone" maxlength="11" placeholder="对方手机号"><button class="btn-primary" id="fAdd">加好友</button></div><div id="fList"><div class="empty">读取中…</div></div>';
    $('#fAdd').onclick = function () {
      var v = $('#fPhone').value.trim();
      App.friendAdd(v).then(function (j) { toast('已加上 ' + (j.friend && j.friend.nick || '')); renderFriends(); })
        .catch(function (e) { toast(e.message); });
    };
    App.friendsList().then(function (j) {
      var list = j.list || [];
      $('#fList').innerHTML = list.length
        ? list.map(function (f) {
            return '<div class="fitem" data-peer="' + f.id + '" data-nick="' + esc(f.nick) + '">' +
              '<div class="fav">' + esc((f.nick || '友').slice(0, 1)) + '</div><div><b>' + esc(f.nick) + '</b>' +
              '<small style="display:block;color:var(--dim);font-size:11px">' + esc(f.phone || '') + '</small></div></div>';
          }).join('')
        : '<div class="empty">还没有好友，上面输入对方手机号加一个</div>';
      $('#fList').onclick = function (e) {
        var it = e.target.closest('[data-peer]'); if (!it) return;
        openChat(it.dataset.peer, it.dataset.nick);
      };
    }).catch(function (e) { $('#fList').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  function openChat(peer, nick) {
    chatPeer = peer;
    $('#chatTitle').textContent = nick || '私聊';
    $('#chatSheet').classList.add('on');
    pullChat();
    clearInterval(chatTimer);
    chatTimer = setInterval(pullChat, 5000);
  }
  function pullChat() {
    if (!chatPeer) return;
    App.messagesOf(chatPeer).then(function (j) {
      var me = App.user() || {};
      var list = (j.list || []).slice().reverse();
      var box = $('#chatList');
      box.innerHTML = list.length ? list.map(function (m) {
        return '<div class="m' + (m.from === me.id ? ' me' : '') + '">' + esc(m.text) + '</div>';
      }).join('') : '<div class="empty">还没有消息，打个招呼</div>';
      box.scrollTop = box.scrollHeight;
    }).catch(function () {});
  }

  function renderPet() {
    var box = $('#petCard');
    if (!box) return;
    if (!App.user()) { box.innerHTML = ''; return; }
    App.petGet().then(function (j) {
      var p = j.pet || {};
      box.innerHTML = '<div class="pc-in"><div class="pc-av">☁️</div>' +
        '<div class="pc-main"><b>' + esc(p.name || '小云') + ' · Lv.' + (p.level || 1) + '</b>' +
        '<small>经验 ' + (p.exp || 0) + '/' + (p.next_exp || 100) + '</small>' +
        '<div class="pc-bars"><div class="pc-bar" title="饱食"><i style="width:' + (p.hunger || 0) + '%"></i></div>' +
        '<div class="pc-bar" title="心情"><i style="width:' + (p.mood || 0) + '%"></i></div></div></div>' +
        '<div class="pc-btns"><button data-pet="feed">喂一口</button><button data-pet="play">陪它玩</button></div></div>';
      box.onclick = function (e) {
        var b = e.target.closest('[data-pet]');
        if (!b) return;
        b.disabled = true;
        App.petAct(b.dataset.pet).then(function () { renderPet(); toast(b.dataset.pet === 'feed' ? '它吃饱啦' : '它开心了一点'); })
          .catch(function (err) { b.disabled = false; toast(err.message); });
      };
    }).catch(function () { box.innerHTML = ''; });
  }

  function renderComm() {
    if (!document.getElementById('commBody')) return;
    var me = App.user();
    $('#commSub').textContent = App.online()
      ? '所有注册用户共享一条时间线：发一首歌 + 一句话，别人点赞、点进去就能直接听。'
      : '未连接后端：现在是本机社区。连上后端（我的 → 服务与接口）后，同一后端的用户都能看到彼此。';
    $('#btnCommAuth').textContent = me ? ('已登录 · ' + me.nickname) : '登录 / 注册';
    $('#btnCommAuth').style.display = me ? 'none' : '';
    var box = $('#commBody');
    if (commFilter === 'friends') { renderFriends(); renderPet(); return; }
    box.innerHTML = '<div class="empty">读取中…</div>';
    App.commList(commFilter).then(function (list) {
      commCache = list;
      paintComm();
    }).catch(function () { box.innerHTML = '<div class="empty">社区读取失败</div>'; });
    renderPet();
  }

  function paintComm() {
    var me = App.user();
    var list = commCache;
    var box = $('#commBody');
    if (!list.length) {
      box.innerHTML = '<div class="empty">' + (commFilter === 'mine' ? '你还没发过，点「发一条」' : '还没有动态，做第一个') + '</div>';
      return;
    }
    box.innerHTML = list.map(function (p) {
      var initial = esc((p.name || '匿').slice(0, 1));
      var col = p.color || '#7280ff';
      var song = p.song ? '<div class="psong" data-play="' + esc(p.id) + '">' +
        '<div class="pc">' + (p.song.cover ? '<img src="' + esc(p.song.cover) + '" loading="lazy" alt="">' : '♪') + '<i>▶</i></div>' +
        '<div class="pi"><b>' + esc(p.song.name) + '</b><small>' + esc(p.song.artist || '') + (p.song.src === 'qq' ? ' · QQ' : '') + '</small></div></div>' : '';
      return '<article class="post" data-id="' + esc(p.id) + '">' +
        '<div class="pa" style="background:' + col + '">' + initial + '</div>' +
        '<div class="pb"><div class="pt"><b>' + esc(p.name) + '</b><small>' + App.ago(p.ts) + '</small></div>' +
        '<div class="px">' + esc(p.text) + '</div>' + song +
        '<div class="pfoot"><button class="lk' + (p.liked ? ' on' : '') + '" data-like="' + esc(p.id) + '">' + (p.liked ? '♥' : '♡') + ' <em>' + (p.likes || 0) + '</em></button>' +
        (p.mine ? '<button class="dl" data-del="' + esc(p.id) + '">删除</button>' : '') + '</div></div></article>';
    }).join('');
  }

  function openComposer() {
    var me = App.user();
    if (!me) { openAuth('reg'); toast('先注册一个账号'); return; }
    var cur = App.current();
    $('#cpSong').innerHTML = cur
      ? '<div class="cpsong"><div class="pc">' + (cur.cover ? '<img src="' + esc(cur.cover) + '" alt="">' : '♪') + '</div>' +
        '<div class="pi"><b>' + esc(cur.name) + '</b><small>' + esc(cur.artist) + '</small></div>' +
        '<span class="ok">已附带</span></div>'
      : '<div class="cpsong off"><div class="pc">♪</div><div class="pi"><b>没有正在播放的歌</b><small>发纯文字也可以</small></div></div>';
    $('#cpText').value = '';
    $('#composer').classList.add('on');
    setTimeout(function () { $('#cpText').focus(); }, 260);
  }

  /* ================= 播放器 ================= */
  var TINT = {}, page = 0, lastPanel = 'lyr', activePanel = 'lyr';
  var lyrSet = (function () {
    var d = { fontSize: 21, offset: 0, trans: true, roma: false, v: 3 };
    try {
      var saved = JSON.parse(localStorage.getItem('fc3.lyrset') || '{}') || {};
      Object.assign(d, saved);
      if (saved.v !== 3) {
        /* V11 录屏风默认展示翻译；迁移一次，用户之后的手动选择仍会保存 */
        if (saved.v < 3) d.trans = true;
        d.v = 3;
        try { localStorage.setItem('fc3.lyrset', JSON.stringify(d)); } catch (e) {}
      }
    } catch (e) {}
    return d;
  })();
  function saveLyrSet() { try { localStorage.setItem('fc3.lyrset', JSON.stringify(lyrSet)); } catch (e) {} }
  function applyLyrFont() { var tr = lyrTrackEl(); if (tr) tr.style.setProperty('--lyr-font', lyrSet.fontSize + 'px'); }
  function popMini() {
    var m = document.getElementById('mini');
    if (!m) return;
    m.classList.remove('v4in');
    void m.offsetWidth;
    m.classList.add('v4in');
  }

  function wide() { return window.innerWidth >= 820; }
  function openPlayer() {
    $('#player').classList.add('on');
    document.body.classList.add('player-open');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      lyrPlaced = false;
      paintLyric(App.audio.currentTime || 0);
    });
  }
  function closePlayer() { $('#player').classList.remove('on'); document.body.classList.remove('player-open'); document.body.style.overflow = ''; }

  function setPage(n) {
    page = Math.max(0, Math.min(1, n));
    $('#pPages').style.transform = 'translateX(' + (-page * 50) + '%)';
    $$('#pDots i').forEach(function (d, i) { d.classList.toggle('on', i === page); });
    var pl0 = $('#player');
    if (pl0) pl0.classList.toggle('page1', page === 1);
    var bt0 = document.querySelector('.badge-tip'); if (bt0) bt0.hidden = true;
    var foot = $('#pFoot');
    if (foot) foot.classList.toggle('hidden', page === 1);
    if (page === 1) {
      requestAnimationFrame(function () {
        lyrPlaced = false;
        paintLyric(App.audio.currentTime || 0);
      });
    }
  }

  /* 歌词 / 评论 面板切换（同一页内） */
  function switchPanel(panel) {
    activePanel = panel; lastPanel = panel;
    var lyr = $('#slideLyr'), cmt = $('#slideCmt');
    /* 歌词层只隐藏视觉，不用 display:none 卸载，避免 AMLL 尺寸归零后清空行、切回再重排闪屏 */
    if (lyr) lyr.hidden = false;
    if (cmt) cmt.hidden = panel !== 'cmt';
    var head = $('#lyrHead');
    if (head) head.style.display = panel === 'lyr' ? '' : 'none';
    var pl = $('#player');
    if (pl) pl.classList.toggle('is-cmt', panel === 'cmt');
    if (panel === 'cmt') paintCmtNow(App.audio.currentTime || 0);
    var bt = document.querySelector('.badge-tip'); if (bt) bt.hidden = true;
    $$('#pSeg .seg-btn').forEach(function (b) {
      b.classList.toggle('on', b.dataset.panel === panel);
    });
    if (panel === 'lyr') {
      requestAnimationFrame(function () {
        if (page === 1) paintLyric(App.audio.currentTime || 0);
      });
    }
  }

  /* 取色失败时只用中性灰，不用随机色相，避免切歌时出现与当前专辑无关的颜色。 */
  var NEUTRAL_TINT = { c1: 'rgb(116,120,136)', c2: 'rgb(146,149,162)', glow: 'rgba(146,149,162,.35)' };
  function neutralTint() {
    return { c1: NEUTRAL_TINT.c1, c2: NEUTRAL_TINT.c2, glow: NEUTRAL_TINT.glow, neutral: true };
  }

  function tintFrom(url) {
    if (!url) return Promise.resolve(null);
    if (TINT[url]) return Promise.resolve(TINT[url]);
    var tries = [url];
    if (/^https?:\/\//.test(url)) tries.push('https://images.weserv.nl/?url=' + encodeURIComponent(url));
    if (App.relay && App.relay()) tries.push(App.relay() + '/api/img?u=' + encodeURIComponent(url));

    function pick(el) {
      var c = document.createElement('canvas'), n = 16;
      c.width = n; c.height = n;
      var x = c.getContext('2d');
      x.drawImage(el, 0, 0, n, n);
      var d = x.getImageData(0, 0, n, n).data;
      var r = 0, g = 0, b = 0, best = null, bestL = -1;
      for (var i = 0; i < d.length; i += 4) {
        var R = d[i], G = d[i + 1], B = d[i + 2];
        r += R; g += G; b += B;
        var L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        if (L > bestL) { bestL = L; best = [R, G, B]; }
      }
      var k = d.length / 4;
      var avg = [Math.round(r / k), Math.round(g / k), Math.round(b / k)];
      return { c1: 'rgb(' + avg.join(',') + ')', c2: 'rgb(' + best.join(',') + ')', glow: 'rgba(' + best.join(',') + ',.5)' };
    }

    return new Promise(function (resolve) {
      var i = 0;
      function attempt() {
        if (i >= tries.length) { resolve(neutralTint()); return; }
        var src = tries[i++];
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () {
          var t = null;
          try { t = pick(img); } catch (e) { t = null; }
          if (t) { TINT[url] = t; resolve(t); } else attempt();
        };
        img.onerror = attempt;
        img.src = src;
      }
      attempt();
    });
  }

  /* 播放主封面按高分屏取较大尺寸；列表/背景模糊/歌词小图仍走缩略图省流。
     已带网易云 imageView 处理协议的 URL 不覆盖；QQ 等其他源原样返回。 */
  function hiResCover(u, size) {
    if (!u || !/(^|\.)music\.126\.net$/.test((function () { try { return new URL(u, location.href).hostname; } catch (e) { return ''; } })())) return u;
    try {
      var url = new URL(u, location.href);
      if (/[?&]imageView=/.test(url.search)) return u;
      var sz = String(size || 800);
      url.searchParams.set('param', sz + 'y' + sz);
      return url.toString();
    } catch (e) { return u; }
  }

  var paintSeq = 0;
  var bgFadeTimer = 0;

  /* 快速切歌时，先把仍在淡入的下一张底图落成当前底图，避免叠出多层封面。 */
  function settleBgOverlay(bg) {
    var pending = bg && bg.querySelector('.pbg-x');
    if (!pending) return false;
    bg.style.backgroundImage = pending.style.backgroundImage;
    if (pending.getAttribute('data-cover')) bg.setAttribute('data-cover', pending.getAttribute('data-cover'));
    if (pending.parentNode) pending.parentNode.removeChild(pending);
    return true;
  }

  function paintSong(s) {
    var seq = ++paintSeq;
    var pl = $('#player');
    $('#pTitle').textContent = s.name;
    var pOne = String(s.artist || '').split(' / ')[0];
    $('#pArtist').innerHTML = '<a class="lnk" data-a="' + esc(pOne) + '"' +
      (s.artistId ? ' data-ai="' + esc(s.artistId) + '"' : '') + '>' + esc(s.artist) + '</a>';
    var img = $('#pArtImg'), art = $('#pArt');
    var coverURL = s.cover ? hiResCover(s.cover, 800) : '';
    art.classList.toggle('noimg', !s.cover);
    art.classList.remove('art-in');
    if (s.cover) {
      /* 新封面先离屏加载，旧图保持可见，加载完再原位切换，切歌不出现空白闪一下 */
      var coverReq = seq;
      var pre = new Image();
      pre.onload = function () {
        if (coverReq !== paintSeq) return;
        img.src = coverURL;
        art.classList.remove('noimg');
        img.classList.remove('cover-swap');
      };
      pre.onerror = function () {
        if (coverReq !== paintSeq) return;
        art.classList.add('noimg');
      };
      pre.src = coverURL;
      if (pre.complete && pre.naturalWidth) pre.onload();
      if (img.getAttribute('src') === coverURL && img.complete && img.naturalWidth) art.classList.remove('noimg');
    } else {
      img.removeAttribute('src');
      img.classList.remove('cover-swap');
    }

    paintBadges('');
    /* 同步歌词屏顶部小封面条 */
    var lhT = $('#lhTitle'), lhA = $('#lhArtist'), lhImg = $('#lhArtImg'), lhArt = $('#lhArt');
    if (lhT) lhT.textContent = s.name;
    if (lhA) lhA.textContent = s.artist;
    if (lhArt) lhArt.classList.toggle('noimg', !s.cover);
    if (lhImg) { if (s.cover) lhImg.src = s.cover; else lhImg.removeAttribute('src'); }
    /* 自动/手动切歌时保持用户当前所在页，避免从歌词页被横滑弹回封面造成整屏闪动 */
    if (!pl.classList.contains('on')) setPage(0);

    var bg = $('#pBg');
    var blobsWrap = $('#pBlobs');
    var blobEls = $$('#pBlobs i');
    var wash = $('#pWash');
    pl.classList.add('glow');

    /* 同一张封面（同专辑连播）不重播背景过渡；若首次取色尚未落定则补上。 */
    if (bg && coverURL && bg.getAttribute('data-cover') === coverURL && !bg.querySelector('.pbg-x')) {
      if (bg.getAttribute('data-tint') !== '1') {
        tintFrom(s.cover).then(function (t) {
          if (seq !== paintSeq) return;
          applyPalette(t);
          if (!t.neutral) addWash(t);
        });
      }
      return;
    }

    /* 先把上一首的光晕淡出，新的色块和光晕等底图交叉淡化完成后再一起进场。 */
    if (wash) {
      Array.prototype.forEach.call(wash.querySelectorAll('.wl'), function (old) {
        old.classList.remove('in');
        old.classList.add('out');
        setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, 260);
      });
    }
    clearTimeout(bgFadeTimer);
    if (bg) {
      bg.removeAttribute('data-tint');
      settleBgOverlay(bg);
    }

    function applyPalette(t) {
      t = t || neutralTint();
      pl.style.setProperty('--c1', t.c1);
      pl.style.setProperty('--c2', t.c2);
      pl.style.setProperty('--glow', t.glow);
      if (bg) {
        if (t.neutral) bg.removeAttribute('data-tint');
        else bg.setAttribute('data-tint', '1');
      }
    }

    function addWash(t) {
      if (!wash || !t) return;
      var layer = document.createElement('div');
      layer.className = 'wl';
      layer.style.background = 'radial-gradient(120% 80% at 18% 0%, ' + t.c1 + ' 0%, transparent 62%),' +
        'radial-gradient(100% 70% at 92% 100%, ' + t.c2 + ' 0%, transparent 66%)';
      wash.appendChild(layer);
      requestAnimationFrame(function () { layer.classList.add('in'); });
      setTimeout(function () { if (layer.parentNode) layer.parentNode.removeChild(layer); }, 1500);
    }

    function updateBlobs(url, fadeIn) {
      if (!blobsWrap) return;
      blobEls.forEach(function (b) { b.style.backgroundImage = url ? 'url("' + url + '")' : ''; });
      if (fadeIn) {
        void blobsWrap.offsetWidth;
        blobsWrap.classList.remove('bg-swap');
      }
    }

    if (!s.cover) {
      if (bg) {
        bg.style.backgroundImage = '';
        bg.removeAttribute('data-cover');
        bg.classList.remove('bg-in');
      }
      if (blobsWrap) blobsWrap.classList.remove('bg-swap');
      updateBlobs('', false);
      applyPalette(neutralTint());
      return;
    }

    var pendingTint = tintFrom(s.cover);
    var firstCover = !bg || !bg.getAttribute('data-cover');
    var bgImg = new Image();

    function commitNewCover(url) {
      if (seq !== paintSeq) return;
      if (firstCover) {
        bg.style.backgroundImage = 'url("' + url + '")';
        bg.setAttribute('data-cover', coverURL);
        bg.classList.add('bg-in');
        updateBlobs(url, false);
        pendingTint.then(function (t) {
          if (seq !== paintSeq) return;
          applyPalette(t);
          addWash(t);
        });
        return;
      }

      /* 旧底图保持不动；新封面放在 #pBg 内部的子层上淡入，滤镜与漂移完全同步。 */
      var overlay = document.createElement('div');
      overlay.className = 'pbg-x';
      overlay.style.backgroundImage = 'url("' + url + '")';
      overlay.setAttribute('data-cover', coverURL);
      bg.appendChild(overlay);
      if (blobsWrap) blobsWrap.classList.add('bg-swap');
      void overlay.offsetWidth;
      overlay.classList.add('on');
      bgFadeTimer = setTimeout(function () {
        if (seq !== paintSeq) return;
        var pending = bg.querySelector('.pbg-x');
        bg.style.backgroundImage = 'url("' + url + '")';
        bg.setAttribute('data-cover', coverURL);
        if (pending && pending.parentNode) pending.parentNode.removeChild(pending);
        updateBlobs(url, true);
        pendingTint.then(function (t) {
          if (seq !== paintSeq) return;
          applyPalette(t);
          addWash(t);
        });
      }, 600);
    }

    bgImg.onload = function () { commitNewCover(coverURL); };
    bgImg.onerror = function () { commitNewCover(s.cover); };
    bgImg.src = coverURL;
  }

  function paintBadges(extra) {
    var s = App.current(); if (!s) return;
    var b = [];
    var q = (window.FCQuality && FCQuality.badge) ? FCQuality.badge(S.br || 0, s.src) : (S.br ? (S.br >= 320 ? 'HQ极高' : Math.round(S.br / 1000) + 'kbps') : 'HQ极高');
    b.push('<span class="bg" data-badge="q">' + esc(q) + '</span>');
    var lyc = s.src === 'qq' ? 'Vkeys·LRC' : '网易云·LRC';
    var hasLrc = cleanLyric(App.lyric()).length > 0;
    b.push('<span class="bg lyric-src" data-badge="l"' + (hasLrc ? '' : ' style="display:none"') + '><svg viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>' + esc(lyc) + '</span>');
    if (s.src === 'qq') {
      if (S.blocked || s._blocked) b.push('<span class="bg danger">不可播</span>');
      else if (S.trial) b.push('<span class="bg warn">' + (s.paid && !s.vip ? '付费' : 'VIP') + '</span>');
      else if (s.vip === true) b.push('<span class="bg member">VIP · 会员</span>');
      else if (s.paid === true) b.push('<span class="bg warn">付费</span>');
      else if (s.vip === false) b.push('<span class="bg free">免费</span>');
    }
    if (extra && !(s.src === 'qq' && (S.blocked || s._blocked))) b.push('<span class="bg warn">' + esc(extra) + '</span>');
    var box = $('#pBadges');
    var html = b.join('');
    // meta 事件可能高频到达；徽章内容没变时不要重建 DOM，避免播放页局部闪烁。
    if (box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
  }

  /* 徽章点开：展示音质 / 歌词源详情 */
  function initBadgeTip() {
    var box = $('#pBadges'); if (!box || box.dataset.tip) return;
    box.dataset.tip = '1';
    var tip = document.createElement('div');
    tip.className = 'badge-tip'; tip.hidden = true;
    document.body.appendChild(tip);
    box.addEventListener('click', function (e) {
      var el = e.target.closest('.bg[data-badge]');
      if (!el) { tip.hidden = true; return; }
      var s = App.current() || {};
      var k = el.dataset.badge;
      if (k === 'q') {
        if (window.FC2027 && FC2027.openQualitySheet) { tip.hidden = true; FC2027.openQualitySheet(); return; }
        var br = (S && S.br) ? Math.round(S.br / 1000) + ' kbps' : '未知码率';
        tip.innerHTML = '<b>' + (S && S.br >= 320 ? '极高音质' : '标准音质') + '</b>' +
          '<p>码率 ' + br + ' · 音源 ' + (s.src === 'qq' ? 'QQ 音乐' : '网易云音乐') + '</p>';
      } else {
        tip.innerHTML = '<b>逐行 LRC 歌词</b><p>来源 ' + (s.src === 'qq' ? 'Vkeys 接口' : '网易云 /lyric') + '，支持翻译与罗马音</p>';
      }
      tip.hidden = false;
      var r = el.getBoundingClientRect();
      tip.style.top = (r.bottom + 8) + 'px';
      var w = tip.offsetWidth || 220;
      tip.style.left = Math.max(10, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 10)) + 'px';
    });
    document.addEventListener('pointerdown', function (e) {
      if (!tip.hidden && !e.target.closest('#pBadges')) tip.hidden = true;
    });
  }

  function paintTime(t, d) {
    if (S.trial && S.cap) {
      d = Math.min(d || S.cap, S.cap);
      t = Math.max(0, Math.min(t, S.cap));
    }
    $('#tNow').textContent = fmt(t);
    $('#tAll').textContent = fmt(d);
    var pct = d ? (t / d) * 100 : 0;
    $('#seekFill').style.width = pct + '%';
    $('#seekKnob').style.left = pct + '%';
    $('#miniProg').style.width = pct + '%';
    if (page === 1 || wide()) paintLyric(t);
    paintCmtNow(t);
  }

  var pendingQQPlay = -1;
  var lyrItems = [];
  var lastLyrIdx = -2;
  var lyrCur = 0, lyrKey = '', lyrPauseUntil = 0, lyrDragging = false, lyrPlaced = false;

  function lyrTrackEl() { return $('#lyrTrack'); }

  /* 把当前行平滑对齐到歌词区中线；instant 用于首次进屏直接落位 */
  function lyrAlign(el, instant) {
    var box = $('#lyrBox'), track = lyrTrackEl();
    if (!box || !track || !el) return;
    var boxH = box.clientHeight;
    var maxY = Math.max(0, track.scrollHeight - boxH);
    var want = el.offsetTop - boxH * 0.34;
    lyrCur = Math.max(0, Math.min(want, maxY));
    var ty = (-lyrCur).toFixed(2);
    // timeupdate 约每秒触发多次；目标位移真的没变时不重复写 transform，避免合成抖动。
    if (!instant && track.dataset.alignY === ty && track.dataset.alignInstant === '0') return;
    track.dataset.alignY = ty;
    track.dataset.alignInstant = instant ? '1' : '0';
    track.style.transition = instant ? 'none' : 'transform .6s cubic-bezier(.25,.8,.3,1)';
    track.style.transform = 'translate3d(0,' + ty + 'px,0)';
  }

  /* 末尾制作名单：只匹配“关键词 + 冒号”的整行，且支持“混音/母带”“音乐统筹”“人声编辑”等复合署名。 */
  var LYRIC_CREDIT = /^(作词|填词|作曲|谱曲|词曲|编曲|制作人|音乐制作人|音乐制作|制作|监制|总监制|音乐监制|出品人|出品|发行公司|发行|版权|厂牌|企划|音乐企划|统筹|音乐统筹|策划|总策划|营销|营销推广|宣发|人声编辑|编辑|混音师|混音工程师|混音|母带工程师|母带处理|母带|录音棚|录音室|录音工程师|录音师|录音|木吉他|电吉他|吉他|贝斯|鼓组|架子鼓|鼓|键盘|钢琴|弦乐编写|弦乐|和声编写|和声演唱|和声|配唱制作人|配唱|人声指导|人声录音|人声|封面设计|视觉设计|设计|美术|插画师|插画|摄影|导演|Midi\s*program|Program|Co-?Producer|Producer|Composer|Lyricist|Arranger|Mixing\s*Engineer|Mixing|Mastering\s*Engineer|Mastering|Recording|Vocals|Vocal|Cover\s*Design|Designer|Artwork|OP|SP|词|曲)\s*(?:\/[^:：\n]{0,16})?\s*[:：]/i;
  function isPlaceholderLyric(text) {
    var n = String(text || '').normalize('NFKC').toLowerCase()
      .replace(/[\s\.,!?;:，。！？；：、~～…\-—_()（）\[\]【】"'’“”|/\\]+/g, '');
    if (!n) return true;
    if (/^(暂无歌词|歌词暂无|暂无歌词文本|歌词加载中|纯音乐|器乐|轻音乐)$/.test(n)) return true;
    if (/^纯音乐(?:请)?(?:尽情)?欣赏(?:它吧)?$/.test(n)) return true;
    if (n.indexOf('纯音乐') !== -1 && n.indexOf('欣赏') !== -1 && n.length <= 30) return true;
    return /^(?:no)?instrumental(?:music)?(?:please enjoy)?$/.test(n) ||
      /^nolyric(?:text)?$/.test(n);
  }
  function cleanLyric(raw) {
    var out = [], last = '';
    (raw || []).forEach(function (l) {
      var t = String((l && l.s) || '').trim();
      if (!t || isPlaceholderLyric(t)) return;
      if (LYRIC_CREDIT.test(t)) return;
      if (t === last) return;
      last = t;
      out.push({ t: l.t, s: t, tr: l.tr || '', ro: l.ro || '', w: Array.isArray(l.w) ? l.w : null });
    });
    return out;
  }

  /* V11.5：读当前歌词行 / 复制歌词（AMLL 模式下没有 .lrc-line DOM 也能取到） */
  function currentLyricLine() {
    var list = cleanLyric(App.lyric());
    if (!list.length) return '';
    var eff = (App.audio.currentTime || 0) - lyrSet.offset / 1000;
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].t <= eff) idx = i; else break; }
    if (idx < 0) idx = 0;
    return list[idx] ? list[idx].s : '';
  }
  function formatLrcTime(sec) {
    var n = Math.max(0, Number(sec) || 0);
    var m = Math.floor(n / 60);
    var s = Math.floor(n % 60);
    var cs = Math.floor((n * 100) % 100);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
  }
  function lyricLrcText() {
    var list = cleanLyric(App.lyric());
    if (!list.length) return '';
    return list.map(function (l) {
      return '[' + formatLrcTime(l.t) + ']' + String(l.s || '').replace(/[\r\n]+/g, ' ');
    }).join('\n').slice(0, 40000);
  }
  function copyText(text) {
    text = String(text || '');
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    if (!ok) throw new Error('copy failed');
  }
  window.LiutiLyric = {
    currentLine: currentLyricLine,
    lrcText: lyricLrcText,
    copyText: copyText,
    copyCurrent: function () { var t = currentLyricLine(); return t ? copyText(t).then(function () { return t; }) : Promise.reject(new Error('empty')); }
  };

  /* 三态景深：on 当前行 / near 邻行 / far 其余，class 切换由 CSS 过渡，不每帧写景深变量 */
  function paintLyric(t) {
    var list = cleanLyric(App.lyric());
    var box = $('#lyrBox'), track = lyrTrackEl();
    if (!box || !track) return;
    var lyricLoading = !!(App.S && App.S.lyricLoading);
    if (!list.length && lyricLoading) return;
    var lrcBadge = $('#pBadges .lyric-src');
    if (lrcBadge) lrcBadge.style.display = list.length ? '' : 'none';
    if (list.length && window.AMLLBridge && window.AMLLBridge.available()) {
      window.AMLLBridge.render(list, App.audio.currentTime || 0, {
        trans: !!lyrSet.trans,
        roma: !!lyrSet.roma
      });
      return;
    }
    if (window.AMLLBridge) window.AMLLBridge.clear();
    applyLyrFont();
    if (!list.length) {
      if (lyrKey !== 'empty') {
        track.innerHTML = '<div class="lyric-message-container"><span class="message-text">纯音乐，请欣赏</span></div>';
        track.style.transition = 'none';
        track.style.transform = 'translate3d(0,0,0)';
        lyrKey = 'empty'; lyrItems = []; lastLyrIdx = -2; lyrCur = 0; lyrPlaced = false;
      }
      return;
    }
    var key = list.length + '|' + (list[0] && list[0].s) + '|' + (list[list.length - 1] && list[list.length - 1].s) +
      '|' + (lyrSet.trans ? 'T' : '') + (lyrSet.roma ? 'R' : '');
    if (lyrKey !== key) {
      track.innerHTML = list.map(function (l) {
        var sub = '';
        if (lyrSet.roma && l.ro && l.ro !== l.s && l.ro !== l.tr) sub += '<div class="content-sub ro">' + esc(l.ro) + '</div>';
        if (lyrSet.trans && l.tr && l.tr !== l.s) sub += '<div class="content-sub tr">' + esc(l.tr) + '</div>';
        var body;
        if (l.w && l.w.length) {
          body = l.w.map(function (w) {
            return '<span class="yrc-word" data-wt="' + w.t + '" data-wd="' + w.d + '">' + esc(w.s) + '</span>';
          }).join('');
        } else {
          body = esc(l.s || '♪');
        }
        return '<div class="lrc-line' + (l.w && l.w.length ? ' is-yrc' : '') + '" data-t="' + l.t + '"><div class="content"><span class="content-text">' + body + '</span>' + sub + '</div></div>';
      }).join('');
      lyrItems = $$('#lyrTrack .lrc-line');
      lyrKey = key; lastLyrIdx = -2; lyrCur = 0; lyrPlaced = false;
      track.style.transition = 'none';
      track.style.transform = 'translate3d(0,0,0)';
      track.dataset.alignY = '';
      track.classList.remove('lyr-in');
    }
    var eff = t - lyrSet.offset / 1000;
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].t <= eff) idx = i; else break; }
    if (idx !== lastLyrIdx) {
      lastLyrIdx = idx;
      lyrItems.forEach(function (el, j) {
        el.classList.toggle('on', j === idx);
        el.classList.toggle('near', j !== idx && Math.abs(j - idx) === 1);
        el.classList.toggle('far', j !== idx && Math.abs(j - idx) > 1);
        el.classList.toggle('past', j < idx);
      });
    }
    if (idx >= 0 && lyrItems[idx] && !lyrDragging && Date.now() >= lyrPauseUntil) {
      lyrAlign(lyrItems[idx], !lyrPlaced);
      lyrPlaced = true;
    }
  }

  /* 歌词区手势：跟手拖动，松手 2.2s 后自动回到当前行 */
  var lyrDragReturnTimer = 0;
  function initLyricDrag() {
    var box = $('#lyrBox');
    if (!box || box.dataset.dg) return;
    box.dataset.dg = '1';
    box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    var startY = 0, baseY = 0, active = false, moved = false;
    box.addEventListener('pointerdown', function (e) {
      if (box.classList.contains('amll-on')) return;
      startY = e.clientY; baseY = lyrCur; active = true; moved = false;
    });
    box.addEventListener('pointermove', function (e) {
      if (!active) return;
      var dy = e.clientY - startY;
      if (!moved && Math.abs(dy) < 8) return;
      moved = true; lyrDragging = true;
      clearTimeout(lyrDragReturnTimer);
      var track = lyrTrackEl();
      var maxY = Math.max(0, track.scrollHeight - box.clientHeight);
      lyrCur = Math.max(0, Math.min(baseY - dy, maxY));
      track.dataset.alignY = 'drag';
      track.style.transition = 'none';
      track.style.transform = 'translate3d(0,' + (-lyrCur).toFixed(2) + 'px,0)';
    });
    function up() {
      if (!active) return;
      active = false;
      if (moved) {
        lyrDragging = false;
        window.__lyrDragEndAt = Date.now();
        lyrPauseUntil = Date.now() + 2500;
        clearTimeout(lyrDragReturnTimer);
        lyrDragReturnTimer = setTimeout(function () {
          if (page === 1) paintLyric(App.audio.currentTime || 0);
        }, 2520);
      }
    }
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('pointerleave', up);
  }

  function fmtCommentTime(ms) {
    if (!ms) return '';
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    var y = d.getFullYear(), now = new Date().getFullYear();
    var md = p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    return (y === now ? '' : y + '-') + md;
  }

  function paintCmtNow(t) {
    var el = $('#cmtNow'), txt = $('#cmtNowTxt');
    if (!el || !txt) return;
    if (page !== 1 || activePanel !== 'cmt') return;
    var list = cleanLyric(App.lyric());
    if (!list.length) { el.hidden = true; return; }
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].t <= t) idx = i; else break; }
    if (idx < 0) { el.hidden = true; return; }
    var s = list[idx].s || '';
    if (txt.textContent !== s) txt.textContent = s;
    el.hidden = false;
  }

  function paintComments(d) {
    var box = $('#cmtBox');
    var total = d.total ? App.bigNum(d.total) : 0;
    $('#cmtN').textContent = total;
    var segN = $('#segCmtN'); if (segN) segN.textContent = total;
    if (d.loading) { box.innerHTML = '<div class="comment-state"><span>评论加载中…</span></div>'; return; }
    if (!d.list.length) {
      var cur = App.current() || {};
      box.innerHTML = '<div class="comment-state"><span>' + (cur.src === 'qq'
        ? 'QQ 音乐这边没有评论数据；同名歌在网易云版的评论区里'
        : '这首歌还没有评论，去网易云抢个沙发') + '</span></div>';
      return;
    }
    box.innerHTML = d.list.map(function (c) {
      var avatar = c.avatar
        ? '<img src="' + esc(c.avatar) + '" loading="lazy" referrerpolicy="no-referrer" alt="">'
        : '<span class="avatar-fallback">' + esc(String(c.name || '♪').slice(0, 1)) + '</span>';
      var time = c.time ? '<span class="comment-time">' + fmtCommentTime(c.time) + '</span>' : '';
      var likes = c.likes ? '<span class="liked-count"><svg viewBox="0 0 24 24"><path d="M7 10v12H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1h3zm2 0 4.8-8.4A1.8 1.8 0 0 1 17 2.8V7h4.1a2 2 0 0 1 1.9 2.5l-1.8 6A2 2 0 0 1 19.3 18H9V10z"/></svg>' + App.bigNum(c.likes) + '</span>' : '';
      return '<article class="comment-item"><div class="avatar">' + avatar + '</div>' +
        '<div class="comment-body"><div class="comment-meta"><div class="comment-user"><span class="nickname">' + esc(c.name) + '</span></div></div>' +
        '<div class="comment-content"><span>' + esc(c.text) + '</span></div>' +
        '<div class="comment-actions">' + time + likes + '</div></div></article>';
    }).join('');
  }

  function showPanel(which, silent) {
    switchPanel(which === 'cmt' ? 'cmt' : 'lyr');
    if (!silent) setPage(1);
  }

  /* 三屏已改为外层左右滑动，旧的面板内横滑同步不再需要 */
  function initPanelSwipe() {
    var panel = $('#pPanel');
    if (!panel || panel.dataset.sw) return;
    panel.dataset.sw = '1';
  }


  function paintPlayIcon(on) {
    var svg = on ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
    var a = $('#btnPlayIcon'), b = $('#miniPlayIcon');
    if (a) a.innerHTML = svg;
    if (b) b.innerHTML = svg;
  }

  var LOOP_ICONS = {
    seq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    one: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M12 9.5v5M9.75 9.5h4.5" stroke-width="1.6"/></svg>',
    rand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg>'
  };
  function paintLoop() {
    var el = $('#btnLoop'); if (!el) return;
    var m = S.loop || 'seq';
    var t = { seq: '顺序播放', one: '单曲循环', rand: '随机播放' }[m] || '顺序播放';
    el.title = t;
    el.innerHTML = LOOP_ICONS[m] || LOOP_ICONS.seq;
    el.classList.toggle('active', m !== 'seq');
  }

  function paintVol() {
    var f = $('#volFill'); if (f) f.style.width = Math.round(S.vol * 100) + '%';
  }

  /* 收藏 */
  function favs() {
    try {
      var a = JSON.parse(localStorage.getItem('fc3.fav') || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function saveFavs(list) {
    try { localStorage.setItem('fc3.fav', JSON.stringify((list || []).slice(0, 500))); return true; }
    catch (e) { return false; }
  }
  function isFav(s) { return s ? favs().some(function (x) { return x.id === s.id && x.src === s.src; }) : false; }
  function paintFav() {
    var s = App.current();
    var on = s ? isFav(s) : false;
    var b = $('#btnFavTop');
    if (b) {
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.title = on ? '取消收藏' : '收藏这首歌';
      b.setAttribute('aria-label', b.title);
    }
    var old = $('#btnFav');
    if (old) old.textContent = on ? '♥' : '♡';
  }
  function toggleFav() {
    var s = App.current(); if (!s) { toast('先播放一首歌'); return false; }
    var list = favs(), i = -1;
    list.forEach(function (x, k) { if (x.id === s.id && x.src === s.src) i = k; });
    if (i > -1) {
      list.splice(i, 1);
      if (!saveFavs(list)) { toast('保存失败：本机存储不可用'); return false; }
      toast('已取消收藏');
    } else {
      var rec = compactSong(s);
      rec.ts = Date.now();
      list.unshift(rec);
      if (!saveFavs(list)) { toast('保存失败：本机存储不可用'); return false; }
      toast('已收藏 · 可在「歌单 → 我的收藏」查看');
    }
    paintFav();
    App.emit('favchange');
    if ($('#detail').classList.contains('on') && currentPl && currentPl.src === 'fav') openFavDetail();
    return true;
  }
  /* 系统媒体卡 / 桌面组件传入明确状态，避免 OEM 先回传“未评分”再回传“已收藏”时重复 toggle。 */
  function setFav(on) {
    var s = App.current();
    if (!s) return false;
    if (isFav(s) === !!on) { paintFav(); return true; }
    return toggleFav();
  }

  /* ================= 我的 ================= */
  function qqAva() { var u = App.qqAccount() || {}; return u.avatar || ''; }

  function qqSub() {
    var u = App.qqAccount() || {};
    return u.nick ? esc(u.nick) : 'QQ 音乐';
  }

  function buildVer() {
    var m = document.querySelector('meta[name="build"]');
    return m && m.content ? m.content : '本地未标记版本';
  }

  function netInfoSafe() { try { return App.netInfo ? App.netInfo() : null; } catch (e) { return null; } }
  function netModeVal() { var n = netInfoSafe(); return n ? n.mode : 'auto'; }
  function netModeLabel() {
    var m = netModeVal();
    return m === 'save' ? '省流' : (m === 'off' ? '高音质' : '自动');
  }
  function netDescText() {
    var n = netInfoSafe();
    if (!n) return '弱网自动降码率 / 断网续播 / 下一首预解析';
    if (n.mode === 'save') return '始终优先 128k · 弱网重试更有耐心，省流量';
    if (n.mode === 'off') return '始终优先高音质 · 不自动降码率（弱网可能更卡）';
    if (!n.online) return '当前离线 · 不跳歌，网络恢复后自动续播';
    if (n.weak) return '检测到弱网（' + n.label + '）· 已优先 128k、放宽重连与断网续播';
    return '自动：海上 / 高延迟网络时降 128k、缓冲重试、断网续播';
  }

  function renderMe() {
    var me = App.user(), box = $('#meBody');
    var ncmOn = !!S.ncmCk, qqOn = !!S.qqCk;
    var fav = favs();
    var acc = App.account();

    var head = me
      ? '<div class="me-card"><div class="ma" style="background:' + (me.color || '#7280ff') + '">' + esc((me.nickname || 'U').slice(0, 1)) + '</div>' +
        '<div class="mi"><b>' + esc(me.nickname) + '</b><small>@' + esc(me.username) + (me.local ? ' · 本地账号' : '') + '</small></div>' +
        '<button class="btn-ghost" id="doLogout">退出</button></div>'
      : '<div class="me-card"><div class="ma">?</div><div class="mi"><b>未登录</b><small>注册一个账号，才能发歌、点赞</small></div>' +
        '<button class="btn-primary" id="doAuth">注册</button></div>';

    var rows = [];
    rows.push('<div class="me-sec"><h4>社区账号</h4>' +
      (me ? '<div class="li"><div class="lt"><b>' + esc(me.nickname) + '</b><small>' + esc(me.email || '邮箱账号已登录') + '</small></div><span class="st on">已登录</span></div>'
        : '<div class="li" id="liAuth"><div class="lt"><b>邮箱注册 / 登录</b><small>QQ 邮箱验证码或强密码登录</small></div><span class="st">去登录</span></div>') +
      '</div>');

    rows.push('<div class="me-sec"><h4>音乐账号</h4>' +
      '<div class="li" data-login="netease"><div class="lt"><b>网易云音乐</b><small>' + (acc ? esc(acc.nickname) : '扫码登录，解锁歌单与 VIP 曲目') + '</small></div><span class="st ' + (ncmOn ? 'on' : '') + '">' + (ncmOn ? '已登录' : '扫码') + '</span></div>' +
      '<div class="li" data-login="qq">' + (qqOn ? ('<span class="li-avaw">'
        + (qqAva() ? '<img class="li-ava" src="' + esc(qqAva()) + '" alt="" onerror="this.remove()">' : '')
        + '<i class="li-ava li-ava-t">' + esc((App.qqAccount() && App.qqAccount().nick ? App.qqAccount().nick : 'Q').charAt(0)) + '</i></span>') : '') +
        '<div class="lt"><b>QQ 音乐</b><small>' + (qqOn ? qqSub() : '用另一台手机的 QQ 扫码') + '</small></div><span class="st ' + (qqOn ? 'on' : '') + '">' + (qqOn ? '已登录' : '扫码') + '</span></div>' +
      '</div>');

    rows.push('<div class="me-sec"><h4 class="me-sec-h"><span>我的收藏 · ' + fav.length + '</span>' +
      (fav.length ? '<button class="fav-all" id="openAllFav">查看全部 →</button>' : '') + '</h4>' +
      (fav.length ? '<div class="rows">' + fav.slice(0, 6).map(songRow).join('') + '</div>' +
        (fav.length > 6 ? '<button class="fav-more" id="openAllFav2">查看全部 ' + fav.length + ' 首</button>' : '')
        : '<div class="empty sm">播放时点顶栏的 ♥ 就会出现在这里</div>') + '</div>');

    rows.push('<div class="me-sec"><h4>服务</h4>' +
      '<div class="li" id="liNet"><div class="lt"><b>移动网络流畅度</b><small>' + netDescText() + '</small></div><span class="st ' + (netModeVal() !== 'off' ? 'on' : '') + '">' + netModeLabel() + '</span></div>' +
      '<div class="li" id="liSrv"><div class="lt"><b>服务连接</b><small>' + (App.online()
        ? '已连接 · 账号、社区与扫码服务正常'
        : (App.cfg('relay') ? '连接异常 · 点此查看诊断与设置' : '未连接 · 账号/社区仅保存在本机')) + '</small></div><span class="st ' + (App.online() ? 'on' : '') + '">' + (App.online() ? '● 已连接' : '未连接') + '</span></div>' +
      '<div class="li" id="liTheme"><div class="lt"><b>主题</b><small>' + (App.theme() === 'dark' ? '深色' : '浅色') + '</small></div><span class="st">切换</span></div>' +
      '<div class="li" id="liFx"><div class="lt"><b>音效引擎</b><small>' + (window.FX && FX.on() ? '已开启 · ' + esc(FX.name()) : '耳机 EQ / 声场 / 低音增强') + '</small></div><span class="st ' + (window.FX && FX.on() ? 'on' : '') + '">' + (window.FX && FX.on() ? '调整' : '开启') + '</span></div>' +
      '<div class="li" id="liLink"><div class="lt"><b>系统联动</b><small>' + (window.LiutiNative ? '自检 / 通知卡 / 控制中心磁贴 / 深度联动' : '网页 Media Session 状态 / 歌词行 / 联动说明') + '</small></div><span class="st ' + (window.LiutiNative ? 'on' : '') + '">' + (window.LiutiNative ? '自检' : '查看') + '</span></div>' +
      '<div class="li" id="liApk"><div class="lt"><b>Android 版</b><small>' + (window.LiutiNative ? '已安装 · ' + (function(){try{return 'V'+LiutiNative.version()}catch(e){return 'V8'}})() + ' · 全安卓系统媒体卡 / 原子随身听 / 桌面歌词' : '下载 V13.0.0 APK：媒体会话、桌面组件、弱网重试、文件选择与平板适配') + '</small></div><span class="st ' + (window.LiutiNative ? 'on' : '') + '">' + (window.LiutiNative ? '原生' : '下载') + '</span></div>' +
      '<div class="li" id="liSet"><div class="lt"><b>服务与接口</b><small>后端地址 / 网易云 API / QQ 元数据</small></div><span class="st">设置</span></div>' +
      '<div class="li"><div class="lt"><b>页面版本</b><small>' + esc(buildVer()) + ' · 长按可复制链接强制刷新</small></div><span class="st">' + (App.online() ? '在线' : '离线') + '</span></div>' +
      '</div>');

    box.innerHTML = head + rows.join('');

    box.onclick = function (e) {
      var t = e.target;
      if (t.closest('#doAuth')) return openAuth('reg');
      if (t.closest('#doLogout')) {
        App.logout().then(function () { toast('已退出'); paintHeader(); renderMe(); renderComm(); });
        return;
      }
      if (t.closest('#liAuth')) return openAuth('login');
      var lg = t.closest('[data-login]');
      if (lg) return openLogin(lg.dataset.login);
      if (t.closest('#openAllFav') || t.closest('#openAllFav2')) return openFavDetail();
      if (t.closest('#liSrv') || t.closest('#liSet')) return openSettings();
      if (t.closest('#liLink')) return openLinkSheet();
      if (t.closest('#liNet')) {
        var order = ['auto', 'save', 'off'];
        var cur = netModeVal();
        var nx = order[(order.indexOf(cur) + 1) % order.length];
        if (App.setNetMode) App.setNetMode(nx);
        toast(nx === 'save' ? '省流模式：优先 128k，弱网重试更耐心'
          : nx === 'off' ? '已关闭自动降码率，始终优先高音质'
          : '已恢复弱网自动模式');
        renderMe();
        return;
      }
      if (t.closest('#liTheme')) { App.toggleTheme(); return renderMe(); }
      if (t.closest('#liFx')) { if (window.FX) FX.open(); return; }
      if (t.closest('#liApk')) {
        if (window.LiutiNative) return toast('已经是原生版了');
        location.href = 'download/FluidCloud-v13.0.0.apk';
        return;
      }
      var row = t.closest('.row');
      if (row && fav.length) {
        App.playList(fav, Number(row.dataset.i));
      }
    };
  }

  function paintHeader() {
    var me = App.user();
    var av = $('#avatar');
    av.textContent = me ? (me.nickname || 'U').slice(0, 1) : '我';
    $('#btnLogin').textContent = me ? me.nickname.slice(0, 4) : '登录';
  }

  /* ================= 邮箱账号弹层 ================= */
  var authMode = 'reg';
  var loginMode = 'pass';
  var codeLeft = 0;
  var codeTimer = 0;

  function authEmail() { return ($('#auEmail').value || '').trim().toLowerCase(); }
  function setAuthNote(msg, type) {
    $('#authNote').innerHTML = msg ? '<span class="' + (type === 'ok' ? 'ok' : 'err') + '">' + esc(msg) + '</span>' : '';
  }
  function stopCodeTimer() {
    if (codeTimer) clearInterval(codeTimer);
    codeTimer = 0; codeLeft = 0;
    var btn = $('#auSendCode');
    if (btn) { btn.disabled = false; btn.textContent = '发送验证码'; }
  }
  function startCodeCountdown(sec) {
    codeLeft = Math.max(1, Number(sec) || 60);
    var btn = $('#auSendCode');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = codeLeft + 's 后重发';
    codeTimer = setInterval(function () {
      codeLeft -= 1;
      if (codeLeft <= 0) { stopCodeTimer(); return; }
      btn.textContent = codeLeft + 's 后重发';
    }, 1000);
  }
  function paintPasswordStrength() {
    var box = $('#pwStrength');
    if (!box) return;
    if (authMode !== 'reg' || !$('#auPass').value) { box.hidden = true; return; }
    var r = App.passwordStrength($('#auPass').value, authEmail());
    box.hidden = false;
    box.dataset.level = String(r.score);
    box.querySelector('span').textContent = r.label;
  }
  function setLoginMode(m) {
    loginMode = m === 'code' ? 'code' : 'pass';
    $$('#authLoginTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.lmode === loginMode); });
    setAuthMode(authMode);
  }
  function openAuth(mode) {
    if (App.user()) { toast('已经登录：' + App.user().nickname); go('me'); return; }
    authMode = mode === 'login' ? 'login' : 'reg';
    loginMode = 'pass';
    $('#authSheet').classList.add('on');
    setAuthMode(authMode);
  }
  function setAuthMode(m) {
    authMode = m;
    stopCodeTimer();
    $$('#authSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); });
    $('#authLoginTabs').hidden = m !== 'login';
    $$('#authLoginTabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.lmode === loginMode); });

    var reg = m === 'reg';
    var codeLogin = !reg && loginMode === 'code';
    $('#fNick').hidden = !reg;
    $('#fCode').hidden = !(reg || codeLogin);
    $('#fPass').hidden = codeLogin;
    $('#fPass2').hidden = !reg;
    $('#pwStrength').hidden = !reg;
    $('#auPass').setAttribute('autocomplete', reg ? 'new-password' : 'current-password');

    $('#authTitle').textContent = reg ? '注册流体账号' : '登录';
    $('#authSub').textContent = reg ? '邮箱验证后设置密码，先注册再登录' : (codeLogin ? '用邮箱验证码登录' : '使用邮箱和密码登录');
    $('#authGo').textContent = reg ? '注册并登录' : (codeLogin ? '验证码登录' : '登录');
    setAuthNote(App.online() ? '' : '当前未连接账号服务器，请先在「我的 → 服务与接口」检查后端地址。');
  }

  function sendAuthCode() {
    var email = authEmail();
    var btn = $('#auSendCode');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthNote('请先填写正确的邮箱'); return; }
    btn.disabled = true;
    btn.textContent = '发送中…';
    var purpose = authMode === 'reg' ? 'register' : 'login';
    App.emailCode(email, purpose).then(function (j) {
      startCodeCountdown(j.cooldown || 60);
      if (j.devCode) setAuthNote('测试模式验证码：' + j.devCode, 'ok');
      else toast('验证码已发送到邮箱');
    }).catch(function (e) {
      stopCodeTimer();
      setAuthNote(e.message || '验证码发送失败');
    });
  }

  function submitAuth() {
    var email = authEmail();
    var pass = $('#auPass').value;
    var code = ($('#auCode').value || '').trim();
    var nick = $('#auNick').value.trim();
    var btn = $('#authGo');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthNote('请填写正确的邮箱'); return; }

    var job;
    if (authMode === 'reg') {
      var pass2 = $('#auPass2').value;
      var strength = App.passwordStrength(pass, email);
      if (!code) { setAuthNote('请填写邮箱验证码'); return; }
      if (strength.score < 2) { setAuthNote('密码强度太低，请使用 8 位以上字母加数字的组合'); return; }
      if (pass !== pass2) { setAuthNote('两次输入的密码不一致'); return; }
      btn.disabled = true;
      job = App.registerEmail({ email: email, code: code, password: pass, nickname: nick });
    } else if (loginMode === 'code') {
      if (!code) { setAuthNote('请填写验证码'); return; }
      btn.disabled = true;
      job = App.loginEmailCode(email, code);
    } else {
      if (!pass) { setAuthNote('请填写密码'); return; }
      btn.disabled = true;
      job = App.loginEmail(email, pass);
    }

    job.then(function (user) {
      btn.disabled = false;
      stopCodeTimer();
      $('#authSheet').classList.remove('on');
      $('#auPass').value = '';
      $('#auPass2').value = '';
      $('#auCode').value = '';
      toast((authMode === 'reg' ? '欢迎，' : '欢迎回来，') + user.nickname);
      paintHeader(); renderMe(); renderComm();
    }).catch(function (e) {
      btn.disabled = false;
      var msg = e.message || '出错了';
      if (authMode === 'login' && loginMode === 'pass' && /没有这个邮箱|先注册/.test(msg)) msg += '，先点上面「注册」';
      setAuthNote(msg);
    });
  }

  /* ================= 导入到网易云歌单 ================= */
  var ncmImpAfterLogin = false, ncmImpBusy = false, ncmImpCur = null, ncmImpList = [];

  function ncmImpSheet() {
    var s = $('#ncmImpSheet'); if (s) return s;
    s = document.createElement('div');
    s.className = 'sheet'; s.id = 'ncmImpSheet';
    s.innerHTML = '<div class="mask" data-close></div><div class="panel ncmimp-panel">' +
      '<div class="ph"><div><b>导入到网易云歌单</b><small>选择你自己网易云账号里的歌单</small></div><button class="x" data-close>✕</button></div>' +
      '<div class="ncmimp-song" id="ncmImpSong"></div>' +
      '<div class="ncmimp-body" id="ncmImpBody"></div>' +
      '<div class="ncmimp-note" id="ncmImpNote"></div></div>';
    document.getElementById('app').appendChild(s);
    s.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { s.classList.remove('on'); return; }
      if (e.target.closest('#ncmImpLogin')) {
        ncmImpAfterLogin = true;
        s.classList.remove('on');
        openLogin('netease');
        return;
      }
      if (e.target.closest('#ncmImpRetry')) { loadNcmImpList(); return; }
      var row = e.target.closest('.ncmimp-row[data-pl]');
      if (!row) return;
      var p = ncmImpList.filter(function (x) { return String(x.id) === String(row.dataset.pl); })[0];
      if (p) doNcmImport(p);
    });
    return s;
  }

  function ncmImpSongCard(song) {
    return '<img class="ncmimp-curcover" src="' + esc(song.cover || '') + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
      '<div class="ncmimp-curinfo"><small>当前歌曲</small><b>' + esc(song.name || '未命名') + '</b><em>' + esc(song.artist || '未知歌手') + '</em></div>';
  }

  function showNcmImpLogin(msg) {
    var body = $('#ncmImpBody'); if (!body) return;
    body.innerHTML = '<div class="ncmimp-empty">' + esc(msg || '还没有登录网易云音乐') +
      '，登录后才能把歌加入你自己的网易云歌单。<br><button class="btn-primary ncmimp-loginbtn" id="ncmImpLogin">扫码登录网易云</button></div>';
  }

  function loadNcmImpList() {
    var body = $('#ncmImpBody'); if (!body) return;
    var note = $('#ncmImpNote'); if (note) note.textContent = '';
    body.innerHTML = '<div class="ncmimp-empty">正在读取你的网易云歌单…</div>';
    App.myPlaylists().then(function (list) {
      var own = (list || []).filter(function (p) { return p && p.own; });
      own.sort(function (a, b) { return (b.special ? 1 : 0) - (a.special ? 1 : 0); });
      ncmImpList = own;
      if (!own.length) {
        body.innerHTML = '<div class="ncmimp-empty">没读到你自建的歌单。先在网易云音乐里建一个歌单，再回来导入。</div>';
        return;
      }
      body.innerHTML = own.map(function (p) {
        return '<div class="ncmimp-row" data-pl="' + esc(String(p.id)) + '">' +
          (p.cover ? '<img class="ncmimp-cover" src="' + esc(p.cover) + '" alt="" loading="lazy">' : '<span class="ncmimp-cover ph"></span>') +
          '<div class="ncmimp-info"><b>' + esc(p.name || '未命名歌单') + '</b><small>' + (p.special ? '红心歌单 · ' : '') + (p.count || 0) + ' 首</small></div>' +
          '<span class="ncmimp-go">加入</span></div>';
      }).join('');
      if (note) note.textContent = '只能加入你自己创建的网易云歌单；点一下歌单即可把当前歌曲加入。QQ 歌曲请用歌曲菜单里的「加入 QQ 音乐歌单」。';
    }).catch(function (e) {
      var m = (e && e.message) || '读取歌单失败';
      if (/登录|未登录|失效/.test(m)) showNcmImpLogin(m);
      else body.innerHTML = '<div class="ncmimp-empty">' + esc(m) + '<br><button class="btn-ghost ncmimp-loginbtn" id="ncmImpRetry">重试</button></div>';
    });
  }

  function doNcmImport(p) {
    if (ncmImpBusy) return;
    var song = ncmImpCur; if (!song) { toast('当前没有播放网易云歌曲'); return; }
    ncmImpBusy = true;
    toast('正在加入「' + p.name + '」…');
    App.ncmImportSong(song, p).then(function (r) {
      ncmImpBusy = false;
      toast(r && r.already ? ('这首歌已在「' + p.name + '」里') : ('已加入「' + p.name + '」 ✓'));
      var row = document.querySelector('.ncmimp-row[data-pl="' + String(p.id).replace(/"/g, '') + '"]');
      if (row) {
        var go = row.querySelector('.ncmimp-go');
        if (go) { go.textContent = r && r.already ? '已在歌单 ✓' : '已加入 ✓'; go.classList.add('done'); }
        row.classList.add('done');
      }
    }).catch(function (e) {
      ncmImpBusy = false;
      var m = (e && e.message) || '导入失败';
      toast(m);
      if (/登录/.test(m)) showNcmImpLogin(m);
    });
  }

  function openNcmImport(song) {
    var cur = song || ncmImpCur || App.current();
    if (!cur || cur.src !== 'netease') { toast('仅支持网易云歌曲（QQ 暂不支持）'); return; }
    ncmImpCur = cur;
    var s = ncmImpSheet();
    var songBox = $('#ncmImpSong');
    if (songBox) songBox.innerHTML = ncmImpSongCard(cur);
    var note = $('#ncmImpNote'); if (note) note.textContent = '';
    s.classList.add('on');
    if (!S.ncmCk) showNcmImpLogin('还没有登录网易云音乐');
    else loadNcmImpList();
  }

  /* ================= 歌曲行操作菜单（长按 / ⋯ / 右键） ================= */
  function openSongActions(song) {
    if (!song) return;
    var sheet = $('#songActSheet');
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.className = 'sheet'; sheet.id = 'songActSheet';
      document.getElementById('app').appendChild(sheet);
      sheet.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]')) { sheet.classList.remove('on'); return; }
        var imp = e.target.closest('#actNcmImport');
        if (imp && !imp.disabled) {
          var cur = actSong;
          sheet.classList.remove('on');
          openNcmImport(cur);
        }
      });
    }
    var canNcm = song.src === 'netease';
    sheet.innerHTML = '<div class="mask" data-close></div><div class="panel act-panel">' +
      '<div class="act-head"><b>' + esc(song.name || '未命名') + '</b><small>' + esc(song.artist || '未知歌手') + '</small></div>' +
      (canNcm
        ? '<button class="act-item primary" id="actNcmImport"><svg viewBox="0 0 24 24"><path d="M19.35 10.04A7.49 7.49 0 0 0 12 4a7.5 7.5 0 0 0-6.9 4.56A6 6 0 0 0 6 20h13a5 5 0 0 0 .35-9.96zM13 13v4h-2v-4H8l4-4 4 4h-3z"/></svg>加入网易云歌单</button>'
        : '<div class="act-item disabled">加入网易云歌单<small>QQ 歌曲这次不支持</small></div>') +
      '<button class="act-cancel" data-close>取消</button></div>';
    actSong = song;
    sheet.classList.add('on');
  }
  var actSong = null;

  function initRowGestures() {
    var pressTimer = null, pressStart = null, pressRow = null, suppressClickUntil = 0;
    function songOf(row) {
      if (!row || !row.dataset) return null;
      return rowSongMap.get(String(row.dataset.src) + ':' + String(row.dataset.id)) || null;
    }
    /* ⋯ 按钮：捕获阶段拦截，避免触发整行播放 */
    document.addEventListener('click', function (e) {
      var more = e.target.closest && e.target.closest('[data-more]');
      if (more) {
        e.preventDefault(); e.stopPropagation();
        var row = more.closest('.row[data-id]');
        var s = songOf(row);
        if (s) openSongActions(s);
        return;
      }
      if (Date.now() < suppressClickUntil) {
        var r = e.target.closest && e.target.closest('.row');
        if (r) { e.preventDefault(); e.stopPropagation(); }
      }
    }, true);
    document.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('a,button,input,.fav-handle')) return;
      var row = e.target.closest && e.target.closest('.row[data-id]');
      if (!row) return;
      pressRow = row;
      pressStart = { x: e.clientX, y: e.clientY };
      clearTimeout(pressTimer);
      pressTimer = setTimeout(function () {
        suppressClickUntil = Date.now() + 450;
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (err) {}
        var s = songOf(pressRow);
        if (s) openSongActions(s);
      }, 520);
    });
    function cancelPress(e) {
      if (!pressTimer) return;
      if (e && e.type === 'pointermove' && pressStart &&
          Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) < 10) return;
      clearTimeout(pressTimer); pressTimer = null;
    }
    document.addEventListener('pointermove', cancelPress);
    document.addEventListener('pointerup', cancelPress);
    document.addEventListener('pointercancel', cancelPress);
    document.addEventListener('contextmenu', function (e) {
      var row = e.target.closest && e.target.closest('.row[data-id]');
      if (!row) return;
      e.preventDefault();
      var s = songOf(row);
      if (s) openSongActions(s);
    });
  }

  /* ================= 音乐账号弹层 ================= */
  var qrTimer = null;
  function openLogin(prov) {
    $('#loginSheet').classList.add('on');
    prov = prov || 'qq';   /* 默认直接进 QQ 音乐扫码 */
    $$('#loginSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.p === prov); });
    startLogin(prov);
  }
  function stopQR() { clearInterval(qrTimer); qrTimer = null; }

  function acctCard(o) {
    return '<div class="acct"><div class="aca">' +
      (o.avatar ? '<img src="' + esc(o.avatar) + '" alt="">' : esc((o.nick || 'M').slice(0, 1))) +
      '</div><div class="aci"><b>' + esc(o.nick || '已登录') + '</b><small>' + esc(o.sub || '') + '</small></div>' +
      '<span class="acok">已登录</span></div>' + (o.btns || '');
  }

  function renderQQAccount() {
    var body = $('#loginBody'), note = $('#loginNote');
    var u = App.qqAccount() || {};
    var uin = String(App.qqUin() || u.uin || '').replace(/^0+/, '') || '';
    var nick = u.nick || 'QQ 音乐用户';
    var ck = String(App.S.qqCk || '');
    var hasTicket = ck.indexOf('qm_keyst=') >= 0 || ck.indexOf('qqmusic_key=') >= 0;
    body.innerHTML = acctCard({
      avatar: u.avatar, nick: nick,
      sub: hasTicket ? 'QQ 音乐' : 'QQ 音乐 · 播放权限待确认',
      btns: '<div class="acbtns"><button class="btn-primary" id="qqGoPl">我的 QQ 歌单</button>' +
        '<button class="btn-ghost" id="qqOut">退出登录</button></div>' +
        '<button class="btn-ghost" id="qqDbg" style="width:100%;margin-top:8px">诊断登录态</button>' +
        (u.nick ? '' : '<button class="btn-ghost" id="qqRef" style="width:100%;margin-top:8px">刷新头像昵称</button>')
    });
    note.innerHTML = '登录态只保存在这台设备。';
    var out = $('#qqOut');
    if (out) out.onclick = function () {
      App.qqLogout().then(function () {
        toast('已退出 QQ 音乐');
        renderMe(); paintHeader();
        startLogin('qq');
      });
    };
    var gp = $('#qqGoPl');
    if (gp) gp.onclick = function () { $('#loginSheet').classList.remove('on'); go('pl'); };
    var dg = $('#qqDbg');
    if (dg) dg.onclick = function () {
      dg.textContent = '诊断中…';
      App.qqDebug().then(function (d) {
        dg.textContent = '诊断登录态';
        var p = d.profile || {};
        note.innerHTML = '<div class="diagbox">uin ' + esc(String(d.uin)) + ' · cookie ' + d.cookieLen + 'B · logged ' + d.logged +
          '<br>keys: ' + esc((d.keys || []).join(',')) +
          '<br>昵称: ' + esc(p.nick || '(空)') + ' / diag ' + esc(p.diag || '-') +
          '<br>歌单 upcode ' + d.playlists_upcode + ' · 数量 ' + d.playlists_n +
          '<br>取流 trial ' + d.vkey_trial + ' · logged ' + d.vkey_logged + '</div>';
      }).catch(function (e) { dg.textContent = '诊断登录态'; toast(e.message || '诊断失败'); });
    };
    var rf = $('#qqRef');
    if (rf) rf.onclick = function () {
      rf.textContent = '读取中…';
      App.qqProfile().then(function (p3) {
        if (p3 && p3.nick) { toast('已更新：' + p3.nick); renderQQAccount(); renderMe(); }
        else { rf.textContent = '还是没拿到昵称'; toast('这个登录态读不到昵称'); }
      });
    };
    if (!u.nick || !u.avatar) {
      App.qqProfile().then(function (p2) { if (p2 && (p2.nick || p2.avatar) && $('#loginBody').innerHTML.indexOf('acct') > -1) renderQQAccount(); });
    }
  }

  function renderNcmAccount() {
    var body = $('#loginBody'), note = $('#loginNote');
    var acc = App.account();
    body.innerHTML = acctCard({
      avatar: acc && acc.avatar, nick: acc && acc.nickname ? acc.nickname : '网易云用户',
      sub: acc && acc.uid ? 'UID ' + acc.uid : '已绑定 Cookie',
      btns: '<div class="acbtns"><button class="btn-primary" id="ncmGoPl">我的网易云歌单</button>' +
        '<button class="btn-ghost" id="ncmOut">退出登录</button></div>'
    });
    note.innerHTML = 'Cookie 只保存在这台设备。';
    var out = $('#ncmOut');
    if (out) out.onclick = function () {
      App.ncmLogout().then(function () {
        toast('已退出网易云');
        renderMe(); paintHeader();
        startLogin('netease');
      });
    };
    var gp = $('#ncmGoPl');
    if (gp) gp.onclick = function () { $('#loginSheet').classList.remove('on'); go('pl'); };
    if (!acc || !acc.nickname) {
      App.ncmProfile().then(function (p2) { if (p2 && $('#loginBody') && $('#loginBody').innerHTML.indexOf('acct') > -1) renderNcmAccount(); });
    }
  }

  function startLogin(prov) {
    stopQR();
    var body = $('#loginBody'), note = $('#loginNote');
    note.innerHTML = '';
    if (prov === 'qq' && S.qqCk) return renderQQAccount();
    if (prov === 'netease' && S.ncmCk) return renderNcmAccount();
    if (prov === 'netease') {
      body.innerHTML = '<div class="qrbox"><div class="sk" style="width:180px;height:180px;border-radius:14px"></div><div class="tiny">生成二维码…</div></div>';
      App.ncmQR().then(function (q) {
        body.innerHTML = '<div class="qrbox"><img class="qr" src="' + q.img + '" alt="网易云二维码">' +
          '<div class="tiny" id="qrState">打开网易云音乐 App → 扫一扫</div></div>';
        qrTimer = setInterval(function () {
          App.ncmQRCheck(q.key).then(function (r) {
            var st = $('#qrState'); if (!st) return;
            if (r.code === 800) { st.textContent = '二维码过期了，点上面标签重新生成'; stopQR(); }
            if (r.code === 801) st.textContent = '等待扫码…';
            if (r.code === 802) st.textContent = '已扫码，请在手机上确认';
            if (r.code === 803) {
              stopQR();
              App.saveNcmCookie(r.cookie);
              st.textContent = '登录成功 ✓';
              toast('网易云已登录');
              App.ncmProfile().then(function () { renderMe(); paintHeader(); renderNcmAccount(); });
              if (ncmImpAfterLogin) { ncmImpAfterLogin = false; setTimeout(openNcmImport, 450); }
            }
          }).catch(function () {});
        }, 2500);
      }).catch(function (e) {
        body.innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
      });
      note.innerHTML = '二维码由你的网易云 API 生成；登录后 Cookie 只存在本机 localStorage。';
      return;
    }

    body.innerHTML = '<div class="empty">正在向后端要 QQ 二维码…</div>';
    if (!App.online()) {
      body.innerHTML = App.cfg('relay')
        ? '<div class="empty">填的后端连不上：<br><b style="word-break:break-all">' + esc(App.cfg('relay')) + '</b><br>它不是Fluid Cloud 后端（/api/ping 也不通），二维码只能由后端生成。<br>后端地址长这样：<b>http://电脑IP:8088</b></div>'
        : '<div class="empty">QQ 扫码需要后端。<br>到「我的 → 服务与接口」填后端地址（例如 http://192.168.1.20:8088），后端跑起来后这里就有二维码。</div>';
      note.innerHTML = '后端已内置 QQ 二维码接口：<b>node relay/server.js</b> → /api/qq/qr';
      return;
    }
    App.qqQR().then(function (q) {
      body.innerHTML = '<div class="qrbox"><img class="qr" src="' + q.img + '" alt="QQ 二维码">' +
        '<div class="tiny" id="qrState">' + esc(q.tip || '用另一台手机的 QQ 扫一扫') + '</div>' +
        '<div class="tiny dim">别用同一台手机扫自己屏幕上的码</div>' +
        '<button class="btn-ghost" id="qrAgain" style="margin-top:10px;padding:8px 16px;font-size:12px">换一张二维码</button></div>';
      var againBtn = body.querySelector('#qrAgain');
      if (againBtn) againBtn.onclick = function () { startLogin('qq'); };
      qrTimer = setInterval(function () {
        App.qqQRCheck(q.sid).then(function (r) {
          var st = $('#qrState'); if (!st) return;
          if (r.state === 'scanned') { st.textContent = '已扫码，请在手机上点「确认登录」'; return; }
          if (r.state === 'expired') { st.textContent = '二维码过期了，点下面「换一张二维码」'; stopQR(); return; }
          if (r.state === 'wait') { st.textContent = '等待扫码…'; return; }
          if (r.state === 'ok') {
            stopQR();
            App.saveQQCookie(r.cookie || '');
            var noKey = (r.cookie || '').indexOf('qm_keyst=') < 0 && (r.cookie || '').indexOf('qqmusic_key=') < 0;
            st.textContent = noKey ? '已登录，播放权限还没生效，点「换一张二维码」再来一次' : '已登录';
            toast('QQ 音乐已登录');
            renderMe(); paintHeader();
            App.qqProfile().then(function () {
              renderQQAccount();
              var cur = App.current();
              var i = (typeof pendingQQPlay === 'number' && pendingQQPlay >= 0) ? pendingQQPlay : App.S.qi;
              pendingQQPlay = -1;
              if (cur && cur.src === 'qq') App.playAt(i);
            });
          }
        }).catch(function () {});
      }, 2200);
    }).catch(function (e) {
      var msg = String(e.message || e);
      var is404 = /404/.test(msg);
      body.innerHTML = '<div class="empty">' + (is404 ? '这个后端还不会生成 QQ 二维码（接口 404）' : esc(msg)) + '</div>' +
        (is404
          ? '<div class="tiny dim" style="margin-top:10px;line-height:1.75">两种可能：这个地址<b>根本不是Fluid Cloud 后端</b>（比如填成了网易云 API），或者后端是<b>旧版</b>没有 <b>/api/qq/qr</b>。<br>先点下面按钮，它会告诉你属于哪一种。</div>' +
            '<button class="btn-ghost" id="qqVerBtn" style="margin-top:10px;padding:9px 18px;font-size:12.5px">检测后端版本</button>'
          : '<button class="btn-ghost" id="qqVerBtn" style="margin-top:10px;padding:9px 18px;font-size:12.5px">重新试一次</button>');
      var vb = body.querySelector('#qqVerBtn');
      if (vb) vb.onclick = function () {
        if (!is404) { startLogin('qq'); return; }
        vb.textContent = '检测中…';
        App.probeRelay().then(function (r) {
          if (r.kind === 'none') { vb.textContent = '还没填后端地址（我的 → 服务与接口）'; return; }
          if (r.kind === 'not-relay') { vb.textContent = '这个地址不是Fluid Cloud 后端：/api/ping 也不通，像网易云 API 的地址'; return; }
          vb.textContent = r.ver
            ? ('后端 v' + r.ver + ' · 接口齐了，点「QQ 音乐」标签重试')
            : '后端能通，但没有 /api/ver：还是旧版 relay';
        }, function () { vb.textContent = '检测失败，重试一次'; });
      };
    });
    note.innerHTML = '二维码由你的后端实时向 <b>ssl.ptlogin2.qq.com</b> 申请（appid 716027609），扫码后后端用 qm_keyst 换播放地址。';
  }

  /* ================= 设置 ================= */
  function maskRelay(u) {
    try {
      var x = new URL(u); var parts = x.hostname.split('.'); var head = parts[0] || '';
      if (head.length > 7) head = head.slice(0, 6) + '…';
      return x.protocol + '//' + head + '…' + parts.slice(-2).join('.');
    } catch (e) { return u ? '地址格式异常' : '未配置'; }
  }
  function openSettings() {
    $('#stRelay').value = App.relay();
    $('#stNcm').value = App.cfg('netease');
    $('#stQQ').value = App.cfg('qqMeta');
    var diag = $('#stDiag');
    if (diag) {
      diag.innerHTML = '诊断：' + (App.online() ? '连接正常' : '未连接') + ' · 后端 <b>' + esc(maskRelay(App.relay())) + '</b>' +
        (App.getBVer() ? ' · relay v' + esc(App.getBVer()) : '') +
        ' <button type="button" id="stCopyRelay" style="height:26px;padding:0 10px;border-radius:9px;font-size:11px;margin-left:5px;border:1px solid var(--line);background:var(--card);color:var(--txt);cursor:pointer">复制完整地址</button>';
      var cp = $('#stCopyRelay');
      if (cp) cp.onclick = function () {
        var txt = App.relay() || '';
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('已复制后端地址'); }, function () { toast('复制失败，请手动长按输入框复制'); });
          else { $('#stRelay').focus(); $('#stRelay').select(); document.execCommand('copy'); toast('已复制后端地址'); }
        } catch (e) { toast('复制失败，请手动长按输入框复制'); }
      };
    }
    $('#settings').classList.add('on');
  }

  /* ================= 绑定 ================= */
  function bind() {
    $$('.tabbar button').forEach(function (b) {
      b.onclick = function () { go(b.dataset.v); };
    });
    $('#btnTheme').onclick = function () {
      var t = App.toggleTheme();
      toast(t === 'dark' ? '深色' : '浅色');
    };
    $('#heroTip').onclick = function () { openSettings(); };
    $('#btnLogin').onclick = function () {
      if (App.user()) go('me'); else openAuth('login');
    };
    $('#avatar').onclick = function () {
      if (App.user()) go('me'); else openAuth('reg');
    };

    /* 搜索 */
    $('#btnSearch').onclick = function () { doSearch($('#kw').value.trim()); };
    var kwComposing = false;
    $('#kw').addEventListener('compositionstart', function () { kwComposing = true; });
    $('#kw').addEventListener('compositionend', function () { kwComposing = false; });
    $('#kw').addEventListener('keydown', function (e) {
      /* B08：中文输入法组合态按回车只上屏，不触发搜索 */
      if (e.key === 'Enter' && !e.isComposing && !kwComposing && e.keyCode !== 229) {
        e.preventDefault();
        doSearch(this.value.trim());
      }
    });
    $('#kwClear').onclick = function () { $('#kw').value = ''; this.style.display = 'none'; };
    $('#kw').addEventListener('input', function () { $('#kwClear').style.display = this.value ? '' : 'none'; });
    var hb = $('#searchHist');
    if (hb) hb.onclick = function (e) {
      var d = e.target.closest('[data-hist-del]');
      if (d) {
        var key = d.dataset.histDel;
        histSave(histGet().filter(function (x) { return x !== key; }));
        paintHist();
        return;
      }
      var c = e.target.closest('.chip'); if (!c) return;
      if (c.dataset.hist === 'clear') { try { localStorage.removeItem(HK); } catch (er) {} paintHist(); return; }
      $('#kw').value = c.dataset.k;
      doSearch(c.dataset.k);
    };
    $('#srcTabs').onclick = function (e) {
      var b = e.target.closest('[data-src]'); if (!b) return;
      S.search.src = b.dataset.src; paintSearch();
    };

    /* 首页最近播放 */
    $('#recentBox').onclick = function (e) {
      var row = e.target.closest('.row'); if (!row) return;
      App.playList(S.recent, Number(row.dataset.i));
    };
    $('#clearRecent').onclick = function () {
      S.recent = []; localStorage.setItem(LS.recent, '[]'); paintRecent();
    };

    /* 歌单详情 */
    $('#dtBack').onclick = dtBack;
    $('#dtExtra').onclick = function (e) {
      if (e.target.closest('#impRemove')) {
        if (!currentPl || currentPl.src !== 'imported') return;
        var id = currentPl.id;
        impSave(impGet().filter(function (x) { return x.id !== id; }));
        $('#detail').classList.remove('on');
        currentPl = null;
        renderPl();
        toast('已删除导入歌单');
        return;
      }
      var el = e.target.closest('.alb');
      if (el) openAlbum(el.dataset.b, el.dataset.bi, el.dataset.ba, 'push');
    };
    $('#dtPlayAll').onclick = function () {
      if (!currentPl || !currentPl.songs.length) return toast('还没加载到歌');
      App.playList(currentPl.songs, 0);
    };
    $('#dtShuffle').onclick = function () {
      if (!currentPl || !currentPl.songs.length) return toast('还没加载到歌');
      App.playList(currentPl.songs.slice().sort(function () { return Math.random() - 0.5; }), 0);
    };
    $('#dtList').onclick = function (e) {
      if (Date.now() - (window.__favDragAt || 0) < 380) return;
      var row = e.target.closest('.row');
      if (row && currentPl) { App.playList(currentPl.songs, Number(row.dataset.i)); }
    };
    $('#dtList').onscroll = function () {
      if (this.scrollTop + this.clientHeight > this.scrollHeight - 400) loadPlPage();
    };

    /* 本机歌单（收藏 / 导入）拖动排序：只允许从 ⋮⋮ 把手开始，松手持久化 */
    (function initLocalDrag() {
      var box = $('#dtList'); if (!box) return;
      var dragEl = null, dragId = -1;
      function persistOrder() {
        if (!currentPl) return;
        if (currentPl.src === 'fav') {
          saveFavs(currentPl.songs);
        } else if (currentPl.src === 'imported') {
          var list = impGet();
          var rec = list.filter(function (x) { return x.id === currentPl.id; })[0];
          if (rec) { rec.songs = currentPl.songs.map(compactSong); impSave(list); }
        }
      }
      box.addEventListener('pointerdown', function (e) {
        var handle = e.target.closest && e.target.closest('.fav-handle');
        if (!handle || !currentPl || (currentPl.src !== 'fav' && currentPl.src !== 'imported')) return;
        var row = handle.closest('.fav-row'); if (!row) return;
        dragEl = row; dragId = e.pointerId;
        row.classList.add('dragging');
        try { row.setPointerCapture(e.pointerId); } catch (er) {}
        e.preventDefault();
      });
      box.addEventListener('pointermove', function (e) {
        if (!dragEl || !currentPl) return;
        var y = e.clientY;
        var rows = Array.prototype.slice.call(box.querySelectorAll('.fav-row'));
        for (var k = 0; k < rows.length; k++) {
          var r = rows[k];
          if (r === dragEl) continue;
          var b = r.getBoundingClientRect();
          if (y > b.top && y < b.bottom) {
            var from = Number(dragEl.dataset.i), to = Number(r.dataset.i);
            if (from === to || isNaN(from) || isNaN(to)) continue;
            var mv = currentPl.songs.splice(from, 1)[0];
            currentPl.songs.splice(to, 0, mv);
            if (to > from) box.insertBefore(dragEl, r.nextSibling);
            else box.insertBefore(dragEl, r);
            Array.prototype.forEach.call(box.querySelectorAll('.fav-row'), function (rr, idx) {
              rr.dataset.i = idx;
              var n = rr.querySelector('.no'); if (n) n.textContent = idx + 1;
            });
            break;
          }
        }
      });
      function endDrag() {
        if (!dragEl) return;
        dragEl.classList.remove('dragging');
        dragEl = null; dragId = -1;
        window.__favDragAt = Date.now();
        persistOrder();
      }
      box.addEventListener('pointerup', endDrag);
      box.addEventListener('pointercancel', endDrag);
      box.addEventListener('pointerleave', function (e) { if (dragEl && e.buttons === 0) endDrag(); });
    })();

    /* 社区模块已移除；账号/登录绑定从下一段继续 */
    /* 账号弹层 */
    $('#authSeg').onclick = function (e) {
      var b = e.target.closest('[data-mode]'); if (!b) return;
      setAuthMode(b.dataset.mode);
    };
    $('#authLoginTabs').onclick = function (e) {
      var b = e.target.closest('[data-lmode]'); if (!b) return;
      setLoginMode(b.dataset.lmode);
    };
    $('#auSendCode').onclick = sendAuthCode;
    $('#auPass').addEventListener('input', paintPasswordStrength);
    $('#authGo').onclick = submitAuth;
    $('#chatSend').onclick = function () {
      var v = $('#chatInput').value.trim();
      if (!v || !chatPeer) return;
      $('#chatInput').value = '';
      App.sendMessage(chatPeer, v).then(pullChat).catch(function (e) { toast(e.message); });
    };
    $('#chatSheet').addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { clearInterval(chatTimer); chatPeer = null; }
    });
    ['auEmail', 'auCode', 'auPass', 'auPass2'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitAuth(); });
    });

    $('#loginSeg').onclick = function (e) {
      var b = e.target.closest('[data-p]'); if (!b) return;
      startLogin(b.dataset.p);
      $$('#loginSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    };

    /* 弹层关闭 */
    $$('.sheet').forEach(function (s) {
      s.addEventListener('click', function (e) {
        if (e.target.closest('[data-close]')) {
          s.classList.remove('on');
          if (s.id === 'loginSheet') { stopQR(); ncmImpAfterLogin = false; }
        }
      });
    });

    /* 设置 */
    $('#stSave').onclick = function () {
      var r = App.cfg('relay', $('#stRelay').value);
      App.cfg('netease', $('#stNcm').value);
      App.cfg('qqMeta', $('#stQQ').value);
      $('#settings').classList.remove('on');
      toast(r ? '已保存后端地址' : '已保存（未填后端）');
      paintHeader(); renderMe();
      if (App.online()) App.refreshMe().then(function () { paintHeader(); renderMe(); });
    };
    $('#stTest').onclick = function () {
      var r = ($('#stRelay').value || '').trim().replace(/\/+$/, '');
      if (!r) return toast('先填后端地址');
      var b = this; b.disabled = true;
      App.http(r + '/api/ping', null, 8000).then(function (j) {
        b.disabled = false;
        toast('连上了：' + (j.name || 'backend') + ' ' + (j.version || '') + ' · ' + (j.users || 0) + ' 用户 / ' + (j.posts || 0) + ' 帖');
      }).catch(function (e) {
        b.disabled = false;
        toast('连不上：' + e.message);
      });
    };

    /* 播放器 */
    $('#mini').onclick = function (e) { if (e.target.closest('button')) return; if (App.current()) openPlayer(); };
    initMiniDrag();
    initLyricDrag();
    initPanelSwipe();
    initBadgeTip();
    $('#miniPlay').onclick = function (e) { e.stopPropagation(); App.toggle(); };
    $('#miniNext').onclick = function (e) { e.stopPropagation(); App.next(false); };
    $('#pClose').onclick = closePlayer;
    $('#btnPlay').onclick = function () { App.toggle(); };
    $('#btnPrev').onclick = function () { if (!(App.S.queue && App.S.queue.length)) return toast('队列是空的，先搜首歌'); App.prev(); };
    $('#btnNext').onclick = function () { if (!(App.S.queue && App.S.queue.length)) return toast('队列是空的，先搜首歌'); App.next(false); };
    $('#btnLoop').onclick = function () {
      var order = ['seq', 'one', 'rand'], i = order.indexOf(S.loop);
      App.setLoop(order[(i + 1) % 3]);
    };

    /* 歌词设置面板 */
    var lyrPop = $('#lyrSetPop'), gear = $('#btnLyrSet');
    function syncLyrSetUI() {
      var fv = $('#lsFontVal'), ov = $('#lsOffVal');
      if (fv) fv.textContent = lyrSet.fontSize;
      if (ov) ov.textContent = (lyrSet.offset > 0 ? '+' : '') + lyrSet.offset + 'ms';
      var tr = $('#lsTrans'), rm = $('#lsRoma');
      if (tr) tr.classList.toggle('on', lyrSet.trans);
      if (rm) rm.classList.toggle('on', lyrSet.roma);
      var qt = $('#lqTrans'), qr = $('#lqRoma');
      if (qt) { qt.classList.toggle('on', !!lyrSet.trans); qt.setAttribute('aria-pressed', lyrSet.trans ? 'true' : 'false'); }
      if (qr) { qr.classList.toggle('on', !!lyrSet.roma); qr.setAttribute('aria-pressed', lyrSet.roma ? 'true' : 'false'); }
    }
    function refreshLyr() { if (page === 1) paintLyric(App.audio.currentTime || 0); }
    if (gear && lyrPop) {
      gear.onclick = function (e) { e.stopPropagation(); lyrPop.hidden = !lyrPop.hidden; syncLyrSetUI(); };
      lyrPop.addEventListener('click', function (e) { e.stopPropagation(); });
      $('#lsFontMinus').onclick = function () { lyrSet.fontSize = Math.max(13, lyrSet.fontSize - 1); saveLyrSet(); applyLyrFont(); syncLyrSetUI(); };
      $('#lsFontPlus').onclick = function () { lyrSet.fontSize = Math.min(30, lyrSet.fontSize + 1); saveLyrSet(); applyLyrFont(); syncLyrSetUI(); };
      $('#lsOffMinus').onclick = function () { lyrSet.offset = Math.max(-500, lyrSet.offset - 100); saveLyrSet(); syncLyrSetUI(); refreshLyr(); };
      $('#lsOffPlus').onclick = function () { lyrSet.offset = Math.min(500, lyrSet.offset + 100); saveLyrSet(); syncLyrSetUI(); refreshLyr(); };
      var swTr = $('#lsTrans'), swRm = $('#lsRoma');
      if (swTr) swTr.onclick = function () { lyrSet.trans = !lyrSet.trans; saveLyrSet(); syncLyrSetUI(); lyrKey = ''; refreshLyr(); };
      if (swRm) swRm.onclick = function () { lyrSet.roma = !lyrSet.roma; saveLyrSet(); syncLyrSetUI(); lyrKey = ''; refreshLyr(); };
    }
    $$('#lyrQuick button').forEach(function (b) {
      b.onclick = function (e) {
        e.preventDefault(); e.stopPropagation();
        var k = b.dataset.lq; if (k !== 'trans' && k !== 'roma') return;
        lyrSet[k] = !lyrSet[k];
        saveLyrSet(); syncLyrSetUI(); lyrKey = ''; refreshLyr();
        toast(k === 'trans' ? (lyrSet.trans ? '已显示翻译' : '已隐藏翻译') : (lyrSet.roma ? '已显示罗马音' : '已隐藏罗马音'));
      };
    });
    syncLyrSetUI();

    /* 进度条 */
    var seeking = false;
    function seekAt(e) {
      if (App.S.blocked) return;
      var box = $('#seek').getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - box.left;
      var p = Math.max(0, Math.min(1, x / box.width));
      var d = (App.S.trial && App.S.cap) ? App.S.cap : (App.audio.duration || 0);
      if (d) App.setSeek(p * d);
    }
    $('#seek').addEventListener('pointerdown', function (e) { seeking = true; seekAt(e); });
    window.addEventListener('pointermove', function (e) { if (seeking) seekAt(e); });
    window.addEventListener('pointerup', function () { seeking = false; });

    var voling = false;
    function volAt(e) {
      var box = $('#volTrack').getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - box.left;
      App.setVol(Math.max(0, Math.min(1, x / box.width)));
    }
    var volBtn = $('#volBtn'), volBox = $('.vol');
    if (volBtn && volBox) {
      volBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        volBox.classList.toggle('open');
      });
    }
    $('#volTrack').addEventListener('pointerdown', function (e) { e.stopPropagation(); voling = true; volAt(e); });
    window.addEventListener('pointermove', function (e) { if (voling) volAt(e); });
    window.addEventListener('pointerup', function () { voling = false; });

  
    /* 歌词点击跳转（拖动松手不误触 seek） */
    $('#lyrBox').onclick = function (e) {
      if (Date.now() - (window.__lyrLongPressAt || 0) < 700) return;
      if (lyrDragging || Date.now() - (window.__lyrDragEndAt || 0) < 420) return;
      var sp = e.target.closest('[data-t]'); if (!sp) return;
      App.setSeek(Number(sp.dataset.t));
    };
    $$('#pDots i').forEach(function (d, i) { d.onclick = function () { setPage(i); }; });

    /* 歌词 / 评论 切换器 */
    $$('#pSeg .seg-btn').forEach(function (b) {
      b.onclick = function () { switchPanel(b.dataset.panel); };
    });

    /* 左右滑动两页：唱片 → 内容 */
    var sx = 0, sy = 0, swiping = false;
    var pages = $('#pPages');
    pages.addEventListener('touchstart', function (e) {
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; swiping = true;
    }, { passive: true });
    pages.addEventListener('touchend', function (e) {
      if (!swiping) return;
      swiping = false;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0 && page < 1) setPage(page + 1);
        if (dx > 0 && page > 0) setPage(page - 1);
      }
    });
    pages.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) > 40) {
        if (e.deltaX > 0 && page < 1) setPage(page + 1);
        if (e.deltaX < 0 && page > 0) setPage(page - 1);
      }
    }, { passive: true });

    /* 数据事件 */
    function syncQueueBtns() {
      var empty = !(App.S && App.S.queue && App.S.queue.length);
      ['btnPrev', 'btnNext'].forEach(function (id) {
        var b = $('#' + id); if (!b) return;
        b.disabled = empty;
        b.setAttribute('aria-disabled', empty ? 'true' : 'false');
        b.classList.toggle('is-off', empty);
      });
      var mmN = $('#miniNext'); if (mmN) { mmN.disabled = empty; mmN.classList.toggle('is-off', empty); }
    }
    syncQueueBtns();
    App.on('queue', syncQueueBtns);
    App.on('song', function (s) {
      syncQueueBtns();
      paintSong(s);
      $('#mini').classList.add('on');
      $('#miniTitle').textContent = s.name;
      $('#miniArtist').textContent = s.artist;
      $('#miniCover').innerHTML = s.cover ? '<img src="' + esc(s.cover) + '" alt="">' : '♪';
    });
    App.on('time', function (d) { paintTime(d.t, d.d); });
    App.on('playing', function (on) {
      paintPlayIcon(on);
      $('#player').classList.toggle('playing', on);
    });
    App.on('loop', paintLoop);
    App.on('vol', paintVol);
    var lyrEmptyTimer = 0;
    function clearLyricDisplay() {
      clearTimeout(lyrEmptyTimer); lyrEmptyTimer = 0;
      if (window.AMLLBridge) window.AMLLBridge.clear();
      var tr = lyrTrackEl();
      if (tr) { tr.innerHTML = ''; tr.style.transition = 'none'; tr.style.transform = 'translate3d(0,0,0)'; tr.dataset.alignY = ''; }
      var b = $('#pBadges .lyric-src'); if (b) b.style.display = 'none';
      lyrKey = 'empty'; lyrItems = []; lastLyrIdx = -2; lyrCur = 0; lyrPlaced = false;
    }
    App.on('lyric', function () {
      var list = cleanLyric(App.lyric());
      var loading = !!(App.S && App.S.lyricLoading);
      lyrKey = ''; lyrItems = []; lastLyrIdx = -2;
      clearTimeout(lyrEmptyTimer); lyrEmptyTimer = 0;
      if (!list.length && loading) {
        /* 新歌加载歌词期间先保留旧画面，超过 160ms 仍没回来再清空，避免“纯音乐”占位闪一下 */
        lyrEmptyTimer = setTimeout(function () {
          if (cleanLyric(App.lyric()).length || !(App.S && App.S.lyricLoading)) return;
          clearLyricDisplay();
        }, 160);
        return;
      }
      if (page === 1) paintLyric(App.audio.currentTime || 0);
    });
    App.on('loading', function (on) {
      var pl = $('#player');
      if (pl) pl.classList.toggle('loading', !!on);
      var mm = $('#mini');
      if (mm) mm.classList.toggle('loading', !!on);
      if (on) { var pn0 = $('#pNote'); if (pn0) pn0.classList.remove('on'); }
      if (!on) { var pe = $('#pErr'); if (pe) pe.classList.remove('on'); }
    });
    App.on('comments', paintComments);
    var peEl = $('#pErr');
    if (peEl) peEl.onclick = function () { peEl.classList.remove('on'); App.playAt(App.S.qi); };
    var pNoteTimer = 0;
    var pnNext = $('#pNoteNext');
    if (pnNext) pnNext.onclick = function () { $('#pNote').classList.remove('on'); App.next(false); };
    App.on('meta', function () { var cs = App.current(); if (cs) syncQQRowState(cs); paintBadges(''); });
    App.on('netmsg', function (txt) { if (txt) toast(String(txt)); });
    App.on('error', function (m) {
      var t = String((m && m.message) || m || '');
      if (m && m.netFail) {
        /* 断流重试耗尽：只留底部一行轻提示，不弹红框；内核会自动切下一首 */
        var pnN = $('#pNote'), pnTx = $('#pNoteTxt');
        if (pnTx) pnTx.textContent = m.fatal ? '网络不稳定，点播放器重试' : '连接不稳定，已切下一首';
        if (pnN) { pnN.classList.add('on'); clearTimeout(pNoteTimer); pNoteTimer = setTimeout(function () { pnN.classList.remove('on'); }, 5000); }
        paintBadges(m.fatal ? '播放失败' : '');
        if (m.fatal) {
          var peF = $('#pErr');
          if (peF && App.current()) peF.classList.add('on');
        }
        return;
      }
      if (m && m.needQQ) {
        /* QQ 没登录：直接把扫码卡片弹出来，扫完自动续播 */
        pendingQQPlay = App.S.qi;
        $('#loginSheet').classList.add('on');
        startLogin('qq');
        paintBadges('扫完码自动播放');
        return;
      }
      var curQ = App.current();
      if (m && m.qqBlocked) {
        if (curQ) { curQ._blocked = true; syncQQRowState(curQ); }
        var pnB = $('#pNote'); if (pnB) pnB.classList.remove('on');
        var peB = $('#pErr'); if (peB) peB.classList.remove('on');
        paintBadges('');
        return;
      }
      var isVip = /会员|权限|版权/.test(t);
      if (isVip && curQ && curQ.src === 'qq') {
        curQ._blocked = true; syncQQRowState(curQ);
        paintBadges('');
        return;
      }
      toast(t);
      paintBadges(/后端|relay|服务地址/i.test(t) ? '需要连后端才能播' : (t.length > 16 ? t.slice(0, 16) + '…' : t));
      var pe = $('#pErr');
      if (pe && App.current()) {
        var pt = $('#pErrTitle'), pn = $('#pErrNote');
        if (pt) pt.textContent = '播放失败';
        if (pn) pn.textContent = (t.length > 26 ? t.slice(0, 26) + '…' : t) + ' · 点这里重试';
        pe.classList.add('on');
      }
    });
    App.on('recent', paintRecent);
    App.on('trialend', function () {
      paintBadges('');
    });
    App.on('auth', function () { paintHeader(); if (S.view === 'me') renderMe(); });
    App.on('song', function () { paintFav(); });
    App.on('favchange', function () { if (S.view === 'me') renderMe(); });
  }

  /* ================= 启动 ================= */

  /* 小播放器可拖拽，位置记住 */
  function miniPosKey() { return (LS && LS.miniPos) || 'fc3.miniPos'; }
  function miniLoad() {
    try { var p = JSON.parse(localStorage.getItem(miniPosKey()) || 'null'); return p && typeof p.x === 'number' ? p : null; } catch (e) { return null; }
  }
  function miniSave(p) { try { localStorage.setItem(miniPosKey(), JSON.stringify(p)); } catch (e) {} }
  function miniApply(el, p) {
    if (!p) return;
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    el.style.right = 'auto'; el.style.bottom = 'auto';
  }
  function initMiniDrag() {
    var el = $('#mini');
    if (!el || el.dataset.drag) return;
    el.dataset.drag = '1';
    miniApply(el, miniLoad());
    var st = null, moved = false;
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      var r = el.getBoundingClientRect();
      st = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, w: r.width, h: r.height };
      moved = false;
      try { el.setPointerCapture(e.pointerId); } catch (er) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!st) return;
      var dx = e.clientX - st.sx, dy = e.clientY - st.sy;
      if (!moved && Math.sqrt(dx * dx + dy * dy) < 7) return;
      moved = true;
      el.classList.add('dragging', 'grabbed');
      var maxX = window.innerWidth - st.w - 8, maxY = window.innerHeight - st.h - 76;
      var x = Math.max(8, Math.min(st.ox + dx, Math.max(8, maxX)));
      var y = Math.max(8, Math.min(st.oy + dy, Math.max(8, maxY)));
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
    });
    function end(e) {
      if (!st) return;
      st = null;
      el.classList.remove('dragging', 'grabbed');
      if (moved) {
        var r = el.getBoundingClientRect();
        var snapX = Math.round(r.left);
        var mid = window.innerWidth / 2;
        if (snapX < 24) snapX = 10;
        else if (snapX + r.width > window.innerWidth - 24) snapX = Math.round(window.innerWidth - r.width - 10);
        if (Math.abs(snapX - r.left) > 0.5) {
          el.style.transition = 'left .22s cubic-bezier(.2,.8,.2,1)';
          el.style.left = snapX + 'px';
          setTimeout(function () { el.style.transition = ''; }, 240);
        }
        miniSave({ x: snapX, y: Math.round(r.top) });
        setTimeout(function () { moved = false; }, 80);
      }
      try { el.releasePointerCapture(e.pointerId); } catch (er) {}
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', function (e) {
      if (moved) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener('resize', function () {
      var p = miniLoad();
      if (p) {
        var r = el.getBoundingClientRect();
        var maxX = window.innerWidth - r.width - 8, maxY = window.innerHeight - r.height - 76;
        miniApply(el, { x: Math.min(p.x, Math.max(8, maxX)), y: Math.min(p.y, Math.max(8, maxY)) });
      }
      if (document.getElementById('player').classList.contains('on')) {
        lyrPlaced = false;
        showPanel(lastPanel, true);
        paintLyric(App.audio.currentTime || 0);
      }
    });
  }

  /* ================= 系统联动自检 / 深度联动 ================= */
  var linkState = { diagOpen: false, adbOpen: false, vivoOpen: false };

  function getLinkDiag() {
    if (window.LiutiNative && typeof LiutiNative.diag === 'function') {
      try {
        var d = JSON.parse(LiutiNative.diag());
        d.native = true;
        return d;
      } catch (e) {}
    }
    var cur = App.current();
    var ms = ('mediaSession' in navigator);
    var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    var line = '';
    try { if (window.LiutiLyric) line = LiutiLyric.currentLine() || ''; } catch (e) {}
    var playing = !!(App.audio && !App.audio.paused);
    return {
      native: false, brand: '浏览器 / PWA', manufacturer: '', model: (navigator.userAgent || '').slice(0, 90),
      android: '', sdk: 0, notification: perm === 'granted', notificationPerm: perm,
      battery: true, overlay: false, service: true, session: ms, focus: playing,
      playing: playing, title: cur ? ((cur.name || '') + (cur.artist ? ' - ' + cur.artist : '')) : '',
      cardMode: 'auto', hideCard: false, liveLine: line, vivoWhitelist: '', vivoListed: false,
      oem: '', osName: '', osVersion: '', osLabel: '', entryHint: '', harmonyNext: false
    };
  }

  var DEVICE_TEST_KEY = 'fc.deviceAcceptance.v1';
  var DEVICE_TESTS = [
    ['install', '覆盖安装后从桌面冷启动，固定进入首页'],
    ['playback', '播放 / 暂停 / 上下首 / 拖动进度正常'],
    ['media', '锁屏、通知栏、蓝牙耳机媒体键可控制'],
    ['focus', '后台播放、拔耳机暂停、来电或导航混音正常'],
    ['files', '下载、本地音频 / LRC 导入和系统文件选择正常'],
    ['network', '弱网或断网显示重试页，恢复后可继续播放'],
    ['widget', '桌面组件、悬浮歌词、快捷磁贴按机型可用'],
    ['rights', '免费歌无 VIP 标；VIP / 30 秒试听符合账号权益'],
    ['report', '记录机型、系统版本、异常截图并分享诊断报告']
  ];

  function loadDeviceTests() {
    try { return JSON.parse(localStorage.getItem(DEVICE_TEST_KEY)) || {}; }
    catch (e) { return {}; }
  }

  function saveDeviceTests(state) {
    try { localStorage.setItem(DEVICE_TEST_KEY, JSON.stringify(state || {})); } catch (e) {}
  }

  function deviceTestDone(state) {
    return DEVICE_TESTS.filter(function (item) { return !!(state || {})[item[0]]; }).length;
  }

  function deviceTestText() {
    var state = loadDeviceTests();
    var done = deviceTestDone(state);
    var lines = ['真机验收清单：' + done + '/' + DEVICE_TESTS.length];
    DEVICE_TESTS.forEach(function (item) {
      lines.push((state[item[0]] ? '[x] ' : '[ ] ') + item[1]);
    });
    return lines.join('\n');
  }

  function linkDiagText(d) {
    var modeName = d.cardMode === 'show' ? '始终显示' : (d.cardMode === 'hide' ? '始终隐藏' : '跟随品牌（vivo 自动隐藏）');
    var lines = [
      'Fluid Cloud · 系统联动诊断',
      '时间：' + new Date().toLocaleString(),
      '客户端：' + (d.native ? ('APK V' + d.version) : '浏览器 / PWA'),
      '品牌机型：' + (d.brand || '-') + ' / ' + (d.model || '-'),
      d.native ? ('系统：Android ' + (d.android || '-') + ' (SDK ' + (d.sdk || '-') + ')') : ('浏览器：' + (d.model || '-'))
    ];
    if (d.native) {
      lines.push('ROM 识别：' + (d.osLabel || d.osName || '-') + '（' + (d.oem || 'generic') + '）');
      lines.push('系统媒体入口：' + (d.entryHint || '-'));
    }
    lines = lines.concat([
      '通知权限：' + (d.notification ? '已开启' : '未开启'),
      d.native ? ('后台保活：' + (d.battery ? '已忽略电池优化' : '未忽略电池优化')) : '后台方式：页面 / PWA',
      '媒体会话：' + (d.session ? '已激活' : '未激活'),
      '音频焦点：' + (d.focus ? '持有中' : '未持有'),
      '悬浮窗权限：' + (d.overlay ? '已授权' : '未授权'),
      '通知栏音乐卡：' + modeName + (d.hideCard ? '（当前隐藏）' : '（当前显示）'),
      '播放状态：' + (d.playing ? '播放中' : '已暂停') + (d.title ? ' · ' + d.title : ''),
      '当前歌词行：' + (d.liveLine || (d.native ? '由原生媒体会话读取' : '-'))
    ]);
    if (d.native) {
      lines.push(d.oem === 'originos'
        ? ('vivo 白名单：' + (d.vivoListed ? '已包含' : (d.vivoWhitelist ? '未包含' : '未读取到')))
        : ('vivo 白名单：不适用（当前为 ' + (d.oem || 'generic') + '）'));
    } else {
      lines.push('vivo 白名单：仅 APK 读取');
    }
    lines.push('');
    lines.push(deviceTestText());
    return lines.join('\n');
  }

  function linkCopy(text, okMsg) {
    var done = function () { toast(okMsg || '已复制'); };
    try {
      if (window.LiutiNative && typeof LiutiNative.copyText === 'function') { LiutiNative.copyText(text); done(); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done).catch(function () { toast('复制失败，请长按选中'); }); return; }
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done();
    } catch (e) { toast('复制失败，请长按选中'); }
  }

  function linkShare(text) {
    try {
      if (window.LiutiNative && typeof LiutiNative.shareText === 'function') { LiutiNative.shareText('Fluid Cloud · 系统联动诊断', text); return; }
      if (navigator.share) { navigator.share({ title: 'Fluid Cloud · 系统联动诊断', text: text }).catch(function () {}); return; }
      linkCopy(text, '当前环境不支持系统分享，已复制诊断信息');
    } catch (e) { linkCopy(text, '已复制诊断信息'); }
  }

  function adbGuideText() {
    return [
      '# 1. 查看当前白名单（输出是 JSON 数组，先完整复制）',
      'adb shell settings get system musicwidget_list_pkg_type_key',
      '',
      '# 2. 保留原数组内容，并把Fluid Cloud 包名追加为 JSON 字符串。例如原值只有本地音乐时：',
      "adb shell settings put system musicwidget_list_pkg_type_key '[\"com.android.bbkmusic.local\",\"com.liutiyun.music\"]'",
      '',
      '# 多个包名之间使用英文逗号，不要使用分号，也不要丢掉原有包名。',
      '# 这是非官方 ADB 白名单方案，仅适用于部分 OriginOS 版本；优先使用官方「音源应用管理」。'
    ].join('\n');
  }

  function linkItem(icon, title, desc, badge, cls, action, btnText, primary) {
    return '<div class="link-item"><span class="li-ico">' + icon + '</span><div class="li-txt"><b>' + title + '</b><small>' + desc + '</small></div>' +
      (badge ? '<span class="link-badge ' + (cls || '') + '">' + badge + '</span>' : '') +
      (action ? '<button class="link-btn' + (primary ? ' primary' : '') + '" data-link="' + action + '">' + btnText + '</button>' : '') + '</div>';
  }

  function renderLinkSheet() {
    var box = $('#linkBody'); if (!box) return;
    var d = getLinkDiag();
    window.__liutiLinkDiag = d;
    var native = !!d.native;
    var vivo = native && (/vivo|iqoo/i.test(String((d.brand || '') + ' ' + (d.manufacturer || ''))) || d.oem === 'originos');
    var oem = native ? String(d.oem || '') : '';
    var playing = !!d.playing;
    var testState = loadDeviceTests();
    var testDone = deviceTestDone(testState);
    var focusOk = playing ? !!d.focus : true;
    var notifOk = !!d.notification;
    var html = '';

    html += '<div class="link-hero' + (native && (!notifOk || !d.battery) ? ' warn' : '') + '"><span class="lh-dot"></span><div>' +
      '<b>' + (native ? '原生系统联动已连接' : '网页 Media Session 已启用') + '</b>' +
      '<small>' + (native
        ? (OemBrand(d) + (d.osLabel ? ' · ' + d.osLabel : '') + ' · 标准 MediaSession + 歌词行 + 音频焦点' + (d.hideCard ? ' · 已隐藏重复通知卡' : ''))
        : '锁屏 / 控制中心 / 蓝牙耳机使用浏览器媒体会话，逻辑与 APK 一致：歌名 - 歌手、当前歌词行、进度与播放控制') + '</small></div></div>';

    html += '<div class="link-sec"><h4>联动自检</h4></div><div class="link-list">';
    /* 1 通知权限 */
    if (native) {
      html += linkItem('🔔', '通知权限', notifOk ? '允许发送播放通知，系统媒体卡正常刷新' : '通知被关闭，部分 ROM 会限制前台媒体通知', notifOk ? '正常' : '未开启', notifOk ? 'ok' : 'bad', 'notif', '去开启');
    } else {
      var perm = d.notificationPerm || 'default';
      html += linkItem('🔔', '浏览器通知权限', perm === 'granted' ? '已授权；系统媒体控件同时由 Media Session 提供' : '可选：授权后网页通知可提醒正在播放（不影响媒体控制）', perm === 'granted' ? '已授权' : (perm === 'denied' ? '已拒绝' : '未请求'), perm === 'granted' ? 'ok' : 'web', perm === 'granted' || perm === 'denied' ? null : 'reqnotif', '授权');
    }
    /* 2 后台保活 / 页面 */
    if (native) {
      html += linkItem('🔋', '后台播放保活', d.battery ? '已忽略电池优化，锁屏后不易被系统清理' : '未忽略电池优化，部分 ROM 锁屏后可能限制后台播放', d.battery ? '正常' : '建议开启', d.battery ? 'ok' : 'warn', 'battery', '去设置');
    } else {
      html += linkItem('🔋', '后台播放方式', '浏览器 / PWA 由系统管理后台；安装为 PWA 或保持标签页可见更稳定', '网页', 'web');
    }
    /* 3 媒体会话 */
    html += linkItem('🎵', '系统媒体会话', d.session ? (native ? 'MediaBrowserService + MediaSession 已激活，锁屏 / 控制中心 / 原子卡片可读取元数据与歌词行' : 'navigator.mediaSession 已绑定：锁屏 / 控制中心 / 蓝牙耳机可控制') : '媒体会话未激活，先播放一首歌让页面启动播放服务', d.session ? '已激活' : '未激活', d.session ? 'ok' : 'bad');
    /* 4 音频焦点 */
    html += linkItem('🎚', '音频焦点 / 防冲突', native ? (focusOk ? '播放时独占音乐焦点；其他音乐 App 播放会自动暂停，导航语音只压低音量，拔出耳机会暂停' : '当前未持有焦点，其他音乐 App 播放时可能同时出声') : '音频焦点由浏览器统一管理，页面不会与系统其他播放器叠加请求焦点', focusOk ? '正常' : '未持有', focusOk ? 'ok' : 'warn');
    /* 5 悬浮窗 */
    if (native) html += linkItem('💬', '桌面歌词悬浮窗', d.overlay ? '悬浮窗权限已授权，桌面双行歌词可用' : '未授权悬浮窗，桌面歌词无法显示', d.overlay ? '已授权' : '未授权', d.overlay ? 'ok' : 'warn', d.overlay ? null : 'overlay', '去授权', !d.overlay);
    /* 6 快捷磁贴 */
    if (native) html += linkItem('▦', '控制中心快捷磁贴', d.sdk >= 33 ? '点按「一键添加」在系统弹窗确认；没有弹窗时去控制中心编辑 → 添加「Fluid Cloud」' : '控制中心编辑 → 添加「Fluid Cloud」磁贴，点按播放 / 暂停', '可添加', 'web', d.sdk >= 33 ? 'addtile' : 'app', d.sdk >= 33 ? '一键添加' : '打开应用设置');
    else html += linkItem('▦', '系统媒体面板', '浏览器自带的媒体控件会出现在锁屏 / 控制中心；无需单独安装磁贴', '浏览器', 'web');
    html += '</div>';

    /* 通知栏音乐卡策略 */
    if (native) {
      var modes = [['auto', '跟随品牌', 'vivo 自动隐藏'], ['show', '始终显示', '保留通知栏音乐卡'], ['hide', '始终隐藏', '只留系统媒体会话']];
      html += '<div class="link-sec"><h4>通知栏音乐卡</h4></div><div class="link-item" style="align-items:flex-start"><div class="li-txt"><b>是否显示通知栏音乐卡</b>' +
        '<small>vivo / iQOO 默认隐藏重复音乐卡，只保留顶部的原子岛 / 系统媒体卡；ColorOS、One UI、HarmonyOS、HyperOS 默认显示通知栏媒体卡。切换后立即生效。</small>' +
        '<div class="link-card-mode">' + modes.map(function (m) {
          return '<button class="' + (d.cardMode === m[0] ? 'on' : '') + '" data-cardmode="' + m[0] + '">' + m[1] + '<small>' + m[2] + '</small></button>';
        }).join('') + '</div></div></div>';
    }

    /* vivo 音源管理 */
    if (vivo) {
      var wl = String(d.vivoWhitelist || '');
      var wlDesc = d.vivoListed ? '系统音源白名单已包含 com.liutiyun.music' : (wl ? ('当前白名单未包含 com.liutiyun.music（已读取原值：' + esc(wl.length > 70 ? wl.slice(0, 70) + '…' : wl) + '）') : '未读取到白名单；请在官方「音源应用管理」里手动添加Fluid Cloud');
      html += '<div class="link-sec"><h4>vivo / iQOO 音源管理</h4></div><div class="link-list">' +
        linkItem('🎧', '原子随身听音源', wlDesc, d.vivoListed ? '已包含' : '待确认', d.vivoListed ? 'ok' : 'warn', 'vivo', '打开音源管理', true) +
        linkItem('⚡', '自启动管理', '允许Fluid Cloud后台活动；点按尝试打开 OriginOS 自启动管理页', '去设置', 'web', 'autostart', '打开') +
        linkItem('🔋', '耗电管理', '关闭耗电异常优化或允许后台高耗电，避免锁屏后中断播放', '去设置', 'web', 'power', '打开') + '</div>' +
        '<div class="link-tips"><b>官方步骤：</b>控制中心长按音乐控件 → 右上角设置 → 更多设置 → 音源应用管理 → 添加「Fluid Cloud」。旧版 OriginOS：原子随身听设置 → 添加音源，并开启「锁屏显示原子随身听」。<br><b>爱心/滚动歌词：</b>若点原子卡爱心后 App 内没有“已收藏/取消收藏”提示，说明该私有控件没有把点击回传给普通应用；请改用通知音乐卡或桌面小组件爱心。</div>';
    }

    /* ColorOS / 一加 / realme */
    if (oem === 'coloros') {
      html += '<div class="link-sec"><h4>ColorOS / 一加 / realme 联动</h4></div><div class="link-list">' +
        linkItem('☁', '流体云媒体胶囊', '控制中心 / 锁屏 / 通知中心自动显示标准媒体卡；状态栏「流体云」音乐胶囊走 OPPO 泛在服务媒体模板，需要 OPPO 白名单或合作接入，普通 APK 不能自行注册', '需厂商接入', 'warn') +
        linkItem('⚡', '自启动管理', '允许Fluid Cloud后台活动；点按尝试打开 ColorOS 自启动管理页，入口随版本变化，失败会跳到应用详情', '去设置', 'web', 'autostart', '打开') +
        linkItem('🔋', '耗电管理', '把Fluid Cloud设为「允许后台运行」，避免锁屏后被系统清理', '去设置', 'web', 'power', '打开') + '</div>' +
        '<div class="link-tips"><b>系统入口：</b>播放后下拉控制中心、锁屏或通知中心即可看到「歌名 - 歌手 / 当前歌词」与播放控制。想在 ColorOS 流体云显示音乐胶囊，需要 OPPO 将本应用列入媒体白名单，本 App 不会伪造胶囊。</div>';
    }

    /* 三星 One UI */
    if (oem === 'oneui') {
      html += '<div class="link-sec"><h4>三星 One UI · Now Bar / 媒体播放器</h4></div><div class="link-list">' +
        linkItem('📱', 'Now Bar / 锁屏媒体播放器', 'One UI 7 起，后台播放的媒体应用由系统显示在 Now Bar、锁屏媒体播放器与通知栏；非媒体实时通知才需要三星白名单', '系统读取', 'ok') +
        linkItem('🔋', '电池 / 休眠应用', '把Fluid Cloud移出「休眠应用 / 深度休眠应用」并允许后台活动，避免锁屏后被限制', '去设置', 'web', 'power', '打开') +
        linkItem('⚙', 'One UI 8 实时通知', 'Android 16 / One UI 8 上第三方应用需先在「开发者选项 → Live notifications for all apps（为所有应用开启实时通知）」放行，系统才会把受支持的实时通知放进 Now Bar', '系统限制', 'warn') + '</div>' +
        '<div class="link-tips"><b>系统入口：</b>播放后锁屏底部 Now Bar、通知栏媒体卡与媒体播放器会自动显示；若没有出现，到「设置 → 锁定屏幕和 AOD → Now Bar → 实时通知」确认媒体播放器已启用。</div>';
    }

    /* 华为 HarmonyOS 安卓兼容版 / 荣耀 MagicOS */
    if (oem === 'harmonyos') {
      var magic = /magic/i.test(String(d.osLabel || ''));
      html += '<div class="link-sec"><h4>' + (magic ? '荣耀 MagicOS（安卓兼容）联动' : '华为 HarmonyOS（安卓兼容版）· 播控中心') + '</h4></div><div class="link-list">' +
        linkItem('🎵', '播控中心 / 锁屏媒体卡', 'HarmonyOS 2–4、EMUI 等安卓兼容版由系统自动读取 MediaSession，锁屏、通知栏与播控中心显示歌名 / 歌手 / 当前歌词 / 进度', '自动显示', 'ok') +
        linkItem('⚡', '应用启动管理', '关闭「自动管理」，允许自启动、关联启动与后台活动，避免锁屏后被系统清理', '去设置', 'web', 'autostart', '打开') +
        linkItem('🔋', '受保护应用 / 后台活动', '在电池 → 启动管理中把Fluid Cloud设为手动管理并允许后台运行', '去设置', 'web', 'power', '打开') + '</div>' +
        '<div class="link-tips"><b>边界：</b>纯血 HarmonyOS NEXT 不能安装 Android APK，也不走 Android MediaSession，本页不适用；安卓兼容版按标准媒体会话显示，播控卡外观由系统决定。</div>';
    }
    if (oem === 'harmony-next') {
      html += '<div class="link-sec"><h4>HarmonyOS NEXT 安卓兼容环境</h4></div><div class="link-list">' +
        linkItem('⚠', '兼容环境提示', '检测到 HarmonyOS NEXT 的安卓兼容环境：当前只能走标准 MediaSession，由系统兼容层接管媒体卡；纯血 HarmonyOS NEXT 无法安装本 APK', '兼容模式', 'warn') + '</div>';
    }

    /* 小米 HyperOS / MIUI */
    if (oem === 'hyperos') {
      html += '<div class="link-sec"><h4>小米 HyperOS / MIUI 联动</h4></div><div class="link-list">' +
        linkItem('🎵', '控制中心媒体卡 / 锁屏', '系统自动读取 MediaSession：控制中心大媒体块、锁屏与通知栏显示封面、歌名、歌词行与进度', '自动显示', 'ok') +
        linkItem('⚡', '自启动管理', '在安全中心 → 自启动管理中允许Fluid Cloud后台运行', '去设置', 'web', 'autostart', '打开') +
        linkItem('🔋', '省电策略', '将Fluid Cloud的省电策略设为「无限制」，避免后台被清理', '去设置', 'web', 'power', '打开') + '</div>';
    }

    /* 真机验收清单 */
    html += '<div class="link-sec"><h4>真机验收清单</h4><span class="link-test-count">' + testDone + '/' + DEVICE_TESTS.length + '</span></div>';
    html += '<div class="link-test-card"><div class="link-test-bar"><i style="width:' + Math.round(testDone / DEVICE_TESTS.length * 100) + '%"></i></div>';
    DEVICE_TESTS.forEach(function (item) {
      html += '<label class="link-test-item"><input type="checkbox" data-testkey="' + item[0] + '"' + (testState[item[0]] ? ' checked' : '') + '><span>' + esc(item[1]) + '</span></label>';
    });
    html += '<div class="link-actions"><button data-link="copydiag">复制清单和诊断</button><button class="primary" data-link="share">分享测试报告</button></div>';
    html += '<div class="link-tips">勾选状态只保存在本机；测出问题时直接分享诊断报告，里面会带机型、系统、媒体会话和未通过项。</div></div>';

    /* 高级 · 深度联动 */
    html += '<div class="link-sec"><h4>高级 · 深度联动（可选）</h4></div><div class="link-list">';
    html += '<div class="link-item"><span class="li-ico">⌁</span><div class="li-txt"><b>导出媒体会话诊断</b><small>生成当前通知、媒体会话、音频焦点、歌词行与白名单状态，方便排查</small></div><button class="link-btn" data-link="diag">' + (linkState.diagOpen ? '收起' : '生成') + '</button></div>';
    if (linkState.diagOpen) {
      html += '<div class="link-code" id="linkDiagCode">' + esc(linkDiagText(d)) + '</div>' +
        '<div class="link-actions"><button data-link="copydiag">复制诊断</button><button class="primary" data-link="share">系统分享</button></div>';
    }
    if (vivo) {
      html += '<div class="link-item"><span class="li-ico">📖</span><div class="li-txt"><b>vivo 音源管理步骤</b><small>官方入口与旧版入口说明，避免直接改系统白名单</small></div><button class="link-btn" data-link="vivo"><small>打开音源管理</small></button></div>';
      html += '<div class="link-item"><span class="li-ico">⌨</span><div class="li-txt"><b>ADB 白名单说明</b><small>仅高级用户可选，非官方方案，系统更新后可能失效</small></div><button class="link-btn" data-link="adb">' + (linkState.adbOpen ? '收起' : '查看') + '</button></div>';
      if (linkState.adbOpen) {
        html += '<div class="link-code" id="linkAdbCode">' + esc(adbGuideText()) + '</div>' +
          '<div class="link-actions"><button data-link="copyadb">复制 ADB 说明</button></div>' +
          '<div class="link-tips">普通 App 不能自行写系统白名单；先尝试官方「音源应用管理」，不要覆盖原有白名单值。</div>';
      }
    }
    html += '<div class="link-item"><span class="li-ico">↗</span><div class="li-txt"><b>系统分享导入</b><small>在网易云 / QQ 音乐分享歌曲或歌单 → 选择「Fluid Cloud」；歌单自动导入，网易云单曲直接播放，QQ 单曲按分享文案搜索</small></div><span class="link-badge web">' + (native ? '已支持' : 'APK') + '</span></div>';
    html += '</div>';

    html += '<div class="link-foot">免 Root 兼容模式：只写入标准媒体会话、歌词行与 LRC 扩展。<br>原子随身听滚动歌词、ColorOS 媒体流体云胶囊、三星 Now Bar 非媒体实时通知、HarmonyOS 私有卡片均属厂商白名单或合作能力，本 App 不伪造，也不会自动修改系统白名单。</div>';
    box.innerHTML = html;

    box.onclick = function (e) {
      var cm = e.target.closest('[data-cardmode]');
      if (cm) {
        var mode = cm.dataset.cardmode;
        try { if (window.LiutiNative && LiutiNative.setCardMode) LiutiNative.setCardMode(mode); } catch (err) {}
        toast('通知栏音乐卡：' + (mode === 'show' ? '始终显示' : mode === 'hide' ? '始终隐藏' : '跟随品牌'));
        renderLinkSheet();
        return;
      }
      var t = e.target.closest('[data-link]'); if (!t) return;
      var a = t.dataset.link;
      if (a === 'notif') { try { LiutiNative.openNotificationSettings(); } catch (err) {} return; }
      if (a === 'battery') { try { LiutiNative.openBatterySettings(); } catch (err) {} return; }
      if (a === 'autostart') {
        var asOk = false;
        try { asOk = !!(LiutiNative.openAutoStartSettings && LiutiNative.openAutoStartSettings()); } catch (err) {}
        if (!asOk) toast('未识别到本机自启动页，已打开应用详情');
        return;
      }
      if (a === 'power') {
        var pwOk = false;
        try { pwOk = !!(LiutiNative.openPowerSettings && LiutiNative.openPowerSettings()); } catch (err) {}
        if (!pwOk) toast('未识别到本机省电设置页，已打开电池优化设置');
        return;
      }
      if (a === 'overlay') { try { LiutiNative.requestOverlay(); } catch (err) {} return; }
      if (a === 'app') { try { LiutiNative.openAppDetails(); } catch (err) {} return; }
      if (a === 'vivo') { try { LiutiNative.openVivoSourceSettings(); } catch (err) {} return; }
      if (a === 'addtile') {
        var ok = false; try { ok = !!(LiutiNative.addTile && LiutiNative.addTile()); } catch (err) {}
        toast(ok ? '已请求添加磁贴，请在系统弹窗确认' : '请在控制中心编辑里添加「Fluid Cloud」');
        return;
      }
      if (a === 'reqnotif') {
        if ('Notification' in window && Notification.requestPermission) Notification.requestPermission().then(function () { renderLinkSheet(); });
        return;
      }
      if (a === 'diag') { linkState.diagOpen = !linkState.diagOpen; renderLinkSheet(); return; }
      if (a === 'copydiag') { linkCopy(linkDiagText(getLinkDiag()), '诊断信息已复制'); return; }
      if (a === 'share') { linkShare(linkDiagText(getLinkDiag())); return; }
      if (a === 'adb') { linkState.adbOpen = !linkState.adbOpen; renderLinkSheet(); return; }
      if (a === 'copyadb') { linkCopy(adbGuideText(), 'ADB 说明已复制'); return; }
    };

    box.onchange = function (e) {
      var input = e.target.closest('[data-testkey]');
      if (!input) return;
      var state = loadDeviceTests();
      state[input.dataset.testkey] = !!input.checked;
      saveDeviceTests(state);
      var done = deviceTestDone(state);
      var count = box.querySelector('.link-test-count');
      var bar = box.querySelector('.link-test-bar i');
      if (count) count.textContent = done + '/' + DEVICE_TESTS.length;
      if (bar) bar.style.width = Math.round(done / DEVICE_TESTS.length * 100) + '%';
    };
  }

  function OemBrand(d) {
    var s = String((d.brand || '') + ' ' + (d.manufacturer || '')).toLowerCase();
    if (s.indexOf('vivo') >= 0 || s.indexOf('iqoo') >= 0) return 'vivo / iQOO';
    return d.brand || 'Android';
  }

  function openLinkSheet() {
    var s = $('#linkSheet'); if (!s) return;
    renderLinkSheet();
    s.classList.add('on');
  }

  /* ================= 系统分享导入 ================= */
  function resolveNeteaseSong(id) {
    toast('正在读取分享的单曲…');
    App.ncm('/song/detail', { ids: String(id) }).then(function (j) {
      var raw = j && j.songs && j.songs[0];
      if (!raw) throw new Error('没读到这首网易云单曲');
      var song = App.mapNcmSong(raw);
      App.playList([song], 0);
      toast('已从分享链接播放：' + song.name);
    }).catch(function (e) { toast((e && e.message) || '分享单曲读取失败'); });
  }

  function shareSearchFallback(raw) {
    var q = String(raw || '').replace(/https?:\/\/[^\s]+/ig, ' ').replace(/[#＃].*$/g, ' ').replace(/\s+/g, ' ').trim();
    if (!q) { toast('分享内容里没有可识别的歌名或链接'); return false; }
    var kw = $('#kw'); if (kw) kw.value = q;
    go('search');
    doSearch(q);
    toast('已按分享内容搜索：' + (q.length > 18 ? q.slice(0, 18) + '…' : q));
    return true;
  }

  window.LiutiShare = {
    receive: function (text) {
      var raw = String(text == null ? '' : text).trim();
      if (!raw) return false;
      var um = raw.match(/https?:\/\/[^\s]+/i);
      var url = um ? um[0].replace(/[),.，。）]+$/, '') : '';
      try {
        if (url && /(playlist|disstid|toplist)/i.test(url)) {
          ensureImportSheet();
          var s = $('#importSheet'); if (s) s.classList.add('on');
          var inp = $('#impUrl'); if (inp) inp.value = raw;
          setTimeout(function () { doImport(); }, 200);
          return true;
        }
        if (url && /163cn\.tv|url\.cn|urlshare\.cn/i.test(url)) {
          ensureImportSheet();
          var s2 = $('#importSheet'); if (s2) s2.classList.add('on');
          var inp2 = $('#impUrl'); if (inp2) inp2.value = raw;
          toast('检测到短链，导入时会提示需要完整链接');
          return true;
        }
        if (url && /163\.com/i.test(url) && /song/i.test(url)) {
          var nm = url.match(/song\/(\d+)/i) || url.match(/[?&#]id=(\d+)/i);
          if (nm) { resolveNeteaseSong(nm[1]); return true; }
        }
        if (url && /qq\.com/i.test(url) && /songDetail/i.test(url)) {
          return shareSearchFallback(raw);
        }
      } catch (e) {
        toast((e && e.message) || '分享内容解析失败');
        return false;
      }
      return shareSearchFallback(raw);
    }
  };

  window.LiutiUI = {
    toggleFav: toggleFav, setFav: setFav, paintFav: paintFav, favs: favs, isFav: isFav,
    openFav: openFavDetail, openImport: openImportSheet,
    openImported: openImportedDetail, openLink: openLinkSheet, openNcmImport: openNcmImport, openSongActions: openSongActions
  };

  function boot() {
    /* 旧版登录只拿到 QQ 互联票（没有 qm_keyst），留着只会一首首失败，启动时直接清掉逼重扫 */
    try {
      var oldCk = String(App.S.qqCk || '');
      if (oldCk && oldCk.indexOf('qm_keyst=') < 0 && oldCk.indexOf('qqmusic_key=') < 0) App.saveQQCookie('');
    } catch (e) {}
    App.applyTheme(App.theme());
    paintHeader(); paintLoop(); paintVol();
    bind();
    renderHome();
    paintSearch();

    /* 首屏 DOM 与基础事件已就绪，启动页可以在最短展示后淡出，不必等待图片/接口 */
    try {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          window.dispatchEvent(new Event('fc:app-ready'));
        });
      });
    } catch (e) {
      setTimeout(function () { window.dispatchEvent(new Event('fc:app-ready')); }, 0);
    }

    var h = (location.hash || '').replace(/^#/, '');
    var m = h.match(/view=(\w+)/);
    var p = h.match(/playlist=(\w+)/);
    /* 开场动画交由 assets/boot.js 收场；这里只做最后兜底 */
    setTimeout(function () {
      var sp = document.getElementById('splash');
      if (sp && !sp.__v5done) sp.classList.add('gone');
    }, 5200);
    if (p) { go('home', true); openDetail(p[1]); return; }
    if (m) go(m[1], true);

    App.autoRelay().then(function (ok) {
      if (!ok) { paintServerTip(); return; }
      paintServerTip(); paintHeader();
      if (S.view === 'me') renderMe();
      if (S.view === 'comm') renderComm();
      App.refreshMe().then(function () { paintHeader(); });
    });
    App.newSongs(8).then(function (list) { if (!S.queue.length && list && list.length) { S.queue = list; App.emit('queue', S.queue.length); } }).catch(function () {});
    if (App.relay()) {
      App.probeRelay().then(function (r) {
        paintServerTip(); paintHeader();
        if (S.view === 'me') renderMe();
        if (S.view === 'comm') renderComm();
        if (r.kind === 'not-relay') toast('后端地址不通，不是Fluid Cloud 后端');
      });
    }
    App.backendVer().then(function (v) { if (v !== null && S.view === 'me') renderMe(); });
    initRowGestures();
    if (S.qqCk) App.qqProfile().then(function () { if (S.view === 'me') renderMe(); });
    if (S.ncmCk) App.ncmProfile().then(function () { if (S.view === 'me') renderMe(); });

    /* ?login=qq 直接弹出 QQ 音乐扫码 */
    try {
      var want = new URLSearchParams(location.search).get('login');
      if (want) setTimeout(function () { openLogin(want === 'netease' ? 'netease' : 'qq'); }, 600);
    } catch (e) {}
  }

  document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      var ls = $('#linkSheet');
      if (ls && ls.classList.contains('on')) renderLinkSheet();
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
