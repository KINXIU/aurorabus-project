<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：loginforgetpassword.php
模組用途：忘記密碼流程（USP 前置檢查 / token 生成 / n8n webhook）
服務對象：loginforgetpassword.js
輸入欄位：
- memberID / memberid / account：會員帳號
- membergmail / gmail / email：會員 Gmail
輸出結果：JSON
流程規則：
- 忘記密碼不支援啟用帳號
- 只有會員資料 membergmail 比對成功且 memberpurview = A 才產生 token 並發送 webhook
========================================================================== */

header("Content-Type: application/json; charset=utf-8");
date_default_timezone_set("Asia/Taipei");

/* ==========================================================================
[B 共用功能]
========================================================================== */

function pick_str($arr, $key) {
    return isset($arr[$key]) ? trim((string)$arr[$key]) : "";
}

function request_pick_str($input, $keys) {
    foreach ($keys as $key) {
        $v = pick_str($input, $key);
        if ($v !== "") return $v;
    }

    foreach ($keys as $key) {
        $v = pick_str($_POST, $key);
        if ($v !== "") return $v;
    }

    foreach ($keys as $key) {
        $v = pick_str($_GET, $key);
        if ($v !== "") return $v;
    }

    return "";
}

function json_out($payload) {
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

function create_reset_token_pair() {
    $token = bin2hex(random_bytes(32));
    $tokenhash = hash("sha256", $token);

    return [
        "token" => $token,
        "tokenhash" => $tokenhash
    ];
}

function send_n8n_webhook($url, $payload) {
    if ($url === "" || !preg_match('/^https?:\/\//', $url)) {
        return [
            "ok" => false,
            "http_code" => 0,
            "response" => "WEBHOOK_URL_NOT_SET"
        ];
    }

    $ch = curl_init($url);

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ["Content-Type: application/json; charset=utf-8"],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 15
    ]);

    $response = curl_exec($ch);
    $error = curl_error($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);

    curl_close($ch);

    return [
        "ok" => ($error === "" && $httpCode >= 200 && $httpCode < 300),
        "http_code" => $httpCode,
        "response" => ($error !== "" ? $error : $response)
    ];
}

/* ==========================================================================
[C 資料庫連線]
========================================================================== */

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
        "message" => "db_connect_failed",
        "detail" => sqlsrv_errors()
    ]);
}

/* ==========================================================================
[D 參數整理]
========================================================================== */

$raw = file_get_contents("php://input");
$input = json_decode($raw, true);
if (!is_array($input)) $input = [];

$memberID = request_pick_str($input, ["memberID", "memberid", "account"]);
$membergmail = request_pick_str($input, ["membergmail", "gmail", "email"]);

if ($memberID === "") {
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "MISSING_MEMBERID"
    ]);
}

if ($membergmail === "") {
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "MISSING_MEMBERGMAIL"
    ]);
}

/* ==========================================================================
[E 呼叫預存程序：只做會員前置檢查]
========================================================================== */

$sql = "{CALL dbo.usp_loginforgetpassword(?, ?)}";
$params = [$memberID, $membergmail];

$stmt = sqlsrv_query($conn, $sql, $params);

if ($stmt === false) {
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "usp_loginforgetpassword_failed",
        "detail" => sqlsrv_errors()
    ]);
}

$row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
sqlsrv_free_stmt($stmt);

if (!$row) {
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "empty_result"
    ]);
}

$dbSuccess = isset($row["success"]) ? (bool)$row["success"] : false;
$code = strtoupper(trim((string)($row["code"] ?? "QUERY_FAIL")));
$dbMemberID = (string)($row["id"] ?? $memberID);
$dbMembername = (string)($row["membername"] ?? "");
$dbMembergmail = (string)($row["membergmail"] ?? "");
$purview = strtoupper(trim((string)($row["purview"] ?? "")));

