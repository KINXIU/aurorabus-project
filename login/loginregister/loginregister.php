<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginregister.php
模組定位：會員註冊端點（SQL Server SP → INSERT → JSON）
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

/* ==========================================================================
[B 共用功能]
========================================================================== */

/* [B1 建立資料庫連線] */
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
    "message" => "db_connect_failed"
  ], JSON_UNESCAPED_UNICODE);
  exit;
}

/* [B2 統一輸出] */
function out($conn, $arr) {
  if ($conn) sqlsrv_close($conn);
  echo json_encode($arr, JSON_UNESCAPED_UNICODE);
  exit;
}

/* ==========================================================================
[C 讀取輸入資料]
========================================================================== */

/* [C1 解析 JSON] */
$raw = file_get_contents("php://input");
$input = json_decode($raw, true);
if (!is_array($input)) $input = [];

/* [C2 讀取欄位] */
$action = trim((string)($input["action"] ?? "register"));
$memberID       = trim((string)($input["memberID"] ?? ""));
$membername     = trim((string)($input["membername"] ?? ""));
$memberpassword = (string)($input["memberpassword"] ?? "");
$memberemail    = trim((string)($input["memberemail"] ?? ""));
$memberbirthday = trim((string)($input["memberbirthday"] ?? ""));
$membersex      = trim((string)($input["membersex"] ?? ""));
$memberagree    = trim((string)($input["memberagree"] ?? ""));

if ($action !== "register") {
  out($conn, [
    "success" => false,
    "code" => "BAD_ACTION",
    "message" => "bad_action"
  ]);
}

/* ==========================================================================
[D 前置驗證]
========================================================================== */

/* [D1 必填欄位檢查] */
if ($memberID === "" || $membername === "" || $memberpassword === "" || $membersex === "" || $memberagree === "") {
  out($conn, [
    "success" => false,
    "code" => "MISSING_REQUIRED",
    "message" => "missing_required"
  ]);
}

/* [D2 帳號格式檢查] */
if (!preg_match('/^[\x21-\x7E]{6,12}$/', $memberID)) {
  out($conn, [
    "success" => false,
    "code" => "INVALID_MEMBER_ID",
    "message" => "invalid_member_id"
  ]);
}

/* [D3 密碼格式檢查] */
if (!preg_match('/^[\x21-\x7E]{8,20}$/', $memberpassword)) {
  out($conn, [
    "success" => false,
    "code" => "INVALID_PASSWORD",
    "message" => "invalid_password"
  ]);
}

/* [D4 名稱格式檢查] */
if (!preg_match('/^[\p{Han}A-Za-z0-9 ]+$/u', $membername)) {
  out($conn, [
    "success" => false,
    "code" => "INVALID_MEMBER_NAME",
    "message" => "invalid_member_name"
  ]);
}

/* [D5 條款欄位檢查] */
if ($memberagree !== "No") {
  out($conn, [
    "success" => false,
    "code" => "INVALID_MEMBER_AGREE",
    "message" => "invalid_member_agree"
  ]);
}

/* [D6 信箱格式與網域檢查] */
if ($memberemail !== "") {
  if (!filter_var($memberemail, FILTER_VALIDATE_EMAIL)) {
    out($conn, [
      "success" => false,
      "code" => "INVALID_EMAIL",
      "message" => "invalid_email"
    ]);
  }

  $domain = strtolower(substr(strrchr($memberemail, "@"), 1));
  $ok = ($domain === "gmail.com" || $domain === "yahoo.com" || $domain === "yahoo.com.tw");

  if (!$ok) {
    out($conn, [
      "success" => false,
      "code" => "EMAIL_DOMAIN_NOT_ALLOWED",
      "message" => "email_domain_not_allowed"
    ]);
  }
}

/* ==========================================================================
[E 資料轉換]
========================================================================== */

/* [E1 生日格式轉換] */
$birthdayISO = null;
$birthdayNormalized = null;

if ($memberbirthday !== "") {
  if (!preg_match('/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/', $memberbirthday, $m)) {
    out($conn, [
      "success" => false,
      "code" => "INVALID_BIRTHDAY",
      "message" => "invalid_birthday"
    ]);
  }

  $y = intval($m[1]);
  $mo = intval($m[2]);
  $d = intval($m[3]);

  if (!checkdate($mo, $d, $y)) {
    out($conn, [
      "success" => false,
      "code" => "INVALID_BIRTHDAY",
      "message" => "invalid_birthday"
    ]);
  }

  $birthdayNormalized = sprintf("%04d/%02d/%02d", $y, $mo, $d);
  $birthdayISO = sprintf("%04d-%02d-%02d", $y, $mo, $d);
}

/* [E2 密碼雜湊] */
$memberpassword = password_hash($memberpassword, PASSWORD_BCRYPT);

/* ==========================================================================
[F 呼叫預存程序]
========================================================================== */

/* [F1 執行 usp_loginregister] */
$sql = "{CALL dbo.usp_loginregister(?, ?, ?, ?, ?, ?, ?)}";
$params = [
  $memberID,
  $membername,
  $memberpassword,
  ($memberemail === "" ? null : $memberemail),
  ($birthdayISO === null ? null : $birthdayISO),
  $membersex,
  $memberagree
];

$stmt = sqlsrv_query($conn, $sql, $params);
if ($stmt === false) {
  out($conn, [
    "success" => false,
    "code" => "SERVER_ERROR",
    "message" => "query_failed"
  ]);
}

$row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
sqlsrv_free_stmt($stmt);

if (!$row) {
  out($conn, [
    "success" => false,
    "code" => "SERVER_ERROR",
    "message" => "empty_result"
  ]);
}

/* ==========================================================================
[G 統一輸出]
========================================================================== */

/* [G1 失敗結果回傳] */
$success = isset($row["success"]) ? (bool)$row["success"] : false;
$code    = (string)($row["code"] ?? "SERVER_ERROR");
$message = (string)($row["message"] ?? "server_error");

if (!$success) {
  out($conn, [
    "success" => false,
    "code" => $code,
    "message" => $message
  ]);
}

/* [G2 成功結果回傳] */
out($conn, [
  "success" => true,
  "code" => $code,
  "message" => $message,
  "data" => [
    "memberID" => (string)($row["memberID"] ?? $memberID),
    "membername" => (string)($row["membername"] ?? $membername),
    "memberemail" => (string)($row["memberemail"] ?? $memberemail),
    "memberbirthday" => ($birthdayNormalized ?? ""),
    "membersex" => (string)($row["membersex"] ?? $membersex),
    "memberagree" => (string)($row["memberagree"] ?? $memberagree),
    "memberagreetime" => (string)($row["memberagreetime"] ?? "")
  ]
]);
?>