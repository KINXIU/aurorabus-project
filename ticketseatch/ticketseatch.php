<?php
/* ========================================================================== */
/* [A 模組資訊] ticketseatch.php | 票價查詢直送：路線/站點/順逆行票價 */
/* 類型：資料輸出端點（SQL Server → PHP 虛擬 JSON，直送 JS，不存實體檔） */
/* 輸出 Key：路線資料集、站點資訊、順行票價表、逆行票價表 */
/* ========================================================================== */

header("Content-Type: application/json; charset=utf-8");

// ------------------------------
// 0) DB 連線
// ------------------------------
$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
  "Database" => "專題",
  "CharacterSet" => "UTF-8",
  "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);
if ($conn === false) {
  echo json_encode([
    "error" => "DB_CONNECT_FAILED",
    "message" => "資料庫連線失敗",
    "db_error" => sqlsrv_errors() // ✅ 顯示底層連線錯誤
  ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

// routeID 排序（數字優先 → 再字串）
$routeOrder = "
  CASE WHEN TRY_CONVERT(int, RTRIM(routeID)) IS NULL THEN 1 ELSE 0 END,
  TRY_CONVERT(int, RTRIM(routeID)),
  RTRIM(routeID)
";

// ------------------------------
// 1) 共用：查詢並取回陣列
// ------------------------------
function fetchAll($conn, string $sql, callable $mapRow): array {
  $stmt = sqlsrv_query($conn, $sql);
  if ($stmt === false) {
    return [null, sqlsrv_errors()]; // ✅ 捕捉 SQL 錯誤
  }

  $rows = [];
  while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $rows[] = $mapRow($row);
  }

  sqlsrv_free_stmt($stmt);
  return [$rows, null];
}

// ✅ 升級：如果失敗，直接把資料庫的真實錯誤 ($dbErr) 吐給前端看！
function failAndExit($conn, string $code, string $message, $dbErr = null): void {
  if ($conn) sqlsrv_close($conn);
  $res = [
    "error" => $code,
    "message" => $message
  ];
  if ($dbErr) {
    $res["db_error"] = $dbErr;
  }
  echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

// ------------------------------
// 2) 四張表：路線 / 站點 / 順行票價 / 逆行票價
// ------------------------------

// 2-1 路線資料集
$sqlRoutes = "
  SELECT
    RTRIM(routeID) AS routeID,
    routename,
    routestart,
    routefinish,
    routearea,
    routestyle,
    billing,
    tickettype,
    feetickettype
  FROM dbo.[路線資料集]
  WHERE routeID IS NOT NULL
  ORDER BY {$routeOrder}
";

[$routes, $err] = fetchAll($conn, $sqlRoutes, function ($r) {
  return [
    "routeID"     => $r["routeID"],
    "routename"   => $r["routename"],
    "routestart"  => $r["routestart"],
    "routefinish" => $r["routefinish"],
    "routearea"   => $r["routearea"],
    "routestyle"  => $r["routestyle"],
    "billing"     => $r["billing"],
    "tickettype"  => $r["tickettype"],
    "feetickettype" => $r["feetickettype"]
  ];
});
if ($routes === null) failAndExit($conn, "ROUTES_QUERY_FAILED", "路線資料查詢失敗", $err);


// 2-2 站點資訊 (✅ 精簡 ORDER BY，拔除多餘的 TRY_CONVERT)
$sqlStops = "
  SELECT
    RTRIM(routeID) AS routeID,
    staname,
    stainno,
    staoutno,
    keysta
  FROM dbo.[站點資訊]
  WHERE routeID IS NOT NULL
  AND stainno IS NOT NULL
  ORDER BY {$routeOrder}, stainno ASC
";

[$stops, $err] = fetchAll($conn, $sqlStops, function ($r) {
  return [
    "routeID"  => $r["routeID"],
    "staname"  => $r["staname"],
    "stainno"  => is_numeric($r["stainno"])  ? (int)$r["stainno"]  : null,
    "staoutno" => is_numeric($r["staoutno"]) ? (int)$r["staoutno"] : null,
    "keysta"   => is_numeric($r["keysta"])   ? (int)$r["keysta"]   : null
  ];
});
if ($stops === null) failAndExit($conn, "STOPS_QUERY_FAILED", "站點資料查詢失敗", $err);


// 2-3 順行票價表
$sqlForward = "
  SELECT
    RTRIM(routeID) AS routeID,
    stainstartno,
    stainfinishno,
    stainkm,
    stastartstages,
    stafinishstages,
    stabuffer,
    FBfare
  FROM dbo.[路線順行方向票價表]
  WHERE routeID IS NOT NULL
  ORDER BY {$routeOrder}, stainstartno ASC, stainfinishno ASC
";

[$forwardFares, $err] = fetchAll($conn, $sqlForward, function ($r) {
  return [
    "routeID"         => $r["routeID"],
    "stainstartno"    => is_numeric($r["stainstartno"])  ? (int)$r["stainstartno"]  : null,
    "stainfinishno"   => is_numeric($r["stainfinishno"]) ? (int)$r["stainfinishno"] : null,
    "stainkm"         => is_numeric($r["stainkm"]) ? (float)$r["stainkm"] : null,
    "stastartstages"  => $r["stastartstages"],
    "stafinishstages" => $r["stafinishstages"],
    "stabuffer"       => $r["stabuffer"],
    "FBfare"          => is_numeric($r["FBfare"]) ? (int)$r["FBfare"] : null
  ];
});
if ($forwardFares === null) failAndExit($conn, "FORWARD_QUERY_FAILED", "順行票價查詢失敗", $err);


// 2-4 逆行票價表
$sqlBackward = "
  SELECT
    RTRIM(routeID) AS routeID,
    staoutstartno,
    staoutfinishno,
    staoutkm,
    stastartstages,
    stafinishstages,
    stabuffer,
    FBfare
  FROM dbo.[路線逆行方向票價表]
  WHERE routeID IS NOT NULL
  ORDER BY {$routeOrder}, staoutstartno ASC, staoutfinishno ASC
";

[$backwardFares, $err] = fetchAll($conn, $sqlBackward, function ($r) {
  return [
    "routeID"         => $r["routeID"],
    "staoutstartno"   => is_numeric($r["staoutstartno"])  ? (int)$r["staoutstartno"]  : null,
    "staoutfinishno"  => is_numeric($r["staoutfinishno"]) ? (int)$r["staoutfinishno"] : null,
    "staoutkm"        => is_numeric($r["staoutkm"]) ? (float)$r["staoutkm"] : null,
    "stastartstages"  => $r["stastartstages"],
    "stafinishstages" => $r["stafinishstages"],
    "stabuffer"       => $r["stabuffer"],
    "FBfare"          => is_numeric($r["FBfare"]) ? (int)$r["FBfare"] : null
  ];
});
if ($backwardFares === null) failAndExit($conn, "BACKWARD_QUERY_FAILED", "逆行票價查詢失敗", $err);

sqlsrv_close($conn);

// ------------------------------
// 3) 統一輸出
// ------------------------------
$result = [
  "路線資料集"  => $routes,
  "站點資訊"    => $stops,
  "順行票價表"  => $forwardFares,
  "逆行票價表"  => $backwardFares
];

echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
?>