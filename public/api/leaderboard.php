<?php
declare(strict_types=1);

/*
 * Gemeinsame Bestenliste von City Trafix.
 *
 * GET  ?level=normal|rushhour                       -> {entries}
 * POST {level, name, score, week, device} als JSON  -> {entries, rank}
 *
 * Läuft ab PHP 7.4 mit MySQL oder MariaDB. Die Zugangsdaten stehen in config.php,
 * Vorlage ist config.example.php. Die Tabellen entstehen beim ersten Eintrag.
 */

/** Andere Webseiten, auf denen das Spiel liegt und diese Liste benutzt. Nur Protokoll und Domain, ohne Pfad. */
const ORIGINS = ['https://sebasjps.github.io'];
const LEVELS = ['normal', 'rushhour'];
const BOARD_SIZE = 10;
const NAME_MAX = 16;
const WEEK_MAX = 200;
const BODY_MAX = 4096;
/** Einträge pro Stunde, je Gerät und insgesamt */
const DEVICE_PER_HOUR = 20;
const ALL_PER_HOUR = 300;

function respond(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Erlaubt dem Browser, die Antwort auf einer der Seiten aus ORIGINS zu lesen. */
function allowOrigin(): void
{
    header('Vary: Origin');
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (in_array($origin, ORIGINS, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Methods: GET, POST');
        header('Access-Control-Allow-Headers: Content-Type');
        header('Access-Control-Max-Age: 86400');
    }
}

function connect(): PDO
{
    $config = require __DIR__ . '/config.php';
    return new PDO($config['dsn'], $config['user'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 4,
    ]);
}

function createTables(PDO $db): void
{
    $db->exec('CREATE TABLE IF NOT EXISTS trafix_scores (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        level VARCHAR(10) NOT NULL,
        name VARCHAR(32) NOT NULL,
        score INT UNSIGNED NOT NULL,
        week SMALLINT UNSIGNED NOT NULL,
        device CHAR(64) NOT NULL,
        created INT UNSIGNED NOT NULL,
        KEY best (level, score),
        KEY recent (created)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin');
    // Ein Name gehört dem Gerät, das ihn zuerst eingetragen hat.
    $db->exec('CREATE TABLE IF NOT EXISTS trafix_names (
        name_key VARCHAR(64) NOT NULL PRIMARY KEY,
        device CHAR(64) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin');
}

function run(PDO $db, string $sql, array $values): PDOStatement
{
    $statement = $db->prepare($sql);
    $statement->execute($values);
    return $statement;
}

/** Beste zuerst, bei gleicher Punktzahl der ältere Eintrag. */
function entries(PDO $db, string $level): array
{
    $rows = run($db, 'SELECT name, score, week, created FROM trafix_scores
        WHERE level = ? ORDER BY score DESC, id ASC LIMIT ' . BOARD_SIZE, [$level])->fetchAll();
    return array_map(static function (array $r): array {
        return [
            'name' => $r['name'],
            'score' => (int) $r['score'],
            'week' => (int) $r['week'],
            'at' => (int) $r['created'] * 1000,
        ];
    }, $rows);
}

/** Aufgeräumter Name oder null. Gleiche Regeln wie cleanName im Spiel. */
function cleanName($raw): ?string
{
    if (!is_string($raw)) {
        return null;
    }
    $name = preg_replace('/\s+/u', ' ', $raw);
    $name = $name === null ? null : preg_replace('/\p{C}+/u', '', $name);
    $name = $name === null ? '' : trim($name);
    $length = preg_match_all('/./us', $name);
    return $length >= 1 && $length <= NAME_MAX ? $name : null;
}

/** Liest und prüft einen Eintrag, null wenn etwas nicht stimmt. */
function readEntry(): ?array
{
    $body = file_get_contents('php://input', false, null, 0, BODY_MAX + 1);
    $data = is_string($body) && strlen($body) <= BODY_MAX ? json_decode($body, true) : null;
    if (!is_array($data)) {
        return null;
    }
    $level = $data['level'] ?? null;
    $name = cleanName($data['name'] ?? null);
    $score = $data['score'] ?? null;
    $week = $data['week'] ?? null;
    $device = $data['device'] ?? null;
    $valid = in_array($level, LEVELS, true)
        && $name !== null
        && is_int($score) && $score > 0
        && is_int($week) && $week >= 1 && $week <= WEEK_MAX
        && is_string($device) && preg_match('/\A[0-9a-f]{32}\z/', $device) === 1;
    // Die Kennung bleibt geheim: wer die Datenbank liest, kann damit nichts eintragen.
    return $valid
        ? ['level' => $level, 'name' => $name, 'score' => $score, 'week' => $week, 'device' => hash('sha256', $device)]
        : null;
}

/**
 * Mehr Fahrten entstehen bis zu dieser Woche nicht: in simulierten Städten waren es
 * höchstens rund 45 mal Woche im Quadrat. Nach Änderungen an der Balance neu messen.
 */
function maxScore(int $week): int
{
    return 60 * $week * $week + 60;
}

function tooMany(PDO $db, string $device): bool
{
    $since = time() - 3600;
    $all = run($db, 'SELECT COUNT(*) FROM trafix_scores WHERE created > ?', [$since])->fetchColumn();
    $own = run($db, 'SELECT COUNT(*) FROM trafix_scores WHERE created > ? AND device = ?', [$since, $device])->fetchColumn();
    return (int) $all >= ALL_PER_HOUR || (int) $own >= DEVICE_PER_HOUR;
}

function claimName(PDO $db, string $name, string $device): bool
{
    $key = function_exists('mb_strtolower') ? mb_strtolower($name, 'UTF-8') : strtolower($name);
    run($db, 'INSERT IGNORE INTO trafix_names (name_key, device) VALUES (?, ?)', [$key, $device]);
    $owner = run($db, 'SELECT device FROM trafix_names WHERE name_key = ?', [$key])->fetchColumn();
    return $owner === $device;
}

function add(PDO $db, array $e): void
{
    createTables($db);
    if (tooMany($db, $e['device'])) {
        respond(429, ['error' => 'tooMany']);
    }
    $better = run($db, 'SELECT COUNT(*) FROM trafix_scores WHERE level = ? AND score >= ?', [$e['level'], $e['score']])->fetchColumn();
    if ((int) $better >= BOARD_SIZE) {
        respond(200, ['entries' => entries($db, $e['level']), 'rank' => null]);
    }
    if (!claimName($db, $e['name'], $e['device'])) {
        respond(409, ['error' => 'nameTaken']);
    }
    run($db, 'INSERT INTO trafix_scores (level, name, score, week, device, created) VALUES (?, ?, ?, ?, ?, ?)', [
        $e['level'], $e['name'], $e['score'], $e['week'], $e['device'], time(),
    ]);
    $id = (int) $db->lastInsertId();
    $before = run($db, 'SELECT COUNT(*) FROM trafix_scores WHERE level = ? AND (score > ? OR (score = ? AND id < ?))', [
        $e['level'], $e['score'], $e['score'], $id,
    ])->fetchColumn();
    $rank = (int) $before + 1;
    respond(201, ['entries' => entries($db, $e['level']), 'rank' => $rank <= BOARD_SIZE ? $rank : null]);
}

function handle(): void
{
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    if ($method === 'GET') {
        $level = $_GET['level'] ?? null;
        if (!in_array($level, LEVELS, true)) {
            respond(400, ['error' => 'invalid']);
        }
        try {
            respond(200, ['entries' => entries(connect(), $level)]);
        } catch (PDOException $e) {
            if ($e->getCode() !== '42S02') {
                throw $e;
            }
            respond(200, ['entries' => []]); // noch kein Eintrag, also noch keine Tabelle
        }
    }
    if ($method === 'OPTIONS') {
        http_response_code(204); // Der Browser fragt vor einem Eintrag von einer anderen Seite nach.
        exit;
    }
    if ($method !== 'POST') {
        header('Allow: GET, POST, OPTIONS');
        respond(405, ['error' => 'method']);
    }
    // Diesen Typ dürfen andere Webseiten nur senden, wenn sie in ORIGINS stehen.
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
        respond(415, ['error' => 'type']);
    }
    $entry = readEntry();
    if ($entry === null) {
        respond(400, ['error' => 'invalid']);
    }
    if ($entry['score'] > maxScore($entry['week'])) {
        respond(422, ['error' => 'implausible']);
    }
    add(connect(), $entry);
}

ini_set('display_errors', '0');
allowOrigin();
if (!is_file(__DIR__ . '/config.php')) {
    respond(503, ['error' => 'unavailable']);
}
try {
    handle();
} catch (Throwable $e) {
    error_log('City Trafix: ' . $e->getMessage());
    respond(503, ['error' => 'unavailable']);
}
