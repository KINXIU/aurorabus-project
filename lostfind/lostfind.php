<?php
/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] lostfind.php | 失物招領直送：失物招領清單（含場站中文） */ // 模組註解-資訊
/* 類型：資料輸出端點（SQL Server → PHP(導出之虛擬JSON)，直送 JS，不存實體檔） */ // 模組註解-類型
/* 資料來源：dbo.[失物招領] LEFT JOIN dbo.[場站資訊]（mainstaID → mainstaname） */ // 模組註解-來源
/* 輸出 Key：失物招領 */ // 模組註解-輸出
/* ========================================================================== */ // 模組註解-框線

header("Content-Type: application/json; charset=utf-8"); // 回應格式指定為 JSON + UTF-8 //

$serverName = "localhost\\SQLEXPRESS01"; // SQL Server 執行個體名稱 //
$connectionInfo = [ // 連線設定陣列 //
    "Database" => "專題", // 資料庫名稱 //
    "CharacterSet" => "UTF-8", // 字元集 //
    "TrustServerCertificate" => true // 信任憑證（本機開發常用） //
]; // connectionInfo 結束 //

$conn = sqlsrv_connect($serverName, $connectionInfo); // 建立 SQLSRV 連線 //

if ($conn === false) { // 若連線失敗 //
    echo json_encode([ // 回傳錯誤 JSON //
        "error" => "❌ 資料庫連線失敗", // 錯誤訊息 //
        "detail" => sqlsrv_errors() // SQLSRV 錯誤詳細內容 //
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // JSON 選項：保留中文 + 美化 //
    exit; // 結束程式 //
} // 連線失敗 if 結束 //

// ✅ SQL：失物招領 + 場站資訊（抓中文站名） //
$sql = " 
    SELECT
        RTRIM(l.lostfindID) AS lostfindID,                              -- 失物招領編號（去尾空白）
        CONVERT(VARCHAR(10), l.lostfinddate, 23) AS lostfinddate,       -- 日期 yyyy-mm-dd
        l.finditems,                                                   -- 拾得物品
        l.itemsstyle,                                                  -- 物品類別
        RTRIM(l.mainstaID) AS mainstaID,                                -- 場站代號（去尾空白）
        RTRIM(ms.mainstaname) AS mainstaname                            -- ✅ 場站中文名（去尾空白）
    FROM dbo.[失物招領] AS l
    INNER JOIN dbo.[場站資訊] AS ms
        ON RTRIM(l.mainstaID) = RTRIM(ms.mainstaID)                     -- 用 mainstaID 關聯（雙方去尾空白避免對不到）
    WHERE l.lostfindID IS NOT NULL
    ORDER BY l.lostfinddate DESC, l.lostfindID DESC
"; // SQL 字串結束 //

$stmt = sqlsrv_query($conn, $sql); // 執行查詢 //

if ($stmt === false) { // 若查詢失敗 //
    echo json_encode([ // 回傳錯誤 JSON //
        "error" => "❌ 失物招領查詢失敗", // 錯誤訊息 //
        "detail" => sqlsrv_errors() // SQLSRV 錯誤詳細內容 //
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // JSON 選項 //
    exit; // 結束程式 //
} // 查詢失敗 if 結束 //

$lostfind = []; // 準備存放結果陣列 //

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) { // 逐筆抓資料（關聯陣列） //
    // 若場站資訊沒對到，mainstaname 可能會是 null，這裡給一個保底字串更好看 //
    if (!isset($row["mainstaname"]) || $row["mainstaname"] === null || $row["mainstaname"] === "") { // 判斷中文站名是否空 //
        $row["mainstaname"] = "（未知場站）"; // 保底顯示 //
    } // 保底 if 結束 //

    $lostfind[] = $row; // 推進結果陣列 //
} // while 結束 //

sqlsrv_free_stmt($stmt); // 釋放 statement 資源 //
sqlsrv_close($conn); // 關閉連線 //

$result = [ // 組合回傳 JSON 結構 //
    "失物招領" => $lostfind // 輸出 key：失物招領 //
]; // result 結束 //

echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // 輸出 JSON（保留中文 + 美化） //
?> 