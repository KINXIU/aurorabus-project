<?php
/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSbookingvalue.php
用途：AHPTTS 訂票流程暫存資料

目前支援：
- saveStep2：暫存第 2 步路線、方向、日期
- saveStep3：暫存第 3 步起站、訖站、時刻
- saveStep4：暫存第 4 步票種、票數與金額
- getCurrent：讀取目前暫存 value
- resetValue：清除目前暫存 value

核心原則：
- value.php 負責暫存第 2～4 步輸入值
- 暫存欄位命名參照訂單表欄位
- 暫存資料由本檔自行存放於 session
- 本檔不建立正式訂單
- 本檔不產生 orderID
- 本檔不 INSERT 訂單表
- 正式寫入訂單由第 5 步 AHPTTBC.php 處理
========================================================================== */

declare(strict_types=1);

session_start();

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');

const AHPTTS_VALUE_KEY = 'AHPTTS_BOOKING_VALUE';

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

function normalize_date_value(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('Y-m-d');
    }

    $s = trim((string)($value ?? ''));

    if ($s === '') {
        return '';
    }

    try {
        return (new DateTimeImmutable($s))->format('Y-m-d');
    } catch (Throwable $e) {
        return '';
    }
}

function normalize_time_value(mixed $value): string
{
    if ($value instanceof DateTimeInterface) {
        return $value->format('H:i:s');
    }

    $s = trim((string)($value ?? ''));

    if ($s === '') {
        return '';
    }

    try {
        return (new DateTimeImmutable($s))->format('H:i:s');
    } catch (Throwable $e) {
        return $s;
    }
}

function decode_data_json(mixed $dataJson): array
{
    if (is_array($dataJson)) {
        return $dataJson;
    }

    $text = trim((string)($dataJson ?? ''));

    if ($text === '') {
        return [];
    }

    $decoded = json_decode($text, true);

    return is_array($decoded) ? $decoded : [];
}

/* ========================================================================== */
/* [B 資料庫連線]                                                            */
/* ========================================================================== */

$serverName = "localhost\\SQLEXPRESS01";

$connectionOptions = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionOptions);

if ($conn === false) {
    json_response(false, '資料庫連線失敗', [
        'errors' => sql_errors_array()
    ], 500);
}

/* ========================================================================== */
/* [C 暫存結構]                                                              */
/* ========================================================================== */

function get_order_table_columns($conn): array
{
    $sql = "
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_NAME = N'訂單表'
        ORDER BY ORDINAL_POSITION
    ";

    $stmt = sqlsrv_query($conn, $sql);

    if ($stmt === false) {
        return [
            'orderID',
            'memberID',
            'orderdate',
            'traveldate',
            'schedule',
            'routeID',
            'routedirection',
            'routestain',
            'routestafinish',
            'fullticketvalue',
            'halfticketvalue',
            'orderprice',
            'orderstate',
            'paystate'
        ];
    }

    $columns = [];

    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $name = trim((string)($row['COLUMN_NAME'] ?? ''));

        if ($name !== '' && $name !== 'id') {
            $columns[] = $name;
        }
    }

    return $columns;
}

function default_order_like_value(array $columns): array
{
    $today = new DateTimeImmutable('today', new DateTimeZone('Asia/Taipei'));

    $defaultMap = [
        'orderID' => '',
        'memberID' => '',
        'orderdate' => $today->format('Y-m-d'),
        'traveldate' => '',
        'schedule' => '',
        'routeID' => '',
        'routedirection' => '',
        'routestain' => '',
        'routestafinish' => '',
        'fullticketvalue' => 0,
        'halfticketvalue' => 0,
        'orderprice' => 0,
        'orderstate' => 'draft',
        'paystate' => 'notpaying'
    ];

    $value = [];

    foreach ($columns as $column) {
        $value[$column] = $defaultMap[$column] ?? '';
    }

    if (!isset($value['orderstate'])) {
        $value['orderstate'] = 'draft';
    }

    if (!isset($value['paystate'])) {
        $value['paystate'] = 'notpaying';
    }

    return $value;
}

function get_current_value(array $columns): array
{
    $base = default_order_like_value($columns);

    if (!isset($_SESSION[AHPTTS_VALUE_KEY]) || !is_array($_SESSION[AHPTTS_VALUE_KEY])) {
        $_SESSION[AHPTTS_VALUE_KEY] = $base;
    }

    return array_merge($base, $_SESSION[AHPTTS_VALUE_KEY]);
}

function save_current_value(array $value): void
{
    $_SESSION[AHPTTS_VALUE_KEY] = $value;
}

/* ========================================================================== */
/* [D USP 呼叫]                                                              */
/* ========================================================================== */

