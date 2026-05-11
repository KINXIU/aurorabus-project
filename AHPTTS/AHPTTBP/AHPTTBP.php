<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBP.php
用途：AHPTTS 第 6 步｜付款驗證

支援 action：
- initPayment：查詢訂單、付款資料，建立 5 分鐘付款驗證 token
- submitPayment：驗證 token 與信用卡號，更新付款狀態

付款規則：
- 驗證碼未輸入：提示需要輸入
- 驗證碼錯誤：提示驗證碼輸入錯誤
- 驗證碼有效時間：5 分鐘
- 卡號後四碼若為 0000、1111、2222、3333、4444、5555、6666、7777、8888、9999 則付款失敗
- 其他卡號在 token 未過期時付款成功
========================================================================== */

declare(strict_types=1);
session_start();
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

function json_response(bool $ok, string $message, array $data = [], int $status = 200): void
{
    http_response_code($status);
    echo json_encode(['ok' => $ok, 'message' => $message, 'data' => $data], JSON_UNESCAPED_UNICODE);
    exit;
}
function read_json_body(): array { $raw = file_get_contents('php://input'); $data = json_decode($raw ?: '{}', true); return is_array($data) ? $data : []; }
function sql_errors_array(): array { return sqlsrv_errors(SQLSRV_ERR_ERRORS) ?: []; }
function value_to_string(mixed $value): string { return trim((string)($value ?? '')); }
function client_ip(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45); }
function user_agent(): string { return substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 500); }
function token_hash(string $token): string { return hash('sha256', $token); }
function create_plain_token(): string { return str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT); }
function only_digits(string $value): string { return preg_replace('/\D/', '', $value) ?? ''; }
function card_last4(string $cardNumber): string { return substr(only_digits($cardNumber), -4); }
function is_failed_test_card(string $last4): bool { return in_array($last4, ['0000','1111','2222','3333','4444','5555','6666','7777','8888','9999'], true); }

function usp_row($conn, array $params): array
{
    $sql = "{CALL dbo.usp_AHPTTBP(?, ?, ?, ?, ?, ?, ?, ?, ?)}";
    $stmt = sqlsrv_query($conn, $sql, $params);
    if ($stmt === false) json_response(false, 'USP 執行失敗', ['errors' => sql_errors_array()], 500);
    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    if (!$row) json_response(false, 'USP 未回傳資料', [], 500);
    return $row;
}

$serverName = "localhost\\SQLEXPRESS01";
$connectionOptions = ['Database' => 'AuroraBus', 'CharacterSet' => 'UTF-8', 'TrustServerCertificate' => true];
$conn = sqlsrv_connect($serverName, $connectionOptions);
if ($conn === false) json_response(false, '資料庫連線失敗', ['errors' => sql_errors_array()], 500);

$body = read_json_body();
$action = value_to_string($body['action'] ?? '');
$memberID = value_to_string($body['memberID'] ?? '');
$orderID = value_to_string($body['orderID'] ?? '');
$paymentID = value_to_string($body['paymentID'] ?? '');

if ($memberID === '' || $orderID === '' || $paymentID === '') {
    json_response(false, '缺少會員編號、訂單編號或付款編號', [], 400);
}

if ($action === 'initPayment') {
    $token = create_plain_token();

    $row = usp_row($conn, [
        'initPayment',
        $memberID,
        $orderID,
        $paymentID,
        token_hash($token),
        null,
        0,
        client_ip(),
        user_agent()
    ]);

    $ok = (bool)($row['ok'] ?? false);
    $status = (int)($row['status'] ?? ($ok ? 200 : 500));
    $message = value_to_string($row['message'] ?? '');
    $data = json_decode((string)($row['dataJson'] ?? '{}'), true);
    if (!is_array($data)) $data = [];

    if ($ok && (($data['payment']['paystate'] ?? '') !== 'success')) {
        $data['token'] = $token;
    } else {
        $data['token'] = '';
    }

    json_response($ok, $message, $data, $status);
}

if ($action === 'submitPayment') {
    $cardNumber = only_digits(value_to_string($body['cardNumber'] ?? ''));
    $token = value_to_string($body['token'] ?? '');

    if ($cardNumber === '') json_response(false, '請輸入信用卡號', [], 400);
    if (strlen($cardNumber) !== 16) json_response(false, '信用卡號需為 16 碼', [], 400);
    if ($token === '') json_response(false, '需要輸入付款驗證碼', [], 400);

    $last4 = card_last4($cardNumber);

    $row = usp_row($conn, [
        'submitPayment',
        $memberID,
        $orderID,
        $paymentID,
        token_hash($token),
        $last4,
        is_failed_test_card($last4) ? 1 : 0,
        client_ip(),
        user_agent()
    ]);

    $ok = (bool)($row['ok'] ?? false);
    $status = (int)($row['status'] ?? ($ok ? 200 : 500));
    $message = value_to_string($row['message'] ?? '');
    $data = json_decode((string)($row['dataJson'] ?? '{}'), true);
    if (!is_array($data)) $data = [];

    json_response($ok, $message, $data, $status);
}

json_response(false, '不支援的 action', [], 400);
?>