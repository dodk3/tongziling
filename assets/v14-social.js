/* Fluid Cloud V14 · 社区 2.0：动态流 / 歌手 / 关注 / 粉丝 / 通知 / 好友 / 宠物 + ClassIsland 课表联动 */
(function () {
  var A = window.App;
  if (!A || !A.socialFollow) return;
  var root = null, tab = 'feed', feedCache = [], unread = 0, ciData = null, ciTick = null, ciPoll = null;
  var TABS = [['feed', '动态'], ['artists', '歌手'], ['following', '关注'], ['followers', '粉丝'], ['notify', '通知'], ['friends', '好友'], ['pet', '宠物']];

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) {
    var t = document.getElementById('v14Toast');
    if (!t) { t = document.createElement('div'); t.id = 'v14Toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }
  function ago(ts) { try { return A.ago ? A.ago(ts) : ''; } catch (e) { return ''; } }
  function needLogin() { toast('先登录账号'); var b = document.getElementById('btnCommAuth'); if (b) b.click(); }
  function token() { try { return localStorage.getItem('fc3.token') || ''; } catch (e) { return ''; } }
  function relay() { return A.CFG && A.CFG.relay ? String(A.CFG.relay).replace(/\/+$/, '') : ''; }

  /* ---------- 私聊（复用底部 #chatSheet，改成歌手也能直接聊） ---------- */
  var chatPeer = null, chatTimer = null;
  function openChat(uid, nick) {
    if (!A.user()) return needLogin();
    chatPeer = String(uid);
    $('#chatTitle').textContent = nick || ('云友' + uid);
    var sub = $('#chatSub'); if (sub) sub.textContent = '消息存在后端，换设备也在';
    $('#chatSheet').classList.add('on');
    pullChat();
    clearInterval(chatTimer); chatTimer = setInterval(pullChat, 4000);
  }
  function pullChat() {
    if (!chatPeer) return;
    A.messagesOf(chatPeer).then(function (j) {
      var me = A.user() || {};
      var list = (j.list || []).slice().reverse();
      var box = $('#chatList');
      box.innerHTML = list.length ? list.map(function (m) {
        return '<div class="m' + (m.from === me.id ? ' me' : '') + '">' + esc(m.text) + '</div>';
      }).join('') : '<div class="empty">还没有消息，打个招呼</div>';
      box.scrollTop = box.scrollHeight;
    }).catch(function () {});
  }
  function bindChat() {
    var send = $('#chatSend'); if (!send) return;
    send.onclick = function () {
      var v = ($('#chatInput').value || '').trim();
      if (!v || !chatPeer) return;
      $('#chatInput').value = '';
      A.sendMessage(chatPeer, v).then(pullChat).catch(function (e) { toast(e.message); });
    };
    var inp = $('#chatInput');
    if (inp) inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') send.click(); });
    var sh = $('#chatSheet');
    if (sh) sh.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) { clearInterval(chatTimer); chatPeer = null; } });
  }

  /* ---------- 人物卡片（关注 / 私聊 / 歌手认证） ---------- */
  function uCard(u) {
    var isA = u.is_artist ? '<span class="v14-tag">歌手 · ' + esc(u.artist_name || u.nick) + '</span>' : '';
    return '<div class="v14-card"><div class="v14-u">' +
      '<div class="v14-av">' + (u.avatar ? '<img src="' + esc(u.avatar) + '" alt="">' : esc((u.nick || '友').slice(0, 1))) + '</div>' +
      '<div class="bd"><b data-usr="' + u.id + '">' + esc(u.nick) + '</b><small>' + u.followers + ' 粉丝 · ' + u.following + ' 关注' + (u.posts != null ? ' · ' + u.posts + ' 动态' : '') + '</small></div>' +
      '<div class="v14-btns">' +
      (u.is_following ? '<button class="off" data-unfollow="' + u.id + '">已关注</button>' : '<button class="pri" data-follow="' + u.id + '">+ 关注</button>') +
      '<button data-chat="' + u.id + '" data-nick="' + esc(u.nick) + '">私聊</button></div></div>' + (isA ? '<div style="margin-top:8px">' + isA + '</div>' : '') + '</div>';
  }

  function openProfile(uid) {
    if (!A.user()) return needLogin();
    A.socialUser(uid).then(function (j) {
      var u = j.user; var sh = ensureSheet();
      sh.querySelector('.panel').innerHTML = '<h3>' + esc(u.nick) + '</h3>' +
        '<p>' + (u.is_artist ? '歌手 · ' + esc(u.artist_name) : '云友') + '</p>' +
        '<div class="stat">' + u.followers + ' 粉丝 · ' + u.following + ' 关注 · ' + (u.posts || 0) + ' 动态</div>' +
        '<div class="v14-btns" style="justify-content:flex-start">' +
        (u.is_following ? '<button class="off" data-unfollow="' + u.id + '" data-chat="' + u.id + '" data-nick="' + esc(u.nick) + '">已关注</button>' : '') +
        (!u.is_following ? '<button class="pri" data-follow="' + u.id + '">+ 关注</button>' : '') +
        '<button data-chat="' + u.id + '" data-nick="' + esc(u.nick) + '">发消息</button></div>';
      sh.classList.add('on');
    }).catch(function (e) { toast(e.message); });
  }
  function ensureSheet() {
    var sh = document.getElementById('v14Sheet');
    if (!sh) {
      sh = document.createElement('div'); sh.id = 'v14Sheet'; sh.className = 'v14-sheet';
      sh.innerHTML = '<div class="mask" data-noclose="1"></div><div class="panel"></div>';
      document.body.appendChild(sh);
      sh.addEventListener('click', function (e) {
        if (e.target.classList.contains('mask') || e.target.closest('[data-sclose]')) sh.classList.remove('on');
        var f = e.target.closest('[data-follow]'), un = e.target.closest('[data-unfollow]'), ch = e.target.closest('[data-chat]');
        if (f) { A.socialFollow(f.dataset.follow).then(function () { toast('已关注'); sh.classList.remove('on'); refresh(); }).catch(function (er) { toast(er.message); }); }
        if (un) { A.socialUnfollow(un.dataset.unfollow).then(function () { toast('已取消关注'); sh.classList.remove('on'); refresh(); }).catch(function (er) { toast(er.message); }); }
        if (ch) { sh.classList.remove('on'); openChat(ch.dataset.chat, ch.dataset.nick); }
      });
    }
    return sh;
  }

  /* ---------- 各 Tab ---------- */
  function renderFeed(box) {
    box.innerHTML = '<div class="v14-empty">读取中…</div>';
    A.commList('all').then(function (list) {
      feedCache = list;
      if (!list.length) { box.innerHTML = '<div class="v14-empty">还没有动态，点右上角「发一条」做第一个</div>'; return; }
      box.innerHTML = list.map(function (p) {
        var song = p.song ? '<div class="v14-song" data-play="' + esc(p.id) + '">' +
          (p.song.cover ? '<img src="' + esc(p.song.cover) + '" loading="lazy" alt="">' : '<div class="v14-av">♪</div>') +
          '<div class="n"><b>' + esc(p.song.name || '') + '</b><small>' + esc(p.song.artist || '') + (p.song.src === 'qq' ? ' · QQ 音乐' : '') + '</small></div><span class="pl">▶</span></div>' : '';
        var kindT = ({ confession: '表白墙', daily: '日常', music: '音乐分享' })[p.kind] || '日常';
        return '<article class="v14-card"><div class="v14-post"><div class="v14-av">' + (p.anon ? '匿' : esc((p.name || '云').slice(0, 1))) + '</div>' +
          '<div class="bd"><div class="v14-meta"><b' + (p.uid && !p.anon ? ' data-usr="' + p.uid + '"' : '') + '>' + esc(p.name || '云友') + '</b><span class="v14-tag k">' + kindT + '</span><span>' + ago(p.ts) + '</span></div>' +
          (p.text ? '<p class="v14-txt">' + esc(p.text) + '</p>' : '') + song +
          '<div class="v14-foot"><button class="lk' + (p.liked ? ' on' : '') + '" data-like="' + esc(p.id) + '">' + (p.liked ? '♥' : '♡') + ' ' + (p.likes || 0) + '</button>' +
          (p.mine ? '<button class="dl" data-del="' + esc(p.id) + '">删除</button>' : '') + '</div></div></div></article>';
      }).join('');
    }).catch(function () { box.innerHTML = '<div class="v14-empty">社区读取失败，检查网络后重试</div>'; });
  }

  function renderArtists(box) {
    box.innerHTML = '<div class="v14-empty">读取中…</div>';
    A.artistsList().then(function (j) {
      var list = j.list || []; var me = A.user();
      var head = me ? '<div class="v14-card"><div class="v14-u"><div class="v14-av">🎤</div><div class="bd"><b>成为歌手</b><small>认证后出现在这里，别人可以关注你、直接私聊</small></div><div class="v14-btns"><button class="pri" id="v14Apply">' + (me.isArtist ? '修改艺名' : '申请成为歌手') + '</button></div></div></div>' : '';
      box.innerHTML = head + (list.length ? list.map(uCard).join('') : '<div class="v14-empty">还没有歌手，第一个申请吧</div>');
      var ap = document.getElementById('v14Apply');
      if (ap) ap.onclick = function () {
        var n = prompt('你的艺名', (A.user() || {}).nickname || '');
        if (n === null) return;
        A.artistApply(String(n || '').trim()).then(function (r) { toast(r.is_artist ? '已认证为歌手' : '已提交'); renderTab(); }).catch(function (e) { toast(e.message); });
      };
    }).catch(function (e) { box.innerHTML = '<div class="v14-empty">' + esc(e.message) + '</div>'; });
  }

  function renderFollowList(box, mine) {
    if (!A.user()) { box.innerHTML = '<div class="v14-empty">登录后查看「' + (mine === 'following' ? '关注' : '粉丝') + '」</div>'; return; }
    box.innerHTML = '<div class="v14-empty">读取中…</div>';
    var fn = mine === 'following' ? A.socialFollowing : A.socialFollowers;
    fn().then(function (j) {
      var list = j.list || [];
      box.innerHTML = list.length ? list.map(uCard).join('') : '<div class="v14-empty">' + (mine === 'following' ? '还没关注任何人，去「歌手」看看' : '还没有粉丝，多发动态吧') + '</div>';
    }).catch(function (e) { box.innerHTML = '<div class="v14-empty">' + esc(e.message) + '</div>'; });
  }

  function renderNotify(box) {
    if (!A.user()) { box.innerHTML = '<div class="v14-empty">登录后查看通知消息</div>'; return; }
    box.innerHTML = '<div class="v14-empty">读取中…</div>';
    A.notifications().then(function (j) {
      var list = j.list || []; unread = j.unread || 0; paintBell();
      var head = '<div class="v14-card"><div class="v14-u"><div class="v14-av">🔔</div><div class="bd"><b>通知消息</b><small>关注、私信、点赞都会在这里提醒</small></div><div class="v14-btns"><button id="v14ReadAll">全部已读</button></div></div></div>';
      var items = list.length ? list.map(function (n) {
        var ic = ({ follow: '＋', message: '✉', like: '♥' })[n.type] || '•';
        return '<div class="v14-card v14-nitem' + (n.read ? '' : ' unread') + '" data-nid="' + n.id + '" data-ntype="' + esc(n.type) + '" data-nref="' + esc(n.ref || '') + '" data-nactor="' + (n.actor && n.actor.id || '') + '" data-nnick="' + esc(n.actor && n.actor.nick || '') + '">' +
          (n.read ? '<div class="dot" style="background:transparent"></div>' : '<div class="dot"></div>') +
          '<div class="bd"><p>' + esc(n.text || '') + '</p><small>' + ago((n.ts || 0) * 1000) + '</small></div></div>';
      }).join('') : '<div class="v14-empty">暂时没有新通知</div>';
      var tk = token(), rl = relay();
      var ci = '<div class="v14-card"><div class="v14-u"><div class="v14-av">📅</div><div class="bd"><b>ClassIsland 课表联动</b><small>上下课自动上报，网页显示当前课程与倒计时</small></div></div>' +
        '<div class="v14-ci-set">在 ClassIsland 的自动化里添加动作「运行程序」，执行仓库 <code>tools/classisland/fc-classisland.ps1</code>（参数见脚本说明）。<br>上报地址：<code>' + esc(rl) + '/api/v4/classisland/report</code><br>你的令牌：<code>' + esc(tk ? tk.slice(0, 10) + '…' + tk.slice(-6) : '请先登录') + '</code><br><button class="v14-btn" id="v14CopyCi" style="margin-top:8px;border-radius:999px;padding:7px 13px;font-size:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#fff">复制上报命令</button></div></div>';
      box.innerHTML = head + items + ci;
      var ra = document.getElementById('v14ReadAll');
      if (ra) ra.onclick = function () { A.readNotifications({ all: 1 }).then(function () { unread = 0; paintBell(); renderTab(); }); };
      var cp = document.getElementById('v14CopyCi');
      if (cp) cp.onclick = function () {
        var cmd = 'powershell -ExecutionPolicy Bypass -File fc-classisland.ps1 -Relay "' + rl + '" -Token "' + tk + '" -State class -Subject "数学" -Lesson "第2节"';
        try { navigator.clipboard.writeText(cmd); toast('上报命令已复制'); } catch (e) { toast('复制失败'); }
      };
    }).catch(function (e) { box.innerHTML = '<div class="v14-empty">' + esc(e.message) + '</div>'; });
  }

  function renderFriends(box) {
    if (!A.user()) { box.innerHTML = '<div class="v14-empty">登录后可加好友、私聊</div>'; return; }
    box.innerHTML = '<div class="v14-row"><input id="v14Phone" maxlength="11" placeholder="对方手机号，加为好友"><button class="btn-primary v14-sm" id="v14AddF">添加</button></div><div id="v14FList"><div class="v14-empty">读取中…</div></div>';
    var add = document.getElementById('v14AddF');
    if (add) add.onclick = function () {
      var v = (document.getElementById('v14Phone').value || '').trim();
      A.friendAdd(v).then(function (j) { toast('已加上 ' + (j.friend && j.friend.nick || '')); renderTab(); }).catch(function (e) { toast(e.message); });
    };
    A.friendsList().then(function (j) {
      var list = j.list || [];
      var el = document.getElementById('v14FList'); if (!el) return;
      el.innerHTML = list.length ? list.map(function (f) {
        return '<div class="v14-card"><div class="v14-u"><div class="v14-av">' + esc((f.nick || '友').slice(0, 1)) + '</div><div class="bd"><b>' + esc(f.nick) + '</b><small>' + esc(f.phone || '') + '</small></div><div class="v14-btns"><button class="pri" data-chat="' + f.id + '" data-nick="' + esc(f.nick) + '">私聊</button></div></div></div>';
      }).join('') : '<div class="v14-empty">还没有好友，换个方式也可以直接在「歌手」里私聊</div>';
    }).catch(function (e) { var el = document.getElementById('v14FList'); if (el) el.innerHTML = '<div class="v14-empty">' + esc(e.message) + '</div>'; });
  }

  function renderPet(box) {
    if (!A.user()) { box.innerHTML = '<div class="v14-empty">登录后领养你的云宠物</div>'; return; }
    A.petGet().then(function (j) {
      var p = j.pet || {};
      box.innerHTML = '<div class="v14-card"><div class="v14-pc"><div class="em">☁️</div><div class="bd"><b>' + esc(p.name || '小云') + ' · Lv.' + (p.level || 1) + '</b><small style="display:block;color:var(--dim2);font-size:11.5px">经验 ' + (p.exp || 0) + '/' + (p.next_exp || 100) + '</small>' +
        '<div class="v14-bars"><div class="v14-bar" title="饱食"><i style="width:' + (p.hunger || 0) + '%"></i></div><div class="v14-bar" title="心情"><i style="width:' + (p.mood || 0) + '%"></i></div></div></div>' +
        '<div class="v14-btns"><button class="pri" data-pet="feed">喂一口</button><button data-pet="play">陪它玩</button></div></div></div>';
      box.querySelectorAll('[data-pet]').forEach(function (b) {
        b.onclick = function () { b.disabled = true; A.petAct(b.dataset.pet).then(function () { toast(b.dataset.pet === 'feed' ? '它吃饱啦' : '它开心了一点'); renderTab(); }).catch(function (e) { b.disabled = false; toast(e.message); }); };
      });
    }).catch(function () { box.innerHTML = ''; });
  }

  function renderTab() {
    var box = document.getElementById('v14Body'); if (!box) return;
    box.innerHTML = '';
    if (tab === 'feed') renderFeed(box);
    else if (tab === 'artists') renderArtists(box);
    else if (tab === 'following') renderFollowList(box, 'following');
    else if (tab === 'followers') renderFollowList(box, 'followers');
    else if (tab === 'notify') renderNotify(box);
    else if (tab === 'friends') renderFriends(box);
    else if (tab === 'pet') renderPet(box);
  }
  function refresh() { paintBell(); renderTab(); }

  /* ---------- ClassIsland 状态条 ---------- */
  function paintCi() {
    var el = document.getElementById('v14Ci'); if (!el) return;
    if (!ciData || !ciData.active) { el.style.display = 'none'; return; }
    var now = Math.floor(Date.now() / 1000), right = '';
    if (ciData.state === 'break') right = '课间休息';
    else {
      var label = ciData.subject || '上课中';
      right = label + (ciData.lesson ? ' · ' + ciData.lesson : '');
      if (ciData.ends_at && ciData.ends_at > now) {
        var s = ciData.ends_at - now;
        right += ' · 距下课 ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      }
    }
    el.style.display = '';
    el.innerHTML = '<span>📅</span><b>' + (ciData.state === 'break' ? 'ClassIsland · 课间' : 'ClassIsland · 正在上课') + '</b><span>' + esc(right) + '</span>';
  }
  function pollCi() {
    if (!A.user()) { ciData = null; paintCi(); return; }
    A.classislandNow().then(function (j) { ciData = j && j.active ? j : null; paintCi(); }).catch(function () {});
  }

  /* ---------- 挂载 ---------- */
  function mount() {
    var view = document.getElementById('v-comm'); if (!view || document.getElementById('fcCommRoot')) return;
    root = document.createElement('div'); root.id = 'fcCommRoot';
    root.innerHTML = '<div class="v14-head"><div><h2>流体社区</h2><p>动态 · 歌手 · 关注 · 通知，都在这里</p></div>' +
      '<div class="v14-ha"><button class="v14-bell" id="v14Bell" title="通知">🔔<i></i></button><button class="btn-primary v14-sm" id="v14Post">发一条</button></div></div>' +
      '<div class="v14-ci" id="v14Ci" style="display:none"></div>' +
      '<div class="v14-tabs">' + TABS.map(function (t) { return '<button data-t="' + t[0] + '"' + (t[0] === tab ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div id="v14Body"></div>';
    view.appendChild(root);

    root.addEventListener('click', function (e) {
      var tb = e.target.closest('[data-t]');
      if (tb) { tab = tb.dataset.t; root.querySelectorAll('[data-t]').forEach(function (x) { x.classList.toggle('on', x === tb); }); renderTab(); return; }
      if (e.target.closest('#v14Post')) { var bp = document.getElementById('btnPost'); if (bp) bp.click(); return; }
      if (e.target.closest('#v14Bell')) { tab = 'notify'; syncTabs(); renderTab(); return; }
      var usr = e.target.closest('[data-usr]'); if (usr) { openProfile(usr.dataset.usr); return; }
      var f = e.target.closest('[data-follow]'); if (f) { if (!A.user()) return needLogin(); A.socialFollow(f.dataset.follow).then(function () { toast('已关注'); renderTab(); }).catch(function (er) { toast(er.message); }); return; }
      var un = e.target.closest('[data-unfollow]'); if (un) { A.socialUnfollow(un.dataset.unfollow).then(function () { toast('已取消关注'); renderTab(); }).catch(function (er) { toast(er.message); }); return; }
      var ch = e.target.closest('[data-chat]'); if (ch) { openChat(ch.dataset.chat, ch.dataset.nick); return; }
      var lk = e.target.closest('[data-like]');
      if (lk) {
        if (!A.user()) return needLogin();
        A.commLike(lk.dataset.like).then(function () { renderTab(); }).catch(function (er) { toast(er.message); });
        return;
      }
      var pl = e.target.closest('[data-play]');
      if (pl) { var p = feedCache.filter(function (x) { return String(x.id) === pl.dataset.play; })[0]; if (p && p.song && p.song.id) A.playList([p.song], 0); return; }
      var dl = e.target.closest('[data-del]');
      if (dl) { if (!confirm('删除这条动态？')) return; A.commDel(dl.dataset.del).then(function () { toast('已删除'); renderTab(); }).catch(function (er) { toast(er.message); }); return; }
      var ni = e.target.closest('.v14-nitem');
      if (ni) {
        var nid = ni.dataset.nid, ref = ni.dataset.nref || '', act = ni.dataset.nactor;
        if (ni.classList.contains('unread') || !ni.dataset.readDone) {
          A.readNotifications({ id: Number(nid) }).catch(function () {});
          ni.classList.remove('unread'); ni.dataset.readDone = '1';
          if (unread > 0) { unread--; paintBell(); }
        }
        if (ref.indexOf('chat:') === 0) openChat(act, ni.dataset.nnick);
        else if (ref.indexOf('uid:') === 0) openProfile(act);
        else { tab = 'feed'; syncTabs(); renderTab(); }
        return;
      }
    });
    bindChat();
    paintBell();
    renderTab();
    pollCi();
    if (!ciTick) ciTick = setInterval(paintCi, 1000);
    if (!ciPoll) ciPoll = setInterval(pollCi, 45000);
  }
  function syncTabs() { if (!root) return; root.querySelectorAll('[data-t]').forEach(function (x) { x.classList.toggle('on', x.dataset.t === tab); }); }
  function paintBell() {
    var b = document.getElementById('v14Bell'); if (!b) return;
    b.classList.toggle('has', unread > 0);
    if (unread > 0 && !A.user()) { b.classList.remove('has'); return; }
  }
  function pollUnread() {
    if (!A.user()) { unread = 0; paintBell(); return; }
    A.notifications().then(function (j) { unread = j.unread || 0; paintBell(); }).catch(function () {});
  }

  /* 切入社区自动刷新；登录状态变化也刷新 */
  var view = document.getElementById('v-comm');
  if (!view) return;
  new MutationObserver(function () {
    if (view.classList.contains('on')) { mount(); pollUnread(); if (document.getElementById('fcCommRoot')) pollCi(); }
  }).observe(view, { attributes: true, attributeFilter: ['class'] });
  if (view.classList.contains('on')) { mount(); pollUnread(); }
  setInterval(function () { if (view.classList.contains('on')) pollUnread(); }, 30000);

  window.FC14 = { refresh: refresh, openChat: openChat, openProfile: openProfile };
})();