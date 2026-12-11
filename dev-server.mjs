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
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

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

const BLOCKED_STATIC = new Set(['config.php', 'package.json', 'dev-server.mjs', 'README.md', '.htaccess', '.gitignore']);
const memoryCache = new Map();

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
      const [tpl, cssStat, jsStat] = await Promise.all([
        fs.readFile(path.join(__dirname, 'index.php'), 'utf8'),
        fs.stat(path.join(__dirname, 'assets', 'styles.css')),
        fs.stat(path.join(__dirname, 'assets', 'app.js')),
      ]);
      const cssV = Math.floor(cssStat.mtimeMs / 1000);
      const jsV = Math.floor(jsStat.mtimeMs / 1000);
      const html = tpl
        .replace(/^<\?php[\s\S]*?\?>/, '')
        .replace(/<\?=\s*htmlspecialchars\(\(string\)\$cssV[^?]*\?>/g, String(cssV))
        .replace(/<\?=\s*htmlspecialchars\(\(string\)\$jsV[^?]*\?>/g, String(jsV));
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
  } else {
    await handleStatic(res, urlObj);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`DutyPolice dev server running at http://${HOST}:${PORT}`);
  console.log(`API endpoint: http://${HOST}:${PORT}/api/duty.php`);
});
