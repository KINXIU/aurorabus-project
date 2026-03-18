<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：login.php
模組定位：登入驗證端點（會員/員工登入 + 會員停用可啟用）
資料來源：SQL Server（dbo.[會員資料] / dbo.[員工資料]）
輸入來源：
- POST JSON：{ action, type, memberID?, employeeID?, account?, password }
- POST/GET：type/memberID/employeeID/account/password（相容測試）
輸出結果（JSON）：
- success：true/false
- code：錯誤代碼（DB_CONN_FAIL / MISSING_FIELD / BAD_CRED / MEMBER_DISABLED / SERVER_ERROR ...）
- message：提示文字
- data：登入成功的狀態資料（可供前端寫入狀態）
========================================================================== */

/* [概略流程]
1. 設定回傳格式與時區
2. 建立 SQL Server 連線（失敗回 DB_CONN_FAIL）
3. 讀取輸入（POST JSON → POST → GET）
4. 計算本次 loginID（memberID/employeeID/account 擇一）
5. action=enableMember → 驗證後更新會員權限 B→A → 回傳資料
6. action=login → 依 type 查會員/員工 → 驗證密碼 → 回傳成功或錯誤碼
*/

header("Content-Type: application/json; charset=utf-8"); // 回傳 JSON
date_default_timezone_set("Asia/Taipei"); // 設定時區

$serverName = "localhost\\SQLEXPRESS01"; // SQL Server 主機
$connectionInfo = array( // SQL Server 連線資訊
    "Database" => "專題",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
);

