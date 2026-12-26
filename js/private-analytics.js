/**
 * Public Analytics Loader — 访客数据公开上报与可选公开看板
 *
 * 站点上的访客统计全部为公开数据：
 *   1. 匿名聚合指标（PV / UV / 停留 / 国家 / 活跃时段 / 热门页面）由 js/visitor-tracker.js
 *      通过 Abacus 公开计数实现，不登录、不采集个人信息。
 *   2. Umami 负责更细粒度的公开统计；默认仅后台可读，填好 umamiShareUrl 后
 *      会在首页 Visitor Stats 中追加一个可展开的公开只读看板。
 *
 * 生成 Umami 公开看板链接（Umami 文档：Create a public dashboard）：
 *   Umami 后台 → Websites → 选中本站点 → Edit → Share → Add Share URL
 *   → 勾选想公开展示的视图（如 Traffic / Realtime / Breakdown，不勾 Events/Sessions）
 *   → 保存并复制形如 https://cloud.umami.is/share/xxxxxxxx/... 的链接
 *   → 填到下方 umamiShareUrl 即可，页面会自动嵌入。
 *
 * 注意：Website ID 仅用于上报，公开可写；Share URL 是只读视图，只有你创建才有。
 */
window.PUBLIC_ANALYTICS = {
  provider: 'umami',       // 'umami' | 'cloudflare' | ''（留空表示关闭）
  umamiWebsiteId: '0b800897-ce19-4f98-98f0-2a28d75bc088',
  umamiScriptUrl: 'https://cloud.umami.is/script.js',
  umamiShareUrl: '',       // ← 填入 Umami 后台生成的 Share URL 后自动展示公开看板
  cloudflareToken: '',     // ← 或在这里填 Cloudflare token
};

// 兼容旧变量名
window.PRIVATE_ANALYTICS = window.PUBLIC_ANALYTICS;

(function () {
  const cfg = window.PUBLIC_ANALYTICS;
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
