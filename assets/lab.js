/* Fluid Cloud · Fluid Lab V18 — 5 大功能 / 36 项升级（纯前端 WebAudio，不碰后端播放器）
   01 Fluid Sing 跟唱练习室 · 02 Fluid Mix 无缝串烧台 · 03 Fluid Space 专注声场
   04 Fluid Remix AI 改编曲 × FL Studio 桥 · 05 Fluid Jam 即兴编曲舱 */
(function () {
  'use strict';
  var LAB_VER = 'V18';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmtT(s) { s = Math.max(0, Number(s) || 0); var m = Math.floor(s / 60), x = Math.floor(s % 60); return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }
  function setMsg(id, t) { var e = document.getElementById(id); if (e) e.textContent = t; }
  function uid() { return Math.random().toString(36).slice(2, 9); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function downloadBlob(blob, name) { var u = URL.createObjectURL(blob); var a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
  var toastEl = null, toastTm = 0;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'lab-toast'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastTm); toastTm = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
  }
  var AC = null;
  function ac() { var C = window.AudioContext || window.webkitAudioContext; if (!C) throw new Error('此浏览器不支持 WebAudio'); if (!AC) AC = new C(); if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} } return AC; }
  function noiseBuf(c, sec, brown) {
    var n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0), last = 0;
    for (var i = 0; i < n; i++) { var w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w; }
    return b;
  }

  /* ================= WAV / MIDI / ZIP encoders ================= */
  function wavEncode(buf) {
    var ch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
    var out = new ArrayBuffer(44 + len * ch * 2), dv = new DataView(out), off = 0;
    function str(s) { for (var i = 0; i < s.length; i++) dv.setUint8(off++, s.charCodeAt(i)); }
    str('RIFF'); dv.setUint32(off, 36 + len * ch * 2, true); off += 4; str('WAVE'); str('fmt '); dv.setUint32(off, 16, true); off += 4;
    dv.setUint16(off, 1, true); off += 2; dv.setUint16(off, ch, true); off += 2; dv.setUint32(off, sr, true); off += 4; dv.setUint32(off, sr * ch * 2, true); off += 4; dv.setUint16(off, ch * 2, true); off += 2; dv.setUint16(off, 16, true); off += 2; str('data'); dv.setUint32(off, len * ch * 2, true); off += 4;
    var chans = []; for (var c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
    for (var i = 0; i < len; i++) for (var c2 = 0; c2 < ch; c2++) { var s = clamp(chans[c2][i], -1, 1); dv.setInt16(off, s < 0 ? s * 32768 : s * 32767, true); off += 2; }
    return new Blob([out], { type: 'audio/wav' });
  }
  function vlq(n) { var a = [n & 0x7f]; while ((n >>= 7)) a.unshift((n & 0x7f) | 0x80); return a; }
  function midiEncode(bpm, tracks) {
    // tracks: [{channel, program, notes:[{t, dur, n, v}]}]  t/dur 单位：拍
    var tp = 480, ev = [];
    // tempo track
    var us = Math.round(60000000 / bpm), tb = [0, 0xff, 0x51, 0x03, (us >> 16) & 255, (us >> 8) & 255, us & 255];
    var tempo = [{ tk: 0, d: tb }, { tk: 0, d: [0xff, 0x2f, 0x00] }];
    function trkBytes(evs) {
      evs.sort(function (a, b) { return a.tk - b.tk || (a.p - b.p); });
      var out = [], last = 0;
      evs.forEach(function (e) { out = out.concat(vlq(Math.max(0, Math.round(e.tk) - last)), e.d); last = Math.round(e.tk); });
      out = out.concat([0, 0xff, 0x2f, 0x00]); return out;
    }
    function chunk(arr) { var h = [0x4d, 0x54, 0x72, 0x6b, (arr.length >> 24) & 255, (arr.length >> 16) & 255, (arr.length >> 8) & 255, arr.length & 255]; return h.concat(arr); }
    var all = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length + 1, (tp >> 8) & 255, tp & 255];
    all = all.concat(chunk(trkBytes(tempo)));
    tracks.forEach(function (tr) {
      var c = tr.channel == null ? 0 : tr.channel, es = [];
      if (tr.program != null) es.push({ tk: 0, p: 0, d: [0xc0 | c, tr.program & 127] });
      (tr.notes || []).forEach(function (n) {
        es.push({ tk: n.t * tp, p: 2, d: [0x90 | c, n.n & 127, clamp(n.v == null ? 92 : n.v, 1, 127)] });
        es.push({ tk: (n.t + n.dur) * tp, p: 1, d: [0x80 | c, n.n & 127, 0] });
      });
      all = all.concat(chunk(trkBytes(es)));
    });
    return new Uint8Array(all);
  }
  var CRC_T = null;
  function crc32(u8) {
    if (!CRC_T) { CRC_T = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); CRC_T[n] = c >>> 0; } }
    var crc = 0xffffffff; for (var i = 0; i < u8.length; i++) crc = CRC_T[(crc ^ u8[i]) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0;
  }
  function zipStore(files) {
    // files: [{name, u8}] — store 模式（无压缩）足够放 WAV / MIDI / JSON
    var parts = [], central = [], offset = 0, enc = new TextEncoder();
    function u16(v) { return [v & 255, (v >> 8) & 255]; } function u32(v) { return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = f.u8, crc = crc32(data);
      var lh = [].concat([0x50, 0x4b, 3, 4], u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(lh), name, data);
      central.push({ name: name, crc: crc, size: data.length, offset: offset });
      offset += lh.length + name.length + data.length;
    });
    var cdStart = offset, cdParts = [];
    central.forEach(function (c) {
      var h = [].concat([0x50, 0x4b, 1, 2], u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(c.crc), u32(c.size), u32(c.size), u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset));
      cdParts.push(new Uint8Array(h), c.name); offset += h.length + c.name.length;
    });
    var end = new Uint8Array([].concat([0x50, 0x4b, 5, 6], u16(0), u16(0), u16(central.length), u16(central.length), u32(offset - cdStart), u32(cdStart), u16(0)));
    return new Blob(parts.concat(cdParts, [end]), { type: 'application/zip' });
  }
  function textU8(s) { return new TextEncoder().encode(s); }

  /* ================= synthetic demo audio ================= */
  var NOTE_FREQ = {}; (function () { var names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; for (var m = 24; m <= 96; m++) NOTE_FREQ[m] = 440 * Math.pow(2, (m - 69) / 12); })();
  function renderDemoTrack(c, bpm, variant) {
    var beats = 16, dur = beats * 60 / bpm + 0.3, sr = c.sampleRate, len = Math.floor(dur * sr), buf = c.createBuffer(2, len, sr), L = buf.getChannelData(0), R = buf.getChannelData(1);
    var rootsA = [45, 45, 41, 43], rootsB = [47, 47, 43, 45], roots = variant ? rootsB : rootsA;
    var spb = 60 / bpm;
    for (var i = 0; i < len; i++) {
      var t = i / sr, beat = t / spb, bi = Math.floor(beat), bp = beat - bi, bar = Math.floor(bi / 4) % 4;
      var root = roots[bar], rf = NOTE_FREQ[root];
      // kick
      var k = 0; if (bp < 0.24) { var kt = bp * spb; k = Math.sin(2 * Math.PI * (48 * kt + 55 * (1 - Math.exp(-kt * 22)) / 22)) * Math.exp(-kt * 15) * 0.65; }
      // bass
      var bf = Math.sin(2 * Math.PI * rf * t) + 0.35 * Math.sin(4 * Math.PI * rf * t); var bass = bf * (0.4 + 0.25 * Math.sin(2 * Math.PI * bp * 2)) * 0.32;
      // chord pad (minor triad from root)
      var pad = 0; [0, 3, 7, 10].forEach(function (iv, idx) { pad += Math.sin(2 * Math.PI * NOTE_FREQ[root + 12 + iv] * t + idx) * 0.12; });
      pad *= 0.55 + 0.2 * Math.sin(2 * Math.PI * t * 0.25 + variant);
      // arp lead
      var step = Math.floor(t / (spb / 2)) % 8, arpN = root + 24 + [0, 7, 12, 10, 7, 12, 15, 7][step];
      var ap = (t % (spb / 2)) / (spb / 2), arp = Math.sin(2 * Math.PI * NOTE_FREQ[arpN] * t) * Math.exp(-ap * 4) * 0.11;
      // hats / snare noise
      var nz = Math.random() * 2 - 1; var hp = bp % 0.5 < 0.08 ? nz * Math.exp(-(bp % 0.5) * 60) * 0.13 : 0;
      var sn = (bi % 4 === 1 || bi % 4 === 3) && bp < 0.16 ? nz * Math.exp(-bp * 22) * 0.2 : 0;
      var v = (k + bass + pad + arp + hp + sn) * 0.8; var wide = Math.sin(2 * Math.PI * NOTE_FREQ[root + 19] * t) * 0.06;
      L[i] = clamp(v + wide, -1, 1); R[i] = clamp(v - wide, -1, 1);
    }
    return buf;
  }
  function demoWavBlob(bpm, variant) { return wavEncode(renderDemoTrack(ac(), bpm, variant)); }

  /* ================= OVERLAY DOM ================= */
  var html = ''
    + '<div class="lab-shell">'
    + '<header class="lab-top"><div class="lab-brand"><i></i>Fluid Lab<small>V18 · 5 × 36</small></div>'
    + '<nav class="lab-tabs" id="labTabs">'
    + '<button class="lab-tab on" data-lab="sing">01 跟唱</button><button class="lab-tab" data-lab="mix">02 串烧</button><button class="lab-tab" data-lab="space">03 专注</button><button class="lab-tab" data-lab="remix">04 改编</button><button class="lab-tab" data-lab="jam">05 编曲</button>'
    + '</nav><button class="lab-close" id="labClose" aria-label="关闭">✕</button></header>'
    + '<main class="lab-main">'

    /* ---------- SING ---------- */
    + '<section class="lab-panel on" id="lab-sing"><div class="lab-wrap">'
    + '<div class="lab-head"><div><div class="lab-kicker">01 / FLUID SING</div><h2>跟唱练习室<small>7 项小功能</small></h2><p>逐句点亮歌词、实时音高曲线、五维评分、单句循环、升降 Key、麦克风延迟校准、录音回放与跟唱卡 PNG。麦克风只在本机处理，不上传。</p></div>'
    + '<div class="lab-badges"><span class="lab-badge">逐句循环</span><span class="lab-badge">实时音高</span><span class="lab-badge">五维评分</span><span class="lab-badge">跟唱卡 PNG</span></div></div>'
    + '<div class="sg-layout"><div class="sg-card lab-card sg-stage">'
    + '<div class="sg-song"><div class="sg-art"></div><div><b id="sgSongName">晚风告白（示范曲）</b><small id="sgSongSub">林屿 · 96 BPM · 点击歌词可单句循环</small></div><div class="sp"></div><div class="sg-live"><i></i><span id="sgLive">准备就绪</span></div></div>'
    + '<div class="sg-lyr"><div class="sg-prev" id="sgPrev"></div><div class="sg-now" id="sgNow" title="点击当前句：单句循环"><span class="sg-linefill" style="--p:0%">准备好了吗</span></div><div class="sg-next" id="sgNext"></div></div>'
    + '<div class="sg-pitch"><canvas id="sgCanvas" width="640" height="300"></canvas></div>'
    + '<div class="sg-metrics">'
    + '<div class="sg-m"><small>音准</small><b id="sgM1">0<em>%</em></b></div><div class="sg-m"><small>节奏</small><b id="sgM2">0<em>%</em></b></div><div class="sg-m"><small>气息</small><b id="sgM3">0<em>%</em></b></div><div class="sg-m"><small>稳定</small><b id="sgM4">0<em>%</em></b></div><div class="sg-m"><small>表现力</small><b id="sgM5">0<em>%</em></b></div></div>'
    + '<div class="sg-ctl"><button class="sg-side" id="sgReplayLine"><i>↺</i><span>重听本句</span></button><button class="sg-micbig" id="sgMic" aria-label="开始跟唱"></button><button class="sg-side" id="sgDemo"><i>♫</i><span>试听示范</span></button></div>'
    + '<input type="file" id="sgFile" accept="audio/*" class="lab-file">'
    + '<div class="sg-options">'
    + '<div class="sg-opt"><div class="lab-row"><span>升降 Key</span><select class="lab-select" id="sgKey"><option value="-6">-6</option><option value="-4">-4</option><option value="-2">-2</option><option value="0" selected>原调 0</option><option value="2">+2</option><option value="4">+4</option><option value="6">+6</option></select></div><button class="lab-btn small ghost" id="sgLoad">载入本地伴奏</button></div>'
    + '<div class="sg-opt"><div class="lab-row"><span>延迟校准</span><span id="sgCalVal" style="font-family:monospace">0 ms</span></div><input class="lab-slider" id="sgCal" type="range" min="-300" max="300" step="10" value="0"><div class="lab-row"><span>监听</span><select class="lab-select" id="sgMode"><option value="backing">伴奏</option><option value="both">原唱+伴奏（示范）</option></select></div></div>'
    + '</div>'
    + '<div class="sg-result" id="sgResult"><div class="rh"><div class="ring"><b id="sgRing">0</b></div><div class="rt"><b id="sgGrade">等待跟唱</b><small id="sgSummary">按下方麦克风开始，或点击「试听示范」先熟悉旋律。</small></div><button class="lab-btn small" id="sgCardBtn">下载跟唱卡 PNG</button></div><audio class="sg-recaudio" id="sgRecAudio" controls></audio></div>'
    + '<div class="lab-msg" id="sgMsg">提示：示范曲有 4 句目标旋律；点当前歌词可开关「单句循环」。本地伴奏会随 Key 变速变调。</div>'
    + '</div>'
    + '<div class="sg-right">'
    + '<div class="lab-card"><div class="lab-label"><span>练习提示 · 小功能对应</span><em>7 项</em></div><div class="lab-msg" style="line-height:1.85"><b>01</b> 逐字歌词卡拉 OK 高亮：当前句随进度从左到右点亮。<br><b>02</b> 实时音高曲线：粉线是你的声音，金带是目标音高。<br><b>03</b> 五维评分：音准 / 节奏 / 气息 / 稳定 / 表现力。<br><b>04</b> 单句循环：点当前歌词或「重听本句」。<br><b>05</b> 升降 Key：±6 半音，示范伴奏同步变调。<br><b>06</b> 延迟校准：-300 ~ +300 ms。<br><b>07</b> 录音回放 + 跟唱卡导出：最高分保存在本机。</div><div class="lab-msg" id="sgBest"></div></div>'
    + '<div class="lab-card" style="margin-top:12px"><div class="lab-label"><span>示范曲目标旋律</span><em>4 句 · 每句 4 秒</em></div><div class="lab-msg" style="line-height:1.8">1. 路灯把影子拉得很长<br>2. 我把晚风唱给你听（副歌高光句）<br>3. 让潮汐替我说晚安<br>4. 等下一次日出再见面</div></div>'
    + '</div></div></div></section>'

    /* ---------- MIX ---------- */
    + '<section class="lab-panel" id="lab-mix"><div class="lab-wrap">'
    + '<div class="lab-head"><div><div class="lab-kicker">02 / FLUID MIX</div><h2>无缝串烧台<small>7 项小功能</small></h2><p>双 Deck 同步、BPM / 调性匹配度、4 种过渡、AUTO 8/16 拍自动衔接、三段 EQ + 音量推子 + Cue 监听、队列智能排序、整段 Mix 录制与曲目表导出。</p></div>'
    + '<div class="lab-badges"><span class="lab-badge">交叉推子</span><span class="lab-badge">AUTO 8/16 拍</span><span class="lab-badge">WebM 录制</span></div></div>'
    + '<div class="mx-layout">'
    + '<div class="mx-deck a"><div class="mx-dhead"><div class="mx-vinyl a"><i></i></div><div class="mx-dinfo"><small>DECK A · 主歌台</small><b id="mxNameA">霓虹失重（演示）</b><em id="mxTimeA">00:00 / 00:00</em></div><div class="mx-bpmbox"><span id="mxBpmLabelA">128</span><small>BPM</small></div></div>'
    + '<div class="mx-wave" id="mxWaveA"></div><audio id="mxAudioA" loop crossorigin="anonymous"></audio>'
    + '<div class="lab-row"><button class="lab-btn small primary" id="mxPlayA">▶ 播放 A</button><button class="lab-btn small" id="mxCueA">Cue 监听</button><button class="lab-btn small ghost" id="mxDemoA">演示曲 A</button><button class="lab-btn small ghost" id="mxFileBtnA">本地音频</button><input type="file" id="mxFileA" accept="audio/*" class="lab-file"></div>'
    + '<div class="lab-row"><span class="lab-status">BPM</span><input class="lab-input" id="mxBpmA" type="number" min="50" max="200" value="128" style="width:68px"><select class="lab-select" id="mxKeyA"></select><span class="lab-status">音量</span><input class="lab-slider" id="mxVolA" type="range" min="0" max="1" step="0.01" value="0.9" style="flex:1"></div>'
    + '<div class="mx-eq"><label>LOW<input class="lab-slider" id="mxLowA" type="range" min="-12" max="12" value="0"></label><label>MID<input class="lab-slider" id="mxMidA" type="range" min="-12" max="12" value="0"></label><label>HIGH<input class="lab-slider" id="mxHighA" type="range" min="-12" max="12" value="0"></label></div></div>'
    + '<div class="mx-deck b"><div class="mx-dhead"><div class="mx-vinyl b"><i></i></div><div class="mx-dinfo"><small>DECK B · 待进场</small><b id="mxNameB">潮汐之后（演示）</b><em id="mxTimeB">00:00 / 00:00</em></div><div class="mx-bpmbox"><span id="mxBpmLabelB">130</span><small>BPM</small></div></div>'
    + '<div class="mx-wave" id="mxWaveB"></div><audio id="mxAudioB" loop crossorigin="anonymous"></audio>'
    + '<div class="lab-row"><button class="lab-btn small primary" id="mxPlayB">▶ 播放 B</button><button class="lab-btn small" id="mxCueB">Cue 监听</button><button class="lab-btn small ghost" id="mxDemoB">演示曲 B</button><button class="lab-btn small ghost" id="mxFileBtnB">本地音频</button><input type="file" id="mxFileB" accept="audio/*" class="lab-file"></div>'
    + '<div class="lab-row"><span class="lab-status">BPM</span><input class="lab-input" id="mxBpmB" type="number" min="50" max="200" value="130" style="width:68px"><select class="lab-select" id="mxKeyB"></select><span class="lab-status">音量</span><input class="lab-slider" id="mxVolB" type="range" min="0" max="1" step="0.01" value="0.9" style="flex:1"></div>'
    + '<div class="mx-eq"><label>LOW<input class="lab-slider" id="mxLowB" type="range" min="-12" max="12" value="0"></label><label>MID<input class="lab-slider" id="mxMidB" type="range" min="-12" max="12" value="0"></label><label>HIGH<input class="lab-slider" id="mxHighB" type="range" min="-12" max="12" value="0"></label></div></div>'
    + '</div>'
    + '<div class="mx-center"><div class="mx-xfhead"><span>A · 主歌台</span><b id="mxXfLabel">CROSSFADER 0% → 100% B</b><span>潮汐之后 · B</span></div><input class="mx-xf" id="mxXf" type="range" min="0" max="1" step="0.01" value="0"><div class="mx-styles" id="mxStyles"><button class="mx-style on" data-style="smooth">平滑淡入</button><button class="mx-style" data-style="lowcut">低切融合</button><button class="mx-style" data-style="echo">回响甩尾</button><button class="mx-style" data-style="hard">硬切</button></div>'
    + '<div class="mx-center2"><div class="mx-auto"><div class="mx-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><div><div class="lab-status" style="font-weight:800;opacity:.7">AUTO MIX 自动衔接</div><div class="num" id="mxCount">--</div></div><div class="lab-row"><select class="lab-select" id="mxBeats"><option value="8">8 拍</option><option value="16" selected>16 拍</option></select><button class="lab-btn small" id="mxAutoBtn">开启 AUTO</button></div></div><div class="mx-beats" id="mxBeatsBar"></div><div class="mx-tip"><b>匹配度：</b><span id="mxMatch">—</span></div></div>'
    + '<div><div class="lab-label"><span>整段 Mix 录制</span><em id="mxRecTime">00:00</em></div><div class="lab-row"><button class="lab-btn primary" id="mxRecBtn">● 开始录制整段</button></div><div class="lab-row" style="margin-top:7px"><button class="lab-btn small" id="mxExportList">导出曲目表 TXT</button><button class="lab-btn small" id="mxSync">同步 B 到 A</button><button class="lab-btn small ghost" id="mxAddQ">当前双曲加入队列</button></div><div class="lab-msg" id="mxMsg">可载入本地 MP3/WAV；演示曲内置 128 / 130 BPM 合成循环，点「开启 AUTO」即可听自动衔接。</div></div></div></div>'
    + '<div class="lab-card" style="margin-top:12px"><div class="lab-label"><span>串烧队列 · 可拖拽排序 / 智能排序</span><div class="lab-row"><button class="lab-btn small" id="mxSortBtn">智能排序</button></div></div><div class="mx-queue" id="mxQueue"></div></div>'
    + '</div></section>'

    /* ---------- SPACE ---------- */
    + '<section class="lab-panel" id="lab-space"><div class="lab-wrap">'
    + '<div class="lab-head"><div><div class="lab-kicker">03 / FLUID SPACE</div><h2>专注声场<small>7 项小功能</small></h2><p>25 / 50 / 90 分钟专注环、5 层环境声实时混音、4 套场景预设、睡眠定时渐出、歌单接力、今日任务清单、本周专注统计。</p></div>'
    + '<div class="lab-badges"><span class="lab-badge">5 层环境声</span><span class="lab-badge">场景预设</span><span class="lab-badge">本周统计</span></div></div>'
    + '<div class="sp-layout">'
    + '<div class="lab-card"><div class="lab-label"><span>TODAY · 今日任务</span><em id="spTaskCount">0 / 0</em></div><div id="spTasks"></div><div class="lab-row" style="margin-top:7px"><input class="lab-input" id="spTaskInput" placeholder="添加今日任务，如：整理物理错题" maxlength="40" style="flex:1"><button class="lab-btn small primary" id="spTaskAdd">添加</button></div><div class="lab-msg">每完成一轮 25 分钟记 1 轮；任务只保存在本机。</div><div class="lab-label" style="margin-top:14px"><span>场景预设</span><em>可保存 / 分享</em></div><div class="sp-presets" id="spPresets"></div><div class="lab-row" style="margin-top:7px"><button class="lab-btn small" id="spSavePreset">保存当前</button><button class="lab-btn small" id="spSharePreset">复制分享</button></div></div>'
    + '<div class="lab-card" style="text-align:center"><div class="sp-mode"><i></i><span id="spMode">深度工作 · 第 1 轮</span></div><div class="sp-orbz"><div class="sp-ring a"></div><div class="sp-ring b"></div><div class="sp-orb" id="spOrb"><div class="tm" id="spTime">25:00</div><div class="sb">FOCUS · 专注</div><div class="mn" id="spNow">雨夜书房</div></div></div>'
    + '<div class="sp-quick"><div class="sp-qc"><small>今日专注</small><b id="spToday">0 轮 · 0 分钟</b></div><div class="sp-qc"><small>正在接力</small><b id="spRelayNow">Fluid Cloud 当前歌单</b></div></div>'
    + '<div class="lab-row" style="justify-content:center;margin-top:12px"><button class="lab-btn primary" id="spMainBtn">开始专注</button><button class="lab-btn" id="spReset">重置</button><select class="lab-select" id="spQuick"><option value="25">25 分钟</option><option value="50">50 分钟</option><option value="90">90 分钟</option><option value="custom">自定义</option></select><input class="lab-input" id="spCustom" type="number" min="1" max="180" placeholder="分钟" style="width:72px;display:none"></div>'
    + '<div class="lab-row" style="justify-content:center;margin-top:8px"><label class="lab-status" style="display:flex;align-items:center;gap:5px"><input type="checkbox" id="spAutoRelay" style="accent-color:#5ff3d0">专注结束接力播放 Fluid Cloud</label><select class="lab-select" id="spSleep"><option value="0">睡眠定时：关</option><option value="15">15 分钟后</option><option value="30">30 分钟后</option><option value="60">60 分钟后</option></select></div><div class="lab-msg" id="spMsg">点「开始专注」同时启动环境声；结束后自动播放接力歌单并记录本轮。</div></div>'
    + '<div class="lab-card"><div class="lab-label"><span>AMBIENT MIXER · 环境声混音</span><em id="spActiveCount">0 层</em></div><div id="spLayers"></div>'
    + '<div class="lab-label" style="margin-top:12px"><span>RELAY · 歌单接力</span><em>Fluid Cloud 播放器</em></div><div class="lab-row"><button class="lab-btn small" id="spRelayStart">立即接力播放</button><button class="lab-btn small ghost" id="spRelayNext">下一首</button></div>'
    + '<div class="lab-label" style="margin-top:14px"><span>THIS WEEK · 本周专注</span><em id="spStreak">连续 0 天</em></div><div class="sp-stats"><div><b id="spWeekTotal">0m</b><small>本周总时长</small></div><div><b id="spDays">0</b><small>专注天数</small></div><div><b id="spMax">0m</b><small>最长一轮</small></div></div><div class="sp-bars" id="spBars"></div><div class="sp-bars-l"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div></div>'
    + '</div></div></section>'

    /* ---------- REMIX ---------- */
    + '<section class="lab-panel" id="lab-remix"><div class="lab-wrap">'
    + '<div class="lab-head"><div><div class="lab-kicker">04 / FLUID REMIX × FL STUDIO BRIDGE</div><h2>AI 改编曲工作台<small>8 项小功能</small></h2><p>本地音频导入与授权确认、四轨拆分（本地 DSP 近似）、BPM / 调性 / 段落识别、6 种风格、参数调节、A/B 方案与单段重生成、FL Studio 工程包导出、历史版本与插件桥入口。</p></div>'
    + '<div class="lab-badges"><span class="lab-badge">不解析受保护流</span><span class="lab-badge">Stems + MIDI + JSON</span><span class="lab-badge">不生成 .flp</span></div></div>'
    + '<div class="rm-layout">'
    + '<div class="rm-left lab-card"><div class="lab-label"><span>SOURCE · 已导入歌曲</span><em id="rmLicense">本地 / 已授权</em></div>'
    + '<div class="rm-src"><div class="art">♪</div><div style="flex:1;min-width:0"><b id="rmName">还没有导入音频</b><small id="rmSub">选择本地 WAV / MP3，或先用演示音频</small></div></div>'
    + '<div class="lab-row" style="margin-top:9px"><button class="lab-btn small primary" id="rmPick">导入本地音频</button><input type="file" id="rmFile" accept="audio/*" class="lab-file"><button class="lab-btn small ghost" id="rmDemo">用演示音频</button></div>'
    + '<div class="rm-meta"><div class="rm-mc"><small>BPM</small><b id="rmMetaBpm">—</b></div><div class="rm-mc"><small>KEY</small><b id="rmMetaKey">—</b></div><div class="rm-mc"><small>拍号</small><b>4/4</b></div><div class="rm-mc"><small>时长</small><b id="rmMetaDur">—</b></div></div>'
    + '<div class="lab-label" style="margin-top:12px"><span>STEMS · 快速拆轨</span><em id="rmStemState">待处理</em></div>'
    + '<div class="rm-stem"><span class="ic" style="background:rgba(255,122,47,.22);color:#ffb27a">人</span><b>人声</b><div class="bar"><i id="rmBarV" style="width:0;background:#ff9a5a"></i></div><em id="rmStV">—</em></div>'
    + '<div class="rm-stem"><span class="ic" style="background:rgba(255,77,109,.22);color:#ff7a93">鼓</span><b>鼓组</b><div class="bar"><i id="rmBarD" style="width:0;background:#ff6b86"></i></div><em id="rmStD">—</em></div>'
    + '<div class="rm-stem"><span class="ic" style="background:rgba(95,130,255,.22);color:#93adff">低</span><b>贝斯</b><div class="bar"><i id="rmBarB" style="width:0;background:#7c98ff"></i></div><em id="rmStB">—</em></div>'
    + '<div class="rm-stem"><span class="ic" style="background:rgba(186,255,90,.18);color:#c9ff7a">他</span><b>其他</b><div class="bar"><i id="rmBarO" style="width:0;background:#b9ff5a"></i></div><em id="rmStO">—</em></div>'
    + '<div class="lab-msg">拆轨采用本地滤波 / 中置提取（近似），不依赖云端；重要作品建议在专业分轨工具复核。</div>'
    + '<div class="lab-label" style="margin-top:12px"><span>段落识别</span><em id="rmSecState">—</em></div><div class="rm-msg" id="rmSections" style="font-size:10px;line-height:1.7">导入后自动识别前奏 / 主歌 / 副歌 / 桥段 / 尾奏。</div></div>'
    + '<div class="rm-center">'
    + '<div class="lab-card"><div class="lab-label"><span>AI 改编风格</span><em>6 种</em></div><div class="rm-styles" id="rmStyles"><button class="rm-style on" data-style="lofi">Lo-Fi</button><button class="rm-style" data-style="tropical">Tropical</button><button class="rm-style" data-style="club">夜店</button><button class="rm-style" data-style="piano">钢琴</button><button class="rm-style" data-style="guofeng">国风</button><button class="rm-style" data-style="custom">自定义</button></div>'
    + '<div class="rm-params"><div class="rm-prow"><label>改编强度</label><input class="lab-slider" id="rmStrength" type="range" min="0" max="100" value="68"><em id="rmStrengthV">68%</em></div><div class="rm-prow"><label>目标 BPM</label><input class="lab-slider" id="rmBpm" type="range" min="60" max="180" value="88"><em id="rmBpmV">88</em></div><div class="rm-prow"><label>移调</label><input class="lab-slider" id="rmTrans" type="range" min="-6" max="6" value="-2"><em id="rmTransV">-2 st</em></div><div class="rm-prow"><label>人声保留</label><input class="lab-slider" id="rmVocal" type="range" min="0" max="120" value="90"><em id="rmVocalV">90%</em></div></div>'
    + '<div class="rm-checks"><label class="rm-check"><input type="checkbox" id="rmKeep" checked>保留原唱</label><label class="rm-check"><input type="checkbox" id="rmFill" checked>鼓组加花</label><label class="rm-check"><input type="checkbox" id="rmSide">侧链</label></div>'
    + '<div class="lab-row" style="margin-top:10px"><button class="rm-gen" id="rmGen">✦ 生成改编曲 · A/B 两个版本</button><button class="lab-btn small" id="rmRegen">↻ 重生成副歌</button></div>'
    + '<div class="rm-vars" id="rmVars"><button class="rm-var on" data-v="0"><em>当前</em><small>方案 A</small><b id="rmVarName0">等待生成</b><div class="wave" id="rmVarWave0"></div></button><button class="rm-var" data-v="1"><small>方案 B</small><b id="rmVarName1">等待生成</b><div class="wave" id="rmVarWave1"></div></button></div>'
    + '<div class="lab-row" style="margin-top:9px"><button class="lab-btn small" id="rmPlay">▶ 试听当前方案</button><button class="lab-btn small" id="rmStop">■ 停止</button><button class="lab-btn small ghost" id="rmPlayOrig">▶ 试听原曲</button></div><div class="rm-msg" id="rmMsg">选择风格后点「生成改编曲」。生成、试听、导出全部在本机完成。</div>'
    + '<div style="height:6px;border-radius:6px;background:rgba(255,255,255,.1);overflow:hidden;margin-top:8px"><i id="rmProg" style="display:block;height:100%;width:0;background:linear-gradient(90deg,#ff9a5a,#ff5d78);transition:width .25s"></i></div></div>'
    + '<div class="rm-bar" style="margin-top:10px"><div class="fic">FL</div><div class="bi"><small>FL STUDIO 工程包 · STEMS + MIDI + SESSION</small><b id="rmPkgSub">Stems WAV 48k · MIDI 3 轨 · session.json</b></div><button class="lab-btn small primary" id="rmExport" disabled>下载 .zip</button></div>'
    + '<div class="rm-msg" id="rmExportMsg">导出的是 FL Studio 可直接导入的素材包（不生成 .flp）；解压后把 Stems WAV 拖进 Playlist、MIDI 拖进通道机架。</div>'
    + '<div class="rm-vst"><b>FL STUDIO 插件桥 · VST3 / CLAP（规划中）</b>Image-Line 未公开 .flp 写入 API、网页无法启动本地软件，因此首版走标准素材包；插件桥开放后可在 FL 内实时回传参数。<button class="lab-btn small" id="rmVstWant" style="margin-left:6px">登记插件桥意向</button></div></div>'
    + '<div class="rm-right lab-card"><div class="lab-label"><span>历史版本</span><em id="rmHistCount">0</em></div><div class="rm-history" id="rmHistory"></div><div class="lab-msg">只保存参数与配置到本机，不保存完整音频。</div>'
    + '<div class="lab-label" style="margin-top:12px"><span>工程包内容</span><em>ZIP</em></div><div class="lab-msg" style="line-height:1.8">• <b>Stems/</b> vocal / drums / bass / other WAV 16-bit<br>• <b>Remix.wav</b> 当前 A/B 改编版<br>• <b>MIDI/</b> chords.mid · bass.mid · drums.mid<br>• <b>session.json</b> BPM、调性、段落、风格<br>• 说明：BPM 变更时人声随播放速率变化。</div>'
    + '<div class="lab-label" style="margin-top:12px"><span>处理说明</span></div><div class="lab-msg" style="line-height:1.7">长音频全量处理会占用内存；首次处理建议先用 1–3 分钟歌曲试听。所有处理在浏览器本地完成。</div></div>'
    + '</div></div></section>'

    /* ---------- JAM ---------- */
    + '<section class="lab-panel" id="lab-jam"><div class="lab-wrap">'
    + '<div class="lab-head"><div><div class="lab-kicker">05 / FLUID JAM</div><h2>即兴编曲舱<small>7 项小功能</small></h2><p>4×2 打击垫、16 步鼓机音序器、AI 和弦进行、多层 Loop 叠录、BPM / 摇摆 / 节拍器、低延迟采样、导出 Loop WAV / MIDI / Stems。</p></div>'
    + '<div class="lab-badges"><span class="lab-badge">WebAudio 采样</span><span class="lab-badge">多指触发</span><span class="lab-badge">导出 ZIP</span></div></div>'
    + '<div class="jam-layout">'
    + '<div class="jam-left lab-card"><div class="lab-label"><span>LAYERS · 已叠录</span><em>4 层</em></div><div class="jam-layers" id="jamLayers"></div><div class="lab-msg">点按打击垫立即发声；步进机点亮格子即可循环。每个 Loop 自动量化到 1/16。</div><div class="lab-label" style="margin-top:12px"><span>LOOP 库风格</span><em>点选改 BPM</em></div><div class="jam-chips" id="jamStyles"><button class="jam-chip on" data-style="lofi">Lo-Fi 96</button><button class="jam-chip" data-style="city">City Pop 95</button><button class="jam-chip" data-style="house">House 122</button><button class="jam-chip" data-style="trap">Trap 140</button><button class="jam-chip" data-style="guofeng">国风五声 84</button><button class="jam-chip" data-style="ambient">潮汐环境 72</button></div></div>'
    + '<div class="jam-center lab-card" style="background:rgba(255,255,255,.045)"><div class="lab-label" style="margin-top:0"><span>AI 和弦进行</span><span class="jam-bpm" id="jamBpmTag">96 BPM · A minor</span></div><div class="jam-chords" id="jamChords"></div>'
    + '<div class="lab-label"><span>PAD DECK · 4×2 打击垫</span><em>键盘 1–8 也可触发</em></div><div class="jam-pads" id="jamPads">'
    + '<button class="jam-pad" data-pad="kick"><em>●</em>KICK</button><button class="jam-pad" data-pad="snare"><em>✦</em>SNARE</button><button class="jam-pad" data-pad="clap"><em>◇</em>CLAP</button><button class="jam-pad" data-pad="hat"><em>·</em>HAT</button><button class="jam-pad" data-pad="keys"><em>♫</em>KEYS</button><button class="jam-pad" data-pad="bass"><em>〰</em>BASS</button><button class="jam-pad" data-pad="fx"><em>△</em>FX</button><button class="jam-pad" data-pad="vox"><em>○</em>VOX</button></div>'
    + '<div class="jam-seq" id="jamSeq"></div>'
    + '<div class="jam-transport"><button class="lab-btn primary" id="jamPlay" style="width:42px;height:42px;border-radius:50%;padding:0">▶</button><button class="lab-btn" id="jamRec" style="color:#ff7ea8">● 录 Loop</button><button class="lab-btn" id="jamSave">保存 Loop / 导出</button><span class="lab-status" id="jamPos">第 1 小节 · 第 1 拍</span><div style="flex:1"></div><div class="lab-row"><span class="lab-status">BPM</span><input class="lab-input" id="jamBpm" type="number" min="50" max="200" value="96" style="width:66px"><span class="lab-status">摇摆</span><input class="lab-slider" id="jamSwing" type="range" min="0" max="100" value="58" style="width:70px"><label class="lab-status" style="display:flex;align-items:center;gap:4px"><input type="checkbox" id="jamMetro" style="accent-color:#b9ff5a">节拍器</label></div></div></div>'
    + '<div class="jam-right lab-card"><div class="lab-label"><span>RECENT TAKES · 试听</span><em id="jamTakeCount">0 条</em></div><div class="jam-takes" id="jamTakes"><div class="lab-msg">点「录 Loop」开始边播边录，停止后出现在这里。</div></div>'
    + '<div class="lab-label" style="margin-top:12px"><span>EXPORT · 导出</span><em>WAV / MIDI / ZIP</em></div><div class="lab-row"><button class="lab-btn small primary" id="jamExportWav">Loop WAV</button><button class="lab-btn small" id="jamExportZip">ZIP（WAV+MIDI+Stems）</button></div><div class="lab-msg" id="jamMsg">Loop 为 4 小节 16 步循环；ZIP 内含 Loop.wav、Drums.wav、Harmony.wav、Jam.mid、jam.json，可拖入 Fluid Studio 或 FL Studio 工程包流程。</div>'
    + '<div class="lab-label" style="margin-top:12px"><span>当前 Loop 配置</span></div><div class="lab-msg" id="jamCfg">Lo-Fi · Am7–Fmaj7–C–G · 96 BPM</div></div>'
    + '</div></div></section>'

    + '</main></div>';
  var entryCard = null;
  function injectHome() {
    if (document.getElementById('labCard')) return true;
    var anchor = document.getElementById('beatCard') || document.getElementById('studioCard') || document.getElementById('offlineCard') || document.getElementById('timeCard') || document.getElementById('tideCard');
    if (!anchor || !anchor.parentNode) return false;
    var b = document.createElement('button');
    b.id = 'labCard'; b.type = 'button'; b.className = 'lab-home'; b.setAttribute('aria-label', '打开 Fluid Lab 五大功能');
    b.innerHTML = '<div class="lh-fx"><i></i><i></i></div><div class="lh-top"><span>FLUID LAB · 5 大功能 36 项升级</span><span class="lh-pill">V18</span></div><div class="lh-mid"><div><b>跟唱、串烧、专注、AI 改编、即兴编曲。</b><small>Fluid Sing · Fluid Mix · Fluid Space · Fluid Remix × FL Studio 桥 · Fluid Jam</small></div><span class="lh-go">进入实验室 →</span></div><div class="lh-foot"><span>跟唱练习室</span><span>无缝串烧台</span><span>专注声场</span><span>AI 改编曲</span><span>即兴编曲舱</span></div>';
    b.addEventListener('click', function () { openLab(); });
    anchor.parentNode.insertBefore(b, anchor.nextSibling);
    return true;
  }

  /* ================= overlay boot ================= */
  var ov = null, open = false, ready = false;
  function ensureOverlay() {
    if (ov) return;
    ov = document.createElement('div'); ov.id = 'labOv'; ov.className = 'lab-ov'; ov.innerHTML = html;
    document.body.appendChild(ov);
    $('#labClose').addEventListener('click', closeLab);
    $('#labTabs').addEventListener('click', function (e) { var b = e.target.closest('.lab-tab'); if (b) showPanel(b.getAttribute('data-lab')); });
    initSing(); initMix(); initSpace(); initRemix(); initJam();
    ready = true;
  }
  var currentPanel = 'sing';
  function showPanel(id) {
    currentPanel = id;
    $$('.lab-tab', ov).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-lab') === id); });
    $$('.lab-panel', ov).forEach(function (p) { p.classList.toggle('on', p.id === 'lab-' + id); });
    try { if (id === 'space') renderSpace(); if (id === 'remix') renderRemixHistory(); } catch (e) {}
    ov.scrollTop = 0;
  }
  function openLab(tab) {
    ensureOverlay(); open = true; ov.classList.add('show'); document.documentElement.style.overflow = 'hidden';
    if (!mx.raf) { try { mx.raf = requestAnimationFrame(mxTick); } catch (e) {} }
    showPanel(tab || currentPanel || 'sing');
    try { if (window.matchMedia('(max-width:760px)').matches && navigator.vibrate) navigator.vibrate(8); } catch (e) {}
  }
  function closeLab() {
    open = false; ov.classList.remove('show'); document.documentElement.style.overflow = '';
    try { singStopAll(); mixStopAll(); spacePauseAudio(); jamStop(); remixStop(); } catch (e) {}
  }
  window.FCLab = { open: openLab, close: closeLab, show: showPanel };

  /* ================================================================
     01 FLUID SING
     ================================================================ */
  var SGL = [
    { text: '路灯把影子拉得很长', start: 0, dur: 4, notes: [[0, 62], [0.5, 64], [1, 65], [1.5, 67], [2, 69], [2.75, 72], [3.35, 69]] },
    { text: '我把晚风唱给你听', start: 4, dur: 4, notes: [[0, 64], [0.5, 67], [1, 69], [1.5, 72], [2.1, 69], [2.7, 67], [3.2, 64]] },
    { text: '让潮汐替我说晚安', start: 8, dur: 4, notes: [[0, 62], [0.5, 65], [1, 67], [1.5, 69], [2.2, 67], [2.8, 65], [3.3, 62]] },
    { text: '等下一次日出再见面', start: 12, dur: 4, notes: [[0, 60], [0.5, 62], [1, 64], [1.5, 67], [2.1, 69], [2.7, 67], [3.3, 60]] }
  ];
  var sg = { running: false, demoOnly: false, rec: false, loop: false, audio: null, name: '晚风告白（示范曲）', srcAudio: null, srcURL: null, key: 0, cal: 0, t0: 0, t: 0, recStart: 0, analyser: null, stream: null, srcNode: null, mr: null, chunks: [], buf: null, target: -1, frames: 0, voiced: 0, pitchSum: 0, pitchN: 0, pitchSq: 0, rhythmGood: 0, lastErr: 0, errSq: 0, errN: 0, rmsSum: 0, rmsSq: 0, hasPitch: false, liveMidi: 0, raf: 0, demoNode: null, demoGain: null, recURL: null, lastResult: null };
  function sgFreq(buf, sr) {
    var n = Math.min(buf.length, 1024), W = 560, rms = 0; for (var i = 0; i < 900; i++) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / 900); if (rms < 0.015) return { f: -1, rms: rms };
    var minLag = Math.floor(sr / 1000), maxLag = Math.min(Math.floor(sr / 70), buf.length - W - 1), best = -1, bestV = 0;
    for (var lag = minLag; lag < maxLag; lag++) { var s = 0; for (var j = 0; j < W; j += 2) s += buf[j] * buf[j + lag]; s /= W; if (s > bestV) { bestV = s; best = lag; } }
    if (best < 0 || bestV < 0.0001) return { f: -1, rms: rms };
    return { f: sr / best, rms: rms };
  }
  function sgTargetMidi(t) {
    var line = null; for (var i = 0; i < SGL.length; i++) if (t >= SGL[i].start && t < SGL[i].start + SGL[i].dur) line = SGL[i];
    if (!line) return { midi: 0, line: -1, progress: 0 };
    var lt = t - line.start, idx = 0; for (var k = 0; k < line.notes.length; k++) if (lt >= line.notes[k][0]) idx = k;
    return { midi: line.notes[idx][1] + sg.key, line: SGL.indexOf(line), progress: lt / line.dur };
  }
  function sgLineIndex(t) { for (var i = 0; i < SGL.length; i++) if (t >= SGL[i].start && t < SGL[i].start + SGL[i].dur) return i; return SGL.length - 1; }
  function sgDraw() {
    var cv = $('#sgCanvas'); if (!cv) return; var ctx = cv.getContext('2d'), W = cv.width, H = cv.height; ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.lineWidth = 1; for (var g = 1; g <= 4; g++) { ctx.beginPath(); ctx.moveTo(0, H * g / 5); ctx.lineTo(W, H * g / 5); ctx.stroke(); }
    var minM = 57 + sg.key, maxM = 74 + sg.key; function y(m) { return H - ((m - minM) / (maxM - minM)) * (H - 24) - 12; }
    // target ribbon: current line ± neighbors
    for (var li = 0; li < SGL.length; li++) {
      var line = SGL[li]; if (Math.abs(li - sgLineIndex(sg.t)) > 1) continue; var alpha = li === sgLineIndex(sg.t) ? 0.85 : 0.25;
      var pts = line.notes.map(function (n) { return { x: ((line.start + n[0]) / 16) * W, y: y(n[1] + sg.key) }; });
      ctx.strokeStyle = 'rgba(255,211,107,' + alpha + ')'; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(function (p, i) { if (i === 0) ctx.moveTo(p.x - 4, p.y); else ctx.lineTo(p.x, p.y); }); ctx.lineTo(((line.start + line.dur) / 16) * W, pts[pts.length - 1].y); ctx.stroke();
      ctx.strokeStyle = li === sgLineIndex(sg.t) ? 'rgba(255,255,255,.78)' : 'rgba(255,255,255,.25)'; ctx.lineWidth = 2.5; ctx.stroke();
    }
    // user pitch trace (rolling samples)
    if (sg.trace && sg.trace.length > 1) {
      var grad = ctx.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, '#ff5a93'); grad.addColorStop(1, '#ffb14d'); ctx.strokeStyle = grad; ctx.lineWidth = 4.5; ctx.beginPath();
      sg.trace.forEach(function (p, i) { if (i === 0) ctx.moveTo(p.x, y(p.m)); else ctx.lineTo(p.x, y(p.m)); }); ctx.stroke();
    }
    var ph = ((sg.t / 16) % 1) * W; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ph, 0); ctx.lineTo(ph, H); ctx.stroke();
    if (sg.hasPitch) { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff5a93'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(ph, y(sg.liveMidi), 7, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('PITCH RIBBON · 金带 = 目标音高 / 粉线 = 你的声音', 12, 22);
  }
  sg.trace = [];
  function sgApplyAudioKey() { if (sg.srcAudio) { try { sg.srcAudio.playbackRate = Math.pow(2, sg.key / 12); sg.srcAudio.preservesPitch = false; } catch (e) {} } }
  function sgUpdateUILine(lineIdx) {
    lineIdx = lineIdx < 0 ? 0 : lineIdx; var line = SGL[lineIdx]; var pr = clamp((sg.t - line.start) / line.dur, 0, 1);
    $('#sgNow').innerHTML = '<span class="sg-linefill" style="--p:' + (pr * 100).toFixed(1) + '%">' + esc(line.text) + '</span>';
    $('#sgPrev').textContent = lineIdx > 0 ? SGL[lineIdx - 1].text : '— 准备 —';
    $('#sgNext').textContent = lineIdx < SGL.length - 1 ? '下一句 · ' + SGL[lineIdx + 1].text : '最后一句 · 收尾';
    $$('.sg-script', ov).forEach(function (x) {});
  }
  function sgSetMetrics(m) {
    ['sgM1', 'sgM2', 'sgM3', 'sgM4', 'sgM5'].forEach(function (id, i) { $('#' + id).innerHTML = Math.round(m[i]) + '<em>%</em>'; });
  }
  function sgCurrentMetrics() {
    var acc = sg.pitchN ? sg.pitchSum / sg.pitchN : 0, rhythm = sg.frames ? (sg.rhythmGood / sg.frames) * 100 : 0, breath = sg.frames ? (sg.voiced / sg.frames) * 92 : 0;
    var variance = sg.pitchN ? Math.max(0, sg.pitchSq / sg.pitchN - Math.pow(sg.pitchSum / sg.pitchN, 2)) : 0; var stab = sg.voiced ? clamp(100 - Math.sqrt(sg.errSq / Math.max(1, sg.errN)) * 2.2, 0, 100) : 0;
    var expr = sg.voiced ? clamp(60 + Math.sqrt(Math.max(0, sg.rmsSq / sg.voiced - Math.pow(sg.rmsSum / sg.voiced, 2))) * 500, 35, 100) : 0;
    return [acc, rhythm, breath, stab, expr];
  }
  function sgTick() {
    if (!sg.running) return; var now = performance.now(); var t = ((now - sg.t0) / 1000 - sg.cal / 1000); if (t < 0) t = 0;
    if (t >= 16) { t = t % 16; sg.t0 = now - (t + sg.cal / 1000) * 1000; }
    if (sg.loop) { var idx = sgLineIndex(sg.t); var line = SGL[idx]; if (t < line.start || t >= line.start + line.dur) { t = line.start; sg.t0 = now - (t + sg.cal / 1000) * 1000; } }
    sg.t = t;
    var tgt = sgTargetMidi(t); sg.target = tgt.midi + (sg.key - sg.key ? 0 : 0); // target already includes key
    sg.frames++;
    var lineIdx = sgLineIndex(t); if (sg.lastLine !== lineIdx) { sg.lastLine = lineIdx; sg.trace = []; }
    if (sg.analyser && !sg.demoOnly) {
      sg.analyser.getFloatTimeDomainData(sg.buf);
      var r = sgFreq(sg.buf, ac().sampleRate);
      sg.rmsSum += r.rms; sg.rmsSq += r.rms * r.rms;
      if (r.f > 40 && r.f < 1400) {
        var midi = 69 + 12 * Math.log2(r.f / 440); sg.liveMidi = midi; sg.hasPitch = true; sg.voiced++;
        var diff = midi - tgt.midi, cents = Math.abs(diff) * 100, sc = clamp(100 - cents / 45, 0, 100); sg.pitchSum += sc; sg.pitchSq += sc * sc; sg.pitchN++;
        sg.errSq += diff * diff; sg.errN++;
        if (Math.abs(diff) < 0.9) sg.rhythmGood++;
        sg.trace.push({ x: (t / 16) * 640, m: midi }); if (sg.trace.length > 90) sg.trace.shift();
      } else { sg.hasPitch = false; if (sg.trace.length && Math.random() < 0.25) sg.trace.shift(); }
      sgSetMetrics(sgCurrentMetrics());
    } else if (sg.demoOnly) {
      // 试听示范：用目标音高生成轨迹，仅用于熟悉旋律
      var tm = tgt.midi + Math.sin(now / 260) * 0.08; sg.liveMidi = tm; sg.hasPitch = true; sg.trace.push({ x: (t / 16) * 640, m: tm }); if (sg.trace.length > 90) sg.trace.shift();
    }
    sgUpdateUILine(lineIdx); sgDraw();
    sg.raf = requestAnimationFrame(sgTick);
  }
  function singPlayDemoBacking() {
    try {
      var c = ac(); if (sg.demoNode) { try { sg.demoNode.stop(); } catch (e) {} sg.demoNode = null; }
      var b = renderDemoTrack(c, 96, 0); var src = c.createBufferSource(); src.buffer = b; src.loop = true; src.playbackRate.value = Math.pow(2, sg.key / 12);
      var g = c.createGain(); g.gain.value = 0.55; src.connect(g); g.connect(c.destination); src.start(); sg.demoNode = src; sg.demoGain = g;
    } catch (e) {}
  }
  function sgStartPlayback(demoOnly) {
    try { if (sg.srcAudio && sg.srcURL) { sg.srcAudio.currentTime = 0; sg.srcAudio.play().catch(function () {}); } else singPlayDemoBacking(); } catch (e) {}
  }
  function sgStopPlayback() {
    try { if (sg.srcAudio) sg.srcAudio.pause(); } catch (e) {}
    try { if (sg.demoNode) { sg.demoNode.stop(); sg.demoNode = null; } } catch (e) {}
  }
  function singStopAll() {
    sg.running = false; cancelAnimationFrame(sg.raf); sgStopPlayback();
    try { if (sg.stream) sg.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    sg.stream = null; sg.rec = false; $('#sgMic').classList.remove('rec'); $('#sgLive').textContent = '已暂停';
  }
  function sgResetSession() {
    sg.frames = 0; sg.voiced = 0; sg.pitchSum = 0; sg.pitchN = 0; sg.pitchSq = 0; sg.rhythmGood = 0; sg.errSq = 0; sg.errN = 0; sg.rmsSum = 0; sg.rmsSq = 0; sg.hasPitch = false; sg.trace = []; sg.chunks = []; sg.t0 = performance.now(); sg.t = 0; sg.lastLine = -1;
  }
  function sgFinish(showResult) {
    sg.running = false; cancelAnimationFrame(sg.raf); sgStopPlayback();
    if (sg.mr && sg.mr.state !== 'inactive') { try { sg.mr.stop(); } catch (e) {} }
    if (sg.stream) { try { sg.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} sg.stream = null; }
    sg.rec = false; $('#sgMic').classList.remove('rec'); $('#sgLive').textContent = '已完成';
    if (sg.srcAudio) { try { sg.srcAudio.pause(); } catch (e) {} }
    var m = sgCurrentMetrics(); var overall = sg.pitchN ? (m[0] * 0.45 + m[1] * 0.2 + m[2] * 0.1 + m[3] * 0.15 + m[4] * 0.1) : 0;
    var grade = overall >= 92 ? 'S · 超常发挥' : overall >= 84 ? 'A · 很稳' : overall >= 72 ? 'B · 不错' : overall >= 55 ? 'C · 继续练' : 'D · 再试一次';
    sg.lastResult = { overall: overall, metrics: m, grade: grade, line: SGL[clamp(sg.lastLine || 0, 0, 3)].text };
    if (showResult && sg.voiced > 5) {
      $('#sgResult').classList.add('on'); $('#sgRing').textContent = overall.toFixed(0); $('#sgGrade').textContent = grade;
      var hl = ['音准', '节奏', '气息', '稳定', '表现力']; var best = 0; for (var i = 1; i < 5; i++) if (m[i] > m[best]) best = i;
      $('#sgSummary').textContent = '最高项：' + hl[best] + ' ' + Math.round(m[best]) + ' · 高光句「' + sg.lastResult.line + '」';
      var bestScore = lsGet('fc.lab.singBest', 0); if (overall > bestScore) { lsSet('fc.lab.singBest', overall); sgRenderBest(); }
    } else if (showResult) { $('#sgResult').classList.add('on'); $('#sgRing').textContent = '0'; $('#sgGrade').textContent = '没有检测到稳定人声'; $('#sgSummary').textContent = '请确认麦克风权限，或靠近麦克风再试一次。'; }
    sgDraw();
  }
  function sgRenderBest() { var b = lsGet('fc.lab.singBest', 0); $('#sgBest').textContent = b ? '本机最高分：' + Number(b).toFixed(1) + ' 分（跟唱卡可带此分数）' : '本机最高分：暂无'; }
  async function sgToggleMic() {
    if (sg.running) { sgFinish(true); return; }
    sgResetSession(); sg.loop = false; sg.demoOnly = false; $('#sgResult').classList.remove('on');
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      sg.stream = stream; var c = ac(); var source = c.createMediaStreamSource(stream); var an = c.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.2; source.connect(an); sg.analyser = an; sg.buf = new Float32Array(an.fftSize);
      try { sg.mr = new MediaRecorder(stream); sg.mr.ondataavailable = function (e) { if (e.data && e.data.size) sg.chunks.push(e.data); }; sg.mr.onstop = function () { if (!sg.chunks.length) return; var blob = new Blob(sg.chunks, { type: sg.mr.mimeType || 'audio/webm' }); if (sg.recURL) URL.revokeObjectURL(sg.recURL); sg.recURL = URL.createObjectURL(blob); $('#sgRecAudio').src = sg.recURL; }; sg.mr.start(); } catch (e) {}
    } catch (e) { sg.analyser = null; setMsg('sgMsg', '麦克风不可用或未授权：' + (e && e.message ? e.message : e) + '。可点「试听示范」先熟悉旋律。'); return; }
    sg.running = true; sg.rec = true; $('#sgMic').classList.add('rec'); $('#sgLive').textContent = 'REC 跟唱中';
    sgStartPlayback(); sg.raf = requestAnimationFrame(sgTick);
  }
  function sgDemoPlay() {
    if (sg.demoOnly) { sgFinish(false); sg.demoOnly = false; $('#sgDemo').style.opacity = ''; $('#sgLive').textContent = '准备就绪'; return; }
    sgFinish(false); sgResetSession(); sg.demoOnly = true; sg.running = true; $('#sgDemo').style.opacity = '.6'; $('#sgLive').textContent = '示范旋律';
    singPlayDemoBacking(); sg.raf = requestAnimationFrame(sgTick);
  }
  function sgLoopCurrent() {
    if (!sg.running) { setMsg('sgMsg', '先开始跟唱或试听示范，再点歌词设置单句循环。'); return; }
    sg.loop = !sg.loop; var line = SGL[sgLineIndex(sg.t)]; if (sg.loop) { sg.t0 = performance.now() - (line.start + sg.cal / 1000) * 1000; sg.t = line.start; if (sg.srcAudio) try { sg.srcAudio.currentTime = line.start; } catch (e) {} sg.trace = []; }
    setMsg('sgMsg', sg.loop ? '单句循环 ON：循环「' + line.text + '」' : '单句循环 OFF');
  }
  function sgReplayLine() {
    var idx = sgLineIndex(sg.t), line = SGL[idx]; if (!sg.running) { sgResetSession(); sg.demoOnly = true; sg.running = true; $('#sgDemo').style.opacity = '.6'; $('#sgLive').textContent = '示范旋律'; singPlayDemoBacking(); sg.raf = requestAnimationFrame(sgTick); }
    sg.loop = true; sg.t0 = performance.now() - (line.start + sg.cal / 1000) * 1000; sg.t = line.start; sg.trace = []; if (sg.srcAudio) try { sg.srcAudio.currentTime = line.start; } catch (e) {}
    setMsg('sgMsg', '重听本句：「' + line.text + '」');
  }
  function sgMakeCard() {
    var r = sg.lastResult || { overall: 0, metrics: sgCurrentMetrics(), grade: '—', line: SGL[0].text };
    var cv = document.createElement('canvas'); cv.width = 900; cv.height = 1200; var x = cv.getContext('2d');
    var g = x.createLinearGradient(0, 0, 900, 1200); g.addColorStop(0, '#1b0b22'); g.addColorStop(.5, '#40104b'); g.addColorStop(1, '#130a20'); x.fillStyle = g; x.fillRect(0, 0, 900, 1200);
    var rg = x.createRadialGradient(700, 140, 20, 700, 140, 520); rg.addColorStop(0, 'rgba(255,90,147,.5)'); rg.addColorStop(1, 'rgba(255,90,147,0)'); x.fillStyle = rg; x.fillRect(0, 0, 900, 800);
    x.fillStyle = 'rgba(255,255,255,.62)'; x.font = 'bold 26px sans-serif'; x.fillText('FLUID SING · 跟唱卡', 64, 86);
    x.fillStyle = '#fff'; x.font = '900 64px sans-serif'; x.fillText(sg.name.replace(/（.*?）/g, ''), 64, 196);
    x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '600 26px sans-serif'; x.fillText('高光句：' + r.line, 64, 246);
    x.fillStyle = '#ffd36b'; x.font = '900 210px sans-serif'; x.fillText((r.overall || 0).toFixed(1), 58, 520);
    x.fillStyle = 'rgba(255,255,255,.78)'; x.font = '800 34px sans-serif'; x.fillText(r.grade, 64, 590);
    var names = ['音准', '节奏', '气息', '稳定度', '表现力']; r.metrics.forEach(function (v, i) { var y = 690 + i * 78; x.fillStyle = 'rgba(255,255,255,.78)'; x.font = '700 26px sans-serif'; x.fillText(names[i], 64, y); x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(190, y - 22, 560, 12); var lg = x.createLinearGradient(190, 0, 750, 0); lg.addColorStop(0, '#ff9e6b'); lg.addColorStop(1, '#ff4d8d'); x.fillStyle = lg; x.fillRect(190, y - 22, 560 * clamp(v / 100, 0, 1), 12); x.fillStyle = '#ffd36b'; x.fillText(Math.round(v), 770, y); });
    x.fillStyle = 'rgba(255,255,255,.4)'; x.font = '600 24px sans-serif'; x.fillText('Fluid Cloud · Fluid Lab V18 · ' + today(), 64, 1120);
    cv.toBlob(function (b) { downloadBlob(b, 'FluidSing-跟唱卡-' + today() + '.png'); toast('跟唱卡已导出 PNG'); });
  }
  function initSing() {
    // key selects & canvas
    [['sgKey', 'key'], ['sgCal', 'cal']].forEach(function (p) { var e = $('#' + p[0]); e.addEventListener('input', function () { if (p[1] === 'key') { sg.key = Number(e.value) || 0; sgApplyAudioKey(); } else { sg.cal = Number(e.value) || 0; $('#sgCalVal').textContent = sg.cal + ' ms'; } }); });
    $('#sgNow').addEventListener('click', sgLoopCurrent);
    $('#sgReplayLine').addEventListener('click', sgReplayLine);
    $('#sgMic').addEventListener('click', sgToggleMic);
    $('#sgDemo').addEventListener('click', sgDemoPlay);
    $('#sgCardBtn').addEventListener('click', sgMakeCard);
    $('#sgLoad').addEventListener('click', function () { $('#sgFile').click(); });
    $('#sgFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return; if (sg.srcURL) URL.revokeObjectURL(sg.srcURL);
      sg.srcURL = URL.createObjectURL(f); sg.name = f.name.replace(/\.[^.]+$/, ''); $('#sgSongName').textContent = sg.name; $('#sgSongSub').textContent = '本地伴奏 · 原调 0 / 96 BPM 示范拍 · 点歌词单句循环';
      if (!sg.srcAudio) { sg.srcAudio = new Audio(); sg.srcAudio.loop = true; sg.srcAudio.addEventListener('ended', function () {}); }
      sg.srcAudio.src = sg.srcURL; sgApplyAudioKey(); sgFinish(false); sgResetSession(); setMsg('sgMsg', '已载入本地伴奏：' + f.name + '。点击麦克风开始跟唱，伴奏会随 Key 改变播放速度与音高。');
    });
    $('#sgMode').addEventListener('change', function () { setMsg('sgMsg', this.value === 'both' ? '示范模式会同时播放旋律与伴奏，便于找音高；跟唱建议切回「伴奏」。' : '伴奏模式：只播放和弦与节奏，适合跟唱评分。'); });
    sgRenderBest(); sgUpdateUILine(0); sgDraw();
  }

  /* ================================================================
     02 FLUID MIX
     ================================================================ */
  var mx = { ctx: null, master: null, dest: null, xf: 0, style: 'smooth', auto: false, autoBeats: 16, trans: null, cueA: false, cueB: false, rec: null, recChunks: [], recStart: 0, queue: [], dragIdx: -1, decks: {}, raf: 0, timer: 0 };
  var KEYS = []; (function () { var n = ['1A', '2A', '3A', '4A', '5A', '6A', '7A', '8A', '9A', '10A', '11A', '12A', '1B', '2B', '3B', '4B', '5B', '6B', '7B', '8B', '9B', '10B', '11B', '12B']; n.forEach(function (k) { KEYS.push(k); }); })();
  function mxInitDeck(key) {
    var A = key === 'a'; var audio = $('#mxAudio' + (A ? 'A' : 'B'));
    var ctx = mx.ctx; var src = ctx.createMediaElementSource(audio); var low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 160; var mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1200; mid.Q.value = 0.8; var high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 7000; var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = 0.7; var gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(low); low.connect(mid); mid.connect(high); high.connect(lp); lp.connect(gain); gain.connect(mx.master);
    var d = { audio: audio, src: src, low: low, mid: mid, high: high, lp: lp, gain: gain, bpm: A ? 128 : 130, key: A ? '8A' : '9A', vol: 0.9, name: A ? '霓虹失重（演示）' : '潮汐之后（演示）', dur: 0, playing: false, gradient: A ? 'linear-gradient(135deg,#5ff3d0,#2b6c98)' : 'linear-gradient(135deg,#ffd65a,#ff6b6b)' };
    mx.decks[key] = d;
    // fill keys
    var sel = $('#mxKey' + key.toUpperCase()); KEYS.forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = k; if (k === d.key) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { d.key = sel.value; mxUpdateMatch(); mxRenderQueue(); });
    audio.addEventListener('loadedmetadata', function () { d.dur = audio.duration || 0; mxUpdateTime(); });
    audio.addEventListener('timeupdate', mxUpdateTime);
    audio.addEventListener('play', function () { d.playing = true; $('#mxPlay' + key.toUpperCase()).textContent = '⏸ 暂停 ' + key.toUpperCase(); });
    audio.addEventListener('pause', function () { d.playing = false; $('#mxPlay' + key.toUpperCase()).textContent = '▶ 播放 ' + key.toUpperCase(); });
    audio.loop = true;
    buildWave($('#mxWave' + key.toUpperCase()), A ? 0 : 1);
  }
  function buildWave(el, seed) { if (!el) return; el.innerHTML = ''; for (var i = 0; i < 48; i++) { var v = Math.abs(Math.sin(i * 0.7 + seed)) * 0.55 + Math.abs(Math.cos(i * 0.27 + seed * 2)) * 0.35 + 0.08; var b = document.createElement('i'); b.style.height = (v * 100).toFixed(0) + '%'; el.appendChild(b); } }
  function mxUpdateTime() {
    ['a', 'b'].forEach(function (k) { var d = mx.decks[k]; if (!d) return; var U = k.toUpperCase(); $('#mxTime' + U).textContent = fmtT(d.audio.currentTime) + ' / ' + fmtT(d.dur || d.audio.duration || 0); });
  }
  function mxApplyGains() {
    if (!mx.decks.a) return; var x = mx.xf; var ga = Math.cos(x * Math.PI / 2), gb = Math.sin(x * Math.PI / 2);
    if (mx.cueA) { ga = Math.max(ga, 0.55); gb *= 0.18; } if (mx.cueB) { gb = Math.max(gb, 0.55); ga *= 0.18; }
    mx.decks.a.gain.gain.setTargetAtTime(ga * mx.decks.a.vol, mx.ctx.currentTime, 0.02);
    mx.decks.b.gain.gain.setTargetAtTime(gb * mx.decks.b.vol, mx.ctx.currentTime, 0.02);
    // EQ
    ['a', 'b'].forEach(function (k) { var d = mx.decks[k], U = k.toUpperCase(); d.low.gain.value = Number($('#mxLow' + U).value); d.mid.gain.value = Number($('#mxMid' + U).value); d.high.gain.value = Number($('#mxHigh' + U).value); });
    $('#mxXfLabel').textContent = 'CROSSFADER ' + Math.round(x * 100) + '% → B';
  }
  function mxCamelotScore(ka, kb) {
    function parse(k) { return { n: parseInt(k, 10), l: k.slice(-1) }; } var a = parse(ka), b = parse(kb); var dn = Math.min(Math.abs(a.n - b.n), 12 - Math.abs(a.n - b.n));
    var same = a.l === b.l; if (dn === 0 && same) return 100; if (dn === 1 && same) return 94; if (dn === 0) return 88; if (dn === 1) return 78; if (dn === 7 && !same) return 72; return Math.max(35, 80 - dn * 7 - (same ? 0 : 10));
  }
  function mxScore(a, b) { var bd = Math.abs(a.bpm - b.bpm), bs = clamp(100 - bd * 4.5, 0, 100); var ks = mxCamelotScore(a.key, b.key); return Math.round(bs * 0.55 + ks * 0.45); }
  function mxUpdateMatch() { var a = mx.decks.a, b = mx.decks.b; if (!a || !b) return; var s = mxScore(a, b); $('#mxMatch').textContent = 'A ' + a.bpm + ' BPM · ' + a.key + ' ↔ B ' + b.bpm + ' BPM · ' + b.key + ' → 匹配度 ' + s + '%' + (s >= 88 ? '（无缝）' : s >= 75 ? '（可衔接）' : '（建议同步）'); $('#mxBpmLabelA').textContent = a.bpm; $('#mxBpmLabelB').textContent = b.bpm; }
  function mxUpdateBpm() { var a = mx.decks.a, b = mx.decks.b; if (!a || !b) return; a.bpm = clamp(Number($('#mxBpmA').value) || 128, 50, 200); b.bpm = clamp(Number($('#mxBpmB').value) || 130, 50, 200); mxUpdateMatch(); mxRenderQueue(); }
  function mxLoadDemo(key) {
    var A = key === 'a'; var d = mx.decks[key]; var blob = demoWavBlob(A ? 128 : 130, A ? 0 : 1); var url = URL.createObjectURL(blob);
    try { mx.ctx.resume(); } catch (e) {}
    d.audio.src = url; d.audio.load(); d.name = A ? '霓虹失重（演示）' : '潮汐之后（演示）'; d.bpm = A ? 128 : 130; d.key = A ? '8A' : '9A'; d.gradient = A ? 'linear-gradient(135deg,#5ff3d0,#2b6c98)' : 'linear-gradient(135deg,#ffd65a,#ff6b6b)';
    $('#mxName' + (A ? 'A' : 'B')).textContent = d.name; $('#mxBpm' + (A ? 'A' : 'B')).value = d.bpm; $('#mxKey' + (A ? 'A' : 'B')).value = d.key; mxUpdateBpm(); mxRenderQueue();
  }
  function mxTogglePlay(key) {
    var d = mx.decks[key]; if (!d) return; try { mx.ctx.resume(); } catch (e) {}
    if (!d.audio.src) { mxLoadDemo(key); mxLoadDemo(key === 'a' ? 'b' : 'a'); setTimeout(function () { d.audio.play().catch(function () { setMsg('mxMsg', '浏览器阻止了播放，请再点一次播放按钮。'); }); }, 220); return; }
    if (d.audio.paused) { d.audio.play().catch(function () { setMsg('mxMsg', '播放失败：请再点一次播放按钮'); }); } else d.audio.pause();
  }
  function mxLoadFile(key, file) {
    var d = mx.decks[key]; if (!file) return; if (d.url) URL.revokeObjectURL(d.url); d.url = URL.createObjectURL(file); d.audio.src = d.url; d.name = file.name.replace(/\.[^.]+$/, ''); $('#mxName' + key.toUpperCase()).textContent = d.name;
    // 简单根据文件名猜 BPM，否则沿用当前
    var mm = /(\d{2,3})\s*bpm/i.exec(file.name); if (mm) { d.bpm = clamp(Number(mm[1]), 50, 200); $('#mxBpm' + key.toUpperCase()).value = d.bpm; }
    mxUpdateBpm(); setMsg('mxMsg', '已载入 ' + key.toUpperCase() + '：' + file.name + (mm ? '，识别到 ' + d.bpm + ' BPM' : '，请手动确认 BPM 与调性'));
  }
  function mxSetStyle(st) { mx.style = st; $$('.mx-style', ov).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-style') === st); }); }
  function mxStartTransition() {
    var a = mx.decks.a, b = mx.decks.b; if (!a || !b || !b.audio.src) { setMsg('mxMsg', '请先给 Deck B 载入演示曲或本地音频。'); return; }
    if (mx.trans) return; if (!b.audio.paused && mx.xf > 0.9) { mx.xf = 0; $('#mxXf').value = 0; }
    if (b.audio.paused) { b.audio.currentTime = 0; b.audio.play().catch(function () {}); if (mx.auto && a.playing) { try { b.audio.playbackRate = clamp(a.bpm / b.bpm, 0.5, 2); } catch (e) {} } }
    if (a.audio.paused && a.audio.src) a.audio.play().catch(function () {});
    mx.trans = { start: performance.now(), dur: Math.max(2000, mx.autoBeats * 60 / (a.bpm || 128) * 1000), from: mx.xf, style: mx.style }; mx.auto = false; $('#mxAutoBtn').textContent = '开启 AUTO'; $('#mxAutoBtn').style.background = ''; $('#mxAutoBtn').style.color = '';
    setMsg('mxMsg', '过渡开始：' + ({ smooth: '平滑淡入', lowcut: '低切融合', echo: '回响甩尾', hard: '硬切' }[mx.style]) + ' · ' + mx.autoBeats + ' 拍');
  }
  function mxTick() {
    if (!open) { mx.raf = 0; return; }
    var now = performance.now();
    if (mx.trans) {
      var tr = mx.trans, p = clamp((now - tr.start) / tr.dur, 0, 1), x = p;
      if (tr.style === 'lowcut') { x = Math.pow(p, 0.8); mx.decks.a.lp.frequency.setTargetAtTime(20000 * Math.pow(0.015, p), mx.ctx.currentTime, 0.04); mx.decks.b.lp.frequency.setTargetAtTime(20000, mx.ctx.currentTime, 0.04); }
      else if (tr.style === 'echo') { x = p < 0.6 ? p * 0.6 : 0.36 + Math.pow((p - 0.6) / 0.4, 0.5) * 0.64; mx.decks.a.lp.frequency.setTargetAtTime(20000 * Math.pow(0.25, p), mx.ctx.currentTime, 0.1); }
      else if (tr.style === 'hard') { x = p < 0.5 ? 0 : 1; }
      else { x = p * p * (3 - 2 * p); }
      mx.xf = clamp(x, 0, 1); $('#mxXf').value = mx.xf; mxApplyGains();
      if (p >= 1) { mx.decks.a.lp.frequency.setValueAtTime(20000, mx.ctx.currentTime); mx.xf = 1; $('#mxXf').value = 1; mxApplyGains(); mx.trans = null; try { mx.decks.a.audio.pause(); } catch (e) {} }
    }
    // AUTO countdown
    if (mx.auto && !mx.trans) {
      var a = mx.decks.a, len = mx.autoBeats * 60 / (a.bpm || 128); var rem = len - ((a.audio.currentTime || 0) % len);
      if (!a.playing) rem = len; $('#mxCount').textContent = '还有 ' + rem.toFixed(1) + ' 秒';
      var beatsLeft = Math.ceil(rem / (60 / (a.bpm || 128))); var bar = $('#mxBeatsBar'); var cells = $$('i', bar); cells.forEach(function (c, i) { c.classList.toggle('on', i < (mx.autoBeats === 16 ? 8 : 8) * (1 - (rem / len))); });
      if (a.playing && a.audio.currentTime > 0.2 && rem <= 0.06) mxStartTransition();
    }
    mx.raf = requestAnimationFrame(mxTick);
  }
  function mxStopAll() { try { Object.keys(mx.decks).forEach(function (k) { mx.decks[k].audio.pause(); }); } catch (e) {} if (mx.timer) { clearInterval(mx.timer); mx.timer = 0; } if (mx.rec && mx.rec.state !== 'inactive') { try { mx.rec.onstop = null; mx.rec.stop(); } catch (e) {} mx.rec = null; } mx.auto = false; $('#mxAutoBtn').textContent = '开启 AUTO'; $('#mxAutoBtn').style.background = ''; $('#mxAutoBtn').style.color = ''; $('#mxCount').textContent = '--'; if (mx.raf) cancelAnimationFrame(mx.raf); mx.raf = 0; }
  function mxQueueItem(name, bpm, key, grad) { return { id: uid(), name: name, bpm: bpm, key: key, grad: grad }; }
  function mxRenderQueue() {
    var q = mx.queue, el = $('#mxQueue'); if (!el) return;
    function scoreOf(item, prev) { if (!prev) return null; return mxScore(prev, item); }
    el.innerHTML = q.map(function (it, i) {
      var sc = i === 0 ? null : mxScore(q[i - 1], it);
      return '<div class="mx-qrow" draggable="true" data-i="' + i + '"><span class="lab-status" style="width:16px;font-family:monospace">' + String(i + 1).padStart(2, '0') + '</span><span class="art" style="background:' + it.grad + '"></span><div class="qi"><b>' + esc(it.name) + '</b><small>' + it.bpm + ' BPM · ' + it.key + '</small></div>' + (sc == null ? '<span class="qm">NOW</span>' : '<span class="qm ' + (sc < 86 ? 'w' : '') + '">' + sc + '%</span>') + '<button class="qdel" title="移除" data-del="' + i + '">✕</button></div>';
    }).join('');
    $$('.mx-qrow', el).forEach(function (row) {
      row.addEventListener('dragstart', function (e) { mx.dragIdx = Number(row.getAttribute('data-i')); try { e.dataTransfer.setData('text/plain', row.getAttribute('data-i')); e.dataTransfer.effectAllowed = 'move'; } catch (er) {} });
      row.addEventListener('dragover', function (e) { e.preventDefault(); });
      row.addEventListener('drop', function (e) { e.preventDefault(); var to = Number(row.getAttribute('data-i')), from = mx.dragIdx; if (from < 0 || from === to) return; var it = mx.queue.splice(from, 1)[0]; mx.queue.splice(to, 0, it); mxRenderQueue(); });
    });
    el.onclick = function (e) { var b = e.target.closest('[data-del]'); if (!b) return; mx.queue.splice(Number(b.getAttribute('data-del')), 1); mxRenderQueue(); };
  }
  function mxStartRec() {
    if (mx.rec && mx.rec.state === 'recording') { mx.rec.stop(); return; } try { mx.ctx.resume(); } catch (e) {}
    if (!mx.decks.a.audio.src) { mxLoadDemo('a'); mxLoadDemo('b'); }
    var mime = MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    try { mx.rec = new MediaRecorder(mx.dest.stream, { mimeType: mime }); } catch (e) { setMsg('mxMsg', '当前浏览器不支持 MediaRecorder 录制'); return; }
    mx.recChunks = []; mx.rec.ondataavailable = function (e) { if (e.data && e.data.size) mx.recChunks.push(e.data); };
    mx.rec.onstop = function () { var b = new Blob(mx.recChunks, { type: 'audio/webm' }); downloadBlob(b, 'FluidMix-Set-' + today() + '.webm'); toast('整段 Mix 已导出 WebM'); $('#mxRecBtn').textContent = '● 开始录制整段'; $('#mxRecBtn').classList.remove('primary'); clearInterval(mx.timer); mx.timer = 0; $('#mxRecTime').textContent = '00:00'; };
    mx.rec.start(); mx.recStart = performance.now(); $('#mxRecBtn').textContent = '■ 停止并导出'; $('#mxRecBtn').classList.add('primary');
    if (mx.timer) clearInterval(mx.timer); mx.timer = setInterval(function () { $('#mxRecTime').textContent = fmtT((performance.now() - mx.recStart) / 1000); }, 500);
    if (mx.decks.a.audio.paused) mx.decks.a.audio.play().catch(function () {}); if (mx.decks.b.audio.paused && mx.xf > 0.5) mx.decks.b.audio.play().catch(function () {});
    setMsg('mxMsg', '正在录制整段 Mix（A/B 混合后的主输出），停止后自动下载 WebM。');
  }
  function initMix() {
    mx.ctx = ac(); mx.master = mx.ctx.createGain(); mx.master.gain.value = 0.92; mx.master.connect(mx.ctx.destination); mx.dest = mx.ctx.createMediaStreamDestination(); mx.master.connect(mx.dest);
    mxInitDeck('a'); mxInitDeck('b');
    // demo initially
    mxLoadDemo('a'); mxLoadDemo('b');
    mx.queue = [mxQueueItem('霓虹失重', 128, '8A', 'linear-gradient(135deg,#5ff3d0,#2b6c98)'), mxQueueItem('潮汐之后', 130, '9A', 'linear-gradient(135deg,#ffd65a,#ff6b6b)'), mxQueueItem('凌晨三点的海', 126, '8A', 'linear-gradient(135deg,#a58bff,#3b47c8)'), mxQueueItem('下一站天亮', 124, '10A', 'linear-gradient(135deg,#5fb8ff,#2457a8)'), mxQueueItem('失重花园', 122, '10A', 'linear-gradient(135deg,#ff9d7a,#c5405c)')];
    mxRenderQueue();
    // beats bar
    var bb = $('#mxBeatsBar'); for (var i = 0; i < 8; i++) bb.appendChild(document.createElement('i'));
    $('#mxPlayA').addEventListener('click', function () { mxTogglePlay('a'); }); $('#mxPlayB').addEventListener('click', function () { mxTogglePlay('b'); });
    $('#mxDemoA').addEventListener('click', function () { mxLoadDemo('a'); }); $('#mxDemoB').addEventListener('click', function () { mxLoadDemo('b'); });
    $('#mxFileBtnA').addEventListener('click', function () { $('#mxFileA').click(); }); $('#mxFileBtnB').addEventListener('click', function () { $('#mxFileB').click(); });
    $('#mxFileA').addEventListener('change', function (e) { mxLoadFile('a', e.target.files[0]); }); $('#mxFileB').addEventListener('change', function (e) { mxLoadFile('b', e.target.files[0]); });
    $('#mxXf').addEventListener('input', function () { mx.xf = Number(this.value); mx.trans = null; mxApplyGains(); });
    $('#mxBpmA').addEventListener('input', mxUpdateBpm); $('#mxBpmB').addEventListener('input', mxUpdateBpm);
    $('#mxVolA').addEventListener('input', function () { mx.decks.a.vol = Number(this.value); mxApplyGains(); }); $('#mxVolB').addEventListener('input', function () { mx.decks.b.vol = Number(this.value); mxApplyGains(); });
    ['Low', 'Mid', 'High'].forEach(function (n) { ['A', 'B'].forEach(function (U) { $('#mx' + n + U).addEventListener('input', mxApplyGains); }); });
    $('#mxStyles').addEventListener('click', function (e) { var b = e.target.closest('.mx-style'); if (b) { mxSetStyle(b.getAttribute('data-style')); setMsg('mxMsg', '过渡样式：' + b.textContent); } });
    $('#mxBeats').addEventListener('change', function () { mx.autoBeats = Number(this.value); });
    $('#mxAutoBtn').addEventListener('click', function () {
      mx.auto = !mx.auto; this.textContent = mx.auto ? '关闭 AUTO' : '开启 AUTO'; this.style.background = mx.auto ? '#5ff3d0' : ''; this.style.color = mx.auto ? '#04231c' : '';
      if (mx.auto) { try { mx.ctx.resume(); } catch (e) {} if (mx.decks.a.audio.paused) mx.decks.a.audio.play().catch(function () {}); if (mx.decks.b.audio.paused && mx.xf > 0.05) mx.decks.b.audio.play().catch(function () {}); setMsg('mxMsg', 'AUTO 已开启：A 播放到 ' + mx.autoBeats + ' 拍边界时自动开始过渡。'); } else { $('#mxCount').textContent = '--'; }
    });
    $('#mxSync').addEventListener('click', function () { var r = clamp(mx.decks.a.bpm / mx.decks.b.bpm, 0.5, 2); mx.decks.b.audio.playbackRate = r; mxUpdateMatch(); setMsg('mxMsg', '已把 B 播放速率同步到 A：' + r.toFixed(3) + '×（B 实际速度 ≈ ' + (mx.decks.b.bpm * r).toFixed(1) + ' BPM）'); });
    $('#mxAddQ').addEventListener('click', function () { var a = mx.decks.a, b = mx.decks.b; mx.queue.push(mxQueueItem(a.name, a.bpm, a.key, a.gradient), mxQueueItem(b.name, b.bpm, b.key, b.gradient)); mxRenderQueue(); });
    $('#mxSortBtn').addEventListener('click', function () {
      if (mx.queue.length < 2) return; var rest = mx.queue.slice(1), out = [mx.queue[0]]; while (rest.length) { var prev = out[out.length - 1]; var best = 0, bs = -1; rest.forEach(function (it, i) { var s = mxScore(prev, it); if (s > bs) { bs = s; best = i; } }); out.push(rest.splice(best, 1)[0]); } mx.queue = out; mxRenderQueue(); toast('已按匹配度智能排序');
    });
    $('#mxRecBtn').addEventListener('click', mxStartRec);
    $('#mxExportList').addEventListener('click', function () { var lines = ['Fluid Mix 曲目表 · ' + today(), ''] ; mx.queue.forEach(function (it, i) { var s = i === 0 ? '开场' : mxScore(mx.queue[i - 1], it) + '%'; lines.push(String(i + 1).padStart(2, '0') + '. ' + it.name + ' · ' + it.bpm + ' BPM · ' + it.key + ' · 与前曲匹配 ' + s); }); downloadBlob(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), 'FluidMix-曲目表-' + today() + '.txt'); });
    $('#mxCueA').addEventListener('click', function () { mx.cueA = !mx.cueA; this.classList.toggle('primary', mx.cueA); mxApplyGains(); }); $('#mxCueB').addEventListener('click', function () { mx.cueB = !mx.cueB; this.classList.toggle('primary', mx.cueB); mxApplyGains(); });
    mxApplyGains(); mxUpdateMatch(); mx.raf = requestAnimationFrame(mxTick);
  }

  /* ================================================================
     03 FLUID SPACE
     ================================================================ */
  var sp = { total: 1500, remain: 1500, running: false, timer: 0, rounds: 0, mode: 'focus', layers: [], gains: [.62, .36, .22, .28, 0], active: false, sleepEnd: 0, sleepMin: 0, preset: '雨夜书房', customPresets: [], tasks: [], stats: {}, lastTick: 0 };
  var SP_LAYERS = [
    { name: '雨落窗台', icon: '☂', color: '#6bbcff', bg: 'rgba(64,160,255,.2)', kind: 'rain' },
    { name: '深夜海浪', icon: '≈', color: '#5ff3d0', bg: 'rgba(55,230,196,.18)', kind: 'wave' },
    { name: '壁炉篝火', icon: '✦', color: '#ffb073', bg: 'rgba(255,150,70,.2)', kind: 'fire' },
    { name: '黑胶噪声', icon: '◎', color: '#cba9ff', bg: 'rgba(190,150,255,.18)', kind: 'vinyl' },
    { name: '咖啡馆人声', icon: '♫', color: '#ffffff', bg: 'rgba(255,255,255,.1)', kind: 'cafe' }
  ];
  var SP_PRESETS = {
    '雨夜书房': [.62, .36, .22, .28, 0],
    '海边清晨': [.10, .58, .04, .10, .26],
    '深夜列车': [.18, .22, .06, .42, .34],
    '午后咖啡馆': [.08, .12, .05, .18, .68]
  };
  function spFormat(sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), s = sec % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function spRenderTime() {
    $('#spTime').textContent = spFormat(sp.remain); $('#spMode').textContent = (sp.mode === 'focus' ? '深度工作' : '休息') + ' · 第 ' + (sp.rounds + 1) + ' 轮';
    $('#spOrb').classList.toggle('run', sp.running); $('#spMainBtn').textContent = sp.running ? '暂停专注' : '开始专注'; $('#spNow').textContent = sp.preset + (sp.layers.length ? ' · ' + sp.layers.filter(function (l) { return sp.gains[SP_LAYERS.indexOf(l)] > 0; }).length + ' 层环境声' : '');
  }
  function spSpaceBuf(c, kind) {
    var sr = c.sampleRate, sec = 4, n = sr * sec, b = c.createBuffer(1, n, sr), d = b.getChannelData(0), last = 0;
    for (var i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1, t = i / sr;
      if (kind === 'rain') { last = 0.55 * last + 0.45 * w; d[i] = (w - last * 0.3) * (0.45 + 0.25 * Math.sin(t * 9)); }
      else if (kind === 'wave') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.0 * (0.45 + 0.45 * Math.sin(2 * Math.PI * 0.11 * t)); }
      else if (kind === 'fire') { last = (last + 0.04 * w) / 1.04; var crack = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 2.2 : 0; d[i] = last * 1.4 + crack; }
      else if (kind === 'vinyl') { var pop = Math.random() < 0.00035 ? (Math.random() * 2 - 1) * 1.6 : 0; d[i] = w * 0.035 + pop + Math.sin(t * 9) * 0.002; }
      else { last = 0.72 * last + 0.28 * w; d[i] = last * 1.2 * (0.55 + 0.35 * Math.sin(t * 2.3) * Math.sin(t * 0.7)); }
    }
    return b;
  }
  function spInitAudio() {
    if (sp.active) return; var c = ac(); sp.active = true; sp.master = c.createGain(); sp.master.gain.value = 0.9; sp.master.connect(c.destination);
    sp.layers = SP_LAYERS.map(function (L, i) {
      var src = c.createBufferSource(); src.buffer = spSpaceBuf(c, L.kind); src.loop = true;
      var flt = c.createBiquadFilter(); flt.type = L.kind === 'rain' ? 'highpass' : L.kind === 'cafe' ? 'bandpass' : L.kind === 'fire' ? 'bandpass' : 'lowpass'; flt.frequency.value = L.kind === 'rain' ? 1200 : L.kind === 'cafe' ? 520 : L.kind === 'fire' ? 900 : 680; flt.Q.value = L.kind === 'cafe' ? 0.6 : 0.5;
      var g = c.createGain(); g.gain.value = sp.gains[i] * 0.55; src.connect(flt); flt.connect(g); g.connect(sp.master); src.start();
      return { src: src, flt: flt, gain: g };
    });
    spApplyGains();
  }
  function spApplyGains() {
    if (!sp.active) return; var c = ac(); sp.layers.forEach(function (l, i) { l.gain.gain.setTargetAtTime(sp.gains[i] * 0.55, c.currentTime, 0.12); });
    $$('.sp-lay', ov).forEach(function (row, i) { var em = $('em', row); if (em) em.textContent = Math.round(sp.gains[i] * 100) + '%'; });
    $('#spActiveCount').textContent = sp.gains.filter(function (v) { return v > 0.005; }).length + ' 层'; spRenderTime();
  }
  function spRenderLayers() {
    var el = $('#spLayers'); el.innerHTML = SP_LAYERS.map(function (L, i) { return '<div class="sp-lay"><span class="ic" style="background:' + L.bg + ';color:' + L.color + '">' + L.icon + '</span><b>' + L.name + '</b><input class="lab-slider" type="range" data-layer="' + i + '" min="0" max="1" step="0.01" value="' + sp.gains[i] + '"><em>' + Math.round(sp.gains[i] * 100) + '%</em></div>'; }).join('');
    $$('input[data-layer]', el).forEach(function (r) { r.addEventListener('input', function () { var i = Number(r.getAttribute('data-layer')); sp.gains[i] = Number(r.value); spInitAudio(); spApplyGains(); }); });
  }
  function spRenderPresets() {
    var el = $('#spPresets'); var names = Object.keys(SP_PRESETS).concat(sp.customPresets.map(function (p) { return p.name; }));
    el.innerHTML = names.map(function (n) { return '<button class="sp-preset ' + (n === sp.preset ? 'on' : '') + '" data-preset="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
    el.onclick = function (e) { var b = e.target.closest('[data-preset]'); if (!b) return; var n = b.getAttribute('data-preset'); var arr = SP_PRESETS[n] || (sp.customPresets.find(function (p) { return p.name === n; }) || {}).gains; if (!arr) return; sp.preset = n; sp.gains = arr.slice(); spRenderLayers(); spInitAudio(); spApplyGains(); spRenderPresets(); };
  }
  function spLoadState() {
    sp.stats = lsGet('fc.lab.spaceStats', {}); sp.customPresets = lsGet('fc.lab.spacePresets', []); var tk = lsGet('fc.lab.tasks', { day: today(), items: [] }); if (tk.day !== today()) tk = { day: today(), items: [] }; sp.tasks = tk.items || [];
    var todayM = sp.stats[today()] || 0; var todaySessions = lsGet('fc.lab.spaceSessions', {}); sp.rounds = todaySessions[today()] || 0;
  }
  function spSaveTasks() { lsSet('fc.lab.tasks', { day: today(), items: sp.tasks }); }
  function spRenderTasks() {
    var el = $('#spTasks'); el.innerHTML = sp.tasks.length ? sp.tasks.map(function (t, i) { return '<div class="sp-task ' + (t.done ? 'done' : '') + '"><input type="checkbox" data-ti="' + i + '" ' + (t.done ? 'checked' : '') + '><span>' + esc(t.text) + '</span><em>' + (t.rounds || 1) + ' 轮</em><button data-td="' + i + '">✕</button></div>'; }).join('') : '<div class="lab-msg">今天还没有任务，添加一个想完成的小目标。</div>';
    $('#spTaskCount').textContent = sp.tasks.filter(function (t) { return t.done; }).length + ' / ' + sp.tasks.length;
    el.onchange = function (e) { var i = Number(e.target.getAttribute('data-ti')); sp.tasks[i].done = e.target.checked; spSaveTasks(); spRenderTasks(); };
    el.onclick = function (e) { var b = e.target.closest('[data-td]'); if (b) { sp.tasks.splice(Number(b.getAttribute('data-td')), 1); spSaveTasks(); spRenderTasks(); } };
  }
  function spAddTask() { var inp = $('#spTaskInput'); var v = inp.value.trim(); if (!v) return; sp.tasks.push({ id: uid(), text: v, rounds: 1, done: false }); inp.value = ''; spSaveTasks(); spRenderTasks(); }
  function spRenderStats() {
    var now = new Date(), monday = new Date(now); var dow = (now.getDay() + 6) % 7; monday.setDate(now.getDate() - dow); var days = [], total = 0, count = 0, maxM = 0, maxVal = 1;
    for (var i = 0; i < 7; i++) { var d = new Date(monday); d.setDate(monday.getDate() + i); var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); var mins = sp.stats[key] || 0; days.push({ key: key, mins: mins, today: key === today() }); total += mins; if (mins > 0) count++; maxM = Math.max(maxM, mins); maxVal = Math.max(maxVal, mins); }
    $('#spBars').innerHTML = days.map(function (d) { return '<i class="' + (d.today ? 'today' : '') + '" style="height:' + Math.max(4, (d.mins / maxVal) * 100) + '%" title="' + d.key + ' · ' + d.mins + ' 分钟"></i>'; }).join('');
    $('#spWeekTotal').textContent = total >= 60 ? (total / 60).toFixed(1) + 'h' : total + 'm'; $('#spDays').textContent = count; $('#spMax').textContent = maxM + 'm';
    var streak = 0, base = new Date(); for (var k = 0; k < 60; k++) { var dd = new Date(base); dd.setDate(base.getDate() - k); var kk = dd.getFullYear() + '-' + String(dd.getMonth() + 1).padStart(2, '0') + '-' + String(dd.getDate()).padStart(2, '0'); if ((sp.stats[kk] || 0) > 0) streak++; else if (k === 0) continue; else break; }
    $('#spStreak').textContent = '连续 ' + streak + ' 天';
    var tm = sp.stats[today()] || 0; $('#spToday').textContent = sp.rounds + ' 轮 · ' + tm + ' 分钟';
  }
  function spRecordSession(mins) {
    if (mins <= 0) return; var d = today(); sp.stats[d] = (sp.stats[d] || 0) + mins; lsSet('fc.lab.spaceStats', sp.stats); var ss = lsGet('fc.lab.spaceSessions', {}); ss[d] = (ss[d] || 0) + 1; lsSet('fc.lab.spaceSessions', ss); sp.rounds = ss[d]; spRenderStats();
  }
  function spTick() {
    if (!sp.running) return; var now = Date.now(); var dt = Math.min(2, (now - sp.lastTick) / 1000); sp.lastTick = now; sp.remain = Math.max(0, sp.remain - dt);
    if (sp.sleepEnd) { var left = (sp.sleepEnd - now) / 1000; if (left <= 0) { sp.sleepEnd = 0; spStopTimer(false); setMsg('spMsg', '睡眠定时到：环境声已渐出并暂停。'); } else if (left < 8 && sp.active) { sp.master.gain.setTargetAtTime(clamp(left / 8, 0, 1) * 0.9, ac().currentTime, 0.2); } }
    spRenderTime();
    if (sp.remain <= 0) {
      var mins = Math.round(sp.total / 60); if (sp.mode === 'focus') { spRecordSession(mins); sp.rounds = (lsGet('fc.lab.spaceSessions', {})[today()] || 0); }
      sp.running = false; clearInterval(sp.timer); sp.timer = 0; sp.mode = 'rest'; sp.total = 300; sp.remain = 300; spRenderTime(); spRenderStats();
      setMsg('spMsg', '完成一轮专注！已记录 ' + mins + ' 分钟，休息 5 分钟再继续。');
      if ($('#spAutoRelay').checked) spRelay(true);
    }
  }
  function spStopTimer(byUser) { sp.running = false; if (sp.timer) { clearInterval(sp.timer); sp.timer = 0; } spRenderTime(); }
  function spPauseAudio() { sp.running = false; if (sp.timer) { clearInterval(sp.timer); sp.timer = 0; } try { if (sp.active) { sp.master.gain.setTargetAtTime(0, ac().currentTime, 0.1); sp.active = false; sp.layers.forEach(function (l) { try { l.src.stop(); } catch (e) {} }); sp.layers = []; } } catch (e) {} }
  function spRelay(auto) {
    try {
      if (!window.App) { setMsg('spMsg', 'Fluid Cloud 播放器还没准备好，稍后再试。'); return; }
      var cur = App.current && App.current(); if (!cur) { setMsg('spMsg', 'Fluid Cloud 当前没有歌曲，先在主站播放一首再回来接力。'); return; }
      if (auto) { if (App.audio && App.audio.paused) { App.toggle && App.toggle(); } else { App.next && App.next(); } } else { if (App.audio && App.audio.paused) App.toggle && App.toggle(); }
      setMsg('spMsg', (auto ? '专注结束已接力播放：' : '已接力播放：') + (cur.name || 'Fluid Cloud 当前歌曲'));
    } catch (e) { setMsg('spMsg', '接力失败：' + (e && e.message ? e.message : e)); }
  }
  function spCustom() { var q = $('#spQuick').value; $('#spCustom').style.display = q === 'custom' ? '' : 'none'; if (q !== 'custom') { sp.total = Number(q) * 60; sp.remain = sp.total; sp.mode = 'focus'; spRenderTime(); } }
  function renderSpace() { spLoadState(); spRenderLayers(); spRenderPresets(); spRenderTasks(); spRenderStats(); spRenderTime(); var cur = null; try { cur = window.App && App.current && App.current(); } catch (e) {} $('#spRelayNow').textContent = cur && cur.name ? cur.name : 'Fluid Cloud 当前歌单'; }
  function initSpace() {
    sp.total = 1500; sp.remain = 1500; spRenderLayers(); spRenderPresets(); spLoadState(); spRenderTasks(); spRenderStats(); spRenderTime();
    $('#spMainBtn').addEventListener('click', function () {
      if (sp.running) { spStopTimer(true); setMsg('spMsg', '专注已暂停，点「开始专注」继续。'); return; }
      try { spInitAudio(); ac().resume(); sp.master.gain.setTargetAtTime(0.9, ac().currentTime, 0.2); } catch (e) {}
      if (sp.remain <= 0) sp.remain = sp.total; sp.running = true; sp.lastTick = Date.now(); clearInterval(sp.timer); sp.timer = setInterval(spTick, 500); spRenderTime(); setMsg('spMsg', '专注开始：' + sp.remain / 60 + ' 分钟 · ' + sp.preset);
    });
    $('#spReset').addEventListener('click', function () { spStopTimer(true); sp.mode = 'focus'; sp.remain = sp.total; sp.sleepEnd = 0; spRenderTime(); });
    $('#spQuick').addEventListener('change', spCustom); $('#spCustom').addEventListener('input', function () { var m = clamp(Number(this.value) || 25, 1, 180); sp.total = m * 60; sp.remain = sp.total; sp.mode = 'focus'; spRenderTime(); });
    $('#spTaskAdd').addEventListener('click', spAddTask); $('#spTaskInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') spAddTask(); });
    $('#spSleep').addEventListener('change', function () { var m = Number(this.value); if (!m) { sp.sleepEnd = 0; setMsg('spMsg', '睡眠定时已关闭'); return; } sp.sleepEnd = Date.now() + m * 60000; setMsg('spMsg', '睡眠定时已开启：' + m + ' 分钟后音量渐出并暂停。'); });
    $('#spSavePreset').addEventListener('click', function () { var name = '我的场景 ' + (sp.customPresets.length + 1); sp.customPresets.push({ name: name, gains: sp.gains.slice() }); lsSet('fc.lab.spacePresets', sp.customPresets); sp.preset = name; spRenderPresets(); spRenderTime(); toast('已保存场景：' + name); });
    $('#spSharePreset').addEventListener('click', function () { var data = JSON.stringify({ preset: sp.preset, gains: sp.gains }); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(data).then(function () { toast('场景参数已复制'); }, function () { toast(data); }); else { toast(data); } });
    $('#spAutoRelay').addEventListener('change', function () { setMsg('spMsg', this.checked ? '已开启：专注结束后自动接力 Fluid Cloud 当前歌单。' : '已关闭自动接力。'); });
    $('#spRelayStart').addEventListener('click', function () { spRelay(false); }); $('#spRelayNext').addEventListener('click', function () { try { if (window.App && App.next) App.next(); toast('已切到下一首'); } catch (e) {} });
  }

  /* ================================================================
     04 FLUID REMIX
     ================================================================ */
  var RM_STYLES = {
    lofi: { name: 'Lo-Fi 卧室', bpm: 88, pad: 0.5, drums: 0.65, swing: 0.26, cut: 650, arp: 0.25 },
    tropical: { name: 'Tropical', bpm: 100, pad: 0.45, drums: 0.8, swing: 0.12, cut: 1100, arp: 0.55 },
    club: { name: '夜店', bpm: 124, pad: 0.36, drums: 1.0, swing: 0, cut: 1900, arp: 0.42 },
    piano: { name: '钢琴', bpm: 76, pad: 0.72, drums: 0.28, swing: 0.14, cut: 1400, arp: 0.35 },
    guofeng: { name: '国风', bpm: 84, pad: 0.55, drums: 0.48, swing: 0.18, cut: 980, arp: 0.62 },
    custom: { name: '自定义', bpm: 110, pad: 0.45, drums: 0.78, swing: 0.1, cut: 1300, arp: 0.45 }
  };
  var RM_CHORDS = {
    lofi: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 66]],
    tropical: [[53, 57, 60, 64], [55, 59, 62, 66], [57, 60, 64, 67], [50, 54, 57, 61]],
    club: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 66], [48, 52, 55, 59]],
    piano: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 54, 57, 60], [48, 52, 55, 59]],
    guofeng: [[50, 53, 57, 60], [48, 52, 55, 58], [45, 48, 52, 55], [43, 47, 50, 54]],
    custom: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 66]]
  };
  var rm = { raw: null, name: '', sr: 48000, origBpm: 128, origKey: 'C minor', origKeyPC: 0, duration: 0, stems: null, levels: null, sections: [], style: 'lofi', variant: 0, variants: [null, null], seed: 1, playing: null, playingOrig: null, busy: false };
  function bioq(data, type, freq, sr, Q) {
    var w0 = 2 * Math.PI * freq / sr, cs = Math.cos(w0), al = Math.sin(w0) / (2 * (Q || 0.707)), b0, b1, b2, a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; } else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; } else { b0 = al; b1 = 0; b2 = -al; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; var x1 = 0, x2 = 0, y1 = 0, y2 = 0, out = new Float32Array(data.length);
    for (var i = 0; i < data.length; i++) { var x = data[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y; }
    return out;
  }
  function rmStereo(c, l, r) { var b = c.createBuffer(2, l.length, c.sampleRate); b.copyToChannel(l, 0); b.copyToChannel(r, 1); return b; }
  function rmToMono(buf) { var n = buf.length, ch = buf.numberOfChannels, L = buf.getChannelData(0), R = ch > 1 ? buf.getChannelData(1) : L, m = new Float32Array(n); for (var i = 0; i < n; i++) m[i] = (L[i] + R[i]) * 0.5; return { mid: m, L: L, R: R }; }
  function rmAnalyze(buf) {
    var sr = buf.sampleRate, m = rmToMono(buf), mid = m.mid, dur = buf.duration;
    // BPM：包络自相关
    var hop = 512, envLen = Math.min(Math.floor(mid.length / hop), Math.floor(sr * 45 / hop)); var env = new Float32Array(envLen);
    for (var i = 0; i < envLen; i++) { var s = 0, st = i * hop; for (var j = 0; j < hop; j++) { var v = mid[st + j] || 0; s += v * v; } env[i] = Math.sqrt(s / hop); }
    var prev = env[0], onset = new Float32Array(envLen); for (var i2 = 1; i2 < envLen; i2++) { onset[i2] = Math.max(0, env[i2] - prev); prev = env[i2]; }
    var fps = sr / hop, minLag = Math.floor(fps * 60 / 180), maxLag = Math.floor(fps * 60 / 55), bestLag = minLag, bestV = -1;
    for (var lag = minLag; lag <= Math.min(maxLag, envLen >> 1); lag++) { var sum = 0, cnt = 0; for (var k = 0; k + lag < envLen; k++) { sum += onset[k] * onset[k + lag]; cnt++; } var val = sum / Math.max(1, cnt); if (val > bestV) { bestV = val; bestLag = lag; } }
    var bpm = fps * 60 / bestLag; while (bpm < 80) bpm *= 2; while (bpm > 180) bpm /= 2;
    // KEY：Goertzel 色度
    var chroma = new Float32Array(12); var blocks = Math.min(10, Math.max(1, Math.floor(mid.length / 8192)));
    for (var bi = 0; bi < blocks; bi++) { var start = Math.floor(bi * (mid.length - 8192) / Math.max(1, blocks)); var N = 8192; for (var pc = 0; pc < 12; pc++) { var total = 0; for (var o = 0; o < 3; o++) { var midi = 48 + pc + o * 12, f = 440 * Math.pow(2, (midi - 69) / 12), w = 2 * Math.PI * f / sr, coeff = 2 * Math.cos(w), s1 = 0, s2 = 0; for (var k2 = 0; k2 < N; k2++) { var x = (mid[start + k2] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * k2 / N)); var s3 = x + coeff * s1 - s2; s2 = s1; s1 = s3; } total += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2)); } chroma[pc] += total; } }
    var major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    var best = -1e9, bestPC = 0, bestMode = 'major'; for (var root = 0; root < 12; root++) { [['major', major], ['minor', minor]].forEach(function (md) { var sc = 0; for (var n2 = 0; n2 < 12; n2++) sc += chroma[(root + n2) % 12] * md[1][n2]; if (sc > best) { best = sc; bestPC = root; bestMode = md[0]; } }); }
    var names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; var keyName = names[bestPC] + (bestMode === 'minor' ? ' minor' : ' major');
    // Camelot
    var camel = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B']; var camelMin = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A']; var camelot = bestMode === 'minor' ? camelMin[bestPC] : camel[bestPC];
    // sections
    var secs = [], labels = ['前奏', '主歌', '副歌', '桥段', '尾奏'], ed = [0.10, 0.35, 0.60, 0.76, 1];
    var rmsAll = 0; for (var i3 = 0; i3 < mid.length; i3 += 50) rmsAll += mid[i3] * mid[i3]; rmsAll = Math.sqrt(rmsAll / Math.ceil(mid.length / 50));
    var startP = 0; labels.forEach(function (lab, i4) { var end = ed[i4], a = Math.floor(startP * fmtDur(dur, mid.length, sr, true) * 0), s0 = Math.floor(dur * startP * sr), s1 = Math.floor(dur * end * sr); var ss = 0, cc = 0; for (var q = s0; q < s1; q += 60) { var vv = mid[q] || 0; ss += vv * vv; cc++; } var r = Math.sqrt(ss / Math.max(1, cc)); secs.push({ label: lab, start: startP * dur, end: end * dur, rms: r }); startP = end; });
    var mn = Math.min.apply(null, secs.map(function (s) { return s.rms; })) || 1, mx = Math.max.apply(null, secs.map(function (s) { return s.rms; })) || 1; secs.forEach(function (s) { s.rel = (s.rms - mn) / Math.max(1e-5, mx - mn); });
    return { bpm: Math.round(clamp(bpm, 55, 180)), keyName: keyName, keyPC: bestPC, mode: bestMode, camelot: camelot, rms: rmsAll, sections: secs };
  }
  function fmtDur(d, len, sr, noop) { return d; }
  function rmSplit(buf) {
    var sr = buf.sampleRate, mo = rmToMono(buf), L = mo.L, R = mo.R, mid = mo.mid, n = mid.length;
    var lp = bioq(mid, 'lp', 130, sr, 0.75), bassMono = lp;
    var hpR = new Float32Array(n); for (var i = 0; i < n; i++) hpR[i] = mid[i] - lp[i];
    var hi = bioq(mid, 'hp', 220, sr, 0.7), vlp = bioq(hi, 'lp', 4200, sr, 0.8); var vocalMono = vlp;
    var h2 = bioq(mid, 'hp', 1400, sr, 0.8); var env = 0, th = 0; for (var i2 = 0; i2 < n; i2 += 10) th += Math.abs(h2[i2]); th = (th / (n / 10)) * 1.25; var drumMono = new Float32Array(n);
    for (var i3 = 0; i3 < n; i3++) { var a = Math.abs(h2[i3]); env = a > env ? env * 0.55 + a * 0.45 : env * 0.9992 + a * 0.0008; var gate = clamp(env / Math.max(1e-4, th), 0, 1.5); drumMono[i3] = h2[i3] * gate * 1.35; }
    var oL = new Float32Array(n), oR = new Float32Array(n); for (var i4 = 0; i4 < n; i4++) { var base = bassMono[i4] + vocalMono[i4] + drumMono[i4]; oL[i4] = L[i4] - base; oR[i4] = R[i4] - base; }
    var c = ac();
    var stems = { vocal: rmStereo(c, vocalMono, vocalMono), drums: rmStereo(c, drumMono, drumMono), bass: rmStereo(c, bassMono, bassMono), other: rmStereo(c, oL, oR) };
    function rmsOf(x) { var s = 0; for (var k = 0; k < n; k += 25) s += x[k] * x[k]; return Math.sqrt(s / Math.ceil(n / 25)); }
    return { stems: stems, levels: { vocal: rmsOf(vocalMono), drums: rmsOf(drumMono), bass: rmsOf(bassMono), other: rmsOf(oL) } };
  }
  function rmGenerateBuffer(styleKey, opts) {
    var src = rm.stems ? rm.stems.vocal : null; var dur = opts.duration || rm.duration || 10; var sr = rm.sr; var c = ac(); var len = Math.floor(dur * sr); var out = c.createBuffer(2, len, sr), OL = out.getChannelData(0), OR = out.getChannelData(1);
    var st = RM_STYLES[styleKey] || RM_STYLES.lofi; var bpm = opts.bpm || st.bpm, spb = 60 / bpm, six = spb / 4, root = 57 + (opts.keyPC - 9 + (opts.trans || 0) + 120) % 12; if (opts.keyPC == null) root = 57 + (opts.trans || 0);
    var prog = (RM_CHORDS[styleKey] || RM_CHORDS.lofi).map(function (ch) { return ch.map(function (n) { return n + (root - 57); }); });
    var strength = (opts.strength == null ? 68 : opts.strength) / 100, keep = opts.keepVocal !== false && opts.vocalGain !== 0; var vocalGain = (opts.vocalGain == null ? 90 : opts.vocalGain) / 100; var seed = opts.seed || 0;
    var vdata = src ? src.getChannelData(0) : null; var rate = (bpm / (rm.origBpm || bpm)) * Math.pow(2, (opts.trans || 0) / 12) * 0.5; // 小幅变调变速
    if (opts.trans && Math.abs(opts.trans) > 0) rate = (bpm / (rm.origBpm || bpm)) * Math.pow(2, opts.trans / 12); else rate = bpm / (rm.origBpm || bpm);
    var drumsOn = st.drums * (strength * 0.7 + 0.3), padOn = st.pad * (0.5 + strength * 0.5), arpOn = st.arp * strength, swing = st.swing;
    var chordIdx = 0, noiseSeed = 0;
    function noise() { noiseSeed = (noiseSeed * 16807 + 12345) & 0x7fffffff; return (noiseSeed / 0x7fffffff) * 2 - 1; }
    for (var i = 0; i < len; i++) {
      var t = i / sr, beat = t / spb, bi = Math.floor(beat), bp = beat - bi, beatInBar = bi % 4, bar = Math.floor(bi / 4) % 4; var chord = prog[(bar + (seed % 2)) % 4];
      var sw = (bi % 2 === 1) ? swing * spb * 0.18 : 0; var bs = (t - sw) / spb; var bp2 = bs - Math.floor(bs);
      var kick = 0; if (bp < 0.26) { var kt = bp * spb; kick = Math.sin(2 * Math.PI * (46 * kt + 58 * (1 - Math.exp(-kt * 24)) / 24)) * Math.exp(-kt * 16) * 0.68 * drumsOn; }
      var snare = 0; if ((beatInBar === 1 || beatInBar === 3) && bp < 0.2) snare = noise() * Math.exp(-bp * 20) * 0.25 * drumsOn;
      var hat = 0; if ((bi % 2 === 0 || opts.fill) && bp < 0.07) { var hh = noise(); hat = (hh - (opts._lastNz || 0)) * Math.exp(-bp * 52) * 0.085 * drumsOn; opts._lastNz = hh; }
      if (opts.fill && Math.floor((t / six) % 8) === 7) { var hp2 = (t / six) % 1; if (hp2 < 0.5) snare += noise() * Math.exp(-hp2 * 12) * 0.1 * drumsOn; }
      var bass = 0; if (bp < 0.85) { var bf = NOTE_FREQ[chord[0] - 24] || 55; bass = (Math.sin(2 * Math.PI * bf * t) + 0.25 * Math.sin(4 * Math.PI * bf * t)) * 0.26 * padOn; }
      var pad = 0; for (var q = 0; q < chord.length; q++) { var pf = NOTE_FREQ[chord[q]]; pad += Math.sin(2 * Math.PI * pf * t + q * 0.7 + seed) * 0.085; } pad *= padOn * (0.8 + 0.2 * Math.sin(2 * Math.PI * t / (spb * 16)));
      var step = Math.floor((t + sw) / six), arpN = chord[(step + seed) % chord.length] + 12 * (1 + ((step + seed) % 3 === 0 ? 1 : 0)); var ap = ((t + sw) / six) % 1; var arp = Math.sin(2 * Math.PI * NOTE_FREQ[arpN] * t) * Math.exp(-ap * 3.5) * 0.14 * arpOn;
      if (styleKey === 'piano') { arp = (Math.sin(2 * Math.PI * NOTE_FREQ[arpN] * t) + 0.35 * Math.sin(4 * Math.PI * NOTE_FREQ[arpN] * t) + 0.15 * Math.sin(6 * Math.PI * NOTE_FREQ[arpN] * t)) * Math.exp(-ap * 2.2) * 0.12 * (0.5 + strength); }
      if (styleKey === 'guofeng') { pad += Math.sin(2 * Math.PI * NOTE_FREQ[chord[q % chord.length] + 12] * t) * 0.04; }
      var v = kick + snare + hat + bass + pad + arp;
      // vocal layer (local stem) with variable rate
      if (vdata && keep) { var vi = t * sr * rate; if (vi >= 0 && vi < vdata.length - 1) { var i0 = Math.floor(vi), fr = vi - i0; v += (vdata[i0] * (1 - fr) + vdata[i0 + 1] * fr) * vocalGain * 0.95; } }
      // original other stem if no vocal keep? add nothing
      var side = Math.sin(2 * Math.PI * NOTE_FREQ[chord[0] + 19] * t + seed) * 0.045 * padOn;
      OL[i] = clamp(v * 0.82 + side, -1, 1); OR[i] = clamp(v * 0.82 - side, -1, 1);
    }
    return out;
  }
  function rmUpdateControls() {
    var st = RM_STYLES[rm.style]; $('#rmStrengthV').textContent = $('#rmStrength').value + '%'; $('#rmBpmV').textContent = $('#rmBpm').value; $('#rmTransV').textContent = (+$('#rmTrans').value) + ' st'; $('#rmVocalV').textContent = $('#rmVocal').value + '%';
    $$('.rm-style', ov).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-style') === rm.style); });
    var st2 = RM_STYLES[rm.style]; var nm = (st2.name + ' ' + $('#rmBpm').value + ' BPM'); if ($('#rmVarName' + rm.variant)) $('#rmVarName' + rm.variant).textContent = nm;
  }
  function rmFillWave(id, seed) { var el = $('#' + id); if (!el) return; el.innerHTML = ''; for (var i = 0; i < 28; i++) { var b = document.createElement('i'); b.style.height = (Math.abs(Math.sin(i * 0.7 + seed)) * 65 + Math.abs(Math.cos(i * 0.3 + seed)) * 30 + 5) + '%'; el.appendChild(b); } }
  function rmRenderMeta() {
    $('#rmName').textContent = rm.name || '还没有导入音频'; $('#rmSub').textContent = rm.raw ? ('本地 · ' + (rm.sr ? (rm.sr / 1000).toFixed(1) + ' kHz' : '') + ' · 已授权用于本地改编') : '选择本地 WAV / MP3，或先用演示音频';
    $('#rmMetaBpm').textContent = rm.raw ? rm.origBpm : '—'; $('#rmMetaKey').textContent = rm.raw ? rm.origKey.replace(' minor', 'm').replace(' major', '') : '—'; $('#rmMetaDur').textContent = rm.raw ? fmtT(rm.duration) : '—';
    $('#rmLicense').textContent = rm.raw ? '已确认本地 / 授权' : '本地 / 已授权';
    if (rm.sections.length) $('#rmSections').innerHTML = rm.sections.map(function (s) { return '<div style="display:flex;gap:6px;justify-content:space-between"><span>' + s.label + ' · ' + fmtT(s.start) + '–' + fmtT(s.end) + '</span><span style="opacity:.55">能量 ' + Math.round(s.rel * 100) + '%</span></div>'; }).join(''); $('#rmSecState').textContent = rm.sections.length ? '5 段' : '—';
  }
  async function rmLoadBuffer(buf, name) {
    rm.busy = true; rm.raw = buf; rm.name = name; rm.sr = buf.sampleRate; rm.duration = buf.duration; rm.stems = null; rm.variants = [null, null]; $('#rmProg').style.width = '8%'; $('#rmMsg').textContent = '正在分析 BPM / 调性 / 段落…'; $('#rmStemState').textContent = '分析中'; $('#rmExport').disabled = true;
    await tick(40); var an; try { an = rmAnalyze(buf); } catch (e) { an = { bpm: 120, keyName: 'C major', keyPC: 0, mode: 'major', camelot: '8B', sections: [] }; }
    rm.origBpm = an.bpm; rm.origKey = an.keyName; rm.origKeyPC = an.keyPC; rm.sections = an.sections; $('#rmProg').style.width = '24%'; rmRenderMeta();
    $('#rmMsg').textContent = '正在拆轨（本地 DSP 近似）…'; await tick(40);
    var sp; try { sp = rmSplit(buf); } catch (e) { sp = null; }
    if (sp) { rm.stems = sp.stems; rm.levels = sp.levels; var mxL = Math.max.apply(null, Object.values(sp.levels)) || 1; Object.keys(sp.levels).forEach(function (k) { var map = { vocal: 'V', drums: 'D', bass: 'B', other: 'O' }; $('#rmSt' + map[k]).textContent = Math.round(sp.levels[k] * 100) / 100; $('#rmBar' + map[k]).style.width = clamp((sp.levels[k] / mxL) * 100, 6, 100) + '%'; }); $('#rmStemState').textContent = '4 / 4 完成'; }
    $('#rmProg').style.width = '100%'; $('#rmMsg').textContent = '分析完成：' + rm.origBpm + ' BPM · ' + rm.origKey + ' · ' + (rm.sections.length ? '5 段' : '段落未知') + '。选择风格后点「生成改编曲」。'; rm.busy = false; rmUpdateControls(); rmRenderMeta();
  }
  async function rmLoadFile(file) {
    if (!file) return; $('#rmMsg').textContent = '正在解码 ' + file.name + '…';
    try { var ab = await file.arrayBuffer(); var buf = await ac().decodeAudioData(ab.slice(0)); await rmLoadBuffer(buf, file.name.replace(/\.[^.]+$/, '')); }
    catch (e) { $('#rmMsg').textContent = '解码失败：' + (e && e.message ? e.message : e) + '。请换 WAV / MP3 文件。'; }
  }
  async function rmDemo() {
    var c = ac(); var buf = renderDemoTrack(c, 128, 0); rm.origKeyPC = 9; await rmLoadBuffer(buf, '演示音频 · 霓虹失重'); rm.origKey = 'A minor'; rm.origBpm = 128; rmRenderMeta();
  }
  async function rmGenerate(reVariant) {
    if (rm.busy) return; if (!rm.raw) { toast('先导入音频或用演示音频'); return; }
    rm.busy = true; $('#rmExport').disabled = true; $('#rmProg').style.width = '30%'; $('#rmMsg').textContent = 'AI 改编渲染中（本机合成 + 人声叠层）…'; await tick(50);
    try {
      var st = rm.style, sn = RM_STYLES[st]; if (rm.style !== 'custom') $('#rmBpm').value = sn.bpm; var bpm = Number($('#rmBpm').value) || 100, trans = Number($('#rmTrans').value) || 0, strength = Number($('#rmStrength').value), vocalGain = Number($('#rmVocal').value), keep = $('#rmKeep').checked, fill = $('#rmFill').checked;
      var dur = Math.min(rm.duration, 240); if (dur < 4) dur = 4;
      for (var v = 0; v < 2; v++) {
        var seed = rm.seed + v + (reVariant ? 3 : 0);
        var buf = rmGenerateBuffer(st, { duration: dur, bpm: bpm + (v === 1 ? 6 : 0), trans: trans, keyPC: rm.origKeyPC, strength: strength, vocalGain: vocalGain, keepVocal: keep, fill: fill, seed: seed });
        rm.variants[v] = { buffer: buf, name: (sn.name + ' ' + (bpm + (v === 1 ? 6 : 0)) + ' BPM · 方案 ' + (v ? 'B' : 'A')), bpm: bpm + (v === 1 ? 6 : 0), style: st, seed: seed, trans: trans, strength: strength, vocalGain: vocalGain };
        $('#rmVarName' + v).textContent = sn.name + ' ' + (bpm + (v === 1 ? 6 : 0)) + ' BPM'; rmFillWave('rmVarWave' + v, v + 1 + rm.seed); $('#rmProg').style.width = (v === 0 ? 60 : 96) + '%'; await tick(30);
      }
      rm.variant = 0; $$('.rm-var', ov).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === '0'); }); $('#rmExport').disabled = false; rm.varSel = true;
      $('#rmMsg').innerHTML = '<b>已生成 A / B 两个方案。</b> A：' + esc(rm.variants[0].name) + '；B：' + esc(rm.variants[1].name) + '。点「试听当前方案」，或下载 FL Studio 工程包。';
      $('#rmPkgSub').textContent = 'Stems WAV ' + Math.round(rm.sr / 1000) + 'k · ' + dur.toFixed(0) + 's · MIDI 3 轨 · session.json'; rmSaveHistory();
    } catch (e) { $('#rmMsg').textContent = '生成失败：' + (e && e.message ? e.message : e); }
    $('#rmProg').style.width = '100%'; rm.busy = false;
  }
  function rmStop() { try { if (rm.playing) { rm.playing.stop(); rm.playing = null; } if (rm.playingOrig) { rm.playingOrig.stop(); rm.playingOrig = null; } } catch (e) {} }
  function rmPlay(v) {
    rmStop(); var item = rm.variants[v == null ? rm.variant : v]; var buf = item ? item.buffer : null; if (!buf) { if (rm.raw) buf = rm.raw; else { toast('先生成改编曲或导入音频'); return; } }
    try { var c = ac(); var src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination); src.start(); rm.playing = src; src.onended = function () { rm.playing = null; }; } catch (e) { $('#rmMsg').textContent = '试听失败：' + e.message; }
  }
  function rmPlayOrig() { rmStop(); if (!rm.raw) { toast('先导入音频或用演示音频'); return; } try { var c = ac(); var src = c.createBufferSource(); src.buffer = rm.raw; src.connect(c.destination); src.start(); rm.playingOrig = src; } catch (e) {} }
  function rmBuildMidi() {
    var bpm = (rm.variants[rm.variant] || {}).bpm || Number($('#rmBpm').value) || 100, st = rm.style, prog = RM_CHORDS[st] || RM_CHORDS.lofi, trans = rm.variants[rm.variant] ? rm.variants[rm.variant].trans : 0, root = 57 + ((rm.origKeyPC - 9 + trans + 120) % 12);
    var chord = [], bass = [], drums = [], beats = Math.ceil(Math.min(rm.duration, 240) / (60 / bpm));
    for (var bar = 0; bar * 4 < beats; bar++) { var ch = prog[bar % 4].map(function (n) { return n + (root - 57); }); ch.forEach(function (n) { chord.push({ t: bar * 4, dur: 3.8, n: n, v: 80 }); }); bass.push({ t: bar * 4, dur: 1, n: ch[0] - 24, v: 100 }, { t: bar * 4 + 2, dur: 1, n: ch[0] - 24, v: 88 }); for (var q = 0; q < 8; q++) drums.push({ t: bar * 4 + q * 0.5, dur: 0.12, n: q % 4 === 0 ? 36 : (q % 4 === 2 ? 38 : 42), v: q % 4 === 0 ? 112 : 82 }); }
    return { chords: midiEncode(bpm, [{ channel: 0, program: 4, notes: chord }]), bass: midiEncode(bpm, [{ channel: 1, program: 38, notes: bass }]), drums: midiEncode(bpm, [{ channel: 9, notes: drums }]) };
  }
  function rmClip(buf, sec) { if (buf.duration <= sec + 0.05) return buf; var sr = buf.sampleRate, len = Math.floor(sec * sr), ch = buf.numberOfChannels, out = ac().createBuffer(ch, len, sr); for (var c = 0; c < ch; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(0, len)); return out; }
  async function rmExport() {
    if (!rm.raw) { toast('先导入音频并生成改编曲'); return; } if (!rm.variants[0]) { await rmGenerate(false); } if (!rm.variants[0]) return;
    try {
      $('#rmExportMsg').textContent = '正在打包 FL Studio 工程包（WAV / MIDI / JSON）…'; $('#rmProg').style.width = '20%'; await tick(30);
      var files = [], base = (rm.name || 'FluidRemix').replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 30); var c = ac();
      var stems = rm.stems || rmSplit(rm.raw).stems;
      var clipSec = 120, fullDur = rm.duration || rm.raw.duration, trimmed = fullDur > clipSec + 0.05;
      for (var k of ['vocal', 'drums', 'bass', 'other']) { files.push({ name: 'Stems/' + k + '.wav', u8: new Uint8Array(await wavEncode(rmClip(stems[k], clipSec)).arrayBuffer()) }); }
      $('#rmProg').style.width = '48%'; await tick(20);
      var curV = rm.variants[rm.variant] || rm.variants[0]; files.push({ name: 'Remix.wav', u8: new Uint8Array(await wavEncode(rmClip(curV.buffer, clipSec)).arrayBuffer()) });
      var mids = rmBuildMidi(); files.push({ name: 'MIDI/chords.mid', u8: mids.chords }, { name: 'MIDI/bass.mid', u8: mids.bass }, { name: 'MIDI/drums.mid', u8: mids.drums });
      var session = { app: 'Fluid Remix', version: '18', source: rm.name, sourceBpm: rm.origBpm, sourceKey: rm.origKey, remix: { style: rm.style, styleName: RM_STYLES[rm.style].name, variant: rm.variant ? 'B' : 'A', bpm: curV.bpm, transpose: curV.trans, strength: curV.strength, vocalGain: curV.vocalGain, keepVocal: $('#rmKeep').checked }, sections: rm.sections, clipSeconds: Math.min(fullDur, clipSec), fullDuration: fullDur, trimmed: trimmed, files: files.map(function (f) { return f.name; }), flStudio: 'Import Stems WAV into Playlist; MIDI into Channel Rack; BPM/key in this file. No .flp generated.', generatedAt: new Date().toISOString() };
      files.push({ name: 'session.json', u8: textU8(JSON.stringify(session, null, 2)) });
      var zip = zipStore(files); $('#rmProg').style.width = '100%'; downloadBlob(zip, 'FluidRemix-' + base + '.zip'); $('#rmExportMsg').textContent = 'FL Studio 工程包已下载：Stems 4 轨 + Remix.wav + 3 个 MIDI + session.json。' + (trimmed ? '（音频超过 2:00，工程包已自动截取前 2:00 以保护本机内存；完整时长可调低强度后分段使用。）' : '') + '解压后直接拖进 FL Studio。'; toast('FL Studio 工程包已导出');
    } catch (e) { $('#rmExportMsg').textContent = '导出失败：' + (e && e.message ? e.message : e); }
  }
  function rmHistoryKey() { return 'fc.lab.remixHistory'; }
  function rmSaveHistory() {
    var h = lsGet(rmHistoryKey(), []); h.unshift({ name: rm.name, style: RM_STYLES[rm.style].name, bpm: (rm.variants[0] || {}).bpm, trans: Number($('#rmTrans').value), strength: Number($('#rmStrength').value), key: rm.origKey, at: today() }); h = h.slice(0, 6); lsSet(rmHistoryKey(), h); renderRemixHistory();
  }
  function renderRemixHistory() {
    var el = $('#rmHistory'); if (!el) return; var h = lsGet(rmHistoryKey(), []); $('#rmHistCount').textContent = h.length;
    el.innerHTML = h.length ? h.map(function (x, i) { return '<div class="rm-hrow"><span>' + esc(x.name) + ' · ' + esc(x.style) + ' ' + x.bpm + '</span><button class="lab-btn small" data-rh="' + i + '">回填</button></div>'; }).join('') : '<div class="lab-msg">还没有历史版本。</div>';
    el.onclick = function (e) { var b = e.target.closest('[data-rh]'); if (!b) return; var x = h[Number(b.getAttribute('data-rh'))]; if (!x) return; rm.style = Object.keys(RM_STYLES).find(function (k) { return RM_STYLES[k].name === x.style; }) || rm.style; $('#rmBpm').value = x.bpm || 100; $('#rmTrans').value = x.trans || 0; $('#rmStrength').value = x.strength || 68; rmUpdateControls(); toast('已回填上一版参数，点生成即可复现'); };
  }
  function initRemix() {
    $('#rmPick').addEventListener('click', function () { $('#rmFile').click(); }); $('#rmFile').addEventListener('change', function (e) { rmLoadFile(e.target.files[0]); });
    $('#rmDemo').addEventListener('click', rmDemo); $('#rmStyles').addEventListener('click', function (e) { var b = e.target.closest('.rm-style'); if (!b) return; rm.style = b.getAttribute('data-style'); var st = RM_STYLES[rm.style]; $('#rmBpm').value = st.bpm; rmUpdateControls(); });
    ['rmStrength', 'rmBpm', 'rmTrans', 'rmVocal'].forEach(function (id) { $('#' + id).addEventListener('input', rmUpdateControls); });
    $('#rmGen').addEventListener('click', function () { rmGenerate(false); }); $('#rmRegen').addEventListener('click', function () { if (!rm.raw) { toast('先导入音频'); return; } rm.seed += 3; rmGenerate(true); });
    $('#rmVars').addEventListener('click', function (e) { var b = e.target.closest('.rm-var'); if (!b) return; var v = Number(b.getAttribute('data-v')); if (!rm.variants[v]) { toast('先生成改编曲'); return; } rm.variant = v; $$('.rm-var', ov).forEach(function (x) { x.classList.toggle('on', x === b); }); rmPlay(v); });
    $('#rmPlay').addEventListener('click', function () { rmPlay(rm.variant); }); $('#rmStop').addEventListener('click', rmStop); $('#rmPlayOrig').addEventListener('click', rmPlayOrig); $('#rmExport').addEventListener('click', rmExport);
    $('#rmVstWant').addEventListener('click', function () { lsSet('fc.lab.vstWant', { at: new Date().toISOString(), user: true }); this.textContent = '已登记 ✓'; this.disabled = true; $('#rmMsg').textContent = '已登记 VST3 / CLAP 插件桥意向（保存在本机）。当前可用：FL Studio 标准素材包导出。'; });
    $$('.rm-bar', ov).forEach(function () {});
    rmUpdateControls(); rmFillWave('rmVarWave0', 1); rmFillWave('rmVarWave1', 2); renderRemixHistory(); rmRenderMeta();
  }

  /* ================================================================
     05 FLUID JAM
     ================================================================ */
  var JAM_STYLES = { lofi: { bpm: 96, mode: 'A minor', chords: [['Am7', [57, 60, 64, 67]], ['Fmaj7', [53, 57, 60, 64]], ['C', [48, 52, 55, 59]], ['G', [55, 59, 62, 66]]] }, city: { bpm: 95, mode: 'C major', chords: [['Fmaj7', [53, 57, 60, 64]], ['Em7', [52, 55, 59, 62]], ['Dm7', [50, 53, 57, 60]], ['Cmaj7', [48, 52, 55, 59]]] }, house: { bpm: 122, mode: 'A minor', chords: [['Am7', [57, 60, 64, 67]], ['Fmaj7', [53, 57, 60, 64]], ['G', [55, 59, 62, 66]], ['C', [48, 52, 55, 59]]] }, trap: { bpm: 140, mode: 'A minor', chords: [['Am', [57, 60, 64]], ['C', [48, 52, 55]], ['F', [53, 57, 60]], ['E', [52, 56, 59]]] }, guofeng: { bpm: 84, mode: 'D minor', chords: [['Dm', [50, 53, 57]], ['G', [55, 59, 62]], ['Am', [57, 60, 64]], ['Em', [52, 55, 59]]] }, ambient: { bpm: 72, mode: 'C major', chords: [['Cmaj7', [48, 52, 55, 59]], ['Am7', [57, 60, 64, 67]], ['Fmaj7', [53, 57, 60, 64]], ['G6', [55, 59, 62, 64]]] } };
  var jam = { ctx: null, master: null, dest: null, playing: false, step: 0, bar: 0, nextT: 0, timer: 0, rec: null, recChunks: [], takes: [], playingTake: null, style: 'lofi', bpm: 96, swing: 0.58, metro: false, noise: null, layers: { kick: { on: true, mute: false }, snare: { on: true, mute: false }, hat: { on: true, mute: false }, keys: { on: true, mute: false }, bass: { on: true, mute: false }, fx: { on: true, mute: false } }, steps: { kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0], keys: [0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0] }, uiCells: [], raf: 0, queuedHits: [] };
  function jamCtx() { if (!jam.ctx) { jam.ctx = ac(); jam.master = jam.ctx.createGain(); jam.master.gain.value = 0.9; jam.master.connect(jam.ctx.destination); jam.dest = jam.ctx.createMediaStreamDestination(); jam.master.connect(jam.dest); jam.noise = noiseBuf(jam.ctx, 1, false); } return jam.ctx; }
  function jamTrigger(type, when, vel, chordNotes) {
    var c = jamCtx(); when = when || c.currentTime + 0.005; vel = vel == null ? 1 : vel; var ch = chordNotes || JAM_STYLES[jam.style].chords[0][1]; var now = when;
    function env(g, a, d, peak) { g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(peak, now + a); g.gain.exponentialRampToValueAtTime(0.0001, now + a + d); }
    function osc(t, freq, freqEnd, dur, peak, wf) { var o = c.createOscillator(); o.type = wf || 'sine'; o.frequency.setValueAtTime(freq, now); if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur); var g = c.createGain(); env(g, 0.004, dur, peak); o.connect(g); g.connect(jam.master); o.start(now); o.stop(now + dur + 0.08); }
    function nz(t, dur, peak, type, freq, q) { var s = c.createBufferSource(); s.buffer = jam.noise; s.loop = true; var f = c.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq || 1800; f.Q.value = q || 0.8; var g = c.createGain(); env(g, 0.002, dur, peak); s.connect(f); f.connect(g); g.connect(jam.master); s.start(now); s.stop(now + dur + 0.08); }
    try {
      if (type === 'kick') { if (jam.layers.kick.mute) return; osc(now, 145, 44, 0.28, 0.85 * vel, 'sine'); nz(now, 0.03, 0.12 * vel, 'lowpass', 300); }
      else if (type === 'snare') { if (jam.layers.snare.mute) return; nz(now, 0.19, 0.34 * vel, 'bandpass', 1900, 0.7); osc(now, 190, 120, 0.09, 0.18 * vel, 'triangle'); }
      else if (type === 'clap') { nz(now, 0.14, 0.26 * vel, 'bandpass', 1300, 1.2); nz(now + 0.022, 0.12, 0.2 * vel, 'bandpass', 1600, 1.2); }
      else if (type === 'hat') { if (jam.layers.hat.mute) return; nz(now, 0.055, 0.14 * vel, 'highpass', 7200, 0.6); }
      else if (type === 'keys') { if (jam.layers.keys.mute) return; ch.forEach(function (n, i) { var f = NOTE_FREQ[n] || 330; var o = c.createOscillator(); o.type = (jam.style === 'lofi' || jam.style === 'guofeng') ? 'triangle' : 'sawtooth'; o.frequency.value = f; var g = c.createGain(); var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = jam.style === 'house' ? 2600 : 1400; g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.065 * vel, now + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52 + i * 0.01); o.connect(lp); lp.connect(g); g.connect(jam.master); o.start(now); o.stop(now + 0.62); }); }
      else if (type === 'bass') { if (jam.layers.bass.mute) return; var bn = (ch[0] - 24); osc(now, NOTE_FREQ[bn] || 82, null, 0.32, 0.4 * vel, 'sawtooth'); var o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = NOTE_FREQ[bn] || 82; var g2 = c.createGain(); env(g2, 0.006, 0.3, 0.38 * vel); o2.connect(g2); g2.connect(jam.master); o2.start(now); o2.stop(now + 0.42); }
      else if (type === 'fx') { if (jam.layers.fx.mute) return; osc(now, 340, 1480, 0.26, 0.1 * vel, 'sine'); nz(now, 0.28, 0.08 * vel, 'highpass', 3000); }
      else if (type === 'vox') { nz(now, 0.3, 0.05 * vel, 'bandpass', 1100, 4); osc(now, 440, 660, 0.26, 0.08 * vel, 'sine'); }
    } catch (e) {}
  }
  function jamChord() { return JAM_STYLES[jam.style].chords[jam.bar % 4]; }
  function jamStyleSet(st) {
    jam.style = st; var s = JAM_STYLES[st]; jam.bpm = s.bpm; $('#jamBpm').value = s.bpm; $('#jamBpmTag').textContent = s.bpm + ' BPM · ' + s.mode; $$('.jam-chip', ov).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-style') === st); });
    $('#jamChords').innerHTML = s.chords.map(function (c, i) { return '<button class="jam-ch ' + (i === (jam.bar % 4) ? 'on' : '') + '" data-ch="' + i + '"><b>' + c[0] + '</b><small>第 ' + (i + 1) + ' 小节</small></button>'; }).join('');
    $('#jamCfg').textContent = s.chords.map(function (c) { return c[0]; }).join('–') + ' · ' + s.bpm + ' BPM · ' + s.mode;
    jamRenderLayers();
  }
  function jamRenderChords() { var s = JAM_STYLES[jam.style]; $$('.jam-ch', ov).forEach(function (b, i) { b.classList.toggle('on', i === (jam.bar % 4)); }); $('#jamChords').innerHTML = s.chords.map(function (c, i) { return '<button class="jam-ch ' + (i === (jam.bar % 4) ? 'on' : '') + '" data-ch="' + i + '"><b>' + c[0] + '</b><small>第 ' + (i + 1) + ' 小节</small></button>'; }).join(''); }
  function jamRenderLayers() { var names = { kick: 'Lo-Fi 鼓组 · Kick', snare: 'Snare / Clap', hat: 'Hat 律动', keys: 'AI 和弦 · ' + jamChord()[0], bass: 'Sub Bass 低音', fx: 'FX / Vox 点缀' }; var colors = { kick: '#b9ff5a', snare: '#ff5fa2', hat: '#6bb8ff', keys: '#ffc36b', bass: '#8c4dff', fx: '#5ff3d0' }; $('#jamLayers').innerHTML = Object.keys(names).map(function (k) { return '<div class="jam-layer"><span class="dot" style="background:' + colors[k] + '"></span><b>' + esc(names[k]) + '</b><button data-mute="' + k + '" class="' + (jam.layers[k].mute ? '' : 'on') + '">' + (jam.layers[k].mute ? 'M' : 'S') + '</button></div>'; }).join(''); }
  function jamRenderSeq() {
    var rows = [['kick', 'KICK'], ['snare', 'SNARE'], ['hat', 'HAT'], ['keys', 'KEYS']]; $('#jamSeq').innerHTML = rows.map(function (r) { return '<div class="jam-srow ' + r[0] + '"><span class="nm">' + r[1] + '</span><div class="jam-cells">' + jam.steps[r[0]].map(function (v, i) { return '<button class="jam-cell ' + (v ? 'on' : '') + '" data-row="' + r[0] + '" data-step="' + i + '"></button>'; }).join('') + '</div></div>'; }).join('');
    $$('.jam-cell', ov).forEach(function (b) { b.addEventListener('click', function () { var row = b.getAttribute('data-row'), i = Number(b.getAttribute('data-step')); jam.steps[row][i] = jam.steps[row][i] ? 0 : 1; b.classList.toggle('on', !!jam.steps[row][i]); }); });
  }
  function jamSchedule() {
    if (!jam.playing) return; var c = jamCtx(); var dur = 60 / jam.bpm / 4; var swing = jam.swing / 100 * 0.18;
    while (jam.nextT < c.currentTime + 0.12) {
      var st = jam.step, when = jam.nextT + (st % 2 ? dur * swing : 0), ch = jamChord()[1]; var step = st;
      Object.keys(jam.steps).forEach(function (row) { if (jam.steps[row][st]) jamTrigger(row, when, 0.95, ch); });
      if (jam.metro && st % 4 === 0) jamTrigger('hat', when, st === 0 ? 0.4 : 0.2);
      (function (s, w) {
        setTimeout(function () {
          if (!jam.playing) return;
          jam.step = (s + 1) % 16;
          if (jam.step === 0) { jam.bar = (jam.bar + 1) % 4; jamRenderChords(); jamRenderLayers(); }
          var cells = $$('.jam-cell', ov);
          cells.forEach(function (b) { b.classList.toggle('hit', Number(b.getAttribute('data-step')) === s); });
          $('#jamPos').textContent = '第 ' + (jam.bar + 1) + ' 小节 · 第 ' + (Math.floor(s / 4) + 1) + ' 拍';
        }, Math.max(0, (w - c.currentTime) * 1000));
      })(step, when);
      jam.nextT += dur; jam.step = (jam.step + 1) % 16;
    }
  }
  function jamPlayToggle() {
    var c = jamCtx(); try { c.resume(); } catch (e) {}
    if (jam.playing) { jamStop(false); return; }
    jam.playing = true; jam.nextT = c.currentTime + 0.06; jam.step = 0; jam.bar = 0; $('#jamPlay').textContent = '⏸'; clearInterval(jam.timer); jam.timer = setInterval(jamSchedule, 25); jamSchedule();
  }
  function jamStop(silent) {
    jam.playing = false; if (jam.timer) { clearInterval(jam.timer); jam.timer = 0; } var p = $('#jamPlay'); if (p) p.textContent = '▶';
    try { if (jam.rec && jam.rec.state === 'recording') jam.rec.stop(); } catch (e) {}
    if (jam.playingTake) { try { jam.playingTake.pause(); } catch (e) {} }
  }
  function jamRenderTakes() {
    $('#jamTakeCount').textContent = jam.takes.length + ' 条';
    $('#jamTakes').innerHTML = jam.takes.length ? jam.takes.map(function (t, i) { return '<div class="jam-take"><b>' + esc(t.name) + '</b><small>' + t.dur + 's · ' + t.layers + ' 层</small><button data-tp="' + i + '">▶</button><button data-td="' + i + '">下载</button></div>'; }).join('') : '<div class="lab-msg">点「录 Loop」开始边播边录，停止后出现在这里。</div>';
    var el = $('#jamTakes'); el.onclick = function (e) { var p = e.target.closest('[data-tp]'), d = e.target.closest('[data-td]'); if (p) { var t = jam.takes[Number(p.getAttribute('data-tp'))]; if (!t || !t.blob) return; if (jam.playingTake) jam.playingTake.pause(); jam.playingTake = new Audio(t.url); jam.playingTake.play().catch(function () {}); } if (d) { var t2 = jam.takes[Number(d.getAttribute('data-td'))]; if (t2 && t2.blob) downloadBlob(t2.blob, t2.name + '.webm'); } };
  }
  function jamRecToggle() {
    if (jam.rec && jam.rec.state === 'recording') { jam.rec.stop(); return; } var c = jamCtx(); try { c.resume(); } catch (e) {}
    if (!jam.playing) jamPlayToggle();
    try { jam.rec = new MediaRecorder(jam.dest.stream, { mimeType: MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm' }); } catch (e) { setMsg('jamMsg', '浏览器不支持录制：' + e.message); return; }
    jam.recChunks = []; jam.recStart = performance.now(); jam.rec.onDataAvailable = function (e) { if (e.data && e.data.size) jam.recChunks.push(e.data); };
    jam.rec.ondataavailable = function (e) { if (e.data && e.data.size) jam.recChunks.push(e.data); };
    jam.rec.onstop = function () { var blob = new Blob(jam.recChunks, { type: 'audio/webm' }); var take = { name: 'Take ' + String(jam.takes.length + 1).padStart(2, '0') + ' · 4 小节', dur: Math.round((performance.now() - jam.recStart) / 100) / 10, layers: Object.keys(jam.steps).filter(function (k) { return jam.steps[k].some(Boolean); }).length, blob: blob, url: URL.createObjectURL(blob) }; jam.takes.unshift(take); jam.takes = jam.takes.slice(0, 6); jamRenderTakes(); $('#jamRec').textContent = '● 录 Loop'; setMsg('jamMsg', '已录下 ' + take.name + '，可在右侧「RECENT TAKES」试听或下载。'); };
    jam.rec.start(); $('#jamRec').textContent = '■ 停止录制'; setMsg('jamMsg', '正在录制 Loop：继续点打击垫或切步进格，都会进入本次录音。');
  }
  function jamSynthOffline(octx, type, when, vel, chordNotes, noise) {
    var now = when; function env(g, a, d, peak) { g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(peak, now + a); g.gain.exponentialRampToValueAtTime(0.0001, now + a + d); }
    function osc(freq, freqEnd, dur, peak, wf) { var o = octx.createOscillator(); o.type = wf || 'sine'; o.frequency.setValueAtTime(freq, now); if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur); var g = octx.createGain(); env(g, 0.004, dur, peak); o.connect(g); g.connect(octx.destination); o.start(now); o.stop(now + dur + 0.08); }
    function nz(dur, peak, ft, freq, q) { var s = octx.createBufferSource(); s.buffer = noise; s.loop = true; var f = octx.createBiquadFilter(); f.type = ft; f.frequency.value = freq; f.Q.value = q || 0.8; var g = octx.createGain(); env(g, 0.002, dur, peak); s.connect(f); f.connect(g); g.connect(octx.destination); s.start(now); s.stop(now + dur + 0.08); }
    if (type === 'kick') { osc(145, 44, 0.28, 0.85 * vel, 'sine'); nz(0.03, 0.12 * vel, 'lowpass', 300); }
    else if (type === 'snare') { nz(0.19, 0.34 * vel, 'bandpass', 1900, 0.7); osc(190, 120, 0.09, 0.18 * vel, 'triangle'); }
    else if (type === 'hat') nz(0.055, 0.14 * vel, 'highpass', 7200, 0.6);
    else if (type === 'keys') chordNotes.forEach(function (n, i) { var o = octx.createOscillator(); o.type = 'triangle'; o.frequency.value = NOTE_FREQ[n] || 330; var lp = octx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; var g = octx.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.065 * vel, now + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.54); o.connect(lp); lp.connect(g); g.connect(octx.destination); o.start(now); o.stop(now + 0.64); });
    else if (type === 'bass') { var bn = chordNotes[0] - 24; var o = octx.createOscillator(); o.type = 'sine'; o.frequency.value = NOTE_FREQ[bn] || 82; var g = octx.createGain(); env(g, 0.006, 0.3, 0.42 * vel); o.connect(g); g.connect(octx.destination); o.start(now); o.stop(now + 0.42); }
  }
  async function jamRenderWav(only) {
    var sr = 44100, bpm = jam.bpm, spb = 60 / bpm, six = spb / 4, bars = 4, steps = bars * 16, dur = steps * six + 0.35; var oc = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, Math.ceil(dur * sr), sr); var nb = noiseBuf(oc, 1, false);
    for (var i = 0; i < steps; i++) {
      var st = i % 16, bar = Math.floor(i / 16), when = 0.08 + i * six + (st % 2 ? six * (jam.swing / 100 * 0.18) : 0), chord = JAM_STYLES[jam.style].chords[bar % 4][1];
      ['kick', 'snare', 'hat', 'keys'].forEach(function (row) { if (jam.steps[row][st] && (!only || only.indexOf(row) >= 0)) jamSynthOffline(oc, row, when, 0.95, chord, nb); });
      if (jam.steps.keys[st] && (!only || only.indexOf('bass') >= 0)) jamSynthOffline(oc, 'bass', when, 0.8, chord, nb);
    }
    return await oc.startRendering();
  }
  async function jamExport(kind) {
    try {
      setMsg('jamMsg', '正在渲染 4 小节 Loop（离线 WebAudio）…');
      var buf = await jamRenderWav(null), base = 'FluidJam-' + (JAM_STYLES[jam.style].chords[0][0]) + '-' + jam.bpm + 'BPM';
      if (kind === 'wav') { downloadBlob(wavEncode(buf), base + '.wav'); setMsg('jamMsg', 'Loop.wav 已导出：4 小节 · ' + jam.bpm + ' BPM · 16-bit 44.1k。'); return; }
      var drums = await jamRenderWav(['kick', 'snare', 'hat']); var harm = await jamRenderWav(['keys', 'bass']);
      var chordNotes = [], bassNotes = [], drumNotes = []; for (var bar = 0; bar < 4; bar++) { var ch = JAM_STYLES[jam.style].chords[bar][1]; ch.forEach(function (n) { chordNotes.push({ t: bar * 4, dur: 3.8, n: n, v: 78 }); }); bassNotes.push({ t: bar * 4, dur: 1, n: ch[0] - 24, v: 96 }); for (var s = 0; s < 16; s++) { var tt = bar * 4 + s / 4; if (jam.steps.kick[s]) drumNotes.push({ t: tt, dur: 0.1, n: 36, v: 110 }); if (jam.steps.snare[s]) drumNotes.push({ t: tt, dur: 0.1, n: 38, v: 96 }); if (jam.steps.hat[s]) drumNotes.push({ t: tt, dur: 0.05, n: 42, v: 72 }); } }
      var mid = midiEncode(jam.bpm, [{ channel: 0, program: 4, notes: chordNotes }, { channel: 1, program: 38, notes: bassNotes }, { channel: 9, notes: drumNotes }]);
      var files = [{ name: 'Loop.wav', u8: new Uint8Array(await wavEncode(buf).arrayBuffer()) }, { name: 'Drums.wav', u8: new Uint8Array(await wavEncode(drums).arrayBuffer()) }, { name: 'Harmony.wav', u8: new Uint8Array(await wavEncode(harm).arrayBuffer()) }, { name: 'Jam.mid', u8: mid }, { name: 'jam.json', u8: textU8(JSON.stringify({ app: 'Fluid Jam', version: '18', style: jam.style, bpm: jam.bpm, swing: jam.swing, steps: jam.steps, chords: JAM_STYLES[jam.style].chords.map(function (c) { return c[0]; }), exportedAt: new Date().toISOString() }, null, 2)) }];
      downloadBlob(zipStore(files), base + '.zip'); setMsg('jamMsg', 'ZIP 已导出：Loop.wav + Drums.wav + Harmony.wav + Jam.mid + jam.json。可拖入 Fluid Studio 或 FL Studio。'); toast('Jam 导出包已下载');
    } catch (e) { setMsg('jamMsg', '导出失败：' + (e && e.message ? e.message : e)); }
  }
  function initJam() {
    jamRenderLayers(); jamRenderSeq(); jamStyleSet('lofi'); jamRenderTakes();
    // pad pointerdown
    $$('.jam-pad', ov).forEach(function (pad) { var type = pad.getAttribute('data-pad'); var fire = function (e) { e.preventDefault(); jamCtx(); jamTrigger(type, null, 1, jamChord()[1]); pad.classList.add('on'); setTimeout(function () { pad.classList.remove('on'); }, 150); }; pad.addEventListener('pointerdown', fire); });
    $('#jamPlay').addEventListener('click', jamPlayToggle); $('#jamRec').addEventListener('click', jamRecToggle);
    $('#jamExportWav').addEventListener('click', function () { jamExport('wav'); }); $('#jamExportZip').addEventListener('click', function () { jamExport('zip'); }); $('#jamSave').addEventListener('click', function () { jamExport('zip'); });
    $('#jamStyles').addEventListener('click', function (e) { var b = e.target.closest('.jam-chip'); if (b) jamStyleSet(b.getAttribute('data-style')); });
    $('#jamChords').addEventListener('click', function (e) { var b = e.target.closest('.jam-ch'); if (b) { jam.bar = Number(b.getAttribute('data-ch')); jamRenderChords(); } });
    $('#jamBpm').addEventListener('input', function () { jam.bpm = clamp(Number(this.value) || 96, 50, 200); $('#jamBpmTag').textContent = jam.bpm + ' BPM · ' + JAM_STYLES[jam.style].mode; });
    $('#jamSwing').addEventListener('input', function () { jam.swing = Number(this.value); }); $('#jamMetro').addEventListener('change', function () { jam.metro = this.checked; });
    $('#jamLayers').addEventListener('click', function (e) { var b = e.target.closest('[data-mute]'); if (!b) return; var k = b.getAttribute('data-mute'); jam.layers[k].mute = !jam.layers[k].mute; jamRenderLayers(); });
    document.addEventListener('keydown', function (e) {
      if (!open || currentPanel !== 'jam') return; if (/input|select|textarea/i.test(e.target.tagName)) return; var map = { '1': 'kick', '2': 'snare', '3': 'clap', '4': 'hat', '5': 'keys', '6': 'bass', '7': 'fx', '8': 'vox' }; if (map[e.key]) { jamCtx(); jamTrigger(map[e.key], null, 1, jamChord()[1]); var pad = $('.jam-pad[data-pad="' + map[e.key] + '"]', ov); if (pad) { pad.classList.add('on'); setTimeout(function () { pad.classList.remove('on'); }, 150); } }
    });
  }

  /* ================= BOOT ================= */
  function boot() {
    if (injectHome()) return;
    var n = 0; var t = setInterval(function () { if (injectHome() || ++n > 80) clearInterval(t); }, 150);
    try { new MutationObserver(function () { if (!document.getElementById('labCard')) injectHome(); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  // 供自动化测试与调试
  window._FCLab = { openLab: openLab, closeLab: closeLab, showPanel: showPanel, seg: { sg: sg, mx: mx, sp: sp, rm: rm, jam: jam } };
})();