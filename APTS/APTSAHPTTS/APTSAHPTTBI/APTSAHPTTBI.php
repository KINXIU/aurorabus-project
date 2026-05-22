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
5. 異動訂單表 / 座位表前會設定 AuroraBusWriteScope = USP 通行證
========================================================================== */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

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

function set_write_scope($conn, ?string $value): void
{
    $stmt = sqlsrv_query(
        $conn,
        "EXEC sys.sp_set_session_context
            @key = N'AuroraBusWriteScope',
            @value = ?,
            @read_only = 0",
        [$value]
    );

    if ($stmt === false) {
        throw new RuntimeException(sql_error_message('系統授權通行證設定失敗'));
    }

    sqlsrv_free_stmt($stmt);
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

function get_order_for_action($conn, string $orderID): ?array
{
    return fetch_one($conn, "
        SELECT TOP 1
            o.id,
            o.orderID,
            o.memberID,
            CONVERT(varchar(10), o.orderdate, 23) AS orderdate,
            CONVERT(varchar(10), o.traveldate, 23) AS traveldate,
            CONVERT(varchar(8), o.schedule, 108) AS schedule,
            o.routeID,
            o.routedirection,
            o.routestain,
            o.routestafinish,
            ISNULL(o.fullticketvalue, 0) AS fullticketvalue,
            ISNULL(o.halfticketvalue, 0) AS halfticketvalue,
            o.orderprice,
            ISNULL(o.orderstate, '') AS orderstate,
            ISNULL(o.paystate, '') AS paystate
        FROM dbo.[訂單表] o
        WHERE RTRIM(o.orderID) = RTRIM(?)
        ORDER BY o.id DESC
    ", [$orderID]);
}

function get_paid_ordered_count($conn, array $order): int
{
    $row = fetch_one($conn, "
        SELECT
            ISNULL(SUM(
                ISNULL(fullticketvalue, 0) + ISNULL(halfticketvalue, 0)
            ), 0) AS paidOrderedCount
        FROM dbo.[訂單表]
        WHERE RTRIM(routeID) = RTRIM(?)
          AND RTRIM(routedirection) = RTRIM(?)
          AND traveldate = CONVERT(date, ?)
          AND schedule = CONVERT(time, ?)
          AND orderstate = 'paid'
    ", [
        trim((string)$order['routeID']),
        trim((string)$order['routedirection']),
        format_date_for_json($order['traveldate']),
        format_time_for_json($order['schedule']),
    ]);

    return (int)($row['paidOrderedCount'] ?? 0);
}

function recalc_seat_for_order($conn, array $order): void
{
    $paidOrderedCount = get_paid_ordered_count($conn, $order);

    $seat = fetch_one($conn, "
        SELECT TOP 1
            id,
            seatlimit
        FROM dbo.[座位表]
        WHERE RTRIM(routeID) = RTRIM(?)
          AND RTRIM(routedirection) = RTRIM(?)
          AND [date] = CONVERT(date, ?)
          AND schedule = CONVERT(time, ?)
        ORDER BY id DESC
    ", [
        trim((string)$order['routeID']),
        trim((string)$order['routedirection']),
        format_date_for_json($order['traveldate']),
        format_time_for_json($order['schedule']),
    ]);

    if (!$seat) {
        return;
    }

    $seatLimit = (int)($seat['seatlimit'] ?? 0);
    $seatRemain = $seatLimit - $paidOrderedCount;

    if ($seatRemain < 0) {
        throw new RuntimeException('座位資料異常：已付款訂票數大於座位上限');
    }

    exec_stmt_or_throw($conn, "
        UPDATE dbo.[座位表]
        SET
            seatordered = ?,
            seatremain = ?
        WHERE id = ?
    ", [
        $paidOrderedCount,
        $seatRemain,
        (int)$seat['id'],
    ]);
}

/* --------------------------------------------------------------------------
[E] Main Actions
-------------------------------------------------------------------------- */

