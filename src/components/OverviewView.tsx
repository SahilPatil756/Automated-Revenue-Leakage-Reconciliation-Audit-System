import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatInt, formatMoney, type CurrencyCode } from '../engine/decimal';
import type { AuditResult, DatasetBundle } from '../engine/types';
import { KpiCell, Panel, PanelHeader, StatusText } from './ui';

const CATEGORY_COLORS = ['#1D4ED8', '#0F766E', '#B91C1C', '#B45309', '#475569', '#0284C7'];

export function OverviewView({
  currency,
  dataset,
  audit,
  onNavigate,
}: {
  currency: CurrencyCode;
  dataset: DatasetBundle;
  audit: AuditResult;
  onNavigate: (tab: string) => void;
}) {
  const summary = audit.summariesByCurrency[currency];

  const monthlyTrend = useMemo(() => {
    const map = new Map<string, { month: string; confirmed: number; potential: number; recovered: number }>();
    const txDates = new Map(dataset.transactions.map((t) => [t.transaction_id, t.transaction_date.slice(0, 7)]));
    const stlDates = new Map(dataset.settlements.map((s) => [s.settlement_id, s.settlement_date.slice(0, 7)]));

    for (const f of audit.findings) {
      if (f.currency !== currency || f.suppressed_duplicate || f.status === 'FALSE_POSITIVE') continue;
      const ym = txDates.get(f.transaction_id) || stlDates.get(f.transaction_id) || f.detected_at.slice(0, 7);
      const bucket = map.get(ym) || { month: ym, confirmed: 0, potential: 0, recovered: 0 };
      if (f.status === 'CONFIRMED' || f.status === 'RECOVERY_INITIATED' || f.status === 'RECOVERED') {
        bucket.confirmed += f.discrepancy_amount_minor / 100;
        bucket.recovered += f.recovered_amount_minor / 100;
      } else if (f.status === 'OPEN' || f.status === 'UNDER_INVESTIGATION') {
        bucket.potential += f.discrepancy_amount_minor / 100;
      }
      map.set(ym, bucket);
    }
    return [...map.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((r) => ({
        ...r,
        confirmed: Number(r.confirmed.toFixed(2)),
        potential: Number(r.potential.toFixed(2)),
        recovered: Number(r.recovered.toFixed(2)),
      }));
  }, [audit.findings, currency, dataset.settlements, dataset.transactions]);

  const leakageByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of audit.findings) {
      if (f.currency !== currency || f.suppressed_duplicate || f.status === 'FALSE_POSITIVE') continue;
      if (f.discrepancy_amount_minor <= 0) continue;
      const key = f.anomaly_type.replace(/_/g, ' ');
      map.set(key, (map.get(key) || 0) + f.discrepancy_amount_minor);
    }
    return [...map.entries()]
      .map(([name, minor]) => ({ name, value: Number((minor / 100).toFixed(2)), minor }))
      .sort((a, b) => b.minor - a.minor)
      .slice(0, 6);
  }, [audit.findings, currency]);

  const gatewayPerf = useMemo(() => {
    const map = new Map<
      string,
      { gateway: string; txCount: number; volumeMinor: number; expFeeMinor: number; actFeeMinor: number; reconIssues: number }
    >();
    for (const f of audit.fees) {
      if (f.currency !== currency) continue;
      const row = map.get(f.gateway_name) || {
        gateway: f.gateway_name,
        txCount: 0,
        volumeMinor: 0,
        expFeeMinor: 0,
        actFeeMinor: 0,
        reconIssues: 0,
      };
      row.txCount += 1;
      row.volumeMinor += f.amount_minor;
      row.expFeeMinor += f.expected_fee_minor;
      row.actFeeMinor += f.actual_fee_minor;
      map.set(f.gateway_name, row);
    }
    for (const r of audit.reconciliation) {
      if (r.currency !== currency || r.classification === 'MATCHED') continue;
      if (r.gateway_name === 'N/A') continue;
      const row = map.get(r.gateway_name);
      if (row) row.reconIssues += 1;
    }
    return [...map.values()].sort((a, b) => b.volumeMinor - a.volumeMinor);
  }, [audit.fees, audit.reconciliation, currency]);

  const severityBreakdown = useMemo(() => {
    const order = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const map = new Map<string, { severity: string; count: number; minor: number }>(
      order.map((s) => [s, { severity: s, count: 0, minor: 0 }])
    );
    for (const f of audit.findings) {
      if (f.currency !== currency || f.suppressed_duplicate || f.status === 'FALSE_POSITIVE') continue;
      const row = map.get(f.severity);
      if (row) {
        row.count += 1;
        row.minor += f.discrepancy_amount_minor;
      }
    }
    return order.map((s) => map.get(s)!);
  }, [audit.findings, currency]);

  const reconStatusRows = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of audit.reconciliation) {
      if (r.currency !== currency) continue;
      map.set(r.classification, (map.get(r.classification) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [audit.reconciliation, currency]);

  return (
    <div className="space-y-6">
      {/* Executive heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Executive Financial Audit Overview
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Synthetic dataset · Seed #{dataset.seed} · {dataset.isCleanMode ? 'Clean baseline (no injected anomalies)' : 'Anomaly-injected run'} · Isolated currency: {currency} · Exact minor-unit decimal math
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('leakage')}
          className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Investigate active findings
        </button>
      </div>

      {/* 8-KPI Institutional Grid (single-level hairline grid, zero card sandwiches) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell
          label="Gross Transaction Value"
          value={formatMoney(summary.grossTransactionValueMinor, currency, true)}
          note={`${formatInt(summary.successfulTransactions)} non-failed txns`}
        />
        <KpiCell
          label="Total Transactions"
          value={formatInt(summary.totalTransactions)}
          note={`${formatInt(summary.failedTransactions)} failed · ${formatInt(summary.pendingTransactions)} pending`}
        />
        <KpiCell
          label="Matched Transactions"
          value={formatInt(summary.matchedTransactions)}
          note={`${summary.matchRatePercent.toFixed(2)}% match rate`}
          tone="green"
        />
        <KpiCell
          label="Unmatched Exceptions"
          value={formatInt(summary.unmatchedTransactions)}
          note="Missing, mismatch, or duplicate"
          tone={summary.unmatchedTransactions > 0 ? 'amber' : 'green'}
        />
        <KpiCell
          label="Confirmed Leakage"
          value={formatMoney(summary.confirmedLeakageMinor, currency, true)}
          note="Confirmed, initiating, or recovered"
          tone={summary.confirmedLeakageMinor > 0 ? 'red' : 'green'}
        />
        <KpiCell
          label="Potential Exposure"
          value={formatMoney(summary.grossPotentialExposureMinor, currency, true)}
          note="Open / under review (separate)"
          tone={summary.grossPotentialExposureMinor > 0 ? 'amber' : 'neutral'}
        />
        <KpiCell
          label="Recovered Amount"
          value={formatMoney(summary.recoveredAmountMinor, currency, true)}
          note={`${summary.recoveryRatePercent.toFixed(1)}% recovery rate`}
          tone="green"
        />
        <KpiCell
          label="Net Leakage Rate"
          value={`${summary.leakageRatePercent.toFixed(3)}%`}
          note={`Net: ${formatMoney(summary.netConfirmedLeakageMinor, currency, true)}`}
          tone={summary.leakageRatePercent > 0 ? 'blue' : 'green'}
        />
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Panel className="lg:col-span-7 flex flex-col">
          <PanelHeader
            title="Monthly Leakage & Recovery Trend"
            subtitle={`Confirmed losses, potential review exposure, and recoveries (${currency})`}
          />
          <div className="p-5 flex-1 min-h-[290px]">
            {monthlyTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No discrepancy trend recorded for this clean run.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={monthlyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }}
                    formatter={(val) => [formatMoney(Math.round(Number(val) * 100), currency), '']}
                  />
                  <Area type="monotone" dataKey="potential" name="Potential Exposure" stroke="#B45309" fill="#FEF3C7" fillOpacity={0.65} strokeWidth={2} />
                  <Area type="monotone" dataKey="confirmed" name="Confirmed Leakage" stroke="#B91C1C" fill="#FEE2E2" fillOpacity={0.75} strokeWidth={2} />
                  <Area type="monotone" dataKey="recovered" name="Recovered" stroke="#15803D" fill="#DCFCE7" fillOpacity={0.75} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        <Panel className="lg:col-span-5 flex flex-col">
          <PanelHeader
            title="Exposure by Audit Category"
            subtitle="Canonical findings (suppressed duplicates excluded)"
          />
          <div className="p-5 flex-1 min-h-[290px]">
            {leakageByCategory.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Zero canonical exposure categories detected.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={leakageByCategory} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={140}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }}
                    formatter={(val) => [formatMoney(Math.round(Number(val) * 100), currency), 'Exposure']}
                  />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={20}>
                    {leakageByCategory.map((_, i) => (
                      <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      {/* Bottom Row: Gateway Performance, Severity, Recon Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Panel className="lg:col-span-6 overflow-hidden">
          <PanelHeader
            title="Gateway Performance Summary"
            subtitle={`Expected vs actual processing fees and exception count (${currency})`}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Gateway</th>
                  <th className="py-2.5 px-4 text-right">Billed Txns</th>
                  <th className="py-2.5 px-4 text-right">Volume</th>
                  <th className="py-2.5 px-4 text-right">Fee Variance</th>
                  <th className="py-2.5 px-4 text-right">Exceptions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {gatewayPerf.map((g) => {
                  const feeDiff = g.actFeeMinor - g.expFeeMinor;
                  return (
                    <tr key={g.gateway} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900">{g.gateway}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{formatInt(g.txCount)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(g.volumeMinor, currency, true)}</td>
                      <td className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${feeDiff > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                        {feeDiff > 0 ? '+' : ''}{formatMoney(feeDiff, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{formatInt(g.reconIssues)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel className="lg:col-span-3">
          <PanelHeader title="Anomaly Severity" subtitle="Active findings" />
          <div className="divide-y divide-slate-100">
            {severityBreakdown.map((row) => (
              <div key={row.severity} className="flex items-center justify-between px-4 py-3 text-xs">
                <StatusText value={row.severity} />
                <div className="text-right">
                  <div className="font-mono tabular-nums font-semibold text-slate-900">{formatInt(row.count)}</div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-500">
                    {formatMoney(row.minor, currency, true)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="lg:col-span-3">
          <PanelHeader title="Reconciliation Status" subtitle="By classification" />
          <div className="divide-y divide-slate-100">
            {reconStatusRows.map(([cls, count]) => (
              <div key={cls} className="flex items-center justify-between px-4 py-2.5 text-xs gap-2">
                <StatusText value={cls} />
                <span className="font-mono tabular-nums font-medium text-slate-900">{formatInt(count)}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Financial Control Footer Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
        <span>
          Anti-double-count control: {formatMoney(summary.suppressedDuplicateMinor, currency)} of linked fee-overcharge exposure inside settlement batches was suppressed from totals.
        </span>
        <span>
          Webhook integrity: {formatInt(summary.duplicateWebhookDeliveries)} safe duplicate deliveries excluded from losses · {formatInt(summary.duplicateBusinessProcessing)} duplicate business processings flagged.
        </span>
      </div>
    </div>
  );
}
