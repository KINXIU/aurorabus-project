<?php
/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] mainsta.php | 場站資訊直送：主要場站清單 */ // 模組註解-資訊
/* 類型：資料輸出端點（SQL Server → PHP(導出之虛擬JSON)，直送 JS，不存實體檔） */ // 模組註解-類型
/* 資料來源：資料庫「AuroraBus」｜資料表：dbo.[場站資訊]｜輸出 Key：場站資訊 */ // 模組註解-來源
/* ========================================================================== */ // 模組註解-框線

// 0. 回應格式：JSON（PHP(導出之虛擬JSON)，直送 JS，不存實體檔）
header("Content-Type: application/json; charset=utf-8");

// 1. 資料庫連線設定
$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "AuroraBus",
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

// 2. SQL 查詢與資料整理（代理主鍵 id 為 PK，mainstaID 為 UK）
$sql = "
    SELECT
        id,        
        RTRIM(mainstaID)    AS mainstaID,
        mainstaname,
        mainstaaddress,
        mainstatel,
        iframeurl
    FROM dbo.[場站資訊]
    WHERE mainstaID IS NOT NULL
    ORDER BY id                     
";

$stmt = sqlsrv_query($conn, $sql);

if ($stmt === false) {
    echo json_encode([
        "error" => "❌ 場站資訊查詢失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

$mainsta = [];

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $mainsta[] = $row;
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

// 3. 組成回傳結構（PHP(導出之虛擬JSON)）
$result = [
    "場站資訊" => $mainsta
];

// 4. 輸出回應（header + json_encode）
echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>