<?php
declare(strict_types=1);

/*
 * AuroraBus 後台第四層：訂票系統會員條款儲存處理
 *
 * 規則：
 * - 只管理固定檔名：
 *   AHPTTS/AHPTTSterms.pdf
 *   AHPTTS/AHPTTSterms.docx
 * - 不使用 SQL
 * - 不使用 USP
 * - 不建立標題設定檔
 * - 不真正刪除正式檔；deleteMarked 只代表必須重新上傳 PDF + Word
 *
 * 權限穩定版：
 * - 不 rename 舊檔
 * - 不刪舊檔
 * - 不建立 .bak 備份檔
 * - 先把上傳檔寫入同資料夾暫存檔
 * - 暫存檔成功後，再 copy 覆蓋正式檔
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
        && (int)($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;
}

function upload_error_message(int $error, string $label): string
{
    return match ($error) {
        UPLOAD_ERR_INI_SIZE => "{$label} 上傳失敗：檔案超過 php.ini 的 upload_max_filesize 限制",
        UPLOAD_ERR_FORM_SIZE => "{$label} 上傳失敗：檔案超過表單允許大小",
        UPLOAD_ERR_PARTIAL => "{$label} 上傳失敗：檔案只上傳了一部分",
        UPLOAD_ERR_NO_FILE => "{$label} 上傳失敗：未收到檔案",
        UPLOAD_ERR_NO_TMP_DIR => "{$label} 上傳失敗：伺服器缺少暫存資料夾",
        UPLOAD_ERR_CANT_WRITE => "{$label} 上傳失敗：伺服器無法寫入暫存檔",
        UPLOAD_ERR_EXTENSION => "{$label} 上傳失敗：PHP 擴充功能中止上傳",
        default => "{$label} 上傳失敗：未知錯誤代碼 {$error}",
    };
}

function validate_upload(string $key, string $extension, string $label): void
{
    if (!uploaded_file_present($key)) {
        reply(false, '請同時上傳 PDF 與 Word 條款檔案');
    }

    $error = (int)($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE);

    if ($error !== UPLOAD_ERR_OK) {
        reply(false, upload_error_message($error, $label));
    }

    $tmp = (string)($_FILES[$key]['tmp_name'] ?? '');

    if ($tmp === '' || !is_uploaded_file($tmp)) {
        reply(false, "{$label} 上傳暫存檔不存在，請重新選擇檔案");
    }

    $size = @filesize($tmp);

    if ($size === false || $size <= 0) {
        reply(false, "{$label} 不得為空");
    }

    $sourceName = (string)($_FILES[$key]['name'] ?? '');
    $sourceExtension = strtolower(pathinfo($sourceName, PATHINFO_EXTENSION));

    if ($sourceExtension !== strtolower($extension)) {
        reply(false, "{$label} 僅接受 .{$extension}");
    }
}

function ensure_directory_ready(string $directory): void
{
    if (!is_dir($directory)) {
        reply(false, "條款資料夾不存在：{$directory}");
    }

    /*
     * Windows / XAMPP 下 is_writable 有時不準，
     * 所以這裡用實際建立測試檔來確認寫入權限。
     */
    $testPath = $directory . DIRECTORY_SEPARATOR . '.aurorabus_write_test_' . bin2hex(random_bytes(4)) . '.tmp';

    $written = @file_put_contents($testPath, 'test', LOCK_EX);

    if ($written === false) {
        reply(false, "條款資料夾無法寫入，請確認 XAMPP / IIS / OneDrive 權限：{$directory}");
    }

    @unlink($testPath);
}

function ensure_target_writable_or_creatable(string $targetPath, string $label): void
{
    $directory = dirname($targetPath);
    ensure_directory_ready($directory);

    if (is_file($targetPath)) {
        /*
         * 若檔案存在但不可寫，通常是：
         * 1. PDF / Word 正被開啟
         * 2. 檔案唯讀
         * 3. OneDrive 正在同步鎖檔
         * 4. XAMPP / IIS 執行身分沒有寫入權限
         */
        $handle = @fopen($targetPath, 'ab');

        if ($handle === false) {
            reply(false, "{$label} 正式檔無法覆寫，請關閉檔案、取消唯讀，並確認權限：" . basename($targetPath));
        }

        fclose($handle);
        return;
    }

    /*
     * 檔案不存在時，測試能不能建立。
     */
    $handle = @fopen($targetPath, 'wb');

    if ($handle === false) {
        reply(false, "{$label} 正式檔無法建立，請確認資料夾權限：" . basename($targetPath));
    }

    fclose($handle);
    @unlink($targetPath);
}

