<?php
declare(strict_types=1);

header("Content-Type: application/json; charset=utf-8");
require_once __DIR__ . '/../../APTSauthguard.php';

function apts_json_response(array $payload): void
{
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    exit;
}

function apts_request_payload(): array
{
    if ($_SERVER["REQUEST_METHOD"] === "GET") {
        return $_GET;
    }

    $contentType = (string)($_SERVER["CONTENT_TYPE"] ?? "");
    if (stripos($contentType, "multipart/form-data") !== false) {
        return $_POST;
    }

    $raw = file_get_contents("php://input");
    if ($raw === false || trim($raw) === "") {
        return !empty($_POST) ? $_POST : [];
    }

    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function apts_sql_errors(): array
{
    $errors = sqlsrv_errors();
    return is_array($errors) ? $errors : [];
}

function apts_usp_response(string $procedureName, array $payload): void
{
    if (!preg_match('/^usp_[A-Za-z0-9_]+$/', $procedureName)) {
        apts_json_response([
            "ok" => false,
            "code" => "INVALID_USP",
            "message" => "USP 名稱錯誤"
        ]);
    }

    $serverName = "localhost\\SQLEXPRESS01";
    $connectionInfo = [
        "Database" => "AuroraBus",
        "CharacterSet" => "UTF-8",
        "Encrypt" => false,
        "TrustServerCertificate" => true
    ];

    $conn = sqlsrv_connect($serverName, $connectionInfo);
    if ($conn === false) {
        apts_json_response([
            "ok" => false,
            "code" => "DB_CONN_FAIL",
            "message" => "資料庫連線失敗",
            "detail" => apts_sql_errors()
        ]);
    }

    $payloadJson = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($payloadJson === false) {
        apts_json_response([
            "ok" => false,
            "code" => "JSON_ENCODE_FAIL",
            "message" => "資料格式轉換失敗"
        ]);
    }

    $stmt = sqlsrv_query($conn, "EXEC dbo.{$procedureName} @payload = ?", [$payloadJson]);
    if ($stmt === false) {
        apts_json_response([
            "ok" => false,
            "code" => "USP_EXEC_FAIL",
            "message" => "USP 執行失敗",
            "detail" => apts_sql_errors()
        ]);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    if (!is_array($row) || count($row) === 0) {
        apts_json_response([
            "ok" => false,
            "code" => "USP_EMPTY_RESPONSE",
            "message" => "USP 未回傳資料"
        ]);
    }

    $json = (string)array_values($row)[0];
    $decoded = json_decode($json, true);
    if (!is_array($decoded)) {
        apts_json_response([
            "ok" => false,
            "code" => "USP_JSON_FAIL",
            "message" => "USP 回傳 JSON 格式錯誤",
            "raw" => $json
        ]);
    }

    apts_json_response($decoded);
}

$payload = apts_request_payload();
apts_require_backend_guard_for_action((string)($payload["action"] ?? ""), [
    "create_lostfind",
    "update_main",
    "delete_lostfind",
], ["A", "B", "C"]);
apts_usp_response("usp_APTSlostfind", $payload);
?>