try {
    $payload = read_payload();
    $action = trim((string)($payload['action'] ?? 'listOrders'));

    if ($action === 'listOrders') {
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

        $where = [
            "o.orderstate IN ('notpaying', 'paid')"
        ];

        $params = [];

        if ($orderstateFilter !== '') {
            $where[] = "o.orderstate = ?";
            $params[] = $orderstateFilter;
        }

        if ($keyword !== '') {
            $like = '%' . $keyword . '%';

            $where[] = "(
                o.orderID LIKE ?
                OR ISNULL(p.paymentID, '') LIKE ?
                OR o.memberID LIKE ?
                OR o.routeID LIKE ?
                OR ISNULL(r.routename, N'') LIKE ?
                OR ISNULL(o.routedirection, N'') LIKE ?
                OR ISNULL(o.routestain, N'') LIKE ?
                OR ISNULL(o.routestafinish, N'') LIKE ?
            )";

            array_push(
                $params,
                $like,
                $like,
                $like,
                $like,
                $like,
                $like,
                $like,
                $like
            );
        }

        /*
          日期區間邏輯：
          - 篩選 = orderdate：日期區間套用訂購日期
          - 篩選 = traveldate：日期區間套用搭乘日期
          - 篩選 = orderID：日期區間不套用，僅作訂單編號排序
        */
        if ($sortBy === 'orderdate') {
            if ($dateFrom !== '') {
                $where[] = "o.orderdate >= CONVERT(date, ?)";
                $params[] = $dateFrom;
            }

            if ($dateTo !== '') {
                $where[] = "o.orderdate <= CONVERT(date, ?)";
                $params[] = $dateTo;
            }
        }

        if ($sortBy === 'traveldate') {
            if ($dateFrom !== '') {
                $where[] = "o.traveldate >= CONVERT(date, ?)";
                $params[] = $dateFrom;
            }

            if ($dateTo !== '') {
                $where[] = "o.traveldate <= CONVERT(date, ?)";
                $params[] = $dateTo;
            }
        }

        $whereSql = 'WHERE ' . implode(' AND ', array_map(
            static fn(string $w): string => '(' . $w . ')',
            $where
        ));

        /*
          排序邏輯：
          這裡不用 CASE WHEN ?，改成 switch，避免排序欄位混淆
          - 訂單編號：由小到大
          - 訂購日期：由新到舊
          - 搭乘日期：由新到舊，若同日再依班次由晚到早
        */
        switch ($sortBy) {
            case 'orderdate':
                $orderBySql = "o.orderdate ASC, o.id ASC";
                break;

            case 'traveldate':
                $orderBySql = "o.traveldate ASC, o.schedule ASC, o.id ASC";
                break;

            case 'orderID':
            default:
                $orderBySql = "
                    CASE
                        WHEN TRY_CONVERT(bigint, o.orderID) IS NULL THEN 1
                        ELSE 0
                    END ASC,
                    TRY_CONVERT(bigint, o.orderID) ASC,
                    o.orderID ASC,
                    o.id ASC
                ";
                break;
        }

        $sql = "
            SELECT TOP 300
                o.id,
                o.orderID,
                o.memberID,
                p.paymentID,
                CONVERT(varchar(10), o.orderdate, 23) AS orderdate,
                CONVERT(varchar(10), o.traveldate, 23) AS traveldate,
                CONVERT(varchar(8), o.schedule, 108) AS schedule,
                o.routeID,
                ISNULL(r.routename, '') AS routename,
                o.routedirection,
                o.routestain,
                o.routestafinish,
                ISNULL(o.fullticketvalue, 0) AS fullticketvalue,
                ISNULL(o.halfticketvalue, 0) AS halfticketvalue,
                o.orderprice,
                ISNULL(o.orderstate, '') AS orderstate,
                ISNULL(p.paystate, o.paystate) AS paystate
            FROM dbo.[訂單表] o
            LEFT JOIN dbo.[付款資料表] p
                ON RTRIM(p.orderID) = RTRIM(o.orderID)
               AND RTRIM(p.memberID) = RTRIM(o.memberID)
            LEFT JOIN dbo.[路線資料集] r
                ON RTRIM(r.routeID) = RTRIM(o.routeID)
            {$whereSql}
            ORDER BY {$orderBySql}
        ";

        $rows = fetch_all($conn, $sql, $params);
        $orders = array_map('normalize_order_row', $rows);

        json_response(true, '訂單資料查詢完成', [
            'orders' => $orders,
            'total' => count($orders),
            'sortBy' => $sortBy,
        ]);
    }

    if ($action === 'cancelOrder') {
        $orderID = require_string($payload, 'orderID', '缺少訂單編號');
        $order = get_order_for_action($conn, $orderID);

        if (!$order) {
            json_response(false, '查無此訂單，無法取消', [], 404);
        }

        $orderstate = strtolower(trim((string)($order['orderstate'] ?? '')));

        if (!in_array($orderstate, ['notpaying', 'paid'], true)) {
            json_response(false, '僅未付與已付訂單可以取消', [], 400);
        }

        if (!sqlsrv_begin_transaction($conn)) {
            json_response(false, '交易啟動失敗', ['errors' => sql_errors_array()], 500);
        }

        try {
            set_write_scope($conn, 'USP');

            $affected = exec_stmt_or_throw($conn, "
                UPDATE dbo.[訂單表]
                SET
                    orderstate = 'cancelled',
                    paystate = CASE
                        WHEN ISNULL(paystate, '') = 'success' THEN 'success'
                        ELSE paystate
                    END
                WHERE RTRIM(orderID) = RTRIM(?)
                  AND orderstate IN ('notpaying', 'paid')
            ", [$orderID]);

            if ($affected <= 0) {
                throw new RuntimeException('訂單狀態未更新，可能已被其他流程異動');
            }

            recalc_seat_for_order($conn, $order);

            sqlsrv_commit($conn);
            set_write_scope($conn, null);

            json_response(true, '訂單已取消，座位數已同步校正');
        } catch (Throwable $e) {
            sqlsrv_rollback($conn);

            try {
                set_write_scope($conn, null);
            } catch (Throwable) {
                // 清除通行證失敗時，不覆蓋原本錯誤
            }

            json_response(false, $e->getMessage(), ['errors' => sql_errors_array()], 400);
        }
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
