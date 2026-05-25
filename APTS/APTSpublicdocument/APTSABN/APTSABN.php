<?php
declare(strict_types=1);

/*
 * APTSABN.php
 * AuroraBus 後台第四層：客運須知調整
 *
 * 規則：
 * - SQL data 固定存：客運須知附件/類別/檔名.pdf
 * - SQL data 不可包含 ABN/
 * - SQL data 不可出現 .pdf.pdf
 * - 編輯同一筆資料時，若重新上傳 PDF / Word：
 *   1. 先用 SQL 舊檔名覆蓋本地舊 PDF / Word
 *   2. 覆蓋成功後，再複寫到新檔名 / 新類別位置
 *   3. 最後才更新 SQL 的 data 與 dataname
 * - 若只改標題 / 類別但沒有重新上傳：
 *   將舊 PDF / Word 複寫到新檔名 / 新類別位置，舊檔保留供查驗
 */

header('Content-Type: application/json; charset=UTF-8');
require_once __DIR__ . '/../../APTSauthguard.php';

const SERVER_NAME = 'localhost\\SQLEXPRESS01';
const DATABASE_NAME = 'AuroraBus';
const TABLE_NAME = '客運須知附件';
const ABN_FOLDER = 'ABN';
const NOTICE_FOLDER = '客運須知附件';
const ALLOWED_TYPES = ['運輸契約', '性騷擾防制'];

function reply(bool $success, string $message = '', array $extra = [], int $status = 200): never
{
    http_response_code($status);

    echo json_encode(array_merge([
        'success' => $success,
        'message' => $message,
    ], $extra), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

    exit;
}

function fail(string $message, int $status = 400, array $extra = []): never
{
    reply(false, $message, $extra, $status);
}

function sql_error_message(string $fallback): string
{
    $errors = sqlsrv_errors(SQLSRV_ERR_ERRORS);

    if (!is_array($errors) || count($errors) === 0) {
        return $fallback;
    }

    $parts = [];

    foreach ($errors as $error) {
        $message = trim((string)($error['message'] ?? ''));

        if ($message !== '') {
            $parts[] = $message;
        }
    }

    $message = trim(implode('；', $parts));
    return $message !== '' ? $message : $fallback;
}

function connect_db()
{
    $conn = sqlsrv_connect(SERVER_NAME, [
        'Database' => DATABASE_NAME,
        'CharacterSet' => 'UTF-8',
        'Encrypt' => false,
        'TrustServerCertificate' => true,
    ]);

    if ($conn === false) {
        fail('資料庫連線失敗', 500, ['detail' => sqlsrv_errors()]);
    }

    return $conn;
}

function usp_query($conn, string $action, array $params = [])
{
    $stmt = sqlsrv_query(
        $conn,
        "EXEC dbo.usp_APTSABN @Action = ?, @Id = ?, @Type = ?, @Data = ?, @Dataname = ?, @NoticeDate = ?, @SortOrder = ?, @ExcludeId = ?",
        [
            $action,
            $params['id'] ?? null,
            $params['type'] ?? null,
            $params['data'] ?? null,
            $params['dataname'] ?? null,
            $params['date'] ?? null,
            $params['sortOrder'] ?? null,
            $params['excludeId'] ?? null,
        ]
    );

    if ($stmt === false) {
        fail(sql_error_message('客運須知附件資料庫操作失敗'), 500);
    }

    return $stmt;
}

function usp_fetch_all($conn, string $action, array $params = []): array
{
    $stmt = usp_query($conn, $action, $params);
    $rows = [];

    while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
        $rows[] = $row;
    }

    sqlsrv_free_stmt($stmt);
    return $rows;
}

function usp_fetch_one($conn, string $action, array $params = []): ?array
{
    $rows = usp_fetch_all($conn, $action, $params);
    return $rows[0] ?? null;
}

function usp_fetch_one_or_throw($conn, string $action, array $params = []): ?array
{
    $stmt = sqlsrv_query(
        $conn,
        "EXEC dbo.usp_APTSABN @Action = ?, @Id = ?, @Type = ?, @Data = ?, @Dataname = ?, @NoticeDate = ?, @SortOrder = ?, @ExcludeId = ?",
        [
            $action,
            $params['id'] ?? null,
            $params['type'] ?? null,
            $params['data'] ?? null,
            $params['dataname'] ?? null,
            $params['date'] ?? null,
            $params['sortOrder'] ?? null,
            $params['excludeId'] ?? null,
        ]
    );

    if ($stmt === false) {
        throw new RuntimeException(sql_error_message('客運須知附件資料庫操作失敗'));
    }

    $row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC);
    sqlsrv_free_stmt($stmt);

    return is_array($row) ? $row : null;
}

