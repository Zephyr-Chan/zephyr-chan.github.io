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
 * 超出后返回 HTML 错误页（非 JSON）。因此所有请求必须串行，页面加载控制在 3 次。
 *
 * 记录的计数器（namespace 内平铺）：
 *   pv-all                           全站浏览量（每次页面加载 +1）
 *   uv-all                           全站独立访客（localStorage 去重后 +1）
 *   duration-all                     全站累计活跃分钟（每分钟 +1）
 *   pv-homepage / pv-cv / ...        单页浏览量
 *   geo-all-CN / geo-all-JP / ...    全站按国家的访客数（country.is 识别，每浏览器仅 +1）
 *
 * 国家维度读取：abacus 不支持枚举 key，故只探测「本浏览器见过的国家」+ 少量高频国家码，
 * 串行读取以避免触发限流。
 *
 * 国家识别使用 https://api.country.is/ （免注册、CORS 全开），失败时静默跳过。
 */

const VisitorTracker = {
  API_BASE: 'https://abacus.jasoncameron.dev',
  GEO_API: 'https://api.country.is/',
  NS: 'zephyr-chan-github-io-v2',

  SESSION_KEY: 'vt_session_v2',
  VISITED_KEY: 'vt_visited_v2',
  GEO_KEY: 'vt_geo_v2',
  KNOWN_COUNTRIES_KEY: 'vt_known_countries_v2',

  HEARTBEAT_INTERVAL: 60000, // 每 60 秒上报 1 分钟活跃时长
  REQUEST_TIMEOUT: 8000,
  GEO_CACHE_TTL: 300000,     // 国家统计缓存 5 分钟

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
   * 自增接口：/{ns}/{key}
   */
  _url(key) {
    return `${this.API_BASE}/${this.NS}/${encodeURIComponent(key)}`;
  },

  /**
   * 读取接口：/get/{ns}/{key}  （注意：根路径是自增，读取必须带 /get）
   */
  _readUrl(key) {
    return `${this.API_BASE}/get/${this.NS}/${encodeURIComponent(key)}`;
  },

  /**
   * 带超时的 fetch（abacus 偶尔响应较慢，避免请求悬挂导致渲染一直转圈）
   */
  async _fetch(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.REQUEST_TIMEOUT);
    try {
      const resp = await fetch(url, { method: 'GET', mode: 'cors', signal: controller.signal });
      if (!resp.ok) return null;
      // 服务异常时可能返回 HTML 错误页，需防御性解析
      const text = await resp.text();
      if (!text.trim().startsWith('{')) return null;
      return JSON.parse(text);
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  },

  /**
   * 计数器 +1（amount > 1 时并发发起多次自增）
   * @returns {Promise<number|null>} 自增后的值，失败返回 null
   */
  async hit(key, amount = 1) {
    const url = this._url(key);
    const results = await Promise.all(
      Array.from({ length: amount }, () => this._fetch(url))
    );
    const last = results[results.length - 1];
    if (!last || typeof last.value !== 'number') return null;
    return last.value;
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
  init(pageKey) {
    this.pageKey = pageKey || 'homepage';
    this.restoreSession();

    this.trackVisit();   // 浏览量 + 独立访客
    this.trackGeo();     // 国家 +1（每浏览器一次）
    this.startActivityTracking();
    this.setupUnloadHandler();
  },

  /**
   * 上报浏览量、独立访客与地理位置
   * 说明：abacus 限流 30 次/10 秒，故此处严格串行，页面加载仅 3 次请求。
   */
  async trackVisit() {
    // 1) 浏览量（全站 + 单页）
    await this.hit('pv-all');
    await this.hit(`pv-${this.pageKey}`);

    // 2) 独立访客（localStorage 去重，每个页面只计一次）
    let isNewVisitor = true;
    try {
      const visited = JSON.parse(localStorage.getItem(this.VISITED_KEY) || '[]');
      isNewVisitor = !visited.includes(this.pageKey);
      if (isNewVisitor) {
        visited.push(this.pageKey);
        localStorage.setItem(this.VISITED_KEY, JSON.stringify(visited));
      }
    } catch (e) {
      // 存储不可用 → 视为新访客
    }
    if (isNewVisitor) {
      await this.hit('uv-all');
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

    // 本浏览器已上报过国家 → 仅记录用于统计探测，不再 +1
    if (country && country.length === 2) {
      this._rememberCountry(country);
      return;
    }

    const data = await this._fetch(this.GEO_API);
    if (!data || !data.country || data.country.length !== 2) return;

    country = data.country.toUpperCase();
    try {
      localStorage.setItem(this.GEO_KEY, country);
    } catch (e) {
      // 忽略
    }
    this._rememberCountry(country);

    // 全站国家计数 +1（每浏览器仅一次）
    await this.hit(`geo-all-${country}`);
  },

  /**
   * 记录本浏览器见过的国家码，供统计读取时探测
   */
  _rememberCountry(code) {
    let known = [];
    try {
      known = JSON.parse(localStorage.getItem(this.KNOWN_COUNTRIES_KEY) || '[]');
    } catch (e) { known = []; }
    if (!Array.isArray(known)) known = [];
    if (!known.includes(code)) {
      known.push(code);
      try { localStorage.setItem(this.KNOWN_COUNTRIES_KEY, JSON.stringify(known.slice(-20))); } catch (e) {}
    }
    this._localCountry = code;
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
      this.saveSession();

      const pending = this._pendingMinutes();
      if (pending > 0) {
        // sendBeacon 不等待响应，仅做尽力补报（只补 1 次，避免重复计数）
        const key = `duration-${this.pageKey}`;
        const url = this._url(key);
        if (navigator.sendBeacon) {
          navigator.sendBeacon(url);
        } else {
          fetch(url, { method: 'GET', keepalive: true }).catch(() => {});
        }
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
   * abacus 无法枚举 key，且限流仅 30 次/10 秒，因此不遍历全部国家码：
   *   1) 本浏览器记录过的国家（localStorage）
   *   2) 少量高频国家码（覆盖绝大多数来源）
   * 全部串行请求，控制在限流范围内。
   */
  async getCountryStats(force = false) {
    if (!force && this._geoCache && Date.now() - this._geoCache.at < this.GEO_CACHE_TTL) {
      return this._geoCache.data;
    }

    // 高频国家码（按需探测，非全量遍历）
    const common = ['CN', 'HK', 'TW', 'MO', 'US', 'SG', 'JP', 'GB', 'KR', 'CA'];

    let known = [];
    try {
      known = JSON.parse(localStorage.getItem(this.KNOWN_COUNTRIES_KEY) || '[]');
    } catch (e) { known = []; }
    if (!Array.isArray(known)) known = [];

    const codes = Array.from(new Set([
      ...known,
      ...(this._localCountry ? [this._localCountry] : []),
      ...common,
    ]))
      .filter(c => /^[A-Z]{2}$/.test(c))
      .slice(0, 14);

    const raw = await this.getSequential(codes.map(c => `geo-all-${c}`));

    const list = codes
      .map(c => ({ code: c, value: raw[`geo-all-${c}`] || 0 }))
      .filter(x => x.value > 0)
      .sort((a, b) => b.value - a.value);

    this._geoCache = { at: Date.now(), data: list };
    return list;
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
    try {
      const dn = new Intl.DisplayNames([lang === 'zh' ? 'zh-CN' : 'en'], { type: 'region' });
      return dn.of(code) || code;
    } catch (e) {
      return code;
    }
  },

  _flagEmoji(code) {
    if (!code || code.length !== 2) return '';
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

    const avgTime = views > 0 ? Math.round(duration / views) : 0;

    const topCountries = countries.slice(0, 8).map(c => `
      <span class="visitor-country-chip" title="${this._countryName(c.code, lang)}">
        <span class="visitor-country-flag">${this._flagEmoji(c.code)}</span>
        <span class="visitor-country-code">${c.code}</span>
        <span class="visitor-country-count">${c.value}</span>
      </span>
    `).join('');

    el.innerHTML = `
      <div class="visitor-stats-grid">
        <div class="visitor-stat-item">
          <div class="visitor-stat-icon"><i class="fas fa-eye"></i></div>
          <div class="visitor-stat-value">${views.toLocaleString()}</div>
          <div class="visitor-stat-label">${zh ? '总浏览量' : 'Total Views'}</div>
        </div>
        <div class="visitor-stat-item">
          <div class="visitor-stat-icon"><i class="fas fa-user-group"></i></div>
          <div class="visitor-stat-value">${visitors.toLocaleString()}</div>
          <div class="visitor-stat-label">${zh ? '独立访客' : 'Unique Visitors'}</div>
        </div>
        <div class="visitor-stat-item">
          <div class="visitor-stat-icon"><i class="fas fa-clock"></i></div>
          <div class="visitor-stat-value">${this.formatDuration(duration)}</div>
          <div class="visitor-stat-label">${zh ? '累计停留时长' : 'Total Time'}</div>
        </div>
        <div class="visitor-stat-item">
          <div class="visitor-stat-icon"><i class="fas fa-chart-line"></i></div>
          <div class="visitor-stat-value">${avgTime} min</div>
          <div class="visitor-stat-label">${zh ? '平均停留' : 'Avg / Visit'}</div>
        </div>
      </div>
      ${countries.length ? `
        <div class="visitor-country-panel">
          <div class="visitor-country-title">
            <i class="fas fa-globe"></i>
            ${zh ? `访客来源（${countries.length} 个国家/地区）` : `Visitor Origins (${countries.length} countries/regions)`}
          </div>
          <div class="visitor-country-list">${topCountries}</div>
        </div>
      ` : ''}
      <p class="visitor-stats-note">
        ${zh ? '由 Abacus 计数服务统计 · 每 60 秒上报一次活跃时长' : 'Powered by Abacus counter service · activity reported every 60s'}
      </p>
    `;
  },

  /**
   * 渲染访客来源地图（内嵌 SVG 世界地图 + 国家计数气泡）
   * @param {string} elementId - 目标元素ID
   * @param {string} lang - 'en' | 'zh'
   */
  async renderMap(elementId, lang = 'en') {
    const el = document.getElementById(elementId);
    if (!el) return;

    const zh = lang === 'zh';
    const countries = await this.getCountryStats();

    if (!countries.length) {
      el.innerHTML = `
        <div class="visitor-map-empty">
          <i class="fas fa-map-marked-alt"></i>
          <p>${zh ? '还没有访客位置数据，稍后再来看看吧。' : 'No visitor location data yet — check back soon.'}</p>
        </div>`;
      return;
    }

    const max = countries[0].value;
    const total = countries.reduce((sum, c) => sum + c.value, 0);

    // 已收录国家的地理坐标（经度, 纬度）
    const coords = {
      CN: [104, 35], HK: [114.1, 22.3], MO: [113.5, 22.2], TW: [121, 23.7],
      US: [-98, 39], GB: [-2, 54], JP: [138, 36], KR: [128, 36],
      SG: [104, 1.3], MY: [102, 4], TH: [101, 15], VN: [108, 14],
      PH: [122, 12], ID: [113, -2], IN: [79, 22], AU: [134, -25],
      NZ: [174, -41], CA: [-106, 56], DE: [10, 51], FR: [2, 46],
      NL: [5.5, 52], CH: [8, 46.8], SE: [15, 62], IT: [12.5, 42.8],
      ES: [-4, 40], PL: [19, 52], RU: [90, 61], TR: [35, 39],
      AE: [54, 24], SA: [45, 24], EG: [30, 27], ZA: [25, -29],
      NG: [8, 9], BR: [-51, -10], AR: [-64, -34], MX: [-102, 23],
      IE: [-8, 53], FI: [26, 64], NO: [8, 61], DK: [10, 56],
    };

    // 等距圆柱投影 → 200x100 视图坐标
    const project = (lon, lat) => [((lon + 180) / 360) * 200, ((90 - lat) / 180) * 100];

    const bubbles = countries
      .filter(c => coords[c.code])
      .map(c => {
        const [lon, lat] = coords[c.code];
        const [x, y] = project(lon, lat);
        const r = 1.2 + 3.2 * Math.sqrt(c.value / max);
        const label = `${this._flagEmoji(c.code)} ${this._countryName(c.code, lang)}: ${c.value}`;
        return `
          <g class="vm-bubble" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">
            <circle r="${(r * 2.1).toFixed(2)}" class="vm-bubble-glow"></circle>
            <circle r="${r.toFixed(2)}" class="vm-bubble-dot">
              <title>${label}</title>
            </circle>
          </g>`;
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
        <svg class="visitor-map-svg" viewBox="0 0 200 100" role="img"
             aria-label="${zh ? '访客来源地图' : 'Visitor origin map'}">
          <defs>
            <linearGradient id="vm-land-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" class="vm-grad-a"></stop>
              <stop offset="100%" class="vm-grad-b"></stop>
            </linearGradient>
          </defs>
          <!-- 经纬网 -->
          <g class="vm-grid">
            ${[0, 25, 50, 75, 100, 125, 150, 175].map(x => `<line x1="${x}" y1="0" x2="${x}" y2="100"></line>`).join('')}
            ${[20, 40, 60, 80].map(y => `<line x1="0" y1="${y}" x2="200" y2="${y}"></line>`).join('')}
          </g>
          <!-- 陆地轮廓 -->
          <path class="vm-land" d="${window.WORLD_LAND_PATH || ''}"></path>
          <!-- 访客气泡 -->
          ${bubbles}
        </svg>
        <div class="visitor-map-legend">
          <div class="vm-legend-head">
            ${zh ? `共 ${total} 位访客来自 ${countries.length} 个国家/地区` : `${total} visitors from ${countries.length} countries/regions`}
          </div>
          <div class="vm-legend-list">${legend}</div>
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
