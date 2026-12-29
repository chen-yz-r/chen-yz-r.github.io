/**
 * 留言板（文字留言 + 画画板）的存储配置
 * ------------------------------------------------------------
 * storage: 'local'       —— 本地演示：留言 / 画作只存在当前浏览器（localStorage），
 *                           只有自己能看到，不需要任何账号。
 * storage: 'cloudflare'  —— 云端共享：留言和画作存到 Cloudflare Worker + D1，
 *                           所有访客都能看到、都能发布。部署方法见 cloudflare/README.md。
 *
 * 备注：原本想用的 LeanCloud 已于 2026-01-12 停止新用户注册、2027-01-12 停服，
 *       所以改用 Cloudflare Workers + D1。
 *
 * 开启云端共享只需 4 步（详细步骤见 cloudflare/README.md）：
 *   1. 注册 Cloudflare，新建 D1 数据库 rxia-boards，在控制台执行 cloudflare/schema.sql 建表；
 *   2. 新建 Worker，把 cloudflare/worker.js 粘贴进去，绑定 D1（变量名必须是 DB）并部署；
 *   3. 给 Worker 绑定自定义域名（如 api.rxia.top），使国内访客也能访问；
 *   4. 把地址填到下面的 baseURL（形如 'https://api.rxia.top'，不要以 / 结尾），
 *      然后执行 hexo clean && hexo generate 重新生成。
 * baseURL 没填时会自动回退到本地演示模式，页面照常可用。
 */
window.BOARD_CONFIG = {
  // 'cloudflare' 云端共享；'local' 本地演示
  storage: 'cloudflare',
  // 是否在页面上显示「本地演示模式」的提示条
  showModeTip: true,

  cloudflare: {
    // Worker 的访问地址：绑了自定义域名就填自定义域名；测试阶段也可先填 https://xxx.workers.dev
    baseURL: 'https://api.rxia.top'
  },

  // 文字留言（/guestbook/ 页面的「文字留言」标签）
  guestbook: {
    localKey: 'rxia-guestbook-v1',
    localLimit: 100,
    endpoint: 'guestbook',
    limit: 100
  },

  // 画画板（/guestbook/ 页面的「画画板」标签）
  doodle: {
    localKey: 'rxia-doodle-wall-v1',
    localLimit: 24,
    endpoint: 'doodle',
    limit: 24
  },

  // 文章底部评论区（每篇文章共用，按文章路径在浏览器本地分开存储）
  post: {
    localKeyPrefix: 'rxia-post-comments-v1-',
    localLimit: 100,
    limit: 100
  }
};
