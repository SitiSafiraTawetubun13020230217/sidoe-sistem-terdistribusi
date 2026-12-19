const STORAGE_KEY = "sidoe-finance-v1";
const SHEETS_CONFIG_KEY = "sidoe-sheets-config-v1";
const PROFILE_NAME_KEY = "sidoe-profile-name-v1";
const SHEETS_NAME = "SIDOE";
const APP_GOOGLE_CLIENT_ID = typeof window.SIDOE_CONFIG?.googleClientId === "string"
  ? window.SIDOE_CONFIG.googleClientId.trim()
  : "";
const SHEETS_HEADERS = ["record_type", "id", "title", "category", "amount", "saved", "date", "monthly", "planning_mode", "target_months", "wallet_id", "frequency", "next_due", "budget_period", "opening_balance"];
const PREVIOUS_SHEETS_HEADERS = SHEETS_HEADERS.slice(0, 10);
const LEGACY_SHEETS_HEADERS = SHEETS_HEADERS.slice(0, 8);
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const expenseCategories = ["Makanan", "Transportasi", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Pendidikan", "Lainnya"];
const incomeCategories = ["Gaji", "Freelance", "Investasi", "Hadiah", "Lainnya"];
const categoryColors = {
  Makanan: "#5b9c70", Transportasi: "#e5ad5d", Belanja: "#7d8fc2",
  Tagihan: "#df806b", Hiburan: "#a18bc3", Kesehatan: "#62aeb0",
  Pendidikan: "#d18c56", Lainnya: "#a4aaa5", Gaji: "#5b9c70",
  Freelance: "#7d8fc2", Investasi: "#e5ad5d", Hadiah: "#d18c56"
};
const categoryIcons = {
  Makanan: "◉", Transportasi: "↗", Belanja: "◇", Tagihan: "▤",
  Hiburan: "♫", Kesehatan: "✚", Pendidikan: "▣", Lainnya: "•",
  Gaji: "↙", Freelance: "✳", Investasi: "↗", Hadiah: "✧"
};

const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const dateOffset = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateKey(date);
};
const initialData = {
  transactions: [],
  goals: [],
  budgets: [],
  recurring: [],
  wallets: [{ id: "wallet-cash", name: "Tunai", type: "cash", openingBalance: 0 }]
};

function loadData() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return structuredClone(initialData);
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed.transactions) || !Array.isArray(parsed.goals)) throw new Error("Format data SIDOE tidak valid.");
    parsed.budgets = Array.isArray(parsed.budgets) ? parsed.budgets : [];
    parsed.recurring = Array.isArray(parsed.recurring) ? parsed.recurring : [];
    parsed.wallets = Array.isArray(parsed.wallets) && parsed.wallets.length
      ? parsed.wallets
      : [{ id: "wallet-cash", name: "Tunai", type: "cash", openingBalance: 0 }];
    parsed.transactions = parsed.transactions.map((transaction) => ({
      ...transaction,
      walletId: transaction.walletId || parsed.wallets[0].id
    }));
    return parsed;
  } catch (error) {
    console.error("Gagal membaca data SIDOE dari penyimpanan lokal.", error);
    showToast("Data lokal tidak dapat dibaca. Muat ulang atau periksa penyimpanan browser.");
    return structuredClone(initialData);
  }
}

let data = loadData();
let activeFilter = "all";
let toastTimer;
let sheetsConfig = loadSheetsConfig();
let googleAccessToken = null;
let googleTokenExpiresAt = 0;
let sheetsBaseline = null;
let syncQueue = Promise.resolve();
const currency = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const shortCurrency = (amount) => {
  if (amount >= 1000000) return `Rp${(amount / 1000000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  if (amount >= 1000) return `Rp${Math.round(amount / 1000).toLocaleString("id-ID")} rb`;
  return currency.format(amount);
};
const formatDate = (date) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T00:00:00`));
const currentMonth = () => localDateKey(new Date()).slice(0, 7);
const isCurrentMonth = (transaction) => transaction.date.slice(0, 7) === currentMonth();
const walletName = (id) => data.wallets.find((wallet) => wallet.id === id)?.name || "Tunai";
const expenseTotal = (transactions) => transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
const incomeTotal = (transactions) => transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function loadSheetsConfig() {
  try {
    const config = JSON.parse(localStorage.getItem(SHEETS_CONFIG_KEY) || "{}");
    return config && typeof config === "object" ? config : {};
  } catch (error) {
    console.error("Gagal membaca konfigurasi Google Sheets.", error);
    return {};
  }
}

function persist(syncToGoogle = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    if (syncToGoogle && googleAccessToken) {
      renderSheetsStatus("Menyinkronkan…");
      queueGoogleSync();
    }
  } catch (error) {
    console.error("Gagal menyimpan data SIDOE.", error);
    showToast("Data gagal disimpan. Periksa ruang penyimpanan browser.");
  }
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function getProfileName() {
  try {
    return localStorage.getItem(PROFILE_NAME_KEY)?.trim() || "";
  } catch (error) {
    console.error("Gagal membaca nama profil SIDOE.", error);
    return "";
  }
}

function renderProfile() {
  const name = getProfileName();
  const displayName = name || "SIDOE";
  document.querySelector("#profile-name").textContent = displayName;
  const initial = (name || "S").charAt(0).toLocaleUpperCase("id-ID");
  document.querySelector("#profile-avatar").textContent = initial;
  document.querySelector("#profile-avatar-mobile").textContent = initial;
  const currentHour = new Date().getHours();
  const greeting = currentHour < 11 ? "Selamat pagi" : currentHour < 15 ? "Selamat siang" : currentHour < 18 ? "Selamat sore" : "Selamat malam";
  document.querySelector("#dashboard-greeting").innerHTML = `${greeting}${name ? `, ${escapeHTML(name)}` : ""} <span class="wave" aria-hidden="true">✦</span>`;
}

function openProfileSettings() {
  document.querySelector("#profile-name-input").value = getProfileName();
  document.querySelector("#profile-dialog").showModal();
}

function renderSheetsStatus(detail) {
  const connected = Boolean(googleAccessToken && Date.now() < googleTokenExpiresAt);
  const lastSync = sheetsConfig.lastSync
    ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(sheetsConfig.lastSync))
    : "";
  document.querySelector("#sheets-status-title").textContent = connected ? "Google Sheets terhubung" : "Google Sheets";
  document.querySelector("#sheets-status-detail").textContent = detail || (connected ? (lastSync ? `Tersinkron ${lastSync}` : "Sinkronisasi aktif") : getGoogleClientId() ? "Siap dihubungkan" : "Konfigurasi belum siap");
  document.querySelector(".status-dot").style.background = connected ? "#4a9b69" : "#d3a247";
  document.querySelector("#sheets-sync-actions").classList.toggle("hidden", !connected);
  document.querySelector("#sheets-connected-note").textContent = connected
    ? `Spreadsheet: ${sheetsConfig.spreadsheetId}${lastSync ? ` · Terakhir sinkron ${lastSync}` : ""}`
    : "";
}

function markSuccessfulSync() {
  sheetsConfig.lastSync = new Date().toISOString();
  try {
    localStorage.setItem(SHEETS_CONFIG_KEY, JSON.stringify(sheetsConfig));
  } catch (error) {
    console.error("Gagal menyimpan waktu sinkronisasi Google Sheets.", error);
  }
}

function openSheetsSettings() {
  document.querySelector("#google-spreadsheet-id").value = sheetsConfig.spreadsheetId || "";
  renderSheetsStatus();
  document.querySelector("#sheets-dialog").showModal();
}

function getGoogleClientId() {
  return APP_GOOGLE_CLIENT_ID || sheetsConfig.clientId || "";
}

function normalizeSpreadsheetId(value) {
  const input = value.trim();
  const match = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : input;
}

function canonicalData(value) {
  return JSON.stringify({
    transactions: value.transactions.map((item) => ({
      id: item.id,
      title: item.title,
      type: item.type,
      category: item.category,
      amount: item.amount,
      date: item.date
    })).sort((a, b) => a.id.localeCompare(b.id)),
    goals: value.goals.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      price: item.price,
      saved: item.saved,
      monthly: item.monthly,
      mode: item.mode || "monthly",
      targetMonths: item.targetMonths || null
    })).sort((a, b) => a.id.localeCompare(b.id)),
    budgets: value.budgets.map((item) => ({ id: item.id, category: item.category, limit: item.limit, period: item.period || "monthly" })).sort((a, b) => a.id.localeCompare(b.id)),
    recurring: value.recurring.map((item) => ({
      id: item.id, title: item.title, type: item.type, category: item.category,
      amount: item.amount, walletId: item.walletId, frequency: item.frequency, nextDate: item.nextDate
    })).sort((a, b) => a.id.localeCompare(b.id)),
    wallets: value.wallets.map((item) => ({ id: item.id, name: item.name, type: item.type, openingBalance: item.openingBalance || 0 })).sort((a, b) => a.id.localeCompare(b.id))
  });
}

