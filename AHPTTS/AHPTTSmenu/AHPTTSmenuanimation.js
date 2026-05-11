/* ==========================================================================
[A 模組資訊]
檔案名稱：AHPTTSmenuanimation.js
用途：AHPTTSmenu 流程導覽動畫控制
責任：
1. 清除舊動畫 class
2. 套用已完成 / 目前步驟狀態
3. 讓目前步驟圓圈外框順時鐘旋轉
4. 讓前一步至目前步驟的線條由左至右填滿
5. 返回上一流程時，先保持目前狀態，再讓線條往回退
========================================================================== */

"use strict";

(function () {
  function toStep(value) {
    const n = Number(value);
    if (!Number.isInteger(n)) return 1;
    return Math.min(Math.max(n, 1), 4);
  }

  function reset(menuRoot) {
    const root = menuRoot || document;

    root.querySelectorAll(".AHPTTSmenuItem").forEach((item) => {
      item.classList.remove(
        "is-current",
        "is-complete",
        "is-leaving-current",
        "is-return-target",
        "is-back-target"
      );
      item.removeAttribute("aria-current");
    });

    root.querySelectorAll(".AHPTTSmenuLine").forEach((line) => {
      line.classList.remove(
        "is-complete",
        "is-animate",
        "is-reverse",
        "is-reverse-ready",
        "is-reverse-running"
      );
    });
  }

  function apply(menuRoot, currentStep) {
    const root = menuRoot || document;
    const step = toStep(currentStep);

    reset(root);

    root.querySelectorAll(".AHPTTSmenuItem").forEach((item) => {
      const itemStep = Number(item.dataset.ahpttsMenuStep || 0);

      if (itemStep < step) {
        item.classList.add("is-complete");
      }

      if (itemStep === step) {
        item.classList.add("is-current");
        item.setAttribute("aria-current", "step");
      }
    });

    root.querySelectorAll(".AHPTTSmenuLine").forEach((line) => {
      const lineStep = Number(line.dataset.ahpttsMenuLine || 0);

      if (lineStep < step) {
        line.classList.add("is-complete");
      }

      if (lineStep === step - 1) {
        line.classList.add("is-animate");
      }
    });
  }

  async function reverseTo(menuRoot, currentStep, targetStep) {
    const root = menuRoot || document;
    const current = toStep(currentStep);
    const target = toStep(targetStep);

    if (target >= current) {
      return;
    }

    /*
      先強制套回「目前頁面原始狀態」
      例如第 3 步頁面 menuStep = 2：
      - 第 1 圈 complete
      - 第 1 條線 full
      - 第 2 圈 current spinning
    */
    apply(root, current);

    await wait(120);

    const currentItem = root.querySelector(
      `.AHPTTSmenuItem[data-ahptts-menu-step="${current}"]`
    );

    const targetItem = root.querySelector(
      `.AHPTTSmenuItem[data-ahptts-menu-step="${target}"]`
    );

    /*
      current=2 target=1 時，要退的是 line 1
      current=3 target=2 時，要退的是 line 2
      current=4 target=3 時，要退的是 line 3
    */
    const reverseLine = root.querySelector(
      `.AHPTTSmenuLine[data-ahptts-menu-line="${target}"]`
    );

    if (currentItem) {
      currentItem.classList.remove("is-current");
      currentItem.classList.add("is-leaving-current");
      currentItem.removeAttribute("aria-current");
    }

    if (targetItem) {
      targetItem.classList.remove("is-complete");
      targetItem.classList.add("is-return-target");
      targetItem.setAttribute("aria-current", "step");
    }

    if (!reverseLine) {
      apply(root, target);
      return;
    }

    reverseLine.classList.remove("is-animate", "is-reverse", "is-reverse-running");
    reverseLine.classList.add("is-complete", "is-reverse-ready");

    /*
      觸發 reflow，確保瀏覽器先看到 width:100%，
      再開始從 100% 收到 0%
    */
    void reverseLine.offsetWidth;

    reverseLine.classList.add("is-reverse-running");

    await wait(780);

    apply(root, target);
  }

  function wait(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  window.AHPTTSmenuanimation = {
    apply,
    reset,
    reverseTo
  };
})();