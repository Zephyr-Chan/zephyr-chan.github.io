/**
 * Visitor Tracker — 服务端访客统计
 *
 * 后端：Abacus (https://jasoncameron.dev/abacus/)
 *   - 免注册、免密钥、CORS 全开，可直接从 GitHub Pages 调用
 *   - 任意 key 首次 hit 时自动创建，不存在时读取返回 {"error":"Key not found"}
 *
 * key 规则：abacus 仅允许 [A-Za-z0-9_-.]{3,64}，因此统一用 '-' 分隔（冒号会报 Invalid key）。
 *
 * 重要：abacus 服务端限流为 30 次 / 10 秒（ratelimit-policy: 30;w=10），
 * 超出后返回 HTML 错误页（非 JSON）。因此所有请求必须串行，并做一次退避重试。
 *
 * 接口路径（务必区分，写错会静默失败）：
 *   自增：GET /hit/{ns}/{key}
 *   读取：GET /get/{ns}/{key}
 *   注意：/{ns}/{key} 会 308 重定向到文档页，不能用于自增！
 *
 * 记录的计数器（namespace 内平铺）：
 *   pv-all                           全站浏览量（每次页面加载 +1）
 *   uv-all                           全站独立访客（localStorage 全站去重后 +1）
 *   duration-all                     全站累计活跃分钟（每分钟 +1）
 *   pv-homepage / pv-cv / ...        单页浏览量（热门页面排行）
 *   pv-day-YYYY-MM-DD                当日浏览量（访客本地日期）
 *   uv-day-YYYY-MM-DD                当日独立访客（localStorage 全站去重后 +1）
 *   geo-all-CN / geo-all-JP / ...    全站按国家的访客数（country.is 识别，每浏览器仅 +1）
 *   traffic-dow-0..6                 按星期几的独立访客数（0=周日）
 *   traffic-hour-0..23               按小时段的独立访客数（本地时间）
 *
 * 国家维度读取：abacus 不支持枚举 key，因此固定探测一组高频国家码，
 * 保证所有访客看到的是同一份聚合数据（不依赖各自浏览器的历史记录）。
 *
 * 国家识别使用 https://api.country.is/ （免注册、CORS 全开），失败时静默跳过。
 * 说明：以上均为公开聚合计数，不含任何可识别个人身份的信息。
 */

