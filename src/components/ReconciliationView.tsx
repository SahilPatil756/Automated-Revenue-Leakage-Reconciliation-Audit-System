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
import { formatInt, formatMoney, toDecimalString, type CurrencyCode } from '../engine/decimal';
import { buildCsv, downloadTextFile } from '../engine/exports';
import type { AuditResult } from '../engine/types';
import { EmptyState, KpiCell, Panel, PanelHeader, SegmentedTabs, StatusText } from './ui';

export function ReconciliationView({
  currency,
  audit,
}: {
  currency: CurrencyCode;
  audit: AuditResult;
}) {
  const [subTab, setSubTab] = useState<'transactions' | 'settlements'>('transactions');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [stlFilter, setStlFilter] = useState<string>('ALL');

  const summary = audit.summariesByCurrency[currency];

  const txRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audit.reconciliation
      .filter((r) => r.currency === currency)
      .filter((r) => (classFilter === 'ALL' ? true : r.classification === classFilter))
      .filter((r) =>
        q
          ? r.transaction_id.toLowerCase().includes(q) ||
            (r.gateway_transaction_id || '').toLowerCase().includes(q) ||
            r.gateway_name.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => (a.classification === 'MATCHED' ? 1 : -1) - (b.classification === 'MATCHED' ? 1 : -1) || b.diff_minor - a.diff_minor);
  }, [audit.reconciliation, classFilter, currency, search]);

  const stlRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audit.settlements
      .filter((s) => s.currency === currency)
      .filter((s) => (stlFilter === 'ALL' ? true : s.issue_type === stlFilter))
      .filter((s) =>
        q ? s.settlement_id.toLowerCase().includes(q) || s.gateway_name.toLowerCase().includes(q) : true
      )
      .sort((a, b) => Math.abs(b.difference_minor) - Math.abs(a.difference_minor));
  }, [audit.settlements, currency, search, stlFilter]);

  const stlChartData = useMemo(() => {
    const map = new Map<string, { gateway: string; expected: number; actual: number; delayed: number }>();
    for (const s of audit.settlements) {
      if (s.currency !== currency) continue;
      const row = map.get(s.gateway_name) || { gateway: s.gateway_name, expected: 0, actual: 0, delayed: 0 };
      row.expected += s.expected_settlement_minor / 100;
      row.actual += s.actual_bank_amount_minor / 100;
      if (s.issue_type === 'DELAYED') row.delayed += 1;
      map.set(s.gateway_name, row);
    }
    return [...map.values()].map((r) => ({
      ...r,
      expected: Number(r.expected.toFixed(2)),
      actual: Number(r.actual.toFixed(2)),
    }));
  }, [audit.settlements, currency]);

  const handleExport = () => {
    if (subTab === 'transactions') {
      const csv = buildCsv(
        ['transaction_id', 'gateway_transaction_id', 'gateway_name', 'merchant_id', 'payment_rail', 'currency', 'internal_amount', 'gateway_amount', 'internal_status', 'gateway_status', 'classification', 'match_method', 'match_confidence'],
        txRows.map((r) => [
          r.transaction_id,
          r.gateway_transaction_id || '',
          r.gateway_name,
          r.merchant_id,
          r.payment_rail,
          r.currency,
          r.internal_amount_minor !== null ? toDecimalString(r.internal_amount_minor) : '',
          r.gateway_amount_minor !== null ? toDecimalString(r.gateway_amount_minor) : '',
          r.internal_status || '',
          r.gateway_status || '',
          r.classification,
          r.match_method,
          r.match_confidence,
        ])
      );
      downloadTextFile(csv, `transaction_reconciliation_${currency}.csv`);
    } else {
      const csv = buildCsv(
        ['settlement_id', 'gateway_name', 'expected_date', 'settlement_date', 'delay_days', 'currency', 'gross', 'fees', 'refunds', 'expected_settlement', 'actual_bank', 'difference', 'issue_type'],
        stlRows.map((s) => [
          s.settlement_id,
          s.gateway_name,
          s.expected_settlement_date,
          s.settlement_date,
          s.delay_days,
          s.currency,
          toDecimalString(s.gross_amount_minor),
          toDecimalString(s.fees_minor),
          toDecimalString(s.refunds_minor),
          toDecimalString(s.expected_settlement_minor),
          toDecimalString(s.actual_bank_amount_minor),
          toDecimalString(s.difference_minor),
          s.issue_type,
        ])
      );
      downloadTextFile(csv, `settlement_reconciliation_${currency}.csv`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Transaction &amp; Settlement Reconciliation
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Exact ID matching with controlled fallback (never amount alone) and net settlement formula verification ({currency})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SegmentedTabs
            options={[
              { id: 'transactions', label: 'Transactions', count: summary.totalTransactions },
              { id: 'settlements', label: 'Settlements', count: audit.settlements.filter((s) => s.currency === currency).length },
            ]}
            value={subTab}
            onChange={setSubTab}
          />
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell
          label="Match Rate"
          value={`${summary.matchRatePercent.toFixed(2)}%`}
          note={`${formatInt(summary.matchedTransactions)} matched records`}
          tone="green"
        />
        <KpiCell
          label="Expected Settlement"
          value={formatMoney(summary.expectedSettlementMinor, currency, true)}
          note="Gross - Fees - Refunds - Adj"
        />
        <KpiCell
          label="Actual Bank Deposit"
          value={formatMoney(summary.actualSettlementMinor, currency, true)}
          note="Bank statement total"
          tone="blue"
        />
        <KpiCell
          label="Settlement Difference"
          value={formatMoney(summary.settlementDiffMinor, currency, true)}
          note="Expected minus Actual"
          tone={summary.settlementDiffMinor > 0 ? 'red' : 'green'}
        />
      </div>

      {subTab === 'settlements' && (
        <Panel>
          <PanelHeader
            title="Expected vs Actual Settlement by Gateway"
            subtitle={`Aggregated settlement batches (${currency})`}
          />
          <div className="p-5">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stlChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="gateway" tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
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
                <Bar dataKey="expected" name="Expected Settlement" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={44} />
                <Bar dataKey="actual" name="Actual Bank Deposit" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      )}

      {/* Filter toolbar + Data Grid */}
      <Panel className="overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 bg-slate-50/50">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={subTab === 'transactions' ? 'Search transaction or gateway ID' : 'Search settlement ID or gateway'}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-[#1D4ED8]"
            />
          </div>
          {subTab === 'transactions' ? (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter reconciliation classification"
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
            >
              <option value="ALL">All Classifications</option>
              <option value="MATCHED">Matched</option>
              <option value="MISSING_GATEWAY_RECORD">Missing Gateway Record</option>
              <option value="MISSING_INTERNAL_RECORD">Missing Internal Record</option>
              <option value="AMOUNT_MISMATCH">Amount Mismatch</option>
              <option value="STATUS_MISMATCH">Status Mismatch</option>
              <option value="POTENTIAL_DUPLICATE">Potential Duplicate</option>
            </select>
          ) : (
            <select
              value={stlFilter}
              onChange={(e) => setStlFilter(e.target.value)}
              aria-label="Filter settlement issue type"
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
            >
              <option value="ALL">All Settlement Batches</option>
              <option value="MISSING">Missing Deposit</option>
              <option value="PARTIAL">Partial Settlement</option>
              <option value="DELAYED">Delayed SLA</option>
              <option value="EXCESS">Excess Deposit</option>
              <option value="NOMINAL">Nominal</option>
            </select>
          )}
        </div>

        <div className="overflow-x-auto">
          {subTab === 'transactions' ? (
            txRows.length === 0 ? (
              <EmptyState title="No matching transactions" description="Adjust your search query or classification filter." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Transaction ID</th>
                    <th className="py-2.5 px-4">Gateway</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4 text-right">Internal</th>
                    <th className="py-2.5 px-4 text-right">Gateway</th>
                    <th className="py-2.5 px-4">Statuses</th>
                    <th className="py-2.5 px-4">Method</th>
                    <th className="py-2.5 px-4">Classification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {txRows.slice(0, 60).map((r) => (
                    <tr key={r.key} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{r.transaction_id}</td>
                      <td className="py-2.5 px-4 text-slate-700">{r.gateway_name}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{r.transaction_date.slice(0, 10)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {r.internal_amount_minor !== null ? formatMoney(r.internal_amount_minor, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {r.gateway_amount_minor !== null ? formatMoney(r.gateway_amount_minor, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-600">
                        {r.internal_status || 'MISSING'} / {r.gateway_status || 'MISSING'}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-500">
                        {r.match_method} · {Math.round(r.match_confidence * 100)}%
                      </td>
                      <td className="py-2.5 px-4"><StatusText value={r.classification} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : stlRows.length === 0 ? (
            <EmptyState title="No settlement batches found" description="Adjust your search query or settlement filter." />
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Settlement ID</th>
                  <th className="py-2.5 px-4">Gateway</th>
                  <th className="py-2.5 px-4">Settled / SLA</th>
                  <th className="py-2.5 px-4 text-right">Gross</th>
                  <th className="py-2.5 px-4 text-right">Fees + Refunds</th>
                  <th className="py-2.5 px-4 text-right">Expected Net</th>
                  <th className="py-2.5 px-4 text-right">Actual Bank</th>
                  <th className="py-2.5 px-4 text-right">Difference</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {stlRows.slice(0, 60).map((s) => (
                  <tr key={s.settlement_id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{s.settlement_id}</td>
                    <td className="py-2.5 px-4 text-slate-700">{s.gateway_name}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                      {s.settlement_date}
                      {s.delay_days > 0 && <span className="text-[#B45309] ml-1">(+{s.delay_days}d)</span>}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(s.gross_amount_minor, currency)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                      {formatMoney(s.fees_minor + s.refunds_minor, currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">{formatMoney(s.expected_settlement_minor, currency)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(s.actual_bank_amount_minor, currency)}</td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${s.difference_minor > 0 ? 'text-[#B91C1C]' : s.difference_minor < 0 ? 'text-[#1D4ED8]' : 'text-[#15803D]'}`}>
                      {formatMoney(s.difference_minor, currency)}
                    </td>
                    <td className="py-2.5 px-4"><StatusText value={s.issue_type} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-4 py-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between">
          <span>Showing up to 60 rows sorted by exception priority. Use Export CSV for full population.</span>
          <span className="font-mono tabular-nums">{subTab === 'transactions' ? formatInt(txRows.length) : formatInt(stlRows.length)} total</span>
        </div>
      </Panel>
    </div>
  );
}
