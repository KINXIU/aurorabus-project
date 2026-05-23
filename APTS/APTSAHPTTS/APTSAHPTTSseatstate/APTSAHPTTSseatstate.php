<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');
require_once __DIR__ . '/../../APTSauthguard.php';

/* --------------------------------------------------------------------------
   [A] Response And Request Helpers
   -------------------------------------------------------------------------- */

function json_response(bool $ok, string $message, array $extra = [], int $status = 200): void
{
    http_response_code($status);
    echo json_encode(array_merge([
        'ok' => $ok,
        'message' => $message,
    ], $extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_payload(): array
{
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        return $_GET;
    }

    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);

    if (is_array($data)) {
        return $data;
    }

    return !empty($_POST) ? $_POST : [];
}

function sql_errors(): array
{
    if (!function_exists('sqlsrv_errors')) {
        return [];
    }

    $errors = sqlsrv_errors(SQLSRV_ERR_ERRORS);
    return is_array($errors) ? $errors : [];
}

function db_fail(string $message = '資料庫操作失敗'): void
{
    json_response(false, $message, ['errors' => sql_errors()], 500);
}

function require_string(array $payload, string $key, string $message): string
{
    $value = trim((string)($payload[$key] ?? ''));
    if ($value === '') {
        json_response(false, $message, [], 400);
    }
    return $value;
}

function normalize_date_value(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('Y-m-d');
    }

    $text = trim((string)($value ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $text)) {
        json_response(false, '日期格式錯誤', [], 400);
    }

    return $text;
}

function normalize_time_value(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }

    $text = trim((string)($value ?? ''));

    if (preg_match('/^\d{2}:\d{2}$/', $text)) {
        return $text . ':00';
    }

    if (preg_match('/^\d{2}:\d{2}:\d{2}/', $text)) {
        return substr($text, 0, 8);
    }

    json_response(false, '班次時間格式錯誤', [], 400);
}

function normalize_date_or_throw(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('Y-m-d');
    }

    $text = trim((string)($value ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $text)) {
        throw new RuntimeException('日期格式錯誤');
    }

    return $text;
}

function normalize_time_or_throw(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }

    $text = trim((string)($value ?? ''));

    if (preg_match('/^\d{2}:\d{2}$/', $text)) {
        return $text . ':00';
    }

    if (preg_match('/^\d{2}:\d{2}:\d{2}/', $text)) {
        return substr($text, 0, 8);
    }

    throw new RuntimeException('班次時間格式錯誤');
}

function scalar_int_or_throw(mixed $value, string $message = '座位上限必須為整數'): int
{
    if (is_int($value)) {
        return $value;
    }

    if (is_numeric($value) && (string)(int)$value === trim((string)$value)) {
        return (int)$value;
    }

    throw new RuntimeException($message);
}

function date_range(): array
{
    $today = new DateTimeImmutable('today', new DateTimeZone('Asia/Taipei'));

    return [
        'min' => $today->modify('+3 days')->format('Y-m-d'),
        'max' => $today->modify('+33 days')->format('Y-m-d'),
    ];
}

function assert_editable_date(string $date): void
{
    $range = date_range();

    if ($date < $range['min'] || $date > $range['max']) {
        json_response(false, '僅可修改今天後第 3 天至第 33 天的座位資料', ['range' => $range], 400);
    }
}

/* --------------------------------------------------------------------------
   [B] Stored Procedure Helpers
   -------------------------------------------------------------------------- */

function call_seatstate_usp($conn, array $args): array
{
    $sql = "
        EXEC dbo.usp_APTSAHPTTSseatstate
            @Action = ?,
            @RouteID = ?,
            @RouteDirection = ?,
            @Date = ?,
            @Schedule = ?,
            @SeatId = ?,
            @NewSeatRemain = ?
    ";

    $params = [
        $args['action'] ?? null,
        $args['routeID'] ?? null,
        $args['routedirection'] ?? null,
        $args['date'] ?? null,
        $args['schedule'] ?? null,
        $args['seatId'] ?? null,
        $args['newSeatRemain'] ?? null,
    ];

    $stmt = sqlsrv_query($conn, $sql, $params);
    if ($stmt === false) {
        db_fail('資料庫程序執行失敗');
    }

    $rows = [];
    while (($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) !== null) {
        if ($row === false) {
            db_fail('資料讀取失敗');
        }
        $rows[] = $row;
    }

    return $rows;
}

