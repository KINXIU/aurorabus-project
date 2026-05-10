<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBC.php
用途：AHPTTS 第 5 步｜確認訂單後正式寫入訂單表與付款資料表

支援 action：
- submitOrder：正式建立訂單與付款資料

訂單編號：
- {YYYY}{MM}{DD}{001}
- 範例：20260510001

付款編號：
- ABP{routeID}{YYYY}{MM}{DD}{0001}
- 範例：ABP5711202605100001

核心原則：
- 第 2～4 步資料來自 AHPTTSbookingvalue.php 的 session value
- 本檔才正式 INSERT 訂單表
- 本檔同步 INSERT 付款資料表
- 送出前重新檢查會員、票數、金額、座位區間
========================================================================== */

declare(strict_types=1);

session_start();

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

const AHPTTS_VALUE_KEY = 'AHPTTS_BOOKING_VALUE';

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

function value_to_string(mixed $value, string $format = 'Y-m-d'): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format($format);
    }
    return trim((string)($value ?? ''));
}

function time_to_string(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }
    return trim((string)($value ?? ''));
}

function get_client_ip(): string
{
    return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45);
}

function get_user_agent(): string
{
    return substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 500);
}

/* ==========================================================================
[B 資料庫連線]
========================================================================== */

$serverName = "localhost\\SQLEXPRESS01";

$connectionOptions = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    json_response(false, '資料庫連線失敗', ['errors' => sql_errors_array()], 500);
}

/* ==========================================================================
[C 共用資料表欄位工具]
========================================================================== */

function get_table_columns($conn, string $tableName): array
{
    $sql = "
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = ?
        ORDER BY ORDINAL_POSITION
    ";

    $stmt = sqlsrv_query($conn, $sql, [$tableName]);

    if ($stmt === false) {
        return [];
    }

    $columns = [];
    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $name = value_to_string($row['COLUMN_NAME'] ?? '');
        if ($name !== '') {
            $columns[] = $name;
        }
    }

    return $columns;
}

function has_column(array $columns, string $name): bool
{
    return in_array($name, $columns, true);
}

/* ==========================================================================
[D 取得暫存 value]
========================================================================== */

function get_booking_value(): array
{
    if (!isset($_SESSION[AHPTTS_VALUE_KEY]) || !is_array($_SESSION[AHPTTS_VALUE_KEY])) {
        json_response(false, '查無訂票暫存資料，請重新操作訂票流程', [], 400);
    }

    return $_SESSION[AHPTTS_VALUE_KEY];
}

/* ==========================================================================
[E 查會員]
========================================================================== */

