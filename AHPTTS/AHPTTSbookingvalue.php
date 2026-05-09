<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSbookingvalue.php
用途：AHPTTS 訂票流程暫存資料

目前支援：
- saveStep2：暫存第 2 步路線、方向、日期
- getCurrent：讀取目前暫存 value
- resetValue：清除目前暫存 value

核心原則：
- value.php 負責暫存第 2～4 步輸入值
- 暫存欄位命名參照訂單表欄位
- 暫存資料由本檔自行存放於 session
- 本檔不建立正式訂單
- 本檔不產生 orderID
- 本檔不 INSERT 訂單表
- 正式寫入訂單由第 5 步 AHPTTBC.php 處理

第 2 步驗證：
- 路線必須 routearea = FB AND routestyle = freeway
- feetickettype 必須為 all 或 purchase tickets
- 路線必須 routestate = driving
- 日期必須為臺灣時間今天後第 3 天至第 33 天
- 指定日期與方向必須至少有一筆可訂座位
========================================================================== */

declare(strict_types=1);

session_start();

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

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
    json_response(false, '資料庫連線失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

/* ==========================================================================
[C 暫存設定]
========================================================================== */

const AHPTTS_VALUE_KEY = 'AHPTTS_BOOKING_VALUE';

function get_order_table_columns($conn): array
{
    $sql = "
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = N'訂單表'
        ORDER BY ORDINAL_POSITION
    ";

    $stmt = sqlsrv_query($conn, $sql);

    if ($stmt === false) {
        return [
            'orderID',
            'memberID',
            'orderdate',
            'traveldate',
            'schedule',
            'routeID',
            'routedirection',
            'routestain',
            'routestafinish',
            'fullticketvalue',
            'halfticketvalue',
            'orderprice',
            'orderstate',
            'paystate'
        ];
    }

    $columns = [];

    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $name = trim((string)($row['COLUMN_NAME'] ?? ''));

        if ($name !== '' && $name !== 'id') {
            $columns[] = $name;
        }
    }

    return $columns;
}

function default_order_like_value(array $columns): array
{
    $today = new DateTimeImmutable('today', new DateTimeZone('Asia/Taipei'));

    $defaultMap = [
        'orderID' => '',
        'memberID' => '',
        'orderdate' => $today->format('Y-m-d'),
        'traveldate' => '',
        'schedule' => '',
        'routeID' => '',
        'routedirection' => '',
        'routestain' => '',
        'routestafinish' => '',
        'fullticketvalue' => 0,
        'halfticketvalue' => 0,
        'orderprice' => 0,
        'orderstate' => 'draft',
        'paystate' => 'notpaying'
    ];

    $value = [];

    foreach ($columns as $column) {
        $value[$column] = $defaultMap[$column] ?? '';
    }

    if (!isset($value['orderstate'])) {
        $value['orderstate'] = 'draft';
    }

    if (!isset($value['paystate'])) {
        $value['paystate'] = 'notpaying';
    }

    return $value;
}

function get_current_value(array $columns): array
{
    $base = default_order_like_value($columns);

    if (!isset($_SESSION[AHPTTS_VALUE_KEY]) || !is_array($_SESSION[AHPTTS_VALUE_KEY])) {
        $_SESSION[AHPTTS_VALUE_KEY] = $base;
    }

    return array_merge($base, $_SESSION[AHPTTS_VALUE_KEY]);
}

function save_current_value(array $value): void
{
    $_SESSION[AHPTTS_VALUE_KEY] = $value;
}

/* ==========================================================================
[D action]
========================================================================== */

$body = read_json_body();
$action = trim((string)($body['action'] ?? ''));

$orderColumns = get_order_table_columns($conn);

if ($action === 'getCurrent') {
    $value = get_current_value($orderColumns);

    json_response(true, '目前訂票暫存資料讀取成功', [
        'columns' => $orderColumns,
        'value' => $value
    ]);
}

if ($action === 'resetValue') {
    unset($_SESSION[AHPTTS_VALUE_KEY]);

    json_response(true, '訂票暫存資料已清除', [
        'columns' => $orderColumns,
        'value' => default_order_like_value($orderColumns)
    ]);
}

if ($action !== 'saveStep2') {
    json_response(false, '不支援的 action', [], 400);
}

/* ==========================================================================
[E 接收第 2 步資料]
========================================================================== */

$memberID = trim((string)($body['memberID'] ?? ''));
$routeID = trim((string)($body['routeID'] ?? ''));
$directionMode = trim((string)($body['directionMode'] ?? 'in'));
$clientDirection = trim((string)($body['routedirection'] ?? ''));
$traveldate = trim((string)($body['traveldate'] ?? ''));

if ($memberID === '') {
    json_response(false, '缺少會員編號', [], 400);
}

if ($routeID === '') {
    json_response(false, '請選擇路線', [], 400);
}

if (!in_array($directionMode, ['in', 'out'], true)) {
    json_response(false, '方向格式錯誤', [], 400);
}

if ($traveldate === '') {
    json_response(false, '請選擇搭乘日期', [], 400);
}

/* ==========================================================================
[F 會員驗證]
========================================================================== */

$sqlMember = "
    SELECT TOP 1
        memberID,
        membername,
        membergmail,
        memberagree
    FROM 會員資料
    WHERE memberID = ?
";

$stmtMember = sqlsrv_query($conn, $sqlMember, [$memberID]);

