
(() => {
  const STORAGE_KEY = "rawMaterialAuthV1";

  const $ = (id) => document.getElementById(id);

  const lockScreen = $("lockScreen");
  const pinInput = $("pinInput");
  const pinConfirm = $("pinConfirmInput");
  const rescueInput = $("rescueInput");
  const rescueConfirm = $("rescueConfirmInput");
  const title = $("lockTitle");
  const message = $("lockMessage");
  const error = $("lockError");
  const submit = $("lockSubmit");
  const forgot = $("forgotPinButton");
  const back = $("backToLoginButton");

  let phase = "loading";
  let unlocked = false;
  let verifiedRescue = false;

  function getRecord() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  }

  function randomSalt() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  }

  async function hash(value, salt) {
    const data = new TextEncoder().encode(salt + value);
    const result = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(result),
      b => b.toString(16).padStart(2, "0")).join("");
  }

  async function makeSecret(value) {
    const salt = randomSalt();
    return { salt, hash: await hash(value, salt) };
  }

  function showPhase(next) {
    phase = next;
    error.textContent = "";

    pinInput.hidden = true;
    pinConfirm.hidden = true;
    rescueInput.hidden = true;
    rescueConfirm.hidden = true;
    forgot.hidden = true;
    back.hidden = true;

    pinInput.value = "";
    pinConfirm.value = "";
    rescueInput.value = "";
    rescueConfirm.value = "";

    if (next === "setupPin" || next === "resetPin") {
      title.textContent = next === "setupPin" ? "首次設定密碼" : "重新設定登入密碼";
      message.textContent = "請設定 4 位數登入密碼";
      pinInput.hidden = false;
      pinConfirm.hidden = false;
      pinInput.placeholder = "設定 4 位數密碼";
      pinConfirm.placeholder = "再次輸入 4 位數密碼";
      back.hidden = next === "resetPin";
    } else if (next === "setupRescue") {
      title.textContent = "設定救援密碼";
      message.textContent = "請設定 6 位數救援密碼，忘記登入密碼時使用";
      rescueInput.hidden = false;
      rescueConfirm.hidden = false;
      rescueInput.placeholder = "設定 6 位數救援密碼";
      rescueConfirm.placeholder = "再次輸入救援密碼";
    } else if (next === "login") {
      title.textContent = "原料庫存叫貨";
      message.textContent = "請輸入 4 位數登入密碼";
      pinInput.hidden = false;
      pinInput.placeholder = "請輸入 4 位數密碼";
      forgot.hidden = false;
    } else if (next === "rescueLogin") {
      title.textContent = "救援密碼驗證";
      message.textContent = "請輸入原本設定的 6 位數救援密碼";
      rescueInput.hidden = false;
      rescueInput.placeholder = "請輸入救援密碼";
      back.hidden = false;
    }

    submit.textContent = "確認";
    lockScreen.hidden = false;
    unlocked = false;
  }

  function unlock() {
    unlocked = true;
    lockScreen.hidden = true;
    pinInput.value = "";
    rescueInput.value = "";
  }

  async function handleSubmit() {
    error.textContent = "";

    try {
      const record = getRecord();

      if (phase === "setupPin" || phase === "resetPin") {
        const pin = pinInput.value.trim();
        const confirmPin = pinConfirm.value.trim();

        if (!/^\d{4}$/.test(pin)) {
          error.textContent = "請輸入 4 位數字密碼";
          return;
        }
        if (pin !== confirmPin) {
          error.textContent = "兩次輸入的密碼不一致";
          return;
        }

        if (phase === "setupPin") {
          window.pendingPin = await makeSecret(pin);
          showPhase("setupRescue");
        } else {
          const updated = {
            ...record,
            pin: await makeSecret(pin)
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          unlock();
        }
      } else if (phase === "setupRescue") {
        const rescue = rescueInput.value.trim();
        const confirmRescue = rescueConfirm.value.trim();

        if (!/^\d{6}$/.test(rescue)) {
          error.textContent = "請輸入 6 位數字救援密碼";
          return;
        }
        if (rescue !== confirmRescue) {
          error.textContent = "兩次救援密碼不一致";
          return;
        }

        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          pin: window.pendingPin,
          rescue: await makeSecret(rescue)
        }));
        window.pendingPin = null;
        unlock();
      } else if (phase === "login") {
        if (!/^\d{4}$/.test(pinInput.value)) {
          error.textContent = "請輸入 4 位數密碼";
          return;
        }

        const entered = await hash(pinInput.value.trim(), record.pin.salt);
        if (entered !== record.pin.hash) {
          error.textContent = "密碼錯誤，請再試一次";
          pinInput.value = "";
          return;
        }
        unlock();
      } else if (phase === "rescueLogin") {
        if (!/^\d{6}$/.test(rescueInput.value)) {
          error.textContent = "請輸入 6 位數救援密碼";
          return;
        }

        const entered = await hash(rescueInput.value.trim(), record.rescue.salt);
        if (entered !== record.rescue.hash) {
          error.textContent = "救援密碼錯誤";
          rescueInput.value = "";
          return;
        }

        verifiedRescue = true;
        showPhase("resetPin");
      }
    } catch (e) {
      error.textContent = "密碼功能發生問題，請確認使用 Safari 或 HTTPS 網址";
    }
  }

  submit.addEventListener("click", handleSubmit);

  forgot.addEventListener("click", () => {
    verifiedRescue = false;
    showPhase("rescueLogin");
  });

  back.addEventListener("click", () => {
    if (phase === "resetPin" && verifiedRescue) {
      verifiedRescue = false;
    }
    showPhase("login");
  });

  [pinInput, pinConfirm, rescueInput, rescueConfirm].forEach(input => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "");
    });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") handleSubmit();
    });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && unlocked) {
      showPhase("login");
    }
  });

  if (!crypto.subtle) {
    title.textContent = "無法啟用密碼功能";
    message.textContent = "請使用 HTTPS 網址開啟 APP";
    submit.disabled = true;
  } else {
    const record = getRecord();
    showPhase(record && record.pin && record.rescue ? "login" : "setupPin");
  }
})();
