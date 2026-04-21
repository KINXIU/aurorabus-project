<?php
/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] 檔案：busnews.php | 模組：公告資料輸出（公告清單）              */ // 模組註解-資訊
/* 功能：從 SQL Server 讀取 dbo.[公告資訊]，輸出 JSON 給前端列表頁使用           */ // 模組註解-功能
/* 概略流程：                                                                  */ // 模組註解-流程
/* 1) 設定回應為 JSON → 2) 連線資料庫 → 3) SELECT 公告清單 → 4) 組裝 JSON → 輸出 */ // 模組註解-流程
/* 輸入：無（純資料輸出）                                                      */ // 模組註解-輸入
/* 輸出：{ "公告資訊": [ {newsID, newsdate, relat, summary, information}, ... ] } */ // 模組註解-輸出
/* ========================================================================== */ // 模組註解-框線

header("Content-Type: application/json; charset=utf-8");                         // 回應格式：JSON

$serverName = "localhost\\SQLEXPRESS01";                                          // SQL Server 執行個體
$connectionInfo = [                                                              // 連線參數
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);                             // 建立連線
if ($conn === false) {                                                           // 連線失敗
    echo json_encode([
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "db_connect_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;                                                                        // 結束請求
}

$sql = "                                                                          
    SELECT
        RTRIM(newsID) AS newsID,
        CONVERT(VARCHAR(10), newsdate, 23) AS newsdate,
        relat,
        summary
    FROM dbo.[公告資訊]
    WHERE newsID IS NOT NULL
    ORDER BY newsdate DESC, newsID DESC
";  // 公告清單查詢

$stmt = sqlsrv_query($conn, $sql);                                                // 執行查詢
if ($stmt === false) {                                                           // 查詢失敗
    echo json_encode([
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "query_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    sqlsrv_close($conn);                                                         // 關閉連線
    exit;                                                                        // 結束請求
}

$news = [];                                                                       // 公告容器
while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {                    // 逐筆取出
    $news[] = $row;                                                               // 推入陣列
}

sqlsrv_free_stmt($stmt);                                                         // 釋放 statement
sqlsrv_close($conn);                                                             // 關閉連線

$result = [                                                                       // 組裝輸出結構
    "公告資訊" => $news
];

echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);            // 輸出 JSON
?>