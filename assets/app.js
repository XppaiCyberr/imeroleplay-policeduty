/**
 * DutyPolice — Vanilla ES Module Frontend (Compact Monochrome Edition)
 * Zero build step, zero runtime dependencies, Hostinger PHP compatible.
 */

const API_ENDPOINT = 'api/duty.php';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  preset: 'all',
  startDate: '',
  endDate: '',
  search: '',
  sortBy: 'durationSeconds',
  sortDir: 'desc',
  mergeByCitizenId: false,
  pageSize: 100, // number or 'all'
  page: 1,
  loading: false,
  meta: null,
  rawRows: [],
  filteredRows: [],
  cache: new Map(), // key: "start|end" -> API payload
  abortController: null,
};

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------

const dom = {
  topProgress: document.getElementById('topProgress'),
  statusDot: document.getElementById('statusDot'),
  syncPill: document.getElementById('syncPill'),
  syncTimePill: document.getElementById('syncTimePill'),
  sourceLink: document.getElementById('sourceLink'),
  refreshBtn: document.getElementById('refreshBtn'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),

  presetButtons: document.getElementById('presetButtons'),
  customDateForm: document.getElementById('customDateForm'),
  startDateInput: document.getElementById('startDateInput'),
  endDateInput: document.getElementById('endDateInput'),
  resetDateBtn: document.getElementById('resetDateBtn'),
  activeRangeBadge: document.getElementById('activeRangeBadge'),

  kpiOfficers: document.getElementById('kpiOfficers'),
  kpiOfficersSub: document.getElementById('kpiOfficersSub'),
  kpiTotalDuration: document.getElementById('kpiTotalDuration'),
  kpiTotalHoursSub: document.getElementById('kpiTotalHoursSub'),
  kpiTotalRecords: document.getElementById('kpiTotalRecords'),
  kpiAvgShiftsSub: document.getElementById('kpiAvgShiftsSub'),
  kpiAvgDuration: document.getElementById('kpiAvgDuration'),
  kpiTopOfficerSub: document.getElementById('kpiTopOfficerSub'),

  errorBanner: document.getElementById('errorBanner'),
  errorText: document.getElementById('errorText'),
  retryBtn: document.getElementById('retryBtn'),

  searchInput: document.getElementById('searchInput'),
  searchClearBtn: document.getElementById('searchClearBtn'),
  searchKbd: document.getElementById('searchKbd'),
  mergeIdToggle: document.getElementById('mergeIdToggle'),
  pageSizeSelect: document.getElementById('pageSizeSelect'),

  resultSummary: document.getElementById('resultSummary'),
  sortSummary: document.getElementById('sortSummary'),
  dutyTable: document.getElementById('dutyTable'),
  tableBody: document.getElementById('tableBody'),
  tableScroll: document.getElementById('tableScroll'),

  pageInfo: document.getElementById('pageInfo'),
  pageIndicator: document.getElementById('pageIndicator'),
  paginationControls: document.getElementById('paginationControls'),
  firstPageBtn: document.getElementById('firstPageBtn'),
  prevPageBtn: document.getElementById('prevPageBtn'),
  nextPageBtn: document.getElementById('nextPageBtn'),
  lastPageBtn: document.getElementById('lastPageBtn'),

  copyFooterWalletBtn: document.getElementById('copyFooterWalletBtn'),
  footerAboutBtn: document.getElementById('footerAboutBtn'),
  aboutModal: document.getElementById('aboutModal'),
  closeAboutBtn: document.getElementById('closeAboutBtn'),

  toast: document.getElementById('toast'),
};

// ---------------------------------------------------------------------------
// Date Utilities (strictly local calendar dates — never UTC-shifted)
// ---------------------------------------------------------------------------

function formatLocalYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function computePresetRange(preset) {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();

  switch (preset) {
    case 'all':
      return { start: '', end: '' };
    case 'today': {
      const s = formatLocalYmd(today);
      return { start: s, end: s };
    }
    case 'yesterday': {
      const s = formatLocalYmd(addDays(today, -1));
      return { start: s, end: s };
    }
    case '7d':
      return { start: formatLocalYmd(addDays(today, -6)), end: formatLocalYmd(today) };
    case '14d':
      return { start: formatLocalYmd(addDays(today, -13)), end: formatLocalYmd(today) };
    case '30d':
      return { start: formatLocalYmd(addDays(today, -29)), end: formatLocalYmd(today) };
    case 'this_week': {
      const dow = (today.getDay() + 6) % 7;
      return { start: formatLocalYmd(addDays(today, -dow)), end: formatLocalYmd(today) };
    }
    case 'last_week': {
      const dow = (today.getDay() + 6) % 7;
      const thisMon = addDays(today, -dow);
      return { start: formatLocalYmd(addDays(thisMon, -7)), end: formatLocalYmd(addDays(thisMon, -1)) };
    }
    case 'this_month':
      return { start: formatLocalYmd(new Date(y, m, 1)), end: formatLocalYmd(today) };
    case 'last_month':
      return { start: formatLocalYmd(new Date(y, m - 1, 1)), end: formatLocalYmd(new Date(y, m, 0)) };
    default:
      return { start: '', end: '' };
  }
}

function formatReadableDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function countInclusiveDays(startYmd, endYmd) {
  if (!startYmd || !endYmd) return 0;
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  const diff = Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd);
  return Math.floor(diff / 86400000) + 1;
}

// ---------------------------------------------------------------------------
// Formatting & Escaping Utilities
// ---------------------------------------------------------------------------

function formatDuration(totalSeconds) {
  const neg = totalSeconds < 0;
  const abs = Math.abs(Math.round(totalSeconds || 0));
  const hrs = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  return `${neg ? '-' : ''}${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightMatch(text, query) {
  const safe = escapeHtml(text);
  const q = query.trim();
  if (!q) return safe;
  const terms = q.split(/\s+/).filter(Boolean).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return safe;
  const regex = new RegExp(`(${terms.join('|')})`, 'gi');
  return safe.replace(regex, '<mark>$1</mark>');
}

let toastTimer = null;
function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.hidden = true;
  }, 2000);
}

// ---------------------------------------------------------------------------
// Theme & URL State Sync (dark-first like mdt.xpp.wtf)
// ---------------------------------------------------------------------------

function initTheme() {
  const saved = localStorage.getItem('dutypolice_theme');
  const theme = saved === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('dutypolice_theme', next);
}

function restoreStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const preset = params.get('preset');
  const start = params.get('start') || '';
  const end = params.get('end') || '';
  const q = params.get('q') || '';
  const sort = params.get('sort');
  const dir = params.get('dir');
  const merge = params.get('merge');

  if (preset && preset !== 'custom') {
    const range = computePresetRange(preset);
    state.preset = preset;
    state.startDate = range.start;
    state.endDate = range.end;
  } else if (start || end) {
    state.preset = 'custom';
    state.startDate = start || end;
    state.endDate = end || start;
  }

  state.search = q;
  if (sort && ['rank', 'citizenId', 'playerName', 'recordCount', 'avgShiftSeconds', 'durationSeconds'].includes(sort)) {
    state.sortBy = sort;
  }
  if (dir === 'asc' || dir === 'desc') {
    state.sortDir = dir;
  }
  if (merge === '1' || merge === 'true') {
    state.mergeByCitizenId = true;
  }

  dom.searchInput.value = state.search;
  dom.mergeIdToggle.checked = state.mergeByCitizenId;
  syncDateControls();
  syncSearchDecorations();
}

function pushStateToUrl() {
  const params = new URLSearchParams();
  if (state.preset && state.preset !== 'all') {
    params.set('preset', state.preset);
  }
  if (state.preset === 'custom' && state.startDate && state.endDate) {
    params.set('start', state.startDate);
    params.set('end', state.endDate);
  }
  if (state.search.trim()) {
    params.set('q', state.search.trim());
  }
  if (state.sortBy !== 'durationSeconds') {
    params.set('sort', state.sortBy);
  }
  if (state.sortDir !== 'desc') {
    params.set('dir', state.sortDir);
  }
  if (state.mergeByCitizenId) {
    params.set('merge', '1');
  }
  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

// ---------------------------------------------------------------------------
// Data Fetching
// ---------------------------------------------------------------------------

function getCacheKey(start, end) {
  return `${start || 'ALL'}|${end || 'ALL'}`;
}

function setLoading(isLoading, pillLabel = null) {
  state.loading = isLoading;
  dom.topProgress?.classList.toggle('loading', isLoading);
  dom.refreshBtn?.classList.toggle('spinning', isLoading);
  if (dom.refreshBtn) dom.refreshBtn.disabled = isLoading;

  if (isLoading) {
    if (dom.statusDot) dom.statusDot.className = 'status-dot loading';
    if (pillLabel && dom.syncPill) dom.syncPill.textContent = pillLabel;
  }
}

function renderSkeletonRows() {
  const widths = [24, 78, 165, 42, 62, 86];
  let html = '';
  for (let i = 0; i < 14; i++) {
    html += '<tr>';
    for (let c = 0; c < widths.length; c++) {
      const align = c >= 3 ? ' style="text-align:right"' : '';
      html += `<td${align}><span class="skeleton-bar" style="width:${widths[c]}px"></span></td>`;
    }
    html += '</tr>';
  }
  dom.tableBody.innerHTML = html;
}

async function fetchDutyData({ forceRefresh = false } = {}) {
  const key = getCacheKey(state.startDate, state.endDate);

  if (!forceRefresh && state.cache.has(key)) {
    applyPayload(state.cache.get(key));
    return;
  }

  if (state.abortController) {
    state.abortController.abort();
  }
  state.abortController = new AbortController();

  dom.errorBanner.hidden = true;
  setLoading(true, forceRefresh ? 'refreshing…' : 'loading…');

  if (!state.rawRows.length) {
    renderSkeletonRows();
  }

  const params = new URLSearchParams();
  if (state.startDate && state.endDate) {
    params.set('start', state.startDate);
    params.set('end', state.endDate);
  }
  if (forceRefresh) {
    params.set('refresh', '1');
  }

  const url = params.toString() ? `${API_ENDPOINT}?${params.toString()}` : API_ENDPOINT;

  try {
    const res = await fetch(url, {
      signal: state.abortController.signal,
      headers: { Accept: 'application/json' },
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error(data?.error || `Server returned HTTP ${res.status}`);
    }

    state.cache.set(key, data);
    applyPayload(data);
  } catch (err) {
    if (err.name === 'AbortError') return;
    dom.statusDot.className = 'status-dot error';
    dom.syncPill.textContent = 'error';
    dom.errorText.textContent = err.message || 'Unable to load duty data.';
    dom.errorBanner.hidden = false;
    if (!state.rawRows.length) {
      dom.tableBody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-state">
            <h3>Could not load attendance data</h3>
            <p>${escapeHtml(err.message || 'Network or upstream Looker Studio error.')}</p>
          </td>
        </tr>`;
    }
  } finally {
    setLoading(false);
  }
}

