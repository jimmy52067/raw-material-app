
// 原料庫存叫貨 APP
// 設定資料儲存在本機；每日輸入與計算結果只保留在目前開啟的頁面。

const materials = [
  {
    id: "cementA",
    name: "水泥1A",
    capacity: 340,
    diameter: 5.8,
    segments: [
      { h: 1.55, w: 55.29 },
      { h: 1.52, w: 54.22 },
      { h: 1.59, w: 56.71 },
      { h: 1.53, w: 54.57 },
      { h: 1.80, w: 64.20 }
    ],
    hopper: { h: 4.8, w: 57.07 }
  },
  {
    id: "cementB",
    name: "水泥1B",
    capacity: 220,
    diameter: 4.8,
    segments: [
      { h: 1.56, w: 38.11 },
      { h: 1.54, w: 37.62 },
      { h: 1.55, w: 37.87 },
      { h: 1.54, w: 37.62 },
      { h: 1.79, w: 43.73 }
    ],
    hopper: { h: 4.07, w: 33.14 }
  },
  {
    id: "slag",
    name: "爐石",
    capacity: 310,
    diameter: 5.8,
    segments: [
      { h: 1.56, w: 51.23 },
      { h: 1.55, w: 50.90 },
      { h: 1.56, w: 51.23 },
      { h: 1.55, w: 50.90 },
      { h: 1.86, w: 61.08 }
    ],
    hopper: { h: 4.8, w: 52.54 }
  },
  {
    id: "flyash",
    name: "飛灰",
    capacity: 150,
    diameter: 4.8,
    segments: [
      { h: 1.56, w: 26.01 },
      { h: 1.56, w: 26.01 },
      { h: 1.55, w: 25.84 },
      { h: 1.54, w: 25.68 },
      { h: 1.79, w: 29.85 }
    ],
    hopper: { h: 4.07, w: 22.62 }
  }
];

const STORAGE_KEY = "rawMaterialSettingsV1";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function defaultSettings() {
  return {
    cementA: { target: 60, capacity: 340, silo: clone(materials[0]) },
    cementB: { target: 60, capacity: 220, silo: clone(materials[1]) },
    slag: { target: 60, capacity: 310, silo: clone(materials[2]) },
    flyash: { target: 60, capacity: 150, silo: clone(materials[3]) }
  };
}

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return defaultSettings();

    const defaults = defaultSettings();

    for (const m of materials) {
      const s = saved[m.id];
      if (!s || !s.silo) continue;

      defaults[m.id].target = validNumber(s.target, 60, 0, 100);
      defaults[m.id].capacity = validNumber(
        s.capacity, m.capacity, 0.001, 1000000
      );

      if (
        Array.isArray(s.silo.segments) &&
        s.silo.segments.length === 5 &&
        s.silo.segments.every(x =>
          Number.isFinite(Number(x.h)) &&
          Number.isFinite(Number(x.w)) &&
          Number(x.h) > 0 &&
          Number(x.w) > 0
        ) &&
        Number(s.silo.hopper?.h) > 0 &&
        Number(s.silo.hopper?.w) > 0
      ) {
        defaults[m.id].silo = s.silo;
      }
    }

    return defaults;
  } catch {
    return defaultSettings();
  }
}

function validNumber(value, fallback, min, max) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max
    ? n
    : fallback;
}

let settings = loadSettings();
let dailyInputs = {};
let results = {};
let openSetting = null;

materials.forEach(m => {
  dailyInputs[m.id] = { rope: "", usage: "" };
});

function saveSettings() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

function numberText(value) {
  return Math.round(value).toLocaleString("zh-TW");
}

function decimalText(value) {
  return Number(value).toFixed(2);
}

function getSilo(id) {
  return settings[id].silo;
}

function getTotalHeight(silo) {
  return silo.segments.reduce((sum, s) => sum + Number(s.h), 0)
    + Number(silo.hopper.h);
}

function getTotalWeight(silo) {
  return silo.segments.reduce((sum, s) => sum + Number(s.w), 0)
    + Number(silo.hopper.w);
}

