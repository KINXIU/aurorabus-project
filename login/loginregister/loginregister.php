<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginregister.php
模組定位：會員註冊端點（SQL Server → INSERT → JSON）
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
  "Database" => "專題",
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

function out($conn, $arr) {
  sqlsrv_close($conn);
  echo json_encode($arr, JSON_UNESCAPED_UNICODE);
  exit;
}

$raw = file_get_contents("php://input");
$input = json_decode($raw, true);
if (!is_array($input)) $input = [];

$action = trim((string)($input["action"] ?? "register"));
if ($action !== "register") {
  out($conn, ["success" => false, "code" => "BAD_ACTION", "message" => "bad_action"]);
}

$memberID       = trim((string)($input["memberID"] ?? ""));
$membername     = trim((string)($input["membername"] ?? ""));
$memberpassword = (string)($input["memberpassword"] ?? "");
$memberemail    = trim((string)($input["memberemail"] ?? ""));
$memberbirthday = trim((string)($input["memberbirthday"] ?? ""));
$membersex      = trim((string)($input["membersex"] ?? ""));
$memberagree    = trim((string)($input["memberagree"] ?? ""));

if ($memberID === "" || $membername === "" || $memberpassword === "" || $membersex === "" || $memberagree === "") {
  out($conn, ["success" => false, "code" => "MISSING_REQUIRED", "message" => "missing_required"]);
}

if (!preg_match('/^[\x21-\x7E]{6,12}$/', $memberID)) {
  out($conn, ["success" => false, "code" => "INVALID_MEMBER_ID", "message" => "invalid_member_id"]);
}

if (!preg_match('/^[\x21-\x7E]{8,20}$/', $memberpassword)) {
  out($conn, ["success" => false, "code" => "INVALID_PASSWORD", "message" => "invalid_password"]);
}

if (!preg_match('/^[\p{Han}A-Za-z0-9 ]+$/u', $membername)) {
  out($conn, ["success" => false, "code" => "INVALID_MEMBER_NAME", "message" => "invalid_member_name"]);
}

if ($memberagree !== "No") {
  out($conn, ["success" => false, "code" => "INVALID_MEMBER_AGREE", "message" => "invalid_member_agree"]);
}

if ($memberemail !== "") {
  if (!filter_var($memberemail, FILTER_VALIDATE_EMAIL)) {
    out($conn, ["success" => false, "code" => "INVALID_EMAIL", "message" => "invalid_email"]);
  }

  $domain = strtolower(substr(strrchr($memberemail, "@"), 1));
  $ok = ($domain === "gmail.com" || $domain === "yahoo.com" || $domain === "yahoo.com.tw");
  if (!$ok) {
    out($conn, ["success" => false, "code" => "EMAIL_DOMAIN_NOT_ALLOWED", "message" => "email_domain_not_allowed"]);
  }
}

$birthdayISO = null;
$birthdayNormalized = null;

if ($memberbirthday !== "") {
  if (!preg_match('/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/', $memberbirthday, $m)) {
    out($conn, ["success" => false, "code" => "INVALID_BIRTHDAY", "message" => "invalid_birthday"]);
  }

  $y = intval($m[1]);
  $mo = intval($m[2]);
  $d = intval($m[3]);

  if (!checkdate($mo, $d, $y)) {
    out($conn, ["success" => false, "code" => "INVALID_BIRTHDAY", "message" => "invalid_birthday"]);
  }

  $birthdayNormalized = sprintf("%04d/%02d/%02d", $y, $mo, $d);
  $birthdayISO = sprintf("%04d-%02d-%02d", $y, $mo, $d);
}

$stmt = sqlsrv_query($conn, "SELECT TOP 1 1 FROM dbo.[會員資料] WHERE memberid = ?", [$memberID]);
if ($stmt === false) out($conn, ["success" => false, "code" => "SERVER_ERROR", "message" => "query_failed"]);
$exists = (sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC) ? true : false);
sqlsrv_free_stmt($stmt);
if ($exists) out($conn, ["success" => false, "code" => "MEMBER_ID_EXISTS", "message" => "member_id_exists"]);

if ($memberemail !== "") {
  $stmt2 = sqlsrv_query($conn, "SELECT TOP 1 1 FROM dbo.[會員資料] WHERE memberemail = ?", [$memberemail]);
  if ($stmt2 === false) out($conn, ["success" => false, "code" => "SERVER_ERROR", "message" => "query_failed"]);
  $existsEmail = (sqlsrv_fetch_array($stmt2, SQLSRV_FETCH_ASSOC) ? true : false);
  sqlsrv_free_stmt($stmt2);
  if ($existsEmail) out($conn, ["success" => false, "code" => "EMAIL_EXISTS", "message" => "email_exists"]);
}

$sql = "
  INSERT INTO dbo.[會員資料]
  (memberid, membername, memberpassword, memberemail, memberbirthday, membersex, memberpurview, memberagree, memberagreetime)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
";

$memberpassword = password_hash($memberpassword, PASSWORD_BCRYPT);
$params = [
  $memberID,
  $membername,
  $memberpassword,
  ($memberemail === "" ? null : $memberemail),
  ($birthdayISO === null ? null : $birthdayISO),
  $membersex,
  "A",
  $memberagree,
  null
];

$stmt3 = sqlsrv_query($conn, $sql, $params);
if ($stmt3 === false) {
  out($conn, ["success" => false, "code" => "INSERT_FAIL", "message" => "insert_fail"]);
}
sqlsrv_free_stmt($stmt3);

out($conn, [
  "success" => true,
  "code" => "OK",
  "message" => "ok",
  "data" => [
    "memberID" => $memberID,
    "membername" => $membername,
    "memberemail" => $memberemail,
    "memberbirthday" => ($birthdayNormalized ?? ""),
    "membersex" => $membersex,
    "memberagree" => $memberagree,
    "memberagreetime" => ""
  ]
]);