/* [E1 USP 判斷未通過：直接回前端，不產生 token、不送 n8n] */
if (!$dbSuccess || $code !== "MAIL_SENT") {
    sqlsrv_close($conn);

    $result = [
        "success" => false,
        "code" => $code,
        "id" => $dbMemberID
    ];

    if ($dbMembername !== "") $result["membername"] = $dbMembername;
    if ($dbMembergmail !== "") $result["membergmail"] = $dbMembergmail;
    if ($purview !== "") $result["purview"] = $purview;

    json_out($result);
}

/* ==========================================================================
[F token 表：取消舊 pending，新增新 tokenhash]
========================================================================== */

$pair = create_reset_token_pair();
$token = $pair["token"];
$tokenhash = $pair["tokenhash"];
$requestIP = $_SERVER["REMOTE_ADDR"] ?? null;
$useragent = $_SERVER["HTTP_USER_AGENT"] ?? null;

if (!sqlsrv_begin_transaction($conn)) {
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "TX_BEGIN_FAIL",
        "detail" => sqlsrv_errors()
    ]);
}

$cancelStmt = sqlsrv_query(
    $conn,
    "
    UPDATE dbo.[會員重設密碼驗證token]
    SET tokenstate = 'cancelled',
        verifiedresult = 'failed',
        failreason = N'new_reset_token_requested'
    WHERE RTRIM(memberID) = RTRIM(?)
      AND tokenstate = 'pending'
    ",
    [$dbMemberID]
);

if ($cancelStmt === false) {
    sqlsrv_rollback($conn);
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "TOKEN_CANCEL_FAIL",
        "detail" => sqlsrv_errors()
    ]);
}

sqlsrv_free_stmt($cancelStmt);

$insertStmt = sqlsrv_query(
    $conn,
    "
    INSERT INTO dbo.[會員重設密碼驗證token]
        (memberID, membergmail, tokenhash, tokenstate, createdtime, expiredtime, requestIP, useragent)
    VALUES
        (?, ?, ?, 'pending', SYSDATETIME(), DATEADD(MINUTE, 5, SYSDATETIME()), ?, ?)
    ",
    [$dbMemberID, $dbMembergmail, $tokenhash, $requestIP, $useragent]
);

if ($insertStmt === false) {
    sqlsrv_rollback($conn);
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "TOKEN_INSERT_FAIL",
        "detail" => sqlsrv_errors()
    ]);
}

sqlsrv_free_stmt($insertStmt);

if (!sqlsrv_commit($conn)) {
    sqlsrv_rollback($conn);
    sqlsrv_close($conn);

    json_out([
        "success" => false,
        "code" => "TX_COMMIT_FAIL",
        "detail" => sqlsrv_errors()
    ]);
}

/* ==========================================================================
[G n8n webhook]
========================================================================== */

/*
測試 URL：n8n Webhook 要按 Listen for test event
正式 URL：workflow 啟用後可改成 /webhook/loginforgetpassword
*/
$n8nWebhookUrl = "http://localhost:5678/webhook-test/loginforgetpassword";

$webhookPayload = [
    "event" => "login_forget_password_token_created",
    "memberID" => $dbMemberID,
    "membername" => $dbMembername,
    "membergmail" => $dbMembergmail,
    "token" => $token,
    "tokenhash" => $tokenhash
];

$webhookResult = send_n8n_webhook($n8nWebhookUrl, $webhookPayload);

sqlsrv_close($conn);

if ($webhookResult["ok"]) {
    json_out([
        "success" => true,
        "code" => "MAIL_SENT",
        "id" => $dbMemberID,
        "membername" => $dbMembername,
        "membergmail" => $dbMembergmail,
        "purview" => $purview,
        "webhook" => "sent"
    ]);
}

json_out([
    "success" => false,
    "code" => "WEBHOOK_FAIL",
    "id" => $dbMemberID,
    "membername" => $dbMembername,
    "membergmail" => $dbMembergmail,
    "purview" => $purview,
    "webhook" => "failed",
    "http_code" => $webhookResult["http_code"],
    "detail" => $webhookResult["response"]
]);
?>