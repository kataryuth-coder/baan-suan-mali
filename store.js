// Data store, customizable categories, Temporal.PlainDate helpers, and Supabase Cloud Sync

export const STORAGE_KEY = 'baansuanmali_ledger_v1';
export const CATEGORIES_KEY = 'baansuanmali_categories_v1';
export const SYNC_CONFIG_KEY = 'baansuanmali_sync_v1';

export const DEFAULT_CATEGORIES = {
  income: [
    'ยอดขายหน้าร้าน',
    'ยอดขายออนไลน์ / เดลิเวอรี่',
    'รับชำระลูกหนี้',
    'รายได้จากบริการเสริม',
    'รายรับอื่นๆ',
  ],
  expense: [
    'ค่าวัตถุดิบ / สต็อกสินค้า',
    'ค่าบรรจุภัณฑ์ / อุปกรณ์ร้าน',
    'ค่าน้ำ / ค่าไฟ / อินเทอร์เน็ต',
    'ค่าเช่าร้าน',
    'ค่าแรงพนักงาน',
    'ค่าขนส่ง / เดลิเวอรี่',
    'ค่าการตลาด / โฆษณา',
    'รายจ่ายอื่นๆ',
  ],
};

export const MYSQL_PHPMYADMIN_SQL = `CREATE DATABASE IF NOT EXISTS \`baansuanmali_db\`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE \`baansuanmali_db\`;

CREATE TABLE IF NOT EXISTS \`ledger_entries\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`shop_code\` VARCHAR(64) NOT NULL DEFAULT 'baansuanmali',
  \`type\` ENUM('income', 'expense') NOT NULL,
  \`date\` DATE NOT NULL,
  \`category\` VARCHAR(120) NOT NULL,
  \`amount\` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  \`payment\` VARCHAR(80) DEFAULT 'เงินสด',
  \`note\` TEXT NULL,
  \`backdated\` TINYINT(1) NOT NULL DEFAULT 0,
  \`deleted\` TINYINT(1) NOT NULL DEFAULT 0,
  \`updated_at\` BIGINT NOT NULL,
  PRIMARY KEY (\`id\`),
  INDEX \`idx_shop_date\` (\`shop_code\`, \`date\`),
  INDEX \`idx_shop_deleted\` (\`shop_code\`, \`deleted\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`shop_categories\` (
  \`shop_code\` VARCHAR(64) NOT NULL DEFAULT 'baansuanmali',
  \`categories_json\` LONGTEXT NOT NULL,
  \`updated_at\` BIGINT NOT NULL,
  PRIMARY KEY (\`shop_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`;

const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

const THAI_MONTHS_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const THAI_DAYS_SHORT = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

/**
 * Ensure globalThis.Temporal is available, loading temporal-polyfill only when needed.
 */
export async function ensureTemporal() {
  if (typeof globalThis.Temporal === 'undefined') {
    const mod = await import('https://esm.sh/temporal-polyfill@0.3.0');
    globalThis.Temporal = mod.Temporal;
  }
}

export function getTodayPlainDate() {
  return Temporal.Now.plainDateISO();
}

export function parsePlainDate(isoString) {
  return Temporal.PlainDate.from(isoString);
}

export function formatThaiDate(isoString, includeYear = true) {
  const d = parsePlainDate(isoString);
  const buddhistYear = d.year + 543;
  const monthName = THAI_MONTHS_SHORT[d.month - 1];
  return includeYear ? `${d.day} ${monthName} ${buddhistYear}` : `${d.day} ${monthName}`;
}

export function formatThaiDateFull(plainDate) {
  const buddhistYear = plainDate.year + 543;
  const monthName = THAI_MONTHS_FULL[plainDate.month - 1];
  return `${plainDate.day} ${monthName} ${buddhistYear}`;
}

export function formatThaiMonthYear(plainDate) {
  const buddhistYear = plainDate.year + 543;
  return `${THAI_MONTHS_FULL[plainDate.month - 1]} ${buddhistYear}`;
}

export function formatBaht(amount) {
  const num = Number(amount) || 0;
  return `฿${num.toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactBaht(amount) {
  const num = Number(amount) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}k`;
  return `${Math.round(num)}`;
}

