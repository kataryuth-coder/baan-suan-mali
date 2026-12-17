// บ้านสวนมะลิ — Cross-Platform Offline-First PWA & Cloud Sync App Controller

import {
  MYSQL_PHPMYADMIN_SQL,
  ensureTemporal,
  getTodayPlainDate,
  parsePlainDate,
  formatThaiDate,
  formatBaht,
  getPeriodRange,
  shiftPeriodDate,
  isDateInRange,
  buildChartBuckets,
  loadTransactions,
  saveTransactions,
  loadCategories,
  saveCategories,
  resetCategories,
  loadSyncConfig,
  saveSyncConfig,
  syncWithMySqlApi,
  createSampleTransactions,
} from './store.js';
import { renderDonutBreakdown, renderSummaryChart } from './charts.js';

const state = {
  transactions: [],
  categories: { income: [], expense: [] },
  categoriesUpdatedAt: Date.now(),
  syncConfig: { apiUrl: './api/sync.php', apiKey: '', shopCode: 'baansuanmali', lastSyncedAt: null },
  isSyncing: false,
  deferredInstallPrompt: null,
  activeView: 'home',   // 'home' | 'summary' | 'records' | 'settings'
  period: 'weekly',     // 'daily' | 'weekly' | 'monthly'
  refDate: null,        // Temporal.PlainDate
  donutType: 'expense', // 'expense' | 'income'
  catMgrType: 'expense',
  searchQuery: '',
  recordsFilter: 'all', // 'all' | 'income' | 'expense' | 'backdated'
  showAllTime: false,
  heroCollapsed: false,
  pendingConfirmAction: null,
};

const els = {
  navItems: [...document.querySelectorAll('[data-view]')],
  views: {
    home: document.getElementById('view-home'),
    summary: document.getElementById('view-summary'),
    records: document.getElementById('view-records'),
    settings: document.getElementById('view-settings'),
  },
  periodStrip: document.getElementById('periodStrip'),
  periodTabs: [...document.querySelectorAll('.period-tabs .tab-pill')],
  btnPrevPeriod: document.getElementById('btnPrevPeriod'),
  btnNextPeriod: document.getElementById('btnNextPeriod'),
  btnToday: document.getElementById('btnToday'),
  periodLabel: document.getElementById('periodLabel'),
  quickDateJump: document.getElementById('quickDateJump'),
  globalSearchInput: document.getElementById('globalSearchInput'),

  // Home elements
  networkStatusBadge: document.getElementById('networkStatusBadge'),
  todayStatusText: document.getElementById('todayStatusText'),
  journalSub: document.getElementById('journalSub'),
  btnToggleHero: document.getElementById('btnToggleHero'),
  journalHeroBody: document.getElementById('journalHeroBody'),
  glassLatestLabel: document.getElementById('glassLatestLabel'),
  glassLatestAmount: document.getElementById('glassLatestAmount'),
  glassNetAmount: document.getElementById('glassNetAmount'),

  homeKpiIncome: document.getElementById('homeKpiIncome'),
  homeKpiIncomeCount: document.getElementById('homeKpiIncomeCount'),
  homeKpiExpense: document.getElementById('homeKpiExpense'),
  homeKpiExpenseCount: document.getElementById('homeKpiExpenseCount'),
  homeKpiBalance: document.getElementById('homeKpiBalance'),
  homeKpiMargin: document.getElementById('homeKpiMargin'),
  homeRecentList: document.getElementById('homeRecentList'),
  homeDonutContainer: document.getElementById('homeDonutContainer'),
  homeBarTitle: document.getElementById('homeBarTitle'),
  homeBarContainer: document.getElementById('homeBarContainer'),

  // Summary elements
  sumKpiIncome: document.getElementById('sumKpiIncome'),
  sumKpiIncomeCount: document.getElementById('sumKpiIncomeCount'),
  sumKpiExpense: document.getElementById('sumKpiExpense'),
  sumKpiExpenseCount: document.getElementById('sumKpiExpenseCount'),
  sumKpiBalance: document.getElementById('sumKpiBalance'),
  sumKpiMargin: document.getElementById('sumKpiMargin'),
  sumBarTitle: document.getElementById('sumBarTitle'),
  sumBarSubtitle: document.getElementById('sumBarSubtitle'),
  sumBarContainer: document.getElementById('sumBarContainer'),
  sumDonutContainer: document.getElementById('sumDonutContainer'),
  donutSwitchBtns: [...document.querySelectorAll('[data-donut-type]')],

  // Records elements
  filterChips: [...document.querySelectorAll('[data-filter-type]')],
  countAll: document.getElementById('countAll'),
  countIncome: document.getElementById('countIncome'),
  countExpense: document.getElementById('countExpense'),
  countBackdated: document.getElementById('countBackdated'),
  chkAllTime: document.getElementById('chkAllTime'),
  recordsFullList: document.getElementById('recordsFullList'),

  // Settings: PWA, Categories, Cloud Sync, Backup
  btnInstallPwa: document.getElementById('btnInstallPwa'),
  pwaInstallHint: document.getElementById('pwaInstallHint'),
  catMgrBtns: [...document.querySelectorAll('[data-cat-mgr-type]')],
  addCategoryForm: document.getElementById('addCategoryForm'),
  newCategoryInput: document.getElementById('newCategoryInput'),
  categoryManagerList: document.getElementById('categoryManagerList'),
  btnResetCategories: document.getElementById('btnResetCategories'),

  syncStatusPill: document.getElementById('syncStatusPill'),
  syncConfigForm: document.getElementById('syncConfigForm'),
  syncUrl: document.getElementById('syncUrl'),
  syncShopCode: document.getElementById('syncShopCode'),
  syncAnonKey: document.getElementById('syncAnonKey'),
  btnDownloadSql: document.getElementById('btnDownloadSql'),
  btnCopySyncSql: document.getElementById('btnCopySyncSql'),

  btnTopExport: document.getElementById('btnTopExport'),
  btnHomeSyncCloud: document.getElementById('btnHomeSyncCloud'),
  btnExportAllCsv: document.getElementById('btnExportAllCsv'),
  btnExportJson: document.getElementById('btnExportJson'),
  inputImportJson: document.getElementById('inputImportJson'),
  btnSeedDemo: document.getElementById('btnSeedDemo'),
  btnClearAll: document.getElementById('btnClearAll'),

  // Dialogs
  txDialog: document.getElementById('transactionDialog'),
  txDialogTitle: document.getElementById('txDialogTitle'),
  btnCloseTxDialog: document.getElementById('btnCloseTxDialog'),
  btnCancelTx: document.getElementById('btnCancelTx'),
  txForm: document.getElementById('transactionForm'),
  txId: document.getElementById('txId'),
  txTypeRadios: [...document.querySelectorAll('input[name="txType"]')],
  txAmount: document.getElementById('txAmount'),
  txDate: document.getElementById('txDate'),
  backdateHint: document.getElementById('backdateHint'),
  txCategory: document.getElementById('txCategory'),
  txPayment: document.getElementById('txPayment'),
  txNote: document.getElementById('txNote'),
  btnSubmitTx: document.getElementById('btnSubmitTx'),

  confirmDialog: document.getElementById('confirmDialog'),
  confirmTitle: document.getElementById('confirmTitle'),
  confirmMessage: document.getElementById('confirmMessage'),
  btnConfirmAction: document.getElementById('btnConfirmAction'),

  toastContainer: document.getElementById('toastContainer'),
};

