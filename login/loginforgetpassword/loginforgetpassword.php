<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginforgetpassword.php
模組用途：忘記密碼前置檢查（會員狀態判斷 / 停用帳號啟用）
服務對象：loginforgetpassword.js（前端會先查狀態，再決定是否顯示「啟用/取消」）
輸入來源：
- POST JSON（優先）
- POST 表單 / GET 參數（相容）
輸入欄位：
- memberID / memberid / account：會員帳號（擇一，必填）
- activate：是否直接啟用停用會員（true/1/"true"）
輸出結果（JSON）：
- success：true|false
- code：狀態代碼（前端依 code 做 alert 與流程控制）
- id：會員帳號
- memberemail：會員信箱（可能省略）
- purview：會員權限（A/B/C）
code 說明：
- MISSING_MEMBERID：未提供會員帳號
- DB_CONN_FAIL：資料庫連線失敗
- QUERY_FAIL：資料查詢失敗
- NO_ACCOUNT：查無此會員
- NO_EMAIL：此會員未填寫 email（無法寄信）
- BANNED：權限 C（停權）
- NEED_ACTIVATE：權限 B（停用），且未要求啟用
- ACTIVATE_FAIL：啟用更新失敗
- ACTIVATED：已由 B → A 啟用完成
- MAIL_SENT：狀態允許寄信（寄信動作規劃中，將由其他服務執行）
========================================================================== */

/* [概略流程]
1. 讀取 memberID + activate
2. 連線 SQL Server
3. 查詢會員 email 與 purview
4. 依 purview 與 activate 回傳對應 code
5. 若需要且允許啟用，更新 B → A 後回傳 ACTIVATED
*/

header("Content-Type: application/json; charset=utf-8");                          // 回應格式：JSON
date_default_timezone_set("Asia/Taipei");                                         // 系統時區

function pick_str($arr, $key) {                                                   // 工具：安全取字串並 trim
    return isset($arr[$key]) ? trim((string)$arr[$key]) : "";                     // 取值或回空字串
}

function to_bool_activate($v) {                                                   // 工具：activate 轉布林
    if ($v === true || $v === 1) return true;                                     // 支援 true / 1
    $s = strtolower(trim((string)$v));                                            // 字串化後比對
    return ($s === "1" || $s === "true");                                         // 支援 "1" / "true"
}

function json_out($payload) {                                                     // 工具：統一輸出 JSON
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);       // 輸出並保留中文
}

$serverName = "localhost\\SQLEXPRESS01";                                          // SQL Server 執行個體
$connectionInfo = [                                                               // 連線參數
    "Database" => "專題",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);                             // 建立資料庫連線
if ($conn === false) {                                                           // 連線失敗
    json_out([                                                                    // 回傳錯誤
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "db_connect_failed",
        "detail" => sqlsrv_errors()
    ]);
    exit;                                                                         // 結束請求
}

$raw = file_get_contents("php://input");                                          // 讀取 Raw Body
$input = json_decode($raw, true);                                                 // 解析 JSON
if (!is_array($input)) $input = [];                                               // 非 JSON → 空陣列

$memberID = "";                                                                   // 本次查詢使用的會員帳號
$activate = false;                                                                // 是否要求啟用（B→A）

$memberID = pick_str($input, "memberID");                                         // 讀取：memberID
if ($memberID === "") $memberID = pick_str($input, "memberid");                   // 相容：memberid
if ($memberID === "") $memberID = pick_str($input, "account");                    // 相容：account
if (isset($input["activate"])) $activate = to_bool_activate($input["activate"]);  // 解析：activate

if ($memberID === "") $memberID = pick_str($_POST, "memberID");                   // 相容：POST memberID
if ($memberID === "") $memberID = pick_str($_POST, "memberid");                   // 相容：POST memberid
if ($memberID === "") $memberID = pick_str($_POST, "account");                    // 相容：POST account
if (!$activate && isset($_POST["activate"])) $activate = to_bool_activate($_POST["activate"]); // 相容：POST activate

