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

function value_to_string(mixed $value, string $format = 'Y-m-d'): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format($format);
    }

    return trim((string)($value ?? ''));
}

function time_to_string(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }

    return trim((string)($value ?? ''));
}

/* ==========================================================================
[B 資料庫連線]
========================================================================== */

$serverName = "localhost\\SQLEXPRESS01";

$connectionOptions = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    json_response(false, '資料庫連線失敗', ['errors' => sql_errors_array()], 500);
}

/* ==========================================================================
[C 查詢付款結果]
========================================================================== */

function get_payment_result($conn, string $memberID, string $orderID, string $paymentID): array
{
    $sql = "
        SELECT TOP 1
            o.orderID,
            o.memberID,
            o.orderdate,
            o.traveldate,
            o.schedule,
            o.routeID,
            r.routename,
            o.routedirection,
            o.routestain,
            o.routestafinish,
            o.fullticketvalue,
            o.halfticketvalue,
            o.orderprice,
            o.orderstate,
            o.paystate AS orderPayState,

            p.paymentID,
            p.membergmail,
            p.paystate AS paymentPayState,
            p.cardlast4,
            p.createdtime AS paymentCreatedTime,
            p.paidtime,
            p.verifiedresult AS paymentVerifiedResult,
            p.failreason AS paymentFailReason,

            t.tokenstate,
            t.createdtime AS tokenCreatedTime,
            t.expiredtime,
            t.usedtime,
            t.verifiedresult AS tokenVerifiedResult,
            t.failreason AS tokenFailReason
        FROM dbo.[訂單表] o
        INNER JOIN dbo.[付款資料表] p
            ON RTRIM(p.orderID) = RTRIM(o.orderID)
           AND RTRIM(p.memberID) = RTRIM(o.memberID)
        OUTER APPLY (
            SELECT TOP 1
                tokenstate,
                createdtime,
                expiredtime,
                usedtime,
                verifiedresult,
                failreason
            FROM dbo.[付款驗證token] t
            WHERE RTRIM(t.paymentID) = RTRIM(p.paymentID)
              AND RTRIM(t.orderID) = RTRIM(o.orderID)
              AND RTRIM(t.memberID) = RTRIM(o.memberID)
            ORDER BY t.createdtime DESC
        ) t
        LEFT JOIN dbo.[路線資料集] r
            ON RTRIM(r.routeID) = RTRIM(o.routeID)
        WHERE RTRIM(o.orderID) = RTRIM(?)
          AND RTRIM(p.paymentID) = RTRIM(?)
          AND RTRIM(o.memberID) = RTRIM(?)
    ";

    $stmt = sqlsrv_query($conn, $sql, [$orderID, $paymentID, $memberID]);

    if ($stmt === false) {
        json_response(false, '付款結果查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    if (!$row) {
        json_response(false, '查無付款結果資料', [], 404);
    }

    $orderstate = value_to_string($row['orderstate'] ?? '');
    $orderPayState = value_to_string($row['orderPayState'] ?? '');
    $paymentPayState = value_to_string($row['paymentPayState'] ?? '');
    $paymentVerifiedResult = value_to_string($row['paymentVerifiedResult'] ?? '');
    $tokenstate = value_to_string($row['tokenstate'] ?? '');
    $tokenVerifiedResult = value_to_string($row['tokenVerifiedResult'] ?? '');

    $orderSuccess = ($orderstate === 'paid' && $orderPayState === 'success');
    $paymentSuccess = ($paymentPayState === 'success' && $paymentVerifiedResult === 'success');
    $tokenSuccess = ($tokenstate === 'used' && $tokenVerifiedResult === 'success');

    $finalResult = ($orderSuccess && $paymentSuccess && $tokenSuccess)
        ? 'success'
        : 'failed';

    $failreason = '';

    if ($finalResult !== 'success') {
        $failreason = value_to_string($row['paymentFailReason'] ?? '');

        if ($failreason === '') {
            $failreason = value_to_string($row['tokenFailReason'] ?? '');
        }

        if ($failreason === '') {
            $failreason = '付款狀態未完全成功';
        }
    }

    return [
        'finalResult' => $finalResult,

        'orderID' => value_to_string($row['orderID'] ?? ''),
        'paymentID' => value_to_string($row['paymentID'] ?? ''),
        'memberID' => value_to_string($row['memberID'] ?? ''),
        'membergmail' => value_to_string($row['membergmail'] ?? ''),

        'orderdate' => value_to_string($row['orderdate'] ?? ''),
        'traveldate' => value_to_string($row['traveldate'] ?? ''),
        'schedule' => time_to_string($row['schedule'] ?? ''),

        'routeID' => value_to_string($row['routeID'] ?? ''),
        'routename' => value_to_string($row['routename'] ?? ''),
        'routedirection' => value_to_string($row['routedirection'] ?? ''),
        'routestain' => value_to_string($row['routestain'] ?? ''),
        'routestafinish' => value_to_string($row['routestafinish'] ?? ''),

        'fullticketvalue' => (int)($row['fullticketvalue'] ?? 0),
        'halfticketvalue' => (int)($row['halfticketvalue'] ?? 0),
        'orderprice' => (int)($row['orderprice'] ?? 0),

        'orderstate' => $orderstate,
        'orderPayState' => $orderPayState,
        'paymentPayState' => $paymentPayState,
        'paymentVerifiedResult' => $paymentVerifiedResult,
        'tokenstate' => $tokenstate,
        'tokenVerifiedResult' => $tokenVerifiedResult,

        'cardlast4' => value_to_string($row['cardlast4'] ?? ''),
        'paidtime' => value_to_string($row['paidtime'] ?? '', 'Y-m-d H:i:s'),
        'usedtime' => value_to_string($row['usedtime'] ?? '', 'Y-m-d H:i:s'),
        'failreason' => $failreason,

        'checks' => [
            'orderSuccess' => $orderSuccess,
            'paymentSuccess' => $paymentSuccess,
            'tokenSuccess' => $tokenSuccess
        ]
    ];
}

/* ==========================================================================
[D action 分流]
========================================================================== */

$body = read_json_body();
$action = value_to_string($body['action'] ?? '');

if ($action !== 'getPaymentResult') {
    json_response(false, '不支援的 action', [], 400);
}

$memberID = value_to_string($body['memberID'] ?? '');
$orderID = value_to_string($body['orderID'] ?? '');
$paymentID = value_to_string($body['paymentID'] ?? '');

if ($memberID === '' || $orderID === '' || $paymentID === '') {
    json_response(false, '缺少會員編號、訂單編號或付款編號', [], 400);
}

$result = get_payment_result($conn, $memberID, $orderID, $paymentID);

json_response(true, '付款結果查詢完成', $result);