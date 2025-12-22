<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>阿偌亞客運失物招領</title>
</head>
<body>
<?php
// lostfind.php
// 從「失物招領」資料表匯出失物 JSON（純匯出，無 HTML）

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

// 2. 查詢失物資料
$sql = "
    SELECT
        RTRIM(lostfindID)                      AS lostfindID,
        CONVERT(VARCHAR(10), lostfinddate, 23) AS lostfinddate,
        finditems,
        itemsstyle,
        mainstaID
    FROM dbo.[失物招領]
    WHERE lostfindID IS NOT NULL
    ORDER BY lostfinddate DESC, lostfindID DESC
";

$stmt = sqlsrv_query($conn, $sql);

if ($stmt === false) {
    print_r(sqlsrv_errors());
    exit("❌ 失物招領資料查詢失敗\n");
}

$list = [];

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $list[] = $row;
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 3. 組成 JSON 並寫入檔案
$result = [
    "失物招領" => $list
];

$filePath = __DIR__ . "/lostfind.json";

file_put_contents(
    $filePath,
    json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
);

echo "✅ 失物 JSON 已輸出：{$filePath}\n";
echo "📄 筆數：" . count($list) . "\n";
?>

</body>
</html>