if ($memberID === "") $memberID = pick_str($_GET, "memberID");                    // 相容：GET memberID
if ($memberID === "") $memberID = pick_str($_GET, "memberid");                    // 相容：GET memberid
if ($memberID === "") $memberID = pick_str($_GET, "account");                     // 相容：GET account
if (!$activate && isset($_GET["activate"])) $activate = to_bool_activate($_GET["activate"]); // 相容：GET activate

if ($memberID === "") {                                                           // 必填檢查：會員帳號
    json_out(["success" => false, "code" => "MISSING_MEMBERID"]);                 // 回傳缺少帳號
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

$sql = "                                                                           // 查詢：email + purview
    SELECT TOP 1
        RTRIM(memberID) AS memberID,
        RTRIM(memberemail) AS memberemail,
        RTRIM(memberpurview) AS memberpurview
    FROM dbo.[會員資料]
    WHERE RTRIM(memberID) = ?
";

$stmt = sqlsrv_query($conn, $sql, [$memberID]);                                   // 執行查詢
if ($stmt === false) {                                                            // 查詢失敗
    json_out([                                                                    // 回傳錯誤
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "query_failed",
        "detail" => sqlsrv_errors()
    ]);
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

$row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);                             // 取出第一筆資料
sqlsrv_free_stmt($stmt);                                                          // 釋放 statement

if (!$row) {                                                                       // 查無此會員
    json_out(["success" => false, "code" => "NO_ACCOUNT", "id" => $memberID]);    // 回傳查無帳號
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

$id      = (string)($row["memberID"] ?? $memberID);                               // 正規化 ID
$email   = trim((string)($row["memberemail"] ?? ""));                             // 讀取 email
$purview = strtoupper(trim((string)($row["memberpurview"] ?? "")));               // 讀取 purview（大寫）

if ($email === "" || strtoupper($email) === "NULL") {                             // 未填 email
    json_out(["success" => false, "code" => "NO_EMAIL", "id" => $id, "purview" => $purview]); // 回傳無 email
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

if ($purview === "C") {                                                           // 停權（不可用）
    json_out(["success" => false, "code" => "BANNED", "id" => $id, "memberemail" => $email, "purview" => $purview]); // 回傳停權
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

if ($purview === "B" && !$activate) {                                             // 停用且未要求啟用
    json_out(["success" => false, "code" => "NEED_ACTIVATE", "id" => $id, "memberemail" => $email, "purview" => $purview]); // 回傳需啟用
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

if ($purview === "B" && $activate) {                                              // 停用且要求啟用
    $sqlUpdate = "                                                                // 更新：B → A
        UPDATE dbo.[會員資料]
        SET memberpurview = 'A'
        WHERE RTRIM(memberID) = ? AND RTRIM(memberpurview) = 'B'
    ";

    $stmt2 = sqlsrv_query($conn, $sqlUpdate, [$id]);                              // 執行更新
    if ($stmt2 === false) {                                                       // 更新失敗
        json_out(["success" => false, "code" => "ACTIVATE_FAIL", "id" => $id, "detail" => sqlsrv_errors()]); // 回傳更新失敗
        sqlsrv_close($conn);                                                      // 關閉連線
        exit;                                                                     // 結束
    }
    sqlsrv_free_stmt($stmt2);                                                     // 釋放 statement

    json_out(["success" => true, "code" => "ACTIVATED", "id" => $id, "memberemail" => $email, "purview" => "A"]); // 回傳啟用成功
    sqlsrv_close($conn);                                                          // 關閉連線
    exit;                                                                         // 結束
}

json_out([                                                                        // 正常狀態：允許進入寄信流程
    "success" => true,
    "code" => "MAIL_SENT",
    "id" => $id,
    "memberemail" => $email,
    "purview" => ($purview === "" ? "A" : $purview)
]);

sqlsrv_close($conn);                                                              // 關閉連線
?>