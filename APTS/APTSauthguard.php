<?php
declare(strict_types=1);

const APTS_GUARD_EMPLOYEE_POWER = [
    'A' => '可編輯後臺全部資料',
    'B' => '可編輯帳戶權限以外之後臺資料',
    'C' => '可編輯公開文件、公開資料',
    'D' => '停權，無法登入或進入後臺系統',
];

function apts_guard_fail(string $message, int $status = 401, array $extra = []): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(array_merge([
        'ok' => false,
        'success' => false,
        'code' => $status === 403 ? 'APTS_FORBIDDEN' : 'APTS_AUTH_REQUIRED',
        'message' => $message,
    ], $extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function apts_guard_session(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }
}

function apts_guard_connect()
{
    if (!function_exists('sqlsrv_connect')) {
        apts_guard_fail('伺服器未啟用 sqlsrv 擴充套件', 500);
    }

    $conn = sqlsrv_connect('localhost\\SQLEXPRESS01', [
        'Database' => 'AuroraBus',
        'CharacterSet' => 'UTF-8',
        'Encrypt' => false,
        'TrustServerCertificate' => true,
    ]);

    if ($conn === false) {
        apts_guard_fail('後台權限檢查資料庫連線失敗', 500, [
            'detail' => sqlsrv_errors(SQLSRV_ERR_ERRORS) ?: [],
        ]);
    }

    return $conn;
}

function apts_require_backend_guard(array $allowedPowers = ['A', 'B', 'C']): array
{
    apts_guard_session();

    $employeeID = trim((string)($_SESSION['aurora_employee_id'] ?? ''));
    $authType = strtolower(trim((string)($_SESSION['aurora_auth_type'] ?? '')));

    if ($authType !== 'employee' || $employeeID === '') {
        apts_guard_fail('請先登入後台');
    }

    if (!preg_match('/^S\d{6}$/', $employeeID)) {
        apts_guard_fail('後台登入狀態不合法，請重新登入');
    }

    $conn = apts_guard_connect();
    $stmt = sqlsrv_query($conn, 'EXEC dbo.usp_APTSpower @EmployeeID = ?', [$employeeID]);
    if ($stmt === false) {
        sqlsrv_close($conn);
        apts_guard_fail('員工權限查詢失敗', 500, [
            'detail' => sqlsrv_errors(SQLSRV_ERR_ERRORS) ?: [],
        ]);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);
    sqlsrv_close($conn);

    if (!$row) {
        apts_guard_fail('查無員工資料，請重新登入');
    }

    $powerCode = strtoupper(trim((string)($row['powerCode'] ?? '')));
    if (!array_key_exists($powerCode, APTS_GUARD_EMPLOYEE_POWER)) {
        apts_guard_fail('員工權限代碼不合法', 403);
    }

    if ($powerCode === 'D') {
        apts_guard_fail('此員工帳號已停權，不得使用後台 API', 403);
    }

    $allowed = array_map(static fn($value): string => strtoupper(trim((string)$value)), $allowedPowers);
    if ($allowed !== [] && !in_array($powerCode, $allowed, true)) {
        apts_guard_fail('後台權限不足', 403);
    }

    return [
        'employeeID' => $employeeID,
        'powerCode' => $powerCode,
        'powerText' => APTS_GUARD_EMPLOYEE_POWER[$powerCode],
    ];
}

function apts_require_backend_guard_for_action(string $action, array $guardedActions, array $allowedPowers = ['A', 'B', 'C']): ?array
{
    if (!in_array($action, $guardedActions, true)) {
        return null;
    }

    return apts_require_backend_guard($allowedPowers);
}
?>
