/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] timeseatch.js | 時刻查詢：路線 → 發車日 → 顯示班次 */ // 模組註解-資訊
/* 流程：載入 timeseatch.php（PHP 導出之虛擬 JSON） → 建路線下拉 → 依 route 生成發車日 → 渲染時刻表 */ // 模組註解-流程
/* 資料來源：timeseatch.php（PHP 導出之虛擬 JSON）（路線資料集 / 時刻表） */ // 模組註解-資料
/* 原則：本檔只負責時刻查詢互動與渲染；不改動資料來源 */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線

document.addEventListener("DOMContentLoaded", async () => { // DOM 載入完成

  console.log("[timeseatch] loaded ✅"); // debug

  const getPresetRouteIDAndFixURL = () => { // 工具：取得 routeID 並修網址
    const u = new URL(window.location.href); // 取得 URL
    const p = u.searchParams; // 取得參數

    const rid = String(p.get("routeID") || "").trim(); // 新 routeID
    const legacy = String(p.get("route") || "").trim(); // 舊 route

    let finalID = rid || legacy || ""; // 先用 routeID 否則 route

    if (!finalID) { // 若仍沒有
      try { // 用 storage 保底
        finalID = String(sessionStorage.getItem("AB_LAST_ROUTEID") || "").trim(); // 讀最後 routeID
      } catch (_) { /* 忽略 */ } // 忽略
    } // if 結束

    if (finalID) { // 若有值
      try { // 存回保底
        sessionStorage.setItem("AB_LAST_ROUTEID", finalID); // 更新最後 routeID
      } catch (_) { /* 忽略 */ } // 忽略
    } // if 結束

    if (finalID) { // ✅ 有值才做 URL 導正（避免 route= 空字串）
      if (!rid) p.set("routeID", finalID); // 若缺 routeID 就補
      if (!legacy) p.set("route", finalID); // 若缺 route 就補（相容）
      history.replaceState({}, "", u.toString()); // 不刷新更新網址列
    } // if 結束

    return finalID; // 回傳
  }; // 函式結束

  const routeSelect = document.getElementById("routeSelect"); // 路線下拉
  const daySelect = document.getElementById("daySelect"); // 發車日下拉
  const resultBox = document.getElementById("timeResultBox"); // 結果區

  let routesList = []; // 路線資料集
  let timetableData = {}; // 時刻表
  let routeNameMap = {}; // routeID→name

  const compareRouteID = (a, b) => { // routeID 排序
    const pa = String(a).trim().match(/^(\d+)([A-Z]*)$/i); // 拆 a
    const pb = String(b).trim().match(/^(\d+)([A-Z]*)$/i); // 拆 b
    if (!pa || !pb) return String(a).localeCompare(String(b)); // fallback
    const na = Number(pa[1]); // a 數字
    const nb = Number(pb[1]); // b 數字
    if (na !== nb) return na - nb; // 先比數字
    const sa = (pa[2] || "").toUpperCase(); // a 字尾
    const sb = (pb[2] || "").toUpperCase(); // b 字尾
    if (!sa && sb) return -1; // 無字尾前
    if (sa && !sb) return 1; // 有字尾後
    return sa.localeCompare(sb); // 字尾排序
  }; // 函式結束

  const loadTimetableJSON = async () => { // 讀 timeseatch.php
    const res = await fetch("timeseatch.php", { cache: "no-store" }); // 同層抓資料
    if (!res.ok) throw new Error("讀取 timeseatch.php 失敗：" + res.status); // 防呆
    return res.json(); // 回 JSON
  }; // 函式結束

  let presetRouteID = ""; // 預選 routeID

  try { // 載入資料
    const data = await loadTimetableJSON(); // 抓 JSON
    routesList = Array.isArray(data?.["路線資料集"]) ? data["路線資料集"] : []; // 取路線
    timetableData = (data?.["時刻表"] && typeof data["時刻表"] === "object") ? data["時刻表"] : {}; // 取時刻表

    routesList.forEach(r => { // 建 name map
      const id = String(r?.routeID ?? "").trim(); // 取 routeID
      if (!id) return; // 無 id 跳過
      routeNameMap[id] = String(r?.routename ?? "").trim(); // 存 name
    }); // forEach 結束

    routeSelect.innerHTML = `<option value="">請選擇路線</option>`; // 初始化下拉

    Object.keys(timetableData).slice().sort(compareRouteID).forEach(routeID => { // 只用有時刻的 routeID
      const opt = document.createElement("option"); // 建 option
      opt.value = routeID; // value
      const name = routeNameMap[routeID] ? ` ${routeNameMap[routeID]}` : ""; // name
      opt.textContent = `${routeID}${name}`; // 顯示
      routeSelect.appendChild(opt); // 插入
    }); // forEach 結束

    presetRouteID = getPresetRouteIDAndFixURL(); // ✅ 取得預選 + 修網址
  } catch (err) { // 載入失敗
    console.error("[timeseatch] load error ❌", err); // 印錯
    resultBox.innerHTML = `<div class="no-data">資料載入失敗：${err.message}</div>`; // 顯示錯
    return; // 結束
  } // try/catch 結束

  routeSelect.addEventListener("change", () => { // 路線變更
    const rid = routeSelect.value; // 取 routeID
    daySelect.innerHTML = `<option value="">請選擇發車日</option>`; // 重置發車日
    resultBox.innerHTML = ""; // 清空結果
    if (!rid) return; // 未選就停
    const days = timetableData[rid]; // 取資料
    if (!days) return; // 無資料停
    if (days.ord) { // 若有平日
      const o = document.createElement("option"); // 建 option
      o.value = "ord"; // value
      o.textContent = "平常日"; // 文字
      daySelect.appendChild(o); // 插入
    } // if 結束
    if (days.holi) { // 若有假日
      const o = document.createElement("option"); // 建 option
      o.value = "holi"; // value
      o.textContent = "例假日"; // 文字
      daySelect.appendChild(o); // 插入
    } // if 結束
  }); // change 結束

  daySelect.addEventListener("change", () => { // 發車日變更
    const rid = routeSelect.value; // 取 routeID
    const dayType = daySelect.value; // 取類型
    resultBox.innerHTML = ""; // 清空
    if (!rid || !dayType) return; // 防呆
    const dayData = timetableData?.[rid]?.[dayType]; // 取資料

    let times = []; // 班次
    let first = ""; // 首班
    let last = ""; // 末班

    if (Array.isArray(dayData)) { // 舊格式
      times = dayData; // 班次
      first = times[0]?.time || ""; // 首班
      last = times[times.length - 1]?.time || ""; // 末班
    } else if (dayData && typeof dayData === "object") { // 新格式
      times = Array.isArray(dayData.times) ? dayData.times : []; // 班次
      first = dayData.firstshift || dayData.firstshirt || ""; // 首班
      last = dayData.lastshift || dayData.lastshirt || ""; // 末班
      if (!first) first = times[0]?.time || ""; // 補首班
      if (!last) last = times[times.length - 1]?.time || ""; // 補末班
    } // if/else 結束

    if (!times.length) { // 無資料
      resultBox.innerHTML = `<div class="no-data">查無時刻資料</div>`; // 顯示
      return; // 結束
    } // if 結束

    const wrapper = document.createElement("div"); // 建外框
    wrapper.className = "time-table"; // class

    const head = document.createElement("div"); // 標題
    head.className = "time-head"; // class
    const nm = routeNameMap[rid] ? ` ${routeNameMap[rid]}` : ""; // 路線名
    head.textContent = `${rid}${nm}`; // 標題文字
    wrapper.appendChild(head); // 插入

    const meta = document.createElement("div"); // 首末班區
    meta.className = "time-meta"; // class
    meta.innerHTML = `
      <div class="meta-item">首班發車時間 <span class="meta-datatime">${first || "—"}</span></div>
      <div class="meta-item">末班發車時間 <span class="meta-datatime">${last || "—"}</span></div>
    `; // 內容
    wrapper.appendChild(meta); // 插入

    const list = document.createElement("div"); // 列表
    list.className = "time-list"; // class

    times.forEach(item => { // 逐班次
      const it = document.createElement("div"); // 單項
      it.className = "time-item"; // class
      it.textContent = item.time || ""; // 文字
      list.appendChild(it); // 插入
    }); // forEach 結束

    wrapper.appendChild(list); // 插入列表
    resultBox.appendChild(wrapper); // 插入畫面
  }); // change 結束

  if (presetRouteID && routeSelect.querySelector(`option[value="${presetRouteID}"]`)) { // 若存在該選項
    routeSelect.value = presetRouteID; // 設定預選
    routeSelect.dispatchEvent(new Event("change")); // 觸發生成發車日
  } // if 結束

}); // DOMContentLoaded 結束

/* ========================================================================== */ // 區塊註解：框線