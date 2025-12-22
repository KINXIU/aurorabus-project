<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>阿偌亞客運公告資訊</title>
</head>
<body>
<?php
// busnews.php
// 從「公告資訊」資料表匯出公告為 busnews.json（純匯出，無 HTML）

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

// 2. 查詢公告資料
$sql = "
    SELECT
        RTRIM(newsID)                      AS newsID,
        CONVERT(VARCHAR(10), newsdate, 23) AS newsdate,
        relat,
        summary,
        information
    FROM dbo.[公告資訊]
    WHERE newsID IS NOT NULL
    ORDER BY newsdate DESC, newsID DESC
";

$stmt = sqlsrv_query($conn, $sql);

if ($stmt === false) {
    print_r(sqlsrv_errors());
    exit("❌ 公告資料查詢失敗\n");
}

$newsList = [];

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $newsList[] = $row;
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 3. 組成結果並寫入 JSON 檔案
$result = [
    "公告資訊" => $newsList
];

$filePath = __DIR__ . "/busnews.json";

file_put_contents(
    $filePath,
    json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
);

echo "✅ 公告 JSON 已輸出：{$filePath}\n";
echo "📄 公告筆數：" . count($newsList) . "\n";
?>

</body>
</html>