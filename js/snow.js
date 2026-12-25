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

  // 亮色：偏冷的墨灰，在米白纸面上清晰可见；暗色：暖白，像月光里的雪
  var PALETTE = {
    light: { rgb: '48, 62, 80', min: 0.34, max: 0.80 },
    dark: { rgb: '250, 246, 236', min: 0.50, max: 0.96 }
  };

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function createFlake(initial) {
    // 让远近分布更均匀，大雪花不会太少
    var depth = Math.pow(Math.random(), 0.75);
    var speed = 0.8 + Math.random() * 0.4;
    var radius = 1.1 + depth * 3.1;
    return {
      x: Math.random() * (W + 120) - 60,
      y: initial ? Math.random() * H : -14 - Math.random() * 40,
      r: radius,
      vy: (26 + depth * 66) * speed,
      vx: -10 + Math.random() * 20,
      sway: 10 + depth * 24,
      phase: Math.random() * TAU,
      spin: 0.6 + Math.random() * 0.9,
      strength: 0.5 + Math.random() * 0.5,
      twinkle: Math.random() * TAU,
      big: depth > 0.62
    };
  }

  function populate() {
    var count = Math.round((W * H) / 10500);
    count = Math.max(55, Math.min(170, count));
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

      if (f.y > H + 16 || f.x < -70 || f.x > W + 70) {
        flakes[i] = createFlake(false);
        continue;
      }

      var twinkle = 0.86 + 0.14 * Math.sin(elapsed * 1.2 + f.twinkle);
      var alpha = (palette.min + (palette.max - palette.min) * f.strength) * twinkle;

      // 大雪花带一圈柔和光晕，像落在镜头前的雪
      if (f.big) {
        var haloR = f.r * 3.2;
        var g = ctx.createRadialGradient(f.x, f.y, f.r * 0.2, f.x, f.y, haloR);
        g.addColorStop(0, 'rgba(' + rgb + ', ' + (alpha * 0.34).toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(' + rgb + ', ' + (alpha * 0.12).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + rgb + ', 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, haloR, 0, TAU);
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
