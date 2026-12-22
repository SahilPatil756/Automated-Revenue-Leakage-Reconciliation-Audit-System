import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Search } from 'lucide-react';
import { getTopMerchantsByFeeDiscrepancy } from '../engine/auditEngine';
import { formatInt, formatMoney, toDecimalString, type CurrencyCode } from '../engine/decimal';
import { buildCsv, downloadTextFile } from '../engine/exports';
import type { AuditResult, DatasetBundle } from '../engine/types';
import { EmptyState, KpiCell, Panel, PanelHeader } from './ui';

export function FeeAuditView({
  currency,
  dataset,
  audit,
}: {
  currency: CurrencyCode;
  dataset: DatasetBundle;
  audit: AuditResult;
}) {
  const [search, setSearch] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(true);
  const summary = audit.summariesByCurrency[currency];

  const byGateway = useMemo(() => {
    const map = new Map<string, { gateway: string; expected: number; actual: number; diff: number }>();
    for (const f of audit.fees) {
      if (f.currency !== currency) continue;
      const r = map.get(f.gateway_name) || { gateway: f.gateway_name, expected: 0, actual: 0, diff: 0 };
      r.expected += f.expected_fee_minor / 100;
      r.actual += f.actual_fee_minor / 100;
      r.diff += f.discrepancy_minor / 100;
      map.set(f.gateway_name, r);
    }
    return [...map.values()].map((r) => ({
      ...r,
      expected: Number(r.expected.toFixed(2)),
      actual: Number(r.actual.toFixed(2)),
      diff: Number(r.diff.toFixed(2)),
    }));
  }, [audit.fees, currency]);

  const byRail = useMemo(() => {
    const map = new Map<string, { rail: string; expected: number; actual: number; overcharge: number }>();
    for (const f of audit.fees) {
      if (f.currency !== currency) continue;
      const r = map.get(f.payment_rail) || { rail: f.payment_rail, expected: 0, actual: 0, overcharge: 0 };
      r.expected += f.expected_fee_minor / 100;
      r.actual += f.actual_fee_minor / 100;
      if (f.discrepancy_minor > 0) r.overcharge += f.discrepancy_minor / 100;
      map.set(f.payment_rail, r);
    }
    return [...map.values()]
      .map((r) => ({ ...r, overcharge: Number(r.overcharge.toFixed(2)) }))
      .sort((a, b) => b.overcharge - a.overcharge);
  }, [audit.fees, currency]);

  const topMerchants = useMemo(
    () => getTopMerchantsByFeeDiscrepancy(audit, dataset, currency),
    [audit, currency, dataset]
  );

  const feeRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audit.fees
      .filter((f) => f.currency === currency)
      .filter((f) => (flaggedOnly ? f.flagged : true))
      .filter((f) =>
        q
          ? f.transaction_id.toLowerCase().includes(q) ||
            f.gateway_name.toLowerCase().includes(q) ||
            f.fee_id.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => b.discrepancy_minor - a.discrepancy_minor);
  }, [audit.fees, currency, flaggedOnly, search]);

  const overchargeCount = audit.fees.filter((f) => f.currency === currency && f.discrepancy_minor > 2).length;
  const underchargeCount = audit.fees.filter((f) => f.currency === currency && f.discrepancy_minor < -2).length;

  const handleExport = () => {
    const csv = buildCsv(
      ['transaction_id', 'gateway_name', 'merchant_id', 'payment_rail', 'currency', 'date', 'fee_contract', 'amount', 'expected_fee', 'actual_fee', 'discrepancy'],
      feeRows.map((f) => [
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
      ])
    );
    downloadTextFile(csv, `fee_audit_${currency}.csv`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fee &amp; Payment Rail Audit
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Effective-dated fee contracts supporting percentage + fixed fees, min/max caps, tax, and configurable rounding ({currency})
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell
          label="Expected Fees"
          value={formatMoney(summary.expectedFeesMinor, currency, true)}
          note="Contracted effective-dated rate"
        />
        <KpiCell
          label="Actual Fees Charged"
          value={formatMoney(summary.actualFeesMinor, currency, true)}
          note="Billed by payment gateways"
          tone="blue"
        />
        <KpiCell
          label="Net Fee Discrepancy"
          value={formatMoney(summary.feeDiscrepancyMinor, currency, true)}
          note="Actual minus Expected (+ overcharge)"
          tone={summary.feeDiscrepancyMinor > 0 ? 'red' : 'green'}
        />
        <KpiCell
          label="Flagged Billing Rows"
          value={formatInt(overchargeCount + underchargeCount)}
          note={`${formatInt(overchargeCount)} over · ${formatInt(underchargeCount)} under`}
          tone={overchargeCount > 0 ? 'amber' : 'green'}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <Panel>
          <PanelHeader title="Expected vs Actual Fees by Gateway" subtitle={`Positive variance indicates overcharging (${currency})`} />
          <div className="p-5">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={byGateway} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="gateway" tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }}
                  formatter={(v) => [formatMoney(Math.round(Number(v) * 100), currency), '']}
                />
                <Bar dataKey="expected" name="Expected Fee" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={38} />
                <Bar dataKey="actual" name="Actual Fee" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Overcharge Leakage by Payment Rail" subtitle={`Gross positive discrepancies (${currency})`} />
          <div className="p-5">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={byRail} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="rail" width={92} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }}
                  formatter={(v) => [formatMoney(Math.round(Number(v) * 100), currency), 'Overcharge']}
                />
                <Bar dataKey="overcharge" fill="#B91C1C" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Top Merchants by Fee Discrepancy */}
      <Panel className="overflow-hidden">
        <PanelHeader title="Top Merchants by Fee Discrepancy" subtitle={`Ranked by net fee variance (${currency})`} />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">Merchant</th>
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4 text-right">Expected Fees</th>
                <th className="py-2.5 px-4 text-right">Actual Fees</th>
                <th className="py-2.5 px-4 text-right">Discrepancy</th>
                <th className="py-2.5 px-4 text-right">Overcharge Txns</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {topMerchants.map((m) => (
                <tr key={m.merchant_id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{m.name}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{m.merchant_id}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(m.expected, currency)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(m.actual, currency)}</td>
                  <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${m.discrepancy > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                    {m.discrepancy > 0 ? '+' : ''}{formatMoney(m.discrepancy, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatInt(m.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Detailed Fee Discrepancy Table */}
      <Panel className="overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 bg-slate-50/50">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transaction, gateway, or fee ID"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-[#1D4ED8]"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={flaggedOnly}
              onChange={(e) => setFlaggedOnly(e.target.checked)}
              className="rounded border-slate-300 text-[#1D4ED8]"
            />
            Flagged discrepancies only
          </label>
        </div>

        <div className="overflow-x-auto">
          {feeRows.length === 0 ? (
            <EmptyState title="No fee discrepancies found" description="All audited transactions match their effective-dated fee contract within tolerance." />
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Transaction ID</th>
                  <th className="py-2.5 px-4">Gateway</th>
                  <th className="py-2.5 px-4">Rail</th>
                  <th className="py-2.5 px-4">Contract</th>
                  <th className="py-2.5 px-4 text-right">Order Amt</th>
                  <th className="py-2.5 px-4 text-right">Expected Fee</th>
                  <th className="py-2.5 px-4 text-right">Actual Fee</th>
                  <th className="py-2.5 px-4 text-right">Discrepancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {feeRows.slice(0, 60).map((f) => (
                  <tr key={f.transaction_id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{f.transaction_id}</td>
                    <td className="py-2.5 px-4 text-slate-700">{f.gateway_name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{f.payment_rail}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{f.fee_id}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(f.amount_minor, currency)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(f.expected_fee_minor, currency)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">{formatMoney(f.actual_fee_minor, currency)}</td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${f.discrepancy_minor > 0 ? 'text-[#B91C1C]' : f.discrepancy_minor < 0 ? 'text-[#15803D]' : 'text-slate-500'}`}>
                      {f.discrepancy_minor > 0 ? '+' : ''}{formatMoney(f.discrepancy_minor, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    </div>
  );
}
