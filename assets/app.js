/**
 * DutyPolice — Vanilla ES Module Frontend (Compact Monochrome Edition)
 * Zero build step, zero runtime dependencies, Hostinger PHP compatible.
 */

const API_ENDPOINT = 'api/duty.php';
const DEPUTIES_API_ENDPOINT = 'api/deputies.php';
const DONATORS_API_ENDPOINT = 'api/donators.php';
const DEPUTIES_ENDPOINT = 'deputies.json';
const COMMAND_STATION_VALUE = '__command__';
const ADMIN_STORAGE_KEY = 'dutypolice_admin_pw';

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
  deputiesOnly: false,
  deputyStation: '',
  deputyRank: '',
  deputies: [],
  deputiesLoaded: false,
  deputiesLoadError: false,
  deputyIndex: null,
  adminConfigured: true,
  adminUnlocked: false,
  adminPassword: '',
  rosterSearch: '',
  rosterDeleteConfirmBadge: '',
  formMode: 'add',
  formOriginalBadge: '',
  formOriginalName: '',
  formBusy: false,
  deleteConfirmArmed: false,
  pageSize: 100, // number or 'all'
  page: 1,
  loading: false,
  meta: null,
  rawRows: [],
  activeRows: [],
  filteredRows: [],
  cache: new Map(), // key: "start|end" -> API payload
  abortController: null,
};

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------

const dom = {
  topProgress: document.getElementById('topProgress'),
  donatorBar: document.getElementById('donatorBar'),
  donatorList: document.getElementById('donatorList'),
  donatorCtaLink: document.getElementById('donatorCtaLink'),
  statusDot: document.getElementById('statusDot'),
  syncPill: document.getElementById('syncPill'),
  syncTimePill: document.getElementById('syncTimePill'),
  sourceLink: document.getElementById('sourceLink'),
  manageDeputiesBtn: document.getElementById('manageDeputiesBtn'),
  adminStatusDot: document.getElementById('adminStatusDot'),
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

  kpiOfficersLbl: document.getElementById('kpiOfficersLbl'),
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
  deputiesToggleLabel: document.getElementById('deputiesToggleLabel'),
  deputiesOnlyToggle: document.getElementById('deputiesOnlyToggle'),
  quickAddDeputyBtn: document.getElementById('quickAddDeputyBtn'),
  deputySubfilters: document.getElementById('deputySubfilters'),
  stationFilterSelect: document.getElementById('stationFilterSelect'),
  rankFilterSelect: document.getElementById('rankFilterSelect'),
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

  rosterModal: document.getElementById('rosterModal'),
  rosterModalCount: document.getElementById('rosterModalCount'),
  rosterAdminBadge: document.getElementById('rosterAdminBadge'),
  lockAdminBtn: document.getElementById('lockAdminBtn'),
  closeRosterModalBtn: document.getElementById('closeRosterModalBtn'),
  adminUnlockBar: document.getElementById('adminUnlockBar'),
  adminUnlockForm: document.getElementById('adminUnlockForm'),
  adminPasswordInput: document.getElementById('adminPasswordInput'),
  adminUnlockBtn: document.getElementById('adminUnlockBtn'),
  adminUnlockError: document.getElementById('adminUnlockError'),
  rosterSearchInput: document.getElementById('rosterSearchInput'),
  rosterAddBtn: document.getElementById('rosterAddBtn'),
  rosterList: document.getElementById('rosterList'),

  deputyFormModal: document.getElementById('deputyFormModal'),
  deputyFormTitle: document.getElementById('deputyFormTitle'),
  closeDeputyFormBtn: document.getElementById('closeDeputyFormBtn'),
  deputyForm: document.getElementById('deputyForm'),
  deputyFormError: document.getElementById('deputyFormError'),
  depBadgeInput: document.getElementById('depBadgeInput'),
  depNameInput: document.getElementById('depNameInput'),
  depRankInput: document.getElementById('depRankInput'),
  depStationInput: document.getElementById('depStationInput'),
  depRankDatalist: document.getElementById('depRankDatalist'),
  depStationDatalist: document.getElementById('depStationDatalist'),
  depDeleteBtn: document.getElementById('depDeleteBtn'),
  depCancelBtn: document.getElementById('depCancelBtn'),
  depSaveBtn: document.getElementById('depSaveBtn'),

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

function formatIdr(amount) {
  return `Rp ${Math.round(Number(amount) || 0).toLocaleString('id-ID')}`;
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
  const deputies = params.get('deputies');
  const station = params.get('station') || '';
  const rank = params.get('rank') || '';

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
  if (deputies === '1' || deputies === 'true') {
    state.deputiesOnly = true;
    state.deputyStation = station;
    state.deputyRank = rank;
  }

  const allowedSorts = ['rank', 'citizenId', 'playerName', 'recordCount', 'avgShiftSeconds', 'durationSeconds'];
  if (state.deputiesOnly) {
    allowedSorts.push('badge', 'deputyRankOrder', 'station');
  }
  if (sort && allowedSorts.includes(sort)) {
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
  dom.deputiesOnlyToggle.checked = state.deputiesOnly;
  syncDateControls();
  syncDeputyControls();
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
  if (state.deputiesOnly) {
    params.set('deputies', '1');
    if (state.deputyStation) {
      params.set('station', state.deputyStation);
    }
    if (state.deputyRank) {
      params.set('rank', state.deputyRank);
    }
  }
  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

// ---------------------------------------------------------------------------
// Deputies Roster Loader & Name Matching (deputies.json)
// ---------------------------------------------------------------------------

function normalizeName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function isMainStationName(station) {
  return /\(\d+\)\s*$/.test(String(station || ''));
}

function buildDeputyIndex(list) {
  const rankOrderMap = new Map();
  const exactMap = new Map();
  const sortedTokensMap = new Map();
  const prepared = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name || '').trim();
    if (!name) continue;
    const badge = String(raw.badge || '').trim();
    const rank = String(raw.rank || '').trim();
    const station = String(raw.station || '').trim();

    if (rank && !rankOrderMap.has(rank)) {
      rankOrderMap.set(rank, rankOrderMap.size);
    }

    const norm = normalizeName(name);
    const tokens = norm ? norm.split(' ') : [];
    const sortedKey = tokens.length >= 2 ? [...tokens].sort().join(' ') : '';

    const item = {
      badge,
      name,
      rank,
      station,
      _norm: norm,
      _tokens: tokens,
      _sortedKey: sortedKey,
      _rankOrder: rankOrderMap.has(rank) ? rankOrderMap.get(rank) : 999,
      _isMainStation: isMainStationName(station),
    };

    prepared.push(item);
    if (norm && !exactMap.has(norm)) {
      exactMap.set(norm, item);
    }
    if (sortedKey && !sortedTokensMap.has(sortedKey)) {
      sortedTokensMap.set(sortedKey, item);
    }
  }

  return {
    prepared,
    exactMap,
    sortedTokensMap,
    rankOrderMap,
    matchCache: new Map(),
  };
}

function matchDeputyByName(playerName) {
  const idx = state.deputyIndex;
  if (!idx) return null;

  const rawKey = String(playerName || '');
  if (idx.matchCache.has(rawKey)) {
    return idx.matchCache.get(rawKey);
  }

  const result = computeDeputyMatch(rawKey, idx);
  idx.matchCache.set(rawKey, result);
  return result;
}

function computeDeputyMatch(playerName, idx) {
  const norm = normalizeName(playerName);
  if (!norm) return null;

  // 1. Exact normalized match
  const exact = idx.exactMap.get(norm);
  if (exact) {
    return { deputy: exact, kind: 'exact' };
  }

  const tokens = norm.split(' ');
  if (tokens.length < 2) return null;

  // 2. Exact same tokens in any order (e.g. "Zoe Charlotte" <-> "Charlotte Zoe")
  const sortedKey = [...tokens].sort().join(' ');
  const reordered = idx.sortedTokensMap.get(sortedKey);
  if (reordered) {
    return { deputy: reordered, kind: 'reordered' };
  }

  // 3. Same token count: middle initial or minor spelling typo on a single token
  let bestSameCount = null;
  let bestEdits = Infinity;

  for (const dep of idx.prepared) {
    const dt = dep._tokens;
    if (dt.length !== tokens.length || dt.length < 2) continue;

    let ok = true;
    let edits = 0;
    let typoTokens = 0;
    let initialMatches = 0;

    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i];
      const b = dt[i];
      if (a === b) continue;

      if (
        i > 0 &&
        i < tokens.length - 1 &&
        ((a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b)))
      ) {
        initialMatches++;
        continue;
      }

      const maxLen = Math.max(a.length, b.length);
      const maxAllowed = maxLen >= 8 ? 2 : maxLen >= 5 ? 1 : 0;
      const dist = levenshtein(a, b);
      if (dist <= maxAllowed) {
        edits += dist;
        typoTokens++;
      } else {
        ok = false;
        break;
      }
    }

    if (ok && typoTokens <= 1 && edits <= 2 && (typoTokens + initialMatches) >= 1) {
      if (edits < bestEdits) {
        bestEdits = edits;
        bestSameCount = { deputy: dep, kind: initialMatches ? 'initial' : 'typo' };
      }
    }
  }

  if (bestSameCount) return bestSameCount;

  // 4. Whole-token contiguous phrase inclusion (extra/omitted family surname)
  let bestPhrase = null;
  let bestPhraseLen = 0;

  for (const dep of idx.prepared) {
    const dt = dep._tokens;
    if (dt.length < 2) continue;

    const isSuperset = tokens.length > dt.length && ` ${norm} `.includes(` ${dep._norm} `);
    const isSubset = dt.length > tokens.length && tokens.length >= 3 && ` ${dep._norm} `.includes(` ${norm} `);

    if ((isSuperset || isSubset) && dep._norm.length > bestPhraseLen) {
      bestPhraseLen = dep._norm.length;
      bestPhrase = { deputy: dep, kind: 'partial' };
    }
  }

  return bestPhrase;
}

