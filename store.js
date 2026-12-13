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

export const SUPABASE_SETUP_SQL = `-- รันคำสั่งนี้ใน Supabase SQL Editor เพื่อสร้างตารางซิงค์สำหรับร้านบ้านสวนมะลิ
create table if not exists public.ledger_entries (
  id text primary key,
  shop_code text not null default 'baansuanmali',
  type text not null,
  date text not null,
  category text not null,
  amount numeric not null,
  payment text,
  note text,
  backdated boolean default false,
  deleted boolean default false,
  updated_at bigint not null
);

alter table public.ledger_entries enable row level security;

create policy "Allow anon access for shop sync"
  on public.ledger_entries
  for all
  using (true)
  with check (true);`;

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
 * Supabase Cloud Sync Config & REST Sync Engine
 */
export function loadSyncConfig() {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return { url: '', anonKey: '', shopCode: 'baansuanmali', lastSyncedAt: null };
    const parsed = JSON.parse(raw);
    return {
      url: (parsed.url || '').trim(),
      anonKey: (parsed.anonKey || '').trim(),
      shopCode: (parsed.shopCode || 'baansuanmali').trim(),
      lastSyncedAt: parsed.lastSyncedAt || null,
    };
  } catch {
    return { url: '', anonKey: '', shopCode: 'baansuanmali', lastSyncedAt: null };
  }
}

export function saveSyncConfig(config) {
  localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
}

export async function syncTransactionsWithSupabase(config, localTransactions) {
  const baseUrl = config.url.replace(/\/+$/, '');
  const shopCode = config.shopCode || 'baansuanmali';
  const endpoint = `${baseUrl}/rest/v1/ledger_entries`;
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${config.anonKey}`,
    'Content-Type': 'application/json',
  };

  // 1. Fetch remote entries for this shopCode
  const resGet = await fetch(
    `${endpoint}?shop_code=eq.${encodeURIComponent(shopCode)}&select=*`,
    { headers }
  );
  if (!resGet.ok) {
    const errText = await resGet.text();
    throw new Error(`ดึงข้อมูลจากคลาวด์ไม่สำเร็จ (${resGet.status}): ${errText.slice(0, 120)}`);
  }
  const remoteRows = await resGet.json();

  // 2. Merge by id using latest updatedAt (Last-Write-Wins)
  const mergedMap = new Map();
  for (const tx of localTransactions) {
    mergedMap.set(tx.id, {
      ...tx,
      updatedAt: tx.updatedAt || Date.now(),
      deleted: Boolean(tx.deleted),
    });
  }

  for (const row of remoteRows) {
    const remoteTx = {
      id: row.id,
      type: row.type,
      date: row.date,
      category: row.category,
      amount: Number(row.amount),
      payment: row.payment || 'เงินสด',
      note: row.note || '',
      backdated: Boolean(row.backdated),
      deleted: Boolean(row.deleted),
      updatedAt: Number(row.updated_at) || 0,
    };

    const existing = mergedMap.get(remoteTx.id);
    if (!existing || remoteTx.updatedAt > existing.updatedAt) {
      mergedMap.set(remoteTx.id, remoteTx);
    }
  }

  const mergedList = [...mergedMap.values()];

  // 3. Upsert merged list back to Supabase
  if (mergedList.length > 0) {
    const payload = mergedList.map((tx) => ({
      id: tx.id,
      shop_code: shopCode,
      type: tx.type,
      date: tx.date,
      category: tx.category,
      amount: tx.amount,
      payment: tx.payment || 'เงินสด',
      note: tx.note || '',
      backdated: Boolean(tx.backdated),
      deleted: Boolean(tx.deleted),
      updated_at: tx.updatedAt || Date.now(),
    }));

    const resUpsert = await fetch(`${endpoint}?on_conflict=id`, {
      method: 'POST',
      headers: {
        ...headers,
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(payload),
    });
    if (!resUpsert.ok) {
      const errText = await resUpsert.text();
      throw new Error(`อัปโหลดข้อมูลขึ้นคลาวด์ไม่สำเร็จ (${resUpsert.status}): ${errText.slice(0, 120)}`);
    }
  }

  return mergedList;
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
