<?php
header("Content-Type: application/json; charset=utf-8");

function out($ok, $message, $extra = []) {
  echo json_encode(array_merge(["ok" => $ok, "message" => $message], $extra), JSON_UNESCAPED_UNICODE);
  exit;
}

$serverName = "localhost\\SQLEXPRESS01";
$conn = sqlsrv_connect($serverName, [
  "Database" => "專題",
  "CharacterSet" => "UTF-8",
  "TrustServerCertificate" => true
]);

if ($conn === false) out(false, "資料庫連線失敗");

$input = json_decode(file_get_contents("php://input"), true);
if (!is_array($input)) $input = [];

$action = $input["action"] ?? "";
$memberID = trim(strval($input["memberID"] ?? ""));

function fetchMember($conn, $memberID) {
  $sql = "SELECT memberID, membername, memberemail, memberbirthday, membersex, memberagree, memberagreetime
          FROM dbo.[會員資料]
          WHERE memberID = ?";
  $stmt = sqlsrv_query($conn, $sql, [$memberID]);
  if ($stmt === false) return null;

  $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
  if (!$row) return null;

  if ($row["memberbirthday"] instanceof DateTime) {
    $row["memberbirthday"] = $row["memberbirthday"]->format("Y-m-d");
  }

  if ($row["memberagreetime"] instanceof DateTime) {
    $row["memberagreetime"] = $row["memberagreetime"]->format("Y/m/d H:i");
  } else {
    $row["memberagreetime"] = "";
  }

  $row["memberagree"] = isset($row["memberagree"]) && $row["memberagree"] !== null
    ? strval($row["memberagree"])
    : "No";

  return $row;
}

function verifyPassword($conn, $memberID, $password) {
  $sql = "SELECT memberpassword FROM dbo.[會員資料] WHERE memberID = ?";
  $stmt = sqlsrv_query($conn, $sql, [$memberID]);
  if ($stmt === false) return false;

  $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
  if (!$row) return false;

  return password_verify(strval($password), strval($row["memberpassword"]));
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

if ($action === "get") {
  if ($memberID === "") out(false, "memberID 不可為空");
  $m = fetchMember($conn, $memberID);
  if (!$m) out(false, "查無此會員資料");
  out(true, "ok", ["member" => $m]);
}

if ($action === "agree_terms") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $sql = "UPDATE dbo.[會員資料]
          SET memberagree = ?, memberagreetime = GETDATE()
          WHERE memberID = ?";

  $stmt = sqlsrv_query($conn, $sql, ["Yes", $memberID]);
  if ($stmt === false) out(false, "會員條款同意失敗");

  $m = fetchMember($conn, $memberID);
  if (!$m) out(false, "會員條款同意後資料讀取失敗");

  out(true, "會員條款已同意", ["member" => $m]);
}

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

  $sql = "UPDATE dbo.[會員資料]
          SET membername = ?, memberbirthday = ?, membersex = ?
          WHERE memberID = ?";

  $params = [$membername, ($memberbirthday === "" ? null : $memberbirthday), $membersex, $memberID];
  $stmt = sqlsrv_query($conn, $sql, $params);
  if ($stmt === false) out(false, "會員資料更新失敗");

  out(true, "會員資料已更新");
}

if ($action === "update_email") {
  if ($memberID === "") out(false, "memberID 不可為空");
  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $memberID, $pwd)) out(false, "原密碼錯誤，信箱變更失敗");

  $email = $input["memberemail"] ?? null;
  if ($email !== null) $email = strval($email);

  $sql = "UPDATE dbo.[會員資料] SET memberemail = ? WHERE memberID = ?";
  $stmt = sqlsrv_query($conn, $sql, [$email, $memberID]);
  if ($stmt === false) out(false, "信箱變更失敗");

  out(true, "信箱已更新");
}

if ($action === "change_password") {
  if ($memberID === "") out(false, "memberID 不可為空");
  $oldPwd = strval($input["oldPassword"] ?? "");
  $newPwd = strval($input["newPassword"] ?? "");

  if (!verifyPassword($conn, $memberID, $oldPwd)) out(false, "原密碼錯誤，密碼變更失敗");

  $newPwd = password_hash($newPwd, PASSWORD_BCRYPT);
  $sql = "UPDATE dbo.[會員資料] SET memberpassword = ? WHERE memberID = ?";
  $stmt = sqlsrv_query($conn, $sql, [$newPwd, $memberID]);
  if ($stmt === false) out(false, "密碼變更失敗");

  out(true, "密碼已更新");
}

if ($action === "disable_account") {
  if ($memberID === "") out(false, "memberID 不可為空");

  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $memberID, $pwd)) {
    out(false, "原密碼錯誤，停用失敗");
  }

  $sql = "UPDATE dbo.[會員資料] SET memberpurview = ? WHERE memberID = ?";
  $stmt = sqlsrv_query($conn, $sql, ["B", $memberID]); // 停用統一寫成 B

  if ($stmt === false) {
    $errs = sqlsrv_errors();
    $msg = "停用帳號失敗";
    if (is_array($errs) && isset($errs[0]["message"])) {
      $msg .= "：" . $errs[0]["message"];
    }
    out(false, $msg);
  }

  sqlsrv_free_stmt($stmt);
  out(true, "帳戶已停用");
}

if ($action === "delete_account") {
  if ($memberID === "") out(false, "memberID 不可為空");
  $pwd = strval($input["password"] ?? "");
  if (!verifyPassword($conn, $memberID, $pwd)) out(false, "原密碼錯誤，刪除失敗");

  $stmt = sqlsrv_query($conn, "DELETE FROM dbo.[會員資料] WHERE memberID = ?", [$memberID]);
  if ($stmt === false) out(false, "刪除帳號失敗");

  out(true, "帳戶已刪除");
}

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
  $fullDir   = $avatarDir . "/full";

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