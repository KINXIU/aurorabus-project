<?php
declare(strict_types=1);

header("Content-Type: application/json; charset=utf-8");

require_once dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . "APTSpublicdataUsp.php";

function clean_filename(string $name): string
{
    $base = basename(str_replace("\\", "/", $name));
    $base = preg_replace('/[\/\\\\:*?"<>|]+/u', "_", $base);
    $base = trim((string)$base);

    if ($base === "" || $base === "." || $base === "..") {
        return "upload_" . date("YmdHis");
    }

    return $base;
}

function upload_news_file(array $file): string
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
    $uploadDir = $projectRoot . DIRECTORY_SEPARATOR . "公告物件";

    if (!is_dir($uploadDir)) {
        if (!mkdir($uploadDir, 0777, true) && !is_dir($uploadDir)) {
            apts_json_response([
                "ok" => false,
                "code" => "UPLOAD_DIR_FAIL",
                "message" => "公告物件資料夾建立失敗"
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

    return "公告物件/" . $originalName;
}

$payload = apts_request_payload();
$action = trim((string)($payload["action"] ?? ""));

if ($action === "add_file") {
    if (!isset($_FILES["file"])) {
        apts_json_response([
            "ok" => false,
            "code" => "FILE_REQUIRED",
            "message" => "新增附件需選擇檔案"
        ]);
    }

    $payload["dataPath"] = upload_news_file($_FILES["file"]);
}

if ($action === "update_file"
    && isset($_FILES["file"])
    && ($_FILES["file"]["error"] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
    $payload["dataPath"] = upload_news_file($_FILES["file"]);
}

apts_usp_response("usp_APTSbusnews", $payload);
