<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：login.php
模組定位：登入驗證端點（會員 / 員工登入 + 會員停用可啟用）
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_start();
}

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
        "message" => "❌ 資料庫連線失敗",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* [B2 安全取字串] */
function _pick($arr, $key) {
    return isset($arr[$key]) ? trim((string)$arr[$key]) : "";
}

/* [B3 安全取原始字串] */
function _pick_raw($arr, $key) {
    return isset($arr[$key]) ? (string)$arr[$key] : "";
}

/* [B4 呼叫 usp_login 取得單筆資料] */
function fetch_login_row($conn, string $action, string $loginID) {
    $sql = "{CALL dbo.usp_login(?, ?)}";
    $stmt = sqlsrv_query($conn, $sql, [$action, $loginID]);

    if ($stmt === false) {
        return [null, sqlsrv_errors()];
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    return [$row, null];
}

/* ========================================================================== 
[C 讀取輸入資料]
========================================================================== */

/* [C1 解析 JSON] */
$raw = file_get_contents("php://input");
$input = json_decode($raw, true);
if (!is_array($input)) $input = [];

/* [C2 讀取欄位] */
$action     = _pick($input, "action");
$type       = _pick($input, "type");
$memberID   = _pick($input, "memberID");
$employeeID = _pick($input, "employeeID");
$account    = _pick($input, "account");
$password   = _pick_raw($input, "password");

/* [C3 相容 POST] */
if ($action === "" && isset($_POST["action"])) $action = trim((string)$_POST["action"]);
if ($type === "" && isset($_POST["type"])) $type = trim((string)$_POST["type"]);
if ($memberID === "" && isset($_POST["memberID"])) $memberID = trim((string)$_POST["memberID"]);
if ($employeeID === "" && isset($_POST["employeeID"])) $employeeID = trim((string)$_POST["employeeID"]);
if ($account === "" && isset($_POST["account"])) $account = trim((string)$_POST["account"]);
if ($password === "" && isset($_POST["password"])) $password = (string)$_POST["password"];

/* [C4 相容 GET] */
if ($action === "" && isset($_GET["action"])) $action = trim((string)$_GET["action"]);
if ($type === "" && isset($_GET["type"])) $type = trim((string)$_GET["type"]);
if ($memberID === "" && isset($_GET["memberID"])) $memberID = trim((string)$_GET["memberID"]);
if ($employeeID === "" && isset($_GET["employeeID"])) $employeeID = trim((string)$_GET["employeeID"]);
if ($account === "" && isset($_GET["account"])) $account = trim((string)$_GET["account"]);
if ($password === "" && isset($_GET["password"])) $password = (string)$_GET["password"];

/* [C5 預設 action] */
if ($action === "") $action = "login";

if ($action === "logout") {
    $_SESSION = [];
    if (ini_get("session.use_cookies")) {
        $params = session_get_cookie_params();
        setcookie(session_name(), "", time() - 42000, $params["path"], $params["domain"], (bool)$params["secure"], (bool)$params["httponly"]);
    }
    session_destroy();
    sqlsrv_close($conn);

    echo json_encode([
        "success" => true,
        "message" => "已登出"
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* [C6 組合登入帳號] */
$loginID = "";
if ($type === "member") {
    $loginID = ($memberID !== "") ? $memberID : $account;
} elseif ($type === "employee") {
    $loginID = ($employeeID !== "") ? $employeeID : $account;
} else {
    $loginID = ($memberID !== "") ? $memberID : (($employeeID !== "") ? $employeeID : $account);
}

if ($loginID === "" || $password === "") {
    sqlsrv_close($conn);
    echo json_encode([
        "success" => false,
        "code" => "MISSING_FIELD",
        "message" => "請輸入帳號與密碼"
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* ========================================================================== 
[D 登入功能]
========================================================================== */

/* [D1 會員登入驗證] */
function try_login_member($conn, $memberID, $password) {
    [$row, $err] = fetch_login_row($conn, "login_member", $memberID);

    if ($err !== null) {
        return [
            "ok" => false,
            "error" => "❌ 會員查詢失敗",
            "detail" => $err
        ];
    }

    if (!$row) {
        return [
            "ok" => false,
            "code" => "BAD_CRED",
            "message" => "帳號或密碼錯誤"
        ];
    }

    $dbPw = (string)($row["pw"] ?? "");
    if (!password_verify((string)$password, $dbPw)) {
        return [
            "ok" => false,
            "code" => "BAD_CRED",
            "message" => "帳號或密碼錯誤"
        ];
    }

    $purview = strtoupper(trim((string)($row["purview"] ?? "")));

    if ($purview === "C") {
        return [
            "ok" => false,
            "code" => "MEMBER_BANNED",
            "message" => "此會員帳號已遭停權"
        ];
    }

    if ($purview === "B") {
        return [
            "ok" => false,
            "code" => "MEMBER_DISABLED",
            "message" => "此會員帳號目前停用"
        ];
    }

    return [
        "ok" => true,
        "data" => [
            "type" => "member",
            "ID" => (string)($row["user_ID"] ?? ""),
            "name" => (string)($row["user_name"] ?? ""),
            "purview" => $purview,
            "membergmail" => (string)($row["membergmail"] ?? ""),
            "birthday" => (string)($row["birthday"] ?? ""),
            "sex" => (string)($row["sex"] ?? ""),
            "memberagree" => (string)($row["memberagree"] ?? "No"),
            "memberagreetime" => (isset($row["memberagreetime"]) && $row["memberagreetime"] !== null)
                ? str_replace("-", "/", (string)$row["memberagreetime"])
                : ""
        ]
    ];
}

/* [D2 員工登入驗證] */
function try_login_employee($conn, $employeeID, $password) {
    [$row, $err] = fetch_login_row($conn, "login_employee", $employeeID);

    if ($err !== null) {
        return [
            "ok" => false,
            "error" => "❌ 員工查詢失敗",
            "detail" => $err
        ];
    }

    if (!$row) {
        return [
            "ok" => false,
            "code" => "BAD_CRED",
            "message" => "帳號或密碼錯誤"
        ];
    }

    $dbPw = (string)($row["pw"] ?? "");
    if (!password_verify((string)$password, $dbPw)) {
        return [
            "ok" => false,
            "code" => "BAD_CRED",
            "message" => "帳號或密碼錯誤"
        ];
    }

    $purview = strtoupper(trim((string)($row["purview"] ?? "")));
    if ($purview === "D") {
        return [
            "ok" => false,
            "code" => "EMPLOYEE_DISABLED",
            "message" => "此員工帳號已停權，請聯繫管理員"
        ];
    }

    return [
        "ok" => true,
        "data" => [
            "type" => "employee",
            "ID" => (string)($row["user_ID"] ?? ""),
            "name" => (string)($row["user_name"] ?? ""),
            "purview" => $purview
        ]
    ];
}

/* [D3 停用會員啟用] */
function enable_member_B_to_A($conn, $memberID, $password) {
    [$row, $err] = fetch_login_row($conn, "login_member", $memberID);

    if ($err !== null) {
        return [
            "ok" => false,
            "error" => "❌ 會員查詢失敗",
            "detail" => $err
        ];
    }

    if (!$row) {
        return [
            "ok" => false,
            "code" => "BAD_CRED",
            "message" => "帳號或密碼錯誤"
        ];
    }

    $dbPw = (string)($row["pw"] ?? "");
    if (!password_verify((string)$password, $dbPw)) {
        return [
            "ok" => false,
            "code" => "BAD_CRED",
            "message" => "帳號或密碼錯誤"
        ];
    }

    $purview = strtoupper(trim((string)($row["purview"] ?? "")));

    if ($purview === "C") {
        return [
            "ok" => false,
            "code" => "MEMBER_BANNED",
            "message" => "此會員帳號已遭停權，無法啟用"
        ];
    }

    if ($purview === "B") {
        [$updateRow, $updateErr] = fetch_login_row($conn, "enable_member", $memberID);

        if ($updateErr !== null) {
            return [
                "ok" => false,
                "error" => "❌ 會員啟用失敗",
                "detail" => $updateErr
            ];
        }

        $affectedRows = (int)($updateRow["affectedRows"] ?? 0);
        if ($affectedRows <= 0) {
            return [
                "ok" => false,
                "code" => "ENABLE_FAIL",
                "message" => "啟用失敗"
            ];
        }
    }

    return try_login_member($conn, $memberID, $password);
}

/* ========================================================================== 
[E 流程分流]
========================================================================== */

/* [E1 啟用會員流程] */
if ($action === "enableMember") {
    $enableID = ($memberID !== "") ? $memberID : $loginID;
    $result = enable_member_B_to_A($conn, $enableID, $password);

    sqlsrv_close($conn);

    if (($result["ok"] ?? false) === true) {
        echo json_encode([
            "success" => true,
            "message" => "已啟用",
            "data" => $result["data"]
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }

    if (isset($result["error"])) {
        echo json_encode([
            "success" => false,
            "code" => "SERVER_ERROR",
            "message" => $result["error"],
            "detail" => $result["detail"] ?? []
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }

    echo json_encode([
        "success" => false,
        "code" => $result["code"] ?? "ENABLE_FAIL",
        "message" => $result["message"] ?? "啟用失敗"
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* [E2 一般登入流程] */
$result = null;

if ($type === "member") {
    $result = try_login_member($conn, $loginID, $password);
} elseif ($type === "employee") {
    $result = try_login_employee($conn, $loginID, $password);
} else {
    $result = try_login_member($conn, $loginID, $password);

    if (!($result["ok"] ?? false)) {
        $code = $result["code"] ?? "";
        if ($code !== "MEMBER_DISABLED" && $code !== "MEMBER_BANNED") {
            $result = try_login_employee($conn, $loginID, $password);
        }
    }
}

sqlsrv_close($conn);

/* ========================================================================== 
[F 統一輸出]
========================================================================== */

/* [F1 成功結果] */
if (is_array($result) && ($result["ok"] ?? false) === true) {
    $loginData = is_array($result["data"] ?? null) ? $result["data"] : [];
    $loginType = (string)($loginData["type"] ?? "");

    $_SESSION["aurora_auth_type"] = $loginType;
    $_SESSION["aurora_user_id"] = (string)($loginData["ID"] ?? "");
    $_SESSION["aurora_user_name"] = (string)($loginData["name"] ?? "");
    $_SESSION["aurora_user_purview"] = (string)($loginData["purview"] ?? "");

    if ($loginType === "employee") {
        $_SESSION["aurora_employee_id"] = (string)($loginData["ID"] ?? "");
    } else {
        unset($_SESSION["aurora_employee_id"]);
    }

    echo json_encode([
        "success" => true,
        "message" => "登入成功",
        "data" => $loginData
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* [F2 系統錯誤結果] */
if (is_array($result) && isset($result["error"])) {
    echo json_encode([
        "success" => false,
        "code" => "SERVER_ERROR",
        "message" => $result["error"],
        "detail" => $result["detail"] ?? []
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

/* [F3 一般失敗結果] */
echo json_encode([
    "success" => false,
    "code" => $result["code"] ?? "BAD_CRED",
    "message" => $result["message"] ?? "帳號或密碼錯誤"
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>