function applyPayload(payload) {
  state.meta = payload.meta || {};
  state.rawRows = Array.isArray(payload.rows) ? payload.rows : [];
  state.page = 1;

  if (state.meta.sourceUrl) {
    dom.sourceLink.href = state.meta.sourceUrl;
  }

  if (dom.statusDot) dom.statusDot.className = 'status-dot online';
  if (dom.syncPill) {
    dom.syncPill.textContent = state.meta.cached ? `ready · cached ${state.meta.cacheAgeSec}s` : 'ready';
  }

  if (dom.syncTimePill) {
    if (state.meta.dataTimestampMs) {
      const dt = new Date(state.meta.dataTimestampMs);
      const shortTime = dt.toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      dom.syncTimePill.textContent = `updated ${shortTime}`;
      dom.syncTimePill.title = `Source dataset updated: ${dt.toLocaleString()}`;
      dom.syncTimePill.hidden = false;
    } else {
      dom.syncTimePill.hidden = true;
    }
  }

  recomputeAndRender();
}

// ---------------------------------------------------------------------------
// Filtering, Optional Citizen ID Merging & Sorting
// ---------------------------------------------------------------------------

function buildActiveDataset() {
  if (!state.mergeByCitizenId) {
    return state.rawRows;
  }

  const byId = new Map();
  for (const row of state.rawRows) {
    const id = row.citizenId || `__unnamed_${row.rank}`;
    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, {
        rank: 0,
        citizenId: row.citizenId,
        playerName: row.playerName,
        aliases: [],
        recordCount: row.recordCount,
        durationSeconds: row.durationSeconds,
        durationFormatted: row.durationFormatted,
        avgShiftSeconds: row.avgShiftSeconds,
      });
    } else {
      if (row.playerName && row.playerName !== existing.playerName && !existing.aliases.includes(row.playerName)) {
        existing.aliases.push(row.playerName);
      }
      existing.recordCount += row.recordCount;
      existing.durationSeconds += row.durationSeconds;
    }
  }

  const merged = Array.from(byId.values());
  merged.sort((a, b) => b.durationSeconds - a.durationSeconds);
  merged.forEach((item, idx) => {
    item.rank = idx + 1;
    item.durationFormatted = formatDuration(item.durationSeconds);
    item.avgShiftSeconds = item.recordCount > 0 ? Math.round(item.durationSeconds / item.recordCount) : 0;
  });
  return merged;
}

