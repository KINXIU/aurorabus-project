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

    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));
    $memberID = trim((string)($value['memberID'] ?? ''));

    if ($memberID === '' || $routeID === '' || $routedirection === '' || $traveldate === '') {
        json_response(false, '尚未完成第 2 步資料，請先選擇路線、方向與日期', [], 400);
    }

    return $value;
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

function get_direction_mode(array $route, string $routedirection): string
{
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

function get_sellable_pairs($conn, string $routeID, string $directionMode): array
{
    $keys = get_direction_keys($directionMode);
    $startKey = $keys['startKey'];
    $finishKey = $keys['finishKey'];
    $fareTable = $keys['fareTable'];

    $sql = "
        SELECT
            {$startKey} AS startNo,
            {$finishKey} AS finishNo,
            FBfare
        FROM {$fareTable}
        WHERE routeID = ?
          AND TRY_CONVERT(int, {$startKey}) IS NOT NULL
          AND TRY_CONVERT(int, {$finishKey}) IS NOT NULL
          AND ISNULL(FBfare, 0) > 0
        ORDER BY TRY_CONVERT(int, {$startKey}), TRY_CONVERT(int, {$finishKey})
    ";

    $stmt = sqlsrv_query($conn, $sql, [$routeID]);
    if ($stmt === false) {
        json_response(false, '可售起訖區間查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $pairs = [];
    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $startNo = (int)value_to_string($row['startNo'] ?? '0');
        $finishNo = (int)value_to_string($row['finishNo'] ?? '0');
        $fare = (int)($row['FBfare'] ?? 0);

        if ($startNo <= 0 || $finishNo <= 0 || $finishNo <= $startNo || $fare <= 0) continue;

        $pairs[] = [
            'startNo' => $startNo,
            'finishNo' => $finishNo,
            'fare' => $fare,
            'halfFare' => (int)ceil($fare * 0.5)
        ];
    }

    return $pairs;
}

function ensure_sellable_pair(array $pairs, int $startNo, int $finishNo): ?array
{
    foreach ($pairs as $pair) {
        if ((int)$pair['startNo'] === $startNo && (int)$pair['finishNo'] === $finishNo) {
            return $pair;
        }
    }
    return null;
}

function get_seat_row($conn, string $routeID, string $routedirection, string $traveldate, string $schedule): ?array
{
    $sql = "
        SELECT TOP 1
            routeID,
            routedirection,
            [date],
            schedule,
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
        'routeID' => value_to_string($row['routeID'] ?? ''),
        'routedirection' => value_to_string($row['routedirection'] ?? ''),
        'date' => value_to_string($row['date'] ?? '', 'Y-m-d'),
        'schedule' => time_to_string($row['schedule'] ?? ''),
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

        if (!isset($namefinishNo[$startName], $namefinishNo[$finishName])) {
            continue;
        }

        $existingStart = (int)$namefinishNo[$startName];
        $existingFinish = (int)$namefinishNo[$finishName];

        if ($existingStart <= 0 || $existingFinish <= $existingStart) {
            continue;
        }

        $overlap = ($existingStart < $selectedFinish) && ($existingFinish > $selectedStart);
        if (!$overlap) {
            continue;
        }

        $tickets = (int)($row['fullticketvalue'] ?? 0) + (int)($row['halfticketvalue'] ?? 0);
        $used += max(0, $tickets);
    }

    return $used;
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

$body = read_json_body();
$action = trim((string)($body['action'] ?? ''));
$tz = new DateTimeZone('Asia/Taipei');
$today = new DateTimeImmutable('today', $tz);
$bookableStart = $today->modify('+3 days');
$bookableEnd = $today->modify('+33 days');

/* ========================================================================== */
/* [C action：第 2 步初始化 initStep2]                                      */
/* ========================================================================== */

if ($action === 'initStep2') {
    $memberID = trim((string)($body['memberID'] ?? ''));
    if ($memberID === '') {
        json_response(false, '缺少會員編號', [], 400);
    }

    $sqlMember = "
        SELECT TOP 1
            memberID,
            membername,
            membergmail,
            memberpurview,
            memberagree,
            memberagreetime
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

    $sqlRoutes = "
        SELECT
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
        WHERE routearea = 'FB'
          AND routestyle = 'freeway'
          AND feetickettype IN ('all', 'purchase tickets')
        ORDER BY routeID
    ";

    $stmtRoutes = sqlsrv_query($conn, $sqlRoutes);
    if ($stmtRoutes === false) {
        json_response(false, '路線資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $routes = [];
    $routeIDs = [];
    while ($row = sqlsrv_fetch_array($stmtRoutes, SQLSRV_FETCH_ASSOC)) {
        $routeID = value_to_string($row['routeID'] ?? '');
        if ($routeID === '') continue;

        $routeIDs[] = $routeID;
        $routes[] = [
            'routeID' => $routeID,
            'routename' => value_to_string($row['routename'] ?? ''),
            'routestart' => value_to_string($row['routestart'] ?? ''),
            'routefinish' => value_to_string($row['routefinish'] ?? ''),
            'routestate' => value_to_string($row['routestate'] ?? ''),
            'routearea' => value_to_string($row['routearea'] ?? ''),
            'routestyle' => value_to_string($row['routestyle'] ?? ''),
            'billing' => value_to_string($row['billing'] ?? ''),
            'tickettype' => value_to_string($row['tickettype'] ?? ''),
            'feetickettype' => value_to_string($row['feetickettype'] ?? ''),
            'hasSeatInBookableRange' => false,
            'canBook' => false
        ];
    }

    if (count($routeIDs) === 0) {
        json_response(true, '目前查無符合訂票條件的國道客運路線', [
            'serverTodayTaipei' => $today->format('Y-m-d'),
            'bookableStartDate' => $bookableStart->format('Y-m-d'),
            'bookableEndDate' => $bookableEnd->format('Y-m-d'),
            'member' => [
                'memberID' => value_to_string($member['memberID'] ?? ''),
                'membername' => value_to_string($member['membername'] ?? ''),
                'membergmail' => value_to_string($member['membergmail'] ?? ''),
                'memberpurview' => value_to_string($member['memberpurview'] ?? ''),
                'memberagree' => value_to_string($member['memberagree'] ?? ''),
                'memberagreetime' => value_to_string($member['memberagreetime'] ?? '', 'Y-m-d H:i:s')
            ],
            'routes' => [],
            'fareIn' => [],
            'fareOut' => [],
            'dates' => [],
            'schedules' => [],
            'seats' => []
        ]);
    }

    $routePlaceholders = implode(',', array_fill(0, count($routeIDs), '?'));

    $sqlDates = "
        SELECT
            [date],
            [year],
            [month],
            [day],
            [week],
            [depday]
        FROM 年份日期表
        WHERE [date] BETWEEN ? AND ?
        ORDER BY [date]
    ";

    $stmtDates = sqlsrv_query($conn, $sqlDates, [$today->format('Y-m-d'), $bookableEnd->format('Y-m-d')]);
    if ($stmtDates === false) {
        json_response(false, '年份日期資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $weekMap = [1 => '週一', 2 => '週二', 3 => '週三', 4 => '週四', 5 => '週五', 6 => '週六', 7 => '週日'];
    $depdayMap = ['ord' => '平常日', 'holi' => '例假日'];
    $dates = [];

    while ($row = sqlsrv_fetch_array($stmtDates, SQLSRV_FETCH_ASSOC)) {
        $dateText = value_to_string($row['date'] ?? '', 'Y-m-d');
        if ($dateText === '') continue;

        $dateObj = new DateTimeImmutable($dateText, $tz);
        $diffDays = (int)$today->diff($dateObj)->format('%r%a');
        $week = (int)($row['week'] ?? 0);
        $depday = value_to_string($row['depday'] ?? '');

        $dates[] = [
            'date' => $dateText,
            'year' => (int)($row['year'] ?? 0),
            'month' => (int)($row['month'] ?? 0),
            'day' => (int)($row['day'] ?? 0),
            'week' => $week,
            'weekText' => $weekMap[$week] ?? '',
            'depday' => $depday,
            'depdayText' => $depdayMap[$depday] ?? $depday,
            'diffDays' => $diffDays,
            'canBook' => ($diffDays >= 3 && $diffDays <= 33)
        ];
    }

    $sqlSchedules = "
        SELECT
            routeID,
            depday,
            firstshift,
            lastshift,
            schedule
        FROM 路線時刻表
        WHERE routeID IN ($routePlaceholders)
        ORDER BY routeID, depday, schedule
    ";

    $stmtSchedules = sqlsrv_query($conn, $sqlSchedules, $routeIDs);
    if ($stmtSchedules === false) {
        json_response(false, '路線時刻資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $schedules = [];
    while ($row = sqlsrv_fetch_array($stmtSchedules, SQLSRV_FETCH_ASSOC)) {
        $schedules[] = [
            'routeID' => value_to_string($row['routeID'] ?? ''),
            'depday' => value_to_string($row['depday'] ?? ''),
            'firstshift' => time_to_string($row['firstshift'] ?? ''),
            'lastshift' => time_to_string($row['lastshift'] ?? ''),
            'schedule' => time_to_string($row['schedule'] ?? '')
        ];
    }

    $defaultSeatLimit = 30;

    foreach ($routes as $route) {
        if (($route['routestate'] ?? '') !== 'driving') continue;

        $routeID = $route['routeID'];
        $directions = [];

        if ($route['routefinish'] !== '') $directions[] = $route['routefinish'];
        if ($route['routestart'] !== '') $directions[] = $route['routestart'];

        foreach ($dates as $dateRow) {
            if (($dateRow['canBook'] ?? false) !== true) continue;

            foreach ($schedules as $scheduleRow) {
                if ($scheduleRow['routeID'] !== $routeID) continue;
                if ($scheduleRow['depday'] !== $dateRow['depday']) continue;

                $date = $dateRow['date'];
                $schedule = $scheduleRow['schedule'];
                if ($schedule === '') continue;

                foreach ($directions as $direction) {
                    $sqlInsertSeat = "
                        IF NOT EXISTS (
                            SELECT 1
                            FROM 座位表
                            WHERE routeID = ?
                              AND routedirection = ?
                              AND [date] = ?
                              AND schedule = ?
                        )
                        BEGIN
                            INSERT INTO 座位表 (
                                routeID,
                                routedirection,
                                [date],
                                schedule,
                                seatlimit,
                                seatordered,
                                seatremain
                            )
                            VALUES (?, ?, ?, ?, ?, 0, ?)
                        END
                    ";

                    $paramsInsertSeat = [
                        $routeID,
                        $direction,
                        $date,
                        $schedule,
                        $routeID,
                        $direction,
                        $date,
                        $schedule,
                        $defaultSeatLimit,
                        $defaultSeatLimit
                    ];

                    $stmtInsertSeat = sqlsrv_query($conn, $sqlInsertSeat, $paramsInsertSeat);
                    if ($stmtInsertSeat === false) {
                        json_response(false, '座位資料自動建立失敗', ['errors' => sql_errors_array()], 500);
                    }
                }
            }
        }
    }

    $sqlFareIn = "
        SELECT
            routeID,
            stainstartno,
            stainfinishno,
            stainkm,
            stastartstages,
            stafinishstages,
            stabuffer,
            FBfare
        FROM 路線順行方向票價表
        WHERE routeID IN ($routePlaceholders)
        ORDER BY routeID, TRY_CONVERT(int, stainstartno), TRY_CONVERT(int, stainfinishno)
    ";

    $stmtFareIn = sqlsrv_query($conn, $sqlFareIn, $routeIDs);
    if ($stmtFareIn === false) {
        json_response(false, '順行票價資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $fareIn = [];
    while ($row = sqlsrv_fetch_array($stmtFareIn, SQLSRV_FETCH_ASSOC)) {
        $fareIn[] = [
            'routeID' => value_to_string($row['routeID'] ?? ''),
            'stainstartno' => value_to_string($row['stainstartno'] ?? ''),
            'stainfinishno' => value_to_string($row['stainfinishno'] ?? ''),
            'stainkm' => $row['stainkm'] === null ? null : (float)$row['stainkm'],
            'stastartstages' => $row['stastartstages'] === null ? null : (int)$row['stastartstages'],
            'stafinishstages' => $row['stafinishstages'] === null ? null : (int)$row['stafinishstages'],
            'stabuffer' => value_to_string($row['stabuffer'] ?? ''),
            'FBfare' => $row['FBfare'] === null ? null : (int)$row['FBfare']
        ];
    }

    $sqlFareOut = "
        SELECT
            routeID,
            staoutstartno,
            staoutfinishno,
            staoutkm,
            stastartstages,
            stafinishstages,
            stabuffer,
            FBfare
        FROM 路線逆行方向票價表
        WHERE routeID IN ($routePlaceholders)
        ORDER BY routeID, TRY_CONVERT(int, staoutstartno), TRY_CONVERT(int, staoutfinishno)
    ";

    $stmtFareOut = sqlsrv_query($conn, $sqlFareOut, $routeIDs);
    if ($stmtFareOut === false) {
        json_response(false, '逆行票價資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $fareOut = [];
    while ($row = sqlsrv_fetch_array($stmtFareOut, SQLSRV_FETCH_ASSOC)) {
        $fareOut[] = [
            'routeID' => value_to_string($row['routeID'] ?? ''),
            'staoutstartno' => value_to_string($row['staoutstartno'] ?? ''),
            'staoutfinishno' => value_to_string($row['staoutfinishno'] ?? ''),
            'staoutkm' => $row['staoutkm'] === null ? null : (float)$row['staoutkm'],
            'stastartstages' => $row['stastartstages'] === null ? null : (int)$row['stastartstages'],
            'stafinishstages' => $row['stafinishstages'] === null ? null : (int)$row['stafinishstages'],
            'stabuffer' => value_to_string($row['stabuffer'] ?? ''),
            'FBfare' => $row['FBfare'] === null ? null : (int)$row['FBfare']
        ];
    }

    $sqlSeats = "
        SELECT
            routeID,
            routedirection,
            [date],
            schedule,
            seatlimit,
            seatordered,
            seatremain
        FROM 座位表
        WHERE routeID IN ($routePlaceholders)
          AND [date] BETWEEN ? AND ?
        ORDER BY routeID, routedirection, [date], schedule
    ";

    $seatParams = array_merge($routeIDs, [$bookableStart->format('Y-m-d'), $bookableEnd->format('Y-m-d')]);
    $stmtSeats = sqlsrv_query($conn, $sqlSeats, $seatParams);
    if ($stmtSeats === false) {
        json_response(false, '座位資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $seats = [];
    $routeSeatBookableMap = [];
    foreach ($routeIDs as $rid) {
        $routeSeatBookableMap[$rid] = false;
    }

    while ($row = sqlsrv_fetch_array($stmtSeats, SQLSRV_FETCH_ASSOC)) {
        $routeID = value_to_string($row['routeID'] ?? '');
        $seatlimit = (int)($row['seatlimit'] ?? 0);

        $seatRow = [
            'routeID' => $routeID,
            'routedirection' => value_to_string($row['routedirection'] ?? ''),
            'date' => value_to_string($row['date'] ?? '', 'Y-m-d'),
            'schedule' => time_to_string($row['schedule'] ?? ''),
            'seatlimit' => $seatlimit,
            'seatordered' => (int)($row['seatordered'] ?? 0),
            'seatremain' => (int)($row['seatremain'] ?? 0)
        ];

        $seats[] = $seatRow;

        if ($routeID !== '' && $seatlimit > 0) {
            $routeSeatBookableMap[$routeID] = true;
        }
    }

    foreach ($routes as &$route) {
        $rid = $route['routeID'];

        $route['hasSeatInBookableRange'] = $routeSeatBookableMap[$rid] ?? false;
        $route['canBook'] =
            $route['routestate'] === 'driving'
            && $route['routearea'] === 'FB'
            && $route['routestyle'] === 'freeway'
            && in_array($route['feetickettype'], ['all', 'purchase tickets'], true)
            && $route['hasSeatInBookableRange'] === true;
    }
    unset($route);

    json_response(true, 'AHPTTS 訂票資料載入成功', [
        'serverTodayTaipei' => $today->format('Y-m-d'),
        'bookableStartDate' => $bookableStart->format('Y-m-d'),
        'bookableEndDate' => $bookableEnd->format('Y-m-d'),
        'member' => [
            'memberID' => value_to_string($member['memberID'] ?? ''),
            'membername' => value_to_string($member['membername'] ?? ''),
            'membergmail' => value_to_string($member['membergmail'] ?? ''),
            'memberpurview' => value_to_string($member['memberpurview'] ?? ''),
            'memberagree' => value_to_string($member['memberagree'] ?? ''),
            'memberagreetime' => value_to_string($member['memberagreetime'] ?? '', 'Y-m-d H:i:s')
        ],
        'routes' => $routes,
        'fareIn' => $fareIn,
        'fareOut' => $fareOut,
        'dates' => $dates,
        'schedules' => $schedules,
        'seats' => $seats
    ]);
}

/* ========================================================================== */
/* [D action：第 3 步初始化 getStep3Init]                                                   */
/* ========================================================================== */

if ($action === 'getStep3Init') {
    $value = require_step2_value();

    $routeID = trim((string)$value['routeID']);
    $routedirection = trim((string)$value['routedirection']);
    $traveldate = trim((string)$value['traveldate']);
    $depday = trim((string)($value['_flow']['depday'] ?? ''));

    $route = get_route($conn, $routeID);

    if (value_to_string($route['routestate'] ?? '') !== 'driving') {
        json_response(false, '此路線目前停駛，無法訂票', [], 400);
    }

    $directionMode = trim((string)($value['_flow']['directionMode'] ?? ''));
    if (!in_array($directionMode, ['in', 'out'], true)) {
        $directionMode = get_direction_mode($route, $routedirection);
    }

    $stops = get_stops($conn, $routeID, $directionMode);
    $pairs = get_sellable_pairs($conn, $routeID, $directionMode);

    json_response(true, '第 3 步站點資料載入成功', [
        'current' => [
            'memberID' => trim((string)$value['memberID']),
            'routeID' => $routeID,
            'routedirection' => $routedirection,
            'directionMode' => $directionMode,
            'traveldate' => $traveldate,
            'depday' => $depday,
            'routeName' => value_to_string($route['routename'] ?? ''),
            'routeStart' => value_to_string($route['routestart'] ?? ''),
            'routeFinish' => value_to_string($route['routefinish'] ?? '')
        ],
        'stops' => $stops,
        'sellablePairs' => $pairs
    ]);
}

/* ========================================================================== */
/* [E action：第 3 步可訂時刻 getStep3Schedules]                                                 */
/* ========================================================================== */

if ($action === 'getStep3Schedules') {
    $value = require_step2_value();

    $routeID = trim((string)$value['routeID']);
    $routedirection = trim((string)$value['routedirection']);
    $traveldate = trim((string)$value['traveldate']);
    $depday = trim((string)($value['_flow']['depday'] ?? ''));
    $startNo = (int)($body['startNo'] ?? 0);
    $finishNo = (int)($body['finishNo'] ?? 0);

    if ($startNo <= 0 || $finishNo <= $startNo) {
        json_response(false, '起訖站點格式錯誤', [], 400);
    }

    $route = get_route($conn, $routeID);
    $directionMode = trim((string)($value['_flow']['directionMode'] ?? ''));
    if (!in_array($directionMode, ['in', 'out'], true)) {
        $directionMode = get_direction_mode($route, $routedirection);
    }

    $stops = get_stops($conn, $routeID, $directionMode);
    [$namefinishNo, $noToName] = get_stop_maps($stops);

    if (!isset($noToName[$startNo], $noToName[$finishNo])) {
        json_response(false, '起訖站點不存在', [], 400);
    }

    $pairs = get_sellable_pairs($conn, $routeID, $directionMode);
    $pair = ensure_sellable_pair($pairs, $startNo, $finishNo);

    if (!$pair) {
        json_response(false, '此起訖站點區間未開放售票', [], 400);
    }

    if ($depday === '') {
        $sqlDepday = "SELECT TOP 1 depday FROM 年份日期表 WHERE [date] = ?";
        $stmtDepday = sqlsrv_query($conn, $sqlDepday, [$traveldate]);
        if ($stmtDepday === false) {
            json_response(false, '日期資料查詢失敗', ['errors' => sql_errors_array()], 500);
        }
        $rowDepday = sqlsrv_fetch_array($stmtDepday, SQLSRV_FETCH_ASSOC);
        $depday = value_to_string($rowDepday['depday'] ?? '');
    }

    $sqlSchedules = "
        SELECT
            schedule
        FROM 路線時刻表
        WHERE routeID = ?
          AND depday = ?
        ORDER BY schedule
    ";

    $stmtSchedules = sqlsrv_query($conn, $sqlSchedules, [$routeID, $depday]);
    if ($stmtSchedules === false) {
        json_response(false, '路線時刻資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $resultSchedules = [];
    while ($row = sqlsrv_fetch_array($stmtSchedules, SQLSRV_FETCH_ASSOC)) {
        $schedule = time_to_string($row['schedule'] ?? '');
        if ($schedule === '') continue;

        $seat = get_seat_row($conn, $routeID, $routedirection, $traveldate, $schedule);

        if (!$seat) {
            $resultSchedules[] = [
                'schedule' => $schedule,
                'seatlimit' => 0,
                'seatordered' => 0,
                'seatremain' => 0,
                'segmentUsed' => 0,
                'segmentRemain' => 0,
                'canBook' => false,
                'disabledReason' => '無座位資料'
            ];
            continue;
        }

        $seatlimit = (int)$seat['seatlimit'];
        $segmentUsed = get_segment_used($conn, $routeID, $routedirection, $traveldate, $schedule, $startNo, $finishNo, $namefinishNo);
        $segmentRemain = max(0, $seatlimit - $segmentUsed);

        $canBook = $seatlimit > 0 && $segmentRemain > 0;
        $disabledReason = '';

        if ($seatlimit <= 0) {
            $disabledReason = '此班次未開放訂票';
        } elseif ($segmentRemain <= 0) {
            $disabledReason = '此區間座位已滿';
        }

        $resultSchedules[] = [
            'schedule' => $schedule,
            'seatlimit' => $seatlimit,
            'seatordered' => (int)$seat['seatordered'],
            'seatremain' => (int)$seat['seatremain'],
            'segmentUsed' => $segmentUsed,
            'segmentRemain' => $segmentRemain,
            'canBook' => $canBook,
            'disabledReason' => $disabledReason
        ];
    }

    json_response(true, '第 3 步可訂時刻載入成功', [
        'current' => [
            'routeID' => $routeID,
            'routedirection' => $routedirection,
            'directionMode' => $directionMode,
            'traveldate' => $traveldate,
            'depday' => $depday,
            'startNo' => $startNo,
            'finishNo' => $finishNo,
            'fromName' => $noToName[$startNo] ?? '',
            'toName' => $noToName[$finishNo] ?? '',
            'fare' => (int)$pair['fare'],
            'halfFare' => (int)$pair['halfFare']
        ],
        'schedules' => $resultSchedules
    ]);
}

/* ========================================================================== */
/* [F action：第 4 步初始化 getStep4Init]                                     */
/* ========================================================================== */

if ($action === 'getStep4Init') {
    $value = require_step2_value();

    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));
    $schedule = normalize_time((string)($value['schedule'] ?? ''));
    $startNo = (int)($value['_flow']['startNo'] ?? 0);
    $finishNo = (int)($value['_flow']['finishNo'] ?? 0);

    if ($routeID === '' || $routedirection === '' || $traveldate === '' || $schedule === '' || $startNo <= 0 || $finishNo <= $startNo) {
        json_response(false, '尚未完成第 3 步資料，請先選擇起訖站點與時刻', [], 400);
    }

    $route = get_route($conn, $routeID);
    if (value_to_string($route['routestate'] ?? '') !== 'driving') {
        json_response(false, '此路線目前停駛，無法訂票', [], 400);
    }

    $directionMode = trim((string)($value['_flow']['directionMode'] ?? ''));
    if (!in_array($directionMode, ['in', 'out'], true)) {
        $directionMode = get_direction_mode($route, $routedirection);
    }

    $pairs = get_sellable_pairs($conn, $routeID, $directionMode);
    $pair = ensure_sellable_pair($pairs, $startNo, $finishNo);
    if (!$pair) {
        json_response(false, '查無此區間票價', [], 404);
    }

    $fullFare = (int)($pair['fare'] ?? 0);
    $halfFare = (int)ceil($fullFare * 0.5);

    if ($fullFare <= 0 || $halfFare <= 0) {
        json_response(false, '票價資料錯誤', [], 400);
    }

    $routeName = value_to_string($route['routename'] ?? '');
    $routeStart = value_to_string($route['routestart'] ?? '');
    $routeFinish = value_to_string($route['routefinish'] ?? '');
    $memberName = value_to_string($value['_flow']['memberName'] ?? '');

    if ($memberName === '') {
        $sqlMember = "
            SELECT TOP 1 membername
            FROM 會員資料
            WHERE memberID = ?
        ";
        $stmtMember = sqlsrv_query($conn, $sqlMember, [trim((string)$value['memberID'])]);
        if ($stmtMember !== false) {
            $rowMember = sqlsrv_fetch_array($stmtMember, SQLSRV_FETCH_ASSOC);
            $memberName = value_to_string($rowMember['membername'] ?? '');
        }
    }

    $directionDisplay = value_to_string($value['_flow']['directionDisplay'] ?? '');
    if ($directionDisplay === '') {
        $directionDisplay = $directionMode === 'out'
            ? '逆行（' . ($routeFinish !== '' ? $routeFinish : '訖點') . ' → ' . ($routeStart !== '' ? $routeStart : '起點') . '）'
            : '順行（' . ($routeStart !== '' ? $routeStart : '起點') . ' → ' . ($routeFinish !== '' ? $routeFinish : '訖點') . '）';
    }

    json_response(true, '第 4 步票價資料載入成功', [
        'current' => [
            'memberID' => trim((string)$value['memberID']),
            'memberName' => $memberName,
            'routeID' => $routeID,
            'routeName' => value_to_string($value['_flow']['routeName'] ?? $routeName),
            'routedirection' => $routedirection,
            'directionMode' => $directionMode,
            'directionDisplay' => $directionDisplay,
            'traveldate' => $traveldate,
            'depday' => value_to_string($value['_flow']['depday'] ?? ''),
            'routestain' => value_to_string($value['routestain'] ?? ''),
            'routestafinish' => value_to_string($value['routestafinish'] ?? ''),
            'startNo' => $startNo,
            'finishNo' => $finishNo,
            'schedule' => $schedule
        ],
        'routeID' => $routeID,
        'routeName' => value_to_string($value['_flow']['routeName'] ?? $routeName),
        'fullFare' => $fullFare,
        'halfFare' => $halfFare,
        'fare' => $fullFare,
        'FBfare' => $fullFare
    ]);
}

json_response(false, '不支援的 action', [], 400);