// 計算底部截頭圓錐的部分重量。
// 料位由底部往上增加，採幾何體積比例估算。
function hopperWeight(silo, fillHeight) {
  const h = Number(silo.hopper.h);
  const rTop = Number(silo.diameter) / 2;
  const rBottom = 0.15;
  const y = Math.max(0, Math.min(fillHeight, h));

  if (y <= 0) return 0;

  const radiusAtY = rBottom + (rTop - rBottom) * (y / h);

  const partialVolume =
    Math.PI * y / 3 *
    (rBottom ** 2 + rBottom * radiusAtY + radiusAtY ** 2);

  const fullVolume =
    Math.PI * h / 3 *
    (rBottom ** 2 + rBottom * rTop + rTop ** 2);

  return Number(silo.hopper.w) * partialVolume / fullVolume;
}

// rope 是從儲槽頂端往下量到料面。
function calculateInventory(silo, rope) {
  const totalHeight = getTotalHeight(silo);

  if (!Number.isFinite(rope) || rope < 0 || rope > totalHeight) {
    throw new Error(`繩長必須介於 0 至 ${decimalText(totalHeight)}m`);
  }

  let filledHeight = totalHeight - rope;
  const hopperH = Number(silo.hopper.h);

  if (filledHeight <= 0) return 0;

  if (filledHeight <= hopperH) {
    return hopperWeight(silo, filledHeight);
  }

  let weight = Number(silo.hopper.w);
  let bodyHeight = filledHeight - hopperH;

  // 儲槽本體由底部往上計算。
  const bottomUpSegments = [...silo.segments].reverse();

  for (const segment of bottomUpSegments) {
    const h = Number(segment.h);
    const w = Number(segment.w);
    const occupied = Math.min(bodyHeight, h);

    if (occupied > 0) {
      weight += w * occupied / h;
    }

    bodyHeight -= occupied;
    if (bodyHeight <= 0) break;
  }

  return weight;
}

function getCurrentStatus(inventory, capacity) {
  const ratio = inventory / capacity;

  if (ratio >= 1) {
    return {
      text: inventory > capacity
        ? `爆筒警示，超出${numberText(inventory - capacity)}噸`
        : "爆筒警示",
      color: "red"
    };
  }

  if (ratio >= 0.9) return { text: "高度警戒", color: "orange" };
  if (ratio >= 0.8) return { text: "注意", color: "yellow" };
  return { text: "正常", color: "green" };
}

function getTomorrowStatus(inventory) {
  if (inventory < 0) return { text: "預估缺料", color: "red" };
  if (inventory === 0) return { text: "庫存即將用完", color: "yellow" };
  return { text: "正常", color: "green" };
}

function validateInput(m) {
  const input = dailyInputs[m.id];
  const ropeText = String(input.rope).trim();
  const usageText = String(input.usage).trim();
  const totalHeight = getTotalHeight(getSilo(m.id));

  if (ropeText === "" || usageText === "") {
    return "請輸入繩長及明日預估耗用量";
  }

  const rope = Number(ropeText);
  const usage = Number(usageText);

  if (!Number.isFinite(rope) || rope < 0 || rope > totalHeight) {
    return `繩長必須介於 0 至 ${decimalText(totalHeight)}m`;
  }

  if (!Number.isInteger(usage) || usage < 0) {
    return "耗用量必須輸入 0 或正整數";
  }

  return "";
}

function calculateOne(m) {
  const input = dailyInputs[m.id];
  const error = validateInput(m);

  if (error) {
    delete results[m.id];
    return false;
  }

  const silo = getSilo(m.id);
  const capacity = Number(settings[m.id].capacity);
  const target = capacity * Number(settings[m.id].target) / 100;

  const current = calculateInventory(silo, Number(input.rope));
  const tomorrow = current - Number(input.usage);
  const order = Math.ceil(Math.max(0, target - tomorrow));
  const orderWithoutTarget = Math.ceil(Math.max(0, -tomorrow));

  results[m.id] = {
    current,
    tomorrow,
    capacity,
    target,
    order,
    orderWithoutTarget,
    currentStatus: getCurrentStatus(current, capacity),
    tomorrowStatus: getTomorrowStatus(tomorrow)
  };

  return true;
}

