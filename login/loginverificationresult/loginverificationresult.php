<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginverificationresult.php
模組定位：忘記密碼 token 驗證與密碼重設端點
服務對象：loginverificationresult.js
資料表：
- dbo.[會員重設密碼驗證token]
- dbo.[會員資料]
資料庫責任沉澱：
- dbo.[usp_loginverificationresult]
安全規則：
- URL token 不直接存 DB
- PHP 使用 hash('sha256', token) 後交給 USP 比對 tokenhash
- 密碼更新使用 password_hash() 亂碼存放
- 密碼重設狀態與 trigger 解鎖由 USP 統一處理
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

/* ========================================================================== 
[B 共用功能]
========================================================================== */

function json_out($payload) {
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

function pick_str($arr, $key) {
    return isset($arr[$key]) ? trim((string)$arr[$key]) : "";
}

function is_valid_password($pwd) {
    return is_string($pwd) && preg_match('/^[\x21-\x7E]{8,20}$/', $pwd);
}

function fail_message($code) {
    switch ((string)$code) {
        case "MISSING_TOKEN":
            return "驗證連結缺少 token，請重新申請密碼重設信。";
        case "TOKEN_NOT_FOUND":
            return "查無此驗證資料，請確認連結是否正確或重新申請密碼重設信。";
        case "TOKEN_NOT_PENDING":
            return "此驗證連結已使用、已取消或已失效，請重新申請密碼重設信。";
        case "TOKEN_EXPIRED":
            return "此驗證連結已超過有效時間，請重新申請密碼重設信。";
        case "MEMBER_NOT_FOUND":
            return "查無對應會員資料，請聯繫阿偌亞客運客服中心 (03)495-9758。";
        case "INVALID_PASSWORD":
            return "新密碼須輸入 8～20 個半形字元，可包含英文、數字或特殊符號，且不可輸入全形。";
        case "PASSWORD_NOT_MATCH":
            return "兩次輸入的新密碼不一致，請重新確認。";
        case "PASSWORD_UPDATE_FAIL":
            return "密碼更新失敗，請聯繫客服中心。";
        case "TOKEN_UPDATE_FAIL":
            return "驗證狀態更新失敗，請聯繫客服中心。";
        case "SERVER_ERROR":
            return "系統驗證時發生錯誤，請聯繫阿偌亞客運客服中心 (03)495-9758。";
        default:
            return "驗證失敗，請重新申請密碼重設信。";
    }
}

function get_request_input() {
    $raw = file_get_contents("php://input");
    $input = json_decode($raw, true);

    if (!is_array($input)) {
        $input = [];
    }

    foreach ($_POST as $k => $v) {
        if (!isset($input[$k])) {
            $input[$k] = $v;
        }
    }

    foreach ($_GET as $k => $v) {
        if (!isset($input[$k])) {
            $input[$k] = $v;
        }
    }

    return $input;
}

function normalize_db_row($row) {
    if (!is_array($row)) {
        return [];
    }

    foreach ($row as $key => $value) {
        if ($value instanceof DateTimeInterface) {
            $row[$key] = $value->format("Y-m-d H:i:s");
        }
    }

    if (isset($row["success"])) {
        $row["success"] = (bool)$row["success"];
    }

    if (isset($row["remainingSeconds"])) {
        $row["remainingSeconds"] = max(0, (int)$row["remainingSeconds"]);
    }

    return $row;
}

function call_loginverificationresult_usp($conn, $action, $tokenhash, $newPasswordHash = null) {
    $sql = "EXEC dbo.[usp_loginverificationresult] @action = ?, @tokenhash = ?, @newPasswordHash = ?";
    $params = [$action, $tokenhash, $newPasswordHash];

    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        return [
            "success" => false,
            "code" => "SERVER_ERROR",
            "message" => fail_message("SERVER_ERROR"),
            "detail" => sqlsrv_errors()
        ];
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    if (!$row) {
        return [
            "success" => false,
            "code" => "SERVER_ERROR",
            "message" => fail_message("SERVER_ERROR")
        ];
    }

    $row = normalize_db_row($row);

    if (empty($row["message"]) && !empty($row["code"])) {
        $row["message"] = fail_message($row["code"]);
    }

    return $row;
}

/* [B1 資料庫連線] */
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
        "message" => "資料庫連線失敗",
        "detail" => sqlsrv_errors()
    ]);
}

/* ========================================================================== 
[C 主流程]
========================================================================== */

$input = get_request_input();

$action = pick_str($input, "action");
$token = pick_str($input, "token");

if ($action === "") {
    $action = "verify";
}

$tokenhash = $token === "" ? "" : hash("sha256", $token);

/* [C1 驗證 token] */
if ($action === "verify") {
    $result = call_loginverificationresult_usp($conn, "verify", $tokenhash);
    sqlsrv_close($conn);
    json_out($result);
}

/* [C2 變更密碼] */
if ($action === "reset_password") {
    $newPassword = isset($input["newPassword"]) ? (string)$input["newPassword"] : "";
    $confirmPassword = isset($input["confirmPassword"]) ? (string)$input["confirmPassword"] : "";

    if (!is_valid_password($newPassword) || !is_valid_password($confirmPassword)) {
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => "INVALID_PASSWORD",
            "message" => fail_message("INVALID_PASSWORD")
        ]);
    }

    if ($newPassword !== $confirmPassword) {
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => "PASSWORD_NOT_MATCH",
            "message" => fail_message("PASSWORD_NOT_MATCH")
        ]);
    }

    $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
    $result = call_loginverificationresult_usp($conn, "reset_password", $tokenhash, $newHash);

    sqlsrv_close($conn);
    json_out($result);
}

sqlsrv_close($conn);

json_out([
    "success" => false,
    "code" => "BAD_ACTION",
    "message" => "未知操作"
]);
?>