function findDeputyForRow(row) {
  const candidates = [row.playerName, ...(row.aliases || [])].filter(Boolean);
  let fallback = null;

  for (const name of candidates) {
    const match = matchDeputyByName(name);
    if (!match) continue;
    if (match.kind === 'exact') {
      return { ...match, matchedName: name };
    }
    if (!fallback) {
      fallback = { ...match, matchedName: name };
    }
  }

  return fallback;
}

function deputyMatchesSubfilters(deputy) {
  if (state.deputyStation) {
    if (state.deputyStation === COMMAND_STATION_VALUE) {
      if (deputy._isMainStation) return false;
    } else if (deputy.station !== state.deputyStation) {
      return false;
    }
  }
  if (state.deputyRank && deputy.rank !== state.deputyRank) {
    return false;
  }
  return true;
}

function getExpectedDeputyRosterCount() {
  if (!state.deputyIndex) return 0;
  let count = 0;
  for (const dep of state.deputyIndex.prepared) {
    if (deputyMatchesSubfilters(dep)) count++;
  }
  return count;
}

function populateDeputyFilterOptions() {
  if (!state.deputyIndex) return;
  const list = state.deputyIndex.prepared;

  const stationCounts = new Map();
  const rankCounts = new Map();

  for (const dep of list) {
    if (dep.station) {
      stationCounts.set(dep.station, (stationCounts.get(dep.station) || 0) + 1);
    }
    if (dep.rank) {
      rankCounts.set(dep.rank, (rankCounts.get(dep.rank) || 0) + 1);
    }
  }

  // Station options (group main stations vs command/bureaus)
  const mainStations = [];
  const otherStations = [];
  let otherTotal = 0;

  for (const [station, count] of stationCounts.entries()) {
    if (isMainStationName(station)) {
      mainStations.push([station, count]);
    } else {
      otherStations.push([station, count]);
      otherTotal += count;
    }
  }

  let stationHtml = '<option value="">All Stations</option>';
  if (mainStations.length && otherStations.length) {
    stationHtml += '<optgroup label="Stations">';
    for (const [st, cnt] of mainStations) {
      stationHtml += `<option value="${escapeHtml(st)}">${escapeHtml(st)} (${cnt})</option>`;
    }
    stationHtml += '</optgroup>';
    stationHtml += '<optgroup label="Command &amp; Bureaus">';
    stationHtml += `<option value="${COMMAND_STATION_VALUE}">All Command &amp; Bureaus (${otherTotal})</option>`;
    for (const [st, cnt] of otherStations) {
      stationHtml += `<option value="${escapeHtml(st)}">${escapeHtml(st)} (${cnt})</option>`;
    }
    stationHtml += '</optgroup>';
  } else {
    for (const [st, cnt] of stationCounts.entries()) {
      stationHtml += `<option value="${escapeHtml(st)}">${escapeHtml(st)} (${cnt})</option>`;
    }
  }
  dom.stationFilterSelect.innerHTML = stationHtml;

  // Rank options in hierarchy order from deputies.json
  let rankHtml = '<option value="">All Ranks</option>';
  for (const [rank, cnt] of rankCounts.entries()) {
    rankHtml += `<option value="${escapeHtml(rank)}">${escapeHtml(rank)} (${cnt})</option>`;
  }
  dom.rankFilterSelect.innerHTML = rankHtml;

  // Restore / validate any URL-provided station & rank selections
  const validStations = new Set(Array.from(dom.stationFilterSelect.options).map(o => o.value));
  if (!validStations.has(state.deputyStation)) {
    state.deputyStation = '';
  }
  dom.stationFilterSelect.value = state.deputyStation;

  const validRanks = new Set(Array.from(dom.rankFilterSelect.options).map(o => o.value));
  if (!validRanks.has(state.deputyRank)) {
    state.deputyRank = '';
  }
  dom.rankFilterSelect.value = state.deputyRank;

  syncDeputyControls();
  populateDeputyFormDatalists();
}

