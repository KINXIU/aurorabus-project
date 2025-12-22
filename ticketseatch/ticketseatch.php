<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>阿偌亞客運票價查詢</title>
</head>
<body>
<?php
// ticketseatch.php
// AuroraBus 票價四合一 JSON：路線 + 站點 + 順行票價 + 逆行票價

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

// ======================================================
// 2. 路線資料表 → 路線資料集
// ======================================================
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
    echo "❌ 路線資料查詢失敗：\n";
    print_r(sqlsrv_errors());
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $routes[] = [
        "routeID"     => $row["routeID"],
        "routename"   => $row["routename"],
        "routestart"  => $row["routestart"],
        "routefinish" => $row["routefinish"],
        "routearea"   => $row["routearea"],
        "routestyle"  => $row["routestyle"],
        "billing"     => $row["billing"],
        "tickettype"  => $row["tickettype"]
    ];
}
sqlsrv_free_stmt($stmt);

// ======================================================
// 3. 站點資訊表 → 站點資訊
// ======================================================
$sqlStops = "
    SELECT
        RTRIM(routeID) AS routeID,
        staname,
        stainno,
        staoutno,
        keysta
    FROM dbo.[站點資訊]
    WHERE routeID IS NOT NULL
    ORDER BY routeID, stainno
";

$stops = [];
$stmt = sqlsrv_query($conn, $sqlStops);

if ($stmt === false) {
    echo "❌ 站點資料查詢失敗：\n";
    print_r(sqlsrv_errors());
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $stops[] = [
        "routeID"  => $row["routeID"],
        "staname"  => $row["staname"],
        "stainno"  => (int)$row["stainno"],
        "staoutno" => (int)$row["staoutno"],
        "keysta"   => $row["keysta"] !== null && $row["keysta"] !== ""
                        ? (int)$row["keysta"] : null
    ];
}
sqlsrv_free_stmt($stmt);

// ======================================================
// 4. 路線順行方向票價表 → 順行票價表
// ======================================================
$sqlForward = "
    SELECT
        routeID,
        stainstartno,
        stainfinishno,
        stainkm,
        stastartstages,
        stafinishstages,
        stabuffer,
        hwasfare
    FROM dbo.[路線順行方向票價表]
    ORDER BY routeID, stainstartno, stainfinishno
";

$forwardFares = [];
$stmt = sqlsrv_query($conn, $sqlForward);

if ($stmt === false) {
    echo "❌ 順行票價查詢失敗：\n";
    print_r(sqlsrv_errors());
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $forwardFares[] = [
        "routeID"        => $row["routeID"],
        "stainstartno"   => (int)$row["stainstartno"],
        "stainfinishno"  => (int)$row["stainfinishno"],
        "stainkm"        => $row["stainkm"] !== null ? (float)$row["stainkm"] : null,
        "stastartstages" => $row["stastartstages"],
        "stafinishstages"=> $row["stafinishstages"],
        "stabuffer"      => $row["stabuffer"],
        "hwasfare"       => (int)$row["hwasfare"]
    ];
}
sqlsrv_free_stmt($stmt);

// ======================================================
// 5. 路線逆行方向票價表 → 逆行票價表
// ======================================================
$sqlBackward = "
    SELECT
        routeID,
        staoutstartno,
        staoutfinishno,
        staoutkm,
        stastartstages,
        stafinishstages,
        stabuffer,
        hwasfare
    FROM dbo.[路線逆行方向票價表]
    ORDER BY routeID, staoutstartno, staoutfinishno
";

$backwardFares = [];
$stmt = sqlsrv_query($conn, $sqlBackward);

if ($stmt === false) {
    echo "❌ 逆行票價查詢失敗：\n";
    print_r(sqlsrv_errors());
    exit;
}

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $backwardFares[] = [
        "routeID"        => $row["routeID"],
        "staoutstartno"  => (int)$row["staoutstartno"],
        "staoutfinishno" => (int)$row["staoutfinishno"],
        "staoutkm"       => $row["staoutkm"] !== null ? (float)$row["staoutkm"] : null,
        "stastartstages" => $row["stastartstages"],
        "stafinishstages"=> $row["stafinishstages"],
        "stabuffer"      => $row["stabuffer"],
        "hwasfare"       => (int)$row["hwasfare"]
    ];
}
sqlsrv_free_stmt($stmt);

// 關閉連線
sqlsrv_close($conn);

// ======================================================
// 6. 組成總 JSON 並寫入檔案
// ======================================================
$result = [
    "路線資料集"   => $routes,
    "站點資訊"    => $stops,
    "順行票價表"  => $forwardFares,
    "逆行票價表"  => $backwardFares
];

$filePath = __DIR__ . "/ticketseatch.json";

file_put_contents(
    $filePath,
    json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
);

echo "✅ ticketseatch.json 已輸出 → {$filePath}\n";
echo "📄 路線筆數: "      . count($routes)        . "\n";
echo "📄 站點筆數: "      . count($stops)         . "\n";
echo "📄 順行票價筆數: "  . count($forwardFares)  . "\n";
echo "📄 逆行票價筆數: "  . count($backwardFares) . "\n";
?>

</body>
</html>