function recomputeAndRender() {
  const sourceRows = buildActiveDataset();
  const query = state.search.trim().toLowerCase();
  const terms = query ? query.split(/\s+/).filter(Boolean) : [];

  let rows = sourceRows;
  if (terms.length) {
    rows = sourceRows.filter(row => {
      const haystack = `${row.citizenId} ${row.playerName} ${(row.aliases || []).join(' ')}`.toLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  } else {
    rows = sourceRows.slice();
  }

  const key = state.sortBy;
  const dirMult = state.sortDir === 'asc' ? 1 : -1;

  rows.sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    let cmp = 0;
    if (typeof av === 'string' && typeof bv === 'string') {
      cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
    } else {
      cmp = (Number(av) || 0) - (Number(bv) || 0);
    }
    if (cmp !== 0) return cmp * dirMult;
    return (a.rank || 0) - (b.rank || 0);
  });

  state.filteredRows = rows;

  const totalPages = getTotalPages();
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;

  renderKpis(sourceRows, rows);
  renderSortIndicators();
  renderTable(sourceRows);
  renderPagination();
  pushStateToUrl();
}

function getTotalPages() {
  if (state.pageSize === 'all') return 1;
  return Math.max(1, Math.ceil(state.filteredRows.length / state.pageSize));
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderKpis(allRows, filteredRows) {
  const isFiltered = state.search.trim().length > 0;
  const totalSec = filteredRows.reduce((acc, r) => acc + r.durationSeconds, 0);
  const totalRec = filteredRows.reduce((acc, r) => acc + r.recordCount, 0);
  const count = filteredRows.length;
  const avgSec = count > 0 ? Math.round(totalSec / count) : 0;
  const avgShifts = count > 0 ? (totalRec / count).toFixed(1) : '0';

  dom.kpiOfficers.textContent = isFiltered
    ? `${formatNumber(count)}/${formatNumber(allRows.length)}`
    : formatNumber(count);

  if (state.mergeByCitizenId) {
    dom.kpiOfficersSub.textContent = isFiltered ? 'matched IDs' : 'merged IDs';
  } else {
    const uniqueCount = state.meta?.uniqueCitizenIds ?? count;
    dom.kpiOfficersSub.textContent = isFiltered
      ? 'matched'
      : `${formatNumber(uniqueCount)} unique`;
  }

  dom.kpiTotalDuration.textContent = formatDuration(totalSec);
  dom.kpiTotalHoursSub.textContent = `${(totalSec / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 })}h`;

  dom.kpiTotalRecords.textContent = formatNumber(totalRec);
  dom.kpiAvgShiftsSub.textContent = `${avgShifts}/officer`;

  dom.kpiAvgDuration.textContent = formatDuration(avgSec);
  if (filteredRows.length > 0) {
    const top = filteredRows.reduce((best, r) => (r.durationSeconds > best.durationSeconds ? r : best), filteredRows[0]);
    dom.kpiTopOfficerSub.textContent = `#1 ${top.playerName}`;
    dom.kpiTopOfficerSub.title = `Top: ${top.playerName} (${top.durationFormatted})`;
  } else {
    dom.kpiTopOfficerSub.textContent = '—';
    dom.kpiTopOfficerSub.title = '';
  }
}

const SORT_LABELS = {
  rank: 'rank',
  citizenId: 'id',
  playerName: 'name',
  recordCount: 'shifts',
  avgShiftSeconds: 'avg',
  durationSeconds: 'duration',
};

function renderSortIndicators() {
  dom.dutyTable.querySelectorAll('thead th.sortable').forEach(th => {
    const field = th.dataset.sort;
    const isActive = field === state.sortBy;
    th.classList.toggle('active-sort', isActive);
    th.setAttribute('aria-sort', isActive ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
  });
  const arrow = state.sortDir === 'asc' ? '↑' : '↓';
  dom.sortSummary.textContent = `sort: ${SORT_LABELS[state.sortBy] || state.sortBy} ${arrow}`;
}

function renderTable(allRows) {
  const rows = state.filteredRows;
  const query = state.search.trim();

  if (rows.length === 0) {
    if (query) {
      dom.resultSummary.textContent = `0 matches for "${query}"`;
      dom.tableBody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-state">
            <h3>No officers match "${escapeHtml(query)}"</h3>
            <p>Try a partial Citizen ID or another part of the player name.</p>
            <button type="button" class="adm-act" id="inlineClearSearchBtn">Clear search</button>
          </td>
        </tr>`;
      document.getElementById('inlineClearSearchBtn')?.addEventListener('click', clearSearch);
    } else {
      dom.resultSummary.textContent = '0 rows in range';
      dom.tableBody.innerHTML = `
        <tr>
          <td colspan="6" class="empty-state">
            <h3>No duty logs in this date range</h3>
            <p>No officers clocked in during the selected dates.</p>
            <button type="button" class="btn-primary" id="inlineAllTimeBtn">View All Time</button>
          </td>
        </tr>`;
      document.getElementById('inlineAllTimeBtn')?.addEventListener('click', () => selectPreset('all'));
    }
    return;
  }

  const maxDuration = Math.max(1, ...allRows.map(r => r.durationSeconds));

  const startIdx = state.pageSize === 'all' ? 0 : (state.page - 1) * state.pageSize;
  const endIdx = state.pageSize === 'all' ? rows.length : Math.min(rows.length, startIdx + state.pageSize);
  const pageRows = rows.slice(startIdx, endIdx);

  dom.resultSummary.textContent = query
    ? `${formatNumber(startIdx + 1)}–${formatNumber(endIdx)} of ${formatNumber(rows.length)} matched (total ${formatNumber(allRows.length)})`
    : `${formatNumber(startIdx + 1)}–${formatNumber(endIdx)} of ${formatNumber(rows.length)} rows`;

  const htmlParts = new Array(pageRows.length);
  for (let i = 0; i < pageRows.length; i++) {
    const row = pageRows[i];
    const pct = Math.max(1, Math.min(100, Math.round((row.durationSeconds / maxDuration) * 100)));
    const rankClass = row.rank <= 3 ? ` rank-${row.rank}` : '';
    const hoursTooltip = `${(row.durationSeconds / 3600).toFixed(2)} hrs (${formatNumber(row.durationSeconds)}s)`;

    let aliasHtml = '';
    if (row.aliases && row.aliases.length > 0) {
      const tags = row.aliases.map(a => `<span class="alias-tag">aka ${highlightMatch(a, query)}</span>`).join('');
      aliasHtml = `<div class="alias-list">${tags}</div>`;
    }

    htmlParts[i] = `
      <tr>
        <td class="col-rank">
          <span class="rank-badge${rankClass}">${row.rank}</span>
        </td>
        <td class="col-cid">
          <button type="button" class="cid-btn" data-copy="${escapeHtml(row.citizenId)}" title="Click to copy Citizen ID">
            ${highlightMatch(row.citizenId || '—', query)}
          </button>
        </td>
        <td class="col-name">
          <div class="player-name">${highlightMatch(row.playerName || '—', query)}</div>
          ${aliasHtml}
        </td>
        <td class="col-num mono">${formatNumber(row.recordCount)}</td>
        <td class="col-num mono">${formatDuration(row.avgShiftSeconds)}</td>
        <td class="col-dur" title="${escapeHtml(hoursTooltip)}">
          <div class="duration-cell">
            <span class="duration-value">${escapeHtml(row.durationFormatted)}</span>
            <div class="duration-bar-track" aria-hidden="true">
              <div class="duration-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        </td>
      </tr>`;
  }

  dom.tableBody.innerHTML = htmlParts.join('');
}

function renderPagination() {
  const total = state.filteredRows.length;
  const totalPages = getTotalPages();

  if (state.pageSize === 'all' || total === 0) {
    dom.paginationControls.hidden = true;
    return;
  }

  const start = (state.page - 1) * state.pageSize + 1;
  const end = Math.min(total, state.page * state.pageSize);
  dom.pageInfo.textContent = `${formatNumber(start)}–${formatNumber(end)}/${formatNumber(total)}`;
  dom.pageIndicator.textContent = `${state.page}/${totalPages}`;
  dom.paginationControls.hidden = false;

  dom.firstPageBtn.disabled = state.page <= 1;
  dom.prevPageBtn.disabled = state.page <= 1;
  dom.nextPageBtn.disabled = state.page >= totalPages;
  dom.lastPageBtn.disabled = state.page >= totalPages;
}

function syncDateControls() {
  dom.presetButtons.querySelectorAll('.seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.preset === state.preset);
  });

  dom.startDateInput.value = state.startDate;
  dom.endDateInput.value = state.endDate;

  if (!state.startDate || !state.endDate) {
    dom.activeRangeBadge.textContent = 'All Time';
  } else if (state.startDate === state.endDate) {
    dom.activeRangeBadge.textContent = `${formatReadableDate(state.startDate)} (1d)`;
  } else {
    const days = countInclusiveDays(state.startDate, state.endDate);
    dom.activeRangeBadge.textContent = `${formatReadableDate(state.startDate)} – ${formatReadableDate(state.endDate)} (${days}d)`;
  }
}

function syncSearchDecorations() {
  const hasVal = dom.searchInput.value.length > 0;
  dom.searchClearBtn.hidden = !hasVal;
  dom.searchKbd.hidden = hasVal;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function selectPreset(preset) {
  const range = computePresetRange(preset);
  state.preset = preset;
  state.startDate = range.start;
  state.endDate = range.end;
  syncDateControls();
  fetchDutyData();
}

function clearSearch() {
  state.search = '';
  dom.searchInput.value = '';
  syncSearchDecorations();
  state.page = 1;
  recomputeAndRender();
  dom.searchInput.focus();
}

function toggleSort(column) {
  if (state.sortBy === column) {
    state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
  } else {
    state.sortBy = column;
    state.sortDir = (column === 'citizenId' || column === 'playerName' || column === 'rank') ? 'asc' : 'desc';
  }
  state.page = 1;
  recomputeAndRender();
}

function goToPage(nextPage) {
  const totalPages = getTotalPages();
  state.page = Math.max(1, Math.min(totalPages, nextPage));
  renderTable(buildActiveDataset());
  renderPagination();
  dom.tableScroll.scrollTop = 0;
}

function exportFiltered(format) {
  const rows = state.filteredRows;
  if (!rows.length) {
    showToast('No rows to export.');
    return;
  }

  const rangeSlug = state.startDate && state.endDate
    ? `${state.startDate}_to_${state.endDate}`
    : 'all-time';
  const filename = `absensi-ime-police_${rangeSlug}.${format}`;

  let blob;
  if (format === 'json') {
    const doc = {
      exportedAt: new Date().toISOString(),
      filter: {
        startDate: state.startDate || null,
        endDate: state.endDate || null,
        search: state.search.trim() || null,
        mergedByCitizenId: state.mergeByCitizenId,
        sortBy: state.sortBy,
        sortDir: state.sortDir,
      },
      count: rows.length,
      rows,
    };
    blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json;charset=utf-8' });
  } else {
    const csvEscape = val => {
      const s = String(val ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Rank', 'Citizen ID', 'Player Name', 'Shifts', 'Duty Duration', 'Duty Duration (Seconds)', 'Avg Shift (Seconds)'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push([
        r.rank,
        r.citizenId,
        r.playerName,
        r.recordCount,
        r.durationFormatted,
        r.durationSeconds,
        r.avgShiftSeconds,
      ].map(csvEscape).join(','));
    }
    blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${formatNumber(rows.length)} rows (${format.toUpperCase()})`);
}

function openAboutModal() {
  dom.aboutModal.hidden = false;
  dom.closeAboutBtn.focus();
}

function closeAboutModal() {
  dom.aboutModal.hidden = true;
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------

function bindEvents() {
  dom.themeToggleBtn.addEventListener('click', toggleTheme);

  dom.refreshBtn.addEventListener('click', () => {
    state.cache.clear();
    fetchDutyData({ forceRefresh: true });
  });

  dom.retryBtn.addEventListener('click', () => fetchDutyData({ forceRefresh: true }));

  dom.exportCsvBtn.addEventListener('click', () => exportFiltered('csv'));
  dom.exportJsonBtn.addEventListener('click', () => exportFiltered('json'));

  // Preset buttons
  dom.presetButtons.addEventListener('click', e => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    selectPreset(btn.dataset.preset);
  });

  // Custom date form
  dom.customDateForm.addEventListener('submit', e => {
    e.preventDefault();
    let start = dom.startDateInput.value;
    let end = dom.endDateInput.value;

    if (!start && !end) {
      selectPreset('all');
      return;
    }
    if (!start) start = end;
    if (!end) end = start;
    if (start > end) {
      [start, end] = [end, start];
      dom.startDateInput.value = start;
      dom.endDateInput.value = end;
    }

    state.preset = 'custom';
    state.startDate = start;
    state.endDate = end;
    syncDateControls();
    fetchDutyData();
  });

  dom.resetDateBtn.addEventListener('click', () => selectPreset('all'));

  // Instant search
  dom.searchInput.addEventListener('input', () => {
    state.search = dom.searchInput.value;
    state.page = 1;
    syncSearchDecorations();
    recomputeAndRender();
  });

  dom.searchClearBtn.addEventListener('click', clearSearch);

  // Merge toggle & page size
  dom.mergeIdToggle.addEventListener('change', () => {
    state.mergeByCitizenId = dom.mergeIdToggle.checked;
    state.page = 1;
    recomputeAndRender();
  });

  dom.pageSizeSelect.addEventListener('change', () => {
    const val = dom.pageSizeSelect.value;
    state.pageSize = val === 'all' ? 'all' : Number(val);
    state.page = 1;
    renderTable(buildActiveDataset());
    renderPagination();
  });

  // Column sorting
  dom.dutyTable.querySelector('thead').addEventListener('click', e => {
    const th = e.target.closest('th.sortable');
    if (!th) return;
    toggleSort(th.dataset.sort);
  });

  dom.dutyTable.querySelector('thead').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const th = e.target.closest('th.sortable');
    if (!th) return;
    e.preventDefault();
    toggleSort(th.dataset.sort);
  });

  // Click Citizen ID to copy
  dom.tableBody.addEventListener('click', async e => {
    const btn = e.target.closest('.cid-btn');
    if (!btn) return;
    const cid = btn.dataset.copy;
    if (!cid) return;
    try {
      await navigator.clipboard.writeText(cid);
      showToast(`Copied ${cid}`);
    } catch {
      showToast(`Citizen ID: ${cid}`);
    }
  });

  // Footer wallet copy
  dom.copyFooterWalletBtn?.addEventListener('click', async () => {
    const addr = dom.copyFooterWalletBtn.dataset.addr;
    if (!addr) return;
    try {
      await navigator.clipboard.writeText(addr);
      dom.copyFooterWalletBtn.textContent = 'copied';
      showToast('Wallet address copied');
      setTimeout(() => {
        dom.copyFooterWalletBtn.textContent = 'copy';
      }, 1500);
    } catch {
      showToast(addr);
    }
  });

  // About modal
  dom.footerAboutBtn?.addEventListener('click', openAboutModal);
  dom.closeAboutBtn?.addEventListener('click', closeAboutModal);
  dom.aboutModal?.addEventListener('click', e => {
    if (e.target === dom.aboutModal) closeAboutModal();
  });

  // Pagination
  dom.firstPageBtn.addEventListener('click', () => goToPage(1));
  dom.prevPageBtn.addEventListener('click', () => goToPage(state.page - 1));
  dom.nextPageBtn.addEventListener('click', () => goToPage(state.page + 1));
  dom.lastPageBtn.addEventListener('click', () => goToPage(getTotalPages()));

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !dom.aboutModal.hidden) {
      closeAboutModal();
      return;
    }
    if (e.key === '/' && document.activeElement !== dom.searchInput && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
    } else if (e.key === 'Escape' && document.activeElement === dom.searchInput && dom.searchInput.value) {
      e.preventDefault();
      clearSearch();
    }
  });
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

initTheme();
restoreStateFromUrl();
bindEvents();
fetchDutyData();
