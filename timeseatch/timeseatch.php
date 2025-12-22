<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>阿偌亞客運時刻查詢</title>
</head>
<body>
 <?php
// timeseatch.php
// 從「路線時刻表」匯出：data[routeID][depday] = [ { time } ]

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

// 2. 查詢時刻表資料
$sql = "
    SELECT
        RTRIM(routeID) AS routeID,
        depday,
        schedule
    FROM dbo.[路線時刻表]
    ORDER BY routeID, depday, schedule
";

$stmt = sqlsrv_query($conn, $sql);

if ($stmt === false) {
    print_r(sqlsrv_errors());
    exit("❌ 時刻表資料查詢失敗\n");
}

// 3. 組成巢狀陣列：$data[routeID][depday][] = ["time" => HH:MM]
$data = [];

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $route = $row['routeID'];
    $day   = $row['depday'];
    $time  = $row['schedule'];

    if ($time instanceof DateTime) {
        $time = $time->format('H:i');
    }

    if (!isset($data[$route])) {
        $data[$route] = [];
    }
    if (!isset($data[$route][$day])) {
        $data[$route][$day] = [];
    }

    $data[$route][$day][] = [
        "time" => $time
    ];
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 4. 寫入 JSON 檔案
$filePath = __DIR__ . "/timeseatch.json";

file_put_contents(
    $filePath,
    json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
);

echo "✅ 時刻表 JSON 已輸出：{$filePath}\n";
echo "📄 路線數：" . count($data) . "\n";
?>

</body>
</html>