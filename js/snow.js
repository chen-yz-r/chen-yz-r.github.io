/*!
 * 极简落雪特效
 * 亮色模式：墨色细雪；暗色模式：暖白落雪
 * 尊重系统「减少动态效果」设置，页面隐藏时自动暂停
 */
(function () {
  'use strict';

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var canvas = document.createElement('canvas');
  canvas.id = 'snow-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.parentNode.removeChild(canvas);
    return;
  }

  var TAU = Math.PI * 2;
  var W = 0;
  var H = 0;
  var DPR = 1;
  var flakes = [];
  var rafId = 0;
  var running = false;
  var lastTs = 0;
  var elapsed = 0;
  var resizeTimer = 0;

  var PALETTE = {
    light: { rgb: '116, 106, 90', min: 0.12, max: 0.36 },
    dark: { rgb: '245, 240, 229', min: 0.30, max: 0.82 }
  };

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function createFlake(initial) {
    var depth = Math.random();
    var speed = 0.72 + depth * 0.28;
    return {
      x: Math.random() * (W + 80) - 40,
      y: initial ? Math.random() * H : -12 - Math.random() * 30,
      r: 0.7 + depth * 2.2,
      vy: (15 + depth * 42) * speed,
      vx: -5 + Math.random() * 10,
      sway: 7 + depth * 17,
      phase: Math.random() * TAU,
      spin: 0.35 + Math.random() * 0.75,
      strength: 0.45 + Math.random() * 0.55,
      twinkle: Math.random() * TAU,
      big: depth > 0.62
    };
  }

  function populate() {
    var count = Math.round((W * H) / 19000);
    count = Math.max(26, Math.min(96, count));
    flakes = [];
    for (var i = 0; i < count; i++) flakes.push(createFlake(true));
  }

  function resize() {
    W = window.innerWidth || document.documentElement.clientWidth;
    H = window.innerHeight || document.documentElement.clientHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    populate();
  }

  function draw(ts) {
    if (!running) return;
    if (!lastTs) lastTs = ts;
    var dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;
    elapsed += dt;

    ctx.clearRect(0, 0, W, H);
    var palette = isDark() ? PALETTE.dark : PALETTE.light;
    var rgb = palette.rgb;

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(elapsed * f.spin + f.phase) * f.sway) * dt;

      if (f.y > H + 14 || f.x < -50 || f.x > W + 50) {
        flakes[i] = createFlake(false);
        continue;
      }

      var twinkle = 0.8 + 0.2 * Math.sin(elapsed * 1.1 + f.twinkle);
      var alpha = (palette.min + (palette.max - palette.min) * f.strength) * twinkle;

      if (f.big) {
        ctx.fillStyle = 'rgba(' + rgb + ', ' + (alpha * 0.22).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 2.1, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(' + rgb + ', ' + alpha.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }

    rafId = window.requestAnimationFrame(draw);
  }

  function start() {
    if (running) return;
    running = true;
    lastTs = 0;
    rafId = window.requestAnimationFrame(draw);
  }

  function stop() {
    running = false;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
  }

  window.addEventListener('resize', function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resize();
    }, 150);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else start();
  });

  resize();
  start();
})();
