<?php
declare(strict_types=1);

header("Content-Type: application/json; charset=utf-8");
require_once __DIR__ . "/../../APTSauthguard.php";

const MEMBER_POWER = [
    "A" => "可正常使用功能",
    "B" => "停用，需啟用帳號後方可像 A 一樣正常使用功能",
    "C" => "停權，無法登入"
];

// TODO: 後續會員登入與會員端功能使用流程需同步判斷 memberpurview = B/C，不得只靠前端顯示

function respond(bool $ok, string $message, array $extra = [], int $status = 200): void
{
    http_response_code($status);
    echo json_encode(array_merge([
        "ok" => $ok,
        "message" => $message
    ], $extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    exit;
}

function request_payload(): array
{
    if ($_SERVER["REQUEST_METHOD"] === "GET") {
        return $_GET;
    }

    $raw = file_get_contents("php://input");
    if ($raw === false || trim($raw) === "") {
        return $_POST ?: [];
    }

    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function sql_errors(): array
{
    $errors = sqlsrv_errors();
    return is_array($errors) ? $errors : [];
}

function db_connect()
{
    if (!function_exists("sqlsrv_connect")) {
        respond(false, "伺服器未啟用 sqlsrv PHP 擴充", ["code" => "SQLSRV_MISSING"], 500);
    }

    $conn = sqlsrv_connect("localhost\\SQLEXPRESS01", [
        "Database" => "AuroraBus",
        "CharacterSet" => "UTF-8",
        "Encrypt" => false,
        "TrustServerCertificate" => true
    ]);

    if ($conn === false) {
        respond(false, "資料庫連線失敗", [
            "code" => "DB_CONN_FAIL",
            "detail" => sql_errors()
        ], 500);
    }

    return $conn;
}

function clean_code($value): string
{
    return strtoupper(trim((string)$value));
}

function power_text(string $code): string
{
    return MEMBER_POWER[$code] ?? "未知狀態";
}

function get_members($conn): void
{
    $stmt = sqlsrv_query($conn, "EXEC dbo.usp_APTSmemberpower @Action = ?", ["getMembers"]);
    if ($stmt === false) {
        respond(false, "會員權限資料查詢失敗", [
            "code" => "QUERY_FAIL",
            "detail" => sql_errors()
        ], 500);
    }

    $items = [];
    while (($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) !== null) {
        $code = clean_code($row["powerCode"] ?? "");
        $items[] = [
            "id" => (string)($row["id"] ?? ""),
            "name" => (string)($row["name"] ?? ""),
            "powerCode" => $code,
            "powerText" => power_text($code)
        ];
    }
    sqlsrv_free_stmt($stmt);

    respond(true, "ok", ["items" => $items]);
}

function normalize_updates(array $payload): array
{
    $updates = $payload["updates"] ?? null;
    if (is_array($updates)) {
        return $updates;
    }

    return [[
        "id" => $payload["id"] ?? "",
        "powerCode" => $payload["powerCode"] ?? ""
    ]];
}

function validate_update_item(array $item): array
{
    $id = trim((string)($item["id"] ?? ""));
    $powerCode = clean_code($item["powerCode"] ?? "");

    if ($id === "") {
        respond(false, "缺少會員 ID", ["code" => "ID_REQUIRED"], 400);
    }

    if (!array_key_exists($powerCode, MEMBER_POWER)) {
        respond(false, "會員權限/狀態代碼不合法", [
            "code" => "INVALID_POWER_CODE",
            "id" => $id,
            "powerCode" => $powerCode
        ], 400);
    }

    return [$id, $powerCode];
}

function update_member_power($conn, array $payload): void
{
    $updates = normalize_updates($payload);
    if (count($updates) === 0) {
        respond(false, "沒有需要更新的會員資料", ["code" => "NO_UPDATES"], 400);
    }

    $validatedUpdates = [];
    foreach ($updates as $item) {
        if (!is_array($item)) {
            respond(false, "更新資料格式不合法", ["code" => "BAD_UPDATE_ITEM"], 400);
        }
        $validatedUpdates[] = validate_update_item($item);
    }

    if (!sqlsrv_begin_transaction($conn)) {
        respond(false, "資料庫交易啟動失敗", [
            "code" => "TRANSACTION_BEGIN_FAIL",
            "detail" => sql_errors()
        ], 500);
    }

    $updated = 0;
    foreach ($validatedUpdates as [$id, $powerCode]) {
        $stmt = sqlsrv_query(
            $conn,
            "EXEC dbo.usp_APTSmemberpower @Action = ?, @MemberID = ?, @PowerCode = ?",
            ["updateMemberPower", $id, $powerCode]
        );

        if ($stmt === false) {
            sqlsrv_rollback($conn);
            respond(false, "會員狀態更新失敗", [
                "code" => "UPDATE_FAIL",
                "id" => $id,
                "detail" => sql_errors()
            ], 500);
        }

        $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
        $affected = (int)($row["affected"] ?? 0);
        sqlsrv_free_stmt($stmt);

        if ($affected < 1) {
            sqlsrv_rollback($conn);
            respond(false, "查無要更新的會員資料", [
                "code" => "MEMBER_NOT_FOUND",
                "id" => $id
            ], 404);
        }

        $updated += (int)$affected;
    }

    if (!sqlsrv_commit($conn)) {
        respond(false, "資料庫交易提交失敗", [
            "code" => "TRANSACTION_COMMIT_FAIL",
            "detail" => sql_errors()
        ], 500);
    }

    respond(true, "會員狀態已更新", ["updated" => $updated]);
}

$payload = request_payload();
$action = trim((string)($payload["action"] ?? $payload["mode"] ?? ""));

if (!in_array($action, ["getMembers", "updateMemberPower"], true)) {
    respond(false, "不支援的 action", ["code" => "BAD_ACTION"], 400);
}

$conn = db_connect();

if ($action === "getMembers") {
    get_members($conn);
}

apts_require_backend_guard(["A"]);
update_member_power($conn, $payload);
?>
