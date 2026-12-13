// Crisp SVG Donut Chart & Grouped Bar Chart for บ้านสวนมะลิ

import { formatBaht, formatCompactBaht } from './store.js';

const DONUT_PALETTE = [
  '#8B5CF6', // soft violet (like Screenshot 1 donut)
  '#0B63F6', // royal blue
  '#EC4899', // rose pink
  '#F59E0B', // warm amber
  '#10B981', // emerald
  '#38BDF8', // sky blue
  '#6366F1', // indigo
  '#94A3B8', // slate
];

export function renderDonutBreakdown(container, transactions, type) {
  const filtered = transactions.filter((tx) => tx.type === type);
  const total = filtered.reduce((sum, tx) => sum + tx.amount, 0);

  if (filtered.length === 0 || total === 0) {
    container.innerHTML = `
      <div class="chart-empty">
        ยังไม่มีรายการ${type === 'income' ? 'รายรับ' : 'รายจ่าย'}ในช่วงเวลานี้
      </div>
    `;
    return;
  }

  const byCat = new Map();
  for (const tx of filtered) {
    byCat.set(tx.category, (byCat.get(tx.category) || 0) + tx.amount);
  }

  const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1]);

  // SVG Donut math
  const size = 128;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segmentsSvg = sorted
    .map(([category, amount], idx) => {
      const ratio = amount / total;
      const dash = ratio * circumference;
      const color = DONUT_PALETTE[idx % DONUT_PALETTE.length];
      const seg = `
        <circle
          cx="${size / 2}"
          cy="${size / 2}"
          r="${radius}"
          fill="none"
          stroke="${color}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${dash} ${circumference - dash}"
          stroke-dashoffset="${-offset}"
          stroke-linecap="butt"
        >
          <title>${escapeHtml(category)}: ${formatBaht(amount)}</title>
        </circle>
      `;
      offset += dash;
      return seg;
    })
    .join('');

  const legendHtml = sorted
    .slice(0, 5)
    .map(([category, amount], idx) => {
      const pct = Math.round((amount / total) * 100);
      const color = DONUT_PALETTE[idx % DONUT_PALETTE.length];
      return `
        <div class="donut-row">
          <div class="donut-row-left">
            <span class="donut-dot" style="background:${color}"></span>
            <span class="donut-cat-name" title="${escapeHtml(category)}">${escapeHtml(category)}</span>
          </div>
          <div class="donut-row-right">
            <span class="donut-amt">฿${Math.round(amount).toLocaleString('th-TH')}</span>
            <span class="donut-pct-pill">${pct}%</span>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="donut-ring-wrap">
      <svg class="donut-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="กราฟโดนัทสัดส่วนหมวดหมู่">
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="#EDF3FC" stroke-width="${strokeWidth}" />
        ${segmentsSvg}
      </svg>
      <div class="donut-center">
        <span class="donut-center-label">รวมทั้งหมด</span>
        <span class="donut-center-val">฿${formatCompactBaht(total)}</span>
      </div>
    </div>
    <div class="donut-legend">
      ${legendHtml}
    </div>
  `;
}

export function renderSummaryChart(container, bucketData) {
  const { items } = bucketData;
  const maxVal = Math.max(...items.flatMap((d) => [d.income, d.expense]), 0);

  if (maxVal === 0) {
    container.innerHTML = `<div class="chart-empty">ยังไม่มีข้อมูลสำหรับแสดงกราฟในช่วงเวลานี้</div>`;
    return;
  }

  const width = 560;
  const height = 215;
  const padTop = 20;
  const padRight = 14;
  const padBottom = 36;
  const padLeft = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const niceMax = Math.ceil(maxVal / 1000) * 1000 || maxVal;
  const gridSteps = 4;

  let gridLines = '';
  for (let i = 0; i <= gridSteps; i++) {
    const ratio = i / gridSteps;
    const y = padTop + plotH - ratio * plotH;
    const val = niceMax * ratio;
    gridLines += `
      <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}"
            stroke="#E5EFFC" stroke-dasharray="${i === 0 ? '0' : '4 4'}" stroke-width="1" />
      <text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" fill="#8799B5" font-size="11">
        ${formatCompactBaht(val)}
      </text>
    `;
  }

  const groupW = plotW / items.length;
  const barW = Math.min(26, Math.max(11, groupW * 0.28));
  const barGap = 5;
  const gradId = `blueGrad_${Math.random().toString(36).slice(2, 7)}`;
  const skyGradId = `skyGrad_${Math.random().toString(36).slice(2, 7)}`;

  let barsSvg = '';
  items.forEach((item, idx) => {
    const centerX = padLeft + groupW * idx + groupW / 2;

    if (bucketData.mode === 'daily-compare') {
      const val = idx === 0 ? item.income : item.expense;
      const barH = Math.max(val > 0 ? 4 : 0, (val / niceMax) * plotH);
      const y = padTop + plotH - barH;
      const singleW = 62;
      const x = centerX - singleW / 2;
      const fill = idx === 0 ? `url(#${gradId})` : `url(#${skyGradId})`;

      barsSvg += `
        <g>
          <rect x="${x}" y="${y}" width="${singleW}" height="${barH}" rx="10" fill="${fill}">
            <title>${item.label}: ${formatBaht(val)}</title>
          </rect>
          <text x="${centerX}" y="${Math.max(14, y - 6)}" text-anchor="middle" fill="#1E3358" font-size="12" font-weight="700">
            ${formatBaht(val)}
          </text>
          <text x="${centerX}" y="${height - 12}" text-anchor="middle" fill="#516585" font-size="12" font-weight="600">
            ${item.label}
          </text>
        </g>
      `;
      return;
    }

    const incH = Math.max(item.income > 0 ? 3 : 0, (item.income / niceMax) * plotH);
    const expH = Math.max(item.expense > 0 ? 3 : 0, (item.expense / niceMax) * plotH);
    const incY = padTop + plotH - incH;
    const expY = padTop + plotH - expH;

    const incX = centerX - barW - barGap / 2;
    const expX = centerX + barGap / 2;

    barsSvg += `
      <g>
        <rect x="${incX}" y="${incY}" width="${barW}" height="${incH}" rx="6" fill="url(#${gradId})">
          <title>${item.fullLabel || item.label} • รายรับ: ${formatBaht(item.income)}</title>
        </rect>
        <rect x="${expX}" y="${expY}" width="${barW}" height="${expH}" rx="6" fill="url(#${skyGradId})">
          <title>${item.fullLabel || item.label} • รายจ่าย: ${formatBaht(item.expense)}</title>
        </rect>
        <text x="${centerX}" y="${height - 16}" text-anchor="middle" fill="#516585" font-size="11.5" font-weight="600">
          ${item.label}
        </text>
        ${
          item.subLabel
            ? `<text x="${centerX}" y="${height - 3}" text-anchor="middle" fill="#8799B5" font-size="10">${item.subLabel}</text>`
            : ''
        }
      </g>
    `;
  });

  container.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="กราฟแท่งเปรียบเทียบรายรับและรายจ่าย">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0B63F6" />
          <stop offset="100%" stop-color="#3B82F6" />
        </linearGradient>
        <linearGradient id="${skyGradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#93C5FD" />
          <stop offset="100%" stop-color="#C7DFFE" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${barsSvg}
    </svg>
  `;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