async function init() {
  await ensureTemporal();
  registerServiceWorker();
  setupDialogLightDismissFallback();

  state.refDate = getTodayPlainDate();
  state.categories = loadCategories();
  state.syncConfig = loadSyncConfig();

  const saved = loadTransactions();
  if (saved === null) {
    state.transactions = createSampleTransactions();
    saveTransactions(state.transactions);
  } else {
    state.transactions = saved;
  }

  hydrateSyncForm();
  bindEvents();
  syncPeriodTabs();
  updateNetworkStatus();
  switchView('home');
  renderAll();

  // Auto-sync on startup if configured and online
  if (isCloudConfigured() && navigator.onLine) {
    runCloudSync({ silent: true });
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    els.btnInstallPwa.textContent = 'ติดตั้งแอปทันที';
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    els.pwaInstallHint.textContent = 'ติดตั้งแอปบ้านสวนมะลิบนอุปกรณ์นี้เรียบร้อยแล้ว';
    els.btnInstallPwa.textContent = 'ติดตั้งแล้ว ✓';
    showToast('ติดตั้งแอปบ้านสวนมะลิเรียบร้อยแล้ว');
  });
}

function setupDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;

  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) dialog.close();
      pressedOutside = false;
    });
  }
}

function bindEvents() {
  window.addEventListener('online', () => {
    updateNetworkStatus();
    if (isCloudConfigured()) runCloudSync({ silent: true });
  });
  window.addEventListener('offline', updateNetworkStatus);

  // Cross-platform navigation
  els.navItems.forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('[data-jump-view]');
    if (jumpBtn) {
      switchView(jumpBtn.dataset.jumpView);
      return;
    }

    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.action;
      if (action === 'add-income') openTransactionDialog({ type: 'income' });
      else if (action === 'add-expense') openTransactionDialog({ type: 'expense' });
      else if (action === 'add-backdate') {
        const yesterday = getTodayPlainDate().subtract({ days: 1 }).toString();
        openTransactionDialog({ type: 'expense', defaultDate: yesterday, isBackdateMode: true });
      }
      return;
    }

    const editBtn = e.target.closest('[data-edit-id]');
    if (editBtn) {
      const tx = getActiveTransactions().find((t) => t.id === editBtn.dataset.editId);
      if (tx) openTransactionDialog({ editingTx: tx });
      return;
    }

    const delBtn = e.target.closest('[data-delete-id]');
    if (delBtn) {
      const tx = getActiveTransactions().find((t) => t.id === delBtn.dataset.deleteId);
      if (tx) requestDeleteTransaction(tx);
      return;
    }

    const delCatBtn = e.target.closest('[data-remove-cat]');
    if (delCatBtn) {
      removeCustomCategory(delCatBtn.dataset.removeCat);
    }
  });

  // Period tabs with keyboard navigation
  els.periodTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectPeriod(tab.dataset.period));
    tab.addEventListener('keydown', (e) => {
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (index + 1) % els.periodTabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + els.periodTabs.length) % els.periodTabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = els.periodTabs.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        const nextTab = els.periodTabs[nextIdx];
        nextTab.focus();
        selectPeriod(nextTab.dataset.period);
      }
    });
  });

  els.btnPrevPeriod.addEventListener('click', () => {
    state.refDate = shiftPeriodDate(state.period, state.refDate, -1);
    renderAll();
  });

  els.btnNextPeriod.addEventListener('click', () => {
    state.refDate = shiftPeriodDate(state.period, state.refDate, 1);
    renderAll();
  });

  els.btnToday.addEventListener('click', () => {
    state.refDate = getTodayPlainDate();
    renderAll();
  });

  els.quickDateJump.addEventListener('change', (e) => {
    if (e.target.value) {
      state.refDate = parsePlainDate(e.target.value);
      renderAll();
    }
  });

  els.globalSearchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderAll();
  });

  // Collapsible Mascot Journal Card
  els.btnToggleHero.addEventListener('click', () => {
    state.heroCollapsed = !state.heroCollapsed;
    els.journalHeroBody.hidden = state.heroCollapsed;
    els.btnToggleHero.setAttribute('aria-expanded', String(!state.heroCollapsed));
    els.btnToggleHero.innerHTML = state.heroCollapsed ? '<span>ขยาย ▼</span>' : '<span>ย่อ ▲</span>';
  });

  // Donut toggle
  els.donutSwitchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.donutType = btn.dataset.donutType;
      els.donutSwitchBtns.forEach((b) =>
        b.classList.toggle('active', b.dataset.donutType === state.donutType)
      );
      renderAll();
    });
  });

  // Records filters
  els.filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      state.recordsFilter = chip.dataset.filterType;
      els.filterChips.forEach((c) => c.classList.toggle('active', c === chip));
      renderRecordsView();
    });
  });

  els.chkAllTime.addEventListener('change', (e) => {
    state.showAllTime = e.target.checked;
    renderRecordsView();
  });

  // PWA Install Button
  els.btnInstallPwa.addEventListener('click', async () => {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
    } else {
      showToast('บน iOS: กดปุ่ม แชร์ (Share) แล้วเลือก "เพิ่มไปยังหน้าจอโฮม" / บน Chrome กดไอคอนติดตั้งที่แถบ URL');
    }
  });

  // Custom Category Manager
  els.catMgrBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.catMgrType = btn.dataset.catMgrType;
      els.catMgrBtns.forEach((b) =>
        b.classList.toggle('active', b.dataset.catMgrType === state.catMgrType)
      );
      renderCategoryManager();
    });
  });

  els.addCategoryForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.newCategoryInput.value.trim();
    if (!name) return;
    const list = state.categories[state.catMgrType];
    if (list.includes(name)) {
      showToast('มีหมวดหมู่นี้อยู่แล้ว');
      return;
    }
    list.push(name);
    state.categoriesUpdatedAt = Date.now();
    saveCategories(state.categories);
    els.newCategoryInput.value = '';
    renderCategoryManager();
    if (isCloudConfigured() && navigator.onLine) runCloudSync({ silent: true });
    showToast(`เพิ่มหมวดหมู่ "${name}" เรียบร้อยแล้ว`);
  });

  els.btnResetCategories.addEventListener('click', () => {
    openConfirmDialog({
      title: 'คืนค่าหมวดหมู่เริ่มต้น',
      message: 'ต้องการคืนค่ารายชื่อหมวดหมู่รายรับ–รายจ่ายกลับเป็นค่าเริ่มต้นใช่หรือไม่?',
      confirmLabel: 'คืนค่าเริ่มต้น',
      onConfirm: () => {
        state.categories = resetCategories();
        renderCategoryManager();
        showToast('คืนค่าหมวดหมู่เริ่มต้นเรียบร้อยแล้ว');
      },
    });
  });

  // MySQL / phpMyAdmin Sync
  els.btnHomeSyncCloud.addEventListener('click', () => {
    if (!isCloudConfigured()) {
      switchView('settings');
      els.syncUrl.focus();
      showToast('กรุณากรอก URL ของ PHP API เพื่อซิงค์ฐานข้อมูล MySQL');
      return;
    }
    runCloudSync({ silent: false });
  });

  els.syncConfigForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.syncConfig = {
      ...state.syncConfig,
      apiUrl: els.syncUrl.value.trim() || './api/sync.php',
      apiKey: els.syncAnonKey.value.trim(),
      shopCode: els.syncShopCode.value.trim() || 'baansuanmali',
    };
    saveSyncConfig(state.syncConfig);
    runCloudSync({ silent: false });
  });

  els.btnDownloadSql.addEventListener('click', () => {
    const blob = new Blob([MYSQL_PHPMYADMIN_SQL], { type: 'application/sql;charset=utf-8;' });
    downloadBlob(blob, 'baansuanmali.sql');
    showToast('ดาวน์โหลดไฟล์ baansuanmali.sql แล้ว นำไป Import ใน phpMyAdmin ได้เลย');
  });

  els.btnCopySyncSql.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(MYSQL_PHPMYADMIN_SQL);
      showToast('คัดลอกคำสั่ง SQL แล้ว นำไปวางในแท็บ SQL ของ phpMyAdmin ได้เลย');
    } catch {
      showToast('ไม่สามารถคัดลอกอัตโนมัติได้');
    }
  });

  // Modal controls
  els.btnCloseTxDialog.addEventListener('click', () => els.txDialog.close());
  els.btnCancelTx.addEventListener('click', () => els.txDialog.close());

  els.txTypeRadios.forEach((radio) => {
    radio.addEventListener('change', () => populateCategoryOptions(radio.value));
  });

  els.txDate.addEventListener('change', updateBackdateHint);
  els.txForm.addEventListener('submit', handleSaveTransaction);

  els.confirmDialog.addEventListener('close', () => {
    const choice = els.confirmDialog.returnValue;
    els.confirmDialog.returnValue = '';
    if (choice === 'confirm' && typeof state.pendingConfirmAction === 'function') {
      state.pendingConfirmAction();
    }
    state.pendingConfirmAction = null;
  });

  // Export & JSON Backup/Import
  els.btnTopExport.addEventListener('click', () => exportCsv(getPeriodTransactions(), state.period));
  els.btnExportAllCsv.addEventListener('click', () => exportCsv(getActiveTransactions(), 'all'));
  els.btnExportJson.addEventListener('click', exportJsonBackup);
  els.inputImportJson.addEventListener('change', handleImportJson);

  els.btnSeedDemo.addEventListener('click', () => {
    state.transactions = createSampleTransactions();
    saveTransactions(state.transactions);
    state.refDate = getTodayPlainDate();
    renderAll();
    showToast('โหลดข้อมูลตัวอย่างบ้านสวนมะลิเรียบร้อยแล้ว');
  });

  els.btnClearAll.addEventListener('click', () => {
    openConfirmDialog({
      title: 'ล้างข้อมูลทั้งหมด',
      message: 'ต้องการลบรายการรายรับ–รายจ่ายทั้งหมดออกจากระบบใช่หรือไม่? การลบไม่สามารถย้อนกลับได้',
      confirmLabel: 'ล้างข้อมูล',
      onConfirm: () => {
        const now = Date.now();
        state.transactions = isCloudConfigured()
          ? state.transactions.map((t) => ({ ...t, deleted: true, updatedAt: now }))
          : [];
        saveTransactions(state.transactions);
        renderAll();
        if (isCloudConfigured() && navigator.onLine) runCloudSync({ silent: true });
        showToast('ล้างข้อมูลทั้งหมดเรียบร้อยแล้ว');
      },
    });
  });
}

