/* ==========================================================================
   APTSemployeephotodisplay.js（重寫分離版）
   職責：
   1) 大頭貼顯示 / 預覽
   2) 裁切視窗 / 拖曳 / 縮放
   3) 選擇新圖片
   4) 上傳規則：
      - 只裁切：只覆蓋 avatar，APTSemployeefullphoto 不變
      - 換新圖：avatar + APTSemployeefullphoto 一起覆蓋
   ========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  window.APTSemployeePageState = window.APTSemployeePageState || {
    externalChanged: false,
  };

  const api = async (payload) => {
    const res = await fetch("APTSemployee.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => null);
    if (!data) {
      return { ok: false, message: "後端回傳格式錯誤" };
    }
    return data;
  };

  const st = AuroraBusState.getState();
  const auth = st?.auth || {};
  const APTSemployeeID = String(auth.ID || auth.APTSemployeeID || auth.employeeID || "").trim();
  if (!(auth?.isLogin === true && (auth?.type === "APTSemployee" || auth?.type === "employee") && APTSemployeeID)) return;

  const btnAvatarPreview = $("btnAvatarPreview");
  const APTSemployeeAvatar = $("APTSemployeeAvatar");

  const previewModal = $("avatarPreviewModal");
  const previewImg = $("avatarPreviewImg");
  const btnClosePreview = $("btnCloseAvatarPreview");

  const btnChangeAvatar = $("btnChangeAvatar");
  const editModal = $("avatarEditModal");
  const btnCloseEdit = $("btnCloseAvatarEdit");
  const fileInput = $("avatarFileInput");
  const btnApply = $("btnAvatarApply");

  const cropImg = $("avatarCropImg") || editModal?.querySelector(".crop-img");
  const cropBox = editModal?.querySelector(".crop-box");

  const AVATAR_URL = () => `../../輔助檔案/account/employee/${APTSemployeeID}.png?t=${Date.now()}`;
  const FULL_URL = () => `../../輔助檔案/account/employee/employeefullphoto/${APTSemployeeID}.png?t=${Date.now()}`;
  const NULL_URL = () => `../../輔助檔案/account/employee/null.png?t=${Date.now()}`;

  let imgObj = new Image();
  let userScale = 1;
  let tx = 0;
  let ty = 0;
  let rafId = 0;

  // 裁切基底：可以來自 full / avatar / 新選圖片
  let currentBaseDataUrl = "";
  // 只有重新選圖片才帶 fullBase64 上去
  let selectedFullDataUrl = null;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let baseTx = 0;
  let baseTy = 0;

  const setAvatarEverywhere = (url) => {
    if (APTSemployeeAvatar) APTSemployeeAvatar.src = url;
    if (previewImg) previewImg.src = url;

    const menuImg = document.getElementById("menuaccountimg");
    if (menuImg) menuImg.src = url;
  };

  const openModal = (m) => {
    if (!m) return;
    m.classList.remove("is-hidden");
    m.setAttribute("aria-hidden", "false");
  };

  const closeModal = (m) => {
    if (!m) return;

    if (document.activeElement && m.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    m.classList.add("is-hidden");
    m.setAttribute("aria-hidden", "true");
  };

  const bindBackdropClose = (m, fn) => {
    if (!m) return;
    m.addEventListener("click", (e) => {
      if (e.target && e.target.matches(".m-backdrop")) {
        fn();
      }
    });
  };

  const tryLoadImage = (url) =>
    new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve({ ok: true, url });
      im.onerror = () => resolve({ ok: false, url });
      im.src = url;
    });

  const loadImageAsDataUrl = async (url) => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return "";

      const blob = await res.blob();

      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("讀取圖片失敗"));
        reader.readAsDataURL(blob);
      });
    } catch {
      return "";
    }
  };

  const requestApply = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      applyTransform();
    });
  };

  const applyTransform = () => {
    if (!cropImg) return;

    cropImg.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${userScale})`;
    cropImg.style.transformOrigin = "center center";
    cropImg.style.objectFit = "unset";
    cropImg.style.maxWidth = "none";
    cropImg.style.maxHeight = "none";
    cropImg.style.position = "relative";
    cropImg.style.left = "50%";
    cropImg.style.top = "50%";
    cropImg.style.translate = "-50% -50%";
    cropImg.style.willChange = "transform";
  };

  const resetTransform = () => {
    userScale = 1;
    tx = 0;
    ty = 0;
    requestApply();
  };

  const ensureCoverBase = () => {
    if (!cropBox || !cropImg || !imgObj?.naturalWidth) return;

    const bw = cropBox.clientWidth;
    const bh = cropBox.clientHeight;
    const iw = imgObj.naturalWidth;
    const ih = imgObj.naturalHeight;

    const coverScale = Math.max(bw / iw, bh / ih);

    cropImg.style.width = `${Math.ceil(iw * coverScale)}px`;
    cropImg.style.height = `${Math.ceil(ih * coverScale)}px`;

    resetTransform();
  };

  const bindDragZoom = () => {
    if (!cropBox || !cropImg) return;
    if (cropBox.__AURORA_BOUND__) return;
    cropBox.__AURORA_BOUND__ = true;

    cropBox.addEventListener("pointerdown", (e) => {
      dragging = true;
      cropBox.setPointerCapture(e.pointerId);
      startX = e.clientX;
      startY = e.clientY;
      baseTx = tx;
      baseTy = ty;
    });

    cropBox.addEventListener("pointermove", (e) => {
      if (!dragging) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (e.shiftKey) {
        tx = baseTx + dx;
        ty = baseTy;
      } else {
        tx = baseTx + dx;
        ty = baseTy + dy;
      }

      requestApply();
    });

    cropBox.addEventListener("pointerup", () => {
      dragging = false;
    });

    cropBox.addEventListener("pointercancel", () => {
      dragging = false;
    });

    cropBox.addEventListener("wheel", (e) => {
      e.preventDefault();

      if (e.shiftKey) {
        tx += (-e.deltaY) * 0.6;
        requestApply();
        return;
      }

      const intensity = Math.min(120, Math.abs(e.deltaY));
      const step = 1 + (intensity / 120) * 0.08;
      const zoomIn = e.deltaY < 0;

      userScale = zoomIn ? userScale * step : userScale / step;
      userScale = Math.min(3.2, Math.max(0.55, userScale));
      requestApply();
    }, { passive: false });
  };

  const exportCroppedPNGBase64 = () => {
    if (!cropBox || !imgObj?.naturalWidth) return null;

    const bw = cropBox.clientWidth;
    if (!bw) return null;

    const iw = imgObj.naturalWidth;
    const ih = imgObj.naturalHeight;

    const coverScale = Math.max(bw / iw, bw / ih);

    const OUT = 800;
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const k = OUT / bw;
    const drawScale = coverScale * userScale * k;

    const centerX = OUT / 2 + tx * k;
    const centerY = OUT / 2 + ty * k;

    const drawW = iw * drawScale;
    const drawH = ih * drawScale;

    ctx.clearRect(0, 0, OUT, OUT);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(imgObj, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);

    return canvas.toDataURL("image/png");
  };

  const setCropSource = (src) => {
    if (!src || !cropImg) return;

    currentBaseDataUrl = src;
    cropImg.src = src;

    imgObj = new Image();
    imgObj.onload = () => {
      bindDragZoom();
      ensureCoverBase();
    };
    imgObj.src = src;
  };

  const initAvatar = async () => {
    const avatarTry = await tryLoadImage(AVATAR_URL());
    if (avatarTry.ok) {
      setAvatarEverywhere(avatarTry.url);
    } else {
      setAvatarEverywhere(NULL_URL());
    }
  };

  const openPreview = async () => {
    const fullTry = await tryLoadImage(FULL_URL());
    const avatarTry = fullTry.ok ? null : await tryLoadImage(AVATAR_URL());

    if (previewImg) {
      if (fullTry.ok) {
        previewImg.src = fullTry.url;
      } else if (avatarTry && avatarTry.ok) {
        previewImg.src = avatarTry.url;
      } else {
        previewImg.src = NULL_URL();
      }
    }

    openModal(previewModal);
  };

  const openEditor = async () => {
    selectedFullDataUrl = null;
    currentBaseDataUrl = "";

    const fullTry = await tryLoadImage(FULL_URL());
    const avatarTry = fullTry.ok ? null : await tryLoadImage(AVATAR_URL());

    if (!fullTry.ok && (!avatarTry || !avatarTry.ok)) {
      alert("目前尚未上傳大頭貼，請先選擇照片");
      openModal(editModal);
      setTimeout(() => fileInput?.click(), 50);
      return;
    }

    openModal(editModal);

    if (fullTry.ok) {
      const fullDataUrl = await loadImageAsDataUrl(fullTry.url);
      if (fullDataUrl) {
        setCropSource(fullDataUrl);
        return;
      }
    }

    if (avatarTry && avatarTry.ok) {
      const avatarDataUrl = await loadImageAsDataUrl(avatarTry.url);
      if (avatarDataUrl) {
        setCropSource(avatarDataUrl);
        return;
      }
    }

    alert("圖片讀取失敗，請重新選擇照片");
    setTimeout(() => fileInput?.click(), 50);
  };

  const handleFileChange = () => {
    const file = fileInput?.files?.[0];
    if (!file) return;

    if (!String(file.type || "").startsWith("image/")) {
      alert("請選擇圖片檔（JPG/PNG）");
      if (fileInput) fileInput.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      selectedFullDataUrl = dataUrl;
      setCropSource(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const applyAvatar = async () => {
    if (!imgObj?.naturalWidth || !currentBaseDataUrl) {
      alert("尚未選擇照片或照片尚未載入完成");
      return;
    }

    const cropped = exportCroppedPNGBase64();
    if (!cropped) {
      alert("圖片處理失敗，請再試一次");
      return;
    }

    // 規則鎖定：
    // 1. 只裁切：selectedFullDataUrl === null → full 不變，只覆蓋 avatar
    // 2. 換新圖：selectedFullDataUrl 有值 → avatar + full 一起覆蓋
    const r = await api({
      action: "upload_avatar",
      APTSemployeeID,
      croppedBase64: cropped,
      fullBase64: selectedFullDataUrl
    });

    if (!r.ok) {
      alert(r.message || "大頭貼更新失敗，請再試一次");
      return;
    }

    const newUrl = r.avatarUrl || AVATAR_URL();
    setAvatarEverywhere(newUrl);

    window.APTSemployeePageState.externalChanged = true;

    alert("大頭貼變更成功");
    closeModal(editModal);

    if (fileInput) fileInput.value = "";
    selectedFullDataUrl = null;
  };

  document.addEventListener("DOMContentLoaded", () => {
    initAvatar();

    btnAvatarPreview?.addEventListener("click", openPreview);
    btnClosePreview?.addEventListener("click", () => closeModal(previewModal));
    bindBackdropClose(previewModal, () => closeModal(previewModal));

    btnChangeAvatar?.addEventListener("click", openEditor);
    btnCloseEdit?.addEventListener("click", () => closeModal(editModal));
    bindBackdropClose(editModal, () => closeModal(editModal));

    fileInput?.addEventListener("change", handleFileChange);
    btnApply?.addEventListener("click", applyAvatar);
  });

  window.addEventListener("pageshow", initAvatar);
})();