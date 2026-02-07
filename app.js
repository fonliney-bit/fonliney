const DEFAULT_SETTINGS = {
  futuresApi:
    "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_FUTU_DAILY&columns=FUTU_CODE%2CFUTU_NAME%2CCLOSE_PRICE%2CCHANGE%2CCHANGE_RATE&filter=(FUTU_CODE%20like%20'I2%25')&pageNumber=1&pageSize=20",
  spotApi: "",
  spotOverride: "",
  contractList: "I2409,I2501,I2505",
  sourceName: "Eastmoney (可替换)",
};

const STATE = {
  settings: loadSettings(),
  timer: null,
};

const elements = {
  spotPrice: document.getElementById("spotPrice"),
  lastUpdated: document.getElementById("lastUpdated"),
  dataSource: document.getElementById("dataSource"),
  contractsBody: document.getElementById("contractsBody"),
  settingsToggle: document.getElementById("settingsToggle"),
  settingsPanel: document.getElementById("settingsPanel"),
  settingsClose: document.getElementById("settingsClose"),
  futuresApi: document.getElementById("futuresApi"),
  spotApi: document.getElementById("spotApi"),
  spotOverride: document.getElementById("spotOverride"),
  contractList: document.getElementById("contractList"),
  sourceName: document.getElementById("sourceName"),
  saveSettings: document.getElementById("saveSettings"),
  resetSettings: document.getElementById("resetSettings"),
};

function loadSettings() {
  const saved = localStorage.getItem("iron-ore-settings");
  if (!saved) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
  } catch (error) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  localStorage.setItem("iron-ore-settings", JSON.stringify(settings));
}

function openSettings() {
  elements.settingsPanel.classList.add("open");
}

function closeSettings() {
  elements.settingsPanel.classList.remove("open");
}

function applySettingsToInputs() {
  const { futuresApi, spotApi, spotOverride, contractList, sourceName } =
    STATE.settings;
  elements.futuresApi.value = futuresApi;
  elements.spotApi.value = spotApi;
  elements.spotOverride.value = spotOverride;
  elements.contractList.value = contractList;
  elements.sourceName.value = sourceName;
}

function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "--";
  }
  return Number(value).toFixed(digits);
}

function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "--";
  }
  return `${Number(value).toFixed(2)}%`;
}

function formatRatioPercent(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "--";
  }
  return `${(Number(value) * 100).toFixed(2)}%`;
}

function parseEastmoneyContracts(data) {
  if (!data?.result?.data) {
    return [];
  }
  return data.result.data.map((item) => ({
    code: item.FUTU_CODE || item.FUTU_NAME,
    price: Number(item.CLOSE_PRICE),
    change: Number(item.CHANGE),
    pct: Number(item.CHANGE_RATE),
  }));
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`API 请求失败: ${response.status}`);
  }
  return response.json();
}

function thirdFriday(year, month) {
  const firstDay = new Date(year, month - 1, 1);
  const firstFridayOffset = (5 - firstDay.getDay() + 7) % 7;
  const firstFriday = new Date(year, month - 1, 1 + firstFridayOffset);
  const thirdFridayDate = new Date(
    year,
    month - 1,
    firstFriday.getDate() + 14,
  );
  return thirdFridayDate;
}

function parseContractMonth(code) {
  const match = String(code).match(/(\d{2})(\d{2})$/);
  if (!match) {
    return null;
  }
  const year = 2000 + Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return null;
  }
  return { year, month };
}

function calculateRemainingDays(date) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = target - start;
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function computeContractMetrics(contracts, spotPrice) {
  return contracts.map((contract) => {
    const info = parseContractMonth(contract.code);
    const deliveryDate = info
      ? thirdFriday(info.year, info.month)
      : null;
    const remainingDays = deliveryDate
      ? calculateRemainingDays(deliveryDate)
      : null;
    const basis =
      spotPrice !== null && contract.price
        ? spotPrice - contract.price
        : null;
    const annualBasis =
      basis !== null && remainingDays
        ? (basis / contract.price / remainingDays) * 365
        : null;

    return {
      ...contract,
      basis,
      annualBasis,
      deliveryDate,
      remainingDays,
    };
  });
}