function isCloudConfigured() {
  return Boolean(state.syncConfig.apiUrl);
}

function hydrateSyncForm() {
  els.syncUrl.value = state.syncConfig.apiUrl || './api/sync.php';
  els.syncAnonKey.value = state.syncConfig.apiKey || '';
  els.syncShopCode.value = state.syncConfig.shopCode || 'baansuanmali';
  updateSyncUi();
}

function updateNetworkStatus() {
  if (!navigator.onLine) {
    els.networkStatusBadge.textContent = 'ออฟไลน์';
    els.networkStatusBadge.classList.add('is-offline');
    els.networkStatusBadge.classList.remove('is-synced');
  } else if (isCloudConfigured() && state.syncConfig.lastSyncedAt) {
    els.networkStatusBadge.textContent = 'ซิงค์ MySQL แล้ว';
    els.networkStatusBadge.classList.remove('is-offline');
    els.networkStatusBadge.classList.add('is-synced');
  } else {
    els.networkStatusBadge.textContent = 'พร้อมบันทึก';
    els.networkStatusBadge.classList.remove('is-offline', 'is-synced');
  }
}

function updateSyncUi() {
  if (!isCloudConfigured()) {
    els.syncStatusPill.textContent = 'ยังไม่ตั้งค่า URL';
    els.syncStatusPill.classList.remove('is-synced');
  } else if (state.isSyncing) {
    els.syncStatusPill.textContent = 'กำลังซิงค์...';
  } else if (state.syncConfig.lastSyncedAt) {
    const timeStr = new Date(state.syncConfig.lastSyncedAt).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
    els.syncStatusPill.textContent = `ซิงค์ MySQL แล้ว (${timeStr})`;
    els.syncStatusPill.classList.add('is-synced');
  } else {
    els.syncStatusPill.textContent = 'พร้อมเชื่อมต่อ';
  }
  updateNetworkStatus();
}

