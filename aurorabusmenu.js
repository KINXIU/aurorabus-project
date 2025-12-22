/* ========================================================================== */ // 模組註解-框線
/* [A 模組資訊] aurorabusmenu.js | 全站共用：右側滑入式選單 + Overlay + ESC 關閉 */ // 模組註解-資訊
/* 依賴 DOM：#menuBtn #sideMenu #closeMenu #overlay #routeGroup #routeToggle */ // 模組註解-依賴
/* CSS：.is-open + body.no-scroll；a 點擊不阻止跳轉，只先關選單 */ // 模組註解-規則
/* ========================================================================== */ // 模組註解-框線
document.addEventListener('DOMContentLoaded', () => { // 入口：DOM 完成
  console.log('[AuroraBus] JS loaded ✅'); // debug
  const menuBtn = document.getElementById('menuBtn'); // 漢堡按鈕
  const sideMenu = document.getElementById('sideMenu'); // 右側選單
  const closeMenu = document.getElementById('closeMenu'); // X 關閉
  const overlay = document.getElementById('overlay'); // 遮罩
  const routeGroup = document.getElementById('routeGroup'); // 路線群組
  const routeToggle = document.getElementById('routeToggle'); // 路線開關
  if (!menuBtn || !sideMenu || !closeMenu || !overlay) { // 防呆：缺元素
    console.warn('[AuroraBus] Menu elements missing ❌', { menuBtn, sideMenu, closeMenu, overlay }); // 提示
    return; // 結束
  } // 防呆結束
  function openMenu() { // 開啟選單
    sideMenu.classList.add('is-open'); // 顯示選單
    overlay.classList.add('is-open'); // 顯示遮罩
    document.body.classList.add('no-scroll'); // 鎖捲動
    sideMenu.setAttribute('aria-hidden', 'false'); // 無障礙：可見
  } // openMenu 結束
  function closeMenuFn() { // 關閉選單
    sideMenu.classList.remove('is-open'); // 隱藏選單
    overlay.classList.remove('is-open'); // 隱藏遮罩
    document.body.classList.remove('no-scroll'); // 解鎖捲動
    sideMenu.setAttribute('aria-hidden', 'true'); // 無障礙：隱藏
    if (routeGroup && routeToggle) { // 若有路線下拉
      routeGroup.classList.remove('is-open'); // 收合子選單
      routeToggle.setAttribute('aria-expanded', 'false'); // 無障礙：收合
    } // if 結束
    document.activeElement?.blur(); // 移除焦點避免 aria-hidden 警告
  } // closeMenuFn 結束
  menuBtn.addEventListener('click', openMenu); // 漢堡→開
  closeMenu.addEventListener('click', closeMenuFn); // X→關
  overlay.addEventListener('click', closeMenuFn); // 遮罩→關
  document.addEventListener('keydown', (e) => { // 鍵盤事件
    if (e.key === 'Escape') closeMenuFn(); // ESC→關
  }); // keydown 結束
  document.querySelectorAll('.side-menu a').forEach(a => { // 所有選單連結
    a.addEventListener('click', () => closeMenuFn()); // 點了先關（不阻止跳轉）
  }); // forEach 結束
  if (routeGroup && routeToggle) { // 若有路線下拉
    routeToggle.addEventListener('click', () => { // 點路線
      const isOpen = routeGroup.classList.toggle('is-open'); // 切換開合
      routeToggle.setAttribute('aria-expanded', String(isOpen)); // 無障礙：同步狀態
    }); // 事件結束
  } // if 結束
}); // DOMContentLoaded 結束