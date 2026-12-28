/**
 * 留言板 / 画画留言板共用的存储适配层
 * 对外暴露 createBoardStore(section)：
 *   section = 'guestbook' 或 'doodle'
 * 返回 { mode, canDelete, note, showModeTip, list(), add(item), remove(id) }
 * 存储方式由 /js/board-config.js 里的 storage 决定：local（localStorage）或 leancloud（REST API）
 */
(function (global) {
  'use strict';

  var cfg = global.BOARD_CONFIG || {};
  var lc = cfg.leancloud || {};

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

  // 云端共享：LeanCloud REST API（不依赖 SDK）
  function createLeanCloudBackend(opts) {
    var apps = opts.leancloud || {};
    var appId = String(apps.appId || '').trim();
    var appKey = String(apps.appKey || '').trim();
    if (!appId || !appKey) return null;

    var base = String(apps.serverURL || 'https://' + appId.slice(0, 8) + '.api.lncldglobal.com').replace(/\/+$/, '');
    var url = base + '/1.1/classes/' + opts.className;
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
            return (data.results || []).map(function (o) {
              return {
                id: o.objectId,
                nickname: o.nickname || '',
                message: o.message || '',
                image: o.image || '',
                createdAt: o.createdAt || ''
              };
            });
          });
      },
      add: function (item) {
        var body = { nickname: item.nickname, message: item.message };
        if (item.image) body.image = item.image;
        return fetch(url, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(body)
        })
          .then(parse)
          .then(function (data) {
            return {
              id: data.objectId,
              nickname: item.nickname,
              message: item.message,
              image: item.image || '',
              createdAt: data.createdAt || new Date().toISOString()
            };
          });
      },
      remove: function () {
        return Promise.reject(new Error('云端模式不支持删除'));
      }
    };
  }

  global.createBoardStore = function (section) {
    var sc = cfg[section] || {};
    var opts = {
      localKey: sc.localKey || 'rxia-' + section + '-v1',
      localLimit: sc.localLimit || 50,
      className: sc.className || section,
      limit: sc.limit || 60,
      leancloud: lc
    };
    var label = section === 'doodle' ? '画作' : '留言';
    var storage = cfg.storage || 'local';
    var backend = null;
    var note = '';

    if (storage === 'leancloud') {
      backend = createLeanCloudBackend(opts);
      if (!backend) note = 'LeanCloud 的 appId / appKey 还没填完整，已自动回退到本地演示模式。';
    }
    if (!backend) {
      backend = createLocalBackend(opts);
      if (!note && storage !== 'leancloud') {
        note = '当前是本地演示模式：' + label + '只保存在你自己的浏览器里，别人看不到。想让大家都能看到，按 source/js/board-config.js 里的说明填好 LeanCloud 配置即可。';
      }
    }

    backend.note = note;
    backend.showModeTip = cfg.showModeTip !== false;
    return backend;
  };
})(window);
