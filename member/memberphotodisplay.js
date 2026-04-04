/* ==========================================================================
   memberphotodisplay.js（member/full 版 - 2026/01）
   規則：
   - 大頭貼「變更完成」會顯示：大頭貼變更成功
   - 但「已儲存」只在最後按【儲存資訊】由 member.js 顯示
   - 若第一次沒有 full/裁切圖：提示先選檔並自動開選檔
   ========================================================================== */

(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  window.MemberPageState = window.MemberPageState || { externalChanged: false };

  const api = async (payload) => {
    const res = await fetch("member.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!data) return { ok: false, message: "後端回傳格式錯誤" };
    return data;
  };

  const st = AuroraBusState.getState();
  const auth = st?.auth || {};
  const memberID = String(auth.ID || auth.memberID || "").trim();
  if (!(auth?.isLogin === true && auth?.type === "member" && memberID)) return;

  const btnAvatarPreview = $("btnAvatarPreview");
  const imgMemberAvatar = $("memberAvatar");

  const previewModal = $("avatarPreviewModal");
  const previewImg = $("avatarPreviewImg");
  const btnClosePreview = $("btnCloseAvatarPreview");

  const btnChangeAvatar = $("btnChangeAvatar");
  const editModal = $("avatarEditModal");
  const btnCloseEdit = $("btnCloseAvatarEdit");
  const fileInput = $("avatarFileInput");
  const btnApply = $("btnAvatarApply");

  // 兼容：你可能是 id 或 class
  const cropImg = $("avatarCropImg") || editModal?.querySelector(".crop-img");
  const cropBox = editModal?.querySelector(".crop-box");

  const AVATAR_URL_NO_CACHE = () => `../輔助檔案/account/member/${memberID}.png?t=${Date.now()}`;
  const FULL_URL_NO_CACHE = () => `../輔助檔案/account/member/full/${memberID}.png?t=${Date.now()}`;

  const setAvatarEverywhere = (url) => {
    if (imgMemberAvatar) imgMemberAvatar.src = url;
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
    m.classList.add("is-hidden");
    m.setAttribute("aria-hidden", "true");
  };
  const bindBackdropClose = (m, fn) => {
    if (!m) return;
    m.addEventListener("click", (e) => {
      if (e.target && e.target.matches(".m-backdrop")) fn();
    });
  };

  // -------- crop interaction (smooth) --------
  let imgObj = new Image();
  let userScale = 1;
  let tx = 0;
  let ty = 0;
  let rafId = 0;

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
    if (!cropBox || !imgObj?.naturalWidth || !cropImg) return;

    const bw = cropBox.clientWidth;
    const bh = cropBox.clientHeight;
    const iw = imgObj.naturalWidth;
    const ih = imgObj.naturalHeight;

    const coverScale = Math.max(bw / iw, bh / ih);

    cropImg.style.width = `${Math.ceil(iw * coverScale)}px`;
    cropImg.style.height = `${Math.ceil(ih * coverScale)}px`;

    resetTransform();
  };

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let baseTx = 0;
  let baseTy = 0;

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

      // Shift+拖曳：鎖水平
      if (e.shiftKey) {
        tx = baseTx + dx;
        ty = baseTy;
      } else {
        tx = baseTx + dx;
        ty = baseTy + dy;
      }
      requestApply();
    });

    cropBox.addEventListener("pointerup", () => (dragging = false));
    cropBox.addEventListener("pointercancel", () => (dragging = false));

    // wheel：縮放；Shift+wheel：左右移動
    cropBox.addEventListener(
      "wheel",
      (e) => {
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
      },
      { passive: false }
    );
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

  // ✅ 是否選了新檔（只有選新檔才更新 full）
  let selectedFullDataUrl = null;

  const tryLoadImage = (url) =>
    new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve({ ok: true, url });
      im.onerror = () => resolve({ ok: false, url });
      im.src = url;
    });

  const initAvatar = async () => {
    // 頁面顯示：盡量用裁切版
    setAvatarEverywhere(AVATAR_URL_NO_CACHE());
  };

  // -------- events --------
  btnAvatarPreview?.addEventListener("click", async () => {
  const fullTry = await tryLoadImage(FULL_URL_NO_CACHE());
  const avatarTry = fullTry.ok ? null : await tryLoadImage(AVATAR_URL_NO_CACHE());

  if (previewImg) {
    if (fullTry.ok) {
      previewImg.src = fullTry.url;
    } else if (avatarTry && avatarTry.ok) {
      previewImg.src = avatarTry.url;
    } else {
      previewImg.src = "../輔助檔案/account/member/null.png";
    }
  }

  openModal(previewModal);
});

  btnClosePreview?.addEventListener("click", () => closeModal(previewModal));
  bindBackdropClose(previewModal, () => closeModal(previewModal));

  btnChangeAvatar?.addEventListener("click", async () => {
    selectedFullDataUrl = null;

    // 先嘗試 full，再嘗試裁切
    const fullTry = await tryLoadImage(FULL_URL_NO_CACHE());
    const avatarTry = fullTry.ok ? null : await tryLoadImage(AVATAR_URL_NO_CACHE());

    // 若兩個都沒有：要求先選檔
    if (!fullTry.ok && (!avatarTry || !avatarTry.ok)) {
      alert("目前尚未上傳大頭貼，請先選擇照片");
      openModal(editModal);
      // 自動開啟選檔
      setTimeout(() => fileInput?.click(), 50);
      return;
    }

    const baseUrl = fullTry.ok ? fullTry.url : avatarTry.url;

    openModal(editModal);

    if (cropImg) cropImg.src = baseUrl;
    imgObj = new Image();
    imgObj.onload = () => {
      bindDragZoom();
      ensureCoverBase();
    };
    imgObj.src = baseUrl;
  });

  btnCloseEdit?.addEventListener("click", () => closeModal(editModal));
  bindBackdropClose(editModal, () => closeModal(editModal));

  fileInput?.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    if (!f) return;

    if (!String(f.type || "").startsWith("image/")) {
      alert("請選擇圖片檔（JPG/PNG）");
      fileInput.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      selectedFullDataUrl = dataUrl;

      if (cropImg) cropImg.src = dataUrl;
      imgObj = new Image();
      imgObj.onload = () => {
        bindDragZoom();
        ensureCoverBase();
      };
      imgObj.src = dataUrl;
    };
    reader.readAsDataURL(f);
  });

  btnApply?.addEventListener("click", async () => {
    // 防呆：必須有圖片載入成功
    if (!imgObj?.naturalWidth) {
      alert("尚未選擇照片或照片尚未載入完成");
      return;
    }

    const cropped = exportCroppedPNGBase64();
    if (!cropped) {
      alert("圖片處理失敗，請再試一次");
      return;
    }

    const r = await api({
      action: "upload_avatar",
      memberID,
      croppedBase64: cropped,
      fullBase64: selectedFullDataUrl, // null => 只更新裁切檔，不動 full
    });

    if (!r.ok) {
      alert(r.message || "大頭貼更新失敗，請再試一次");
      return;
    }

    const newUrl = r.avatarUrl || AVATAR_URL_NO_CACHE();
    setAvatarEverywhere(newUrl);

    // ✅ 標記外部變更（最後要按儲存才算已儲存）
    window.MemberPageState.externalChanged = true;

    alert("大頭貼變更成功");
    closeModal(editModal);
  });

  document.addEventListener("DOMContentLoaded", initAvatar);
  window.addEventListener("pageshow", initAvatar);
})();