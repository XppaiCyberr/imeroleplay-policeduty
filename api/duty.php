<?php
declare(strict_types=1);

/**
 * DutyPolice — Direct Looker Studio Proxy API (PHP 7.4+ / 8.x, Hostinger-ready)
 *
 * Query parameters:
 *   start   - Optional YYYY-MM-DD start date (inclusive, filters Clock In date)
 *   end     - Optional YYYY-MM-DD end date (inclusive, filters Clock In date)
 *   refresh - Optional "1" to bypass server cache and fetch live data
 *   format  - Optional "json" (default) or "csv"
 */

$config = require __DIR__ . '/../config.php';

date_default_timezone_set($config['timezone']);

// Security & CORS headers
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

if (!empty($config['allowed_origin'])) {
    header('Access-Control-Allow-Origin: ' . $config['allowed_origin']);
    header('Access-Control-Allow-Methods: GET, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    respondJson(['ok' => false, 'error' => 'Method not allowed. Use GET.'], 405);
}

// ---------------------------------------------------------------------------
// Input Validation
// ---------------------------------------------------------------------------

$rawStart = isset($_GET['start']) ? trim((string)$_GET['start']) : '';
$rawEnd   = isset($_GET['end']) ? trim((string)$_GET['end']) : '';
$refresh  = isset($_GET['refresh']) && ((string)$_GET['refresh'] === '1' || strtolower((string)$_GET['refresh']) === 'true');
$format   = isset($_GET['format']) ? strtolower(trim((string)$_GET['format'])) : 'json';

if ($format !== 'json' && $format !== 'csv') {
    respondJson(['ok' => false, 'error' => 'Invalid format. Supported values: json, csv.'], 400);
}

if ($rawStart !== '' && $rawEnd === '') {
    $rawEnd = $rawStart;
} elseif ($rawEnd !== '' && $rawStart === '') {
    $rawStart = $rawEnd;
}

$startInt = null;
$endInt   = null;

if ($rawStart !== '' && $rawEnd !== '') {
    $startInt = parseYmdToInt($rawStart);
    $endInt   = parseYmdToInt($rawEnd);

    if ($startInt === null || $endInt === null) {
        respondJson(['ok' => false, 'error' => 'Invalid date format. Use YYYY-MM-DD.'], 400);
    }
    if ($startInt > $endInt) {
        respondJson(['ok' => false, 'error' => 'Start date cannot be after end date.'], 400);
    }
}

// ---------------------------------------------------------------------------
// Cache Lookup
// ---------------------------------------------------------------------------

$cacheTtl  = (int)($config['cache_ttl_sec'] ?? 120);
$cacheDir  = resolveCacheDir((string)($config['cache_dir'] ?? (__DIR__ . '/../cache')));
$cacheKey  = md5($config['looker']['report_id'] . '|' . ($rawStart !== '' ? $rawStart : 'ALL') . '|' . ($rawEnd !== '' ? $rawEnd : 'ALL'));
$cacheFile = $cacheDir !== null ? ($cacheDir . '/duty_' . $cacheKey . '.json') : null;

$payload = null;
$fromCache = false;

if (!$refresh && $cacheTtl > 0 && $cacheFile !== null && is_file($cacheFile)) {
    $age = time() - (int)@filemtime($cacheFile);
    if ($age >= 0 && $age < $cacheTtl) {
        $rawCached = @file_get_contents($cacheFile);
        if ($rawCached !== false) {
            $decoded = json_decode($rawCached, true);
            if (is_array($decoded) && !empty($decoded['ok'])) {
                $payload = $decoded;
                $payload['meta']['cached'] = true;
                $payload['meta']['cacheAgeSec'] = $age;
                $fromCache = true;
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Upstream Fetch from Looker Studio
// ---------------------------------------------------------------------------

if ($payload === null) {
    try {
        $payload = fetchAllDutyRows($config, $startInt, $endInt, $rawStart, $rawEnd);
        $payload['meta']['cached'] = false;
        $payload['meta']['cacheAgeSec'] = 0;

        if ($cacheTtl > 0 && $cacheFile !== null && $cacheDir !== null) {
            writeCacheAtomically($cacheFile, json_encode($payload, JSON_UNESCAPED_UNICODE));
            if (mt_rand(1, 50) === 1) {
                pruneStaleCache($cacheDir, 86400);
            }
        }
    } catch (RuntimeException $e) {
        respondJson([
            'ok'    => false,
            'error' => $e->getMessage(),
        ], 502);
    }
}

// ---------------------------------------------------------------------------
// Output (JSON or CSV)
// ---------------------------------------------------------------------------

header('X-Cache: ' . ($fromCache ? 'HIT' : 'MISS'));

if ($format === 'csv') {
    $suffix = ($rawStart !== '' && $rawEnd !== '') ? ($rawStart . '_to_' . $rawEnd) : 'all-time';
    $filename = 'absensi-ime-police_' . $suffix . '.csv';
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Cache-Control: no-store');

    $out = fopen('php://output', 'wb');
    if ($out === false) {
        http_response_code(500);
        exit;
    }
    // UTF-8 BOM for clean Excel rendering
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, ['Rank', 'Citizen ID', 'Player Name', 'Record Count', 'Duty Duration', 'Duty Duration (Seconds)', 'Avg Shift (Seconds)'], ',', '"', '\\');
    foreach ($payload['rows'] as $row) {
        fputcsv($out, [
            $row['rank'],
            $row['citizenId'],
            $row['playerName'],
            $row['recordCount'],
            $row['durationFormatted'],
            $row['durationSeconds'],
            $row['avgShiftSeconds'],
        ], ',', '"', '\\');
    }
    fclose($out);
    exit;
}

if ($refresh) {
    header('Cache-Control: no-store, no-cache, must-revalidate');
} else {
    header('Cache-Control: private, max-age=30');
}

respondJson($payload, 200);

// ===========================================================================
// Helper Functions
// ===========================================================================

function respondJson(array $data, int $status): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function parseYmdToInt(string $ymd): ?int
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $ymd, $m)) {
        return null;
    }
    $year  = (int)$m[1];
    $month = (int)$m[2];
    $day   = (int)$m[3];
    if (!checkdate($month, $day, $year)) {
        return null;
    }
    return ($year * 10000) + ($month * 100) + $day;
}

function formatDurationHms(int $totalSeconds): string
{
    $negative = $totalSeconds < 0;
    $abs = abs($totalSeconds);
    $hours = (int)floor($abs / 3600);
    $minutes = (int)floor(($abs % 3600) / 60);
    $seconds = $abs % 60;
    return ($negative ? '-' : '') . sprintf('%02d:%02d:%02d', $hours, $minutes, $seconds);
}

function buildLookerRequest(array $looker, ?int $startInt, ?int $endInt, int $startRow, int $rowsCount): array
{
    $fields = $looker['fields'];
    $dateRanges = [];
    if ($startInt !== null && $endInt !== null) {
        $dateRanges[] = [
            'startDate' => $startInt,
            'endDate'   => $endInt,
            'dataSubsetNs' => [
                'datasetNs' => 'd0',
                'tableNs'   => 't0',
                'contextNs' => 'c0',
            ],
        ];
    }

    return [
        'dataRequest' => [
            [
                'requestContext' => [
                    'reportContext' => [
                        'reportId'    => $looker['report_id'],
                        'pageId'      => $looker['page_id'],
                        'mode'        => 1,
                        'componentId' => $looker['component_id'],
                        'displayType' => 'simple-table',
                    ],
                    'requestMode' => 0,
                ],
                'datasetSpec' => [
                    'dataset' => [
                        [
                            'datasourceId'       => $looker['datasource_id'],
                            'revisionNumber'     => 0,
                            'parameterOverrides' => [],
                        ],
                    ],
                    'queryFields' => [
                        [
                            'name'      => $fields['citizen_id']['query_name'],
                            'datasetNs' => 'd0',
                            'tableNs'   => 't0',
                            'dataTransformation' => [
                                'sourceFieldName' => $fields['citizen_id']['source'],
                            ],
                        ],
                        [
                            'name'      => $fields['player_name']['query_name'],
                            'datasetNs' => 'd0',
                            'tableNs'   => 't0',
                            'dataTransformation' => [
                                'sourceFieldName' => $fields['player_name']['source'],
                            ],
                        ],
                        [
                            'name'      => $fields['record_count']['query_name'],
                            'datasetNs' => 'd0',
                            'tableNs'   => 't0',
                            'dataTransformation' => [
                                'sourceFieldName' => $fields['record_count']['source'],
                            ],
                        ],
                        [
                            'name'      => $fields['duty_duration']['query_name'],
                            'datasetNs' => 'd0',
                            'tableNs'   => 't0',
                            'dataTransformation' => [
                                'sourceFieldName' => $fields['duty_duration']['source'],
                                'aggregation'     => $fields['duty_duration']['aggregation'],
                            ],
                        ],
                    ],
                    'sortData' => [
                        [
                            'sortColumn' => [
                                'name'      => $fields['duty_duration']['query_name'],
                                'datasetNs' => 'd0',
                                'tableNs'   => 't0',
                                'dataTransformation' => [
                                    'sourceFieldName' => $fields['duty_duration']['source'],
                                    'aggregation'     => $fields['duty_duration']['aggregation'],
                                ],
                            ],
                            'sortDir' => 1,
                        ],
                    ],
                    'includeRowsCount' => true,
                    'relatedDimensionMask' => [
                        'addDisplay'  => false,
                        'addUniqueId' => false,
                        'addLatLong'  => false,
                    ],
                    'paginateInfo' => [
                        'startRow'  => $startRow,
                        'rowsCount' => $rowsCount,
                    ],
                    'dsFilterOverrides' => [],
                    'filters'           => [],
                    'features'          => [],
                    'dateRanges'        => $dateRanges,
                    'contextNsCount'    => 1,
                    'dateRangeDimensions' => [
                        [
                            'name'      => $fields['date_dimension']['query_name'],
                            'datasetNs' => 'd0',
                            'tableNs'   => 't0',
                            'dataTransformation' => [
                                'sourceFieldName' => $fields['date_dimension']['source'],
                                'transformationConfig' => [
                                    'transformationType' => 5,
                                ],
                            ],
                        ],
                    ],
                    'calculatedField'       => [],
                    'needGeocoding'         => false,
                    'geoFieldMask'          => [],
                    'multipleGeocodeFields' => [],
                ],
                'role' => 'main',
                'retryHints' => [
                    'useClientControlledRetry' => true,
                    'isLastRetry'              => false,
                    'retryCount'               => 0,
                    'originalRequestId'        => '',
                ],
                'dimensionsMask'   => [],
                'isPrimingRequest' => false,
            ],
        ],
    ];
}

function postJsonToLooker(array $looker, array $requestBody): array
{
    $url = $looker['endpoint'];
    $referer = 'https://datastudio.google.com/reporting/' . $looker['report_id'] . '/page/' . $looker['page_slug'];
    $jsonBody = json_encode($requestBody, JSON_UNESCAPED_SLASHES);
    if ($jsonBody === false) {
        throw new RuntimeException('Failed to encode upstream request JSON.');
    }

    $headers = [
        'Accept: application/json, text/plain, */*',
        'Accept-Language: en-US,en;q=0.9',
        'Content-Type: application/json',
        'Origin: https://datastudio.google.com',
        'Referer: ' . $referer,
        'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ];

    $timeout = (int)($looker['timeout_sec'] ?? 20);
    $rawResponse = '';
    $httpStatus = 0;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Unable to initialize cURL.');
        }
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $jsonBody,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_ENCODING       => '',
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => min(10, $timeout),
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $result = curl_exec($ch);
        $httpStatus = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($result === false) {
            throw new RuntimeException('Upstream request failed: ' . $curlErr);
        }
        $rawResponse = (string)$result;
    } else {
        $context = stream_context_create([
            'http' => [
                'method'        => 'POST',
                'header'        => implode("\r\n", $headers) . "\r\n",
                'content'       => $jsonBody,
                'timeout'       => $timeout,
                'ignore_errors' => true,
            ],
        ]);
        $result = @file_get_contents($url, false, $context);
        if ($result === false) {
            throw new RuntimeException('Upstream HTTP request failed (allow_url_fopen or network error).');
        }
        $rawResponse = $result;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $httpStatus = (int)$m[1];
        }
    }

    if ($httpStatus !== 200) {
        throw new RuntimeException('Looker Studio returned HTTP ' . $httpStatus . '.');
    }

    // Strip XSSI prefix ")]}'\n\n"
    $cleaned = preg_replace('/^\)\]\}\'\s*/', '', $rawResponse);
    $decoded = json_decode((string)$cleaned, true);
    if (!is_array($decoded)) {
        throw new RuntimeException('Invalid JSON returned by Looker Studio.');
    }

    return $decoded;
}

