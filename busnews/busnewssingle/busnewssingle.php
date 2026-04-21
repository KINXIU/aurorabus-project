<?php
/* ========================================================================== */
/* [A 模組資訊] 檔案：busnewssingle.php | 模組：公告單筆資料輸出（含附件）         */
/* 功能：依 newsID 從 SQL Server 讀取 dbo.[公告資訊] 與 dbo.[公告附件]，輸出 JSON */
/* 概略流程：                                                                  */
/* 1) 設定回應為 JSON → 2) 讀取 GET.newsID → 3) 連線資料庫                    */
/* 4) 查單筆公告 → 5) 查附件清單 → 6) 組裝 JSON → 7) 輸出                     */
/* 輸入：GET newsID                                                            */
/* 輸出：                                                                      */
/* {                                                                           */
/*   "success": true,                                                          */
/*   "公告資訊": {...},                                                        */
/*   "公告附件": [ {...}, ... ]                                                */
/* }                                                                           */
/* ========================================================================== */

header("Content-Type: application/json; charset=utf-8");

$newsID = isset($_GET["newsID"]) ? trim((string)$_GET["newsID"]) : "";
if ($newsID === "") {
    echo json_encode([
        "success" => false,
        "code" => "MISSING_NEWS_ID",
        "message" => "missing_news_id"
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);
if ($conn === false) {
    echo json_encode([
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "db_connect_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

$sqlNews = "
    SELECT TOP 1
        RTRIM(CAST(newsID AS VARCHAR(50))) AS newsID,
        CONVERT(VARCHAR(10), newsdate, 23) AS newsdate,
        relat,
        summary,
        information
    FROM dbo.[公告資訊]
    WHERE RTRIM(CAST(newsID AS VARCHAR(50))) = ?
";
$paramsNews = [$newsID];
$stmtNews = sqlsrv_query($conn, $sqlNews, $paramsNews);
if ($stmtNews === false) {
    echo json_encode([
        "success" => false,
        "code" => "NEWS_QUERY_FAIL",
        "message" => "news_query_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    sqlsrv_close($conn);
    exit;
}

$newsItem = sqlsrv_fetch_array($stmtNews, SQLSRV_FETCH_ASSOC);
sqlsrv_free_stmt($stmtNews);

if (!$newsItem) {
    echo json_encode([
        "success" => false,
        "code" => "NEWS_NOT_FOUND",
        "message" => "news_not_found",
        "newsID" => $newsID
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    sqlsrv_close($conn);
    exit;
}

$sqlFiles = "
    SELECT
        id,
        RTRIM(CAST(newsID AS VARCHAR(50))) AS newsID,
        data,
        dataname,
        sortOrder
    FROM dbo.[公告附件]
    WHERE RTRIM(CAST(newsID AS VARCHAR(50))) = ?
    ORDER BY sortOrder ASC, id ASC
";
$paramsFiles = [$newsID];
$stmtFiles = sqlsrv_query($conn, $sqlFiles, $paramsFiles);
if ($stmtFiles === false) {
    echo json_encode([
        "success" => false,
        "code" => "FILE_QUERY_FAIL",
        "message" => "file_query_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    sqlsrv_close($conn);
    exit;
}

$files = [];
while ($row = sqlsrv_fetch_array($stmtFiles, SQLSRV_FETCH_ASSOC)) {
    $files[] = $row;
}

sqlsrv_free_stmt($stmtFiles);
sqlsrv_close($conn);

echo json_encode([
    "success" => true,
    "公告資訊" => $newsItem,
    "公告附件" => $files
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>