import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { exportPowerBiBundleZip } from '../engine/exports';
import { DATA_DICTIONARY, DAX_MEASURES } from '../engine/powerBiSpecs';
import type { AuditResult, DatasetBundle } from '../engine/types';
import { Panel, PanelHeader } from './ui';

export function PowerBiSpecView({
  dataset,
  audit,
}: {
  dataset: DatasetBundle;
  audit: AuditResult;
}) {
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const handleCopy = async (name: string, dax: string) => {
    await navigator.clipboard.writeText(dax);
    setCopiedName(name);
    setTimeout(() => setCopiedName(null), 1500);
  };

  const handleExportBundle = async () => {
    setExporting(true);
    try {
      await exportPowerBiBundleZip(dataset, audit);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Power BI Star Schema &amp; DAX
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Export all 12 analytics-ready CSV tables for manual PBIX authoring. Note: Power BI Desktop (.pbix) is Windows-only and not bundled in this browser runtime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportBundle()}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#0D655E] disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          {exporting ? 'Preparing ZIP…' : 'Export 12 CSV Tables (.zip)'}
        </button>
      </div>

      {/* Star Schema Diagram (Clean inline SVG) */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Star-Schema Data Model"
          subtitle="All relationships are unidirectional 1-to-many (*:1) from dimension tables to fact tables to prevent ambiguous joins and double-counting."
        />
        <div className="p-4 overflow-x-auto bg-slate-50/40">
          <svg viewBox="0 0 920 340" className="w-full min-w-[700px] h-auto" role="img" aria-label="Power BI Star Schema Relationship Diagram">
            {/* Connector lines */}
            {[
              [170, 56, 360, 120],
              [170, 126, 360, 130],
              [170, 196, 360, 145],
              [170, 266, 360, 175],
              [750, 76, 560, 130],
              [750, 146, 560, 170],
              [750, 216, 560, 200],
              [750, 286, 560, 250],
            ].map(([x1, y1, x2, y2], idx) => (
              <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="4 3" />
            ))}

            {/* Left Dimensions */}
            {[
              { y: 30, title: 'DimDate', key: 'PK: date_key' },
              { y: 100, title: 'DimMerchant', key: 'PK: merchant_id' },
              { y: 170, title: 'DimGateway', key: 'PK: gateway_name' },
              { y: 240, title: 'DimPaymentRail', key: 'PK: payment_rail' },
            ].map((d) => (
              <g key={d.title} transform={`translate(20, ${d.y})`}>
                <rect width="150" height="52" rx="6" fill="#FFFFFF" stroke="#0F766E" strokeWidth="1.5" />
                <rect width="150" height="22" rx="6" fill="#0F766E" />
                <rect y="14" width="150" height="8" fill="#0F766E" />
                <text x="10" y="15" fontSize="11" fontWeight="600" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif">{d.title}</text>
                <text x="10" y="40" fontSize="10" fill="#475569" fontFamily="IBM Plex Mono, monospace">{d.key}</text>
              </g>
            ))}

            {/* Center Fact Cluster */}
            {[
              { y: 26, title: 'FactTransactions', desc: '1 row / transaction_id' },
              { y: 80, title: 'FactGatewayFees', desc: '1 row / billed tx' },
              { y: 134, title: 'FactSettlements', desc: '1 row / settlement_id' },
              { y: 188, title: 'FactRefunds', desc: '1 row / refund_id' },
              { y: 242, title: 'FactAuditFindings', desc: '1 row / finding_id' },
            ].map((f) => (
              <g key={f.title} transform={`translate(360, ${f.y})`}>
                <rect width="200" height="44" rx="6" fill="#FFFFFF" stroke="#1D4ED8" strokeWidth="1.5" />
                <text x="12" y="19" fontSize="11" fontWeight="600" fill="#0F172A" fontFamily="Plus Jakarta Sans, sans-serif">{f.title}</text>
                <text x="12" y="34" fontSize="10" fill="#64748B" fontFamily="IBM Plex Mono, monospace">{f.desc}</text>
              </g>
            ))}

            {/* Right Supporting Facts & Currency Dim */}
            {[
              { y: 50, title: 'DimCurrency', key: 'PK: currency_code', fill: '#0F766E' },
              { y: 120, title: 'FactWebhookEvents', key: '1 row / event_id', fill: '#1D4ED8' },
              { y: 190, title: 'FactDiscounts', key: '1 row / tx_id', fill: '#1D4ED8' },
              { y: 260, title: 'DimSeverity / Anomaly', key: 'Filter lookups', fill: '#475569' },
            ].map((d) => (
              <g key={d.title} transform={`translate(750, ${d.y})`}>
                <rect width="150" height="52" rx="6" fill="#FFFFFF" stroke={d.fill} strokeWidth="1.5" />
                <rect width="150" height="22" rx="6" fill={d.fill} />
                <rect y="14" width="150" height="8" fill={d.fill} />
                <text x="10" y="15" fontSize="10.5" fontWeight="600" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif">{d.title}</text>
                <text x="10" y="40" fontSize="9.5" fill="#475569" fontFamily="IBM Plex Mono, monospace">{d.key}</text>
              </g>
            ))}
          </svg>
        </div>
      </Panel>

      {/* Data Dictionary */}
      <Panel className="overflow-hidden">
        <PanelHeader title="Star-Schema Data Dictionary" subtitle="Exact table grain, primary keys, and foreign keys matching exported CSV files" />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">Table</th>
                <th className="py-2.5 px-4">Grain</th>
                <th className="py-2.5 px-4">Primary Key</th>
                <th className="py-2.5 px-4">Foreign Keys</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {DATA_DICTIONARY.map((row) => (
                <tr key={row.table} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{row.table}</td>
                  <td className="py-2.5 px-4 text-slate-700">{row.grain}</td>
                  <td className="py-2.5 px-4 font-mono text-[#1D4ED8]">{row.pk}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{row.fks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* DAX Measures */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title={`DAX Measures (${DAX_MEASURES.length} definitions)`}
          subtitle="Matches exact exported column names in dashboard/exports/*.csv"
        />
        <div className="divide-y divide-slate-100">
          {DAX_MEASURES.map((m) => (
            <div key={m.name} className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{m.name}</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-500">{m.folder}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{m.contextNote}</p>
                <pre className="mt-2.5 p-3 bg-slate-950 text-slate-100 rounded text-[11.5px] font-mono overflow-x-auto leading-relaxed">
                  <code>{m.dax}</code>
                </pre>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(m.name, m.dax)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 self-start"
              >
                {copiedName === m.name ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedName === m.name ? 'Copied' : 'Copy DAX'}
              </button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
