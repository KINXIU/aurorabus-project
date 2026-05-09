<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSbookingdata.php
用途：AHPTTS 訂票系統資料供應端

目前支援：
- initStep2：初始化第 2 步資料

資料來源：
- 會員資料
- 路線資料集
- 路線順行方向票價表
- 路線逆行方向票價表
- 座位表
- 年份日期表
- 路線時刻表

核心規則：
- 國道客運路線條件：routearea = FB AND routestyle = freeway
- 訂票系統顯示條件：feetickettype = all OR purchase tickets
- 可訂路線條件：routestate = driving 且今天後第 3～33 天內 seatremain > 0
- 若第 3～33 天座位資料不存在，進入時自動依路線、方向、日期、班次建立座位資料

原則：
- data.php 只負責查詢可選資料與驗算依據
- data.php 可自動補齊座位表基礎資料
- data.php 不暫存使用者選擇
- data.php 不建立訂單
========================================================================== */

declare(strict_types=1);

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

function time_to_string(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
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
[C 讀取 action]
========================================================================== */

$body = read_json_body();
$action = trim((string)($body['action'] ?? ''));

if ($action !== 'initStep2') {
    json_response(false, '不支援的 action', [], 400);
}

$memberID = trim((string)($body['memberID'] ?? ''));

if ($memberID === '') {
    json_response(false, '缺少會員編號', [], 400);
}

/* ==========================================================================
[D 時間區間]
========================================================================== */

$tz = new DateTimeZone('Asia/Taipei');
$today = new DateTimeImmutable('today', $tz);
$bookableStart = $today->modify('+3 days');
$bookableEnd = $today->modify('+33 days');

/* ==========================================================================
[E 查會員]
========================================================================== */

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
    json_response(false, '會員資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$member = sqlsrv_fetch_array($stmtMember, SQLSRV_FETCH_ASSOC);

if (!$member) {
    json_response(false, '查無會員資料，請重新登入', [], 403);
}

/* ==========================================================================
[F 查路線]
========================================================================== */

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
    json_response(false, '路線資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$routes = [];
$routeIDs = [];

while ($row = sqlsrv_fetch_array($stmtRoutes, SQLSRV_FETCH_ASSOC)) {
    $routeID = value_to_string($row['routeID'] ?? '');

    if ($routeID === '') {
        continue;
    }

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

/* ==========================================================================
[G 查年份日期]
========================================================================== */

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

$stmtDates = sqlsrv_query($conn, $sqlDates, [
    $today->format('Y-m-d'),
    $bookableEnd->format('Y-m-d')
]);

if ($stmtDates === false) {
    json_response(false, '年份日期資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$weekMap = [
    1 => '週一',
    2 => '週二',
    3 => '週三',
    4 => '週四',
    5 => '週五',
    6 => '週六',
    7 => '週日'
];

$depdayMap = [
    'ord' => '平常日',
    'holi' => '例假日'
];

$dates = [];

while ($row = sqlsrv_fetch_array($stmtDates, SQLSRV_FETCH_ASSOC)) {
    $dateText = value_to_string($row['date'] ?? '', 'Y-m-d');

    if ($dateText === '') {
        continue;
    }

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

/* ==========================================================================
[H 查時刻表]
========================================================================== */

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
    json_response(false, '路線時刻資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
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

/* ==========================================================================
[I 自動補座位資料]
規則：
- 只補今天後第 3 天至第 33 天
- 只補 driving 路線
- 依 routeID + direction + date + schedule 補資料
- 已存在就不重複新增
- 預設 seatlimit = 30
========================================================================== */

$defaultSeatLimit = 30;

foreach ($routes as $route) {
    if (($route['routestate'] ?? '') !== 'driving') {
        continue;
    }

    $routeID = $route['routeID'];
    $routeStart = $route['routestart'];
    $routeFinish = $route['routefinish'];

    $directions = [];

    if ($routeFinish !== '') {
        $directions[] = $routeFinish;
    }

    if ($routeStart !== '') {
        $directions[] = $routeStart;
    }

    foreach ($dates as $dateRow) {
        if (($dateRow['canBook'] ?? false) !== true) {
            continue;
        }

        $date = $dateRow['date'];
        $depday = $dateRow['depday'];

        foreach ($schedules as $scheduleRow) {
            if ($scheduleRow['routeID'] !== $routeID) {
                continue;
            }

            if ($scheduleRow['depday'] !== $depday) {
                continue;
            }

            $schedule = $scheduleRow['schedule'];

            if ($schedule === '') {
                continue;
            }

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
                    json_response(false, '座位資料自動建立失敗', [
                        'errors' => sql_errors_array()
                    ], 500);
                }
            }
        }
    }
}

/* ==========================================================================
[J 查順行票價]
========================================================================== */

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
    json_response(false, '順行票價資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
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

/* ==========================================================================
[K 查逆行票價]
========================================================================== */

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
    json_response(false, '逆行票價資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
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

/* ==========================================================================
[L 查座位表]
========================================================================== */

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

$seatParams = array_merge($routeIDs, [
    $bookableStart->format('Y-m-d'),
    $bookableEnd->format('Y-m-d')
]);

$stmtSeats = sqlsrv_query($conn, $sqlSeats, $seatParams);

if ($stmtSeats === false) {
    json_response(false, '座位資料查詢失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

$seats = [];
$routeSeatBookableMap = [];

foreach ($routeIDs as $rid) {
    $routeSeatBookableMap[$rid] = false;
}

while ($row = sqlsrv_fetch_array($stmtSeats, SQLSRV_FETCH_ASSOC)) {
    $routeID = value_to_string($row['routeID'] ?? '');
    $seatremain = (int)($row['seatremain'] ?? 0);

    $seatRow = [
        'routeID' => $routeID,
        'routedirection' => value_to_string($row['routedirection'] ?? ''),
        'date' => value_to_string($row['date'] ?? '', 'Y-m-d'),
        'schedule' => time_to_string($row['schedule'] ?? ''),
        'seatlimit' => (int)($row['seatlimit'] ?? 0),
        'seatordered' => (int)($row['seatordered'] ?? 0),
        'seatremain' => $seatremain
    ];

    $seats[] = $seatRow;

    if ($routeID !== '' && $seatremain > 0) {
        $routeSeatBookableMap[$routeID] = true;
    }
}

/* ==========================================================================
[M 回填路線可訂狀態]
========================================================================== */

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

/* ==========================================================================
[N 回傳]
========================================================================== */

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