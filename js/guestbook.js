/**
 * 留言 / 评论 区块（可复用组件）
 * ------------------------------------------------------------
 * 使用位置：
 *   · 留言板页面 source/guestbook/index.md（<div id="guestbook"></div>，由本文件自动初始化）
 *   · 每篇文章底部（由 /js/post-comments.js 创建 <div id="post-comments"></div> 后调用）
 * 负责：昵称 / 内容输入、字数统计、发布、列表、点赞、回复、排序（最新 / 最热 / 最早）、管理员删除
 * 存储位置由 /js/board-config.js 决定：local（本地演示）或 cloudflare（云端共享）
 *
 * 对外暴露 window.RXIA_BOARD_WIDGET(root, options)：
 *   options.section = 'guestbook' | 'post'
 *   options.postId  = 文章标识（section === 'post' 时必填）
 *   options.text    = 可选，覆盖默认文案
 */
(function () {
  'use strict';

  var MAX_LEN = 300;
  var MAX_NICK = 20;
  var MAX_SHOW = 200;
  var REPLY_MAX = 200;
  var REPLY_NICK_MAX = 20;

  var DEFAULT_TEXT = {
    composerTitle: '写一条留言',
    composerSub: '不用登录，留下想说的话就好',
    nickPlaceholder: '昵称（必填）',
    placeholder: '想说的话…（最多 ' + MAX_LEN + ' 字）',
    submit: '发布留言',
    publishing: '发布中…',
    wallTitle: '大家的留言',
    empty: '还没有人留言，来写下第一条吧～',
    loading: '正在加载留言…',
    loadFailedPrefix: '加载失败：',
    publishSuccess: '留言发布成功，谢谢你的留言！',
    publishFailedPrefix: '发布失败：',
    likeTitle: '给这条留言点个赞',
    likeFailedPrefix: '点赞失败：',
    replyTitle: '回复这条留言',
    replyFailedPrefix: '回复失败：',
    replyToPrefix: '回复 ',
    deleteTitle: '删除这条留言',
    deleteAria: '删除留言',
    deleteConfirm: '确定删除这条留言吗？删除后无法恢复。',
    deleteFailedPrefix: '删除失败：',
    itemNoun: '留言'
  };

  function mergeText(custom) {
    var out = {};
    Object.keys(DEFAULT_TEXT).forEach(function (k) {
      out[k] = custom && typeof custom[k] === 'string' ? custom[k] : DEFAULT_TEXT[k];
    });
    return out;
  }

  // 昵称记忆：发布 / 回复成功后记住昵称，下次打开页面或展开回复框时自动填好
  function savedNickname() {
    return window.RXIA_NICK && typeof window.RXIA_NICK.get === 'function' ? window.RXIA_NICK.get() : '';
  }
  function rememberNickname(name) {
    if (window.RXIA_NICK && typeof window.RXIA_NICK.set === 'function') window.RXIA_NICK.set(name);
  }

  function initBoardWidget(root, options) {
    if (!root) return null;
    options = options || {};
    var section = options.section || 'guestbook';
    var text = mergeText(options.text);

    var backend =
      typeof window.createBoardStore === 'function'
        ? window.createBoardStore(section, { postId: options.postId || '' })
        : null;
    if (!backend) {
      root.innerHTML = '<p class="gb-empty is-error">存储初始化失败，请刷新页面重试。</p>';
      return null;
    }

    root.innerHTML = [
      '<div class="gb-composer">',
      '<div class="gb-composer-head">',
      '<span class="gb-composer-title"><i class="fas fa-pen-nib"></i>' + text.composerTitle + '</span>',
      '<span class="gb-composer-sub">' + text.composerSub + '</span>',
      '</div>',
      '<input class="gb-nick" type="text" maxlength="' +
        MAX_NICK +
        '" placeholder="' +
        text.nickPlaceholder +
        '" autocomplete="off" aria-label="昵称">',
      '<textarea class="gb-msg" rows="4" maxlength="' +
        MAX_LEN +
        '" placeholder="' +
        text.placeholder +
        '" aria-label="内容"></textarea>',
      '<div class="gb-bar">',
      '<span class="gb-counter">0 / ' + MAX_LEN + '</span>',
      '<button type="button" class="gb-submit"><i class="fas fa-paper-plane"></i>' + text.submit + '</button>',
      '</div>',
      '<p class="gb-tip" hidden aria-live="polite"></p>',
      '<p class="gb-mode-note" hidden></p>',
      '</div>',
      '<section class="gb-wall">',
      '<div class="gb-wall-head">',
      '<span class="gb-wall-title"><i class="fas fa-comments"></i>' + text.wallTitle + '</span>',
      '<span class="gb-count"></span>',
      '<div class="gb-sort" role="group" aria-label="排序">',
      '<button type="button" class="gb-sort-btn is-active" data-sort="new" aria-pressed="true">最新</button>',
      '<button type="button" class="gb-sort-btn" data-sort="hot" aria-pressed="false">最热</button>',
      '<button type="button" class="gb-sort-btn" data-sort="old" aria-pressed="false">最早</button>',
      '</div>',
      '</div>',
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
    var sortBtns = root.querySelectorAll('.gb-sort-btn');

    var items = [];
    var publishing = false;
    var sortMode = 'new'; // new | hot | old
    var openReplyId = ''; // 当前展开回复框的条目 id
    var focusReplyId = ''; // 下一次渲染后需要聚焦回复输入框的条目 id
    var replyDrafts = {}; // id -> { nickname, message }，避免重绘时丢失已输入内容
    var replyTargets = {}; // id -> { replyId, nickname }，回复某条回复时的目标；空表示直接回复留言
    var likeBusy = {};
    var replyBusy = false;

    nickInput.value = savedNickname().slice(0, MAX_NICK);

    // 同一页面里其他区块（如画画板）记住新昵称后，同步到这里的昵称框
    window.addEventListener('rxia-nick-change', function (e) {
      var detail = e && e.detail ? e.detail : {};
      var nick = detail.nickname || savedNickname();
      if (!nick) return;
      if (document.activeElement !== nickInput) nickInput.value = nick.slice(0, MAX_NICK);
      var prev = detail.previous || '';
      Array.prototype.forEach.call(root.querySelectorAll('.gb-reply-nick'), function (inp) {
        if (document.activeElement === inp) return;
        if (!inp.value || inp.value === prev) inp.value = nick.slice(0, REPLY_NICK_MAX);
      });
    });

    if (backend.note && backend.showModeTip) {
      modeNoteEl.textContent = backend.note;
      modeNoteEl.hidden = false;
    }

    /* ============================ 提示与状态 ============================ */

    function setTip(msg, isError) {
      if (!msg) {
        tipEl.hidden = true;
        return;
      }
      tipEl.textContent = msg;
      tipEl.classList.toggle('is-error', !!isError);
      tipEl.hidden = false;
    }

    function setBusy(busy) {
      publishing = busy;
      submitBtn.disabled = busy;
      submitBtn.innerHTML = busy
        ? '<i class="fas fa-spinner fa-spin"></i>' + text.publishing
        : '<i class="fas fa-paper-plane"></i>' + text.submit;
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
      var nickname = (nickInput.value || '').trim().slice(0, MAX_NICK);
      if (!nickname) {
        setTip('先填写昵称再发布吧～', true);
        nickInput.focus();
        return;
      }
      var message = (msgInput.value || '').trim();
      if (!message) {
        setTip('先写点内容再发布吧～', true);
        msgInput.focus();
        return;
      }
      if (message.length > MAX_LEN) message = message.slice(0, MAX_LEN);
      var item = {
        nickname: nickname,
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
          rememberNickname(nickname);
          msgInput.value = '';
          nickInput.value = nickname;
          updateCounter();
          setTip(text.publishSuccess, false);
          msgInput.focus();
        })
        .catch(function (err) {
          setTip(text.publishFailedPrefix + (err && err.message ? err.message : '网络或配置异常') + '。内容还在输入框里，可以稍后再试。', true);
        })
        .then(function () {
          setBusy(false);
        });
    }

    submitBtn.addEventListener('click', publish);

    /* ============================ 排序 ============================ */

    function timeValue(value) {
      var t = Date.parse(value || '');
      return isNaN(t) ? 0 : t;
    }

    function sortedItems() {
      var list = items.slice();
      if (sortMode === 'hot') {
        list.sort(function (a, b) {
          return (Number(b.likes) || 0) - (Number(a.likes) || 0) || timeValue(b.createdAt) - timeValue(a.createdAt);
        });
      } else if (sortMode === 'old') {
        list.sort(function (a, b) {
          return timeValue(a.createdAt) - timeValue(b.createdAt);
        });
      } else {
        list.sort(function (a, b) {
          return timeValue(b.createdAt) - timeValue(a.createdAt);
        });
      }
      return list;
    }

    Array.prototype.forEach.call(sortBtns, function (btn) {
      btn.addEventListener('click', function () {
        sortMode = btn.getAttribute('data-sort') || 'new';
        Array.prototype.forEach.call(sortBtns, function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        render();
      });
    });

    /* ============================ 点赞 ============================ */

    function toggleLike(item) {
      if (likeBusy[item.id]) return;
      likeBusy[item.id] = true;
      var next = !item.liked;
      // 先乐观更新界面，失败再还原
      var prevLiked = !!item.liked;
      var prevLikes = Number(item.likes) || 0;
      item.liked = next;
      item.likes = Math.max(0, prevLikes + (next ? 1 : -1));
      render();

      backend
        .like(item.id, next)
        .then(function (data) {
          item.liked = !!data.liked;
          item.likes = Number(data.likes) || 0;
          delete likeBusy[item.id];
          render();
        })
        .catch(function (err) {
          item.liked = prevLiked;
          item.likes = prevLikes;
          delete likeBusy[item.id];
          setTip(text.likeFailedPrefix + (err && err.message ? err.message : '网络异常'), true);
          render();
        });
    }

    /* ============================ 回复 ============================ */

    function submitReply(item, rawMsg, rawNick, target) {
      if (replyBusy) return;
      var nickname = (rawNick || '').trim().slice(0, REPLY_NICK_MAX);
      if (!nickname) {
        setTip('先填写昵称再回复吧～', true);
        return;
      }
      var message = (rawMsg || '').trim();
      if (!message) {
        setTip('先写点回复内容吧～', true);
        return;
      }
      if (message.length > REPLY_MAX) message = message.slice(0, REPLY_MAX);

      replyBusy = true;
      setTip('', false);
      backend
        .reply(item.id, {
          nickname: nickname,
          message: message,
          replyToId: target && target.replyId ? target.replyId : ''
        })
        .then(function (rec) {
          replyBusy = false;
          if (!Array.isArray(item.replies)) item.replies = [];
          item.replies.push(rec);
          rememberNickname(nickname);
          delete replyDrafts[item.id];
          delete replyTargets[item.id];
          if (openReplyId === item.id) openReplyId = '';
          setTip('回复发布成功！', false);
          render();
        })
        .catch(function (err) {
          replyBusy = false;
          setTip(text.replyFailedPrefix + (err && err.message ? err.message : '网络异常'), true);
        });
    }

    /* ============================ 列表渲染 ============================ */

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

    function el(tag, className, content) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (content !== undefined) node.textContent = content;
      return node;
    }

    function buildActions(item) {
      var actions = el('div', 'gb-actions');

      var likes = Number(item.likes) || 0;
      var likeBtn = el('button', 'gb-act gb-like' + (item.liked ? ' is-liked' : ''));
      likeBtn.type = 'button';
      likeBtn.title = item.liked ? '取消点赞' : text.likeTitle;
      likeBtn.setAttribute('aria-label', item.liked ? '取消点赞' : '点赞');
      likeBtn.setAttribute('aria-pressed', item.liked ? 'true' : 'false');
      likeBtn.innerHTML = '<i class="fas fa-heart"></i>';
      likeBtn.appendChild(el('span', 'gb-like-count', likes > 0 ? String(likes) : '赞'));
      likeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        toggleLike(item);
      });
      actions.appendChild(likeBtn);

      var replies = Array.isArray(item.replies) ? item.replies : [];
      var replyBtn = el('button', 'gb-act gb-reply-btn' + (openReplyId === item.id ? ' is-open' : ''));
      replyBtn.type = 'button';
      replyBtn.title = text.replyTitle;
      replyBtn.setAttribute('aria-label', '回复');
      replyBtn.setAttribute('aria-expanded', openReplyId === item.id ? 'true' : 'false');
      replyBtn.innerHTML = '<i class="fas fa-comment-dots"></i><span>回复</span>';
      if (replies.length) replyBtn.appendChild(el('span', 'gb-reply-count', String(replies.length)));
      replyBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (openReplyId === item.id) {
          openReplyId = '';
          delete replyTargets[item.id];
        } else {
          openReplyId = item.id;
          focusReplyId = item.id;
          delete replyTargets[item.id];
        }
        render();
      });
      actions.appendChild(replyBtn);

      return actions;
    }

    function buildReplies(item) {
      var replies = Array.isArray(item.replies) ? item.replies : [];
      if (!replies.length) return null;
      var wrap = el('div', 'gb-replies');
      replies.forEach(function (r) {
        var row = el('div', 'gb-reply');
        var name = (r.nickname || '').trim() || '匿名访客';
        row.appendChild(el('span', 'gb-reply-name', name));

        // 这条回复是回复另一条回复时，标出被回复的人
        var replyToName = (r.replyToName || '').trim();
        if (replyToName) {
          row.appendChild(el('span', 'gb-reply-at', '回复 @' + replyToName));
        }

        row.appendChild(el('span', 'gb-reply-text', (r.message || '').trim()));
        var t = formatTime(r.createdAt);
        if (t) row.appendChild(el('time', 'gb-reply-time', t));

        var toBtn = el('button', 'gb-reply-to', '回复');
        toBtn.type = 'button';
        toBtn.title = '回复 ' + name;
        toBtn.setAttribute('aria-label', '回复 ' + name);
        var active = replyTargets[item.id];
        if (active && active.replyId === r.id) toBtn.classList.add('is-active');
        toBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          replyTargets[item.id] = { replyId: r.id, nickname: name };
          openReplyId = item.id;
          focusReplyId = item.id;
          render();
        });
        row.appendChild(toBtn);

        wrap.appendChild(row);
      });
      return wrap;
    }

    function buildReplyForm(item) {
      var form = el('form', 'gb-reply-form');
      var target = replyTargets[item.id] || null;
      var draft = replyDrafts[item.id] || { nickname: '', message: '' };

      // 正在回复某条回复时，表单顶部显示目标，可取消改为直接回复留言
      if (target && target.replyId) {
        var chip = el('div', 'gb-reply-target');
        chip.appendChild(document.createTextNode('回复 @' + target.nickname));
        var untarget = el('button', 'gb-reply-untarget', '取消');
        untarget.type = 'button';
        untarget.setAttribute('aria-label', '取消回复这条回复');
        untarget.addEventListener('click', function () {
          delete replyTargets[item.id];
          render();
        });
        chip.appendChild(untarget);
        form.appendChild(chip);
      }

      var nick = document.createElement('input');
      nick.type = 'text';
      nick.className = 'gb-reply-nick';
      nick.maxLength = REPLY_NICK_MAX;
      nick.placeholder = '昵称（必填）';
      nick.autocomplete = 'off';
      nick.setAttribute('aria-label', '回复昵称');
      nick.value = draft.nickname || savedNickname().slice(0, REPLY_NICK_MAX);

      var targetName = target && target.replyId ? target.nickname : ((item.nickname || '').trim() || '匿名访客');
      var msg = document.createElement('input');
      msg.type = 'text';
      msg.className = 'gb-reply-msg';
      msg.maxLength = REPLY_MAX;
      msg.placeholder = text.replyToPrefix + targetName + '…（最多 ' + REPLY_MAX + ' 字）';
      msg.autocomplete = 'off';
      msg.setAttribute('aria-label', '回复内容');
      msg.value = draft.message || '';

      function saveDraft() {
        replyDrafts[item.id] = { nickname: nick.value, message: msg.value };
      }
      nick.addEventListener('input', saveDraft);
      msg.addEventListener('input', saveDraft);

      var send = el('button', 'gb-reply-send');
      send.type = 'submit';
      send.innerHTML = '<i class="fas fa-paper-plane"></i>发送';

      var cancel = el('button', 'gb-reply-cancel', '取消');
      cancel.type = 'button';
      cancel.addEventListener('click', function () {
        delete replyDrafts[item.id];
        delete replyTargets[item.id];
        if (openReplyId === item.id) openReplyId = '';
        render();
      });

      form.appendChild(nick);
      form.appendChild(msg);
      form.appendChild(send);
      form.appendChild(cancel);

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        submitReply(item, msg.value, nick.value, replyTargets[item.id] || null);
      });

      if (focusReplyId === item.id) {
        focusReplyId = '';
        setTimeout(function () {
          try {
            msg.focus();
          } catch (err) {
            /* 忽略 */
          }
        }, 0);
      }

      return form;
    }

    function render() {
      listEl.innerHTML = '';
      countEl.textContent = items.length ? '共 ' + items.length + ' 条' : '';
      if (!items.length) {
        emptyEl.textContent = text.empty;
        emptyEl.classList.remove('is-error');
        emptyEl.hidden = false;
        return;
      }
      emptyEl.hidden = true;

      sortedItems().forEach(function (item) {
        var content = (item.message || '').trim();
        if (!content) return;
        var name = (item.nickname || '').trim() || '匿名访客';

        var card = el('article', 'gb-item');

        var avatar = el('div', 'gb-avatar');
        avatar.setAttribute('aria-hidden', 'true');
        avatar.style.setProperty('--gb-hue', String(hueFor(name)));
        avatar.style.setProperty('--gb-hue2', String((hueFor(name) + 30) % 360));
        avatar.textContent = name.charAt(0).toUpperCase();
        card.appendChild(avatar);

        var body = el('div', 'gb-item-body');

        var meta = el('div', 'gb-item-meta');
        meta.appendChild(el('span', 'gb-item-name', name));

        var timeText = formatTime(item.createdAt);
        if (timeText) {
          var timeEl = el('time', 'gb-item-time', timeText);
          meta.appendChild(timeEl);
        }
        body.appendChild(meta);

        body.appendChild(el('p', 'gb-item-text', content));
        body.appendChild(buildActions(item));

        var repliesEl = buildReplies(item);
        if (repliesEl) body.appendChild(repliesEl);

        if (openReplyId === item.id) body.appendChild(buildReplyForm(item));

        card.appendChild(body);

        if (backend.canDelete) {
          var del = el('button', 'gb-del');
          del.type = 'button';
          del.title = text.deleteTitle;
          del.setAttribute('aria-label', text.deleteAria);
          del.innerHTML = '<i class="fas fa-xmark"></i>';
          del.addEventListener('click', function () {
            if (!window.confirm(text.deleteConfirm)) return;
            backend
              .remove(item.id)
              .then(function () {
                items = items.filter(function (x) {
                  return x.id !== item.id;
                });
                delete replyDrafts[item.id];
                delete replyTargets[item.id];
                if (openReplyId === item.id) openReplyId = '';
                render();
              })
              .catch(function (err) {
                setTip(text.deleteFailedPrefix + (err && err.message ? err.message : '未知错误'), true);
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

    emptyEl.textContent = text.loading;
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
        emptyEl.textContent =
          text.loadFailedPrefix +
          (err && err.message ? err.message : '网络异常') +
          '（请检查网络或 board-config.js 中的云端配置）';
        emptyEl.classList.add('is-error');
        emptyEl.hidden = false;
      });

    return {
      reload: function () {
        return backend.list().then(function (list) {
          items = (Array.isArray(list) ? list : []).filter(function (o) {
            return o && String(o.message || '').trim();
          });
          render();
        });
      }
    };
  }

  window.RXIA_BOARD_WIDGET = initBoardWidget;

  function autoInit() {
    var root = document.getElementById('guestbook');
    if (root) initBoardWidget(root, { section: 'guestbook' });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInit);
  } else {
    autoInit();
  }
})();
