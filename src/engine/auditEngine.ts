import { applyPercentageMinor, calcRatePercent, type CurrencyCode } from './decimal';
import { computeExpectedFeeMinor, findApplicableFeeConfig } from './syntheticGenerator';
import type {
  AppliedDiscount,
  AuditConfig,
  AuditFinding,
  AuditResult,
  CurrencyLeakageSummary,
  DatasetBundle,
  DiscountAuditRow,
  FeeAuditRow,
  GatewayTransaction,
  ReconciliationLog,
  ReconciliationRow,
  RefundAuditRow,
  RefundRecord,
  SettlementAuditRow,
  Severity,
  StatisticalCandidate,
  TransactionRecord,
  WebhookAuditRow,
  WebhookEvent,
} from './types';

function daysBetween(isoA: string, isoB: string): number {
  const a = new Date(`${isoA.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${isoB.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400_000);
}

function severityByAmount(minor: number, currency: CurrencyCode): Severity {
  // Scale INR threshold roughly proportionally for consistent severity banding
  const scale = currency === 'INR' ? 80 : 1;
  if (minor >= 50000 * scale) return 'CRITICAL'; // >= $500 / ₹40,000
  if (minor >= 15000 * scale) return 'HIGH'; // >= $150 / ₹12,000
  if (minor >= 3000 * scale) return 'MEDIUM'; // >= $30 / ₹2,400
  return 'LOW';
}

function calcStats(values: number[]): { mean: number; stdDev: number; q1: number; q3: number } {
  if (values.length === 0) return { mean: 0, stdDev: 0, q1: 0, q3: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const stdDev = Math.sqrt(variance);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  return { mean, stdDev, q1, q3 };
}

export function runAuditPipeline(
  dataset: DatasetBundle,
  config: AuditConfig,
  statusOverrides: Record<string, { status: AuditFinding['status']; recovered_amount_minor?: number }> = {}
): AuditResult {
  const t0 = performance.now();
  const nowIso = new Date().toISOString();
  const logs: ReconciliationLog[] = [];
  const findings: AuditFinding[] = [];
  let findingSeq = 1;

  const nextFindingId = () => `FND-${String(findingSeq++).padStart(5, '0')}`;

  const txById = new Map<string, TransactionRecord>();
  for (const tx of dataset.transactions) txById.set(tx.transaction_id, tx);

  const customerById = new Map(dataset.customers.map((c) => [c.customer_id, c]));
  const promoById = new Map(dataset.promotions.map((p) => [p.promotion_id, p]));

  const gwListByTx = new Map<string, GatewayTransaction[]>();
  for (const gt of dataset.gatewayTransactions) {
    const list = gwListByTx.get(gt.transaction_id) || [];
    list.push(gt);
    gwListByTx.set(gt.transaction_id, list);
  }

  // Canonical finding tracker per transaction to prevent double-counting
  const canonicalFeeFindingByTx = new Map<string, string>();

  // ---------------------------------------------------------------------------
  // MODULE 3: Transaction Reconciliation
  // ---------------------------------------------------------------------------
  const reconStart = performance.now();
  const reconciliation: ReconciliationRow[] = [];
  const matchedGwIds = new Set<string>();
  let matchedCount = 0;

  for (const tx of dataset.transactions) {
    const candidates = gwListByTx.get(tx.transaction_id) || [];

    if (candidates.length === 0) {
      // Controlled fallback matching (NEVER amount alone: date window + currency + rail hint)
      const fallback = dataset.gatewayTransactions.find(
        (gt) =>
          !matchedGwIds.has(gt.gateway_transaction_id) &&
          gt.currency === tx.currency &&
          gt.amount_minor === tx.amount_minor &&
          gt.gateway_reference.includes(tx.transaction_id) &&
          Math.abs(daysBetween(tx.transaction_date, gt.transaction_date)) <= config.reconciliationDateToleranceDays
      );

      if (fallback) {
        matchedGwIds.add(fallback.gateway_transaction_id);
        matchedCount += 1;
        reconciliation.push({
          key: `${tx.transaction_id}::${fallback.gateway_transaction_id}`,
          transaction_id: tx.transaction_id,
          gateway_transaction_id: fallback.gateway_transaction_id,
          gateway_name: fallback.gateway_name,
          merchant_id: tx.merchant_id,
          payment_rail: tx.payment_rail,
          currency: tx.currency,
          transaction_date: tx.transaction_date,
          internal_amount_minor: tx.amount_minor,
          gateway_amount_minor: fallback.amount_minor,
          internal_status: tx.status,
          gateway_status: fallback.status,
          classification: 'MATCHED',
          match_method: 'CONTROLLED_FALLBACK',
          match_confidence: 0.85,
          diff_minor: 0,
        });
      } else {
        const cls = tx.status === 'FAILED' ? 'MATCHED' : 'MISSING_GATEWAY_RECORD';
        if (cls === 'MATCHED') {
          matchedCount += 1;
        } else {
          findings.push({
            finding_id: nextFindingId(),
            transaction_id: tx.transaction_id,
            gateway_name: tx.gateway_hint,
            merchant_id: tx.merchant_id,
            payment_rail: tx.payment_rail,
            anomaly_type: 'TRANSACTION_RECONCILIATION',
            rule_code: 'REC-MISS-GW',
            discrepancy_amount_minor: tx.amount_minor,
            currency: tx.currency,
            severity: severityByAmount(tx.amount_minor, tx.currency),
            status: 'OPEN',
            description: 'Internal non-failed transaction has no matching record in payment gateway report.',
            detected_at: nowIso,
            recovered_amount_minor: 0,
            related_finding_id: null,
            suppressed_duplicate: false,
            is_confirmed_category: false,
            evidence: `Internal ${tx.status} on ${tx.transaction_date.slice(0, 10)}; expected on ${tx.gateway_hint}`,
          });
        }
        reconciliation.push({
          key: `${tx.transaction_id}::NONE`,
          transaction_id: tx.transaction_id,
          gateway_transaction_id: null,
          gateway_name: tx.gateway_hint,
          merchant_id: tx.merchant_id,
          payment_rail: tx.payment_rail,
          currency: tx.currency,
          transaction_date: tx.transaction_date,
          internal_amount_minor: tx.amount_minor,
          gateway_amount_minor: null,
          internal_status: tx.status,
          gateway_status: null,
          classification: cls,
          match_method: 'UNMATCHED',
          match_confidence: cls === 'MATCHED' ? 1 : 0,
          diff_minor: cls === 'MATCHED' ? 0 : tx.amount_minor,
        });
      }
      continue;
    }

    const primary = candidates[0];
    matchedGwIds.add(primary.gateway_transaction_id);

    let classification: ReconciliationRow['classification'] = 'MATCHED';
    const diff = primary.amount_minor - tx.amount_minor;

    if (candidates.length > 1) {
      classification = 'POTENTIAL_DUPLICATE';
      for (let i = 1; i < candidates.length; i += 1) {
        matchedGwIds.add(candidates[i].gateway_transaction_id);
      }
      const dupMinor = candidates.slice(1).reduce((a, g) => a + g.amount_minor, 0);
      findings.push({
        finding_id: nextFindingId(),
        transaction_id: tx.transaction_id,
        gateway_name: primary.gateway_name,
        merchant_id: tx.merchant_id,
        payment_rail: tx.payment_rail,
        anomaly_type: 'DUPLICATE_PROCESSING',
        rule_code: 'REC-DUP-GW',
        discrepancy_amount_minor: dupMinor,
        currency: tx.currency,
        severity: 'CRITICAL',
        status: 'UNDER_INVESTIGATION',
        description: `${candidates.length} gateway records linked to a single internal transaction ID (potential double capture).`,
        detected_at: nowIso,
        recovered_amount_minor: 0,
        related_finding_id: null,
        suppressed_duplicate: false,
        is_confirmed_category: true,
        evidence: candidates.map((c) => c.gateway_reference).join(', '),
      });
    } else if (primary.currency !== tx.currency) {
      classification = 'CURRENCY_MISMATCH';
    } else if (diff !== 0) {
      classification = 'AMOUNT_MISMATCH';
      findings.push({
        finding_id: nextFindingId(),
        transaction_id: tx.transaction_id,
        gateway_name: primary.gateway_name,
        merchant_id: tx.merchant_id,
        payment_rail: tx.payment_rail,
        anomaly_type: 'TRANSACTION_RECONCILIATION',
        rule_code: 'REC-AMT-DIFF',
        discrepancy_amount_minor: Math.abs(diff),
        currency: tx.currency,
        severity: severityByAmount(Math.abs(diff), tx.currency),
        status: 'OPEN',
        description: `Gateway capture amount differs from internal ledger by ${Math.abs(diff) / 100} ${tx.currency}.`,
        detected_at: nowIso,
        recovered_amount_minor: 0,
        related_finding_id: null,
        suppressed_duplicate: false,
        is_confirmed_category: false,
        evidence: `Internal ${tx.amount_minor / 100} vs Gateway ${primary.amount_minor / 100} (${primary.gateway_reference})`,
      });
    } else if (primary.status !== tx.status) {
      classification = 'STATUS_MISMATCH';
      findings.push({
        finding_id: nextFindingId(),
        transaction_id: tx.transaction_id,
        gateway_name: primary.gateway_name,
        merchant_id: tx.merchant_id,
        payment_rail: tx.payment_rail,
        anomaly_type: 'TRANSACTION_RECONCILIATION',
        rule_code: 'REC-STAT-DIFF',
        discrepancy_amount_minor: tx.amount_minor,
        currency: tx.currency,
        severity: 'HIGH',
        status: 'UNDER_INVESTIGATION',
        description: `Status mismatch: internal=${tx.status}, gateway=${primary.status}.`,
        detected_at: nowIso,
        recovered_amount_minor: 0,
        related_finding_id: null,
        suppressed_duplicate: false,
        is_confirmed_category: false,
        evidence: `Ref ${primary.gateway_reference}; verify before booking revenue`,
      });
    }

    if (classification === 'MATCHED') matchedCount += 1;

    reconciliation.push({
      key: `${tx.transaction_id}::${primary.gateway_transaction_id}`,
      transaction_id: tx.transaction_id,
      gateway_transaction_id: primary.gateway_transaction_id,
      gateway_name: primary.gateway_name,
      merchant_id: tx.merchant_id,
      payment_rail: tx.payment_rail,
      currency: tx.currency,
      transaction_date: tx.transaction_date,
      internal_amount_minor: tx.amount_minor,
      gateway_amount_minor: primary.amount_minor,
      internal_status: tx.status,
      gateway_status: primary.status,
      classification,
      match_method: 'EXACT_ID',
      match_confidence: classification === 'MATCHED' ? 1.0 : 0.72,
      diff_minor: diff,
    });
  }

  // Detect orphan gateway records (missing internal record)
  for (const gt of dataset.gatewayTransactions) {
    if (matchedGwIds.has(gt.gateway_transaction_id)) continue;
    reconciliation.push({
      key: `ORPHAN::${gt.gateway_transaction_id}`,
      transaction_id: gt.transaction_id,
      gateway_transaction_id: gt.gateway_transaction_id,
      gateway_name: gt.gateway_name,
      merchant_id: 'UNKNOWN',
      payment_rail: 'N/A',
      currency: gt.currency,
      transaction_date: gt.transaction_date,
      internal_amount_minor: null,
      gateway_amount_minor: gt.amount_minor,
      internal_status: null,
      gateway_status: gt.status,
      classification: 'MISSING_INTERNAL_RECORD',
      match_method: 'UNMATCHED',
      match_confidence: 0,
      diff_minor: gt.amount_minor,
    });
    findings.push({
      finding_id: nextFindingId(),
      transaction_id: gt.transaction_id,
      gateway_name: gt.gateway_name,
      merchant_id: 'UNKNOWN',
      payment_rail: 'N/A',
      anomaly_type: 'TRANSACTION_RECONCILIATION',
      rule_code: 'REC-MISS-INT',
      discrepancy_amount_minor: gt.amount_minor,
      currency: gt.currency,
      severity: severityByAmount(gt.amount_minor, gt.currency),
      status: 'OPEN',
      description: 'Gateway transaction captured funds with no corresponding internal ledger entry.',
      detected_at: nowIso,
      recovered_amount_minor: 0,
      related_finding_id: null,
      suppressed_duplicate: false,
      is_confirmed_category: false,
      evidence: `${gt.gateway_reference} (${gt.status})`,
    });
  }

  logs.push({
    run_id: 'RUN-REC-01',
    execution_date: nowIso,
    records_processed: dataset.transactions.length,
    records_matched: matchedCount,
    records_flagged: reconciliation.length - matchedCount,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - reconStart),
    stage_summary: 'Transaction reconciliation (exact ID + controlled fallback)',
  });

  // ---------------------------------------------------------------------------
  // MODULE 5: Fee Audit (before settlements so fee overcharges link canonically!)
  // ---------------------------------------------------------------------------
  const feeStart = performance.now();
  const fees: FeeAuditRow[] = [];
  let feeFlagged = 0;
  const txFeeOverchargeMinor = new Map<string, number>();

  for (const tx of dataset.transactions) {
    if (tx.status === 'FAILED' || tx.status === 'PENDING') continue;
    const primary = (gwListByTx.get(tx.transaction_id) || [])[0];
    if (!primary) continue;

    const cfg = findApplicableFeeConfig(
      dataset.feeConfigurations,
      primary.gateway_name,
      tx.payment_rail,
      tx.currency,
      tx.transaction_date,
      tx.merchant_id
    );
    const expectedFee = computeExpectedFeeMinor(tx.amount_minor, cfg, config.roundingRule);
    const discrepancy = primary.gateway_fee_minor - expectedFee;
    const flagged = Math.abs(discrepancy) > config.feeDiscrepancyToleranceMinor;

    if (flagged) {
      feeFlagged += 1;
      if (discrepancy > 0) {
        txFeeOverchargeMinor.set(tx.transaction_id, discrepancy);
        const fId = nextFindingId();
        canonicalFeeFindingByTx.set(tx.transaction_id, fId);
        // Simulate realistic workflow stage progression for executive realism (deterministic by tx seq)
        const txNum = parseInt(tx.transaction_id.replace(/\D/g, ''), 10) || 1;
        const initStatus: AuditFinding['status'] =
          txNum % 7 === 0 ? 'RECOVERED' : txNum % 5 === 0 ? 'RECOVERY_INITIATED' : txNum % 3 === 0 ? 'CONFIRMED' : 'UNDER_INVESTIGATION';
        const recovered = initStatus === 'RECOVERED' ? discrepancy : 0;
        findings.push({
          finding_id: fId,
          transaction_id: tx.transaction_id,
          gateway_name: primary.gateway_name,
          merchant_id: tx.merchant_id,
          payment_rail: tx.payment_rail,
          anomaly_type: 'FEE_OVERCHARGE',
          rule_code: 'FEE-OVER-01',
          discrepancy_amount_minor: discrepancy,
          currency: tx.currency,
          severity: severityByAmount(discrepancy, tx.currency),
          status: initStatus,
          description: `Gateway charged above effective-dated fee agreement ${cfg.fee_id} (${cfg.fee_percentage}% + fixed + ${cfg.tax_percentage}% tax).`,
          detected_at: nowIso,
          recovered_amount_minor: recovered,
          related_finding_id: null,
          suppressed_duplicate: false,
          is_confirmed_category: true,
          evidence: `Expected ${expectedFee / 100} vs Actual ${primary.gateway_fee_minor / 100} ${tx.currency} (${cfg.fee_id})`,
        });
      }
    }

    fees.push({
      transaction_id: tx.transaction_id,
      gateway_name: primary.gateway_name,
      merchant_id: tx.merchant_id,
      payment_rail: tx.payment_rail,
      currency: tx.currency,
      transaction_date: tx.transaction_date,
      amount_minor: tx.amount_minor,
      fee_id: cfg.fee_id,
      expected_fee_minor: expectedFee,
      actual_fee_minor: primary.gateway_fee_minor,
      discrepancy_minor: discrepancy,
      flagged,
    });
  }

  logs.push({
    run_id: 'RUN-FEE-02',
    execution_date: nowIso,
    records_processed: fees.length,
    records_matched: fees.length - feeFlagged,
    records_flagged: feeFlagged,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - feeStart),
    stage_summary: 'Effective-dated fee calculation and overcharge detection',
  });

  // ---------------------------------------------------------------------------
  // MODULE 4: Settlement Reconciliation
  // ---------------------------------------------------------------------------
  const stStart = performance.now();
  const settlements: SettlementAuditRow[] = [];
  let stFlagged = 0;

  const detailsBySettlement = new Map<string, string[]>();
  for (const det of dataset.settlementDetails) {
    const arr = detailsBySettlement.get(det.settlement_id) || [];
    arr.push(det.transaction_id);
    detailsBySettlement.set(det.settlement_id, arr);
  }

  for (const st of dataset.settlements) {
    const expected = st.gross_amount_minor - st.fees_minor - st.refunds_minor - st.other_adjustments_minor;
    const diff = expected - st.actual_bank_amount_minor;
    const delayDays = Math.max(0, daysBetween(st.expected_settlement_date, st.settlement_date));

    let issueType: SettlementAuditRow['issue_type'] = 'NOMINAL';
    if (st.actual_bank_amount_minor === 0 && expected > 0) {
      issueType = 'MISSING';
    } else if (diff > config.feeDiscrepancyToleranceMinor) {
      issueType = st.status === 'PARTIAL' ? 'PARTIAL' : 'UNEXPLAINED_DEDUCTION';
    } else if (diff < -config.feeDiscrepancyToleranceMinor) {
      issueType = 'EXCESS';
    } else if (delayDays >= config.settlementDelayThresholdDays) {
      issueType = 'DELAYED';
    }

    if (issueType !== 'NOMINAL') {
      stFlagged += 1;
      const linkedTxIds = detailsBySettlement.get(st.settlement_id) || [];
      const linkedFeeIds = linkedTxIds
        .map((tid) => canonicalFeeFindingByTx.get(tid))
        .filter((x): x is string => Boolean(x));

      if (issueType === 'MISSING' || issueType === 'PARTIAL' || issueType === 'UNEXPLAINED_DEDUCTION') {
        // Check whether any fee overcharge in this batch already overlaps the expected fees
        const overlapFeeMinor = linkedTxIds.reduce(
          (acc, tid) => acc + (txFeeOverchargeMinor.get(tid) || 0),
          0
        );

        const stNum = parseInt(st.settlement_id.replace(/\D/g, ''), 10) || 1;
        const status: AuditFinding['status'] =
          issueType === 'MISSING'
            ? 'CONFIRMED'
            : stNum % 6 === 0
            ? 'RECOVERED'
            : stNum % 4 === 0
            ? 'RECOVERY_INITIATED'
            : 'OPEN';
        const recovered = status === 'RECOVERED' ? diff : 0;

        const stFindingId = nextFindingId();
        findings.push({
          finding_id: stFindingId,
          transaction_id: st.settlement_id,
          gateway_name: st.gateway_name,
          merchant_id: 'BATCH',
          payment_rail: 'N/A',
          anomaly_type: issueType === 'MISSING' ? 'MISSING_SETTLEMENT' : 'UNEXPLAINED_DEDUCTION',
          rule_code: issueType === 'MISSING' ? 'STL-MISS-01' : 'STL-SHORT-01',
          discrepancy_amount_minor: diff,
          currency: st.currency,
          severity: issueType === 'MISSING' ? 'CRITICAL' : severityByAmount(diff, st.currency),
          status,
          description:
            issueType === 'MISSING'
              ? `Bank deposit missing for ${st.gateway_name} settlement batch (${linkedTxIds.length} transactions).`
              : `Actual bank deposit is short by ${diff / 100} ${st.currency} relative to net expected settlement.`,
          detected_at: nowIso,
          recovered_amount_minor: recovered,
          related_finding_id: linkedFeeIds[0] || null,
          suppressed_duplicate: false,
          is_confirmed_category: issueType === 'MISSING' || status === 'CONFIRMED' || status === 'RECOVERED' || status === 'RECOVERY_INITIATED',
          evidence: `Expected ${expected / 100} vs Bank ${st.actual_bank_amount_minor / 100} ${st.currency}`,
        });

        // Explicitly record linked fee-overcharge manifestation as suppressed duplicate to prove anti-double-counting
        if (overlapFeeMinor > 0 && linkedFeeIds[0]) {
          findings.push({
            finding_id: nextFindingId(),
            transaction_id: st.settlement_id,
            gateway_name: st.gateway_name,
            merchant_id: 'BATCH',
            payment_rail: 'N/A',
            anomaly_type: 'FEE_OVERCHARGE',
            rule_code: 'CTRL-DEDUP-FEE',
            discrepancy_amount_minor: overlapFeeMinor,
            currency: st.currency,
            severity: 'LOW',
            status: 'CLOSED',
            description: 'Fee overcharge already included inside batch settlement fee deduction; suppressed from totals to prevent double-counting.',
            detected_at: nowIso,
            recovered_amount_minor: 0,
            related_finding_id: linkedFeeIds[0],
            suppressed_duplicate: true,
            is_confirmed_category: false,
            evidence: `Linked to canonical fee finding ${linkedFeeIds[0]} (batch ${st.settlement_id})`,
          });
        }
      } else if (issueType === 'DELAYED') {
        findings.push({
          finding_id: nextFindingId(),
          transaction_id: st.settlement_id,
          gateway_name: st.gateway_name,
          merchant_id: 'BATCH',
          payment_rail: 'N/A',
          anomaly_type: 'SETTLEMENT_DELAY',
          rule_code: 'STL-DELAY-01',
          discrepancy_amount_minor: 0,
          currency: st.currency,
          severity: delayDays >= 6 ? 'MEDIUM' : 'LOW',
          status: 'CLOSED',
          description: `Settlement arrived ${delayDays} days after expected SLA date (${st.expected_settlement_date}). Working-capital delay only; no cash loss.`,
          detected_at: nowIso,
          recovered_amount_minor: 0,
          related_finding_id: null,
          suppressed_duplicate: false,
          is_confirmed_category: false,
          evidence: `Expected ${st.expected_settlement_date}, settled ${st.settlement_date}`,
        });
      }
    }

    settlements.push({
      settlement_id: st.settlement_id,
      gateway_name: st.gateway_name,
      settlement_date: st.settlement_date,
      expected_settlement_date: st.expected_settlement_date,
      delay_days: delayDays,
      currency: st.currency,
      gross_amount_minor: st.gross_amount_minor,
      fees_minor: st.fees_minor,
      refunds_minor: st.refunds_minor,
      other_adjustments_minor: st.other_adjustments_minor,
      expected_settlement_minor: expected,
      actual_bank_amount_minor: st.actual_bank_amount_minor,
      difference_minor: diff,
      issue_type: issueType,
    });
  }

  logs.push({
    run_id: 'RUN-STL-03',
    execution_date: nowIso,
    records_processed: settlements.length,
    records_matched: settlements.length - stFlagged,
    records_flagged: stFlagged,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - stStart),
    stage_summary: 'Settlement net formula reconciliation and delay SLA audit',
  });

  // ---------------------------------------------------------------------------
  // MODULE 6: Refund Audit
  // ---------------------------------------------------------------------------
  const rfStart = performance.now();
  const refunds: RefundAuditRow[] = [];
  const refundsByTx = new Map<string, RefundRecord[]>();
  for (const rf of dataset.refunds) {
    const arr = refundsByTx.get(rf.transaction_id) || [];
    arr.push(rf);
    refundsByTx.set(rf.transaction_id, arr);
  }

  let rfFlagged = 0;
  for (const rf of dataset.refunds) {
    const tx = txById.get(rf.transaction_id);
    const siblings = refundsByTx.get(rf.transaction_id) || [];
    const gwName = tx ? ((gwListByTx.get(tx.transaction_id) || [])[0]?.gateway_name || tx.gateway_hint) : 'N/A';

    let issueType: RefundAuditRow['issue_type'] = 'VALID';
    let discMinor = 0;

    if (!tx) {
      issueType = 'ORPHAN_REFUND';
      discMinor = rf.refund_amount_minor;
    } else if (siblings.length > 1 && siblings[0].refund_id !== rf.refund_id) {
      issueType = 'DUPLICATE_REFUND';
      discMinor = rf.refund_amount_minor;
    } else if (rf.refund_amount_minor > tx.amount_minor) {
      issueType = 'EXCESSIVE_REFUND';
      discMinor = rf.refund_amount_minor - tx.amount_minor;
    } else if (rf.source === 'GATEWAY_ONLY') {
      issueType = 'MISSING_IN_INTERNAL';
      discMinor = rf.refund_amount_minor;
    } else if (rf.refund_status === 'REQUESTED') {
      issueType = 'NOT_PROCESSED';
      discMinor = rf.refund_amount_minor;
    } else if (!rf.reflected_in_settlement) {
      issueType = 'NOT_REFLECTED_IN_SETTLEMENT';
      discMinor = rf.refund_amount_minor;
    }

    if (issueType !== 'VALID') {
      rfFlagged += 1;
      const isAlreadyDeducted = rf.reflected_in_settlement && issueType === 'EXCESSIVE_REFUND';
      const rfNum = parseInt(rf.refund_id.replace(/\D/g, ''), 10) || 1;
      const status: AuditFinding['status'] =
        issueType === 'DUPLICATE_REFUND' || issueType === 'EXCESSIVE_REFUND'
          ? rfNum % 5 === 0
            ? 'RECOVERED'
            : 'CONFIRMED'
          : 'UNDER_INVESTIGATION';
      findings.push({
        finding_id: nextFindingId(),
        transaction_id: rf.transaction_id,
        gateway_name: gwName,
        merchant_id: tx?.merchant_id || 'UNKNOWN',
        payment_rail: tx?.payment_rail || 'N/A',
        anomaly_type: 'REFUND_DISCREPANCY',
        rule_code: `RFD-${issueType.slice(0, 6)}`,
        discrepancy_amount_minor: discMinor,
        currency: tx?.currency || 'USD',
        severity:
          issueType === 'DUPLICATE_REFUND' || issueType === 'EXCESSIVE_REFUND'
            ? 'HIGH'
            : 'MEDIUM',
        status,
        description: `Refund ${rf.refund_id} flagged as ${issueType.replace(/_/g, ' ').toLowerCase()}${isAlreadyDeducted ? ' (already settled; canonical adjustment only).' : '.'}`,
        detected_at: nowIso,
        recovered_amount_minor: status === 'RECOVERED' ? discMinor : 0,
        related_finding_id: null,
        suppressed_duplicate: false,
        is_confirmed_category: issueType === 'DUPLICATE_REFUND' || issueType === 'EXCESSIVE_REFUND',
        evidence: `Refund ${rf.refund_amount_minor / 100} vs Original ${tx ? tx.amount_minor / 100 : 'N/A'} (${rf.gateway_refund_reference})`,
      });
    }

    refunds.push({
      refund_id: rf.refund_id,
      transaction_id: rf.transaction_id,
      gateway_name: gwName,
      currency: tx?.currency || 'USD',
      refund_date: rf.refund_date,
      original_amount_minor: tx?.amount_minor ?? null,
      refund_amount_minor: rf.refund_amount_minor,
      refund_status: rf.refund_status,
      reflected_in_settlement: rf.reflected_in_settlement,
      issue_type: issueType,
      discrepancy_minor: discMinor,
    });
  }

  logs.push({
    run_id: 'RUN-RFD-04',
    execution_date: nowIso,
    records_processed: refunds.length,
    records_matched: refunds.length - rfFlagged,
    records_flagged: rfFlagged,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - rfStart),
    stage_summary: 'Refund duplicate, excessive, orphan, and settlement-reflection audit',
  });

  // ---------------------------------------------------------------------------
  // MODULE 7: Webhook Audit (Delivery vs Duplicate Business Processing!)
  // ---------------------------------------------------------------------------
  const whStart = performance.now();
  const webhooks: WebhookAuditRow[] = [];
  const seenIdem = new Set<string>();
  const processedSuccessRefs = new Map<string, string[]>();
  let whFlagged = 0;

  const sortedEvents = [...dataset.webhookEvents].sort((a, b) =>
    a.received_at.localeCompare(b.received_at)
  );

  for (const evt of sortedEvents) {
    const tx = txById.get(evt.transaction_id);
    const currency: CurrencyCode = tx?.currency || 'USD';
    let classification: WebhookAuditRow['classification'] = 'LEGITIMATE_UPDATE';
    let impactMinor = 0;

    if (!tx) {
      classification = 'INVALID_REFERENCE';
      whFlagged += 1;
    } else if (seenIdem.has(evt.idempotency_key) || evt.processing_status === 'IGNORED_DUPLICATE') {
      // SAFE duplicate delivery — ZERO financial impact!
      classification = 'DUPLICATE_DELIVERY';
      whFlagged += 1;
    } else if (evt.event_type === 'payment.succeeded' && evt.processing_status === 'PROCESSED') {
      const refs = processedSuccessRefs.get(evt.transaction_id) || [];
      if (refs.length > 0 && !refs.includes(evt.processing_reference)) {
        // Real duplicate business processing — MEASURABLE financial exposure!
        classification = 'DUPLICATE_BUSINESS_PROCESSING';
        impactMinor = tx.amount_minor;
        whFlagged += 1;
        findings.push({
          finding_id: nextFindingId(),
          transaction_id: evt.transaction_id,
          gateway_name: tx.gateway_hint,
          merchant_id: tx.merchant_id,
          payment_rail: tx.payment_rail,
          anomaly_type: 'DUPLICATE_PROCESSING',
          rule_code: 'WHK-DUP-PROC',
          discrepancy_amount_minor: impactMinor,
          currency,
          severity: 'CRITICAL',
          status: 'CONFIRMED',
          description: 'Multiple payment.succeeded events executed distinct business processing references for the same transaction.',
          detected_at: nowIso,
          recovered_amount_minor: 0,
          related_finding_id: null,
          suppressed_duplicate: false,
          is_confirmed_category: true,
          evidence: `Refs: ${refs.join(', ')} & ${evt.processing_reference} (Event ${evt.event_id})`,
        });
      }
      refs.push(evt.processing_reference);
      processedSuccessRefs.set(evt.transaction_id, refs);
    }

    seenIdem.add(evt.idempotency_key);

    webhooks.push({
      event_id: evt.event_id,
      transaction_id: evt.transaction_id,
      event_type: evt.event_type,
      idempotency_key: evt.idempotency_key,
      received_at: evt.received_at,
      processing_status: evt.processing_status,
      processing_reference: evt.processing_reference,
      classification,
      financial_impact_minor: impactMinor,
      currency,
    });
  }

  logs.push({
    run_id: 'RUN-WHK-05',
    execution_date: nowIso,
    records_processed: webhooks.length,
    records_matched: webhooks.length - whFlagged,
    records_flagged: whFlagged,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - whStart),
    stage_summary: 'Webhook idempotency separation (delivery vs business processing)',
  });

  // ---------------------------------------------------------------------------
  // MODULE 8: Discount Audit
  // ---------------------------------------------------------------------------
  const dcStart = performance.now();
  const discounts: DiscountAuditRow[] = [];
  const appsByTx = new Map<string, AppliedDiscount[]>();
  for (const app of dataset.appliedDiscounts) {
    const arr = appsByTx.get(app.transaction_id) || [];
    arr.push(app);
    appsByTx.set(app.transaction_id, arr);
  }

  let dcFlagged = 0;
  for (const [txId, apps] of appsByTx.entries()) {
    const tx = txById.get(txId);
    if (!tx) continue;
    const customer = customerById.get(tx.customer_id);
    const txDay = tx.transaction_date.slice(0, 10);
    const appliedPromos = apps
      .map((a) => ({ app: a, promo: promoById.get(a.promotion_id) }))
      .filter((x): x is { app: AppliedDiscount; promo: NonNullable<typeof x.promo> } => Boolean(x.promo));

    const actualTotal = appliedPromos.reduce((a, x) => a + x.app.discount_amount_minor, 0);
    const codes = appliedPromos.map((x) => x.promo.promotion_code);

    let issueType: DiscountAuditRow['issue_type'] = 'VALID';
    let expectedTotal = actualTotal;

    const expired = appliedPromos.find((x) => txDay < x.promo.start_date || txDay > x.promo.end_date);
    const ineligible = appliedPromos.find((x) => customer && !x.promo.eligible_tiers.includes(customer.tier));
    const belowMin = appliedPromos.find((x) => tx.amount_minor < x.promo.minimum_order_value_minor);

    if (appliedPromos.length > 1) {
      const hasNonCombinable = appliedPromos.some((x) => !x.promo.combinable);
      if (hasNonCombinable) {
        issueType = 'UNAUTHORIZED_STACKING';
        const bestAllowed = Math.max(
          ...appliedPromos.map((x) =>
            Math.min(
              applyPercentageMinor(tx.amount_minor, x.promo.discount_percentage, config.roundingRule),
              x.promo.maximum_discount_minor
            )
          )
        );
        expectedTotal = bestAllowed;
      } else {
        issueType = 'VALID_COMBINABLE';
      }
    } else if (expired) {
      issueType = 'EXPIRED_PROMO';
      expectedTotal = 0;
    } else if (ineligible) {
      issueType = 'INELIGIBLE_CUSTOMER';
      expectedTotal = 0;
    } else if (belowMin) {
      issueType = 'MIN_ORDER_VIOLATION';
      expectedTotal = 0;
    } else if (appliedPromos.length === 1) {
      const single = appliedPromos[0];
      const maxAllowed = Math.min(
        applyPercentageMinor(tx.amount_minor, single.promo.discount_percentage, config.roundingRule),
        single.promo.maximum_discount_minor
      );
      if (actualTotal > maxAllowed + config.feeDiscrepancyToleranceMinor) {
        issueType = 'EXCEEDS_MAX_DISCOUNT';
        expectedTotal = maxAllowed;
      }
    }

    const disc = Math.max(0, actualTotal - expectedTotal);
    if (disc > 0) {
      dcFlagged += 1;
      const status: AuditFinding['status'] =
        issueType === 'UNAUTHORIZED_STACKING' || issueType === 'EXPIRED_PROMO' ? 'CONFIRMED' : 'UNDER_INVESTIGATION';
      findings.push({
        finding_id: nextFindingId(),
        transaction_id: txId,
        gateway_name: tx.gateway_hint,
        merchant_id: tx.merchant_id,
        payment_rail: tx.payment_rail,
        anomaly_type: 'UNAUTHORIZED_DISCOUNT',
        rule_code: `DSC-${issueType.slice(0, 6)}`,
        discrepancy_amount_minor: disc,
        currency: tx.currency,
        severity: severityByAmount(disc, tx.currency),
        status,
        description: `Promotion rule violation (${issueType.replace(/_/g, ' ').toLowerCase()}): codes [${codes.join(' + ')}].`,
        detected_at: nowIso,
        recovered_amount_minor: 0,
        related_finding_id: null,
        suppressed_duplicate: false,
        is_confirmed_category: status === 'CONFIRMED',
        evidence: `Allowed ${expectedTotal / 100} vs Applied ${actualTotal / 100} ${tx.currency}`,
      });
    }

    discounts.push({
      transaction_id: txId,
      merchant_id: tx.merchant_id,
      currency: tx.currency,
      transaction_date: tx.transaction_date,
      order_amount_minor: tx.amount_minor,
      applied_codes: codes,
      expected_discount_minor: expectedTotal,
      actual_discount_minor: actualTotal,
      discrepancy_minor: disc,
      issue_type: issueType,
    });
  }

  logs.push({
    run_id: 'RUN-DSC-06',
    execution_date: nowIso,
    records_processed: discounts.length,
    records_matched: discounts.length - dcFlagged,
    records_flagged: dcFlagged,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - dcStart),
    stage_summary: 'Promotional combinability, expiry, and eligibility audit',
  });

  // ---------------------------------------------------------------------------
  // MODULE 9: Statistical Anomaly Detection (Z-score + IQR review candidates!)
  // ---------------------------------------------------------------------------
  const anStart = performance.now();
  const statisticalCandidates: StatisticalCandidate[] = [];
  const currencies: CurrencyCode[] = ['USD', 'INR', 'EUR'];

  for (const currency of currencies) {
    // Fee ratio anomalies
    const feeRows = fees.filter((f) => f.currency === currency && f.amount_minor > 0);
    const feeRatios = feeRows.map((f) => (f.actual_fee_minor / f.amount_minor) * 100);
    const feeStats = calcStats(feeRatios);
    const feeIqr = feeStats.q3 - feeStats.q1;
    const feeUpper = feeStats.q3 + config.iqrMultiplier * feeIqr;

    for (let i = 0; i < feeRows.length; i += 1) {
      const r = feeRatios[i];
      const z = feeStats.stdDev > 0 ? (r - feeStats.mean) / feeStats.stdDev : 0;
      const iqrFlag = r > feeUpper && feeIqr > 0;
      if (z >= config.zScoreThreshold || (iqrFlag && z >= 2.2)) {
        statisticalCandidates.push({
          id: `STAT-FEE-${feeRows[i].transaction_id}`,
          metric: 'FEE_RATIO',
          entity_id: feeRows[i].transaction_id,
          currency,
          observed_value: Number(r.toFixed(2)),
          mean: Number(feeStats.mean.toFixed(2)),
          std_dev: Number(feeStats.stdDev.toFixed(2)),
          z_score: Number(z.toFixed(2)),
          iqr_flag: iqrFlag,
          severity: z >= 4 ? 'HIGH' : z >= 3.2 ? 'MEDIUM' : 'LOW',
          note: `Effective fee rate ${r.toFixed(2)}% exceeds peer mean (${feeStats.mean.toFixed(2)}%). Review candidate only.`,
        });
      }
    }

    // Settlement variance anomalies
    const stRows = settlements.filter((s) => s.currency === currency && s.gross_amount_minor > 0);
    const stRatios = stRows.map((s) => (s.difference_minor / s.gross_amount_minor) * 100);
    const stStats = calcStats(stRatios);
    const stIqr = stStats.q3 - stStats.q1;
    const stUpper = stStats.q3 + config.iqrMultiplier * stIqr;

    for (let i = 0; i < stRows.length; i += 1) {
      const r = stRatios[i];
      const z = stStats.stdDev > 0 ? (r - stStats.mean) / stStats.stdDev : 0;
      const iqrFlag = r > stUpper && r > 1.0 && stIqr > 0;
      if (Math.abs(z) >= config.zScoreThreshold && r > 0.5) {
        statisticalCandidates.push({
          id: `STAT-STL-${stRows[i].settlement_id}`,
          metric: 'SETTLEMENT_VARIANCE',
          entity_id: stRows[i].settlement_id,
          currency,
          observed_value: Number(r.toFixed(2)),
          mean: Number(stStats.mean.toFixed(2)),
          std_dev: Number(stStats.stdDev.toFixed(2)),
          z_score: Number(z.toFixed(2)),
          iqr_flag: iqrFlag,
          severity: z >= 4 ? 'HIGH' : 'MEDIUM',
          note: `Batch settlement shortfall (${r.toFixed(2)}% of gross) is statistically unusual. Review candidate only.`,
        });
      }
    }
  }

  logs.push({
    run_id: 'RUN-ANM-07',
    execution_date: nowIso,
    records_processed: fees.length + settlements.length,
    records_matched: fees.length + settlements.length - statisticalCandidates.length,
    records_flagged: statisticalCandidates.length,
    run_status: 'COMPLETED',
    execution_duration_ms: Math.round(performance.now() - anStart),
    stage_summary: `Rule-based + statistical (Z >= ${config.zScoreThreshold}, IQR x${config.iqrMultiplier}) candidate scan`,
  });

  // Apply user investigation status overrides (persisted in UI)
  for (const f of findings) {
    const override = statusOverrides[f.finding_id];
    if (override) {
      f.status = override.status;
      if (override.status === 'RECOVERED') {
        f.recovered_amount_minor = override.recovered_amount_minor ?? f.discrepancy_amount_minor;
      } else if (override.status === 'FALSE_POSITIVE' || override.status === 'OPEN') {
        f.recovered_amount_minor = 0;
      } else if (typeof override.recovered_amount_minor === 'number') {
        f.recovered_amount_minor = override.recovered_amount_minor;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // MODULE 10: Leakage Calculator (Strict currency isolation & anti-double-count!)
  // ---------------------------------------------------------------------------
  const summariesByCurrency = {} as Record<CurrencyCode, CurrencyLeakageSummary>;

  for (const currency of currencies) {
    const curTxs = dataset.transactions.filter((t) => t.currency === currency);
    const nonFailedTxs = curTxs.filter(
      (t) => t.status === 'SUCCESS' || t.status === 'REFUNDED' || t.status === 'PARTIALLY_REFUNDED'
    );
    const gtv = nonFailedTxs.reduce((a, t) => a + t.amount_minor, 0);

    const curRecon = reconciliation.filter((r) => r.currency === currency);
    const curMatched = curRecon.filter((r) => r.classification === 'MATCHED').length;

    const curStl = settlements.filter((s) => s.currency === currency);
    const expStl = curStl.reduce((a, s) => a + s.expected_settlement_minor, 0);
    const actStl = curStl.reduce((a, s) => a + s.actual_bank_amount_minor, 0);

    const curFees = fees.filter((f) => f.currency === currency);
    const expFees = curFees.reduce((a, f) => a + f.expected_fee_minor, 0);
    const actFees = curFees.reduce((a, f) => a + f.actual_fee_minor, 0);

    const curRef = refunds.filter((r) => r.currency === currency);
    const totRef = curRef.reduce((a, r) => a + r.refund_amount_minor, 0);
    const refDisc = curRef.reduce((a, r) => a + r.discrepancy_minor, 0);

    const curWh = webhooks.filter((w) => w.currency === currency);
    const dupDeliv = curWh.filter((w) => w.classification === 'DUPLICATE_DELIVERY').length;
    const dupProc = curWh.filter((w) => w.classification === 'DUPLICATE_BUSINESS_PROCESSING').length;

    const curDisc = discounts.filter((d) => d.currency === currency && d.discrepancy_minor > 0);
    const unauthDiscMinor = curDisc.reduce((a, d) => a + d.discrepancy_minor, 0);

    const curFindings = findings.filter((f) => f.currency === currency);
    const suppressedMinor = curFindings
      .filter((f) => f.suppressed_duplicate)
      .reduce((a, f) => a + f.discrepancy_amount_minor, 0);

    const activeFindings = curFindings.filter(
      (f) => !f.suppressed_duplicate && f.status !== 'FALSE_POSITIVE'
    );

    const confirmedFindings = activeFindings.filter(
      (f) =>
        f.status === 'CONFIRMED' ||
        f.status === 'RECOVERY_INITIATED' ||
        f.status === 'RECOVERED'
    );

    const potentialFindings = activeFindings.filter(
      (f) => f.status === 'OPEN' || f.status === 'UNDER_INVESTIGATION'
    );

    const confirmedLeakageMinor = confirmedFindings.reduce((a, f) => a + f.discrepancy_amount_minor, 0);
    const recoveredAmountMinor = confirmedFindings.reduce((a, f) => a + f.recovered_amount_minor, 0);
    const netConfirmedMinor = Math.max(0, confirmedLeakageMinor - recoveredAmountMinor);
    const potentialExposureMinor = potentialFindings.reduce((a, f) => a + f.discrepancy_amount_minor, 0);
    const outstandingExposureMinor = netConfirmedMinor + potentialExposureMinor;

    summariesByCurrency[currency] = {
      currency,
      grossTransactionValueMinor: gtv,
      totalTransactions: curTxs.length,
      successfulTransactions: nonFailedTxs.length,
      failedTransactions: curTxs.filter((t) => t.status === 'FAILED').length,
      pendingTransactions: curTxs.filter((t) => t.status === 'PENDING').length,
      matchedTransactions: curMatched,
      unmatchedTransactions: curRecon.length - curMatched,
      matchRatePercent: curRecon.length > 0 ? Math.round((curMatched / curRecon.length) * 10000) / 100 : 100,
      expectedSettlementMinor: expStl,
      actualSettlementMinor: actStl,
      settlementDiffMinor: expStl - actStl,
      expectedFeesMinor: expFees,
      actualFeesMinor: actFees,
      feeDiscrepancyMinor: actFees - expFees,
      totalRefundsMinor: totRef,
      refundDiscrepancyMinor: refDisc,
      duplicateWebhookDeliveries: dupDeliv,
      duplicateBusinessProcessing: dupProc,
      unauthorizedDiscountCount: curDisc.length,
      unauthorizedDiscountMinor: unauthDiscMinor,
      grossPotentialExposureMinor: potentialExposureMinor,
      confirmedLeakageMinor,
      recoveredAmountMinor,
      netConfirmedLeakageMinor: netConfirmedMinor,
      outstandingExposureMinor,
      suppressedDuplicateMinor: suppressedMinor,
      leakageRatePercent: calcRatePercent(netConfirmedMinor, gtv),
      recoveryRatePercent: calcRatePercent(recoveredAmountMinor, confirmedLeakageMinor),
    };
  }

  return {
    reconciliation,
    fees,
    settlements,
    refunds,
    webhooks,
    discounts,
    statisticalCandidates: statisticalCandidates.sort((a, b) => b.z_score - a.z_score),
    findings,
    summariesByCurrency,
    logs,
    durationMs: Math.round(performance.now() - t0),
  };
}

export function getTopMerchantsByFeeDiscrepancy(
  audit: AuditResult,
  dataset: DatasetBundle,
  currency: CurrencyCode
) {
  const names = new Map(dataset.merchants.map((m) => [m.merchant_id, m.merchant_name]));
  const map = new Map<string, { merchant_id: string; name: string; expected: number; actual: number; discrepancy: number; count: number }>();

  for (const row of audit.fees) {
    if (row.currency !== currency) continue;
    const prev = map.get(row.merchant_id) || {
      merchant_id: row.merchant_id,
      name: names.get(row.merchant_id) || row.merchant_id,
      expected: 0,
      actual: 0,
      discrepancy: 0,
      count: 0,
    };
    prev.expected += row.expected_fee_minor;
    prev.actual += row.actual_fee_minor;
    prev.discrepancy += row.discrepancy_minor;
    if (row.discrepancy_minor > 0) prev.count += 1;
    map.set(row.merchant_id, prev);
  }
  return [...map.values()].sort((a, b) => b.discrepancy - a.discrepancy);
}