function get_member($conn, string $memberID): array
{
    $sql = "
        SELECT TOP 1
            memberID,
            membername,
            membergmail,
            memberagree,
            memberpurview
        FROM dbo.[會員資料]
        WHERE RTRIM(memberID) = RTRIM(?)
    ";

    $stmt = sqlsrv_query($conn, $sql, [$memberID]);

    if ($stmt === false) {
        json_response(false, '會員資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $member = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    if (!$member) {
        json_response(false, '查無會員資料，請重新登入', [], 403);
    }

    return $member;
}

/* ==========================================================================
[F 站點編號查詢：正式送出前重算區間用]
========================================================================== */

function get_station_no($conn, string $routeID, string $directionMode, string $stationName): int
{
    $column = $directionMode === 'out' ? 'staoutno' : 'stainno';

    $sql = "
        SELECT TOP 1 {$column} AS stationNo
        FROM dbo.[站點資訊]
        WHERE RTRIM(routeID) = RTRIM(?)
          AND LTRIM(RTRIM(staname)) = LTRIM(RTRIM(?))
    ";

    $stmt = sqlsrv_query($conn, $sql, [$routeID, $stationName]);

    if ($stmt === false) {
        json_response(false, '站點資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    $no = (int)($row['stationNo'] ?? 0);

    if ($no <= 0) {
        json_response(false, '站點編號無法取得，請返回重新選擇站點', [], 400);
    }

    return $no;
}

/* ==========================================================================
[G 可用座位檢查]
========================================================================== */

function get_seat_limit($conn, array $value): int
{
    $sql = "
        SELECT TOP 1 seatlimit
        FROM dbo.[座位表]
        WHERE RTRIM(routeID) = RTRIM(?)
          AND RTRIM(routedirection) = RTRIM(?)
          AND [date] = ?
          AND schedule = ?
    ";

    $stmt = sqlsrv_query($conn, $sql, [
        value_to_string($value['routeID'] ?? ''),
        value_to_string($value['routedirection'] ?? ''),
        value_to_string($value['traveldate'] ?? ''),
        time_to_string($value['schedule'] ?? '')
    ]);

    if ($stmt === false) {
        json_response(false, '座位表查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    $seatLimit = (int)($row['seatlimit'] ?? 0);

    if ($seatLimit <= 0) {
        json_response(false, '此班次目前未開放訂票', [], 400);
    }

    return $seatLimit;
}

function get_segment_used($conn, array $value, int $startNo, int $finishNo): int
{
    $sql = "
        SELECT
            ISNULL(SUM(ISNULL(o.fullticketvalue, 0) + ISNULL(o.halfticketvalue, 0)), 0) AS usedSeats
        FROM dbo.[訂單表] o
        INNER JOIN dbo.[站點資訊] s1
            ON RTRIM(s1.routeID) = RTRIM(o.routeID)
           AND LTRIM(RTRIM(s1.staname)) = LTRIM(RTRIM(o.routestain))
        INNER JOIN dbo.[站點資訊] s2
            ON RTRIM(s2.routeID) = RTRIM(o.routeID)
           AND LTRIM(RTRIM(s2.staname)) = LTRIM(RTRIM(o.routestafinish))
        WHERE RTRIM(o.routeID) = RTRIM(?)
          AND RTRIM(o.routedirection) = RTRIM(?)
          AND o.traveldate = ?
          AND o.schedule = ?
          AND o.orderstate IN ('notpaying', 'paid', 'success')
          AND o.paystate IN ('notpaying', 'success')
          AND (
                CASE WHEN ? = 'out' THEN s1.staoutno ELSE s1.stainno END
              ) < ?
          AND (
                CASE WHEN ? = 'out' THEN s2.staoutno ELSE s2.stainno END
              ) > ?
    ";

    $params = [
        value_to_string($value['routeID'] ?? ''),
        value_to_string($value['routedirection'] ?? ''),
        value_to_string($value['traveldate'] ?? ''),
        time_to_string($value['schedule'] ?? ''),
        value_to_string($value['_flow']['directionMode'] ?? 'in'),
        $finishNo,
        value_to_string($value['_flow']['directionMode'] ?? 'in'),
        $startNo
    ];

    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        json_response(false, '區間座位占用查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    return (int)($row['usedSeats'] ?? 0);
}

/* ==========================================================================
[H 編號產生]
========================================================================== */

function create_order_id($conn, DateTimeImmutable $now): string
{
    $prefix = $now->format('Ymd');

    $sql = "
        SELECT MAX(orderID) AS maxID
        FROM dbo.[訂單表] WITH (UPDLOCK, HOLDLOCK)
        WHERE orderID LIKE ?
          AND LEN(orderID) = 11
    ";

    $stmt = sqlsrv_query($conn, $sql, [$prefix . '%']);

    if ($stmt === false) {
        json_response(false, '訂單編號產生失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    $maxID = value_to_string($row['maxID'] ?? '');

    $seq = 1;

    if ($maxID !== '') {
        $last = (int)substr($maxID, -3);
        $seq = $last + 1;
    }

    if ($seq > 999) {
        json_response(false, '今日訂單編號已達上限', [], 500);
    }

    return $prefix . str_pad((string)$seq, 3, '0', STR_PAD_LEFT);
}

function create_payment_id($conn, string $routeID, DateTimeImmutable $now): string
{
    $prefix = 'ABP' . $routeID . $now->format('Ymd');

    $sql = "
        SELECT MAX(paymentID) AS maxID
        FROM dbo.[付款資料表] WITH (UPDLOCK, HOLDLOCK)
        WHERE paymentID LIKE ?
          AND LEN(paymentID) = ?
    ";

    $stmt = sqlsrv_query($conn, $sql, [
        $prefix . '%',
        strlen($prefix) + 4
    ]);

    if ($stmt === false) {
        json_response(false, '付款編號產生失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    $maxID = value_to_string($row['maxID'] ?? '');

    $seq = 1;

    if ($maxID !== '') {
        $last = (int)substr($maxID, -4);
        $seq = $last + 1;
    }

    if ($seq > 9999) {
        json_response(false, '今日付款編號已達上限', [], 500);
    }

    return $prefix . str_pad((string)$seq, 4, '0', STR_PAD_LEFT);
}

/* ==========================================================================
[I 正式流程]
========================================================================== */

$body = read_json_body();
$action = value_to_string($body['action'] ?? '');

if ($action !== 'submitOrder') {
    json_response(false, '不支援的 action', [], 400);
}

$memberID = value_to_string($body['memberID'] ?? '');

if ($memberID === '') {
    json_response(false, '缺少會員編號', [], 400);
}

$value = get_booking_value();

if (value_to_string($value['memberID'] ?? '') !== $memberID) {
    json_response(false, '會員身分與訂票資料不一致，請重新登入或重新訂票', [], 403);
}

$required = [
    'memberID',
    'traveldate',
    'schedule',
    'routeID',
    'routedirection',
    'routestain',
    'routestafinish',
    'fullticketvalue',
    'halfticketvalue',
    'orderprice'
];

foreach ($required as $key) {
    if (!array_key_exists($key, $value) || value_to_string($value[$key]) === '') {
        json_response(false, "訂單資料不完整：{$key}", [], 400);
    }
}

$fullCount = (int)($value['fullticketvalue'] ?? 0);
$halfCount = (int)($value['halfticketvalue'] ?? 0);
$totalCount = $fullCount + $halfCount;
$orderPrice = (int)($value['orderprice'] ?? 0);

if ($totalCount < 1) {
    json_response(false, '至少需選擇一張票', [], 400);
}

if ($totalCount > 6) {
    json_response(false, '每筆訂單最多只能購買 6 張票', [], 400);
}

if ($orderPrice <= 0) {
    json_response(false, '訂單金額錯誤', [], 400);
}

$member = get_member($conn, $memberID);
$membergmail = value_to_string($member['membergmail'] ?? '');

if ($membergmail === '') {
    json_response(false, '會員 Gmail 尚未設定，無法建立付款資料', [], 400);
}

$directionMode = value_to_string($value['_flow']['directionMode'] ?? 'in');
if (!in_array($directionMode, ['in', 'out'], true)) {
    $directionMode = 'in';
}

$startNo = (int)($value['_flow']['startNo'] ?? 0);
$finishNo = (int)($value['_flow']['finishNo'] ?? 0);

if ($startNo <= 0 || $finishNo <= 0) {
    $startNo = get_station_no($conn, value_to_string($value['routeID']), $directionMode, value_to_string($value['routestain']));
    $finishNo = get_station_no($conn, value_to_string($value['routeID']), $directionMode, value_to_string($value['routestafinish']));
}

if ($startNo >= $finishNo) {
    json_response(false, '起訖站點區間錯誤', [], 400);
}

$seatLimit = get_seat_limit($conn, $value);
$segmentUsed = get_segment_used($conn, $value, $startNo, $finishNo);
$segmentRemain = $seatLimit - $segmentUsed;

if ($segmentRemain < $totalCount) {
    json_response(false, "此區間剩餘座位不足，目前剩餘 {$segmentRemain} 位", [], 400);
}

$paymentColumns = get_table_columns($conn, '付款資料表');
$paymentGmailColumn = has_column($paymentColumns, 'membergmail')
    ? 'membergmail'
    : (has_column($paymentColumns, 'gmail') ? 'gmail' : '');

if ($paymentGmailColumn === '') {
    json_response(false, '付款資料表缺少 Gmail 欄位', [], 500);
}

$tz = new DateTimeZone('Asia/Taipei');
$now = new DateTimeImmutable('now', $tz);

if (!sqlsrv_begin_transaction($conn)) {
    json_response(false, '交易啟動失敗', ['errors' => sql_errors_array()], 500);
}

try {
    $orderID = create_order_id($conn, $now);
    $paymentID = create_payment_id($conn, value_to_string($value['routeID']), $now);

    $sqlOrder = "
        INSERT INTO dbo.[訂單表]
        (
            orderID,
            memberID,
            orderdate,
            traveldate,
            schedule,
            routeID,
            routedirection,
            routestain,
            routestafinish,
            fullticketvalue,
            halfticketvalue,
            orderprice,
            orderstate,
            paystate
        )
        VALUES
        (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ";

    $paramsOrder = [
        $orderID,
        $memberID,
        $now->format('Y-m-d'),
        value_to_string($value['traveldate']),
        time_to_string($value['schedule']),
        value_to_string($value['routeID']),
        value_to_string($value['routedirection']),
        value_to_string($value['routestain']),
        value_to_string($value['routestafinish']),
        $fullCount,
        $halfCount,
        $orderPrice,
        'notpaying',
        'notpaying'
    ];

    $stmtOrder = sqlsrv_query($conn, $sqlOrder, $paramsOrder);

    if ($stmtOrder === false) {
        throw new RuntimeException('訂單資料寫入失敗');
    }

    $sqlPayment = "
        INSERT INTO dbo.[付款資料表]
        (
            paymentID,
            orderID,
            memberID,
            {$paymentGmailColumn},
            orderprice,
            paystate,
            cardlast4,
            createdtime,
            paidtime,
            verifiedresult,
            failreason,
            requestIP,
            useragent
        )
        VALUES
        (?, ?, ?, ?, ?, ?, ?, SYSDATETIME(), NULL, NULL, NULL, ?, ?)
    ";

    $paramsPayment = [
        $paymentID,
        $orderID,
        $memberID,
        $membergmail,
        $orderPrice,
        'notpaying',
        '0000',
        get_client_ip(),
        get_user_agent()
    ];

    $stmtPayment = sqlsrv_query($conn, $sqlPayment, $paramsPayment);

    if ($stmtPayment === false) {
        throw new RuntimeException('付款資料建立失敗');
    }

    if (!sqlsrv_commit($conn)) {
        throw new RuntimeException('交易提交失敗');
    }

    $value['orderID'] = $orderID;
    $value['orderstate'] = 'notpaying';
    $value['paystate'] = 'notpaying';
    $value['_flow']['paymentID'] = $paymentID;
    $value['_flow']['currentStep'] = 5;
    $value['_flow']['submittedtime'] = $now->format('Y-m-d H:i:s');

    $_SESSION[AHPTTS_VALUE_KEY] = $value;

    json_response(true, '訂單與付款資料已建立', [
        'orderID' => $orderID,
        'paymentID' => $paymentID,
        'memberID' => $memberID,
        'orderprice' => $orderPrice,
        'orderstate' => 'notpaying',
        'paystate' => 'notpaying',
        'next' => [
            'orderID' => $orderID,
            'paymentID' => $paymentID
        ]
    ]);
} catch (Throwable $e) {
    sqlsrv_rollback($conn);

    json_response(false, $e->getMessage(), [
        'errors' => sql_errors_array()
    ], 500);
}