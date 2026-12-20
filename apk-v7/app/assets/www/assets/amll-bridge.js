/* AMLL (Apple Music-like Lyrics) 试验适配层。
   只负责把流体云现有歌词数据喂给 AMLL，并把点击行转回 seek。
   若 window.AMLL 不存在，app-ui 会自动回退到旧歌词渲染。 */
(function () {
  'use strict';

  var host = null;
  var player = null;
  var mapped = [];
  var signature = '';
  var rafId = 0;
  var lastFrame = 0;
  var boundAudio = false;
  var layoutStale = false; // 评论面板遮住歌词区时 AMLL 会按 0 宽度裁掉行，切回歌词页需重建布局
  var lastPlaying = null;

  function toMs(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.round(n * 1000);
  }

  function lineSignature(list, opts) {
    return [opts.trans ? 'T' : '', opts.roma ? 'R' : '']
      .concat(list.map(function (l) {
        var words = Array.isArray(l.w)
          ? l.w.map(function (w) { return w.t + ':' + w.d + ':' + w.s; }).join(',')
          : '';
        return [l.t, l.s, l.tr || '', l.ro || '', words].join('|');
      })).join('||');
  }

  function mapLines(list, opts) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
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
            /* 无逐字歌词：按字数估一个合理句尾，给长间奏留出 >=7s 的空白，AMLL 才会画呼吸点 */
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
        translatedLyric: opts.trans ? String(l.tr || '') : '',
        romanLyric: opts.roma ? String(l.ro || '') : '',
        startTime: start,
        endTime: lineEnd,
        isBG: false,
        isDuet: false
      });
    }
    return out;
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (!player || !window.App || !App.audio) return;
    var box = document.getElementById('lyrBox');
    if ((box && box.hidden) || !host || host.offsetWidth === 0 || document.hidden) {
      layoutStale = true;
      lastFrame = 0;
      return;
    }
    var audio = App.audio;
    var delta = lastFrame ? Math.min(50, now - lastFrame) : 0;
    lastFrame = now;

    if (!audio.paused) {
      player.setCurrentTime(Math.round(audio.currentTime * 1000));
    }
    player.update(delta);
  }

  function bindAudio() {
    if (boundAudio || !window.App || !App.audio) return;
    var audio = App.audio;
    boundAudio = true;

    audio.addEventListener('play', function () {
      if (player) player.resume();
    });
    audio.addEventListener('pause', function () {
      if (player) player.pause();
    });
    audio.addEventListener('seeked', function () {
      if (player) player.setCurrentTime(Math.round(audio.currentTime * 1000), true);
    });
  }

  function ensure() {
    if (player) return true;
    if (!window.AMLL || !AMLL.LyricPlayer) return false;
    host = document.getElementById('amllHost');
    if (!host) return false;

    player = new AMLL.LyricPlayer();
    host.appendChild(player.getElement());

    player.addEventListener('line-click', function (event) {
      if (Date.now() - (window.__lyrLongPressAt || 0) < 700) return;
      var index = event && event.lineIndex;
      var line = mapped[index];
      if (line && window.App && typeof App.setSeek === 'function') {
        App.setSeek(line.startTime / 1000);
      }
    });

    bindAudio();
    if (!rafId) rafId = requestAnimationFrame(frame);
    return true;
  }

  function render(list, timeSec, opts) {
    if (!list || !list.length || !ensure()) return;
    opts = opts || {};

    var box = document.getElementById('lyrBox');
    var slideLyr = document.getElementById('slideLyr');
    // 评论页/隐藏页不反复驱动 AMLL：隐藏时 offsetWidth=0，重复 setLyricLines/resume 会造成切回时闪屏。
    if (!box || box.offsetWidth === 0 || (slideLyr && slideLyr.hidden)) {
      layoutStale = true;
      return;
    }
    var p = document.getElementById('player');
    box.classList.add('amll-on');
    if (p) p.classList.add('amll-fluid');
    host.classList.add('on');

    var sig = lineSignature(list, opts);
    if (sig !== signature || layoutStale) {
      mapped = mapLines(list, opts);
      var initial = Math.round((Number(timeSec) || 0) * 1000);
      player.setLyricLines(mapped, initial);
      player.setCurrentTime(initial, true);
      player.update(0);
      signature = sig;
      layoutStale = false;
    }

    bindAudio();
    var playing = !!(App.audio && !App.audio.paused);
    if (playing !== lastPlaying) {
      if (playing) player.resume();
      else player.pause();
      lastPlaying = playing;
    }
  }

  function clear() {
    var box = document.getElementById('lyrBox');
    var p = document.getElementById('player');
    if (box) box.classList.remove('amll-on');
    if (p) p.classList.remove('amll-fluid');
    if (host) host.classList.remove('on');
    signature = '';
    mapped = [];
    layoutStale = false;
    lastPlaying = null;
  }

  window.AMLLBridge = {
    available: function () { return !!(window.AMLL && AMLL.LyricPlayer); },
    render: render,
    clear: clear
  };
})();
