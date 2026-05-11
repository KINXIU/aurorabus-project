<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSbookingdata.php
用途：AHPTTS 訂票系統資料供應端

目前支援：
- initStep2：初始化第 2 步資料
- getStep3Init：初始化第 3 步站點與可售區間
- getStep3Schedules：依第 3 步起訖站計算可訂時刻

資料來源：
- 會員資料
- 路線資料集
- 站點資訊
- 路線順行方向票價表
- 路線逆行方向票價表
- 座位表
- 年份日期表
- 路線時刻表
- 訂單表

核心原則：
- data.php 只負責查詢可選資料與驗算依據
- data.php 可自動補齊座位表基礎資料
- data.php 不暫存使用者選擇
- data.php 不建立正式訂單
========================================================================== */

declare(strict_types=1);

session_start();

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

const AHPTTS_VALUE_KEY = 'AHPTTS_BOOKING_VALUE';

/* ==========================================================================
[B 共用回應]
========================================================================== */

function json_response(bool $ok, string $message, array $data = [], int $status = 200): void
{
    http_response_code($status);

    echo json_encode([
        'ok' => $ok,
        'message' => $message,
        'data' => $data
    ], JSON_UNESCAPED_UNICODE);

    exit;
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);

    return is_array($data) ? $data : [];
}

function sql_errors_array(): array
{
    return sqlsrv_errors(SQLSRV_ERR_ERRORS) ?: [];
}

/* ==========================================================================
[C 格式處理]
========================================================================== */

function normalize_date_value(mixed $value): ?string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('Y-m-d');
    }

    $s = trim((string)($value ?? ''));

    if ($s === '') {
        return null;
    }

    try {
        return (new DateTimeImmutable($s))->format('Y-m-d');
    } catch (Throwable $e) {
        return null;
    }
}

function normalize_time_value(mixed $value): ?string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }

    $s = trim((string)($value ?? ''));

    if ($s === '') {
        return null;
    }

    try {
        return (new DateTimeImmutable($s))->format('H:i:s');
    } catch (Throwable $e) {
        return $s;
    }
}

function decode_data_json(mixed $dataJson): array
{
    if (is_array($dataJson)) {
        return $dataJson;
    }

    $text = trim((string)($dataJson ?? ''));

    if ($text === '') {
        return [];
    }

    $decoded = json_decode($text, true);

    return is_array($decoded) ? $decoded : [];
}

/* ==========================================================================
[D AHPTTS 暫存資料]
========================================================================== */

function get_current_booking_value(): array
{
    if (!isset($_SESSION[AHPTTS_VALUE_KEY]) || !is_array($_SESSION[AHPTTS_VALUE_KEY])) {
        return [];
    }

    return $_SESSION[AHPTTS_VALUE_KEY];
}

function require_step2_value(): array
{
    $value = get_current_booking_value();

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));

    if (
        $memberID === '' ||
        $routeID === '' ||
        $routedirection === '' ||
        $traveldate === ''
    ) {
        json_response(false, '尚未完成第 2 步資料，請先選擇路線、方向與日期', [], 400);
    }

    return $value;
}

function require_step3_value(): array
{
    $value = require_step2_value();

    $routestain = trim((string)($value['routestain'] ?? ''));
    $routestafinish = trim((string)($value['routestafinish'] ?? ''));
    $schedule = trim((string)($value['schedule'] ?? ''));

    $flow = isset($value['_flow']) && is_array($value['_flow'])
        ? $value['_flow']
        : [];

    $startNo = (int)($flow['startNo'] ?? $flow['fromNo'] ?? 0);
    $finishNo = (int)($flow['finishNo'] ?? $flow['toNo'] ?? 0);

    if (
        $routestain === '' ||
        $routestafinish === '' ||
        $schedule === '' ||
        $startNo <= 0 ||
        $finishNo <= $startNo
    ) {
        json_response(false, '尚未完成第 3 步資料，請先選擇起訖站點與時刻', [], 400);
    }

    return $value;
}

/* ==========================================================================
[E 資料庫連線]
========================================================================== */

$serverName = "localhost\\SQLEXPRESS01";

