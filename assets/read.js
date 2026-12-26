/* Fluid Cloud Read V1 — 公版书库 + 晋江官方跳转 + 授权源适配位 */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const JJ_SEARCH = 'https://www.jjwxc.net/search.php';
  const GUTENDEX = 'https://gutendex.com/books';
  const CFG = window.FLUID_READ_CONFIG || {};
  const KEYS = {
    shelf: 'fluid_read_shelf_v1',
    progress: 'fluid_read_progress_v1',
    settings: 'fluid_read_settings_v1',
    history: 'fluid_read_history_v1'
  };

  const FALLBACK_BOOKS = [
    {
      id: 'local-honglou', source: 'public-domain', sourceName: '公版节录', title: '红楼梦', author: '曹雪芹', cover: 'c1',
      desc: '中国古典长篇章回小说。当前内置第一回少量公版原文用于离线演示；联网时可搜索 Project Gutenberg 完整公版版本。',
      url: 'https://www.gutenberg.org/ebooks/24264',
      chapters: [{ title: '第一回 甄士隐梦幻识通灵（节录）', paragraphs: [
        '此开卷第一回也。作者自云：因曾历过一番梦幻之后，故将真事隐去，而借“通灵”之说，撰此《石头记》一书也。故曰“甄士隐”云云。',
        '列位看官：你道此书从何而来？说起根由虽近荒唐，细按则深有趣味。待在下将此来历注明，方使阅者了然不惑。',
        '原来女娲氏炼石补天之时，于大荒山无稽崖炼成高经十二丈、方经二十四丈顽石三万六千五百零一块。娲皇氏只用了三万六千五百块，只单单剩了一块未用，便弃在此山青埂峰下。'
      ] }]
    },
    { id: 'local-xiyou', source: 'public-domain', sourceName: '公版经典', title: '西游记', author: '吴承恩', cover: 'c2', desc: '明代神魔小说。可通过公版书源加载完整文本。', chapters: [] },
    { id: 'local-shuihu', source: 'public-domain', sourceName: '公版经典', title: '水浒传', author: '施耐庵', cover: 'c3', desc: '元末明初英雄传奇小说。可通过公版书源加载完整文本。', chapters: [] },
    { id: 'local-sanguo', source: 'public-domain', sourceName: '公版经典', title: '三国演义', author: '罗贯中', cover: 'c4', desc: '元末明初历史演义小说。可通过公版书源加载完整文本。', chapters: [] },
    { id: 'local-rulin', source: 'public-domain', sourceName: '公版经典', title: '儒林外史', author: '吴敬梓', cover: 'c5', desc: '清代讽刺小说。可通过公版书源加载完整文本。', chapters: [] }
  ];

  const state = {
    tab: 'home',
    scope: 'public',
    query: '',
    remoteBooks: [],
    loading: false,
    current: null,
    chapters: [],
    chapterIndex: 0,
    pendingJj: '',
    shelf: read(KEYS.shelf, ['local-honglou']),
    progress: read(KEYS.progress, {}),
    history: read(KEYS.history, []),
    settings: read(KEYS.settings, { size: 17, theme: 'paper' })
  };

  function read(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }
  function esc(text) {
    const d = document.createElement('div');
    d.textContent = String(text ?? '');
    return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function coverClass(id = '') {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return `c${(h % 5) + 1}`;
  }
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 1800);
  }
  function coverHtml(book, small = false) {
    const cls = book.cover || coverClass(book.id);
    return `<div class="r-cover ${cls}"><b>${esc(book.title || '未命名')}</b>${small ? '' : ''}</div>`;
  }
  function findBook(id) {
    return FALLBACK_BOOKS.find(b => b.id === id) || state.remoteBooks.find(b => b.id === id) || state.current;
  }

  /* ---------- 书源适配层 ---------- */
  const sources = {
    gutenberg: {
      name: 'Project Gutenberg',
      async search(keyword) {
        const url = new URL(GUTENDEX);
        url.searchParams.set('languages', 'zh');
        if (keyword) url.searchParams.set('search', keyword);
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 14000);
        try {
          const res = await fetch(url.toString(), { signal: ctrl.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          return (data.results || []).map(b => {
            const formats = b.formats || {};
            const contentUrl = formats['text/html; charset=utf-8'] || formats['text/html'] ||
              formats['text/plain; charset=utf-8'] || formats['text/plain'] || '';
            return {
              id: `gutenberg-${b.id}`,
              gid: b.id,
              source: 'gutenberg',
              sourceName: 'Gutenberg 公版',
              title: b.title || `Gutenberg #${b.id}`,
              author: (b.authors || []).map(a => a.name).join(' / ') || '未知作者',
              coverUrl: formats['image/jpeg'] || '',
              contentUrl,
              url: `https://www.gutenberg.org/ebooks/${b.id}`,
              desc: 'Project Gutenberg 公版电子文本。具体版本、注释与整理排版权利以来源页面为准。',
              chapters: []
            };
          });
        } finally {
          clearTimeout(timer);
        }
      },
      async chapters(book) {
        if (book.chapters?.length) return book.chapters;
        if (!book.contentUrl) throw new Error('没有可读取的正文格式');
        const res = await fetch(book.contentUrl, { redirect: 'follow' });
        if (!res.ok) throw new Error(`正文请求失败 ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        let text;
        if (contentType.includes('html') || /\.html?(\?|$)/i.test(book.contentUrl)) {
          const html = await res.text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          doc.querySelectorAll('script,style,header,footer,nav').forEach(n => n.remove());
          doc.querySelectorAll('p,br,h1,h2,h3,h4,div,li').forEach(n => n.append('\n'));
          text = doc.body?.textContent || '';
        } else {
          text = await res.text();
        }
        return splitChapters(text);
      }
    },
    jj: {
      openSearch(keyword, titleOnly = false) {
        const form = document.createElement('form');
        form.action = JJ_SEARCH;
        form.method = 'GET';
        form.target = '_blank';
        form.acceptCharset = 'GBK';
        const kw = document.createElement('input');
        kw.name = 'kw';
        kw.value = keyword;
        form.appendChild(kw);
        if (titleOnly) {
          const t = document.createElement('input');
          t.name = 't'; t.value = '1';
          form.appendChild(t);
        }
        document.body.appendChild(form);
        form.submit();
        form.remove();
      }
    },
    authorized: {
      enabled() {
        return Boolean(CFG.authorizedApi || CFG.comicApi || CFG.sdk);
      },
      note() {
        return CFG.authorizedNote || '尚未配置正版网文/漫画 API 或 SDK。取得授权后，可在 read.js 的 sources.authorized 中接入 search、detail、chapters 与漫画图片接口。';
      }
    }
  };

  function splitChapters(raw) {
    let text = String(raw || '')
      .replace(/\r/g, '\n')
      .replace(/[\t\f\v]/g, ' ')
      .replace(/\n{3,}/g, '\n\n');
    const start = text.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG[\s\S]*?\*\*\*/i);
    if (start) text = text.slice(start.index + start[0].length);
    const end = text.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG/i);
    if (end) text = text.slice(0, end.index);

    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const heading = /^(第[一二三四五六七八九十百千万零〇0-9]+[回章节卷部]|Chapter\s+[0-9IVXLC]+)/i;
    const chapters = [];
    let current = { title: '正文开始', paragraphs: [] };

    const flush = () => {
      current.paragraphs = current.paragraphs.filter(p => p.length > 1);
      if (current.paragraphs.join('').length > 40) chapters.push(current);
    };

    for (const line of lines) {
      if (heading.test(line) && line.length <= 42) {
        flush();
        current = { title: line, paragraphs: [] };
      } else if (!/^(Project Gutenberg|www\.gutenberg\.org|Updated:|Release Date:|Language:|Character set encoding:)/i.test(line)) {
        current.paragraphs.push(line);
      }
    }
    flush();
    if (!chapters.length) {
      const paras = text.split(/\n+/).map(p => p.trim()).filter(p => p.length > 1);
      return [{ title: '全文', paragraphs: paras }];
    }
    return chapters.slice(0, 500);
  }

  /* ---------- 渲染 ---------- */
  function switchTab(tab) {
    state.tab = tab;
    $$('.r-view').forEach(v => v.classList.remove('on'));
    $(`#view-${tab}`).classList.add('on');
    $$('.r-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'home') renderHome();
    if (tab === 'shelf') renderShelf();
    if (tab === 'sources') renderSources();
  }

  function renderHome() {
    const first = state.shelf.map(findBook).filter(Boolean)[0];
    if (first) {
      const p = progressPercent(first.id);
      $('#continueSlot').innerHTML = `
        <div class="r-card r-continue">
          ${coverHtml(first, true)}
          <div class="meta">
            <h3>${esc(first.title)}</h3>
            <p>${esc(first.author || first.sourceName || '公版书源')} · ${p}%</p>
            <div class="r-bar"><i style="width:${Math.max(3, p)}%"></i></div>
          </div>
          <button class="r-mini" data-read-id="${esc(first.id)}">${p > 2 ? '继续' : '开始'}</button>
        </div>`;
    } else {
      $('#continueSlot').innerHTML = `<div class="r-note">书架还是空的，去公版书库找一本经典开始。</div>`;
    }
    $('#homeGrid').innerHTML = FALLBACK_BOOKS.map(b => `
      <button class="r-book" data-detail="${esc(b.id)}">
        ${coverHtml(b)}<b>${esc(b.title)}</b><small>${esc(b.author)}</small>
      </button>`).join('');
  }

  function progressPercent(id) {
    const p = state.progress[id];
    if (!p) return 0;
    if (typeof p.percent === 'number') return Math.round(p.percent * 100);
    return 0;
  }

  function renderSearchResults() {
    const q = state.query.trim();
    if (state.loading) {
      $('#searchResults').innerHTML = `<div class="r-loading"><div class="r-skeleton"></div><p style="margin-top:14px">正在搜索公版书库…</p></div>`;
      return;
    }
    const local = FALLBACK_BOOKS.filter(b => !q || b.title.includes(q) || (b.author || '').includes(q));
    const remote = state.remoteBooks.filter(b => !q || b.title.toLowerCase().includes(q.toLowerCase()) || (b.author || '').toLowerCase().includes(q.toLowerCase()));
    const all = [...remote, ...local.filter(l => !remote.some(r => r.title.includes(l.title)))];

    if (!all.length) {
      $('#searchResults').innerHTML = `<div class="r-note">公版示例库没有匹配结果。晋江现代作品请使用下方官方搜索；正版漫画/网文需接入授权源。</div>`;
      return;
    }
    $('#searchResults').innerHTML = `<div class="r-list">${all.map(b => `
      <button class="r-row" data-detail="${esc(b.id)}">
        ${b.coverUrl ? `<img class="r-cover" src="${esc(b.coverUrl)}" alt="" style="object-fit:cover">` : coverHtml(b, true)}
        <span class="grow"><b>${esc(b.title)}</b><small>${esc(b.author)} · ${esc(b.sourceName || '公版')}</small></span>
        <span class="r-arrow">›</span>
      </button>`).join('')}</div>`;
  }

  function renderShelf() {
    if (!state.shelf.length) {
      $('#shelfList').innerHTML = `<div class="r-note">暂无藏书。公版书详情页可加入书架。</div>`;
      return;
    }
    $('#shelfList').innerHTML = state.shelf.map(id => {
      const b = findBook(id);
      if (!b) return '';
      const p = progressPercent(id);
      return `<div class="r-card r-continue">
        ${coverHtml(b, true)}
        <div class="meta">
          <h3>${esc(b.title)}</h3><p>${esc(b.author || b.sourceName || '')} · 已读 ${p}%</p>
          <div class="r-bar"><i style="width:${Math.max(3, p)}%"></i></div>
        </div>
        <button class="r-mini" data-read-id="${esc(b.id)}">阅读</button>
      </div>`;
    }).join('');
  }

  function renderSources() {
    const authorized = sources.authorized.enabled();
    $('#sourceList').innerHTML = `
      <div class="r-source-grid" style="grid-template-columns:1fr">
        <div class="r-source ok">
          <span class="ico">✓</span><h3>Project Gutenberg 公版书库</h3>
          <p>真实开放元数据接口，支持中文公版书搜索；正文受网络/CORS 影响时可打开官方网页阅读。</p>
        </div>
        <div class="r-source warn">
          <span class="ico">晋</span><h3>晋江文学城官方搜索</h3>
          <p>只生成官方搜索跳转，不抓取结果、正文、榜单、评论，不代登录或绕过付费。</p>
        </div>
        <div class="r-source ${authorized ? 'ok' : 'warn'}">
          <span class="ico">${authorized ? 'API' : '锁'}</span>
          <h3>正版网文 / 漫画 API 或 SDK</h3>
          <p>${esc(sources.authorized.note())}</p>
        </div>
      </div>
      <a class="r-btn gray" style="width:100%;margin-top:12px" href="https://manga.bilibili.com/" target="_blank" rel="noopener noreferrer">打开正版漫画平台</a>
      <div class="r-note">不内置未授权漫画站、小说解析站、付费章节搬运或广告绕过。拿到版权方/平台 API 后，可扩展漫画图片章节与网文阅读进度。</div>`;
  }

  function openDetail(id) {
    const book = findBook(id);
    if (!book) return;
    state.current = book;
    $('#dCover').outerHTML = book.coverUrl
      ? `<img id="dCover" class="r-cover" src="${esc(book.coverUrl)}" alt="" style="object-fit:cover">`
      : `<div id="dCover" class="r-cover ${book.cover || coverClass(book.id)}"><b>${esc(book.title)}</b></div>`;
    $('#dTitle').textContent = book.title;
    $('#dAuthor').textContent = `${book.author || '未知作者'} · ${book.sourceName || '公版书源'}`;
    $('#dDesc').textContent = book.desc || '暂无简介。';
    const inShelf = state.shelf.includes(book.id);
    $('#shelfBtn').textContent = inShelf ? '移出书架' : '加入书架';
    $('#chapterList').innerHTML = book.chapters?.length
      ? `<div class="r-list">${book.chapters.map((c, i) => chapterRow(c.title, i)).join('')}</div>`
      : `<div class="r-note" style="margin:14px">${book.contentUrl ? '点击“开始阅读”加载并分章。' : '当前演示书目未内置正文；联网公版源可加载完整文本。'}</div>`;
    $('#detail').classList.add('show');
  }

  function chapterRow(title, i) {
    return `<button class="r-chapter" data-chapter="${i}">
      <span class="num">${i + 1}</span>
      <span style="min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</b>
      <small>点击进入阅读器</small></span><span class="r-arrow">›</span></button>`;
  }

  async function openReader(id, chapterIndex) {
    const book = findBook(id);
    if (!book) return;
    state.current = book;
    $('#reader').classList.add('show');
    $('#rTitle').textContent = book.title;
    $('#rChapter').textContent = '正在加载章节…';
    $('#readerContent').innerHTML = `<div class="r-loading">正在获取公版正文…</div>`;
    try {
      state.chapters = await sources.gutenberg.chapters(book);
      const saved = state.progress[book.id];
      state.chapterIndex = chapterIndex ?? saved?.ci ?? 0;
      renderChapter(saved?.ratio || 0);
    } catch (err) {
      $('#readerContent').innerHTML = `<h2>正文加载失败</h2><p>${esc(err.message || '网络或跨域限制')}</p>
        <div class="reader-source">可返回详情页打开 Gutenberg 官方页面，或在配置的后端代理/授权书源可用后重试。</div>`;
      $('#rChapter').textContent = '加载失败';
    }
  }

  function renderChapter(restoreRatio = 0) {
    const book = state.current;
    const chapter = state.chapters[state.chapterIndex];
    if (!chapter) return;
    $('#rTitle').textContent = book.title;
    $('#rChapter').textContent = `${state.chapterIndex + 1}/${state.chapters.length} · ${chapter.title}`;
    $('#readerContent').innerHTML = `<h2>${esc(chapter.title)}</h2>${chapter.paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}
      <div class="reader-source">${esc(book.sourceName || '公版书源')}${book.url ? ` · ${esc(book.url)}` : ''}</div>`;
    const sc = $('#readerScroll');
    sc.scrollTop = 0;
    requestAnimationFrame(() => {
      if (restoreRatio > 0) sc.scrollTop = restoreRatio * (sc.scrollHeight - sc.clientHeight);
    });
    saveProgress();
    renderCatalog();
  }

  function renderCatalog() {
    $('#catalogText').innerHTML = state.chapters.length
      ? state.chapters.map((c, i) => `<button class="r-chapter" data-catalog-chapter="${i}"><span class="num">${i + 1}</span><b>${esc(c.title)}</b></button>`).join('')
      : '暂无可切换章节。';
  }

  function saveProgress() {
    const book = state.current;
    if (!book || !state.chapters.length) return;
    const sc = $('#readerScroll');
    const max = sc.scrollHeight - sc.clientHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, sc.scrollTop / max)) : 0;
    const old = state.progress[book.id] || {};
    const percent = Math.min(1, ((state.chapterIndex + ratio) / state.chapters.length));
    state.progress[book.id] = { ci: state.chapterIndex, ratio, percent, updatedAt: Date.now() };
    write(KEYS.progress, state.progress);
  }

  function applyReaderSettings() {
    const r = $('#reader');
    r.style.setProperty('--read-size', `${state.settings.size}px`);
    r.dataset.theme = state.settings.theme;
    $$('.theme-dot').forEach(d => d.classList.toggle('on', d.dataset.theme === state.settings.theme));
    write(KEYS.settings, state.settings);
  }

  function openJj(keyword) {
    state.pendingJj = keyword || '';
    $('#jjKw').textContent = state.pendingJj || '未输入关键词';
    $('#jjMask').classList.add('show');
  }

  async function doPublicSearch(keyword) {
    state.query = keyword;
    state.loading = true;
    switchTab('search');
    renderSearchResults();
    try {
      state.remoteBooks = await sources.gutenberg.search(keyword);
    } catch {
      state.remoteBooks = [];
      toast('公版接口暂不可用，已显示内置书目');
    } finally {
      state.loading = false;
      renderSearchResults();
    }
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', e => {
    const tab = e.target.closest('.r-tab');
    if (tab) switchTab(tab.dataset.tab);

    const go = e.target.closest('[data-go]');
    if (go) switchTab(go.dataset.go);

    const detail = e.target.closest('[data-detail]');
    if (detail) openDetail(detail.dataset.detail);

    const readBtn = e.target.closest('[data-read-id]');
    if (readBtn) openReader(readBtn.dataset.readId);

    const chapterBtn = e.target.closest('[data-chapter]');
    if (chapterBtn) openReader(state.current.id, Number(chapterBtn.dataset.chapter));

    const catalogChapter = e.target.closest('[data-catalog-chapter]');
    if (catalogChapter) {
      state.chapterIndex = Number(catalogChapter.dataset.catalogChapter);
      renderChapter();
      $('#catalogMask').classList.remove('show');
    }
  });

  $('#homeSearch').addEventListener('click', () => {
    switchTab('search');
    setTimeout(() => $('#searchInput').focus(), 80);
  });
  $('#searchForm').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('#searchInput').value.trim();
    if (state.scope === 'jj') {
      if (!q) return toast('先输入书名或作者');
      state.history = [q, ...state.history.filter(x => x !== q)].slice(0, 12);
      write(KEYS.history, state.history);
      openJj(q);
    } else {
      if (q) {
        state.history = [q, ...state.history.filter(x => x !== q)].slice(0, 12);
        write(KEYS.history, state.history);
      }
      doPublicSearch(q);
    }
  });
  $('#searchInput').addEventListener('input', e => {
    state.query = e.target.value;
    if (state.scope === 'public') renderSearchResults();
  });
  $$('.r-chip[data-scope]').forEach(chip => chip.addEventListener('click', () => {
    state.scope = chip.dataset.scope;
    $$('.r-chip[data-scope]').forEach(c => c.classList.toggle('on', c === chip));
    $('#searchHint').textContent = state.scope === 'jj'
      ? '将通过晋江官方搜索打开结果，不在应用内抓取正文。'
      : '搜索 Gutenberg 中文公版书与内置经典；晋江作品请切换晋江源。';
  }));
  $('#jjSearchBtn').addEventListener('click', () => openJj($('#searchInput').value.trim()));
  $('#homeJjBtn').addEventListener('click', () => openJj(''));
  $('#jjContinue').addEventListener('click', () => {
    if (!state.pendingJj) return toast('请先输入关键词');
    sources.jj.openSearch(state.pendingJj);
    $('#jjMask').classList.remove('show');
  });
  $('#jjCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(state.pendingJj); toast('关键词已复制'); } catch { toast('复制失败'); }
  });
  $('#jjCancel').addEventListener('click', () => $('#jjMask').classList.remove('show'));
  $('#jjMask').addEventListener('click', e => { if (e.target.id === 'jjMask') e.currentTarget.classList.remove('show'); });

  $('#shelfBtn').addEventListener('click', () => {
    const id = state.current.id;
    if (state.shelf.includes(id)) {
      state.shelf = state.shelf.filter(x => x !== id);
      toast('已移出书架');
    } else {
      state.shelf.unshift(id);
      toast('已加入书架');
    }
    write(KEYS.shelf, state.shelf);
    openDetail(id);
  });
  $('#readBtn').addEventListener('click', () => openReader(state.current.id));
  $('#detailBack').addEventListener('click', () => $('#detail').classList.remove('show'));
  $('#readerBack').addEventListener('click', () => {
    saveProgress();
    $('#reader').classList.remove('show');
    renderHome();
    if (state.tab === 'shelf') renderShelf();
  });
  $('#readerScroll').addEventListener('scroll', () => {
    clearTimeout(saveProgress._t);
    saveProgress._t = setTimeout(saveProgress, 180);
  });
  $('#readerScroll').addEventListener('click', e => {
    if (e.target.closest('a,button')) return;
    $('#reader').classList.toggle('chrome-hidden');
  });
  $('#fontMinus').addEventListener('click', () => { state.settings.size = Math.max(14, state.settings.size - 1); applyReaderSettings(); });
  $('#fontPlus').addEventListener('click', () => { state.settings.size = Math.min(24, state.settings.size + 1); applyReaderSettings(); });
  $$('.theme-dot').forEach(d => d.addEventListener('click', () => { state.settings.theme = d.dataset.theme; applyReaderSettings(); }));
  $('#prevChapter').addEventListener('click', () => {
    if (state.chapterIndex > 0) { state.chapterIndex--; renderChapter(); } else toast('已经是第一章');
  });
  $('#nextChapter').addEventListener('click', () => {
    if (state.chapterIndex < state.chapters.length - 1) { state.chapterIndex++; renderChapter(); } else toast('已经是最后一章');
  });
  $('#catalogBtn').addEventListener('click', () => { renderCatalog(); $('#catalogMask').classList.add('show'); });
  $('#catalogClose').addEventListener('click', () => $('#catalogMask').classList.remove('show'));
  $('#catalogMask').addEventListener('click', e => { if (e.target.id === 'catalogMask') e.currentTarget.classList.remove('show'); });

  $('#bootSkip').addEventListener('click', hideBoot);
  function hideBoot() { $('#boot').classList.add('hide'); }
  setTimeout(hideBoot, 2100);

  applyReaderSettings();
  renderHome();
  renderSearchResults();
  renderShelf();
  renderSources();
})();
