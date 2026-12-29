/**
 * 文章底部评论区
 * ------------------------------------------------------------
 * 作用：在每篇文章（文章页 #post）底部插入一个评论区，复用留言板的点赞 / 回复 / 排序组件。
 * 文章标识取自页面的 canonical 路径（如 2026/12/22/hello-blog），不同文章的评论互不干扰。
 * 依赖：/js/guestbook.js（提供 window.RXIA_BOARD_WIDGET）、/js/board-store.js、/js/board-config.js
 */
(function () {
  'use strict';

  var TEXT = {
    composerTitle: '写一条评论',
    composerSub: '说说你的想法，不用登录',
    placeholder: '想说点什么…（最多 300 字）',
    submit: '发布评论',
    wallTitle: '大家的评论',
    empty: '还没有评论，来写下第一条吧～',
    loading: '正在加载评论…',
    publishSuccess: '评论发布成功，谢谢你的评论！',
    likeTitle: '给这条评论点个赞',
    replyTitle: '回复这条评论',
    deleteTitle: '删除这条评论',
    deleteAria: '删除评论',
    deleteConfirm: '确定删除这条评论吗？删除后无法恢复。',
    itemNoun: '评论'
  };

  function getPostKey() {
    var raw = '';
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) raw = canonical.getAttribute('href') || '';
    var path = '';
    if (raw) {
      try {
        path = new URL(raw, window.location.origin).pathname;
      } catch (err) {
        path = window.location.pathname;
      }
    } else {
      path = window.location.pathname;
    }
    path = path.replace(/\/index\.html$/i, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    try {
      path = decodeURIComponent(path);
    } catch (err) {
      /* 保留原值 */
    }
    return path.slice(0, 160);
  }

  function init() {
    if (document.getElementById('post-comments')) return;

    var post = document.getElementById('post');
    var article = document.getElementById('article-container');
    if (!post || !article) return;

    var postId = getPostKey();
    if (!postId) return;

    if (typeof window.RXIA_BOARD_WIDGET !== 'function') return;

    var host = document.createElement('div');
    host.id = 'post-comments';
    host.className = 'post-comments';

    // 放在标签 / 分享栏之后（页面模板里 #post 的直接子元素）
    var anchor = post.querySelector('.tag_share') || post.querySelector('.post-copyright') || article;
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(host, anchor.nextSibling);
    } else {
      post.appendChild(host);
    }

    window.RXIA_BOARD_WIDGET(host, {
      section: 'post',
      postId: postId,
      text: TEXT
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
