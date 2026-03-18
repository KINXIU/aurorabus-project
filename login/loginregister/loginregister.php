<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginregister.php
模組定位：會員註冊端點（SQL Server → INSERT → JSON）
資料來源：SQL Server（dbo.[會員資料]）
輸入來源：
- POST JSON：{ action:"register", memberID, membername, memberpassword, memberemail?, memberbirthday?, membersex }
輸出結果（JSON）：
- success：true/false
- code：錯誤代碼（DB_CONN_FAIL / MISSING_REQUIRED / INVALID_* / *_EXISTS / INSERT_FAIL / OK）
- message：簡短描述
- data：回傳註冊資料（前端顯示用）
========================================================================== */

/* [概略流程]
1. 設定回傳格式與時區
2. 連線 SQL Server（失敗回 DB_CONN_FAIL）
3. 讀取 POST JSON 與基本欄位
4. 後端規則檢查（必填 / 帳號 / 密碼 / 名稱 / email / 生日）
5. 唯一性檢查（memberID / email）
6. INSERT 新會員資料（預設 memberpurview='A'）
7. 回傳 success 與 data
*/

header("Content-Type: application/json; charset=utf-8"); // 回傳 JSON
date_default_timezone_set("Asia/Taipei"); // 設定時區

$serverName = "localhost\\SQLEXPRESS01"; // SQL Server 主機
$connectionInfo = [ "Database" => "專題", "CharacterSet" => "UTF-8", "TrustServerCertificate" => true ]; // 連線資訊

$conn = sqlsrv_connect($serverName, $connectionInfo); // 建立連線
if ($conn === false) { echo json_encode([ "success" => false, "code" => "DB_CONN_FAIL", "message" => "db_connect_failed" ], JSON_UNESCAPED_UNICODE); exit; } // 連線失敗

function out($conn, $arr){ sqlsrv_close($conn); echo json_encode($arr, JSON_UNESCAPED_UNICODE); exit; } // 統一輸出並關閉連線

$raw = file_get_contents("php://input"); // 讀 raw body
$input = json_decode($raw, true); // 解析 JSON
if (!is_array($input)) $input = []; // 非 JSON 則給空陣列

$action = trim((string)($input["action"] ?? "register")); // 讀 action
if ($action !== "register") { out($conn, ["success"=>false, "code"=>"BAD_ACTION", "message"=>"bad_action"]); } // action 不符

$memberID = trim((string)($input["memberID"] ?? "")); // 帳號
$membername = trim((string)($input["membername"] ?? "")); // 名稱
$memberpassword = (string)($input["memberpassword"] ?? ""); // 密碼
$memberemail = trim((string)($input["memberemail"] ?? "")); // 郵件（可空）
$memberbirthday = trim((string)($input["memberbirthday"] ?? "")); // 生日（可空）
$membersex = trim((string)($input["membersex"] ?? "")); // 性別

if ($memberID === "" || $membername === "" || $memberpassword === "" || $membersex === "") { out($conn, ["success"=>false, "code"=>"MISSING_REQUIRED", "message"=>"missing_required"]); } // 必填檢查

if (!preg_match('/^[\x21-\x7E]{6,12}$/', $memberID)) { out($conn, ["success"=>false, "code"=>"INVALID_MEMBER_ID", "message"=>"invalid_member_id"]); } // 帳號規則
if (!preg_match('/^[\x21-\x7E]{8,20}$/', $memberpassword)) { out($conn, ["success"=>false, "code"=>"INVALID_PASSWORD", "message"=>"invalid_password"]); } // 密碼規則
if (!preg_match('/^[\p{Han}A-Za-z0-9 ]+$/u', $membername)) { out($conn, ["success"=>false, "code"=>"INVALID_MEMBER_NAME", "message"=>"invalid_member_name"]); } // 名稱字元

