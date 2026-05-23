<?php
header("Content-Type: application/json; charset=utf-8");
require_once __DIR__ . "/../APTSauthguard.php";

/* ==========================================================================
[A 模組資訊]
檔案名稱：APTSemployee.php
模組定位：員工中心端點
資料表：dbo.[員工資料]
SQL來源：dbo.usp_APTSemployee
欄位對應：
- APTSemployeeID       → employeeID
- APTSemployeename     → employeename
- APTSemployeegmail    → employeeemail
- APTSemployeebirthday → employeebirthday
- APTSemployeesex      → employeesex
- APTSemployeepassword → employeepassword
- APTSemployeepurview  → employeepurview
注意：
- password_verify / password_hash 由 PHP 處理
- 資料庫 CRUD 改由 dbo.usp_APTSemployee 處理
- 大頭貼為檔案系統處理，不抽 USP
========================================================================== */

/* ========================================================================== 
[B 共用功能]
========================================================================== */

function out($ok, $message, $extra = []) {
  echo json_encode(array_merge(["ok" => $ok, "message" => $message], $extra), JSON_UNESCAPED_UNICODE);
  exit;
}

$serverName = "localhost\\SQLEXPRESS01";
$conn = sqlsrv_connect($serverName, [
  "Database" => "AuroraBus",
  "CharacterSet" => "UTF-8",
  "TrustServerCertificate" => true
]);

if ($conn === false) out(false, "資料庫連線失敗");

$input = json_decode(file_get_contents("php://input"), true);
if (!is_array($input)) $input = [];

$action = trim(strval($input["action"] ?? ""));
$employeeID = trim(strval($input["employeeID"] ?? $input["APTSemployeeID"] ?? ""));

function normalizeDateValue($v) {
  if ($v instanceof DateTimeInterface) return $v->format("Y-m-d");
  if ($v === null) return "";
  return substr(trim(strval($v)), 0, 10);
}

function normalizeBool($v) {
  return ($v === true || $v === 1 || $v === "1");
}

function callAPTSemployeeUsp($conn, $params = []) {
  $sql = "
    EXEC dbo.usp_APTSemployee
      @action = ?,
      @employeeID = ?,
      @employeename = ?,
      @employeeemail = ?,
      @employeebirthday = ?,
      @employeesex = ?,
      @employeepassword = ?,
      @employeepurview = ?
  ";

  $stmt = sqlsrv_query($conn, $sql, [
    $params["action"] ?? null,
    $params["employeeID"] ?? null,
    $params["employeename"] ?? null,
    $params["employeeemail"] ?? null,
    $params["employeebirthday"] ?? null,
    $params["employeesex"] ?? null,
    $params["employeepassword"] ?? null,
    $params["employeepurview"] ?? null,
  ]);

  if ($stmt === false) {
    return ["ok" => false, "message" => "資料庫程序執行失敗"];
  }

  $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
  sqlsrv_free_stmt($stmt);

  if (!$row) {
    return ["ok" => false, "message" => "資料庫程序未回傳資料"];
  }

  $row["ok"] = normalizeBool($row["ok"] ?? false);
  $row["message"] = strval($row["message"] ?? "");

  return $row;
}

function fetchEmployee($conn, $employeeID) {
  $row = callAPTSemployeeUsp($conn, [
    "action" => "get",
    "employeeID" => $employeeID
  ]);

  if (!($row["ok"] ?? false)) return [null, $row["message"] ?? "員工資料查詢失敗"];

  return [[
    "APTSemployeeID" => (string)($row["employeeID"] ?? ""),
    "APTSemployeename" => (string)($row["employeename"] ?? ""),
    "APTSemployeegmail" => (string)($row["employeeemail"] ?? ""),
    "APTSemployeebirthday" => normalizeDateValue($row["employeebirthday"] ?? ""),
    "APTSemployeesex" => (string)($row["employeesex"] ?? ""),
    "APTSemployeepurview" => (string)($row["employeepurview"] ?? "")
  ], null];
}

function getEmployeePasswordHash($conn, $employeeID) {
  $row = callAPTSemployeeUsp($conn, [
    "action" => "get_password_hash",
    "employeeID" => $employeeID
  ]);

  if (!($row["ok"] ?? false)) return null;
  return strval($row["employeepassword"] ?? "");
}