function call_seatstate_usp_one($conn, array $args): ?array
{
    $rows = call_seatstate_usp($conn, $args);
    return $rows[0] ?? null;
}

function status_from_row(?array $row, string $fallbackMessage = '操作失敗'): array
{
    if (!$row) {
        return ['ok' => false, 'message' => $fallbackMessage, 'status' => 500];
    }

    $ok = filter_var($row['ok'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($ok === null) {
        $ok = (int)($row['ok'] ?? 0) === 1;
    }

    return [
        'ok' => $ok,
        'message' => (string)($row['message'] ?? $fallbackMessage),
        'status' => (int)($row['status'] ?? ($ok ? 200 : 400)),
        'row' => $row,
    ];
}

/* --------------------------------------------------------------------------
   [C] Action Validation
   -------------------------------------------------------------------------- */

$payload = read_payload();
$action = trim((string)($payload['action'] ?? ''));
$allowedActions = [
    'getRoutes',
    'getDirections',
    'getSeatSchedules',
    'updateSeatLimit',
    'batchUpdateSeatLimit',
];

if ($action === '') {
    json_response(false, '缺少 action', [], 400);
}

if (!in_array($action, $allowedActions, true)) {
    json_response(false, '不支援的 action', [], 400);
}

/* --------------------------------------------------------------------------
   [D] Database
   -------------------------------------------------------------------------- */

if (!function_exists('sqlsrv_connect')) {
    json_response(false, '伺服器未啟用 sqlsrv 擴充套件', [], 500);
}

$serverName = 'localhost\\SQLEXPRESS01';
$connectionOptions = [
    'Database' => 'AuroraBus',
    'CharacterSet' => 'UTF-8',
    'Encrypt' => false,
    'TrustServerCertificate' => true,
];

$conn = sqlsrv_connect($serverName, $connectionOptions);
if ($conn === false) {
    db_fail('資料庫連線失敗');
}

apts_require_backend_guard_for_action($action, [
    'getSeatSchedules',
    'updateSeatLimit',
    'batchUpdateSeatLimit',
], ['A', 'B']);

/* --------------------------------------------------------------------------
   [E] Actions
   -------------------------------------------------------------------------- */

if ($action === 'getRoutes') {
    $rows = call_seatstate_usp($conn, [
        'action' => 'getRoutes',
    ]);

    json_response(true, '路線已載入', ['routes' => $rows]);
}

if ($action === 'getDirections') {
    $routeID = require_string($payload, 'routeID', '請先選擇路線');

    $rows = call_seatstate_usp($conn, [
        'action' => 'getDirections',
        'routeID' => $routeID,
    ]);

    if (count($rows) === 0) {
        json_response(false, '僅可管理可訂票國道客運路線', [], 400);
    }

    json_response(true, '方向已載入', ['directions' => $rows]);
}

if ($action === 'getSeatSchedules') {
    $routeID = require_string($payload, 'routeID', '請先選擇路線');
    $direction = require_string($payload, 'routedirection', '請先選擇方向');
    $date = normalize_date_value($payload['date'] ?? '');

    assert_editable_date($date);

    $ensureRow = call_seatstate_usp_one($conn, [
        'action' => 'ensureSeatSchedules',
        'routeID' => $routeID,
        'routedirection' => $direction,
        'date' => $date,
    ]);

    $ensure = status_from_row($ensureRow, '座位資料自動建立失敗');
    if (!$ensure['ok']) {
        json_response(false, $ensure['message'], ['errors' => sql_errors()], $ensure['status']);
    }

    $rows = call_seatstate_usp($conn, [
        'action' => 'getSeatSchedules',
        'routeID' => $routeID,
        'routedirection' => $direction,
        'date' => $date,
    ]);

    $meta = $rows[0] ?? null;
    if (!$meta) {
        $meta = call_seatstate_usp_one($conn, [
            'action' => 'getRouteMeta',
            'routeID' => $routeID,
        ]) ?? [];
    }

    json_response(true, '班次座位資料已載入', [
        'rows' => $rows,
        'createdCount' => (int)($ensure['row']['createdCount'] ?? 0),
        'range' => date_range(),
        'meta' => $meta,
    ]);
}

function update_one_seat_limit_via_usp($conn, array $item): array
{
    $id = scalar_int_or_throw($item['id'] ?? null, '座位資料 id 錯誤');
    if ($id <= 0) {
        throw new RuntimeException('座位資料 id 錯誤');
    }

    $routeID = trim((string)($item['routeID'] ?? ''));
    $direction = trim((string)($item['routedirection'] ?? ''));
    $date = normalize_date_or_throw($item['date'] ?? '');
    $schedule = normalize_time_or_throw($item['schedule'] ?? '');
    $newSeatRemain = scalar_int_or_throw($item['newSeatRemain'] ?? null, '剩餘座位必須為整數');

    if ($routeID === '' || $direction === '') {
        throw new RuntimeException('座位資料條件不完整');
    }

    if ($newSeatRemain < 0) {
        throw new RuntimeException('剩餘座位不可為負數');
    }

    if ($newSeatRemain > 30) {
        throw new RuntimeException('剩餘座位不可超過 30');
    }

    $resultRow = call_seatstate_usp_one($conn, [
        'action' => 'updateSeatLimit',
        'routeID' => $routeID,
        'routedirection' => $direction,
        'date' => $date,
        'schedule' => $schedule,
        'seatId' => $id,
        'newSeatRemain' => $newSeatRemain,
    ]);

    $result = status_from_row($resultRow, '更新失敗，請重新查詢後再試');
    if (!$result['ok']) {
        throw new RuntimeException($result['message']);
    }

    return [
        'id' => (int)($result['row']['id'] ?? $id),
        'seatlimit' => (int)($result['row']['seatlimit'] ?? 0),
        'seatordered' => (int)($result['row']['seatordered'] ?? 0),
        'seatremain' => (int)($result['row']['seatremain'] ?? $newSeatRemain),
        'paidOrderedCount' => (int)($result['row']['paidOrderedCount'] ?? 0),
    ];
}

if ($action === 'updateSeatLimit' || $action === 'batchUpdateSeatLimit') {
    $rows = [];

    if ($action === 'updateSeatLimit') {
        $rows[] = $payload;
    } else {
        $rows = $payload['rows'] ?? [];
        if (!is_array($rows)) {
            json_response(false, '批次更新資料格式錯誤', [], 400);
        }
    }

    if (count($rows) === 0) {
        json_response(false, '沒有需要更新的座位資料', [], 400);
    }

    if (!sqlsrv_begin_transaction($conn)) {
        db_fail('交易啟動失敗');
    }

    $updated = [];

    try {
        foreach ($rows as $row) {
            if (!is_array($row)) {
                throw new RuntimeException('批次更新資料格式錯誤');
            }

            $updated[] = update_one_seat_limit_via_usp($conn, $row);
        }
    } catch (Throwable $e) {
        sqlsrv_rollback($conn);
        json_response(false, $e->getMessage() ?: '更新失敗，請重新查詢後再試', ['errors' => sql_errors()], 400);
    }

    if (!sqlsrv_commit($conn)) {
        sqlsrv_rollback($conn);
        db_fail('更新失敗，請重新查詢後再試');
    }

    json_response(true, '座位資料已成功更新', ['updated' => $updated]);
}

json_response(false, '不支援的 action', [], 400);
?>
