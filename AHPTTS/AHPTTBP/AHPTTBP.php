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

function now_datetime(): DateTimeImmutable
{
    return new DateTimeImmutable('now', new DateTimeZone('Asia/Taipei'));
}

function client_ip(): string
{
    return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45);
}

function user_agent(): string
{
    return substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 500);
}

function token_hash(string $token): string
{
    return hash('sha256', $token);
}

function create_plain_token(): string
{
    return str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
}

function card_last4(string $cardNumber): string
{
    $digits = preg_replace('/\D/', '', $cardNumber);
    return substr($digits, -4);
}

function is_failed_test_card(string $last4): bool
{
    return in_array($last4, [
        '0000',
        '1111',
        '2222',
        '3333',
        '4444',
        '5555',
        '6666',
        '7777',
        '8888',
        '9999'
    ], true);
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
[C 查詢付款訂單資料]
========================================================================== */

function get_payment_order($conn, string $memberID, string $orderID, string $paymentID): array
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
            p.createdtime,
            p.paidtime,
            p.verifiedresult,
            p.failreason
        FROM dbo.[訂單表] o
        INNER JOIN dbo.[付款資料表] p
            ON RTRIM(p.orderID) = RTRIM(o.orderID)
           AND RTRIM(p.memberID) = RTRIM(o.memberID)
        LEFT JOIN dbo.[路線資料集] r
            ON RTRIM(r.routeID) = RTRIM(o.routeID)
        WHERE RTRIM(o.orderID) = RTRIM(?)
          AND RTRIM(p.paymentID) = RTRIM(?)
          AND RTRIM(o.memberID) = RTRIM(?)
    ";

    $stmt = sqlsrv_query($conn, $sql, [$orderID, $paymentID, $memberID]);

    if ($stmt === false) {
        json_response(false, '付款訂單資料查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);

    if (!$row) {
        json_response(false, '查無付款訂單資料，請返回訂單確認頁', [], 404);
    }

    return [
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
        'orderstate' => value_to_string($row['orderstate'] ?? ''),
        'paystate' => value_to_string($row['paymentPayState'] ?? $row['orderPayState'] ?? ''),
        'cardlast4' => value_to_string($row['cardlast4'] ?? ''),
        'verifiedresult' => value_to_string($row['verifiedresult'] ?? ''),
        'failreason' => value_to_string($row['failreason'] ?? '')
    ];
}

/* ==========================================================================
[D initPayment：建立付款 token]
========================================================================== */

function init_payment($conn, array $body): void
{
    $memberID = value_to_string($body['memberID'] ?? '');
    $orderID = value_to_string($body['orderID'] ?? '');
    $paymentID = value_to_string($body['paymentID'] ?? '');

    if ($memberID === '' || $orderID === '' || $paymentID === '') {
        json_response(false, '缺少會員編號、訂單編號或付款編號', [], 400);
    }

    $payment = get_payment_order($conn, $memberID, $orderID, $paymentID);

    if ($payment['paystate'] === 'success') {
        json_response(true, '此訂單已付款成功', [
            'payment' => $payment,
            'token' => '',
            'expiredtime' => ''
        ]);
    }

    $now = now_datetime();
    $expired = $now->modify('+5 minutes');
    $token = create_plain_token();
    $hash = token_hash($token);

    if (!sqlsrv_begin_transaction($conn)) {
        json_response(false, '交易啟動失敗', ['errors' => sql_errors_array()], 500);
    }

    try {
        $sqlExpire = "
            UPDATE dbo.[付款驗證token]
            SET tokenstate = 'expired',
                failreason = N'重新產生付款驗證碼'
            WHERE RTRIM(paymentID) = RTRIM(?)
              AND RTRIM(orderID) = RTRIM(?)
              AND RTRIM(memberID) = RTRIM(?)
              AND tokenstate = 'pending'
        ";

        $stmtExpire = sqlsrv_query($conn, $sqlExpire, [$paymentID, $orderID, $memberID]);

        if ($stmtExpire === false) {
            throw new RuntimeException('舊付款驗證碼失效處理失敗');
        }

        $sqlInsert = "
            INSERT INTO dbo.[付款驗證token]
            (
                paymentID,
                orderID,
                memberID,
                membergmail,
                tokenhash,
                tokenstate,
                createdtime,
                expiredtime,
                usedtime,
                verifiedresult,
                failreason,
                requestIP,
                useragent
            )
            VALUES
            (?, ?, ?, ?, ?, 'pending', ?, ?, NULL, NULL, NULL, ?, ?)
        ";

        $paramsInsert = [
            $paymentID,
            $orderID,
            $memberID,
            $payment['membergmail'],
            $hash,
            $now->format('Y-m-d H:i:s'),
            $expired->format('Y-m-d H:i:s'),
            client_ip(),
            user_agent()
        ];

        $stmtInsert = sqlsrv_query($conn, $sqlInsert, $paramsInsert);

        if ($stmtInsert === false) {
            throw new RuntimeException('付款驗證碼建立失敗');
        }

        if (!sqlsrv_commit($conn)) {
            throw new RuntimeException('交易提交失敗');
        }

        json_response(true, '付款資料載入成功', [
            'payment' => $payment,
            'token' => $token,
            'expiredtime' => $expired->format('Y-m-d H:i:s')
        ]);
    } catch (Throwable $e) {
        sqlsrv_rollback($conn);

        json_response(false, $e->getMessage(), [
            'errors' => sql_errors_array()
        ], 500);
    }
}

/* ==========================================================================
[E submitPayment：驗證付款]
========================================================================== */

function submit_payment($conn, array $body): void
{
    $memberID = value_to_string($body['memberID'] ?? '');
    $orderID = value_to_string($body['orderID'] ?? '');
    $paymentID = value_to_string($body['paymentID'] ?? '');
    $cardNumber = preg_replace('/\D/', '', value_to_string($body['cardNumber'] ?? ''));
    $token = value_to_string($body['token'] ?? '');

    if ($memberID === '' || $orderID === '' || $paymentID === '') {
        json_response(false, '缺少會員編號、訂單編號或付款編號', [], 400);
    }

    if ($cardNumber === '') {
        json_response(false, '請輸入信用卡號', [], 400);
    }

    if (strlen($cardNumber) !== 16) {
        json_response(false, '信用卡號需為 16 碼', [], 400);
    }

    if ($token === '') {
        json_response(false, '需要輸入付款驗證碼', [], 400);
    }

    $payment = get_payment_order($conn, $memberID, $orderID, $paymentID);

    if ($payment['paystate'] === 'success') {
        json_response(true, '此訂單已付款成功', [
            'orderID' => $orderID,
            'paymentID' => $paymentID,
            'paystate' => 'success'
        ]);
    }

    $now = now_datetime();
    $inputHash = token_hash($token);
    $last4 = card_last4($cardNumber);
    $isFailedCard = is_failed_test_card($last4);

    $sqlToken = "
        SELECT TOP 1
            id,
            tokenhash,
            tokenstate,
            createdtime,
            expiredtime
        FROM dbo.[付款驗證token]
        WHERE RTRIM(paymentID) = RTRIM(?)
          AND RTRIM(orderID) = RTRIM(?)
          AND RTRIM(memberID) = RTRIM(?)
          AND tokenstate = 'pending'
        ORDER BY createdtime DESC
    ";

    $stmtToken = sqlsrv_query($conn, $sqlToken, [$paymentID, $orderID, $memberID]);

    if ($stmtToken === false) {
        json_response(false, '付款驗證碼查詢失敗', ['errors' => sql_errors_array()], 500);
    }

    $tokenRow = sqlsrv_fetch_array($stmtToken, SQLSRV_FETCH_ASSOC);

    if (!$tokenRow) {
        json_response(false, '付款驗證碼已失效，請重新整理頁面取得新的驗證碼', [], 400);
    }

    $tokenID = (int)($tokenRow['id'] ?? 0);
    $dbHash = value_to_string($tokenRow['tokenhash'] ?? '');
    $expiredtime = $tokenRow['expiredtime'] ?? null;

    $expiredString = value_to_string($expiredtime, 'Y-m-d H:i:s');
    $expiredAt = $expiredString !== ''
        ? new DateTimeImmutable($expiredString, new DateTimeZone('Asia/Taipei'))
        : $now->modify('-1 second');

    if ($now > $expiredAt) {
        $sqlExpire = "
            UPDATE dbo.[付款驗證token]
            SET tokenstate = 'expired',
                failreason = N'付款驗證碼逾時'
            WHERE id = ?
        ";

        sqlsrv_query($conn, $sqlExpire, [$tokenID]);

        json_response(false, '付款驗證碼已逾時，請重新整理頁面取得新的驗證碼', [], 400);
    }

    if (!hash_equals($dbHash, $inputHash)) {
        $sqlWrong = "
            UPDATE dbo.[付款驗證token]
            SET verifiedresult = 'failed',
                failreason = N'付款驗證碼輸入錯誤'
            WHERE id = ?
        ";

        sqlsrv_query($conn, $sqlWrong, [$tokenID]);

        json_response(false, '驗證碼輸入錯誤', [], 400);
    }

    if (!sqlsrv_begin_transaction($conn)) {
        json_response(false, '交易啟動失敗', ['errors' => sql_errors_array()], 500);
    }

    try {
        if ($isFailedCard) {
            $sqlTokenFail = "
                UPDATE dbo.[付款驗證token]
                SET tokenstate = 'used',
                    usedtime = SYSDATETIME(),
                    verifiedresult = 'failed',
                    failreason = N'信用卡付款失敗'
                WHERE id = ?
            ";

            $stmtTokenFail = sqlsrv_query($conn, $sqlTokenFail, [$tokenID]);

            if ($stmtTokenFail === false) {
                throw new RuntimeException('付款驗證碼失敗狀態更新失敗');
            }

            $sqlPaymentFail = "
                UPDATE dbo.[付款資料表]
                SET paystate = 'failed',
                    cardlast4 = ?,
                    verifiedresult = 'failed',
                    failreason = N'信用卡付款失敗',
                    requestIP = ?,
                    useragent = ?
                WHERE RTRIM(paymentID) = RTRIM(?)
                  AND RTRIM(orderID) = RTRIM(?)
                  AND RTRIM(memberID) = RTRIM(?)
            ";

            $stmtPaymentFail = sqlsrv_query($conn, $sqlPaymentFail, [
                $last4,
                client_ip(),
                user_agent(),
                $paymentID,
                $orderID,
                $memberID
            ]);

            if ($stmtPaymentFail === false) {
                throw new RuntimeException('付款失敗狀態更新失敗');
            }

            $sqlOrderFail = "
                UPDATE dbo.[訂單表]
                SET paystate = 'notpaying',
                    orderstate = 'notpaying'
                WHERE RTRIM(orderID) = RTRIM(?)
                  AND RTRIM(memberID) = RTRIM(?)
            ";

            $stmtOrderFail = sqlsrv_query($conn, $sqlOrderFail, [$orderID, $memberID]);

            if ($stmtOrderFail === false) {
                throw new RuntimeException('訂單付款失敗狀態更新失敗');
            }

            if (!sqlsrv_commit($conn)) {
                throw new RuntimeException('交易提交失敗');
            }

            json_response(false, '付款失敗：信用卡後四碼為測試失敗卡號', [
                'orderID' => $orderID,
                'paymentID' => $paymentID,
                'paystate' => 'failed',
                'cardlast4' => $last4
            ], 400);
        }

        $sqlTokenSuccess = "
            UPDATE dbo.[付款驗證token]
            SET tokenstate = 'used',
                usedtime = SYSDATETIME(),
                verifiedresult = 'success',
                failreason = NULL
            WHERE id = ?
        ";

        $stmtTokenSuccess = sqlsrv_query($conn, $sqlTokenSuccess, [$tokenID]);

        if ($stmtTokenSuccess === false) {
            throw new RuntimeException('付款驗證碼成功狀態更新失敗');
        }

        $sqlPaymentSuccess = "
            UPDATE dbo.[付款資料表]
            SET paystate = 'success',
                cardlast4 = ?,
                paidtime = SYSDATETIME(),
                verifiedresult = 'success',
                failreason = NULL,
                requestIP = ?,
                useragent = ?
            WHERE RTRIM(paymentID) = RTRIM(?)
              AND RTRIM(orderID) = RTRIM(?)
              AND RTRIM(memberID) = RTRIM(?)
        ";

        $stmtPaymentSuccess = sqlsrv_query($conn, $sqlPaymentSuccess, [
            $last4,
            client_ip(),
            user_agent(),
            $paymentID,
            $orderID,
            $memberID
        ]);

        if ($stmtPaymentSuccess === false) {
            throw new RuntimeException('付款成功狀態更新失敗');
        }

        $sqlOrderSuccess = "
            UPDATE dbo.[訂單表]
            SET paystate = 'success',
                orderstate = 'paid'
            WHERE RTRIM(orderID) = RTRIM(?)
              AND RTRIM(memberID) = RTRIM(?)
        ";

        $stmtOrderSuccess = sqlsrv_query($conn, $sqlOrderSuccess, [$orderID, $memberID]);

        if ($stmtOrderSuccess === false) {
            throw new RuntimeException('訂單付款成功狀態更新失敗');
        }

        if (!sqlsrv_commit($conn)) {
            throw new RuntimeException('交易提交失敗');
        }

        json_response(true, '付款成功', [
            'orderID' => $orderID,
            'paymentID' => $paymentID,
            'paystate' => 'success',
            'cardlast4' => $last4
        ]);
    } catch (Throwable $e) {
        sqlsrv_rollback($conn);

        json_response(false, $e->getMessage(), [
            'errors' => sql_errors_array()
        ], 500);
    }
}

/* ==========================================================================
[F action 分流]
========================================================================== */

$body = read_json_body();
$action = value_to_string($body['action'] ?? '');

switch ($action) {
    case 'initPayment':
        init_payment($conn, $body);
        break;

    case 'submitPayment':
        submit_payment($conn, $body);
        break;

    default:
        json_response(false, '不支援的 action', [], 400);
}