<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：login.php
模組定位：登入驗證端點（會員/員工登入 + 會員停用可啟用）
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = array(
    "Database" => "專題",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
);

$conn = sqlsrv_connect($serverName, $connectionInfo);
if ($conn === false) {
    echo json_encode(array(
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "❌ 資料庫連線失敗",
        "detail" => sqlsrv_errors()
    ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

function _pick($arr, $key) { return isset($arr[$key]) ? trim((string)$arr[$key]) : ""; }
function _pick_raw($arr, $key) { return isset($arr[$key]) ? (string)$arr[$key] : ""; }

$raw = file_get_contents("php://input");
$input = json_decode($raw, true);
if (!is_array($input)) $input = array();

$action     = _pick($input, "action");
$type       = _pick($input, "type");
$memberID   = _pick($input, "memberID");
$employeeID = _pick($input, "employeeID");
$account    = _pick($input, "account");
$password   = _pick_raw($input, "password");

if ($action === "" && isset($_POST["action"])) $action = trim((string)$_POST["action"]);
if ($type === "" && isset($_POST["type"])) $type = trim((string)$_POST["type"]);
if ($memberID === "" && isset($_POST["memberID"])) $memberID = trim((string)$_POST["memberID"]);
if ($employeeID === "" && isset($_POST["employeeID"])) $employeeID = trim((string)$_POST["employeeID"]);
if ($account === "" && isset($_POST["account"])) $account = trim((string)$_POST["account"]);
if ($password === "" && isset($_POST["password"])) $password = (string)$_POST["password"];

if ($action === "" && isset($_GET["action"])) $action = trim((string)$_GET["action"]);
if ($type === "" && isset($_GET["type"])) $type = trim((string)$_GET["type"]);
if ($memberID === "" && isset($_GET["memberID"])) $memberID = trim((string)$_GET["memberID"]);
if ($employeeID === "" && isset($_GET["employeeID"])) $employeeID = trim((string)$_GET["employeeID"]);
if ($account === "" && isset($_GET["account"])) $account = trim((string)$_GET["account"]);
if ($password === "" && isset($_GET["password"])) $password = (string)$_GET["password"];

if ($action === "") $action = "login";

$loginID = "";
if ($type === "member") {
    $loginID = ($memberID !== "") ? $memberID : $account;
} elseif ($type === "employee") {
    $loginID = ($employeeID !== "") ? $employeeID : $account;
} else {
    $loginID = ($memberID !== "") ? $memberID : (($employeeID !== "") ? $employeeID : $account);
}

function try_login_member($conn, $memberID, $password) {
    $sql = "
        SELECT TOP 1
            RTRIM(memberID) AS user_ID,
            RTRIM(membername) AS user_name,
            RTRIM(memberpurview) AS purview,
            RTRIM(memberemail) AS email,
            CONVERT(VARCHAR(10), memberbirthday, 23) AS birthday,
            RTRIM(membersex) AS sex,
            RTRIM(memberagree) AS memberagree,
            CONVERT(VARCHAR(16), memberagreetime, 120) AS memberagreetime,
            memberpassword AS pw
        FROM dbo.[會員資料]
        WHERE memberid = ?
    ";
    $stmt = sqlsrv_query($conn, $sql, array($memberID));
    if ($stmt === false) {
        return array("ok" => false, "error" => "❌ 會員查詢失敗", "detail" => sqlsrv_errors());
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    if (!$row) {
        return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤");
    }

    $dbPw = (string)($row["pw"] ?? "");
    if (!password_verify((string)$password, $dbPw)) {
        return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤");
    }

    $purview = trim((string)($row["purview"] ?? ""));
    if ($purview === "C") return array("ok" => false, "code" => "MEMBER_DISABLED", "message" => "此會員帳號已遭停權");
    if ($purview === "B") return array("ok" => false, "code" => "MEMBER_BANNED", "message" => "此會員帳號目前停用");

    return array(
        "ok" => true,
        "data" => array(
            "type" => "member",
            "ID" => $row["user_ID"] ?? "",
            "name" => $row["user_name"] ?? "",
            "purview" => $purview,
            "email" => $row["email"] ?? "",
            "birthday" => $row["birthday"] ?? "",
            "sex" => $row["sex"] ?? "",
            "memberagree" => $row["memberagree"] ?? "No",
            "memberagreetime" => isset($row["memberagreetime"]) && $row["memberagreetime"] !== null
                ? str_replace("-", "/", $row["memberagreetime"])
                : ""
        )
    );
}

function try_login_employee($conn, $employeeID, $password) {
    $sql = "
        SELECT TOP 1
            RTRIM(employeeID) AS user_ID,
            RTRIM(employeename) AS user_name,
            RTRIM(employeepurview) AS purview,
            employeepassword AS pw
        FROM dbo.[員工資料]
        WHERE employeeid = ?
    ";
    $stmt = sqlsrv_query($conn, $sql, array($employeeID));
    if ($stmt === false) {
        return array("ok" => false, "error" => "❌ 員工查詢失敗", "detail" => sqlsrv_errors());
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    if (!$row) return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤");

    $dbPw = (string)($row["pw"] ?? "");
    if (!password_verify((string)$password, $dbPw)) {
        return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤");
    }

    $purview = trim((string)($row["purview"] ?? ""));
    if ($purview === "D") {
        return array("ok" => false, "code" => "EMPLOYEE_DISABLED", "message" => "此員工帳號已停權，請聯繫管理員");
    }

    return array(
        "ok" => true,
        "data" => array(
            "type" => "employee",
            "ID" => $row["user_ID"] ?? "",
            "name" => $row["user_name"] ?? "",
            "purview" => $purview
        )
    );
}

function enable_member_B_to_A($conn, $memberID, $password) {
    $sqlCheck = "
        SELECT TOP 1
            RTRIM(memberID) AS user_ID,
            RTRIM(membername) AS user_name,
            RTRIM(memberpurview) AS purview,
            RTRIM(memberemail) AS email,
            CONVERT(VARCHAR(10), memberbirthday, 23) AS birthday,
            RTRIM(membersex) AS sex,
            RTRIM(memberagree) AS memberagree,
            CONVERT(VARCHAR(16), memberagreetime, 120) AS memberagreetime,
            memberpassword AS pw
        FROM dbo.[會員資料]
        WHERE memberid = ?
    ";
    $stmt = sqlsrv_query($conn, $sqlCheck, array($memberID));
    if ($stmt === false) {
        return array("ok" => false, "error" => "❌ 會員查詢失敗", "detail" => sqlsrv_errors());
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    if (!$row) return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤");

    $dbPw = (string)($row["pw"] ?? "");
    if (!password_verify((string)$password, $dbPw)) {
        return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤");
    }

    $purview = trim((string)($row["purview"] ?? ""));
    if ($purview === "C") return array("ok" => false, "code" => "MEMBER_DISABLED", "message" => "此會員帳號已遭停權");
    if ($purview !== "B") {
        return array(
            "ok" => true,
            "data" => array(
                "type" => "member",
                "ID" => $row["user_ID"] ?? "",
                "name" => $row["user_name"] ?? "",
                "purview" => $purview,
                "email" => $row["email"] ?? "",
                "birthday" => $row["birthday"] ?? "",
                "sex" => $row["sex"] ?? "",
                "memberagree" => $row["memberagree"] ?? "No",
                "memberagreetime" => isset($row["memberagreetime"]) && $row["memberagreetime"] !== null
                    ? str_replace("-", "/", $row["memberagreetime"])
                    : ""
            )
        );
    }

    $sql = "UPDATE dbo.[會員資料] SET memberpurview = 'A' WHERE memberid = ?";
    $stmt2 = sqlsrv_query($conn, $sql, array($memberID));
    if ($stmt2 === false) {
        return array("ok" => false, "error" => "❌ 會員啟用失敗", "detail" => sqlsrv_errors());
    }
    sqlsrv_free_stmt($stmt2);

    return try_login_member($conn, $memberID, $password);
}

if ($loginID === "" || $password === "") {
    sqlsrv_close($conn);
    echo json_encode(array(
        "success" => false,
        "code" => "MISSING_FIELD",
        "message" => "請輸入帳號與密碼"
    ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

if ($action === "enableMember") {
    $enableID = ($memberID !== "") ? $memberID : $loginID;
    $result = enable_member_B_to_A($conn, $enableID, $password);
    sqlsrv_close($conn);

    if (($result["ok"] ?? false) === true) {
        echo json_encode(array("success" => true, "message" => "已啟用", "data" => $result["data"]), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }
    if (isset($result["error"])) {
        echo json_encode(array("success" => false, "code" => "SERVER_ERROR", "message" => $result["error"], "detail" => $result["detail"] ?? array()), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }
    echo json_encode(array("success" => false, "code" => $result["code"] ?? "ENABLE_FAIL", "message" => $result["message"] ?? "啟用失敗"), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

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

if (is_array($result) && ($result["ok"] ?? false) === true) {
    echo json_encode(array("success" => true, "message" => "登入成功", "data" => $result["data"]), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

if (is_array($result) && isset($result["error"])) {
    echo json_encode(array("success" => false, "code" => "SERVER_ERROR", "message" => $result["error"], "detail" => $result["detail"] ?? array()), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

echo json_encode(array(
    "success" => false,
    "code" => $result["code"] ?? "BAD_CRED",
    "message" => $result["message"] ?? "帳號或密碼錯誤"
), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>