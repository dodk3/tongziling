/* ============================================================
   V12 Player Entrance
   播放器出场只保留界面滑入淡入，不生成粒子、尘埃或扩散波。
   ============================================================ */
(function () {
  'use strict';

  var player = document.getElementById('player');
  if (!player || player.__v12Cinema) return;
  player.__v12Cinema = true;

  var removeTimer = 0;

  function open() {
    clearTimeout(removeTimer);
    player.classList.remove('v12-cine');
    void player.offsetWidth;
    player.classList.add('v12-cine');
    removeTimer = setTimeout(function () {
      player.classList.remove('v12-cine');
    }, 1500);
  }

  function close() {
    clearTimeout(removeTimer);
    player.classList.remove('v12-cine');
  }

  var wasOn = player.classList.contains('on');
  new MutationObserver(function () {
    var on = player.classList.contains('on');
    if (on && !wasOn) open();
    if (!on && wasOn) close();
    wasOn = on;
  }).observe(player, { attributes: true, attributeFilter: ['class'] });

  window.V12Cinema = { play: open };
})();
