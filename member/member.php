<?php
header("Content-Type: application/json; charset=utf-8");

/* ==========================================================================
[A 模組資訊]
檔案名稱：member.php
模組定位：會員資料端點（SQL Server SP / 檔案寫入）
========================================================================== */

/* ==========================================================================
[B 共用功能]
========================================================================== */

/* [B1 統一輸出] */
function out($ok, $message, $extra = []) {
  echo json_encode(array_merge(["ok" => $ok, "message" => $message], $extra), JSON_UNESCAPED_UNICODE);
  exit;
}

/* [B2 建立資料庫連線] */
$serverName = "localhost\\SQLEXPRESS01";
$conn = sqlsrv_connect($serverName, [
  "Database" => "AuroraBus",
  "CharacterSet" => "UTF-8",
  "TrustServerCertificate" => true
]);

if ($conn === false) out(false, "資料庫連線失敗");

/* [B3 解析 JSON] */
$input = json_decode(file_get_contents("php://input"), true);
if (!is_array($input)) $input = [];

/* [B4 讀取 action / memberID] */
$action = $input["action"] ?? "";
$memberID = trim(strval($input["memberID"] ?? ""));

/* [B5 呼叫 usp_member 並取回單筆] */
function callMemberSP($conn, array $params) {
  $sql = "{CALL dbo.usp_member(?, ?, ?, ?, ?, ?, ?)}";
  $stmt = sqlsrv_query($conn, $sql, $params);

  if ($stmt === false) {
    return [null, sqlsrv_errors()];
  }

  $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
  sqlsrv_free_stmt($stmt);

  return [$row, null];
}

/* [B6 直接查會員密碼雜湊（保留 PHP 驗證用）] */
function getMemberPasswordHash($conn, $memberID) {
  $sql = "SELECT memberpassword FROM dbo.[會員資料] WHERE memberID = ?";
  $stmt = sqlsrv_query($conn, $sql, [$memberID]);

  if ($stmt === false) return null;

  $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
  sqlsrv_free_stmt($stmt);

  if (!$row) return null;
  return strval($row["memberpassword"] ?? "");
}

/* [B7 密碼驗證] */
function verifyPassword($conn, $memberID, $password) {
  $hash = getMemberPasswordHash($conn, $memberID);
  if ($hash === null || $hash === "") return false;
  return password_verify(strval($password), $hash);
}

/* [B8 半形長度規則] */
function unitLenHalfWidthRule($s) {
  $str = strval($s);
  $len = 0;
  $chars = preg_split('//u', $str, -1, PREG_SPLIT_NO_EMPTY);
  foreach ($chars as $ch) {
    $len += (strlen($ch) === 1) ? 1 : 2;
  }
  return $len;
}

/* [B9 生日格式檢查] */
function isValidBirthday($s) {
  if ($s === null || $s === "") return true;
  if (!preg_match('/^(\d{4})-(\d{1,2})-(\d{1,2})$/', $s, $m)) return false;

  $y = intval($m[1]);
  $mo = intval($m[2]);
  $d = intval($m[3]);

  return checkdate($mo, $d, $y);
}

/* [B10 重新查會員資料] */
function fetchMemberBySP($conn, $memberID) {
  [$row, $err] = callMemberSP($conn, [
    "get",
    $memberID,
    null,
    null,
    null,
    null,
    null
  ]);

  if ($err !== null || !$row) return null;

  return [
    "memberID" => (string)($row["memberID"] ?? ""),
    "membername" => (string)($row["membername"] ?? ""),
    "membergmail" => (string)($row["membergmail"] ?? ""),
    "memberbirthday" => (string)($row["memberbirthday"] ?? ""),
    "membersex" => (string)($row["membersex"] ?? ""),
    "memberagree" => isset($row["memberagree"]) && $row["memberagree"] !== null
      ? (string)$row["memberagree"]
      : "No",
    "memberagreetime" => isset($row["memberagreetime"]) && $row["memberagreetime"] !== null
      ? (string)$row["memberagreetime"]
      : ""
  ];
}

/* ==========================================================================
[C 會員資料功能]
========================================================================== */

/* [C1 取得會員資料] */
if ($action === "get") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $member = fetchMemberBySP($conn, $memberID);
  if (!$member) out(false, "查無此會員資料");

  out(true, "ok", ["member" => $member]);
}

/* [C2 同意會員條款] */
if ($action === "agree_terms") {
  if ($memberID === "") out(false, "memberID 不可為空");

  [$row, $err] = callMemberSP($conn, [
    "agree_terms",
    $memberID,
    null,
    null,
    null,
    null,
    null
  ]);

  if ($err !== null) out(false, "會員條款同意失敗");

  $affectedRows = intval($row["affectedRows"] ?? 0);
  if ($affectedRows <= 0) out(false, "會員條款同意失敗");

  $member = fetchMemberBySP($conn, $memberID);
  if (!$member) out(false, "會員條款同意後資料讀取失敗");

  out(true, "會員條款已同意", ["member" => $member]);
}

