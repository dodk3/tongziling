/* Fluid Cloud · 纯 MV 播放器
   只负责精确匹配、取流、清晰度和全屏播放；不改动原有音频播放内核。 */
(function (window, document) {
  'use strict';
  var App = window.App || {};
  var audio = App.audio || document.getElementById('audio');
  var LS_KEY = 'fc.mv.source';
  var layer = null;
  var toastTimer = 0;
  var rafId = 0;
  var lastFrame = 0;
  var lyricPlayer = null;
  var lyricLines = [];
  var lyricSig = '';
  var activeLine = -1;
  var seqToken = 0;

  var state = {
    song: null,
    source: 'netease',
    mode: 'mv',
    loading: false,
    candidates: [],
    current: null,
    quality: '',
    qualityUrl: '',
    qualities: [],
    offset: 0,
    lyrics: [],
    seeking: false,
    scrubbing: false,
    previewTime: 0,
    seekTarget: null,
    seekTimer: 0,
    seekAckTimer: 0,
    seekToken: 0,
    pointerId: null,
    controlsTimer: 0
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function https(u) {
    u = String(u || '');
    if (window.App && App.https) return App.https(u);
    return u.replace(/^http:\/\//i, 'https://');
  }
  function fmt(sec) {
    sec = Math.max(0, Number(sec) || 0);
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function normName(s) {
    return String(s || '').toLowerCase().replace(/[\s\-_·•・.。,，!！?？()（）\[\]【】'"]/g, '');
  }
  function compactScreen() {
    try {
      return !!(window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900));
    } catch (e) { return window.innerWidth < 900; }
  }
  function preferredQuality(list) {
    if (!list || !list.length) return null;
    if (!compactScreen()) return list[list.length - 1];
    var byFiletype = function (ft) { return list.filter(function (q) { return Number(q.filetype) === ft; }).pop(); };
    return byFiletype(20) || byFiletype(30) || byFiletype(10) || list[Math.min(1, list.length - 1)] || list[0];
  }
  function preferredNcmBr(brs) {
    if (!brs || !brs.length) return 1080;
    var nums = brs.map(function (b) { return Number(b.br); }).filter(Boolean).sort(function (a, b) { return a - b; });
    if (!nums.length) return 1080;
    if (!compactScreen()) return nums[nums.length - 1];
    return nums.filter(function (br) { return br <= 720; }).pop() || nums[0];
  }
  function toast(msg) {
    if (!layer) return;
    var el = $('.mv-toast', layer);
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }
  function storedSource() {
    try { return localStorage.getItem(LS_KEY) === 'qq' ? 'qq' : 'netease'; } catch (e) { return 'netease'; }
  }
  function saveSource(s) { try { localStorage.setItem(LS_KEY, s); } catch (e) {} }
  function offsetKey(item) {
    return 'fc.mv.offset.' + ((item && item.source) || state.source) + '.' + ((item && (item.vid || item.id)) || 'song');
  }
  function loadOffset(item) {
    var v = 0;
    try { v = parseFloat(localStorage.getItem(offsetKey(item)) || '0') || 0; } catch (e) {}
    state.offset = Math.max(-12, Math.min(12, v));
    renderOffset();
  }
  function saveOffset() {
    if (!state.current) return;
    try { localStorage.setItem(offsetKey(state.current), String(state.offset)); } catch (e) {}
    renderOffset();
  }
  function renderOffset() {
    if (!layer) return;
    $all('.mv-offset-val', layer).forEach(function (el) {
      el.textContent = (state.offset > 0 ? '+' : '') + state.offset.toFixed(1) + 's';
    });
  }

  /* ---------------- JSONP：QQ 官方 musicu 接口 ---------------- */
  function qqJSONP(data, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cb = '__fcMvQq_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
      var script = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { finish(new Error('QQ 接口超时')); }, timeoutMs || 16000);
      function cleanup() {
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      }
      function finish(err, res) {
        if (done) return;
        done = true;
        cleanup();
        if (err) reject(err); else resolve(res);
      }
      window[cb] = function (res) { finish(null, res); };
      script.onerror = function () { finish(new Error('QQ 接口请求失败')); };
      script.src = 'https://u.y.qq.com/cgi-bin/musicu.fcg?format=jsonp&callback=' + cb +
        '&data=' + encodeURIComponent(JSON.stringify(data));
      (document.head || document.documentElement).appendChild(script);
    });
  }
  function qqUin() {
    try { return App.qqUin ? App.qqUin() : '0'; } catch (e) { return '0'; }
  }
  function qqSongDetail(mid) {
    var data = {
      comm: { ct: 24, cv: 0, format: 'json', uin: qqUin() || 0 },
      songinfo: {
        module: 'music.pf_song_detail_svr',
        method: 'get_song_detail_yqq',
        param: { song_mid: mid, song_type: 0 }
      }
    };
    return qqJSONP(data).then(function (j) {
      var ti = (((j || {}).songinfo || {}).data || {}).track_info || {};
      return ti;
    });
  }
  function qqMvBundle(vid) {
    var data = {
      comm: { ct: 6, cv: 0, g_tk: 5381, uin: qqUin() || 0, format: 'json', platform: 'yqq' },
      mvInfo: {
        module: 'video.VideoDataServer',
        method: 'get_video_info_batch',
        param: {
          vidlist: [vid],
          required: ['vid', 'cover_pic', 'duration', 'singers', 'name', 'pay', 'pay_info']
        }
      },
      mvUrl: {
        module: 'music.stream.MvUrlProxy',
        method: 'GetMvUrls',
        param: { vids: [vid], request_type: 10003, addrtype: 3, format: 264, maxFiletype: 60 }
      }
    };
    return qqJSONP(data).then(function (j) {
      var info = (((j || {}).mvInfo || {}).data || {})[vid] || {};
      var urls = (((j || {}).mvUrl || {}).data || {})[vid] || {};
      return { info: info, urls: urls };
    });
  }
  function qqMediaUrl(x) {
    var full = x && x.freeflow_url && x.freeflow_url[0];
    if (full && /^https?:/.test(full)) return https(full);
    var base = x && x.url && x.url[0];
    if (base && /\.mp4(\?|$)/i.test(base)) return https(base);
    if (base && x && x.cn) return https(String(base).replace(/\/$/, '') + '/' + x.cn);
    return '';
  }
  function qqQualityLabel(filetype, index) {
    if (Number(filetype) >= 50) return { q: '高码率', d: 'QQ音源档位' };
    if (Number(filetype) === 40) return { q: '蓝光', d: 'QQ音源档位' };
    if (Number(filetype) === 30) return { q: '超清', d: 'QQ音源档位' };
    if (Number(filetype) === 20) return { q: '高清', d: 'QQ音源档位' };
    if (Number(filetype) === 10) return { q: '标清', d: 'QQ音源档位' };
    return { q: '档位 ' + (index + 1), d: 'QQ音源档位' };
  }
  function qqQualities(urls) {
    var groups = (urls && (urls.mp4 || urls.hls)) || [];
    var seen = {}, out = [];
    groups.forEach(function (x, i) {
      if (!x || Number(x.code) !== 0 || Number(x.fileSize) <= 0) return;
      var url = qqMediaUrl(x);
      if (!url) return;
      var ft = Number(x.filetype) || i;
      if (seen[ft]) return;
      seen[ft] = 1;
      var meta = qqQualityLabel(x.filetype, out.length);
      out.push({ q: meta.q, label: meta.q, detail: meta.d + ' · ' + Math.round(x.fileSize / 1048576) + 'MB', url: url, filetype: ft });
    });
    return out.sort(function (a, b) { return a.filetype - b.filetype; });
  }
  function qqMobileSearch(keyword) {
    var data = {
      comm: { ct: 23, cv: 0, format: 'json', platform: 'h5', uin: qqUin() || 0 },
      req: {
        module: 'music.search.SearchCgiService',
        method: 'DoSearchForQQMusicMobile',
        param: { query: keyword, search_type: 0, num_per_page: 8, page_num: 1, highlight: 0, grp: 1 }
      }
    };
    return qqJSONP(data).then(function (j) {
      var node = ((j || {}).req || (j || {}).req_0 || {});
      var body = (((node.data || {}).body) || (((((j || {}).search || {}).data || {}).body) || {}));
      var list = (body.item_song || (body.song && body.song.list) || []);
      return list.map(function (s) {
        var singers = s.singer || s.singers || [];
        return {
          id: String(s.songid || s.id || ''),
          mid: s.songmid || s.mid || '',
          src: 'qq',
          name: s.songname || s.name || s.title || '',
          artist: singers.map(function (x) { return x.name; }).filter(Boolean).join(' / ') || '未知歌手',
          album: (s.album && (s.album.name || s.album.title)) || s.albumname || '',
          cover: https(s.cover || s.albumpic || ''),
          dur: Number(s.interval || s.duration || 0)
        };
      }).filter(function (s) { return s.mid && s.name; });
    });
  }
  function qqSearchSong(keyword) {
    if (App.qqSearch) {
      return App.qqSearch(keyword, 8, 1).catch(function () { return qqMobileSearch(keyword); });
    }
    return qqMobileSearch(keyword);
  }

  /* 入口只认歌曲自身绑定的 MV，不用模糊搜索结果误导用户。 */
  var availCache = {};
  var availPending = {};
  function availabilityKey(song) {
    return String((song && song.src) || '') + ':' + String((song && (song.mid || song.id)) || '');
  }
  function checkAvailability(song) {
    if (!song || !song.src) return Promise.resolve(null);
    var key = availabilityKey(song);
    var cached = availCache[key];
    var ttl = cached && cached.error ? 30000 : 600000;
    if (cached && Date.now() - cached.at < ttl) return Promise.resolve(cached.item);
    if (availPending[key]) return availPending[key];
    var job;
    if (song.src === 'qq') job = qqCandidates(song);
    else if (song.src === 'netease') job = ncmDirect(song).then(function (direct) { return direct ? [direct] : []; });
    else job = Promise.resolve([]);
    availPending[key] = job.then(function (list) {
      var item = (list && list[0]) || null;
      availCache[key] = { at: Date.now(), item: item, error: false };
      delete availPending[key];
      return item;
    }).catch(function () {
      availCache[key] = { at: Date.now(), item: null, error: true };
      delete availPending[key];
      return null;
    });
    return availPending[key];
  }

  /* ---------------- 网易云 MV ---------------- */
  function ncmDirect(song) {
    if (song.src !== 'netease' || !song.id || !App.ncm) return Promise.resolve(null);
    return App.ncm('/song/detail', { ids: String(song.id) }).then(function (j) {
      var s = (((j || {}).songs) || [])[0];
      var mvid = s && (s.mvid || (s.mv && s.mv.id));
      if (!mvid || Number(mvid) <= 0) return null;
      var artists = (s.artists || s.ar || []).map(function (a) { return a.name; }).join(' / ');
      var album = s.album || s.al || {};
      return {
        source: 'netease',
        id: String(mvid),
        title: s.name || song.name,
        artist: artists || song.artist,
        cover: https(album.picUrl || album.pic || song.cover),
        duration: Number(s.dt || song.dur * 1000 || 0) / 1000,
        score: 999,
        direct: true,
        artistHit: true
      };
    }).catch(function () { return null; });
  }
  function ncmSearchRaw(song, kw) {
    var artist = String(song.artist || '').split('/')[0].trim();
    return App.ncm('/search', { keywords: String(kw || '').trim(), type: 1004, limit: 12 }).then(function (j) {
      var list = (((j || {}).result || {}).mvs) || [];
      var target = normName(song.name);
      var artistNorm = normName(artist);
      var targetDur = Number(song.dur || 0);
      return list.map(function (m) {
        var nameScore = 0;
        var mn = normName(m.name);
        if (mn === target) nameScore = 100;
        else if (mn.indexOf(target) > -1 || target.indexOf(mn) > -1) nameScore = 58;
        var artistHit = !artistNorm || normName(m.artistName).indexOf(artistNorm) > -1 || artistNorm.indexOf(normName(m.artistName)) > -1;
        var score = nameScore + (artistHit ? 34 : 0) + Math.min(18, Math.log10((m.playCount || 1) + 1) * 4);
        var dur = Number(m.duration || 0) / 1000;
        if (targetDur && dur) {
          var diff = Math.abs(dur - targetDur);
          if (diff < 8) score += 22; else if (diff < 25) score += 10; else if (diff > 90) score -= 12;
        }
        return {
          source: 'netease',
          id: String(m.id),
          title: m.name || song.name,
          artist: m.artistName || song.artist,
          cover: https(m.cover || m.imgurl || song.cover),
          duration: dur,
          score: score,
          artistHit: artistHit,
          raw: m
        };
      }).sort(function (a, b) { return b.score - a.score; });
    });
  }
  function ncmSearch(song) {
    var artist = String(song.artist || '').split('/')[0].trim();
    var fullKw = ((song.name || '') + (artist ? ' ' + artist : '')).trim();
    return ncmSearchRaw(song, fullKw).then(function (list) {
      if ((list && list.length >= 3) || !artist || !song.name) return list || [];
      return ncmSearchRaw(song, song.name).then(function (fallback) {
        var seen = {};
        return (list || []).concat(fallback || []).filter(function (it) {
          if (!it || seen[it.id]) return false;
          seen[it.id] = 1;
          return true;
        }).sort(function (a, b) { return b.score - a.score; });
      }).catch(function () { return list || []; });
    });
  }
  function ncmResolve(item, wantBr) {
    return App.ncm('/mv/detail', { mvid: item.id }).then(function (d) {
      var data = (d && d.data) || {};
      var brs = (data.brs || []).slice().sort(function (a, b) { return Number(a.br) - Number(b.br); });
      item.cover = https(data.cover || item.cover);
      item.duration = Number(data.duration || item.duration * 1000) / 1000;
      item.desc = data.desc || '';
      var topBr = wantBr || preferredNcmBr(brs);
      return App.ncm('/mv/url', { id: item.id, r: topBr }).then(function (u) {
        var ud = (u && u.data) || {};
        var url = https(ud.url || '');
        if (!url) throw new Error('暂无可用 MV 地址');
        var qualities = brs.map(function (b) {
          var br = Number(b.br);
          var label = br ? (br + 'P') : '默认';
          var size = Number(b.size || 0);
          return {
            q: label,
            label: label,
            detail: size ? (Math.round(size / 1048576) + 'MB') : '网易云清晰度',
            br: br,
            url: br === Number(ud.r || topBr) ? url : ''
          };
        });
        if (!qualities.length) qualities = [{ q: '默认', label: '默认', detail: '网易云清晰度', br: topBr, url: url }];
        return { url: url, qualities: qualities, br: Number(ud.r || topBr) };
      });
    });
  }

  /* ---------------- QQ 匹配与解析 ---------------- */
  function qqCandidates(song) {
    var mid = song.mid || (song.src === 'qq' ? song.id : '');
    var base = Promise.resolve([]);
    if (song.src !== 'qq' || !mid) {
      var artist = String(song.artist || '').split('/')[0].trim();
      var kw = (song.name || '') + (artist ? ' ' + artist : '');
      base = qqSearchSong(kw).then(function (arr) {
        var target = normName(song.name);
        return (arr || []).map(function (s) {
          var sn = normName(s.name);
          var score = (sn === target ? 100 : (sn.indexOf(target) > -1 ? 58 : 20));
          if (normName(s.artist).indexOf(normName(artist)) > -1) score += 30;
          s.score = score;
          return s;
        }).sort(function (a, b) { return b.score - a.score; }).slice(0, 1);
      });
    } else {
      base = Promise.resolve([song]);
    }
    return base.then(function (songs) {
      var s = songs && songs[0];
      if (!s || !s.mid) return [];
      return qqSongDetail(s.mid).then(function (ti) {
        var mv = (ti && ti.mv) || {};
        if (!mv.vid) return [];
        return [{
          source: 'qq',
          vid: mv.vid,
          id: String(mv.id || mv.vid),
          title: s.name || song.name,
          artist: (ti.singer || []).map(function (x) { return x.name; }).join(' / ') || s.artist || song.artist,
          cover: https(((ti.album || {}).picurl || (ti.album || {}).pic || s.cover || song.cover ||
            ((ti.album || {}).mid ? 'https://y.gtimg.cn/music/photo_new/T002R300x300M000' + ti.album.mid + '.jpg' : ''))),
          duration: Number(ti.interval || s.dur || song.dur || 0),
          score: 100
        }];
      });
    });
  }
  function qqResolve(item) {
    return qqMvBundle(item.vid).then(function (r) {
      var info = r.info || {};
      var pay = info.pay || {};
      if (Number(pay.pay_play) === 1 && Number(pay.pay_month) === 1 && !info.playurl) {
        /* 仍尝试取流；只有 URL 为空时才按权限失败处理。 */
      }
      var qualities = qqQualities(r.urls);
      if (!qualities.length) {
        var e = new Error('QQ 源暂未返回可播放地址');
        e.needRight = Number(pay.pay_play) === 1;
        throw e;
      }
      item.title = info.name || item.title;
      item.artist = (info.singers || []).map(function (x) { return x.name; }).join(' / ') || item.artist;
      item.cover = https(info.cover_pic || item.cover);
      item.duration = Number(info.duration || item.duration || 0);
      var preferred = preferredQuality(qualities) || qualities[qualities.length - 1];
      return { url: preferred.url, qualities: qualities, quality: preferred.q };
    });
  }

  /* ---------------- 歌词 ---------------- */
  function toMs(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.round(n * 1000);
  }
  function mapLyricLines(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var l = list[i] || {};
      var start = toMs(l.t);
      var nextStart = i + 1 < list.length ? toMs(list[i + 1].t) : 0;
      var words = [];
      var lineEnd = start + 1200;
      if (Array.isArray(l.w) && l.w.length) {
        var lastWordEnd = start;
        l.w.forEach(function (w) {
          var ws = toMs(w.t);
          if (ws < start) ws = lastWordEnd;
          var duration = Number(w.d) > 0 ? toMs(w.d) : 320;
          var we = Math.max(ws + 80, ws + duration);
          words.push({ startTime: ws, endTime: we, word: String(w.s || '') });
          lastWordEnd = we;
        });
        lineEnd = Math.max(start + 800, lastWordEnd);
      } else {
        if (nextStart > start) {
          var span = nextStart - start;
          if (span >= 9500) {
            var chars = String(l.s || '').length;
            var est = Math.max(1800, Math.min(7800, chars * 360));
            lineEnd = Math.min(nextStart - 7200, start + est);
            if (lineEnd < start + 900) lineEnd = Math.max(start + 900, nextStart - 7200);
          } else {
            lineEnd = nextStart;
          }
        } else {
          lineEnd = start + 5200;
        }
        words.push({ startTime: start, endTime: lineEnd, word: String(l.s || '♪') });
      }
      if (lineEnd <= start) lineEnd = start + 1000;
      out.push({
        words: words,
        translatedLyric: String(l.tr || ''),
        romanLyric: String(l.ro || ''),
        startTime: start,
        endTime: lineEnd,
        isBG: false,
        isDuet: false
      });
    }
    return out;
  }
  function loadLyrics(song) {
    lyricLines = [];
    lyricSig = '';
    activeLine = -1;
    renderLyricFallback();
    var job = App.fetchLyric ? App.fetchLyric(song) : Promise.resolve(App.lyric ? App.lyric() : []);
    Promise.resolve(job).then(function (list) {
      if (state.song !== song) return;
      lyricLines = list || [];
      renderLyrics();
    }).catch(function () {
      lyricLines = [];
      renderLyricFallback();
    });
  }
  function renderLyrics() {
    var host = $('.mv-amll', layer);
    var side = $('.mv-lyric-side', layer);
    if (!host || !side) return;
    if (window.AMLL && AMLL.LyricPlayer && lyricLines.length) {
      try {
        if (!lyricPlayer) {
          lyricPlayer = new AMLL.LyricPlayer();
          if (typeof lyricPlayer.setAlignPosition === 'function') {
            try { lyricPlayer.setAlignPosition(0.38); } catch (e) {}
          }
          lyricPlayer.addEventListener('line-click', function (e) {
            var line = lyricLines[e.lineIndex];
            if (line) seekToLyric(Number(line.t || 0));
          });
          host.innerHTML = '';
          host.appendChild(lyricPlayer.getElement());
        }
        var mapped = mapLyricLines(lyricLines);
        var sig = mapped.length + ':' + mapped.map(function (x) { return x.startTime + x.words.length; }).join(',');
        if (sig !== lyricSig) {
          lyricPlayer.setLyricLines(mapped, lyricClock() * 1000);
          lyricSig = sig;
        }
        host.style.display = 'block';
        $('.mv-amll-fallback', layer).style.display = 'none';
      } catch (e) {
        lyricPlayer = null;
        renderLyricFallback();
      }
    } else {
      renderLyricFallback();
    }
    side.innerHTML = lyricLines.length ? lyricLines.map(function (l, i) {
      return '<p class="l" data-i="' + i + '">' + esc(l.s || '♪') + '</p>';
    }).join('') : '<p class="l on">暂无歌词</p>';
    $all('.l', side).forEach(function (p) {
      p.addEventListener('click', function () {
        var i = Number(p.getAttribute('data-i'));
        if (lyricLines[i]) seekToLyric(Number(lyricLines[i].t || 0));
      });
    });
  }
  function renderLyricFallback() {
    var box = $('.mv-amll-fallback', layer);
    if (!box) return;
    if (!lyricLines.length) { box.innerHTML = ''; return; }
    box.innerHTML = [0, 1, 2].map(function (off) {
      var idx = activeLine + off - 1;
      var l = lyricLines[idx];
      if (!l) return '';
      return '<p class="mv-fb-line' + (off === 1 ? ' on' : '') + '">' + esc(l.s || '♪') + '</p>';
    }).join('');
  }
  function mediaPlaying() {
    if (state.mode === 'follow' && audio) return !audio.paused;
    var v = video();
    return !!(v && !v.paused);
  }
  function syncLyricNow() {
    if (!lyricPlayer) return;
    var ms = Math.max(0, lyricClock() * 1000);
    try {
      if (typeof lyricPlayer.resetScroll === 'function') lyricPlayer.resetScroll();
      lyricPlayer.setCurrentTime(Math.max(0, ms - 1), true);
      lyricPlayer.setCurrentTime(ms, true);
      lyricPlayer.update(0);
      if (mediaPlaying()) lyricPlayer.resume(); else lyricPlayer.pause();
    } catch (e) {}
  }
  function updateLyric(t, delta) {
    if (!lyricLines.length) return;
    var idx = -1;
    for (var i = 0; i < lyricLines.length; i++) {
      if (Number(lyricLines[i].t || 0) <= t + 0.08) idx = i; else break;
    }
    var lineChanged = idx !== activeLine;
    if (lineChanged) {
      activeLine = idx;
      if (!lyricPlayer) renderLyricFallback();
      $all('.mv-lyric-side .l', layer).forEach(function (p, i2) {
        p.classList.toggle('on', i2 === idx);
      });
      var on = $('.mv-lyric-side .l.on', layer);
      if (on && on.scrollIntoView) {
        try { on.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
      }
    }
    if (lyricPlayer) {
      try {
        var ms = Math.max(0, t * 1000);
        if (lineChanged) lyricPlayer.setCurrentTime(ms, true);
        else if (mediaPlaying()) lyricPlayer.setCurrentTime(ms);
        lyricPlayer.update(mediaPlaying() ? (delta || 16) : 0);
      } catch (e) {}
    }
  }

  /* ---------------- 播放控制 ---------------- */
  function video() { return $('.mv-video', layer); }
  function currentMs() {
    var v = video();
    return (v && v.currentTime) || 0;
  }
  function lyricClock() {
    return Math.max(0, currentMs() + Number(state.offset || 0));
  }
  function seekToLyric(sec) {
    seekTo(Math.max(0, Number(sec || 0) - Number(state.offset || 0)));
  }
  function duration() {
    var v = video();
    return (v && isFinite(v.duration) && v.duration) || (state.current && state.current.duration) || 0;
  }
  function clearSeekAck() {
    clearTimeout(state.seekAckTimer);
    state.seekAckTimer = 0;
  }
  function seekTo(t) {
    t = Math.max(0, Number(t) || 0);
    var v = video();
    state.seekTarget = t;
    state.seekToken += 1;
    var token = state.seekToken;
    clearSeekAck();
    if (v) {
      try { v.currentTime = t; } catch (e) {}
      /* 不能因 currentTime 同步跳到目标就解锁：部分内核随后还会抛出旧 timeupdate，
         从而把进度条打回原位。只接受 seeked，或在兜底时间后强制释放。 */
      state.seekAckTimer = setTimeout(function () {
        if (token !== state.seekToken) return;
        state.seekTarget = null;
        clearSeekAck();
        updateProgress();
      }, 1500);
    }
    updateProgress();
  }
  function timeFromRangeValue(value) {
    var d = duration();
    return d ? (Number(value) / 1000) * d : 0;
  }
  function paintTime(t, d) {
    var range = $('.mv-seek input', layer);
    var pct = d ? Math.max(0, Math.min(100, t / d * 100)) : 0;
    if (range) {
      range.value = String(Math.round(pct * 10));
      range.style.setProperty('--p', pct + '%');
    }
    var cur = $('.mv-time-cur', layer), all = $('.mv-time-all', layer);
    if (cur) cur.textContent = fmt(t);
    if (all) all.textContent = fmt(d);
  }
  function updateProgress() {
    var v = video();
    var d = duration();
    var t;
    if (state.scrubbing) {
      t = state.previewTime || 0;
    } else if (state.seekTarget != null) {
      t = state.seekTarget;
    } else {
      t = currentMs();
    }
    paintTime(t, d);
  }
  var ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z" fill="currentColor"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2" fill="currentColor"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2" fill="currentColor"/></svg>';
  function setPlayingUI(playing) {
    var stage = $('.mv-stage', layer);
    if (!stage) return;
    stage.classList.toggle('is-playing', !!playing);
    $all('.mv-play-btn', stage).forEach(function (btn) {
      btn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
      btn.setAttribute('aria-label', playing ? '暂停' : '播放');
    });
  }
  function pokeControls() {
    if (!layer) return;
    var stage = $('.mv-stage', layer);
    var v = video();
    if (!stage) return;
    stage.classList.remove('hide-ui');
    clearTimeout(state.controlsTimer);
    if (v && !v.paused) {
      state.controlsTimer = setTimeout(function () { stage.classList.add('hide-ui'); }, 3200);
    }
  }
  function syncFollow() {
    if (state.mode !== 'follow' || !audio) return;
    var v = video();
    if (!v) return;
    if (!audio.paused && v.paused) v.play().catch(function () {});
    if (audio.paused && !v.paused) v.pause();
    if (Math.abs((v.currentTime || 0) - (audio.currentTime || 0)) > 0.45) {
      try { v.currentTime = audio.currentTime || 0; } catch (e) {}
    }
  }
  function loop() {
    rafId = requestAnimationFrame(loop);
    if (!layer || !layer.classList.contains('show')) return;
    updateProgress();
  }
  function setMode(mode) {
    state.mode = mode;
    $all('[data-audio-mode]', layer).forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-audio-mode') === mode);
    });
    var v = video();
    if (!v) return;
    if (mode === 'follow') {
      v.muted = true;
      if (audio) {
        if (audio.paused) audio.play().catch(function () {});
        if (Math.abs((v.currentTime || 0) - (audio.currentTime || 0)) > 1) v.currentTime = audio.currentTime || 0;
      }
      toast('画面静音，声音跟随当前播放器');
    } else {
      v.muted = false;
      if (audio && !audio.paused) audio.pause();
      v.play().catch(function () {});
      toast('使用 MV 原声');
    }
  }

  function lockLandscapeOrientation() {
    try {
      if (screen.orientation && screen.orientation.lock) {
        var p = screen.orientation.lock('landscape');
        if (p && p.catch) {
          p.catch(function () {
            var st = $('.mv-stage', layer);
            if (st && layer.classList.contains('mv-landscape')) st.classList.add('mv-rotated');
          });
        }
        return p;
      }
    } catch (e) {
      var st0 = $('.mv-stage', layer);
      if (st0 && layer.classList.contains('mv-landscape')) st0.classList.add('mv-rotated');
    }
    return null;
  }
  function unlockOrientation() {
    try {
      if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    } catch (e) {}
  }
  var ICON_FULL = '<svg viewBox="0 0 24 24"><path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICON_EXIT_FULL = '<svg viewBox="0 0 24 24"><path d="M9 4v4a1 1 0 0 1-1 1H4M15 4v4a1 1 0 0 0 1 1h4M9 20v-4a1 1 0 0 0-1-1H4M15 20v-4a1 1 0 0 1 1-1h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function setFullButton(landscape) {
    var btn = $('[data-act="full"]', layer);
    if (!btn) return;
    btn.innerHTML = landscape ? ICON_EXIT_FULL : ICON_FULL;
    btn.setAttribute('aria-label', landscape ? '退出横屏全屏' : '横屏全屏');
  }
  function enterLandscape() {
    var stage = $('.mv-stage', layer);
    if (!stage) return;
    layer.classList.add('mv-landscape');
    stage.classList.add('mv-landscape');
    setFullButton(true);
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse) {
      if (!window.matchMedia('(orientation: landscape)').matches) stage.classList.add('mv-rotated');
      return;
    }
    var req = stage.requestFullscreen || stage.webkitRequestFullscreen;
    if (req) {
      try {
        var p = req.call(stage);
        if (p && p.catch) p.catch(function () { stage.classList.add('mv-rotated'); });
      } catch (e) { stage.classList.add('mv-rotated'); }
    } else {
      stage.classList.add('mv-rotated');
    }
  }
  function exitLandscape() {
    var stage = $('.mv-stage', layer);
    setFullButton(false);
    layer.classList.remove('mv-landscape');
    if (stage) stage.classList.remove('mv-landscape', 'mv-rotated');
    if (document.fullscreenElement) {
      try { document.exitFullscreen(); } catch (e) {}
    }
    unlockOrientation();
  }
  function toggleLandscape() {
    if (layer.classList.contains('mv-landscape')) exitLandscape();
    else enterLandscape();
  }

  /* ---------------- 渲染 ---------------- */
  function setLoading(on, text) {
    state.loading = on;
    var stage = $('.mv-stage', layer);
    if (stage) stage.classList.toggle('loading', !!on);
    var t = $('.mv-loading-text', layer);
    if (t && text) t.textContent = text;
  }
  function renderHeader() {
    var s = state.song || {};
    $('#mvTitle', layer).textContent = state.current ? state.current.title : (s.name || '正在匹配 MV');
    $('#mvSub', layer).textContent = state.current ? (state.current.artist || s.artist || '') : ((s.artist || '') + ' · 双源匹配');
    var cover = $('.mv-poster', layer);
    var bg = $('.mv-bg-img', layer);
    var videoEl = video();
    var url = state.current && state.current.cover || s.cover || '';
    if (cover) cover.src = url;
    if (bg) bg.src = url;
    var stageEl = $('.mv-stage', layer);
    if (stageEl && url) stageEl.style.setProperty('--mv-cover', 'url("' + String(url).replace(/"/g, '%22') + '")');
    if (videoEl && url) videoEl.poster = url;
    var sourceTag = $('#mvSourceTag', layer);
    if (sourceTag) sourceTag.textContent = state.source === 'qq' ? 'QQ音乐源' : '网易云源';
  }
  function renderCandidates() {
    var box = $('.mv-list', layer);
    if (!box) return;
    if (!state.candidates.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = state.candidates.map(function (it, i) {
      var dur = it.duration ? fmt(it.duration) : 'MV';
      var thumb = it.cover
        ? '<img class="mv-thumb" src="' + esc(it.cover) + '" alt="" onerror="this.style.visibility=\'hidden\'">'
        : '<span class="mv-thumb">MV</span>';
      return '<button class="mv-item' + (state.current === it ? ' on' : '') + '" data-i="' + i + '">' +
        thumb + '<span><b>' + esc(it.title) + '</b><small>' + esc(it.artist) + '</small></span>' +
        '<span class="mv-dur">' + dur + '</span></button>';
    }).join('');
  }
  function renderQualities() {
    var btn = $('.mv-q-label', layer);
    var menu = $('.mv-q-menu', layer);
    if (btn) btn.textContent = state.quality || '清晰度';
    if (!menu) return;
    if (!state.qualities.length) {
      menu.innerHTML = '<div style="padding:10px;color:rgba(255,255,255,.45);font-size:11px">解析后显示档位</div>';
      return;
    }
    menu.innerHTML = state.qualities.map(function (q) {
      return '<button data-q="' + esc(q.q) + '" class="' + (q.q === state.quality ? 'on' : '') + '">' +
        '<b>' + esc(q.label || q.q) + '</b><small>' + esc(q.detail || '') + '</small></button>';
    }).join('');
  }
  function showState(kind, msg) {
    var box = $('.mv-state-box', layer);
    if (!box) return;
    if (kind === 'loading') {
      box.style.display = 'flex';
      box.innerHTML = '<div class="mv-spinner"></div><b style="margin-top:14px">正在匹配 MV</b><p>' + esc(msg || '按歌名、歌手和时长寻找官方视频源') + '</p>';
    } else if (kind === 'empty' || kind === 'choose') {
      box.style.display = 'flex';
      var other = state.source === 'qq' ? 'netease' : 'qq';
      var title = kind === 'choose' ? '没有高匹配原版 MV' : '当前来源暂无可用 MV';
      var desc = kind === 'choose'
        ? (msg || '下面是相关翻唱、现场或访谈候选，可手动选择；也可以切换来源。')
        : (msg || '可以切换另一个来源重试，音频继续保留在播放页。');
      box.innerHTML = '<div class="mv-state-badge">MV</div><b>' + title + '</b><p>' + esc(desc) + '</p>' +
        '<div class="mv-state-actions"><button class="mv-pill primary" data-act="switch-source" data-s="' + other + '">试试' + (other === 'qq' ? 'QQ音乐' : '网易云') + '源</button>' +
        '<button class="mv-pill" data-act="retry">重新匹配</button></div>';
    } else {
      box.style.display = 'none';
      box.innerHTML = '';
    }
  }
  function selectCandidate(item) {
    if (!item) return;
    state.current = item;
    state.qualities = [];
    state.quality = '';
    state.qualityUrl = '';
    loadOffset(item);
    renderHeader();
    renderCandidates();
    renderQualities();
    showState(null);
    setLoading(true, '正在获取视频地址');
    var v = video();
    if (v) { v.removeAttribute('src'); v.load(); }
    var resolver = item.source === 'qq' ? qqResolve(item) : ncmResolve(item);
    resolver.then(function (r) {
      if (state.current !== item) return;
      state.qualities = r.qualities || [];
      var preferred = state.qualities.filter(function (q) { return q.q === r.quality; })[0] ||
        preferredQuality(state.qualities) || state.qualities[0];
      state.quality = (preferred && preferred.q) || r.quality || '';
      state.qualityUrl = r.url || (preferred && preferred.url) || '';
      renderHeader();
      renderCandidates();
      renderQualities();
      setLoading(false);
      if (state.qualityUrl) attachURL(state.qualityUrl, true);
    }).catch(function (err) {
      if (state.current !== item) return;
      setLoading(false);
      showState('empty', (err && err.message) || '视频地址解析失败');
    });
  }
  function attachURL(url, play, startTime) {
    var v = video();
    if (!v || !url) return;
    var seekOnce = Number(startTime) > 0 ? Number(startTime) : 0;
    var onMeta = function () {
      if (seekOnce > 0 && isFinite(v.duration) && seekOnce < v.duration - 0.5) {
        try { v.currentTime = seekOnce; } catch (e) {}
      }
      v.removeEventListener('loadedmetadata', onMeta);
    };
    v.addEventListener('loadedmetadata', onMeta);
    v.muted = false;
    v.src = url;
    v.load();
    if (audio && !audio.paused) audio.pause();
    if (play !== false) v.play().then(function () { setPlayingUI(true); }).catch(function () { setPlayingUI(false); });
    else setPlayingUI(false);
  }
  function resetStageForLoading() {
    var v = video();
    if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
    state.quality = '';
    state.qualityUrl = '';
    state.qualities = [];
  }
  function loadSource(source) {
    if (!state.song) return;
    state.source = source;
    state.current = null;
    resetStageForLoading();
    saveSource(source);
    $all('[data-source]', layer).forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-source') === source);
    });
    renderHeader();
    renderCandidates();
    renderQualities();
    showState('loading');
    setLoading(true, '正在搜索 MV');
    var token = ++seqToken;
    var job;
    if (source === 'qq') {
      job = qqCandidates(state.song);
    } else {
      job = ncmDirect(state.song).then(function (direct) {
        return ncmSearch(state.song).then(function (search) {
          search = search || [];
          if (!direct) return search;
          return [direct].concat(search.filter(function (x) { return x.id !== direct.id; }));
        });
      });
    }
    job.then(function (list) {
      if (token !== seqToken) return;
      state.candidates = list || [];
      setLoading(false);
      renderCandidates();
      if (!state.candidates.length) {
        showState('empty');
        return;
      }
      selectCandidate(state.candidates[0]);
    }).catch(function (err) {
      if (token !== seqToken) return;
      setLoading(false);
      state.candidates = [];
      renderCandidates();
      showState('empty', (err && err.message) || '来源请求失败');
    });
  }

  /* ---------------- 面板骨架 ---------------- */
  function build() {
    layer = document.createElement('div');
    layer.id = 'fcMvLayer';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML =
      '<div class="mv-shell">' +
        '<section class="mv-stage">' +
          '<video class="mv-video" playsinline webkit-playsinline preload="metadata" poster=""></video>' +
          '<img class="mv-poster" alt="" style="display:none">' +
          '<div class="mv-scrim mv-scrim-top"></div>' +
          '<div class="mv-scrim mv-scrim-bottom"></div>' +
          '<div class="mv-top">' +
            '<button class="mv-round-btn" data-act="close" aria-label="关闭">' +
              '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
            '</button>' +
            '<div class="mv-title"><b id="mvTitle">MV</b><small id="mvSub"></small></div>' +
            '<div class="mv-source">' +
              '<button data-source="netease">网易云</button>' +
              '<button data-source="qq">QQ音乐</button>' +
            '</div>' +
            '<span id="mvSourceTag" hidden></span>' +
          '</div>' +
          '<div class="mv-state-box"></div>' +
          '<div class="mv-loading"><div class="mv-loading-card"><div class="mv-spinner"></div><div class="mv-loading-text">正在加载 MV</div></div></div>' +
          '<button class="mv-center-play mv-play-btn" data-act="toggle" aria-label="播放"></button>' +
          '<div class="mv-controls">' +
            '<button class="mv-ctl-play mv-play-btn" data-act="toggle" aria-label="播放"></button>' +
            '<span class="mv-time mv-time-cur">0:00</span>' +
            '<div class="mv-seek"><input type="range" min="0" max="1000" value="0" aria-label="播放进度"></div>' +
            '<span class="mv-time mv-time-all">0:00</span>' +
            '<div class="mv-quality">' +
              '<button class="mv-pill-btn mv-q-btn" data-act="qmenu"><span class="mv-q-label">超清</span>' +
                '<svg viewBox="0 0 24 24"><path d="m7 10 5 5 5-5z" fill="currentColor"/></svg>' +
              '</button>' +
              '<div class="mv-q-menu"></div>' +
            '</div>' +
            '<button class="mv-pill-btn mv-full-btn" data-act="full" aria-label="横屏全屏">' + ICON_FULL + '</button>' +
          '</div>' +
          '<div class="mv-toast"></div>' +
        '</section>' +
      '</div>';
    document.body.appendChild(layer);
    bindEvents();
    setPlayingUI(false);
  }
  function bindEvents() {
    layer.addEventListener('click', function (e) {
      var close = e.target.closest('[data-act="close"]');
      if (close) { closeLayer(); return; }
      var src = e.target.closest('[data-source]');
      if (src) { loadSource(src.getAttribute('data-source')); return; }
      var tab = e.target.closest('[data-tab]');
      if (tab) {
        var name = tab.getAttribute('data-tab');
        $all('.mv-tabs button', layer).forEach(function (b) { b.classList.toggle('on', b === tab); });
        $all('.mv-pane', layer).forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-pane') === name); });
        if (name === 'lyrics') setTimeout(renderLyrics, 30);
        return;
      }
      var mode = e.target.closest('[data-audio-mode]');
      if (mode) { setMode(mode.getAttribute('data-audio-mode')); return; }
      var offsetBtn = e.target.closest('[data-offset]');
      if (offsetBtn) {
        var step = Number(offsetBtn.getAttribute('data-offset'));
        state.offset = step === 0 ? 0 : Math.max(-12, Math.min(12, Number((state.offset + step).toFixed(2))));
        saveOffset();
        syncLyricNow();
        return;
      }
      var item = e.target.closest('.mv-item[data-i]');
      if (item) { selectCandidate(state.candidates[Number(item.getAttribute('data-i'))]); return; }
      var q = e.target.closest('.mv-q-menu button[data-q]');
      if (q) {
        var label = q.getAttribute('data-q');
        var found = state.qualities.filter(function (x) { return x.q === label; })[0];
        $('.mv-q-menu', layer).classList.remove('show');
        if (found && found.url) {
          state.quality = label;
          renderQualities();
          var v = video();
          var t = v ? v.currentTime : 0;
          attachURL(found.url, true, t);
        } else if (state.current && state.source === 'netease') {
          var nv = video();
          var preserveTime = nv ? nv.currentTime : 0;
          setLoading(true, '正在切换清晰度');
          ncmResolve(state.current, found && found.br).then(function (r) {
            state.qualities = r.qualities;
            state.quality = label;
            renderQualities();
            attachURL(r.url, true, preserveTime);
            setLoading(false);
          }).catch(function () { setLoading(false); toast('该清晰度暂不可用'); });
        }
        return;
      }
      var qmenu = e.target.closest('[data-act="qmenu"]');
      if (qmenu) { $('.mv-q-menu', layer).classList.toggle('show'); return; }
      var retry = e.target.closest('[data-act="retry"]');
      if (retry) { loadSource(state.source); return; }
      var sw = e.target.closest('[data-act="switch-source"]');
      if (sw) { loadSource(sw.getAttribute('data-s')); return; }
      var full = e.target.closest('[data-act="full"]');
      if (full) { toggleLandscape(); return; }
      var toggle = e.target.closest('[data-act="toggle"]');
      if (toggle) {
        var v0 = video();
        if (!v0) return;
        if (v0.paused) {
          if (state.mode === 'follow' && audio && audio.paused) audio.play().catch(function () {});
          v0.play().catch(function () {});
        } else { v0.pause(); if (state.mode === 'follow' && audio) audio.pause(); }
        return;
      }
      var back = e.target.closest('[data-act="prev"]');
      if (back) { seekTo(currentMs() - 10); return; }
      var fwd = e.target.closest('[data-act="next"]');
      if (fwd) { seekTo(currentMs() + 10); return; }
      if (e.target === video()) {
        var stage = $('.mv-stage', layer);
        if (stage.classList.contains('hide-ui')) pokeControls();
        else stage.classList.add('hide-ui');
      }
    });
    var range = $('.mv-seek input', layer);
    function beginPointerScrub(e) {
      if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
      state.pointerId = e.pointerId;
      state.scrubbing = true;
      state.previewTime = timeFromRangeValue(range.value);
      clearTimeout(state.seekTimer);
      clearSeekAck();
      try { range.setPointerCapture(e.pointerId); } catch (err) {}
      pokeControls();
    }
    function onRangeInput() {
      var t = timeFromRangeValue(range.value);
      state.scrubbing = true;
      state.previewTime = t;
      paintTime(t, duration());
      clearTimeout(state.seekTimer);
      /* 触摸/鼠标拖动过程中只刷新预览，松手才 seek；键盘操作短防抖提交。 */
      if (state.pointerId == null) {
        state.seekTimer = setTimeout(function () {
          state.scrubbing = false;
          seekTo(t);
        }, 120);
      }
    }
    function finishPointerScrub(e) {
      if (!state.scrubbing && state.pointerId == null) return;
      if (e && e.pointerId != null && state.pointerId != null && e.pointerId !== state.pointerId) return;
      var t = state.previewTime || timeFromRangeValue(range.value);
      clearTimeout(state.seekTimer);
      state.scrubbing = false;
      state.pointerId = null;
      try { if (e && e.pointerId != null && range.hasPointerCapture(e.pointerId)) range.releasePointerCapture(e.pointerId); } catch (err) {}
      seekTo(t);
      pokeControls();
    }
    function cancelPointerScrub(e) {
      clearTimeout(state.seekTimer);
      state.scrubbing = false;
      state.pointerId = null;
      state.seekTarget = null;
      clearSeekAck();
      if (e && e.pointerId != null) {
        try { if (range.hasPointerCapture(e.pointerId)) range.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      updateProgress();
    }
    range.addEventListener('pointerdown', beginPointerScrub);
    range.addEventListener('input', onRangeInput);
    range.addEventListener('change', function () {
      if (state.pointerId != null) return; /* pointerup 已提交，避免 change 二次 seek */
      clearTimeout(state.seekTimer);
      var t = timeFromRangeValue(range.value);
      state.scrubbing = false;
      seekTo(t);
    });
    range.addEventListener('pointerup', finishPointerScrub);
    range.addEventListener('pointercancel', cancelPointerScrub);
    range.addEventListener('blur', function () {
      if (state.pointerId == null && state.scrubbing) {
        clearTimeout(state.seekTimer);
        state.scrubbing = false;
        seekTo(state.previewTime || timeFromRangeValue(range.value));
      }
    });
    window.addEventListener('pointerup', function (e) {
      if (state.scrubbing && state.pointerId != null && e.pointerId === state.pointerId) finishPointerScrub(e);
    }, true);
    window.addEventListener('pointercancel', function (e) {
      if (state.scrubbing && state.pointerId != null && e.pointerId === state.pointerId) cancelPointerScrub(e);
    }, true);
    var v = video();
    v.addEventListener('play', function () {
      setPlayingUI(true);
      setLoading(false);
      pokeControls();
      if (audio && !audio.paused) audio.pause();
    });
    v.addEventListener('pause', function () { setPlayingUI(false); pokeControls(); });
    v.addEventListener('loadedmetadata', function () { updateProgress(); });
    v.addEventListener('seeked', function () {
      state.seekTarget = null;
      clearSeekAck();
      updateProgress();
    });
    v.addEventListener('timeupdate', updateProgress);
    v.addEventListener('waiting', function () { setLoading(true, '缓冲中'); });
    v.addEventListener('canplay', function () { setLoading(false); });
    v.addEventListener('playing', function () { setLoading(false); });
    v.addEventListener('ended', function () { setPlayingUI(false); pokeControls(); });
    v.addEventListener('error', function () {
      if (!state.current) return;
      setLoading(false);
      toast('当前视频地址加载失败，可换清晰度或来源');
    });
    document.addEventListener('keydown', function (e) {
      if (!layer.classList.contains('show')) return;
      if (e.key === 'Escape') closeLayer();
      if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); var b = $('.mv-play-btn', layer); if (b) b.click(); }
    });
    document.addEventListener('click', function (e) {
      if (!layer.classList.contains('show')) return;
      if (!e.target.closest('.mv-quality')) $('.mv-q-menu', layer).classList.remove('show');
    });
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement && layer) {
        layer.classList.remove('mv-landscape');
        var st = $('.mv-stage', layer);
        if (st) st.classList.remove('mv-landscape', 'mv-rotated');
        unlockOrientation();
      }
    });
    if (audio) {
      audio.addEventListener('play', function () {
        if (!layer.classList.contains('show')) return;
        var vv = video();
        if (vv && !vv.paused) vv.pause();
      });
    }
    layer.addEventListener('pointermove', pokeControls, { passive: true });
    layer.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.mv-controls,.mv-top')) pokeControls();
    }, { passive: true });
    if (App.on) {
      App.on('song', function (s) { if (layer.classList.contains('show') && s) openLayer(s, true); });
    }
  }

  function openLayer(song, keepOpen) {
    if (!song) { toast('先播放一首歌'); return; }
    if (!layer) build();
    state.song = song;
    state.mode = 'mv';
    state.candidates = [];
    state.current = null;
    state.qualities = [];
    state.offset = 0;
    state.lyrics = [];
    layer.classList.add('show');
    layer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (audio && !audio.paused) audio.pause();
    renderHeader();
    renderQualities();
    loadSource((song.src === 'qq') ? 'qq' : storedSource());
    updateProgress();
  }
  function closeLayer() {
    if (!layer) return;
    layer.classList.remove('show');
    layer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    exitLandscape();
    var v = video();
    if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
    if (lyricPlayer) { try { lyricPlayer.pause(); } catch (e) {} }
    cancelAnimationFrame(rafId);
    rafId = 0;
    seqToken++;
  }

  /* ---------------- 播放入口注入 ---------------- */
  function injectEntry() {
    if (!window.App) return;
    var times = document.querySelector('#player .p-progress .times') || document.querySelector('#player .times');
    if (times && !document.getElementById('fcMvEntry')) {
      var b = document.createElement('button');
      b.id = 'fcMvEntry';
      b.type = 'button';
      b.hidden = true;
      b.innerHTML = '<i></i>MV';
      b.setAttribute('aria-label', '打开当前歌曲 MV');
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var s = App.current ? App.current() : null;
        if (!s) { if (window.FluidMV) FluidMV.toast('先播放一首歌'); return; }
        openLayer(s);
      });
      var pt = document.getElementById('ptOpen');
      if (pt && pt.parentNode === times) times.insertBefore(b, pt); else times.appendChild(b);
    }
    var pcSide = document.querySelector('#player .pc-side.end');
    if (pcSide && !document.getElementById('fcMvPc')) {
      var pc = document.createElement('button');
      pc.id = 'fcMvPc';
      pc.type = 'button';
      pc.className = 'ib fc-mv-pc-btn';
      pc.hidden = true;
      pc.setAttribute('aria-label', '打开当前歌曲 MV');
      pc.title = 'MV';
      pc.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/></svg>';
      pc.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var s = App.current ? App.current() : null;
        if (!s) { if (window.FluidMV) FluidMV.toast('先播放一首歌'); return; }
        openLayer(s);
      });
      var vol = pcSide.querySelector('.vol');
      if (vol) pcSide.insertBefore(pc, vol); else pcSide.appendChild(pc);
    }
    var mini = document.getElementById('mini');
    if (mini && !document.getElementById('fcMvMini')) {
      var m = document.createElement('button');
      m.id = 'fcMvMini';
      m.type = 'button';
      m.className = 'mbtn';
      m.hidden = true;
      m.setAttribute('aria-label', 'MV');
      m.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/></svg>';
      m.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var s = App.current ? App.current() : null;
        if (s) openLayer(s);
      });
      var next = document.getElementById('miniNext');
      if (next && next.parentNode === mini) mini.insertBefore(m, next); else mini.appendChild(m);
    }
  }
  function setEntryVisible(visible) {
    ['fcMvEntry', 'fcMvMini', 'fcMvPc'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = !visible;
    });
  }
  function refreshEntry() {
    if (!window.App || !App.current) return;
    var song = App.current();
    if (!song || !song.src || (song.src !== 'qq' && song.src !== 'netease')) {
      setEntryVisible(false);
      return;
    }
    var key = availabilityKey(song);
    var cached = availCache[key];
    if (cached && !cached.error) setEntryVisible(!!cached.item);
    else if (!availPending[key]) setEntryVisible(false);
    checkAvailability(song).then(function (item) {
      var cur = App.current ? App.current() : null;
      if (!cur || availabilityKey(cur) !== key) return;
      setEntryVisible(!!item);
    });
  }
  var tries = 0;
  var timer = setInterval(function () {
    injectEntry();
    refreshEntry();
    tries++;
    if (tries > 20) clearInterval(timer);
  }, 700);
  document.addEventListener('DOMContentLoaded', function () { injectEntry(); refreshEntry(); });
  if (App.on) {
    App.on('song', function () { setEntryVisible(false); refreshEntry(); });
    App.on('playing', refreshEntry);
  }

  window.FluidMV = { open: openLayer, close: closeLayer, toast: toast, refresh: refreshEntry, available: checkAvailability };
})(window, document);
