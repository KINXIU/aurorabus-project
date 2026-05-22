<?php
header("Content-Type: application/json; charset=utf-8");

$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
    "Database" => "AuroraBus",
    "CharacterSet" => "UTF-8",
    "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);

if ($conn === false) {
    echo json_encode([
        "success" => false,
        "code" => "DB_CONN_FAIL",
        "message" => "db_connect_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}

$sql = "
    SELECT
        id,
        type,
        data,
        dataname,
        CONVERT(VARCHAR(10), 日期, 23) AS 日期,
        sortOrder
    FROM dbo.[客運須知附件]
    ORDER BY
        CASE
            WHEN type = N'運輸契約' THEN 1
            WHEN type = N'性騷擾防制' THEN 2
            ELSE 999
        END ASC,
        sortOrder ASC,
        id ASC
";

$stmt = sqlsrv_query($conn, $sql);

if ($stmt === false) {
    echo json_encode([
        "success" => false,
        "code" => "QUERY_FAIL",
        "message" => "query_failed",
        "detail" => sqlsrv_errors()
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    sqlsrv_close($conn);
    exit;
}

$list = [];

while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $list[] = $row;
}

sqlsrv_free_stmt($stmt);
sqlsrv_close($conn);

echo json_encode([
    "success" => true,
    "客運須知附件" => $list
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
?>