function call_usp_bookingvalue_save_step2($conn, array $body): array
{
    $sql = "{CALL dbo.usp_AHPTTSbookingvalue(?, ?, ?, ?, ?, ?)}";

    $action = 'saveStep2';
    $memberID = trim((string)($body['memberID'] ?? ''));
    $routeID = trim((string)($body['routeID'] ?? ''));
    $directionMode = trim((string)($body['directionMode'] ?? 'in'));
    $clientDirection = trim((string)($body['routedirection'] ?? ''));
    $traveldate = normalize_date_value($body['traveldate'] ?? '');

    $params = [
        $action,
        $memberID,
        $routeID,
        $directionMode,
        $clientDirection,
        $traveldate === '' ? null : $traveldate
    ];

    $stmt = sqlsrv_query($conn, $sql, $params);

    if ($stmt === false) {
        json_response(false, 'AHPTTSbookingvalue USP 執行失敗', [
            'errors' => sql_errors_array()
        ], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    if (!$row) {
        json_response(false, 'AHPTTSbookingvalue USP 無回傳資料', [], 500);
    }

    $ok = (bool)($row['ok'] ?? false);
    $status = (int)($row['status'] ?? ($ok ? 200 : 500));
    $message = trim((string)($row['message'] ?? ($ok ? '資料已暫存' : '資料暫存失敗')));
    $data = decode_data_json($row['dataJson'] ?? '{}');

    if (!$ok) {
        json_response(false, $message, $data, $status);
    }

    return [
        'message' => $message,
        'data' => $data,
        'status' => $status
    ];
}

/* ========================================================================== */
/* [E Action 分流]                                                           */
/* ========================================================================== */

$body = read_json_body();
$action = trim((string)($body['action'] ?? ''));
$orderColumns = get_order_table_columns($conn);

if ($action === '') {
    json_response(false, '缺少 action', [], 400);
}

/* --------------------------------------------------------------------------
   getCurrent
   -------------------------------------------------------------------------- */

if ($action === 'getCurrent') {
    $value = get_current_value($orderColumns);

    json_response(true, '目前訂票暫存資料讀取成功', [
        'columns' => $orderColumns,
        'value' => $value
    ]);
}

/* --------------------------------------------------------------------------
   resetValue
   -------------------------------------------------------------------------- */

if ($action === 'resetValue') {
    unset($_SESSION[AHPTTS_VALUE_KEY]);

    json_response(true, '訂票暫存資料已清除', [
        'columns' => $orderColumns,
        'value' => default_order_like_value($orderColumns)
    ]);
}

/* --------------------------------------------------------------------------
   saveStep2：呼叫 USP
   -------------------------------------------------------------------------- */

if ($action === 'saveStep2') {
    $result = call_usp_bookingvalue_save_step2($conn, $body);
    $data = $result['data'];

    $value = $data['value'] ?? null;

    if (!is_array($value)) {
        json_response(false, 'USP 回傳第 2 步暫存格式錯誤', [
            'raw' => $data
        ], 500);
    }

    save_current_value($value);

    json_response(true, $result['message'], [
        'columns' => $orderColumns,
        'value' => $value,
        'saved' => $data['saved'] ?? $value
    ]);
}

/* --------------------------------------------------------------------------
   saveStep3：暫存起訖站與時刻
   -------------------------------------------------------------------------- */

if ($action === 'saveStep3') {
    $value = get_current_value($orderColumns);

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));

    if ($memberID === '' || $routeID === '' || $routedirection === '' || $traveldate === '') {
        json_response(false, '尚未完成第 2 步資料，請先選擇路線、方向與日期', [], 400);
    }

    $startNo = (int)($body['startNo'] ?? $body['fromNo'] ?? 0);
    $finishNo = (int)($body['finishNo'] ?? $body['toNo'] ?? 0);
    $routestain = trim((string)($body['routestain'] ?? ''));
    $routestafinish = trim((string)($body['routestafinish'] ?? ''));
    $schedule = normalize_time_value($body['schedule'] ?? '');

    if ($startNo <= 0 || $finishNo <= $startNo) {
        json_response(false, '起訖站點格式錯誤', [], 400);
    }

    if ($routestain === '' || $routestafinish === '') {
        json_response(false, '請選擇起訖站點', [], 400);
    }

    if ($schedule === '') {
        json_response(false, '請選擇可預訂時刻', [], 400);
    }

    $value['routestain'] = $routestain;
    $value['routestafinish'] = $routestafinish;
    $value['schedule'] = $schedule;

    $value['fullticketvalue'] = 0;
    $value['halfticketvalue'] = 0;
    $value['orderprice'] = 0;
    $value['orderstate'] = 'draft';
    $value['paystate'] = 'notpaying';

    if (!isset($value['_flow']) || !is_array($value['_flow'])) {
        $value['_flow'] = [];
    }

    $value['_flow']['currentStep'] = 3;
    $value['_flow']['startNo'] = $startNo;
    $value['_flow']['finishNo'] = $finishNo;
    $value['_flow']['updatedtime'] = date('Y-m-d H:i:s');

    save_current_value($value);

    json_response(true, '第 3 步資料已暫存', [
        'columns' => $orderColumns,
        'value' => $value,
        'saved' => [
            'memberID' => $memberID,
            'routeID' => $routeID,
            'routedirection' => $routedirection,
            'traveldate' => $traveldate,
            'routestain' => $routestain,
            'routestafinish' => $routestafinish,
            'startNo' => $startNo,
            'finishNo' => $finishNo,
            'schedule' => $schedule
        ]
    ]);
}

