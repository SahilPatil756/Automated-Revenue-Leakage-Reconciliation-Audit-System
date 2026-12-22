/**
 * Generates razor-sharp vector SVG dashboard snapshots directly from the live
 * RevenueGuard synthetic dataset and exact-decimal audit engine.
 *
 * Run with: npx tsx scripts/generate_snapshots.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { getTopMerchantsByFeeDiscrepancy, runAuditPipeline } from '../src/engine/auditEngine';
import { formatInt, formatMoney, type CurrencyCode } from '../src/engine/decimal';
import { DEFAULT_AUDIT_CONFIG, generateSyntheticDataset } from '../src/engine/syntheticGenerator';

const OUT_DIR = path.resolve(process.cwd(), 'docs/snapshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const CURRENCY: CurrencyCode = 'USD';
const dataset = generateSyntheticDataset(DEFAULT_AUDIT_CONFIG);
const audit = runAuditPipeline(dataset, DEFAULT_AUDIT_CONFIG);
const s = audit.summariesByCurrency[CURRENCY];

const NAV_ITEMS = [
  'Executive Overview',
  'Reconciliation',
  'Fee Audit',
  'Refunds & Promo',
  'Leakage & Cases',
  'Anomaly Lab',
  'Data Ingestion',
  'SQL Studio',
  'Power BI Spec',
  'Reports & Config',
];

function esc(str: string | number): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shell(activeNav: string, breadcrumb: string, bodySvg: string): string {
  const navRows = NAV_ITEMS.map((item, idx) => {
    const y = 84 + idx * 34;
    const isActive = item === activeNav;
    return `
      ${isActive ? `<rect x="12" y="${y - 18}" width="184" height="28" rx="6" fill="#EFF6FF" />` : ''}
      <circle cx="28" cy="${y - 4}" r="3.2" fill="${isActive ? '#1D4ED8' : '#CBD5E1'}" />
      <text x="40" y="${y}" font-size="12" font-weight="${isActive ? '600' : '500'}" fill="${isActive ? '#1D4ED8' : '#475569'}" font-family="system-ui, -apple-system, sans-serif">${esc(item)}</text>
    `;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" role="img" aria-label="RevenueGuard ${esc(breadcrumb)}">
  <defs>
    <style>
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
      .sans { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    </style>
  </defs>
  <!-- Background canvas -->
  <rect width="1280" height="720" fill="#F8FAFC" />

  <!-- Sidebar -->
  <rect width="208" height="720" fill="#FFFFFF" />
  <line x1="208" y1="0" x2="208" y2="720" stroke="#E2E8F0" stroke-width="1" />
  <text x="20" y="34" class="sans" font-size="16" font-weight="700" fill="#0F172A" letter-spacing="-0.3">RevenueGuard</text>
  <line x1="0" y1="54" x2="208" y2="54" stroke="#F1F5F9" stroke-width="1" />
  ${navRows}
  <line x1="0" y1="664" x2="208" y2="664" stroke="#F1F5F9" stroke-width="1" />
  <text x="16" y="684" class="sans" font-size="10" fill="#64748B">Analytical audit platform only.</text>
  <text x="16" y="699" class="sans" font-size="10" fill="#94A3B8">Seed #${dataset.seed} · Exact decimal math</text>

  <!-- Header -->
  <rect x="208" y="0" width="1072" height="54" fill="#FFFFFF" />
  <line x1="208" y1="54" x2="1280" y2="54" stroke="#E2E8F0" stroke-width="1" />
  <text x="236" y="32" class="sans" font-size="13" fill="#94A3B8">RevenueGuard  /</text>
  <text x="348" y="32" class="sans" font-size="13" font-weight="600" fill="#0F172A">${esc(breadcrumb)}</text>

  <rect x="1064" y="13" width="84" height="28" rx="6" fill="#F8FAFC" stroke="#E2E8F0" />
  <text x="1106" y="31" text-anchor="middle" class="mono" font-size="11" font-weight="500" fill="#0F172A">USD ($)</text>

  <rect x="1158" y="13" width="96" height="28" rx="6" fill="#1D4ED8" />
  <text x="1206" y="31" text-anchor="middle" class="sans" font-size="11" font-weight="600" fill="#FFFFFF">Export PDF</text>

  <!-- Main Content -->
  ${bodySvg}
</svg>`;
}

function kpiGrid(
  x: number,
  y: number,
  w: number,
  h: number,
  cols: number,
  cells: Array<{ label: string; value: string; note: string; color?: string }>
): string {
  const rows = Math.ceil(cells.length / cols);
  const cw = w / cols;
  const ch = h / rows;
  const items = cells.map((c, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = x + col * cw;
    const cy = y + row * ch;
    return `
      ${col > 0 ? `<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy + ch}" stroke="#E2E8F0" />` : ''}
      ${row > 0 ? `<line x1="${cx}" y1="${cy}" x2="${cx + cw}" y2="${cy}" stroke="#E2E8F0" />` : ''}
      <text x="${cx + 18}" y="${cy + 24}" class="sans" font-size="11" font-weight="500" fill="#64748B">${esc(c.label)}</text>
      <text x="${cx + 18}" y="${cy + 52}" class="mono" font-size="20" font-weight="600" fill="${c.color || '#0F172A'}">${esc(c.value)}</text>
      <text x="${cx + 18}" y="${cy + 72}" class="sans" font-size="10.5" fill="#64748B">${esc(c.note)}</text>
    `;
  }).join('');
  return `
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
    ${items}
  `;
}

// -----------------------------------------------------------------------------
// 1. EXECUTIVE OVERVIEW
// -----------------------------------------------------------------------------
const txDates = new Map(dataset.transactions.map((t) => [t.transaction_id, t.transaction_date.slice(0, 7)]));
const stlDates = new Map(dataset.settlements.map((st) => [st.settlement_id, st.settlement_date.slice(0, 7)]));
const monthMap = new Map<string, { month: string; confirmed: number; potential: number; recovered: number }>();
for (const f of audit.findings) {
  if (f.currency !== CURRENCY || f.suppressed_duplicate || f.status === 'FALSE_POSITIVE') continue;
  const ym = txDates.get(f.transaction_id) || stlDates.get(f.transaction_id) || f.detected_at.slice(0, 7);
  const b = monthMap.get(ym) || { month: ym, confirmed: 0, potential: 0, recovered: 0 };
  if (f.status === 'CONFIRMED' || f.status === 'RECOVERY_INITIATED' || f.status === 'RECOVERED') {
    b.confirmed += f.discrepancy_amount_minor / 100;
    b.recovered += f.recovered_amount_minor / 100;
  } else if (f.status === 'OPEN' || f.status === 'UNDER_INVESTIGATION') {
    b.potential += f.discrepancy_amount_minor / 100;
  }
  monthMap.set(ym, b);
}
const months = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month));
const maxM = Math.max(100, ...months.map((m) => Math.max(m.confirmed, m.potential, m.recovered))) * 1.15;

function polyline(key: 'confirmed' | 'potential' | 'recovered', x0: number, y0: number, cw: number, ch: number): string {
  return months
    .map((m, i) => {
      const px = x0 + (months.length > 1 ? (i / (months.length - 1)) * cw : cw / 2);
      const py = y0 + ch - (m[key] / maxM) * ch;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');
}

function areaPath(key: 'confirmed' | 'potential' | 'recovered', x0: number, y0: number, cw: number, ch: number): string {
  const pts = months.map((m, i) => {
    const px = x0 + (months.length > 1 ? (i / (months.length - 1)) * cw : cw / 2);
    const py = y0 + ch - (m[key] / maxM) * ch;
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  });
  const base = y0 + ch;
  return `M${x0},${base} L${pts.join(' L')} L${x0 + cw},${base} Z`;
}

const catMap = new Map<string, number>();
for (const f of audit.findings) {
  if (f.currency !== CURRENCY || f.suppressed_duplicate || f.status === 'FALSE_POSITIVE' || f.discrepancy_amount_minor <= 0) continue;
  const k = f.anomaly_type.replace(/_/g, ' ');
  catMap.set(k, (catMap.get(k) || 0) + f.discrepancy_amount_minor);
}
const cats = [...catMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
const maxCat = Math.max(1, cats[0]?.[1] || 1);
const catColors = ['#1D4ED8', '#0F766E', '#B91C1C', '#B45309', '#475569', '#0284C7'];

const gwPerfMap = new Map<string, { gw: string; tx: number; vol: number; feeDiff: number; exc: number }>();
for (const f of audit.fees) {
  if (f.currency !== CURRENCY) continue;
  const r = gwPerfMap.get(f.gateway_name) || { gw: f.gateway_name, tx: 0, vol: 0, feeDiff: 0, exc: 0 };
  r.tx += 1;
  r.vol += f.amount_minor;
  r.feeDiff += f.discrepancy_minor;
  gwPerfMap.set(f.gateway_name, r);
}
for (const r of audit.reconciliation) {
  if (r.currency !== CURRENCY || r.classification === 'MATCHED' || r.gateway_name === 'N/A') continue;
  const g = gwPerfMap.get(r.gateway_name);
  if (g) g.exc += 1;
}
const gwPerfRows = [...gwPerfMap.values()].sort((a, b) => b.vol - a.vol);

const sevRows = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((sev) => {
  const list = audit.findings.filter((f) => f.currency === CURRENCY && !f.suppressed_duplicate && f.status !== 'FALSE_POSITIVE' && f.severity === sev);
  return { sev, count: list.length, minor: list.reduce((a, f) => a + f.discrepancy_amount_minor, 0) };
});

const overviewBody = `
  <text x="236" y="88" class="sans" font-size="20" font-weight="700" fill="#0F172A">Executive Financial Audit Overview</text>
  <text x="236" y="106" class="sans" font-size="11" fill="#64748B">Synthetic dataset · Seed #${dataset.seed} · Anomaly-injected run · Isolated currency: USD · Exact minor-unit decimal math</text>

  ${kpiGrid(236, 122, 1018, 174, 4, [
    { label: 'Gross Transaction Value', value: formatMoney(s.grossTransactionValueMinor, CURRENCY, true), note: `${formatInt(s.successfulTransactions)} non-failed txns` },
    { label: 'Total Transactions', value: formatInt(s.totalTransactions), note: `${formatInt(s.failedTransactions)} failed · ${formatInt(s.pendingTransactions)} pending` },
    { label: 'Matched Transactions', value: formatInt(s.matchedTransactions), note: `${s.matchRatePercent.toFixed(2)}% match rate`, color: '#15803D' },
    { label: 'Unmatched Exceptions', value: formatInt(s.unmatchedTransactions), note: 'Missing, mismatch, or duplicate', color: '#B45309' },
    { label: 'Confirmed Leakage', value: formatMoney(s.confirmedLeakageMinor, CURRENCY, true), note: 'Confirmed, initiating, or recovered', color: '#B91C1C' },
    { label: 'Potential Exposure', value: formatMoney(s.grossPotentialExposureMinor, CURRENCY, true), note: 'Open / under review (separate)', color: '#B45309' },
    { label: 'Recovered Amount', value: formatMoney(s.recoveredAmountMinor, CURRENCY, true), note: `${s.recoveryRatePercent.toFixed(1)}% recovery rate`, color: '#15803D' },
    { label: 'Net Leakage Rate', value: `${s.leakageRatePercent.toFixed(3)}%`, note: `Net: ${formatMoney(s.netConfirmedLeakageMinor, CURRENCY, true)}`, color: '#1D4ED8' },
  ])}

  <!-- Trend Chart -->
  <rect x="236" y="314" width="584" height="214" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="338" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Monthly Leakage &amp; Recovery Trend</text>
  <text x="256" y="354" class="sans" font-size="10.5" fill="#64748B">Confirmed losses, potential review exposure, and recoveries (USD)</text>
  ${[0, 0.25, 0.5, 0.75, 1].map((t) => {
    const gy = 374 + (1 - t) * 120;
    return `<line x1="296" y1="${gy}" x2="796" y2="${gy}" stroke="#E2E8F0" stroke-dasharray="3 3" />
            <text x="290" y="${gy + 4}" text-anchor="end" class="mono" font-size="9.5" fill="#64748B">$${((maxM * t) / 1000).toFixed(0)}k</text>`;
  }).join('')}
  <path d="${areaPath('potential', 296, 374, 500, 120)}" fill="#FEF3C7" fill-opacity="0.6" />
  <polyline points="${polyline('potential', 296, 374, 500, 120)}" fill="none" stroke="#B45309" stroke-width="2" />
  <path d="${areaPath('confirmed', 296, 374, 500, 120)}" fill="#FEE2E2" fill-opacity="0.65" />
  <polyline points="${polyline('confirmed', 296, 374, 500, 120)}" fill="none" stroke="#B91C1C" stroke-width="2" />
  <polyline points="${polyline('recovered', 296, 374, 500, 120)}" fill="none" stroke="#15803D" stroke-width="2" />
  ${months.map((m, i) => {
    const px = 296 + (months.length > 1 ? (i / (months.length - 1)) * 500 : 250);
    return `<text x="${px}" y="512" text-anchor="middle" class="mono" font-size="10" fill="#64748B">${m.month}</text>`;
  }).join('')}
  <rect x="576" y="328" width="9" height="9" rx="2" fill="#B91C1C" /><text x="590" y="336" class="sans" font-size="10" fill="#475569">Confirmed</text>
  <rect x="650" y="328" width="9" height="9" rx="2" fill="#B45309" /><text x="664" y="336" class="sans" font-size="10" fill="#475569">Potential</text>
  <rect x="720" y="328" width="9" height="9" rx="2" fill="#15803D" /><text x="734" y="336" class="sans" font-size="10" fill="#475569">Recovered</text>

  <!-- Category Bars -->
  <rect x="838" y="314" width="416" height="214" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="858" y="338" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Exposure by Audit Category</text>
  <text x="858" y="354" class="sans" font-size="10.5" fill="#64748B">Canonical findings (suppressed duplicates excluded)</text>
  ${cats.map(([name, minor], i) => {
    const y = 378 + i * 24;
    const bw = Math.max(4, (minor / maxCat) * 185);
    return `
      <text x="858" y="${y + 11}" class="sans" font-size="10" fill="#334155">${esc(name.slice(0, 22))}</text>
      <rect x="1006" y="${y + 1}" width="${bw.toFixed(1)}" height="12" rx="3" fill="${catColors[i % catColors.length]}" />
      <text x="${(1006 + bw + 6).toFixed(1)}" y="${y + 11}" class="mono" font-size="9.5" fill="#475569">${esc(formatMoney(minor, CURRENCY, true))}</text>
    `;
  }).join('')}

  <!-- Gateway Table -->
  <rect x="236" y="544" width="664" height="156" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="568" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Gateway Performance Summary</text>
  <rect x="236" y="582" width="664" height="24" fill="#F8FAFC" />
  <text x="256" y="598" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Gateway</text>
  <text x="456" y="598" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Billed Txns</text>
  <text x="588" y="598" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Volume</text>
  <text x="742" y="598" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Fee Variance</text>
  <text x="878" y="598" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Exceptions</text>
  ${gwPerfRows.slice(0, 3).map((g, i) => {
    const ry = 626 + i * 28;
    return `
      <line x1="236" y1="${ry - 18}" x2="900" y2="${ry - 18}" stroke="#F1F5F9" />
      <text x="256" y="${ry}" class="sans" font-size="11.5" font-weight="600" fill="#0F172A">${esc(g.gw)}</text>
      <text x="456" y="${ry}" text-anchor="end" class="mono" font-size="11.5" fill="#334155">${formatInt(g.tx)}</text>
      <text x="588" y="${ry}" text-anchor="end" class="mono" font-size="11.5" fill="#334155">${esc(formatMoney(g.vol, CURRENCY, true))}</text>
      <text x="742" y="${ry}" text-anchor="end" class="mono" font-size="11.5" font-weight="600" fill="${g.feeDiff > 0 ? '#B91C1C' : '#15803D'}">${g.feeDiff > 0 ? '+' : ''}${esc(formatMoney(g.feeDiff, CURRENCY))}</text>
      <text x="878" y="${ry}" text-anchor="end" class="mono" font-size="11.5" fill="#334155">${formatInt(g.exc)}</text>
    `;
  }).join('')}

  <!-- Severity Panel -->
  <rect x="918" y="544" width="336" height="156" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="938" y="568" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Anomaly Severity</text>
  ${sevRows.map((r, i) => {
    const ry = 598 + i * 26;
    const col = r.sev === 'CRITICAL' ? '#B91C1C' : r.sev === 'HIGH' ? '#B45309' : r.sev === 'MEDIUM' ? '#1D4ED8' : '#15803D';
    return `
      ${i > 0 ? `<line x1="918" y1="${ry - 16}" x2="1254" y2="${ry - 16}" stroke="#F1F5F9" />` : ''}
      <circle cx="942" cy="${ry - 4}" r="3.5" fill="${col}" />
      <text x="954" y="${ry}" class="sans" font-size="11" font-weight="600" fill="${col}">${r.sev}</text>
      <text x="1136" y="${ry}" text-anchor="end" class="mono" font-size="11.5" font-weight="600" fill="#0F172A">${formatInt(r.count)}</text>
      <text x="1234" y="${ry}" text-anchor="end" class="mono" font-size="10.5" fill="#64748B">${esc(formatMoney(r.minor, CURRENCY, true))}</text>
    `;
  }).join('')}
`;
fs.writeFileSync(path.join(OUT_DIR, '01_executive_overview.svg'), shell('Executive Overview', 'Executive Overview', overviewBody));

// -----------------------------------------------------------------------------
// 2. RECONCILIATION
// -----------------------------------------------------------------------------
const stlGwMap = new Map<string, { gw: string; exp: number; act: number }>();
for (const st of audit.settlements) {
  if (st.currency !== CURRENCY) continue;
  const r = stlGwMap.get(st.gateway_name) || { gw: st.gateway_name, exp: 0, act: 0 };
  r.exp += st.expected_settlement_minor;
  r.act += st.actual_bank_amount_minor;
  stlGwMap.set(st.gateway_name, r);
}
const stlGwRows = [...stlGwMap.values()].sort((a, b) => b.exp - a.exp);
const maxStl = Math.max(1, ...stlGwRows.map((r) => Math.max(r.exp, r.act))) * 1.15;
const topStl = audit.settlements
  .filter((st) => st.currency === CURRENCY)
  .sort((a, b) => Math.abs(b.difference_minor) - Math.abs(a.difference_minor))
  .slice(0, 7);

const reconBody = `
  <text x="236" y="88" class="sans" font-size="20" font-weight="700" fill="#0F172A">Transaction &amp; Settlement Reconciliation</text>
  <text x="236" y="106" class="sans" font-size="11" fill="#64748B">Exact ID matching with controlled fallback (never amount alone) and net settlement verification (USD)</text>

  ${kpiGrid(236, 122, 1018, 92, 4, [
    { label: 'Match Rate', value: `${s.matchRatePercent.toFixed(2)}%`, note: `${formatInt(s.matchedTransactions)} matched records`, color: '#15803D' },
    { label: 'Expected Settlement', value: formatMoney(s.expectedSettlementMinor, CURRENCY, true), note: 'Gross - Fees - Refunds - Adj' },
    { label: 'Actual Bank Deposit', value: formatMoney(s.actualSettlementMinor, CURRENCY, true), note: 'Bank statement total', color: '#1D4ED8' },
    { label: 'Settlement Difference', value: formatMoney(s.settlementDiffMinor, CURRENCY, true), note: 'Expected minus Actual', color: '#B91C1C' },
  ])}

  <rect x="236" y="232" width="1018" height="202" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="256" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Expected vs Actual Settlement by Gateway</text>
  <rect x="1032" y="244" width="10" height="10" rx="2" fill="#1D4ED8" /><text x="1048" y="253" class="sans" font-size="10.5" fill="#475569">Expected</text>
  <rect x="1118" y="244" width="10" height="10" rx="2" fill="#0F766E" /><text x="1134" y="253" class="sans" font-size="10.5" fill="#475569">Actual Bank</text>
  ${stlGwRows.map((g, i) => {
    const cx = 360 + i * 280;
    const h1 = Math.max(4, (g.exp / maxStl) * 124);
    const h2 = Math.max(4, (g.act / maxStl) * 124);
    return `
      <rect x="${cx}" y="${398 - h1}" width="54" height="${h1}" rx="3" fill="#1D4ED8" />
      <rect x="${cx + 64}" y="${398 - h2}" width="54" height="${h2}" rx="3" fill="#0F766E" />
      <text x="${cx + 27}" y="${390 - h1}" text-anchor="middle" class="mono" font-size="10" fill="#1D4ED8">${esc(formatMoney(g.exp, CURRENCY, true))}</text>
      <text x="${cx + 91}" y="${390 - h2}" text-anchor="middle" class="mono" font-size="10" fill="#0F766E">${esc(formatMoney(g.act, CURRENCY, true))}</text>
      <text x="${cx + 59}" y="418" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="#334155">${esc(g.gw)}</text>
    `;
  }).join('')}

  <rect x="236" y="452" width="1018" height="248" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="476" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Settlement Batch Exceptions (Sorted by Shortfall)</text>
  <rect x="236" y="488" width="1018" height="26" fill="#F8FAFC" />
  <text x="256" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Settlement ID</text>
  <text x="380" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Gateway</text>
  <text x="486" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Settled Date</text>
  <text x="642" y="505" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Gross</text>
  <text x="790" y="505" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Expected Net</text>
  <text x="938" y="505" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Actual Bank</text>
  <text x="1084" y="505" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Difference</text>
  <text x="1234" y="505" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Status</text>
  ${topStl.map((st, i) => {
    const ry = 534 + i * 25;
    const scol = st.issue_type === 'MISSING' ? '#B91C1C' : st.issue_type === 'PARTIAL' ? '#B45309' : st.issue_type === 'DELAYED' ? '#1D4ED8' : '#15803D';
    return `
      <line x1="236" y1="${ry - 16}" x2="1254" y2="${ry - 16}" stroke="#F1F5F9" />
      <text x="256" y="${ry}" class="mono" font-size="11" font-weight="600" fill="#0F172A">${esc(st.settlement_id)}</text>
      <text x="380" y="${ry}" class="sans" font-size="11" fill="#334155">${esc(st.gateway_name)}</text>
      <text x="486" y="${ry}" class="mono" font-size="10.5" fill="#64748B">${esc(st.settlement_date)}</text>
      <text x="642" y="${ry}" text-anchor="end" class="mono" font-size="11" fill="#334155">${esc(formatMoney(st.gross_amount_minor, CURRENCY))}</text>
      <text x="790" y="${ry}" text-anchor="end" class="mono" font-size="11" font-weight="600" fill="#0F172A">${esc(formatMoney(st.expected_settlement_minor, CURRENCY))}</text>
      <text x="938" y="${ry}" text-anchor="end" class="mono" font-size="11" fill="#334155">${esc(formatMoney(st.actual_bank_amount_minor, CURRENCY))}</text>
      <text x="1084" y="${ry}" text-anchor="end" class="mono" font-size="11" font-weight="600" fill="${st.difference_minor > 0 ? '#B91C1C' : '#1D4ED8'}">${esc(formatMoney(st.difference_minor, CURRENCY))}</text>
      <text x="1234" y="${ry}" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="${scol}">${esc(st.issue_type.replace(/_/g, ' '))}</text>
    `;
  }).join('')}
`;
fs.writeFileSync(path.join(OUT_DIR, '02_reconciliation.svg'), shell('Reconciliation', 'Reconciliation', reconBody));

// -----------------------------------------------------------------------------
// 3. FEE AUDIT
// -----------------------------------------------------------------------------
const feeGwMap = new Map<string, { gw: string; exp: number; act: number }>();
const feeRailMap = new Map<string, number>();
for (const f of audit.fees) {
  if (f.currency !== CURRENCY) continue;
  const g = feeGwMap.get(f.gateway_name) || { gw: f.gateway_name, exp: 0, act: 0 };
  g.exp += f.expected_fee_minor;
  g.act += f.actual_fee_minor;
  feeGwMap.set(f.gateway_name, g);
  if (f.discrepancy_minor > 0) feeRailMap.set(f.payment_rail, (feeRailMap.get(f.payment_rail) || 0) + f.discrepancy_minor);
}
const feeGwRows = [...feeGwMap.values()].sort((a, b) => b.act - a.act);
const maxFeeGw = Math.max(1, ...feeGwRows.map((r) => Math.max(r.exp, r.act))) * 1.15;
const railRows = [...feeRailMap.entries()].sort((a, b) => b[1] - a[1]);
const maxRail = Math.max(1, railRows[0]?.[1] || 1);
const topMerchants = getTopMerchantsByFeeDiscrepancy(audit, dataset, CURRENCY);
const overCnt = audit.fees.filter((f) => f.currency === CURRENCY && f.discrepancy_minor > 2).length;
const underCnt = audit.fees.filter((f) => f.currency === CURRENCY && f.discrepancy_minor < -2).length;

const feeBody = `
  <text x="236" y="88" class="sans" font-size="20" font-weight="700" fill="#0F172A">Fee &amp; Payment Rail Audit</text>
  <text x="236" y="106" class="sans" font-size="11" fill="#64748B">Effective-dated fee contracts supporting percentage + fixed fees, min/max caps, tax, and rounding rules (USD)</text>

  ${kpiGrid(236, 122, 1018, 92, 4, [
    { label: 'Expected Fees', value: formatMoney(s.expectedFeesMinor, CURRENCY), note: 'Contracted effective-dated rate' },
    { label: 'Actual Fees Charged', value: formatMoney(s.actualFeesMinor, CURRENCY), note: 'Billed by payment gateways', color: '#1D4ED8' },
    { label: 'Net Fee Discrepancy', value: `+${formatMoney(s.feeDiscrepancyMinor, CURRENCY)}`, note: 'Actual minus Expected', color: '#B91C1C' },
    { label: 'Flagged Billing Rows', value: formatInt(overCnt + underCnt), note: `${overCnt} over · ${underCnt} under`, color: '#B45309' },
  ])}

  <rect x="236" y="232" width="500" height="218" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="256" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Expected vs Actual Fees by Gateway</text>
  ${feeGwRows.map((g, i) => {
    const cx = 290 + i * 145;
    const h1 = Math.max(4, (g.exp / maxFeeGw) * 130);
    const h2 = Math.max(4, (g.act / maxFeeGw) * 130);
    return `
      <rect x="${cx}" y="${412 - h1}" width="38" height="${h1}" rx="3" fill="#0F766E" />
      <rect x="${cx + 44}" y="${412 - h2}" width="38" height="${h2}" rx="3" fill="#1D4ED8" />
      <text x="${cx + 41}" y="432" text-anchor="middle" class="sans" font-size="11.5" font-weight="600" fill="#334155">${esc(g.gw)}</text>
    `;
  }).join('')}

  <rect x="754" y="232" width="500" height="218" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="774" y="256" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Overcharge Leakage by Payment Rail</text>
  ${railRows.map(([rail, minor], i) => {
    const ry = 292 + i * 36;
    const bw = Math.max(6, (minor / maxRail) * 265);
    return `
      <text x="774" y="${ry + 12}" class="sans" font-size="11.5" fill="#334155">${esc(rail)}</text>
      <rect x="886" y="${ry}" width="${bw.toFixed(1)}" height="18" rx="3" fill="#B91C1C" />
      <text x="${(886 + bw + 8).toFixed(1)}" y="${ry + 13}" class="mono" font-size="10.5" font-weight="600" fill="#B91C1C">${esc(formatMoney(minor, CURRENCY))}</text>
    `;
  }).join('')}

  <rect x="236" y="468" width="1018" height="232" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="492" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Top Merchants by Fee Discrepancy</text>
  <rect x="236" y="504" width="1018" height="24" fill="#F8FAFC" />
  <text x="256" y="520" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Merchant</text>
  <text x="500" y="520" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Merchant ID</text>
  <text x="720" y="520" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Expected Fees</text>
  <text x="900" y="520" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Actual Fees</text>
  <text x="1080" y="520" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Discrepancy</text>
  <text x="1234" y="520" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Overcharges</text>
  ${topMerchants.slice(0, 6).map((m, i) => {
    const ry = 548 + i * 26;
    return `
      <line x1="236" y1="${ry - 16}" x2="1254" y2="${ry - 16}" stroke="#F1F5F9" />
      <text x="256" y="${ry}" class="sans" font-size="11.5" font-weight="500" fill="#0F172A">${esc(m.name)}</text>
      <text x="500" y="${ry}" class="mono" font-size="11" fill="#64748B">${esc(m.merchant_id)}</text>
      <text x="720" y="${ry}" text-anchor="end" class="mono" font-size="11" fill="#334155">${esc(formatMoney(m.expected, CURRENCY))}</text>
      <text x="900" y="${ry}" text-anchor="end" class="mono" font-size="11" fill="#334155">${esc(formatMoney(m.actual, CURRENCY))}</text>
      <text x="1080" y="${ry}" text-anchor="end" class="mono" font-size="11" font-weight="600" fill="${m.discrepancy > 0 ? '#B91C1C' : '#15803D'}">${m.discrepancy > 0 ? '+' : ''}${esc(formatMoney(m.discrepancy, CURRENCY))}</text>
      <text x="1234" y="${ry}" text-anchor="end" class="mono" font-size="11" fill="#334155">${formatInt(m.count)}</text>
    `;
  }).join('')}
`;
fs.writeFileSync(path.join(OUT_DIR, '03_fee_audit.svg'), shell('Fee Audit', 'Fee Audit', feeBody));

// -----------------------------------------------------------------------------
// 4. REFUND, WEBHOOK & DISCOUNT AUDIT
// -----------------------------------------------------------------------------
const whAll = audit.webhooks.filter((w) => w.currency === CURRENCY);
const whLegit = whAll.filter((w) => w.classification === 'LEGITIMATE_UPDATE').length;
const whDupProcList = whAll.filter((w) => w.classification === 'DUPLICATE_BUSINESS_PROCESSING');
const whDupDelivList = whAll.filter((w) => w.classification === 'DUPLICATE_DELIVERY');
const whImpact = whDupProcList.reduce((a, w) => a + w.financial_impact_minor, 0);
const whSample = [...whDupProcList.slice(0, 4), ...whDupDelivList.slice(0, 4)];

const rwBody = `
  <text x="236" y="88" class="sans" font-size="20" font-weight="700" fill="#0F172A">Refund, Webhook &amp; Discount Audit</text>
  <text x="236" y="106" class="sans" font-size="11" fill="#64748B">Separating safe duplicate webhook deliveries from real duplicate business processing, refund errors, and promo stacking (USD)</text>

  ${kpiGrid(236, 122, 1018, 92, 4, [
    { label: 'Total Refunds Audited', value: formatMoney(s.totalRefundsMinor, CURRENCY, true), note: `Discrepancy: ${formatMoney(s.refundDiscrepancyMinor, CURRENCY, true)}`, color: '#B45309' },
    { label: 'Duplicate Deliveries (Safe)', value: formatInt(s.duplicateWebhookDeliveries), note: 'Zero financial loss ($0.00 exposure)', color: '#1D4ED8' },
    { label: 'Duplicate Processing (Loss)', value: formatInt(s.duplicateBusinessProcessing), note: `Exposure: ${formatMoney(whImpact, CURRENCY)}`, color: '#B91C1C' },
    { label: 'Unauthorized Discounts', value: formatMoney(s.unauthorizedDiscountMinor, CURRENCY), note: `${formatInt(s.unauthorizedDiscountCount)} stacked / expired orders`, color: '#B45309' },
  ])}

  <rect x="236" y="232" width="326" height="104" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="258" class="sans" font-size="12" font-weight="600" fill="#15803D">1. Legitimate Event Updates</text>
  <text x="256" y="290" class="mono" font-size="24" font-weight="600" fill="#0F172A">${formatInt(whLegit)}</text>
  <text x="256" y="314" class="sans" font-size="10.5" fill="#64748B">Distinct lifecycle events per order.</text>

  <rect x="582" y="232" width="326" height="104" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="602" y="258" class="sans" font-size="12" font-weight="600" fill="#1D4ED8">2. Duplicate Deliveries (No Loss)</text>
  <text x="602" y="290" class="mono" font-size="24" font-weight="600" fill="#0F172A">${formatInt(whDupDelivList.length)}</text>
  <text x="602" y="314" class="sans" font-size="10.5" fill="#64748B">Same idempotency key safely ignored.</text>

  <rect x="928" y="232" width="326" height="104" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="948" y="258" class="sans" font-size="12" font-weight="600" fill="#B91C1C">3. Duplicate Business Processing</text>
  <text x="948" y="290" class="mono" font-size="24" font-weight="600" fill="#B91C1C">${formatInt(whDupProcList.length)}</text>
  <text x="948" y="314" class="sans" font-size="10.5" fill="#64748B">Distinct processing refs executed twice.</text>

  <rect x="236" y="354" width="1018" height="346" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="378" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Webhook Event Classification Log (Representative Sample)</text>
  <rect x="236" y="392" width="1018" height="26" fill="#F8FAFC" />
  <text x="256" y="409" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Event ID</text>
  <text x="380" y="409" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Transaction ID</text>
  <text x="514" y="409" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Event Type</text>
  <text x="684" y="409" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Processing Reference</text>
  <text x="910" y="409" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Classification</text>
  <text x="1234" y="409" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Financial Impact</text>
  ${whSample.map((w, i) => {
    const ry = 442 + i * 32;
    const isLoss = w.classification === 'DUPLICATE_BUSINESS_PROCESSING';
    return `
      <line x1="236" y1="${ry - 20}" x2="1254" y2="${ry - 20}" stroke="#F1F5F9" />
      <text x="256" y="${ry}" class="mono" font-size="11" font-weight="600" fill="#0F172A">${esc(w.event_id)}</text>
      <text x="380" y="${ry}" class="mono" font-size="11" fill="#475569">${esc(w.transaction_id)}</text>
      <text x="514" y="${ry}" class="mono" font-size="10.5" fill="#334155">${esc(w.event_type)}</text>
      <text x="684" y="${ry}" class="mono" font-size="10.5" fill="#64748B">${esc(w.processing_reference)}</text>
      <text x="910" y="${ry}" class="sans" font-size="10.5" font-weight="600" fill="${isLoss ? '#B91C1C' : '#1D4ED8'}">${esc(w.classification.replace(/_/g, ' '))}</text>
      <text x="1234" y="${ry}" text-anchor="end" class="mono" font-size="11" font-weight="600" fill="${isLoss ? '#B91C1C' : '#94A3B8'}">${esc(formatMoney(w.financial_impact_minor, CURRENCY))}</text>
    `;
  }).join('')}
`;
fs.writeFileSync(path.join(OUT_DIR, '04_refund_webhook_discount.svg'), shell('Refunds & Promo', 'Refunds & Promo', rwBody));

// -----------------------------------------------------------------------------
// 5. LEAKAGE & CASES
// -----------------------------------------------------------------------------
const statusOrder = ['OPEN', 'UNDER_INVESTIGATION', 'CONFIRMED', 'RECOVERY_INITIATED', 'RECOVERED', 'CLOSED'];
const statusTotals = statusOrder.map((st) => ({
  st,
  minor: audit.findings
    .filter((f) => f.currency === CURRENCY && !f.suppressed_duplicate && f.status === st)
    .reduce((a, f) => a + f.discrepancy_amount_minor, 0),
})).filter((r) => r.minor > 0);
const maxSt = Math.max(1, ...statusTotals.map((r) => r.minor)) * 1.15;
const suppressedCount = audit.findings.filter((f) => f.currency === CURRENCY && f.suppressed_duplicate).length;
const topFindings = audit.findings
  .filter((f) => f.currency === CURRENCY && !f.suppressed_duplicate && f.discrepancy_amount_minor > 0)
  .sort((a, b) => b.discrepancy_amount_minor - a.discrepancy_amount_minor)
  .slice(0, 7);

const leakBody = `
  <text x="236" y="88" class="sans" font-size="20" font-weight="700" fill="#0F172A">Revenue Leakage &amp; Recovery Analysis</text>
  <text x="236" y="106" class="sans" font-size="11" fill="#64748B">Canonical exposure enforcing zero double-counting across fee overcharges and settlement batch deductions (USD)</text>

  ${kpiGrid(236, 122, 1018, 92, 4, [
    { label: 'Confirmed Leakage', value: formatMoney(s.confirmedLeakageMinor, CURRENCY, true), note: 'CONFIRMED / INITIATED / RECOVERED', color: '#B91C1C' },
    { label: 'Recovered Amount', value: formatMoney(s.recoveredAmountMinor, CURRENCY, true), note: `Recovery Rate: ${s.recoveryRatePercent.toFixed(2)}%`, color: '#15803D' },
    { label: 'Net Confirmed Leakage', value: formatMoney(s.netConfirmedLeakageMinor, CURRENCY, true), note: `${s.leakageRatePercent.toFixed(3)}% of GTV`, color: '#1D4ED8' },
    { label: 'Outstanding Exposure', value: formatMoney(s.outstandingExposureMinor, CURRENCY, true), note: `Incl. ${formatMoney(s.grossPotentialExposureMinor, CURRENCY, true)} potential`, color: '#B45309' },
  ])}

  <rect x="236" y="232" width="668" height="202" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="256" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Exposure by Investigation Status</text>
  ${statusTotals.map((r, i) => {
    const step = 620 / Math.max(1, statusTotals.length);
    const bx = 266 + i * step;
    const bh = Math.max(4, (r.minor / maxSt) * 116);
    const col = r.st === 'CONFIRMED' ? '#B91C1C' : r.st === 'RECOVERED' ? '#15803D' : r.st === 'OPEN' ? '#B45309' : '#1D4ED8';
    return `
      <rect x="${bx}" y="${392 - bh}" width="${Math.min(58, step - 20)}" height="${bh}" rx="3" fill="${col}" />
      <text x="${bx + Math.min(58, step - 20) / 2}" y="${384 - bh}" text-anchor="middle" class="mono" font-size="9.5" fill="#334155">${esc(formatMoney(r.minor, CURRENCY, true))}</text>
      <text x="${bx + Math.min(58, step - 20) / 2}" y="412" text-anchor="middle" class="sans" font-size="9.5" fill="#475569">${esc(r.st.replace(/_/g, ' '))}</text>
    `;
  }).join('')}

  <rect x="922" y="232" width="332" height="202" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="942" y="258" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Double-Count Prevention Control</text>
  <text x="942" y="280" class="sans" font-size="11" fill="#475569">Overlapping fee overcharges inside short</text>
  <text x="942" y="296" class="sans" font-size="11" fill="#475569">settlement batches are linked via</text>
  <text x="942" y="312" class="mono" font-size="10.5" fill="#0F766E">related_finding_id</text>
  <text x="1062" y="312" class="sans" font-size="11" fill="#475569">and suppressed.</text>
  <line x1="942" y1="340" x2="1234" y2="340" stroke="#F1F5F9" />
  <text x="942" y="368" class="sans" font-size="11" fill="#64748B">Linked suppressed records</text>
  <text x="1234" y="368" text-anchor="end" class="mono" font-size="13" font-weight="600" fill="#0F172A">${formatInt(suppressedCount)}</text>
  <text x="942" y="398" class="sans" font-size="11" fill="#64748B">Duplicate exposure prevented</text>
  <text x="1234" y="398" text-anchor="end" class="mono" font-size="13" font-weight="600" fill="#0F766E">${esc(formatMoney(s.suppressedDuplicateMinor, CURRENCY))}</text>

  <rect x="236" y="452" width="1018" height="248" rx="8" fill="#FFFFFF" stroke="#E2E8F0" />
  <text x="256" y="476" class="sans" font-size="13.5" font-weight="600" fill="#0F172A">Top Canonical Audit Findings Console</text>
  <rect x="236" y="488" width="1018" height="26" fill="#F8FAFC" />
  <text x="256" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Finding ID</text>
  <text x="382" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Reference ID</text>
  <text x="520" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Category</text>
  <text x="748" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Severity</text>
  <text x="920" y="505" text-anchor="end" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Exposure</text>
  <text x="1138" y="505" class="sans" font-size="10.5" font-weight="600" fill="#64748B">Status</text>
  ${topFindings.map((f, i) => {
    const ry = 534 + i * 25;
    const sc = f.severity === 'CRITICAL' ? '#B91C1C' : f.severity === 'HIGH' ? '#B45309' : '#1D4ED8';
    return `
      <line x1="236" y1="${ry - 16}" x2="1254" y2="${ry - 16}" stroke="#F1F5F9" />
      <text x="256" y="${ry}" class="mono" font-size="11" font-weight="600" fill="#0F172A">${esc(f.finding_id)}</text>
      <text x="382" y="${ry}" class="mono" font-size="11" fill="#475569">${esc(f.transaction_id)}</text>
      <text x="520" y="${ry}" class="sans" font-size="11" fill="#334155">${esc(f.anomaly_type.replace(/_/g, ' '))}</text>
      <text x="748" y="${ry}" class="sans" font-size="10.5" font-weight="600" fill="${sc}">${esc(f.severity)}</text>
      <text x="920" y="${ry}" text-anchor="end" class="mono" font-size="11" font-weight="600" fill="#0F172A">${esc(formatMoney(f.discrepancy_amount_minor, CURRENCY))}</text>
      <rect x="1080" y="${ry - 12}" width="154" height="17" rx="3" fill="#FFFFFF" stroke="#CBD5E1" />
      <text x="1088" y="${ry}" class="sans" font-size="10" font-weight="500" fill="#334155">${esc(f.status.replace(/_/g, ' '))}</text>
    `;
  }).join('')}
`;
fs.writeFileSync(path.join(OUT_DIR, '05_leakage_cases.svg'), shell('Leakage & Cases', 'Leakage & Cases', leakBody));

console.log('Generated 5 data-driven SVG dashboard snapshots in docs/snapshots/');
