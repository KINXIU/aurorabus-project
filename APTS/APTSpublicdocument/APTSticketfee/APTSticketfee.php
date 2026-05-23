<?php
declare(strict_types=1);

/*
 * AuroraBus 後台第四層：收費標準調整儲存處理
 * - 僅處理 multipart/form-data
 * - 不使用資料庫、SQL、USP
 * - 正式管理項目包含 ticketfee.pdf、ticketfee.docx、ticketfee.txt
 * - ticketfee.txt 由 Word 原始檔自動擷取前 80 字產生
 * - 收費標準標題僅供後台畫面顯示，不建立任何標題設定檔
 */

header('Content-Type: text/plain; charset=UTF-8');
require_once __DIR__ . '/../../APTSauthguard.php';

function reply(bool $ok, string $message): never
{
    http_response_code($ok ? 200 : 400);
    echo ($ok ? 'OK|' : 'ERR|') . $message;
    exit;
}

function reply_json(bool $ok, string $message, array $extra = [], int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode(array_merge([
        'ok' => $ok,
        'message' => $message,
    ], $extra), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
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
        reply(false, '請同時上傳 PDF 與 Word 收費標準檔案');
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

function validate_preview_word_upload(): void
{
    if (!uploaded_file_present('wordFile')) {
        throw new RuntimeException('請選擇 Word 收費標準檔案');
    }

    $error = (int)($_FILES['wordFile']['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error !== UPLOAD_ERR_OK) {
        throw new RuntimeException('Word 上傳失敗，請重新選擇檔案');
    }

    $tmp = (string)($_FILES['wordFile']['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp) || filesize($tmp) <= 0) {
        throw new RuntimeException('Word 檔案不得為空');
    }

    $sourceName = (string)($_FILES['wordFile']['name'] ?? '');
    if (strtolower(pathinfo($sourceName, PATHINFO_EXTENSION)) !== 'docx') {
        throw new RuntimeException('Word 檔案僅接受 .docx');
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

function extract_word_xml_text(string $xml): string
{
    $xml = preg_replace('/<w:tab\s*\/>/i', "\t", $xml) ?? $xml;
    $xml = preg_replace('/<w:br\s*\/>/i', "\n", $xml) ?? $xml;
    $xml = preg_replace('/<\/w:tc>/i', "\t", $xml) ?? $xml;
    $xml = preg_replace('/<\/w:p>/i', "\n", $xml) ?? $xml;
    $xml = preg_replace('/<\/w:tr>/i', "\n", $xml) ?? $xml;

    $text = strip_tags($xml);
    $flags = ENT_QUOTES | (defined('ENT_XML1') ? ENT_XML1 : 0);
    $text = html_entity_decode($text, $flags, 'UTF-8');
    $text = str_replace(["\0", "\r"], ['', "\n"], $text);
    $text = preg_replace('/[ \t]+/u', ' ', $text) ?? $text;
    $text = preg_replace('/ *\n */u', "\n", $text) ?? $text;
    $text = preg_replace('/\n{3,}/u', "\n\n", $text) ?? $text;

    return trim($text);
}

function extract_docx_text(string $wordPath): string
{
    if (!is_file($wordPath)) {
        throw new RuntimeException('找不到 Word 原始檔');
    }

    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('伺服器未啟用 ZipArchive，無法讀取 Word 內容');
    }

    $zip = new ZipArchive();
    if ($zip->open($wordPath) !== true) {
        throw new RuntimeException('Word 檔案讀取失敗');
    }

    $parts = ['word/document.xml'];
    for ($index = 1; $index <= 20; $index++) {
        $parts[] = "word/header{$index}.xml";
        $parts[] = "word/footer{$index}.xml";
    }

    $texts = [];
    foreach ($parts as $part) {
        $xml = $zip->getFromName($part);
        if (is_string($xml) && $xml !== '') {
            $text = extract_word_xml_text($xml);
            if ($text !== '') {
                $texts[] = $text;
            }
        }
    }

    $zip->close();

    return trim(implode("\n\n", $texts));
}

function limit_text(string $text, int $maxLength = 80): string
{
    $text = trim($text);
    if ($text === '') {
        return '';
    }

    if (function_exists('mb_strlen') && function_exists('mb_substr')) {
        return mb_strlen($text, 'UTF-8') > $maxLength
            ? mb_substr($text, 0, $maxLength, 'UTF-8') . '...'
            : $text;
    }

    if (preg_match_all('/./us', $text, $matches) === 1) {
        return count($matches[0]) > $maxLength
            ? implode('', array_slice($matches[0], 0, $maxLength)) . '...'
            : $text;
    }

    return strlen($text) > $maxLength ? substr($text, 0, $maxLength) . '...' : $text;
}

function extract_docx_preview_text(string $wordPath): string
{
    return limit_text(extract_docx_text($wordPath), 80);
}

function write_txt_from_word(string $wordPath, string $txtPath): void
{
    $text = extract_docx_preview_text($wordPath);
    if (@file_put_contents($txtPath, $text, LOCK_EX) === false) {
        throw new RuntimeException('TXT 內容產生失敗，請確認資料夾權限是否正確');
    }
}

function replace_file_set(string $termsDir, string $pdfPath, string $wordPath, string $txtPath): void
{
    $pdfTemp = unique_path($termsDir, '.ticketfee.pdf.upload');
    $wordTemp = unique_path($termsDir, '.ticketfee.docx.upload');
    $txtTemp = unique_path($termsDir, '.ticketfee.txt.generate');
    $temps = [$pdfTemp, $wordTemp, $txtTemp];
    $targets = [$pdfPath, $wordPath, $txtPath];
    $backups = [];

    if (!move_uploaded_file((string)$_FILES['pdfFile']['tmp_name'], $pdfTemp)) {
        restore_files([], [], $temps);
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    if (!move_uploaded_file((string)$_FILES['wordFile']['tmp_name'], $wordTemp)) {
        restore_files([], [], $temps);
        reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
    }

    try {
        write_txt_from_word($wordTemp, $txtTemp);
    } catch (Throwable $e) {
        restore_files([], [], $temps);
        reply(false, $e->getMessage());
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

    if (!@rename($txtTemp, $txtPath)) {
        restore_files($targets, $backups, $temps);
        reply(false, 'TXT 內容產生失敗，請確認資料夾權限是否正確');
    }

    foreach ($backups as $backup) {
        if (is_file($backup)) {
            @unlink($backup);
        }
    }
}

$root = realpath(__DIR__ . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..');
if ($root === false) {
    if (trim((string)($_GET['action'] ?? '')) !== '') {
        reply_json(false, '儲存失敗，請確認檔案是否存在或權限是否正確', [], 500);
    }
    reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
}

$termsDir = $root . DIRECTORY_SEPARATOR . 'ticketfee';
if (!is_dir($termsDir) && !@mkdir($termsDir, 0775, true)) {
    if (trim((string)($_GET['action'] ?? '')) !== '') {
        reply_json(false, '儲存失敗，請確認檔案是否存在或權限是否正確', [], 500);
    }
    reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
}

$pdfPath = $termsDir . DIRECTORY_SEPARATOR . 'ticketfee.pdf';
$wordPath = $termsDir . DIRECTORY_SEPARATOR . 'ticketfee.docx';
$txtPath = $termsDir . DIRECTORY_SEPARATOR . 'ticketfee.txt';

$action = trim((string)($_GET['action'] ?? ''));

if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'getWordText') {
    try {
        reply_json(true, 'Word 文字已讀取', [
            'text' => extract_docx_preview_text($wordPath),
        ]);
    } catch (Throwable $e) {
        reply_json(false, $e->getMessage(), ['text' => ''], 404);
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'previewWordText') {
    try {
        validate_preview_word_upload();
        reply_json(true, 'Word 文字已讀取', [
            'text' => extract_docx_preview_text((string)$_FILES['wordFile']['tmp_name']),
        ]);
    } catch (Throwable $e) {
        reply_json(false, $e->getMessage(), ['text' => ''], 400);
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || $action !== '') {
    reply(false, '僅接受儲存提交');
}

apts_require_backend_guard(['A', 'B', 'C']);

$deleteMarked = (string)($_POST['deleteMarked'] ?? '0') === '1';
$pdfUploaded = uploaded_file_present('pdfFile');
$wordUploaded = uploaded_file_present('wordFile');

if ($deleteMarked && (!$pdfUploaded || !$wordUploaded)) {
    reply(false, '刪除後必須重新上傳 PDF 與 Word 收費標準檔案');
}

if ($pdfUploaded !== $wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 收費標準檔案');
}

if (!$pdfUploaded && !$wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 收費標準檔案');
}

if (!$pdfUploaded && !is_file($pdfPath)) {
    reply(false, '收費標準 PDF 不得為空');
}

if (!$wordUploaded && !is_file($wordPath)) {
    reply(false, '收費標準 Word 原始檔不得為空');
}

validate_upload('pdfFile', 'pdf', 'PDF 重新上傳');
validate_upload('wordFile', 'docx', 'Word 重新上傳');
replace_file_set($termsDir, $pdfPath, $wordPath, $txtPath);

reply(true, '收費標準已成功儲存');
?>
