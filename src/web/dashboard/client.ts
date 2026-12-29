// EU Tenders AI Operator Console Client Script — self-contained, zero-dependency, XSS-safe.
// IMPORTANT: Never reference location.href / location.assign / location.replace
// so the console can never trigger client redirect loops.

export const DASHBOARD_CLIENT_JS = `
const KEY = 'licita_operator_key';
const LS = sessionStorage;
const $ = (id) => document.getElementById(id);

const CANONICAL_TABS = ['overview', 'acquisition', 'usage', 'revenue', 'data-quality'];
const VIEW_ALIASES = {
  overview: 'overview',
  acquisition: 'acquisition',
  leads: 'acquisition',
  growth: 'acquisition',
  usage: 'usage',
  radar: 'usage',
  revenue: 'revenue',
  payments: 'revenue',
  economics: 'revenue',
  'data-quality': 'data-quality',
  gaps: 'data-quality',
};
const TAB_LABEL = {
  overview: 'Overview',
  acquisition: 'Acquisition',
  usage: 'Usage & Radar',
  revenue: 'Revenue',
  'data-quality': 'Data Quality',
};
const LEAD_STATUSES = ['new', 'contacted', 'used', 'paid', 'lost'];

function normalizeView(raw) {
  if (!raw) return 'overview';
  const key = String(raw).trim().toLowerCase();
  return VIEW_ALIASES[key] || 'overview';
}

const initialParams = new URLSearchParams(location.search);
const state = {
  timer: null,
  staleTimer: null,
  tab: normalizeView(initialParams.get('view') || initialParams.get('tab')),
  page: initialParams.get('page') || '1',
  recent_endpoint: initialParams.get('recent_endpoint') || '',
  recent_source: initialParams.get('recent_source') || '',
  recent_paid: initialParams.get('recent_paid') || '',
  recent_status: initialParams.get('recent_status') || '',
  show_internal: initialParams.get('internal') === '1',
  selected_day: initialParams.get('day') || '',
  inspect: initialParams.get('inspect') || '',
  chart_mode: 'paid',
  endpoint_limit: 10,
  pagers: {},
  booted: false,
  lastSuccessAt: null,
  lastError: '',
  cmdkIndex: 0,
  gPrefixAt: 0,
  rangeImplicit: false,
  loading: false,
  loadSeq: 0,
  abort: null,
};

let lastStats = null;
let lastRecent = [];
let lastPaymentAttempts = [];
let lastLeads = { requests: [], by_status: {} };
let lastReadiness = null;
let lastInspectedPayload = null;

// Escape every dynamic value before it touches innerHTML.
function esc(v) {
  const m = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(v ?? '').replace(/[&<>"']/g, (c) => m[c]);
}
function short(v, n) {
  const s = String(v ?? '');
  return s.length > n ? s.slice(0, n) + '…' : s;
}
function urlCell(value, opts) {
  const o = opts || {};
  if (value === null || value === undefined || value === '') {
    return '<span class="muted">' + esc(o.empty || '—') + '</span>';
  }
  const full = String(value);
  const threshold = o.threshold != null ? o.threshold : 44;
  const isCode = o.code !== false;
  const tag = isCode ? 'code' : 'span';
  const wrapClass = 'cell-url-wrap' + (o.compact ? ' is-compact' : '');
  const expandBtn = full.length > threshold
    ? '<button type="button" class="cell-expand-btn" data-expand-cell aria-expanded="false" aria-label="Expand full value" title="Show full value">…</button>'
    : '';
  return '<span class="' + wrapClass + '"><' + tag + ' class="cell-url-text" title="' + esc(full) + '">' + esc(full) + '</' + tag + '>' + expandBtn + '</span>';
}

const numberFormat = new Intl.NumberFormat();
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const timeOnlyFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

function fmtInt(v) {
  if (v === null || v === undefined || v === '') return 'Not available';
  const n = Number(v);
  return Number.isFinite(n) ? numberFormat.format(n) : 'Not available';
}
// Charge facts (migration 014). price_usd is the route's list price for the
// call ($0.00 = free endpoint, >0 = paid endpoint even if it never paid) and
// payment_provider is set only when money was actually collected. Null price
// means a legacy row written before 014, where only the paid flag exists.
function routePrice(r) {
  if (r.price_usd === null || r.price_usd === undefined || r.price_usd === '') return null;
  const n = Number(r.price_usd);
  return Number.isFinite(n) ? n : null;
}
function isPriced(r) {
  const price = routePrice(r);
  return price === null ? Boolean(r.paid) : price > 0;
}
function isCharged(r) {
  if (r.refunded) return false;
  if (r.payment_provider) return true;
  return routePrice(r) === null ? Boolean(r.paid) : false;
}
function chargeLabel(r) {
  const price = routePrice(r);
  if (price === null) return r.paid ? 'paid (price not recorded)' : 'free';
  if (price === 0) return 'free';
  if (r.refunded) return money(price) + ' (refunded)';
  return isCharged(r) ? money(price) : money(price) + ' (not charged)';
}
function money(v) {
  if (v === null || v === undefined || v === '') return 'Not available';
  const n = Number(v);
  return Number.isFinite(n) ? '$' + numberFormat.format(n) : 'Not available';
}
function pct(r) {
  if (r === null || r === undefined) return 'Not available';
  const n = Number(r);
  return Number.isFinite(n) ? (n * 100).toFixed(2) + '%' : 'Not available';
}
function statusClass(st) {
  const n = Number(st);
  if (n >= 500) return 'st-5';
  if (n >= 400) return 'st-4';
  if (n >= 200 && n < 300) return 'st-2';
  return '';
}

function buildSparkline(values, strokeColor) {
  const nums = (values || []).map((v) => Number(v) || 0);
  if (nums.length < 2) {
    return '<svg class="signal-spark" viewBox="0 0 52 18" aria-hidden="true"><line x1="2" y1="14" x2="50" y2="14" stroke="rgba(148,179,220,0.3)" stroke-width="1.2" stroke-dasharray="2 2"/></svg>';
  }
  const max = Math.max(1, ...nums);
  const pts = nums.map((v, i) => {
    const x = 2 + (i / (nums.length - 1)) * 48;
    const y = 16 - (v / max) * 13;
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  return '<svg class="signal-spark" viewBox="0 0 52 18" aria-hidden="true"><polyline fill="none" stroke="' + strokeColor + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="' + pts + '"/></svg>';
}

function renderSignalStrip(targetId, cells) {
  const el = $(targetId);
  if (!el) return;
  const boot = !state.booted;
  el.innerHTML = cells.map((c, idx) => {
    const toneClass = c.tone ? ' tone-' + c.tone : '';
    const clickAttr = c.inspect ? ' data-inspect="' + esc(c.inspect) + '"' : (c.jumpView ? ' data-jump-view="' + esc(c.jumpView) + '"' : '');
    const clickClass = clickAttr ? ' is-clickable' : '';
    const bootClass = boot ? ' is-boot' : '';
    const delayStyle = boot ? ' style="animation-delay:' + (idx * 40) + 'ms"' : '';
    const pip = c.pip ? '<span class="status-pip is-' + c.pip + '" aria-hidden="true"></span>' : '';
    const metaClass = c.metaTone ? ' is-' + c.metaTone : '';
    const spark = buildSparkline(c.spark, c.sparkColor || '#0B5FFF');
    const tag = clickAttr ? 'button' : 'div';
    const typeAttr = clickAttr ? ' type="button"' : '';
    return '<' + tag + typeAttr + ' class="signal-cell' + toneClass + clickClass + bootClass + '"' + clickAttr + delayStyle + '>' +
      '<div class="signal-top"><span class="signal-label">' + esc(c.label) + '</span>' + pip + '</div>' +
      '<div class="signal-val">' + esc(c.value) + '</div>' +
      '<div class="signal-foot"><span class="signal-meta' + metaClass + '">' + esc(c.meta) + '</span>' + spark + '</div>' +
      '</' + tag + '>';
  }).join('');
}

function syncUrl(tab) {
  const params = new URLSearchParams(location.search);
  params.set('view', tab);
  params.delete('tab');
  if (!state.rangeImplicit && $('from').value) params.set('from', $('from').value); else params.delete('from');
  if (!state.rangeImplicit && $('to').value) params.set('to', $('to').value); else params.delete('to');
  if (!state.rangeImplicit && !$('from').value && !$('to').value) params.set('all', '1'); else params.delete('all');
  if (state.page !== '1') params.set('page', state.page); else params.delete('page');
  if (state.selected_day) params.set('day', state.selected_day); else params.delete('day');
  if (state.inspect) params.set('inspect', state.inspect); else params.delete('inspect');
  params.delete('detail');
  [
    ['recent_endpoint', state.recent_endpoint],
    ['recent_source', state.recent_source],
    ['recent_paid', state.recent_paid],
    ['recent_status', state.recent_status],
  ].forEach(([k, v]) => (v ? params.set(k, v) : params.delete(k)));
  if (state.show_internal) params.set('internal', '1'); else params.delete('internal');
  const aliased = location.pathname === '/stats' || location.pathname === '/stats/' || location.pathname === '/operator' || location.pathname === '/operator/';
  const next = (aliased ? '/dashboard' : location.pathname) + '?' + params.toString();
  if (location.pathname + location.search !== next) history.pushState({}, '', next);
  renderFilters();
}

function presetRange(days) {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - Math.max(0, days - 1) * 86400000).toISOString().slice(0, 10);
  return { from, to };
}

function setRangeChip(days) {
  document.querySelectorAll('.range-group .chip').forEach((chip) => {
    chip.setAttribute('aria-pressed', String(days !== null && chip.dataset.preset === String(days)));
  });
}

function applyDefaultRange() {
  const r = presetRange(30);
  state.rangeImplicit = true;
  $('from').value = r.from;
  $('to').value = r.to;
  setRangeChip(30);
}

function restoreUrl() {
  const params = new URLSearchParams(location.search);
  state.tab = normalizeView(params.get('view') || params.get('tab'));
  const page = Number(params.get('page'));
  state.page = Number.isInteger(page) && page > 0 ? String(page) : '1';
  if (state.pagers.recent) state.pagers.recent.page = Number(state.page) || 1;
  state.recent_endpoint = params.get('recent_endpoint') || '';
  state.recent_source = params.get('recent_source') || '';
  state.recent_paid = params.get('recent_paid') || '';
  state.recent_status = params.get('recent_status') || '';
  state.show_internal = params.get('internal') === '1';
  state.selected_day = params.get('day') || '';
  state.inspect = params.get('inspect') || '';
  const fromParam = params.get('from') || '';
  const toParam = params.get('to') || '';
  $('from').value = fromParam;
  $('to').value = toParam;
  if (!fromParam && !toParam && params.get('all') !== '1') {
    applyDefaultRange();
  } else {
    state.rangeImplicit = false;
    const matched = [1, 7, 30, 90].find((days) => {
      const r = presetRange(days);
      return r.from === fromParam && r.to === toParam;
    });
    setRangeChip(matched ?? null);
  }
  $('recent-endpoint').value = state.recent_endpoint;
  $('recent-source').value = state.recent_source;
  $('recent-paid').value = state.recent_paid;
  $('recent-status').value = state.recent_status;
  if ($('show-internal-traffic')) $('show-internal-traffic').checked = Boolean(state.show_internal);
}

function renderFilters() {
  const from = $('from').value;
  const to = $('to').value;
  $('period').textContent = from || to ? 'Period: ' + (from || 'beginning') + ' → ' + (to || 'today') : 'All available dates';
  const chips = [];
  if (from) chips.push('<span class="filter-chip">From: ' + esc(from) + '<button type="button" data-clear-chip="from" aria-label="Clear from date">×</button></span>');
  if (to) chips.push('<span class="filter-chip">To: ' + esc(to) + '<button type="button" data-clear-chip="to" aria-label="Clear to date">×</button></span>');
  if (state.selected_day) chips.push('<span class="filter-chip">Day: ' + esc(state.selected_day) + '<button type="button" data-clear-chip="day" aria-label="Clear day filter">×</button></span>');
  if (state.recent_endpoint) chips.push('<span class="filter-chip">Route: ' + esc(short(state.recent_endpoint, 24)) + '<button type="button" data-clear-chip="recent_endpoint" aria-label="Clear endpoint filter">×</button></span>');
  if (state.recent_source) chips.push('<span class="filter-chip">Source: ' + esc(state.recent_source) + '<button type="button" data-clear-chip="recent_source" aria-label="Clear source filter">×</button></span>');
  if (state.recent_status) chips.push('<span class="filter-chip">Status: ' + esc(state.recent_status) + '<button type="button" data-clear-chip="recent_status" aria-label="Clear status filter">×</button></span>');
  if (state.show_internal) chips.push('<span class="filter-chip">Internal traffic<button type="button" data-clear-chip="internal" aria-label="Hide internal traffic">×</button></span>');
  $('filter-chips').innerHTML = chips.join('');
}

const PAGE_SIZE = 10;
const PAGE_SIZE_OPTIONS = [10, 25, 50];

function resetPagerPages() {
  state.page = '1';
  Object.keys(state.pagers).forEach((k) => {
    if (state.pagers[k]) state.pagers[k].page = 1;
  });
}

function getPagerState(id) {
  const existing = state.pagers[id];
  const pageSize = existing && PAGE_SIZE_OPTIONS.includes(existing.pageSize) ? existing.pageSize : PAGE_SIZE;
  const page = id === 'recent'
    ? Math.max(1, Number(state.page) || 1)
    : Math.max(1, Number(existing && existing.page) || 1);
  state.pagers[id] = { page, pageSize };
  return state.pagers[id];
}

function setPagerState(id, next) {
  const cur = getPagerState(id);
  const pageSize = PAGE_SIZE_OPTIONS.includes(Number(next.pageSize)) ? Number(next.pageSize) : cur.pageSize;
  const page = Math.max(1, Number(next.page) || 1);
  state.pagers[id] = { page, pageSize };
  if (id === 'recent') {
    state.page = String(page);
    syncUrl(state.tab);
  }
}

function buildPageNumbers(current, pages) {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  const nums = [1];
  const lo = Math.max(2, current - 1);
  const hi = Math.min(pages - 1, current + 1);
  if (lo > 2) nums.push('…');
  for (let p = lo; p <= hi; p += 1) nums.push(p);
  if (hi < pages - 1) nums.push('…');
  nums.push(pages);
  return nums;
}

function renderPager(id, page, total, pageSize, label) {
  const size = pageSize || PAGE_SIZE;
  if (!total || total <= PAGE_SIZE_OPTIONS[0]) return '';
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size + 1;
  const end = Math.min(total, current * size);
  const ariaName = label || id;
  const sizeOpts = PAGE_SIZE_OPTIONS.map((opt) =>
    '<option value="' + opt + '"' + (opt === size ? ' selected' : '') + '>' + opt + '</option>'
  ).join('');
  const navHtml = pages > 1
    ? '<span class="pager-nav" role="navigation" aria-label="' + esc(ariaName) + ' pages">' +
      (pages > 2 ? '<button type="button" class="pager-edge-btn" data-page-target="' + esc(id) + '" data-page="1"' + (current <= 1 ? ' disabled' : '') + ' aria-label="First page">«</button>' : '') +
      '<button type="button" data-page-target="' + esc(id) + '" data-page="' + (current - 1) + '"' + (current <= 1 ? ' disabled' : '') + ' aria-label="Previous page">‹ Prev</button>' +
      buildPageNumbers(current, pages).map((tok) =>
        tok === '…'
          ? '<span class="pager-ellipsis" aria-hidden="true">…</span>'
          : '<button type="button" class="pager-page-num" data-page-target="' + esc(id) + '" data-page="' + tok + '"' + (tok === current ? ' aria-current="page"' : '') + ' aria-label="Page ' + tok + '">' + tok + '</button>'
      ).join('') +
      '<button type="button" data-page-target="' + esc(id) + '" data-page="' + (current + 1) + '"' + (current >= pages ? ' disabled' : '') + ' aria-label="Next page">Next ›</button>' +
      (pages > 2 ? '<button type="button" class="pager-edge-btn" data-page-target="' + esc(id) + '" data-page="' + pages + '"' + (current >= pages ? ' disabled' : '') + ' aria-label="Last page">»</button>' : '') +
      '</span>'
    : '';
  return '<span class="pagination-summary" aria-live="polite">Showing ' + numberFormat.format(start) + '–' + numberFormat.format(end) + ' of ' + numberFormat.format(total) + ' · Page ' + current + ' of ' + pages + '</span>' +
    '<span class="pagination-controls">' +
    '<label class="pager-size-label">Rows <select class="pager-size-select" data-page-size-target="' + esc(id) + '" aria-label="Rows per page for ' + esc(ariaName) + '">' + sizeOpts + '</select></label>' +
    navHtml +
    '</span>';
}

function paginateTable(id, rows, renderSlice, label) {
  const list = Array.isArray(rows) ? rows : [];
  const ps = getPagerState(id);
  const pages = Math.max(1, Math.ceil(list.length / ps.pageSize));
  const current = Math.min(Math.max(1, ps.page), pages);
  state.pagers[id] = { page: current, pageSize: ps.pageSize };
  const offset = (current - 1) * ps.pageSize;
  const slice = list.slice(offset, offset + ps.pageSize);
  renderSlice(slice, offset, list.length);

  const pager = $('pager-' + id);
  if (!pager) return;
  pager.innerHTML = renderPager(id, current, list.length, ps.pageSize, label);
  pager.querySelectorAll('button[data-page]').forEach((button) => {
    button.addEventListener('click', () => {
      const targetPage = Number(button.getAttribute('data-page')) || 1;
      setPagerState(id, { page: targetPage, pageSize: ps.pageSize });
      paginateTable(id, list, renderSlice, label);
    });
  });
  const sizeSel = pager.querySelector('select[data-page-size-target]');
  if (sizeSel) {
    sizeSel.addEventListener('change', () => {
      setPagerState(id, { page: 1, pageSize: Number(sizeSel.value) || PAGE_SIZE });
      paginateTable(id, list, renderSlice, label);
    });
  }
}

function renderKvTable(targetId, pagerId, rows, label, codeFirst) {
  const target = $(targetId);
  if (!target) return;
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) {
    target.innerHTML = '<p class="empty-state">None recorded in this period.</p>';
    const pager = $('pager-' + pagerId);
    if (pager) pager.innerHTML = '';
    return;
  }
  paginateTable(pagerId, list, (slice) => {
    target.innerHTML = '<table><thead><tr><th>' + esc(label) + '</th><th class="num">Requests</th></tr></thead><tbody>' +
      slice.map((r) => {
        const k = Object.keys(r).find((k2) => k2 !== 'requests') || '';
        const cell = urlCell(r[k], { code: Boolean(codeFirst), compact: true, threshold: 34 });
        return '<tr><td>' + cell + '</td><td class="num">' + esc(fmtInt(r.requests)) + '</td></tr>';
      }).join('') +
      '</tbody></table>';
  }, label);
}

function renderTrafficChart(rows) {
  if (!rows.length) return '<p class="empty-state">No traffic recorded in this period.</p>';
  const width = 1120, height = 220, left = 48, right = 16, top = 16, bottom = 32;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const isSource = state.chart_mode === 'source';
  const primaryVals = rows.map((r) => Number(isSource ? (r.rest_requests ?? r.requests) : r.requests) || 0);
  const secondaryVals = rows.map((r) => Number(isSource ? (r.mcp_requests ?? 0) : (r.charged_requests ?? r.paid_requests)) || 0);
  const max = Math.max(1, ...primaryVals, ...secondaryVals);
  const x = (i) => left + (rows.length === 1 ? plotWidth / 2 : (i / (rows.length - 1)) * plotWidth);
  const y = (value) => top + plotHeight - ((Number(value) || 0) / max) * plotHeight;

  const totalPoints = rows.map((r, i) => {
    const pVal = primaryVals[i];
    const sVal = secondaryVals[i];
    return '<circle class="traffic-dot" data-day="' + esc(r.date) + '" data-requests="' + esc(r.requests) + '" data-paid="' + esc(r.paid_requests) + '" data-rest="' + esc(r.rest_requests ?? 0) + '" data-mcp="' + esc(r.mcp_requests ?? 0) + '" cx="' + x(i).toFixed(1) + '" cy="' + y(pVal).toFixed(1) + '" r="4.5" tabindex="0" role="button" aria-label="' + esc(r.date) + ': ' + esc(pVal) + ' primary, ' + esc(sVal) + ' secondary"' + (r.date === state.selected_day ? ' aria-pressed="true"' : '') + '/>';
  }).join('');
  const paidPoints = rows.map((r, i) => '<circle class="paid-dot" cx="' + x(i).toFixed(1) + '" cy="' + y(secondaryVals[i]).toFixed(1) + '" r="3"/>').join('');
  const hitAreas = rows.map((r, i) => '<rect class="chart-hit" data-day="' + esc(r.date) + '" x="' + (x(i) - 18).toFixed(1) + '" y="' + top + '" width="36" height="' + plotHeight + '" fill="transparent" tabindex="-1"/>').join('');
  const selIdx = rows.findIndex((r) => r.date === state.selected_day);
  const selectedHighlight = selIdx >= 0
    ? '<line class="chart-cursor" x1="' + x(selIdx).toFixed(1) + '" y1="' + top + '" x2="' + x(selIdx).toFixed(1) + '" y2="' + (top + plotHeight).toFixed(1) + '"/>'
    : '';
  const labels = rows.map((r, i) => (i === 0 || i === rows.length - 1 || i % Math.max(1, Math.ceil(rows.length / 6)) === 0)
    ? '<text class="axis-label" x="' + x(i).toFixed(1) + '" y="' + (height - 8) + '" text-anchor="middle">' + esc(String(r.date).slice(5)) + '</text>' : '').join('');
  const grid = [0, 0.5, 1].map((fraction) =>
    '<line class="grid-line" x1="' + left + '" x2="' + (width - right) + '" y1="' + y(max * fraction).toFixed(1) + '" y2="' + y(max * fraction).toFixed(1) + '" />' +
    '<text class="axis-label" x="' + (left - 8) + '" y="' + (y(max * fraction) + 4).toFixed(1) + '" text-anchor="end">' + Math.round(max * fraction) + '</text>'
  ).join('');
  const tooltip = '<div id="traffic-tooltip" class="chart-tooltip" role="status" aria-live="polite" hidden></div>';
  const filterBanner = state.selected_day
    ? '<p class="chart-filter-banner">Filtered to <strong>' + esc(state.selected_day) + '</strong> · <a href="#" id="clear-day-filter">clear filter</a></p>'
    : '';
  const hint = '<p class="chart-hint muted">Click a data point to filter recent activity to that day. Click again to clear.</p>';
  const primaryLabel = isSource ? 'REST requests' : 'Total requests';
  const secondaryLabel = isSource ? 'MCP requests' : 'Charged requests';

  return filterBanner +
    '<figure class="traffic-chart" aria-labelledby="traffic-chart-title" aria-describedby="traffic-chart-description">' +
    '<svg id="traffic-chart-svg" viewBox="0 0 ' + width + ' ' + height + '" role="img" preserveAspectRatio="xMidYMid meet">' +
    '<title id="traffic-chart-title">Daily endpoint traffic</title>' +
    '<desc id="traffic-chart-description">Daily requests and paid/MCP breakdown by UTC day.</desc>' +
    grid + selectedHighlight +
    '<polyline class="traffic-line" points="' + rows.map((_, i) => x(i).toFixed(1) + ',' + y(primaryVals[i]).toFixed(1)).join(' ') + '" />' +
    '<polyline class="paid-line" points="' + rows.map((_, i) => x(i).toFixed(1) + ',' + y(secondaryVals[i]).toFixed(1)).join(' ') + '" />' +
    labels + paidPoints + totalPoints + hitAreas +
    '</svg>' + tooltip +
    '<figcaption class="traffic-legend"><span class="total"><strong>' + primaryLabel + '</strong></span><span class="paid"><strong>' + secondaryLabel + '</strong></span><span>UTC dates</span></figcaption>' +
    hint + '</figure>';
}

function renderEndpointBars(rows) {
  const host = $('by-endpoint');
  if (!host) return;
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    host.innerHTML = '<p class="empty-state">No endpoint requests recorded in this range.</p>';
    const pager = $('pager-endpoints');
    if (pager) pager.innerHTML = '';
    return;
  }
  const sorted = list.slice().sort((a, b) => Number(b.requests || 0) - Number(a.requests || 0));
  const total = sorted.reduce((s, r) => s + Number(r.requests || 0), 0);
  const max = Math.max(1, ...sorted.map((r) => Number(r.requests || 0)));
  paginateTable('endpoints', sorted, (slice) => {
    const bars = slice.map((r) => {
      const visits = Number(r.requests) || 0;
      const priced = Number(r.paid_endpoint_requests ?? r.paid_requests) || 0;
      const charged = Number(r.charged_requests ?? 0) || 0;
      const rate = priced > 0 ? charged / priced : 0;
      const widthPct = (visits / max) * 100;
      const sharePct = total > 0 ? (visits / total) * 100 : 0;
      const isPaid = priced > 0;
      const color = isPaid ? 'var(--op-cobalt)' : '#94A3B8';
      return '<button type="button" class="endpoint-bar" data-endpoint="' + esc(r.endpoint) + '" title="' + esc(r.endpoint) + '"' + (state.recent_endpoint && r.endpoint.toLowerCase().includes(state.recent_endpoint.toLowerCase()) ? ' aria-pressed="true"' : '') + '>' +
        '<span class="endpoint-bar-label"><code title="' + esc(r.endpoint) + '">' + esc(r.endpoint) + '</code></span>' +
        '<span class="endpoint-bar-track"><span class="endpoint-bar-fill" style="width:' + widthPct.toFixed(1) + '%;background:' + color + '"></span></span>' +
        '<span class="endpoint-bar-stats">' +
        '<span class="endpoint-bar-visits">' + esc(visits.toLocaleString()) + '</span>' +
        '<span class="endpoint-bar-share">' + sharePct.toFixed(1) + '%</span>' +
        (isPaid ? '<span class="endpoint-bar-rate" title="' + esc(charged + ' of ' + priced + ' calls to this paid endpoint were charged') + '">' + (rate * 100).toFixed(0) + '% charged</span>' : '<span class="endpoint-bar-rate endpoint-bar-rate--free">free</span>') +
        '</span></button>';
    }).join('');
    host.innerHTML = '<div class="endpoint-bars" role="list" aria-label="Top endpoints by visits">' + bars + '</div>';
  }, 'Traffic by endpoint');
}

function failureLabel(error) {
  const labels = {
    payment_required: 'No proof sent',
    verify_failed: 'Proof rejected',
    facilitator_unavailable: 'Facilitator down',
  };
  return labels[error] || esc(error || 'Unknown error');
}

function failureDiagnosis(error) {
  const map = {
    verify_failed: 'Payment proof was rejected during verification (bad signature, expired validity window, or replay).',
    facilitator_unavailable: 'The payment provider or network was unreachable or timed out. Check provider health and outbound network logs.',
    payment_required: 'Client called a priced route without sufficient prepaid credits (missing/unknown x-client-key or empty balance). Normal for discovery probes; watch for loops from automated agents.',
  };
  return map[error] || 'Non-2xx response or payment exception recorded by API middleware.';
}

function renderPaymentHealth(ph) {
  ph = ph || {};
  const settled = (ph.settled && typeof ph.settled === 'object') ? ph.settled : { count: Number(ph.settled ?? 0), amount_usd: 0 };
  const verifyFailed = Number(ph.verify_failed ?? 0);
  const paymentRequired = Number(ph.payment_required ?? 0);
  const facilitatorUnavailable = Number(ph.facilitator_unavailable ?? 0);
  const tiles = [
    { label: 'Settled', value: esc(settled.count + ' · ' + money(settled.amount_usd)), state: 'ok' },
    { label: 'Verify failed', value: esc(verifyFailed), state: verifyFailed > 0 ? 'err' : 'ok' },
    { label: 'Payment required (no proof)', value: esc(paymentRequired), state: paymentRequired > 0 ? 'warn' : 'ok' },
    { label: 'Facilitator unavailable', value: esc(facilitatorUnavailable), state: facilitatorUnavailable > 0 ? 'err' : 'ok' },
  ];
  $('payment-health-tiles').innerHTML = tiles.map((t) =>
    '<div class="payment-tile is-' + t.state + '"><div class="payment-tile-label">' + t.label + '</div><div class="payment-tile-val">' + t.value + '</div></div>'
  ).join('');
  const totalFailures = verifyFailed + paymentRequired + facilitatorUnavailable;
  $('payment-health-summary').textContent = totalFailures === 0
    ? 'No payment failures in the selected range.'
    : totalFailures + ' payment failure' + (totalFailures === 1 ? '' : 's') + ' in the selected range.';
  const alert = $('overview-alert');
  if (alert) {
    alert.hidden = totalFailures === 0;
    const msg = $('overview-alert-msg');
    if (msg) msg.textContent = totalFailures + ' payment failure' + (totalFailures === 1 ? '' : 's') + ' detected (' + verifyFailed + ' rejected · ' + paymentRequired + ' no proof · ' + facilitatorUnavailable + ' facilitator down).';
  }
  const failures = ph.recent_failures || [];
  const failuresEl = $('payment-health-failures');
  if (failuresEl) {
    if (failures.length === 0) {
      failuresEl.innerHTML = '<p class="empty-state" style="padding:10px 16px 16px">No payment failures recorded in this range.</p>';
      const fp = $('pager-failures');
      if (fp) fp.innerHTML = '';
    } else {
      paginateTable('failures', failures, (slice, offset) => {
        const rows = slice.map((f, idx) => {
          const ts = f.ts ? dateFormat.format(new Date(f.ts)) : '—';
          const sevClass = f.error === 'facilitator_unavailable' || f.error === 'verify_failed' ? 'is-err' : 'is-warn';
          const ep = (f.method ? f.method + ' ' : '') + (f.endpoint || '');
          return '<tr data-inspect="failure:' + (offset + idx) + '">' +
            '<td class="num">' + esc(ts) + '</td>' +
            '<td>' + urlCell(ep, { code: true, compact: true, threshold: 40 }) + '</td>' +
            '<td class="num"><span class="badge ' + sevClass + '">' + esc(f.status ?? '') + '</span></td>' +
            '<td><span class="badge ' + sevClass + '">' + failureLabel(f.error) + '</span></td>' +
            '</tr>';
        }).join('');
        failuresEl.innerHTML = '<table><thead><tr><th class="num">Time</th><th>Endpoint</th><th class="num">Status</th><th>Reason</th></tr></thead><tbody>' + rows + '</tbody></table>';
      }, 'Recent payment failures');
    }
  }
}

function renderPaymentsVisibility(stats) {
  const ph = stats.payment_health || {};
  const settled = (ph.settled && typeof ph.settled === 'object') ? ph.settled : { count: 0, amount_usd: 0 };
  const pay = stats.payments || {};
  const payers = Number(pay.payers ?? 0);
  const failed = Number(ph.verify_failed ?? 0) + Number(ph.payment_required ?? 0) + Number(ph.facilitator_unavailable ?? 0);
  const metricsBlock = stats.in_memory_metrics || {};
  const checkoutStarted = Number(metricsBlock.checkout_started_total ?? 0);
  const subActivated = Number(metricsBlock.subscription_activated_total ?? 0);

  const kpisEl = $('payments-kpis');
  if (kpisEl) {
    kpisEl.innerHTML = [
      ['Settled revenue', esc(money(settled.amount_usd))],
      ['Settled payments', esc(fmtInt(settled.count))],
      ['Distinct payers', esc(fmtInt(payers))],
      ['Failed attempts', esc(fmtInt(failed))],
    ].map((p) => '<div class="kpi"><div class="kpi-label">' + p[0] + '</div><div class="kpi-val">' + p[1] + '</div></div>').join('');
  }

  const funnelEl = $('payments-funnel');
  if (funnelEl) {
    funnelEl.innerHTML = [
      { label: 'Checkout initiated', value: esc(fmtInt(checkoutStarted)), state: checkoutStarted > 0 ? 'warn' : 'ok' },
      { label: 'Webhook confirmed', value: esc(fmtInt(subActivated)), state: 'ok' },
      { label: 'Paying agents', value: esc(fmtInt(payers)), state: payers > 0 ? 'ok' : 'warn' },
      { label: 'Settled', value: esc(settled.count) + ' · ' + esc(money(settled.amount_usd)), state: settled.count > 0 ? 'ok' : 'warn' },
    ].map((t) => '<div class="payment-tile is-' + t.state + '"><div class="payment-tile-label">' + t.label + '</div><div class="payment-tile-val">' + t.value + '</div></div>').join('');
  }

  const bannerHost = $('payments-empty');
  if (bannerHost) {
    if (Number(settled.count) === 0) {
      const failedTxt = failed > 0 ? ' ' + esc(failed) + ' attempt' + (failed === 1 ? '' : 's') + ' did not complete.' : '';
      bannerHost.innerHTML = '<div class="banner warn" style="border-bottom:none;border-top:1px solid var(--op-amber-border)" role="status"><span>No settled payments yet — ' + esc(money(settled.amount_usd)) + ' settled in this range.' + failedTxt + '</span></div>';
    } else {
      bannerHost.innerHTML = '';
    }
  }
}

function renderPaymentAttempts(attempts) {
  const rows = Array.isArray(attempts) ? attempts : [];
  const summary = $('payment-attempts-summary');
  if (summary) {
    const settled = rows.filter((a) => a.kind === 'payment').length;
    const failed = rows.filter((a) => a.kind === 'failure').length;
    summary.textContent = rows.length === 0
      ? 'Nobody has attempted payment yet — zero settled payments and zero 402 payment-required calls in this range.'
      : rows.length + ' attempt' + (rows.length === 1 ? '' : 's') + ' shown · ' + settled + ' settled · ' + failed + ' failed';
  }
  const renderAttemptRows = (slice, offset) => slice.length === 0
    ? '<p class="empty-state">Nobody has attempted payment yet — 0 settled payments, 0 failed attempts in this range.</p>'
    : '<table><thead><tr><th class="num">Time</th><th>Kind</th><th>Endpoint</th><th>Provider / source</th><th class="num">Status</th><th>Reason / tx</th><th class="num">Amount</th><th>Payer / client</th><th>Network</th></tr></thead><tbody>' +
      slice.map((a, idx) => {
        const globalIdx = offset + idx;
        const when = a.ts ? dateFormat.format(new Date(a.ts)) : '—';
        const endpoint = a.method && !String(a.endpoint).startsWith(a.method) ? a.method + ' ' + a.endpoint : a.endpoint;
        const provider = a.kind === 'payment' ? a.provider : a.source;
        const statusCell = a.kind === 'failure'
          ? '<span class="payment-badge is-err">' + esc(String(a.status ?? '')) + '</span>'
          : '<span class="payment-badge is-ok">' + esc(a.status) + '</span>';
        const reason = a.kind === 'failure'
          ? '<span class="badge is-err">' + failureLabel(a.error) + '</span>'
          : a.tx_hash
            ? urlCell(a.tx_hash, { code: true, compact: true, threshold: 18 })
            : '—';
        const payer = a.kind === 'payment' ? a.payer_address : a.client_key;
        return '<tr data-inspect="attempt:' + globalIdx + '">' +
          '<td class="num">' + esc(when) + '</td>' +
          '<td><span class="badge ' + (a.kind === 'payment' ? 'is-ok' : 'is-err') + '">' + esc(a.kind) + '</span></td>' +
          '<td>' + urlCell(endpoint, { code: true, threshold: 42 }) + '</td>' +
          '<td>' + esc(provider ?? '—') + '</td>' +
          '<td class="num">' + statusCell + '</td>' +
          '<td>' + reason + '</td>' +
          '<td class="num">' + (a.kind === 'payment' ? esc(money(a.amount_usd)) : '—') + '</td>' +
          '<td>' + urlCell(payer, { code: true, compact: true, threshold: 18 }) + '</td>' +
          '<td>' + esc(a.network ?? '—') + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table>';
  const table = $('payment-attempts');
  if (table) {
    paginateTable('attempts', rows, (slice, offset) => {
      table.innerHTML = renderAttemptRows(slice, offset);
    }, 'Payment attempts');
  }
}

function renderHiddenDatasets(stats) {
  // 1. web_traffic (Acquisition)
  const wt = stats.web_traffic || null;
  const pathsEl = $('web-traffic-paths');
  const refsEl = $('web-traffic-referrers');
  if (pathsEl) {
    const paths = (wt && wt.page_views_by_path) || [];
    if (!wt) {
      pathsEl.innerHTML = '<p class="empty-state">Web traffic telemetry: Not available on this build.</p>';
      if ($('pager-web-paths')) $('pager-web-paths').innerHTML = '';
    } else if (paths.length === 0) {
      pathsEl.innerHTML = '<p class="empty-state">0 public HTML page views recorded in this range.</p>';
      if ($('pager-web-paths')) $('pager-web-paths').innerHTML = '';
    } else {
      paginateTable('web-paths', paths, (slice) => {
        pathsEl.innerHTML = '<table><thead><tr><th>Public path</th><th class="num">Page views</th></tr></thead><tbody>' +
          slice.map((r) => '<tr><td>' + urlCell(r.path, { code: true, threshold: 44 }) + '</td><td class="num">' + esc(fmtInt(r.requests)) + '</td></tr>').join('') +
          '</tbody></table>';
      }, 'Web traffic by path');
    }
  }
  if (refsEl) {
    const refs = (wt && wt.referrers) || [];
    if (!wt) {
      refsEl.innerHTML = '<p class="empty-state">Referrer hosts: Not available.</p>';
      if ($('pager-web-referrers')) $('pager-web-referrers').innerHTML = '';
    } else if (refs.length === 0) {
      refsEl.innerHTML = '<p class="empty-state">No referrer hosts captured in this range.</p>';
      if ($('pager-web-referrers')) $('pager-web-referrers').innerHTML = '';
    } else {
      paginateTable('web-referrers', refs, (slice) => {
        refsEl.innerHTML = '<table><thead><tr><th>Referrer host</th><th class="num">Page views</th></tr></thead><tbody>' +
          slice.map((r) => '<tr><td>' + urlCell(r.referrer, { code: true, threshold: 44 }) + '</td><td class="num">' + esc(fmtInt(r.requests)) + '</td></tr>').join('') +
          '</tbody></table>';
      }, 'Top referrers');
    }
  }

  // 2. caq_by_channel (Acquisition)
  const caqEl = $('caq-by-channel');
  if (caqEl) {
    const caq = stats.caq_by_channel || [];
    caqEl.innerHTML = caq.length === 0
      ? '<p class="empty-state" style="padding:8px 0">No channel activity recorded in this range.</p>'
      : '<table><thead><tr><th>Channel</th><th class="num">Requests</th><th class="num">Charged</th><th class="num">Clients</th></tr></thead><tbody>' +
        caq.map((r) => '<tr><td><span class="badge is-cobalt">' + esc(r.channel) + '</span></td><td class="num">' + esc(fmtInt(r.requests)) + '</td><td class="num">' + esc(fmtInt(r.charged_requests ?? 0)) + '</td><td class="num">' + esc(fmtInt(r.unique_clients)) + '</td></tr>').join('') +
        '</tbody></table>';
  }

  // 3. revenue_new_vs_repeat (Revenue)
  const revSplitEl = $('revenue-split');
  if (revSplitEl) {
    const rnr = stats.revenue_new_vs_repeat || null;
    if (!rnr) {
      revSplitEl.innerHTML = '<p class="empty-state" style="padding:4px 0">New vs. repeat breakdown: Not available.</p>';
    } else {
      const newRev = Number(rnr.new_revenue_usd ?? 0);
      const repRev = Number(rnr.repeat_revenue_usd ?? 0);
      const totalRev = newRev + repRev;
      const newPct = totalRev > 0 ? Math.round((newRev / totalRev) * 100) : 0;
      const repPct = totalRev > 0 ? 100 - newPct : 0;
      revSplitEl.innerHTML =
        '<div class="bar-row">' +
          '<div class="bar-row-head"><span>First-time payers (' + esc(fmtInt(rnr.new_payments)) + ' payments)</span><strong class="num">' + esc(money(newRev)) + ' · ' + newPct + '%</strong></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + newPct + '%"></div></div>' +
        '</div>' +
        '<div class="bar-row">' +
          '<div class="bar-row-head"><span>Repeat payers (' + esc(fmtInt(rnr.repeat_payments)) + ' payments)</span><strong class="num">' + esc(money(repRev)) + ' · ' + repPct + '%</strong></div>' +
          '<div class="bar-track"><div class="bar-fill is-ok" style="width:' + repPct + '%"></div></div>' +
        '</div>';
    }
  }

  // 4. data_null_rates (Data Quality)
  const compEl = $('data-completeness');
  if (compEl) {
    const nr = stats.data_null_rates || null;
    if (!nr) {
      compEl.innerHTML = '<p class="empty-state" style="padding:4px 0">Award completeness metrics: Not available.</p>';
    } else {
      const valNull = nr.award_value_null_rate;
      const winNull = nr.award_winner_null_rate;
      const valFill = valNull === null || valNull === undefined ? 0 : Math.max(0, Math.min(100, (1 - Number(valNull)) * 100));
      const winFill = winNull === null || winNull === undefined ? 0 : Math.max(0, Math.min(100, (1 - Number(winNull)) * 100));
      compEl.innerHTML =
        '<p class="muted" style="margin-bottom:10px;font-size:0.78rem">Indexed awards checked: <strong class="num" style="color:var(--op-ink)">' + esc(fmtInt(nr.awards_total)) + '</strong></p>' +
        '<div class="bar-row">' +
          '<div class="bar-row-head"><span>Award value missing rate</span><strong class="num">' + esc(pct(valNull)) + ' null</strong></div>' +
          '<div class="bar-track"><div class="bar-fill ' + (valNull != null && Number(valNull) > 0.1 ? 'is-warn' : 'is-ok') + '" style="width:' + valFill.toFixed(1) + '%"></div></div>' +
        '</div>' +
        '<div class="bar-row">' +
          '<div class="bar-row-head"><span>Award winner missing rate</span><strong class="num">' + esc(pct(winNull)) + ' null</strong></div>' +
          '<div class="bar-track"><div class="bar-fill ' + (winNull != null && Number(winNull) > 0.1 ? 'is-warn' : 'is-ok') + '" style="width:' + winFill.toFixed(1) + '%"></div></div>' +
        '</div>';
    }
  }
}

function render(stats, recent) {
  lastStats = stats;
  lastRecent = recent;

  const daily = stats.daily_traffic || [];
  const totalSpark = daily.map((d) => d.requests);
  const paidSpark = daily.map((d) => d.paid_requests);
  const mcpSpark = daily.map((d) => d.mcp_requests ?? 0);

  const ph = stats.payment_health || {};
  const settledObj = (ph.settled && typeof ph.settled === 'object') ? ph.settled : { count: 0, amount_usd: (stats.payments || {}).settled_revenue_usd ?? (stats.payments || {}).revenue_usd ?? 0 };
  const settledAmount = settledObj.amount_usd ?? 0;
  const totalFailures = Number(ph.verify_failed ?? 0) + Number(ph.payment_required ?? 0) + Number(ph.facilitator_unavailable ?? 0);
  const pricedTotal = (stats.requests_by_endpoint || []).reduce((s, r) => s + Number(r.paid_endpoint_requests ?? r.paid_requests ?? 0), 0);
  const chargedTotal = (stats.requests_by_endpoint || []).reduce((s, r) => s + Number(r.charged_requests ?? 0), 0);
  const zr = stats.zero_result_queries || {};
  const wt = stats.web_traffic || {};
  const md = stats.mcp_discovery || {};
  const nr = stats.data_null_rates || {};
  const g = stats.growth || {};

  // --- Signal Strips across all 5 domains ---
  renderSignalStrip('signal-strip-overview', [
    { label: 'Settled revenue', value: money(settledAmount), meta: fmtInt(settledObj.count) + ' settled · on-chain', tone: Number(settledAmount) > 0 ? 'ok' : '', pip: Number(settledAmount) > 0 ? 'ok' : '', spark: paidSpark, sparkColor: '#10B981', jumpView: 'revenue' },
    { label: 'Unique clients', value: fmtInt(stats.unique_clients ?? 0), meta: fmtInt(stats.total_requests ?? 0) + ' total calls', spark: totalSpark, sparkColor: '#0B5FFF', jumpView: 'usage' },
    { label: 'Payment failures', value: fmtInt(totalFailures), meta: totalFailures > 0 ? 'Inspect 402 / verify errors' : 'All payment rails clean', tone: totalFailures > 0 ? 'err' : 'ok', pip: totalFailures > 0 ? 'err' : 'ok', metaTone: totalFailures > 0 ? 'err' : 'ok', spark: paidSpark, sparkColor: totalFailures > 0 ? '#F87171' : '#10B981', inspect: (ph.recent_failures && ph.recent_failures.length) ? 'failure:0' : '', jumpView: (ph.recent_failures && ph.recent_failures.length) ? '' : 'revenue' },
    { label: 'Zero-result rate', value: pct(zr.rate), meta: fmtInt(zr.count ?? 0) + ' unanswered queries', tone: zr.rate != null && Number(zr.rate) > 0.1 ? 'warn' : '', pip: zr.rate != null && Number(zr.rate) > 0.1 ? 'warn' : 'ok', spark: totalSpark, sparkColor: '#60A5FA', jumpView: 'data-quality' },
  ]);

  const demoConv = wt.demo_conversion || {};
  renderSignalStrip('signal-strip-acquisition', [
    { label: 'Web page views', value: wt.page_views !== undefined ? fmtInt(wt.page_views) : 'Not available', meta: 'Public HTML routes', spark: totalSpark, sparkColor: '#0B5FFF' },
    { label: 'Demo requests', value: demoConv.demo_requests !== undefined ? fmtInt(demoConv.demo_requests) : fmtInt((lastLeads.requests || []).length), meta: 'Lead capture funnel', spark: totalSpark, sparkColor: '#10B981' },
    { label: 'Demo conversion', value: demoConv.conversion_rate !== undefined ? pct(demoConv.conversion_rate) : 'Not available', meta: 'Demo / web page views', spark: paidSpark, sparkColor: '#10B981' },
    { label: 'MCP handshakes', value: fmtInt(md.initialize_count ?? 0), meta: fmtInt(md.discovered_clients ?? 0) + ' discovered clients', spark: mcpSpark, sparkColor: '#60A5FA' },
  ]);

  renderSignalStrip('signal-strip-usage', [
    { label: 'API requests', value: wt.api_requests !== undefined ? fmtInt(wt.api_requests) : fmtInt(stats.total_requests ?? 0), meta: 'REST surface volume', spark: totalSpark, sparkColor: '#0B5FFF' },
    { label: 'MCP requests', value: wt.mcp_requests !== undefined ? fmtInt(wt.mcp_requests) : fmtInt(md.mcp_clients ?? 0), meta: fmtInt(md.mcp_clients ?? 0) + ' MCP clients', spark: mcpSpark, sparkColor: '#10B981' },
    { label: 'Repeat charged clients', value: fmtInt((stats.repeat_clients || {}).count ?? 0), meta: fmtInt((stats.repeat_clients || {}).charged_requests_total ?? 0) + ' repeat charged calls', spark: paidSpark, sparkColor: '#10B981' },
    { label: 'Distinct user agents', value: fmtInt((stats.unique_user_agents || {}).count ?? 0), meta: 'distinct client signatures', spark: totalSpark, sparkColor: '#60A5FA' },
  ]);

  renderSignalStrip('signal-strip-revenue', [
    { label: 'Settled revenue', value: money(settledAmount), meta: fmtInt(settledObj.count) + ' on-chain settlements', tone: Number(settledAmount) > 0 ? 'ok' : '', pip: Number(settledAmount) > 0 ? 'ok' : '', spark: paidSpark, sparkColor: '#10B981' },
    { label: 'Distinct payers', value: fmtInt((stats.payments || {}).payers ?? 0), meta: fmtInt(g.weekly_active_paying_agents ?? 0) + ' WAU paying agents', spark: paidSpark, sparkColor: '#0B5FFF' },
    { label: 'Revenue / agent', value: money(g.revenue_per_agent ?? 0), meta: fmtInt(g.repeat_paid_agents ?? 0) + ' repeat payers', spark: paidSpark, sparkColor: '#60A5FA' },
    { label: 'Failed attempts', value: fmtInt(totalFailures), meta: totalFailures > 0 ? '402 / verify / facilitator' : 'No failed payment attempts', tone: totalFailures > 0 ? 'err' : 'ok', pip: totalFailures > 0 ? 'err' : 'ok', metaTone: totalFailures > 0 ? 'err' : 'ok', spark: paidSpark, sparkColor: totalFailures > 0 ? '#F87171' : '#10B981' },
  ]);

  renderSignalStrip('signal-strip-data-quality', [
    { label: 'Awards indexed', value: nr.awards_total !== undefined ? fmtInt(nr.awards_total) : 'Not available', meta: 'TED + PLACSP awards', spark: totalSpark, sparkColor: '#0B5FFF' },
    { label: 'Award value null %', value: pct(nr.award_value_null_rate), meta: 'Missing numeric value', tone: nr.award_value_null_rate != null && Number(nr.award_value_null_rate) > 0.1 ? 'warn' : 'ok', spark: totalSpark, sparkColor: '#10B981' },
    { label: 'Winner null %', value: pct(nr.award_winner_null_rate), meta: 'Missing winner company', tone: nr.award_winner_null_rate != null && Number(nr.award_winner_null_rate) > 0.1 ? 'warn' : 'ok', spark: totalSpark, sparkColor: '#10B981' },
    { label: 'Zero-result queries', value: fmtInt(zr.count ?? 0), meta: pct(zr.rate) + ' of logged queries', tone: zr.rate != null && Number(zr.rate) > 0.1 ? 'warn' : '', spark: totalSpark, sparkColor: '#F59E0B' },
  ]);

  state.booted = true;

  // Secondary overview KPI bar
  $('kpis').innerHTML = [
    ['Total requests', esc(fmtInt(stats.total_requests ?? (stats.failed_requests_rate || {}).total ?? 0))],
    ['Paid endpoint calls', esc(fmtInt(pricedTotal))],
    ['Charged', esc(fmtInt(chargedTotal))],
    ['Payment required', esc(fmtInt(stats.payment_required_responses ?? 0))],
    ['Failed request rate', esc(pct((stats.failed_requests_rate || {}).rate))],
  ].map((p) => '<div class="kpi"><div class="kpi-label">' + p[0] + '</div><div class="kpi-val">' + p[1] + '</div></div>').join('');

  // Trajectory chart & takeaway
  const latestDay = daily.length ? daily[daily.length - 1] : null;
  if ($('traffic-takeaway')) {
    $('traffic-takeaway').textContent = latestDay
      ? 'Latest UTC day (' + latestDay.date + '): ' + fmtInt(latestDay.requests) + ' total calls · ' + fmtInt(latestDay.paid_endpoint_requests ?? latestDay.paid_requests) + ' to paid endpoints · ' + fmtInt(latestDay.charged_requests ?? 0) + ' charged.'
      : 'Daily REST + MCP volume and paid settlement trend.';
  }
  if ($('traffic-freshness')) {
    $('traffic-freshness').textContent = 'Synced ' + timeOnlyFormat.format(new Date()) + ' · ' + daily.length + ' active day' + (daily.length === 1 ? '' : 's');
  }
  $('traffic-by-day').innerHTML = renderTrafficChart(daily);
  renderEndpointBars(stats.requests_by_endpoint || []);

  // Payment health & Revenue blocks
  renderPaymentHealth(stats.payment_health);
  renderPaymentsVisibility(stats);
  renderPaymentAttempts(lastPaymentAttempts);
  renderHiddenDatasets(stats);

  // Growth & MCP discovery
  $('nsm').textContent = esc(fmtInt(g.weekly_active_paying_agents ?? 0));
  const gLabels = g.source_labels || ['discovered', 'initialized', 'queried', 'demo', 'paid', 'repeated', 'revenue'];
  const gFunnel = g.funnel || {};
  $('growth-funnel').innerHTML = '<h3 class="micro-head">Cohort counts (not a strict funnel)</h3>' +
    '<table><thead><tr><th>Stage</th><th class="num">Count</th></tr></thead><tbody>' +
    gLabels.map((l) => '<tr><td>' + esc(l) + '</td><td class="num">' + esc(l === 'revenue' ? money(gFunnel[l]) : fmtInt(gFunnel[l] ?? 0)) + '</td></tr>').join('') +
    '</tbody></table>';

  const gRows = [
    ['Free demo calls', esc(fmtInt(g.free_demo_calls ?? 0))],
    ['Research calls', esc(fmtInt(g.research_calls ?? 0))],
    ['Research charged calls', esc(fmtInt(g.research_charged_calls ?? 0))],
    ['Research conversion', esc(pct(g.research_conversion))],
    ['Paid agents', esc(fmtInt(g.paid_agents ?? 0))],
    ['Repeat paid agents', esc(fmtInt(g.repeat_paid_agents ?? 0))],
    ['Calls per agent', esc(g.calls_per_agent ?? 0)],
    ['Revenue per agent', esc(money(g.revenue_per_agent))],
    ['Time to second purchase (days)', esc(g.time_to_second_purchase_days ?? 0)],
    ['First payment', esc(g.first_payment ? dateFormat.format(new Date(g.first_payment)) : '—')],
    ['First repeat purchase', esc(g.second_payment ? dateFormat.format(new Date(g.second_payment)) : '—')],
  ];
  $('growth-rows').innerHTML = '<h3 class="micro-head">Cohort detail</h3><table><tbody>' +
    gRows.map((r) => '<tr><td>' + r[0] + '</td><td class="num">' + r[1] + '</td></tr>').join('') + '</tbody></table>';
  const conversions = (g.funnel || {}).conversions || [];
  $('funnel-warning').innerHTML = conversions.some((c) => Number(c.rate) > 1)
    ? '<div class="banner warn" style="border:1px solid var(--op-amber-border);border-radius:var(--radius-xs)">A stage ratio exceeds 100%: initialized counts MCP handshakes while queried counts distinct clients.</div>' : '';

  const mdKpis = [
    ['Handshakes', esc(fmtInt(md.initialize_count ?? 0))],
    ['tools/list', esc(fmtInt(md.tools_list_count ?? 0))],
    ['MCP clients', esc(fmtInt(md.mcp_clients ?? 0))],
    ['Discovered clients', esc(fmtInt(md.discovered_clients ?? 0))],
  ];
  const mdTopUa = md.top_handshake_user_agents || [];
  $('mcp-discovery').innerHTML =
    '<div class="kpis" style="border:1px solid var(--op-border-subtle);border-radius:var(--radius-sm);margin-bottom:14px">' +
    mdKpis.map((p) => '<div class="kpi"><div class="kpi-label">' + p[0] + '</div><div class="kpi-val">' + p[1] + '</div></div>').join('') + '</div>' +
    (mdTopUa.length === 0
      ? '<p class="empty-state" style="padding:8px 0">No MCP handshakes recorded yet.</p>'
      : '<h3 class="micro-head">Handshake user agents</h3><div id="mcp-ua-table" class="table-wrap"></div><div id="pager-mcp-ua" class="pagination" aria-label="MCP handshake user agents pagination"></div>');
  if (mdTopUa.length > 0) {
    paginateTable('mcp-ua', mdTopUa, (slice) => {
      const host = $('mcp-ua-table');
      if (!host) return;
      host.innerHTML = '<table><thead><tr><th>User agent</th><th class="num">Handshakes</th></tr></thead><tbody>' +
        slice.map((r) => '<tr><td>' + urlCell(r.user_agent, { code: false, compact: true, threshold: 42 }) + '</td><td class="num">' + esc(fmtInt(r.requests)) + '</td></tr>').join('') +
        '</tbody></table>';
    }, 'Handshake user agents');
  }

  // Recent Activity Ledger
  const recentFiltered = recent.filter((r) => {
    const status = Number(r.status || 0);
    const stClass = status >= 500 ? '5xx' : status >= 400 ? '4xx' : status >= 200 && status < 300 ? '2xx' : '';
    const rDate = r.ts ? String(r.ts).slice(0, 10) : '';
    return (!state.recent_endpoint || String(r.endpoint || '').toLowerCase().includes(state.recent_endpoint.toLowerCase())) &&
      (!state.recent_source || r.source === state.recent_source) &&
      (!state.recent_paid ||
        (state.recent_paid === 'priced' ? isPriced(r) : state.recent_paid === 'paid' ? isCharged(r) : !isCharged(r))) &&
      (!state.recent_status || state.recent_status === stClass) &&
      (!state.selected_day || rDate === state.selected_day);
  });

  const renderRecentRows = (rows) => rows.length === 0
    ? '<p class="empty-state">No requests match the current filters.</p>'
    : '<table><thead><tr><th class="num">Time</th><th>Client</th><th>Endpoint</th><th class="num">Status</th><th>Charge</th><th>Source</th><th>User agent</th><th class="num">Latency</th><th>Context</th></tr></thead><tbody>' +
      rows.map((r) => {
        const rawIdx = lastRecent.indexOf(r);
        const ctxParts = [];
        if (r.q) ctxParts.push('q=' + r.q);
        if (r.cpv) ctxParts.push('cpv=' + r.cpv);
        if (r.buyer) ctxParts.push('buyer=' + r.buyer);
        if (r.company) ctxParts.push('company=' + r.company);
        const when = r.ts ? dateFormat.format(new Date(r.ts)) : '—';
        const price = routePrice(r);
        const provider = r.payment_provider ? String(r.payment_provider) : '';
        const chargeBadge = price === null
          ? (r.paid
            ? '<span class="badge is-ok" title="Legacy row: price not recorded">paid</span>'
            : '<span class="muted">free</span>')
          : price === 0
            ? '<span class="muted">free</span>'
            : r.refunded
              ? '<span class="badge is-warn" title="Charged, then refunded after a failed response">' + esc(money(price)) + ' · refunded</span>'
              : isCharged(r)
                ? '<span class="badge is-ok" title="Paid endpoint, money collected">' + esc(money(price)) + (provider ? ' · ' + esc(provider) : '') + '</span>'
                : '<span class="badge is-warn" title="Paid endpoint, no money collected">' + esc(money(price)) + ' · not charged</span>';
        return '<tr data-inspect="recent:' + rawIdx + '">' +
          '<td class="num">' + esc(when) + '</td>' +
          '<td>' + urlCell(r.client_key, { code: true, compact: true, threshold: 16 }) + '</td>' +
          '<td>' + urlCell(r.endpoint, { code: true, threshold: 44 }) + '</td>' +
          '<td class="num"><span class="status-badge ' + statusClass(r.status) + '">' + esc(r.status ?? '') + '</span></td>' +
          '<td>' + chargeBadge + '</td>' +
          '<td><span class="badge">' + esc(r.source) + '</span></td>' +
          '<td>' + urlCell(r.user_agent, { code: false, compact: true, threshold: 36 }) + '</td>' +
          '<td class="num">' + esc(r.latency_ms != null ? r.latency_ms + 'ms' : '—') + '</td>' +
          '<td class="muted">' + urlCell(ctxParts.join(' · '), { code: false, compact: true, threshold: 36 }) + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table>';

  const dayFilterBanner = state.selected_day
    ? '<p class="chart-filter-banner" style="margin:10px 14px 0">Recent activity filtered to <strong>' + esc(state.selected_day) + '</strong> · <a href="#" id="clear-day-filter-recent">clear filter</a></p>'
    : '';
  $('recent-result-count').textContent = numberFormat.format(recentFiltered.length) + ' matching request' + (recentFiltered.length === 1 ? '' : 's');
  if ($('recent-internal-note')) {
    $('recent-internal-note').textContent = state.show_internal
      ? 'Showing successful operator polls and health checks.'
      : 'Successful operator polls and health checks are hidden by default.';
  }
  paginateTable('recent', recentFiltered, (rows) => {
    $('recent').innerHTML = dayFilterBanner + renderRecentRows(rows);
  }, 'Recent activity');

  // Usage tables
  const repeatTop = (stats.repeat_clients || {}).top || [];
  if (repeatTop.length === 0) {
    $('repeat-clients').innerHTML = '<p class="empty-state">No repeat charged clients in this range.</p>';
    if ($('pager-repeat-clients')) $('pager-repeat-clients').innerHTML = '';
  } else {
    paginateTable('repeat-clients', repeatTop, (slice) => {
      $('repeat-clients').innerHTML = '<table><thead><tr><th>Client key</th><th class="num">Charged requests</th></tr></thead><tbody>' +
        slice.map((r) => '<tr><td>' + urlCell(r.client_key, { code: true, compact: true, threshold: 22 }) + '</td><td class="num">' + esc(fmtInt(r.charged_requests ?? 0)) + '</td></tr>').join('') +
        '</tbody></table>';
    }, 'Repeat charged clients');
  }

  const uaTop = (stats.unique_user_agents || {}).top || [];
  if (uaTop.length === 0) {
    $('user-agents').innerHTML = '<p class="empty-state">No user agents recorded.</p>';
    if ($('pager-user-agents')) $('pager-user-agents').innerHTML = '';
  } else {
    paginateTable('user-agents', uaTop, (slice) => {
      $('user-agents').innerHTML = '<table><thead><tr><th>User agent</th><th class="num">Requests</th></tr></thead><tbody>' +
        slice.map((r) => '<tr><td>' + urlCell(r.user_agent, { code: false, threshold: 42 }) + '</td><td class="num">' + esc(fmtInt(r.requests)) + '</td></tr>').join('') +
        '</tbody></table>';
    }, 'User agents');
  }

  const topReq = stats.top_requested || {};
  renderKvTable('top-cpvs', 'top-cpvs', topReq.cpvs, 'CPV', true);
  renderKvTable('top-buyers', 'top-buyers', topReq.buyers, 'Buyer', false);
  renderKvTable('top-companies', 'top-companies', topReq.companies, 'Company', false);

  // Revenue tables
  const payNet = (stats.payments || {}).by_network_provider || [];
  $('payments-net').innerHTML = payNet.length === 0
    ? '<p class="empty-state">No payments settled in this range.</p>'
    : '<table><thead><tr><th>Provider</th><th>Network</th><th class="num">Count</th><th class="num">Amount (USD)</th></tr></thead><tbody>' +
      payNet.map((r) => '<tr><td>' + esc(r.provider) + '</td><td><code>' + esc(r.network) + '</code></td><td class="num">' + esc(fmtInt(r.count)) + '</td><td class="num">' + esc(money(r.amount_usd)) + '</td></tr>').join('') +
      '</tbody></table>';

  const economics = (stats.endpoint_economics || []).filter((r) => Number(r.requests || 0) > 0 || Number(r.paid_requests || 0) > 0);
  if (economics.length === 0) {
    $('endpoint-economics').innerHTML = '<p class="empty-state">No endpoint economic activity yet.</p>';
    if ($('pager-economics')) $('pager-economics').innerHTML = '';
  } else {
    paginateTable('economics', economics, (slice) => {
      $('endpoint-economics').innerHTML = '<table><thead><tr><th>Endpoint</th><th class="num">Total calls</th><th class="num">Paid endpoint calls</th><th class="num">Charged</th><th class="num">Charged ratio</th><th class="num">Revenue</th><th class="num">Per call</th></tr></thead><tbody>' +
        slice.map((r) => '<tr data-inspect="endpoint:' + esc(r.endpoint) + '">' +
          '<td>' + urlCell(r.endpoint, { code: true, threshold: 48 }) + '</td>' +
          '<td class="num">' + esc(fmtInt(r.requests)) + '</td>' +
          '<td class="num">' + esc(fmtInt(r.paid_endpoint_requests ?? r.paid_requests)) + '</td>' +
          '<td class="num">' + esc(fmtInt(r.charged_requests ?? 0)) + '</td>' +
          '<td class="num">' + esc(pct(r.paid_ratio)) + '</td>' +
          '<td class="num">' + esc(money(r.revenue_usd)) + '</td>' +
          '<td class="num">' + esc(money(r.revenue_per_call)) + '</td>' +
          '</tr>').join('') +
        '</tbody></table>';
    }, 'Endpoint economics');
  }

  // Data Quality gaps
  const zrTop = zr.top || [];
  const zrHeader = '<div class="ledger-body" style="padding-bottom:8px">' +
    '<p style="margin-bottom:8px">Unanswered queries: <strong class="num">' + esc(fmtInt(zr.count ?? 0)) + '</strong> · Zero-result rate: <strong class="num">' + esc(pct(zr.rate)) + '</strong></p>' +
    '<h3 class="micro-head" style="margin-bottom:0">Top queries without results — crawler backlog</h3></div>';
  if (zrTop.length === 0) {
    $('zero-result').innerHTML = zrHeader + '<p class="empty-state" style="padding-top:4px">None. Every logged search query returned results in this period.</p>';
    if ($('pager-zero-result')) $('pager-zero-result').innerHTML = '';
  } else {
    paginateTable('zero-result', zrTop, (slice) => {
      $('zero-result').innerHTML = zrHeader +
        '<table><thead><tr><th>Query</th><th class="num">Attempts</th></tr></thead><tbody>' +
        slice.map((r) => '<tr data-inspect="gap:' + esc(r.q) + '"><td>' + urlCell(r.q, { code: true, threshold: 52 }) + '</td><td class="num">' + esc(fmtInt(r.requests)) + '</td></tr>').join('') +
        '</tbody></table>';
    }, 'Crawler backlog queries');
  }

  const gaps = stats.zero_result_by_endpoint || [];
  if (gaps.length === 0) {
    $('zero-result-by-endpoint').innerHTML = '';
    if ($('pager-zero-result-ep')) $('pager-zero-result-ep').innerHTML = '';
  } else {
    const gapHeader = '<div class="ledger-body" style="padding-bottom:8px;border-top:1px solid var(--op-border-subtle)"><h3 class="micro-head" style="margin-bottom:0">Zero-result rate by endpoint</h3></div>';
    paginateTable('zero-result-ep', gaps, (slice) => {
      $('zero-result-by-endpoint').innerHTML = gapHeader +
        '<table><thead><tr><th>Endpoint</th><th class="num">Zero results</th><th class="num">Total usage</th><th class="num">Miss rate</th></tr></thead><tbody>' +
        slice.map((r) => {
          const miss = Number(r.total_requests) > 0 ? Number(r.zero_result_requests) / Number(r.total_requests) : null;
          return '<tr data-inspect="endpoint:' + esc(r.endpoint) + '"><td>' + urlCell(r.endpoint, { code: true, threshold: 52 }) + '</td><td class="num">' + esc(fmtInt(r.zero_result_requests)) + '</td><td class="num">' + esc(fmtInt(r.total_requests)) + '</td><td class="num">' + esc(pct(miss)) + '</td></tr>';
        }).join('') +
        '</tbody></table>';
    }, 'Zero-result rate by endpoint');
  }

  if (state.inspect) openInspector(state.inspect, false);
}

function leadSourceCell(value) {
  if (value == null || value === '' || value === 'null' || value === 'undefined') return '—';
  var text = String(value);
  try {
    var x = new URL(text);
    var path = x.pathname;
    while (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    if ((x.protocol === 'http:' || x.protocol === 'https:') && path !== '/null' && path.slice(-5) !== '/null') {
      return '<a href="' + esc(text.trim()) + '" rel="noreferrer">' + esc(text.trim()) + '</a>';
    }
  } catch (e) { /* relative signup paths stay text; they are not notice links */ }
  if (text === '/null' || text.slice(-5) === '/null') return '—';
  return esc(text);
}

function renderLeads(data) {
  lastLeads = data || { requests: [], by_status: {} };
  const rows = lastLeads.requests || [];
  const counts = lastLeads.by_status || {};
  $('lead-kpis').innerHTML = ['new', 'contacted', 'used', 'paid']
    .map((status) => '<div class="kpi"><div class="kpi-label">Status: ' + status + '</div><div class="kpi-val">' + esc(fmtInt(counts[status] || 0)) + '</div></div>')
    .join('');

  const target = $('leads');
  if (rows.length === 0) {
    target.innerHTML = '<p class="empty-state">No demo leads recorded in this range.</p>';
    if ($('pager-leads')) $('pager-leads').innerHTML = '';
    return;
  }
  paginateTable('leads', rows, (slice) => {
    target.innerHTML = '<table><thead><tr><th>Email</th><th>Source / channel</th><th>Source URL</th><th>Status</th><th class="num">Created</th><th>Converted</th></tr></thead><tbody>' +
      slice.map((r) => {
        const options = LEAD_STATUSES.map((s) => '<option value="' + s + '"' + (r.status === s ? ' selected' : '') + '>' + s + '</option>').join('');
        const rawUrl = r.source_url ? String(r.source_url) : '';
        const srcHtml = leadSourceCell(r.source_url);
        const srcCell = srcHtml === '—'
          ? '<span class="muted">—</span>'
          : '<span class="cell-url-wrap is-compact"><span class="cell-url-text" title="' + esc(rawUrl) + '">' + srcHtml + '</span>' +
            (rawUrl.length > 42 ? '<button type="button" class="cell-expand-btn" data-expand-cell aria-expanded="false" aria-label="Expand full value" title="Show full value">…</button>' : '') +
            '</span>';
        return '<tr data-inspect="lead:' + esc(r.id) + '">' +
          '<td>' + urlCell(r.email, { code: true, compact: true, threshold: 34 }) + '</td>' +
          '<td><span class="badge">' + esc(r.channel) + '</span></td>' +
          '<td>' + srcCell + '</td>' +
          '<td><select class="lead-status-select" data-lead-status="' + esc(r.id) + '" aria-label="Status for ' + esc(r.email) + '">' + options + '</select></td>' +
          '<td class="num">' + esc(r.created_at ? dateFormat.format(new Date(r.created_at)) : '—') + '</td>' +
          '<td>' + (r.converted || r.status === 'paid' ? '<span class="badge is-ok">yes</span>' : '<span class="muted">no</span>') + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table>';
  }, 'Demo pipeline');
}

function renderReadiness(data) {
  lastReadiness = data || null;
  const target = $('readiness');
  const slaTable = $('pipeline-sla-table');
  const digestBadge = $('digest-flag-badge');
  const syncMini = $('sync-readiness-mini');

  if (!data || !data.features) {
    if (target) target.innerHTML = '<p class="empty-state">Readiness unavailable — verify server build.</p>';
    if (slaTable) slaTable.innerHTML = '<p class="empty-state">Readiness telemetry: Not available.</p>';
    return;
  }
  const label = { disabled: ['Off', 'no'], 'enabled-dry': ['Dry-run', 'warn'], enabled: ['On', 'ok'] };
  const rows = [
    ['creem', 'Creem subscriptions', data.features.creem],
    ['digest', 'Weekly digest', data.features.digest],
    ['trial', 'Trial keys', data.features.trial],
  ];
  // migrations.applied and migrations.pending cover the fiat-critical REQUIRED
  // set, not every file on disk, so the label reports that set explicitly.
  const fiatApplied = (data.migrations && data.migrations.applied ? data.migrations.applied.length : 0);
  const fiatPending = (data.migrations && data.migrations.pending ? data.migrations.pending.length : 0);
  const fiatTotal = fiatApplied + fiatPending;
  if (target) {
    target.innerHTML =
      '<div class="readiness-grid">' + rows.map(([key, name, st]) => {
        const pair = label[st] || [esc(st), 'warn'];
        return '<div class="readiness-row" data-inspect="readiness:' + key + '" tabindex="0" role="button">' +
          '<span class="readiness-name">' + esc(name) + '</span>' +
          '<span class="readiness-state is-' + pair[1] + '">' + esc(pair[0]) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="ledger-foot">' +
      '<span>Jobs: ' + (data.scheduled_generation_events ? 'on' : 'off') + ' · Base URL: ' + (data.base_url && data.base_url.set ? (data.base_url.https ? 'https' : 'non-https') : 'missing') + '</span>' +
      '<span>Fiat migrations: ' + (data.migrations && data.migrations.all_applied ? esc(fiatApplied + '/' + fiatTotal) + ' applied' : 'pending: ' + esc(((data.migrations && data.migrations.pending) || []).join(', '))) + '</span>' +
      '</div>';
  }

  if (digestBadge) {
    const pair = label[data.features.digest] || [String(data.features.digest), 'warn'];
    digestBadge.className = 'badge is-' + (pair[1] === 'no' ? '' : pair[1]);
    digestBadge.textContent = 'Digest: ' + pair[0];
  }
  if (syncMini) {
    const migOk = data.migrations && data.migrations.all_applied;
    syncMini.textContent = 'Fiat migrations: ' + (migOk ? esc(fiatApplied + '/' + fiatTotal) + ' OK' : 'pending') + ' · Digest: ' + data.features.digest + ' · Creem: ' + data.features.creem;
  }
  if (slaTable) {
    const migOk = data.migrations && data.migrations.all_applied;
    slaTable.innerHTML =
      '<table><thead><tr><th>Source / check</th><th>State</th><th>Latest / notes</th></tr></thead><tbody>' +
      '<tr><td><code>Schema migrations (fiat ' + esc(fiatApplied + '/' + fiatTotal) + ')</code></td><td><span class="badge ' + (migOk ? 'is-ok' : 'is-warn') + '">' + (migOk ? 'Applied' : 'Pending') + '</span></td><td class="muted">' + (migOk ? 'All fiat-critical migrations active' : esc((data.migrations.pending || []).join(', '))) + '</td></tr>' +
      '<tr><td><code>Scheduled jobs master flag</code></td><td><span class="badge ' + (data.scheduled_generation_events ? 'is-ok' : '') + '">' + (data.scheduled_generation_events ? 'On' : 'Off') + '</span></td><td class="muted">Controls digest &amp; background events</td></tr>' +
      '<tr><td><code>TED feed freshness</code></td><td><span class="badge">Not available</span></td><td class="muted">Per-source ingestion lag lands in Slice 2</td></tr>' +
      '<tr><td><code>PLACSP feed freshness</code></td><td><span class="badge">Not available</span></td><td class="muted">Per-source ingestion &amp; dedupe counts land in Slice 2</td></tr>' +
      '</tbody></table>';
  }
}

// --- Anomaly Inspector Drawer --------------------------------------------------
function openInspector(token, push = true) {
  if (!token) { closeInspector(push); return; }
  const sep = token.indexOf(':');
  const kind = sep > 0 ? token.slice(0, sep) : 'info';
  const id = sep > 0 ? token.slice(sep + 1) : token;
  state.inspect = token;
  if (push) syncUrl(state.tab);

  const drawer = $('anomaly-inspector');
  const scrim = $('inspector-scrim');
  const kindEl = $('inspector-kind');
  const sevEl = $('inspector-severity');
  const titleEl = $('inspector-title');
  const bodyEl = $('inspector-body');
  const footEl = $('inspector-foot');

  let sev = 'INFO', sevClass = 'is-cobalt', title = id, diagnosis = '', diagClass = '', kv = [], correlated = [], actions = '';
  lastInspectedPayload = { kind, id };

  if (kind === 'failure') {
    const list = (lastStats && lastStats.payment_health && lastStats.payment_health.recent_failures) || [];
    const item = list[Number(id)] || null;
    lastInspectedPayload = item || { kind, id };
    kindEl.textContent = 'PAYMENT FAILURE';
    if (item) {
      sev = item.error === 'payment_required' ? 'WARN' : 'CRITICAL';
      sevClass = item.error === 'payment_required' ? 'is-warn' : 'is-err';
      title = (item.method ? item.method + ' ' : '') + (item.endpoint || '—');
      diagnosis = failureLabel(item.error) + ': ' + failureDiagnosis(item.error);
      diagClass = sevClass;
      kv = [
        ['Time', item.ts ? dateFormat.format(new Date(item.ts)) : '—'],
        ['Status', String(item.status ?? '—')],
        ['Reason', failureLabel(item.error) + ' (' + (item.error || '—') + ')'],
        ['Endpoint', item.endpoint || '—'],
      ];
      correlated = lastRecent.filter((r) => String(r.endpoint || '').includes(String(item.endpoint || ''))).slice(0, 5);
      actions = '<button type="button" class="btn-sm" data-filter-endpoint="' + esc(item.endpoint || '') + '">Filter ledger to endpoint</button>' +
        '<button type="button" class="btn-sm" data-copy-json="1">Copy JSON</button>';
    } else {
      diagnosis = 'Failure record no longer in the current 10-row summary window.';
    }
  } else if (kind === 'attempt') {
    const item = lastPaymentAttempts[Number(id)] || null;
    lastInspectedPayload = item || { kind, id };
    kindEl.textContent = item && item.kind === 'payment' ? 'SETTLED PAYMENT' : 'PAYMENT ATTEMPT';
    if (item) {
      const isPay = item.kind === 'payment';
      sev = isPay ? 'OK' : 'CRITICAL';
      sevClass = isPay ? 'is-ok' : 'is-err';
      title = (item.method && !String(item.endpoint).startsWith(item.method) ? item.method + ' ' : '') + (item.endpoint || '—');
      diagnosis = isPay
        ? 'Settled payment recorded on ' + (item.network || item.provider || 'payment rail') + ' for ' + money(item.amount_usd) + '.'
        : failureLabel(item.error) + ': ' + failureDiagnosis(item.error);
      diagClass = sevClass;
      kv = [
        ['Time', item.ts ? dateFormat.format(new Date(item.ts)) : '—'],
        ['Kind', item.kind],
        ['Status', String(item.status ?? '—')],
        ['Provider', String(item.provider || item.source || '—')],
        ['Amount', isPay ? money(item.amount_usd) : '—'],
        ['Payer / client', String(item.payer_address || item.client_key || '—')],
        ['Tx hash / error', String(item.tx_hash || item.error || '—')],
        ['Network', String(item.network || '—')],
      ];
      const matchKey = item.client_key || (item.payer_address ? 'x402_' + item.payer_address : '');
      correlated = matchKey ? lastRecent.filter((r) => r.client_key === matchKey).slice(0, 5) : [];
      actions = '<button type="button" class="btn-sm" data-filter-endpoint="' + esc(item.endpoint || '') + '">Filter activity to route</button>' +
        '<button type="button" class="btn-sm" data-copy-json="1">Copy JSON</button>';
    }
  } else if (kind === 'recent') {
    const item = lastRecent[Number(id)] || null;
    lastInspectedPayload = item || { kind, id };
    kindEl.textContent = 'REQUEST LOG';
    if (item) {
      const st = Number(item.status || 0);
      sev = st >= 500 ? 'CRITICAL' : st >= 400 ? 'WARN' : 'OK';
      sevClass = st >= 500 ? 'is-err' : st >= 400 ? 'is-warn' : 'is-ok';
      title = item.endpoint || '—';
      diagnosis = item.error
        ? 'Request completed with HTTP ' + st + ' (' + failureLabel(item.error) + '). ' + failureDiagnosis(item.error)
        : 'HTTP ' + st + ' served via ' + (item.source || 'rest') + ' in ' + (item.latency_ms ?? '—') + 'ms.';
      diagClass = sevClass;
      kv = [
        ['Timestamp', item.ts ? dateFormat.format(new Date(item.ts)) : '—'],
        ['Client key', item.client_key || '—'],
        ['Endpoint', item.endpoint || '—'],
        ['Source', item.source || 'rest'],
        ['Route price', chargeLabel(item)],
        ['Charged via', item.refunded ? 'refunded' : item.payment_provider || (isPriced(item) ? 'not charged' : '—')],
        ['Latency', item.latency_ms != null ? item.latency_ms + ' ms' : '—'],
        ['User agent', item.user_agent || '—'],
        ['Query (q)', item.q || '—'],
        ['CPV / buyer / co', [item.cpv, item.buyer, item.company].filter(Boolean).join(' · ') || '—'],
      ];
      correlated = lastRecent.filter((r) => r.client_key && r.client_key === item.client_key).slice(0, 5);
      actions = '<button type="button" class="btn-sm" data-filter-endpoint="' + esc(item.endpoint || '') + '">Filter by endpoint</button>' +
        '<button type="button" class="btn-sm" data-copy-json="1">Copy JSON</button>';
    }
  } else if (kind === 'lead') {
    const item = (lastLeads.requests || []).find((l) => String(l.id) === String(id)) || null;
    kindEl.textContent = 'DEMO LEAD';
    if (item) {
      sev = String(item.status || 'new').toUpperCase();
      sevClass = item.status === 'paid' ? 'is-ok' : item.status === 'lost' ? 'is-err' : 'is-cobalt';
      title = item.email || 'Lead #' + id;
      diagnosis = 'Captured via channel "' + (item.channel || 'direct') + '". Status transitions persist immediately through PATCH /v1/demo/requests/' + item.id + '.';
      diagClass = 'is-ok';
      kv = [
        ['Lead ID', String(item.id)],
        ['Email', item.email || '—'],
        ['Channel', item.channel || '—'],
        ['Source URL', item.source_url || '—'],
        ['Created', item.created_at ? dateFormat.format(new Date(item.created_at)) : '—'],
      ];
      const opts = LEAD_STATUSES.map((s) => '<option value="' + s + '"' + (item.status === s ? ' selected' : '') + '>' + s + '</option>').join('');
      actions = '<label class="mono" style="font-size:0.72rem;display:inline-flex;align-items:center;gap:6px">Status <select class="lead-status-select" data-lead-status="' + esc(item.id) + '">' + opts + '</select></label>';
    }
  } else if (kind === 'gap') {
    kindEl.textContent = 'DATA GAP QUERY';
    sev = 'WARN';
    sevClass = 'is-warn';
    title = id;
    diagnosis = 'Clients searched for "' + id + '" and received zero results. Candidate for CPV/keyword normalization or TED/PLACSP coverage expansion.';
    diagClass = 'is-warn';
    kv = [['Query string', id]];
    actions = '<a class="btn-sm" href="/radar" target="_blank" rel="noreferrer">Inspect on /radar ↗</a>';
  } else if (kind === 'endpoint') {
    const ep = ((lastStats && lastStats.endpoint_economics) || []).find((e) => e.endpoint === id) ||
      ((lastStats && lastStats.requests_by_endpoint) || []).find((e) => e.endpoint === id);
    kindEl.textContent = 'ENDPOINT';
    title = id;
    diagnosis = ep
      ? 'Recorded ' + fmtInt(ep.requests) + ' total calls · ' + fmtInt(ep.paid_endpoint_requests ?? ep.paid_requests) + ' to a paid endpoint · ' + fmtInt(ep.charged_requests ?? 0) + ' charged.'
      : 'Endpoint summary for ' + id + '.';
    kv = ep ? [
      ['Endpoint', ep.endpoint],
      ['Total calls', fmtInt(ep.requests)],
      ['Paid endpoint calls', fmtInt(ep.paid_endpoint_requests ?? ep.paid_requests)],
      ['Charged', fmtInt(ep.charged_requests ?? 0)],
      ['Revenue', ep.revenue_usd !== undefined ? money(ep.revenue_usd) : 'Not available'],
      ['Per call', ep.revenue_per_call !== undefined ? money(ep.revenue_per_call) : 'Not available'],
    ] : [['Endpoint', id]];
    correlated = lastRecent.filter((r) => r.endpoint === id).slice(0, 5);
    actions = '<button type="button" class="btn-sm" data-filter-endpoint="' + esc(id) + '">Filter recent activity</button>';
  } else if (kind === 'readiness') {
    kindEl.textContent = 'FIAT READINESS SWITCH';
    const st = lastReadiness && lastReadiness.features ? lastReadiness.features[id] : 'unknown';
    sev = st === 'enabled' ? 'ON' : st === 'enabled-dry' ? 'DRY-RUN' : 'OFF';
    sevClass = st === 'enabled' ? 'is-ok' : st === 'enabled-dry' ? 'is-warn' : '';
    title = id;
    diagnosis = st === 'enabled-dry'
      ? 'Flag is enabled but a required companion environment variable (API key, webhook secret, sender/recipients, or BASE_URL) is missing. Switches are read-only here — update env vars and redeploy.'
      : st === 'enabled'
        ? 'Flag is enabled and all required companion configuration is present.'
        : 'Flag is currently disabled by environment configuration.';
    diagClass = sevClass;
    kv = [
      ['Switch', id],
      ['State', String(st)],
      ['Scheduled jobs', lastReadiness && lastReadiness.scheduled_generation_events ? 'on' : 'off'],
      ['HTTPS Base URL', lastReadiness && lastReadiness.base_url && lastReadiness.base_url.https ? 'yes' : 'no'],
    ];
  }

  sevEl.className = 'badge ' + sevClass;
  sevEl.textContent = sev;
  titleEl.textContent = title;

  const kvHtml = kv.length
    ? '<div><h3 class="micro-head">Provenance &amp; attributes</h3><div class="kv-grid">' +
      kv.map(([k, v]) => '<div class="kv-row"><span class="kv-key">' + esc(k) + '</span><span class="kv-val">' + esc(v) + '</span></div>').join('') +
      '</div></div>'
    : '';
  const corrHtml = correlated.length
    ? '<div><h3 class="micro-head">Correlated recent events (' + correlated.length + ')</h3><div class="kv-grid">' +
      correlated.map((r) => '<div class="kv-row"><span class="kv-key">' + esc(r.status) + ' · ' + esc(r.source) + '</span><span class="kv-val">' + esc(r.endpoint) + ' (' + esc(r.latency_ms ?? '—') + 'ms)</span></div>').join('') +
      '</div></div>'
    : '';
  bodyEl.innerHTML =
    (diagnosis ? '<div class="inspector-diagnosis ' + diagClass + '">' + esc(diagnosis) + '</div>' : '') +
    kvHtml + corrHtml;
  footEl.innerHTML = actions || '<span class="muted mono" style="font-size:0.72rem">Read-only inspection record</span>';

  scrim.hidden = false;
  drawer.hidden = false;
  $('inspector-close').focus();
}

function closeInspector(push = true) {
  const drawer = $('anomaly-inspector');
  const scrim = $('inspector-scrim');
  if (drawer) drawer.hidden = true;
  if (scrim) scrim.hidden = true;
  if (state.inspect) {
    state.inspect = '';
    if (push) syncUrl(state.tab);
  }
}

// --- ⌘K Command Palette --------------------------------------------------------
function buildCmdkItems(query) {
  const q = String(query || '').trim().toLowerCase();
  const items = [];
  CANONICAL_TABS.forEach((tab) => {
    items.push({ group: 'Navigate', label: TAB_LABEL[tab], meta: '?view=' + tab, action: 'tab:' + tab });
  });
  [
    ['24h range', '1'],
    ['7d range', '7'],
    ['30d range', '30'],
    ['90d range', '90'],
  ].forEach(([lbl, days]) => items.push({ group: 'Time range', label: lbl, meta: 'Preset', action: 'preset:' + days }));

  items.push({ group: 'Actions', label: 'Refresh telemetry now', meta: 'R', action: 'action:refresh' });
  items.push({ group: 'Actions', label: 'Clear all filters', meta: 'Reset', action: 'action:clear' });
  items.push({ group: 'Actions', label: 'Lock operator session', meta: 'Sign out', action: 'action:lock' });

  ((lastStats && lastStats.requests_by_endpoint) || []).slice(0, 12).forEach((ep) => {
    items.push({ group: 'Inspect endpoints', label: ep.endpoint, meta: fmtInt(ep.requests) + ' calls', action: 'inspect:endpoint:' + ep.endpoint });
  });
  ((lastStats && lastStats.zero_result_queries && lastStats.zero_result_queries.top) || []).slice(0, 8).forEach((g) => {
    items.push({ group: 'Inspect data gaps', label: g.q, meta: fmtInt(g.requests) + ' misses', action: 'inspect:gap:' + g.q });
  });
  (lastLeads.requests || []).slice(0, 10).forEach((l) => {
    items.push({ group: 'Inspect leads', label: l.email, meta: l.status, action: 'inspect:lead:' + l.id });
  });

  if (!q) return items.slice(0, 18);
  return items.filter((it) => (it.label + ' ' + it.meta + ' ' + it.group).toLowerCase().includes(q)).slice(0, 18);
}

function renderCmdkList() {
  const items = buildCmdkItems($('cmdk-input').value);
  state.cmdkIndex = Math.min(state.cmdkIndex, Math.max(0, items.length - 1));
  if (items.length === 0) {
    $('cmdk-list').innerHTML = '<p class="empty-state">No matching domains, routes, or records.</p>';
    return;
  }
  let lastGroup = '';
  $('cmdk-list').innerHTML = items.map((it, idx) => {
    const grp = it.group !== lastGroup ? '<div class="cmdk-group">' + esc(it.group) + '</div>' : '';
    lastGroup = it.group;
    return grp + '<button type="button" class="cmdk-item' + (idx === state.cmdkIndex ? ' is-active' : '') + '" data-cmd-action="' + esc(it.action) + '" role="option" aria-selected="' + (idx === state.cmdkIndex ? 'true' : 'false') + '"><span>' + esc(it.label) + '</span><span class="cmdk-item-meta">' + esc(it.meta) + '</span></button>';
  }).join('');
}

function openCmdk() {
  if ($('dash').hidden) return;
  $('cmdk-modal').hidden = false;
  $('cmdk-input').value = '';
  state.cmdkIndex = 0;
  renderCmdkList();
  $('cmdk-input').focus();
}

function closeCmdk() {
  $('cmdk-modal').hidden = true;
}

function runCmdkAction(action) {
  closeCmdk();
  if (!action) return;
  if (action.startsWith('tab:')) {
    selectTab(action.slice(4));
  } else if (action.startsWith('preset:')) {
    setRangePreset(Number(action.slice(7)));
  } else if (action.startsWith('inspect:')) {
    openInspector(action.slice(8));
  } else if (action === 'action:refresh') {
    load();
  } else if (action === 'action:clear') {
    state.rangeImplicit = false;
    $('from').value = '';
    $('to').value = '';
    setRangeChip(null);
    state.selected_day = '';
    state.recent_endpoint = '';
    state.recent_source = '';
    state.recent_paid = '';
    state.recent_status = '';
    $('recent-endpoint').value = '';
    $('recent-source').value = '';
    $('recent-paid').value = '';
    $('recent-status').value = '';
    resetPagerPages();
    syncUrl(state.tab);
    load();
  } else if (action === 'action:lock') {
    lockSession();
  }
}

// --- Freshness SLA & Stale State -----------------------------------------------
function updateFreshnessUI() {
  const pill = $('freshness-pill');
  const pip = $('freshness-pip');
  const label = $('freshness-label');
  const stale = $('stale-banner');
  if (!pill || !pip || !label) return;

  if (state.lastError) {
    pill.className = 'freshness-pill is-err';
    pip.className = 'status-pip is-err';
    label.textContent = 'Sync error · Retry';
    if (stale && state.lastSuccessAt) {
      stale.hidden = false;
      $('stale-banner-msg').textContent = 'Refresh failed (' + state.lastError + '). Showing snapshot from ' + timeOnlyFormat.format(state.lastSuccessAt) + '.';
    }
    return;
  }

  if (!state.lastSuccessAt) {
    pill.className = 'freshness-pill';
    pip.className = 'status-pip';
    label.textContent = 'Syncing…';
    return;
  }

  const ageSec = Math.max(0, Math.floor((Date.now() - state.lastSuccessAt.getTime()) / 1000));
  const autoOn = $('auto-refresh') && $('auto-refresh').checked && !(typeof document.hidden === 'boolean' && document.hidden);
  const ageTxt = ageSec < 5 ? 'just now' : ageSec < 60 ? ageSec + 's ago' : Math.floor(ageSec / 60) + 'm ago';
  if (ageSec > 90) {
    pill.className = 'freshness-pill is-warn';
    pip.className = 'status-pip is-warn';
    label.textContent = 'Stale · ' + ageTxt;
    if (stale) {
      stale.hidden = false;
      $('stale-banner-msg').textContent = 'Snapshot is ' + ageTxt + ' old (auto-refresh ' + (autoOn ? 'active' : 'paused') + ').';
    }
  } else {
    pill.className = 'freshness-pill is-ok';
    pip.className = 'status-pip is-ok' + (autoOn ? ' is-live' : '');
    label.textContent = 'Fresh · ' + ageTxt;
    if (stale) stale.hidden = true;
  }
}

function setLastUpdated(err) {
  state.lastError = err || '';
  const t = dateFormat.format(new Date());
  $('last-updated').textContent = err ? 'Error: ' + err : 'Updated ' + t;
  updateFreshnessUI();
}

// --- Data Loader ---------------------------------------------------------------
async function load() {
  const key = LS.getItem(KEY);
  if (!key) { showLogin(''); return; }
  if (state.abort) { try { state.abort.abort(); } catch (e) { /* ignore */ } }
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const seq = ++state.loadSeq;
  state.abort = controller;
  state.loading = true;
  const signal = controller ? controller.signal : undefined;
  const headerBar = $('header-bar');
  if (headerBar) headerBar.classList.add('is-syncing');
  try {
    $('last-updated').textContent = 'Loading…';
    const from = $('from').value, to = $('to').value;
    const range = from || to ? '?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) : '';
    const includeInternal = Boolean($('show-internal-traffic') && $('show-internal-traffic').checked);
    state.show_internal = includeInternal;
    const internalQs = includeInternal ? (range ? '&include_internal=1' : '?include_internal=1') : '';
    renderFilters();
    $('load-state').textContent = 'Loading selected period…';
    const [s, r, d, p, q] = await Promise.all([
      fetch('/v1/stats' + range + internalQs, { headers: { 'x-operator-key': key }, signal }),
      fetch('/v1/stats/recent?limit=200' + (range ? '&' + range.slice(1) : '') + (includeInternal ? '&include_internal=1' : ''), { headers: { 'x-operator-key': key }, signal }),
      fetch('/v1/stats/demo?limit=200' + (range ? '&' + range.slice(1) : ''), { headers: { 'x-operator-key': key }, signal }),
      fetch('/v1/stats/payments?limit=200' + (range ? '&' + range.slice(1) : ''), { headers: { 'x-operator-key': key }, signal }),
      fetch('/v1/stats/readiness', { headers: { 'x-operator-key': key }, signal }),
    ]);
    if (seq !== state.loadSeq) return;
    if (s.status === 401 || r.status === 401 || d.status === 401 || p.status === 401 || q.status === 401) {
      invalidKey();
      return;
    }
    if (!s.ok) throw new Error('GET /v1/stats → ' + s.status);
    if (!r.ok) throw new Error('GET /v1/stats/recent → ' + r.status);
    if (!p.ok) throw new Error('GET /v1/stats/payments → ' + p.status);
    if (!q.ok) throw new Error('GET /v1/stats/readiness → ' + q.status);
    const stats = await s.json();
    const recent = await r.json();
    const demo = d.ok ? await d.json() : { data: { requests: [], by_status: {} } };
    const payments = await p.json();
    const readiness = await q.json();
    if (seq !== state.loadSeq) return;

    lastPaymentAttempts = payments.data && payments.data.attempts !== undefined ? payments.data.attempts : [];
    renderLeads(demo.data);
    renderReadiness(readiness.data);
    render(stats.data, recent.data);

    try { selectTab(state.tab || 'overview', false); } catch (e) { /* keep unlocked */ }
    $('login').hidden = true;
    $('dash').hidden = false;
    setKeyState(true);
    state.lastSuccessAt = new Date();
    setLastUpdated('');
    $('load-state').textContent = 'Data loaded';
    updateTimer();
  } catch (err) {
    // A superseded/aborted load must never touch the UI or mask the newer one.
    if (seq !== state.loadSeq) return;
    if (err && (err.name === 'AbortError' || err.code === 20)) return;
    if (LS.getItem(KEY)) {
      $('login').hidden = true;
      $('dash').hidden = false;
      setKeyState(true);
    }
    const msg = err && err.message ? err.message : String(err);
    setLastUpdated(msg);
    $('load-state').innerHTML = 'Data unavailable. <button type="button" id="inline-retry" class="btn-sm" style="height:22px;padding:0 6px">Retry</button> Last successful data may be stale.';
    const retry = $('inline-retry');
    if (retry) retry.addEventListener('click', load);
  } finally {
    if (seq === state.loadSeq) {
      state.loading = false;
      state.abort = null;
      if (headerBar) headerBar.classList.remove('is-syncing');
    }
  }
}

// --- Inline Lead Status PATCH --------------------------------------------------
async function patchLeadStatus(id, status, selectEl) {
  const key = LS.getItem(KEY);
  if (!key) return;
  const statusHint = $('lead-patch-status');
  const prevRow = (lastLeads.requests || []).find((r) => String(r.id) === String(id));
  const prevStatus = prevRow ? prevRow.status : '';
  if (selectEl) selectEl.disabled = true;
  if (statusHint) statusHint.textContent = 'Saving lead #' + id + '…';
  try {
    const res = await fetch('/v1/demo/requests/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-operator-key': key },
      body: JSON.stringify({ status }),
    });
    if (res.status === 401) { invalidKey(); return; }
    if (!res.ok) throw new Error('PATCH failed (' + res.status + ')');
    const json = await res.json();
    const updated = json.data;
    if (prevRow && updated) {
      if (lastLeads.by_status) {
        if (prevStatus in lastLeads.by_status) lastLeads.by_status[prevStatus] = Math.max(0, Number(lastLeads.by_status[prevStatus] || 0) - 1);
        if (updated.status in lastLeads.by_status) lastLeads.by_status[updated.status] = Number(lastLeads.by_status[updated.status] || 0) + 1;
      }
      prevRow.status = updated.status;
      prevRow.converted = updated.status === 'paid';
      renderLeads(lastLeads);
    }
    if (statusHint) statusHint.textContent = 'Updated #' + id + ' → ' + status;
  } catch (err) {
    if (selectEl && prevStatus) selectEl.value = prevStatus;
    if (statusHint) statusHint.textContent = 'Error: ' + (err && err.message ? err.message : String(err));
  } finally {
    if (selectEl) selectEl.disabled = false;
  }
}

// --- Guarded Weekly Customer Radar Digest Trigger ------------------------------
async function triggerRadarDigest() {
  const key = LS.getItem(KEY);
  if (!key) return;
  const btn = $('digest-confirm-submit');
  const out = $('digest-run-result');
  if (btn) btn.disabled = true;
  if (out) out.textContent = 'Running POST /v1/radar/digest…';
  try {
    const res = await fetch('/v1/radar/digest', {
      method: 'POST',
      headers: { 'x-operator-key': key },
    });
    if (res.status === 401) { invalidKey(); return; }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (json && json.error && (json.error.hint || json.error.message)) || ('HTTP ' + res.status);
      throw new Error(msg);
    }
    const d = json.data || {};
    if (out) {
      out.textContent = 'Week ' + (d.week_start || 'current') + ': ' + fmtInt(d.sent ?? 0) + ' sent · ' + fmtInt(d.already_sent ?? 0) + ' already sent · ' + fmtInt(d.failed ?? 0) + ' failed (' + fmtInt(d.recipients ?? 0) + ' subscribers).';
    }
  } catch (err) {
    if (out) out.textContent = 'Digest blocked or failed: ' + (err && err.message ? err.message : String(err));
  } finally {
    if (btn) btn.disabled = false;
    $('digest-confirm-modal').hidden = true;
  }
}

// --- Tabs, Session & Polling ---------------------------------------------------
function selectTab(tab, push = true) {
  const normalized = normalizeView(tab);
  state.tab = normalized;
  document.querySelectorAll('[data-tab]').forEach((section) => {
    section.hidden = section.dataset.tab !== normalized;
  });
  document.querySelectorAll('[data-tab-button]').forEach((button) => {
    const active = button.dataset.tabButton === normalized;
    button.setAttribute('aria-selected', String(active));
    button.setAttribute('aria-current', active ? 'page' : 'false');
    button.setAttribute('tabindex', active ? '0' : '-1');
  });
  const titleEl = $('domain-title');
  if (titleEl) titleEl.textContent = TAB_LABEL[normalized] || 'Overview';
  if (push) syncUrl(normalized);
}

function setKeyState(active) {
  const status = $('key-status');
  const pip = $('key-pip');
  const lockBtn = $('lock-session');
  if (status) status.textContent = active ? 'active' : 'locked';
  if (pip) pip.className = 'status-pip' + (active ? ' is-ok' : '');
  if (lockBtn) lockBtn.hidden = !active;
  document.querySelectorAll('[data-tab-button]').forEach((b) => { b.disabled = !active; });
}

function showLogin(msg) {
  if (msg) LS.removeItem(KEY);
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  if (state.staleTimer) { clearInterval(state.staleTimer); state.staleTimer = null; }
  closeInspector(false);
  closeCmdk();
  $('login').hidden = false;
  $('dash').hidden = true;
  $('login-msg').textContent = msg;
  setKeyState(false);
  $('key').focus();
}

function invalidKey() {
  showLogin('Invalid or missing operator key');
}

function lockSession() {
  LS.removeItem(KEY);
  showLogin('');
}

function tabHidden() {
  return typeof document.hidden === 'boolean' && document.hidden;
}

function updateTimer() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  if ($('auto-refresh').checked && LS.getItem(KEY) && $('dash') && !$('dash').hidden && !tabHidden()) {
    state.timer = setInterval(() => { if (!state.loading) load(); }, 15000);
  }
  updateFreshnessUI();
}

function setRangePreset(days) {
  const r = presetRange(days);
  state.rangeImplicit = false;
  $('from').value = r.from;
  $('to').value = r.to;
  setRangeChip(days);
  resetPagerPages();
  syncUrl(state.tab);
  load();
}

// --- Event Listeners -----------------------------------------------------------
$('login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('key').value.trim();
  if (!v) return;
  LS.setItem(KEY, v);
  $('key').value = '';
  load();
});

$('lock-session').addEventListener('click', lockSession);
$('refresh').addEventListener('click', () => { $('sync-popover').hidden = true; load(); });
$('retry').addEventListener('click', () => { $('sync-popover').hidden = true; load(); });
$('stale-retry').addEventListener('click', load);
$('auto-refresh').addEventListener('change', updateTimer);
if ($('show-internal-traffic')) {
  $('show-internal-traffic').addEventListener('change', () => {
    state.show_internal = Boolean($('show-internal-traffic').checked);
    resetPagerPages();
    syncUrl(state.tab);
    load();
  });
}
document.addEventListener('visibilitychange', () => {
  if (tabHidden()) {
    updateTimer();
    return;
  }
  if ($('auto-refresh').checked && LS.getItem(KEY) && $('dash') && !$('dash').hidden) load();
  updateTimer();
});

$('rail-toggle').addEventListener('click', () => {
  const collapsed = document.body.classList.toggle('rail-collapsed');
  $('rail-toggle').setAttribute('aria-expanded', String(!collapsed));
});

$('custom-range-btn').addEventListener('click', () => {
  const open = $('date-popover').hidden;
  $('date-popover').hidden = !open;
  $('sync-popover').hidden = true;
  $('custom-range-btn').setAttribute('aria-expanded', String(open));
});
$('close-date-popover').addEventListener('click', () => {
  $('date-popover').hidden = true;
  $('custom-range-btn').setAttribute('aria-expanded', 'false');
});

$('freshness-pill').addEventListener('click', () => {
  updateFreshnessUI();
  const open = $('sync-popover').hidden;
  $('sync-popover').hidden = !open;
  $('date-popover').hidden = true;
  $('freshness-pill').setAttribute('aria-expanded', String(open));
});

$('open-details').addEventListener('click', () => {
  const open = $('leads').hidden;
  $('leads').hidden = !open;
  if ($('pager-leads')) $('pager-leads').hidden = !open;
  $('open-details').setAttribute('aria-expanded', String(open));
  $('open-details').textContent = open ? 'Hide emails' : 'Reveal emails';
});

function clearDateFilters() {
  state.rangeImplicit = false;
  $('from').value = '';
  $('to').value = '';
  setRangeChip(null);
  resetPagerPages();
  syncUrl(state.tab);
  load();
}
$('clear-filters').addEventListener('click', clearDateFilters);
$('clear-gaps-filters').addEventListener('click', clearDateFilters);

document.querySelectorAll('.range-group .chip').forEach((chip) => {
  chip.addEventListener('click', () => setRangePreset(Number(chip.dataset.preset)));
});
['from', 'to'].forEach((id) => $(id).addEventListener('change', () => {
  state.rangeImplicit = false;
  setRangeChip(null);
  resetPagerPages();
  syncUrl(state.tab);
  load();
}));

$('chart-mode-paid').addEventListener('click', () => {
  state.chart_mode = 'paid';
  $('chart-mode-paid').setAttribute('aria-pressed', 'true');
  $('chart-mode-source').setAttribute('aria-pressed', 'false');
  if (lastStats) $('traffic-by-day').innerHTML = renderTrafficChart(lastStats.daily_traffic || []);
});
$('chart-mode-source').addEventListener('click', () => {
  state.chart_mode = 'source';
  $('chart-mode-paid').setAttribute('aria-pressed', 'false');
  $('chart-mode-source').setAttribute('aria-pressed', 'true');
  if (lastStats) $('traffic-by-day').innerHTML = renderTrafficChart(lastStats.daily_traffic || []);
});

['recent-endpoint', 'recent-source', 'recent-paid', 'recent-status'].forEach((id) => {
  $(id).addEventListener('input', () => {
    state[id.replace('recent-', 'recent_')] = $(id).value;
    setPagerState('recent', { page: 1 });
    syncUrl(state.tab);
    if (lastStats) render(lastStats, lastRecent);
  });
});
$('clear-recent-filters').addEventListener('click', () => {
  ['recent-endpoint', 'recent-source', 'recent-paid', 'recent-status'].forEach((id) => {
    $(id).value = '';
    state[id.replace('recent-', 'recent_')] = '';
  });
  setPagerState('recent', { page: 1 });
  syncUrl(state.tab);
  if (lastStats) render(lastStats, lastRecent);
});

document.querySelectorAll('[data-tab-button]').forEach((button) => {
  button.addEventListener('click', () => selectTab(button.dataset.tabButton));
  button.addEventListener('keydown', (event) => {
    const list = button.closest('[role="tablist"]');
    const buttons = [...list.querySelectorAll('[data-tab-button]')];
    const i = buttons.indexOf(button);
    const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? buttons[(i + 1) % buttons.length]
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? buttons[(i - 1 + buttons.length) % buttons.length]
      : event.key === 'Home' ? buttons[0]
      : event.key === 'End' ? buttons.at(-1)
      : null;
    if (next) {
      event.preventDefault();
      next.focus();
      selectTab(next.dataset.tabButton);
    }
  });
});

// Delegated clicks: filter chips, jump links, inspector rows, inspector actions
document.addEventListener('click', (event) => {
  const clearChip = event.target.closest('[data-clear-chip]');
  if (clearChip) {
    const k = clearChip.getAttribute('data-clear-chip');
    if (k === 'from') { state.rangeImplicit = false; $('from').value = ''; setRangeChip(null); }
    else if (k === 'to') { state.rangeImplicit = false; $('to').value = ''; setRangeChip(null); }
    else if (k === 'day') state.selected_day = '';
    else if (k === 'internal') {
      state.show_internal = false;
      if ($('show-internal-traffic')) $('show-internal-traffic').checked = false;
    }
    else if (k && k.startsWith('recent_')) {
      state[k] = '';
      const input = $(k.replace('recent_', 'recent-'));
      if (input) input.value = '';
    }
    resetPagerPages();
    syncUrl(state.tab);
    load();
    return;
  }

  const expandBtn = event.target.closest('[data-expand-cell]');
  if (expandBtn) {
    event.preventDefault();
    event.stopPropagation();
    const wrap = expandBtn.closest('.cell-url-wrap');
    if (wrap) {
      const expanded = wrap.classList.toggle('is-expanded');
      expandBtn.setAttribute('aria-expanded', String(expanded));
      expandBtn.setAttribute('aria-label', expanded ? 'Collapse full value' : 'Expand full value');
      expandBtn.title = expanded ? 'Collapse' : 'Show full value';
      expandBtn.textContent = expanded ? '−' : '…';
    }
    return;
  }

  const jump = event.target.closest('[data-jump-view]');
  if (jump) {
    event.preventDefault();
    selectTab(jump.getAttribute('data-jump-view'));
    return;
  }

  const filterEp = event.target.closest('[data-filter-endpoint]');
  if (filterEp) {
    const ep = filterEp.getAttribute('data-filter-endpoint') || '';
    state.recent_endpoint = ep;
    $('recent-endpoint').value = ep;
    setPagerState('recent', { page: 1 });
    closeInspector();
    selectTab('overview');
    if (lastStats) render(lastStats, lastRecent);
    return;
  }

  const copyBtn = event.target.closest('[data-copy-json]');
  if (copyBtn) {
    const raw = JSON.stringify(lastInspectedPayload || {}, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(raw).then(() => { copyBtn.textContent = 'Copied JSON'; }).catch(() => { copyBtn.textContent = 'Copy unavailable'; });
    } else {
      copyBtn.textContent = 'Copy unavailable';
    }
    return;
  }

  const cmdItem = event.target.closest('[data-cmd-action]');
  if (cmdItem) {
    runCmdkAction(cmdItem.getAttribute('data-cmd-action'));
    return;
  }

  // Do not trigger row inspection when interacting with inline controls inside a row
  if (event.target.closest('select, a, input, [data-expand-cell]')) return;

  const inspectEl = event.target.closest('[data-inspect]');
  if (inspectEl) {
    const tok = inspectEl.getAttribute('data-inspect');
    if (tok) openInspector(tok);
  }
});

// Inline lead status PATCH handler (both table and inspector)
document.addEventListener('change', (event) => {
  const sel = event.target.closest('select[data-lead-status]');
  if (!sel) return;
  const id = sel.getAttribute('data-lead-status');
  if (id) patchLeadStatus(id, sel.value, sel);
});

// Inspector close controls
$('inspector-close').addEventListener('click', () => closeInspector());
$('inspector-scrim').addEventListener('click', () => closeInspector());

// Command palette listeners
$('cmdk-trigger').addEventListener('click', openCmdk);
$('cmdk-modal').addEventListener('click', (e) => { if (e.target === $('cmdk-modal')) closeCmdk(); });
$('cmdk-input').addEventListener('input', () => { state.cmdkIndex = 0; renderCmdkList(); });
$('cmdk-input').addEventListener('keydown', (e) => {
  const items = [...$('cmdk-list').querySelectorAll('.cmdk-item')];
  if (e.key === 'ArrowDown' && items.length) {
    e.preventDefault();
    state.cmdkIndex = (state.cmdkIndex + 1) % items.length;
    renderCmdkList();
  } else if (e.key === 'ArrowUp' && items.length) {
    e.preventDefault();
    state.cmdkIndex = (state.cmdkIndex - 1 + items.length) % items.length;
    renderCmdkList();
  } else if (e.key === 'Enter' && items.length) {
    e.preventDefault();
    const active = items[state.cmdkIndex] || items[0];
    if (active) runCmdkAction(active.getAttribute('data-cmd-action'));
  }
});

// Guarded radar digest modal listeners
$('trigger-radar-digest').addEventListener('click', () => { $('digest-confirm-modal').hidden = false; $('digest-confirm-submit').focus(); });
$('digest-confirm-cancel').addEventListener('click', () => { $('digest-confirm-modal').hidden = true; });
$('digest-confirm-modal').addEventListener('click', (e) => { if (e.target === $('digest-confirm-modal')) $('digest-confirm-modal').hidden = true; });
$('digest-confirm-submit').addEventListener('click', triggerRadarDigest);

// Global keyboard shortcuts (⌘K, Esc, R, G+O/A/U/R/D)
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if ($('cmdk-modal').hidden) openCmdk(); else closeCmdk();
    return;
  }
  if (e.key === 'Escape') {
    if (!$('cmdk-modal').hidden) { closeCmdk(); return; }
    if (!$('digest-confirm-modal').hidden) { $('digest-confirm-modal').hidden = true; return; }
    if (!$('anomaly-inspector').hidden) { closeInspector(); return; }
    $('date-popover').hidden = true;
    $('sync-popover').hidden = true;
    return;
  }
  if ($('dash').hidden) return;
  const tag = (e.target && e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

  const k = e.key.toLowerCase();
  if (k === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (Date.now() - state.gPrefixAt < 700) { selectTab('revenue'); state.gPrefixAt = 0; return; }
    e.preventDefault();
    load();
    return;
  }
  if (k === 'g') { state.gPrefixAt = Date.now(); return; }
  if (Date.now() - state.gPrefixAt < 700) {
    const map = { o: 'overview', a: 'acquisition', u: 'usage', r: 'revenue', d: 'data-quality' };
    if (map[k]) { e.preventDefault(); selectTab(map[k]); state.gPrefixAt = 0; }
  }
});

// Interactive traffic chart delegation
const trafficChart = $('traffic-by-day');
const trafficTooltip = () => document.getElementById('traffic-tooltip');
const trafficSvg = () => document.getElementById('traffic-chart-svg');
const showTooltip = (target) => {
  const tip = trafficTooltip();
  if (!tip || !trafficSvg()) return;
  const day = target.getAttribute('data-day');
  const requests = target.getAttribute('data-requests');
  const paid = target.getAttribute('data-paid');
  const rest = target.getAttribute('data-rest');
  const mcp = target.getAttribute('data-mcp');
  const svgRect = trafficSvg().getBoundingClientRect();
  const dotRect = target.getBoundingClientRect();
  tip.innerHTML = '<strong>' + esc(day) + '</strong>' +
    '<span>' + Number(requests).toLocaleString() + ' total · ' + Number(paid).toLocaleString() + ' paid</span>' +
    '<span>' + Number(rest).toLocaleString() + ' REST · ' + Number(mcp).toLocaleString() + ' MCP</span>';
  tip.hidden = false;
  tip.style.left = (dotRect.left - svgRect.left + dotRect.width / 2) + 'px';
  tip.style.top = (dotRect.top - svgRect.top - 8) + 'px';
};
const hideTooltip = () => { const tip = trafficTooltip(); if (tip) tip.hidden = true; };

trafficChart.addEventListener('click', (event) => {
  if (event.target.closest('#clear-day-filter')) {
    event.preventDefault();
    state.selected_day = '';
    setPagerState('recent', { page: 1 });
    syncUrl(state.tab);
    if (lastStats) render(lastStats, lastRecent);
    return;
  }
  const target = event.target.closest('[data-day]');
  if (!target) return;
  const day = target.getAttribute('data-day');
  if (!day) return;
  state.selected_day = state.selected_day === day ? '' : day;
  setPagerState('recent', { page: 1 });
  syncUrl(state.tab);
  if (lastStats) render(lastStats, lastRecent);
});
trafficChart.addEventListener('mouseover', (e) => { const t = e.target.closest('.traffic-dot'); if (t) showTooltip(t); });
trafficChart.addEventListener('mouseout', (e) => { if (e.target.closest('.traffic-dot')) hideTooltip(); });
trafficChart.addEventListener('focusin', (e) => { const t = e.target.closest('.traffic-dot'); if (t) showTooltip(t); });
trafficChart.addEventListener('focusout', hideTooltip);
trafficChart.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target.closest('.traffic-dot');
  if (!t) return;
  e.preventDefault();
  const day = t.getAttribute('data-day');
  if (!day) return;
  state.selected_day = state.selected_day === day ? '' : day;
  setPagerState('recent', { page: 1 });
  syncUrl(state.tab);
  if (lastStats) render(lastStats, lastRecent);
});

$('recent').addEventListener('click', (event) => {
  if (event.target.closest('#clear-day-filter-recent')) {
    event.preventDefault();
    state.selected_day = '';
    setPagerState('recent', { page: 1 });
    syncUrl(state.tab);
    if (lastStats) render(lastStats, lastRecent);
  }
});

$('by-endpoint').addEventListener('click', (event) => {
  const bar = event.target.closest('.endpoint-bar');
  if (!bar) return;
  const endpoint = bar.getAttribute('data-endpoint');
  if (!endpoint) return;
  state.recent_endpoint = state.recent_endpoint === endpoint ? '' : endpoint;
  $('recent-endpoint').value = state.recent_endpoint;
  setPagerState('recent', { page: 1 });
  syncUrl(state.tab);
  if (lastStats) render(lastStats, lastRecent);
});

window.addEventListener('popstate', () => {
  restoreUrl();
  selectTab(state.tab, false);
  if (state.inspect) openInspector(state.inspect, false); else closeInspector(false);
  load();
});

try {
  restoreUrl();
  renderFilters();
  selectTab(state.tab, false);
} catch (err) { /* bad URL query must never bypass session check */ }
updateTimer();
if (LS.getItem(KEY)) { load(); } else { showLogin(''); }
`;
