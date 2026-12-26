/* Fluid Cloud V15 · QQ 音乐歌单导入：把当前 QQ 歌曲加入自己的 QQ 音乐歌单
   入口：歌曲「⋯ / 长按 / 右键」菜单 →「加入 QQ 音乐歌单」（后端 /api/qq/playlist/add） */
(function () {
  var A = window.App;
  if (!A) return;
  if (!document.getElementById('v15-css')) {
    var st = document.createElement('style'); st.id = 'v15-css';
    st.textContent = '.qqimp-tip{font-size:11.5px;color:var(--dim2);margin:6px 2px 10px;line-height:1.6}.qqimp-loginbtn{margin-top:10px}#qqImpSheet .ncmimp-go.done{opacity:.7}';
    document.head.appendChild(st);
  }
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var lastRow = null, curSong = null, busy = false;

  /* 记住最近点过的歌曲行（⋯ 菜单是从行里打开的） */
  function rememberRow(e) {
    var row = e.target && e.target.closest && e.target.closest('.row[data-id]');
    if (row) lastRow = { src: row.dataset.src || '', id: row.dataset.id || '' };
  }
  document.addEventListener('click', rememberRow, true);
  document.addEventListener('pointerdown', rememberRow, true);
  document.addEventListener('contextmenu', rememberRow, true);

  function pickSong() {
    var cur = A.current && A.current();
    if (lastRow && lastRow.src === 'qq' && lastRow.id) {
      var mid = lastRow.id;
      if (cur && cur.src === 'qq' && (cur.mid === mid || cur.id === mid)) mid = cur.mid || cur.id;
      return { name: (cur && (cur.mid === mid || cur.id === mid)) ? cur.name : '当前歌曲', artist: (cur && (cur.mid === mid || cur.id === mid)) ? cur.artist : '', mid: mid, id: mid };
    }
    if (cur && cur.src === 'qq' && (cur.mid || cur.id)) {
      return { name: cur.name || '当前歌曲', artist: cur.artist || '', mid: cur.mid || cur.id, id: cur.id || cur.mid };
    }
    return null;
  }

  /* 歌曲操作菜单里把 QQ 歌曲的「不支持」换成可用按钮 */
  function patchActSheet() {
    var sheet = $('#songActSheet');
    if (!sheet || !sheet.classList.contains('on')) return;
    if (sheet.querySelector('#actQQImport')) return;
    var song = pickSong();
    if (!song) return;
    var dis = sheet.querySelector('.act-item.disabled');
    if (!dis || dis.textContent.indexOf('加入网易云歌单') < 0) return;
    var btn = document.createElement('button');
    btn.className = 'act-item primary'; btn.id = 'actQQImport'; btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v10.6a3.5 3.5 0 1 0 2 3.15V7h4V3h-6z"/></svg>加入 QQ 音乐歌单';
    btn.onclick = function () { sheet.classList.remove('on'); openSheet(song); };
    dis.parentNode.replaceChild(btn, dis);
  }
  var mo = new MutationObserver(function () {
    if ($('#songActSheet')) patchActSheet();
  });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  function openLogin() {
    var ls = $('#loginSheet'); if (!ls) return;
    ls.classList.add('on');
    var q = document.querySelector('#loginSeg [data-p="qq"]');
    if (q) q.click();
  }

  function ensureSheet() {
    var s = $('#qqImpSheet');
    if (s) return s;
    s = document.createElement('div'); s.className = 'sheet'; s.id = 'qqImpSheet';
    s.innerHTML = '<div class="mask" data-close></div><div class="panel">' +
      '<div class="ph"><div><b>加入 QQ 音乐歌单</b><small>选择你自己 QQ 音乐账号里的歌单</small></div><button class="x" data-close>✕</button></div>' +
      '<div class="ncmimp-song" id="qqImpSong"></div>' +
      '<div id="qqImpBody"></div>' +
      '<div class="tiny" id="qqImpNote"></div></div>';
    document.getElementById('app').appendChild(s);
    s.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { s.classList.remove('on'); return; }
      var lg = e.target.closest('#qqImpLogin');
      if (lg) { s.classList.remove('on'); openLogin(); return; }
      var row = e.target.closest('.ncmimp-row[data-pl]');
      if (row) doImport(row, s);
    });
    return s;
  }

  function songCard(song) {
    return '<div style="display:flex;align-items:center;gap:10px"><div style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#31c27c,#7c6cff);display:grid;place-items:center;color:#fff">♪</div>' +
      '<div style="flex:1;min-width:0"><b style="display:block;font-size:13.5px">' + esc(song.name) + '</b><small style="color:var(--dim2);font-size:11.5px">' + esc(song.artist || '') + '</small></div></div>';
  }

  function openSheet(song) {
    curSong = song;
    var s = ensureSheet();
    $('#qqImpSong').innerHTML = songCard(song);
    var body = $('#qqImpBody'), note = $('#qqImpNote');
    body.innerHTML = '<div class="ncmimp-empty">正在读取你的 QQ 音乐歌单…</div>'; note.textContent = '';
    s.classList.add('on');
    if (!A.S || !A.S.qqCk) { showLogin('还没有登录 QQ 音乐'); return; }
    loadList();
  }
  function showLogin(msg) {
    var body = $('#qqImpBody');
    body.innerHTML = '<div class="ncmimp-empty">' + esc(msg || '需要先登录 QQ 音乐') + '，登录后才能把歌加入你自己的 QQ 音乐歌单。<br><button class="btn-primary qqimp-loginbtn" id="qqImpLogin">扫码登录 QQ 音乐</button></div>';
    var note = $('#qqImpNote'); if (note) note.textContent = '';
  }
  function loadList() {
    var body = $('#qqImpBody'), note = $('#qqImpNote');
    body.innerHTML = '<div class="ncmimp-empty">正在读取你的 QQ 音乐歌单…</div>';
    A.qqPlaylists().then(function (list) {
      var own = (list || []).filter(function (p) { return p && p.id; });
      if (!own.length) { body.innerHTML = '<div class="ncmimp-empty">没读到你自建的 QQ 音乐歌单。先在 QQ 音乐里建一个歌单，再回来导入。</div>'; return; }
      body.innerHTML = own.map(function (p) {
        return '<div class="ncmimp-row" data-pl="' + esc(String(p.id)) + '" data-name="' + esc(p.name || '') + '">' +
          (p.cover ? '<img class="ncmimp-cover" src="' + esc(p.cover) + '" alt="" loading="lazy">' : '<span class="ncmimp-cover ph"></span>') +
          '<div class="ncmimp-info"><b>' + esc(p.name || '未命名歌单') + '</b><small>' + (p.count || 0) + ' 首</small></div>' +
          '<span class="ncmimp-go">加入</span></div>';
      }).join('');
      if (note) note.textContent = '点一下歌单，就把「' + (curSong.name || '当前歌曲') + '」加入你的 QQ 音乐歌单。';
    }).catch(function (e) {
      var m = (e && e.message) || '读取歌单失败';
      if (/登录|未登录|失效|扫码/.test(m)) showLogin(m);
      else body.innerHTML = '<div class="ncmimp-empty">' + esc(m) + '</div>';
    });
  }
  function doImport(row, sheet) {
    if (busy || !curSong) return;
    var plId = row.dataset.pl, plName = row.dataset.name || '';
    if (!/^\d+$/.test(String(plId))) { toastV('歌单 ID 异常'); return; }
    busy = true;
    var go = row.querySelector('.ncmimp-go'); if (go) go.textContent = '加入中…';
    var base = String(A.relay()).replace(/\/+$/, '');
    var url = base + '/api/qq/playlist/add?ck=' + encodeURIComponent(A.S.qqCk || '') + '&uin=' + encodeURIComponent(A.qqUin ? A.qqUin() : '') +
      '&dirid=' + encodeURIComponent(plId) + '&mid=' + encodeURIComponent(curSong.mid) + '&id=' + encodeURIComponent(curSong.id || curSong.mid);
    A.http(url, null, 22000).then(function (j) {
      busy = false;
      if (j.already || j.added === false) { if (go) { go.textContent = '已在歌单 ✓'; go.classList.add('done'); } toastV('这首歌已在「' + plName + '」里'); return; }
      if (j.ok) { if (go) { go.textContent = '已加入 ✓'; go.classList.add('done'); } row.classList.add('done'); toastV('已加入「' + plName + '」 ✓'); return; }
      throw new Error(j.err || '加入失败');
    }).catch(function (e) {
      busy = false; if (go) go.textContent = '加入';
      var m = (e && e.message) || '加入失败';
      toastV(m);
      if (/登录|失效/.test(m)) showLogin(m);
    });
  }
  function toastV(msg) {
    var t = document.getElementById('v14Toast');
    if (!t) { t = document.createElement('div'); t.id = 'v14Toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('on'); }, 2300);
  }

  window.FC15 = { open: openSheet };
})();