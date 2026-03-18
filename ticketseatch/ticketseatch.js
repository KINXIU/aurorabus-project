/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] ticketseatch.js | 票價查詢：路線 + 方向 + 站點區間 → 顯示票價/公里/段次 */ // 模組註解-資訊
/* 流程：透過 PHP 導出之虛擬 JSON → 初始化路線 → 選路線/方向 → 重建站點選單 → 計算票價 → 顯示結果 */ // 模組註解-流程
/* 資料來源：ticketseatch.php（PHP 導出之虛擬 JSON），key「路線資料集」「站點資訊」「順行票價表」「逆行票價表」 */ // 模組註解-資料
/* 對應HTML：#routeSelect #dirGo #dirBack #fromStop #toStop #citizenCard #ticketResult */ // 模組註解-對應HTML
/* 原則：本檔僅處理票價計算與顯示；不更動資料結構與站點/顯示控制邏輯 */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線

document.addEventListener("DOMContentLoaded", () => { // 入口：DOM 載入完成才抓得到元素
  console.log("[ticketseatch] loaded ✅"); // debug：確認腳本有跑

function getRouteIDFromURL() { // 工具：取得 routeID（相容 route）並修正網址
    const u = new URL(window.location.href); // 取得 URL
    const p = u.searchParams; // 取得參數

    const rid = String(p.get("routeID") || "").trim(); // 新 routeID
    const legacy = String(p.get("route") || "").trim(); // 舊 route

    let finalID = (rid || legacy || "").trim(); // 優先 routeID

    if (!finalID) { // 若都沒有
      try { // storage 保底
        finalID = String(sessionStorage.getItem("AB_LAST_ROUTEID") || "").trim(); // 讀最後 routeID
      } catch (_) { /* 忽略 */ } // 忽略
    } // if 結束

    if (finalID) { // ✅ 有值才修網址（避免 route= 空字串）
      if (!rid) p.set("routeID", finalID); // 補 routeID
      if (!legacy) p.set("route", finalID); // 補 route
      history.replaceState({}, "", u.toString()); // 不刷新更新網址列
      try { sessionStorage.setItem("AB_LAST_ROUTEID", finalID); } catch (_) { /* 忽略 */ } // 存最後 routeID
    } // if 結束

    return finalID; // 回傳
  } // getRouteIDFromURL 結束

  const routeSelect = document.getElementById("routeSelect"); // DOM：路線下拉
  const dirGo = document.getElementById("dirGo"); // DOM：方向-順行（左）
  const dirBack = document.getElementById("dirBack"); // DOM：方向-逆行（右）
  const fromStop = document.getElementById("fromStop"); // DOM：上車站
  const toStop = document.getElementById("toStop"); // DOM：下車站
  const citizenCard = document.getElementById("citizenCard"); // DOM：市民卡
  const ticketResult = document.getElementById("ticketResult"); // DOM：結果區

  const DATA_URL = "ticketseatch.php"; // 設定：PHP 導出之虛擬 JSON（與 ticketseatch.html 同層）

  let routes = []; // 資料：路線資料集
  let stops = []; // 資料：站點資訊
  let fareGo = []; // 資料：順行票價表
  let fareBack = []; // 資料：逆行票價表

  let routeMap = {}; // 對照：routeID -> routeObj
  let currentRouteID = ""; // 狀態：目前選到的路線
  let currentDir = "go"; // 狀態：目前方向（預設順行）

  let goBaseMap = {}; // 快取：goBaseMap[routeID][k] = row(1->k)
  let backBaseMap = {}; // 快取：backBaseMap[routeID][k] = row(1->k)

  let FBGoMap = {}; // 索引：FBGoMap[routeID][startNo] = Set(finishNo)
  let FBBackMap = {}; // 索引：FBBackMap[routeID][startNo] = Set(finishNo)

  function compareRouteID(a, b) { // 工具：routeID 專業排序（數字 → 字尾）
    const pa = String(a).trim().match(/^(\d+)([A-Z]*)$/i); // 解析 a：數字+字尾
    const pb = String(b).trim().match(/^(\d+)([A-Z]*)$/i); // 解析 b：數字+字尾
    if (!pa || !pb) return String(a).localeCompare(String(b), "zh-Hant"); // 解析失敗走字串排序
    const numA = Number(pa[1]); // a 的數字主體
    const numB = Number(pb[1]); // b 的數字主體
    if (numA !== numB) return numA - numB; // 數字不同直接比
    const sufA = (pa[2] || "").toUpperCase(); // a 的字尾
    const sufB = (pb[2] || "").toUpperCase(); // b 的字尾
    if (!sufA && sufB) return -1; // 無字尾排前
    if (sufA && !sufB) return 1; // 有字尾排後
    return sufA.localeCompare(sufB); // 兩者都有字尾就字尾排序
  } // compareRouteID 結束

  function escapeHtml(str) { // 工具：HTML 防注入轉義
    return String(str) // 轉字串
      .replaceAll("&", "&amp;") // & 轉義
      .replaceAll("<", "&lt;") // < 轉義
      .replaceAll(">", "&gt;") // > 轉義
      .replaceAll('"', "&quot;") // " 轉義
      .replaceAll("'", "&#039;"); // ' 轉義
  } // escapeHtml 結束

  function clearResult() { // UI：清空結果
    ticketResult.innerHTML = ""; // 清空 DOM
  } // clearResult 結束

  function lockAll() { // UI：鎖住全部互動
    dirGo.disabled = true; // 鎖 radio（左）
    dirBack.disabled = true; // 鎖 radio（右）
    fromStop.disabled = true; // 鎖上車
    toStop.disabled = true; // 鎖下車
    citizenCard.disabled = true; // 鎖市民卡

    dirGo.checked = false; // 清勾選（左）
    dirBack.checked = false; // 清勾選（右）

    fromStop.innerHTML = `<option value="">請選擇上車站點</option>`; // 重置上車
    toStop.innerHTML = `<option value="">請選擇下車站點</option>`; // 重置下車

    fromStop.value = ""; // 清值
    toStop.value = ""; // 清值
  } // lockAll 結束

  function setDirectionText(routeObj) { // UI：radio 顯示文字（左往終點、右往起點）
    const goSpan = dirGo.closest("label")?.querySelector("span"); // 左 radio 的文字容器
    const backSpan = dirBack.closest("label")?.querySelector("span"); // 右 radio 的文字容器
    const start = String(routeObj?.routestart ?? "").trim(); // 起點站名
    const finish = String(routeObj?.routefinish ?? "").trim(); // 終點站名
    if (goSpan) goSpan.textContent = finish ? `往 ${finish}` : "往"; // 左：往終點
    if (backSpan) backSpan.textContent = start ? `往 ${start}` : "往"; // 右：往起點
  } // setDirectionText 結束

  lockAll(); // 初始化：先鎖住
  clearResult(); // 初始化：不顯示提示字

  fetch(DATA_URL, { cache: "no-store" }) // 讀取：PHP 導出之虛擬 JSON（禁快取）
    .then(res => { // 收到回應
      if (!res.ok) throw new Error(`讀取 PHP 導出之虛擬 JSON 失敗：${res.status}`); // HTTP 錯誤
      return res.json(); // 解析（PHP 導出之虛擬 JSON）
    }) // then 結束
    .then(data => { // 取得資料
      routes = Array.isArray(data?.["路線資料集"]) ? data["路線資料集"] : []; // 取路線
      stops = Array.isArray(data?.["站點資訊"]) ? data["站點資訊"] : []; // 取站點
      fareGo = Array.isArray(data?.["順行票價表"]) ? data["順行票價表"] : []; // 取順行票價
      fareBack = Array.isArray(data?.["逆行票價表"]) ? data["逆行票價表"] : []; // 取逆行票價

      routeMap = {}; // 清空路線對照
      routes.forEach(r => { // 逐路線
        const rid = String(r?.routeID ?? "").trim(); // routeID
        if (!rid) return; // 無 routeID 跳過
        routeMap[rid] = r; // 建 routeMap
      }); // routes.forEach 結束

      goBaseMap = {}; // 清空順行 1->k 快取
      fareGo.forEach(row => { // 逐票價列
        const rid = String(row?.routeID ?? "").trim(); // routeID
        const s = Number(row?.stainstartno); // 起站序號
        const f = Number(row?.stainfinishno); // 迄站序號
        if (!rid || !Number.isFinite(s) || !Number.isFinite(f)) return; // 防呆
        if (s !== 1) return; // 只收 1->k
        if (!goBaseMap[rid]) goBaseMap[rid] = {}; // 建 route 容器
        goBaseMap[rid][f] = row; // 存 1->f
      }); // fareGo.forEach 結束

      backBaseMap = {}; // 清空逆行 1->k 快取
      fareBack.forEach(row => { // 逐票價列
        const rid = String(row?.routeID ?? "").trim(); // routeID
        const s = Number(row?.staoutstartno); // 起站序號（逆）
        const f = Number(row?.staoutfinishno); // 迄站序號（逆）
        if (!rid || !Number.isFinite(s) || !Number.isFinite(f)) return; // 防呆
        if (s !== 1) return; // 只收 1->k
        if (!backBaseMap[rid]) backBaseMap[rid] = {}; // 建 route 容器
        backBaseMap[rid][f] = row; // 存 1->f
      }); // fareBack.forEach 結束

      FBGoMap = {}; // 清空國道順行索引
      fareGo.forEach(row => { // 逐票價列（順行）
        const rid = String(row?.routeID ?? "").trim(); // routeID
        const s = Number(row?.stainstartno); // 起站序號
        const f = Number(row?.stainfinishno); // 迄站序號
        if (!rid || !Number.isFinite(s) || !Number.isFinite(f)) return; // 防呆
        if (!FBGoMap[rid]) FBGoMap[rid] = {}; // 建 route 容器
        if (!FBGoMap[rid][s]) FBGoMap[rid][s] = new Set(); // 建 start 容器
        FBGoMap[rid][s].add(f); // 加 finish
      }); // fareGo.forEach 結束

      FBBackMap = {}; // 清空國道逆行索引
      fareBack.forEach(row => { // 逐票價列（逆行）
        const rid = String(row?.routeID ?? "").trim(); // routeID
        const s = Number(row?.staoutstartno); // 起站序號（逆）
        const f = Number(row?.staoutfinishno); // 迄站序號（逆）
        if (!rid || !Number.isFinite(s) || !Number.isFinite(f)) return; // 防呆
        if (!FBBackMap[rid]) FBBackMap[rid] = {}; // 建 route 容器
        if (!FBBackMap[rid][s]) FBBackMap[rid][s] = new Set(); // 建 start 容器
        FBBackMap[rid][s].add(f); // 加 finish
      }); // fareBack.forEach 結束

      initRouteSelect(); // 初始化路線選單

      // ✅ URL 預設路線（要在 initRouteSelect 後）
      const presetRouteID = getRouteIDFromURL(); // 讀 URL routeID
      if (presetRouteID && routeSelect.querySelector(`option[value="${presetRouteID}"]`)) { // option 存在才套用
        routeSelect.value = presetRouteID; // 設定選中路線
        routeSelect.dispatchEvent(new Event("change")); // 觸發 change：啟用 UI + 預設順行 + 建站點
      } // if 結束
    }) // then(data) 結束
    .catch(err => { // 載入失敗
      console.error("❌ PHP 導出之虛擬 JSON 載入失敗", err); // 印錯誤
      clearResult(); // 不顯示提示字
    }); // catch 結束

  function initRouteSelect() { // 初始化：路線下拉
    routeSelect.innerHTML = `<option value="">請選擇路線</option>`; // 預設選項
    Object.keys(routeMap) // routeID 清單
      .slice() // 複製
      .sort(compareRouteID) // 專業排序
      .forEach(routeID => { // 逐 routeID
        const r = routeMap[routeID]; // 路線物件
        const name = String(r?.routename ?? "").trim(); // 路線名稱
        const opt = document.createElement("option"); // 建 option
        opt.value = routeID; // value
        opt.textContent = name ? `${routeID} ${name}` : routeID; // 顯示：編號+名稱
        routeSelect.appendChild(opt); // 插入
      }); // forEach 結束
  } // initRouteSelect 結束

  function getStopsByRouteAndDir(routeID, dir) { // 站點：取得該路線該方向站點
    const list = stops // 全站點
      .filter(s => String(s?.routeID ?? "").trim() === routeID) // 篩 routeID
      .map(s => ({ // 映射
        name: String(s?.staname ?? "").trim(), // 站名
        val: dir === "go" ? Number(s?.stainno ?? 0) : Number(s?.staoutno ?? 0), // 該方向序號
      })) // map 結束
      .filter(x => x.name && Number.isFinite(x.val) && x.val > 0); // 防呆 + 去除無效
    list.sort((a, b) => a.val - b.val); // ✅ 只用該方向序號排序
    return list; // 回傳
  } // getStopsByRouteAndDir 結束

  function fillSelectOptions(selectEl, list, placeholder, minVal, maxVal, keepValue) { // UI：填入下拉
    selectEl.innerHTML = `<option value="">${placeholder}</option>`; // 先塞 placeholder
    list.forEach(item => { // 逐站點
      if (minVal != null && item.val < minVal) return; // 最小限制
      if (maxVal != null && item.val > maxVal) return; // 最大限制
      const opt = document.createElement("option"); // 建 option
      opt.value = String(item.val); // value=序號
      opt.textContent = item.name; // 顯示站名
      selectEl.appendChild(opt); // 插入
    }); // forEach 結束

    if (keepValue != null && Array.from(selectEl.options).some(o => o.value === String(keepValue))) { // 能保留
      selectEl.value = String(keepValue); // 保留原選擇
    } else { // 不能保留
      selectEl.value = ""; // 清空
    } // if-else 結束
  } // fillSelectOptions 結束

  function rebuildStopsUI() { // 控制：互相限縮上下車選單
    const rid = String(currentRouteID || "").trim(); // routeID
    if (!rid) return; // 無 routeID 結束

    const routeObj = routeMap[rid] || {}; // 路線物件
    const area = String(routeObj?.routearea ?? "").trim(); // routearea
    const style = String(routeObj?.routestyle ?? "").trim(); // routestyle
    const isFB = (area === "FB" && style === "freeway"); // 國道判斷

    const dir = currentDir; // 方向
    const list = getStopsByRouteAndDir(rid, dir); // 站點清單

    const fromVal = fromStop.value ? Number(fromStop.value) : null; // 上車值
    const toVal = toStop.value ? Number(toStop.value) : null; // 下車值

    if (isFB) { // ✅ 國道：改用票價表 row 存在去決定站點顯示
      const map = (dir === "go") ? (FBGoMap?.[rid] || {}) : (FBBackMap?.[rid] || {}); // 方向索引
      const startNos = Object.keys(map).map(Number).filter(Number.isFinite); // 可上車序號
      const allowFromSet = new Set(startNos); // 上車允許集合

      const fromList = list.filter(x => allowFromSet.has(x.val)); // 上車下拉清單

      fillSelectOptions(fromStop, fromList, "請選擇上車站點", null, null, fromVal); // 重建上車

      if (Number.isFinite(fromVal) && map[fromVal]) { // 已選上車且存在 finish 清單
        const allowToSet = map[fromVal]; // Set(finishNo)
        const toList = list.filter(x => allowToSet.has(x.val)); // 下車下拉清單（只顯示可到達站）

        fillSelectOptions(toStop, toList, "請選擇下車站點", null, null, toVal); // 重建下車
      } else { // 未選上車
        toStop.innerHTML = `<option value="">本路線為國道路線，須選擇上車站點</option>`; // 提示
        toStop.value = ""; // 清空
      } // if-else 結束

      return; // ✅ 國道分支結束
    } // if 結束

    const firstVal = list[0]?.val ?? null; // 起點序號
    const lastVal = list[list.length - 1]?.val ?? null; // 終點序號

    let toMin = firstVal; // 下車最小
    let toMax = lastVal; // 下車最大
    let fromMin = firstVal; // 上車最小
    let fromMax = lastVal; // 上車最大

    if (Number.isFinite(fromVal)) toMin = fromVal + 1; // ✅ 上車已選 → 下車從後一站開始
    if (Number.isFinite(toVal)) fromMax = toVal - 1; // ✅ 下車已選 → 上車到前一站結束

    if (Number.isFinite(toMin) && Number.isFinite(toMax) && toMin > toMax) { // 下車範圍不合法
      toMin = 999999; // 置空用
      toMax = -999999; // 置空用
    } // if 結束

    if (Number.isFinite(fromMin) && Number.isFinite(fromMax) && fromMin > fromMax) { // 上車範圍不合法
      fromMin = 999999; // 置空用
      fromMax = -999999; // 置空用
    } // if 結束

    const keepFrom = Number.isFinite(fromVal) ? fromVal : null; // 保留上車
    const keepTo = Number.isFinite(toVal) ? toVal : null; // 保留下車

    fillSelectOptions(fromStop, list, "請選擇上車站點", fromMin, fromMax, keepFrom); // 重建上車
    fillSelectOptions(toStop, list, "請選擇下車站點", toMin, toMax, keepTo); // 重建下車
  } // rebuildStopsUI 結束

  function findFareRow(rid, dir, fromNo, toNo) { // 資料：找票價列（任意區間）
    if (dir === "go") { // 順行
      return fareGo.find(x => // find
        String(x?.routeID ?? "").trim() === rid && // routeID 相同
        Number(x?.stainstartno) === Number(fromNo) && // 起站相同
        Number(x?.stainfinishno) === Number(toNo) // 迄站相同
      ) || null; // 找不到回 null
    } // if 結束

    return fareBack.find(x => // 逆行 find
      String(x?.routeID ?? "").trim() === rid && // routeID 相同
      Number(x?.staoutstartno) === Number(fromNo) && // 起站相同
      Number(x?.staoutfinishno) === Number(toNo) // 迄站相同
    ) || null; // 找不到回 null
  } // findFareRow 結束

  function getBaseRow_1_to_k(rid, dir, k) { // 快取：取 1->k 列
    return dir === "go" ? (goBaseMap?.[rid]?.[k] || null) : (backBaseMap?.[rid]?.[k] || null); // 依方向取 map
  } // getBaseRow_1_to_k 結束

  function ceilInt(n) { // 工具：無條件進位到個位
    return Math.ceil(Number(n)); // Math.ceil
  } // ceilInt 結束

  function calcNTPStagesFare(rid, dir, fromNo, toNo) { // 計算：新北兩段票運算
    const rowTo = getBaseRow_1_to_k(rid, dir, toNo); // 取 1->to
    if (!rowTo) return null; // 無資料

    const stageTo = Number(rowTo?.stafinishstages); // 取 to 的 finish 段次
    if (!Number.isFinite(stageTo)) return null; // 段次無效

    let stageFrom = NaN; // 起段次

    if (fromNo === 1) { // 若上車=1
      stageFrom = Number(rowTo?.stastartstages); // 取 1->to 的 start 段次
    } else { // 上車≠1
      const rowFrom = getBaseRow_1_to_k(rid, dir, fromNo); // 取 1->from
      if (!rowFrom) return null; // 無資料
      stageFrom = Number(rowFrom?.stafinishstages); // 取 from 的 finish 段次
    } // if-else 結束

    if (!Number.isFinite(stageFrom)) return null; // 起段次無效

    const diff = Math.abs(stageTo - stageFrom); // 差值
    const segments = diff + 1; // 段數（差+1）

    const unit = 15; // 每段單價
    const normal = segments * unit; // 普通票
    const studentCash = normal; // 學生投現=普通票
    const studentCard = ceilInt(normal * 0.8); // 學生刷卡=8折進位
    const half = ceilInt(normal * 0.5); // 半票=5折進位

    return { normal, studentCash, studentCard, half }; // 回傳
  } // calcNTPStagesFare 結束

  function calcTYMileageFare(rid, dir, fromNo, toNo, citizenChecked) { // 計算：桃園里程運算
    const rowTo = getBaseRow_1_to_k(rid, dir, toNo); // 取 1->to
    if (!rowTo) return null; // 無資料

    const kmTo = Number(dir === "go" ? rowTo?.stainkm : rowTo?.staoutkm); // 取里程
    if (!Number.isFinite(kmTo)) return null; // 里程無效

    let dist = 0; // 區間里程

    if (fromNo === 1) { // ✅ 起點序號=1：直接用 1->to
      dist = Math.abs(kmTo); // 直接取 kmTo
    } else { // 其它：用差值
      const rowFrom = getBaseRow_1_to_k(rid, dir, fromNo); // 取 1->from
      if (!rowFrom) return null; // 無資料
      const kmFrom = Number(dir === "go" ? rowFrom?.stainkm : rowFrom?.staoutkm); // 取里程
      if (!Number.isFinite(kmFrom)) return null; // 里程無效
      dist = Math.abs(kmTo - kmFrom); // 區間里程=差值
    } // if-else 結束

    const baseKm = 8; // 基本里程
    const baseFare = 18; // 基本票價
    const perKm = 2.58; // 超里程單價

    let full = 0; // 全票
    if (dist <= baseKm) full = baseFare; // <=8km
    else full = ceilInt((dist - baseKm) * perKm + baseFare); // >8km：進位

    if (citizenChecked && full > 60) full = 60; // ✅ 市民卡勾選：全票上限 60

    if (!citizenChecked) return { citizen: false, full, dist }; // 未勾選只回全票

    const half = ceilInt(full * 0.5); // 半票
    const citizenStudent = ceilInt(full * 0.75); // 市民卡學生票=75%

    return { citizen: true, full, half, citizenStudent, dist }; // 回傳
  } // calcTYMileageFare 結束

  function calcFBFare(rid, dir, fromNo, toNo) { // 計算：國道固定票價（查表）
    const row = findFareRow(rid, dir, fromNo, toNo); // 找區間列
    if (!row) return null; // 無資料

    const full = Number(row?.FBfare ?? 0); // 取票價
    if (!Number.isFinite(full) || full <= 0) return null; // 無效票價

    const half = ceilInt(full * 0.5); // 半票
    return { full, half }; // 回傳
  } // calcFBFare 結束

  function renderSimple(lines) { // UI：極簡結果格式（含金額標記）
    const html = lines.map(line => { // 逐行處理
      const safe = escapeHtml(line); // 先轉義
      // ✅ 將「數字 + 元/點」包成 <span class="money">數字</span>
      const marked = safe.replace(/(\d+)\s*(元|點)/g, `<span class="money">$1</span> $2`); // 標記金額
      return `<div>${marked}</div>`; // 回傳行
    }).join(""); // 合併
  
    ticketResult.innerHTML = ` 
      <div class="result-card"> 
        ${html}
      </div>
    `; // 寫入結果
  } // renderSimple 結束

  function tryRender() { // 主流程：嘗試計算並顯示
    clearResult(); // 先清空

    const rid = String(currentRouteID || "").trim(); // routeID
    if (!rid) return; // 無 routeID 不算

    const routeObj = routeMap[rid] || {}; // 路線物件
    const area = String(routeObj?.routearea ?? "").trim(); // routearea
    const style = String(routeObj?.routestyle ?? "").trim(); // routestyle

    const isNTP = (area === "NTP" && style === "city"); // 新北
    const isTY = (area === "TY" && style === "city"); // 桃園
    const isFB = (area === "FB" && style === "freeway"); // 國道

    const fromVal = Number(fromStop.value); // 上車序號
    const toVal = Number(toStop.value); // 下車序號

    if (!Number.isFinite(fromVal) || !Number.isFinite(toVal)) return; // 未選齊不算
    if (toVal <= fromVal) return; // 區間不合法不算（不提示）

    const title = `${rid} ${String(routeObj?.routename ?? "").trim()}`.trim(); // 標題
    const citizenAllowed = isTY; // 只有 TY 可用市民卡
    const citizenChecked = citizenAllowed && citizenCard.checked; // 實際勾選

    if (isNTP) { // 新北段次
      const info = calcNTPStagesFare(rid, currentDir, fromVal, toVal); // 算段次票
      if (!info) return; // 無結果

      renderSimple([ // 渲染
        title, // 第一行：路線
        `普通票 ${info.normal} 元`, // 普通
        `學生投現 ${info.studentCash} 元`, // 學生投現
        `學生刷卡 ${info.studentCard} 元`, // 學生刷卡
        `優待卡 ${info.half} 元`, // 優待
        `愛心卡 ${info.half} 元`, // 愛心
        `敬老卡 ${info.half} 點`, // 敬老點數
      ]); // 渲染結束
      return; // 結束
    } // if 結束

    if (isTY) { // 桃園里程
      const info = calcTYMileageFare(rid, currentDir, fromVal, toVal, citizenChecked); // 算里程票
      if (!info) return; // 無結果

      if (!info.citizen) { // 未勾市民卡
        renderSimple([title, `全票 ${info.full} 元`]); // 只顯示全票
      } else { // 有勾市民卡
        renderSimple([ // 顯示三種票
          title, // 第一行
          `全票 ${info.full} 元`, // 全票
          `半票 ${info.half} 元`, // 半票
          `市民卡學生票 ${info.citizenStudent} 元`, // 學生票
          `市民卡學生票須持有桃園市民卡學生卡方可享有優惠`, // 註解
        ]); // 渲染結束
      } // if-else 結束
      return; // 結束
    } // if 結束

    if (isFB) { // 國道
      const info = calcFBFare(rid, currentDir, fromVal, toVal); // 查表票價
      if (!info) return; // 無結果

      renderSimple([ // 渲染
        title, // 第一行
        `全票 ${info.full} 元`, // 全票
        `半票 ${info.half} 元`, // 半票
        `部分國道路線可使用 TPASS 搭乘`, // 註解
      ]); // 渲染結束
      return; // 結束
    } // if 結束
  } // tryRender 結束

  routeSelect.addEventListener("change", () => { // 事件：選路線
    currentRouteID = String(routeSelect.value || "").trim(); // 讀 routeID
    clearResult(); // 清空結果

    if (!currentRouteID) { // 未選路線
      lockAll(); // 鎖住
      return; // 結束
    } // if 結束

    const r = routeMap[currentRouteID] || {}; // 路線物件
    setDirectionText(r); // 設定 radio 文字

    dirGo.disabled = false; // ✅ 啟用 radio
    dirBack.disabled = false; // ✅ 啟用 radio
    fromStop.disabled = false; // ✅ 啟用上車
    toStop.disabled = false; // ✅ 啟用下車

    dirGo.checked = true; // ✅ 預設左邊 radio
    dirBack.checked = false; // 清右邊
    currentDir = "go"; // 方向=順行

    const area = String(r?.routearea ?? "").trim(); // 取 area
    const style = String(r?.routestyle ?? "").trim(); // 取 style
    const isTY = (area === "TY" && style === "city"); // 桃園判斷

    citizenCard.disabled = !isTY; // 非桃園就不能勾
    citizenCard.checked = false; // 清勾選

    fromStop.value = ""; // 清上車
    toStop.value = ""; // 清下車
    rebuildStopsUI(); // 重建站點選單
  }); // routeSelect change 結束

  dirGo.addEventListener("change", () => { // 事件：選順行
    if (!dirGo.checked) return; // 未勾選就不做
    currentDir = "go"; // ✅ 順行=go
    clearResult(); // 清結果
    fromStop.value = ""; // 清上車
    toStop.value = ""; // 清下車
    rebuildStopsUI(); // 重建站點
  }); // dirGo change 結束

  dirBack.addEventListener("change", () => { // 事件：選逆行
    if (!dirBack.checked) return; // 未勾選就不做
    currentDir = "back"; // ✅ 逆行=back
    clearResult(); // 清結果
    fromStop.value = ""; // 清上車
    toStop.value = ""; // 清下車
    rebuildStopsUI(); // 重建站點
  }); // dirBack change 結束

  fromStop.addEventListener("change", () => { // 事件：選上車
    rebuildStopsUI(); // 先限縮下車選單
    tryRender(); // 再計算
  }); // fromStop change 結束

  toStop.addEventListener("change", () => { // 事件：選下車
    rebuildStopsUI(); // 先限縮上車選單
    tryRender(); // 再計算
  }); // toStop change 結束

  citizenCard.addEventListener("change", () => { // 事件：勾市民卡
    tryRender(); // 重新計算
  }); // citizenCard change 結束

}); // DOMContentLoaded 結束
/* ========================================================================== */ // 模組註解-框線