function project_root(): string
{
    $root = realpath(__DIR__ . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..' . DIRECTORY_SEPARATOR . '..');

    if ($root === false) {
        fail('無法判斷專案根目錄，請確認第四層檔案位置是否正確', 500);
    }

    return $root;
}

function normalize_slash(string $path): string
{
    return str_replace('\\', '/', $path);
}

function remove_invalid_filename_chars(string $name): string
{
    $name = trim($name);
    $name = str_replace(["\0", '/', '\\', ':', '*', '?', '"', '<', '>', '|'], '', $name);
    $name = preg_replace('/\s+/u', ' ', $name) ?? $name;

    return trim($name);
}

function ensure_pdf_name(string $name): string
{
    $name = remove_invalid_filename_chars($name);

    do {
        $old = $name;
        $name = preg_replace('/\.pdf$/iu', '', $name) ?? $name;
        $name = preg_replace('/\.docx$/iu', '', $name) ?? $name;
        $name = trim($name);
    } while ($old !== $name);

    if ($name === '') {
        fail('文件名稱不可空白');
    }

    return $name . '.pdf';
}

function word_name_from_pdf_name(string $pdfName): string
{
    return preg_replace('/\.pdf$/iu', '.docx', $pdfName) ?? ($pdfName . '.docx');
}

function validate_notice_data_path(string $data): string
{
    $data = normalize_slash(trim($data));
    $data = ltrim($data, '/');

    if ($data === '') {
        fail('資料庫檔案路徑不可空白');
    }

    if (str_contains($data, '..')) {
        fail('資料庫檔案路徑不合法');
    }

    if (str_starts_with($data, ABN_FOLDER . '/')) {
        fail('資料庫檔案路徑格式錯誤：data 不可包含 ABN/ 前綴');
    }

    if (!str_starts_with($data, NOTICE_FOLDER . '/')) {
        fail('資料庫檔案路徑格式錯誤：data 必須從 客運須知附件/ 開始');
    }

    if (!preg_match('/\.pdf$/iu', $data)) {
        fail('資料庫檔案路徑格式錯誤：data 必須指向 PDF 檔案');
    }

    if (preg_match('/\.pdf\.pdf$/iu', $data)) {
        fail('資料庫檔案路徑格式錯誤：data 不可出現 .pdf.pdf');
    }

    return $data;
}

function data_path_for(string $type, string $pdfName): string
{
    return validate_notice_data_path(NOTICE_FOLDER . '/' . $type . '/' . ensure_pdf_name($pdfName));
}

function absolute_path_from_data(string $root, string $data): string
{
    $data = validate_notice_data_path($data);

    return $root
        . DIRECTORY_SEPARATOR
        . ABN_FOLDER
        . DIRECTORY_SEPARATOR
        . str_replace('/', DIRECTORY_SEPARATOR, $data);
}

function word_path_from_pdf_path(string $pdfPath): string
{
    return preg_replace('/\.pdf$/iu', '.docx', $pdfPath) ?? ($pdfPath . '.docx');
}

function public_url_from_data(string $data): string
{
    $data = validate_notice_data_path($data);

    return '../../../'
        . ABN_FOLDER
        . '/'
        . implode('/', array_map('rawurlencode', explode('/', $data)));
}

function uploaded_file_present(string $key): bool
{
    return isset($_FILES[$key])
        && is_array($_FILES[$key])
        && (int)($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;
}

function validate_upload(string $key, string $extension, string $label): void
{
    if (!uploaded_file_present($key)) {
        fail('PDF 與 Word 缺一不可');
    }

    $error = (int)($_FILES[$key]['error'] ?? UPLOAD_ERR_NO_FILE);

    if ($error !== UPLOAD_ERR_OK) {
        fail($label . '上傳失敗，請重新選擇檔案');
    }

    $tmp = (string)($_FILES[$key]['tmp_name'] ?? '');

    if ($tmp === '' || !is_uploaded_file($tmp) || filesize($tmp) <= 0) {
        fail($label . '不得為空');
    }

    $sourceName = (string)($_FILES[$key]['name'] ?? '');
    $sourceExtension = strtolower(pathinfo($sourceName, PATHINFO_EXTENSION));

    if ($sourceExtension !== $extension) {
        fail($label . '僅接受 .' . $extension);
    }
}

function require_pair_uploads(): void
{
    validate_upload('pdfFile', 'pdf', 'PDF 檔案');
    validate_upload('wordFile', 'docx', 'Word 檔案');
}

function pair_upload_state(): array
{
    return [
        uploaded_file_present('pdfFile'),
        uploaded_file_present('wordFile'),
    ];
}

function ensure_directory(string $directory): void
{
    if (!is_dir($directory) && !@mkdir($directory, 0775, true)) {
        fail('建立資料夾失敗，請確認權限是否正確');
    }
}

function unlink_if_file(string $path): void
{
    if (is_file($path) && !@unlink($path)) {
        fail('刪除檔案失敗：' . basename($path));
    }
}

function fetch_notice_items($conn, string $root): array
{
    $items = [];

    foreach (usp_fetch_all($conn, 'list') as $row) {
        $data = (string)($row['data'] ?? '');
        $pdfPath = absolute_path_from_data($root, $data);
        $wordPath = word_path_from_pdf_path($pdfPath);

        $row['pdfExists'] = is_file($pdfPath);
        $row['wordExists'] = is_file($wordPath);
        $row['pdfUrl'] = $row['pdfExists'] ? public_url_from_data($data) : '';
        $row['wordFileName'] = basename($wordPath);

        $items[] = $row;
    }

    return $items;
}

function fetch_trigger_info($conn): array
{
    $names = [];

    foreach (usp_fetch_all($conn, 'triggerInfo') as $row) {
        $names[] = (string)($row['name'] ?? '');
    }

    return [
        'count' => count($names),
        'names' => $names,
    ];
}

function get_notice_by_id($conn, int $id): ?array
{
    return usp_fetch_one($conn, 'getById', ['id' => $id]);
}

function count_items_by_type($conn, string $type, ?int $excludeId = null): int
{
    $row = usp_fetch_one($conn, 'countByType', [
        'type' => $type,
        'excludeId' => $excludeId,
    ]);

    return (int)($row['cnt'] ?? 0);
}

function validate_sort_range($conn, string $type, int $sortOrder, ?int $excludeId = null): void
{
    $max = count_items_by_type($conn, $type, $excludeId) + 1;

    if ($sortOrder < 1 || $sortOrder > $max) {
        fail('排序需為此類別 1 到 ' . $max . ' 的正整數');
    }
}

function read_required_text(string $key, string $label): string
{
    $value = trim((string)($_POST[$key] ?? ''));

    if ($value === '') {
        fail($label . '不可空白');
    }

    return $value;
}

function read_required_int(string $key, string $label): int
{
    $value = trim((string)($_POST[$key] ?? ''));

    if ($value === '' || !ctype_digit($value) || (int)$value <= 0) {
        fail($label . '必須為正整數');
    }

    return (int)$value;
}

function read_notice_form(): array
{
    $type = read_required_text('type', '項目種類');

    if (!in_array($type, ALLOWED_TYPES, true)) {
        fail('項目種類只能選擇運輸契約或性騷擾防制');
    }

    $date = read_required_text('date', '發佈日期');

    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        fail('發佈日期格式錯誤');
    }

    $dataname = ensure_pdf_name(read_required_text('dataname', '文件名稱'));
    $sortOrder = read_required_int('sortOrder', '排序');

    return [
        'type' => $type,
        'date' => $date,
        'dataname' => $dataname,
        'sortOrder' => $sortOrder,
    ];
}

function move_upload_pair_to_targets(string $targetPdf, string $targetWord): array
{
    require_pair_uploads();

    $targetDir = dirname($targetPdf);
    ensure_directory($targetDir);
    @chmod($targetDir, 0775);

    if (!move_uploaded_file((string)$_FILES['pdfFile']['tmp_name'], $targetPdf)) {
        fail('PDF 正式檔寫入失敗，請關閉既有 PDF、確認檔案不是唯讀，並檢查資料夾權限：' . basename($targetPdf));
    }

    @chmod($targetPdf, 0664);

    if (!move_uploaded_file((string)$_FILES['wordFile']['tmp_name'], $targetWord)) {
        fail('Word 正式檔寫入失敗，請關閉既有 Word、確認檔案不是唯讀，並檢查資料夾權限：' . basename($targetWord));
    }

    @chmod($targetWord, 0664);

    return [];
}

function restore_file_operation(array $targets, array $backups, array $temps): void
{
    foreach ($temps as $temp) {
        if (is_file($temp)) {
            @unlink($temp);
        }
    }
}

function cleanup_backups(array $backups): void
{
    foreach ($backups as $backup) {
        if (is_file($backup)) {
            @unlink($backup);
        }
    }
}

function move_existing_pair(string $oldPdf, string $oldWord, string $newPdf, string $newWord): array
{
    if ($oldPdf === $newPdf && $oldWord === $newWord) {
        return [];
    }

    if (!is_file($oldPdf) || !is_file($oldWord)) {
        fail('目前 PDF 或 Word 缺檔，必須重新上傳完整 PDF 與 Word');
    }

    ensure_directory(dirname($newPdf));
    @chmod(dirname($newPdf), 0775);

    if ($oldPdf !== $newPdf) {
        if (!@copy($oldPdf, $newPdf)) {
            fail('PDF 檔案複寫成新檔名失敗，請確認來源檔案與目標資料夾權限：' . basename($newPdf));
        }

        @chmod($newPdf, 0664);
    }

    if ($oldWord !== $newWord) {
        if (!@copy($oldWord, $newWord)) {
            if ($oldPdf !== $newPdf && is_file($newPdf)) {
                @unlink($newPdf);
            }

            fail('Word 檔案複寫成新檔名失敗，請確認來源檔案與目標資料夾權限：' . basename($newWord));
        }

        @chmod($newWord, 0664);
    }

    return [];
}

function overwrite_upload_pair_then_copy_to_new_name(string $oldPdf, string $oldWord, string $newPdf, string $newWord): array
{
    require_pair_uploads();

    ensure_directory(dirname($oldPdf));
    @chmod(dirname($oldPdf), 0775);

    if (!move_uploaded_file((string)$_FILES['pdfFile']['tmp_name'], $oldPdf)) {
        fail('PDF 舊檔名覆蓋失敗，請關閉既有 PDF、確認檔案不是唯讀，並檢查資料夾權限：' . basename($oldPdf));
    }

    @chmod($oldPdf, 0664);

    if (!move_uploaded_file((string)$_FILES['wordFile']['tmp_name'], $oldWord)) {
        fail('Word 舊檔名覆蓋失敗，請關閉既有 Word、確認檔案不是唯讀，並檢查資料夾權限：' . basename($oldWord));
    }

    @chmod($oldWord, 0664);

    return move_existing_pair($oldPdf, $oldWord, $newPdf, $newWord);
}

function delete_pair_by_data(string $root, string $data): void
{
    $pdfPath = absolute_path_from_data($root, $data);
    $wordPath = word_path_from_pdf_path($pdfPath);

    unlink_if_file($pdfPath);
    unlink_if_file($wordPath);
}

function handle_list(): never
{
    $root = project_root();
    $conn = connect_db();

    $items = fetch_notice_items($conn, $root);
    $triggerInfo = fetch_trigger_info($conn);

    sqlsrv_close($conn);

    reply(true, 'OK', [
        'items' => $items,
        'triggerInfo' => $triggerInfo,
    ]);
}

function handle_add($conn, string $root): never
{
    $form = read_notice_form();

    validate_sort_range($conn, $form['type'], $form['sortOrder']);
    require_pair_uploads();

    $data = data_path_for($form['type'], $form['dataname']);
    $targetPdf = absolute_path_from_data($root, $data);
    $targetWord = word_path_from_pdf_path($targetPdf);

    $backups = move_upload_pair_to_targets($targetPdf, $targetWord);

    try {
        $row = usp_fetch_one_or_throw($conn, 'add', [
            'type' => $form['type'],
            'data' => $data,
            'dataname' => $form['dataname'],
            'date' => $form['date'],
            'sortOrder' => $form['sortOrder'],
        ]);
    } catch (Throwable $e) {
        restore_file_operation([$targetPdf, $targetWord], $backups, []);
        fail($e->getMessage() ?: '新增客運須知附件失敗', 500);
    }

    $newId = (int)($row['id'] ?? 0);

    if ($newId <= 0) {
        restore_file_operation([$targetPdf, $targetWord], $backups, []);
        fail('取得新增資料編號失敗', 500);
    }

    cleanup_backups($backups);
    reply(true, '客運須知附件已新增');
}

function handle_update($conn, string $root): never
{
    $id = read_required_int('id', '資料編號');

    $current = get_notice_by_id($conn, $id);

    if ($current === null) {
        fail('找不到要修改的客運須知附件資料');
    }

    $form = read_notice_form();
    [$pdfUploaded, $wordUploaded] = pair_upload_state();

    if ($pdfUploaded !== $wordUploaded) {
        fail('PDF 與 Word 必須成對上傳');
    }

    validate_sort_range($conn, $form['type'], $form['sortOrder'], $id);

    $newData = data_path_for($form['type'], $form['dataname']);
    $newPdf = absolute_path_from_data($root, $newData);
    $newWord = word_path_from_pdf_path($newPdf);

    $oldPdf = absolute_path_from_data($root, (string)$current['data']);
    $oldWord = word_path_from_pdf_path($oldPdf);

    $backups = [];

    if ($pdfUploaded && $wordUploaded) {
        /*
         * 關鍵規則：
         * 同一筆資料編輯狀態下重新上傳時，
         * 先以 SQL 舊檔名覆蓋本地舊 PDF / Word，
         * 覆蓋成功後，再複寫到新名稱 / 新類別路徑，
         * 最後才更新 SQL 的 data 與 dataname。
         */
        $backups = overwrite_upload_pair_then_copy_to_new_name($oldPdf, $oldWord, $newPdf, $newWord);
    } else {
        /*
         * 沒重新上傳，只改標題 / 類別 / 排序：
         * 若檔名或類別改變，複寫舊 PDF / Word 到新正式路徑。
         * 舊檔保留供查驗。
         */
        $backups = move_existing_pair($oldPdf, $oldWord, $newPdf, $newWord);
    }

    try {
        $row = usp_fetch_one_or_throw($conn, 'update', [
            'id' => $id,
            'type' => $form['type'],
            'data' => $newData,
            'dataname' => $form['dataname'],
            'date' => $form['date'],
            'sortOrder' => $form['sortOrder'],
        ]);
    } catch (Throwable $e) {
        restore_file_operation([$newPdf, $newWord], $backups, []);
        fail($e->getMessage() ?: '更新客運須知附件失敗', 500);
    }

    if ((int)($row['affected'] ?? 0) < 1) {
        restore_file_operation([$newPdf, $newWord], $backups, []);
        fail('更新客運須知附件失敗', 500);
    }

    cleanup_backups($backups);
    reply(true, '客運須知附件已更新');
}

function handle_delete($conn, string $root): never
{
    $id = read_required_int('id', '資料編號');

    $current = get_notice_by_id($conn, $id);

    if ($current === null) {
        fail('找不到要刪除的客運須知附件資料');
    }

    $row = usp_fetch_one($conn, 'delete', ['id' => $id]);

    if ((int)($row['affected'] ?? 0) < 1) {
        fail('刪除客運須知附件資料失敗', 500);
    }

    delete_pair_by_data($root, (string)$current['data']);
    reply(true, '客運須知附件已刪除');
}

function handle_delete_all($conn, string $root): never
{
    $items = usp_fetch_all($conn, 'deleteAll');

    if (count($items) === 0) {
        fail('目前沒有可刪除的客運須知附件資料');
    }

    foreach ($items as $item) {
        delete_pair_by_data($root, (string)$item['data']);
    }

    reply(true, '全部客運須知附件已刪除');
}

$action = trim((string)($_GET['action'] ?? 'list'));

if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'list') {
    handle_list();
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || $action !== 'save') {
    fail('不支援的操作', 405);
}

$mode = trim((string)($_POST['mode'] ?? ''));
$root = project_root();
$conn = connect_db();

apts_require_backend_guard(['A', 'B', 'C']);

try {
    match ($mode) {
        'add' => handle_add($conn, $root),
        'update' => handle_update($conn, $root),
        'delete' => handle_delete($conn, $root),
        'deleteAll' => handle_delete_all($conn, $root),
        default => fail('未知的儲存模式'),
    };
} finally {
    if (isset($conn) && $conn) {
        sqlsrv_close($conn);
    }
}