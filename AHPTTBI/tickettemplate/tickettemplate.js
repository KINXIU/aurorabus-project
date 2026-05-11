/* ==========================================================================
[A 模組資訊]
檔案名稱：tickettemplate.js
用途：依 URL orderID 查詢 AHPTTBI.php，顯示票據並下載 PDF
========================================================================== */

"use strict";

(() => {
  const $ = (id) => document.getElementById(id);

  const API_URL = "../AHPTTBI.php";
  const FALLBACK_LOGO = "../../輔助檔案/html圖片素材/auroralogo.png";

  const els = {
    message: $("tickettemplateMessage"),
    ticket: $("tickettemplateTicket"),
    logo: $("tickettemplateLogo"),
    downloadBtn: $("tickettemplateDownloadBtn"),
    backBtn: $("tickettemplateBackBtn"),

    orderID: $("tickettemplateOrderID"),
    memberName: $("tickettemplateMemberName"),
    paymentID: $("tickettemplatePaymentID"),
    orderDate: $("tickettemplateOrderDate"),
    travelDate: $("tickettemplateTravelDate"),
    route: $("tickettemplateRoute"),
    direction: $("tickettemplateDirection"),
    schedule: $("tickettemplateSchedule"),
    station: $("tickettemplateStation"),
    fullTicket: $("tickettemplateFullTicket"),
    halfTicket: $("tickettemplateHalfTicket"),
    totalTicket: $("tickettemplateTotalTicket"),
    orderPrice: $("tickettemplateOrderPrice"),
    completedNote: $("tickettemplateCompletedNote")
  };

  const state = {
    memberID: "",
    memberName: "",
    orderID: "",
    order: null
  };

  function setMessage(text, type = "error") {
    if (!els.message) return;

    els.message.textContent = text || "";
    els.message.classList.toggle("is-success", type === "success");
  }

  function text(el, value) {
    if (el) el.textContent = String(value ?? "");
  }

  function getUrlParam(name) {
    return new URL(window.location.href).searchParams.get(name) || "";
  }

  function getAuroraState() {
    try {
      return window.AuroraBusState?.getState?.() || null;
    } catch (err) {
      console.error("tickettemplate get AuroraBusState failed:", err);
      return null;
    }
  }

  function getMemberFromState() {
    const st = getAuroraState();

    if (
      !st ||
      !st.auth ||
      st.auth.isLogin !== true ||
      st.auth.type !== "member" ||
      !st.auth.ID
    ) {
      return null;
    }

    return {
      memberID: String(st.auth.ID || "").trim(),
      memberName: String(st.auth.name || "").trim()
    };
  }

  async function goHref(target) {
    const href = String(target || "").trim();

    if (!href) return;

    try {
      if (typeof window.AuroraBusState?.href === "function") {
        await window.AuroraBusState.href(href);
        return;
      }
    } catch (err) {
      console.error("tickettemplate href failed:", err);
    }

    location.href = href;
  }

  async function api(payload) {
    const res = await fetch(API_URL, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify(payload || {})
    });

    const raw = await res.text();
    let json = null;

    try {
      json = JSON.parse(raw);
    } catch {
      console.error("tickettemplate non-json response:", raw);
      throw new Error(`後端回傳格式錯誤：${res.status}，請確認 ${API_URL} 路徑與 PHP action`);
    }

    if (!res.ok || json.ok === false) {
      throw new Error(json.message || `資料讀取失敗：${res.status}`);
    }

    return json;
  }

    function applyLogoWatermark() {
        if (!els.ticket || !els.logo) return;

        const src = els.logo.currentSrc || els.logo.src || FALLBACK_LOGO;

        /*
            背景浮水印規則：
            - LOGO_SIZE：單一 logo 本體大小
            - TILE_SIZE：每格背景大小
            - TILE_SIZE = LOGO_SIZE * 4，代表間距加大四倍
            - 這樣不是放大 logo，而是讓小 logo 放在更大的透明格子裡
        */
        const LOGO_SIZE = 48;
        const TILE_SIZE = 192;

        const img = new Image();
        img.crossOrigin = "anonymous";

        img.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = TILE_SIZE;
            canvas.height = TILE_SIZE;

            const ctx = canvas.getContext("2d");
            const x = (TILE_SIZE - LOGO_SIZE) / 2;
            const y = (TILE_SIZE - LOGO_SIZE) / 2;

            ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
            ctx.drawImage(img, x, y, LOGO_SIZE, LOGO_SIZE);

            const tileUrl = canvas.toDataURL("image/png");

            els.ticket.style.setProperty("--ticket-logo-bg", `url("${tileUrl}")`);
            els.ticket.style.setProperty("--ticket-bg-size", `${TILE_SIZE}px ${TILE_SIZE}px`);
        };

        img.onerror = () => {
            els.ticket.style.setProperty("--ticket-logo-bg", `url("${src}")`);
            els.ticket.style.setProperty("--ticket-bg-size", "192px 192px");
        };

        img.src = src;
    }

  function renderTicket(order) {
    const full = Number(order.fullticketvalue || 0);
    const half = Number(order.halfticketvalue || 0);
    const total = full + half;

    text(els.orderID, order.orderID || "-");
    text(els.memberName, order.memberName || state.memberName || "-");
    text(els.paymentID, order.paymentID || "-");
    text(els.orderDate, order.orderdate || "-");
    text(els.travelDate, order.traveldate || "-");
    text(els.route, `${order.routeID || "-"} ${order.routename || ""}`.trim());
    text(els.direction, order.routedirection || "-");
    text(els.schedule, order.schedule || "-");
    text(els.station, `${order.routestain || "-"} → ${order.routestafinish || "-"}`);
    text(els.fullTicket, `${full} 張`);
    text(els.halfTicket, `${half} 張`);
    text(els.totalTicket, `${total} 張`);
    text(els.orderPrice, `${Number(order.orderprice || 0)} 元`);

    if (order.isCompleted === true) {
      els.completedNote?.classList.remove("is-hidden");
    } else {
      els.completedNote?.classList.add("is-hidden");
    }
  }

  async function loadTicket() {
    const member = getMemberFromState();

    if (!member) {
      alert("請先登入會員後再查看票據");
      await goHref(window.AuroraBusState?.getLoginUrl?.() || "../../login/login.html");
      return;
    }

    state.memberID = member.memberID;
    state.memberName = member.memberName;
    state.orderID = getUrlParam("orderID");

    if (!state.orderID) {
      throw new Error("缺少訂單編號，無法顯示票據");
    }

    setMessage("票據資料載入中...", "success");

    const json = await api({
      action: "getTicketOrder",
      memberID: state.memberID,
      orderID: state.orderID
    });

    state.order = json.data?.order || null;

    if (!state.order) {
      throw new Error("查無可顯示的票據資料");
    }

    renderTicket(state.order);
    setMessage("票據資料載入完成", "success");
  }

  async function downloadPDF() {
    if (!state.order) {
      setMessage("尚未載入票據，無法下載");
      return;
    }

    if (!window.html2canvas || !window.jspdf?.jsPDF) {
      setMessage("PDF 套件尚未載入，請確認網路或改用列印另存 PDF");
      window.print();
      return;
    }

    setMessage("PDF 產生中，請稍候...", "success");

    const canvas = await window.html2canvas(els.ticket, {
      scale: 2,
      useCORS: true,
      backgroundColor: "white"
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new window.jspdf.jsPDF("p", "mm", "a4");

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;

    const imgWidth = pageWidth - margin * 2;
    const imgHeight = canvas.height * imgWidth / canvas.width;

    if (imgHeight > pageHeight - margin * 2) {
      const fittedHeight = pageHeight - margin * 2;
      const fittedWidth = canvas.width * fittedHeight / canvas.height;
      const x = (pageWidth - fittedWidth) / 2;

      pdf.addImage(imgData, "PNG", x, margin, fittedWidth, fittedHeight);
    } else {
      pdf.addImage(imgData, "PNG", margin, margin, imgWidth, imgHeight);
    }

    pdf.save(`${state.order.orderID || state.orderID}.pdf`);
    setMessage("PDF 下載完成", "success");
  }

  function bindEvents() {
    els.downloadBtn?.addEventListener("click", () => {
      downloadPDF().catch((err) => {
        console.error("tickettemplate download failed:", err);
        setMessage(err.message || "PDF 下載失敗");
      });
    });

    els.backBtn?.addEventListener("click", () => {
      goHref("../AHPTTBI.html");
    });

    els.logo?.addEventListener("load", applyLogoWatermark);
    els.logo?.addEventListener("error", applyLogoWatermark);
  }

  async function init() {
    bindEvents();
    applyLogoWatermark();

    try {
      await loadTicket();
    } catch (err) {
      console.error("tickettemplate init failed:", err);
      setMessage(err.message || "票據資料載入失敗");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();