function parseSheetData(values) {
  if (!values.length) {
    return {
      transactions: [],
      goals: [],
      budgets: [],
      recurring: [],
      wallets: [{ id: "wallet-cash", name: "Tunai", type: "cash", openingBalance: 0 }]
    };
  }
  const header = values[0] || [];
  const legacyFormat = LEGACY_SHEETS_HEADERS.every((name, index) => header[index] === name);
  const previousFormat = PREVIOUS_SHEETS_HEADERS.every((name, index) => header[index] === name);
  const currentFormat = SHEETS_HEADERS.every((name, index) => header[index] === name);
  if (!legacyFormat && !previousFormat && !currentFormat) {
    throw new Error(`Baris pertama tab ${SHEETS_NAME} harus berisi header SIDOE. Jangan ubah nama kolom.`);
  }
  const result = { transactions: [], goals: [], budgets: [], recurring: [], wallets: [] };
  values.slice(1).forEach((row) => {
    if (!row[0] || !row[1]) return;
    if (row[0] === "transaction") {
      const amount = Number(row[4]);
      if (!["income", "expense"].includes(row[5]) || !Number.isFinite(amount) || amount <= 0 || !row[6]) {
        throw new Error(`Data transaksi "${row[2] || row[1]}" di Google Sheets tidak valid.`);
      }
      result.transactions.push({
        id: String(row[1]),
        title: String(row[2] || ""),
        category: String(row[3] || "Lainnya"),
        amount,
        type: String(row[5]),
        date: String(row[6]),
        walletId: currentFormat ? String(row[10] || "") : ""
      });
    } else if (row[0] === "goal") {
      const price = Number(row[4]);
      const saved = Number(row[5]);
      const monthly = Number(row[7]);
      const targetMonths = Number(row[9]);
      const mode = row[8] === "deadline" ? "deadline" : "monthly";
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(saved) || saved < 0
        || !Number.isFinite(monthly) || (saved < price && monthly <= 0)
        || (mode === "deadline" && (!Number.isInteger(targetMonths) || targetMonths <= 0))) {
        throw new Error(`Data target "${row[2] || row[1]}" di Google Sheets tidak valid.`);
      }
      result.goals.push({
        id: String(row[1]),
        title: String(row[2] || ""),
        category: String(row[3] || "Lainnya"),
        price,
        saved,
        monthly,
        mode: (previousFormat || currentFormat) ? mode : "monthly",
        targetMonths: (previousFormat || currentFormat) && mode === "deadline" ? targetMonths : null
      });
    } else if (row[0] === "budget") {
      const limit = Number(row[4]);
      if (!Number.isFinite(limit) || limit <= 0) throw new Error(`Anggaran "${row[2] || row[1]}" di Google Sheets tidak valid.`);
      result.budgets.push({ id: String(row[1]), category: String(row[3] || row[2]), limit, period: "monthly" });
    } else if (row[0] === "wallet") {
      const openingBalance = Number(row[14] || 0);
      if (!Number.isFinite(openingBalance) || openingBalance < 0) throw new Error(`Dompet "${row[2] || row[1]}" di Google Sheets tidak valid.`);
      result.wallets.push({ id: String(row[1]), name: String(row[2] || "Dompet"), type: String(row[3] || "other"), openingBalance });
    } else if (row[0] === "recurring") {
      const amount = Number(row[4]);
      const frequency = String(row[11] || "monthly");
      if (!["income", "expense"].includes(row[5]) || !Number.isFinite(amount) || amount <= 0 || !["weekly", "monthly", "yearly"].includes(frequency) || !row[12]) {
        throw new Error(`Transaksi rutin "${row[2] || row[1]}" di Google Sheets tidak valid.`);
      }
      result.recurring.push({
        id: String(row[1]), title: String(row[2] || ""), category: String(row[3] || "Lainnya"),
        amount, type: String(row[5]), startDate: String(row[6] || row[12]),
        walletId: String(row[10] || ""), frequency, nextDate: String(row[12]), active: true
      });
    } else {
      throw new Error(`Jenis data "${row[0]}" di Google Sheets tidak dikenali.`);
    }
  });
  if (!result.wallets.length) result.wallets.push({ id: "wallet-cash", name: "Tunai", type: "cash", openingBalance: 0 });
  result.transactions.forEach((transaction) => {
    if (!result.wallets.some((wallet) => wallet.id === transaction.walletId)) transaction.walletId = result.wallets[0].id;
  });
  result.recurring.forEach((rule) => {
    if (!result.wallets.some((wallet) => wallet.id === rule.walletId)) rule.walletId = result.wallets[0].id;
  });
  return result;
}

function toSheetRows(value) {
  return [
    SHEETS_HEADERS,
    ...value.transactions.map((transaction) => [
      "transaction", transaction.id, transaction.title, transaction.category,
      transaction.amount, transaction.type, transaction.date, "", "", "", transaction.walletId || "", "", "", "", ""
    ]),
    ...value.goals.map((goal) => [
      "goal", goal.id, goal.title, goal.category, goal.price, goal.saved, "", goal.monthly,
      goal.mode || "monthly", goal.targetMonths || "", "", "", "", "", ""
    ]),
    ...value.budgets.map((budget) => [
      "budget", budget.id, budget.category, budget.category, budget.limit, "", "", "", "", "", "", "", "", "monthly", ""
    ]),
    ...value.recurring.map((rule) => [
      "recurring", rule.id, rule.title, rule.category, rule.amount, rule.type, rule.startDate,
      "", "", "", rule.walletId || "", rule.frequency, rule.nextDate, "", ""
    ]),
    ...value.wallets.map((wallet) => [
      "wallet", wallet.id, wallet.name, wallet.type, "", "", "", "", "", "", "", "", "", "", wallet.openingBalance || 0
    ])
  ];
}

function makeError(message) {
  return new Error(message);
}

async function sheetsRequest(path, options = {}) {
  if (!googleAccessToken || Date.now() >= googleTokenExpiresAt) {
    googleAccessToken = null;
    renderSheetsStatus("Hubungkan ulang akun");
    throw makeError("Sesi Google berakhir. Hubungkan kembali Google Sheets untuk melanjutkan sinkronisasi.");
  }
  const response = await fetch(`https://sheets.googleapis.com/v4/${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${googleAccessToken}`,
      "Content-Type": "application/json",
      ...options.headers
    }
  });
  if (!response.ok) {
    let message = `Google Sheets API mengembalikan HTTP ${response.status}.`;
    try {
      const result = await response.json();
      message = result.error?.message || message;
    } catch (error) {
      console.error("Gagal membaca detail error Google Sheets.", error);
    }
    if (response.status === 401) {
      googleAccessToken = null;
      renderSheetsStatus("Hubungkan ulang akun");
    }
    throw makeError(message);
  }
  if (response.status === 204) return {};
  return response.json();
}

async function getSpreadsheetSheet() {
  const spreadsheetId = encodeURIComponent(sheetsConfig.spreadsheetId);
  let spreadsheet = await sheetsRequest(`spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title,gridProperties)`);
  let sheet = spreadsheet.sheets?.map((item) => item.properties).find((item) => item.title === SHEETS_NAME);
  if (!sheet) {
    await sheetsRequest(`spreadsheets/${spreadsheetId}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: SHEETS_NAME } } }] })
    });
    spreadsheet = await sheetsRequest(`spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title,gridProperties)`);
    sheet = spreadsheet.sheets?.map((item) => item.properties).find((item) => item.title === SHEETS_NAME);
  }
  if (!sheet) throw makeError(`Tab ${SHEETS_NAME} tidak dapat dibuat di spreadsheet.`);
  return { spreadsheetId, sheet };
}

async function readGoogleSheet() {
  const { spreadsheetId, sheet } = await getSpreadsheetSheet();
  const result = await sheetsRequest(`spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${SHEETS_NAME}!A1:O`)}`);
  const values = result.values || [];
  const remoteData = parseSheetData(values);
  return { data: remoteData, sheet, existingRowCount: Math.max(values.length, 1) };
}