async function runCloudSync({ silent = false } = {}) {
  if (!isCloudConfigured() || state.isSyncing) return;
  if (!navigator.onLine) {
    if (!silent) showToast('ขณะนี้ออฟไลน์ ข้อมูลถูกเก็บในเครื่องและจะซิงค์เมื่อต่อเน็ต');
    return;
  }

  state.isSyncing = true;
  updateSyncUi();
  try {
    const result = await syncWithMySqlApi(
      state.syncConfig,
      state.transactions,
      state.categories,
      state.categoriesUpdatedAt
    );
    state.transactions = result.transactions;
    state.categories = result.categories;
    saveTransactions(state.transactions);
    saveCategories(state.categories);
    state.syncConfig.lastSyncedAt = Date.now();
    saveSyncConfig(state.syncConfig);
    renderAll();
    if (!silent) showToast('ซิงค์ฐานข้อมูล MySQL (phpMyAdmin) เรียบร้อยแล้ว');
  } catch (err) {
    if (!silent) showToast(err.message || 'ซิงค์ MySQL ไม่สำเร็จ กรุณาตรวจสอบ api/config.php');
  } finally {
    state.isSyncing = false;
    updateSyncUi();
  }
}

function removeCustomCategory(catName) {
  const list = state.categories[state.catMgrType];
  if (list.length <= 1) {
    showToast('ต้องมีหมวดหมู่อย่างน้อย 1 หมวดหมู่');
    return;
  }
  state.categories[state.catMgrType] = list.filter((c) => c !== catName);
  state.categoriesUpdatedAt = Date.now();
  saveCategories(state.categories);
  renderCategoryManager();
  if (isCloudConfigured() && navigator.onLine) runCloudSync({ silent: true });
  showToast(`ลบหมวดหมู่ "${catName}" แล้ว`);
}

