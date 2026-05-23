<?php
declare(strict_types=1);

/*
 * AuroraBus 後台第四層：營運範圍調整儲存處理
 * - 僅處理 multipart/form-data
 * - 不提供 JSON API，不使用資料庫、SQL、USP
 * - 正式管理項目只包含 scope.pdf 與 scope.docx
 * - 營運範圍標題僅供後台畫面顯示，不建立任何標題設定檔
 */

header('Content-Type: text/plain; charset=UTF-8');
require_once __DIR__ . '/../../APTSauthguard.php';

function reply(bool $ok, string $message): never
{
    http_response_code($ok ? 200 : 400);
    echo ($ok ? 'OK|' : 'ERR|') . $message;
    exit;
}

function uploaded_file_present(string $key): bool
{
    return isset($_FILES[$key])
        && is_array($_FILES[$key])
        && ($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;
}

function validate_upload(string $key, string $extension, string $label): void
{
    if (!uploaded_file_present($key)) {
        reply(false, '請同時上傳 PDF 與 Word 營運範圍檔案');
    }

    $error = (int)($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error !== UPLOAD_ERR_OK) {
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    $tmp = (string)($_FILES[$key]['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp) || filesize($tmp) <= 0) {
        reply(false, "{$label} 不得為空");
    }

    $sourceName = (string)($_FILES[$key]['name'] ?? '');
    $sourceExtension = strtolower(pathinfo($sourceName, PATHINFO_EXTENSION));
    if ($sourceExtension !== $extension) {
        reply(false, "{$label} 僅接受 .{$extension}");
    }
}

function unique_path(string $directory, string $name): string
{
    return $directory . DIRECTORY_SEPARATOR . $name . '.' . bin2hex(random_bytes(8));
}

function restore_files(array $targets, array $backups, array $temps): void
{
    foreach ($targets as $target) {
        if (is_file($target)) {
            @unlink($target);
        }
    }

    foreach ($backups as $target => $backup) {
        if (is_file($backup)) {
            @rename($backup, $target);
        }
    }

    foreach ($temps as $temp) {
        if (is_file($temp)) {
            @unlink($temp);
        }
    }
}

function replace_pair(string $termsDir, string $pdfPath, string $wordPath): void
{
    $pdfTemp = unique_path($termsDir, '.scope.pdf.upload');
    $wordTemp = unique_path($termsDir, '.scope.docx.upload');
    $temps = [$pdfTemp, $wordTemp];
    $targets = [$pdfPath, $wordPath];
    $backups = [];

    if (!move_uploaded_file((string)$_FILES['pdfFile']['tmp_name'], $pdfTemp)) {
        restore_files([], [], $temps);
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    if (!move_uploaded_file((string)$_FILES['wordFile']['tmp_name'], $wordTemp)) {
        restore_files([], [], $temps);
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    foreach ($targets as $target) {
        if (is_file($target)) {
            $backup = unique_path($termsDir, '.' . basename($target) . '.bak');
            if (!@rename($target, $backup)) {
                restore_files([], [], $temps);
                reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
            }
            $backups[$target] = $backup;
        }
    }

    if (!@rename($pdfTemp, $pdfPath)) {
        restore_files($targets, $backups, $temps);
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    if (!@rename($wordTemp, $wordPath)) {
        restore_files($targets, $backups, $temps);
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    foreach ($backups as $backup) {
        if (is_file($backup)) {
            @unlink($backup);
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    reply(false, '僅接受儲存提交');
}

apts_require_backend_guard(['A', 'B', 'C']);

$root = realpath(__DIR__ . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..');
if ($root === false) {
    reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
}

$termsDir = $root . DIRECTORY_SEPARATOR . 'scope';
if (!is_dir($termsDir) && !@mkdir($termsDir, 0775, true)) {
    reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
}

$pdfPath = $termsDir . DIRECTORY_SEPARATOR . 'scope.pdf';
$wordPath = $termsDir . DIRECTORY_SEPARATOR . 'scope.docx';

$deleteMarked = (string)($_POST['deleteMarked'] ?? '0') === '1';
$pdfUploaded = uploaded_file_present('pdfFile');
$wordUploaded = uploaded_file_present('wordFile');

if ($deleteMarked && (!$pdfUploaded || !$wordUploaded)) {
    reply(false, '刪除後必須重新上傳 PDF 與 Word 營運範圍檔案');
}

if ($pdfUploaded !== $wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 營運範圍檔案');
}

if (!$pdfUploaded && !$wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 營運範圍檔案');
}

if (!$pdfUploaded && !is_file($pdfPath)) {
    reply(false, '營運範圍 PDF 不得為空');
}

if (!$wordUploaded && !is_file($wordPath)) {
    reply(false, '營運範圍 Word 原始檔不得為空');
}

validate_upload('pdfFile', 'pdf', 'PDF 重新上傳');
validate_upload('wordFile', 'docx', 'Word 重新上傳');
replace_pair($termsDir, $pdfPath, $wordPath);

reply(true, '營運範圍已成功儲存');
?>
