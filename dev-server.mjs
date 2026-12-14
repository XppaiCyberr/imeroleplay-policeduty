/**
 * DutyPolice — Local Dev Server (Zero dependencies, Node.js 18+)
 *
 * Mirrors `api/duty.php` locally so you can test the full Vanilla JS + PHP app
 * with `pnpm dev` even without PHP/XAMPP installed. On Hostinger, Apache/LiteSpeed
 * executes `api/duty.php` natively and ignores this file.
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const DEPUTIES_PATH = path.join(__dirname, 'deputies.json');

const LOOKER = {
  appName: 'ABSENSI IME POLICE',
  endpoint: 'https://datastudio.google.com/batchedDataV2',
  reportId: '12f2750f-a5f9-4515-a89c-8d1c29bf7b86',
  pageSlug: 'ZXKFG',
  pageId: '89889547',
  componentId: 'cd-bpm2hca39d',
  datasourceId: '9246b2fd-c178-4ef5-8e48-68d7d183eebf',
  pageSize: 2000,
  maxPages: 20,
  cacheTtlMs: 120_000,
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const BAGIBAGI = {
  endpoint: 'https://bagibagi.co/api/partnerintegration/top-donator/streamkey',
  donateUrl: 'https://bagibagi.co/xppaicyberr',
  cacheTtlMs: 120_000,
};

let donatorsCache = null;

async function extractPhpConfigString(filePath, key) {
  try {
    const src = await fs.readFile(filePath, 'utf8');
    const re = new RegExp(`['"]${key}['"]\\s*=>\\s*(?:getenv\\([^)]*\\)\\s*\\?:\\s*)?(['"])([^'"]*)\\1`);
    const m = re.exec(src);
    return m ? m[2] : '';
  } catch {
    return '';
  }
}

async function resolveBagibagiStreamkey() {
  if (process.env.DUTYPOLICE_BAGIBAGI_STREAMKEY) {
    return process.env.DUTYPOLICE_BAGIBAGI_STREAMKEY;
  }
  const fromLocal = await extractPhpConfigString(path.join(__dirname, 'config.local.php'), 'streamkey');
  if (fromLocal) return fromLocal;
  const fromConfig = await extractPhpConfigString(path.join(__dirname, 'config.php'), 'streamkey');
  return fromConfig || '';
}

async function handleDonatorsApi(req, res, urlObj) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
    return;
  }

  const streamkey = await resolveBagibagiStreamkey();
  if (!streamkey) {
    sendJson(res, 200, {
      ok: true,
      meta: { donateUrl: BAGIBAGI.donateUrl, count: 0, totalAmount: 0, cached: false, cacheAgeSec: 0 },
      donators: [],
    });
    return;
  }

  const refresh = ['1', 'true'].includes((urlObj.searchParams.get('refresh') || '').toLowerCase());
  if (!refresh && donatorsCache && (Date.now() - donatorsCache.savedAt) < BAGIBAGI.cacheTtlMs) {
    const payload = structuredClone(donatorsCache.data);
    payload.meta.cached = true;
    payload.meta.cacheAgeSec = Math.floor((Date.now() - donatorsCache.savedAt) / 1000);
    sendJson(res, 200, payload, { 'X-Cache': 'HIT', 'Cache-Control': 'private, max-age=30' });
    return;
  }

  try {
    const sep = BAGIBAGI.endpoint.includes('?') ? '&' : '?';
    const upstreamUrl = `${BAGIBAGI.endpoint}${sep}streamkey=${encodeURIComponent(streamkey)}`;
    const upstreamRes = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json, text/plain, */*', 'User-Agent': 'DutyPolice/1.0' },
    });
    if (!upstreamRes.ok) {
      throw new Error(`BagiBagi API returned HTTP ${upstreamRes.status}.`);
    }
    const json = await upstreamRes.json();
    if (!json || !json.success || !Array.isArray(json.data)) {
      throw new Error('Unexpected response from BagiBagi API.');
    }

    const donators = json.data
      .filter(item => item && typeof item === 'object' && Math.round(Number(item.amount || 0)) > 0)
      .map(item => ({
        rank: 0,
        name: String(item.userName || '').trim() || 'Anonymous',
        amount: Math.round(Number(item.amount || 0)),
        isVerified: Boolean(item.isVerified),
        isAnonymous: Boolean(item.isAnonymous),
      }))
      .sort((a, b) => b.amount - a.amount)
      .map((d, idx) => ({ ...d, rank: idx + 1 }));

    const totalAmount = donators.reduce((sum, d) => sum + d.amount, 0);
    const payload = {
      ok: true,
      meta: {
        donateUrl: BAGIBAGI.donateUrl,
        count: donators.length,
        totalAmount,
        fetchedAtIso: new Date().toISOString(),
        cached: false,
        cacheAgeSec: 0,
      },
      donators,
    };

    donatorsCache = { savedAt: Date.now(), data: structuredClone(payload) };
    sendJson(res, 200, payload, {
      'X-Cache': 'MISS',
      'Cache-Control': refresh ? 'no-store' : 'private, max-age=30',
    });
  } catch (err) {
    if (donatorsCache) {
      const stale = structuredClone(donatorsCache.data);
      stale.meta.cached = true;
      stale.meta.stale = true;
      stale.meta.cacheAgeSec = Math.floor((Date.now() - donatorsCache.savedAt) / 1000);
      sendJson(res, 200, stale, { 'X-Cache': 'HIT', 'Cache-Control': 'private, max-age=15' });
      return;
    }
    sendJson(res, 502, { ok: false, error: err.message || 'Failed to fetch top donators.' });
  }
}