if ($memberemail !== "") { // email 有填才檢查
  if (!filter_var($memberemail, FILTER_VALIDATE_EMAIL)) { out($conn, ["success"=>false, "code"=>"INVALID_EMAIL", "message"=>"invalid_email"]); } // email 格式
  $domain = strtolower(substr(strrchr($memberemail, "@"), 1)); // 取網域
  $ok = ($domain === "gmail.com" || $domain === "yahoo.com" || $domain === "yahoo.com.tw"); // 網域允許
  if (!$ok) { out($conn, ["success"=>false, "code"=>"EMAIL_DOMAIN_NOT_ALLOWED", "message"=>"email_domain_not_allowed"]); } // 網域不符
}

$birthdayISO = null; // DB 用生日格式
$birthdayNormalized = null; // 回傳用生日格式

if ($memberbirthday !== "") { // 生日有填才檢查
  if (!preg_match('/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/', $memberbirthday, $m)) { out($conn, ["success"=>false, "code"=>"INVALID_BIRTHDAY", "message"=>"invalid_birthday"]); } // 格式檢查
  $y = intval($m[1]); $mo = intval($m[2]); $d = intval($m[3]); // 轉數字
  if (!checkdate($mo, $d, $y)) { out($conn, ["success"=>false, "code"=>"INVALID_BIRTHDAY", "message"=>"invalid_birthday"]); } // 日期合法
  $birthdayNormalized = sprintf("%04d/%02d/%02d", $y, $mo, $d); // 補零
  $birthdayISO = sprintf("%04d-%02d-%02d", $y, $mo, $d); // ISO
}

$stmt = sqlsrv_query($conn, "SELECT TOP 1 1 FROM dbo.[會員資料] WHERE memberid = ?", [$memberID]); // 檢查帳號唯一
if ($stmt === false) out($conn, ["success"=>false, "code"=>"SERVER_ERROR", "message"=>"query_failed"]); // 查詢失敗
$exists = (sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC) ? true : false); // 是否存在
sqlsrv_free_stmt($stmt); // 釋放 stmt
if ($exists) out($conn, ["success"=>false, "code"=>"MEMBER_ID_EXISTS", "message"=>"member_id_exists"]); // 帳號已存在

if ($memberemail !== "") { // email 有填才檢查唯一
  $stmt2 = sqlsrv_query($conn, "SELECT TOP 1 1 FROM dbo.[會員資料] WHERE memberemail = ?", [$memberemail]); // 檢查 email 唯一
  if ($stmt2 === false) out($conn, ["success"=>false, "code"=>"SERVER_ERROR", "message"=>"query_failed"]); // 查詢失敗
  $existsEmail = (sqlsrv_fetch_array($stmt2, SQLSRV_FETCH_ASSOC) ? true : false); // 是否存在
  sqlsrv_free_stmt($stmt2); // 釋放 stmt
  if ($existsEmail) out($conn, ["success"=>false, "code"=>"EMAIL_EXISTS", "message"=>"email_exists"]); // email 已存在
}

$sql = "
  INSERT INTO dbo.[會員資料]
  (memberid, membername, memberpassword, memberemail, memberbirthday, membersex, memberpurview)
  VALUES (?, ?, ?, ?, ?, ?, ?)
"; // INSERT 語句

$memberpassword = password_hash($memberpassword, PASSWORD_BCRYPT); // 密碼雜湊（BCRYPT）
$params = [ $memberID, $membername, $memberpassword, ($memberemail === "" ? null : $memberemail), ($birthdayISO === null ? null : $birthdayISO), $membersex, "A" ]; // 參數組

$stmt3 = sqlsrv_query($conn, $sql, $params); // 執行 INSERT
if ($stmt3 === false) { out($conn, ["success"=>false, "code"=>"INSERT_FAIL", "message"=>"insert_fail"]); } // INSERT 失敗
sqlsrv_free_stmt($stmt3); // 釋放 stmt

out($conn, [ // 回傳成功
  "success" => true,
  "code" => "OK",
  "message" => "ok",
  "data" => [
    "memberID" => $memberID,
    "membername" => $membername,
    "memberemail" => $memberemail,
    "memberbirthday" => ($birthdayNormalized ?? ""),
    "membersex" => $membersex
  ]
]);