$conn = sqlsrv_connect($serverName, $connectionInfo); // 建立連線
if ($conn === false) { // DB 連線失敗
    echo json_encode(array( // 回傳連線錯誤
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "❌ 資料庫連線失敗",
        "detail" => sqlsrv_errors()
    ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit; // 結束
}

function _pick($arr, $key) { return isset($arr[$key]) ? trim((string)$arr[$key]) : ""; } // 取值並 trim
function _pick_raw($arr, $key) { return isset($arr[$key]) ? (string)$arr[$key] : ""; } // 取值不 trim

$raw = file_get_contents("php://input"); // 讀 raw body
$input = json_decode($raw, true); // 解析 JSON
if (!is_array($input)) $input = array(); // 非 JSON 時給空陣列

$action     = _pick($input, "action"); // 動作：login/enableMember
$type       = _pick($input, "type"); // 身份：member/employee
$memberID   = _pick($input, "memberID"); // 會員 ID
$employeeID = _pick($input, "employeeID"); // 員工 ID
$account    = _pick($input, "account"); // 相容帳號欄位
$password   = _pick_raw($input, "password"); // 密碼（保留原字串）

if ($action === "" && isset($_POST["action"])) $action = trim((string)$_POST["action"]); // POST fallback
if ($type === "" && isset($_POST["type"])) $type = trim((string)$_POST["type"]); // POST fallback
if ($memberID === "" && isset($_POST["memberID"])) $memberID = trim((string)$_POST["memberID"]); // POST fallback
if ($employeeID === "" && isset($_POST["employeeID"])) $employeeID = trim((string)$_POST["employeeID"]); // POST fallback
if ($account === "" && isset($_POST["account"])) $account = trim((string)$_POST["account"]); // POST fallback
if ($password === "" && isset($_POST["password"])) $password = (string)$_POST["password"]; // POST fallback

if ($action === "" && isset($_GET["action"])) $action = trim((string)$_GET["action"]); // GET fallback
if ($type === "" && isset($_GET["type"])) $type = trim((string)$_GET["type"]); // GET fallback
if ($memberID === "" && isset($_GET["memberID"])) $memberID = trim((string)$_GET["memberID"]); // GET fallback
if ($employeeID === "" && isset($_GET["employeeID"])) $employeeID = trim((string)$_GET["employeeID"]); // GET fallback
if ($account === "" && isset($_GET["account"])) $account = trim((string)$_GET["account"]); // GET fallback
if ($password === "" && isset($_GET["password"])) $password = (string)$_GET["password"]; // GET fallback

if ($action === "") $action = "login"; // 預設動作

$loginID = ""; // 本次登入用 ID
if ($type === "member") { $loginID = ($memberID !== "") ? $memberID : $account; } // 會員：memberID 優先
elseif ($type === "employee") { $loginID = ($employeeID !== "") ? $employeeID : $account; } // 員工：employeeID 優先
else { $loginID = ($memberID !== "") ? $memberID : (($employeeID !== "") ? $employeeID : $account); } // 未指定 type：新欄位優先

function try_login_member($conn, $memberID, $password) { // 會員登入查詢與驗證
    $sql = "
        SELECT TOP 1
            RTRIM(memberID) AS user_ID,
            RTRIM(membername) AS user_name,
            RTRIM(memberpurview) AS purview,
            RTRIM(memberemail) AS email,
            CONVERT(VARCHAR(10), memberbirthday, 23) AS birthday,
            RTRIM(membersex) AS sex,
            memberpassword AS pw
        FROM dbo.[會員資料]
        WHERE memberid = ?
    "; // 查詢會員欄位
    $stmt = sqlsrv_query($conn, $sql, array($memberID)); // 執行查詢
    if ($stmt === false) { return array("ok" => false, "error" => "❌ 會員查詢失敗", "detail" => sqlsrv_errors()); } // 查詢失敗
    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC); // 取一筆
    sqlsrv_free_stmt($stmt); // 釋放 stmt

    if (!$row) return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤"); // 查無帳號

    $dbPw = (string)($row["pw"] ?? ""); // DB 密碼
    if (!password_verify((string)$password, $dbPw)) return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤"); // 密碼不符（BCRYPT 驗證）

    $purview = trim((string)($row["purview"] ?? "")); // 會員權限
    if ($purview === "C") return array("ok" => false, "code" => "MEMBER_DISABLED", "message" => "此會員帳號已遭停權"); // C 停權
    if ($purview === "B") return array("ok" => false, "code" => "MEMBER_BANNED", "message" => "此會員帳號目前停用"); // B 停用

    return array( // 登入成功回傳資料
        "ok" => true,
        "data" => array(
            "type" => "member",
            "ID" => $row["user_ID"] ?? "",
            "name" => $row["user_name"] ?? "",
            "purview" => $purview,
            "email" => $row["email"] ?? "",
            "birthday" => $row["birthday"] ?? "",
            "sex" => $row["sex"] ?? ""
        )
    );
}

function try_login_employee($conn, $employeeID, $password) { // 員工登入查詢與驗證
    $sql = "
        SELECT TOP 1
            RTRIM(employeeID) AS user_ID,
            RTRIM(employeename) AS user_name,
            RTRIM(employeepurview) AS purview,
            employeepassword AS pw
        FROM dbo.[員工資料]
        WHERE employeeid = ?
    "; // 查詢員工欄位
    $stmt = sqlsrv_query($conn, $sql, array($employeeID)); // 執行查詢
    if ($stmt === false) { return array("ok" => false, "error" => "❌ 員工查詢失敗", "detail" => sqlsrv_errors()); } // 查詢失敗
    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC); // 取一筆
    sqlsrv_free_stmt($stmt); // 釋放 stmt

    if (!$row) return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤"); // 查無帳號

    $dbPw = (string)($row["pw"] ?? ""); // DB 密碼
    if (!password_verify((string)$password, $dbPw)) return array("ok" => false, "code" => "BAD_CRED", "message" => "帳號或密碼錯誤"); // 密碼不符（BCRYPT 驗證）

    $purview = trim((string)($row["purview"] ?? "")); // 員工權限
    if ($purview === "D") return array("ok" => false, "code" => "EMPLOYEE_DISABLED", "message" => "此員工帳號已停權，請聯繫管理員"); // D 停權

    return array( // 登入成功回傳資料
        "ok" => true,
        "data" => array(
            "type" => "employee",
            "ID" => $row["user_ID"] ?? "",
            "name" => $row["user_name"] ?? "",
            "purview" => trim((string)($row["purview"] ?? ""))
        )
    );
}