const BLOCKED_STATIC = new Set(['config.php', 'config.local.php', 'package.json', 'dev-server.mjs', 'README.md', '.htaccess', '.gitignore']);
const memoryCache = new Map();
let deputiesWriteChain = Promise.resolve();

async function extractPhpAdminPassword(filePath) {
  try {
    const src = await fs.readFile(filePath, 'utf8');
    // Match 'admin_password' => 'secret' or getenv(...) ?: 'secret'
    const m = /['"]admin_password['"]\s*=>\s*(?:getenv\([^)]*\)\s*\?:\s*)?(['"])([^'"]*)\1/.exec(src);
    return m ? m[2] : '';
  } catch {
    return '';
  }
}

async function resolveAdminPassword() {
  if (process.env.DUTYPOLICE_ADMIN_PASSWORD) {
    return { password: process.env.DUTYPOLICE_ADMIN_PASSWORD, source: 'env' };
  }
  const fromLocal = await extractPhpAdminPassword(path.join(__dirname, 'config.local.php'));
  if (fromLocal) return { password: fromLocal, source: 'config.local.php' };
  const fromConfig = await extractPhpAdminPassword(path.join(__dirname, 'config.php'));
  if (fromConfig) return { password: fromConfig, source: 'config.php' };

  const isLocalOnly = !process.env.PORT && (HOST === '127.0.0.1' || HOST === 'localhost');
  if (isLocalOnly) {
    return { password: 'admin', source: 'local-default' };
  }
  return { password: '', source: 'none' };
}

function timingSafeEqualsStr(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against dummy buffer to keep constant-ish timing
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeDeputyField(val) {
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  return String(val).replace(/[\x00-\x1F\x7F]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeNameKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function validateDeputyFields(input) {
  const badge = sanitizeDeputyField(input?.badge ?? '');
  const name = sanitizeDeputyField(input?.name ?? '');
  const rank = sanitizeDeputyField(input?.rank ?? '');
  const station = sanitizeDeputyField(input?.station ?? '');

  if (!badge || !name || !rank || !station) {
    const err = new Error('Badge, name, rank, and station are all required.');
    err.status = 400;
    throw err;
  }
  if (badge.length > 24) {
    const err = new Error('Badge must be 24 characters or fewer.');
    err.status = 400;
    throw err;
  }
  if (name.length > 100) {
    const err = new Error('Name must be 100 characters or fewer.');
    err.status = 400;
    throw err;
  }
  if (rank.length > 80) {
    const err = new Error('Rank must be 80 characters or fewer.');
    err.status = 400;
    throw err;
  }
  if (station.length > 100) {
    const err = new Error('Station must be 100 characters or fewer.');
    err.status = 400;
    throw err;
  }
  return { badge, name, rank, station };
}

async function readDeputiesList() {
  try {
    const raw = await fs.readFile(DEPUTIES_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('deputies.json must be a JSON array.');
    return parsed
      .filter(item => item && typeof item === 'object')
      .map(item => ({
        badge: sanitizeDeputyField(item.badge ?? ''),
        name: sanitizeDeputyField(item.name ?? ''),
        rank: sanitizeDeputyField(item.rank ?? ''),
        station: sanitizeDeputyField(item.station ?? ''),
      }));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function findDeputyIdx(deputies, badge, name) {
  if (badge) {
    const bl = badge.toLowerCase();
    const idx = deputies.findIndex(d => d.badge.toLowerCase() === bl);
    if (idx >= 0) return idx;
  }
  if (name) {
    const nk = normalizeNameKey(name);
    const idx = deputies.findIndex(d => normalizeNameKey(d.name) === nk);
    if (idx >= 0) return idx;
  }
  return -1;
}

function ensureNoDuplicateDeputy(deputies, entry, ignoreIdx) {
  const bl = entry.badge.toLowerCase();
  const nk = normalizeNameKey(entry.name);
  for (let i = 0; i < deputies.length; i++) {
    if (i === ignoreIdx) continue;
    const d = deputies[i];
    if (d.badge.toLowerCase() === bl) {
      const err = new Error(`Badge "${entry.badge}" is already assigned to ${d.name}.`);
      err.status = 409;
      throw err;
    }
    if (nk && normalizeNameKey(d.name) === nk) {
      const err = new Error(`Deputy "${d.name}" (badge ${d.badge}) already exists.`);
      err.status = 409;
      throw err;
    }
  }
}

function sortDeputiesList(deputies, rankOrder) {
  return deputies.slice().sort((a, b) => {
    const ra = rankOrder.has(a.rank) ? rankOrder.get(a.rank) : 9999;
    const rb = rankOrder.has(b.rank) ? rankOrder.get(b.rank) : 9999;
    if (ra !== rb) return ra - rb;
    const bc = a.badge.localeCompare(b.badge, undefined, { numeric: true, sensitivity: 'base' });
    if (bc !== 0) return bc;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

function formatDeputiesJson(deputies) {
  if (!deputies.length) return '[]\n';
  const lines = ['['];
  for (let i = 0; i < deputies.length; i++) {
    const d = deputies[i];
    if (i > 0 && deputies[i - 1].rank !== d.rank) {
      lines.push('');
    }
    const comma = i < deputies.length - 1 ? ',' : '';
    const obj = `{ "badge": ${JSON.stringify(d.badge)}, "name": ${JSON.stringify(d.name)}, "rank": ${JSON.stringify(d.rank)}, "station": ${JSON.stringify(d.station)} }`;
    lines.push(`  ${obj}${comma}`);
  }
  lines.push(']');
  return lines.join('\n') + '\n';
}

async function writeDeputiesList(deputies) {
  const content = formatDeputiesJson(deputies);
  const tmp = `${DEPUTIES_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, DEPUTIES_PATH);
}

async function readJsonBody(req, maxBytes = 65536) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Request body too large.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid JSON object');
    }
    return parsed;
  } catch {
    const err = new Error('Invalid JSON request body.');
    err.status = 400;
    throw err;
  }
}

async function handleDeputiesApi(req, res) {
  const noCacheHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, noCacheHeaders);
    res.end();
    return;
  }

  const { password: configuredPassword } = await resolveAdminPassword();

  if (req.method === 'GET') {
    try {
      const deputies = await readDeputiesList();
      const stat = await fs.stat(DEPUTIES_PATH).catch(() => null);
      sendJson(res, 200, {
        ok: true,
        count: deputies.length,
        updatedAtMs: stat ? Math.floor(stat.mtimeMs) : null,
        adminConfigured: Boolean(configuredPassword),
        deputies,
      }, noCacheHeaders);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message || 'Failed to read deputies.json.' }, noCacheHeaders);
    }
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET or POST.' }, noCacheHeaders);
    return;
  }

  if (!configuredPassword) {
    sendJson(res, 503, {
      ok: false,
      error: 'Admin editing is not configured. Set DUTYPOLICE_ADMIN_PASSWORD or admin_password in config.local.php.',
    }, noCacheHeaders);
    return;
  }

  const provided = String(req.headers['x-admin-password'] || '').trim();
  if (!provided || !timingSafeEqualsStr(provided, configuredPassword)) {
    await new Promise(r => setTimeout(r, 400));
    sendJson(res, 401, { ok: false, error: 'Invalid admin password.' }, noCacheHeaders);
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.status || 400, { ok: false, error: err.message }, noCacheHeaders);
    return;
  }

  const action = String(body.action || '').trim().toLowerCase();
  if (action === 'auth') {
    sendJson(res, 200, { ok: true, authenticated: true }, noCacheHeaders);
    return;
  }
  if (!['add', 'update', 'delete'].includes(action)) {
    sendJson(res, 400, { ok: false, error: 'Unsupported action. Use auth, add, update, or delete.' }, noCacheHeaders);
    return;
  }

  // Serialize writes to deputies.json
  let result;
  const task = deputiesWriteChain.then(async () => {
    let deputies = await readDeputiesList();
    const rankOrder = new Map();
    for (const d of deputies) {
      if (d.rank && !rankOrder.has(d.rank)) rankOrder.set(d.rank, rankOrder.size);
    }

    if (action === 'add') {
      const entry = validateDeputyFields(body);
      ensureNoDuplicateDeputy(deputies, entry, -1);
      if (!rankOrder.has(entry.rank)) rankOrder.set(entry.rank, rankOrder.size);
      deputies.push(entry);
      deputies = sortDeputiesList(deputies, rankOrder);
      await writeDeputiesList(deputies);
      const stat = await fs.stat(DEPUTIES_PATH);
      return { status: 201, data: { ok: true, deputy: entry, count: deputies.length, updatedAtMs: Math.floor(stat.mtimeMs), deputies } };
    }

    if (action === 'update') {
      const origBadge = sanitizeDeputyField(body.originalBadge ?? '');
      const origName = sanitizeDeputyField(body.originalName ?? '');
      const idx = findDeputyIdx(deputies, origBadge, origName);
      if (idx < 0) {
        const err = new Error('Target deputy not found in deputies.json.');
        err.status = 404;
        throw err;
      }
      const entry = validateDeputyFields(body);
      ensureNoDuplicateDeputy(deputies, entry, idx);
      if (!rankOrder.has(entry.rank)) rankOrder.set(entry.rank, rankOrder.size);
      deputies[idx] = entry;
      deputies = sortDeputiesList(deputies, rankOrder);
      await writeDeputiesList(deputies);
      const stat = await fs.stat(DEPUTIES_PATH);
      return { status: 200, data: { ok: true, deputy: entry, count: deputies.length, updatedAtMs: Math.floor(stat.mtimeMs), deputies } };
    }

    // delete
    const targetBadge = sanitizeDeputyField(body.badge ?? '');
    const targetName = sanitizeDeputyField(body.name ?? '');
    const idx = findDeputyIdx(deputies, targetBadge, targetName);
    if (idx < 0) {
      const err = new Error('Deputy not found in deputies.json.');
      err.status = 404;
      throw err;
    }
    const [removed] = deputies.splice(idx, 1);
    await writeDeputiesList(deputies);
    const stat = await fs.stat(DEPUTIES_PATH);
    return { status: 200, data: { ok: true, removed, count: deputies.length, updatedAtMs: Math.floor(stat.mtimeMs), deputies } };
  });

  deputiesWriteChain = task.catch(() => {});

  try {
    result = await task;
    sendJson(res, result.status, result.data, noCacheHeaders);
  } catch (err) {
    sendJson(res, err.status || 500, { ok: false, error: err.message || 'Failed to update deputies.json.' }, noCacheHeaders);
  }
}

function parseYmdToInt(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return y * 10000 + mo * 100 + d;
}

function formatDurationHms(totalSeconds) {
  const neg = totalSeconds < 0;
  const abs = Math.abs(Math.round(totalSeconds));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `${neg ? '-' : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function extractColumnValues(column, rowCount) {
  const nullSet = new Set((column?.nullIndex || []).map(Number));
  let rawValues = [];
  for (const key of ['stringColumn', 'longColumn', 'doubleColumn', 'booleanColumn', 'dateColumn', 'datetimeColumn']) {
    if (Array.isArray(column?.[key]?.values)) {
      rawValues = column[key].values;
      break;
    }
  }
  const isSparse = rawValues.length < rowCount && nullSet.size > 0;
  const out = [];
  let vIdx = 0;
  for (let i = 0; i < rowCount; i++) {
    if (nullSet.has(i)) {
      out.push(null);
      if (!isSparse) vIdx++;
    } else {
      out.push(rawValues[vIdx] ?? null);
      vIdx++;
    }
  }
  return out;
}

function buildLookerBody(startInt, endInt, startRow, rowsCount) {
  const dateRanges = startInt !== null && endInt !== null
    ? [{ startDate: startInt, endDate: endInt, dataSubsetNs: { datasetNs: 'd0', tableNs: 't0', contextNs: 'c0' } }]
    : [];

  return {
    dataRequest: [{
      requestContext: {
        reportContext: {
          reportId: LOOKER.reportId,
          pageId: LOOKER.pageId,
          mode: 1,
          componentId: LOOKER.componentId,
          displayType: 'simple-table',
        },
        requestMode: 0,
      },
      datasetSpec: {
        dataset: [{ datasourceId: LOOKER.datasourceId, revisionNumber: 0, parameterOverrides: [] }],
        queryFields: [
          { name: 'qt_hxl2hca39d', datasetNs: 'd0', tableNs: 't0', dataTransformation: { sourceFieldName: '_1504823539_' } },
          { name: 'qt_9lj62ea39d', datasetNs: 'd0', tableNs: 't0', dataTransformation: { sourceFieldName: '_n2129293206_' } },
          { name: 'qt_ixl2hca39d', datasetNs: 'd0', tableNs: 't0', dataTransformation: { sourceFieldName: 'datastudio_record_count_system_field_id_98323387' } },
          { name: 'qt_60dsvia39d', datasetNs: 'd0', tableNs: 't0', dataTransformation: { sourceFieldName: 'calc_jkz11aa39d', aggregation: 6 } },
        ],
        sortData: [{
          sortColumn: { name: 'qt_60dsvia39d', datasetNs: 'd0', tableNs: 't0', dataTransformation: { sourceFieldName: 'calc_jkz11aa39d', aggregation: 6 } },
          sortDir: 1,
        }],
        includeRowsCount: true,
        relatedDimensionMask: { addDisplay: false, addUniqueId: false, addLatLong: false },
        paginateInfo: { startRow, rowsCount },
        dsFilterOverrides: [],
        filters: [],
        features: [],
        dateRanges,
        contextNsCount: 1,
        dateRangeDimensions: [{
          name: 'qt_zz73bua39d',
          datasetNs: 'd0',
          tableNs: 't0',
          dataTransformation: { sourceFieldName: '_1142810295_', transformationConfig: { transformationType: 5 } },
        }],
        calculatedField: [],
        needGeocoding: false,
        geoFieldMask: [],
        multipleGeocodeFields: [],
      },
      role: 'main',
      retryHints: { useClientControlledRetry: true, isLastRetry: false, retryCount: 0, originalRequestId: '' },
      dimensionsMask: [],
      isPrimingRequest: false,
    }],
  };
}

async function fetchAllDutyRows(startInt, endInt, rawStart, rawEnd) {
  const allRows = [];
  let startRow = 1;
  let totalCount = 0;
  let dataTimestampMs = null;
  let pagesFetched = 0;
  const referer = `https://datastudio.google.com/reporting/${LOOKER.reportId}/page/${LOOKER.pageSlug}`;

  for (let page = 0; page < LOOKER.maxPages; page++) {
    const res = await fetch(LOOKER.endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json, text/plain, */*',
        'accept-language': 'en-US,en;q=0.9',
        'content-type': 'application/json',
        origin: 'https://datastudio.google.com',
        referer,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      body: JSON.stringify(buildLookerBody(startInt, endInt, startRow, LOOKER.pageSize)),
    });

    pagesFetched++;
    if (!res.ok) {
      throw new Error(`Looker Studio returned HTTP ${res.status}`);
    }

    const txt = await res.text();
    const json = JSON.parse(txt.replace(/^\)\]\}'\s*/, ''));
    const dr = json?.dataResponse?.[0];
    if (!dr) throw new Error('Unexpected Looker Studio response structure.');
    if (dr.errorStatus) throw new Error(`Looker Studio query rejected: ${dr.errorStatus.reasonStr || 'UPSTREAM_ERROR'}`);

    if (dataTimestampMs === null && dr.dataTimestamp != null) {
      dataTimestampMs = Number(dr.dataTimestamp);
    }

    const ds = dr.dataSubset?.[0]?.dataset?.tableDataset;
    if (!ds) break;

    totalCount = Number(ds.totalCount || 0);
    const size = Number(ds.size || 0);
    const cols = ds.column || [];
    if (size === 0 || cols.length < 4) break;

    const cids = extractColumnValues(cols[0], size);
    const names = extractColumnValues(cols[1], size);
    const recs = extractColumnValues(cols[2], size);
    const durs = extractColumnValues(cols[3], size);

    for (let i = 0; i < size; i++) {
      const recordCount = Number(recs[i] || 0);
      const durationSeconds = Math.round(Number(durs[i] || 0));
      const avgShiftSeconds = recordCount > 0 ? Math.round(durationSeconds / recordCount) : 0;
      allRows.push({
        rank: allRows.length + 1,
        citizenId: String(cids[i] ?? ''),
        playerName: String(names[i] ?? ''),
        recordCount,
        durationSeconds,
        durationFormatted: formatDurationHms(durationSeconds),
        avgShiftSeconds,
      });
    }

    if (allRows.length >= totalCount || size < LOOKER.pageSize) break;
    startRow += size;
  }

  let totalRecords = 0;
  let totalSeconds = 0;
  const uniqueIds = new Set();
  for (const r of allRows) {
    totalRecords += r.recordCount;
    totalSeconds += r.durationSeconds;
    if (r.citizenId) uniqueIds.add(r.citizenId);
  }

  return {
    ok: true,
    meta: {
      reportTitle: LOOKER.appName,
      reportId: LOOKER.reportId,
      sourceUrl: referer,
      startDate: rawStart || null,
      endDate: rawEnd || null,
      totalRows: allRows.length,
      totalCount,
      uniqueCitizenIds: uniqueIds.size,
      totalRecords,
      totalSeconds,
      dataTimestampMs,
      fetchedAtIso: new Date().toISOString(),
      pagesFetched,
    },
    rows: allRows,
  };
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

async function handleApi(req, res, urlObj) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
  }

  let rawStart = (urlObj.searchParams.get('start') || '').trim();
  let rawEnd = (urlObj.searchParams.get('end') || '').trim();
  const refresh = ['1', 'true'].includes((urlObj.searchParams.get('refresh') || '').toLowerCase());
  const format = (urlObj.searchParams.get('format') || 'json').toLowerCase();

  if (format !== 'json' && format !== 'csv') {
    return sendJson(res, 400, { ok: false, error: 'Invalid format. Supported values: json, csv.' });
  }

  if (rawStart && !rawEnd) rawEnd = rawStart;
  else if (rawEnd && !rawStart) rawStart = rawEnd;

  let startInt = null;
  let endInt = null;
  if (rawStart && rawEnd) {
    startInt = parseYmdToInt(rawStart);
    endInt = parseYmdToInt(rawEnd);
    if (startInt === null || endInt === null) {
      return sendJson(res, 400, { ok: false, error: 'Invalid date format. Use YYYY-MM-DD.' });
    }
    if (startInt > endInt) {
      return sendJson(res, 400, { ok: false, error: 'Start date cannot be after end date.' });
    }
  }

  const cacheKey = `${rawStart || 'ALL'}|${rawEnd || 'ALL'}`;
  const cached = memoryCache.get(cacheKey);
  let payload = null;
  let fromCache = false;

  if (!refresh && cached && (Date.now() - cached.savedAt) < LOOKER.cacheTtlMs) {
    payload = structuredClone(cached.data);
    payload.meta.cached = true;
    payload.meta.cacheAgeSec = Math.floor((Date.now() - cached.savedAt) / 1000);
    fromCache = true;
  } else {
    try {
      payload = await fetchAllDutyRows(startInt, endInt, rawStart, rawEnd);
      payload.meta.cached = false;
      payload.meta.cacheAgeSec = 0;
      memoryCache.set(cacheKey, { savedAt: Date.now(), data: structuredClone(payload) });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message || 'Upstream fetch failed.' });
    }
  }

  if (format === 'csv') {
    const suffix = rawStart && rawEnd ? `${rawStart}_to_${rawEnd}` : 'all-time';
    const csvEscape = v => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [['Rank', 'Citizen ID', 'Player Name', 'Record Count', 'Duty Duration', 'Duty Duration (Seconds)', 'Avg Shift (Seconds)'].join(',')];
    for (const r of payload.rows) {
      lines.push([r.rank, r.citizenId, r.playerName, r.recordCount, r.durationFormatted, r.durationSeconds, r.avgShiftSeconds].map(csvEscape).join(','));
    }
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="absensi-ime-police_${suffix}.csv"`,
      'X-Cache': fromCache ? 'HIT' : 'MISS',
      'Cache-Control': 'no-store',
    });
    res.end('\uFEFF' + lines.join('\r\n'));
    return;
  }

  sendJson(res, 200, payload, {
    'X-Cache': fromCache ? 'HIT' : 'MISS',
    'Cache-Control': refresh ? 'no-store' : 'private, max-age=30',
  });
}

async function handleStatic(res, urlObj) {
  let reqPath = decodeURIComponent(urlObj.pathname);
  if (reqPath === '/' || reqPath === '/index.php' || reqPath === '/index.html') {
    try {
      const [tpl, cssStat, jsStat, depStat] = await Promise.all([
        fs.readFile(path.join(__dirname, 'index.php'), 'utf8'),
        fs.stat(path.join(__dirname, 'assets', 'styles.css')),
        fs.stat(path.join(__dirname, 'assets', 'app.js')),
        fs.stat(path.join(__dirname, 'deputies.json')).catch(() => ({ mtimeMs: Date.now() })),
      ]);
      const cssV = Math.floor(cssStat.mtimeMs / 1000);
      const jsV = Math.floor(jsStat.mtimeMs / 1000);
      const deputiesV = Math.floor(depStat.mtimeMs / 1000);
      const html = tpl
        .replace(/^<\?php[\s\S]*?\?>/, '')
        .replace(/<\?=\s*htmlspecialchars\(\(string\)\$cssV[^?]*\?>/g, String(cssV))
        .replace(/<\?=\s*htmlspecialchars\(\(string\)\$jsV[^?]*\?>/g, String(jsV))
        .replace(/<\?=\s*htmlspecialchars\(\(string\)\$deputiesV[^?]*\?>/g, String(deputiesV));
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(html);
      return;
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to render index.php');
      return;
    }
  }

  const normalized = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const rel = normalized.replace(/^[/\\]+/, '');
  const topSegment = rel.split(/[/\\]/)[0];

  if (BLOCKED_STATIC.has(rel) || topSegment === 'cache' || rel.endsWith('.php')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const filePath = path.join(__dirname, rel);
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname === '/api/duty.php' || urlObj.pathname === '/api/duty') {
    await handleApi(req, res, urlObj);
  } else if (urlObj.pathname === '/api/deputies.php' || urlObj.pathname === '/api/deputies') {
    await handleDeputiesApi(req, res);
  } else if (urlObj.pathname === '/api/donators.php' || urlObj.pathname === '/api/donators') {
    await handleDonatorsApi(req, res, urlObj);
  } else {
    await handleStatic(res, urlObj);
  }
});

server.listen(PORT, HOST, async () => {
  console.log(`DutyPolice dev server running at http://${HOST}:${PORT}`);
  console.log(`API endpoints: http://${HOST}:${PORT}/api/duty.php | /api/deputies.php | /api/donators.php`);
  const { password, source } = await resolveAdminPassword();
  if (source === 'local-default') {
    console.log(`Admin password (local dev default): ${password}`);
  } else if (password) {
    console.log(`Admin editing enabled (password loaded from ${source})`);
  } else {
    console.log('Admin editing disabled (set DUTYPOLICE_ADMIN_PASSWORD or config.local.php)');
  }
});