/* [C3 更新基本資料] */
if ($action === "update_profile") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $membername = isset($input["membername"]) ? strval($input["membername"]) : "";
  $memberbirthday = isset($input["memberbirthday"]) ? $input["memberbirthday"] : null;
  $membersex = isset($input["membersex"]) ? strval($input["membersex"]) : "男";
  $membersex = ($membersex === "女") ? "女" : "男";

  if (!preg_match('/^[\x{4e00}-\x{9fff}A-Za-z0-9 ]+$/u', $membername)) {
    out(false, "會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
  }

  $nameLen = unitLenHalfWidthRule($membername);
  if ($nameLen < 4 || $nameLen > 20) {
    out(false, "會員名稱須輸入4~20半形字元，且不可輸入特殊符號或全形");
  }

  if (!isValidBirthday($memberbirthday)) {
    out(false, "目前輸入的出生年月日格式錯誤，須為YYYY-MM-DD");
  }

  [$row, $err] = callMemberSP($conn, [
    "update_profile",
    $memberID,
    $membername,
    ($memberbirthday === "" ? null : $memberbirthday),
    $membersex,
    null,
    null
  ]);

  if ($err !== null) out(false, "會員資料更新失敗");

  $affectedRows = intval($row["affectedRows"] ?? 0);
  if ($affectedRows <= 0) out(false, "會員資料更新失敗");

  out(true, "會員資料已更新");
}

/* [C4 更新Gmail] */
if ($action === "update_gmail") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $memberID, $pwd)) {
    out(false, "原密碼錯誤，Gmail 變更失敗");
  }

  $membergmail = $input["membergmail"] ?? null;
  if ($membergmail !== null) $membergmail = trim(strval($membergmail));

  [$row, $err] = callMemberSP($conn, [
    "update_gmail",
    $memberID,
    null,
    null,
    null,
    $membergmail,
    null
  ]);

  if ($err !== null) out(false, "Gmail 變更失敗");

  $affectedRows = intval($row["affectedRows"] ?? 0);
  if ($affectedRows <= 0) out(false, "Gmail 變更失敗");

  out(true, "Gmail 已更新");
}

/* [C5 變更密碼] */
if ($action === "change_password") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $oldPwd = strval($input["oldPassword"] ?? "");
  $newPwd = strval($input["newPassword"] ?? "");

  if (!verifyPassword($conn, $memberID, $oldPwd)) {
    out(false, "原密碼錯誤，密碼變更失敗");
  }

  $newHash = password_hash($newPwd, PASSWORD_BCRYPT);

  [$row, $err] = callMemberSP($conn, [
    "change_password",
    $memberID,
    null,
    null,
    null,
    null,
    $newHash
  ]);

  if ($err !== null) out(false, "密碼變更失敗");

  $affectedRows = intval($row["affectedRows"] ?? 0);
  if ($affectedRows <= 0) out(false, "密碼變更失敗");

  out(true, "密碼已更新");
}

/* [C6 停用帳號] */
if ($action === "disable_account") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $memberID, $pwd)) {
    out(false, "原密碼錯誤，停用失敗");
  }

  [$row, $err] = callMemberSP($conn, [
    "disable_account",
    $memberID,
    null,
    null,
    null,
    null,
    null
  ]);

  if ($err !== null) out(false, "停用帳號失敗");

  $affectedRows = intval($row["affectedRows"] ?? 0);
  if ($affectedRows <= 0) out(false, "停用帳號失敗");

  out(true, "帳戶已停用");
}

/* [C7 刪除帳號] */
if ($action === "delete_account") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $memberID, $pwd)) {
    out(false, "原密碼錯誤，刪除失敗");
  }

  [$row, $err] = callMemberSP($conn, [
    "delete_account",
    $memberID,
    null,
    null,
    null,
    null,
    null
  ]);

  if ($err !== null) out(false, "刪除帳號失敗");

  $affectedRows = intval($row["affectedRows"] ?? 0);
  if ($affectedRows <= 0) out(false, "刪除帳號失敗");

  out(true, "帳戶已刪除");
}

/* ==========================================================================
[D 大頭貼功能]
========================================================================== */

/* [D1 上傳大頭貼] */
if ($action === "upload_avatar") {
  if ($memberID === "") out(false, "memberID 不可為空");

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

  $baseDir = realpath(__DIR__ . "/..");
  if ($baseDir === false) out(false, "伺服器路徑解析失敗");

  $avatarDir = $baseDir . "/輔助檔案/account/member";
  $fullDir   = $avatarDir . "/memberfullphoto";

  if (!is_dir($avatarDir)) @mkdir($avatarDir, 0777, true);
  if (!is_dir($fullDir)) @mkdir($fullDir, 0777, true);

  $avatarPath = $avatarDir . "/" . $memberID . ".png";
  $fullPath   = $fullDir . "/" . $memberID . ".png";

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
  $avatarUrl = "../輔助檔案/account/member/" . $memberID . ".png?t=" . $t;
  out(true, "大頭貼已更新", ["avatarUrl" => $avatarUrl]);
}

out(false, "未知操作");
?>