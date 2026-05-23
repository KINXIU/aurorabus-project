<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：APTSAHPTTBI.php
用途：APTSAHPTTBI 訂票系統訂單異動後台 API

支援 action：
- listOrders：僅查詢非歷史訂單 orderstate = notpaying / paid
- cancelOrder：後台取消未付 / 已付訂單，並同步校正座位數

重要規則：
1. 本模組只顯示非歷史訂單
2. 本模組只允許 notpaying / paid 訂單取消
3. 「篩選」欄位在前端代表下方資料排序依據，不是搜尋欄位切換
4. 排序欄位：
   - orderID：訂單編號
   - orderdate：訂購日期
   - traveldate：搭乘日期
5. 訂單取消與座位回補統一交由 dbo.usp_APTSAHPTTBI 處理
========================================================================== */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');
require_once __DIR__ . '/../../APTSauthguard.php';

/* --------------------------------------------------------------------------
[A] Response And Request Helpers
-------------------------------------------------------------------------- */

function json_response(bool $ok, string $message, array $data = [], int $status = 200): void
{
    http_response_code($status);
    echo json_encode([
        'ok' => $ok,
        'message' => $message,
        'data' => $data,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_payload(): array
{
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        return $_GET;
    }

    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);

    if (is_array($data)) {
        return $data;
    }

    return !empty($_POST) ? $_POST : [];
}

function sql_errors_array(): array
{
    if (!function_exists('sqlsrv_errors')) {
        return [];
    }

    $errors = sqlsrv_errors(SQLSRV_ERR_ERRORS);
    return is_array($errors) ? $errors : [];
}

function sql_error_message(string $fallback): string
{
    $errors = sql_errors_array();

    if (!empty($errors[0]['message'])) {
        return (string)$errors[0]['message'];
    }

    return $fallback;
}

function require_string(array $payload, string $key, string $message): string
{
    $value = trim((string)($payload[$key] ?? ''));

    if ($value === '') {
        json_response(false, $message, [], 400);
    }

    return $value;
}

function format_date_for_json(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('Y-m-d');
    }

    return substr((string)($value ?? ''), 0, 10);
}

function format_time_for_json(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }

    return substr((string)($value ?? ''), 0, 8);
}

/* --------------------------------------------------------------------------
[B] Database Connection
-------------------------------------------------------------------------- */

if (!function_exists('sqlsrv_connect')) {
    json_response(false, '伺服器未啟用 sqlsrv 擴充套件', [], 500);
}

$serverName = 'localhost\\SQLEXPRESS01';
$connectionOptions = [
    'Database' => 'AuroraBus',
    'CharacterSet' => 'UTF-8',
    'Encrypt' => false,
    'TrustServerCertificate' => true,
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    json_response(false, '資料庫連線失敗', ['errors' => sql_errors_array()], 500);
}

/* --------------------------------------------------------------------------
[C] SQL Helpers
-------------------------------------------------------------------------- */

function fetch_all($conn, string $sql, array $params = []): array
{
    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        json_response(false, sql_error_message('資料查詢失敗'), ['errors' => sql_errors_array()], 500);
    }

    $rows = [];

    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $rows[] = $row;
    }

    sqlsrv_free_stmt($stmt);
    return $rows;
}

function fetch_one($conn, string $sql, array $params = []): ?array
{
    $rows = fetch_all($conn, $sql, $params);
    return $rows[0] ?? null;
}

function exec_stmt_or_throw($conn, string $sql, array $params = []): int
{
    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        throw new RuntimeException(sql_error_message('資料異動失敗'));
    }

    $affected = sqlsrv_rows_affected($stmt);
    sqlsrv_free_stmt($stmt);

    return is_int($affected) ? $affected : 0;
}

function call_ahpttbi_usp($conn, array $args): array
{
    $stmt = sqlsrv_query(
        $conn,
        "EXEC dbo.usp_APTSAHPTTBI
            @Action = ?,
            @Keyword = ?,
            @Orderstate = ?,
            @SortBy = ?,
            @DateFrom = ?,
            @DateTo = ?,
            @OrderID = ?",
        [
            $args['action'] ?? null,
            $args['keyword'] ?? null,
            $args['orderstate'] ?? null,
            $args['sortBy'] ?? null,
            $args['dateFrom'] ?? null,
            $args['dateTo'] ?? null,
            $args['orderID'] ?? null,
        ]
    );

    if ($stmt === false) {
        json_response(false, sql_error_message('訂單資料庫程序執行失敗'), ['errors' => sql_errors_array()], 500);
    }

    $rows = [];
    while (($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) !== null) {
        if ($row === false) {
            json_response(false, '訂單資料讀取失敗', ['errors' => sql_errors_array()], 500);
        }
        $rows[] = $row;
    }

    sqlsrv_free_stmt($stmt);
    return $rows;
}

