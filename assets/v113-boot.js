/* ============================================================
   V11.5 Fluid Silk Boot
   墨色底上的三束流动丝绸光带，克制、干净、不堆粒子。
   ============================================================ */
(function () {
  'use strict';
  var sp = document.getElementById('splash');
  if (!sp || sp.__v115Boot) return;
  sp.__v115Boot = true;

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var cv = sp.querySelector('.b115-cv');
  var ctx = cv ? cv.getContext('2d') : null;
  var W = 0, H = 0, DPR = 1, raf = 0, t0 = 0, dead = false, finished = false;
  var HOLD = 1780, END = 2480;
  var dust = [];

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function easeOut(t) { t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { t = clamp01(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function resize() {
    if (!cv || !ctx) return;
    W = sp.clientWidth || window.innerWidth;
    H = sp.clientHeight || window.innerHeight;
    DPR = Math.min(W < 720 ? 1.6 : 2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    dust = [];
    var n = W < 480 ? 22 : 34;
    for (var i = 0; i < n; i++) {
      dust.push({
        x: Math.random() * W,
        y: H * (0.18 + Math.random() * 0.64),
        r: 0.5 + Math.random() * 1.25,
        ph: Math.random() * Math.PI * 2,
        sp: 0.15 + Math.random() * 0.28,
        drift: 0.4 + Math.random() * 1.1
      });
    }
  }

  /* 一束横向流动的丝绸光带：返回在 x 处的中心 y */
  function ribbonY(x, phase, t, amp, base, vert) {
    var nx = x / Math.max(W, 1);
    var env = 0.55 + 0.45 * Math.sin(Math.PI * nx);
    return base + Math.sin(nx * 5.1 + t * 0.00042 + phase) * amp * env
      + Math.sin(nx * 2.6 - t * 0.00026 + phase * 1.7) * amp * 0.42 * env
      + Math.sin(nx * 9.2 + t * 0.00018 + phase * 0.6) * amp * 0.10 * env
      + vert;
  }

  function strokeRibbon(phase, colorA, colorB, width, alpha, amp, baseShift, t, expand) {
    var pts = [];
    var step = W < 480 ? 18 : 24;
    var x0 = -40, x1 = W + 40;
    for (var x = x0; x <= x1; x += step) {
      pts.push([x, ribbonY(x, phase, t, amp, H * 0.455, H * baseShift)]);
    }
    if (pts.length < 2) return;
    function path() {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length - 1; i++) {
        var xc = (pts[i][0] + pts[i + 1][0]) / 2;
        var yc = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
      }
      var l = pts[pts.length - 1];
      ctx.lineTo(l[0], l[1]);
    }
    var g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.12, colorA);
    g.addColorStop(0.52, colorB);
    g.addColorStop(0.88, colorA);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = g;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width * (1 + expand * 0.25);
    path();
    ctx.stroke();
    ctx.restore();
  }

  function frame(now) {
    if (dead || !ctx) return;
    var ms = now - t0;
    var intro = easeOut(ms / 950);
    var exitP = easeInOut((ms - HOLD) / (END - HOLD));
    var alpha = 1 - exitP;
    var t = ms;
    var expand = exitP;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    /* 中心暖光 */
    var cx = W / 2, cy = H * 0.455;
    var glowR = Math.max(W, H) * (0.42 + expand * 0.22);
    var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    glow.addColorStop(0, 'rgba(232,210,168,' + (0.105 * intro * alpha).toFixed(3) + ')');
    glow.addColorStop(0.45, 'rgba(145,154,205,' + (0.045 * intro * alpha).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.filter = 'blur(18px)';
    /* 宽而柔的底层丝绸 */
    strokeRibbon(0.2, 'rgba(232,203,148,.42)', 'rgba(255,246,226,.55)', Math.max(46, H * 0.085), 0.56 * intro * alpha, 32, -0.015, t, expand);
    strokeRibbon(2.1, 'rgba(174,162,255,.34)', 'rgba(126,144,255,.42)', Math.max(52, H * 0.095), 0.48 * intro * alpha, 40, 0.04, t, expand);
    strokeRibbon(4.0, 'rgba(112,231,212,.26)', 'rgba(210,244,238,.36)', Math.max(38, H * 0.07), 0.42 * intro * alpha, 26, 0.085, t, expand);
    ctx.restore();

    ctx.save();
    ctx.filter = 'blur(9px)';
    strokeRibbon(0.55, 'rgba(255,233,190,.55)', 'rgba(255,250,238,.70)', Math.max(14, H * 0.022), 0.52 * intro * alpha, 30, -0.018, t, expand);
    strokeRibbon(2.5, 'rgba(165,180,255,.46)', 'rgba(205,214,255,.58)', Math.max(13, H * 0.02), 0.44 * intro * alpha, 38, 0.038, t, expand);
    ctx.restore();

    /* 细亮线 */
    strokeRibbon(0.55, 'rgba(255,235,200,.55)', 'rgba(255,255,255,.85)', 1.25, 0.58 * intro * alpha, 30, -0.018, t, expand);
    strokeRibbon(2.5, 'rgba(184,195,255,.5)', 'rgba(240,243,255,.75)', 1.0, 0.44 * intro * alpha, 38, 0.038, t, expand);
    strokeRibbon(4.2, 'rgba(145,236,222,.4)', 'rgba(230,255,250,.65)', 0.9, 0.36 * intro * alpha, 24, 0.082, t, expand);

    /* 轻尘 */
    for (var i = 0; i < dust.length; i++) {
      var d = dust[i];
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.0007 * d.sp + d.ph));
      var dx = d.x + Math.sin(t * 0.0002 + d.ph) * 14 * d.drift;
      var dy = d.y + Math.cos(t * 0.00016 + d.ph) * 9 - exitP * 12;
      ctx.globalAlpha = 0.24 * tw * intro * alpha;
      ctx.fillStyle = 'rgba(255,243,220,1)';
      ctx.beginPath();
      ctx.arc(dx, dy, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (ms >= END) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (finished) return;
    finished = true; dead = true;
    cancelAnimationFrame(raf);
    document.body.classList.add('b8-in');
    document.body.classList.add('v9-in');
    sp.classList.add('gone');
    try { sessionStorage.setItem('fc5.boot', '1'); } catch (e) {}
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 640);
  }

  function start() {
    resize();
    if (reduce || !ctx) {
      setTimeout(finish, 520);
    } else {
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
      setTimeout(finish, 3300);
    }
    var skip = sp.querySelector('.b115-skip');
    if (skip) skip.addEventListener('click', function (e) { e.stopPropagation(); finish(); });
    sp.addEventListener('click', function (e) { if (e.target === sp) finish(); });
    window.addEventListener('resize', function () { if (dead) return; resize(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
