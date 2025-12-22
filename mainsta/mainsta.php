<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>阿偌亞客運場站資訊</title>
</head>
<body>
 <?php
// mainsta.php
// 從「場站資訊」資料表匯出場站 JSON（純匯出，無 HTML）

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

// 2. 查詢場站資料
$sql = "
    SELECT
        RTRIM(mainstaID) AS mainstaID,
        mainstaname,
        mainstaaddress,
        mainstatel,
        iframeurl
    FROM dbo.[場站資訊]
    WHERE mainstaID IS NOT NULL
    ORDER BY mainstaID
";

$stmt = sqlsrv_query($conn, $sql);

if ($stmt === false) {
    print_r(sqlsrv_errors());
    exit("❌ 場站資訊查詢失敗\n");
}

$list = [];

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $list[] = $row;
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 3. 組成 JSON 並寫入檔案
$result = [
    "場站資訊" => $list
];

$filePath = __DIR__ . "/mainsta.json";

file_put_contents(
    $filePath,
    json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
);

echo "✅ 場站 JSON 已輸出：{$filePath}\n";
echo "📄 場站筆數：" . count($list) . "\n";
?>
</body>
</html>