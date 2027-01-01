/* Fluid Cloud · Bilibili 授权音源适配层 V1
 * 只负责 BV 导入、队列、授权接口契约、播放时钟/歌词状态。
 * 不包含未授权音频提取、登录/付费绕过或盗版解析。 */
(function (w) {
  'use strict';
  var App = w.App || {};
  var CFG_KEY = 'fc.bili.adapter.v1';
  var QUEUE_KEY = 'fc.bili.queue.v1';
  var listeners = {};

  function lsGet(k, fallback) {
    try { var v = w.localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function lsSet(k, v) {
    try { w.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }
  function esc(s) {
    if (App.esc) return App.esc(String(s == null ? '' : s));
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function emit(name, data) {
    (listeners[name] || []).forEach(function (fn) { try { fn(data); } catch (e) {} });
  }

  var adapter = {
    version: 'v1-adapter',
    cfg: lsGet(CFG_KEY, { base: '', token: '' }),
    queue: lsGet(QUEUE_KEY, []),
    selected: '',
    on: function (name, fn) {
      if (typeof fn !== 'function') return;
      (listeners[name] = listeners[name] || []).push(fn);
    },
    saveCfg: function (patch) {
      this.cfg = Object.assign({}, this.cfg, patch || {});
      lsSet(CFG_KEY, this.cfg);
      emit('cfg', this.cfg);
    },
    parseBV: function (input) {
      var text = String(input || '').trim();
      var m = text.match(/BV[0-9A-Za-z]{10}/);
      if (m) return m[0];
      if (/^https?:\/\/(b23\.tv|bili22\.cn)\//i.test(text)) {
        var e = new Error('短链需要先在浏览器展开为完整 B 站链接');
        e.code = 'SHORT_LINK';
        throw e;
      }
      var err = new Error('请输入正确的 BV 号或完整 B 站链接');
      err.code = 'BAD_BV';
      throw err;
    },
    saveQueue: function () {
      lsSet(QUEUE_KEY, this.queue.slice(0, 50));
      emit('queue', this.queue);
    },
    add: function (input) {
      var bvid = this.parseBV(input);
      var existed = this.queue.filter(function (x) { return x.bvid === bvid; })[0];
      if (existed) {
        this.selected = bvid;
        emit('select', existed);
        return existed;
      }
      var item = {
        bvid: bvid,
        title: 'B 站视频 ' + bvid,
        artist: '等待授权接口返回 UP 主',
        duration: 0,
        cover: '',
        streamUrl: '',
        lrc: '',
        source: 'bilibili-authorized-adapter',
        status: 'pending_adapter',
        addedAt: Date.now()
      };
      this.queue.unshift(item);
      this.selected = bvid;
      this.saveQueue();
      emit('select', item);
      return item;
    },
    remove: function (bvid) {
      this.queue = this.queue.filter(function (x) { return x.bvid !== bvid; });
      if (this.selected === bvid) this.selected = this.queue[0] ? this.queue[0].bvid : '';
      this.saveQueue();
      emit('select', this.current());
    },
    current: function () {
      var self = this;
      return this.queue.filter(function (x) { return x.bvid === self.selected; })[0] || this.queue[0] || null;
    },
    request: function (path, params) {
      var base = String(this.cfg.base || '').replace(/\/+$/, '');
      if (!base) {
        var e = new Error('尚未配置授权接口地址');
        e.code = 'NO_ADAPTER';
        return Promise.reject(e);
      }
      var qs = new URLSearchParams(params || {}).toString();
      var url = base + path + (qs ? ('?' + qs) : '');
      var opt = { headers: { 'Accept': 'application/json' } };
      if (this.cfg.token) opt.headers.Authorization = 'Bearer ' + this.cfg.token;
      var run = App.http ? App.http(url, opt, 12000) : fetch(url, opt).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
      return Promise.resolve(run).then(function (j) {
        if (j && (j.code === 200 || j.code === 0 || j.ok === true)) return j.data || j;
        var err = new Error((j && (j.message || j.msg)) || '授权接口返回失败');
        err.code = j && j.code;
        throw err;
      });
    },
    search: function (q, page) {
      return this.request('/api/bili/search', { q: q, page: page || 1 });
    },
    resolve: function (bvid) {
      var self = this;
      return this.request('/api/bili/resolve', { bvid: bvid }).then(function (d) {
        var item = self.queue.filter(function (x) { return x.bvid === bvid; })[0];
        if (!item) return d;
        item.title = d.title || item.title;
        item.artist = d.artist || d.up || item.artist;
        item.duration = Number(d.duration || d.interval || 0);
        item.cover = d.cover || d.pic || '';
        item.streamUrl = d.streamUrl || d.url || d.audioUrl || '';
        item.lrc = d.lrc || d.lyric || '';
        item.status = item.streamUrl ? 'ready' : 'no_stream';
        item.resolvedAt = Date.now();
        self.saveQueue();
        emit('resolved', item);
        return item;
      });
    }
  };

  function fmt(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function parseLRC(text) {
    var lines = [];
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var m = raw.match(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/);
      if (!m) return;
      var ms = (+m[1]) * 60000 + (+m[2]) * 1000 + (m[3] ? +String(m[3]).padEnd(3, '0') : 0);
      var content = raw.replace(/\[[^\]]+\]/g, '').trim();
      if (content) lines.push({ t: ms / 1000, text: content });
    });
    return lines.sort(function (a, b) { return a.t - b.t; });
  }

  var root, toastTimer, audioEl, lrcLines = [], lrcActive = -1;
  function toast(msg) {
    if (!root) return;
    var t = root.querySelector('.fcb-toast');
    t.textContent = msg;
    root.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
    requestAnimationFrame(function () { t.classList.add('show'); });
  }
  function goTab(name) {
    root.querySelectorAll('.fcb-tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    root.querySelectorAll('.fcb-panel').forEach(function (p) { p.classList.toggle('on', p.id === 'fcb-panel-' + name); });
  }
  function statusHTML(item) {
    if (!item) {
      return '<div class="fcb-status"><i class="fcb-dot"></i><div><b>等待导入 BV</b><p>粘贴 B 站视频链接或 BV 号后，可加入视频音频队列。</p></div></div>';
    }
    if (item.streamUrl) {
      return '<div class="fcb-status ready"><i class="fcb-dot"></i><div><b id="fcbPlayState">授权播放地址已就绪</b><p>当前使用授权接口返回的音频/播放地址；AMLL 歌词时钟会在实际播放时同步。</p></div></div>';
    }
    if (adapter.cfg.base) {
      return '<div class="fcb-status"><i class="fcb-dot"></i><div><b>等待解析播放地址</b><p>接口已配置。点击“解析音源”后，由授权后端返回可播放地址与歌词。</p></div></div>';
    }
    return '<div class="fcb-status"><i class="fcb-dot"></i><div><b>授权接口适配层未配置</b><p>当前只保存 BV 与队列，不会解析视频音频。配置官方/授权 API 后再解析。</p></div></div>';
  }
  function lrcHTML(item) {
    if (!item || !item.lrc) {
      return '<div class="fcb-contract">AMLL 状态：<b>暂无可用歌词时间轴</b>。没有 LRC/逐字歌词时不会伪造歌词。</div>';
    }
    lrcLines = parseLRC(item.lrc);
    if (!lrcLines.length) return '<div class="fcb-contract">AMLL 状态：歌词格式无法解析，请接口返回标准 LRC。</div>';
    return '<div class="fcb-lrc" id="fcbLrc">' + lrcLines.map(function (l, i) {
      return '<div data-i="' + i + '">' + esc(l.text) + '</div>';
    }).join('') + '</div>';
  }
  function renderQueue() {
    var box = root.querySelector('#fcbQueue');
    if (!adapter.queue.length) {
      box.innerHTML = '<div class="fcb-empty"><b>队列为空</b>粘贴 BV 号，先建立“听视频”待播清单。</div>';
      return;
    }
    box.innerHTML = adapter.queue.map(function (x) {
      return '<button class="fcb-item' + (x.bvid === adapter.selected ? ' active' : '') + '" data-bv="' + esc(x.bvid) + '">' +
        '<span class="fcb-cover">b</span>' +
        '<span><b>' + esc(x.title) + '</b><small>' + esc(x.artist) + (x.duration ? ' · ' + fmt(x.duration) : '') + '</small></span>' +
        '<span class="fcb-entry-arrow">›</span>' +
      '</button>';
    }).join('');
    box.querySelectorAll('[data-bv]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        adapter.selected = btn.dataset.bv;
        renderAll();
      });
    });
  }
  function renderDetail() {
    var item = adapter.current();
    var box = root.querySelector('#fcbDetail');
    if (!item) { box.innerHTML = ''; return; }
    box.innerHTML =
      '<div class="fcb-detail">' +
        '<h4>' + esc(item.title) + '</h4>' +
        '<div class="fcb-meta">' + esc(item.artist) + '<br>' + esc(item.bvid) + (item.duration ? ' · ' + fmt(item.duration) : '') + '</div>' +
        statusHTML(item) +
        (item.streamUrl ? '<audio class="fcb-audio" id="fcbAudio" controls preload="none" src="' + esc(item.streamUrl) + '"></audio>' : '') +
        lrcHTML(item) +
        '<div class="fcb-actions">' +
          '<button class="fcb-primary" id="fcbResolve">' + (item.streamUrl ? '重新解析' : '解析音源') + '</button>' +
          '<a class="fcb-primary secondary" href="https://www.bilibili.com/video/' + esc(item.bvid) + '" target="_blank" rel="noopener noreferrer">官方页</a>' +
          '<button class="fcb-primary secondary" id="fcbRemove">移除</button>' +
        '</div>' +
      '</div>';
    var au = box.querySelector('#fcbAudio');
    if (au) {
      audioEl = au;
      au.addEventListener('play', function () {
        var s = root.querySelector('#fcbPlayState');
        if (s) s.textContent = '正在欣赏视频音频';
      });
      au.addEventListener('pause', function () {
        var s = root.querySelector('#fcbPlayState');
        if (s) s.textContent = '已暂停 · 视频音频';
      });
      au.addEventListener('timeupdate', syncLrc);
    }
    box.querySelector('#fcbRemove').addEventListener('click', function () {
      adapter.remove(item.bvid);
      if (audioEl) { try { audioEl.pause(); } catch (e) {} audioEl = null; }
      renderAll();
    });
    box.querySelector('#fcbResolve').addEventListener('click', function () {
      var btn = this;
      if (!adapter.cfg.base) { goTab('api'); toast('先配置授权接口'); return; }
      btn.disabled = true; btn.textContent = '解析中…';
      adapter.resolve(item.bvid).then(function () {
        toast('解析完成');
        renderAll();
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = '解析音源';
        var st = box.querySelector('.fcb-status');
        if (st) {
          st.className = 'fcb-status error';
          st.innerHTML = '<i class="fcb-dot"></i><div><b>授权接口不可用</b><p>' + esc(e.message || '请求失败') + '</p></div>';
        }
        toast(e.message || '解析失败');
      });
    });
  }
  function syncLrc() {
    if (!audioEl || !lrcLines.length) return;
    var t = audioEl.currentTime || 0, idx = -1;
    for (var i = 0; i < lrcLines.length; i++) if (t >= lrcLines[i].t) idx = i;
    if (idx === lrcActive) return;
    lrcActive = idx;
    var box = root.querySelector('#fcbLrc');
    if (!box) return;
    Array.prototype.forEach.call(box.children, function (el, i) { el.classList.toggle('on', i === idx); });
    if (idx >= 0 && box.children[idx]) box.children[idx].scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function renderApi() {
    root.querySelector('#fcbApiBase').value = adapter.cfg.base || '';
    root.querySelector('#fcbApiToken').value = adapter.cfg.token || '';
  }
  function renderAll() { renderQueue(); renderDetail(); renderApi(); }

  function build() {
    root = document.createElement('div');
    root.id = 'fcBiliRoot';
    root.innerHTML =
      '<div class="fcb-mask" data-close="1"></div>' +
      '<section class="fcb-sheet" role="dialog" aria-label="B 站听视频适配层">' +
        '<header class="fcb-head"><span class="fcb-head-logo">b</span><div><b>B站听视频</b><small>授权音源 / BV 队列 / AMLL 时钟适配</small></div><button class="fcb-close" data-close="1" aria-label="关闭">×</button></header>' +
        '<nav class="fcb-tabs">' +
          '<button class="on" data-tab="import">导入</button><button data-tab="queue">队列</button><button data-tab="search">搜索</button><button data-tab="api">接口</button>' +
        '</nav>' +
        '<div class="fcb-body">' +
          '<section class="fcb-panel on" id="fcb-panel-import">' +
            '<div class="fcb-label">BV 号 / B 站链接</div>' +
            '<div class="fcb-inputrow"><input class="fcb-input" id="fcbBvInput" placeholder="粘贴 BV 号或完整链接"><button class="fcb-primary" id="fcbAdd">加入</button></div>' +
            '<p class="fcb-hint">短链请先展开。当前版本只通过授权接口获取播放地址，不做音频提取和登录/付费绕过。</p>' +
            '<div id="fcbImportStatus"></div>' +
            '<div id="fcbImportDetail"></div>' +
          '</section>' +
          '<section class="fcb-panel" id="fcb-panel-queue"><div id="fcbQueue"></div><div id="fcbDetail"></div></section>' +
          '<section class="fcb-panel" id="fcb-panel-search">' +
            '<div class="fcb-label">授权视频搜索</div>' +
            '<div class="fcb-inputrow"><input class="fcb-input" id="fcbSearchInput" placeholder="搜索词由授权后端代理"><button class="fcb-primary" id="fcbSearchBtn">搜索</button></div>' +
            '<div id="fcbSearchResult"><div class="fcb-empty"><b>搜索接口待接入</b>配置授权 API 后，可由后端返回视频、BV、时长和可用音源状态。</div></div>' +
          '</section>' +
          '<section class="fcb-panel" id="fcb-panel-api">' +
            '<div class="fcb-status"><i class="fcb-dot"></i><div><b>接口契约</b><p>适配层不会直接请求 B 站音频地址；需要由你自己的合规后端或授权 SDK 提供结果。</p></div></div>' +
            '<div class="fcb-kv"><label>API Base</label><input class="fcb-input" id="fcbApiBase" placeholder="https://your-authorized-api.example.com"></div>' +
            '<div class="fcb-kv"><label>Token（仅保存在本机 localStorage）</label><input class="fcb-input" id="fcbApiToken" type="password" placeholder="可选 Bearer Token"></div>' +
            '<div class="fcb-actions"><button class="fcb-primary" id="fcbSaveApi">保存配置</button></div>' +
            '<div class="fcb-contract">约定接口：<code>GET /api/bili/search?q=&amp;page=</code><br><code>GET /api/bili/resolve?bvid=</code><br>返回 data 可包含 <code>title/artist/duration/cover/streamUrl/lrc</code>。</div>' +
          '</section>' +
        '</div>' +
        '<div class="fcb-toast"></div>' +
      '</section>';
    document.body.appendChild(root);

    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) close();
      var tab = e.target.closest('[data-tab]');
      if (tab) goTab(tab.dataset.tab);
    });
    root.querySelector('#fcbAdd').addEventListener('click', addFromInput);
    root.querySelector('#fcbBvInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') addFromInput(); });
    root.querySelector('#fcbSaveApi').addEventListener('click', function () {
      adapter.saveCfg({ base: root.querySelector('#fcbApiBase').value.trim(), token: root.querySelector('#fcbApiToken').value.trim() });
      toast('接口配置已保存');
      renderAll();
    });
    root.querySelector('#fcbSearchBtn').addEventListener('click', function () {
      var q = root.querySelector('#fcbSearchInput').value.trim();
      var box = root.querySelector('#fcbSearchResult');
      if (!q) return toast('输入搜索词');
      if (!adapter.cfg.base) { goTab('api'); return toast('先配置授权接口'); }
      box.innerHTML = '<div class="fcb-empty">搜索中…</div>';
      adapter.search(q).then(function (d) {
        var list = (d && (d.list || d.items || d.videos)) || [];
        if (!list.length) { box.innerHTML = '<div class="fcb-empty"><b>暂无结果</b>接口已连通，但没有返回视频列表。</div>'; return; }
        box.innerHTML = '<div class="fcb-list">' + list.map(function (v) {
          var bv = v.bvid || v.bv || '';
          return '<button class="fcb-item" data-search-bv="' + esc(bv) + '"><span class="fcb-cover">b</span><span><b>' + esc(v.title || v.name || bv) + '</b><small>' + esc(v.artist || v.up || bv) + '</small></span><span class="fcb-entry-arrow">+</span></button>';
        }).join('') + '</div>';
        box.querySelectorAll('[data-search-bv]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (!btn.dataset.searchBv) return toast('结果缺少 BV');
            adapter.add(btn.dataset.searchBv);
            goTab('queue');
            renderAll();
            toast('已加入队列');
          });
        });
      }).catch(function (e) {
        box.innerHTML = '<div class="fcb-status error"><i class="fcb-dot"></i><div><b>搜索失败</b><p>' + esc(e.message || '接口错误') + '</p></div></div>';
      });
    });
    adapter.on('queue', renderAll);
    adapter.on('select', renderAll);
    adapter.on('resolved', renderAll);
    renderAll();
  }
  function addFromInput() {
    var input = root.querySelector('#fcbBvInput');
    try {
      var item = adapter.add(input.value);
      input.value = '';
      goTab('queue');
      renderAll();
      toast(item.status === 'pending_adapter' ? 'BV 已加入队列' : '已选择该视频');
    } catch (e) { toast(e.message); }
  }
  function open() {
    if (!root) build();
    renderAll();
    root.classList.add('on');
  }
  function close() { if (root) root.classList.remove('on'); }

  function injectEntry() {
    var hero = document.querySelector('#v-home .hero');
    if (!hero || document.getElementById('fcBiliEntry')) return;
    var btn = document.createElement('button');
    btn.id = 'fcBiliEntry';
    btn.type = 'button';
    btn.innerHTML = '<span class="fcb-entry-logo">b</span><span><b>B站听视频</b><small>BV 导入 · 视频音频队列 · AMLL 适配状态</small></span><span class="fcb-entry-arrow">›</span>';
    btn.addEventListener('click', open);
    hero.appendChild(btn);
  }

  w.FCBili = { open: open, close: close, adapter: adapter, parseBV: adapter.parseBV.bind(adapter) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectEntry);
  else injectEntry();
})(window);
