/**
 * 留言板页面内的功能切换：文字留言 / 画画板
 * 页面：source/guestbook/index.md
 */
(function () {
  'use strict';

  var tabs = Array.prototype.slice.call(document.querySelectorAll('.board-tab'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('.board-panel'));
  if (!tabs.length || !panels.length) return;

  function activate(name, updateUrl) {
    var found = false;
    tabs.forEach(function (tab) {
      var on = tab.getAttribute('data-board') === name;
      if (on) found = true;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
    if (!found) return;

    panels.forEach(function (panel) {
      var on = panel.getAttribute('data-board-panel') === name;
      panel.hidden = !on;
      panel.classList.toggle('is-active', on);
    });

    if (updateUrl && window.history && window.history.replaceState) {
      var base = window.location.pathname + window.location.search;
      window.history.replaceState(null, '', name === 'doodle' ? base + '#doodle' : base);
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activate(tab.getAttribute('data-board'), true);
    });
    tab.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var i = tabs.indexOf(tab);
      var next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      activate(next.getAttribute('data-board'), true);
    });
  });

  // 支持 /guestbook/#doodle 直接打开画画板
  activate(window.location.hash === '#doodle' ? 'doodle' : 'message', false);
})();
