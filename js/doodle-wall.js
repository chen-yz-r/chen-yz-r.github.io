/**
 * 手绘留言板（涂鸦墙）
 * 页面：source/guestbook/index.md（里面只有 <div id="doodle-wall"></div>）
 * 这里负责：画笔 / 橡皮擦 / 颜色 / 粗细 / 撤销 / 清空 / 发布 / 涂鸦墙展示 / 大图预览
 * 存储位置由 /js/doodle-config.js 决定：local（本地演示）或 leancloud（云端共享）
 */
(function () {
  'use strict';

  var root = document.getElementById('doodle-wall');
  if (!root) return;

  var cfg = Object.assign(
    {
      storage: 'local',
      localKey: 'rxia-doodle-wall-v1',
      localLimit: 24,
      showModeTip: true,
      maxShow: 60,
      leancloud: { appId: '', appKey: '', serverURL: '', className: 'Doodle', limit: 60 }
    },
    window.DOODLE_CONFIG || {}
  );

  var COLORS = ['#2f3542', '#ff6b81', '#ffa502', '#2ed573', '#1e90ff', '#9c88ff', '#8d6e63'];
  var DEFAULT_COLOR = COLORS[0];
  var MAX_UNDO = 12;

  /* ============================ 存储适配层 ============================ */

  // 本地演示：localStorage
  function createLocalBackend() {
    var key = cfg.localKey;
    var limit = cfg.localLimit || 24;

    function read() {
      try {
        var raw = localStorage.getItem(key);
        var list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
      } catch (e) {
        return [];
      }
    }

    function write(list) {
      try {
        localStorage.setItem(key, JSON.stringify(list));
        return list;
      } catch (e) {
        // 空间不够时丢掉最早的一半再试一次
        list = list.slice(0, Math.max(1, Math.floor(list.length / 2)));
        try {
          localStorage.setItem(key, JSON.stringify(list));
          return list;
        } catch (e2) {
          throw new Error('浏览器本地存储空间不足，无法保存这张画作');
        }
      }
    }

    return {
      mode: 'local',
      canDelete: true,
      list: function () {
        return Promise.resolve(read());
      },
      add: function (item) {
        return new Promise(function (resolve, reject) {
          var rec = {
            id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
            nickname: item.nickname,
            message: item.message,
            image: item.image,
            createdAt: new Date().toISOString()
          };
          var list = read();
          list.unshift(rec);
          if (list.length > limit) list = list.slice(0, limit);
          try {
            write(list);
            resolve(rec);
          } catch (err) {
            reject(err);
          }
        });
      },
      remove: function (id) {
        return new Promise(function (resolve, reject) {
          try {
            write(
              read().filter(function (x) {
                return x.id !== id;
              })
            );
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      }
    };
  }

  // 云端共享：LeanCloud REST API（不依赖 SDK）
  function createLeanCloudBackend(opts) {
    opts = opts || {};
    var appId = String(opts.appId || '').trim();
    var appKey = String(opts.appKey || '').trim();
    if (!appId || !appKey) return null;

    var base = String(opts.serverURL || 'https://' + appId.slice(0, 8) + '.api.lncldglobal.com').replace(/\/+$/, '');
    var url = base + '/1.1/classes/' + (opts.className || 'Doodle');
    var headers = {
      'X-LC-Id': appId,
      'X-LC-Key': appKey,
      'Content-Type': 'application/json'
    };

    function parse(res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          if (!res.ok) {
            var msg = (data && (data.error || data.message)) || 'HTTP ' + res.status;
            throw new Error('云端返回错误：' + msg);
          }
          return data;
        });
    }

    return {
      mode: 'leancloud',
      canDelete: false,
      list: function () {
        return fetch(url + '?limit=' + (opts.limit || 60) + '&order=-createdAt', { headers: headers })
          .then(parse)
          .then(function (data) {
            return (data.results || [])
              .map(function (o) {
                return {
                  id: o.objectId,
                  nickname: o.nickname || '',
                  message: o.message || '',
                  image: o.image || '',
                  createdAt: o.createdAt || ''
                };
              })
              .filter(function (o) {
                return o.image;
              });
          });
      },
      add: function (item) {
        return fetch(url, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({ nickname: item.nickname, message: item.message, image: item.image })
        })
          .then(parse)
          .then(function (data) {
            return {
              id: data.objectId,
              nickname: item.nickname,
              message: item.message,
              image: item.image,
              createdAt: data.createdAt || new Date().toISOString()
            };
          });
      },
      remove: function () {
        return Promise.reject(new Error('云端模式不支持删除'));
      }
    };
  }

  var backend = null;
  var modeNote = '';
  if (cfg.storage === 'leancloud') {
    backend = createLeanCloudBackend(cfg.leancloud);
    if (!backend) modeNote = 'LeanCloud 的 appId / appKey 还没填完整，已自动回退到本地演示模式。';
  }
  if (!backend) {
    backend = createLocalBackend();
    if (!modeNote && cfg.storage !== 'leancloud') {
      modeNote = '当前是本地演示模式：画作只保存在你自己的浏览器里，别人看不到。想让大家都能留言，按 source/js/doodle-config.js 里的说明填好 LeanCloud 配置即可。';
    }
  }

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

  /* ============================ 首次加载 ============================ */

  emptyEl.textContent = '正在加载画作…';
  emptyEl.hidden = false;
  backend
    .list()
    .then(function (list) {
      items = Array.isArray(list) ? list : [];
      renderWall();
    })
    .catch(function (err) {
      emptyEl.textContent = '加载失败：' + (err && err.message ? err.message : '网络异常') + '（请检查网络或 doodle-config.js 中的云端配置）';
      emptyEl.classList.add('is-error');
      emptyEl.hidden = false;
    });
})();
