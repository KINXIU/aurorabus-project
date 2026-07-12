<?php
/* ========================================================================== */
/* [A 模組資訊] ticketsearch.php | 票價查詢直送：路線/站點/順逆行票價 */
/* 類型：資料輸出端點（SQL Server SP → PHP 虛擬 JSON，直送 JS，不存實體檔） */
/* 輸出 Key：路線資料集、站點資訊、順行票價表、逆行票價表 */
/* ========================================================================== */

header("Content-Type: application/json; charset=utf-8");

/* ==========================================================================
[B 共用功能]
========================================================================== */

/* [B1 DB 連線] */
$serverName = "localhost\\SQLEXPRESS01";
$connectionInfo = [
  "Database" => "AuroraBus",
  "CharacterSet" => "UTF-8",
  "TrustServerCertificate" => true
];

$conn = sqlsrv_connect($serverName, $connectionInfo);
if ($conn === false) {
  http_response_code(500);
  echo json_encode([
    "success" => false,
    "message" => "資料庫連線失敗",
    "data" => null,
    "code" => 515,
    "db_error" => sqlsrv_errors()
  ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

/* [B2 執行預存程序並取回陣列] */
function fetchAllBySP($conn, string $action, callable $mapRow): array {
  $sql = "{CALL dbo.usp_ticketsearch(?)}";
  $stmt = sqlsrv_query($conn, $sql, [$action]);

  if ($stmt === false) {
    return [null, sqlsrv_errors()];
  }

  $rows = [];
  while ($row = sqlsrv_fetch_array($stmt, SQLSRV_FETCH_ASSOC)) {
    $rows[] = $mapRow($row);
  }

  sqlsrv_free_stmt($stmt);
  return [$rows, null];
}

/* [B3 統一錯誤輸出] */
function failAndExit($conn, string $code, string $message, $dbErr = null): void {
  if ($conn) sqlsrv_close($conn);

  $res = [
    "success" => false,
    "message" => $message,
    "data" => null,
    "code" => $code
  ];

  if ($dbErr) {
    $res["db_error"] = $dbErr;
  }

  echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

/* ==========================================================================
[C 票價查詢資料]
========================================================================== */

/* [C1 路線資料集] */
[$routesRaw, $err] = fetchAllBySP($conn, "routes", function ($r) {
  return [
    "routeID"       => $r["routeID"],
    "routename"     => $r["routename"],
    "routestart"    => $r["routestart"],
    "routefinish"   => $r["routefinish"],
    "routestate"    => $r["routestate"],
    "routearea"     => $r["routearea"],
    "routestyle"    => $r["routestyle"],
    "billing"       => $r["billing"],
    "tickettype"    => $r["tickettype"],
    "feetickettype" => $r["feetickettype"]
  ];
});

if ($routesRaw === null) {
  failAndExit($conn, "ROUTES_QUERY_FAILED", "路線資料查詢失敗", $err);
}

$routes = [];
foreach ($routesRaw as $r) {
  $routeID = trim((string)($r["routeID"] ?? ""));
  $state   = trim((string)($r["routestate"] ?? ""));

  if ($state === "driving") {
    $routes[] = $r;
  } elseif ($state === "stopped") {
    continue;
  } else {
    failAndExit(
      $conn,
      "ROUTESTATE_INVALID",
      "系統錯誤：路線資料集 routestate 存在非法值：{$routeID} = {$state}"
    );
  }
}

/* [C2 站點資訊] */
[$stops, $err] = fetchAllBySP($conn, "stops", function ($r) {
  return [
    "routeID"  => $r["routeID"],
    "staname"  => $r["staname"],
    "stainno"  => is_numeric($r["stainno"])  ? (int)$r["stainno"]  : null,
    "staoutno" => is_numeric($r["staoutno"]) ? (int)$r["staoutno"] : null,
    "keysta"   => is_numeric($r["keysta"])   ? (int)$r["keysta"]   : null
  ];
});
if ($stops === null) failAndExit($conn, "STOPS_QUERY_FAILED", "站點資料查詢失敗", $err);

/* [C3 順行票價表] */
[$forwardFares, $err] = fetchAllBySP($conn, "forward", function ($r) {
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

/* [C4 逆行票價表] */
[$backwardFares, $err] = fetchAllBySP($conn, "backward", function ($r) {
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

/* ==========================================================================
[D 統一輸出]
========================================================================== */
http_response_code(200);
echo json_encode([
  "success" => true,
  "message" => "查詢成功",
  "data" => [
    "routes" => $routes,
    "stops" => $stops,
    "fareGo" => $forwardFares,
    "fareBack" => $backwardFares
  ]
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
?>
