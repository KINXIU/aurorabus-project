<?php
/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] timeseatch.php | 時刻查詢直送：路線資料集/時刻表 */ // 模組註解-資訊
/* 類型：資料輸出端點（SQL Server → PHP(導出之虛擬JSON)，直送 JS，不存實體檔） */ // 模組註解-類型
/* 資料來源：資料庫「專題」｜資料表：dbo.[路線資料集]、dbo.[路線時刻表]｜輸出 Key：路線資料集、時刻表 */ // 模組註解-來源
/* ========================================================================== */ // 模組註解-框線

// ✅ 0. 回應格式：JSON（PHP(導出之虛擬JSON)，直送 JS，不存實體檔）
header("Content-Type: application/json; charset=utf-8");

// 1. 資料庫連線設定
$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "專題",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);

if ($conn === false) {
    echo json_encode([
        "error" => "❌ 資料庫連線失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

// 2. SQL 查詢與資料整理
// 2-1. 路線資料集（只留 routeID + routename）
$sqlRoutes = "
    SELECT
        RTRIM(routeID) AS routeID,
        routename
    FROM dbo.[路線資料集]
    WHERE routeID IS NOT NULL
    ORDER BY RTRIM(routeID)
";

$routes = [];
$stmt = sqlsrv_query($conn, $sqlRoutes);

if ($stmt === false) {
    echo json_encode([
        "error" => "❌ 路線資料查詢失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $routes[] = [
        "routeID"   => trim((string)($row["routeID"] ?? "")),
        "routename" => (string)($row["routename"] ?? "")
    ];
}
sqlsrv_free_stmt($stmt);

// 2-2. 時刻表資料（巢狀）
// 結構：data[routeID][depday] = { firstshirt, lastshirt, times:[{schedule}] }
$sqlTime = "
    SELECT
        RTRIM(routeID) AS routeID,
        depday,
        firstshirt AS firstshirt,
        lastshirt AS lastshirt,
        schedule
    FROM dbo.[路線時刻表]
    WHERE routeID IS NOT NULL
    ORDER BY RTRIM(routeID), depday, schedule
";

$data = [];
$stmt = sqlsrv_query($conn, $sqlTime);

    if ($stmt === false) {
        echo json_encode([
            "error" => "❌ 時刻表資料查詢失敗（請確認 firstshirt/lastshirt 欄位名稱）",
            "detail" => sqlsrv_errors()
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $route = trim((string)($row["routeID"] ?? ""));
    $day   = (string)($row["depday"] ?? "");

    $time = $row["schedule"];
    if ($time instanceof DateTime) $time = $time->format("H:i");
    else $time = trim((string)$time);

    $first = $row["firstshift"] ?? null;
    $last  = $row["lastshift"] ?? null;

    if ($first instanceof DateTime) $first = $first->format("H:i");
    else $first = ($first === null ? "" : trim((string)$first));

    if ($last instanceof DateTime) $last = $last->format("H:i");
    else $last = ($last === null ? "" : trim((string)$last));

    if (!isset($data[$route])) $data[$route] = [];
    if (!isset($data[$route][$day])) {
        $data[$route][$day] = [
            "firstshirt" => $first,
            "lastshirt"  => $last,
            "times"      => []
        ];
    } else {
        if ($data[$route][$day]["firstshirt"] === "" && $first !== "") $data[$route][$day]["firstshirt"] = $first;
        if ($data[$route][$day]["lastshirt"] === ""  && $last  !== "") $data[$route][$day]["lastshirt"]  = $last;
    }

    $data[$route][$day]["times"][] = ["time" => $time];
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 3. 組成回傳結構（PHP(導出之虛擬JSON)）
$result = [
    "路線資料集" => $routes,
    "時刻表"     => $data
];

// 4. 輸出回應（header + json_encode）
echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>