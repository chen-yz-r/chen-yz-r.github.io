/**
 * 留言板 / 画画留言板共用的存储适配层
 * 对外暴露 createBoardStore(section)：
 *   section = 'guestbook'、'doodle' 或 'post'（文章评论，需额外传 { postId }）
 * 返回 { mode, canDelete, note, showModeTip, list(), add(item), remove(id), like(id, liked), reply(id, item),
 *        addComment(doodleId, item), removeComment(doodleId, commentId) }
 * reply 的 item 可带 replyToId（回复某条回复）；addComment 的 item 可带 replyToId（回复画作下的某条评论 / 回复）
 * 另外暴露 window.RXIA_NICK（get / set），用 localStorage 记住访客上次填写的昵称。
 * 存储方式由 /js/board-config.js 里的 storage 决定：local（localStorage）或 cloudflare（Cloudflare Worker + D1）
 */
(function (global) {
  'use strict';

  var cfg = global.BOARD_CONFIG || {};
  var cf = cfg.cloudflare || {};
  var REQUEST_TIMEOUT = 15000;
  var ADMIN_KEY = 'rxia-admin-token';

  // 管理员口令只存在当前标签页的 sessionStorage：关掉标签页即失效，不会留在电脑上
  function getAdminToken() {
    try {
      return sessionStorage.getItem(ADMIN_KEY) || '';
    } catch (e) {
      return '';
    }
  }
  function setAdminToken(token) {
    try {
      if (token) sessionStorage.setItem(ADMIN_KEY, token);
      else sessionStorage.removeItem(ADMIN_KEY);
    } catch (e) {
      /* 隐私模式等场景下忽略 */
    }
  }
  function notifyAdminChange() {
    try {
      global.dispatchEvent(new Event('rxia-admin-change'));
    } catch (e) {
      /* 忽略 */
    }
  }
  global.RXIA_ADMIN = {
    getToken: getAdminToken,
    setToken: function (token) {
      setAdminToken(token);
      notifyAdminChange();
    },
    clearToken: function () {
      setAdminToken('');
      notifyAdminChange();
    },
    isAdmin: function () {
      return !!getAdminToken();
    }
  };

  // 昵称记忆：发布留言 / 评论 / 回复成功后记住昵称，下次自动填好，改掉后也会更新
  var NICK_KEY = 'rxia-nickname-v1';
  function getNickname() {
    try {
      return String(localStorage.getItem(NICK_KEY) || '').trim();
    } catch (e) {
      return '';
    }
  }
  function setNickname(value) {
    var text = String(value || '').trim();
    if (!text) return;
    var previous = getNickname();
    try {
      localStorage.setItem(NICK_KEY, text);
    } catch (e) {
      /* 隐私模式等场景下忽略 */
    }
    if (previous !== text) {
      try {
        global.dispatchEvent(new CustomEvent('rxia-nick-change', { detail: { nickname: text, previous: previous } }));
      } catch (e) {
        /* 忽略不支持 CustomEvent 的环境 */
      }
    }
  }
  global.RXIA_NICK = {
    get: getNickname,
    set: setNickname
  };

  // 访客标识：用于点赞去重（同一个浏览器对同一条留言只能赞一次），存在 localStorage
  var VISITOR_KEY = 'rxia-visitor-v1';
  function getVisitorId() {
    try {
      var v = localStorage.getItem(VISITOR_KEY) || '';
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
        v =
          global.crypto && typeof global.crypto.randomUUID === 'function'
            ? global.crypto.randomUUID()
            : 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(VISITOR_KEY, v);
      }
      return v;
    } catch (e) {
      return '';
    }
  }

  // 本地演示：localStorage
  function createLocalBackend(opts) {
    var key = opts.localKey;
    var limit = opts.localLimit || 50;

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
          throw new Error('浏览器本地存储空间不足，无法保存');
        }
      }
    }

    return {
      mode: 'local',
      canDelete: true,
      list: function () {
        return Promise.resolve(
          read().map(function (x) {
            return {
              id: x.id,
              nickname: x.nickname || '',
              message: x.message || '',
              image: x.image || '',
              createdAt: x.createdAt || '',
              likes: Number(x.likes) || 0,
              liked: !!x.liked,
              replies: Array.isArray(x.replies) ? x.replies : [],
              comments: Array.isArray(x.comments) ? x.comments : []
            };
          })
        );
      },
      add: function (item) {
        return new Promise(function (resolve, reject) {
          var nickname = String(item.nickname || '').trim();
          if (!nickname) return reject(new Error('请先填写昵称'));
          var rec = {
            id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
            nickname: nickname,
            message: item.message,
            image: item.image || '',
            createdAt: new Date().toISOString(),
            likes: 0,
            liked: false,
            replies: [],
            comments: []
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
      like: function (id, liked) {
        return new Promise(function (resolve, reject) {
          try {
            var list = read();
            var rec = null;
            list.forEach(function (x) {
              if (x.id === id) rec = x;
            });
            if (!rec) return reject(new Error('这条内容已经不存在了'));
            var n = Number(rec.likes) || 0;
            var cur = !!rec.liked;
            if (!!liked !== cur) {
              n = Math.max(0, n + (liked ? 1 : -1));
              rec.likes = n;
              rec.liked = !!liked;
              write(list);
            }
            resolve({ liked: !!rec.liked, likes: n });
          } catch (err) {
            reject(err);
          }
        });
      },
      reply: function (id, item) {
        return new Promise(function (resolve, reject) {
          try {
            var list = read();
            var rec = null;
            list.forEach(function (x) {
              if (x.id === id) rec = x;
            });
            if (!rec) return reject(new Error('这条内容已经不存在了'));
            var nickname = String(item.nickname || '').trim();
            if (!nickname) return reject(new Error('请先填写昵称'));
            if (!Array.isArray(rec.replies)) rec.replies = [];
            var replyToId = String(item.replyToId || '').trim();
            var replyToName = '';
            if (replyToId) {
              var target = null;
              rec.replies.forEach(function (x) {
                if (x.id === replyToId) target = x;
              });
              if (!target) return reject(new Error('要回复的评论已经不存在了'));
              replyToName = target.nickname || '';
            }
            var r = {
              id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
              nickname: nickname,
              message: item.message || '',
              createdAt: new Date().toISOString(),
              replyToId: replyToId,
              replyToName: replyToName
            };
            rec.replies.push(r);
            write(list);
            resolve(r);
          } catch (err) {
            reject(err);
          }
        });
      },
      addComment: function (doodleId, item) {
        return new Promise(function (resolve, reject) {
          try {
            var nickname = String(item.nickname || '').trim();
            if (!nickname) return reject(new Error('请先填写昵称'));
            var message = String(item.message || '').trim();
            if (!message) return reject(new Error('评论内容不能为空'));
            var list = read();
            var rec = null;
            list.forEach(function (x) {
              if (x.id === doodleId) rec = x;
            });
            if (!rec) return reject(new Error('这张画作已经不存在了'));
            if (!Array.isArray(rec.comments)) rec.comments = [];
            var replyToId = String(item.replyToId || '').trim();
            var replyToName = '';
            if (replyToId) {
              var target = null;
              rec.comments.forEach(function (x) {
                if (x.id === replyToId) target = x;
              });
              if (!target) return reject(new Error('要回复的评论已经不存在了'));
              replyToName = target.nickname || '';
            }
            var cmt = {
              id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
              nickname: nickname,
              message: message,
              createdAt: new Date().toISOString(),
              replyToId: replyToId,
              replyToName: replyToName
            };
            rec.comments.push(cmt);
            write(list);
            resolve(cmt);
          } catch (err) {
            reject(err);
          }
        });
      },
      removeComment: function (doodleId, commentId) {
        return new Promise(function (resolve, reject) {
          try {
            var list = read();
            var rec = null;
            list.forEach(function (x) {
              if (x.id === doodleId) rec = x;
            });
            if (!rec) return reject(new Error('这张画作已经不存在了'));
            if (Array.isArray(rec.comments)) {
              // 连同它下面的回复一起删掉
              var removeIds = [commentId];
              for (var i = 0; i < removeIds.length; i++) {
                for (var j = 0; j < rec.comments.length; j++) {
                  var c = rec.comments[j];
                  if (c.replyToId === removeIds[i] && removeIds.indexOf(c.id) === -1) removeIds.push(c.id);
                }
              }
              rec.comments = rec.comments.filter(function (c) {
                return removeIds.indexOf(c.id) === -1;
              });
            }
            write(list);
            resolve();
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

  // 云端共享：Cloudflare Worker + D1（接口说明见 cloudflare/worker.js）
  function createCloudflareBackend(opts) {
    var base = String((opts.cloudflare || {}).baseURL || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s/]+/i.test(base)) return null;

    var url = base + '/' + opts.endpoint;

    function request(target, options) {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = controller
        ? setTimeout(function () {
            controller.abort();
          }, REQUEST_TIMEOUT)
        : null;
      if (controller) options.signal = controller.signal;

      return fetch(target, options)
        .catch(function (err) {
          if (err && err.name === 'AbortError') throw new Error('请求超时，请检查网络后重试');
          throw new Error('无法连接到留言服务，请检查网络后重试');
        })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              if (!res.ok) {
                var e = new Error((data && data.error) || 'HTTP ' + res.status);
                e.status = res.status;
                throw e;
              }
              return data;
            });
        })
        .then(
          function (data) {
            if (timer) clearTimeout(timer);
            return data;
          },
          function (err) {
            if (timer) clearTimeout(timer);
            throw err;
          }
        );
    }

    function mapComment(r) {
      return {
        id: r.id || '',
        nickname: r.nickname || '',
        message: r.message || '',
        createdAt: r.createdAt || '',
        replyToId: r.replyToId || '',
        replyToName: r.replyToName || ''
      };
    }

    function toItem(o) {
      var replies = Array.isArray(o.replies) ? o.replies.map(mapComment) : [];
      var comments = Array.isArray(o.comments) ? o.comments.map(mapComment) : [];
      return {
        id: o.id,
        nickname: o.nickname || '',
        message: o.message || '',
        image: o.image || '',
        createdAt: o.createdAt || '',
        likes: Number(o.likes) || 0,
        liked: !!o.liked,
        replies: replies,
        comments: comments
      };
    }

    var api = {
      mode: 'cloudflare',
      list: function () {
        var visitorId = getVisitorId();
        var target = url + '?limit=' + (opts.limit || 60) + (visitorId ? '&visitorId=' + encodeURIComponent(visitorId) : '');
        return request(target, {
          method: 'GET',
          headers: { Accept: 'application/json' }
        }).then(function (data) {
          return (data.items || []).map(toItem);
        });
      },
      add: function (item) {
        var body = { nickname: item.nickname, message: item.message };
        if (item.image) body.image = item.image;
        return request(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (data) {
          return toItem(data.item || {});
        });
      },
      like: function (id, liked) {
        var visitorId = getVisitorId();
        if (!visitorId) return Promise.reject(new Error('浏览器禁用了本地存储，无法点赞'));
        return request(url + '/' + encodeURIComponent(id) + '/like', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorId: visitorId, action: liked ? 'like' : 'unlike' })
        });
      },
      reply: function (id, item) {
        var body = { nickname: item.nickname, message: item.message };
        if (item.replyToId) body.replyToId = item.replyToId;
        return request(url + '/' + encodeURIComponent(id) + '/reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (data) {
          return mapComment(data.item || {});
        });
      },
      addComment: function (doodleId, item) {
        var body = { nickname: item.nickname, message: item.message };
        if (item.replyToId) body.replyToId = item.replyToId;
        return request(url + '/' + encodeURIComponent(doodleId) + '/comments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (data) {
          return mapComment(data.item || {});
        });
      },
      removeComment: function (doodleId, commentId) {
        var token2 = getAdminToken();
        if (!token2) return Promise.reject(new Error('请先点击「管理员」输入口令'));
        return request(
          url + '/' + encodeURIComponent(doodleId) + '/comments/' + encodeURIComponent(commentId),
          {
            method: 'DELETE',
            headers: { Authorization: 'Bearer ' + token2 }
          }
        ).catch(function (err) {
          if (err && (err.status === 401 || err.status === 503)) {
            setAdminToken('');
            notifyAdminChange();
          }
          throw err;
        });
      },
      // 只有输入管理员口令后才允许删除；删除失败（口令过期/错误）时自动退出管理员模式
      remove: function (id) {
        var token = getAdminToken();
        if (!token) return Promise.reject(new Error('请先点击「管理员」输入口令'));
        return request(url + '/' + encodeURIComponent(id), {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + token }
        }).catch(function (err) {
          if (err && (err.status === 401 || err.status === 503)) {
            setAdminToken('');
            notifyAdminChange();
          }
          throw err;
        });
      }
    };
    Object.defineProperty(api, 'canDelete', {
      get: function () {
        return !!getAdminToken();
      }
    });
    return api;
  }

  global.createBoardStore = function (section, extra) {
    var sc = cfg[section] || {};
    extra = extra || {};
    var isPost = section === 'post';
    var postId = String(extra.postId || '').trim();
    var opts = {
      localKey: isPost
        ? (sc.localKeyPrefix || 'rxia-post-comments-') + (postId || 'unknown')
        : sc.localKey || 'rxia-' + section + '-v1',
      localLimit: sc.localLimit || 50,
      endpoint: isPost
        ? 'posts/' + encodeURIComponent(postId || 'unknown') + '/comments'
        : sc.endpoint || section,
      limit: sc.limit || 60,
      cloudflare: cf
    };
    var label = section === 'doodle' ? '画作' : isPost ? '评论' : '留言';
    var storage = cfg.storage || 'local';
    var backend = null;
    var note = '';

    if (storage === 'cloudflare') {
      backend = createCloudflareBackend(opts);
      if (!backend) note = '云端留言服务尚未配置完整，已回退到本地演示模式：' + label + '只保存在你自己的浏览器里。';
    }
    if (!backend) {
      backend = createLocalBackend(opts);
      if (!note && storage !== 'cloudflare') {
        note = '当前是本地演示模式：' + label + '只保存在你自己的浏览器里，别人看不到。';
      }
    }

    backend.note = note;
    backend.showModeTip = cfg.showModeTip !== false;
    return backend;
  };
})(window);
