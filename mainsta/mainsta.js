/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] mainsta.js | 場站據點：縣市→行政區解鎖→篩選→卡片渲染 */ // 模組註解-資訊
/* 流程：讀 mainsta.php（PHP 導出之虛擬 JSON） → 解析地址 city/area → 建下拉 → 篩選後渲染卡片 */ // 模組註解-流程
/* JSON：mainsta.php（PHP 導出之虛擬 JSON） key「場站資訊」；地址解析出 __city / __area 後再篩選 */ // 模組註解-資料
/* 原則：本檔只負責場站篩選與卡片渲染；不改動資料來源 */ // 模組註解-原則
/* ========================================================================== */ // 模組註解-框線

function parseAddress(addr = "") { // 工具：解析地址
  const cityMatch = addr.match(/^(.+?[市縣])/); // 抓縣市
  const city = cityMatch ? cityMatch[1] : ""; // 縣市字串
  const rest = city ? addr.slice(city.length) : addr; // 去掉縣市後剩餘
  const m = rest.match(/^(.+?(?:區|鄉|市|鎮))(區)?/); // 抓行政區（含鎮區）
  const area = m ? (m[1] + (m[2] || "")) : ""; // 行政區字串
  return { city, area }; // 回傳結果
} // parseAddress 結束

document.addEventListener("DOMContentLoaded", async () => { // 入口：DOM 完成
  console.log("[mainsta] loaded ✅"); // debug

  const citySelect = document.getElementById("citySelect"); // 縣市下拉
  const areaSelect = document.getElementById("areaSelect"); // 行政區下拉
  const staList = document.getElementById("staList"); // 卡片容器

  if (!citySelect || !areaSelect || !staList) { // 防呆：缺元素
    console.warn("[mainsta] elements missing ❌", { citySelect, areaSelect, staList }); // 提示
    return; // 結束
  } // 防呆結束

  async function loadStations() { // 載入場站
    const res = await fetch("mainsta.php", { cache: "no-store" }); // fetch（禁快取）
    if (!res.ok) throw new Error("讀取 mainsta.php 失敗：" + res.status); // HTTP 檢查
    const data = await res.json(); // 轉 JSON
    const payload = data?.data || data; // 相容 C# 包 data
    const list = payload["場站資訊"]; // 取陣列：場站資訊
    if (!Array.isArray(list)) throw new Error("結構錯誤：找不到「場站資訊」陣列"); // 結構檢查
    return list; // 回傳
  } // loadStations 結束

  function render(list) { // 渲染卡片
    staList.innerHTML = ""; // 清空
    if (!list.length) { // 無資料
      staList.innerHTML = `<div style="color:red;font-weight:900;text-align:center;">查無站點</div>`; // 顯示提示
      return; // 結束
    } // if 結束

    for (const x of list) { // 逐筆渲染
      const card = document.createElement("section"); // 建卡片
      card.className = "sta-card"; // 套 class
      card.innerHTML = ` 
        <iframe src="${x.iframeurl || ""}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
        <div class="sta-text">
          <div class="sta-name">${(x.mainstaID ?? "")}\n${(x.mainstaname ?? "")}</div>
          <div class="sta-info">
            ${(x.mainstaaddress ?? "")}<br>
            TEL:${(x.mainstatel ?? "")}
          </div>
        </div>
      `; // 模板：場站卡片
      staList.appendChild(card); // 插入 DOM
    } // for 結束
  } // render 結束

  function buildCityOptions(all) { // 建縣市選單
    const cities = [...new Set(all.map(x => x.__city))].filter(Boolean); // 去重縣市
    citySelect.innerHTML = `<option value="">全部縣市</option>` + cities.map(c => `<option value="${c}">${c}</option>`).join(""); // 塞選項
  } // buildCityOptions 結束

  function buildAreaOptions(all, city) { // 建行政區選單
    const areas = [...new Set(all.filter(x => x.__city === city).map(x => x.__area))].filter(Boolean); // 去重行政區
    areaSelect.innerHTML = `<option value="">全部行政區</option>` + areas.map(a => `<option value="${a}">${a}</option>`).join(""); // 塞選項
    areaSelect.disabled = false; // 解鎖行政區
  } // buildAreaOptions 結束

  function applyFilter(all) { // 套用篩選
    const city = citySelect.value; // 取縣市值
    const area = areaSelect.value; // 取行政區值
    let result = all; // 初始：全量
    if (city) result = result.filter(x => x.__city === city); // 篩縣市
    if (area) result = result.filter(x => x.__area === area); // 篩行政區
    render(result); // 渲染結果
  } // applyFilter 結束

  try { // try：載入
    let all = await loadStations(); // 讀資料
    all = all.map(x => { // 預處理：解析地址
      const { city, area } = parseAddress(x.mainstaaddress || ""); // 解析 city/area
      return { ...x, __city: city, __area: area }; // 存到暫存欄位
    }); // map 結束

    render(all); // 初始全顯示
    buildCityOptions(all); // 建縣市選單

    areaSelect.disabled = true; // 初始鎖行政區
    areaSelect.innerHTML = `<option value="">請先選縣市</option>`; // 初始提示

    citySelect.addEventListener("change", () => { // 縣市 change
      const city = citySelect.value; // 取縣市
      areaSelect.value = ""; // 重置行政區

      if (!city) { // 沒選縣市
        areaSelect.disabled = true; // 鎖行政區
        areaSelect.innerHTML = `<option value="">請先選縣市</option>`; // 提示
        render(all); // 回到全顯示
        return; // 結束
      } // if 結束

      buildAreaOptions(all, city); // 建行政區
      applyFilter(all); // 套篩選（縣市）
    }); // 事件結束

    areaSelect.addEventListener("change", () => { // 行政區 change
      applyFilter(all); // 套篩選（縣市+行政區）
    }); // 事件結束
  } catch (err) { // catch：失敗
    console.error(err); // 印錯誤
    staList.innerHTML = `<div style="color:red;font-weight:900;text-align:center;">${err.message}</div>`; // 顯示錯誤
  } // try/catch 結束
}); // DOMContentLoaded 結束
/* ========================================================================== */ // 模組註解-框線