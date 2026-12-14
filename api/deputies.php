<?php
declare(strict_types=1);

/**
 * DutyPolice — Deputies Roster API (PHP 7.4+ / 8.x, Hostinger-ready)
 *
 * GET  /api/deputies.php
 *   Returns the live deputies.json roster and whether admin editing is configured.
 *
 * POST /api/deputies.php  (Header: X-Admin-Password, JSON body)
 *   action = "auth"   : Verify admin password
 *   action = "add"    : Add deputy { badge, name, rank, station }
 *   action = "update" : Update deputy { originalBadge, originalName?, badge, name, rank, station }
 *   action = "delete" : Remove deputy { badge, name? }
 */

$config = require __DIR__ . '/../config.php';

date_default_timezone_set((string)($config['timezone'] ?? 'Asia/Jakarta'));

// Security & no-cache headers
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

if (!empty($config['allowed_origin'])) {
    header('Access-Control-Allow-Origin: ' . $config['allowed_origin']);
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-Admin-Password');
}

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$deputiesFile  = (string)($config['deputies_file'] ?? (__DIR__ . '/../deputies.json'));
$adminPassword = (string)($config['admin_password'] ?? '');

if ($method === 'GET') {
    try {
        $deputies = readDeputiesList($deputiesFile);
        $mtime    = is_file($deputiesFile) ? ((int)@filemtime($deputiesFile) * 1000) : null;

        respondJson([
            'ok'              => true,
            'count'           => count($deputies),
            'updatedAtMs'     => $mtime,
            'adminConfigured' => $adminPassword !== '',
            'deputies'        => $deputies,
        ], 200);
    } catch (RuntimeException $e) {
        respondJson(['ok' => false, 'error' => $e->getMessage()], 500);
    }
}

if ($method !== 'POST') {
    respondJson(['ok' => false, 'error' => 'Method not allowed. Use GET or POST.'], 405);
}

// ---------------------------------------------------------------------------
// Authentication for POST requests
// ---------------------------------------------------------------------------

if ($adminPassword === '') {
    respondJson([
        'ok'    => false,
        'error' => 'Admin editing is not configured. Set admin_password in config.php or config.local.php.',
    ], 503);
}

$providedPassword = getHeaderValue('X-Admin-Password');
if (!verifyAdminPassword($providedPassword, $adminPassword)) {
    usleep(400000);
    respondJson(['ok' => false, 'error' => 'Invalid admin password.'], 401);
}

// ---------------------------------------------------------------------------
// Parse JSON Request Body
// ---------------------------------------------------------------------------

$rawBody = file_get_contents('php://input');
if ($rawBody === false) {
    respondJson(['ok' => false, 'error' => 'Unable to read request body.'], 400);
}
if (strlen($rawBody) > 65536) {
    respondJson(['ok' => false, 'error' => 'Request body too large.'], 413);
}

$input = json_decode($rawBody, true);
if (!is_array($input)) {
    respondJson(['ok' => false, 'error' => 'Invalid JSON request body.'], 400);
}

$action = strtolower(trim((string)($input['action'] ?? '')));

if ($action === 'auth') {
    respondJson(['ok' => true, 'authenticated' => true], 200);
}

if (!in_array($action, ['add', 'update', 'delete'], true)) {
    respondJson(['ok' => false, 'error' => 'Unsupported action. Use auth, add, update, or delete.'], 400);
}

// ---------------------------------------------------------------------------
// Locked Read -> Mutate -> Atomic Write
// ---------------------------------------------------------------------------

$lockFp = acquireWriteLock($config);
$responsePayload = null;
$responseStatus  = 200;

