<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBPresult.php
用途：AHPTTS 第 7 步｜付款結果查詢

支援 action：
- getPaymentResult

成功判斷：
1. 訂單表：orderstate = paid 且 paystate = success
2. 付款資料表：paystate = success 且 verifiedresult = success
3. 付款驗證token：tokenstate = used 且 verifiedresult = success

三表皆符合 → finalResult = success
任一不符合 → finalResult = failed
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

function usp_row($conn, array $params): array
{
    $sql = "{CALL dbo.usp_AHPTTBPresult(?, ?, ?, ?)}";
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

if ($action !== 'getPaymentResult') json_response(false, '不支援的 action', [], 400);
if ($memberID === '' || $orderID === '' || $paymentID === '') json_response(false, '缺少會員編號、訂單編號或付款編號', [], 400);

$row = usp_row($conn, [$action, $memberID, $orderID, $paymentID]);
$ok = (bool)($row['ok'] ?? false);
$status = (int)($row['status'] ?? ($ok ? 200 : 500));
$message = value_to_string($row['message'] ?? '');
$data = json_decode((string)($row['dataJson'] ?? '{}'), true);
if (!is_array($data)) $data = [];

json_response($ok, $message, $data, $status);
?>