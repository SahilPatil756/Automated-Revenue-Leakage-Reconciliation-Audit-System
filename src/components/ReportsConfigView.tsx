import { Download, FileText, Play, RotateCcw } from 'lucide-react';
import { formatInt, type CurrencyCode } from '../engine/decimal';
import { downloadTextFile, generateAuditPdfReport } from '../engine/exports';
import {
  CONFIG_YAML_SAMPLE,
  DOCKER_COMPOSE_YAML,
  REQUIREMENTS_TXT,
} from '../engine/powerBiSpecs';
import type { AuditConfig, AuditResult, DatasetBundle } from '../engine/types';
import { Panel, PanelHeader, StatusText } from './ui';

export function ReportsConfigView({
  currency,
  dataset,
  audit,
  config,
  onUpdateConfig,
  onRegenerate,
  onResetOverrides,
}: {
  currency: CurrencyCode;
  dataset: DatasetBundle;
  audit: AuditResult;
  config: AuditConfig;
  onUpdateConfig: (patch: Partial<AuditConfig>) => void;
  onRegenerate: () => void;
  onResetOverrides: () => void;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Automated Reports &amp; Pipeline Configuration
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Generate live PDF executive reports computed directly from active audit figures, adjust synthetic generator parameters, and inspect pipeline execution logs.
        </p>
      </div>

      {/* PDF Report Generation */}
      <Panel>
        <PanelHeader
          title="Management-Ready PDF Reports"
          subtitle={`Computed dynamically from loaded seed #${dataset.seed} (${currency}) — never hardcoded values`}
        />
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          {[
            {
              type: 'DAILY' as const,
              title: 'Daily Audit Report',
              desc: 'Total transactions, GTV, match rate, fee/settlement/refund discrepancies, duplicate webhooks, and exposure summary.',
            },
            {
              type: 'WEEKLY' as const,
              title: 'Weekly Management Report',
              desc: 'Category roll-ups, top merchants by fee discrepancy, recovery progress, and top 10 prioritized findings.',
            },
            {
              type: 'MONTHLY' as const,
              title: 'Monthly Executive Report',
              desc: 'Board-ready financial impact summary, suppressed duplicate proof, top risk areas, and recommended operational actions.',
            },
          ].map((rep) => (
            <div key={rep.type} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileText className="w-4 h-4 text-[#1D4ED8]" />
                  {rep.title}
                </div>
                <p className="text-xs text-slate-500 mt-2 leading-relaxed">{rep.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => generateAuditPdfReport(rep.type, currency, dataset, audit)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download {rep.type.charAt(0) + rep.type.slice(1).toLowerCase()} PDF
              </button>
            </div>
          ))}
        </div>
      </Panel>

      {/* Synthetic Dataset & Audit Parameters */}
      <Panel>
        <PanelHeader
          title="Synthetic Dataset & Audit Parameters"
          subtitle="Mirrors config.yaml controls for reproducible local runs"
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onResetOverrides}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Case Edits
              </button>
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#0D655E] whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Regenerate Dataset
              </button>
            </div>
          }
        />
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Dataset Mode</label>
            <select
              value={config.isCleanMode ? 'clean' : 'injected'}
              onChange={(e) => onUpdateConfig({ isCleanMode: e.target.value === 'clean' })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md text-slate-800"
            >
              <option value="injected">Anomaly-Injected</option>
              <option value="clean">Clean Baseline (0 anomalies)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Transaction Volume</label>
            <select
              value={config.transactionCount}
              onChange={(e) => onUpdateConfig({ transactionCount: Number(e.target.value) })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md text-slate-800 font-mono"
            >
              <option value={1000}>1,000 (Fast)</option>
              <option value={3600}>3,600 (Default)</option>
              <option value={8000}>8,000 (Extended)</option>
              <option value={20000}>20,000 (Full Spec)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Random Seed</label>
            <input
              type="number"
              value={config.seed}
              onChange={(e) => onUpdateConfig({ seed: Number(e.target.value) || 42 })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md font-mono text-slate-800"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Rounding Rule</label>
            <select
              value={config.roundingRule}
              onChange={(e) => onUpdateConfig({ roundingRule: e.target.value as AuditConfig['roundingRule'] })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md font-mono text-slate-800"
            >
              <option value="HALF_UP">HALF_UP</option>
              <option value="HALF_EVEN">HALF_EVEN (Bankers)</option>
              <option value="DOWN">DOWN (Truncate)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Anomaly Rate ({config.anomalyRatePercent}%)</label>
            <input
              type="range"
              min={1}
              max={20}
              step={0.5}
              value={config.anomalyRatePercent}
              onChange={(e) => onUpdateConfig({ anomalyRatePercent: parseFloat(e.target.value) })}
              className="w-full accent-[#1D4ED8] mt-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Settlement SLA (Days)</label>
            <input
              type="number"
              min={1}
              max={10}
              value={config.settlementDelayThresholdDays}
              onChange={(e) => onUpdateConfig({ settlementDelayThresholdDays: Math.max(1, Number(e.target.value) || 3) })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md font-mono text-slate-800"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Fee Tolerance (minor units)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={config.feeDiscrepancyToleranceMinor}
              onChange={(e) => onUpdateConfig({ feeDiscrepancyToleranceMinor: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md font-mono text-slate-800"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Recon Date Tolerance (Days)</label>
            <input
              type="number"
              min={0}
              max={14}
              value={config.reconciliationDateToleranceDays}
              onChange={(e) => onUpdateConfig({ reconciliationDateToleranceDays: Math.max(0, Number(e.target.value) || 2) })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md font-mono text-slate-800"
            />
          </div>
        </div>
      </Panel>

      {/* Execution Run Logs */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Audit Pipeline Execution Log"
          subtitle={`Total wall time: ${audit.durationMs} ms · ${audit.logs.length} modular stages completed`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">Run ID</th>
                <th className="py-2.5 px-4">Stage Summary</th>
                <th className="py-2.5 px-4 text-right">Processed</th>
                <th className="py-2.5 px-4 text-right">Matched / Clean</th>
                <th className="py-2.5 px-4 text-right">Flagged</th>
                <th className="py-2.5 px-4 text-right">Duration</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {audit.logs.map((log) => (
                <tr key={log.run_id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono text-slate-900 font-medium">{log.run_id}</td>
                  <td className="py-2.5 px-4 text-slate-700">{log.stage_summary}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatInt(log.records_processed)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#15803D]">{formatInt(log.records_matched)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#B45309]">{formatInt(log.records_flagged)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">{log.execution_duration_ms} ms</td>
                  <td className="py-2.5 px-4"><StatusText value={log.run_status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Companion Deployment Config Downloads */}
      <Panel>
        <PanelHeader
          title="PostgreSQL & Python Deployment Files"
          subtitle="Downloadable configuration artifacts matching the RevenueGuard repository specification"
        />
        <div className="p-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => downloadTextFile(CONFIG_YAML_SAMPLE, 'config.yaml', 'text/yaml')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            config.yaml
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile(DOCKER_COMPOSE_YAML, 'docker-compose.yml', 'text/yaml')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            docker-compose.yml
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile(REQUIREMENTS_TXT, 'requirements.txt', 'text/plain')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            requirements.txt
          </button>
        </div>
      </Panel>
    </div>
  );
}