try {
    $deputies = readDeputiesList($deputiesFile);
    $rankOrder = buildRankOrderMap($deputies);

    if ($action === 'add') {
        $entry = validateDeputyFields($input);

        ensureNoDuplicate($deputies, $entry, -1);

        if (!isset($rankOrder[$entry['rank']])) {
            $rankOrder[$entry['rank']] = count($rankOrder);
        }

        $deputies[] = $entry;
        $deputies = sortDeputies($deputies, $rankOrder);
        writeDeputiesFile($deputiesFile, $deputies);

        $responseStatus  = 201;
        $responsePayload = [
            'ok'          => true,
            'deputy'      => $entry,
            'count'       => count($deputies),
            'updatedAtMs' => (int)@filemtime($deputiesFile) * 1000,
            'deputies'    => $deputies,
        ];
    } elseif ($action === 'update') {
        $origBadge = sanitizeField($input['originalBadge'] ?? '');
        $origName  = sanitizeField($input['originalName'] ?? '');
        $idx       = findDeputyIndex($deputies, $origBadge, $origName);

        if ($idx < 0) {
            throw new RuntimeException('Target deputy not found in deputies.json.', 404);
        }

        $entry = validateDeputyFields($input);
        ensureNoDuplicate($deputies, $entry, $idx);

        if (!isset($rankOrder[$entry['rank']])) {
            $rankOrder[$entry['rank']] = count($rankOrder);
        }

        $deputies[$idx] = $entry;
        $deputies = sortDeputies($deputies, $rankOrder);
        writeDeputiesFile($deputiesFile, $deputies);

        $responseStatus  = 200;
        $responsePayload = [
            'ok'          => true,
            'deputy'      => $entry,
            'count'       => count($deputies),
            'updatedAtMs' => (int)@filemtime($deputiesFile) * 1000,
            'deputies'    => $deputies,
        ];
    } elseif ($action === 'delete') {
        $targetBadge = sanitizeField($input['badge'] ?? '');
        $targetName  = sanitizeField($input['name'] ?? '');
        $idx         = findDeputyIndex($deputies, $targetBadge, $targetName);

        if ($idx < 0) {
            throw new RuntimeException('Deputy not found in deputies.json.', 404);
        }

        $removed = $deputies[$idx];
        array_splice($deputies, $idx, 1);
        writeDeputiesFile($deputiesFile, $deputies);

        $responseStatus  = 200;
        $responsePayload = [
            'ok'          => true,
            'removed'     => $removed,
            'count'       => count($deputies),
            'updatedAtMs' => (int)@filemtime($deputiesFile) * 1000,
            'deputies'    => $deputies,
        ];
    }
} catch (RuntimeException $e) {
    $code = $e->getCode();
    $responseStatus  = ($code >= 400 && $code < 600) ? $code : 500;
    $responsePayload = ['ok' => false, 'error' => $e->getMessage()];
} finally {
    releaseWriteLock($lockFp);
}

respondJson($responsePayload ?? ['ok' => false, 'error' => 'Internal server error.'], $responseStatus);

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

function getHeaderValue(string $name): string
{
    $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    if (isset($_SERVER[$serverKey]) && is_string($_SERVER[$serverKey])) {
        return trim($_SERVER[$serverKey]);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            $needle = strtolower($name);
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === $needle) {
                    return trim((string)$v);
                }
            }
        }
    }
    return '';
}

function verifyAdminPassword(string $provided, string $configured): bool
{
    if ($provided === '' || $configured === '') {
        return false;
    }
    $isHash = (
        strpos($configured, '$2y$') === 0 ||
        strpos($configured, '$2a$') === 0 ||
        strpos($configured, '$2b$') === 0 ||
        strpos($configured, '$argon2') === 0
    );
    if ($isHash) {
        return password_verify($provided, $configured);
    }
    return hash_equals($configured, $provided);
}

function sanitizeField($value): string
{
    if (!is_string($value) && !is_numeric($value)) {
        return '';
    }
    $s = (string)$value;
    $s = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $s);
    $s = preg_replace('/\s+/u', ' ', (string)$s);
    return trim((string)$s);
}

function normalizeNameKey(string $str): string
{
    $s = strtolower($str);
    $s = str_replace(["'", "\xE2\x80\x99", '`'], '', $s);
    $s = (string)preg_replace('/[^a-z0-9\s]/', ' ', $s);
    $s = (string)preg_replace('/\s+/', ' ', $s);
    return trim($s);
}

function validateDeputyFields(array $input): array
{
    $badge   = sanitizeField($input['badge'] ?? '');
    $name    = sanitizeField($input['name'] ?? '');
    $rank    = sanitizeField($input['rank'] ?? '');
    $station = sanitizeField($input['station'] ?? '');

    if ($badge === '' || $name === '' || $rank === '' || $station === '') {
        throw new RuntimeException('Badge, name, rank, and station are all required.', 400);
    }
    if (strlen($badge) > 24) {
        throw new RuntimeException('Badge must be 24 characters or fewer.', 400);
    }
    if (strlen($name) > 100) {
        throw new RuntimeException('Name must be 100 characters or fewer.', 400);
    }
    if (strlen($rank) > 80) {
        throw new RuntimeException('Rank must be 80 characters or fewer.', 400);
    }
    if (strlen($station) > 100) {
        throw new RuntimeException('Station must be 100 characters or fewer.', 400);
    }

    return [
        'badge'   => $badge,
        'name'    => $name,
        'rank'    => $rank,
        'station' => $station,
    ];
}

