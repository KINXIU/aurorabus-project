<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Taipei');
require_once __DIR__ . '/APTSauthguard.php';

const APTS_EMPLOYEE_POWER_TEXT = [
    'A' => '可編輯後臺全部資料',
    'B' => '可編輯帳戶權限以外之後臺資料',
    'C' => '可編輯公開文件、公開資料',
    'D' => '停權，不得登入或進入系統',
];

function aptsRespond($success, $message, $employee = null, $statusCode = 200)
{
    http_response_code($statusCode);
    echo json_encode([
        'success' => (bool)$success,
        'message' => $message,
        'employee' => $employee,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

function aptsRequestData()
{
    $data = [];

    $raw = file_get_contents('php://input');
    if (is_string($raw) && trim($raw) !== '') {
        $json = json_decode($raw, true);
        if (is_array($json)) {
            $data = $json;
        }
    }

    if ($_POST) {
        $data = array_merge($data, $_POST);
    }

    if ($_GET) {
        $data = array_merge($data, $_GET);
    }

    return $data;
}

function aptsCleanText($value)
{
    return trim((string)($value ?? ''));
}

function aptsReadEmployeeID($data)
{
    $keys = ['employeeID', 'id', 'ID', 'employeeId', 'account'];

    foreach ($keys as $key) {
        if (isset($data[$key]) && aptsCleanText($data[$key]) !== '') {
            return aptsCleanText($data[$key]);
        }
    }

    if (isset($data['employee']) && is_array($data['employee'])) {
        foreach ($keys as $key) {
            if (isset($data['employee'][$key]) && aptsCleanText($data['employee'][$key]) !== '') {
                return aptsCleanText($data['employee'][$key]);
            }
        }
    }

    return '';
}

function aptsPowerText($code)
{
    $code = strtoupper(aptsCleanText($code));
    return APTS_EMPLOYEE_POWER_TEXT[$code] ?? '未知權限';
}

function aptsEmployeePayload($row)
{
    $powerCode = strtoupper(aptsCleanText($row['powerCode'] ?? ''));

    return [
        'id' => aptsCleanText($row['id'] ?? ''),
        'name' => aptsCleanText($row['name'] ?? ''),
        'powerCode' => $powerCode,
        'powerText' => aptsPowerText($powerCode),
    ];
}

function aptsSqlErrorMessage()
{
    if (!function_exists('sqlsrv_errors')) {
        return '';
    }

    $errors = sqlsrv_errors(SQLSRV_ERR_ERRORS);
    if (!$errors || !is_array($errors)) {
        return '';
    }

    $messages = [];
    foreach ($errors as $error) {
        $messages[] = ($error['SQLSTATE'] ?? '') . ' ' . ($error['message'] ?? '');
    }

    return implode('; ', array_filter($messages));
}

function aptsConnect()
{
    if (!function_exists('sqlsrv_connect')) {
        aptsRespond(false, 'SQL Server PHP 擴充套件未啟用', null, 500);
    }

    $serverName = 'localhost\\SQLEXPRESS01';
    $connectionInfo = [
        'Database' => 'AuroraBus',
        'CharacterSet' => 'UTF-8',
        'Encrypt' => false,
        'TrustServerCertificate' => true,
    ];

    $conn = sqlsrv_connect($serverName, $connectionInfo);
    if ($conn === false) {
        $detail = aptsSqlErrorMessage();
        if ($detail) {
            error_log('[APTSpower] connect failed: ' . $detail);
        }
        aptsRespond(false, '資料庫連線失敗', null, 500);
    }

    return $conn;
}

$data = aptsRequestData();
$employeeID = aptsReadEmployeeID($data);

if ($employeeID === '') {
    aptsRespond(false, '缺少員工 ID', null, 400);
}

$guard = apts_require_backend_guard(['A', 'B', 'C']);
if (($guard['employeeID'] ?? '') !== $employeeID) {
    aptsRespond(false, '只能查詢目前登入員工的後台權限', null, 403);
}

$conn = aptsConnect();

$stmt = sqlsrv_query($conn, "EXEC dbo.usp_APTSpower @EmployeeID = ?", [$employeeID]);
if ($stmt === false) {
    $detail = aptsSqlErrorMessage();
    if ($detail) {
        error_log('[APTSpower] query failed: ' . $detail);
    }
    sqlsrv_close($conn);
    aptsRespond(false, '員工權限查詢失敗', null, 500);
}

$row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

if (!$row) {
    aptsRespond(false, '查無員工資料', null);
}

$employee = aptsEmployeePayload($row);

if (!array_key_exists($employee['powerCode'], APTS_EMPLOYEE_POWER_TEXT)) {
    aptsRespond(false, '員工權限代碼不合法', $employee);
}

if ($employee['powerCode'] === 'D') {
    aptsRespond(false, '此員工帳號已停權，不得進入後臺系統', $employee);
}

aptsRespond(true, '員工權限查詢成功', $employee);
?>
