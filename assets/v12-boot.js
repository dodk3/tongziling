/* ============================================================
   V12.0 ·「2027 开篇」Boot
   夜空里的极光云带：三层冷色极光 + 缓慢上浮的云团与星尘，
   与 DOM 里的巨型「2027」年份、开篇落字一起揭幕。
   ============================================================ */
(function () {
  'use strict';
  var sp = document.getElementById('splash');
  if (!sp || sp.__v12Boot) return;
  sp.__v12Boot = true;

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var cv = sp.querySelector('.b12-cv');
  var ctx = cv ? cv.getContext('2d') : null;
  var W = 0, H = 0, DPR = 1, raf = 0, t0 = 0, dead = false, finished = false;
  var HOLD = 2260, END = 3020;
  var stars = [], clouds = [];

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

    stars = [];
    var sn = W < 480 ? 46 : 84;
    for (var i = 0; i < sn; i++) {
      stars.push({
        x: Math.random() * W, y: Math.random() * H * 0.86,
        r: 0.4 + Math.random() * 1.15, ph: Math.random() * Math.PI * 2,
        sp: 0.3 + Math.random() * 0.9, drift: 0.3 + Math.random() * 0.9
      });
    }
    clouds = [];
    var cn = W < 480 ? 4 : 6;
    for (var j = 0; j < cn; j++) {
      clouds.push({
        x: W * (0.08 + Math.random() * 0.84), y: H * (0.34 + Math.random() * 0.4),
        r: 46 + Math.random() * 74, sp: 0.2 + Math.random() * 0.5, ph: Math.random() * 6.28,
        hue: Math.random() < 0.5 ? 0 : 1
      });
    }
  }

  /* 极光带：在 x 处的中心 y，叠加两层正弦缓慢流动 */
  function auroraY(x, phase, t, amp, base) {
    var nx = x / Math.max(W, 1);
    var env = 0.45 + 0.55 * Math.sin(Math.PI * nx);
    return base + Math.sin(nx * 4.2 + t * 0.00036 + phase) * amp * env
      + Math.sin(nx * 2.3 - t * 0.00022 + phase * 1.6) * amp * 0.46 * env
      + Math.sin(nx * 8.4 + t * 0.00016 + phase * 0.7) * amp * 0.1 * env;
  }

  function strokeAurora(phase, cA, cB, width, alpha, amp, baseShift, t, expand) {
    var pts = [];
    var step = W < 480 ? 16 : 22;
    for (var x = -40; x <= W + 40; x += step) {
      pts.push([x, auroraY(x, phase, t, amp, H * 0.52) + H * baseShift - expand * H * 0.05]);
    }
    function path() {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var k = 1; k < pts.length - 1; k++) {
        var xc = (pts[k][0] + pts[k + 1][0]) / 2, yc = (pts[k][1] + pts[k + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[k][0], pts[k][1], xc, yc);
      }
      var l = pts[pts.length - 1]; ctx.lineTo(l[0], l[1]);
    }
    var g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.14, cA);
    g.addColorStop(0.5, cB);
    g.addColorStop(0.86, cA);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = g; ctx.globalAlpha = alpha; ctx.lineWidth = width * (1 + expand * 0.3);
    path(); ctx.stroke();
    ctx.restore();
  }

  function drawCloud(c, t, intro, alpha, exitP) {
    var cy = c.y - intro * 26 + Math.sin(t * 0.0005 + c.ph) * 8 - exitP * 30;
    var cx = c.x + Math.sin(t * 0.00018 * c.sp + c.ph) * 30;
    var r = c.r * (0.72 + 0.28 * intro);
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.7);
    if (c.hue === 0) {
      g.addColorStop(0, 'rgba(122,140,255,' + (0.16 * alpha).toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(88,104,220,' + (0.06 * alpha).toFixed(3) + ')');
    } else {
      g.addColorStop(0, 'rgba(88,226,208,' + (0.13 * alpha).toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(60,160,170,' + (0.05 * alpha).toFixed(3) + ')');
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.7, 0, Math.PI * 2); ctx.fill();
    /* 云团顶部的小高光团，像云不是圆 */
    for (var k = 0; k < 3; k++) {
      var ox = (k - 1) * r * 0.52, oy = -r * 0.16 - (k === 1 ? r * 0.18 : 0);
      var g2 = ctx.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r * 0.72);
      g2.addColorStop(0, 'rgba(210,220,255,' + (0.075 * alpha).toFixed(3) + ')');
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r * 0.72, 0, Math.PI * 2); ctx.fill();
    }
  }

  function frame(now) {
    if (dead || !ctx) return;
    var ms = now - t0;
    var intro = easeOut(ms / 900);
    var exitP = easeInOut((ms - HOLD) / (END - HOLD));
    var alpha = 1 - exitP;
    var t = ms + 4000;

    ctx.clearRect(0, 0, W, H);

    /* 星点 */
    for (var s = 0; s < stars.length; s++) {
      var d = stars[s];
      var tw = 0.32 + 0.68 * Math.abs(Math.sin(t * 0.0009 * d.sp + d.ph));
      var sx = d.x + Math.sin(t * 0.00016 + d.ph) * 10 * d.drift;
      var sy = d.y - intro * 8 - exitP * 22;
      ctx.globalAlpha = 0.5 * tw * intro * alpha;
      ctx.fillStyle = d.r > 1.1 ? 'rgba(200,220,255,1)' : 'rgba(255,255,255,1)';
      ctx.beginPath(); ctx.arc(sx, sy, d.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* 极光云带（叠加发光） */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(20px)';
    strokeAurora(0.3, 'rgba(108,128,255,.40)', 'rgba(160,180,255,.52)', Math.max(48, H * 0.085), 0.55 * intro * alpha, 34, 0.03, t, exitP);
    strokeAurora(2.2, 'rgba(76,220,205,.28)', 'rgba(150,246,235,.4)', Math.max(44, H * 0.08), 0.46 * intro * alpha, 28, 0.085, t, exitP);
    strokeAurora(4.1, 'rgba(170,140,255,.28)', 'rgba(220,200,255,.4)', Math.max(40, H * 0.07), 0.4 * intro * alpha, 40, -0.02, t, exitP);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(7px)';
    strokeAurora(0.55, 'rgba(190,204,255,.5)', 'rgba(240,244,255,.66)', Math.max(11, H * 0.018), 0.5 * intro * alpha, 32, 0.025, t, exitP);
    strokeAurora(2.6, 'rgba(130,236,224,.42)', 'rgba(214,255,248,.58)', Math.max(10, H * 0.016), 0.42 * intro * alpha, 26, 0.082, t, exitP);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    strokeAurora(0.55, 'rgba(206,216,255,.5)', 'rgba(255,255,255,.86)', 1.2, 0.5 * intro * alpha, 32, 0.025, t, exitP);
    strokeAurora(2.6, 'rgba(160,240,230,.42)', 'rgba(240,255,252,.72)', 0.95, 0.38 * intro * alpha, 26, 0.082, t, exitP);
    ctx.globalCompositeOperation = 'source-over';
    for (var c = 0; c < clouds.length; c++) drawCloud(clouds[c], t, intro, alpha, exitP);
    ctx.restore();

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
    setTimeout(function () {
      if (sp.parentNode) sp.parentNode.removeChild(sp);
      try { window.dispatchEvent(new Event('fc:boot-done')); } catch (e) {}
    }, 640);
  }

  function start() {
    resize();
    if (reduce || !ctx) {
      setTimeout(finish, 520);
    } else {
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
      setTimeout(finish, 3400);
    }
    var skip = sp.querySelector('.b12-skip');
    if (skip) skip.addEventListener('click', function (e) { e.stopPropagation(); finish(); });
    sp.addEventListener('click', function (e) { if (e.target === sp) finish(); });
    window.addEventListener('resize', function () { if (dead) return; resize(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();