<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBI.php
用途：AHPTTBI 訂票查詢 API
支援 action：
- listOrders：查詢我的訂票與歷史訂票
- cancelOrder：取消目前訂單，只更新訂單狀態並同步座位數，不刪交易資料
- hideHistoryOrder：從歷史訂單移除，實際為後端隱藏，不刪除交易紀錄

規則：
- 我的訂票：未付款且已有付款編號可前往付款；已付款可查看票據；未付款與已付款皆可取消
- 歷史訂票：取消 / 付款失敗只能隱藏；已完成搭乘可隱藏與查看票據
- 已完成搭乘：超過搭乘日期 + 時刻 90 分鐘
========================================================================== */

declare(strict_types=1);
session_start();
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

function json_response(bool $ok, string $message, array $data = [], int $status = 200): void
{
    http_response_code($status);
    echo json_encode([
        'ok' => $ok,
        'message' => $message,
        'data' => $data
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);
    return is_array($data) ? $data : [];
}

function sql_errors_array(): array
{
    return sqlsrv_errors(SQLSRV_ERR_ERRORS) ?: [];
}

function value_to_string(mixed $value): string
{
    return trim((string)($value ?? ''));
}

function decode_data_json(mixed $value): array
{
    $raw = trim((string)($value ?? ''));

    if ($raw === '') {
        return [];
    }

    $decoded = json_decode($raw, true);

    if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
        return [];
    }

    return $decoded;
}

function call_usp_AHPTTBI($conn, string $action, string $memberID, string $orderID = ''): void
{
    $sql = "{CALL dbo.usp_AHPTTBI(?, ?, ?)}";
    $params = [
        [$action, SQLSRV_PARAM_IN],
        [$memberID, SQLSRV_PARAM_IN],
        [$orderID, SQLSRV_PARAM_IN]
    ];

    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        json_response(false, '預存程序執行失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    if (!$row) {
        sqlsrv_free_stmt($stmt);
        json_response(false, '預存程序未回傳資料', ['errors' => sql_errors_array()], 500);
    }

    $ok = (bool)($row['ok'] ?? false);
    $status = (int)($row['status'] ?? ($ok ? 200 : 500));
    $message = value_to_string($row['message'] ?? ($ok ? '操作成功' : '操作失敗'));
    $data = decode_data_json($row['dataJson'] ?? '{}');

    sqlsrv_free_stmt($stmt);
    json_response($ok, $message, $data, $status);
}

$serverName = "localhost\\SQLEXPRESS01";
$connectionOptions = [
    'Database' => 'AuroraBus',
    'CharacterSet' => 'UTF-8',
    'TrustServerCertificate' => true
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    json_response(false, '資料庫連線失敗', ['errors' => sql_errors_array()], 500);
}

$body = read_json_body();
$action = value_to_string($body['action'] ?? '');
$memberID = value_to_string($body['memberID'] ?? '');
$orderID = value_to_string($body['orderID'] ?? '');

if ($memberID === '') {
    json_response(false, '缺少會員編號，請重新登入', [], 400);
}

$allowedActions = [
    'listOrders',
    'cancelOrder',
    'hideHistoryOrder',
    'getTicketOrder'
];

if (!in_array($action, $allowedActions, true)) {
    json_response(false, '不支援的 action', [], 400);
}

try {
    call_usp_AHPTTBI($conn, $action, $memberID, $orderID);
} finally {
    if (is_resource($conn)) {
        sqlsrv_close($conn);
    }
}
?>