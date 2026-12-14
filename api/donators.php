<?php
declare(strict_types=1);

/**
 * DutyPolice — BagiBagi Top Donators Proxy API (PHP 7.4+ / 8.x, Hostinger-ready)
 *
 * Keeps the BagiBagi streamkey server-side, avoids browser CORS issues, and
 * caches the normalized top donators list atomically in cache/.
 *
 * Query parameters:
 *   refresh - Optional "1" to bypass server cache and fetch live data
 */

$config = require __DIR__ . '/../config.php';

date_default_timezone_set((string)($config['timezone'] ?? 'Asia/Jakarta'));

// Security & CORS headers
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

if (!empty($config['allowed_origin'])) {
    header('Access-Control-Allow-Origin: ' . $config['allowed_origin']);
    header('Access-Control-Allow-Methods: GET, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($method !== 'GET') {
    respondJson(['ok' => false, 'error' => 'Method not allowed. Use GET.'], 405);
}

$bagibagi  = is_array($config['bagibagi'] ?? null) ? $config['bagibagi'] : [];
$endpoint  = trim((string)($bagibagi['endpoint'] ?? 'https://bagibagi.co/api/partnerintegration/top-donator/streamkey'));
$streamkey = trim((string)($bagibagi['streamkey'] ?? ''));
$donateUrl = trim((string)($bagibagi['donate_url'] ?? 'https://bagibagi.co/xppaicyberr'));
$cacheTtl  = (int)($bagibagi['cache_ttl_sec'] ?? 120);
$timeout   = max(3, (int)($bagibagi['timeout_sec'] ?? 10));

if ($streamkey === '') {
    respondJson([
        'ok' => true,
        'meta' => [
            'donateUrl'   => $donateUrl,
            'count'       => 0,
            'totalAmount' => 0,
            'cached'      => false,
            'cacheAgeSec' => 0,
        ],
        'donators' => [],
    ], 200);
}

$refresh   = isset($_GET['refresh']) && ((string)$_GET['refresh'] === '1' || strtolower((string)$_GET['refresh']) === 'true');
$cacheDir  = resolveCacheDir((string)($config['cache_dir'] ?? (__DIR__ . '/../cache')));
$cacheKey  = md5($endpoint . '|' . $streamkey);
$cacheFile = $cacheDir !== null ? ($cacheDir . '/donators_' . $cacheKey . '.json') : null;

$payload   = null;
$staleData = null;
$fromCache = false;

if ($cacheFile !== null && is_file($cacheFile)) {
    $age = time() - (int)@filemtime($cacheFile);
    $rawCached = @file_get_contents($cacheFile);
    if ($rawCached !== false) {
        $decoded = json_decode($rawCached, true);
        if (is_array($decoded) && !empty($decoded['ok']) && isset($decoded['donators']) && is_array($decoded['donators'])) {
            $staleData = $decoded;
            $staleData['meta']['cached'] = true;
            $staleData['meta']['cacheAgeSec'] = max(0, $age);

            if (!$refresh && $cacheTtl > 0 && $age >= 0 && $age < $cacheTtl) {
                $payload = $staleData;
                $fromCache = true;
            }
        }
    }
}

if ($payload === null) {
    try {
        $payload = fetchTopDonators($endpoint, $streamkey, $donateUrl, $timeout);
        $payload['meta']['cached'] = false;
        $payload['meta']['cacheAgeSec'] = 0;

        if ($cacheTtl > 0 && $cacheFile !== null && $cacheDir !== null) {
            writeCacheAtomically($cacheFile, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
    } catch (RuntimeException $e) {
        if ($staleData !== null) {
            $payload = $staleData;
            $payload['meta']['stale'] = true;
            $fromCache = true;
        } else {
            respondJson(['ok' => false, 'error' => $e->getMessage()], 502);
        }
    }
}

header('X-Cache: ' . ($fromCache ? 'HIT' : 'MISS'));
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

function fetchTopDonators(string $endpoint, string $streamkey, string $donateUrl, int $timeout): array
{
    $sep = (strpos($endpoint, '?') === false) ? '?' : '&';
    $url = $endpoint . $sep . 'streamkey=' . rawurlencode($streamkey);

    $headers = [
        'Accept: application/json, text/plain, */*',
        'User-Agent: DutyPolice/1.0',
    ];

    $rawResponse = '';
    $httpStatus  = 0;

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Unable to initialize cURL.');
        }
        curl_setopt_array($ch, [
            CURLOPT_HTTPGET        => true,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_ENCODING       => '',
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => min(6, $timeout),
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $result     = curl_exec($ch);
        $httpStatus = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr    = curl_error($ch);
        curl_close($ch);

        if ($result === false) {
            throw new RuntimeException('Failed to fetch top donators: ' . $curlErr);
        }
        $rawResponse = (string)$result;
    } else {
        $context = stream_context_create([
            'http' => [
                'method'        => 'GET',
                'header'        => implode("\r\n", $headers) . "\r\n",
                'timeout'       => $timeout,
                'ignore_errors' => true,
            ],
        ]);
        $result = @file_get_contents($url, false, $context);
        if ($result === false) {
            throw new RuntimeException('Failed to fetch top donators from upstream.');
        }
        $rawResponse = $result;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $httpStatus = (int)$m[1];
        }
    }

    if ($httpStatus !== 200) {
        throw new RuntimeException('BagiBagi API returned HTTP ' . $httpStatus . '.');
    }

    $decoded = json_decode($rawResponse, true);
    if (!is_array($decoded) || empty($decoded['success']) || !isset($decoded['data']) || !is_array($decoded['data'])) {
        throw new RuntimeException('Unexpected response from BagiBagi API.');
    }

    $donators = [];
    foreach ($decoded['data'] as $item) {
        if (!is_array($item)) {
            continue;
        }
        $amount = (int)round((float)($item['amount'] ?? 0));
        if ($amount <= 0) {
            continue;
        }
        $name = trim((string)($item['userName'] ?? ''));
        $donators[] = [
            'rank'        => 0,
            'name'        => $name !== '' ? $name : 'Anonymous',
            'amount'      => $amount,
            'isVerified'  => !empty($item['isVerified']),
            'isAnonymous' => !empty($item['isAnonymous']),
        ];
    }

    usort($donators, static function (array $a, array $b): int {
        return $b['amount'] <=> $a['amount'];
    });

    $totalAmount = 0;
    foreach ($donators as $i => &$d) {
        $d['rank'] = $i + 1;
        $totalAmount += $d['amount'];
    }
    unset($d);

    return [
        'ok' => true,
        'meta' => [
            'donateUrl'    => $donateUrl,
            'count'        => count($donators),
            'totalAmount'  => $totalAmount,
            'fetchedAtIso' => gmdate('c'),
        ],
        'donators' => $donators,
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