function enable_member_B_to_A($conn, $memberID, $password) { // 啟用停用會員（B→A）
    $check = try_login_member($conn, $memberID, $password); // 先用同一套驗證
    if (($check["ok"] ?? false) === true) return array("ok" => true, "data" => $check["data"]); // 已可登入代表不需啟用
    if (($check["code"] ?? "") !== "MEMBER_BANNED") return array("ok" => false, "code" => $check["code"] ?? "ENABLE_FAIL", "message" => $check["message"] ?? "啟用失敗"); // 非停用狀態

    $sql = "UPDATE dbo.[會員資料] SET memberpurview = 'A' WHERE memberid = ?"; // 更新權限
    $stmt = sqlsrv_query($conn, $sql, array($memberID)); // 執行更新
    if ($stmt === false) return array("ok" => false, "error" => "❌ 會員啟用失敗", "detail" => sqlsrv_errors()); // 更新失敗
    sqlsrv_free_stmt($stmt); // 釋放 stmt

    $re = try_login_member($conn, $memberID, $password); // 重新驗證
    if (($re["ok"] ?? false) === true) return array("ok" => true, "data" => $re["data"]); // 啟用後成功
    return array("ok" => false, "code" => "ENABLE_FAIL", "message" => "啟用後驗證失敗"); // 啟用後仍失敗
}

if ($loginID === "" || $password === "") { // 基本欄位檢查
    sqlsrv_close($conn); // 關閉 DB
    echo json_encode(array("success" => false, "code" => "MISSING_FIELD", "message" => "請輸入帳號與密碼"), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // 回傳缺欄位
    exit; // 結束
}

if ($action === "enableMember") { // 啟用流程
    $enableID = ($memberID !== "") ? $memberID : $loginID; // 取啟用目標 ID
    $result = enable_member_B_to_A($conn, $enableID, $password); // 執行啟用
    sqlsrv_close($conn); // 關閉 DB

    if (($result["ok"] ?? false) === true) { echo json_encode(array("success" => true, "message" => "已啟用", "data" => $result["data"]), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); exit; } // 啟用成功
    if (isset($result["error"])) { echo json_encode(array("success" => false, "code" => "SERVER_ERROR", "message" => $result["error"], "detail" => $result["detail"] ?? array()), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); exit; } // 系統錯誤
    echo json_encode(array("success" => false, "code" => $result["code"] ?? "ENABLE_FAIL", "message" => $result["message"] ?? "啟用失敗"), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); exit; // 一般失敗
}

$result = null; // 統一承接登入結果
if ($type === "member") { $result = try_login_member($conn, $loginID, $password); } // 指定會員登入
elseif ($type === "employee") { $result = try_login_employee($conn, $loginID, $password); } // 指定員工登入
else { // 未指定 type：先會員後員工
    $result = try_login_member($conn, $loginID, $password); // 先試會員
    if (!($result["ok"] ?? false)) { // 會員失敗才評估員工
        $code = $result["code"] ?? ""; // 取錯誤碼
        if ($code !== "MEMBER_DISABLED" && $code !== "MEMBER_SUSPENDED") $result = try_login_employee($conn, $loginID, $password); // 非會員狀態問題才試員工
    }
}

sqlsrv_close($conn); // 關閉 DB

if (is_array($result) && ($result["ok"] ?? false) === true) { // 登入成功
    echo json_encode(array("success" => true, "message" => "登入成功", "data" => $result["data"]), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // 回傳成功
    exit; // 結束
}

if (is_array($result) && isset($result["error"])) { // 系統錯誤
    echo json_encode(array("success" => false, "code" => "SERVER_ERROR", "message" => $result["error"], "detail" => $result["detail"] ?? array()), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // 回傳錯誤
    exit; // 結束
}

echo json_encode(array("success" => false, "code" => $result["code"] ?? "BAD_CRED", "message" => $result["message"] ?? "帳號或密碼錯誤"), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT); // 一般失敗
?>