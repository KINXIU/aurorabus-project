/* =========================================================
   [A 模組資訊]
   檔案：aurorabusmenulogoanimation.js
   模組：全站 Logo Loading 動畫
   作用範圍：
   1. menu 導頁
   2. goback 導頁
   3. state 登入 / 登出 / 守門導頁
   4. 同頁 fetch / state 更新操作
   原則：
   1. 本檔只負責動畫與導頁包裝
   2. 不判斷 menu / goback / state 規則
   3. 誰負責導頁，誰呼叫本模組 API
   4. SVG 來源固定為：輔助檔案/html圖片素材/auroralogo.svg
   ========================================================= */

"use strict";

(function () {
  if (window.__AURORA_LOGO_ANIMATION_INIT__) return;
  window.__AURORA_LOGO_ANIMATION_INIT__ = true;

  const PAGE_LOADING_KEY = "AURORA_PAGE_LOADING";

  const auroraLogoState = {
    svg: null,
    logoBox: null,
    isReady: false,
    isRunning: false,
    isClosing: false,
    runID: 0
  };

  /* =========================================================
     [B] 對外 API
     ========================================================= */

  window.AuroraBusLogoAnimation = {
    init: initAuroraLogoLoading,
    start: startAuroraPageLoading,
    finish: finishAuroraPageLoading,
    runAction: runAuroraActionLoading,
    href: hrefWithAuroraLoading,
    replace: replaceWithAuroraLoading,
    markPageLoading: markPageLoading
  };

  document.addEventListener("DOMContentLoaded", async () => {
    await initAuroraLogoLoading();
    await finishIfNeeded();
    watchAuroraLogoBox();
  });

  window.addEventListener("AURORA_MENU_LOADED", async () => {
    await initAuroraLogoLoading();
    await finishIfNeeded();
  });

  window.addEventListener("pageshow", async (e) => {
    if (e.persisted) {
      await initAuroraLogoLoading();
      await finishIfNeeded();
    }
  });

  async function finishIfNeeded() {
    try {
      if (sessionStorage.getItem(PAGE_LOADING_KEY) === "1") {
        await finishAuroraPageLoading();
      }
    } catch {}
  }

    function watchAuroraLogoBox() {
    if (window.__AURORA_LOGO_BOX_OBSERVER__) return;
    window.__AURORA_LOGO_BOX_OBSERVER__ = true;

    const tryInit = async () => {
      const logoBox = document.getElementById("auroraLogoLoadingBox");

      if (!logoBox) return;

      const ok = await initAuroraLogoLoading();

      if (ok) {
        await finishIfNeeded();
      }
    };

    tryInit();

    const observer = new MutationObserver(() => {
      tryInit();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function getRootPath() {
    return document.body?.dataset?.root || "";
  }

  function markPageLoading() {
    try {
      sessionStorage.setItem(PAGE_LOADING_KEY, "1");
    } catch {}
  }

  function clearPageLoading() {
    try {
      sessionStorage.removeItem(PAGE_LOADING_KEY);
    } catch {}
  }

  /* =========================================================
     [C] 初始化 SVG
     ========================================================= */

  async function initAuroraLogoLoading() {
    const logoBox = document.getElementById("auroraLogoLoadingBox");

    /*
      menu 尚未載入時會找不到 logoBox。
      等 aurorabusmenu.js 發出 AURORA_MENU_LOADED 後會再次初始化。
    */
    if (!logoBox) {
      return false;
    }

    /*
      避免同一頁重複塞入 SVG。
    */
    if (
      auroraLogoState.isReady &&
      auroraLogoState.svg &&
      auroraLogoState.logoBox === logoBox &&
      logoBox.querySelector("svg")
    ) {
      return true;
    }

    try {
      const base = getRootPath();

      const svgText = await fetch(`${base}輔助檔案/html圖片素材/auroralogo.svg?v=${Date.now()}`)
        .then((res) => {
          if (!res.ok) {
            throw new Error(`SVG 載入失敗：${res.status}`);
          }

          return res.text();
        });

      logoBox.style.visibility = "hidden";
      logoBox.innerHTML = svgText;

      const svg = logoBox.querySelector("svg");

      if (!svg) {
        throw new Error("找不到 SVG 內容");
      }

      setupAuroraSvgBaseStyle(svg);
      setupAuroraBrushLogo(svg);

      auroraLogoState.svg = svg;
      auroraLogoState.logoBox = logoBox;
      auroraLogoState.isReady = true;

      logoBox.classList.add("is-ready");
      logoBox.style.visibility = "visible";

      return true;
    } catch (error) {
      console.error("[Aurora Logo Loading Error]", error);

      logoBox.style.visibility = "visible";
      logoBox.innerHTML = "";

      return false;
    }
  }

  function setupAuroraSvgBaseStyle(svg) {
    svg.style.transformOrigin = "center center";
    svg.style.willChange = "transform, opacity";
    svg.style.opacity = "0";
    svg.style.transform = "scale(0.35)";
  }

  /* =========================================================
     [D] 跨頁 Loading 開始
     ========================================================= */

  async function startAuroraPageLoading() {
    const ok = await initAuroraLogoLoading();

    if (!ok) return;

    const loading = document.getElementById("auroraLogoPageLoading");
    const svg = auroraLogoState.svg;

    if (!loading || !svg) return;

    const currentRunID = ++auroraLogoState.runID;

    auroraLogoState.isRunning = true;
    auroraLogoState.isClosing = false;

    markPageLoading();

    openLoadingLayer(loading);

    resetAuroraSvgMotion(svg);
    resetBrushActions(svg.__auroraRevealActions || []);

    /*
      遮罩彈出後，SVG 彈出與 Logo 劃入同步開始。
    */
    await Promise.all([
      playAuroraSvgEnter(svg),
      runAuroraLogoRevealOnce(svg, currentRunID)
    ]);

    /*
      離頁期間持續循環：
      Logo 消失 → Logo 劃入 → Logo 消失 → Logo 劃入。
    */
    while (
      auroraLogoState.runID === currentRunID &&
      auroraLogoState.isRunning === true &&
      auroraLogoState.isClosing === false
    ) {
      await runAuroraLogoEraseOnce(svg, currentRunID);

      if (
        auroraLogoState.runID !== currentRunID ||
        auroraLogoState.isClosing === true
      ) {
        return;
      }

      await runAuroraLogoRevealOnce(svg, currentRunID);
    }
  }

  /* =========================================================
     [E] 跨頁 Loading 結束
     ========================================================= */

  async function finishAuroraPageLoading() {
    const ok = await initAuroraLogoLoading();

    if (!ok) {
      clearPageLoading();
      return;
    }

    const loading = document.getElementById("auroraLogoPageLoading");
    const svg = auroraLogoState.svg;

    if (!loading || !svg) {
      clearPageLoading();
      return;
    }

    const currentRunID = ++auroraLogoState.runID;

    auroraLogoState.isRunning = false;
    auroraLogoState.isClosing = true;

    openLoadingLayer(loading);

    svg.style.opacity = "1";
    svg.style.transform = "scale(1)";

    setBrushActionsVisible(svg.__auroraRevealActions || []);

    const eraseActions = svg.__auroraEraseActions || [];
    const eraseTotalDuration = getActionsTotalDuration(eraseActions);

    /*
      快消失完時 SVG 與遮罩同步彈回。
    */
    const exitLeadTime = 620;
    const exitStartDelay = Math.max(0, eraseTotalDuration - exitLeadTime);

    const erasePromise = runAuroraLogoEraseOnce(svg, currentRunID);

    await wait(exitStartDelay);

    const exitPromise = playAuroraSvgExit(svg);

    loading.classList.add("is-closing");

    await Promise.all([
      erasePromise,
      exitPromise
    ]);

    closeLoadingLayer(loading);

    auroraLogoState.isClosing = false;
    clearPageLoading();
  }

  /* =========================================================
     [F] 同頁 Action Loading
     ========================================================= */

  async function runAuroraActionLoading(actionCallback) {
    const ok = await initAuroraLogoLoading();

    if (!ok) {
      if (typeof actionCallback === "function") {
        return await actionCallback();
      }

      return undefined;
    }

    const loading = document.getElementById("auroraLogoPageLoading");
    const svg = auroraLogoState.svg;

    if (!loading || !svg) {
      if (typeof actionCallback === "function") {
        return await actionCallback();
      }

      return undefined;
    }

    const currentRunID = ++auroraLogoState.runID;

    auroraLogoState.isRunning = true;
    auroraLogoState.isClosing = false;

    openLoadingLayer(loading);

    resetAuroraSvgMotion(svg);
    resetBrushActions(svg.__auroraRevealActions || []);

    await Promise.all([
      playAuroraSvgEnter(svg),
      runAuroraLogoRevealOnce(svg, currentRunID)
    ]);

    let actionResult;

    try {
      if (typeof actionCallback === "function") {
        actionResult = await actionCallback();
      }
    } finally {
      auroraLogoState.isRunning = false;
      auroraLogoState.isClosing = true;

      const eraseActions = svg.__auroraEraseActions || [];
      const eraseTotalDuration = getActionsTotalDuration(eraseActions);

      const exitLeadTime = 620;
      const exitStartDelay = Math.max(0, eraseTotalDuration - exitLeadTime);

      const erasePromise = runAuroraLogoEraseOnce(svg, currentRunID);

      await wait(exitStartDelay);

      const exitPromise = playAuroraSvgExit(svg);

      loading.classList.add("is-closing");

      await Promise.all([
        erasePromise,
        exitPromise
      ]);

      closeLoadingLayer(loading);

      auroraLogoState.isClosing = false;
    }

    return actionResult;
  }

  /* =========================================================
     [G] 導頁包裝 API
     ========================================================= */

  async function startLeaveLoading() {
    markPageLoading();

    /*
      不 await startAuroraPageLoading，
      因為它會進入循環，離頁前只需要讓它先啟動。
    */
    startAuroraPageLoading();

    await wait(420);
  }

  async function hrefWithAuroraLoading(url) {
    const target = String(url || "").trim();

    if (!target) return;

    await startLeaveLoading();

    location.href = target;
  }

  async function replaceWithAuroraLoading(url) {
    const target = String(url || "").trim();

    if (!target) return;

    await startLeaveLoading();

    location.replace(target);
  }

  /* =========================================================
     [H] Loading Layer 控制
     ========================================================= */

  function openLoadingLayer(loading) {
    document.body.classList.add("aurora-page-loading-lock");

    loading.classList.remove("is-closing");
    loading.classList.add("is-open");
    loading.setAttribute("aria-hidden", "false");
  }

  function closeLoadingLayer(loading) {
    loading.classList.remove("is-open");
    loading.classList.remove("is-closing");
    loading.setAttribute("aria-hidden", "true");

    document.body.classList.remove("aurora-page-loading-lock");
  }

  /* =========================================================
     [I] SVG 彈出 / 彈回動畫
     ========================================================= */

  async function playAuroraSvgEnter(svg) {
    svg.getAnimations().forEach((animation) => animation.cancel());

    svg.style.transformOrigin = "center center";
    svg.style.opacity = "0";
    svg.style.transform = "scale(0.35)";

    const animation = svg.animate(
      [
        {
          transform: "scale(0.35)",
          opacity: 0,
          offset: 0
        },
        {
          transform: "scale(1.12)",
          opacity: 1,
          offset: 0.66
        },
        {
          transform: "scale(1)",
          opacity: 1,
          offset: 1
        }
      ],
      {
        duration: 880,
        easing: "ease-out",
        fill: "forwards"
      }
    );

    await animation.finished;

    svg.style.opacity = "1";
    svg.style.transform = "scale(1)";
  }

  async function playAuroraSvgExit(svg) {
    svg.getAnimations().forEach((animation) => animation.cancel());

    svg.style.transformOrigin = "center center";
    svg.style.opacity = "1";
    svg.style.transform = "scale(1)";

    const animation = svg.animate(
      [
        {
          transform: "scale(1)",
          opacity: 1,
          offset: 0
        },
        {
          transform: "scale(1.12)",
          opacity: 1,
          offset: 0.36
        },
        {
          transform: "scale(0.35)",
          opacity: 0,
          offset: 1
        }
      ],
      {
        duration: 760,
        easing: "ease-in",
        fill: "forwards"
      }
    );

    await animation.finished;

    svg.style.opacity = "0";
    svg.style.transform = "scale(0.35)";
  }

  function resetAuroraSvgMotion(svg) {
    svg.getAnimations().forEach((animation) => animation.cancel());

    svg.style.transformOrigin = "center center";
    svg.style.opacity = "0";
    svg.style.transform = "scale(0.35)";
  }

  /* =========================================================
     [J] 建立分層筆刷 Mask
     ========================================================= */

  function setupAuroraBrushLogo(svg) {
    const svgNS = "http://www.w3.org/2000/svg";

    const revealConfig = [
      {
        logoPathID: "path100",
        controlPathID: "path501",
        maskID: "aurora_mask_path_100",
        label: "右上斜線"
      },
      {
        logoPathID: "path200",
        controlPathID: "path502",
        maskID: "aurora_mask_path_200",
        label: "中間段"
      },
      {
        logoPathID: "path300",
        controlPathID: "path503",
        maskID: "aurora_mask_path_300",
        label: "大圓環"
      },
      {
        logoPathID: "path500",
        controlPathID: "path505",
        maskID: "aurora_mask_path_500",
        label: "右下尾巴"
      }
    ];

    const eraseLogoPathOrder = [
      "path500",
      "path300",
      "path200",
      "path100"
    ];

    let defs = findDirectChild(svg, "defs");

    if (!defs) {
      defs = document.createElementNS(svgNS, "defs");
      svg.insertBefore(defs, svg.firstChild);
    }

    revealConfig.forEach((config) => {
      removeById(svg, config.maskID);
    });

    const revealActions = [];

    revealConfig.forEach((config) => {
      const logoPath = findByID(svg, config.logoPathID);
      const controlPath = findByID(svg, config.controlPathID);

      if (!logoPath) {
        throw new Error(`找不到 Logo 圖層：${config.logoPathID}`);
      }

      if (!controlPath) {
        throw new Error(`找不到控制線：${config.controlPathID}`);
      }

      const mask = createBrushMask(svg, config, controlPath);
      defs.appendChild(mask);

      logoPath.setAttribute("mask", `url(#${config.maskID})`);
      logoPath.style.opacity = "1";
      logoPath.style.display = "inline";
      logoPath.style.pointerEvents = "none";

      const maskLine = findByID(svg, `${config.maskID}_line`);

      if (!maskLine) {
        throw new Error(`找不到 mask 筆刷線：${config.maskID}_line`);
      }

      const lineLength = Math.ceil(controlPath.getTotalLength());

      maskLine.dataset.length = String(lineLength);
      maskLine.dataset.logoPathID = config.logoPathID;
      maskLine.dataset.controlPathID = config.controlPathID;

      resetBrushLineToHidden(maskLine);

      revealActions.push({
        logoPathID: config.logoPathID,
        controlPathID: config.controlPathID,
        line: maskLine,
        duration: getAuroraStepDuration(config.controlPathID)
      });
    });

    hideOriginalControlPaths(svg, [
      "path501",
      "path502",
      "path503",
      "path504",
      "path505"
    ]);

    const eraseActions = eraseLogoPathOrder
      .map((logoPathID) => {
        return revealActions.find((action) => action.logoPathID === logoPathID);
      })
      .filter(Boolean);

    svg.__auroraRevealActions = revealActions;
    svg.__auroraEraseActions = eraseActions;
  }

  function createBrushMask(svg, config, controlPath) {
    const svgNS = "http://www.w3.org/2000/svg";

    const mask = document.createElementNS(svgNS, "mask");
    mask.setAttribute("id", config.maskID);
    mask.setAttribute("maskUnits", "userSpaceOnUse");

    const blackBase = createMaskBase(svg, "black");
    mask.appendChild(blackBase);

    const maskLine = controlPath.cloneNode(true);

    maskLine.setAttribute("id", `${config.maskID}_line`);
    maskLine.setAttribute("class", "aurora-mask-line");
    maskLine.setAttribute("fill", "none");
    maskLine.setAttribute("stroke", "white");
    maskLine.setAttribute(
      "stroke-width",
      String(getAuroraMaskWidth(config.controlPathID))
    );
    maskLine.setAttribute("stroke-linecap", "round");
    maskLine.setAttribute("stroke-linejoin", "round");
    maskLine.removeAttribute("style");
    maskLine.style.display = "inline";

    mask.appendChild(maskLine);

    return mask;
  }

  function createMaskBase(svg, fillColor) {
    const svgNS = "http://www.w3.org/2000/svg";

    const viewBox =
      svg.getAttribute("viewBox") ||
      `0 0 ${svg.getAttribute("width")} ${svg.getAttribute("height")}`;

    const [, , viewWidth, viewHeight] = viewBox.split(/\s+/).map(Number);

    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", String(viewWidth || 1734));
    rect.setAttribute("height", String(viewHeight || 1407));
    rect.setAttribute("fill", fillColor);

    return rect;
  }

  /* =========================================================
     [K] 筆刷劃入 / 消失動畫
     ========================================================= */

  async function runAuroraLogoRevealOnce(svg, runID) {
    const revealActions = svg.__auroraRevealActions || [];

    resetBrushActions(revealActions);

    for (const action of revealActions) {
      if (auroraLogoState.runID !== runID) return;

      await revealBrushLine(action.line, action.duration);
    }
  }

  async function runAuroraLogoEraseOnce(svg, runID) {
    const eraseActions = svg.__auroraEraseActions || [];

    for (const action of eraseActions) {
      if (auroraLogoState.runID !== runID) return;

      await eraseBrushLineBackward(action.line, action.duration);
    }
  }

  function revealBrushLine(line, duration) {
    const length = Number(line.dataset.length);

    line.getAnimations().forEach((animation) => animation.cancel());

    line.style.strokeDasharray = String(length);
    line.style.strokeDashoffset = String(length);

    const animation = line.animate(
      [
        {
          strokeDashoffset: length
        },
        {
          strokeDashoffset: 0
        }
      ],
      {
        duration,
        easing: "ease-in-out",
        fill: "forwards"
      }
    );

    return animation.finished;
  }

  function eraseBrushLineBackward(line, duration) {
    const length = Number(line.dataset.length);

    line.getAnimations().forEach((animation) => animation.cancel());

    line.style.strokeDasharray = String(length);
    line.style.strokeDashoffset = "0";

    const animation = line.animate(
      [
        {
          strokeDashoffset: 0
        },
        {
          strokeDashoffset: length
        }
      ],
      {
        duration,
        easing: "ease-in-out",
        fill: "forwards"
      }
    );

    return animation.finished;
  }

  function resetBrushActions(actions) {
    actions.forEach((action) => {
      resetBrushLineToHidden(action.line);
    });
  }

  function setBrushActionsVisible(actions) {
    actions.forEach((action) => {
      const line = action.line;
      const length = Number(line.dataset.length);

      line.getAnimations().forEach((animation) => animation.cancel());

      line.style.strokeDasharray = String(length);
      line.style.strokeDashoffset = "0";
    });
  }

  function resetBrushLineToHidden(line) {
    const length = Number(line.dataset.length);

    line.getAnimations().forEach((animation) => animation.cancel());

    line.style.strokeDasharray = String(length);
    line.style.strokeDashoffset = String(length);
  }

  /* =========================================================
     [L] 動畫數值
     ========================================================= */

  function getAuroraMaskWidth(controlPathID) {
    const widthMap = {
      path501: 360,
      path502: 420,
      path503: 560,
      path505: 560
    };

    return widthMap[controlPathID] || 480;
  }

  function getAuroraStepDuration(controlPathID) {
    const durationMap = {
      path501: 650,
      path502: 580,
      path503: 780,
      path505: 700
    };

    return durationMap[controlPathID] || 620;
  }

  /* =========================================================
     [M] 工具函式
     ========================================================= */

  function findByID(svg, id) {
    return Array.from(svg.querySelectorAll("[id]"))
      .find((el) => el.getAttribute("id") === id) || null;
  }

  function findDirectChild(svg, tagName) {
    return Array.from(svg.children)
      .find((child) => child.tagName.toLowerCase() === tagName.toLowerCase()) || null;
  }

  function removeById(svg, id) {
    const target = findByID(svg, id);

    if (target) {
      target.remove();
    }
  }

  function hideOriginalControlPaths(svg, ids) {
    ids.forEach((id) => {
      const path = findByID(svg, id);

      if (path) {
        path.style.display = "none";
      }
    });
  }

  function getActionsTotalDuration(actions) {
    return actions.reduce((total, action) => {
      return total + Number(action.duration || 0);
    }, 0);
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
})();