function renderMaterials() {
  const container = document.getElementById("materials");

  container.innerHTML = materials.map((m, index) => `
    <article class="material-card">
      <h3 class="material-title">
        ${m.name}
        <span class="capacity">（${numberText(settings[m.id].capacity)}T）</span>
      </h3>

      <div class="field">
        <label for="rope-${m.id}">料位繩長（由頂端往下量）</label>
        <div class="input-wrap">
          <input
            id="rope-${m.id}"
            type="number"
            inputmode="decimal"
            step="0.1"
            min="0"
            placeholder="請輸入繩長"
            value="${dailyInputs[m.id].rope}"
          >
          <span class="unit">m</span>
        </div>
        <div class="error-message" id="rope-error-${m.id}"></div>
      </div>

      <div class="field">
        <label for="usage-${m.id}">明日預估耗用量</label>
        <div class="input-wrap">
          <input
            id="usage-${m.id}"
            type="number"
            inputmode="numeric"
            step="1"
            min="0"
            placeholder="請輸入耗用量"
            value="${dailyInputs[m.id].usage}"
          >
          <span class="unit">T</span>
        </div>
        <div class="error-message" id="usage-error-${m.id}"></div>
      </div>
    </article>
  `).join("");

  materials.forEach((m, index) => {
    const rope = document.getElementById(`rope-${m.id}`);
    const usage = document.getElementById(`usage-${m.id}`);

    rope.addEventListener("input", () => {
      dailyInputs[m.id].rope = rope.value;
      updateAfterInput(m);
    });

    usage.addEventListener("input", () => {
      dailyInputs[m.id].usage = usage.value;
      updateAfterInput(m);
    });

    rope.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        usage.focus();
      }
    });

    usage.addEventListener("keydown", event => {
      if (event.key === "Enter" && materials[index + 1]) {
        document.getElementById(`rope-${materials[index + 1].id}`).focus();
      }
    });
  });
}

function updateAfterInput(m) {
  const error = validateInput(m);
  const ropeError = document.getElementById(`rope-error-${m.id}`);
  const usageError = document.getElementById(`usage-error-${m.id}`);

  ropeError.textContent = "";
  usageError.textContent = "";

  if (error) {
    if (dailyInputs[m.id].rope === "" || dailyInputs[m.id].usage === "") {
      delete results[m.id];
    } else if (Number(dailyInputs[m.id].rope) < 0 ||
               Number(dailyInputs[m.id].rope) > getTotalHeight(getSilo(m.id)) ||
               !Number.isFinite(Number(dailyInputs[m.id].rope))) {
      ropeError.textContent = error;
      delete results[m.id];
    } else {
      usageError.textContent = error;
      delete results[m.id];
    }

    renderResults();
    return;
  }

  if (results[m.id]) {
    calculateOne(m);
  }

  renderResults();
}

function renderResults() {
  const container = document.getElementById("results");

  const cards = materials.map(m => {
    const r = results[m.id];

    if (!r) {
      return `
        <article class="result-card">
          <h3 class="material-title">${m.name}</h3>
          <p class="empty-message">尚未計算</p>
        </article>
      `;
    }

    return `
      <article class="result-card">
        <h3 class="material-title">${m.name}</h3>

        <div class="result-order">
  <div class="order-comparison">
    <div class="order-option">
      <div class="result-order-label">
        ${r.order > 0 ? "需要叫貨" : "不用叫貨"}
      </div>
      <div class="result-order-value">
        ${numberText(r.order)}T
      </div>
      <div class="order-option-note">含目標庫存</div>
    </div>

    <div class="order-option">
      <div class="result-order-label">不加目標庫存</div>
      <div class="result-order-value">
        ${numberText(r.orderWithoutTarget)}T
      </div>
      <div class="order-option-note">只補足短缺</div>
    </div>
  </div>

  <label for="order-${m.id}">手動修改叫貨量（T）</label>
  <input
    id="order-${m.id}"
    type="number"
    inputmode="numeric"
    min="0"
    step="1"
    value="${r.order}"
  >
</div>

        <div class="result-line">
          <span>目前庫存</span>
          <span class="result-value">${numberText(r.current)}T / ${numberText(r.capacity)}T</span>
        </div>

        <div class="result-line">
          <span>目前庫存狀態</span>
          <span class="status status-${r.currentStatus.color}">${r.currentStatus.text}</span>
        </div>

        <div class="result-line">
          <span>目前剩餘空間</span>
          <span class="result-value">${numberText(r.capacity - r.current)}T</span>
        </div>

        

        <div class="result-line">
          <span>明日預估耗用</span>
          <span class="result-value">${numberText(dailyInputs[m.id].usage)}T</span>
        </div>

        <div class="result-line">
          <span>明日預估庫存</span>
          <span class="result-value">${numberText(r.tomorrow)}T</span>
        </div>

        <div class="result-line">
          <span>明日庫存狀態</span>
          <span class="status status-${r.tomorrowStatus.color}">${r.tomorrowStatus.text}</span>
        </div>

       
      </article>
    `;
  }).join("");

  container.innerHTML = `<h2>計算結果</h2>${cards}`;

  materials.forEach(m => {
    const input = document.getElementById(`order-${m.id}`);
    if (!input) return;

    input.addEventListener("change", () => {
      const value = input.value.trim();
      if (value === "" || !Number.isInteger(Number(value)) || Number(value) < 0) {
        input.value = results[m.id].order;
        return;
      }

      results[m.id].order = Number(value);
      renderResults();
    });
  });
}

