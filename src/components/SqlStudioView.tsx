import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { Check, Copy, Download } from 'lucide-react';
import { formatInt, formatMoney, type CurrencyCode } from '../engine/decimal';
import { downloadBlob, downloadTextFile } from '../engine/exports';
import {
  POSTGRES_INDEXES_SQL,
  POSTGRES_SCHEMA_SQL,
  SQL_ANALYTICS_QUERIES,
} from '../engine/sqlLibrary';
import type { AuditResult } from '../engine/types';
import { Panel, PanelHeader } from './ui';

type SelectionId = 'schema' | 'indexes' | string;

export function SqlStudioView({
  currency,
  audit,
}: {
  currency: CurrencyCode;
  audit: AuditResult;
}) {
  const [selectedId, setSelectedId] = useState<SelectionId>('q15');
  const [copied, setCopied] = useState(false);

  const active = useMemo(() => {
    if (selectedId === 'schema') {
      return {
        title: 'PostgreSQL DDL Schema (13 Tables)',
        fileName: 'database/schema.sql',
        description: 'Repeatable schema for revenueguard_db with NUMERIC(18,2), TIMESTAMPTZ, ISO 4217 checks, foreign keys, and uniqueness constraints.',
        sql: POSTGRES_SCHEMA_SQL,
      };
    }
    if (selectedId === 'indexes') {
      return {
        title: 'PostgreSQL Performance Indexes',
        fileName: 'database/indexes.sql',
        description: 'Covering and partial indexes accelerating reconciliation joins, fee contract lookups, and active findings reporting.',
        sql: POSTGRES_INDEXES_SQL,
      };
    }
    const q = SQL_ANALYTICS_QUERIES.find((item) => item.id === selectedId) || SQL_ANALYTICS_QUERIES[0];
    return {
      title: `${String(q.number).padStart(2, '0')}. ${q.title}`,
      fileName: `sql/${q.fileName}`,
      description: q.description,
      sql: q.sql,
    };
  }, [selectedId]);

  const previewRows = useMemo(() => {
    const s = audit.summariesByCurrency[currency];
    if (selectedId === 'q15' || selectedId === 'q11') {
      return [
        { metric: 'Currency', value: currency },
        { metric: 'Gross Transaction Value (excl. FAILED)', value: formatMoney(s.grossTransactionValueMinor, currency) },
        { metric: 'Confirmed Leakage', value: formatMoney(s.confirmedLeakageMinor, currency) },
        { metric: 'Recovered Amount', value: formatMoney(s.recoveredAmountMinor, currency) },
        { metric: 'Net Confirmed Leakage', value: formatMoney(s.netConfirmedLeakageMinor, currency) },
        { metric: 'Potential Exposure (unconfirmed)', value: formatMoney(s.grossPotentialExposureMinor, currency) },
        { metric: 'Leakage Rate %', value: `${s.leakageRatePercent.toFixed(4)}%` },
        { metric: 'Recovery Rate %', value: `${s.recoveryRatePercent.toFixed(2)}%` },
      ];
    }
    if (selectedId === 'q7') {
      return [
        { metric: 'Safe Duplicate Deliveries (zero loss)', value: formatInt(s.duplicateWebhookDeliveries) },
        { metric: 'Duplicate Business Processings (real exposure)', value: formatInt(s.duplicateBusinessProcessing) },
      ];
    }
    if (selectedId === 'q4' || selectedId === 'q10') {
      return [
        { metric: 'Expected Settlement Total', value: formatMoney(s.expectedSettlementMinor, currency) },
        { metric: 'Actual Bank Deposits', value: formatMoney(s.actualSettlementMinor, currency) },
        { metric: 'Settlement Difference', value: formatMoney(s.settlementDiffMinor, currency) },
        { metric: 'Delayed SLA Batches', value: formatInt(audit.settlements.filter((x) => x.currency === currency && x.issue_type === 'DELAYED').length) },
      ];
    }
    if (selectedId === 'q5') {
      return [
        { metric: 'Expected Contracted Fees', value: formatMoney(s.expectedFeesMinor, currency) },
        { metric: 'Actual Gateway Fees', value: formatMoney(s.actualFeesMinor, currency) },
        { metric: 'Net Fee Discrepancy', value: formatMoney(s.feeDiscrepancyMinor, currency) },
      ];
    }
    return [
      { metric: 'Transactions Matched', value: formatInt(s.matchedTransactions) },
      { metric: 'Transactions Unmatched', value: formatInt(s.unmatchedTransactions) },
      { metric: 'Reconciliation Match Rate', value: `${s.matchRatePercent.toFixed(2)}%` },
      { metric: 'Suppressed Duplicate Exposure', value: formatMoney(s.suppressedDuplicateMinor, currency) },
    ];
  }, [audit.settlements, audit.summariesByCurrency, currency, selectedId]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(active.sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadAllZip = async () => {
    const zip = new JSZip();
    zip.file('database/schema.sql', POSTGRES_SCHEMA_SQL);
    zip.file('database/indexes.sql', POSTGRES_INDEXES_SQL);
    for (const q of SQL_ANALYTICS_QUERIES) {
      zip.file(`sql/${q.fileName}`, q.sql);
    }
    zip.file(
      'sql/README.md',
      `# RevenueGuard PostgreSQL Analytics Suite\n\nExecute against revenueguard_db using psql:\n\npsql -U revenueguard -d revenueguard_db -f database/schema.sql\npsql -U revenueguard -d revenueguard_db -f database/indexes.sql\npsql -U revenueguard -d revenueguard_db -v start_date="'2026-06-01'" -v end_date="'2026-12-01'" -f sql/15_executive_financial_audit_summary.sql\n`
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, 'revenueguard_sql_suite.zip');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            SQL Analytics Studio
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            PostgreSQL schema DDL, performance indexes, and all 15 parameterized executable analytics queries.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleDownloadAllZip()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Download SQL Suite (.zip)
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar List */}
        <Panel className="lg:col-span-4 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-slate-900">
            Database DDL
          </div>
          <div className="divide-y divide-slate-100">
            {[
              { id: 'schema', label: 'schema.sql (13 tables)' },
              { id: 'indexes', label: 'indexes.sql (12 indexes)' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full text-left px-4 py-2.5 text-xs font-mono transition-colors ${
                  selectedId === item.id
                    ? 'bg-blue-50 text-[#1D4ED8] font-medium'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="px-4 py-3 border-y border-slate-100 text-xs font-semibold text-slate-900">
            15 Analytics Queries
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {SQL_ANALYTICS_QUERIES.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setSelectedId(q.id)}
                className={`w-full text-left px-4 py-2.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                  selectedId === q.id
                    ? 'bg-blue-50 text-[#1D4ED8] font-medium'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">
                  <span className="font-mono text-[11px] opacity-60 mr-2">{String(q.number).padStart(2, '0')}</span>
                  {q.title}
                </span>
                <span className="text-[10px] text-slate-400 shrink-0">{q.category}</span>
              </button>
            ))}
          </div>
        </Panel>

        {/* Active Script Viewer + Live Output */}
        <div className="lg:col-span-8 space-y-6">
          <Panel className="overflow-hidden">
            <PanelHeader
              title={active.title}
              subtitle={`${active.fileName} · ${active.description}`}
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile(active.sql, active.fileName.split('/').pop() || 'query.sql', 'text/sql')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .sql
                  </button>
                </div>
              }
            />
            <pre className="p-5 bg-slate-950 text-slate-100 text-[12px] font-mono leading-relaxed overflow-x-auto max-h-[420px]">
              <code>{active.sql}</code>
            </pre>
          </Panel>

          <Panel className="overflow-hidden">
            <PanelHeader
              title="Equivalent Live Engine Output"
              subtitle={`Computed directly from the loaded synthetic dataset (${currency})`}
            />
            <div className="divide-y divide-slate-100">
              {previewRows.map((row) => (
                <div key={row.metric} className="flex items-center justify-between px-5 py-2.5 text-xs">
                  <span className="text-slate-600">{row.metric}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">{row.value}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
