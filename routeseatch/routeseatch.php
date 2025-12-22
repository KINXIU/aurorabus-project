<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>阿偌亞客運路線查詢</title>
</head>
<body>
<?php
// routeseatch.php
// 匯出「路線查詢頁」所需 JSON：路線資料集 + 路線站點 + 路線公告

// 1. 資料庫連線設定
$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "專題",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);

if ($conn === false) {
    print_r(sqlsrv_errors());
    exit("❌ 資料庫連線失敗\n");
}

/* =====================================================
 * 2. 路線資料集（含 tickettype + routeimg）
 *    來源：dbo.[路線資料集]
 * ===================================================== */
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
    print_r(sqlsrv_errors());
    exit("❌ 路線資料查詢失敗\n");
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $rid = $row["routeID"];
    // 路線圖檔路徑（前端可直接拿來用）
    $row["routeimg"] = "./img/routes/{$rid}.png";
    $routes[] = $row;
}
sqlsrv_free_stmt($stmt);

/* =====================================================
 * 3. 路線站點資料（staname + keysta）
 *    來源：dbo.[站點資訊]
 * ===================================================== */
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
    print_r(sqlsrv_errors());
    exit("❌ 站點資料查詢失敗\n");
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $stops[] = $row;
}
sqlsrv_free_stmt($stmt);

/* =====================================================
 * 4. 路線公告（relat = routeID）
 *    來源：dbo.[公告資訊] + dbo.[路線資料集]
 * ===================================================== */
$sqlNews = "
    SELECT
        n.newsID,
        CONVERT(VARCHAR(10), n.newsdate, 23) AS newsdate,
        n.relat,
        n.summary,
        n.information
    FROM dbo.[公告資訊] AS n
    INNER JOIN dbo.[路線資料集] AS r
        ON TRY_CONVERT(VARCHAR(50), n.relat) = RTRIM(r.routeID)
    ORDER BY n.newsdate DESC, n.newsID DESC
";

$routeNews = [];
$stmt = sqlsrv_query($conn, $sqlNews);

if ($stmt === false) {
    print_r(sqlsrv_errors());
    exit("❌ 路線公告資料查詢失敗\n");
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $routeNews[] = $row;
}
sqlsrv_free_stmt($stmt);

// 關閉連線
sqlsrv_close($conn);

/* =====================================================
 * 5. 組成總 JSON 並寫入 routeseatch.json
 * ===================================================== */
$result = [
    "路線資料集" => $routes,
    "路線站點"   => $stops,
    "路線公告"   => $routeNews
];

$filePath = __DIR__ . "/routeseatch.json";

file_put_contents(
    $filePath,
    json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
);

echo "✅ 路線查詢 JSON 已輸出：{$filePath}\n";
echo "📄 路線數量：" . count($routes)    . "\n";
echo "📄 站點筆數：" . count($stops)     . "\n";
echo "📄 路線公告筆數：" . count($routeNews) . "\n";
?>
</body>
</html>