function verifyPassword($conn, $employeeID, $password) {
  $hash = getEmployeePasswordHash($conn, $employeeID);
  if ($hash === null || $hash === "") return false;
  return password_verify(strval($password), $hash);
}

function unitLenHalfWidthRule($s) {
  $str = strval($s);
  $len = 0;
  $chars = preg_split('//u', $str, -1, PREG_SPLIT_NO_EMPTY);
  foreach ($chars as $ch) {
    $len += (strlen($ch) === 1) ? 1 : 2;
  }
  return $len;
}

function isValidBirthday($s) {
  if ($s === null || $s === "") return true;
  if (!preg_match('/^(\d{4})-(\d{1,2})-(\d{1,2})$/', $s, $m)) return false;

  $y = intval($m[1]);
  $mo = intval($m[2]);
  $d = intval($m[3]);

  return checkdate($mo, $d, $y);
}

function ensureEmployeeID($employeeID) {
  if ($employeeID === "") out(false, "employeeID 不可為空");
  if (!preg_match('/^S\d{6}$/', $employeeID)) {
    out(false, "employeeID 格式錯誤，須為 S 加 6 位數字");
  }
}

$guardedActions = [
  "get",
  "update_profile",
  "update_gmail",
  "change_password",
  "disable_account",
  "delete_account",
  "upload_avatar"
];

if (in_array($action, $guardedActions, true)) {
  ensureEmployeeID($employeeID);
  $guard = apts_require_backend_guard(["A", "B"]);
  if (($guard["employeeID"] ?? "") !== $employeeID) {
    out(false, "只能操作目前登入員工的資料");
  }
}

/* ========================================================================== 
[C 員工資料功能]
========================================================================== */

if ($action === "get") {
  ensureEmployeeID($employeeID);

  [$APTSemployee, $err] = fetchEmployee($conn, $employeeID);
  if ($err !== null) out(false, $err);
  if (!$APTSemployee) out(false, "查無此員工資料");

  out(true, "ok", ["APTSemployee" => $APTSemployee]);
}

if ($action === "update_profile") {
  ensureEmployeeID($employeeID);

  $APTSemployeename = isset($input["APTSemployeename"])
    ? trim(strval($input["APTSemployeename"]))
    : trim(strval($input["employeename"] ?? ""));

  $APTSemployeebirthday = isset($input["APTSemployeebirthday"])
    ? trim(strval($input["APTSemployeebirthday"]))
    : trim(strval($input["employeebirthday"] ?? ""));

  $APTSemployeesex = isset($input["APTSemployeesex"])
    ? strval($input["APTSemployeesex"])
    : strval($input["employeesex"] ?? "男");

  $APTSemployeesex = ($APTSemployeesex === "女") ? "女" : "男";

  if (!preg_match('/^[\x{4e00}-\x{9fff}A-Za-z0-9 ]+$/u', $APTSemployeename)) {
    out(false, "員工名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
  }

  $nameLen = unitLenHalfWidthRule($APTSemployeename);
  if ($nameLen < 4 || $nameLen > 20) {
    out(false, "員工名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
  }

  if (!isValidBirthday($APTSemployeebirthday)) {
    out(false, "目前輸入的出生年月日格式錯誤，須為YYYY-MM-DD");
  }

  $birthdayParam = ($APTSemployeebirthday === "") ? null : $APTSemployeebirthday;

  $row = callAPTSemployeeUsp($conn, [
    "action" => "update_profile",
    "employeeID" => $employeeID,
    "employeename" => $APTSemployeename,
    "employeebirthday" => $birthdayParam,
    "employeesex" => $APTSemployeesex
  ]);

  if (!($row["ok"] ?? false)) out(false, $row["message"] ?? "員工資料更新失敗");
  out(true, $row["message"] ?? "員工資料已更新");
}

if ($action === "update_gmail") {
  ensureEmployeeID($employeeID);

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $employeeID, $pwd)) {
    out(false, "原密碼錯誤，Gmail 變更失敗");
  }

  $APTSemployeegmail = $input["APTSemployeegmail"] ?? $input["employeeemail"] ?? null;
  if ($APTSemployeegmail !== null) $APTSemployeegmail = trim(strval($APTSemployeegmail));

  $row = callAPTSemployeeUsp($conn, [
    "action" => "update_gmail",
    "employeeID" => $employeeID,
    "employeeemail" => $APTSemployeegmail
  ]);

  if (!($row["ok"] ?? false)) out(false, $row["message"] ?? "Gmail 變更失敗");
  out(true, $row["message"] ?? "Gmail 已更新");
}

