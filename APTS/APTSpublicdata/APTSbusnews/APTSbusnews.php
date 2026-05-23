<?php
declare(strict_types=1);

header("Content-Type: application/json; charset=utf-8");
require_once __DIR__ . '/../../APTSauthguard.php';

$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

function apts_json_response(array $payload): void
{
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

function apts_request_payload(): array
{
    $raw = file_get_contents("php://input");
    if ($raw === false || trim($raw) === "") {
        return [];
    }

    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function apts_sql_errors(): array
{
    return sqlsrv_errors(SQLSRV_ERR_ALL) ?: [];
}

function apts_usp_response(string $uspName, array $payload): void
{
    global $serverName, $connectionInfo;

    $conn = sqlsrv_connect($serverName, $connectionInfo);
    if ($conn === false) {
        apts_json_response([
            "ok" => false,
            "code" => "DB_CONN_FAIL",
            "message" => "資料庫連線失敗",
            "detail" => apts_sql_errors()
        ]);
    }

    $jsonPayload = json_encode($payload, JSON_UNESCAPED_UNICODE);
    if ($jsonPayload === false) {
        apts_json_response([
            "ok" => false,
            "code" => "JSON_ENCODE_FAIL",
            "message" => "payload 編碼失敗"
        ]);
    }

    $sql = "{CALL dbo.$uspName(?)}";
    $stmt = sqlsrv_query($conn, $sql, [[&$jsonPayload, SQLSRV_PARAM_IN]]);
    if ($stmt === false) {
        apts_json_response([
            "ok" => false,
            "code" => "USP_EXEC_FAIL",
            "message" => "USP 執行失敗",
            "detail" => apts_sql_errors()
        ]);
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    if (!is_array($row) || !isset($row["json"])) {
        apts_json_response([
            "ok" => false,
            "code" => "USP_RESPONSE_EMPTY",
            "message" => "USP 未回傳資料"
        ]);
    }

    $decoded = json_decode((string)$row["json"], true);
    if (!is_array($decoded)) {
        apts_json_response([
            "ok" => false,
            "code" => "USP_RESPONSE_INVALID",
            "message" => "USP 回傳格式錯誤",
            "raw" => (string)$row["json"]
        ]);
    }

    apts_json_response($decoded);
}

function clean_filename(string $name): string
{
    $base = basename(str_replace("\\", "/", $name));
    $base = preg_replace('/[\/\\\\:*?"<>|]+/u', "_", $base);
    $base = trim((string)$base);

    if ($base === "" || $base === "." || $base === "..") {
        $base = "upload_" . date("YmdHis");
    }

    return $base;
}

function upload_news_file(array $file): array
{
    if (!isset($file["error"]) || $file["error"] !== UPLOAD_ERR_OK) {
        apts_json_response([
            "ok" => false,
            "code" => "UPLOAD_FAIL",
            "message" => "檔案上傳失敗，請重新選擇檔案"
        ]);
    }

    $originalName = clean_filename((string)($file["name"] ?? ""));
    $projectRoot = dirname(__DIR__, 3);
    $uploadDir = $projectRoot
        . DIRECTORY_SEPARATOR . "busnews"
        . DIRECTORY_SEPARATOR . "busnewssingle"
        . DIRECTORY_SEPARATOR . "公告附件";

    if (!is_dir($uploadDir)) {
        if (!mkdir($uploadDir, 0777, true) && !is_dir($uploadDir)) {
            apts_json_response([
                "ok" => false,
                "code" => "UPLOAD_DIR_FAIL",
                "message" => "公告附件資料夾建立失敗"
            ]);
        }
    }

    $targetPath = $uploadDir . DIRECTORY_SEPARATOR . $originalName;

    if (!move_uploaded_file((string)$file["tmp_name"], $targetPath)) {
        apts_json_response([
            "ok" => false,
            "code" => "MOVE_UPLOAD_FAIL",
            "message" => "檔案儲存失敗"
        ]);
    }

    return [
        "dataPath" => "公告附件/" . $originalName,
        "fileName" => $originalName
    ];
}

$contentType = (string)($_SERVER["CONTENT_TYPE"] ?? "");
$isMultipart = $_SERVER["REQUEST_METHOD"] === "POST" && stripos($contentType, "multipart/form-data") !== false;
$payload = $isMultipart ? $_POST : apts_request_payload();
$action = trim((string)($payload["action"] ?? ""));

if ($action === "") {
    apts_json_response([
        "ok" => false,
        "code" => "ACTION_REQUIRED",
        "message" => "缺少 action"
    ]);
}

apts_require_backend_guard_for_action($action, [
    "create_news",
    "update_main",
    "delete_news",
    "add_file",
    "update_file",
    "delete_file",
], ["A", "B", "C"]);

if ($action === "add_file") {
    if (!isset($_FILES["file"])) {
        apts_json_response([
            "ok" => false,
            "code" => "FILE_REQUIRED",
            "message" => "新增附件需選擇檔案"
        ]);
    }

    $uploaded = upload_news_file($_FILES["file"]);
    $payload["dataPath"] = $uploaded["dataPath"];
    $payload["dataname"] = $uploaded["fileName"];
    apts_usp_response("usp_APTSbusnews", $payload);
}

if ($action === "update_file") {
    if (isset($_FILES["file"]) && ($_FILES["file"]["error"] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
        $uploaded = upload_news_file($_FILES["file"]);
        $payload["dataPath"] = $uploaded["dataPath"];
        $payload["dataname"] = $uploaded["fileName"];
    }

    apts_usp_response("usp_APTSbusnews", $payload);
}

apts_usp_response("usp_APTSbusnews", $payload);
?>