function calculateAll() {
  materials.forEach(m => calculateOne(m));
  renderResults();

  document.getElementById("results").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function clearAll() {
  const confirmed = confirm("確定要清空全部每日輸入、計算結果及手動叫貨量嗎？\n設定資料不會被清除。");
  if (!confirmed) return;

  materials.forEach(m => {
    dailyInputs[m.id] = { rope: "", usage: "" };
  });

  results = {};
  renderMaterials();
  renderResults();
}

// 設定畫面
function renderSettings() {
  const container = document.getElementById("settingsContent");

  container.innerHTML = `
    <h3 class="settings-section-title">目標庫存設定</h3>
    ${materials.map(m => {
      const s = settings[m.id];
      const targetAmount = s.capacity * s.target / 100;

      return `
        <article class="settings-card">
          <div class="settings-summary" data-open="${m.id}">
            <span>${m.name}</span>
            <span>${s.target}% ／ ${numberText(targetAmount)}T　${openSetting === m.id ? "▲" : "▼"}</span>
          </div>

          ${openSetting === m.id ? `
            <div class="settings-detail">
              <div class="setting-row">
                <label>目標庫存百分比（0～100%）</label>
                <input class="setting-input" type="number" min="0" max="100" step="0.1"
                  id="target-${m.id}" value="${s.target}">
              </div>

              <div class="setting-row">
                <label>警示容量（T）</label>
                <input class="setting-input" type="number" min="0.001" step="0.1"
                  id="capacity-${m.id}" value="${s.capacity}">
              </div>

              <div class="save-message" id="save-${m.id}">設定已自動保存</div>
            </div>
          ` : ""}
        </article>
      `;
    }).join("")}

    <h3 class="settings-section-title">儲槽資料設定</h3>

    ${materials.map(m => {
      const silo = getSilo(m.id);
      const totalH = getTotalHeight(silo);
      const totalW = getTotalWeight(silo);

      return `
        <article class="settings-card">
          <div class="settings-summary" data-open="${m.id}">
            <span>${m.name} 儲槽資料</span>
            <span>${decimalText(totalH)}m ／ ${decimalText(totalW)}T　${openSetting === m.id ? "▲" : "▼"}</span>
          </div>

          ${openSetting === m.id ? `
            <div class="settings-detail">
              ${silo.segments.map((seg, i) => `
                <div class="setting-row">
                  <label>第${i + 1}段</label>
                  <div class="input-wrap">
                    <input class="setting-input" type="number" min="0.001" step="0.01"
                      data-segment="${i}" data-field="h" data-material="${m.id}"
                      value="${seg.h}">
                    <span class="unit">m</span>
                    <input class="setting-input" type="number" min="0.001" step="0.01"
                      data-segment="${i}" data-field="w" data-material="${m.id}"
                      value="${seg.w}">
                    <span class="unit">T</span>
                  </div>
                </div>
              `).join("")}

              <div class="setting-row">
                <label>底部錐斗</label>
                <div class="input-wrap">
                  <input class="setting-input" type="number" min="0.001" step="0.01"
                    data-field="hopperH" data-material="${m.id}"
                    value="${silo.hopper.h}">
                  <span class="unit">m</span>
                  <input class="setting-input" type="number" min="0.001" step="0.01"
                    data-field="hopperW" data-material="${m.id}"
                    value="${silo.hopper.w}">
                  <span class="unit">T</span>
                </div>
              </div>

              <div class="result-line">
                <span>總高度</span>
                <strong>${decimalText(totalH)}m</strong>
              </div>
              <div class="result-line">
                <span>總重量</span>
                <strong>${decimalText(totalW)}T</strong>
              </div>
              <div class="save-message">設定已自動保存</div>
            </div>
          ` : ""}
        </article>
      `;
    }).join("")}

    <button class="reset-button" id="resetSettingsButton">恢復原始設定</button>
    <p class="save-message">設定已自動保存於此裝置</p>
  `;

  container.querySelectorAll("[data-open]").forEach(el => {
    el.addEventListener("click", () => {
      openSetting = openSetting === el.dataset.open ? null : el.dataset.open;
      renderSettings();
    });
  });

  materials.forEach(m => {
    const targetInput = document.getElementById(`target-${m.id}`);
    const capacityInput = document.getElementById(`capacity-${m.id}`);

    if (targetInput) {
      targetInput.addEventListener("change", () => {
        const n = Number(targetInput.value);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          targetInput.value = settings[m.id].target;
          return;
        }
        settings[m.id].target = n;
        saveSettings();
        renderSettings();
      });
    }

    if (capacityInput) {
      capacityInput.addEventListener("change", () => {
        const n = Number(capacityInput.value);
        if (!Number.isFinite(n) || n <= 0) {
          capacityInput.value = settings[m.id].capacity;
          return;
        }
        settings[m.id].capacity = n;
        saveSettings();
        renderSettings();
      });
    }
  });

  container.querySelectorAll("[data-material][data-field]").forEach(input => {
    input.addEventListener("change", () => {
      const id = input.dataset.material;
      const field = input.dataset.field;
      const n = Number(input.value);

      if (!Number.isFinite(n) || n <= 0) {
        renderSettings();
        return;
      }

      const silo = settings[id].silo;

      if (field === "hopperH") silo.hopper.h = n;
      else if (field === "hopperW") silo.hopper.w = n;
      else {
        const index = Number(input.dataset.segment);
        silo.segments[index][field] = n;
      }

      saveSettings();
      renderSettings();
    });
  });

  document.getElementById("resetSettingsButton").addEventListener("click", resetSettings);
}

