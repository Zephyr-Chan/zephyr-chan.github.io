/**
 * Algorithms Knowledge Base
 * Client-side search, category/tag filtering, URL state sync,
 * expandable notes, and bilingual rendering.
 */
(function () {
  const root = document.querySelector('[data-knowledge-base]');
  if (!root) return;

  const searchInput = document.getElementById('kb-search');
  const tagSelect = document.getElementById('kb-tag');
  const clearButton = document.getElementById('kb-clear');
  const countEl = document.getElementById('kb-count');
  const emptyEl = document.getElementById('kb-empty');
  const notes = Array.from(root.querySelectorAll('.kb-note'));
  const catButtons = Array.from(root.querySelectorAll('.kb-cat'));

  const isZh = () => document.documentElement.lang.startsWith('zh');

  const ui = {
    en: { note: 'note', notes: 'notes', ongoing: 'Ongoing', sorted: 'Recently updated first',
          searchPlaceholder: 'Search titles, topics, and tags…',
          vpEmpty: 'No VP writeups yet — contest notes will appear here after each virtual participation.',
          noResults: 'No matching notes. Try a different keyword or clear the filters.' },
    zh: { note: '篇', notes: '篇', ongoing: '持续整理', sorted: '按最近更新排序',
          searchPlaceholder: '搜索标题、主题与标签…',
          vpEmpty: '暂无 VP 复盘记录 —— 每次模拟赛后会在此补充题解与总结。',
          noResults: '没有匹配的笔记，试试其他关键词或清除筛选条件。' }
  };

  const langVal = (el, key, fallback = '') => {
    const attr = el.getAttribute((isZh() ? 'data-zh-' : 'data-en-') + key);
    return attr !== null ? attr : (fallback || el.getAttribute('data-en-' + key) || '');
  };

  let activeCategory = '';

  // --- Populate tag options from note data ---
  function buildTagOptions() {
    const tags = new Set();
    notes.forEach(note => {
      (note.dataset.tags || '').split(',').map(t => t.trim()).filter(Boolean).forEach(t => tags.add(t));
    });
    const current = tagSelect.value;
    tagSelect.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = isZh() ? '全部标签' : 'All tags';
    tagSelect.appendChild(allOpt);
    Array.from(tags).sort((a, b) => a.localeCompare(b)).forEach(tag => {
      const opt = document.createElement('option');
      opt.value = tag;
      opt.textContent = tag;
      tagSelect.appendChild(opt);
    });
    if (Array.from(tagSelect.options).some(o => o.value === current)) tagSelect.value = current;
  }

  // --- Render bilingual content of a single note ---
  function renderNote(note) {
    const textEl = note.querySelector('.kb-note-text');
    const summaryEl = note.querySelector('.kb-note-summary');
    const catEl = note.querySelector('[data-cat-label]');
    const dateEl = note.querySelector('.kb-note-date');
    const detailEl = note.querySelector('.kb-detail');

    if (textEl) textEl.textContent = langVal(note, 'title');
    if (summaryEl) summaryEl.textContent = langVal(note, 'summary');
    if (catEl) catEl.textContent = langVal(note, 'cat');
    if (dateEl && !note.dataset.date) dateEl.textContent = ui[isZh() ? 'zh' : 'en'].ongoing;
    if (detailEl) {
      const html = detailEl.getAttribute(isZh() ? 'data-zh-html' : 'data-en-html');
      if (html) detailEl.innerHTML = html;
    }
  }

  // --- Search index for a note (both languages for cross-language lookup) ---
  function noteIndex(note) {
    const tags = (note.dataset.tags || '').toLowerCase();
    return [
      note.getAttribute('data-en-title') || '',
      note.getAttribute('data-zh-title') || '',
      note.getAttribute('data-en-summary') || '',
      note.getAttribute('data-zh-summary') || '',
      note.getAttribute('data-en-cat') || '',
      note.getAttribute('data-zh-cat') || '',
      tags
    ].join(' ').toLowerCase();
  }

  function applyFilters(updateUrl = true) {
    const keywords = searchInput.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const tag = tagSelect.value;
    let visible = 0;

    notes.forEach(note => {
      const matchCat = !activeCategory || note.dataset.category === activeCategory;
      const noteTags = (note.dataset.tags || '').split(',').map(t => t.trim());
      const matchTag = !tag || noteTags.includes(tag);
      const index = noteIndex(note);
      const matchQuery = keywords.every(k => index.includes(k));
      const show = matchCat && matchTag && matchQuery;
      note.hidden = !show;
      if (show) visible++;
    });

    catButtons.forEach(btn => {
      const key = btn.dataset.category;
      if (key === activeCategory) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    });

    const label = ui[isZh() ? 'zh' : 'en'];
    countEl.textContent = `${visible} ${visible === 1 ? label.note : label.notes}`;
    clearButton.hidden = !searchInput.value && !activeCategory && !tag;

    if (visible === 0) {
      emptyEl.hidden = false;
      emptyEl.textContent = activeCategory === 'vp' && !searchInput.value && !tag
        ? label.vpEmpty
        : label.noResults;
    } else {
      emptyEl.hidden = true;
    }

    if (updateUrl) {
      const url = new URL(window.location.href);
      [['q', searchInput.value], ['category', activeCategory], ['tag', tag]].forEach(([k, v]) => {
        if (v) url.searchParams.set(k, v);
        else url.searchParams.delete(k);
      });
      history.replaceState(null, '', url);
    }
  }

  function refreshStaticLabels() {
    const label = ui[isZh() ? 'zh' : 'en'];
    const ph = document.querySelector('[data-i18n-placeholder="kb_search_placeholder"]');
    if (ph) ph.placeholder = label.searchPlaceholder;
    const sorted = document.querySelector('[data-i18n="kb_sorted"]');
    if (sorted) sorted.textContent = label.sorted;

    notes.forEach(renderNote);
    buildTagOptions();

    document.querySelectorAll('[data-count-for]').forEach(el => {
      const cat = el.dataset.countFor;
      el.textContent = cat
        ? notes.filter(n => n.dataset.category === cat).length
        : notes.length;
    });
    const total = document.getElementById('kb-stat-total');
    const tpl = document.getElementById('kb-stat-templates');
    if (total) total.textContent = notes.length;
    if (tpl) tpl.textContent = notes.filter(n => n.dataset.category === 'templates').length;
  }

  // --- Events ---
  searchInput.addEventListener('input', () => applyFilters());
  tagSelect.addEventListener('change', () => applyFilters());
  document.getElementById('kb-filters').addEventListener('submit', e => e.preventDefault());

  clearButton.addEventListener('click', () => {
    searchInput.value = '';
    tagSelect.value = '';
    activeCategory = '';
    applyFilters();
  });

  catButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.category || '';
      applyFilters();
    });
  });

  root.querySelectorAll('.kb-tag').forEach(btn => {
    btn.addEventListener('click', () => {
      tagSelect.value = tagSelect.value === btn.dataset.tag ? '' : btn.dataset.tag;
      applyFilters();
    });
  });

  root.querySelectorAll('.kb-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const detail = btn.closest('.kb-note').querySelector('.kb-detail');
      if (!detail) return;
      const willOpen = detail.hidden;
      detail.hidden = !willOpen;
      btn.setAttribute('aria-expanded', String(willOpen));
      const arrow = btn.querySelector('.kb-note-arrow');
      if (arrow) arrow.textContent = willOpen ? '−' : '+';
    });
  });

  // --- Initialize from URL ---
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q');
  const cat = params.get('category');
  const tag = params.get('tag');
  if (q) searchInput.value = q;
  if (cat && catButtons.some(b => b.dataset.category === cat)) activeCategory = cat;

  refreshStaticLabels();
  if (tag && Array.from(tagSelect.options).some(o => o.value === tag)) tagSelect.value = tag;
  applyFilters(false);

  // React to language switch triggered by main.js
  let lastLang = document.documentElement.lang;
  new MutationObserver(() => {
    if (document.documentElement.lang !== lastLang) {
      lastLang = document.documentElement.lang;
      refreshStaticLabels();
      applyFilters(false);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
})();