function updateTable(contracts) {
  if (!contracts.length) {
    elements.contractsBody.innerHTML =
      '<tr><td colspan="8" class="muted">暂无数据</td></tr>';
    return;
  }
  elements.contractsBody.innerHTML = contracts
    .map((contract) => {
      const changeClass = contract.change >= 0 ? "positive" : "negative";
      const pctClass = contract.pct >= 0 ? "positive" : "negative";
      const basisClass = contract.basis >= 0 ? "positive" : "negative";
      const annualClass = contract.annualBasis >= 0 ? "positive" : "negative";
      return `
        <tr>
          <td>${contract.code}</td>
          <td>${formatNumber(contract.price)}</td>
          <td class="${changeClass}">${formatNumber(contract.change)}</td>
          <td class="${pctClass}">${formatPercent(contract.pct)}</td>
          <td class="${basisClass}">${formatNumber(contract.basis)}</td>
          <td class="${annualClass}">${formatRatioPercent(
            contract.annualBasis,
          )}</td>
          <td>${contract.deliveryDate ? contract.deliveryDate.toISOString().slice(0, 10) : "--"}</td>
          <td>${contract.remainingDays ?? "--"}</td>
        </tr>
      `;
    })
    .join("");
}

function normalizeContracts(rawContracts, contractList) {
  if (!rawContracts?.length) {
    return [];
  }
  const list = contractList
    ? contractList.split(",").map((item) => item.trim())
    : [];
  const filtered = list.length
    ? rawContracts.filter((item) => list.includes(item.code))
    : rawContracts;
  return filtered.sort((a, b) => String(a.code).localeCompare(String(b.code)));
}

async function loadData() {
  const settings = STATE.settings;
  let spotPrice = settings.spotOverride
    ? Number(settings.spotOverride)
    : null;
  let contracts = [];
  let sourceLabel = settings.sourceName || "自定义 API";

  try {
    if (settings.futuresApi) {
      const futuresData = await fetchJson(settings.futuresApi);
      const parsedContracts = futuresData.contracts
        ? futuresData.contracts
        : parseEastmoneyContracts(futuresData);
      contracts = normalizeContracts(parsedContracts, settings.contractList);
    }

    if (!spotPrice && settings.spotApi) {
      const spotData = await fetchJson(settings.spotApi);
      spotPrice =
        Number(spotData.spotPrice ?? spotData.data?.spotPrice) || null;
    }
  } catch (error) {
    console.error(error);
  }

  const computed = computeContractMetrics(contracts, spotPrice);
  updateTable(computed);
  elements.spotPrice.textContent =
    spotPrice !== null ? formatNumber(spotPrice) : "--";
  elements.lastUpdated.textContent = new Date().toLocaleString();
  elements.dataSource.textContent = sourceLabel || "--";
}

function startPolling() {
  if (STATE.timer) {
    clearInterval(STATE.timer);
  }
  loadData();
  STATE.timer = setInterval(loadData, 5000);
}

function handleSave() {
  STATE.settings = {
    futuresApi: elements.futuresApi.value.trim(),
    spotApi: elements.spotApi.value.trim(),
    spotOverride: elements.spotOverride.value.trim(),
    contractList: elements.contractList.value.trim(),
    sourceName: elements.sourceName.value.trim(),
  };
  saveSettings(STATE.settings);
  closeSettings();
  startPolling();
}

function handleReset() {
  STATE.settings = { ...DEFAULT_SETTINGS };
  saveSettings(STATE.settings);
  applySettingsToInputs();
  startPolling();
}

function init() {
  applySettingsToInputs();
  startPolling();
  elements.settingsToggle.addEventListener("click", openSettings);
  elements.settingsClose.addEventListener("click", closeSettings);
  elements.saveSettings.addEventListener("click", handleSave);
  elements.resetSettings.addEventListener("click", handleReset);
  elements.settingsPanel.addEventListener("click", (event) => {
    if (event.target === elements.settingsPanel) {
      closeSettings();
    }
  });
}

init();
