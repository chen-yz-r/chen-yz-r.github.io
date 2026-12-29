/**
 * 画画留言板（涂鸦墙）
 * 页面：source/guestbook/index.md 的「画画板」标签里（<div id="doodle-wall"></div>）
 * 负责：画笔 / 橡皮擦 / 颜色 / 粗细 / 撤销 / 清空 / 发布 / 涂鸦墙展示 / 大图预览
 * 存储由 /js/board-config.js 与 /js/board-store.js 统一管理：local（本地演示）或 cloudflare（云端共享）
 */
(function () {
  'use strict';

  var root = document.getElementById('doodle-wall');
  if (!root) return;

  var rawCfg = window.BOARD_CONFIG || {};
  var cfg = { maxShow: 60, showModeTip: rawCfg.showModeTip !== false };
  var backend = typeof window.createBoardStore === 'function' ? window.createBoardStore('doodle') : null;
  if (!backend) {
    root.innerHTML = '<p class="dw-empty is-error">存储初始化失败，请刷新页面重试。</p>';
    return;
  }
  var modeNote = backend.note || '';

  var COLORS = ['#2f3542', '#ff6b81', '#ffa502', '#2ed573', '#1e90ff', '#9c88ff', '#8d6e63'];
  var DEFAULT_COLOR = COLORS[0];
  var MAX_UNDO = 12;

  /* ============================ 页面骨架 ============================ */

  root.innerHTML = [
    '<div class="dw-editor">',
    '<div class="dw-toolbar">',
    '<div class="dw-group dw-colors" role="group" aria-label="画笔颜色">',
    COLORS.map(function (c) {
      return '<button type="button" class="dw-swatch' + (c === DEFAULT_COLOR ? ' is-active' : '') + '" data-color="' + c + '" style="--c:' + c + '" title="' + c + '" aria-label="颜色 ' + c + '"></button>';
    }).join(''),
    '</div>',
    '<div class="dw-group dw-sizes" role="group" aria-label="画笔粗细">',
    '<button type="button" class="dw-tool dw-size" data-size="3">细</button>',
    '<button type="button" class="dw-tool dw-size is-active" data-size="8">中</button>',
    '<button type="button" class="dw-tool dw-size" data-size="16">粗</button>',
    '</div>',
    '<div class="dw-group dw-actions">',
    '<button type="button" class="dw-tool dw-eraser" title="橡皮擦"><i class="fas fa-eraser"></i>橡皮擦</button>',
    '<button type="button" class="dw-tool dw-undo" title="撤销上一笔"><i class="fas fa-rotate-left"></i>撤销</button>',
    '<button type="button" class="dw-tool dw-clear" title="清空画布"><i class="fas fa-trash-can"></i>清空</button>',
    '</div>',
    '</div>',
    '<div class="dw-board"><canvas class="dw-canvas" width="640" height="480" aria-label="涂鸦画布"></canvas></div>',
    '<div class="dw-meta">',
    '<input class="dw-nick" type="text" maxlength="16" placeholder="昵称（选填）" autocomplete="off" aria-label="昵称">',
    '<input class="dw-msg" type="text" maxlength="50" placeholder="附一句话（选填）" autocomplete="off" aria-label="留言">',
    '<button type="button" class="dw-submit"><i class="fas fa-paper-plane"></i>发布画作</button>',
    '</div>',
    '<p class="dw-tip" hidden></p>',
    '<p class="dw-mode-note" hidden></p>',
    '</div>',
    '<section class="dw-wall">',
    '<div class="dw-wall-head"><span class="dw-wall-title"><i class="fas fa-palette"></i>大家的涂鸦</span><span class="dw-count"></span></div>',
    '<div class="dw-list"></div>',
    '<p class="dw-empty" hidden></p>',
    '</section>',
    '<div class="dw-modal" role="dialog" aria-modal="true" aria-label="查看画作"><figure class="dw-modal-inner"><img alt="涂鸦大图"><figcaption></figcaption></figure></div>'
  ].join('');

  var $ = function (sel) {
    return root.querySelector(sel);
  };
  var canvas = $('.dw-canvas');
  var ctx = canvas.getContext('2d');
  var nickInput = $('.dw-nick');
  var msgInput = $('.dw-msg');
  var submitBtn = $('.dw-submit');
  var tipEl = $('.dw-tip');
  var modeNoteEl = $('.dw-mode-note');
  var listEl = $('.dw-list');
  var countEl = $('.dw-count');
  var emptyEl = $('.dw-empty');
  var modalEl = $('.dw-modal');
  var modalImg = $('.dw-modal-inner img');
  var modalCap = $('.dw-modal-inner figcaption');
  var wallEl = $('.dw-wall');
  var eraserBtn = $('.dw-eraser');
  var sizeBtns = root.querySelectorAll('.dw-size');
  var swatches = root.querySelectorAll('.dw-swatch');

  if (!ctx) return;

  if (modeNote && cfg.showModeTip !== false) {
    modeNoteEl.textContent = modeNote;
    modeNoteEl.hidden = false;
  }

  /* ============================ 画布逻辑 ============================ */

  var color = DEFAULT_COLOR;
  var size = 8;
  var tool = 'brush'; // brush | eraser
  var undoStack = [];
  var drawing = false;
  var lastPoint = null;
  var publishing = false;
  var items = [];

  function paintWhite() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  paintWhite();

  function pushHistory() {
    undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  }

  function getPoint(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height
    };
  }

  function brushWidth() {
    return tool === 'eraser' ? Math.max(14, size * 2.5) : size;
  }

  function strokeColor() {
    return tool === 'eraser' ? '#ffffff' : color;
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    pushHistory();
    drawing = true;
    lastPoint = getPoint(e);
    ctx.beginPath();
    ctx.fillStyle = strokeColor();
    ctx.arc(lastPoint.x, lastPoint.y, brushWidth() / 2, 0, Math.PI * 2);
    ctx.fill();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* 忽略不支持捕获的浏览器 */
    }
  }

  function onMove(e) {
    if (!drawing) return;
    e.preventDefault();
    var p = getPoint(e);
    ctx.beginPath();
    ctx.strokeStyle = strokeColor();
    ctx.lineWidth = brushWidth();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPoint = p;
  }

  function onUp(e) {
    if (!drawing) return;
    drawing = false;
    lastPoint = null;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* 忽略 */
    }
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  function isBlank() {
    var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (var i = 0; i < data.length; i += 4) {
      if (data[i] < 248 || data[i + 1] < 248 || data[i + 2] < 248) return false;
    }
    return true;
  }

  function setActive(list, target) {
    Array.prototype.forEach.call(list, function (el) {
      el.classList.toggle('is-active', el === target);
    });
  }

  Array.prototype.forEach.call(swatches, function (btn) {
    btn.addEventListener('click', function () {
      color = btn.getAttribute('data-color') || DEFAULT_COLOR;
      tool = 'brush';
      eraserBtn.classList.remove('is-active');
      setActive(swatches, btn);
    });
  });

  Array.prototype.forEach.call(sizeBtns, function (btn) {
    btn.addEventListener('click', function () {
      size = parseInt(btn.getAttribute('data-size'), 10) || 8;
      setActive(sizeBtns, btn);
    });
  });

  eraserBtn.addEventListener('click', function () {
    tool = tool === 'eraser' ? 'brush' : 'eraser';
    eraserBtn.classList.toggle('is-active', tool === 'eraser');
  });

  $('.dw-undo').addEventListener('click', function () {
    if (!undoStack.length) {
      setTip('已经退到最开始啦，没有可以撤销的步骤了', true);
      return;
    }
    ctx.putImageData(undoStack.pop(), 0, 0);
    setTip('', false);
  });

  $('.dw-clear').addEventListener('click', function () {
    if (isBlank()) return;
    pushHistory();
    paintWhite();
    setTip('', false);
  });

  /* ============================ 提示与发布 ============================ */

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
    submitBtn.innerHTML = busy ? '<i class="fas fa-spinner fa-spin"></i>发布中…' : '<i class="fas fa-paper-plane"></i>发布画作';
  }

  function publish() {
    if (publishing) return;
    if (isBlank()) {
      setTip('画布还是空白的，先画点什么再发布吧～', true);
      return;
    }
    var item = {
      nickname: (nickInput.value || '').trim().slice(0, 16) || '匿名访客',
      message: (msgInput.value || '').trim().slice(0, 50),
      image: canvas.toDataURL('image/jpeg', 0.82)
    };
    setBusy(true);
    setTip('', false);

    backend
      .add(item)
      .then(function (rec) {
        items.unshift(rec);
        if (items.length > (cfg.maxShow || 60)) items.length = cfg.maxShow || 60;
        renderWall();
        paintWhite();
        undoStack = [];
        nickInput.value = '';
        msgInput.value = '';
        setTip('发布成功，谢谢你的涂鸦！它已经出现在下面的涂鸦墙里了 🎉', false);
        if (wallEl.scrollIntoView) wallEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function (err) {
        setTip('发布失败：' + (err && err.message ? err.message : '网络或配置异常') + '。画作还在画布上，可以稍后再试。', true);
      })
      .then(function () {
        setBusy(false);
      });
  }

  submitBtn.addEventListener('click', publish);
  [nickInput, msgInput].forEach(function (input) {
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        publish();
      }
    });
  });

  /* ============================ 涂鸦墙展示 ============================ */

  function safeImage(src) {
    if (!src) return '';
    return /^data:image\/(png|jpe?g|webp);base64,/i.test(src) || /^https?:\/\//i.test(src) ? src : '';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatTime(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function renderWall() {
    listEl.innerHTML = '';
    countEl.textContent = items.length ? '共 ' + items.length + ' 张' : '';
    if (!items.length) {
      emptyEl.textContent = '还没有人涂鸦，来做第一个吧～';
      emptyEl.classList.remove('is-error');
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    items.forEach(function (item) {
      var src = safeImage(item.image);
      if (!src) return;

      var card = document.createElement('div');
      card.className = 'dw-card';

      var img = document.createElement('img');
      img.src = src;
      img.alt = '涂鸦';
      img.loading = 'lazy';
      img.addEventListener('click', function () {
        openModal(item, src);
      });
      card.appendChild(img);

      var info = document.createElement('div');
      info.className = 'dw-card-info';

      var name = document.createElement('div');
      name.className = 'dw-card-name';
      name.textContent = item.nickname || '匿名访客';
      info.appendChild(name);

      if (item.message) {
        var msg = document.createElement('div');
        msg.className = 'dw-card-msg';
        msg.textContent = item.message;
        info.appendChild(msg);
      }

      var timeText = formatTime(item.createdAt);
      if (timeText) {
        var time = document.createElement('div');
        time.className = 'dw-card-time';
        time.textContent = timeText;
        info.appendChild(time);
      }
      card.appendChild(info);

      if (backend.canDelete) {
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'dw-del';
        del.title = '删除这张画作';
        del.setAttribute('aria-label', '删除');
        del.innerHTML = '<i class="fas fa-xmark"></i>';
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!window.confirm('确定删除这张画作吗？删除后无法恢复。')) return;
          backend
            .remove(item.id)
            .then(function () {
              items = items.filter(function (x) {
                return x.id !== item.id;
              });
              renderWall();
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

  function openModal(item, src) {
    modalImg.src = src;
    modalCap.textContent = (item.nickname || '匿名访客') + (item.message ? '：' + item.message : '') + (formatTime(item.createdAt) ? ' · ' + formatTime(item.createdAt) : '');
    modalEl.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    modalEl.classList.remove('is-open');
    modalImg.removeAttribute('src');
    document.body.style.overflow = '';
  }

  modalEl.addEventListener('click', closeModal);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalEl.classList.contains('is-open')) closeModal();
  });

  // 管理员模式切换后重新渲染，让删除按钮显示 / 隐藏
  window.addEventListener('rxia-admin-change', function () {
    renderWall();
  });

  /* ============================ 首次加载 ============================ */

  emptyEl.textContent = '正在加载画作…';
  emptyEl.hidden = false;
  backend
    .list()
    .then(function (list) {
      items = (Array.isArray(list) ? list : []).filter(function (o) {
        return o && o.image;
      });
      renderWall();
    })
    .catch(function (err) {
      emptyEl.textContent = '加载失败：' + (err && err.message ? err.message : '网络异常') + '（请检查网络或 board-config.js 中的云端配置）';
      emptyEl.classList.add('is-error');
      emptyEl.hidden = false;
    });
})();