function readDeputiesList(string $path): array
{
    if (!is_file($path)) {
        return [];
    }
    $raw = @file_get_contents($path);
    if ($raw === false) {
        throw new RuntimeException('Failed to read deputies.json.', 500);
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        throw new RuntimeException('deputies.json contains invalid JSON.', 500);
    }

    $out = [];
    foreach ($decoded as $item) {
        if (!is_array($item)) {
            continue;
        }
        $out[] = [
            'badge'   => sanitizeField($item['badge'] ?? ''),
            'name'    => sanitizeField($item['name'] ?? ''),
            'rank'    => sanitizeField($item['rank'] ?? ''),
            'station' => sanitizeField($item['station'] ?? ''),
        ];
    }
    return $out;
}

function findDeputyIndex(array $deputies, string $badge, string $name): int
{
    if ($badge !== '') {
        $badgeLower = strtolower($badge);
        foreach ($deputies as $i => $d) {
            if (strtolower($d['badge']) === $badgeLower) {
                return $i;
            }
        }
    }
    if ($name !== '') {
        $nameKey = normalizeNameKey($name);
        foreach ($deputies as $i => $d) {
            if (normalizeNameKey($d['name']) === $nameKey) {
                return $i;
            }
        }
    }
    return -1;
}

function ensureNoDuplicate(array $deputies, array $entry, int $ignoreIdx): void
{
    $badgeLower = strtolower($entry['badge']);
    $nameKey    = normalizeNameKey($entry['name']);

    foreach ($deputies as $i => $d) {
        if ($i === $ignoreIdx) {
            continue;
        }
        if (strtolower($d['badge']) === $badgeLower) {
            throw new RuntimeException('Badge "' . $entry['badge'] . '" is already assigned to ' . $d['name'] . '.', 409);
        }
        if ($nameKey !== '' && normalizeNameKey($d['name']) === $nameKey) {
            throw new RuntimeException('Deputy "' . $d['name'] . '" (badge ' . $d['badge'] . ') already exists.', 409);
        }
    }
}

function buildRankOrderMap(array $deputies): array
{
    $map = [];
    foreach ($deputies as $d) {
        $r = $d['rank'];
        if ($r !== '' && !isset($map[$r])) {
            $map[$r] = count($map);
        }
    }
    return $map;
}

function sortDeputies(array $deputies, array $rankOrder): array
{
    usort($deputies, function (array $a, array $b) use ($rankOrder): int {
        $ra = $rankOrder[$a['rank']] ?? 9999;
        $rb = $rankOrder[$b['rank']] ?? 9999;
        if ($ra !== $rb) {
            return $ra <=> $rb;
        }
        $bc = strnatcasecmp($a['badge'], $b['badge']);
        if ($bc !== 0) {
            return $bc;
        }
        return strcasecmp($a['name'], $b['name']);
    });
    return array_values($deputies);
}

function formatDeputiesJson(array $deputies): string
{
    if (empty($deputies)) {
        return "[]\n";
    }
    $lines = ['['];
    $total = count($deputies);
    for ($i = 0; $i < $total; $i++) {
        $d = $deputies[$i];
        if ($i > 0 && $deputies[$i - 1]['rank'] !== $d['rank']) {
            $lines[] = '';
        }
        $comma = ($i < $total - 1) ? ',' : '';
        $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
        $obj = sprintf(
            '{ "badge": %s, "name": %s, "rank": %s, "station": %s }',
            json_encode($d['badge'], $flags),
            json_encode($d['name'], $flags),
            json_encode($d['rank'], $flags),
            json_encode($d['station'], $flags)
        );
        $lines[] = '  ' . $obj . $comma;
    }
    $lines[] = ']';
    return implode("\n", $lines) . "\n";
}

function writeDeputiesFile(string $path, array $deputies): void
{
    $content = formatDeputiesJson($deputies);
    $tmp = $path . '.' . uniqid('', true) . '.tmp';

    if (@file_put_contents($tmp, $content, LOCK_EX) !== false) {
        if (@rename($tmp, $path)) {
            clearstatcache(true, $path);
            return;
        }
        @unlink($tmp);
    }

    if (@file_put_contents($path, $content, LOCK_EX) !== false) {
        clearstatcache(true, $path);
        return;
    }

    throw new RuntimeException('Cannot write deputies.json — check server file permissions.', 500);
}

function acquireWriteLock(array $config)
{
    $dir = (string)($config['cache_dir'] ?? (__DIR__ . '/../cache'));
    if (!is_dir($dir) || !is_writable($dir)) {
        $dir = sys_get_temp_dir();
    }
    $lockPath = rtrim($dir, '/\\') . DIRECTORY_SEPARATOR . 'deputies.lock';
    $fp = @fopen($lockPath, 'c');
    if ($fp !== false) {
        @flock($fp, LOCK_EX);
    }
    return $fp;
}

function releaseWriteLock($fp): void
{
    if (is_resource($fp)) {
        @flock($fp, LOCK_UN);
        @fclose($fp);
    }
}
