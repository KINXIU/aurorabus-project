<?php
declare(strict_types=1);

/*
 * AuroraBus 後台第四層：公司簡介調整儲存處理
 * - 僅處理 multipart/form-data
 * - 不提供 JSON API，不使用資料庫、SQL、USP
 * - 正式管理項目包含 introduction.pdf、introduction.docx、introduction.txt
 * - introduction.txt 由上傳 Word 擷取前 80 字後加上 ... 自動產生
 * - 公司簡介標題僅供後台畫面顯示，不建立任何標題設定檔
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


function upload_error_message(int $error): string
{
    return match ($error) {
        UPLOAD_ERR_INI_SIZE => '檔案超過 php.ini 的 upload_max_filesize 限制',
        UPLOAD_ERR_FORM_SIZE => '檔案超過表單允許大小',
        UPLOAD_ERR_PARTIAL => '檔案只有部分上傳，請重新選擇檔案',
        UPLOAD_ERR_NO_FILE => '沒有收到檔案',
        UPLOAD_ERR_NO_TMP_DIR => '伺服器缺少暫存資料夾',
        UPLOAD_ERR_CANT_WRITE => '伺服器無法寫入暫存檔案',
        UPLOAD_ERR_EXTENSION => 'PHP 擴充功能中止檔案上傳',
        default => '未知上傳錯誤代碼：' . $error,
    };
}

function validate_upload(string $key, string $extension, string $label): void
{
    if (!uploaded_file_present($key)) {
        reply(false, '請同時上傳 PDF 與 Word 公司簡介檔案');
    }

    $error = (int)($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error !== UPLOAD_ERR_OK) {
        reply(false, $label . '上傳失敗：' . upload_error_message($error));
    }

    $tmp = (string)($_FILES[$key]['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) {
        reply(false, $label . '暫存檔不存在，可能是檔案大小超過伺服器限制或暫存資料夾權限異常');
    }

    if (filesize($tmp) <= 0) {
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
        throw new RuntimeException('請選擇 Word 公司簡介檔案');
    }

    $error = (int)($_FILES['wordFile']['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error !== UPLOAD_ERR_OK) {
        throw new RuntimeException('Word 上傳失敗：' . upload_error_message($error));
    }

    $tmp = (string)($_FILES['wordFile']['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) {
        throw new RuntimeException('Word 暫存檔不存在，可能是檔案大小超過伺服器限制或暫存資料夾權限異常');
    }

    if (filesize($tmp) <= 0) {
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

function extract_docx_text(string $docxPath): string
{
    if (!is_file($docxPath)) {
        return '';
    }

    if (!class_exists('ZipArchive')) {
        return '';
    }

    $zip = new ZipArchive();
    if ($zip->open($docxPath) !== true) {
        return '';
    }

    $xml = $zip->getFromName('word/document.xml');
    $zip->close();

    if ($xml === false || trim($xml) === '') {
        return '';
    }

    $xml = str_replace(['</w:p>', '</w:tr>'], "
", $xml);
    $xml = preg_replace('/<w:tab\/>/', "	", $xml) ?? $xml;
    $xml = preg_replace('/<[^>]+>/', '', $xml) ?? $xml;
    $xml = html_entity_decode($xml, ENT_QUOTES | ENT_XML1, 'UTF-8');

    return normalize_text($xml);
}

function decode_pdf_literal_string(string $value): string
{
    $value = substr($value, 1, -1);
    $value = preg_replace('/\\([nrtbf\\()])/', ' ', $value) ?? $value;
    $value = preg_replace('/\\[0-7]{1,3}/', ' ', $value) ?? $value;
    return $value;
}

function decode_pdf_hex_string(string $hex): string
{
    $hex = preg_replace('/\s+/', '', $hex) ?? '';
    if ($hex === '' || strlen($hex) < 4) {
        return '';
    }

    if (strlen($hex) % 2 === 1) {
        $hex .= '0';
    }

    $binary = @hex2bin($hex);
    if ($binary === false || $binary === '') {
        return '';
    }

    if (strncmp($binary, "\xFE\xFF", 2) === 0) {
        $body = substr($binary, 2);
        return function_exists('mb_convert_encoding')
            ? (string)mb_convert_encoding($body, 'UTF-8', 'UTF-16BE')
            : $body;
    }

    if (strpos($binary, "\x00") !== false && function_exists('mb_convert_encoding')) {
        $converted = @mb_convert_encoding($binary, 'UTF-8', 'UTF-16BE');
        if (is_string($converted) && trim($converted) !== '') {
            return $converted;
        }
    }

    return $binary;
}

function inflate_pdf_streams(string $data): string
{
    $collected = $data;

    if (!preg_match_all('/<<(.*?)>>\s*stream\r?\n(.*?)\r?\nendstream/s', $data, $matches, PREG_SET_ORDER)) {
        return $collected;
    }

    foreach ($matches as $match) {
        $dictionary = $match[1] ?? '';
        $stream = $match[2] ?? '';

        if (str_contains($dictionary, '/FlateDecode')) {
            $inflated = @gzuncompress($stream);
            if ($inflated === false) {
                $inflated = @gzdecode($stream);
            }
            if (is_string($inflated) && $inflated !== '') {
                $collected .= "\n" . $inflated;
            }
        } else {
            $collected .= "\n" . $stream;
        }
    }

    return $collected;
}

function normalize_text(string $text): string
{
    $text = str_replace(["\0", "\r", "\n", "\t"], ' ', $text);
    $text = preg_replace('/\s+/u', ' ', $text) ?? $text;
    $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]+/u', '', $text) ?? $text;
    return trim($text);
}

function extract_pdf_text(string $pdfPath): string
{
    $data = @file_get_contents($pdfPath);
    if ($data === false || $data === '') {
        return '';
    }

    $textData = inflate_pdf_streams($data);
    $pieces = [];

    if (preg_match_all('/\((?:\\.|[^\\()])*\)/s', $textData, $literalMatches)) {
        foreach ($literalMatches[0] as $literal) {
            $pieces[] = decode_pdf_literal_string($literal);
        }
    }

    if (preg_match_all('/<([0-9A-Fa-f\s]{4,})>/', $textData, $hexMatches)) {
        foreach ($hexMatches[1] as $hex) {
            $pieces[] = decode_pdf_hex_string($hex);
        }
    }

    $text = normalize_text(implode(' ', $pieces));
    $text = preg_replace('/\b(BT|ET|Tf|Td|TJ|Tj|rg|RG|cm|q|Q|re|S|f)\b/u', ' ', $text) ?? $text;
    return normalize_text($text);
}

function first_80_chars_with_dots(string $text): string
{
    $text = normalize_text($text);
    if ($text === '') {
        reply(false, 'TXT 摘要產生失敗，請確認 Word 內容是否可擷取文字');
    }

    if (function_exists('mb_substr')) {
        return mb_substr($text, 0, 80, 'UTF-8') . '...';
    }

    return substr($text, 0, 240) . '...';
}

function write_word_summary_txt(string $wordTemp, string $txtTemp): void
{
    $summary = first_80_chars_with_dots(extract_docx_text($wordTemp));

    if (@file_put_contents($txtTemp, $summary, LOCK_EX) === false) {
        reply(false, 'TXT 摘要產生失敗，請確認資料夾權限是否正確');
    }
}

function rollback_written_files(array $targets, array $backups, array $temps): void
{
    foreach ($targets as $target) {
        if (is_file($target)) {
            @unlink($target);
        }
    }

    foreach ($backups as $target => $backup) {
        if (is_file($backup)) {
            @copy($backup, $target);
        }
    }

    foreach ($temps as $temp) {
        if (is_file($temp)) {
            @unlink($temp);
        }
    }
}

function write_target_file(string $source, string $target, string $label): void
{
    $directory = dirname($target);

    if (!is_dir($directory) || !is_writable($directory)) {
        reply(false, $label . ' 寫入失敗，請確認 introduction 資料夾是否存在且可寫入');
    }

    if (is_file($target) && !is_writable($target)) {
        reply(false, $label . ' 寫入失敗，既有檔案沒有覆寫權限：' . basename($target));
    }

    clearstatcache(true, $target);

    if (!@copy($source, $target)) {
        reply(false, $label . ' 正式檔寫入失敗，請確認檔案是否被開啟、鎖定或權限不足：' . basename($target));
    }

    clearstatcache(true, $target);

    if (!is_file($target) || filesize($target) <= 0) {
        reply(false, $label . ' 正式檔寫入後驗證失敗，請確認資料夾權限：' . basename($target));
    }
}

function replace_file_set(string $termsDir, string $pdfPath, string $wordPath, string $txtPath): void
{
    $pdfTemp = unique_path($termsDir, '.introduction.pdf.upload');
    $wordTemp = unique_path($termsDir, '.introduction.docx.upload');
    $txtTemp = unique_path($termsDir, '.introduction.txt.generate');
    $temps = [$pdfTemp, $wordTemp, $txtTemp];
    $targets = [$pdfPath, $wordPath, $txtPath];
    $backups = [];

    if (!is_writable($termsDir)) {
        reply(false, 'introduction 資料夾不可寫入，請確認資料夾權限');
    }

    if (!move_uploaded_file((string)$_FILES['pdfFile']['tmp_name'], $pdfTemp)) {
        rollback_written_files([], [], $temps);
        reply(false, 'PDF 暫存檔搬移失敗，請確認 introduction 資料夾權限與伺服器暫存目錄權限');
    }

    if (!move_uploaded_file((string)$_FILES['wordFile']['tmp_name'], $wordTemp)) {
        rollback_written_files([], [], $temps);
        reply(false, 'Word 暫存檔搬移失敗，請確認 introduction 資料夾權限與伺服器暫存目錄權限');
    }

    write_word_summary_txt($wordTemp, $txtTemp);

    foreach ($targets as $target) {
        if (is_file($target)) {
            $backup = unique_path($termsDir, '.' . basename($target) . '.bak');

            if (@copy($target, $backup)) {
                $backups[$target] = $backup;
            }
        }
    }

    try {
        write_target_file($pdfTemp, $pdfPath, 'PDF');
        write_target_file($wordTemp, $wordPath, 'Word');
        write_target_file($txtTemp, $txtPath, 'TXT 摘要');
    } catch (Throwable $e) {
        rollback_written_files($targets, $backups, $temps);
        reply(false, $e->getMessage());
    }

    foreach ($temps as $temp) {
        if (is_file($temp)) {
            @unlink($temp);
        }
    }

    foreach ($backups as $backup) {
        if (is_file($backup)) {
            @unlink($backup);
        }
    }
}


$action = trim((string)($_GET['action'] ?? ''));

if ($_SERVER['REQUEST_METHOD'] !== 'POST' && $action === '') {
    reply(false, '僅接受儲存提交');
}

apts_require_backend_guard(['A', 'B', 'C']);

$root = realpath(__DIR__ . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..');
if ($root === false) {
    if ($action !== '') {
        reply_json(false, '儲存失敗，請確認檔案是否存在或權限是否正確', [], 500);
    }
    reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
}

$termsDir = $root . DIRECTORY_SEPARATOR . 'introduction';
if (!is_dir($termsDir) && !@mkdir($termsDir, 0775, true)) {
    if ($action !== '') {
        reply_json(false, '儲存失敗，請確認檔案是否存在或權限是否正確', [], 500);
    }
    reply(false, '儲存失敗，請確認檔案是否存在或權限是否正確');
}

$pdfPath = $termsDir . DIRECTORY_SEPARATOR . 'introduction.pdf';
$wordPath = $termsDir . DIRECTORY_SEPARATOR . 'introduction.docx';
$txtPath = $termsDir . DIRECTORY_SEPARATOR . 'introduction.txt';

if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'getSummaryText') {
    if (!is_file($txtPath)) {
        reply_json(false, 'TXT 摘要檔不存在，請重新上傳 PDF 與 Word 讓系統重建 TXT', ['text' => ''], 404);
    }

    $text = @file_get_contents($txtPath);
    if ($text === false) {
        reply_json(false, '公司簡介摘要讀取失敗', ['text' => ''], 500);
    }

    reply_json(true, '公司簡介摘要已讀取', [
        'text' => trim($text),
    ]);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'previewSummaryText') {
    try {
        validate_preview_word_upload();
        reply_json(true, '公司簡介摘要已讀取', [
            'text' => first_80_chars_with_dots(extract_docx_text((string)$_FILES['wordFile']['tmp_name'])),
        ]);
    } catch (Throwable $e) {
        reply_json(false, $e->getMessage(), ['text' => ''], 400);
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || $action !== '') {
    reply(false, '僅接受儲存提交');
}

$deleteMarked = (string)($_POST['deleteMarked'] ?? '0') === '1';
$pdfUploaded = uploaded_file_present('pdfFile');
$wordUploaded = uploaded_file_present('wordFile');

if ($deleteMarked && (!$pdfUploaded || !$wordUploaded)) {
    reply(false, '刪除後必須重新上傳 PDF 與 Word 公司簡介檔案');
}

if ($pdfUploaded !== $wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 公司簡介檔案');
}

if (!$pdfUploaded && !$wordUploaded) {
    reply(false, '請同時上傳 PDF 與 Word 公司簡介檔案');
}

if (!$pdfUploaded && !is_file($pdfPath)) {
    reply(false, '公司簡介 PDF 不得為空');
}

if (!$wordUploaded && !is_file($wordPath)) {
    reply(false, '公司簡介 Word 原始檔不得為空');
}

if (!$pdfUploaded && !is_file($txtPath)) {
    reply(false, '公司簡介 TXT 摘要檔需由 Word 重新產生');
}

validate_upload('pdfFile', 'pdf', 'PDF 重新上傳');
validate_upload('wordFile', 'docx', 'Word 重新上傳');
replace_file_set($termsDir, $pdfPath, $wordPath, $txtPath);

reply(true, '公司簡介已成功儲存');
?>