export function getPeriodRange(period, refDate) {
  if (period === 'daily') {
    return { start: refDate, end: refDate, label: formatThaiDateFull(refDate) };
  }

  if (period === 'weekly') {
    const offsetToMonday = refDate.dayOfWeek - 1;
    const start = refDate.subtract({ days: offsetToMonday });
    const end = start.add({ days: 6 });
    const startStr = `${start.day} ${THAI_MONTHS_SHORT[start.month - 1]}`;
    const endStr = `${end.day} ${THAI_MONTHS_SHORT[end.month - 1]} ${end.year + 543}`;
    return { start, end, label: `${startStr} – ${endStr}` };
  }

  const start = refDate.with({ day: 1 });
  const end = start.with({ day: start.daysInMonth });
  return { start, end, label: formatThaiMonthYear(refDate) };
}

export function shiftPeriodDate(period, refDate, delta) {
  if (period === 'daily') return refDate.add({ days: delta });
  if (period === 'weekly') return refDate.add({ weeks: delta });
  return refDate.add({ months: delta });
}

export function isDateInRange(isoDate, start, end) {
  const d = parsePlainDate(isoDate);
  return (
    Temporal.PlainDate.compare(d, start) >= 0 &&
    Temporal.PlainDate.compare(d, end) <= 0
  );
}

export function buildChartBuckets(period, refDate, transactions) {
  const { start, end } = getPeriodRange(period, refDate);

  if (period === 'daily') {
    let income = 0;
    let expense = 0;
    for (const tx of transactions) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return {
      mode: 'daily-compare',
      items: [
        { label: 'รายรับวันนี้', income, expense: 0 },
        { label: 'รายจ่ายวันนี้', income: 0, expense },
      ],
    };
  }

  if (period === 'weekly') {
    const items = [];
    for (let i = 0; i < 7; i++) {
      const dayDate = start.add({ days: i });
      const iso = dayDate.toString();
      let income = 0;
      let expense = 0;
      for (const tx of transactions) {
        if (tx.date === iso) {
          if (tx.type === 'income') income += tx.amount;
          else expense += tx.amount;
        }
      }
      items.push({
        label: `${THAI_DAYS_SHORT[i]} ${dayDate.day}`,
        fullLabel: formatThaiDate(iso, false),
        income,
        expense,
      });
    }
    return { mode: 'grouped', items };
  }

  const totalDays = end.day;
  const ranges = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, 28],
  ];
  if (totalDays > 28) ranges.push([29, totalDays]);

  const items = ranges.map(([dFrom, dTo], idx) => {
    let income = 0;
    let expense = 0;
    for (const tx of transactions) {
      const d = parsePlainDate(tx.date);
      if (d.day >= dFrom && d.day <= dTo) {
        if (tx.type === 'income') income += tx.amount;
        else expense += tx.amount;
      }
    }
    return {
      label: `สัปดาห์ ${idx + 1}`,
      subLabel: `${dFrom}–${dTo}`,
      fullLabel: `วันที่ ${dFrom}–${dTo}`,
      income,
      expense,
    };
  });

  return { mode: 'grouped', items };
}

/**
 * Transactions persistence (supports soft-delete tombstones for cross-device sync)
 */
export function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTransactions(transactions) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

/**
 * Custom Categories persistence
 */
export function loadCategories() {
  try {
    const raw = localStorage.getItem(CATEGORIES_KEY);
    if (!raw) return structuredClone(DEFAULT_CATEGORIES);
    const parsed = JSON.parse(raw);
    return {
      income: Array.isArray(parsed.income) && parsed.income.length > 0 ? parsed.income : [...DEFAULT_CATEGORIES.income],
      expense: Array.isArray(parsed.expense) && parsed.expense.length > 0 ? parsed.expense : [...DEFAULT_CATEGORIES.expense],
    };
  } catch {
    return structuredClone(DEFAULT_CATEGORIES);
  }
}

export function saveCategories(categories) {
  localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
}

export function resetCategories() {
  const defaults = structuredClone(DEFAULT_CATEGORIES);
  saveCategories(defaults);
  return defaults;
}

/**
 * PHP + MySQL (phpMyAdmin) Sync Config & REST Sync Engine
 */
export function loadSyncConfig() {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) {
      return { apiUrl: './api/sync.php', apiKey: '', shopCode: 'baansuanmali', lastSyncedAt: null };
    }
    const parsed = JSON.parse(raw);
    return {
      apiUrl: (parsed.apiUrl || './api/sync.php').trim(),
      apiKey: (parsed.apiKey || '').trim(),
      shopCode: (parsed.shopCode || 'baansuanmali').trim(),
      lastSyncedAt: parsed.lastSyncedAt || null,
    };
  } catch {
    return { apiUrl: './api/sync.php', apiKey: '', shopCode: 'baansuanmali', lastSyncedAt: null };
  }
}