async function writeGoogleSheet(value, sheet, existingRowCount) {
  const rows = toSheetRows(value);
  const endRowIndex = Math.max(existingRowCount, rows.length);
  const requests = [];
  const currentRowCount = sheet.gridProperties?.rowCount || 1000;
  if (rows.length > currentRowCount) {
    requests.push({
      appendDimension: {
        sheetId: sheet.sheetId,
        dimension: "ROWS",
        length: rows.length - currentRowCount
      }
    });
  }
  requests.push({
    updateCells: {
      range: {
        sheetId: sheet.sheetId,
        startRowIndex: 0,
        endRowIndex,
        startColumnIndex: 0,
        endColumnIndex: SHEETS_HEADERS.length
      },
      rows: Array.from({ length: endRowIndex }, (_, index) => rows[index] || Array(SHEETS_HEADERS.length).fill("")).map((row) => ({
        values: row.map((cell) => ({ userEnteredValue: { stringValue: String(cell) } }))
      })),
      fields: "userEnteredValue"
    }
  });
  await sheetsRequest(`spreadsheets/${encodeURIComponent(sheetsConfig.spreadsheetId)}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests })
  });
}

function requestGoogleAccessToken(prompt = "consent") {
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) return Promise.reject(makeError("Layanan login Google belum termuat. Periksa koneksi internet lalu coba lagi."));
  return new Promise((resolve, reject) => {
    const tokenClient = oauth.initTokenClient({
      client_id: getGoogleClientId(),
      scope: SHEETS_SCOPE,
      callback: (response) => {
        if (response.error) {
          reject(makeError(response.error_description || `Login Google gagal: ${response.error}`));
          return;
        }
        googleAccessToken = response.access_token;
        googleTokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
        resolve();
      },
      error_callback: (error) => reject(makeError(error.message || "Popup login Google gagal dibuka."))
    });
    tokenClient.requestAccessToken({ prompt });
  });
}

function hasLocalData(value = data) {
  return value.transactions.length > 0 || value.goals.length > 0;
}

async function connectGoogleSheets(createNewSpreadsheet = false) {
  const clientId = getGoogleClientId();
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    showToast("Koneksi Google Sheets belum disiapkan oleh pengelola SIDOE.");
    return;
  }
  const spreadsheetId = normalizeSpreadsheetId(document.querySelector("#google-spreadsheet-id").value);
  if (!createNewSpreadsheet && !/^[a-zA-Z0-9_-]+$/.test(spreadsheetId)) {
    showToast("Masukkan ID atau URL Google Spreadsheet yang valid.");
    return;
  }
  if (!createNewSpreadsheet) {
    sheetsConfig = { ...sheetsConfig, spreadsheetId };
    try {
      localStorage.setItem(SHEETS_CONFIG_KEY, JSON.stringify(sheetsConfig));
    } catch (error) {
      console.error("Gagal menyimpan konfigurasi Google Sheets.", error);
      showToast("Konfigurasi gagal disimpan di browser.");
      return;
    }
  }

  try {
    await requestGoogleAccessToken();
    if (createNewSpreadsheet) {
      const created = await sheetsRequest("spreadsheets", {
        method: "POST",
        body: JSON.stringify({
          properties: { title: "Data Keuangan SIDOE" },
          sheets: [{ properties: { title: SHEETS_NAME } }]
        })
      });
      if (!created.spreadsheetId) throw makeError("Google tidak mengembalikan ID spreadsheet baru.");
      sheetsConfig = { ...sheetsConfig, spreadsheetId: created.spreadsheetId };
      document.querySelector("#google-spreadsheet-id").value = created.spreadsheetId;
      try {
        localStorage.setItem(SHEETS_CONFIG_KEY, JSON.stringify(sheetsConfig));
      } catch (error) {
        console.error("Gagal menyimpan konfigurasi Google Sheets.", error);
        showToast("Spreadsheet dibuat, tetapi konfigurasinya gagal disimpan di browser.");
        return;
      }
    }
    const remote = await readGoogleSheet();
    const remoteHasData = hasLocalData(remote.data);
    const localHasData = hasLocalData();
    if (remoteHasData) {
      if (localHasData && canonicalData(remote.data) !== canonicalData(data)) {
        const useRemote = window.confirm("Spreadsheet berisi data. Ganti data lokal SIDOE dengan data Google Sheets?");
        if (!useRemote) {
          googleAccessToken = null;
          googleTokenExpiresAt = 0;
          renderSheetsStatus("Koneksi dibatalkan");
          return;
        }
      }
      data = remote.data;
      persist();
      renderAll();
      sheetsBaseline = structuredClone(remote.data);
    } else if (!remoteHasData && localHasData) {
      const uploadLocal = window.confirm("Tab SIDOE di Google Sheets masih kosong. Unggah semua data yang saat ini tampil di SIDOE ke spreadsheet?");
      if (!uploadLocal) {
        googleAccessToken = null;
        googleTokenExpiresAt = 0;
        renderSheetsStatus("Koneksi dibatalkan");
        return;
      }
      await writeGoogleSheet(data, remote.sheet, remote.existingRowCount);
      remote.data = structuredClone(data);
      sheetsBaseline = structuredClone(remote.data);
    } else {
      data = remote.data;
      persist();
      renderAll();
      if (!remoteHasData) await writeGoogleSheet(data, remote.sheet, remote.existingRowCount);
      sheetsBaseline = structuredClone(remote.data);
    }
    processDueRecurring();
    renderAll();
    markSuccessfulSync();
    renderSheetsStatus();
    showToast("Google Sheets berhasil dihubungkan dan disinkronkan.");
  } catch (error) {
    console.error("Gagal menghubungkan Google Sheets.", error);
    renderSheetsStatus("Koneksi gagal");
    showToast(`Google Sheets gagal dihubungkan: ${error.message}`);
  }
}

function queueGoogleSync() {
  const snapshot = structuredClone(data);
  syncQueue = syncQueue.then(async () => {
    if (!googleAccessToken || !sheetsBaseline) return;
    const remote = await readGoogleSheet();
    if (canonicalData(remote.data) !== canonicalData(sheetsBaseline)) {
      renderSheetsStatus("Perubahan Google perlu ditarik");
      showToast("Spreadsheet berubah di tempat lain. Ambil data Google atau tinjau sebelum mengirim lagi.");
      return;
    }
    await writeGoogleSheet(snapshot, remote.sheet, remote.existingRowCount);
    sheetsBaseline = structuredClone(snapshot);
    markSuccessfulSync();
    renderSheetsStatus();
  }).catch((error) => {
    console.error("Sinkronisasi otomatis Google Sheets gagal.", error);
    renderSheetsStatus("Sinkronisasi gagal");
    showToast(`Perubahan tersimpan lokal, tetapi sinkronisasi gagal: ${error.message}`);
  });
}

async function pullGoogleData() {
  try {
    const remote = await readGoogleSheet();
    if (canonicalData(remote.data) !== canonicalData(data) && hasLocalData()) {
      if (!window.confirm("Ambil data dari Google Sheets dan ganti data SIDOE yang tersimpan di browser?")) return;
    }
    data = remote.data;
    persist();
    renderAll();
    sheetsBaseline = structuredClone(remote.data);
    if (!hasLocalData(remote.data)) await writeGoogleSheet(data, remote.sheet, remote.existingRowCount);
    markSuccessfulSync();
    renderSheetsStatus();
    showToast("Data berhasil diambil dari Google Sheets.");
  } catch (error) {
    console.error("Gagal mengambil data Google Sheets.", error);
    renderSheetsStatus("Sinkronisasi gagal");
    showToast(`Gagal mengambil data: ${error.message}`);
  }
}

async function pushLocalData() {
  if (!window.confirm("Kirim seluruh data lokal dan ganti isi tab SIDOE di Google Sheets?")) return;
  try {
    const remote = await readGoogleSheet();
    await writeGoogleSheet(data, remote.sheet, remote.existingRowCount);
    sheetsBaseline = structuredClone(data);
    markSuccessfulSync();
    renderSheetsStatus();
    showToast("Data lokal berhasil dikirim ke Google Sheets.");
  } catch (error) {
    console.error("Gagal mengirim data ke Google Sheets.", error);
    renderSheetsStatus("Sinkronisasi gagal");
    showToast(`Gagal mengirim data: ${error.message}`);
  }
}

function disconnectGoogleSheets() {
  googleAccessToken = null;
  googleTokenExpiresAt = 0;
  sheetsBaseline = null;
  renderSheetsStatus("Koneksi diputus");
  showToast("Koneksi Google Sheets diputus. Data lokal tetap tersedia.");
}

function getTransactionRow(transaction, includeType = false) {
  const positive = transaction.type === "income";
  const amountClass = positive ? "amount-positive" : "amount-negative";
  const amountPrefix = positive ? "+" : "−";
  return `<tr>
    <td><div class="transaction-name"><span class="transaction-icon">${categoryIcons[transaction.category] || "•"}</span>${escapeHTML(transaction.title)}</div></td>
    <td>${escapeHTML(transaction.category)}</td>
    <td>${escapeHTML(walletName(transaction.walletId))}</td>
    <td>${formatDate(transaction.date)}</td>
    ${includeType ? `<td><span class="badge ${positive ? "" : "expense"}">${positive ? "Pemasukan" : "Pengeluaran"}</span></td>` : ""}
    <td class="${amountClass}">${amountPrefix}${currency.format(transaction.amount)}</td>
    <td><div class="row-actions"><button class="row-action" data-edit-transaction="${escapeHTML(transaction.id)}" aria-label="Edit ${escapeHTML(transaction.title)}">✎</button><button class="row-action" data-delete-transaction="${escapeHTML(transaction.id)}" aria-label="Hapus ${escapeHTML(transaction.title)}">×</button></div></td>
  </tr>`;
}

function renderDashboard() {
  const useAll = document.querySelector("#dashboard-period").value === "all";
  const shown = useAll ? data.transactions : data.transactions.filter(isCurrentMonth);
  const allIncome = incomeTotal(shown);
  const allExpense = expenseTotal(shown);
  document.querySelector("#total-balance").textContent = currency.format(data.wallets.reduce((sum, wallet) => sum + walletBalance(wallet.id), 0));
  document.querySelector("#total-income").textContent = currency.format(allIncome);
  document.querySelector("#total-expense").textContent = currency.format(allExpense);
  document.querySelector("#balance-note").textContent = useAll ? "Dari seluruh transaksi" : "Bulan ini";
  document.querySelector("#income-note").textContent = useAll ? `${shown.length} transaksi dalam periode` : "Pemasukan bulan ini";
  document.querySelector("#expense-note").textContent = useAll ? `${shown.length} transaksi dalam periode` : "Pengeluaran bulan ini";
  document.querySelector("#chart-total").textContent = currency.format(allIncome - allExpense);

  const latestGoal = data.goals[0];
  const goalRatio = latestGoal ? Math.min(100, Math.round((latestGoal.saved / latestGoal.price) * 100)) : 0;
  document.querySelector("#goal-progress-amount").textContent = latestGoal ? `${goalRatio}%` : "—";
  document.querySelector("#goal-progress-bar").style.width = `${goalRatio}%`;
  document.querySelector("#goal-progress-label").textContent = latestGoal ? latestGoal.title : "Belum ada target aktif";

  document.querySelector("#recent-transactions").innerHTML = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((transaction) => getTransactionRow(transaction)).join("") || '<tr><td class="empty-row" colspan="6">Belum ada transaksi.</td></tr>';
  renderCashflowChart();
  renderCategoryBreakdown();
}

function walletBalance(walletId) {
  const wallet = data.wallets.find((item) => item.id === walletId);
  if (!wallet) return 0;
  return (Number(wallet.openingBalance) || 0) + data.transactions
    .filter((transaction) => transaction.walletId === walletId)
    .reduce((sum, transaction) => sum + (transaction.type === "income" ? transaction.amount : -transaction.amount), 0);
}

function renderCashflowChart() {
  const months = [];
  const now = new Date();
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const list = data.transactions.filter((transaction) => transaction.date.slice(0, 7) === key);
    months.push({ label: new Intl.DateTimeFormat("id-ID", { month: "short" }).format(date), income: incomeTotal(list), expense: expenseTotal(list) });
  }
  const max = Math.max(1, ...months.flatMap((month) => [month.income, month.expense]));
  document.querySelector("#cashflow-chart").innerHTML = months.map((month) => `
    <div class="chart-month" title="${month.label}: pemasukan ${currency.format(month.income)}, pengeluaran ${currency.format(month.expense)}">
      <div class="bar-pair"><span class="bar" style="height:${Math.max(3, (month.income / max) * 100)}%"></span><span class="bar expense" style="height:${Math.max(3, (month.expense / max) * 100)}%"></span></div>
      <small>${month.label}</small>
    </div>`).join("");
}

function renderCategoryBreakdown() {
  const transactions = data.transactions.filter((item) => item.type === "expense" && isCurrentMonth(item));
  const totals = {};
  transactions.forEach((item) => { totals[item.category] = (totals[item.category] || 0) + item.amount; });
  const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = expenseTotal(transactions);
  const target = document.querySelector("#category-breakdown");
  target.innerHTML = sorted.length ? sorted.map(([category, amount]) => `
    <div class="category-line">
      <div class="category-label"><span class="category-dot" style="background:${categoryColors[category] || "#a4aaa5"}"></span>${escapeHTML(category)}</div>
      <span class="category-value">${currency.format(amount)}</span>
      <div class="category-track"><span style="width:${total ? (amount / total) * 100 : 0}%;background:${categoryColors[category] || "#a4aaa5"}"></span></div>
    </div>`).join("") : '<p class="empty-copy">Belum ada pengeluaran bulan ini.</p>';
}

function monthlyBudgetProgress(budget) {
  const spent = expenseTotal(data.transactions.filter((transaction) =>
    transaction.category === budget.category && isCurrentMonth(transaction)
  ));
  const percent = budget.limit > 0 ? Math.round((spent / budget.limit) * 100) : 0;
  return { spent, percent, width: Math.min(percent, 100) };
}

function renderBudgets() {
  const budgets = document.querySelector("#budget-list");
  const empty = document.querySelector("#budgets-empty");
  budgets.innerHTML = data.budgets.map((budget) => {
    const progress = monthlyBudgetProgress(budget);
    const exceeded = progress.spent > budget.limit;
    return `<article class="budget-card">
      <div class="budget-card-heading"><div><span class="category-dot" style="background:${categoryColors[budget.category] || "#8b9b8f"}"></span><strong>${escapeHTML(budget.category)}</strong><small>Anggaran bulanan</small></div><div class="budget-actions"><button class="row-action" data-edit-budget="${escapeHTML(budget.id)}" aria-label="Edit anggaran ${escapeHTML(budget.category)}">✎</button><button class="row-action" data-delete-budget="${escapeHTML(budget.id)}" aria-label="Hapus anggaran ${escapeHTML(budget.category)}">×</button></div></div>
      <div class="budget-amounts"><strong>${currency.format(progress.spent)}</strong><span>dari ${currency.format(budget.limit)}</span><b class="${exceeded ? "over-budget" : ""}">${progress.percent}%</b></div>
      <div class="category-track budget-track ${exceeded ? "exceeded" : ""}"><span style="width:${progress.width}%"></span></div>
      <p class="budget-status ${exceeded ? "over-budget" : ""}">${exceeded ? `Melebihi batas ${currency.format(progress.spent - budget.limit)}` : `Sisa anggaran ${currency.format(budget.limit - progress.spent)}`}</p>
    </article>`;
  }).join("");
  empty.classList.toggle("hidden", data.budgets.length > 0);
  budgets.classList.toggle("hidden", data.budgets.length === 0);
  document.querySelector("#dashboard-budgets").innerHTML = data.budgets.length
    ? data.budgets.map((budget) => {
      const progress = monthlyBudgetProgress(budget);
      return `<div class="budget-overview-row"><div><strong>${escapeHTML(budget.category)}</strong><span>${currency.format(progress.spent)} / ${currency.format(budget.limit)}</span></div><div class="category-track ${progress.percent > 100 ? "exceeded" : ""}"><span style="width:${progress.width}%"></span></div><small>${progress.percent}%</small></div>`;
    }).join("")
    : '<p class="empty-copy">Belum ada anggaran. Buat batas pengeluaran untuk mulai memantau.</p>';
}

function renderWallets() {
  const list = document.querySelector("#wallet-list");
  const empty = document.querySelector("#wallets-empty");
  const icons = { cash: "▣", bank: "▤", ewallet: "▰", other: "◈" };
  list.innerHTML = data.wallets.map((wallet) => {
    const balance = walletBalance(wallet.id);
    const count = data.transactions.filter((transaction) => transaction.walletId === wallet.id).length;
    return `<article class="wallet-card">
      <div class="wallet-card-top"><span class="wallet-icon">${icons[wallet.type] || icons.other}</span><div class="wallet-actions"><button class="row-action" data-edit-wallet="${escapeHTML(wallet.id)}" aria-label="Edit dompet ${escapeHTML(wallet.name)}">✎</button><button class="row-action" data-delete-wallet="${escapeHTML(wallet.id)}" aria-label="Hapus dompet ${escapeHTML(wallet.name)}">×</button></div></div>
      <small>${escapeHTML(({ cash: "Tunai", bank: "Rekening bank", ewallet: "E-wallet", other: "Lainnya" })[wallet.type] || "Lainnya")}</small>
      <h2>${escapeHTML(wallet.name)}</h2><strong class="wallet-balance">${currency.format(balance)}</strong><span class="wallet-transactions">${count} transaksi</span>
    </article>`;
  }).join("");
  empty.classList.toggle("hidden", data.wallets.length > 0);
  list.classList.toggle("hidden", data.wallets.length === 0);
  updateWalletOptions();
}

function renderRecurring() {
  const list = document.querySelector("#recurring-list");
  const empty = document.querySelector("#recurring-empty");
  const frequencyLabels = { weekly: "Mingguan", monthly: "Bulanan", yearly: "Tahunan" };
  list.innerHTML = data.recurring.map((rule) => `<article class="recurring-card">
    <span class="transaction-icon">${categoryIcons[rule.category] || "⟳"}</span>
    <div class="recurring-copy"><strong>${escapeHTML(rule.title)}</strong><span>${escapeHTML(rule.category)} · ${escapeHTML(walletName(rule.walletId))} · ${frequencyLabels[rule.frequency] || "Bulanan"}</span></div>
    <span class="${rule.type === "income" ? "amount-positive" : "amount-negative"}">${rule.type === "income" ? "+" : "−"}${currency.format(rule.amount)}</span>
    <span class="recurring-next">Berikutnya ${formatDate(rule.nextDate)}</span>
    <button class="row-action" data-delete-recurring="${escapeHTML(rule.id)}" aria-label="Hapus jadwal ${escapeHTML(rule.title)}">×</button>
  </article>`).join("");
  empty.classList.toggle("hidden", data.recurring.length > 0);
  list.classList.toggle("hidden", data.recurring.length === 0);
}

function updateWalletOptions(selected = "") {
  const transactionWallet = document.querySelector("#transaction-wallet");
  const filterWallet = document.querySelector("#filter-wallet");
  const current = selected || transactionWallet.value;
  const filterCurrent = filterWallet.value;
  transactionWallet.innerHTML = data.wallets.map((wallet) => `<option value="${escapeHTML(wallet.id)}">${escapeHTML(wallet.name)}</option>`).join("");
  filterWallet.innerHTML = '<option value="">Semua dompet</option>' + data.wallets.map((wallet) => `<option value="${escapeHTML(wallet.id)}">${escapeHTML(wallet.name)}</option>`).join("");
  if (data.wallets.some((wallet) => wallet.id === current)) transactionWallet.value = current;
  if (data.wallets.some((wallet) => wallet.id === filterCurrent)) filterWallet.value = filterCurrent;
  updateTransactionFilters();
}

function updateTransactionFilters() {
  const categorySelect = document.querySelector("#filter-category");
  const selected = categorySelect.value;
  const categories = [...new Set([...expenseCategories, ...incomeCategories, ...data.transactions.map((transaction) => transaction.category)])].sort();
  categorySelect.innerHTML = '<option value="">Semua kategori</option>' + categories.map((category) => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join("");
  if (categories.includes(selected)) categorySelect.value = selected;
}

function renderTransactions() {
  const query = document.querySelector("#transaction-search").value.trim().toLowerCase();
  const category = document.querySelector("#filter-category").value;
  const wallet = document.querySelector("#filter-wallet").value;
  const dateFrom = document.querySelector("#filter-date-from").value;
  const dateTo = document.querySelector("#filter-date-to").value;
  const minAmount = document.querySelector("#filter-amount-min").value;
  const maxAmount = document.querySelector("#filter-amount-max").value;
  const activeAdvancedFilters = [category, wallet, dateFrom, dateTo, minAmount, maxAmount].filter(Boolean).length;
  const filterCount = document.querySelector("#filter-active-count");
  filterCount.textContent = activeAdvancedFilters;
  filterCount.classList.toggle("hidden", activeAdvancedFilters === 0);
  document.querySelector("#filter-summary-status").textContent = activeAdvancedFilters
    ? `${activeAdvancedFilters} filter aktif`
    : "Kategori, dompet, tanggal, dan nominal";
  const filtered = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).filter((transaction) => {
    const matchesType = activeFilter === "all" || transaction.type === activeFilter;
    const matchesSearch = `${transaction.title} ${transaction.category} ${walletName(transaction.walletId)}`.toLowerCase().includes(query);
    return matchesType && matchesSearch
      && (!category || transaction.category === category)
      && (!wallet || transaction.walletId === wallet)
      && (!dateFrom || transaction.date >= dateFrom)
      && (!dateTo || transaction.date <= dateTo)
      && (minAmount === "" || transaction.amount >= Number(minAmount))
      && (maxAmount === "" || transaction.amount <= Number(maxAmount));
  });
  document.querySelector("#all-transactions").innerHTML = filtered.map((transaction) => getTransactionRow(transaction, true)).join("") || '<tr><td class="empty-row" colspan="7">Transaksi tidak ditemukan.</td></tr>';
  document.querySelector("#transaction-count").textContent = `${filtered.length} transaksi`;
}

function renderGoals() {
  const list = document.querySelector("#goals-list");
  const empty = document.querySelector("#goals-empty");
  empty.classList.toggle("hidden", data.goals.length > 0);
  list.classList.toggle("hidden", data.goals.length === 0);
  const icons = { Gadget: "▣", Kendaraan: "⌁", Rumah: "⌂", Liburan: "✈", Pendidikan: "▤", Lainnya: "✳" };
  list.innerHTML = data.goals.map((goal) => {
    const progress = Math.min(100, Math.round((goal.saved / goal.price) * 100));
    const remaining = Math.max(0, goal.price - goal.saved);
    const months = remaining === 0 ? 0 : Math.ceil(remaining / goal.monthly);
    const estimate = months === 0 ? "Target tercapai!" : `${months} bulan lagi`;
    const plan = goal.mode === "deadline" && goal.targetMonths
      ? `Target ${goal.targetMonths} bulan · estimasi ${months} bulan`
      : estimate;
    const goalWarning = goal.mode === "deadline" && goal.targetMonths && months > goal.targetMonths
      ? `<p class="goal-reminder">Target berisiko terlambat sekitar ${months - goal.targetMonths} bulan. Pertimbangkan menambah tabungan bulanan.</p>`
      : "";
    return `<article class="goal-card">
      <div class="goal-card-top"><div class="goal-card-identity"><span class="goal-emoji">${icons[goal.category] || "✳"}</span><div><h2>${escapeHTML(goal.title)}</h2><p>${escapeHTML(goal.category)}</p></div></div><button class="goal-menu" data-delete-goal="${escapeHTML(goal.id)}" aria-label="Hapus target ${escapeHTML(goal.title)}">···</button></div>
      <div class="goal-numbers"><span>Tabungan saat ini</span><strong>${currency.format(goal.saved)} <span style="color:#9aa49e;font-weight:400">/ ${currency.format(goal.price)}</span></strong></div>
      <div class="goal-progress-track"><span style="width:${progress}%"></span></div>
      <div class="goal-meta"><span>${progress}% tercapai</span><span><strong>${plan}</strong> · ${currency.format(goal.monthly)}/bulan</span></div>
      <div class="goal-meta"><span>Sisa ${currency.format(remaining)}</span><button class="text-button" data-edit-goal="${escapeHTML(goal.id)}">Edit target</button></div>
      ${goalWarning}
    </article>`;
  }).join("");
}

function renderReport() {
  const period = document.querySelector("#report-period").value;
  const monthEnd = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
  const start = period === "all" ? "0000-01-01" : period === "custom" ? document.querySelector("#report-date-from").value : `${currentMonth()}-01`;
  const end = period === "all" ? "9999-12-31" : period === "custom" ? document.querySelector("#report-date-to").value : localDateKey(monthEnd);
  const transactions = data.transactions.filter((item) => item.date >= start && item.date <= end);
  const income = incomeTotal(transactions);
  const expense = expenseTotal(transactions);
  const net = income - expense;
  document.querySelector("#report-income").textContent = currency.format(income);
  document.querySelector("#report-expense").textContent = currency.format(expense);
  const netElement = document.querySelector("#report-net");
  netElement.textContent = currency.format(net);
  netElement.className = net >= 0 ? "positive" : "negative";

  const expensesByCategory = {};
  transactions.filter((item) => item.type === "expense").forEach((item) => { expensesByCategory[item.category] = (expensesByCategory[item.category] || 0) + item.amount; });
  const categories = Object.entries(expensesByCategory).sort((a, b) => b[1] - a[1]);
  document.querySelector("#report-categories").innerHTML = categories.length ? categories.map(([category, amount]) => `
    <div class="report-category">
      <div class="category-label"><span class="category-dot" style="background:${categoryColors[category] || "#a4aaa5"}"></span>${escapeHTML(category)}</div>
      <span class="category-value">${currency.format(amount)}</span>
      <div class="category-track"><span style="width:${expense ? amount / expense * 100 : 0}%;background:${categoryColors[category] || "#a4aaa5"}"></span></div>
    </div>`).join("") : '<p class="empty-copy">Belum ada pengeluaran pada periode ini.</p>';
  const biggest = categories[0];
  document.querySelector("#report-insight").textContent = biggest
    ? `Kategori pengeluaran terbesarmu adalah ${biggest[0]} sebesar ${currency.format(biggest[1])}. Total arus kas bersih ${net >= 0 ? "positif" : "negatif"} ${currency.format(Math.abs(net))}.`
    : "Catat transaksi untuk mulai melihat ringkasan keuanganmu.";
  renderReportComparison(start, end, period);
}

function renderReportComparison(start, end, period) {
  const target = document.querySelector("#report-comparison");
  if (period === "all" || !start || !end || start > end) {
    target.innerHTML = '<p class="empty-copy">Pilih bulan ini atau rentang tanggal untuk membandingkan periode.</p>';
    return;
  }
  const startDate = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T00:00:00`);
  const dayCount = Math.round((endDate - startDate) / 86400000) + 1;
  const previousEnd = new Date(startDate);
  previousEnd.setDate(previousEnd.getDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setDate(previousStart.getDate() - dayCount + 1);
  const from = localDateKey(previousStart);
  const to = localDateKey(previousEnd);
  const previous = data.transactions.filter((item) => item.date >= from && item.date <= to);
  const current = data.transactions.filter((item) => item.date >= start && item.date <= end);
  const metrics = [
    { name: "Pemasukan", value: incomeTotal(current), previous: incomeTotal(previous) },
    { name: "Pengeluaran", value: expenseTotal(current), previous: expenseTotal(previous) },
    { name: "Arus kas bersih", value: incomeTotal(current) - expenseTotal(current), previous: incomeTotal(previous) - expenseTotal(previous) }
  ];
  target.innerHTML = metrics.map((metric) => {
    const difference = metric.value - metric.previous;
    const percentage = metric.previous === 0 ? (metric.value === 0 ? "0%" : "Baru") : `${Math.round(Math.abs(difference / metric.previous) * 100)}%`;
    const trend = difference === 0 ? "equal" : (metric.name === "Pengeluaran" ? (difference > 0 ? "down" : "up") : (difference > 0 ? "up" : "down"));
    const label = difference === 0 ? "Tidak berubah" : `${difference > 0 ? "Naik" : "Turun"} ${percentage}`;
    return `<div class="comparison-item"><span>${metric.name}</span><strong>${currency.format(metric.value)}</strong><small>Periode sebelumnya: ${currency.format(metric.previous)}</small><b class="comparison-${trend}">${label}</b></div>`;
  }).join("");
}

function renderAll() {
  renderDashboard();
  renderBudgets();
  renderWallets();
  renderRecurring();
  updateTransactionFilters();
  renderTransactions();
  renderGoals();
  renderReport();
}

function openTransactionForm(transaction, asRecurring = false) {
  const form = document.querySelector("#transaction-form");
  form.reset();
  document.querySelector("#transaction-id").value = transaction?.id || "";
  document.querySelector("#transaction-title").value = transaction?.title || "";
  document.querySelector("#transaction-amount").value = transaction?.amount || "";
  document.querySelector("#transaction-date").value = transaction?.date || dateOffset(0);
  document.querySelector("#transaction-type").value = transaction?.type || "expense";
  document.querySelector("#transaction-wallet").value = transaction?.walletId || data.wallets[0]?.id || "";
  document.querySelector("#transaction-repeat").checked = asRecurring;
  document.querySelector("#transaction-repeat").disabled = Boolean(transaction);
  document.querySelector("#transaction-frequency-field").classList.toggle("hidden", !asRecurring);
  document.querySelector("#transaction-dialog-title").textContent = transaction ? "Edit transaksi" : asRecurring ? "Buat transaksi rutin" : "Tambah transaksi";
  document.querySelectorAll(".type-option").forEach((button) => button.classList.toggle("selected", button.dataset.type === (transaction?.type || "expense")));
  updateCategoryOptions(transaction?.category);
  document.querySelector("#transaction-dialog").showModal();
}

function updateCategoryOptions(selected) {
  const type = document.querySelector("#transaction-type").value;
  const categories = type === "income" ? incomeCategories : expenseCategories;
  const select = document.querySelector("#transaction-category");
  select.innerHTML = categories.map((category) => `<option>${category}</option>`).join("");
  if (selected && categories.includes(selected)) select.value = selected;
}

function openGoalForm(goal) {
  document.querySelector("#goal-form").reset();
  document.querySelector("#goal-id").value = goal?.id || "";
  document.querySelector("#goal-title").value = goal?.title || "";
  document.querySelector("#goal-price").value = goal?.price || "";
  document.querySelector("#goal-saved").value = goal?.saved ?? 0;
  document.querySelector("#goal-monthly").value = goal?.monthly || "";
  document.querySelector("#goal-months").value = goal?.targetMonths || 12;
  document.querySelector("#goal-category").value = goal?.category || "Gadget";
  document.querySelector("#goal-mode").value = goal?.mode || "monthly";
  document.querySelector("#goal-dialog-title").textContent = goal ? "Edit target tabungan" : "Buat target tabungan";
  updateGoalModeFields();
  renderGoalPrediction();
  document.querySelector("#goal-dialog").showModal();
}

function updateGoalModeFields() {
  const deadlineMode = document.querySelector("#goal-mode").value === "deadline";
  const monthsField = document.querySelector("#goal-months-field");
  const monthlyField = document.querySelector("#goal-monthly-field");
  const monthsInput = document.querySelector("#goal-months");
  const monthlyInput = document.querySelector("#goal-monthly");
  monthsField.classList.toggle("hidden", !deadlineMode);
  monthlyField.classList.toggle("hidden", deadlineMode);
  monthsInput.disabled = !deadlineMode;
  monthsInput.required = deadlineMode;
  monthlyInput.disabled = deadlineMode;
  monthlyInput.required = !deadlineMode;
  renderGoalPrediction();
}

function renderGoalPrediction() {
  const price = Number(document.querySelector("#goal-price").value) || 0;
  const saved = Number(document.querySelector("#goal-saved").value) || 0;
  const shortfall = Math.max(0, price - saved);
  const deadlineMode = document.querySelector("#goal-mode").value === "deadline";
  const targetMonths = Number(document.querySelector("#goal-months").value);
  const monthlyInput = Number(document.querySelector("#goal-monthly").value);
  let monthly = 0;
  let estimate = 0;
  let canEstimate = price > 0;

  if (shortfall === 0) {
    monthly = 0;
    estimate = 0;
  } else if (deadlineMode) {
    canEstimate = canEstimate && Number.isInteger(targetMonths) && targetMonths > 0;
    if (canEstimate) {
      monthly = Math.ceil(shortfall / targetMonths);
      estimate = Math.ceil(shortfall / monthly);
    }
  } else {
    canEstimate = canEstimate && Number.isFinite(monthlyInput) && monthlyInput > 0;
    if (canEstimate) {
      monthly = monthlyInput;
      estimate = Math.ceil(shortfall / monthly);
    }
  }

  const prediction = document.querySelector("#goal-prediction");
  if (!canEstimate) {
    prediction.innerHTML = '<p>Masukkan harga barang dan rencana tabungan untuk melihat simulasi.</p>';
    return;
  }
  const estimateText = estimate === 0 ? "Target sudah tercapai" : `Estimasi tercapai dalam ${estimate} bulan`;
  prediction.innerHTML = `<div class="prediction-figures">
    <span>Harga target<strong>${currency.format(price)}</strong></span>
    <span>Tabungan saat ini<strong>${currency.format(saved)}</strong></span>
    <span>Kekurangan dana<strong>${currency.format(shortfall)}</strong></span>
  </div>
  <div class="prediction-result"><span>Tabungan yang diperlukan per bulan</span><strong>${currency.format(monthly)}</strong></div>
  <p>${deadlineMode && shortfall > 0 ? `Target pembelian dalam ${targetMonths} bulan. ` : ""}${estimateText}.</p>`;
}

function addFrequency(dateString, frequency, anchorDate = dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  const anchor = new Date(`${anchorDate}T00:00:00`);
  const anchorDay = anchor.getDate();
  if (frequency === "weekly") date.setDate(date.getDate() + 7);
  else if (frequency === "yearly") {
    date.setDate(1);
    date.setFullYear(date.getFullYear() + 1, anchor.getMonth(), 1);
    date.setDate(Math.min(anchorDay, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  } else {
    date.setDate(1);
    date.setMonth(date.getMonth() + 1);
    date.setDate(Math.min(anchorDay, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  }
  return localDateKey(date);
}

function processDueRecurring() {
  const today = localDateKey(new Date());
  let created = 0;
  for (const rule of data.recurring) {
    let safety = 0;
    while (rule.active !== false && rule.nextDate <= today && safety < 1000) {
      const occurrenceId = `rec-${rule.id}-${rule.nextDate}`;
      if (!data.transactions.some((transaction) => transaction.id === occurrenceId)) {
        data.transactions.push({
          id: occurrenceId,
          title: rule.title,
          type: rule.type,
          category: rule.category,
          amount: rule.amount,
          date: rule.nextDate,
          walletId: rule.walletId,
          recurringId: rule.id
        });
        created += 1;
      }
      rule.nextDate = addFrequency(rule.nextDate, rule.frequency, rule.startDate);
      safety += 1;
    }
    if (safety === 1000 && rule.nextDate <= today) {
      throw new Error(`Jadwal "${rule.title}" terlalu lama tertunda. Periksa tanggal transaksi rutin.`);
    }
  }
  if (created) {
    persist(true);
    showToast(`${created} transaksi rutin berhasil dicatat.`);
  }
}

function openBudgetForm(budget) {
  const select = document.querySelector("#budget-category");
  const categories = expenseCategories.filter((category) => budget || !data.budgets.some((item) => item.category === category));
  select.innerHTML = categories.map((category) => `<option>${escapeHTML(category)}</option>`).join("");
  document.querySelector("#budget-id").value = budget?.id || "";
  document.querySelector("#budget-category").value = budget?.category || expenseCategories[0];
  document.querySelector("#budget-category").disabled = Boolean(budget);
  document.querySelector("#budget-limit").value = budget?.limit || "";
  document.querySelector("#budget-dialog-title").textContent = budget ? "Edit anggaran" : "Buat anggaran";
  document.querySelector("#budget-dialog").showModal();
}

function openWalletForm(wallet) {
  document.querySelector("#wallet-id").value = wallet?.id || "";
  document.querySelector("#wallet-name").value = wallet?.name || "";
  document.querySelector("#wallet-type").value = wallet?.type || "cash";
  document.querySelector("#wallet-opening").value = wallet?.openingBalance || 0;
  document.querySelector("#wallet-dialog-title").textContent = wallet ? "Edit dompet" : "Tambah dompet";
  document.querySelector("#wallet-opening").disabled = Boolean(wallet && data.transactions.some((item) => item.walletId === wallet.id));
  document.querySelector("#wallet-dialog").showModal();
}

function csvEscape(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function navigate(section) {
  document.querySelectorAll(".page-section").forEach((page) => page.classList.toggle("active", page.id === `section-${section}`));
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.section === section));
  const labels = { dashboard: "Dashboard", transactions: "Transaksi", budgets: "Anggaran", recurring: "Transaksi rutin", goals: "Target tabungan", reports: "Laporan", wallets: "Dompet" };
  document.querySelector("#page-crumb").textContent = labels[section];
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function exportCSV() {
  const rows = [["Tanggal", "Nama transaksi", "Tipe", "Kategori", "Dompet", "Jumlah"], ...[...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).map((item) => [item.date, item.title, item.type === "income" ? "Pemasukan" : "Pengeluaran", item.category, walletName(item.walletId), item.amount])];
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = "sidoe-transaksi.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function exportBackup() {
  const backup = { app: "SIDOE", schemaVersion: 2, exportedAt: new Date().toISOString(), data };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  link.download = `sidoe-cadangan-${localDateKey(new Date())}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted && char === '"' && source[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error("CSV memiliki tanda kutip yang tidak berpasangan.");
  if (cell || row.length) {
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
  }
  return rows;
}

function importCSVFile(file) {
  const reader = new FileReader();
  reader.onerror = () => showToast("File CSV tidak dapat dibaca.");
  reader.onload = () => {
    try {
      const rows = parseCSV(String(reader.result || ""));
      if (rows.length < 2) throw new Error("CSV tidak berisi baris transaksi.");
      const headers = rows[0].map((value) => value.trim().toLowerCase());
      const indexOf = (...names) => headers.findIndex((header) => names.includes(header));
      const columns = {
        date: indexOf("tanggal", "date"),
        title: indexOf("nama transaksi", "transaksi", "title", "description"),
        type: indexOf("tipe", "type"),
        category: indexOf("kategori", "category"),
        wallet: indexOf("dompet", "wallet"),
        amount: indexOf("jumlah", "nominal", "amount")
      };
      if ([columns.date, columns.title, columns.type, columns.amount].some((column) => column < 0)) {
        throw new Error("Header CSV minimal harus memuat tanggal, nama transaksi, tipe, dan jumlah.");
      }
      const parsedTransactions = rows.slice(1).map((cells, rowIndex) => {
        const date = cells[columns.date]?.trim();
        const title = cells[columns.title]?.trim();
        const typeText = cells[columns.type]?.trim().toLowerCase();
        const type = ["pemasukan", "income", "masuk"].includes(typeText) ? "income"
          : ["pengeluaran", "expense", "keluar"].includes(typeText) ? "expense" : "";
        const amountText = cells[columns.amount]?.trim();
        const amount = Number(amountText?.replace(/[^\d-]/g, ""));
        const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date || "") && !Number.isNaN(new Date(`${date}T00:00:00`).getTime())
          && localDateKey(new Date(`${date}T00:00:00`)) === date;
        if (!validDate || !title || !type || !Number.isSafeInteger(amount) || amount <= 0) {
          throw new Error(`Baris ${rowIndex + 2} tidak valid. Periksa tanggal, nama, tipe, dan jumlah.`);
        }
        return {
          title,
          type,
          category: columns.category >= 0 ? cells[columns.category]?.trim() || "Lainnya" : "Lainnya",
          amount,
          date,
          walletLabel: columns.wallet >= 0 ? cells[columns.wallet]?.trim() : ""
        };
      });
      const imported = parsedTransactions.map((transaction, rowIndex) => {
        const walletLabel = transaction.walletLabel;
        let wallet = data.wallets.find((item) => item.name.toLowerCase() === walletLabel?.toLowerCase());
        if (!wallet && walletLabel) {
          wallet = { id: crypto.randomUUID?.() ?? `wallet-${Date.now()}-${rowIndex}`, name: walletLabel, type: "other", openingBalance: 0 };
          data.wallets.push(wallet);
        }
        return {
          id: crypto.randomUUID?.() ?? `import-${Date.now()}-${rowIndex}`,
          title: transaction.title,
          type: transaction.type,
          category: transaction.category,
          amount: transaction.amount,
          date: transaction.date,
          walletId: wallet?.id || data.wallets[0]?.id
        };
      });
      data.transactions.push(...imported);
      persist(true);
      renderAll();
      showToast(`${imported.length} transaksi berhasil diimpor.`);
    } catch (error) {
      console.error("Impor CSV gagal.", error);
      showToast(`Impor CSV gagal: ${error.message}`);
    } finally {
      document.querySelector("#csv-file").value = "";
    }
  };
  reader.readAsText(file);
}

function restoreBackupFile(file) {
  const reader = new FileReader();
  reader.onerror = () => showToast("File cadangan tidak dapat dibaca.");
  reader.onload = () => {
    try {
      const backup = JSON.parse(String(reader.result || ""));
      const restored = backup.data || backup;
      if (!Array.isArray(restored.transactions) || !Array.isArray(restored.goals)) {
        throw new Error("Format cadangan SIDOE tidak valid.");
      }
      if (!window.confirm("Pulihkan cadangan dan ganti data SIDOE di browser ini?")) return;
      data = {
        transactions: restored.transactions,
        goals: restored.goals,
        budgets: Array.isArray(restored.budgets) ? restored.budgets : [],
        recurring: Array.isArray(restored.recurring) ? restored.recurring : [],
        wallets: Array.isArray(restored.wallets) && restored.wallets.length ? restored.wallets : [{ id: "wallet-cash", name: "Tunai", type: "cash", openingBalance: 0 }]
      };
      data.transactions = data.transactions.map((transaction) => ({ ...transaction, walletId: transaction.walletId || data.wallets[0].id }));
      persist(true);
      renderAll();
      showToast("Cadangan berhasil dipulihkan.");
    } catch (error) {
      console.error("Pemulihan cadangan gagal.", error);
      showToast(`Cadangan gagal dipulihkan: ${error.message}`);
    } finally {
      document.querySelector("#backup-file").value = "";
    }
  };
  reader.readAsText(file);
}

function clearLocalData() {
  if (!window.confirm("Hapus semua transaksi, target, anggaran, dompet, dan konfigurasi Sheets lokal? File spreadsheet Google tidak akan dihapus.")) return;
  googleAccessToken = null;
  googleTokenExpiresAt = 0;
  sheetsBaseline = null;
  data = { transactions: [], goals: [], budgets: [], recurring: [], wallets: [{ id: "wallet-cash", name: "Tunai", type: "cash", openingBalance: 0 }] };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    localStorage.removeItem(SHEETS_CONFIG_KEY);
  } catch (error) {
    console.error("Gagal menghapus data lokal SIDOE.", error);
    showToast("Sebagian data lokal gagal dihapus.");
    return;
  }
  sheetsConfig = {};
  renderAll();
  renderSheetsStatus();
  document.querySelector("#privacy-dialog").close();
  showToast("Data lokal SIDOE berhasil dihapus. Data Google Sheets tidak berubah.");
}

function configureReportRange() {
  const custom = document.querySelector("#report-period").value === "custom";
  document.querySelector("#report-date-range").classList.toggle("hidden", !custom);
  if (custom && !document.querySelector("#report-date-from").value) {
    const start = new Date();
    start.setDate(1);
    document.querySelector("#report-date-from").value = localDateKey(start);
    document.querySelector("#report-date-to").value = localDateKey(new Date());
  }
  renderReport();
}

renderProfile();
document.querySelector("#today-label").textContent = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
document.querySelector("#open-sheets-settings").addEventListener("click", openSheetsSettings);
document.querySelector("#open-sheets-settings-top").addEventListener("click", openSheetsSettings);
document.querySelector("#open-profile-settings").addEventListener("click", openProfileSettings);
document.querySelector("#open-profile-settings-mobile").addEventListener("click", openProfileSettings);
document.querySelector("#profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.querySelector("#profile-name-input").value.trim();
  if (!name) {
    showToast("Masukkan nama profil terlebih dahulu.");
    return;
  }
  try {
    localStorage.setItem(PROFILE_NAME_KEY, name);
  } catch (error) {
    console.error("Gagal menyimpan nama profil SIDOE.", error);
    showToast("Nama profil gagal disimpan di browser.");
    return;
  }
  renderProfile();
  document.querySelector("#profile-dialog").close();
  showToast("Nama profil berhasil diperbarui.");
});
document.querySelector("#open-privacy-settings").addEventListener("click", () => document.querySelector("#privacy-dialog").showModal());
document.querySelector("#open-privacy-settings-top").addEventListener("click", () => document.querySelector("#privacy-dialog").showModal());
document.querySelector("#sheets-config-form").addEventListener("submit", (event) => {
  event.preventDefault();
  connectGoogleSheets();
});
document.querySelector("#create-sheets-spreadsheet").addEventListener("click", () => connectGoogleSheets(true));
document.querySelector("#pull-sheets-data").addEventListener("click", pullGoogleData);
document.querySelector("#push-sheets-data").addEventListener("click", pushLocalData);
document.querySelector("#disconnect-sheets").addEventListener("click", disconnectGoogleSheets);
document.querySelector("#clear-local-data").addEventListener("click", clearLocalData);
document.querySelector("#backup-export").addEventListener("click", exportBackup);
document.querySelector("#backup-export-privacy").addEventListener("click", exportBackup);
document.querySelector("#backup-import-button").addEventListener("click", () => document.querySelector("#backup-file").click());
document.querySelector("#backup-file").addEventListener("change", (event) => {
  if (event.target.files?.[0]) restoreBackupFile(event.target.files[0]);
});
document.querySelector("#import-csv-button").addEventListener("click", () => document.querySelector("#csv-file").click());
document.querySelector("#csv-file").addEventListener("change", (event) => {
  if (event.target.files?.[0]) importCSVFile(event.target.files[0]);
});
document.querySelector("#transaction-repeat").addEventListener("change", (event) => {
  document.querySelector("#transaction-frequency-field").classList.toggle("hidden", !event.target.checked);
});
document.querySelector("#add-budget").addEventListener("click", () => openBudgetForm());
document.querySelectorAll("[data-create-budget]").forEach((button) => button.addEventListener("click", () => openBudgetForm()));
document.querySelector("#budget-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = document.querySelector("#budget-id").value;
  const budget = {
    id: id || (crypto.randomUUID?.() ?? `budget-${Date.now()}`),
    category: document.querySelector("#budget-category").value,
    limit: Number(document.querySelector("#budget-limit").value),
    period: "monthly"
  };
  if (!Number.isSafeInteger(budget.limit) || budget.limit <= 0) return;
  data.budgets = id ? data.budgets.map((item) => item.id === id ? budget : item) : [...data.budgets, budget];
  persist(true);
  renderAll();
  document.querySelector("#budget-dialog").close();
  showToast(id ? "Anggaran berhasil diperbarui." : "Anggaran berhasil dibuat.");
});
document.querySelector("#add-wallet").addEventListener("click", () => openWalletForm());
document.querySelectorAll("[data-create-wallet]").forEach((button) => button.addEventListener("click", () => openWalletForm()));
document.querySelector("#wallet-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = document.querySelector("#wallet-id").value;
  const existing = data.wallets.find((wallet) => wallet.id === id);
  const wallet = {
    id: id || (crypto.randomUUID?.() ?? `wallet-${Date.now()}`),
    name: document.querySelector("#wallet-name").value.trim(),
    type: document.querySelector("#wallet-type").value,
    openingBalance: existing?.openingBalance ?? Number(document.querySelector("#wallet-opening").value)
  };
  if (!wallet.name || !Number.isSafeInteger(wallet.openingBalance) || wallet.openingBalance < 0) return;
  if (data.wallets.some((item) => item.id !== id && item.name.toLowerCase() === wallet.name.toLowerCase())) {
    showToast("Nama dompet sudah digunakan.");
    return;
  }
  data.wallets = id ? data.wallets.map((item) => item.id === id ? wallet : item) : [...data.wallets, wallet];
  persist(true);
  renderAll();
  document.querySelector("#wallet-dialog").close();
  showToast(id ? "Dompet berhasil diperbarui." : "Dompet berhasil ditambahkan.");
});
document.querySelector("#add-recurring").addEventListener("click", () => openTransactionForm(null, true));
document.querySelectorAll("[data-create-recurring]").forEach((button) => button.addEventListener("click", () => openTransactionForm(null, true)));
document.querySelector("#goal-mode").addEventListener("change", updateGoalModeFields);
["#goal-price", "#goal-saved", "#goal-months", "#goal-monthly"].forEach((selector) => {
  document.querySelector(selector).addEventListener("input", renderGoalPrediction);
});
document.querySelector("#dashboard-period").addEventListener("change", renderDashboard);
document.querySelector("#report-period").addEventListener("change", configureReportRange);
["#report-date-from", "#report-date-to"].forEach((selector) => document.querySelector(selector).addEventListener("change", renderReport));
["#filter-category", "#filter-wallet", "#filter-date-from", "#filter-date-to", "#filter-amount-min", "#filter-amount-max"].forEach((selector) => {
  document.querySelector(selector).addEventListener("input", renderTransactions);
  document.querySelector(selector).addEventListener("change", renderTransactions);
});
document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.section)));
document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.go)));
document.querySelector("#add-transaction").addEventListener("click", () => openTransactionForm());
document.querySelector("#add-goal").addEventListener("click", () => openGoalForm());
document.querySelectorAll("[data-create-goal]").forEach((button) => button.addEventListener("click", () => openGoalForm()));
document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => document.querySelector(`#${button.dataset.close}`).close()));
document.querySelectorAll(".type-option").forEach((button) => button.addEventListener("click", () => {
  document.querySelector("#transaction-type").value = button.dataset.type;
  document.querySelectorAll(".type-option").forEach((option) => option.classList.toggle("selected", option === button));
  updateCategoryOptions();
}));
document.querySelector("#transaction-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = document.querySelector("#transaction-id").value;
  const previous = data.transactions.find((item) => item.id === id);
  const transaction = {
    id: id || (crypto.randomUUID?.() ?? `tx-${Date.now()}`),
    title: document.querySelector("#transaction-title").value.trim(),
    type: document.querySelector("#transaction-type").value,
    category: document.querySelector("#transaction-category").value,
    amount: Number(document.querySelector("#transaction-amount").value),
    date: document.querySelector("#transaction-date").value,
    walletId: document.querySelector("#transaction-wallet").value,
    ...(previous?.recurringId ? { recurringId: previous.recurringId } : {})
  };
  if (!transaction.title || !Number.isSafeInteger(transaction.amount) || transaction.amount <= 0 || !transaction.date || !transaction.walletId) return;
  const makeRecurring = document.querySelector("#transaction-repeat").checked && !id;
  if (makeRecurring) {
    transaction.recurringId = crypto.randomUUID?.() ?? `recurring-${Date.now()}`;
    const frequency = document.querySelector("#transaction-frequency").value;
    data.recurring.push({
      id: transaction.recurringId,
      title: transaction.title,
      type: transaction.type,
      category: transaction.category,
      amount: transaction.amount,
      walletId: transaction.walletId,
      frequency,
      startDate: transaction.date,
      nextDate: addFrequency(transaction.date, frequency),
      active: true
    });
  }
  data.transactions = id ? data.transactions.map((item) => item.id === id ? transaction : item) : [transaction, ...data.transactions];
  persist(true);
  renderAll();
  document.querySelector("#transaction-dialog").close();
  showToast(id ? "Transaksi berhasil diperbarui." : "Transaksi berhasil disimpan.");
});
document.querySelector("#goal-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = document.querySelector("#goal-id").value;
  const goal = {
    id: id || (crypto.randomUUID?.() ?? `goal-${Date.now()}`),
    title: document.querySelector("#goal-title").value.trim(),
    price: Number(document.querySelector("#goal-price").value),
    saved: Number(document.querySelector("#goal-saved").value),
    category: document.querySelector("#goal-category").value,
    mode: document.querySelector("#goal-mode").value,
    targetMonths: document.querySelector("#goal-mode").value === "deadline" ? Number(document.querySelector("#goal-months").value) : null
  };
  const shortfall = Math.max(0, goal.price - goal.saved);
  const plannedMonthly = Number(document.querySelector("#goal-monthly").value);
  goal.monthly = goal.mode === "deadline" && shortfall > 0
    ? Math.ceil(shortfall / goal.targetMonths)
    : goal.mode === "monthly" ? plannedMonthly : 0;
  if (!goal.title || !Number.isFinite(goal.price) || goal.price <= 0 || !Number.isFinite(goal.saved) || goal.saved < 0
    || (goal.mode === "deadline" && (!Number.isInteger(goal.targetMonths) || goal.targetMonths < 1 || goal.targetMonths > 600))
    || (shortfall > 0 && (!Number.isFinite(goal.monthly) || goal.monthly <= 0))) return;
  data.goals = id ? data.goals.map((item) => item.id === id ? goal : item) : [goal, ...data.goals];
  persist(true);
  renderAll();
  document.querySelector("#goal-dialog").close();
  showToast(id ? "Target berhasil diperbarui." : "Target tabungan berhasil dibuat.");
});
document.querySelector("#transaction-search").addEventListener("input", renderTransactions);
document.querySelectorAll(".filter-tab").forEach((button) => button.addEventListener("click", () => {
  activeFilter = button.dataset.filter;
  document.querySelectorAll(".filter-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
  renderTransactions();
}));
document.querySelector("#clear-transaction-filters").addEventListener("click", () => {
  document.querySelector("#transaction-search").value = "";
  document.querySelector("#filter-category").value = "";
  document.querySelector("#filter-wallet").value = "";
  document.querySelector("#filter-date-from").value = "";
  document.querySelector("#filter-date-to").value = "";
  document.querySelector("#filter-amount-min").value = "";
  document.querySelector("#filter-amount-max").value = "";
  document.querySelector(".advanced-filters").open = false;
  renderTransactions();
});
document.querySelector("#export-data").addEventListener("click", exportCSV);
document.addEventListener("click", (event) => {
  const editTransaction = event.target.closest("[data-edit-transaction]");
  const deleteTransaction = event.target.closest("[data-delete-transaction]");
  const editGoal = event.target.closest("[data-edit-goal]");
  const deleteGoal = event.target.closest("[data-delete-goal]");
  const editBudget = event.target.closest("[data-edit-budget]");
  const deleteBudget = event.target.closest("[data-delete-budget]");
  const editWallet = event.target.closest("[data-edit-wallet]");
  const deleteWallet = event.target.closest("[data-delete-wallet]");
  const deleteRecurring = event.target.closest("[data-delete-recurring]");
  if (editTransaction) {
    const transaction = data.transactions.find((item) => item.id === editTransaction.dataset.editTransaction);
    if (transaction) openTransactionForm(transaction);
  } else if (deleteTransaction) {
    data.transactions = data.transactions.filter((item) => item.id !== deleteTransaction.dataset.deleteTransaction);
    persist(true);
    renderAll();
    showToast("Transaksi berhasil dihapus.");
  } else if (editGoal) {
    const goal = data.goals.find((item) => item.id === editGoal.dataset.editGoal);
    if (goal) openGoalForm(goal);
  } else if (deleteGoal) {
    data.goals = data.goals.filter((item) => item.id !== deleteGoal.dataset.deleteGoal);
    persist(true);
    renderAll();
    showToast("Target berhasil dihapus.");
  } else if (editBudget) {
    const budget = data.budgets.find((item) => item.id === editBudget.dataset.editBudget);
    if (budget) openBudgetForm(budget);
  } else if (deleteBudget) {
    data.budgets = data.budgets.filter((item) => item.id !== deleteBudget.dataset.deleteBudget);
    persist(true);
    renderAll();
    showToast("Anggaran berhasil dihapus.");
  } else if (editWallet) {
    const wallet = data.wallets.find((item) => item.id === editWallet.dataset.editWallet);
    if (wallet) openWalletForm(wallet);
  } else if (deleteWallet) {
    const wallet = data.wallets.find((item) => item.id === deleteWallet.dataset.deleteWallet);
    if (!wallet) return;
    if (data.wallets.length <= 1) {
      showToast("SIDOE harus memiliki setidaknya satu dompet.");
      return;
    }
    const fallback = data.wallets.find((item) => item.id !== wallet.id);
    const hasTransactions = data.transactions.some((item) => item.walletId === wallet.id);
    if (hasTransactions && !window.confirm(`Pindahkan transaksi dari ${wallet.name} ke ${fallback.name}, lalu hapus dompet?`)) return;
    data.transactions.forEach((item) => {
      if (item.walletId === wallet.id) item.walletId = fallback.id;
    });
    data.recurring.forEach((item) => {
      if (item.walletId === wallet.id) item.walletId = fallback.id;
    });
    data.wallets = data.wallets.filter((item) => item.id !== wallet.id);
    persist(true);
    renderAll();
    showToast("Dompet berhasil dihapus.");
  } else if (deleteRecurring) {
    data.recurring = data.recurring.filter((item) => item.id !== deleteRecurring.dataset.deleteRecurring);
    persist(true);
    renderAll();
    showToast("Jadwal transaksi rutin berhasil dihapus.");
  }
});

try {
  processDueRecurring();
} catch (error) {
  console.error("Pemrosesan transaksi rutin gagal.", error);
  showToast(error.message);
}
renderAll();
