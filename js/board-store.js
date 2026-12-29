/**
 * 留言板 / 画画留言板共用的存储适配层
 * 对外暴露 createBoardStore(section)：
 *   section = 'guestbook' 或 'doodle'
 * 返回 { mode, canDelete, note, showModeTip, list(), add(item), remove(id) }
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
        return Promise.resolve(read());
      },
      add: function (item) {
        return new Promise(function (resolve, reject) {
          var rec = {
            id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
            nickname: item.nickname,
            message: item.message,
            image: item.image || '',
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

    function toItem(o) {
      return {
        id: o.id,
        nickname: o.nickname || '',
        message: o.message || '',
        image: o.image || '',
        createdAt: o.createdAt || ''
      };
    }

    var api = {
      mode: 'cloudflare',
      list: function () {
        return request(url + '?limit=' + (opts.limit || 60), {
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

  global.createBoardStore = function (section) {
    var sc = cfg[section] || {};
    var opts = {
      localKey: sc.localKey || 'rxia-' + section + '-v1',
      localLimit: sc.localLimit || 50,
      endpoint: sc.endpoint || section,
      limit: sc.limit || 60,
      cloudflare: cf
    };
    var label = section === 'doodle' ? '画作' : '留言';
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