function populateDeputyFormDatalists() {
  if (!state.deputyIndex || !dom.depRankDatalist || !dom.depStationDatalist) return;
  const list = state.deputyIndex.prepared;

  const ranks = [];
  const rankSeen = new Set();
  const mainStations = [];
  const otherStations = [];
  const stationSeen = new Set();

  for (const dep of list) {
    if (dep.rank && !rankSeen.has(dep.rank)) {
      rankSeen.add(dep.rank);
      ranks.push(dep.rank);
    }
    if (dep.station && !stationSeen.has(dep.station)) {
      stationSeen.add(dep.station);
      if (isMainStationName(dep.station)) {
        mainStations.push(dep.station);
      } else {
        otherStations.push(dep.station);
      }
    }
  }

  dom.depRankDatalist.innerHTML = ranks
    .map(r => `<option value="${escapeHtml(r)}"></option>`)
    .join('');

  dom.depStationDatalist.innerHTML = [...mainStations, ...otherStations]
    .map(s => `<option value="${escapeHtml(s)}"></option>`)
    .join('');
}

function applyDeputiesList(list) {
  state.deputies = list;
  state.deputyIndex = buildDeputyIndex(list);
  state.deputiesLoaded = true;
  state.deputiesLoadError = false;

  if (dom.deputiesOnlyToggle) {
    dom.deputiesOnlyToggle.disabled = false;
  }
  if (dom.deputiesToggleLabel) {
    dom.deputiesToggleLabel.title = `Filter roster to ${formatNumber(state.deputyIndex.prepared.length)} deputies from deputies.json`;
  }

  populateDeputyFilterOptions();
  syncAdminUi();

  if (dom.rosterModal && !dom.rosterModal.hidden) {
    renderRosterList();
  }
  if (state.deputiesOnly || state.rawRows.length > 0) {
    recomputeAndRender();
  }
}

