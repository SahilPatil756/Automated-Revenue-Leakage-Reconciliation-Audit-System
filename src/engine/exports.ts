import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import { formatInt, formatMoney, toDecimalString, type CurrencyCode } from './decimal';
import { getTopMerchantsByFeeDiscrepancy } from './auditEngine';
import type { AuditResult, DatasetBundle } from './types';

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadTextFile(content: string, filename: string, mime = 'text/csv;charset=utf-8;'): void {
  downloadBlob(new Blob([content], { type: mime }), filename);
}

export async function exportPowerBiBundleZip(dataset: DatasetBundle, audit: AuditResult): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder('dashboard/exports')!;

  const dateSet = new Set<string>();
  dataset.transactions.forEach((t) => dateSet.add(t.transaction_date.slice(0, 10)));
  const dates = [...dateSet].sort();

  folder.file(
    'dim_date.csv',
    buildCsv(
      ['date_key', 'year', 'quarter', 'month', 'month_name', 'day', 'is_weekend'],
      dates.map((d) => {
        const dt = new Date(`${d}T00:00:00Z`);
        const m = dt.getUTCMonth() + 1;
        const dow = dt.getUTCDay();
        return [
          d,
          dt.getUTCFullYear(),
          `Q${Math.ceil(m / 3)}`,
          m,
          dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
          dt.getUTCDate(),
          dow === 0 || dow === 6 ? 'TRUE' : 'FALSE',
        ];
      })
    )
  );

  folder.file(
    'dim_merchant.csv',
    buildCsv(
      ['merchant_id', 'merchant_name', 'industry'],
      dataset.merchants.map((m) => [m.merchant_id, m.merchant_name, m.industry])
    )
  );

  folder.file(
    'dim_gateway.csv',
    buildCsv(
      ['gateway_name'],
      ['Stripe', 'Razorpay', 'Adyen', 'PayU'].map((g) => [g])
    )
  );

  folder.file(
    'dim_payment_rail.csv',
    buildCsv(
      ['payment_rail'],
      ['Credit Card', 'Debit Card', 'UPI', 'Net Banking', 'Wallet'].map((r) => [r])
    )
  );

  folder.file(
    'dim_currency.csv',
    buildCsv(
      ['currency_code', 'currency_name'],
      [
        ['USD', 'US Dollar'],
        ['INR', 'Indian Rupee'],
        ['EUR', 'Euro'],
      ]
    )
  );

  folder.file(
    'fact_transactions.csv',
    buildCsv(
      ['transaction_id', 'customer_id', 'merchant_id', 'date_key', 'gateway_name', 'payment_rail', 'currency', 'amount', 'status', 'recon_classification'],
      audit.reconciliation
        .filter((r) => r.internal_amount_minor !== null)
        .map((r) => [
          r.transaction_id,
          '',
          r.merchant_id,
          r.transaction_date.slice(0, 10),
          r.gateway_name,
          r.payment_rail,
          r.currency,
          toDecimalString(r.internal_amount_minor || 0),
          r.internal_status,
          r.classification,
        ])
    )
  );

  folder.file(
    'fact_settlements.csv',
    buildCsv(
      ['settlement_id', 'gateway_name', 'settlement_date', 'expected_settlement_date', 'delay_days', 'currency', 'gross_amount', 'fees', 'refunds', 'other_adjustments', 'expected_settlement', 'actual_bank_amount', 'settlement_difference', 'issue_type'],
      audit.settlements.map((s) => [
        s.settlement_id,
        s.gateway_name,
        s.settlement_date,
        s.expected_settlement_date,
        s.delay_days,
        s.currency,
        toDecimalString(s.gross_amount_minor),
        toDecimalString(s.fees_minor),
        toDecimalString(s.refunds_minor),
        toDecimalString(s.other_adjustments_minor),
        toDecimalString(s.expected_settlement_minor),
        toDecimalString(s.actual_bank_amount_minor),
        toDecimalString(s.difference_minor),
        s.issue_type,
      ])
    )
  );

  folder.file(
    'fact_gateway_fees.csv',
    buildCsv(
      ['transaction_id', 'gateway_name', 'merchant_id', 'payment_rail', 'currency', 'date_key', 'fee_id', 'amount', 'expected_fee', 'actual_fee', 'fee_discrepancy', 'flagged'],
      audit.fees.map((f) => [
        f.transaction_id,
        f.gateway_name,
        f.merchant_id,
        f.payment_rail,
        f.currency,
        f.transaction_date.slice(0, 10),
        f.fee_id,
        toDecimalString(f.amount_minor),
        toDecimalString(f.expected_fee_minor),
        toDecimalString(f.actual_fee_minor),
        toDecimalString(f.discrepancy_minor),
        f.flagged ? 'TRUE' : 'FALSE',
      ])
    )
  );

  folder.file(
    'fact_refunds.csv',
    buildCsv(
      ['refund_id', 'transaction_id', 'gateway_name', 'currency', 'refund_date', 'original_amount', 'refund_amount', 'refund_status', 'reflected_in_settlement', 'issue_type', 'discrepancy_amount'],
      audit.refunds.map((r) => [
        r.refund_id,
        r.transaction_id,
        r.gateway_name,
        r.currency,
        r.refund_date.slice(0, 10),
        r.original_amount_minor !== null ? toDecimalString(r.original_amount_minor) : '',
        toDecimalString(r.refund_amount_minor),
        r.refund_status,
        r.reflected_in_settlement ? 'TRUE' : 'FALSE',
        r.issue_type,
        toDecimalString(r.discrepancy_minor),
      ])
    )
  );

  folder.file(
    'fact_webhook_events.csv',
    buildCsv(
      ['event_id', 'transaction_id', 'event_type', 'idempotency_key', 'received_at', 'processing_status', 'processing_reference', 'classification', 'financial_impact', 'currency'],
      audit.webhooks.map((w) => [
        w.event_id,
        w.transaction_id,
        w.event_type,
        w.idempotency_key,
        w.received_at,
        w.processing_status,
        w.processing_reference,
        w.classification,
        toDecimalString(w.financial_impact_minor),
        w.currency,
      ])
    )
  );

  folder.file(
    'fact_discounts.csv',
    buildCsv(
      ['transaction_id', 'merchant_id', 'currency', 'date_key', 'order_amount', 'applied_codes', 'expected_discount', 'actual_discount', 'discrepancy_amount', 'issue_type'],
      audit.discounts.map((d) => [
        d.transaction_id,
        d.merchant_id,
        d.currency,
        d.transaction_date.slice(0, 10),
        toDecimalString(d.order_amount_minor),
        d.applied_codes.join('|'),
        toDecimalString(d.expected_discount_minor),
        toDecimalString(d.actual_discount_minor),
        toDecimalString(d.discrepancy_minor),
        d.issue_type,
      ])
    )
  );

  folder.file(
    'fact_audit_findings.csv',
    buildCsv(
      ['finding_id', 'transaction_id', 'gateway_name', 'merchant_id', 'payment_rail', 'anomaly_type', 'rule_code', 'discrepancy_amount', 'currency', 'severity', 'status', 'recovered_amount', 'related_finding_id', 'suppressed_duplicate', 'detected_at', 'description'],
      audit.findings.map((f) => [
        f.finding_id,
        f.transaction_id,
        f.gateway_name,
        f.merchant_id,
        f.payment_rail,
        f.anomaly_type,
        f.rule_code,
        toDecimalString(f.discrepancy_amount_minor),
        f.currency,
        f.severity,
        f.status,
        toDecimalString(f.recovered_amount_minor),
        f.related_finding_id || '',
        f.suppressed_duplicate ? 'TRUE' : 'FALSE',
        f.detected_at,
        f.description,
      ])
    )
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, 'revenueguard_powerbi_exports.zip');
}

