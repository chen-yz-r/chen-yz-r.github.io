/**
 * 手绘留言板的存储配置
 * ------------------------------------------------------------
 * storage: 'local'      —— 本地演示模式：画作只存在当前浏览器（localStorage），
 *                          只有你自己能看到，适合先看效果，不需要注册任何账号。
 * storage: 'leancloud'  —— 云端共享模式：画作存到 LeanCloud，所有访客都能看到。
 *
 * 想开启云端共享，按下面 4 步做：
 *   1. 打开 https://leancloud.app 注册并登录（国际版，不需要备案），新建一个「开发版」应用；
 *   2. 在应用里进入「设置 → 应用凭证」，复制 AppID、AppKey，以及域名前缀（Rest API 服务器地址）；
 *   3. 进入「数据存储 → 结构化数据」，新建 Class，名字填 Doodle；
 *      权限选择「所有用户可读，仅创建者可写」（允许访客发布、所有人查看）；
 *      再确认这个 Class 有三个字符串字段：nickname、message、image（没有就在控制台加一下）；
 *   4. 把下面的 storage 改成 'leancloud'，并填好 appId / appKey / serverURL（serverURL 形如
 *      https://xxxxxxxx.api.lncldglobal.com，可直接复制控制台「应用凭证」里的 Rest API 服务器地址）。
 *   改完后执行：hexo clean && hexo generate，再打开 /guestbook/ 测试发一张画。
 */
window.DOODLE_CONFIG = {
  storage: 'local',

  // 本地演示模式最多保留多少张画作（超出会挤掉最早的）
  localKey: 'rxia-doodle-wall-v1',
  localLimit: 24,
  // 演示模式下是否在页面上显示「本地演示模式」的提示条
  showModeTip: true,

  leancloud: {
    appId: '',
    appKey: '',
    // 留空时会按国际版规则拼成 https://<appId 前 8 位>.api.lncldglobal.com
    serverURL: '',
    className: 'Doodle',
    limit: 60
  }
};