async function fetchDeputies() {
  // Prefer api/deputies.php (always fresh, no-store, returns adminConfigured flag),
  // with automatic fallback to static deputies.json.
  try {
    const res = await fetch(DEPUTIES_API_ENDPOINT, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.ok && Array.isArray(data.deputies)) {
      state.adminConfigured = Boolean(data.adminConfigured);
      applyDeputiesList(data.deputies);
      restoreAdminSession();
      return;
    }
  } catch {
    // Fall through to static deputies.json fallback
  }

  const version = document.documentElement.dataset.deputiesV || '';
  const url = version ? `${DEPUTIES_ENDPOINT}?v=${encodeURIComponent(version)}` : DEPUTIES_ENDPOINT;

  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data)) {
      throw new Error('Invalid deputies.json format');
    }

    state.adminConfigured = false;
    applyDeputiesList(data);
  } catch {
    state.deputiesLoadError = true;
    state.adminConfigured = false;
    syncAdminUi();
    if (dom.deputiesOnlyToggle) {
      dom.deputiesOnlyToggle.checked = false;
      dom.deputiesOnlyToggle.disabled = true;
    }
    if (dom.deputiesToggleLabel) {
      dom.deputiesToggleLabel.title = 'Unable to load deputies.json';
    }
    if (state.deputiesOnly) {
      state.deputiesOnly = false;
      state.deputyStation = '';
      state.deputyRank = '';
      resetDeputySortIfNeeded();
      syncDeputyControls();
      showToast('Could not load deputies.json');
      if (state.rawRows.length > 0) {
        recomputeAndRender();
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Admin Authentication & Deputies CRUD (api/deputies.php)
// ---------------------------------------------------------------------------

async function postDeputiesApi(payload, password = state.adminPassword) {
  const res = await fetch(DEPUTIES_API_ENDPOINT, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Admin-Password': password || '',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    if (state.adminUnlocked) {
      lockAdminMode({ silent: true });
    }
    const err = new Error(data?.error || 'Invalid admin password.');
    err.status = 401;
    throw err;
  }
  if (!res.ok || !data || !data.ok) {
    const err = new Error(data?.error || `Server returned HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function restoreAdminSession() {
  if (!state.adminConfigured) return;
  let saved = '';
  try {
    saved = sessionStorage.getItem(ADMIN_STORAGE_KEY) || '';
  } catch {
    return;
  }
  if (!saved) return;

  try {
    await postDeputiesApi({ action: 'auth' }, saved);
    state.adminPassword = saved;
    state.adminUnlocked = true;
    syncAdminUi();
    if (state.rawRows.length > 0) {
      renderTable(state.activeRows);
    }
    if (dom.rosterModal && !dom.rosterModal.hidden) {
      renderRosterList();
    }
  } catch {
    try {
      sessionStorage.removeItem(ADMIN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
}

async function unlockAdminMode(password) {
  const pw = String(password || '').trim();
  if (!pw) {
    showUnlockError('Please enter the admin password.');
    dom.adminPasswordInput?.focus();
    return;
  }

  hideUnlockError();
  if (dom.adminUnlockBtn) {
    dom.adminUnlockBtn.disabled = true;
    dom.adminUnlockBtn.textContent = 'Checking…';
  }

  try {
    await postDeputiesApi({ action: 'auth' }, pw);
    state.adminPassword = pw;
    state.adminUnlocked = true;
    try {
      sessionStorage.setItem(ADMIN_STORAGE_KEY, pw);
    } catch {
      // ignore storage errors
    }
    if (dom.adminPasswordInput) dom.adminPasswordInput.value = '';
    syncAdminUi();
    renderRosterList();
    if (state.rawRows.length > 0) {
      renderTable(state.activeRows);
    }
    showToast('Admin mode unlocked');
    dom.rosterSearchInput?.focus();
  } catch (err) {
    showUnlockError(err.message || 'Invalid admin password.');
    dom.adminPasswordInput?.select();
  } finally {
    if (dom.adminUnlockBtn) {
      dom.adminUnlockBtn.disabled = !state.adminConfigured;
      dom.adminUnlockBtn.textContent = 'Unlock';
    }
  }
}

function lockAdminMode({ silent = false } = {}) {
  state.adminUnlocked = false;
  state.adminPassword = '';
  state.rosterDeleteConfirmBadge = '';
  try {
    sessionStorage.removeItem(ADMIN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  if (dom.deputyFormModal && !dom.deputyFormModal.hidden) {
    closeDeputyFormModal();
  }
  syncAdminUi();
  if (dom.rosterModal && !dom.rosterModal.hidden) {
    renderRosterList();
  }
  if (state.rawRows.length > 0) {
    renderTable(state.activeRows);
  }
  if (!silent) {
    showToast('Admin mode locked');
  }
}

function showUnlockError(msg) {
  if (!dom.adminUnlockError) return;
  dom.adminUnlockError.textContent = msg;
  dom.adminUnlockError.hidden = false;
}

function hideUnlockError() {
  if (!dom.adminUnlockError) return;
  dom.adminUnlockError.textContent = '';
  dom.adminUnlockError.hidden = true;
}

function syncAdminUi() {
  const unlocked = state.adminUnlocked;
  const configured = state.adminConfigured;

  dom.adminStatusDot?.classList.toggle('unlocked', unlocked);
  dom.manageDeputiesBtn?.classList.toggle('admin-active', unlocked);

  if (dom.quickAddDeputyBtn) {
    dom.quickAddDeputyBtn.hidden = !unlocked;
  }
  if (dom.lockAdminBtn) {
    dom.lockAdminBtn.hidden = !unlocked;
  }
  if (dom.adminUnlockBar) {
    dom.adminUnlockBar.hidden = unlocked;
  }
  if (dom.rosterAddBtn) {
    dom.rosterAddBtn.hidden = !unlocked;
  }
  if (dom.rosterAdminBadge) {
    dom.rosterAdminBadge.textContent = unlocked
      ? 'admin unlocked'
      : (configured ? 'read-only' : 'editing disabled');
    dom.rosterAdminBadge.classList.toggle('badge-unlocked', unlocked);
  }
  if (dom.adminPasswordInput) {
    dom.adminPasswordInput.disabled = !configured;
  }
  if (dom.adminUnlockBtn) {
    dom.adminUnlockBtn.disabled = !configured;
  }
  if (!unlocked && !configured) {
    showUnlockError('Server editing is disabled. Set admin_password in config.php or config.local.php.');
  } else if (unlocked) {
    hideUnlockError();
  }

  if (dom.dutyTable) {
    dom.dutyTable.classList.toggle('admin-mode', unlocked);
    dom.dutyTable.querySelectorAll('thead th.col-admin-only').forEach(th => {
      th.hidden = !unlocked;
    });
  }
}

function findDeputyByBadge(badge) {
  if (!state.deputyIndex || !badge) return null;
  const target = String(badge).trim().toLowerCase();
  return state.deputyIndex.prepared.find(d => d.badge.toLowerCase() === target) || null;
}

// ---------------------------------------------------------------------------
// Top Donators Ribbon (BagiBagi via api/donators.php)
// ---------------------------------------------------------------------------

async function fetchTopDonators({ forceRefresh = false } = {}) {
  if (!dom.donatorBar || !dom.donatorList) return;
  const url = forceRefresh ? `${DONATORS_API_ENDPOINT}?refresh=1` : DONATORS_API_ENDPOINT;

  try {
    const res = await fetch(url, {
      cache: forceRefresh ? 'no-store' : 'default',
      headers: { Accept: 'application/json' },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok || !Array.isArray(data.donators)) {
      return;
    }

    if (data.meta?.donateUrl && dom.donatorCtaLink) {
      dom.donatorCtaLink.href = data.meta.donateUrl;
    }

    renderTopDonators(data.donators);
  } catch {
    // Keep ribbon hidden silently if BagiBagi is unreachable
  }
}

function renderTopDonators(donators) {
  if (!dom.donatorBar || !dom.donatorList) return;
  if (!donators.length) {
    dom.donatorBar.hidden = true;
    return;
  }

  const html = donators.map(d => {
    const rank = Number(d.rank) || 0;
    const chipClass = rank === 1 ? ' top-1' : '';
    const rankClass = rank >= 1 && rank <= 3 ? ` rank-${rank}` : '';
    const amountStr = formatIdr(d.amount);
    const verifiedHtml = d.isVerified
      ? '<span class="donator-verified" title="Verified supporter" aria-label="Verified">✓</span>'
      : '';
    return `
      <div class="donator-chip${chipClass}" role="listitem" title="#${rank} ${escapeHtml(d.name)} — ${escapeHtml(amountStr)}">
        <span class="donator-rank${rankClass}">#${rank}</span>
        <span class="donator-name">${escapeHtml(d.name)}</span>
        ${verifiedHtml}
        <span class="donator-amount">${escapeHtml(amountStr)}</span>
      </div>`;
  }).join('');

  dom.donatorList.innerHTML = html;
  dom.donatorBar.hidden = false;
}

// ---------------------------------------------------------------------------
// Data Fetching
// ---------------------------------------------------------------------------

function getVisibleColumnCount() {
  return (state.deputiesOnly ? 9 : 6) + (state.adminUnlocked ? 1 : 0);
}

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
  const widths = state.deputiesOnly
    ? [24, 52, 78, 150, 128, 118, 42, 62, 86]
    : [24, 78, 165, 42, 62, 86];
  if (state.adminUnlocked) {
    widths.push(52);
  }
  const rightFrom = state.deputiesOnly ? 6 : 3;
  let html = '';
  for (let i = 0; i < 14; i++) {
    html += '<tr>';
    for (let c = 0; c < widths.length; c++) {
      const align = c >= rightFrom ? ' style="text-align:right"' : '';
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
          <td colspan="${getVisibleColumnCount()}" class="empty-state">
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
  let baseRows;

  if (!state.mergeByCitizenId) {
    baseRows = state.rawRows;
  } else {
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

    baseRows = Array.from(byId.values());
    baseRows.sort((a, b) => b.durationSeconds - a.durationSeconds);
    baseRows.forEach((item, idx) => {
      item.rank = idx + 1;
      item.durationFormatted = formatDuration(item.durationSeconds);
      item.avgShiftSeconds = item.recordCount > 0 ? Math.round(item.durationSeconds / item.recordCount) : 0;
    });
  }

  if (!state.deputiesOnly) {
    return baseRows;
  }

  if (!state.deputiesLoaded || !state.deputyIndex) {
    return [];
  }

  const deputyRows = [];
  for (const row of baseRows) {
    const match = findDeputyForRow(row);
    if (!match) continue;
    const dep = match.deputy;
    if (!deputyMatchesSubfilters(dep)) continue;

    let playerName = row.playerName;
    let aliases = row.aliases ? row.aliases.slice() : [];

    // When merged by Citizen ID, promote the matched current roster name over an older alias
    if (state.mergeByCitizenId && match.matchedName && match.matchedName !== playerName) {
      aliases = aliases.filter(a => a !== match.matchedName);
      if (playerName && !aliases.includes(playerName)) {
        aliases.unshift(playerName);
      }
      playerName = match.matchedName;
    }

    deputyRows.push({
      rank: 0,
      citizenId: row.citizenId,
      playerName,
      aliases,
      recordCount: row.recordCount,
      durationSeconds: row.durationSeconds,
      durationFormatted: row.durationFormatted,
      avgShiftSeconds: row.avgShiftSeconds,
      badge: dep.badge,
      deputyName: dep.name,
      deputyRank: dep.rank,
      deputyRankOrder: dep._rankOrder,
      station: dep.station,
      deputyMatchKind: match.kind,
    });
  }

  deputyRows.sort((a, b) => b.durationSeconds - a.durationSeconds);
  deputyRows.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return deputyRows;
}

function recomputeAndRender() {
  const sourceRows = buildActiveDataset();
  state.activeRows = sourceRows;
  const query = state.search.trim().toLowerCase();
  const terms = query ? query.split(/\s+/).filter(Boolean) : [];

  let rows = sourceRows;
  if (terms.length) {
    rows = sourceRows.filter(row => {
      const parts = [row.citizenId, row.playerName, ...(row.aliases || [])];
      if (state.deputiesOnly) {
        parts.push(row.badge, row.deputyName, row.deputyRank, row.station);
      }
      const haystack = parts.filter(Boolean).join(' ').toLowerCase();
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
  const isSearchFiltered = state.search.trim().length > 0;
  const totalSec = filteredRows.reduce((acc, r) => acc + r.durationSeconds, 0);
  const totalRec = filteredRows.reduce((acc, r) => acc + r.recordCount, 0);
  const count = filteredRows.length;
  const avgSec = count > 0 ? Math.round(totalSec / count) : 0;
  const avgShifts = count > 0 ? (totalRec / count).toFixed(1) : '0';

  if (dom.kpiOfficersLbl) {
    dom.kpiOfficersLbl.textContent = state.deputiesOnly ? 'DEPUTIES' : 'ROSTER';
  }

  dom.kpiOfficers.textContent = isSearchFiltered
    ? `${formatNumber(count)}/${formatNumber(allRows.length)}`
    : formatNumber(count);

  if (state.deputiesOnly) {
    if (!state.deputiesLoaded) {
      dom.kpiOfficersSub.textContent = 'loading…';
      dom.kpiOfficersSub.title = '';
    } else if (isSearchFiltered) {
      dom.kpiOfficersSub.textContent = 'matched';
      dom.kpiOfficersSub.title = '';
    } else {
      const expected = getExpectedDeputyRosterCount();
      dom.kpiOfficersSub.textContent = `of ${formatNumber(expected)} roster`;
      const uniqueIds = new Set(filteredRows.map(r => r.citizenId).filter(Boolean)).size;
      dom.kpiOfficersSub.title = `${formatNumber(uniqueIds)} unique Citizen IDs active out of ${formatNumber(expected)} in deputies.json`;
    }
  } else if (state.mergeByCitizenId) {
    dom.kpiOfficersSub.textContent = isSearchFiltered ? 'matched IDs' : 'merged IDs';
    dom.kpiOfficersSub.title = '';
  } else {
    const uniqueCount = state.meta?.uniqueCitizenIds ?? count;
    dom.kpiOfficersSub.textContent = isSearchFiltered
      ? 'matched'
      : `${formatNumber(uniqueCount)} unique`;
    dom.kpiOfficersSub.title = '';
  }

  dom.kpiTotalDuration.textContent = formatDuration(totalSec);
  dom.kpiTotalHoursSub.textContent = `${(totalSec / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 })}h`;

  dom.kpiTotalRecords.textContent = formatNumber(totalRec);
  dom.kpiAvgShiftsSub.textContent = `${avgShifts}/${state.deputiesOnly ? 'deputy' : 'officer'}`;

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
  badge: 'badge',
  citizenId: 'id',
  playerName: 'name',
  deputyRankOrder: 'dept rank',
  station: 'station',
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
  const colSpan = getVisibleColumnCount();

  if (state.deputiesOnly && !state.deputiesLoaded && !state.deputiesLoadError) {
    dom.resultSummary.textContent = 'Loading deputies roster…';
    renderSkeletonRows();
    return;
  }

  if (rows.length === 0) {
    if (query) {
      const entity = state.deputiesOnly ? 'deputies' : 'officers';
      const hint = state.deputiesOnly
        ? 'Try a badge number, Citizen ID, name, rank, or station.'
        : 'Try a partial Citizen ID or another part of the player name.';
      dom.resultSummary.textContent = `0 matches for "${query}"`;
      dom.tableBody.innerHTML = `
        <tr>
          <td colspan="${colSpan}" class="empty-state">
            <h3>No ${entity} match "${escapeHtml(query)}"</h3>
            <p>${hint}</p>
            <button type="button" class="adm-act" id="inlineClearSearchBtn">Clear search</button>
          </td>
        </tr>`;
      document.getElementById('inlineClearSearchBtn')?.addEventListener('click', clearSearch);
    } else if (state.deputiesOnly && state.rawRows.length > 0) {
      const hasSubfilter = Boolean(state.deputyStation || state.deputyRank);
      dom.resultSummary.textContent = '0 matching deputies in range';
      dom.tableBody.innerHTML = `
        <tr>
          <td colspan="${colSpan}" class="empty-state">
            <h3>No matching deputies in this date range</h3>
            <p>${hasSubfilter ? 'No deputies matching the selected station/rank clocked in during these dates.' : 'No deputies from deputies.json clocked in during the selected dates.'}</p>
            <div class="empty-actions">
              ${hasSubfilter ? '<button type="button" class="adm-act" id="inlineResetDeputySubBtn">All Stations &amp; Ranks</button>' : ''}
              <button type="button" class="adm-act" id="inlineShowAllPoliceBtn">Show All Police</button>
              ${state.preset !== 'all' ? '<button type="button" class="btn-primary" id="inlineAllTimeBtn">View All Time</button>' : ''}
            </div>
          </td>
        </tr>`;
      document.getElementById('inlineResetDeputySubBtn')?.addEventListener('click', () => {
        state.deputyStation = '';
        state.deputyRank = '';
        dom.stationFilterSelect.value = '';
        dom.rankFilterSelect.value = '';
        state.page = 1;
        syncDeputyControls();
        recomputeAndRender();
      });
      document.getElementById('inlineShowAllPoliceBtn')?.addEventListener('click', () => {
        setDeputiesOnly(false);
      });
      document.getElementById('inlineAllTimeBtn')?.addEventListener('click', () => selectPreset('all'));
    } else {
      dom.resultSummary.textContent = '0 rows in range';
      dom.tableBody.innerHTML = `
        <tr>
          <td colspan="${colSpan}" class="empty-state">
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

  const noun = state.deputiesOnly ? 'deputies' : 'rows';
  dom.resultSummary.textContent = query
    ? `${formatNumber(startIdx + 1)}–${formatNumber(endIdx)} of ${formatNumber(rows.length)} matched (total ${formatNumber(allRows.length)} ${noun})`
    : `${formatNumber(startIdx + 1)}–${formatNumber(endIdx)} of ${formatNumber(rows.length)} ${noun}`;

  const showDeputyCols = state.deputiesOnly;
  const showAdminCol = state.adminUnlocked;
  const htmlParts = new Array(pageRows.length);

  for (let i = 0; i < pageRows.length; i++) {
    const row = pageRows[i];
    const pct = Math.max(1, Math.min(100, Math.round((row.durationSeconds / maxDuration) * 100)));
    const rankClass = row.rank <= 3 ? ` rank-${row.rank}` : '';
    const hoursTooltip = `${(row.durationSeconds / 3600).toFixed(2)} hrs (${formatNumber(row.durationSeconds)}s)`;

    const tagParts = [];
    if (
      showDeputyCols &&
      row.deputyMatchKind &&
      row.deputyMatchKind !== 'exact' &&
      row.deputyName &&
      normalizeName(row.deputyName) !== normalizeName(row.playerName)
    ) {
      tagParts.push(`<span class="alias-tag roster-tag" title="Matched to deputies.json roster entry">roster: ${highlightMatch(row.deputyName, query)}</span>`);
    }
    if (row.aliases && row.aliases.length > 0) {
      for (const a of row.aliases) {
        tagParts.push(`<span class="alias-tag">aka ${highlightMatch(a, query)}</span>`);
      }
    }
    const aliasHtml = tagParts.length ? `<div class="alias-list">${tagParts.join('')}</div>` : '';

    const badgeTd = showDeputyCols
      ? `<td class="col-badge"><span class="badge-pill" title="${escapeHtml(`${row.deputyName || ''} · ${row.deputyRank || ''}`)}">${highlightMatch(row.badge || '—', query)}</span></td>`
      : '';

    const deputyMetaTds = showDeputyCols
      ? `
        <td class="col-dep-rank">
          <span class="dep-rank-text${(row.deputyRankOrder ?? 99) <= 7 ? ' dep-rank-cmd' : ''}">${highlightMatch(row.deputyRank || '—', query)}</span>
        </td>
        <td class="col-station" title="${escapeHtml(row.station || '')}">
          <span class="station-text">${highlightMatch(row.station || '—', query)}</span>
        </td>`
      : '';

    let actionTd = '';
    if (showAdminCol) {
      let existingBadge = showDeputyCols ? row.badge : '';
      let existingTooltip = showDeputyCols ? `Edit deputy #${row.badge}` : '';
      if (!showDeputyCols && state.deputiesLoaded) {
        const depMatch = findDeputyForRow(row);
        if (depMatch) {
          existingBadge = depMatch.deputy.badge;
          existingTooltip = `Edit deputy #${depMatch.deputy.badge} (${depMatch.deputy.rank})`;
        }
      }
      if (existingBadge) {
        actionTd = `
          <td class="col-actions">
            <button type="button" class="adm-act row-edit-btn" data-edit-badge="${escapeHtml(existingBadge)}" title="${escapeHtml(existingTooltip)}">Edit</button>
          </td>`;
      } else {
        actionTd = `
          <td class="col-actions">
            <button type="button" class="adm-act row-add-btn" data-add-name="${escapeHtml(row.playerName)}" title="Add ${escapeHtml(row.playerName)} to deputies.json">+ Deputy</button>
          </td>`;
      }
    }

    htmlParts[i] = `
      <tr>
        <td class="col-rank">
          <span class="rank-badge${rankClass}">${row.rank}</span>
        </td>
        ${badgeTd}
        <td class="col-cid">
          <button type="button" class="cid-btn" data-copy="${escapeHtml(row.citizenId)}" title="Click to copy Citizen ID">
            ${highlightMatch(row.citizenId || '—', query)}
          </button>
        </td>
        <td class="col-name">
          <div class="player-name">${highlightMatch(row.playerName || '—', query)}</div>
          ${aliasHtml}
        </td>
        ${deputyMetaTds}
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
        ${actionTd}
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

function syncDeputyControls() {
  const on = state.deputiesOnly;
  if (dom.deputiesOnlyToggle) {
    dom.deputiesOnlyToggle.checked = on;
  }
  if (dom.deputySubfilters) {
    dom.deputySubfilters.hidden = !on || !state.deputiesLoaded;
  }
  if (dom.stationFilterSelect) {
    dom.stationFilterSelect.classList.toggle('filter-active', on && Boolean(state.deputyStation));
  }
  if (dom.rankFilterSelect) {
    dom.rankFilterSelect.classList.toggle('filter-active', on && Boolean(state.deputyRank));
  }
  if (dom.dutyTable) {
    dom.dutyTable.classList.toggle('deputies-mode', on);
    dom.dutyTable.querySelectorAll('thead th.col-deputy-only').forEach(th => {
      th.hidden = !on;
    });
  }
  if (dom.searchInput) {
    dom.searchInput.placeholder = on
      ? 'Search Badge, Citizen ID, Name, Rank, or Station…'
      : 'Search Citizen ID or Player Name…';
  }
}

function resetDeputySortIfNeeded() {
  if (['badge', 'deputyRankOrder', 'station'].includes(state.sortBy)) {
    state.sortBy = 'durationSeconds';
    state.sortDir = 'desc';
  }
}

function setDeputiesOnly(enabled) {
  state.deputiesOnly = Boolean(enabled);
  if (!state.deputiesOnly) {
    state.deputyStation = '';
    state.deputyRank = '';
    if (dom.stationFilterSelect) dom.stationFilterSelect.value = '';
    if (dom.rankFilterSelect) dom.rankFilterSelect.value = '';
    resetDeputySortIfNeeded();
  }
  state.page = 1;
  syncDeputyControls();
  recomputeAndRender();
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

const ASC_DEFAULT_SORT_FIELDS = new Set([
  'citizenId',
  'playerName',
  'rank',
  'badge',
  'deputyRankOrder',
  'station',
]);

function toggleSort(column) {
  if (state.sortBy === column) {
    state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
  } else {
    state.sortBy = column;
    state.sortDir = ASC_DEFAULT_SORT_FIELDS.has(column) ? 'asc' : 'desc';
  }
  state.page = 1;
  recomputeAndRender();
}

function goToPage(nextPage) {
  const totalPages = getTotalPages();
  state.page = Math.max(1, Math.min(totalPages, nextPage));
  renderTable(state.activeRows);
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
  const scopeSlug = state.deputiesOnly ? '_deputies' : '';
  const filename = `absensi-ime-police${scopeSlug}_${rangeSlug}.${format}`;

  let blob;
  if (format === 'json') {
    const cleanRows = state.deputiesOnly
      ? rows.map(r => ({
          rank: r.rank,
          badge: r.badge,
          citizenId: r.citizenId,
          playerName: r.playerName,
          deputyName: r.deputyName,
          deputyRank: r.deputyRank,
          station: r.station,
          ...(r.aliases?.length ? { aliases: r.aliases } : {}),
          recordCount: r.recordCount,
          durationSeconds: r.durationSeconds,
          durationFormatted: r.durationFormatted,
          avgShiftSeconds: r.avgShiftSeconds,
        }))
      : rows;

    const doc = {
      exportedAt: new Date().toISOString(),
      filter: {
        startDate: state.startDate || null,
        endDate: state.endDate || null,
        search: state.search.trim() || null,
        deputiesOnly: state.deputiesOnly,
        ...(state.deputiesOnly
          ? {
              station: state.deputyStation === COMMAND_STATION_VALUE
                ? 'All Command & Bureaus'
                : (state.deputyStation || null),
              rank: state.deputyRank || null,
            }
          : {}),
        mergedByCitizenId: state.mergeByCitizenId,
        sortBy: state.sortBy,
        sortDir: state.sortDir,
      },
      count: cleanRows.length,
      rows: cleanRows,
    };
    blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json;charset=utf-8' });
  } else {
    const csvEscape = val => {
      const s = String(val ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = state.deputiesOnly
      ? ['#', 'Badge', 'Citizen ID', 'Player Name', 'Rank', 'Station', 'Shifts', 'Duty Duration', 'Duty Duration (Seconds)', 'Avg Shift (Seconds)']
      : ['Rank', 'Citizen ID', 'Player Name', 'Shifts', 'Duty Duration', 'Duty Duration (Seconds)', 'Avg Shift (Seconds)'];
    const lines = [header.join(',')];
    for (const r of rows) {
      const cols = state.deputiesOnly
        ? [
            r.rank,
            r.badge,
            r.citizenId,
            r.playerName,
            r.deputyRank,
            r.station,
            r.recordCount,
            r.durationFormatted,
            r.durationSeconds,
            r.avgShiftSeconds,
          ]
        : [
            r.rank,
            r.citizenId,
            r.playerName,
            r.recordCount,
            r.durationFormatted,
            r.durationSeconds,
            r.avgShiftSeconds,
          ];
      lines.push(cols.map(csvEscape).join(','));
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
// Manage Deputies Modal & Add / Edit Form
// ---------------------------------------------------------------------------

function openRosterModal() {
  if (!dom.rosterModal) return;
  state.rosterDeleteConfirmBadge = '';
  if (state.adminConfigured) {
    hideUnlockError();
  }
  syncAdminUi();
  dom.rosterModal.hidden = false;
  renderRosterList();
  if (!state.adminUnlocked && state.adminConfigured) {
    dom.adminPasswordInput?.focus();
  } else {
    dom.rosterSearchInput?.focus();
  }
}

function closeRosterModal() {
  if (!dom.rosterModal) return;
  dom.rosterModal.hidden = true;
  state.rosterDeleteConfirmBadge = '';
}

function renderRosterList() {
  if (!dom.rosterList) return;
  const all = state.deputyIndex?.prepared || [];
  const query = state.rosterSearch.trim();
  const terms = query ? query.toLowerCase().split(/\s+/).filter(Boolean) : [];

  const matched = terms.length
    ? all.filter(dep => {
        const hay = `${dep.badge} ${dep.name} ${dep.rank} ${dep.station}`.toLowerCase();
        return terms.every(t => hay.includes(t));
      })
    : all;

  if (dom.rosterModalCount) {
    dom.rosterModalCount.textContent = terms.length
      ? `${formatNumber(matched.length)}/${formatNumber(all.length)}`
      : `${formatNumber(all.length)} deputies`;
  }

  if (!state.deputiesLoaded) {
    dom.rosterList.innerHTML = '<div class="roster-empty">Loading deputies.json…</div>';
    return;
  }

  if (!matched.length) {
    dom.rosterList.innerHTML = query
      ? `<div class="roster-empty">No deputies match "${escapeHtml(query)}".</div>`
      : '<div class="roster-empty">No deputies in roster yet.</div>';
    return;
  }

  const unlocked = state.adminUnlocked;
  const html = new Array(matched.length);

  for (let i = 0; i < matched.length; i++) {
    const dep = matched[i];
    const armed = unlocked && state.rosterDeleteConfirmBadge === dep.badge;
    const actionsHtml = unlocked
      ? `
        <div class="roster-item-actions">
          <button type="button" class="adm-act roster-edit-btn" data-badge="${escapeHtml(dep.badge)}">Edit</button>
          <button type="button" class="adm-act roster-del-btn${armed ? ' is-armed' : ''}" data-badge="${escapeHtml(dep.badge)}" data-name="${escapeHtml(dep.name)}" title="${armed ? 'Click again to confirm removal' : 'Remove deputy'}">${armed ? 'Confirm?' : '✕'}</button>
        </div>`
      : '';

    html[i] = `
      <div class="roster-item">
        <span class="badge-pill">${highlightMatch(dep.badge || '—', query)}</span>
        <div class="roster-item-info">
          <div class="roster-item-name">${highlightMatch(dep.name, query)}</div>
          <div class="roster-item-meta">
            <span>${highlightMatch(dep.rank || '—', query)}</span>
            <span class="roster-sep" aria-hidden="true">·</span>
            <span>${highlightMatch(dep.station || '—', query)}</span>
          </div>
        </div>
        ${actionsHtml}
      </div>`;
  }

  dom.rosterList.innerHTML = html.join('');
}

function showDeputyFormError(msg) {
  if (!dom.deputyFormError) return;
  dom.deputyFormError.textContent = msg;
  dom.deputyFormError.hidden = false;
}

function hideDeputyFormError() {
  if (!dom.deputyFormError) return;
  dom.deputyFormError.textContent = '';
  dom.deputyFormError.hidden = true;
}

function setDeputyFormBusy(busy) {
  state.formBusy = busy;
  if (dom.depSaveBtn) {
    dom.depSaveBtn.disabled = busy;
    dom.depSaveBtn.textContent = busy
      ? 'Saving…'
      : (state.formMode === 'edit' ? 'Save Changes' : 'Add Deputy');
  }
  if (dom.depDeleteBtn) {
    dom.depDeleteBtn.disabled = busy;
  }
  if (dom.depCancelBtn) {
    dom.depCancelBtn.disabled = busy;
  }
}

function openDeputyFormModal(mode, data = {}) {
  if (!state.adminUnlocked) {
    openRosterModal();
    return;
  }
  if (!dom.deputyFormModal) return;

  state.formMode = mode === 'edit' ? 'edit' : 'add';
  state.formOriginalBadge = mode === 'edit' ? String(data.badge || '') : '';
  state.formOriginalName = mode === 'edit' ? String(data.name || '') : '';
  state.deleteConfirmArmed = false;

  hideDeputyFormError();

  if (dom.deputyFormTitle) {
    dom.deputyFormTitle.textContent = state.formMode === 'edit'
      ? `Edit Deputy — #${state.formOriginalBadge}`
      : 'Add Deputy';
  }

  if (dom.depBadgeInput) dom.depBadgeInput.value = data.badge || '';
  if (dom.depNameInput) dom.depNameInput.value = data.name || '';
  if (dom.depRankInput) dom.depRankInput.value = data.rank || '';
  if (dom.depStationInput) dom.depStationInput.value = data.station || '';

  if (dom.depDeleteBtn) {
    dom.depDeleteBtn.hidden = state.formMode !== 'edit';
    dom.depDeleteBtn.textContent = 'Remove';
    dom.depDeleteBtn.classList.remove('is-armed');
  }

  setDeputyFormBusy(false);
  dom.deputyFormModal.hidden = false;

  if (state.formMode === 'add') {
    dom.depBadgeInput?.focus();
  } else {
    dom.depRankInput?.focus();
    dom.depRankInput?.select();
  }
}

function closeDeputyFormModal() {
  if (!dom.deputyFormModal) return;
  dom.deputyFormModal.hidden = true;
  state.deleteConfirmArmed = false;
  hideDeputyFormError();
}

async function submitDeputyForm() {
  if (state.formBusy) return;

  const badge = (dom.depBadgeInput?.value || '').trim();
  const name = (dom.depNameInput?.value || '').trim();
  const rank = (dom.depRankInput?.value || '').trim();
  const station = (dom.depStationInput?.value || '').trim();

  if (!badge || !name || !rank || !station) {
    showDeputyFormError('Badge, full name, rank, and station are all required.');
    if (!badge) dom.depBadgeInput?.focus();
    else if (!name) dom.depNameInput?.focus();
    else if (!rank) dom.depRankInput?.focus();
    else dom.depStationInput?.focus();
    return;
  }

  hideDeputyFormError();
  setDeputyFormBusy(true);

  try {
    const payload = state.formMode === 'edit'
      ? {
          action: 'update',
          originalBadge: state.formOriginalBadge,
          originalName: state.formOriginalName,
          badge,
          name,
          rank,
          station,
        }
      : {
          action: 'add',
          badge,
          name,
          rank,
          station,
        };

    const data = await postDeputiesApi(payload);
    if (Array.isArray(data.deputies)) {
      applyDeputiesList(data.deputies);
    }
    closeDeputyFormModal();
    showToast(state.formMode === 'edit' ? `Updated #${badge} ${name}` : `Added #${badge} ${name}`);
  } catch (err) {
    if (err.status === 401) {
      closeDeputyFormModal();
      openRosterModal();
      showUnlockError(err.message || 'Session expired. Please unlock again.');
      return;
    }
    showDeputyFormError(err.message || 'Failed to save deputy.');
  } finally {
    setDeputyFormBusy(false);
  }
}

async function deleteDeputyEntry(badge, name, { fromForm = false } = {}) {
  if (state.formBusy) return;
  if (fromForm) {
    hideDeputyFormError();
    setDeputyFormBusy(true);
  }

  try {
    const data = await postDeputiesApi({ action: 'delete', badge, name });
    state.rosterDeleteConfirmBadge = '';
    if (Array.isArray(data.deputies)) {
      applyDeputiesList(data.deputies);
    }
    if (fromForm) {
      closeDeputyFormModal();
    }
    showToast(`Removed #${badge} ${name}`);
  } catch (err) {
    if (err.status === 401) {
      closeDeputyFormModal();
      openRosterModal();
      showUnlockError(err.message || 'Session expired. Please unlock again.');
      return;
    }
    if (fromForm) {
      showDeputyFormError(err.message || 'Failed to remove deputy.');
    } else {
      showToast(err.message || 'Failed to remove deputy.');
    }
  } finally {
    if (fromForm) {
      setDeputyFormBusy(false);
    }
  }
}

function isAnyModalOpen() {
  return Boolean(
    (dom.deputyFormModal && !dom.deputyFormModal.hidden) ||
    (dom.rosterModal && !dom.rosterModal.hidden) ||
    (dom.aboutModal && !dom.aboutModal.hidden)
  );
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------

function bindEvents() {
  dom.themeToggleBtn.addEventListener('click', toggleTheme);
  dom.manageDeputiesBtn?.addEventListener('click', openRosterModal);
  dom.quickAddDeputyBtn?.addEventListener('click', () => openDeputyFormModal('add'));

  dom.refreshBtn.addEventListener('click', () => {
    state.cache.clear();
    fetchDeputies();
    fetchTopDonators({ forceRefresh: true });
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

  // Deputies filter & sub-filters
  dom.deputiesOnlyToggle?.addEventListener('change', () => {
    setDeputiesOnly(dom.deputiesOnlyToggle.checked);
  });

  dom.stationFilterSelect?.addEventListener('change', () => {
    state.deputyStation = dom.stationFilterSelect.value;
    state.page = 1;
    syncDeputyControls();
    recomputeAndRender();
  });

  dom.rankFilterSelect?.addEventListener('change', () => {
    state.deputyRank = dom.rankFilterSelect.value;
    state.page = 1;
    syncDeputyControls();
    recomputeAndRender();
  });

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
    renderTable(state.activeRows);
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

  // Table row interactions: copy Citizen ID, quick Edit deputy, quick + Deputy
  dom.tableBody.addEventListener('click', async e => {
    const editBtn = e.target.closest('.row-edit-btn');
    if (editBtn) {
      const dep = findDeputyByBadge(editBtn.dataset.editBadge);
      if (dep) openDeputyFormModal('edit', dep);
      return;
    }

    const addBtn = e.target.closest('.row-add-btn');
    if (addBtn) {
      openDeputyFormModal('add', { name: addBtn.dataset.addName || '' });
      return;
    }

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

  // Manage Deputies modal
  dom.closeRosterModalBtn?.addEventListener('click', closeRosterModal);
  dom.rosterModal?.addEventListener('click', e => {
    if (e.target === dom.rosterModal) closeRosterModal();
  });

  dom.adminUnlockForm?.addEventListener('submit', e => {
    e.preventDefault();
    unlockAdminMode(dom.adminPasswordInput?.value || '');
  });

  dom.lockAdminBtn?.addEventListener('click', () => lockAdminMode());

  dom.rosterSearchInput?.addEventListener('input', () => {
    state.rosterSearch = dom.rosterSearchInput.value;
    state.rosterDeleteConfirmBadge = '';
    renderRosterList();
  });

  dom.rosterAddBtn?.addEventListener('click', () => openDeputyFormModal('add'));

  dom.rosterList?.addEventListener('click', e => {
    const editBtn = e.target.closest('.roster-edit-btn');
    if (editBtn) {
      state.rosterDeleteConfirmBadge = '';
      const dep = findDeputyByBadge(editBtn.dataset.badge);
      if (dep) openDeputyFormModal('edit', dep);
      return;
    }

    const delBtn = e.target.closest('.roster-del-btn');
    if (delBtn) {
      const badge = delBtn.dataset.badge || '';
      const name = delBtn.dataset.name || '';
      if (state.rosterDeleteConfirmBadge === badge) {
        deleteDeputyEntry(badge, name, { fromForm: false });
      } else {
        state.rosterDeleteConfirmBadge = badge;
        renderRosterList();
      }
    }
  });

  // Add / Edit Deputy Form modal
  dom.closeDeputyFormBtn?.addEventListener('click', closeDeputyFormModal);
  dom.depCancelBtn?.addEventListener('click', closeDeputyFormModal);
  dom.deputyFormModal?.addEventListener('click', e => {
    if (e.target === dom.deputyFormModal && !state.formBusy) closeDeputyFormModal();
  });

  dom.deputyForm?.addEventListener('submit', e => {
    e.preventDefault();
    submitDeputyForm();
  });

  dom.depDeleteBtn?.addEventListener('click', () => {
    if (state.formBusy) return;
    if (!state.deleteConfirmArmed) {
      state.deleteConfirmArmed = true;
      dom.depDeleteBtn.textContent = 'Confirm Remove?';
      dom.depDeleteBtn.classList.add('is-armed');
      return;
    }
    deleteDeputyEntry(state.formOriginalBadge, state.formOriginalName, { fromForm: true });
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
    if (e.key === 'Escape') {
      if (dom.deputyFormModal && !dom.deputyFormModal.hidden) {
        if (!state.formBusy) closeDeputyFormModal();
        return;
      }
      if (dom.rosterModal && !dom.rosterModal.hidden) {
        closeRosterModal();
        return;
      }
      if (!dom.aboutModal.hidden) {
        closeAboutModal();
        return;
      }
      if (document.activeElement === dom.searchInput && dom.searchInput.value) {
        e.preventDefault();
        clearSearch();
      }
      return;
    }
    if (
      e.key === '/' &&
      !isAnyModalOpen() &&
      document.activeElement !== dom.searchInput &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
    ) {
      e.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
    }
  });
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

initTheme();
restoreStateFromUrl();
syncAdminUi();
bindEvents();
fetchTopDonators();
fetchDeputies();
fetchDutyData();
