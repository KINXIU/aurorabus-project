<?php
/* ========================================================================== */
/* [A 模組資訊] timeseatch.php | 時刻查詢資料輸出                             */
/* 流程：連線資料庫 → 讀取路線資料集 → 依 routestate 過濾 → 讀取時刻表 →      */
/*       只輸出 driving 路線的時刻資料 → 輸出 JSON                           */
/* 原則：PHP 控制 routestate 輸出；SQL 不參與 routestate 判斷                 */
/* ========================================================================== */

header("Content-Type: application/json; charset=utf-8");

/* -------------------------------------------------------------------------- */
/* [B1] 資料庫連線                                                             */
/* -------------------------------------------------------------------------- */
$serverName = "localhost\\SQLEXPRESS01";
$connectionOptions = [
    "Database" => "AuroraBus",
    "UID" => "",
    "PWD" => "",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    echo json_encode([
        "error" => "❌ 資料庫連線失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* -------------------------------------------------------------------------- */
/* [B2] 共用函式                                                               */
/* -------------------------------------------------------------------------- */
function failAndExit($conn, $message, $detail = null) {
    $payload = [
        "error" => "❌ 系統錯誤",
        "message" => $message
    ];

    if ($detail !== null) {
        $payload["detail"] = $detail;
    }

    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

    if (is_resource($conn)) {
        sqlsrv_close($conn);
    }
    exit;
}

/* -------------------------------------------------------------------------- */
/* [C1] 讀取路線資料集                                                         */
/* -------------------------------------------------------------------------- */
$sqlRoutes = "
    SELECT
        RTRIM(routeID) AS routeID,
        routename,
        routestate
    FROM dbo.[路線資料集]
    WHERE routeID IS NOT NULL
    ORDER BY
        CASE WHEN TRY_CONVERT(INT, RTRIM(routeID)) IS NULL THEN 1 ELSE 0 END,
        TRY_CONVERT(INT, RTRIM(routeID)),
        RTRIM(routeID)
";

$stmtRoutes = sqlsrv_query($conn, $sqlRoutes);

if ($stmtRoutes === false) {
    failAndExit($conn, "查詢路線資料集失敗", sqlsrv_errors());
}

$routes = [];
$allowedRouteIDs = [];

while ($row = sqlsrv_fetch_array($stmtRoutes, SQLSRV_FETCH_ASSOC)) {
    $routeID    = trim((string)($row["routeID"] ?? ""));
    $routename  = trim((string)($row["routename"] ?? ""));
    $routestate = trim((string)($row["routestate"] ?? ""));

    if ($routeID === "") {
        continue;
    }

    if ($routestate === "driving") {
        $routes[] = [
            "routeID"   => $routeID,
            "routename" => $routename
        ];
        $allowedRouteIDs[$routeID] = true;
    } elseif ($routestate === "stopped") {
        continue;
    } else {
        sqlsrv_free_stmt($stmtRoutes);
        failAndExit($conn, "路線資料集 routestate 存在非法值", "{$routeID} = {$routestate}");
    }
}

sqlsrv_free_stmt($stmtRoutes);

/* -------------------------------------------------------------------------- */
/* [C2] 讀取時刻表                                                             */
/* depday：ord = 平常日、holi = 例假日                                         */
/* -------------------------------------------------------------------------- */
$sqlTimes = "
    SELECT
        RTRIM(routeID) AS routeID,
        depday,
        firstshift,
        lastshift,
        schedule
    FROM dbo.[路線時刻表]
    WHERE routeID IS NOT NULL
    ORDER BY
        CASE WHEN TRY_CONVERT(INT, RTRIM(routeID)) IS NULL THEN 1 ELSE 0 END,
        TRY_CONVERT(INT, RTRIM(routeID)),
        RTRIM(routeID),
        depday,
        schedule
";

$stmtTimes = sqlsrv_query($conn, $sqlTimes);

if ($stmtTimes === false) {
    failAndExit($conn, "查詢時刻表失敗", sqlsrv_errors());
}

$timetableData = [];

while ($row = sqlsrv_fetch_array($stmtTimes, SQLSRV_FETCH_ASSOC)) {
    $routeID = trim((string)($row["routeID"] ?? ""));

    /* ------------------------------------------------------ */
    /* 只保留路線資料集中已通過 driving 過濾的 routeID        */
    /* ------------------------------------------------------ */
    if ($routeID === "" || !isset($allowedRouteIDs[$routeID])) {
        continue;
    }

    $depday = trim((string)($row["depday"] ?? ""));
    $firstshiftRaw = $row["firstshift"] ?? null;
    $lastshiftRaw  = $row["lastshift"] ?? null;
    $scheduleRaw   = $row["schedule"] ?? null;

    if ($depday !== "ord" && $depday !== "holi") {
        sqlsrv_free_stmt($stmtTimes);
        failAndExit($conn, "時刻表 depday 存在非法值", "{$routeID} = {$depday}");
    }

    $firstshift = "";
    $lastshift  = "";
    $schedule   = "";

    if ($firstshiftRaw instanceof DateTime) {
        $firstshift = $firstshiftRaw->format("H:i");
    } elseif ($firstshiftRaw !== null) {
        $firstshift = substr((string)$firstshiftRaw, 0, 5);
    }

    if ($lastshiftRaw instanceof DateTime) {
        $lastshift = $lastshiftRaw->format("H:i");
    } elseif ($lastshiftRaw !== null) {
        $lastshift = substr((string)$lastshiftRaw, 0, 5);
    }

    if ($scheduleRaw instanceof DateTime) {
        $schedule = $scheduleRaw->format("H:i");
    } elseif ($scheduleRaw !== null) {
        $schedule = substr((string)$scheduleRaw, 0, 5);
    }

    if (!isset($timetableData[$routeID])) {
        $timetableData[$routeID] = [];
    }

    if (!isset($timetableData[$routeID][$depday])) {
        $timetableData[$routeID][$depday] = [
            "firstshift" => $firstshift,
            "lastshift"  => $lastshift,
            "times"      => []
        ];
    }

    /* 若首末班原本空值，則補上 */
    if ($timetableData[$routeID][$depday]["firstshift"] === "" && $firstshift !== "") {
        $timetableData[$routeID][$depday]["firstshift"] = $firstshift;
    }

    if ($timetableData[$routeID][$depday]["lastshift"] === "" && $lastshift !== "") {
        $timetableData[$routeID][$depday]["lastshift"] = $lastshift;
    }

    if ($schedule !== "") {
        $timetableData[$routeID][$depday]["times"][] = [
            "time" => $schedule
        ];
    }
}

sqlsrv_free_stmt($stmtTimes);
sqlsrv_close($conn);

/* -------------------------------------------------------------------------- */
/* [D1] 輸出 JSON                                                              */
/* -------------------------------------------------------------------------- */
echo json_encode([
    "路線資料集" => $routes,
    "時刻表"     => $timetableData
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);