function extractColumnValues(array $column, int $rowCount): array
{
    $nullLookup = [];
    if (!empty($column['nullIndex']) && is_array($column['nullIndex'])) {
        foreach ($column['nullIndex'] as $idx) {
            $nullLookup[(int)$idx] = true;
        }
    }

    $rawValues = [];
    foreach (['stringColumn', 'longColumn', 'doubleColumn', 'booleanColumn', 'dateColumn', 'datetimeColumn'] as $typeKey) {
        if (isset($column[$typeKey]['values']) && is_array($column[$typeKey]['values'])) {
            $rawValues = $column[$typeKey]['values'];
            break;
        }
    }

    $result = [];
    $isSparse = count($rawValues) < $rowCount && count($nullLookup) > 0;
    $vIdx = 0;

    for ($i = 0; $i < $rowCount; $i++) {
        if (isset($nullLookup[$i])) {
            $result[] = null;
            if (!$isSparse) {
                $vIdx++;
            }
        } else {
            $result[] = $rawValues[$vIdx] ?? null;
            $vIdx++;
        }
    }

    return $result;
}

function fetchAllDutyRows(array $config, ?int $startInt, ?int $endInt, string $rawStart, string $rawEnd): array
{
    $looker    = $config['looker'];
    $pageSize  = max(100, (int)($looker['page_size'] ?? 2000));
    $maxPages  = max(1, (int)($looker['max_pages'] ?? 20));

    $allRows       = [];
    $startRow      = 1;
    $totalCount    = 0;
    $dataTimestamp = null;
    $pagesFetched  = 0;

    for ($page = 0; $page < $maxPages; $page++) {
        $reqBody = buildLookerRequest($looker, $startInt, $endInt, $startRow, $pageSize);
        $resp    = postJsonToLooker($looker, $reqBody);
        $pagesFetched++;

        $dataResponse = $resp['dataResponse'][0] ?? null;
        if (!is_array($dataResponse)) {
            throw new RuntimeException('Unexpected Looker Studio response structure.');
        }
        if (!empty($dataResponse['errorStatus'])) {
            $reason = $dataResponse['errorStatus']['reasonStr'] ?? 'UPSTREAM_ERROR';
            throw new RuntimeException('Looker Studio query rejected: ' . $reason);
        }

        if ($dataTimestamp === null && isset($dataResponse['dataTimestamp']) && is_numeric($dataResponse['dataTimestamp'])) {
            $dataTimestamp = PHP_INT_SIZE >= 8
                ? (int)$dataResponse['dataTimestamp']
                : (float)$dataResponse['dataTimestamp'];
        }

        $tableDataset = $dataResponse['dataSubset'][0]['dataset']['tableDataset'] ?? null;
        if (!is_array($tableDataset)) {
            break;
        }

        $totalCount = (int)($tableDataset['totalCount'] ?? 0);
        $size       = (int)($tableDataset['size'] ?? 0);
        $columns    = $tableDataset['column'] ?? [];

        if ($size === 0 || count($columns) < 4) {
            break;
        }

        $citizenIds = extractColumnValues($columns[0], $size);
        $names      = extractColumnValues($columns[1], $size);
        $records    = extractColumnValues($columns[2], $size);
        $durations  = extractColumnValues($columns[3], $size);

        for ($i = 0; $i < $size; $i++) {
            $recCount = (int)($records[$i] ?? 0);
            $durSec   = (int)round((float)($durations[$i] ?? 0));
            $avgSec   = $recCount > 0 ? (int)round($durSec / $recCount) : 0;

            $allRows[] = [
                'rank'              => count($allRows) + 1,
                'citizenId'         => (string)($citizenIds[$i] ?? ''),
                'playerName'        => (string)($names[$i] ?? ''),
                'recordCount'       => $recCount,
                'durationSeconds'   => $durSec,
                'durationFormatted' => formatDurationHms($durSec),
                'avgShiftSeconds'   => $avgSec,
            ];
        }

        if (count($allRows) >= $totalCount || $size < $pageSize) {
            break;
        }

        $startRow += $size;
    }

    $totalRecords = 0;
    $totalSeconds = 0;
    $uniqueIds    = [];

    foreach ($allRows as $r) {
        $totalRecords += $r['recordCount'];
        $totalSeconds += $r['durationSeconds'];
        if ($r['citizenId'] !== '') {
            $uniqueIds[$r['citizenId']] = true;
        }
    }

    return [
        'ok' => true,
        'meta' => [
            'reportTitle'      => $config['app_name'],
            'reportId'         => $looker['report_id'],
            'sourceUrl'        => 'https://datastudio.google.com/reporting/' . $looker['report_id'] . '/page/' . $looker['page_slug'],
            'startDate'        => $rawStart !== '' ? $rawStart : null,
            'endDate'          => $rawEnd !== '' ? $rawEnd : null,
            'totalRows'        => count($allRows),
            'totalCount'       => $totalCount,
            'uniqueCitizenIds' => count($uniqueIds),
            'totalRecords'     => $totalRecords,
            'totalSeconds'     => $totalSeconds,
            'dataTimestampMs'  => $dataTimestamp,
            'fetchedAtIso'     => gmdate('c'),
            'pagesFetched'     => $pagesFetched,
        ],
        'rows' => $allRows,
    ];
}

function resolveCacheDir(string $preferred): ?string
{
    if (!is_dir($preferred)) {
        @mkdir($preferred, 0755, true);
    }
    if (is_dir($preferred) && is_writable($preferred)) {
        return $preferred;
    }
    $fallback = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'dutypolice_cache';
    if (!is_dir($fallback)) {
        @mkdir($fallback, 0755, true);
    }
    return (is_dir($fallback) && is_writable($fallback)) ? $fallback : null;
}

function writeCacheAtomically(string $cacheFile, $content): void
{
    if (!is_string($content)) {
        return;
    }
    $tmp = $cacheFile . '.' . uniqid('', true) . '.tmp';
    if (@file_put_contents($tmp, $content, LOCK_EX) !== false) {
        @rename($tmp, $cacheFile);
    }
}

function pruneStaleCache(string $cacheDir, int $maxAgeSec): void
{
    $files = @glob($cacheDir . '/duty_*.json');
    if (!is_array($files)) {
        return;
    }
    $now = time();
    foreach ($files as $file) {
        $mtime = @filemtime($file);
        if ($mtime !== false && ($now - $mtime) > $maxAgeSec) {
            @unlink($file);
        }
    }
}
