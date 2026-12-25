/*!
 * 极简落雪特效
 * 亮色模式：墨色细雪；暗色模式：暖白落雪
 * 页面隐藏时自动暂停
 */
(function () {
  'use strict';

  // 若系统开启「减少动态效果」，仍保留落雪（只是数量略减、速度略慢），保证肉眼可见
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var canvas = document.createElement('canvas');
  canvas.id = 'snow-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  // 关键样式直接写在元素上：即使自定义 CSS 未加载或被缓存，也能覆盖全屏
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:100vw;height:100vh;display:block;' +
    'pointer-events:none;z-index:9999;opacity:1;visibility:visible;';

  function mount() {
    var host = document.body || document.documentElement;
    if (host) host.appendChild(canvas);
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);

  var ctx = canvas.getContext('2d');
  if (!ctx) {
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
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

  // 亮色：深墨蓝灰，在米白纸面上足够清晰；暗色：暖白，像月光里的雪
  var PALETTE = {
    light: { rgb: '40, 54, 74', min: 0.42, max: 0.88, halo: 0.32 },
    dark: { rgb: '252, 248, 238', min: 0.62, max: 1.0, halo: 0.28 }
  };

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function createFlake(initial) {
    var depth = Math.pow(Math.random(), 0.72); // 稍微偏重大雪花
    var speed = reduced ? 0.65 + Math.random() * 0.3 : 0.8 + Math.random() * 0.4;
    return {
      x: Math.random() * (W + 140) - 70,
      y: initial ? Math.random() * H : -16 - Math.random() * 46,
      r: 1.4 + depth * 3.4,
      vy: (30 + depth * 72) * speed,
      vx: -11 + Math.random() * 22,
      sway: 11 + depth * 26,
      phase: Math.random() * TAU,
      spin: 0.6 + Math.random() * 0.9,
      strength: 0.5 + Math.random() * 0.5,
      twinkle: Math.random() * TAU,
      big: depth > 0.58
    };
  }

  function populate() {
    var count = Math.round((W * H) / (reduced ? 9500 : 8000));
    count = Math.max(reduced ? 70 : 85, Math.min(220, count));
    flakes = [];
    for (var i = 0; i < count; i++) flakes.push(createFlake(true));
  }

  function resize() {
    W = window.innerWidth || document.documentElement.clientWidth || 1280;
    H = window.innerHeight || document.documentElement.clientHeight || 800;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    populate();
    if (!running) renderFrame(); // 静态兜底一帧
  }

  function renderFrame() {
    ctx.clearRect(0, 0, W, H);
    var palette = isDark() ? PALETTE.dark : PALETTE.light;
    var rgb = palette.rgb;

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      var twinkle = 0.86 + 0.14 * Math.sin(elapsed * 1.2 + f.twinkle);
      var alpha = (palette.min + (palette.max - palette.min) * f.strength) * twinkle;

      // 大雪花带一圈柔和光晕，像落在镜头前的雪
      if (f.big) {
        var haloR = f.r * 3.4;
        var g = ctx.createRadialGradient(f.x, f.y, f.r * 0.2, f.x, f.y, haloR);
        g.addColorStop(0, 'rgba(' + rgb + ', ' + (alpha * palette.halo * 1.15).toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(' + rgb + ', ' + (alpha * palette.halo * 0.4).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + rgb + ', 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, haloR, 0, TAU);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(' + rgb + ', ' + Math.min(1, alpha).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
  }

  function draw(ts) {
    if (!running) return;
    if (!lastTs) lastTs = ts;
    var dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;
    elapsed += dt;

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(elapsed * f.spin + f.phase) * f.sway) * dt;
      if (f.y > H + 18 || f.x < -80 || f.x > W + 80) {
        flakes[i] = createFlake(false);
      }
    }

    renderFrame();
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
