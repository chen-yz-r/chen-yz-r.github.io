/*!
 * 极简落雪特效
 * 始终为白色雪花；画布位于背景层（正文卡片之下），不遮挡文字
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
  // z-index 为 1，正文层在 custom.css 中抬到 2，保证雪只落在背景、不挡住文字
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:100vw;height:100vh;display:block;' +
    'pointer-events:none;z-index:1;opacity:1;visibility:visible;';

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

  // 雪花始终为白色：
  // 亮色模式用柔和冷灰蓝光晕托出白色雪芯（否则白底上看不见白雪花）
  // 暗色模式用暖白光晕，像月光里的雪
  var ALPHA = {
    light: { min: 0.62, max: 0.95 },
    dark: { min: 0.66, max: 1.0 }
  };

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  // 预渲染雪花贴图（白色雪芯 + 柔和光晕），逐帧直接缩放绘制，性能更好
  var SPRITE_SIZE = 128;
  var SPRITE_CORE = 32;

  function makeSprite(dark) {
    var c = document.createElement('canvas');
    c.width = SPRITE_SIZE;
    c.height = SPRITE_SIZE;
    var g = c.getContext('2d');
    if (!g) return c;
    var cx = SPRITE_SIZE / 2;
    var cy = SPRITE_SIZE / 2;

    // 外层光晕 / 阴影
    var halo = g.createRadialGradient(cx, cy, 2, cx, cy, SPRITE_SIZE / 2);
    if (dark) {
      halo.addColorStop(0, 'rgba(255, 250, 240, 0.55)');
      halo.addColorStop(0.35, 'rgba(255, 250, 240, 0.28)');
      halo.addColorStop(0.7, 'rgba(255, 250, 240, 0.08)');
      halo.addColorStop(1, 'rgba(255, 250, 240, 0)');
    } else {
      halo.addColorStop(0, 'rgba(104, 124, 152, 0.40)');
      halo.addColorStop(0.34, 'rgba(104, 124, 152, 0.22)');
      halo.addColorStop(0.68, 'rgba(104, 124, 152, 0.07)');
      halo.addColorStop(1, 'rgba(104, 124, 152, 0)');
    }
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cy, SPRITE_SIZE / 2, 0, TAU);
    g.fill();

    // 白色雪芯（边缘略柔和）
    var core = g.createRadialGradient(cx, cy, 0, cx, cy, SPRITE_CORE);
    core.addColorStop(0, 'rgba(255, 255, 255, 1)');
    core.addColorStop(0.62, 'rgba(255, 255, 255, 0.98)');
    core.addColorStop(1, 'rgba(255, 255, 255, 0.78)');
    g.fillStyle = core;
    g.beginPath();
    g.arc(cx, cy, SPRITE_CORE, 0, TAU);
    g.fill();

    return c;
  }

  var sprites = { light: makeSprite(false), dark: makeSprite(true) };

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
      twinkle: Math.random() * TAU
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
    var dark = isDark();
    var alphaRange = dark ? ALPHA.dark : ALPHA.light;
    var sprite = dark ? sprites.dark : sprites.light;

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      var twinkle = 0.86 + 0.14 * Math.sin(elapsed * 1.2 + f.twinkle);
      var alpha = (alphaRange.min + (alphaRange.max - alphaRange.min) * f.strength) * twinkle;
      var scale = f.r / SPRITE_CORE;
      var size = SPRITE_SIZE * scale;

      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(sprite, f.x - size / 2, f.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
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