function call_ahpttbi_usp_one($conn, array $args): ?array
{
    $rows = call_ahpttbi_usp($conn, $args);
    return $rows[0] ?? null;
}

/* --------------------------------------------------------------------------
[D] Business Helpers
-------------------------------------------------------------------------- */

function normalize_order_row(array $row): array
{
    $orderstate = strtolower(trim((string)($row['orderstate'] ?? '')));

    return [
        'id' => (int)($row['id'] ?? 0),
        'orderID' => trim((string)($row['orderID'] ?? '')),
        'memberID' => trim((string)($row['memberID'] ?? '')),
        'paymentID' => trim((string)($row['paymentID'] ?? '')),

        'orderdate' => format_date_for_json($row['orderdate'] ?? ''),
        'traveldate' => format_date_for_json($row['traveldate'] ?? ''),
        'schedule' => format_time_for_json($row['schedule'] ?? ''),

        'routeID' => trim((string)($row['routeID'] ?? '')),
        'routename' => trim((string)($row['routename'] ?? '')),
        'routedirection' => trim((string)($row['routedirection'] ?? '')),
        'routestain' => trim((string)($row['routestain'] ?? '')),
        'routestafinish' => trim((string)($row['routestafinish'] ?? '')),

        'fullticketvalue' => (int)($row['fullticketvalue'] ?? 0),
        'halfticketvalue' => (int)($row['halfticketvalue'] ?? 0),
        'orderprice' => (int)($row['orderprice'] ?? 0),

        'orderstate' => $orderstate,
        'paystate' => strtolower(trim((string)($row['paystate'] ?? ''))),

        'canCancel' => in_array($orderstate, ['notpaying', 'paid'], true),
    ];
}

/* --------------------------------------------------------------------------
[E] Main Actions
-------------------------------------------------------------------------- */

try {
    $payload = read_payload();
    $action = trim((string)($payload['action'] ?? 'listOrders'));

    if ($action === 'listOrders') {
        apts_require_backend_guard(['A', 'B']);

        $filters = is_array($payload['filters'] ?? null) ? $payload['filters'] : [];

        $keyword = trim((string)($filters['keyword'] ?? ''));
        $orderstateFilter = trim((string)($filters['orderstate'] ?? ''));
        $sortBy = trim((string)($filters['sortBy'] ?? 'orderID'));
        $dateFrom = trim((string)($filters['dateFrom'] ?? ''));
        $dateTo = trim((string)($filters['dateTo'] ?? ''));

        if (!in_array($sortBy, ['orderID', 'orderdate', 'traveldate'], true)) {
            json_response(false, '篩選排序條件不正確', [], 400);
        }

        if ($orderstateFilter !== '' && !in_array($orderstateFilter, ['notpaying', 'paid'], true)) {
            json_response(false, '訂單狀態僅能查詢未付或已付', [], 400);
        }

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            json_response(false, '起始日期不可大於結束日期', [], 400);
        }

        $rows = call_ahpttbi_usp($conn, [
            'action' => 'listOrders',
            'keyword' => $keyword,
            'orderstate' => $orderstateFilter,
            'sortBy' => $sortBy,
            'dateFrom' => $dateFrom !== '' ? $dateFrom : null,
            'dateTo' => $dateTo !== '' ? $dateTo : null,
        ]);
        $orders = array_map('normalize_order_row', $rows);

        json_response(true, '訂單資料查詢完成', [
            'orders' => $orders,
            'total' => count($orders),
            'sortBy' => $sortBy,
        ]);
    }

    if ($action === 'cancelOrder') {
        apts_require_backend_guard(['A', 'B']);

        $orderID = require_string($payload, 'orderID', '缺少訂單編號');
        $row = call_ahpttbi_usp_one($conn, [
            'action' => 'cancelOrder',
            'orderID' => $orderID,
        ]);

        if (!$row) {
            json_response(false, '訂單取消程序未回傳結果', [], 500);
        }

        $ok = filter_var($row['ok'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($ok === null) {
            $ok = (int)($row['ok'] ?? 0) === 1;
        }

        $status = (int)($row['status'] ?? ($ok ? 200 : 400));
        json_response($ok, (string)($row['message'] ?? ($ok ? '訂單已取消' : '訂單取消失敗')), [], $status);
    }

    json_response(false, '未知 action', [], 400);
} catch (Throwable $e) {
    json_response(false, $e->getMessage(), ['errors' => sql_errors_array()], 500);
} finally {
    if (isset($conn) && $conn) {
        sqlsrv_close($conn);
    }
}
?>
