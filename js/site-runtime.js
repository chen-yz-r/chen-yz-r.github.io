/**
 * 页脚「站点运行时间」计时器
 * 由 _config.butterfly.yml 的 inject.bottom 在每个页面引入。
 * 想改开始时间，只改下面这一行即可（格式：YYYY-MM-DDTHH:mm:ss+08:00）。
 */
(function () {
  'use strict';

  var SITE_START = '2026-12-22T22:58:00+08:00';

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function render(el, start) {
    var diff = Date.now() - start.getTime();
    if (diff < 0) diff = 0;
    var sec = Math.floor(diff / 1000);
    var days = Math.floor(sec / 86400);
    var hours = Math.floor((sec % 86400) / 3600);
    var mins = Math.floor((sec % 3600) / 60);
    var secs = sec % 60;
    el.innerHTML =
      '<i class="fas fa-hourglass-half"></i>本站已稳定运行 ' +
      '<span class="runtime-num">' + days + '</span> 天 ' +
      '<span class="runtime-num">' + pad(hours) + '</span> 时 ' +
      '<span class="runtime-num">' + pad(mins) + '</span> 分 ' +
      '<span class="runtime-num">' + pad(secs) + '</span> 秒';
  }

  function init() {
    if (document.getElementById('site-runtime')) return;
    var footer = document.querySelector('#footer .footer-other') || document.getElementById('footer');
    if (!footer) return;

    var start = new Date(SITE_START);
    if (isNaN(start.getTime())) {
      console.warn('[site-runtime] SITE_START 格式不正确：' + SITE_START);
      return;
    }

    var el = document.createElement('div');
    el.id = 'site-runtime';
    el.className = 'site-runtime';
    footer.appendChild(el);
    render(el, start);
    setInterval(function () {
      render(el, start);
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