function renderCategoryManager() {
  const list = state.categories[state.catMgrType] || [];
  els.categoryManagerList.innerHTML = list
    .map(
      (cat) => `
      <span class="cat-manage-chip">
        <span>${escapeHtml(cat)}</span>
        <button type="button" class="cat-del-btn" data-remove-cat="${escapeHtml(cat)}" aria-label="ลบหมวดหมู่ ${escapeHtml(cat)}">×</button>
      </span>
    `
    )
    .join('');
}

function switchView(viewName) {
  state.activeView = viewName;
  Object.entries(els.views).forEach(([key, section]) => {
    section.hidden = key !== viewName;
  });

  els.navItems.forEach((btn) => {
    const isActive = btn.dataset.view === viewName;
    btn.classList.toggle('active', isActive);
    if (isActive) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  els.periodStrip.hidden = viewName === 'settings';
  if (viewName === 'settings') renderCategoryManager();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function selectPeriod(period) {
  state.period = period;
  syncPeriodTabs();
  renderAll();
}

function syncPeriodTabs() {
  els.periodTabs.forEach((tab) => {
    const selected = tab.dataset.period === state.period;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });

  const todayLabels = { daily: 'วันนี้', weekly: 'สัปดาห์นี้', monthly: 'เดือนนี้' };
  els.btnToday.textContent = todayLabels[state.period];
}

function getActiveTransactions() {
  return state.transactions.filter((tx) => !tx.deleted);
}

function sortByDateDesc(list) {
  return [...list].sort((a, b) =>
    Temporal.PlainDate.compare(parsePlainDate(b.date), parsePlainDate(a.date))
  );
}

function getPeriodTransactions() {
  const { start, end } = getPeriodRange(state.period, state.refDate);
  return sortByDateDesc(
    getActiveTransactions().filter((tx) => isDateInRange(tx.date, start, end))
  );
}

function applySearch(list) {
  if (!state.searchQuery) return list;
  return list.filter((tx) => {
    const hay = `${tx.category} ${tx.note || ''} ${tx.payment || ''} ${tx.date}`.toLowerCase();
    return hay.includes(state.searchQuery);
  });
}

function renderAll() {
  const { label } = getPeriodRange(state.period, state.refDate);
  els.periodLabel.textContent = label;
  els.quickDateJump.value = state.refDate.toString();

  const activeTxs = getActiveTransactions();
  const periodTxs = getPeriodTransactions();
  const todayIso = getTodayPlainDate().toString();
  const todayCount = activeTxs.filter((t) => t.date === todayIso).length;

  els.todayStatusText.textContent =
    todayCount > 0 ? `วันนี้บันทึกแล้ว ${todayCount} รายการ` : 'วันนี้ยังไม่มีรายการบันทึก';
  els.journalSub.textContent = `บันทึกแล้ว ${activeTxs.length} รายการ • สรุปอัตโนมัติ`;

  let totalIncome = 0;
  let incomeCount = 0;
  let totalExpense = 0;
  let expenseCount = 0;
  for (const tx of periodTxs) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      incomeCount++;
    } else {
      totalExpense += tx.amount;
      expenseCount++;
    }
  }
  const balance = totalIncome - totalExpense;
  const margin = totalIncome > 0 ? Math.round((balance / totalIncome) * 100) : 0;
  const balanceText = `${balance < 0 ? '-' : ''}${formatBaht(Math.abs(balance))}`;
  const marginText =
    totalIncome > 0
      ? `อัตรากำไรสุทธิ ${margin}%`
      : balance < 0
      ? 'ยังไม่มีรายรับในช่วงนี้'
      : 'ยังไม่มีความเคลื่อนไหว';

  const latestTx = periodTxs[0] || sortByDateDesc(activeTxs)[0];
  if (latestTx) {
    els.glassLatestLabel.textContent = latestTx.category;
    els.glassLatestAmount.textContent = `${latestTx.type === 'income' ? '+' : '-'}${formatBaht(latestTx.amount)}`;
  } else {
    els.glassLatestLabel.textContent = 'ยังไม่มีรายการ';
    els.glassLatestAmount.textContent = '฿0.00';
  }
  els.glassNetAmount.textContent = balanceText;
  els.glassNetAmount.classList.toggle('is-negative', balance < 0);
  els.glassNetAmount.classList.toggle('is-accent', balance >= 0);

  const kpiTargets = [
    [els.homeKpiIncome, els.homeKpiIncomeCount, els.homeKpiExpense, els.homeKpiExpenseCount, els.homeKpiBalance, els.homeKpiMargin],
    [els.sumKpiIncome, els.sumKpiIncomeCount, els.sumKpiExpense, els.sumKpiExpenseCount, els.sumKpiBalance, els.sumKpiMargin],
  ];
  for (const [incEl, incCnt, expEl, expCnt, balEl, marEl] of kpiTargets) {
    incEl.textContent = formatBaht(totalIncome);
    incCnt.textContent = `${incomeCount} รายการ`;
    expEl.textContent = formatBaht(totalExpense);
    expCnt.textContent = `${expenseCount} รายการ`;
    balEl.textContent = balanceText;
    balEl.classList.toggle('is-negative', balance < 0);
    marEl.textContent = marginText;
  }

  const chartTitles = {
    daily: ['กราฟสรุปรายรับ–รายจ่ายประจำวัน', `ข้อมูลวันที่ ${label}`],
    weekly: ['กราฟเปรียบเทียบรายสัปดาห์', `เปรียบเทียบรายวัน (${label})`],
    monthly: ['กราฟเปรียบเทียบรายเดือน', `สรุปรายสัปดาห์ประจำเดือน ${label}`],
  };
  els.homeBarTitle.textContent = chartTitles[state.period][0];
  els.sumBarTitle.textContent = chartTitles[state.period][0];
  els.sumBarSubtitle.textContent = chartTitles[state.period][1];

  const buckets = buildChartBuckets(state.period, state.refDate, periodTxs);
  renderDonutBreakdown(els.homeDonutContainer, periodTxs, state.donutType);
  renderDonutBreakdown(els.sumDonutContainer, periodTxs, state.donutType);
  renderSummaryChart(els.homeBarContainer, buckets);
  renderSummaryChart(els.sumBarContainer, buckets);

  renderTransactionCards(els.homeRecentList, applySearch(periodTxs).slice(0, 6));
  renderRecordsView(periodTxs);
  renderCategoryManager();
}

function renderRecordsView(prePeriodTxs) {
  const baseList = state.showAllTime
    ? sortByDateDesc(getActiveTransactions())
    : prePeriodTxs || getPeriodTransactions();

  const searched = applySearch(baseList);

  els.countAll.textContent = searched.length;
  els.countIncome.textContent = searched.filter((t) => t.type === 'income').length;
  els.countExpense.textContent = searched.filter((t) => t.type === 'expense').length;
  els.countBackdated.textContent = searched.filter((t) => t.backdated).length;

  const filtered = searched.filter((tx) => {
    if (state.recordsFilter === 'income') return tx.type === 'income';
    if (state.recordsFilter === 'expense') return tx.type === 'expense';
    if (state.recordsFilter === 'backdated') return Boolean(tx.backdated);
    return true;
  });

  renderTransactionCards(els.recordsFullList, filtered);
}

function renderTransactionCards(container, list) {
  if (list.length === 0) {
    container.innerHTML = `
      <div class="empty-card">
        <h3>ยังไม่มีรายการในช่วงเวลานี้</h3>
        <p>เริ่มบันทึกรายรับ–รายจ่ายประจำวัน หรือลงรายการย้อนหลังได้เลย</p>
        <div class="empty-btns">
          <button type="button" class="pill-btn pill-primary pill-sm" data-action="add-income">+ เพิ่มรายรับ</button>
          <button type="button" class="pill-btn pill-white pill-sm" data-action="add-expense">– เพิ่มรายจ่าย</button>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = list
    .map((tx) => {
      const isIncome = tx.type === 'income';
      const circleClass = isIncome ? 'tx-circle-income' : 'tx-circle-expense';
      const amountClass = isIncome ? 'tx-amount-income' : 'tx-amount-expense';
      const symbol = isIncome ? '+' : '–';
      const sign = isIncome ? '+' : '-';
      const titleText = tx.note ? tx.note : tx.category;
      const backdateBadge = tx.backdated
        ? `<span class="tx-backdate-pill">ย้อนหลัง</span>`
        : '';

      return `
        <article class="tx-card">
          <div class="tx-card-left">
            <div class="tx-circle-badge ${circleClass}" aria-hidden="true">${symbol}</div>
            <div class="tx-info">
              <div class="tx-title">
                <span>${escapeHtml(titleText)}</span>
                ${backdateBadge}
              </div>
              <div class="tx-meta">
                <span>${escapeHtml(formatThaiDate(tx.date))}</span>
                <span>•</span>
                <span>${escapeHtml(tx.payment || 'เงินสด')}</span>
                <span class="tx-cat-pill">${escapeHtml(tx.category)}</span>
              </div>
            </div>
          </div>

          <div class="tx-card-right">
            <div class="tx-amount ${amountClass}">${sign}${formatBaht(tx.amount)}</div>
            <div class="tx-inline-actions">
              <button type="button" class="mini-action" data-edit-id="${tx.id}">แก้ไข</button>
              <button type="button" class="mini-action mini-action-del" data-delete-id="${tx.id}">ลบ</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function openTransactionDialog({ type = 'income', editingTx = null, defaultDate = null, isBackdateMode = false } = {}) {
  const todayIso = getTodayPlainDate().toString();

  if (editingTx) {
    els.txDialogTitle.textContent = 'แก้ไขรายการ';
    els.btnSubmitTx.textContent = 'บันทึกการแก้ไข';
    els.txId.value = editingTx.id;
    setSelectedType(editingTx.type);
    populateCategoryOptions(editingTx.type, editingTx.category);
    els.txAmount.value = editingTx.amount;
    els.txDate.value = editingTx.date;
    els.txPayment.value = editingTx.payment || 'เงินสด';
    els.txNote.value = editingTx.note || '';
  } else {
    els.txDialogTitle.textContent = isBackdateMode
      ? 'ลงรายการย้อนหลัง'
      : type === 'income'
      ? 'เพิ่มรายรับประจำวัน'
      : 'เพิ่มรายจ่ายประจำวัน';
    els.btnSubmitTx.textContent = 'บันทึกรายการ';
    els.txId.value = '';
    setSelectedType(type);
    populateCategoryOptions(type);
    els.txAmount.value = '';
    els.txDate.value = defaultDate || todayIso;
    els.txPayment.value = 'เงินสด';
    els.txNote.value = '';
  }

  updateBackdateHint();
  els.txDialog.showModal();
}

function setSelectedType(type) {
  els.txTypeRadios.forEach((r) => {
    r.checked = r.value === type;
  });
}

function getSelectedType() {
  return els.txTypeRadios.find((r) => r.checked)?.value || 'income';
}

function populateCategoryOptions(type, selectedValue = '') {
  const baseList = state.categories[type] || [];
  const options = selectedValue && !baseList.includes(selectedValue)
    ? [selectedValue, ...baseList]
    : baseList;

  els.txCategory.innerHTML = options
    .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
    .join('');
  if (selectedValue) els.txCategory.value = selectedValue;
}

function updateBackdateHint() {
  if (!els.txDate.value) return;
  const picked = parsePlainDate(els.txDate.value);
  const today = getTodayPlainDate();
  if (Temporal.PlainDate.compare(picked, today) < 0) {
    els.backdateHint.textContent = 'ระบบจะติดป้าย "ย้อนหลัง" และคำนวณสรุปตามวันที่เลือกให้อัตโนมัติ';
    els.backdateHint.classList.add('is-backdated');
  } else {
    els.backdateHint.textContent = 'สามารถเลือกวันที่ย้อนหลังได้';
    els.backdateHint.classList.remove('is-backdated');
  }
}

function handleSaveTransaction(e) {
  e.preventDefault();
  const amount = parseFloat(els.txAmount.value);
  const dateStr = els.txDate.value;
  if (!amount || amount <= 0 || !dateStr) return;

  const type = getSelectedType();
  const category = els.txCategory.value;
  const payment = els.txPayment.value;
  const note = els.txNote.value.trim();
  const editingId = els.txId.value;
  const isBackdated = Temporal.PlainDate.compare(parsePlainDate(dateStr), getTodayPlainDate()) < 0;
  const now = Date.now();

  if (editingId) {
    const idx = state.transactions.findIndex((t) => t.id === editingId);
    if (idx !== -1) {
      state.transactions[idx] = {
        ...state.transactions[idx],
        type,
        date: dateStr,
        category,
        amount,
        payment,
        note,
        backdated: isBackdated,
        deleted: false,
        updatedAt: now,
      };
      showToast('บันทึกการแก้ไขเรียบร้อยแล้ว');
    }
  } else {
    state.transactions.push({
      id: crypto.randomUUID(),
      type,
      date: dateStr,
      category,
      amount,
      payment,
      note,
      backdated: isBackdated,
      deleted: false,
      updatedAt: now,
    });
    showToast(isBackdated ? 'บันทึกรายการย้อนหลังเรียบร้อยแล้ว' : 'บันทึกรายการเรียบร้อยแล้ว');
  }

  saveTransactions(state.transactions);
  const { start, end } = getPeriodRange(state.period, state.refDate);
  if (!isDateInRange(dateStr, start, end)) {
    state.refDate = parsePlainDate(dateStr);
  }

  els.txDialog.close();
  renderAll();

  if (isCloudConfigured() && navigator.onLine) {
    runCloudSync({ silent: true });
  }
}

function requestDeleteTransaction(tx) {
  const label = tx.type === 'income' ? 'รายรับ' : 'รายจ่าย';
  openConfirmDialog({
    title: 'ยืนยันการลบรายการ',
    message: `ต้องการลบ${label} "${tx.note || tx.category}" จำนวน ${formatBaht(tx.amount)} (${formatThaiDate(tx.date)}) ใช่หรือไม่?`,
    confirmLabel: 'ลบรายการ',
    onConfirm: () => {
      if (isCloudConfigured()) {
        state.transactions = state.transactions.map((t) =>
          t.id === tx.id ? { ...t, deleted: true, updatedAt: Date.now() } : t
        );
      } else {
        state.transactions = state.transactions.filter((t) => t.id !== tx.id);
      }
      saveTransactions(state.transactions);
      renderAll();
      if (isCloudConfigured() && navigator.onLine) runCloudSync({ silent: true });
      showToast('ลบรายการเรียบร้อยแล้ว');
    },
  });
}

function openConfirmDialog({ title, message, confirmLabel, onConfirm }) {
  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  els.btnConfirmAction.textContent = confirmLabel;
  state.pendingConfirmAction = onConfirm;
  els.confirmDialog.showModal();
}

function exportCsv(list, tag) {
  if (!list || list.length === 0) {
    showToast('ไม่มีรายการสำหรับส่งออก');
    return;
  }

  const headers = ['วันที่', 'ประเภท', 'หมวดหมู่', 'รายละเอียด', 'ช่องทางชำระเงิน', 'จำนวนเงิน (บาท)', 'ลงย้อนหลัง'];
  const rows = list.map((tx) => [
    tx.date,
    tx.type === 'income' ? 'รายรับ' : 'รายจ่าย',
    tx.category,
    tx.note || '',
    tx.payment || '',
    tx.amount.toFixed(2),
    tx.backdated ? 'ใช่' : 'ไม่',
  ]);

  const csvLines = [headers, ...rows].map((row) =>
    row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
  );

  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `baansuanmali-${tag}-${state.refDate.toString()}.csv`);
  showToast('ส่งออกไฟล์ CSV เรียบร้อยแล้ว');
}

function exportJsonBackup() {
  const payload = {
    app: 'บ้านสวนมะลิ',
    exportedAt: new Date().toISOString(),
    categories: state.categories,
    transactions: getActiveTransactions(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `baansuanmali-backup-${state.refDate.toString()}.json`);
  showToast('ดาวน์โหลดไฟล์สำรอง JSON เรียบร้อยแล้ว');
}

async function handleImportJson(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const importedTxs = Array.isArray(parsed) ? parsed : parsed.transactions;
    if (!Array.isArray(importedTxs)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');

    state.transactions = importedTxs.map((tx) => ({
      ...tx,
      id: tx.id || crypto.randomUUID(),
      amount: Number(tx.amount) || 0,
      deleted: false,
      updatedAt: tx.updatedAt || Date.now(),
    }));
    saveTransactions(state.transactions);

    if (parsed.categories && parsed.categories.income && parsed.categories.expense) {
      state.categories = parsed.categories;
      saveCategories(state.categories);
    }

    renderAll();
    showToast(`นำเข้าข้อมูลสำเร็จ ${state.transactions.length} รายการ`);
  } catch {
    showToast('ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบไฟล์อีกครั้ง');
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

init();