/* --------------------------------------------------------------------------
   saveStep4：暫存票種票數與金額
   -------------------------------------------------------------------------- */

if ($action === 'saveStep4') {
    $value = get_current_value($orderColumns);

    $memberID = trim((string)($value['memberID'] ?? ''));
    $routeID = trim((string)($value['routeID'] ?? ''));
    $routedirection = trim((string)($value['routedirection'] ?? ''));
    $traveldate = trim((string)($value['traveldate'] ?? ''));
    $routestain = trim((string)($value['routestain'] ?? ''));
    $routestafinish = trim((string)($value['routestafinish'] ?? ''));
    $schedule = trim((string)($value['schedule'] ?? ''));

    if (
        $memberID === '' ||
        $routeID === '' ||
        $routedirection === '' ||
        $traveldate === '' ||
        $routestain === '' ||
        $routestafinish === '' ||
        $schedule === ''
    ) {
        json_response(false, '尚未完成第 3 步資料，請先選擇起訖站點與時刻', [], 400);
    }

    $fullticketvalue = (int)($body['fullticketvalue'] ?? 0);
    $halfticketvalue = (int)($body['halfticketvalue'] ?? 0);
    $fullticketfare = (int)($body['fullticketfare'] ?? 0);
    $halfticketfare = (int)($body['halfticketfare'] ?? 0);
    $orderprice = (int)($body['orderprice'] ?? 0);

    $tickettotalvalue = $fullticketvalue + $halfticketvalue;

    if ($fullticketvalue < 0 || $halfticketvalue < 0) {
        json_response(false, '票數不可小於 0', [], 400);
    }

    if ($tickettotalvalue < 1) {
        json_response(false, '全票與半票合計至少需選擇 1 張', [], 400);
    }

    if ($tickettotalvalue > 6) {
        json_response(false, '每筆訂單最多只能購買 6 張票', [], 400);
    }

    if ($fullticketfare < 0 || $halfticketfare < 0 || $orderprice <= 0) {
        json_response(false, '票價或總金額格式錯誤', [], 400);
    }

    $serverOrderPrice = ($fullticketvalue * $fullticketfare) + ($halfticketvalue * $halfticketfare);

    if ($serverOrderPrice !== $orderprice) {
        json_response(false, '總金額驗算失敗，請重新選擇票數', [
            'serverOrderPrice' => $serverOrderPrice,
            'clientOrderPrice' => $orderprice
        ], 400);
    }

    $value['fullticketvalue'] = $fullticketvalue;
    $value['halfticketvalue'] = $halfticketvalue;
    $value['orderprice'] = $serverOrderPrice;
    $value['orderstate'] = 'draft';
    $value['paystate'] = 'notpaying';

    if (!isset($value['_flow']) || !is_array($value['_flow'])) {
        $value['_flow'] = [];
    }

    $value['_flow']['currentStep'] = 4;
    $value['_flow']['fullticketfare'] = $fullticketfare;
    $value['_flow']['halfticketfare'] = $halfticketfare;
    $value['_flow']['tickettotalvalue'] = $tickettotalvalue;
    $value['_flow']['updatedtime'] = date('Y-m-d H:i:s');

    save_current_value($value);

    json_response(true, '第 4 步票種票數已暫存', [
        'columns' => $orderColumns,
        'value' => $value,
        'saved' => [
            'memberID' => $memberID,
            'fullticketvalue' => $fullticketvalue,
            'halfticketvalue' => $halfticketvalue,
            'fullticketfare' => $fullticketfare,
            'halfticketfare' => $halfticketfare,
            'tickettotalvalue' => $tickettotalvalue,
            'orderprice' => $serverOrderPrice
        ]
    ]);
}

json_response(false, '不支援的 action', [], 400);
?>