export function saveSyncConfig(config) {
  localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
}

export async function syncWithMySqlApi(config, localTransactions, localCategories, categoriesUpdatedAt) {
  const endpoint = (config.apiUrl || './api/sync.php').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) {
    headers['X-API-Key'] = config.apiKey;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      shop_code: config.shopCode || 'baansuanmali',
      transactions: localTransactions,
      categories: localCategories,
      categories_updated_at: categoriesUpdatedAt || Date.now(),
    }),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`เซิร์ฟเวอร์ไม่ตอบกลับเป็น JSON (HTTP ${res.status}) — กรุณาตรวจสอบว่าเปิดรันบน PHP Hosting/XAMPP และตั้งค่า api/config.php แล้ว`);
  }

  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `ซิงค์ฐานข้อมูล MySQL ไม่สำเร็จ (HTTP ${res.status})`);
  }

  return {
    transactions: Array.isArray(data.transactions) ? data.transactions : localTransactions,
    categories: data.categories && data.categories.income && data.categories.expense
      ? data.categories
      : localCategories,
  };
}

export function createSampleTransactions() {
  const today = getTodayPlainDate();
  const now = Date.now();
  const d = (offsetDays) => today.add({ days: offsetDays }).toString();

  return [
    {
      id: crypto.randomUUID(),
      type: 'income',
      date: d(0),
      category: 'ยอดขายหน้าร้าน',
      amount: 4850,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'ยอดขายช่วงเช้า–บ่าย',
      backdated: false,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'income',
      date: d(0),
      category: 'ยอดขายออนไลน์ / เดลิเวอรี่',
      amount: 1920,
      payment: 'แอปเดลิเวอรี่',
      note: 'ออเดอร์เดลิเวอรี่ 14 รายการ',
      backdated: false,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'expense',
      date: d(0),
      category: 'ค่าวัตถุดิบ / สต็อกสินค้า',
      amount: 2150,
      payment: 'เงินสด',
      note: 'ซื้อของสดและวัตถุดิบเข้าร้าน',
      backdated: false,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'expense',
      date: d(0),
      category: 'ค่าบรรจุภัณฑ์ / อุปกรณ์ร้าน',
      amount: 420,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'แก้ว ฝา และถุงหิ้ว',
      backdated: false,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'income',
      date: d(-1),
      category: 'ยอดขายหน้าร้าน',
      amount: 5340,
      payment: 'เงินสด',
      note: 'ยอดขายประจำวัน (ลงย้อนหลัง)',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'expense',
      date: d(-1),
      category: 'ค่าแรงพนักงาน',
      amount: 1200,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'ค่าแรงพาร์ทไทม์ 2 คน',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'income',
      date: d(-2),
      category: 'ยอดขายหน้าร้าน',
      amount: 6120,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'ลูกค้าเหมาจัดเบรกประชุม',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'expense',
      date: d(-2),
      category: 'ค่าวัตถุดิบ / สต็อกสินค้า',
      amount: 2890,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'สั่งสินค้าล็อตกลางสัปดาห์',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'income',
      date: d(-4),
      category: 'ยอดขายออนไลน์ / เดลิเวอรี่',
      amount: 3450,
      payment: 'แอปเดลิเวอรี่',
      note: 'โปรโมชั่นปลายสัปดาห์',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'expense',
      date: d(-4),
      category: 'ค่าน้ำ / ค่าไฟ / อินเทอร์เน็ต',
      amount: 1850,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'ค่าไฟฟ้าประจำเดือน',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'income',
      date: d(-8),
      category: 'ยอดขายหน้าร้าน',
      amount: 7200,
      payment: 'เงินสด',
      note: 'ยอดขายวันหยุดสุดสัปดาห์',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      type: 'expense',
      date: d(-10),
      category: 'ค่าเช่าร้าน',
      amount: 8500,
      payment: 'โอนเงิน / พร้อมเพย์',
      note: 'ค่าเช่าพื้นที่ประจำเดือน',
      backdated: true,
      deleted: false,
      updatedAt: now,
    },
  ];
}
