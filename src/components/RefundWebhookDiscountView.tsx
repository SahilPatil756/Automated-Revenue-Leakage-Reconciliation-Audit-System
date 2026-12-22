import { useMemo, useState } from 'react';
import { formatInt, formatMoney, type CurrencyCode } from '../engine/decimal';
import type { AuditResult } from '../engine/types';
import { EmptyState, KpiCell, Panel, PanelHeader, SegmentedTabs, StatusText } from './ui';

export function RefundWebhookDiscountView({
  currency,
  audit,
}: {
  currency: CurrencyCode;
  audit: AuditResult;
}) {
  const [subTab, setSubTab] = useState<'refunds' | 'webhooks' | 'discounts'>('refunds');
  const [onlyIssues, setOnlyIssues] = useState(true);

  const refundRows = useMemo(
    () =>
      audit.refunds
        .filter((r) => r.currency === currency)
        .filter((r) => (onlyIssues ? r.issue_type !== 'VALID' : true))
        .sort((a, b) => b.discrepancy_minor - a.discrepancy_minor),
    [audit.refunds, currency, onlyIssues]
  );

  const webhookRows = useMemo(
    () =>
      audit.webhooks
        .filter((w) => w.currency === currency)
        .filter((w) => (onlyIssues ? w.classification !== 'LEGITIMATE_UPDATE' : true))
        .sort((a, b) => b.financial_impact_minor - a.financial_impact_minor),
    [audit.webhooks, currency, onlyIssues]
  );

  const discountRows = useMemo(
    () =>
      audit.discounts
        .filter((d) => d.currency === currency)
        .filter((d) => (onlyIssues ? d.discrepancy_minor > 0 : true))
        .sort((a, b) => b.discrepancy_minor - a.discrepancy_minor),
    [audit.discounts, currency, onlyIssues]
  );

  const whStats = useMemo(() => {
    const all = audit.webhooks.filter((w) => w.currency === currency);
    return {
      legit: all.filter((w) => w.classification === 'LEGITIMATE_UPDATE').length,
      dupDelivery: all.filter((w) => w.classification === 'DUPLICATE_DELIVERY').length,
      dupProcessing: all.filter((w) => w.classification === 'DUPLICATE_BUSINESS_PROCESSING').length,
      dupImpactMinor: all
        .filter((w) => w.classification === 'DUPLICATE_BUSINESS_PROCESSING')
        .reduce((a, w) => a + w.financial_impact_minor, 0),
    };
  }, [audit.webhooks, currency]);

  const summary = audit.summariesByCurrency[currency];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Refund, Webhook &amp; Discount Audit
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Distinguishing safe duplicate webhook deliveries from duplicate processing, refund anomalies, and prohibited promo stacking ({currency})
          </p>
        </div>
        <SegmentedTabs
          options={[
            { id: 'refunds', label: 'Refunds', count: audit.refunds.filter((r) => r.currency === currency && r.issue_type !== 'VALID').length },
            { id: 'webhooks', label: 'Webhooks', count: whStats.dupDelivery + whStats.dupProcessing },
            { id: 'discounts', label: 'Discounts', count: summary.unauthorizedDiscountCount },
          ]}
          value={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <KpiCell
          label="Total Refunds Audited"
          value={formatMoney(summary.totalRefundsMinor, currency, true)}
          note={`Discrepancy: ${formatMoney(summary.refundDiscrepancyMinor, currency, true)}`}
          tone={summary.refundDiscrepancyMinor > 0 ? 'amber' : 'neutral'}
        />
        <KpiCell
          label="Duplicate Deliveries (Safe)"
          value={formatInt(whStats.dupDelivery)}
          note="Zero financial loss ($0 exposure)"
          tone="blue"
        />
        <KpiCell
          label="Duplicate Processing (Loss)"
          value={formatInt(whStats.dupProcessing)}
          note={`Exposure: ${formatMoney(whStats.dupImpactMinor, currency, true)}`}
          tone={whStats.dupProcessing > 0 ? 'red' : 'green'}
        />
        <KpiCell
          label="Unauthorized Discounts"
          value={formatMoney(summary.unauthorizedDiscountMinor, currency, true)}
          note={`${formatInt(summary.unauthorizedDiscountCount)} stacked / expired orders`}
          tone={summary.unauthorizedDiscountMinor > 0 ? 'amber' : 'green'}
        />
      </div>

      {subTab === 'webhooks' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-[#15803D]">1. Legitimate Event Updates</div>
            <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">{formatInt(whStats.legit)}</div>
            <p className="text-[11px] text-slate-500 mt-1">
              Distinct lifecycle transitions (e.g. payment.created to payment.succeeded) for the same order.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-[#1D4ED8]">2. Duplicate Deliveries (No Loss)</div>
            <div className="text-2xl font-mono tabular-nums font-semibold text-slate-900 mt-1">{formatInt(whStats.dupDelivery)}</div>
            <p className="text-[11px] text-slate-500 mt-1">
              Repeated idempotency key safely ignored by receiver. Explicitly assigned zero financial exposure.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-[#B91C1C]">3. Duplicate Business Processing</div>
            <div className="text-2xl font-mono tabular-nums font-semibold text-[#B91C1C] mt-1">{formatInt(whStats.dupProcessing)}</div>
            <p className="text-[11px] text-slate-500 mt-1">
              Distinct processing references executed more than once for payment.succeeded — real exposure logged.
            </p>
          </div>
        </div>
      )}

      {/* Main Detail Table */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title={
            subTab === 'refunds'
              ? 'Refund Reconciliation Findings'
              : subTab === 'webhooks'
              ? 'Webhook Event Classification Log'
              : 'Promotional Discount Rule Validation'
          }
          subtitle={
            subTab === 'discounts'
              ? 'Combinable promotions (e.g. LOYAL5 + FLASH8) are allowed and never falsely flagged as unauthorized stacking.'
              : 'Filtered by active currency cohort'
          }
          action={
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyIssues}
                onChange={(e) => setOnlyIssues(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8]"
              />
              Show exceptions only
            </label>
          }
        />

        <div className="overflow-x-auto">
          {subTab === 'refunds' && (
            refundRows.length === 0 ? (
              <EmptyState title="No refund discrepancies" description="All refund records match original transactions and settlement statements." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Refund ID</th>
                    <th className="py-2.5 px-4">Transaction ID</th>
                    <th className="py-2.5 px-4">Gateway</th>
                    <th className="py-2.5 px-4 text-right">Original</th>
                    <th className="py-2.5 px-4 text-right">Refund Amt</th>
                    <th className="py-2.5 px-4">In Settlement</th>
                    <th className="py-2.5 px-4 text-right">Discrepancy</th>
                    <th className="py-2.5 px-4">Audit Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {refundRows.slice(0, 60).map((r) => (
                    <tr key={r.refund_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{r.refund_id}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{r.transaction_id}</td>
                      <td className="py-2.5 px-4 text-slate-700">{r.gateway_name}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {r.original_amount_minor !== null ? formatMoney(r.original_amount_minor, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">{formatMoney(r.refund_amount_minor, currency)}</td>
                      <td className="py-2.5 px-4 text-slate-600">{r.reflected_in_settlement ? 'Yes' : 'No'}</td>
                      <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${r.discrepancy_minor > 0 ? 'text-[#B91C1C]' : 'text-slate-500'}`}>
                        {formatMoney(r.discrepancy_minor, currency)}
                      </td>
                      <td className="py-2.5 px-4"><StatusText value={r.issue_type} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {subTab === 'webhooks' && (
            webhookRows.length === 0 ? (
              <EmptyState title="No duplicate webhook events" description="All webhook deliveries processed cleanly with unique idempotency keys." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Event ID</th>
                    <th className="py-2.5 px-4">Transaction ID</th>
                    <th className="py-2.5 px-4">Event Type</th>
                    <th className="py-2.5 px-4">Processing Ref</th>
                    <th className="py-2.5 px-4">Classification</th>
                    <th className="py-2.5 px-4 text-right">Financial Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {webhookRows.slice(0, 60).map((w) => (
                    <tr key={w.event_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{w.event_id}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">{w.transaction_id}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">{w.event_type}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{w.processing_reference}</td>
                      <td className="py-2.5 px-4"><StatusText value={w.classification} /></td>
                      <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${w.financial_impact_minor > 0 ? 'text-[#B91C1C]' : 'text-slate-400'}`}>
                        {formatMoney(w.financial_impact_minor, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {subTab === 'discounts' && (
            discountRows.length === 0 ? (
              <EmptyState title="No discount violations" description="Every promotional order complies with combinability, expiry, and eligibility rules." />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Transaction ID</th>
                    <th className="py-2.5 px-4">Applied Codes</th>
                    <th className="py-2.5 px-4 text-right">Order Amount</th>
                    <th className="py-2.5 px-4 text-right">Allowed</th>
                    <th className="py-2.5 px-4 text-right">Applied</th>
                    <th className="py-2.5 px-4 text-right">Discrepancy</th>
                    <th className="py-2.5 px-4">Audit Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {discountRows.slice(0, 60).map((d) => (
                    <tr key={d.transaction_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900">{d.transaction_id}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">{d.applied_codes.join(' + ')}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{formatMoney(d.order_amount_minor, currency)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{formatMoney(d.expected_discount_minor, currency)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">{formatMoney(d.actual_discount_minor, currency)}</td>
                      <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${d.discrepancy_minor > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                        {formatMoney(d.discrepancy_minor, currency)}
                      </td>
                      <td className="py-2.5 px-4"><StatusText value={d.issue_type} /></td>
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