if ($action === "change_password") {
  ensureEmployeeID($employeeID);

  $oldPwd = strval($input["oldPassword"] ?? "");
  $newPwd = strval($input["newPassword"] ?? "");

  if (!verifyPassword($conn, $employeeID, $oldPwd)) {
    out(false, "原密碼錯誤，密碼變更失敗");
  }

  $newHash = password_hash($newPwd, PASSWORD_BCRYPT);

  $row = callAPTSemployeeUsp($conn, [
    "action" => "change_password",
    "employeeID" => $employeeID,
    "employeepassword" => $newHash
  ]);

  if (!($row["ok"] ?? false)) out(false, $row["message"] ?? "密碼變更失敗");
  out(true, $row["message"] ?? "密碼已更新");
}

if ($action === "disable_account") {
  ensureEmployeeID($employeeID);

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $employeeID, $pwd)) {
    out(false, "原密碼錯誤，停用失敗");
  }

  $row = callAPTSemployeeUsp($conn, [
    "action" => "disable_account",
    "employeeID" => $employeeID
  ]);

  if (!($row["ok"] ?? false)) out(false, $row["message"] ?? "停用帳號失敗");
  out(true, $row["message"] ?? "帳戶已停用");
}

if ($action === "delete_account") {
  ensureEmployeeID($employeeID);

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $employeeID, $pwd)) {
    out(false, "原密碼錯誤，刪除失敗");
  }

  $row = callAPTSemployeeUsp($conn, [
    "action" => "delete_account",
    "employeeID" => $employeeID
  ]);

  if (!($row["ok"] ?? false)) out(false, $row["message"] ?? "刪除帳號失敗");
  out(true, $row["message"] ?? "帳戶已刪除");
}

/* ========================================================================== 
[D 大頭貼功能]
========================================================================== */

if ($action === "upload_avatar") {
  ensureEmployeeID($employeeID);

  $cropped = $input["croppedBase64"] ?? null;
  $full = $input["fullBase64"] ?? null;

  if (!$cropped) out(false, "缺少 croppedBase64");

  $decodeDataUrl = function($dataUrl) {
    if (!$dataUrl) return null;
    $s = strval($dataUrl);
    if (strpos($s, "base64,") === false) return null;
    $b64 = substr($s, strpos($s, "base64,") + 7);
    $bin = base64_decode($b64);
    return $bin === false ? null : $bin;
  };

  $binCropped = $decodeDataUrl($cropped);
  if (!$binCropped) out(false, "裁切圖片解析失敗");

  $baseDir = realpath(__DIR__ . "/../..");
  if ($baseDir === false) out(false, "伺服器路徑解析失敗");

  $avatarDir = $baseDir . "/輔助檔案/account/employee";
  $fullDir   = $avatarDir . "/employeefullphoto";

  if (!is_dir($avatarDir)) @mkdir($avatarDir, 0777, true);
  if (!is_dir($fullDir)) @mkdir($fullDir, 0777, true);

  $avatarPath = $avatarDir . "/" . $employeeID . ".png";
  $fullPath   = $fullDir . "/" . $employeeID . ".png";

  if (!file_exists($fullPath) && !$full) {
    out(false, "目前尚未上傳原圖，請先選擇照片");
  }

  if (file_put_contents($avatarPath, $binCropped) === false) {
    out(false, "大頭貼寫入失敗");
  }

  if ($full) {
    $binFull = $decodeDataUrl($full);
    if (!$binFull) out(false, "原圖解析失敗");
    if (file_put_contents($fullPath, $binFull) === false) {
      out(false, "原圖寫入失敗");
    }
  }

  $t = time();
  $avatarUrl = "../../輔助檔案/account/employee/" . $employeeID . ".png?t=" . $t;
  out(true, "大頭貼已更新", ["avatarUrl" => $avatarUrl]);
}

out(false, "未知操作");
?>