export function generateAuditPdfReport(
  reportType: 'DAILY' | 'WEEKLY' | 'MONTHLY',
  currency: CurrencyCode,
  dataset: DatasetBundle,
  audit: AuditResult
): void {
  const s = audit.summariesByCurrency[currency];
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const titleMap = {
    DAILY: 'Daily Audit Report',
    WEEKLY: 'Weekly Audit & Trend Report',
    MONTHLY: 'Monthly Executive Audit Summary',
  };

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 78, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('RevenueGuard', 40, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(titleMap[reportType], 40, 54);
  doc.setFontSize(9);
  doc.text(
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Currency: ${currency}  |  Synthetic Seed: #${dataset.seed}`,
    40,
    68
  );

  // Disclaimer line
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.text(
    'Note: Figures below are computed from the loaded synthetic audit dataset using exact minor-unit decimal arithmetic and do not represent real-company losses.',
    40,
    98
  );

  // Executive KPI Summary Table
  autoTable(doc, {
    startY: 112,
    head: [['Metric', 'Value', 'Audit Control Note']],
    body: [
      ['Gross Transaction Value (excl. FAILED/PENDING)', formatMoney(s.grossTransactionValueMinor, currency), `${formatInt(s.successfulTransactions)} successful/refunded txns`],
      ['Total Transactions Audited', formatInt(s.totalTransactions), `${formatInt(s.failedTransactions)} failed, ${formatInt(s.pendingTransactions)} pending`],
      ['Reconciliation Match Rate', `${s.matchRatePercent.toFixed(2)}%`, `${formatInt(s.matchedTransactions)} matched / ${formatInt(s.unmatchedTransactions)} unmatched`],
      ['Expected vs Actual Settlement', formatMoney(s.expectedSettlementMinor, currency), `Actual: ${formatMoney(s.actualSettlementMinor, currency)} (Diff: ${formatMoney(s.settlementDiffMinor, currency)})`],
      ['Expected vs Actual Fees', formatMoney(s.expectedFeesMinor, currency), `Actual: ${formatMoney(s.actualFeesMinor, currency)} (Disc: ${formatMoney(s.feeDiscrepancyMinor, currency)})`],
      ['Confirmed Leakage', formatMoney(s.confirmedLeakageMinor, currency), 'Status: CONFIRMED, RECOVERY_INITIATED, RECOVERED'],
      ['Potential Exposure', formatMoney(s.grossPotentialExposureMinor, currency), 'Status: OPEN, UNDER_INVESTIGATION (not confirmed)'],
      ['Recovered Amount', formatMoney(s.recoveredAmountMinor, currency), `Recovery Rate: ${s.recoveryRatePercent.toFixed(2)}%`],
      ['Net Confirmed Leakage', formatMoney(s.netConfirmedLeakageMinor, currency), `Leakage Rate: ${s.leakageRatePercent.toFixed(3)}% of GTV`],
      ['Suppressed Duplicate Exposure', formatMoney(s.suppressedDuplicateMinor, currency), 'Prevented from double-counting across fee & settlement'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  // Leakage Breakdown by Category
  const catMap = new Map<string, { count: number; total: number; recovered: number }>();
  for (const f of audit.findings) {
    if (f.currency !== currency || f.suppressed_duplicate || f.status === 'FALSE_POSITIVE') continue;
    const prev = catMap.get(f.anomaly_type) || { count: 0, total: 0, recovered: 0 };
    prev.count += 1;
    prev.total += f.discrepancy_amount_minor;
    prev.recovered += f.recovered_amount_minor;
    catMap.set(f.anomaly_type, prev);
  }

  const nextY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Audit Findings by Category (Canonical Exposure)', 40, nextY);

  autoTable(doc, {
    startY: nextY + 8,
    head: [['Category', 'Cases', 'Exposure', 'Recovered']],
    body: [...catMap.entries()]
      .sort((a, b) => b[1].total - a[1].total)
      .map(([cat, v]) => [
        cat.replace(/_/g, ' '),
        formatInt(v.count),
        formatMoney(v.total, currency),
        formatMoney(v.recovered, currency),
      ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 118, 110], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
  });

  if (reportType === 'MONTHLY' || reportType === 'WEEKLY') {
    const merchants = getTopMerchantsByFeeDiscrepancy(audit, dataset, currency).slice(0, 6);
    const y2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Top Merchants by Fee Discrepancy', 40, y2);

    autoTable(doc, {
      startY: y2 + 8,
      head: [['Merchant', 'Expected Fees', 'Actual Fees', 'Discrepancy', 'Overcharges']],
      body: merchants.map((m) => [
        m.name,
        formatMoney(m.expected, currency),
        formatMoney(m.actual, currency),
        formatMoney(m.discrepancy, currency),
        formatInt(m.count),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
    });
  }

  // Top 10 Findings
  const topFindings = audit.findings
    .filter((f) => f.currency === currency && !f.suppressed_duplicate && f.discrepancy_amount_minor > 0)
    .sort((a, b) => b.discrepancy_amount_minor - a.discrepancy_amount_minor)
    .slice(0, 10);

  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Top 10 Audit Findings Requiring Action', 40, 44);

  autoTable(doc, {
    startY: 56,
    head: [['Finding ID', 'Ref ID', 'Category', 'Severity', 'Status', 'Exposure']],
    body: topFindings.map((f) => [
      f.finding_id,
      f.transaction_id,
      f.anomaly_type.replace(/_/g, ' '),
      f.severity,
      f.status.replace(/_/g, ' '),
      formatMoney(f.discrepancy_amount_minor, currency),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    bodyStyles: { fontSize: 7.5 },
    columnStyles: { 5: { halign: 'right', fontStyle: 'bold' } },
  });

  if (reportType === 'MONTHLY') {
    const recY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Recommended Operational Actions', 40, recY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const actions = [
      '1. Enforce effective-dated fee contract validation checks on gateway fee invoices prior to month-end close.',
      '2. Dispute missing and short bank settlement batches exceeding SLA threshold using linked settlement detail exports.',
      '3. Harden webhook consumer idempotency using unique processing references to block duplicate business processing.',
      '4. Gate promotional coupon engines to check non-combinability flags, expiry dates, and customer tier eligibility.',
      '5. Review duplicate and excessive refund records before payout and track recovery through CLOSED/RECOVERED statuses.',
    ];
    actions.forEach((line, idx) => {
      doc.text(line, 40, recY + 18 + idx * 16, { maxWidth: 515 });
    });
  }

  doc.save(`revenueguard_${reportType.toLowerCase()}_audit_${currency}.pdf`);
}
