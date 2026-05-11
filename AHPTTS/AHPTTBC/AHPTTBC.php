<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTBC.php
用途：AHPTTS 第 5 步｜確認訂單後正式寫入訂單表與付款資料表

支援 action：
- submitOrder：正式建立訂單與付款資料

訂單編號：
- {YYYY}{MM}{DD}{001}
- 範例：20260510001

付款編號：
- ABP{routeID}{YYYY}{MM}{DD}{0001}
- 範例：ABP5711202605100001

核心原則：
- 第 2～4 步資料來自 AHPTTSbookingvalue.php 的 session value
- 本檔才正式 INSERT 訂單表
- 本檔同步 INSERT 付款資料表
- 送出前重新檢查會員、票數、金額、座位區間
========================================================================== */

declare(strict_types=1);
session_start();
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

const AHPTTS_VALUE_KEY = 'AHPTTS_BOOKING_VALUE';

function json_response(bool $ok, string $message, array $data = [], int $status = 200): void
{
    http_response_code($status);
    echo json_encode(['ok' => $ok, 'message' => $message, 'data' => $data], JSON_UNESCAPED_UNICODE);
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

function value_to_string(mixed $value, string $format = 'Y-m-d'): string
{
    if ($value instanceof DateTimeInterface) return $value->format($format);
    return trim((string)($value ?? ''));
}

function time_to_string(mixed $value): string
{
    if ($value instanceof DateTimeInterface) return $value->format('H:i:s');
    return trim((string)($value ?? ''));
}

function get_client_ip(): string
{
    return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45);
}

function get_user_agent(): string
{
    return substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 500);
}

function get_booking_value(): array
{
    if (!isset($_SESSION[AHPTTS_VALUE_KEY]) || !is_array($_SESSION[AHPTTS_VALUE_KEY])) {
        json_response(false, '查無訂票暫存資料，請重新操作訂票流程', [], 400);
    }
    return $_SESSION[AHPTTS_VALUE_KEY];
}

function usp_row($conn, array $params): array
{
    $sql = "{CALL dbo.usp_AHPTTBC(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)}";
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
if ($action !== 'submitOrder') json_response(false, '不支援的 action', [], 400);

$memberID = value_to_string($body['memberID'] ?? '');
if ($memberID === '') json_response(false, '缺少會員編號', [], 400);

$value = get_booking_value();
if (value_to_string($value['memberID'] ?? '') !== $memberID) {
    json_response(false, '會員身分與訂票資料不一致，請重新登入或重新訂票', [], 403);
}

$required = ['memberID','traveldate','schedule','routeID','routedirection','routestain','routestafinish','fullticketvalue','halfticketvalue','orderprice'];
foreach ($required as $key) {
    if (!array_key_exists($key, $value) || value_to_string($value[$key]) === '') {
        json_response(false, "訂單資料不完整：{$key}", [], 400);
    }
}

$row = usp_row($conn, [
    'submitOrder',
    $memberID,
    value_to_string($value['traveldate']),
    time_to_string($value['schedule']),
    value_to_string($value['routeID']),
    value_to_string($value['routedirection']),
    value_to_string($value['routestain']),
    value_to_string($value['routestafinish']),
    (int)($value['fullticketvalue'] ?? 0),
    (int)($value['halfticketvalue'] ?? 0),
    (int)($value['orderprice'] ?? 0),
    value_to_string($value['_flow']['directionMode'] ?? 'in'),
    (int)($value['_flow']['startNo'] ?? $value['_flow']['fromNo'] ?? 0),
    (int)($value['_flow']['finishNo'] ?? $value['_flow']['toNo'] ?? 0),
    get_client_ip(),
    get_user_agent()
]);

$ok = (bool)($row['ok'] ?? false);
$status = (int)($row['status'] ?? ($ok ? 200 : 500));
$message = value_to_string($row['message'] ?? '');
$data = json_decode((string)($row['dataJson'] ?? '{}'), true);
if (!is_array($data)) $data = [];

if (!$ok) json_response(false, $message, $data, $status);

$value['orderID'] = value_to_string($data['orderID'] ?? '');
$value['orderstate'] = 'notpaying';
$value['paystate'] = 'notpaying';
$value['_flow'] = array_merge(is_array($value['_flow'] ?? null) ? $value['_flow'] : [], [
    'paymentID' => value_to_string($data['paymentID'] ?? ''),
    'currentStep' => 5,
    'submittedtime' => (new DateTimeImmutable('now', new DateTimeZone('Asia/Taipei')))->format('Y-m-d H:i:s')
]);

$_SESSION[AHPTTS_VALUE_KEY] = $value;

json_response(true, $message, $data);
?>