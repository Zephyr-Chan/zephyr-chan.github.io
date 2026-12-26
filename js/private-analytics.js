/**
 * Private Analytics Loader — 仅自己可见的访客明细后台
 *
 * 公开静态站点（GitHub Pages）无法把访客数据藏起来，所以明细统计交给
 * 带账号登录的分析后台。配置留空时不会加载任何第三方脚本，零副作用。
 *
 * 推荐：Umami Cloud（Hobby 免费，10 万事件/月，6 个月留存）
 *   1. 注册 https://cloud.umami.is/signup 并验证邮箱
 *   2. Add website，填入 https://zephyr-chan.github.io，复制 Website ID（UUID）
 *   3. 把 UUID 填到下方 umamiWebsiteId，并确认 provider 为 'umami'
 *   4. 后台可查看：实时在线、每次会话的停留时长、国家/城市、设备、页面、来源
 *
 * 备选：Cloudflare Web Analytics（完全免费、不限量，支持非 CF 代理站点）
 *   1. https://dash.cloudflare.com → Web Analytics → Add a site → 输入 zephyr-chan.github.io
 *   2. 复制 JS snippet 里的 token，填到下方 cloudflareToken，并把 provider 改为 'cloudflare'
 *
 * 注意：website ID / token 是公开可写的（只用于上报），后台数据只有账号主人可读。
 * 两者均不使用 cookie、不采集姓名等身份信息，符合隐私友好要求。
 */
window.PRIVATE_ANALYTICS = {
  provider: 'umami',       // 'umami' | 'cloudflare' | ''（留空表示关闭）
  umamiWebsiteId: '',      // ← 在这里填 Umami Website ID (UUID)
  umamiScriptUrl: 'https://cloud.umami.is/script.js',
  cloudflareToken: '',     // ← 或在这里填 Cloudflare token
};

(function () {
  const cfg = window.PRIVATE_ANALYTICS;
  if (!cfg) return;

  if (cfg.provider === 'umami' && cfg.umamiWebsiteId &&
      /^[0-9a-f-]{36}$/i.test(cfg.umamiWebsiteId)) {
    const s = document.createElement('script');
    s.defer = true;
    s.src = cfg.umamiScriptUrl;
    s.setAttribute('data-website-id', cfg.umamiWebsiteId);
    document.head.appendChild(s);
  } else if (cfg.provider === 'cloudflare' && cfg.cloudflareToken) {
    const s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: cfg.cloudflareToken }));
    document.head.appendChild(s);
  }
})();
