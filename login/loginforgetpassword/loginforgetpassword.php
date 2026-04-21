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
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

/* ==========================================================================
[B 共用功能]
========================================================================== */

/* [B1 安全取字串] */
function pick_str($arr, $key) {
    return isset($arr[$key]) ? trim((string)$arr[$key]) : "";
}

/* [B2 activate 轉布林] */
function to_bool_activate($v) {
    if ($v === true || $v === 1) return true;
    $s = strtolower(trim((string)$v));
    return ($s === "1" || $s === "true");
}

/* [B3 統一輸出 JSON] */
function json_out($payload) {
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* [B4 建立資料庫連線] */
$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);
if ($conn === false) {
    json_out([
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "db_connect_failed",
        "detail" => sqlsrv_errors()
    ]);
}

/* ==========================================================================
[C 參數整理]
========================================================================== */

/* [C1 讀取 JSON Body] */
$raw = file_get_contents("php://input");
$input = json_decode($raw, true);
if (!is_array($input)) $input = [];

/* [C2 讀取 memberID 與 activate] */
$memberID = "";
$activate = false;

$memberID = pick_str($input, "memberID");
if ($memberID === "") $memberID = pick_str($input, "memberid");
if ($memberID === "") $memberID = pick_str($input, "account");
if (isset($input["activate"])) $activate = to_bool_activate($input["activate"]);

if ($memberID === "") $memberID = pick_str($_POST, "memberID");
if ($memberID === "") $memberID = pick_str($_POST, "memberid");
if ($memberID === "") $memberID = pick_str($_POST, "account");
if (!$activate && isset($_POST["activate"])) $activate = to_bool_activate($_POST["activate"]);

if ($memberID === "") $memberID = pick_str($_GET, "memberID");
if ($memberID === "") $memberID = pick_str($_GET, "memberid");
if ($memberID === "") $memberID = pick_str($_GET, "account");
if (!$activate && isset($_GET["activate"])) $activate = to_bool_activate($_GET["activate"]);

if ($memberID === "") {
    sqlsrv_close($conn);
    json_out([
        "success" => false,
        "code" => "MISSING_MEMBERID"
    ]);
}

/* ==========================================================================
[D 呼叫預存程序]
========================================================================== */

/* [D1 執行 usp_loginforgetpassword] */
$sql = "{CALL dbo.usp_loginforgetpassword(?, ?)}";
$params = [$memberID, $activate ? 1 : 0];

$stmt = sqlsrv_query($conn, $sql, $params);
if ($stmt === false) {
    sqlsrv_close($conn);
    json_out([
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "query_failed",
        "detail" => sqlsrv_errors()
    ]);
}

$row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

if (!$row) {
    json_out([
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "empty_result"
    ]);
}

/* ==========================================================================
[E 統一回傳]
========================================================================== */

/* [E1 組合回傳格式] */
$result = [
    "success" => isset($row["success"]) ? (bool)$row["success"] : false,
    "code" => (string)($row["code"] ?? "QUERY_FAIL")
];

if (isset($row["id"])) {
    $result["id"] = (string)$row["id"];
}

if (isset($row["memberemail"]) && $row["memberemail"] !== null) {
    $result["memberemail"] = (string)$row["memberemail"];
}

if (isset($row["purview"]) && $row["purview"] !== null) {
    $result["purview"] = (string)$row["purview"];
}

json_out($result);
?>