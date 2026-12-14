<?php
declare(strict_types=1);

/**
 * DutyPolice — Hostinger PHP Configuration
 *
 * All Looker Studio identifiers come from the public report:
 * https://datastudio.google.com/reporting/12f2750f-a5f9-4515-a89c-8d1c29bf7b86/page/ZXKFG
 */

if (php_sapi_name() !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && realpath($_SERVER['SCRIPT_FILENAME']) === __FILE__) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => 'Forbidden']);
    exit;
}

$config = [
    'app_name' => 'ABSENSI IME POLICE',
    'timezone' => 'Asia/Jakarta',

    'looker' => [
        'endpoint'       => 'https://datastudio.google.com/batchedDataV2',
        'report_id'      => '12f2750f-a5f9-4515-a89c-8d1c29bf7b86',
        'page_slug'      => 'ZXKFG',
        'page_id'        => '89889547',
        'component_id'   => 'cd-bpm2hca39d',
        'datasource_id'  => '9246b2fd-c178-4ef5-8e48-68d7d183eebf',
        'page_size'      => 2000,
        'max_pages'      => 20,
        'timeout_sec'    => 20,
        'fields' => [
            'citizen_id'     => ['query_name' => 'qt_hxl2hca39d', 'source' => '_1504823539_'],
            'player_name'    => ['query_name' => 'qt_9lj62ea39d', 'source' => '_n2129293206_'],
            'record_count'   => ['query_name' => 'qt_ixl2hca39d', 'source' => 'datastudio_record_count_system_field_id_98323387'],
            'duty_duration'  => ['query_name' => 'qt_60dsvia39d', 'source' => 'calc_jkz11aa39d', 'aggregation' => 6],
            'date_dimension' => ['query_name' => 'qt_zz73bua39d', 'source' => '_1142810295_'],
        ],
    ],

    // Server-side JSON cache TTL in seconds (0 disables caching)
    'cache_ttl_sec' => 120,
    'cache_dir'     => __DIR__ . '/cache',

    // Deputies roster file & admin password for editing via api/deputies.php.
    // Set via config.local.php (gitignored), DUTYPOLICE_ADMIN_PASSWORD env var, or below.
    // Supports either a plain password or a PHP password_hash() value ($2y$... / $argon2...).
    // Leave empty ('') to keep deputies.json read-only on production.
    'deputies_file'  => __DIR__ . '/deputies.json',
    'admin_password' => getenv('DUTYPOLICE_ADMIN_PASSWORD') ?: '',

    // BagiBagi Top Donators proxy settings (streamkey stays server-side only).
    // Override privately in config.local.php or via DUTYPOLICE_BAGIBAGI_STREAMKEY if desired.
    'bagibagi' => [
        'endpoint'      => 'https://bagibagi.co/api/partnerintegration/top-donator/streamkey',
        'streamkey'     => getenv('DUTYPOLICE_BAGIBAGI_STREAMKEY') ?: 'swBrlkxGsg2vqcQMgtjMlz61WrtiBF9L',
        'cache_ttl_sec' => 120,
        'timeout_sec'   => 10,
        'donate_url'    => 'https://bagibagi.co/xppaicyberr',
    ],

    // Optional CORS origin (leave empty for same-origin only)
    'allowed_origin' => '',
];

$localConfigPath = __DIR__ . '/config.local.php';
if (is_file($localConfigPath)) {
    $localOverrides = require $localConfigPath;
    if (is_array($localOverrides)) {
        $config = array_replace_recursive($config, $localOverrides);
    }
}

return $config;