if ($stmtMember === false) {
    json_response(false, '會員資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$member = sqlsrv_fetch_array($stmtMember, SQLSRV_FETCH_ASSOC);

if (!$member) {
    json_response(false, '查無會員資料，請重新登入', [], 403);
}

/* ==========================================================================
[G 路線驗證]
========================================================================== */

$sqlRoute = "
    SELECT TOP 1
        routeID,
        routename,
        routestart,
        routefinish,
        routestate,
        routearea,
        routestyle,
        billing,
        tickettype,
        feetickettype
    FROM 路線資料集
    WHERE routeID = ?
      AND routearea = 'FB'
      AND routestyle = 'freeway'
      AND feetickettype IN ('all', 'purchase tickets')
";

$stmtRoute = sqlsrv_query($conn, $sqlRoute, [$routeID]);

if ($stmtRoute === false) {
    json_response(false, '路線資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$route = sqlsrv_fetch_array($stmtRoute, SQLSRV_FETCH_ASSOC);

if (!$route) {
    json_response(false, '查無此可訂票國道客運路線', [], 404);
}

if (value_to_string($route['routestate'] ?? '') !== 'driving') {
    json_response(false, '此路線目前停駛，無法訂票', [], 400);
}

$routeStart = value_to_string($route['routestart'] ?? '');
$routeFinish = value_to_string($route['routefinish'] ?? '');

$serverDirection = $directionMode === 'out'
    ? $routeStart
    : $routeFinish;

if ($serverDirection === '') {
    $serverDirection = $clientDirection;
}

if ($serverDirection === '') {
    json_response(false, '方向資料無法建立', [], 400);
}

/* ==========================================================================
[H 日期驗證]
========================================================================== */

$tz = new DateTimeZone('Asia/Taipei');
$today = new DateTimeImmutable('today', $tz);

try {
    $travelDateObj = new DateTimeImmutable($traveldate, $tz);
} catch (Throwable $e) {
    json_response(false, '搭乘日期格式錯誤', [], 400);
}

$diffDays = (int)$today->diff($travelDateObj)->format('%r%a');

if ($diffDays < 3 || $diffDays > 33) {
    json_response(false, '搭乘日期僅可選擇今天後第 3 天至第 33 天', [], 400);
}

$sqlDate = "
    SELECT TOP 1
        [date],
        [depday]
    FROM 年份日期表
    WHERE [date] = ?
";

$stmtDate = sqlsrv_query($conn, $sqlDate, [$travelDateObj->format('Y-m-d')]);

if ($stmtDate === false) {
    json_response(false, '日期資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$dateRow = sqlsrv_fetch_array($stmtDate, SQLSRV_FETCH_ASSOC);

if (!$dateRow) {
    json_response(false, '查無此日期資料', [], 404);
}

$depday = value_to_string($dateRow['depday'] ?? '');

/* ==========================================================================
[I 座位驗證]
========================================================================== */

$sqlSeat = "
    SELECT TOP 1
        routeID,
        routedirection,
        [date],
        schedule,
        seatremain
    FROM 座位表
    WHERE routeID = ?
      AND routedirection = ?
      AND [date] = ?
      AND seatremain > 0
    ORDER BY schedule
";

$stmtSeat = sqlsrv_query($conn, $sqlSeat, [
    $routeID,
    $serverDirection,
    $travelDateObj->format('Y-m-d')
]);

if ($stmtSeat === false) {
    json_response(false, '座位資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$seat = sqlsrv_fetch_array($stmtSeat, SQLSRV_FETCH_ASSOC);

if (!$seat) {
    json_response(false, '此路線方向於指定日期已無可訂座位', [], 400);
}

/* ==========================================================================
[J 更新暫存 value]
========================================================================== */

$value = get_current_value($orderColumns);

$value['memberID'] = $memberID;
$value['orderdate'] = $today->format('Y-m-d');
$value['traveldate'] = $travelDateObj->format('Y-m-d');
$value['routeID'] = $routeID;
$value['routedirection'] = $serverDirection;

$value['schedule'] = '';
$value['routestain'] = '';
$value['routestafinish'] = '';
$value['fullticketvalue'] = 0;
$value['halfticketvalue'] = 0;
$value['orderprice'] = 0;

$value['orderstate'] = 'draft';
$value['paystate'] = 'notpaying';

$value['_flow'] = [
    'currentStep' => 2,
    'directionMode' => $directionMode,
    'depday' => $depday,
    'routeName' => value_to_string($route['routename'] ?? ''),
    'routeStart' => $routeStart,
    'routeFinish' => $routeFinish,
    'memberName' => value_to_string($member['membername'] ?? ''),
    'memberGmail' => value_to_string($member['membergmail'] ?? ''),
    'updatedtime' => (new DateTimeImmutable('now', $tz))->format('Y-m-d H:i:s')
];

save_current_value($value);

json_response(true, '第 2 步資料已暫存', [
    'columns' => $orderColumns,
    'value' => $value,
    'saved' => [
        'memberID' => $value['memberID'],
        'orderdate' => $value['orderdate'],
        'traveldate' => $value['traveldate'],
        'routeID' => $value['routeID'],
        'routedirection' => $value['routedirection'],
        'directionMode' => $value['_flow']['directionMode'],
        'depday' => $value['_flow']['depday'],
        'routeName' => $value['_flow']['routeName'],
        'routeStart' => $value['_flow']['routeStart'],
        'routeFinish' => $value['_flow']['routeFinish'],
        'orderstate' => $value['orderstate'],
        'paystate' => $value['paystate']
    ]
]);