function resetSettings() {
  const detail = materials.map(m => {
    const silo = m.silo;
    return `${m.name}：五段高度及重量、底部錐斗高度及重量、總高度、總重量、警示容量`;
  }).join("\n");

  const confirmed = confirm(
    "確定恢復全部原始儲槽資料及警示容量嗎？\n\n" +
    detail +
    "\n\n目前各原料的目標庫存百分比會保留不變。"
  );

  if (!confirmed) return;

  const oldTargets = {};
  materials.forEach(m => {
    oldTargets[m.id] = settings[m.id].target;
  });

  settings = defaultSettings();

  materials.forEach(m => {
    settings[m.id].target = oldTargets[m.id];
  });

  saveSettings();
  renderSettings();
  alert("原始設定已恢復");
}

// 頁面切換
function showSettings() {
  document.getElementById("homePage").hidden = true;
  document.getElementById("settingsPage").hidden = false;
  document.querySelector(".topbar").hidden = true;
  renderSettings();
  window.scrollTo(0, 0);
}

function showHome() {
  document.getElementById("settingsPage").hidden = true;
  document.getElementById("homePage").hidden = false;
  document.querySelector(".topbar").hidden = false;
  renderMaterials();
  renderResults();
  window.scrollTo(0, 0);
}

document.getElementById("calculateButton").addEventListener("click", calculateAll);
document.getElementById("clearButton").addEventListener("click", clearAll);
document.getElementById("settingsButton").addEventListener("click", showSettings);
document.getElementById("backButton").addEventListener("click", showHome);