const VisitorTracker = {
  API_BASE: 'https://abacus.jasoncameron.dev',
  GEO_API: 'https://api.country.is/',
  NS: 'zephyr-chan-github-io-v3',

  SESSION_KEY: 'vt_session_v3',
  UV_SITE_KEY: 'vt_uv_site_v3',     // 全站独立访客去重标记
  UV_DAY_KEY: 'vt_uv_day_v3',       // 当日独立访客去重标记（存 YYYY-MM-DD）
  GEO_KEY: 'vt_geo_v3',
  GEO_CACHE_KEY: 'vt_geo_cache_v3', // 跨页面共享的国家统计缓存
  TRAFFIC_KEY: 'vt_traffic_v3',         // 活跃时段上报去重
  TRAFFIC_CACHE_KEY: 'vt_traffic_cache_v3',
  DETAIL_CACHE_KEY: 'vt_detail_cache_v3', // 热门页面 / 今日数据缓存

  HEARTBEAT_INTERVAL: 60000, // 每 60 秒上报 1 分钟活跃时长
  REQUEST_TIMEOUT: 8000,
  GEO_CACHE_TTL: 300000,     // 国家统计缓存 5 分钟
  TRAFFIC_CACHE_TTL: 300000, // 活跃时段缓存 5 分钟
  DETAIL_CACHE_TTL: 300000,  // 详情面板缓存 5 分钟

  // 页面标识 → 展示名称
  PAGE_LABELS: [
    { key: 'homepage', en: 'Home', zh: '首页' },
    { key: 'cv', en: 'CV / Resume', zh: '简历' },
    { key: 'algorithms', en: 'Algorithms', zh: '算法笔记' },
    { key: 'resources', en: 'Resources', zh: '资源' },
    { key: 'social', en: 'Social', zh: '社交' },
  ],

  // 固定探测的高频国家/地区码（保证所有访客看到同一份聚合地图，不受本地缓存影响）
  COUNTRY_CODES: [
    'CN', 'HK', 'TW', 'MO', 'US', 'JP', 'KR', 'SG', 'MY', 'TH',
    'VN', 'PH', 'ID', 'IN', 'GB', 'DE', 'FR', 'CA', 'AU',
  ],

  // 当前会话数据（本地追踪）
  session: {
    pageLoadTime: Date.now(),
    activeStartTime: Date.now(),
    totalActiveTime: 0,
    isVisible: true,
    heartbeatSent: 0,
    reportedMinutes: 0, // 已上报的分钟数（用于计算未上报余量）
  },

  /* ---------------- 基础工具 ---------------- */

  /**
   * 自增接口：/hit/{ns}/{key}
   * 注意：不带 /hit 的 /{ns}/{key} 会 308 重定向到文档页，不会自增。
   */
  _url(key) {
    return `${this.API_BASE}/hit/${this.NS}/${encodeURIComponent(key)}`;
  },

  /**
   * 读取接口：/get/{ns}/{key}
   */
  _readUrl(key) {
    return `${this.API_BASE}/get/${this.NS}/${encodeURIComponent(key)}`;
  },

  /**
   * 带超时的 fetch；遇到限流时按服务端提示等待后重试一次
   * 注意：Abacus 限流可能返回 JSON {"error":"Too many requests. Try again in Xs"}
   * 也可能返回 HTML 错误页，两种情况都要处理，否则会被误读成计数 0。
   */
  async _fetch(url, retry = true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.REQUEST_TIMEOUT);
    try {
      const resp = await fetch(url, { method: 'GET', mode: 'cors', signal: controller.signal });
      if (!resp.ok) {
        if (retry && (resp.status === 429 || resp.status >= 500)) {
          await new Promise(r => setTimeout(r, 2500));
          return this._fetch(url, false);
        }
        return null;
      }
      const text = await resp.text();
      if (!text.trim().startsWith('{')) {
        if (retry) {
          await new Promise(r => setTimeout(r, 1500));
          return this._fetch(url, false);
        }
        return null;
      }
      const data = JSON.parse(text);
      if (data && typeof data.error === 'string') {
        const m = data.error.match(/Try again in ([\d.]+)s/i);
        const wait = m ? Math.min(11000, Math.ceil(parseFloat(m[1]) * 1000) + 200) : 1500;
        if (retry) {
          await new Promise(r => setTimeout(r, wait));
          return this._fetch(url, false);
        }
        return null;
      }
      return data;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  },

  /**
   * 计数器 +1（串行自增，避免并发丢更新）
   * @returns {Promise<number|null>} 自增后的值，失败返回 null
   */
  async hit(key, amount = 1) {
    let last = null;
    for (let i = 0; i < amount; i++) {
      const data = await this._fetch(this._url(key));
      if (!data || typeof data.value !== 'number') return null;
      last = data.value;
    }
    return last;
  },

  /**
   * 读取计数器，不存在时返回 0
   */
  async get(key) {
    const data = await this._fetch(this._readUrl(key));
    if (!data || typeof data.value !== 'number') return 0;
    return data.value;
  },

  /**
   * 串行读取多个计数器
   * 必须串行：abacus 限流为 30 次/10 秒，并发会触发限流并返回 HTML 错误页。
   * @param {string[]} keys
   * @returns {Promise<Object<string, number>>}
   */
  async getSequential(keys) {
    const out = {};
    for (const k of keys) {
      out[k] = await this.get(k);
    }
    return out;
  },

  _todayKey() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  },

  /* ---------------- 会话状态 ---------------- */

  restoreSession() {
    const saved = sessionStorage.getItem(this.SESSION_KEY);
    if (!saved) return;
    try {
      const data = JSON.parse(saved);
      this.session.totalActiveTime = data.totalActiveTime || 0;
      this.session.heartbeatSent = data.heartbeatSent || 0;
      this.session.reportedMinutes = data.reportedMinutes || 0;
    } catch (e) {
      // 忽略解析错误
    }
  },

  saveSession() {
    try {
      sessionStorage.setItem(this.SESSION_KEY, JSON.stringify({
        totalActiveTime: this.session.totalActiveTime,
        heartbeatSent: this.session.heartbeatSent,
        reportedMinutes: this.session.reportedMinutes,
      }));
    } catch (e) {
      // sessionStorage 不可用时忽略
    }
  },

  /* ---------------- 上报逻辑 ---------------- */

  /**
   * 初始化访客追踪
   * @param {string} pageKey - 页面标识 (如 'homepage', 'cv')
   */
  async init(pageKey) {
    this.pageKey = pageKey || 'homepage';
    this.restoreSession();

    // 严格串行上报，避免触发 abacus 限流
    await this.trackVisit();   // 浏览量 + 全站独立访客
    await this.trackGeo();     // 国家 +1（每浏览器一次）
    await this.trackTraffic(); // 活跃时段 +1（每浏览器一次）
    this.startActivityTracking();
    this.setupUnloadHandler();
  },

  /**
   * 上报浏览量、全站独立访客
   * 说明：abacus 限流 30 次/10 秒，故此处严格串行，页面加载仅 2~3 次请求。
   */
  async trackVisit() {
    const today = this._todayKey();

    // 1) 浏览量（全站 + 单页 + 当日）
    await this.hit('pv-all');
    await this.hit(`pv-${this.pageKey}`);
    await this.hit(`pv-day-${today}`);

    // 2) 全站独立访客（localStorage 全站去重，浏览多个页面只算 1 人）
    let isNewVisitor = false;
    try {
      if (!localStorage.getItem(this.UV_SITE_KEY)) {
        isNewVisitor = true;
        localStorage.setItem(this.UV_SITE_KEY, String(Date.now()));
      }
    } catch (e) {
      // 存储不可用 → 视为新访客
      isNewVisitor = true;
    }
    if (isNewVisitor) {
      await this.hit('uv-all');
    }

    // 3) 当日独立访客（每天每浏览器仅 +1）
    let isNewToday = false;
    try {
      if (localStorage.getItem(this.UV_DAY_KEY) !== today) {
        isNewToday = true;
        localStorage.setItem(this.UV_DAY_KEY, today);
      }
    } catch (e) {
      isNewToday = true;
    }
    if (isNewToday) {
      await this.hit(`uv-day-${today}`);
    }
  },

  /**
   * 识别并上报访客国家（每浏览器一次）
   */
  async trackGeo() {
    let country = null;
    try {
      country = localStorage.getItem(this.GEO_KEY);
    } catch (e) {
      // 忽略
    }

    // 本浏览器已上报过国家 → 不再 +1
    if (country && country.length === 2) return;

    const data = await this._fetch(this.GEO_API);
    if (!data || !data.country || data.country.length !== 2) return;

    country = data.country.toUpperCase();
    try {
      localStorage.setItem(this.GEO_KEY, country);
    } catch (e) {
      // 忽略
    }

    // 全站国家计数 +1（每浏览器仅一次）
    await this.hit(`geo-all-${country}`);
  },

  /**
   * 上报访客活跃时段（星期几 + 小时段），每浏览器仅一次
   */
  async trackTraffic() {
    let reported = false;
    try {
      reported = localStorage.getItem(this.TRAFFIC_KEY) === '1';
    } catch (e) { /* 忽略 */ }
    if (reported) return;

    const now = new Date();
    await this.hit(`traffic-dow-${now.getDay()}`);
    await this.hit(`traffic-hour-${now.getHours()}`);
    try {
      localStorage.setItem(this.TRAFFIC_KEY, '1');
    } catch (e) { /* 忽略 */ }
  },

  /**
   * 读取活跃时段聚合数据（31 个 key，串行 + 缓存）
   */
  async getTrafficStats(force = false) {
    if (!force) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(this.TRAFFIC_CACHE_KEY) || 'null');
        if (cached && Date.now() - cached.ts < this.TRAFFIC_CACHE_TTL) return cached.data;
      } catch (e) { /* 忽略 */ }
    }
    const dowKeys = Array.from({ length: 7 }, (_, i) => `traffic-dow-${i}`);
    const hourKeys = Array.from({ length: 24 }, (_, i) => `traffic-hour-${i}`);
    const values = await this.getSequential([...dowKeys, ...hourKeys]);
    const data = {
      dow: dowKeys.map(k => values[k] || 0),
      hour: hourKeys.map(k => values[k] || 0),
    };
    try {
      sessionStorage.setItem(this.TRAFFIC_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    } catch (e) { /* 忽略 */ }
    return data;
  },

  /**
   * 读取热门页面与当日数据（单页 PV + 今日 PV/UV，串行 + 缓存）
   */
  async getDashboardDetails(force = false) {
    const today = this._todayKey();
    const cacheKey = `${this.DETAIL_CACHE_KEY}-${today}`;
    if (!force) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
        if (cached && Date.now() - cached.ts < this.DETAIL_CACHE_TTL) return cached.data;
      } catch (e) { /* 忽略 */ }
    }
    const keys = [
      ...this.PAGE_LABELS.map(p => `pv-${p.key}`),
      `pv-day-${today}`,
      `uv-day-${today}`,
    ];
    const values = await this.getSequential(keys);
    const data = {
      pages: this.PAGE_LABELS.map(p => ({ ...p, value: values[`pv-${p.key}`] || 0 }))
        .sort((a, b) => b.value - a.value),
      todayViews: values[`pv-day-${today}`] || 0,
      todayVisitors: values[`uv-day-${today}`] || 0,
    };
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
    } catch (e) { /* 忽略 */ }
    return data;
  },

  /**
   * 渲染热门页面排行
   */
  async renderDetails(elementId, lang = 'en') {
    const el = document.getElementById(elementId);
    if (!el) return;
    const zh = lang === 'zh';
    const { pages, todayViews, todayVisitors } = await this.getDashboardDetails();
    const top = pages.filter(p => p.value > 0).slice(0, 5);
    const max = top.length ? top[0].value : 1;
    const rows = top.map(p => `
      <div class="vp-row">
        <span class="vp-name">${zh ? p.zh : p.en}</span>
        <span class="vp-bar"><span style="width:${Math.max(6, (p.value / max) * 100)}%"></span></span>
        <span class="vp-count">${p.value.toLocaleString()}</span>
      </div>
    `).join('');

    el.innerHTML = `
      <div class="vp-head">
        <span class="vp-title">${zh ? '热门页面' : 'Popular Pages'}</span>
        <span class="vp-today">${zh ? `今日 ${todayViews} 浏览 · ${todayVisitors} 访客` : `Today: ${todayViews} views · ${todayVisitors} visitors`}</span>
      </div>
      ${rows || `<p class="vp-empty">${zh ? '暂无页面数据' : 'No page data yet'}</p>`}
    `;
  },

  /**
   * 渲染周 × 小时活跃热力图（与 Umami Traffic 视图同构）
   */
  async renderTraffic(elementId, lang = 'en') {
    const el = document.getElementById(elementId);
    if (!el) return;
    const zh = lang === 'zh';
    const { dow, hour } = await this.getTrafficStats();
    const dayNames = zh
      ? ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const cells = [];
    for (let d = 0; d < 7; d++) {
      cells.push(`<span class="vt-day">${dayNames[d]}</span>`);
      for (let h = 0; h < 24; h++) {
        // 用星期与时段边际计数的共同强度着色，不伪造联合分布人数
        const v = Math.min(dow[d], hour[h]);
        const level = v === 0 ? 0 : v === 1 ? 1 : v <= 3 ? 2 : v <= 6 ? 3 : 4;
        const hh = `${h}:00`;
        const tip = zh
          ? `${dayNames[d]} ${hh} · 当日 ${dow[d]} 人 / 该时段累计 ${hour[h]} 人`
          : `${dayNames[d]} ${hh} · ${dow[d]} on this day / ${hour[h]} in this hour`;
        cells.push(`<span class="vt-cell vt-l${level}" title="${tip}" aria-label="${tip}"></span>`);
      }
    }

    el.innerHTML = `
      <div class="vt-head">
        <span class="vt-title">${zh ? '访客活跃时段' : 'Traffic Rhythm'}</span>
        <span class="vt-legend">
          <span>${zh ? '低' : 'Low'}</span>
          <i class="vt-l0"></i><i class="vt-l1"></i><i class="vt-l2"></i><i class="vt-l3"></i><i class="vt-l4"></i>
          <span>${zh ? '高' : 'High'}</span>
        </span>
      </div>
      <div class="vt-grid">${cells.join('')}</div>
      <div class="vt-axis"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span></div>
      <p class="vt-note">${zh ? '按星期与小时聚合的匿名活跃度' : 'Anonymous activity aggregated by day of week and hour of day'}</p>
    `;
  },

  /**
   * 计算未上报的完整分钟数
   */
  _pendingMinutes() {
    const totalMinutes = Math.floor(this.session.totalActiveTime / 60000);
    return Math.max(0, totalMinutes - this.session.reportedMinutes);
  },

  /**
   * 上报活跃时长（分钟）
   * 仅更新全站计数器，逐次串行自增以遵守 30 次/10 秒限流。
   */
  async incrementDuration() {
    const pending = this._pendingMinutes();
    if (pending <= 0) return;
    for (let i = 0; i < pending; i++) {
      const v = await this.hit('duration-all');
      if (v === null) return; // 失败则保留余量，下次心跳重试
    }
    this.session.reportedMinutes += pending;
    this.session.heartbeatSent++;
    this.saveSession();
  },

  /**
   * 启动活跃时长追踪（Page Visibility API）
   */
  startActivityTracking() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.session.isVisible) {
          this.session.totalActiveTime += Date.now() - this.session.activeStartTime;
          this.session.isVisible = false;
          this.saveSession();
          this.incrementDuration();
        }
      } else {
        this.session.activeStartTime = Date.now();
        this.session.isVisible = true;
      }
    });

    setInterval(() => {
      if (this.session.isVisible && !document.hidden) {
        this.incrementDuration();
      }
    }, this.HEARTBEAT_INTERVAL);
  },

  /**
   * 页面卸载时补报最后一段活跃时长
   */
  setupUnloadHandler() {
    window.addEventListener('beforeunload', () => {
      if (this.session.isVisible) {
        this.session.totalActiveTime += Date.now() - this.session.activeStartTime;
      }
      const pending = this._pendingMinutes();
      if (pending > 0) {
        // sendBeacon 默认发 POST，abacus 只接受 GET；用 keepalive GET 尽力补报 1 次
        this.session.reportedMinutes += 1;
        this.saveSession();
        fetch(this._url('duration-all'), { method: 'GET', keepalive: true }).catch(() => {});
      } else {
        this.saveSession();
      }
    });
  },

  /* ---------------- 读取与渲染 ---------------- */

  async getTotalViews() {
    return this.get('pv-all');
  },

  async getTotalVisitors() {
    return this.get('uv-all');
  },

  async getTotalDuration() {
    return this.get('duration-all');
  },

  /**
   * 读取国家计数
   *
   * abacus 无法枚举 key，且限流仅 30 次/10 秒，因此固定探测一组高频国家码，
   * 所有访客看到同一份结果；结果缓存 5 分钟并跨页面共享，避免重复请求。
   */
  async getCountryStats(force = false) {
    if (!force && this._geoCache && Date.now() - this._geoCache.at < this.GEO_CACHE_TTL) {
      return this._geoCache.data;
    }
    if (!force && !this._geoCache) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(this.GEO_CACHE_KEY) || 'null');
        if (saved && saved.at && Array.isArray(saved.data) &&
            Date.now() - saved.at < this.GEO_CACHE_TTL) {
          this._geoCache = saved;
          return saved.data;
        }
      } catch (e) { /* 忽略 */ }
    }
    if (this._geoPromise) return this._geoPromise;

    this._geoPromise = (async () => {
      const codes = this.COUNTRY_CODES;
      const raw = await this.getSequential(codes.map(c => `geo-all-${c}`));
      const list = codes
        .map(c => ({ code: c, value: raw[`geo-all-${c}`] || 0 }))
        .filter(x => x.value > 0)
        .sort((a, b) => b.value - a.value);
      this._geoCache = { at: Date.now(), data: list };
      try { sessionStorage.setItem(this.GEO_CACHE_KEY, JSON.stringify(this._geoCache)); } catch (e) {}
      return list;
    })();

    try {
      return await this._geoPromise;
    } finally {
      this._geoPromise = null;
    }
  },

  formatDuration(minutes) {
    if (!minutes) return '0 min';
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours < 24) return `${hours}h ${mins}m`;
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  },

  _countryName(code, lang) {
    const regionNames = {
      HK: ['中国香港', 'Hong Kong, China'],
      MO: ['中国澳门', 'Macao, China'],
      TW: ['中国台湾', 'Taiwan, China'],
    };
    if (regionNames[code]) return regionNames[code][lang === 'zh' ? 0 : 1];
    try {
      const dn = new Intl.DisplayNames([lang === 'zh' ? 'zh-CN' : 'en'], { type: 'region' });
      return dn.of(code) || code;
    } catch (e) {
      return code;
    }
  },

  _flagEmoji(code) {
    if (!code || code.length !== 2 || ['HK', 'MO', 'TW'].includes(code)) return '';
    return String.fromCodePoint(
      ...code.toUpperCase().split('').map(c => 0x1F1E6 + c.charCodeAt(0) - 65)
    );
  },

  /**
   * 渲染访客统计
   * @param {string} elementId - 目标元素ID
   * @param {string} lang - 'en' | 'zh'
   */
  async renderStats(elementId, lang = 'en') {
    const el = document.getElementById(elementId);
    if (!el) return;

    const zh = lang === 'zh';
    // 串行读取核心指标（遵守 abacus 限流）
    const core = await this.getSequential(['pv-all', 'uv-all', 'duration-all']);
    const views = core['pv-all'];
    const visitors = core['uv-all'];
    const duration = core['duration-all'];
    const countries = await this.getCountryStats();

    const avgTime = visitors > 0 ? Math.round(duration / visitors) : 0;

    const topCountries = countries.slice(0, 8).map(c => `
      <span class="visitor-country-chip" title="${this._countryName(c.code, lang)}">
        <span class="visitor-country-flag">${this._flagEmoji(c.code)}</span>
        <span class="visitor-country-code">${c.code}</span>
        <span class="visitor-country-count">${c.value}</span>
      </span>
    `).join('');

    const shareUrl = window.PUBLIC_ANALYTICS && window.PUBLIC_ANALYTICS.umamiShareUrl;
    const sharePanel = shareUrl && /^https:\/\//.test(shareUrl) ? `
      <details class="visitor-share-panel">
        <summary>${zh ? '查看完整公开数据看板 (Umami)' : 'Open full public analytics board (Umami)'}</summary>
        <iframe src="${shareUrl}" loading="lazy" title="Umami Public Analytics"
                referrerpolicy="no-referrer-when-downgrade"></iframe>
      </details>
    ` : '';

    el.innerHTML = `
      <div class="visitor-dashboard">
        <div class="visitor-kpi-row">
          <div class="visitor-kpi">
            <i class="fas fa-eye" aria-hidden="true"></i>
            <div><div class="visitor-kpi-value">${views.toLocaleString()}</div>
            <div class="visitor-kpi-label">${zh ? '总浏览量' : 'Total Views'}</div></div>
          </div>
          <div class="visitor-kpi">
            <i class="fas fa-user-group" aria-hidden="true"></i>
            <div><div class="visitor-kpi-value">${visitors.toLocaleString()}</div>
            <div class="visitor-kpi-label">${zh ? '独立访客' : 'Unique Visitors'}</div></div>
          </div>
          <div class="visitor-kpi">
            <i class="fas fa-clock" aria-hidden="true"></i>
            <div><div class="visitor-kpi-value">${this.formatDuration(duration)}</div>
            <div class="visitor-kpi-label">${zh ? '累计停留' : 'Total Time'}</div></div>
          </div>
          <div class="visitor-kpi">
            <i class="fas fa-chart-line" aria-hidden="true"></i>
            <div><div class="visitor-kpi-value">${avgTime} min</div>
            <div class="visitor-kpi-label">${zh ? '人均停留' : 'Avg / Visitor'}</div></div>
          </div>
        </div>
        <div class="visitor-dashboard-body">
          <div class="visitor-traffic" id="visitor-traffic-grid">
            <span class="vt-loading">${zh ? '加载活跃时段…' : 'Loading traffic…'}</span>
          </div>
          <div class="visitor-side">
            <div class="visitor-details" id="visitor-details-panel">
              <span class="vt-loading">${zh ? '加载页面数据…' : 'Loading page data…'}</span>
            </div>
            ${countries.length ? `
              <div class="visitor-country-panel">
                <div class="visitor-country-title">
                  <i class="fas fa-globe"></i>
                  ${zh ? `访客来源 · ${countries.length} 个国家/地区` : `Visitor Origins · ${countries.length} regions`}
                </div>
                <div class="visitor-country-list">${topCountries}</div>
              </div>
            ` : ''}
            <p class="visitor-stats-note">
              ${zh ? 'Abacus 匿名聚合计数 · 不记录个人信息' : 'Anonymous aggregate counters via Abacus · no personal data'}
            </p>
          </div>
        </div>
        ${sharePanel}
      </div>
    `;

    // 分批加载，避开 abacus 30 次/10 秒限流：先详情（7 key），再热力图（31 key）
    setTimeout(async () => {
      await this.renderDetails('visitor-details-panel', lang);
      setTimeout(() => this.renderTraffic('visitor-traffic-grid', lang), 2600);
    }, 1200);
  },

  /**
   * 渲染访客来源地图（精细国界 SVG，按国家高亮填充）
   * @param {string} elementId - 目标元素ID
   * @param {string} lang - 'en' | 'zh'
   */
  async renderMap(elementId, lang = 'en') {
    const el = document.getElementById(elementId);
    if (!el) return;

    const zh = lang === 'zh';
    const countries = await this.getCountryStats();
    const countryPaths = window.WORLD_MAP_COUNTRIES || [];
    const viewBox = window.WORLD_MAP_VIEWBOX || '0 0 1000 470';
    const countMap = Object.fromEntries(countries.map(c => [c.code, c.value]));
    const max = countries.length ? countries[0].value : 1;
    const total = countries.reduce((sum, c) => sum + c.value, 0);

    // 逐国绘制国界；有访客的国家按访问量深浅填充
    const paths = countryPaths.map(c => {
      const n = countMap[c.code] || 0;
      const active = n > 0;
      const opacity = active ? (0.18 + 0.32 * Math.sqrt(n / max)).toFixed(2) : '0';
      const title = active
        ? `${this._flagEmoji(c.code)} ${this._countryName(c.code, lang)}: ${n}`
        : this._countryName(c.code, lang);
      return `<path class="vm-country${active ? ' vm-country-active' : ''}" data-code="${c.code}" d="${c.d}" style="--vm-fill-opacity:${opacity}"><title>${title}</title></path>`;
    }).join('');

    const legend = countries.slice(0, 12).map(c => `
      <div class="vm-legend-item">
        <span class="vm-legend-flag">${this._flagEmoji(c.code)}</span>
        <span class="vm-legend-name">${this._countryName(c.code, lang)}</span>
        <span class="vm-legend-count">${c.value}</span>
        <span class="vm-legend-bar"><span style="width:${Math.max(6, (c.value / max) * 100)}%"></span></span>
      </div>`).join('');

    el.innerHTML = `
      <div class="visitor-map-card">
        <svg class="visitor-map-svg" viewBox="${viewBox}" role="img"
             aria-label="${zh ? '访客来源地图' : 'Visitor origin map'}">
          <g class="vm-countries">${paths}</g>
        </svg>
        <div class="visitor-map-legend">
          <div class="vm-legend-head">
            ${zh ? `共 ${total} 位访客来自 ${countries.length} 个国家/地区` : `${total} visitors from ${countries.length} countries/regions`}
          </div>
          <div class="vm-legend-scale">
            <span>${zh ? '访客较少' : 'Fewer'}</span>
            <i class="vm-scale-swatches">
              <b style="--vm-fill-opacity:0.25"></b><b style="--vm-fill-opacity:0.45"></b><b style="--vm-fill-opacity:0.65"></b><b style="--vm-fill-opacity:0.85"></b>
            </i>
            <span>${zh ? '较多' : 'More'}</span>
          </div>
          ${legend ? `<div class="vm-legend-list">${legend}</div>` : ''}
        </div>
      </div>
      <p class="visitor-map-note">
        ${zh ? '数据来源：访客浏览器的匿名地理定位，仅统计到国家/地区层级' : 'Source: anonymized geolocation from visitor browsers, aggregated to country/region level'}
      </p>
    `;
  },
};

// 自动初始化（根据当前页面路径推断 pageKey）
document.addEventListener('DOMContentLoaded', () => {
  const path = window.location.pathname;
  let pageKey = 'homepage';

  if (path.includes('cv.html')) {
    pageKey = 'cv';
  } else if (path.includes('algorithms.html')) {
    pageKey = 'algorithms';
  } else if (path.includes('resources.html')) {
    pageKey = 'resources';
  } else if (path.includes('social.html')) {
    pageKey = 'social';
  }

  VisitorTracker.init(pageKey);
});