$connectionOptions = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    json_response(false, '資料庫連線失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

/* ==========================================================================
[F USP 呼叫]
========================================================================== */

function fetch_usp_json($conn, array $params): void
{
    /*
      對應 dbo.usp_AHPTTSbookingdata：
      1. @action
      2. @memberID
      3. @routeID
      4. @routedirection
      5. @traveldate
      6. @depday
      7. @directionMode
      8. @fromNo
      9. @toNo
      10. @schedule
    */

    $sql = "{CALL dbo.usp_AHPTTSbookingdata(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)}";

    if (count($params) !== 10) {
        json_response(false, 'AHPTTSbookingdata USP 參數數量錯誤', [
            'expected' => 10,
            'actual' => count($params)
        ], 500);
    }

    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        json_response(false, 'AHPTTSbookingdata USP 執行失敗', [
            'errors' => sql_errors_array()
        ], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    if (!$row) {
        json_response(false, 'AHPTTSbookingdata USP 無回傳資料', [], 500);
    }

    $ok = (bool)($row['ok'] ?? false);
    $status = (int)($row['status'] ?? ($ok ? 200 : 500));
    $message = trim((string)($row['message'] ?? ($ok ? '資料載入成功' : '資料載入失敗')));
    $data = decode_data_json($row['dataJson'] ?? '{}');

    json_response($ok, $message, $data, $status);
}

/* ==========================================================================
[G Action 分流]
========================================================================== */

$body = read_json_body();
$action = trim((string)($body['action'] ?? ''));

if ($action === '') {
    json_response(false, '缺少 action', [], 400);
}

/* --------------------------------------------------------------------------
[1] initStep2
用途：
- 第 2 步初始化
- 載入會員資料、路線、日期、時刻、票價、座位
-------------------------------------------------------------------------- */

if ($action === 'initStep2') {
    $memberID = trim((string)($body['memberID'] ?? ''));

    fetch_usp_json($conn, [
        $action,
        $memberID,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null
    ]);
}

/* --------------------------------------------------------------------------
[2] getStep3Init
用途：
- 第 3 步初始化
- 從 session 讀取第 2 步資料
- 查詢站點與可販售區間
-------------------------------------------------------------------------- */

if ($action === 'getStep3Init') {
    $value = require_step2_value();

    $flow = isset($value['_flow']) && is_array($value['_flow'])
        ? $value['_flow']
        : [];

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = normalize_date_value($value['traveldate'] ?? '');
    $depday = trim((string)($flow['depday'] ?? ''));
    $directionMode = trim((string)($flow['directionMode'] ?? ''));

    fetch_usp_json($conn, [
        $action,
        $memberID,
        $routeID,
        $routedirection,
        $traveldate,
        $depday,
        $directionMode,
        null,
        null,
        null
    ]);
}

/* --------------------------------------------------------------------------
[3] getStep3Schedules
用途：
- 第 3 步選擇起訖站後載入可預訂時刻
- JS 目前送 startNo / finishNo
- 相容舊格式 fromNo / toNo
-------------------------------------------------------------------------- */

if ($action === 'getStep3Schedules') {
    $value = require_step2_value();

    $flow = isset($value['_flow']) && is_array($value['_flow'])
        ? $value['_flow']
        : [];

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = normalize_date_value($value['traveldate'] ?? '');
    $depday = trim((string)($flow['depday'] ?? ''));
    $directionMode = trim((string)($flow['directionMode'] ?? ''));

    $fromNo = (int)($body['startNo'] ?? $body['fromNo'] ?? 0);
    $toNo = (int)($body['finishNo'] ?? $body['toNo'] ?? 0);

    fetch_usp_json($conn, [
        $action,
        $memberID,
        $routeID,
        $routedirection,
        $traveldate,
        $depday,
        $directionMode,
        $fromNo,
        $toNo,
        null
    ]);
}

/* --------------------------------------------------------------------------
[4] getStep4Init
用途：
- 第 4 步初始化
- 從 session 讀取第 2～3 步資料
- 查詢全票、半票、剩餘座位與目前摘要
-------------------------------------------------------------------------- */

if ($action === 'getStep4Init') {
    $value = require_step3_value();

    $flow = isset($value['_flow']) && is_array($value['_flow'])
        ? $value['_flow']
        : [];

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = normalize_date_value($value['traveldate'] ?? '');
    $depday = trim((string)($flow['depday'] ?? ''));
    $directionMode = trim((string)($flow['directionMode'] ?? ''));

    $fromNo = (int)($flow['startNo'] ?? $flow['fromNo'] ?? 0);
    $toNo = (int)($flow['finishNo'] ?? $flow['toNo'] ?? 0);
    $schedule = normalize_time_value($value['schedule'] ?? '');

    fetch_usp_json($conn, [
        $action,
        $memberID,
        $routeID,
        $routedirection,
        $traveldate,
        $depday,
        $directionMode,
        $fromNo,
        $toNo,
        $schedule
    ]);
}

json_response(false, '不支援的 action', [], 400);
?>