// 六種砂石基本資料
const gravelMaterials = [
  {
    id: "localCoarseSand",
    name: "本地粗砂",
    bodyVolume: 223.02,
    bodyGrids: 6.6,
    perGrid: 33.79,
    bottomVolume: 72,
    density: 1.65
  },
  {
    id: "fineSand",
    name: "細砂",
    bodyVolume: 149.20,
    bodyGrids: 12.8,
    perGrid: 11.66,
    bottomVolume: 10.5,
    density: 1.50
  },
  {
    id: "ruiguangCoarseSand",
    name: "瑞光粗砂",
    bodyVolume: 223.02,
    bodyGrids: 8.5,
    perGrid: 26.24,
    bottomVolume: 72,
    density: 1.65
  },
  {
    id: "localOneCmStone",
    name: "本地一公分石",
    bodyVolume: 226.80,
    bodyGrids: 6.6,
    perGrid: 34.36,
    bottomVolume: 54,
    density: 1.50
  },
  {
    id: "ruiguangOneCmStone",
    name: "瑞光一公分石",
    bodyVolume: 223.08,
    bodyGrids: 7.2,
    perGrid: 31.50,
    bottomVolume: 54,
    density: 1.50
  },
  {
    id: "localTwoCmStone",
    name: "本地二公分石",
    bodyVolume: 223.08,
    bodyGrids: 5.2,
    perGrid: 42.90,
    bottomVolume: 36.23,
    density: 1.50
  }
];
// 砂石庫存頁面內容
function renderGravel() {
  const container = document.getElementById("gravelContent");

  container.innerHTML = gravelMaterials.map(m => `
    <article class="material-card">
      <h3 class="material-title">${m.name}</h3>

      <div class="field">
        <label for="gravel-grid-${m.id}">儲槽測量格數</label>
        <div class="input-wrap">
          <input
            id="gravel-grid-${m.id}"
            type="number"
            inputmode="decimal"
            step="0.1"
            min="0"
            placeholder="請輸入格數"
          >
        </div>
      </div>

      <h4>堆置場（最多三堆）</h4>

      ${[1, 2, 3].map(i => `
        <div class="gravel-pile">
          <h4>第 ${i} 堆</h4>

          <div class="field">
            <label for="gravel-length-${m.id}-${i}">長（m）</label>
            <input
              id="gravel-length-${m.id}-${i}"
              type="number"
              step="0.01"
              min="0"
              placeholder="請輸入長度"
            >
          </div>

          <div class="field">
            <label for="gravel-width-${m.id}-${i}">寬（m）</label>
            <input
              id="gravel-width-${m.id}-${i}"
              type="number"
              step="0.01"
              min="0"
              placeholder="請輸入寬度"
            >
          </div>

          <div class="field">
            <label for="gravel-height-${m.id}-${i}">高（m）</label>
            <input
              id="gravel-height-${m.id}-${i}"
              type="number"
              step="0.01"
              min="0"
              placeholder="請輸入高度"
            >
          </div>
        </div>
      `).join("")}
    </article>
  `).join("");

  container.innerHTML += `
    <div class="action-buttons">
      <button class="primary-button" id="calculateGravelButton">
        計算砂石庫存
      </button>
    </div>

    <section id="gravelResults"></section>
  `;
    document.getElementById("calculateGravelButton").addEventListener("click", calculateGravel);
}
// 砂石庫存頁面切換
// 計算六種砂石庫存
function calculateGravel() {
  const container = document.getElementById("gravelResults");

  container.innerHTML = gravelMaterials.map(m => {
    const gridInput = document.getElementById(`gravel-grid-${m.id}`);
    const grid = Number(gridInput.value);

    if (gridInput.value === "" || grid < 0 || grid > m.bodyGrids) {
      return `
        <article class="material-card">
          <h3>${m.name}</h3>
          <p>請輸入正確的儲槽測量格數（0～${m.bodyGrids}）</p>
        </article>
      `;
    }

    const siloVolume =
      m.bottomVolume + (m.bodyGrids - grid) * m.perGrid;

    let pileVolume = 0;

    for (let i = 1; i <= 3; i++) {
      const length = Number(document.getElementById(`gravel-length-${m.id}-${i}`).value);
      const width = Number(document.getElementById(`gravel-width-${m.id}-${i}`).value);
      const height = Number(document.getElementById(`gravel-height-${m.id}-${i}`).value);

      pileVolume += length * width * height;
    }

    const totalVolume = siloVolume + pileVolume;
    const totalTons = totalVolume * m.density;

    return `
      <article class="material-card">
        <h3>${m.name}</h3>
        <p>儲槽體積：${siloVolume.toFixed(2)} m³</p>
        <p>堆置場體積：${pileVolume.toFixed(2)} m³</p>
        <p>總體積：${totalVolume.toFixed(2)} m³</p>
        <p>比重：${m.density}</p>
        <p><strong>總庫存：${totalTons.toFixed(2)} 噸</strong></p>
      </article>
    `;
  }).join("");
}
function showGravel() {
  document.getElementById("homePage").hidden = true;
  document.getElementById("settingsPage").hidden = true;
  document.getElementById("gravelPage").hidden = false;
  document.querySelector(".topbar").hidden = true;

  renderGravel();
  window.scrollTo(0, 0);
}

function showHomeFromGravel() {
  document.getElementById("gravelPage").hidden = true;
  showHome();
}

document.getElementById("gravelPageButton").addEventListener("click", showGravel);
document.getElementById("gravelBackButton").addEventListener("click", showHomeFromGravel);

// 啟動
renderMaterials();
renderResults();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.error("Service Worker 註冊失敗：", error);
    });
  });
}
