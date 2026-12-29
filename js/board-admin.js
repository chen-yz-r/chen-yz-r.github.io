/**
 * 留言板 / 画画板 的管理员模式
 * ------------------------------------------------------------
 * 页面：source/guestbook/index.md（文字留言面板 + 画画板面板）
 *       以及每篇文章底部的评论区（#post-comments，由 /js/post-comments.js 生成）
 * 作用：在「大家的留言 / 大家的涂鸦」标题右侧放一个「管理员」按钮。
 *   · 点击后输入管理员口令（口令在 Worker 里：环境变量 ADMIN_TOKEN 或 worker.js 的 DEFAULT_ADMIN_TOKEN）
 *   · 口令校验通过后，每条留言 / 每张画作右上角出现删除按钮，点击即可删除
 *   · 口令只存在当前标签页的 sessionStorage，关闭标签页或点「退出管理」即失效
 *
 * 依赖：/js/board-store.js（提供 window.RXIA_ADMIN）、/js/board-config.js
 */
(function () {
  'use strict';

  var cfg = window.BOARD_CONFIG || {};
  var cloud = cfg.cloudflare || {};
  var base = String(cloud.baseURL || '')
    .trim()
    .replace(/\/+$/, '');
  var admin = window.RXIA_ADMIN;

  // 本地演示模式或未配置云端地址时不需要管理员按钮（本地模式本来就能删）
  if (!admin || cfg.storage !== 'cloudflare' || !/^https?:\/\/[^\s/]+/i.test(base)) return;

  function createButton() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'board-admin-btn';
    btn.innerHTML = '<i class="fas fa-user-shield"></i><span class="board-admin-label"></span>';
    return btn;
  }

  function refresh(btn) {
    var on = admin.isAdmin();
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.querySelector('.board-admin-label').textContent = on ? '管理中' : '管理员';
    btn.title = on ? '已进入管理员模式，点击退出' : '输入口令进入管理员模式';
    btn.setAttribute('aria-label', btn.title);
  }

  function verifyToken(token) {
    return fetch(base + '/admin/verify', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }
    }).then(
      function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (res.ok) return true;
            throw new Error((data && data.error) || '口令校验失败（HTTP ' + res.status + '）');
          });
      },
      function () {
        throw new Error('无法连接到留言服务，请检查网络后再试');
      }
    );
  }

  function bind(btn) {
    refresh(btn);
    btn.addEventListener('click', function () {
      if (admin.isAdmin()) {
        if (!window.confirm('退出管理员模式？退出后删除按钮会隐藏。')) return;
        admin.clearToken();
        return;
      }
      var input = window.prompt('请输入管理员口令（仅用于删除评论 / 留言 / 画作）：');
      if (input === null) return;
      var token = String(input).trim();
      if (!token) {
        window.alert('口令不能为空。');
        return;
      }
      btn.disabled = true;
      verifyToken(token)
        .then(function () {
          admin.setToken(token);
          window.alert('已进入管理员模式：把鼠标移到评论、留言或画作上，右上角会出现删除按钮。');
        })
        .catch(function (err) {
          window.alert('进入管理员模式失败：' + (err && err.message ? err.message : '未知错误'));
        })
        .then(function () {
          btn.disabled = false;
        });
    });
    window.addEventListener('rxia-admin-change', function () {
      refresh(btn);
    });
  }

  function mount() {
    var heads = [
      document.querySelector('#guestbook .gb-wall-head'),
      document.querySelector('#doodle-wall .dw-wall-head'),
      document.querySelector('#post-comments .gb-wall-head')
    ];
    heads.forEach(function (head) {
      if (!head || head.querySelector('.board-admin-btn')) return;
      var btn = createButton();
      head.appendChild(btn);
      bind(btn);
    });
  }

  // 挂到两个标题栏右侧；两个面板的脚本在它之前执行，此时 DOM 已就绪
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