function stage_uploaded_file(string $uploadKey, string $targetDirectory, string $extension, string $label): string
{
    ensure_directory_ready($targetDirectory);

    $stagePath = $targetDirectory
        . DIRECTORY_SEPARATOR
        . '.aurorabus_upload_stage_'
        . date('YmdHis')
        . '_'
        . bin2hex(random_bytes(4))
        . '.'
        . $extension;

    $tmp = (string)($_FILES[$uploadKey]['tmp_name'] ?? '');

    /*
     * move_uploaded_file 會把 PHP 暫存檔移到同資料夾 stage。
     * 先不要直接覆蓋正式檔，避免一半成功一半失敗。
     */
    if (!@move_uploaded_file($tmp, $stagePath)) {
        reply(false, "{$label} 暫存寫入失敗，請確認資料夾權限或檔案是否被防毒/同步程式鎖定");
    }

    @chmod($stagePath, 0644);

    if (!is_file($stagePath) || filesize($stagePath) <= 0) {
        @unlink($stagePath);
        reply(false, "{$label} 暫存檔建立失敗或檔案為空");
    }

    return $stagePath;
}

function overwrite_target_from_stage(string $stagePath, string $targetPath, string $label): void
{
    ensure_target_writable_or_creatable($targetPath, $label);

    /*
     * 用 copy 覆蓋正式檔，不 rename。
     * 這比 rename 更適合 Windows / XAMPP / OneDrive 情境。
     */
    if (!@copy($stagePath, $targetPath)) {
        reply(false, "{$label} 正式檔覆蓋失敗，請關閉檔案並確認權限：" . basename($targetPath));
    }

    @chmod($targetPath, 0644);

    if (!is_file($targetPath) || filesize($targetPath) <= 0) {
        reply(false, "{$label} 正式檔覆蓋後異常，請重新上傳");
    }
}

function cleanup_stage_files(array $stageFiles): void
{
    foreach ($stageFiles as $file) {
        if (is_file($file)) {
            @unlink($file);
        }
    }
}

function replace_pair(string $pdfPath, string $wordPath): void
{
    $directory = dirname($pdfPath);

    validate_upload('pdfFile', 'pdf', 'PDF 重新上傳');
    validate_upload('wordFile', 'docx', 'Word 重新上傳');

    $stageFiles = [];

    try {
        /*
         * 先把兩個上傳檔都放進同資料夾暫存。
         * 兩個都成功，才開始覆蓋正式檔。
         */
        $stagePdf = stage_uploaded_file('pdfFile', $directory, 'pdf', 'PDF');
        $stageFiles[] = $stagePdf;

        $stageWord = stage_uploaded_file('wordFile', $directory, 'docx', 'Word');
        $stageFiles[] = $stageWord;

        overwrite_target_from_stage($stagePdf, $pdfPath, 'PDF');
        overwrite_target_from_stage($stageWord, $wordPath, 'Word');
    } finally {
        cleanup_stage_files($stageFiles);
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    reply(false, '僅接受儲存提交');
}

apts_require_backend_guard(['A', 'B']);

$root = realpath(__DIR__ . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..');

if ($root === false) {
    reply(false, '找不到 AuroraBus WEB 根目錄，請確認 PHP 檔案位置');
}

$termsDir = $root . DIRECTORY_SEPARATOR . 'AHPTTS';
ensure_directory_ready($termsDir);

$pdfPath = $termsDir . DIRECTORY_SEPARATOR . 'AHPTTSterms.pdf';
$wordPath = $termsDir . DIRECTORY_SEPARATOR . 'AHPTTSterms.docx';

$deleteMarked = (string)($_POST['deleteMarked'] ?? '0') === '1';
$pdfUploaded = uploaded_file_present('pdfFile');
$wordUploaded = uploaded_file_present('wordFile');

if ($deleteMarked && (!$pdfUploaded || !$wordUploaded)) {
    reply(false, '刪除後必須重新上傳 PDF 與 Word 條款檔案');
}

if ($pdfUploaded !== $wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 條款檔案');
}

if (!$pdfUploaded && !$wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 條款檔案');
}

replace_pair($pdfPath, $wordPath);

reply(true, '條款已成功儲存');
?>