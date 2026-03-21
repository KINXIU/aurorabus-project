<?php
/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] routeseatch.php | 路線查詢直送：路線資料集/站點/公告 */ // 模組註解-資訊
/* 類型：資料輸出端點（SQL Server → PHP(導出之虛擬JSON)，直送 JS，不存實體檔） */ // 模組註解-類型
/* 資料來源：資料庫「專題」｜資料表：dbo.[路線資料集]、dbo.[站點資訊]、dbo.[公告資訊]｜輸出 Key：路線資料集、路線站點、路線公告 */ // 模組註解-來源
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
// 2-1. 路線資料集（含 tickettype + routeimg）
$sqlRoutes = "
    SELECT
        RTRIM(routeID) AS routeID,
        routename,
        routestart,
        routefinish,
        routearea,
        routestyle,
        billing,
        tickettype
    FROM dbo.[路線資料集]
    WHERE routeID IS NOT NULL
    ORDER BY routeID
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
    $rid = trim((string)$row["routeID"]);

    $area  = trim((string)($row["routearea"] ?? ""));
    $style = trim((string)($row["routestyle"] ?? ""));

    $folder = "";
    if ($area === "NTP" && $style === "city")      $folder = "route/ntpcity/";
    else if ($area === "TY" && $style === "city")  $folder = "route/tycity/";
    else if ($area === "FB" && $style === "freeway") $folder = "route/fbfreeway/";
    else $folder = "route/";

    $row["routeimg"] = $folder . "route{$rid}.png";

    $routes[] = $row;
}

sqlsrv_free_stmt($stmt);

// 2-2. 路線站點資料（staname + keysta）
$sqlStops = "
    SELECT
        RTRIM(routeID) AS routeID,
        staname,
        keysta
    FROM dbo.[站點資訊]
    WHERE routeID IS NOT NULL
    ORDER BY
        RTRIM(routeID),
        CASE WHEN keysta IS NULL OR keysta = '' THEN 1 ELSE 0 END,
        TRY_CONVERT(INT, keysta),
        staname
";

$stops = [];
$stmt = sqlsrv_query($conn, $sqlStops);

if ($stmt === false) {
    echo json_encode([
        "error" => "❌ 站點資料查詢失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $row["routeID"] = trim((string)($row["routeID"] ?? ""));

    $k = $row["keysta"];
    if ($k === null) {
        $row["keysta"] = null;
    } else {
        $k = trim((string)$k);
        $row["keysta"] = ($k === "" ? null : (int)$k);
    }

    $stops[] = $row;
}

sqlsrv_free_stmt($stmt);

// 2-3. 路線公告（relat = routeID）(LEFT JOIN)
$sqlNews = "
    SELECT
        n.newsID,
        CONVERT(VARCHAR(10), n.newsdate, 23) AS newsdate,
        n.relat,
        n.summary,
        n.information
    FROM dbo.[公告資訊] AS n
    LEFT JOIN dbo.[路線資料集] AS r
        ON TRY_CONVERT(VARCHAR(50), n.relat) = RTRIM(r.routeID)
    ORDER BY n.newsdate DESC, n.newsID DESC
";

$routeNews = [];
$stmt = sqlsrv_query($conn, $sqlNews);

if ($stmt === false) {
    echo json_encode([
        "error" => "❌ 路線公告資料查詢失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $routeNews[] = $row;
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 3. 組成回傳結構（PHP(導出之虛擬JSON)）
$result = [
    "路線資料集" => $routes,
    "路線站點"   => $stops,
    "路線公告"   => $routeNews
];

// 4. 輸出回應（header + json_encode）
echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>