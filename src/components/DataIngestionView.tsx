import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import {
  ingestAndValidateTransactionsCsv,
  SAMPLE_DIRTY_CSV,
  type CleaningReport,
} from '../engine/csvIngestion';
import { formatInt } from '../engine/decimal';
import { buildCsv, downloadTextFile } from '../engine/exports';
import { EmptyState, KpiCell, Panel, PanelHeader, SegmentedTabs } from './ui';

export function DataIngestionView() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [report, setReport] = useState<CleaningReport>(() =>
    ingestAndValidateTransactionsCsv('sample_dirty_transactions.csv', SAMPLE_DIRTY_CSV)
  );
  const [bucket, setBucket] = useState<'valid' | 'warnings' | 'rejected'>('rejected');

  const handleFile = async (file: File) => {
    const text = await file.text();
    setReport(ingestAndValidateTransactionsCsv(file.name, text));
  };

  const downloadRejectedCsv = () => {
    const csv = buildCsv(
      ['row_number', 'rejection_reasons', 'raw_line'],
      report.rejected.map((r) => [r.rowNumber, r.reasons.join(' | '), r.rawLine])
    );
    downloadTextFile(csv, `rejected_${report.fileName}`);
  };

  const downloadSampleCsv = () => {
    downloadTextFile(SAMPLE_DIRTY_CSV, 'sample_dirty_transactions.csv');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Data Ingestion &amp; Cleaning
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Validates required columns, UTC timestamps, ISO 4217 currencies, positive amounts, and duplicate IDs. Invalid records are quarantined, never silently discarded.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadSampleCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Sample CSV
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload CSV
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Dropzone Hint */}
      <Panel className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
        <div className="text-xs text-slate-700">
          Active file: <span className="font-mono font-medium text-slate-900">{report.fileName}</span>
          <span className="text-slate-400 mx-2">·</span>
          Required columns: <span className="font-mono text-[11px] text-slate-600">transaction_id, customer_id, merchant_id, transaction_date, amount, currency, payment_rail, status</span>
        </div>
        <button
          type="button"
          onClick={() => setReport(ingestAndValidateTransactionsCsv('sample_dirty_transactions.csv', SAMPLE_DIRTY_CSV))}
          className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Reload dirty sample
        </button>
      </Panel>

      {/* Quality Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell label="Total Rows Parsed" value={formatInt(report.totalRows)} note={`${report.normalizedHeaders.length} normalized columns`} />
        <KpiCell label="Valid Records" value={formatInt(report.validCount)} note="Cleared for PostgreSQL load" tone="green" />
        <KpiCell label="Warnings (Cleaned)" value={formatInt(report.warningCount)} note="Status or UTC standardized" tone="amber" />
        <KpiCell label="Rejected (Quarantined)" value={formatInt(report.rejectedCount)} note={`${formatInt(report.duplicateCount)} duplicate source IDs`} tone={report.rejectedCount > 0 ? 'red' : 'green'} />
      </div>

      {/* Buckets Table */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Data Quality Quarantine Results"
          subtitle={`Processed at ${report.processedAt.slice(0, 19).replace('T', ' ')} UTC`}
          action={
            <div className="flex items-center gap-2">
              <SegmentedTabs
                options={[
                  { id: 'rejected', label: 'Rejected', count: report.rejectedCount },
                  { id: 'warnings', label: 'Warnings', count: report.warningCount },
                  { id: 'valid', label: 'Valid', count: report.validCount },
                ]}
                value={bucket}
                onChange={setBucket}
              />
              {bucket === 'rejected' && report.rejected.length > 0 && (
                <button
                  type="button"
                  onClick={downloadRejectedCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Quarantine CSV
                </button>
              )}
            </div>
          }
        />

        <div className="overflow-x-auto">
          {bucket === 'rejected' && (
            report.rejected.length === 0 ? (
              <EmptyState title="Zero rejected rows" description="All rows passed schema, currency, timestamp, and monetary validation." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4 w-20">Row #</th>
                    <th className="py-2.5 px-4">Rejection Reason(s)</th>
                    <th className="py-2.5 px-4">Raw Source Line (Preserved)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.rejected.map((r) => (
                    <tr key={`${r.rowNumber}-${r.rawLine}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{r.rowNumber}</td>
                      <td className="py-2.5 px-4 text-[#B91C1C] font-medium">{r.reasons.join(' · ')}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 max-w-md truncate">{r.rawLine}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {bucket === 'warnings' && (
            report.warnings.length === 0 ? (
              <EmptyState title="No normalization warnings" description="All valid timestamps were already UTC and statuses canonical." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4 w-20">Row #</th>
                    <th className="py-2.5 px-4 w-36">Transaction ID</th>
                    <th className="py-2.5 px-4">Normalization Applied</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.warnings.map((w, i) => (
                    <tr key={i} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{w.rowNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-900">{w.transaction_id}</td>
                      <td className="py-2.5 px-4 text-[#B45309]">{w.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {bucket === 'valid' && (
            report.validSample.length === 0 ? (
              <EmptyState title="No valid rows" description="Upload a CSV containing the required columns to preview cleaned output." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Transaction ID</th>
                    <th className="py-2.5 px-4">Merchant</th>
                    <th className="py-2.5 px-4">Timestamp (UTC)</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Currency</th>
                    <th className="py-2.5 px-4">Rail</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.validSample.map((row) => (
                    <tr key={row.transaction_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-900 font-medium">{row.transaction_id}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{row.merchant_id}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{row.transaction_date}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">{row.amount}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-700">{row.currency}</td>
                      <td className="py-2.5 px-4 text-slate-600">{row.payment_rail}</td>
                      <td className="py-2.5 px-4 text-[#15803D] font-medium">{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      </Panel>
    </div>
  );
}
