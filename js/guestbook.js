/**
 * 文字留言板
 * 页面：source/guestbook/index.md 的「文字留言」标签里（<div id="guestbook"></div>）
 * 负责：昵称 / 留言输入、字数统计、发布、留言列表、本地模式删除
 * 存储位置由 /js/board-config.js 决定：local（本地演示）或 cloudflare（云端共享）
 */
(function () {
  'use strict';

  var root = document.getElementById('guestbook');
  if (!root) return;

  var backend = typeof window.createBoardStore === 'function' ? window.createBoardStore('guestbook') : null;
  if (!backend) {
    root.innerHTML = '<p class="gb-empty is-error">存储初始化失败，请刷新页面重试。</p>';
    return;
  }

  var MAX_LEN = 300;
  var MAX_NICK = 20;
  var MAX_SHOW = 200;

  root.innerHTML = [
    '<div class="gb-composer">',
    '<div class="gb-composer-head">',
    '<span class="gb-composer-title"><i class="fas fa-pen-nib"></i>写一条留言</span>',
    '<span class="gb-composer-sub">不用登录，留下想说的话就好</span>',
    '</div>',
    '<input class="gb-nick" type="text" maxlength="' + MAX_NICK + '" placeholder="昵称（选填）" autocomplete="off" aria-label="昵称">',
    '<textarea class="gb-msg" rows="4" maxlength="' + MAX_LEN + '" placeholder="想说的话…（最多 ' + MAX_LEN + ' 字）" aria-label="留言内容"></textarea>',
    '<div class="gb-bar">',
    '<span class="gb-counter">0 / ' + MAX_LEN + '</span>',
    '<button type="button" class="gb-submit"><i class="fas fa-paper-plane"></i>发布留言</button>',
    '</div>',
    '<p class="gb-tip" hidden aria-live="polite"></p>',
    '<p class="gb-mode-note" hidden></p>',
    '</div>',
    '<section class="gb-wall">',
    '<div class="gb-wall-head"><span class="gb-wall-title"><i class="fas fa-comments"></i>大家的留言</span><span class="gb-count"></span></div>',
    '<div class="gb-list"></div>',
    '<p class="gb-empty" hidden></p>',
    '</section>'
  ].join('');

  var $ = function (sel) {
    return root.querySelector(sel);
  };
  var nickInput = $('.gb-nick');
  var msgInput = $('.gb-msg');
  var counterEl = $('.gb-counter');
  var submitBtn = $('.gb-submit');
  var tipEl = $('.gb-tip');
  var modeNoteEl = $('.gb-mode-note');
  var listEl = $('.gb-list');
  var countEl = $('.gb-count');
  var emptyEl = $('.gb-empty');

  var items = [];
  var publishing = false;

  if (backend.note && backend.showModeTip) {
    modeNoteEl.textContent = backend.note;
    modeNoteEl.hidden = false;
  }

  /* ============================ 提示与状态 ============================ */

  function setTip(text, isError) {
    if (!text) {
      tipEl.hidden = true;
      return;
    }
    tipEl.textContent = text;
    tipEl.classList.toggle('is-error', !!isError);
    tipEl.hidden = false;
  }

  function setBusy(busy) {
    publishing = busy;
    submitBtn.disabled = busy;
    submitBtn.innerHTML = busy ? '<i class="fas fa-spinner fa-spin"></i>发布中…' : '<i class="fas fa-paper-plane"></i>发布留言';
  }

  function updateCounter() {
    counterEl.textContent = msgInput.value.length + ' / ' + MAX_LEN;
    counterEl.classList.toggle('is-near', msgInput.value.length >= MAX_LEN - 20);
  }

  msgInput.addEventListener('input', updateCounter);
  nickInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      msgInput.focus();
    }
  });
  msgInput.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      publish();
    }
  });

  /* ============================ 发布 ============================ */

  function publish() {
    if (publishing) return;
    var message = (msgInput.value || '').trim();
    if (!message) {
      setTip('先写点内容再发布吧～', true);
      msgInput.focus();
      return;
    }
    if (message.length > MAX_LEN) message = message.slice(0, MAX_LEN);
    var item = {
      nickname: (nickInput.value || '').trim().slice(0, MAX_NICK) || '匿名访客',
      message: message
    };

    setBusy(true);
    setTip('', false);

    backend
      .add(item)
      .then(function (rec) {
        items.unshift(rec);
        if (items.length > MAX_SHOW) items.length = MAX_SHOW;
        render();
        msgInput.value = '';
        nickInput.value = '';
        updateCounter();
        setTip('留言发布成功，谢谢你的留言！', false);
        msgInput.focus();
      })
      .catch(function (err) {
        setTip('发布失败：' + (err && err.message ? err.message : '网络或配置异常') + '。内容还在输入框里，可以稍后再试。', true);
      })
      .then(function () {
        setBusy(false);
      });
  }

  submitBtn.addEventListener('click', publish);

  /* ============================ 留言列表 ============================ */

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatTime(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function hueFor(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  }

  function render() {
    listEl.innerHTML = '';
    countEl.textContent = items.length ? '共 ' + items.length + ' 条' : '';
    if (!items.length) {
      emptyEl.textContent = '还没有人留言，来写下第一条吧～';
      emptyEl.classList.remove('is-error');
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    items.forEach(function (item) {
      var text = (item.message || '').trim();
      if (!text) return;
      var name = (item.nickname || '').trim() || '匿名访客';

      var card = document.createElement('article');
      card.className = 'gb-item';

      var avatar = document.createElement('div');
      avatar.className = 'gb-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.style.setProperty('--gb-hue', String(hueFor(name)));
      avatar.style.setProperty('--gb-hue2', String((hueFor(name) + 30) % 360));
      avatar.textContent = name.charAt(0).toUpperCase();
      card.appendChild(avatar);

      var body = document.createElement('div');
      body.className = 'gb-item-body';

      var meta = document.createElement('div');
      meta.className = 'gb-item-meta';

      var nameEl = document.createElement('span');
      nameEl.className = 'gb-item-name';
      nameEl.textContent = name;
      meta.appendChild(nameEl);

      var timeText = formatTime(item.createdAt);
      if (timeText) {
        var timeEl = document.createElement('time');
        timeEl.className = 'gb-item-time';
        timeEl.textContent = timeText;
        meta.appendChild(timeEl);
      }
      body.appendChild(meta);

      var msgEl = document.createElement('p');
      msgEl.className = 'gb-item-text';
      msgEl.textContent = text;
      body.appendChild(msgEl);

      card.appendChild(body);

      if (backend.canDelete) {
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'gb-del';
        del.title = '删除这条留言';
        del.setAttribute('aria-label', '删除留言');
        del.innerHTML = '<i class="fas fa-xmark"></i>';
        del.addEventListener('click', function () {
          if (!window.confirm('确定删除这条留言吗？删除后无法恢复。')) return;
          backend
            .remove(item.id)
            .then(function () {
              items = items.filter(function (x) {
                return x.id !== item.id;
              });
              render();
            })
            .catch(function (err) {
              setTip('删除失败：' + (err && err.message ? err.message : '未知错误'), true);
            });
        });
        card.appendChild(del);
      }

      listEl.appendChild(card);
    });
  }

  // 管理员模式切换后重新渲染，让删除按钮显示 / 隐藏
  window.addEventListener('rxia-admin-change', function () {
    render();
  });

  /* ============================ 首次加载 ============================ */

  emptyEl.textContent = '正在加载留言…';
  emptyEl.hidden = false;
  backend
    .list()
    .then(function (list) {
      items = (Array.isArray(list) ? list : []).filter(function (o) {
        return o && String(o.message || '').trim();
      });
      render();
    })
    .catch(function (err) {
      emptyEl.textContent = '加载失败：' + (err && err.message ? err.message : '网络异常') + '（请检查网络或 board-config.js 中的云端配置）';
      emptyEl.classList.add('is-error');
      emptyEl.hidden = false;
    });
})();
