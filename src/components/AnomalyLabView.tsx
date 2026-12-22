import { useMemo } from 'react';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatInt, type CurrencyCode } from '../engine/decimal';
import type { AuditConfig, AuditResult } from '../engine/types';
import { EmptyState, KpiCell, Panel, PanelHeader, StatusText } from './ui';

export function AnomalyLabView({
  currency,
  audit,
  config,
  onUpdateConfig,
}: {
  currency: CurrencyCode;
  audit: AuditResult;
  config: AuditConfig;
  onUpdateConfig: (patch: Partial<AuditConfig>) => void;
}) {
  const candidates = useMemo(
    () => audit.statisticalCandidates.filter((c) => c.currency === currency),
    [audit.statisticalCandidates, currency]
  );

  const feePoints = useMemo(() => {
    return candidates
      .filter((c) => c.metric === 'FEE_RATIO')
      .slice(0, 120)
      .map((c) => ({
        x: c.observed_value,
        y: c.z_score,
        id: c.entity_id,
      }));
  }, [candidates]);

  const highCount = candidates.filter((c) => c.severity === 'HIGH' || c.severity === 'CRITICAL').length;
  const iqrCount = candidates.filter((c) => c.iqr_flag).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Anomaly Detection Lab
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Statistical outliers (Z-score &amp; IQR) are explicitly flagged as review candidates — never confirmed fraud or booked financial loss.
        </p>
      </div>

      {/* Controls */}
      <Panel className="p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="font-medium text-slate-700">Z-Score Threshold</span>
              <span className="font-mono tabular-nums font-semibold text-[#1D4ED8]">{config.zScoreThreshold.toFixed(1)}σ</span>
            </div>
            <input
              type="range"
              min={1.8}
              max={4.5}
              step={0.1}
              value={config.zScoreThreshold}
              onChange={(e) => onUpdateConfig({ zScoreThreshold: parseFloat(e.target.value) })}
              className="w-full accent-[#1D4ED8]"
            />
            <div className="flex justify-between text-[11px] text-slate-400 mt-1">
              <span>1.8σ (sensitive)</span>
              <span>4.5σ (strict)</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="font-medium text-slate-700">IQR Fence Multiplier</span>
              <span className="font-mono tabular-nums font-semibold text-[#0F766E]">{config.iqrMultiplier.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={1.0}
              max={3.0}
              step={0.1}
              value={config.iqrMultiplier}
              onChange={(e) => onUpdateConfig({ iqrMultiplier: parseFloat(e.target.value) })}
              className="w-full accent-[#0F766E]"
            />
            <div className="flex justify-between text-[11px] text-slate-400 mt-1">
              <span>1.0× (tight fence)</span>
              <span>3.0× (extreme outliers)</span>
            </div>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell label="Review Candidates" value={formatInt(candidates.length)} note={`Active currency: ${currency}`} tone="blue" />
        <KpiCell label="High / Critical Z" value={formatInt(highCount)} note="Requires analyst triage" tone={highCount > 0 ? 'amber' : 'green'} />
        <KpiCell label="IQR Fence Breaches" value={formatInt(iqrCount)} note={`Q3 + ${config.iqrMultiplier.toFixed(1)} × IQR`} />
        <KpiCell label="Confirmed Fraud Bookings" value="0" note="Policy: review candidates only" tone="green" />
      </div>

      {/* Distribution Scatter */}
      <Panel>
        <PanelHeader
          title="Effective Fee Rate Outliers (Z-Score vs Fee %)"
          subtitle="Points above horizontal threshold indicate billing ratios statistically far from peer mean"
        />
        <div className="p-5">
          {feePoints.length === 0 ? (
            <EmptyState title="No statistical fee outliers" description="Lower the Z-score threshold or disable clean mode to inspect outliers." />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" dataKey="x" name="Fee %" unit="%" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="number" dataKey="y" name="Z-Score" unit="σ" tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{ borderRadius: 6, border: '1px solid #E2E8F0', fontSize: 12 }}
                  formatter={(v, name) => [name === 'Fee %' ? `${v}%` : `${v}σ`, name]}
                />
                <Scatter name="Fee Candidates" data={feePoints} fill="#1D4ED8" fillOpacity={0.75} />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </div>
      </Panel>

      {/* Candidates Table */}
      <Panel className="overflow-hidden">
        <PanelHeader title="Candidate Review Queue" subtitle="Sorted by descending Z-score magnitude" />
        <div className="overflow-x-auto">
          {candidates.length === 0 ? (
            <EmptyState title="Queue is empty" description="No records exceeded the active statistical thresholds." />
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Entity ID</th>
                  <th className="py-2.5 px-4">Metric</th>
                  <th className="py-2.5 px-4 text-right">Observed %</th>
                  <th className="py-2.5 px-4 text-right">Peer Mean %</th>
                  <th className="py-2.5 px-4 text-right">Z-Score</th>
                  <th className="py-2.5 px-4">IQR Flag</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {candidates.slice(0, 50).map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{c.entity_id}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{c.metric}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">{c.observed_value.toFixed(2)}%</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">{c.mean.toFixed(2)}%</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#B45309]">{c.z_score.toFixed(2)}σ</td>
                    <td className="py-2.5 px-4 text-slate-700">{c.iqr_flag ? 'Yes' : 'No'}</td>
                    <td className="py-2.5 px-4"><StatusText value={c.severity} /></td>
                    <td className="py-2.5 px-4 text-slate-500 max-w-xs truncate">{c.note}</td>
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
