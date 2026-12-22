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
import { Link2, Search, ShieldCheck, X } from 'lucide-react';
import { formatInt, formatMoney, type CurrencyCode } from '../engine/decimal';
import type { AuditFinding, AuditResult, FindingStatus } from '../engine/types';
import { EmptyState, KpiCell, Panel, PanelHeader, StatusText } from './ui';

const ALL_STATUSES: FindingStatus[] = [
  'OPEN',
  'UNDER_INVESTIGATION',
  'CONFIRMED',
  'RECOVERY_INITIATED',
  'RECOVERED',
  'CLOSED',
  'FALSE_POSITIVE',
];

export function LeakageCasesView({
  currency,
  audit,
  onUpdateStatus,
}: {
  currency: CurrencyCode;
  audit: AuditResult;
  onUpdateStatus: (findingId: string, nextStatus: FindingStatus) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [showSuppressed, setShowSuppressed] = useState(false);
  const [selected, setSelected] = useState<AuditFinding | null>(null);

  const s = audit.summariesByCurrency[currency];

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audit.findings
      .filter((f) => f.currency === currency)
      .filter((f) => (showSuppressed ? true : !f.suppressed_duplicate))
      .filter((f) => (statusFilter === 'ALL' ? true : f.status === statusFilter))
      .filter((f) => (severityFilter === 'ALL' ? true : f.severity === severityFilter))
      .filter((f) =>
        q
          ? f.finding_id.toLowerCase().includes(q) ||
            f.transaction_id.toLowerCase().includes(q) ||
            f.anomaly_type.toLowerCase().includes(q) ||
            f.rule_code.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => b.discrepancy_amount_minor - a.discrepancy_amount_minor);
  }, [audit.findings, currency, search, severityFilter, showSuppressed, statusFilter]);

  const statusBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of ALL_STATUSES) map.set(st, 0);
    for (const f of audit.findings) {
      if (f.currency !== currency || f.suppressed_duplicate) continue;
      map.set(f.status, (map.get(f.status) || 0) + f.discrepancy_amount_minor / 100);
    }
    return ALL_STATUSES.map((st) => ({
      status: st.replace(/_/g, ' '),
      exposure: Number((map.get(st) || 0).toFixed(2)),
    })).filter((r) => r.exposure > 0);
  }, [audit.findings, currency]);

  const suppressedCount = audit.findings.filter((f) => f.currency === currency && f.suppressed_duplicate).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Revenue Leakage &amp; Recovery Analysis
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Canonical exposure calculation enforcing zero double-counting. Updating any finding status recalculates all executive KPIs immediately.
        </p>
      </div>

      {/* Formula-based KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell
          label="Confirmed Leakage"
          value={formatMoney(s.confirmedLeakageMinor, currency, true)}
          note="CONFIRMED / INITIATED / RECOVERED"
          tone="red"
        />
        <KpiCell
          label="Recovered Amount"
          value={formatMoney(s.recoveredAmountMinor, currency, true)}
          note={`Recovery Rate: ${s.recoveryRatePercent.toFixed(2)}%`}
          tone="green"
        />
        <KpiCell
          label="Net Confirmed Leakage"
          value={formatMoney(s.netConfirmedLeakageMinor, currency, true)}
          note={`Confirmed minus Recovered (${s.leakageRatePercent.toFixed(3)}% GTV)`}
          tone="blue"
        />
        <KpiCell
          label="Outstanding Exposure"
          value={formatMoney(s.outstandingExposureMinor, currency, true)}
          note={`Includes ${formatMoney(s.grossPotentialExposureMinor, currency, true)} potential`}
          tone="amber"
        />
      </div>

      {/* Anti-double-count control strip + Status Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Panel className="lg:col-span-8">
          <PanelHeader title="Exposure by Investigation Status" subtitle={`Excludes suppressed duplicate links (${currency})`} />
          <div className="p-5">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={statusBreakdown} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }}
                  formatter={(v) => [formatMoney(Math.round(Number(v) * 100), currency), 'Exposure']}
                />
                <Bar dataKey="exposure" fill="#1D4ED8" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="lg:col-span-4 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
              Double-Count Prevention Control
            </div>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              When a fee overcharge is also deducted inside a bank settlement batch, RevenueGuard links the secondary record via <span className="font-mono">related_finding_id</span> and suppresses it from canonical totals.
            </p>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Linked suppressed records</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">{formatInt(suppressedCount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Suppressed amount avoided</span>
              <span className="font-mono tabular-nums font-semibold text-[#0F766E]">
                {formatMoney(s.suppressedDuplicateMinor, currency)}
              </span>
            </div>
          </div>
        </Panel>
      </div>

      {/* Findings Console Table */}
      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 bg-slate-50/50">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search finding ID, txn, or rule"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-[#1D4ED8]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              aria-label="Filter severity"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter investigation status"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer ml-1 select-none">
              <input
                type="checkbox"
                checked={showSuppressed}
                onChange={(e) => setShowSuppressed(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8]"
              />
              Show suppressed links
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          {rows.length === 0 ? (
            <EmptyState title="No findings match filters" description="Try broadening your status or severity filter." />
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Finding ID</th>
                  <th className="py-2.5 px-4">Ref ID</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4 text-right">Exposure</th>
                  <th className="py-2.5 px-4">Investigation Status</th>
                  <th className="py-2.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rows.slice(0, 60).map((f) => (
                  <tr key={f.finding_id} className={`hover:bg-slate-50/70 ${f.suppressed_duplicate ? 'opacity-65' : ''}`}>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <span>{f.finding_id}</span>
                        {f.related_finding_id && (
                          <Link2 className="w-3 h-3 text-slate-400" aria-label={`Linked to ${f.related_finding_id}`} />
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{f.transaction_id}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {f.anomaly_type.replace(/_/g, ' ')}
                      {f.suppressed_duplicate && (
                        <span className="ml-1.5 text-[10px] text-[#0F766E] font-medium">(suppressed)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4"><StatusText value={f.severity} /></td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(f.discrepancy_amount_minor, currency)}
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={f.status}
                        disabled={f.suppressed_duplicate}
                        aria-label={`Change status for ${f.finding_id}`}
                        onChange={(e) => onUpdateStatus(f.finding_id, e.target.value as FindingStatus)}
                        className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        {ALL_STATUSES.map((st) => (
                          <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(f)}
                        className="text-[11px] font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>

      {/* Investigation Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-semibold text-slate-900 font-mono">{selected.finding_id}</h3>
                <p className="text-xs text-slate-500">{selected.rule_code} · {selected.anomaly_type.replace(/_/g, ' ')}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close detail" className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">{selected.description}</p>
              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-100 rounded-md p-3">
                <div>
                  <span className="text-slate-500">Reference ID</span>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">{selected.transaction_id}</div>
                </div>
                <div>
                  <span className="text-slate-500">Gateway / Rail</span>
                  <div className="font-medium text-slate-900 mt-0.5">{selected.gateway_name} · {selected.payment_rail}</div>
                </div>
                <div>
                  <span className="text-slate-500">Exposure</span>
                  <div className="font-mono font-semibold text-[#B91C1C] mt-0.5">{formatMoney(selected.discrepancy_amount_minor, selected.currency)}</div>
                </div>
                <div>
                  <span className="text-slate-500">Recovered</span>
                  <div className="font-mono font-semibold text-[#15803D] mt-0.5">{formatMoney(selected.recovered_amount_minor, selected.currency)}</div>
                </div>
                {selected.related_finding_id && (
                  <div className="col-span-2">
                    <span className="text-slate-500">Linked Canonical Finding</span>
                    <div className="font-mono text-[#0F766E] font-medium mt-0.5">
                      {selected.related_finding_id} {selected.suppressed_duplicate ? '(suppressed to prevent double-counting)' : ''}
                    </div>
                  </div>
                )}
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1">Supporting Evidence</div>
                <div className="font-mono text-[11px] bg-slate-900 text-slate-100 rounded-md p-3 break-words">
                  {selected.evidence}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
