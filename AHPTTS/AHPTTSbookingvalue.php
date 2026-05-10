<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSbookingvalue.php
用途：AHPTTS 訂票流程暫存資料

目前支援：
- saveStep2：暫存第 2 步路線、方向、日期
- saveStep3：暫存第 3 步起站、訖站、時刻
- saveStep4：暫存第 4 步票種、票數與金額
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

function normalize_time(string $time): string
{
    $time = trim($time);
    if ($time === '') return '';

    try {
        return (new DateTimeImmutable($time))->format('H:i:s');
    } catch (Throwable $e) {
        return $time;
    }
}

/* ========================================================================== */
/* [B 資料庫連線]                                                            */
/* ========================================================================== */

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

    if (!isset($value['orderstate'])) $value['orderstate'] = 'draft';
    if (!isset($value['paystate'])) $value['paystate'] = 'notpaying';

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

function get_route($conn, string $routeID): array
{
    $sql = "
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

    $stmt = sqlsrv_query($conn, $sql, [$routeID]);
    if ($stmt === false) {
        json_response(false, '路線資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $route = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    if (!$route) {
        json_response(false, '查無此可訂票國道客運路線', [], 404);
    }

    return $route;
}

function get_direction_mode(array $route, string $routedirection, string $fallback = 'in'): string
{
    if (in_array($fallback, ['in', 'out'], true)) return $fallback;

    $start = value_to_string($route['routestart'] ?? '');
    $finish = value_to_string($route['routefinish'] ?? '');

    if ($routedirection === $start) return 'out';
    if ($routedirection === $finish) return 'in';
    return 'in';
}

function get_direction_keys(string $directionMode): array
{
    if ($directionMode === 'out') {
        return [
            'startKey' => 'staoutstartno',
            'finishKey' => 'staoutfinishno',
            'stopNoKey' => 'staoutno',
            'fareTable' => '路線逆行方向票價表'
        ];
    }

    return [
        'startKey' => 'stainstartno',
        'finishKey' => 'stainfinishno',
        'stopNoKey' => 'stainno',
        'fareTable' => '路線順行方向票價表'
    ];
}

function get_stops($conn, string $routeID, string $directionMode): array
{
    $keys = get_direction_keys($directionMode);
    $stopNoKey = $keys['stopNoKey'];

    $sql = "
        SELECT
            staname,
            stainno,
            staoutno,
            keysta
        FROM 站點資訊
        WHERE routeID = ?
        ORDER BY {$stopNoKey}
    ";

    $stmt = sqlsrv_query($conn, $sql, [$routeID]);
    if ($stmt === false) {
        json_response(false, '站點資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $stops = [];
    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $no = (int)($row[$stopNoKey] ?? 0);
        $name = value_to_string($row['staname'] ?? '');
        if ($no <= 0 || $name === '') continue;

        $stops[] = [
            'no' => $no,
            'name' => $name,
            'stainno' => $row['stainno'] === null ? null : (int)$row['stainno'],
            'staoutno' => $row['staoutno'] === null ? null : (int)$row['staoutno'],
            'keysta' => $row['keysta'] === null ? null : (int)$row['keysta']
        ];
    }

    return $stops;
}

function get_stop_maps(array $stops): array
{
    $namefinishNo = [];
    $noToName = [];

    foreach ($stops as $stop) {
        $no = (int)$stop['no'];
        $name = trim((string)$stop['name']);
        if ($no <= 0 || $name === '') continue;
        $namefinishNo[$name] = $no;
        $noToName[$no] = $name;
    }

    return [$namefinishNo, $noToName];
}

function get_sellable_pair($conn, string $routeID, string $directionMode, int $startNo, int $finishNo): ?array
{
    $keys = get_direction_keys($directionMode);
    $startKey = $keys['startKey'];
    $finishKey = $keys['finishKey'];
    $fareTable = $keys['fareTable'];

    $sql = "
        SELECT TOP 1
            {$startKey} AS startNo,
            {$finishKey} AS finishNo,
            FBfare
        FROM {$fareTable}
        WHERE routeID = ?
          AND TRY_CONVERT(int, {$startKey}) = ?
          AND TRY_CONVERT(int, {$finishKey}) = ?
          AND ISNULL(FBfare, 0) > 0
    ";

    $stmt = sqlsrv_query($conn, $sql, [$routeID, $startNo, $finishNo]);
    if ($stmt === false) {
        json_response(false, '票價區間查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    if (!$row) return null;

    $fare = (int)($row['FBfare'] ?? 0);

    return [
        'startNo' => $startNo,
        'finishNo' => $finishNo,
        'fare' => $fare,
        'halfFare' => (int)ceil($fare * 0.5)
    ];
}

function get_seat_row($conn, string $routeID, string $routedirection, string $traveldate, string $schedule): ?array
{
    $sql = "
        SELECT TOP 1
            seatlimit,
            seatordered,
            seatremain
        FROM 座位表
        WHERE routeID = ?
          AND routedirection = ?
          AND [date] = ?
          AND schedule = ?
    ";

    $stmt = sqlsrv_query($conn, $sql, [$routeID, $routedirection, $traveldate, $schedule]);
    if ($stmt === false) {
        json_response(false, '座位資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    if (!$row) return null;

    return [
        'seatlimit' => (int)($row['seatlimit'] ?? 0),
        'seatordered' => (int)($row['seatordered'] ?? 0),
        'seatremain' => (int)($row['seatremain'] ?? 0)
    ];
}

function get_segment_used($conn, string $routeID, string $routedirection, string $traveldate, string $schedule, int $selectedStart, int $selectedFinish, array $namefinishNo): int
{
    $sql = "
        SELECT
            routestain,
            routestafinish,
            ISNULL(fullticketvalue, 0) AS fullticketvalue,
            ISNULL(halfticketvalue, 0) AS halfticketvalue,
            orderstate,
            paystate
        FROM 訂單表
        WHERE routeID = ?
          AND routedirection = ?
          AND traveldate = ?
          AND schedule = ?
          AND ISNULL(orderstate, '') NOT IN ('cancel', 'canceled', 'cancelled', 'deleted', 'expired')
          AND ISNULL(paystate, '') NOT IN ('cancel', 'canceled', 'cancelled', 'refund', 'refunded', 'failed')
    ";

    $stmt = sqlsrv_query($conn, $sql, [$routeID, $routedirection, $traveldate, $schedule]);
    if ($stmt === false) {
        json_response(false, '訂單占用資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $used = 0;
    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $startName = value_to_string($row['routestain'] ?? '');
        $finishName = value_to_string($row['routestafinish'] ?? '');

        if (!isset($namefinishNo[$startName], $namefinishNo[$finishName])) continue;

        $existingStart = (int)$namefinishNo[$startName];
        $existingFinish = (int)$namefinishNo[$finishName];
        if ($existingStart <= 0 || $existingFinish <= $existingStart) continue;

        $overlap = ($existingStart < $selectedFinish) && ($existingFinish > $selectedStart);
        if (!$overlap) continue;

        $used += max(0, (int)($row['fullticketvalue'] ?? 0) + (int)($row['halfticketvalue'] ?? 0));
    }

    return $used;
}

/* ========================================================================== */
/* [C action：共用讀取 / 清除]                                                */
/* ========================================================================== */

$body = read_json_body();
$action = trim((string)($body['action'] ?? ''));
$orderColumns = get_order_table_columns($conn);
$tz = new DateTimeZone('Asia/Taipei');
$today = new DateTimeImmutable('today', $tz);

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

/* ========================================================================== */
/* [D saveStep2：暫存第 2 步路線、方向、日期]                                  */
/* ========================================================================== */

if ($action === 'saveStep2') {
    $memberID = trim((string)($body['memberID'] ?? ''));
    $routeID = trim((string)($body['routeID'] ?? ''));
    $directionMode = trim((string)($body['directionMode'] ?? 'in'));
    $clientDirection = trim((string)($body['routedirection'] ?? ''));
    $traveldate = trim((string)($body['traveldate'] ?? ''));

    if ($memberID === '') json_response(false, '缺少會員編號', [], 400);
    if ($routeID === '') json_response(false, '請選擇路線', [], 400);
    if (!in_array($directionMode, ['in', 'out'], true)) json_response(false, '方向格式錯誤', [], 400);
    if ($traveldate === '') json_response(false, '請選擇搭乘日期', [], 400);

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
        json_response(false, '會員資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $member = sqlsrv_fetch_array($stmtMember, SQLSRV_FETCH_ASSOC);
    if (!$member) {
        json_response(false, '查無會員資料，請重新登入', [], 403);
    }

    $route = get_route($conn, $routeID);
    if (value_to_string($route['routestate'] ?? '') !== 'driving') {
        json_response(false, '此路線目前停駛，無法訂票', [], 400);
    }

    $routeStart = value_to_string($route['routestart'] ?? '');
    $routeFinish = value_to_string($route['routefinish'] ?? '');

    $serverDirection = $directionMode === 'out' ? $routeStart : $routeFinish;
    if ($serverDirection === '') $serverDirection = $clientDirection;
    if ($serverDirection === '') json_response(false, '方向資料無法建立', [], 400);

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
        json_response(false, '日期資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $dateRow = sqlsrv_fetch_array($stmtDate, SQLSRV_FETCH_ASSOC);
    if (!$dateRow) json_response(false, '查無此日期資料', [], 404);

    $depday = value_to_string($dateRow['depday'] ?? '');

    $sqlSeat = "
        SELECT TOP 1
            routeID,
            routedirection,
            [date],
            schedule,
            seatlimit,
            seatremain
        FROM 座位表
        WHERE routeID = ?
          AND routedirection = ?
          AND [date] = ?
          AND seatlimit > 0
        ORDER BY schedule
    ";

    $stmtSeat = sqlsrv_query($conn, $sqlSeat, [$routeID, $serverDirection, $travelDateObj->format('Y-m-d')]);
    if ($stmtSeat === false) {
        json_response(false, '座位資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $seat = sqlsrv_fetch_array($stmtSeat, SQLSRV_FETCH_ASSOC);
    if (!$seat) {
        json_response(false, '此路線方向於指定日期尚無可訂班次', [], 400);
    }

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
}

/* ========================================================================== */
/* [E saveStep3：暫存第 3 步起訖站與時刻]                                      */
/* ========================================================================== */

if ($action === 'saveStep3') {
    $value = get_current_value($orderColumns);

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));
    $directionMode = trim((string)($value['_flow']['directionMode'] ?? ''));

    $startNo = (int)($body['startNo'] ?? ($body['startNo'] ?? 0));
    $finishNo = (int)($body['finishNo'] ?? ($body['finishNo'] ?? 0));
    $schedule = normalize_time((string)($body['schedule'] ?? ''));

    if ($memberID === '' || $routeID === '' || $routedirection === '' || $traveldate === '') {
        json_response(false, '尚未完成第 2 步資料，請先選擇路線、方向與日期', [], 400);
    }

    if ($startNo <= 0 || $finishNo <= $startNo) {
        json_response(false, '請選擇正確的起訖站點', [], 400);
    }

    if ($schedule === '') {
        json_response(false, '請選擇時刻', [], 400);
    }

    $route = get_route($conn, $routeID);
    if (value_to_string($route['routestate'] ?? '') !== 'driving') {
        json_response(false, '此路線目前停駛，無法訂票', [], 400);
    }

    $directionMode = get_direction_mode($route, $routedirection, $directionMode);
    $stops = get_stops($conn, $routeID, $directionMode);
    [$namefinishNo, $noToName] = get_stop_maps($stops);

    if (!isset($noToName[$startNo], $noToName[$finishNo])) {
        json_response(false, '起訖站點不存在', [], 400);
    }

    $pair = get_sellable_pair($conn, $routeID, $directionMode, $startNo, $finishNo);
    if (!$pair) {
        json_response(false, '此起訖站點區間未開放售票', [], 400);
    }

    $seat = get_seat_row($conn, $routeID, $routedirection, $traveldate, $schedule);
    if (!$seat) {
        json_response(false, '此時刻尚無座位資料', [], 400);
    }

    $seatlimit = (int)$seat['seatlimit'];
    $segmentUsed = get_segment_used($conn, $routeID, $routedirection, $traveldate, $schedule, $startNo, $finishNo, $namefinishNo);
    $segmentRemain = max(0, $seatlimit - $segmentUsed);

    if ($seatlimit <= 0) {
        json_response(false, '此班次未開放訂票', [], 400);
    }

    if ($segmentRemain <= 0) {
        json_response(false, '此區間座位已滿，請選擇其他時刻或區間', [], 400);
    }

    $value['schedule'] = $schedule;
    $value['routestain'] = $noToName[$startNo];
    $value['routestafinish'] = $noToName[$finishNo];
    $value['fullticketvalue'] = 0;
    $value['halfticketvalue'] = 0;
    $value['orderprice'] = 0;
    $value['orderstate'] = 'draft';
    $value['paystate'] = 'notpaying';

    $value['_flow'] = array_merge(is_array($value['_flow'] ?? null) ? $value['_flow'] : [], [
        'currentStep' => 3,
        'directionMode' => $directionMode,
        'startNo' => $startNo,
        'finishNo' => $finishNo,
        'fromName' => $noToName[$startNo],
        'toName' => $noToName[$finishNo],
        'fare' => (int)$pair['fare'],
        'halfFare' => (int)$pair['halfFare'],
        'segmentRemain' => $segmentRemain,
        'updatedtime' => (new DateTimeImmutable('now', $tz))->format('Y-m-d H:i:s')
    ]);

    save_current_value($value);

    json_response(true, '第 3 步資料已暫存', [
        'columns' => $orderColumns,
        'value' => $value,
        'saved' => [
            'routeID' => $value['routeID'],
            'routedirection' => $value['routedirection'],
            'traveldate' => $value['traveldate'],
            'routestain' => $value['routestain'],
            'routestafinish' => $value['routestafinish'],
            'schedule' => $value['schedule'],
            'startNo' => $startNo,
            'finishNo' => $finishNo,
            'fare' => (int)$pair['fare'],
            'halfFare' => (int)$pair['halfFare'],
            'segmentRemain' => $segmentRemain
        ]
    ]);
}

/* ========================================================================== */
/* [F saveStep4：暫存第 4 步票種、票數與金額]                                  */
/* ========================================================================== */

if ($action === 'saveStep4') {
    $value = get_current_value($orderColumns);

    $memberID = trim((string)($body['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));
    $schedule = normalize_time((string)($value['schedule'] ?? ''));
    $startNo = (int)($value['_flow']['startNo'] ?? 0);
    $finishNo = (int)($value['_flow']['finishNo'] ?? 0);

    $fullCount = (int)($body['fullticketvalue'] ?? 0);
    $halfCount = (int)($body['halfticketvalue'] ?? 0);
    $clientFullFare = (int)($body['fullticketfare'] ?? 0);
    $clientHalfFare = (int)($body['halfticketfare'] ?? 0);

    if ($memberID === '' || $memberID !== trim((string)($value['memberID'] ?? ''))) {
        json_response(false, '會員身分錯誤，請重新登入', [], 403);
    }

    if ($routeID === '' || $routedirection === '' || $traveldate === '' || $schedule === '' || $startNo <= 0 || $finishNo <= $startNo) {
        json_response(false, '尚未完成第 3 步資料，請先選擇起訖站點與時刻', [], 400);
    }

    $totalCount = $fullCount + $halfCount;
    if ($fullCount < 0 || $halfCount < 0) {
        json_response(false, '票數不可小於 0', [], 400);
    }

    if ($totalCount < 1) {
        json_response(false, '全票與半票合計至少需選擇 1 張', [], 400);
    }

    if ($totalCount > 6) {
        json_response(false, '全票與半票合計最多只能選擇 6 張', [], 400);
    }

    $route = get_route($conn, $routeID);
    if (value_to_string($route['routestate'] ?? '') !== 'driving') {
        json_response(false, '此路線目前停駛，無法訂票', [], 400);
    }

    $directionMode = trim((string)($value['_flow']['directionMode'] ?? ''));
    $directionMode = get_direction_mode($route, $routedirection, $directionMode);

    $farePair = get_sellable_pair($conn, $routeID, $directionMode, $startNo, $finishNo);
    if (!$farePair) {
        json_response(false, '查無此區間票價', [], 400);
    }

    $serverFullFare = (int)$farePair['fare'];
    $serverHalfFare = (int)ceil($serverFullFare * 0.5);

    if ($clientFullFare > 0 && $clientFullFare !== $serverFullFare) {
        json_response(false, '全票票價與系統資料不一致，請重新整理頁面', [], 400);
    }

    if ($clientHalfFare > 0 && $clientHalfFare !== $serverHalfFare) {
        json_response(false, '半票票價與系統資料不一致，請重新整理頁面', [], 400);
    }

    $stops = get_stops($conn, $routeID, $directionMode);
    [$namefinishNo, $noToName] = get_stop_maps($stops);

    if (!isset($noToName[$startNo], $noToName[$finishNo])) {
        json_response(false, '起訖站點不存在', [], 400);
    }

    $seat = get_seat_row($conn, $routeID, $routedirection, $traveldate, $schedule);
    if (!$seat) {
        json_response(false, '此時刻尚無座位資料', [], 400);
    }

    $seatlimit = (int)$seat['seatlimit'];
    if ($seatlimit <= 0) {
        json_response(false, '此班次未開放訂票', [], 400);
    }

    $segmentUsed = get_segment_used($conn, $routeID, $routedirection, $traveldate, $schedule, $startNo, $finishNo, $namefinishNo);
    $segmentRemain = max(0, $seatlimit - $segmentUsed);

    if ($segmentRemain < $totalCount) {
        json_response(false, '此區間剩餘座位不足，請調整票數或重新選擇時刻', [
            'segmentRemain' => $segmentRemain,
            'totalCount' => $totalCount
        ], 400);
    }

    $totalPrice = ($fullCount * $serverFullFare) + ($halfCount * $serverHalfFare);

    $value['fullticketvalue'] = $fullCount;
    $value['halfticketvalue'] = $halfCount;
    $value['orderprice'] = $totalPrice;
    $value['orderstate'] = 'draft';
    $value['paystate'] = 'notpaying';

    $value['_flow'] = array_merge(is_array($value['_flow'] ?? null) ? $value['_flow'] : [], [
        'currentStep' => 4,
        'directionMode' => $directionMode,
        'fullticketfare' => $serverFullFare,
        'halfticketfare' => $serverHalfFare,
        'tickettotalvalue' => $totalCount,
        'tickettotalprice' => $totalPrice,
        'segmentRemain' => $segmentRemain,
        'updatedtime' => (new DateTimeImmutable('now', $tz))->format('Y-m-d H:i:s')
    ]);

    save_current_value($value);

    json_response(true, '第 4 步票種票數已暫存', [
        'columns' => $orderColumns,
        'value' => $value,
        'saved' => [
            'memberID' => $value['memberID'],
            'routeID' => $value['routeID'],
            'routedirection' => $value['routedirection'],
            'traveldate' => $value['traveldate'],
            'schedule' => $value['schedule'],
            'routestain' => $value['routestain'],
            'routestafinish' => $value['routestafinish'],
            'fullticketvalue' => $fullCount,
            'halfticketvalue' => $halfCount,
            'fullticketfare' => $serverFullFare,
            'halfticketfare' => $serverHalfFare,
            'tickettotalvalue' => $totalCount,
            'tickettotalprice' => $totalPrice,
            'orderprice' => $totalPrice,
            'segmentRemain' => $segmentRemain
        ]
    ]);
}

json_response(false, '不支援的 action', [], 400);