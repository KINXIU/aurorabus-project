<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginverificationresult.php
模組定位：忘記密碼 token 驗證與密碼重設端點
服務對象：loginverificationresult.js
資料表：
- dbo.[會員重設密碼驗證token]
- dbo.[會員資料]
安全規則：
- URL token 不直接存 DB
- PHP 使用 hash('sha256', token) 比對 tokenhash
- 密碼更新使用 password_hash() 亂碼存放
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
    switch ($code) {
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

/* [B2 查 token 與會員資料] */
function find_token_member($conn, $token) {
    if ($token === "") {
        return [
            "ok" => false,
            "code" => "MISSING_TOKEN"
        ];
    }

    $tokenhash = hash("sha256", $token);

    $sql = "
        SELECT TOP 1
            t.id,
            RTRIM(t.memberID) AS memberID,
            RTRIM(t.membergmail) AS membergmail,
            RTRIM(t.tokenhash) AS tokenhash,
            RTRIM(t.tokenstate) AS tokenstate,
            t.createdtime,
            t.expiredtime,
            t.usedtime,
            RTRIM(ISNULL(t.verifiedresult, '')) AS verifiedresult,
            RTRIM(ISNULL(t.failreason, '')) AS failreason,
            RTRIM(m.membername) AS membername,
            RTRIM(m.memberpurview) AS memberpurview
        FROM dbo.[會員重設密碼驗證token] AS t
        LEFT JOIN dbo.[會員資料] AS m
            ON RTRIM(m.memberID) = RTRIM(t.memberID)
        WHERE RTRIM(t.tokenhash) = RTRIM(?)
        ORDER BY t.createdtime DESC
    ";

    $stmt = sqlsrv_query($conn, $sql, [$tokenhash]);

    if ($stmt === false) {
        return [
            "ok" => false,
            "code" => "SERVER_ERROR",
            "detail" => sqlsrv_errors()
        ];
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    if (!$row) {
        return [
            "ok" => false,
            "code" => "TOKEN_NOT_FOUND"
        ];
    }

    $memberID = trim((string)($row["memberID"] ?? ""));
    $membername = trim((string)($row["membername"] ?? ""));
    $membergmail = trim((string)($row["membergmail"] ?? ""));
    $tokenstate = strtolower(trim((string)($row["tokenstate"] ?? "")));

    if ($memberID === "" || $membername === "") {
        return [
            "ok" => false,
            "code" => "MEMBER_NOT_FOUND",
            "row" => $row
        ];
    }

    if ($tokenstate !== "pending") {
        return [
            "ok" => false,
            "code" => "TOKEN_NOT_PENDING",
            "row" => $row
        ];
    }

    $expiredtime = $row["expiredtime"] ?? null;

    if (!($expiredtime instanceof DateTimeInterface)) {
        return [
            "ok" => false,
            "code" => "TOKEN_EXPIRED",
            "row" => $row
        ];
    }

    $now = new DateTimeImmutable("now", new DateTimeZone("Asia/Taipei"));
    $exp = new DateTimeImmutable($expiredtime->format("Y-m-d H:i:s"), new DateTimeZone("Asia/Taipei"));

    if ($exp < $now) {
        return [
            "ok" => false,
            "code" => "TOKEN_EXPIRED",
            "row" => $row
        ];
    }

    $remainingSeconds = max(0, $exp->getTimestamp() - $now->getTimestamp());

    return [
        "ok" => true,
        "row" => $row,
        "tokenhash" => $tokenhash,
        "memberID" => $memberID,
        "membername" => $membername,
        "membergmail" => $membergmail,
        "remainingSeconds" => $remainingSeconds,
        "expiredAt" => $exp->format("Y-m-d H:i:s")
    ];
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

/* [C1 驗證 token] */
if ($action === "verify") {
    $found = find_token_member($conn, $token);

    if (!$found["ok"]) {
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => $found["code"],
            "message" => fail_message($found["code"]),
            "detail" => $found["detail"] ?? null
        ]);
    }

    sqlsrv_close($conn);

    json_out([
        "success" => true,
        "code" => "TOKEN_VALID",
        "message" => "密碼重設驗證成功",
        "memberID" => $found["memberID"],
        "membername" => $found["membername"],
        "membergmail" => $found["membergmail"],
        "remainingSeconds" => $found["remainingSeconds"] ?? 0,
        "expiredAt" => $found["expiredAt"] ?? ""
    ]);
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

    $found = find_token_member($conn, $token);

    if (!$found["ok"]) {
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => $found["code"],
            "message" => fail_message($found["code"]),
            "detail" => $found["detail"] ?? null
        ]);
    }

    $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
    $memberID = $found["memberID"];
    $tokenhash = $found["tokenhash"];

    if (!sqlsrv_begin_transaction($conn)) {
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => "TX_BEGIN_FAIL",
            "message" => "系統交易啟動失敗，請聯繫客服中心。",
            "detail" => sqlsrv_errors()
        ]);
    }

    $stmtUpdateMember = sqlsrv_query(
        $conn,
        "
        UPDATE dbo.[會員資料]
        SET memberpassword = ?
        WHERE RTRIM(memberID) = RTRIM(?)
        ",
        [$newHash, $memberID]
    );

    if ($stmtUpdateMember === false || sqlsrv_rows_affected($stmtUpdateMember) <= 0) {
        if ($stmtUpdateMember !== false) {
            sqlsrv_free_stmt($stmtUpdateMember);
        }

        sqlsrv_rollback($conn);
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => "PASSWORD_UPDATE_FAIL",
            "message" => "密碼更新失敗，請聯繫客服中心。",
            "detail" => sqlsrv_errors()
        ]);
    }

    sqlsrv_free_stmt($stmtUpdateMember);

    $stmtUpdateToken = sqlsrv_query(
        $conn,
        "
        UPDATE dbo.[會員重設密碼驗證token]
        SET tokenstate = 'used',
            usedtime = SYSDATETIME(),
            verifiedresult = 'success',
            failreason = NULL
        WHERE RTRIM(tokenhash) = RTRIM(?)
          AND tokenstate = 'pending'
        ",
        [$tokenhash]
    );

    if ($stmtUpdateToken === false || sqlsrv_rows_affected($stmtUpdateToken) <= 0) {
        if ($stmtUpdateToken !== false) {
            sqlsrv_free_stmt($stmtUpdateToken);
        }

        sqlsrv_rollback($conn);
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => "TOKEN_UPDATE_FAIL",
            "message" => "驗證狀態更新失敗，請聯繫客服中心。",
            "detail" => sqlsrv_errors()
        ]);
    }

    sqlsrv_free_stmt($stmtUpdateToken);

    if (!sqlsrv_commit($conn)) {
        sqlsrv_rollback($conn);
        sqlsrv_close($conn);

        json_out([
            "success" => false,
            "code" => "TX_COMMIT_FAIL",
            "message" => "系統交易送出失敗，請聯繫客服中心。",
            "detail" => sqlsrv_errors()
        ]);
    }

    sqlsrv_close($conn);

    json_out([
        "success" => true,
        "code" => "PASSWORD_CHANGED",
        "message" => "密碼已成功變更"
    ]);
}

sqlsrv_close($conn);

json_out([
    "success" => false,
    "code" => "BAD_ACTION",
    "message" => "未知操作"
]);
?>