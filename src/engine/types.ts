import type { CurrencyCode, RoundingRule } from './decimal';

export type PaymentRail = 'UPI' | 'Credit Card' | 'Debit Card' | 'Net Banking' | 'Wallet';
export type GatewayName = 'Stripe' | 'Razorpay' | 'Adyen' | 'PayU';
export type PaymentStatus = 'SUCCESS' | 'FAILED' | 'PENDING' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type RefundStatus = 'PROCESSED' | 'REQUESTED' | 'FAILED';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type FindingStatus =
  | 'OPEN'
  | 'UNDER_INVESTIGATION'
  | 'CONFIRMED'
  | 'RECOVERY_INITIATED'
  | 'RECOVERED'
  | 'CLOSED'
  | 'FALSE_POSITIVE';

export type ReconciliationClass =
  | 'MATCHED'
  | 'MISSING_GATEWAY_RECORD'
  | 'MISSING_INTERNAL_RECORD'
  | 'AMOUNT_MISMATCH'
  | 'CURRENCY_MISMATCH'
  | 'STATUS_MISMATCH'
  | 'POTENTIAL_DUPLICATE'
  | 'NEEDS_MANUAL_REVIEW';

export type AnomalyCategory =
  | 'FEE_OVERCHARGE'
  | 'MISSING_SETTLEMENT'
  | 'REFUND_DISCREPANCY'
  | 'DUPLICATE_PROCESSING'
  | 'UNAUTHORIZED_DISCOUNT'
  | 'UNEXPLAINED_DEDUCTION'
  | 'TRANSACTION_RECONCILIATION'
  | 'SETTLEMENT_DELAY'
  | 'STATISTICAL_CANDIDATE'
  | 'WEBHOOK_DUPLICATE_DELIVERY';

export interface Customer {
  customer_id: string;
  customer_name: string;
  registration_date: string; // ISO date
  tier: 'STANDARD' | 'VIP' | 'NEW';
}

export interface Merchant {
  merchant_id: string;
  merchant_name: string;
  industry: string;
}

export interface TransactionRecord {
  transaction_id: string;
  customer_id: string;
  merchant_id: string;
  transaction_date: string; // ISO timestamp UTC
  amount_minor: number;
  currency: CurrencyCode;
  payment_rail: PaymentRail;
  status: PaymentStatus;
  gateway_hint: GatewayName;
}

export interface GatewayTransaction {
  gateway_transaction_id: string;
  transaction_id: string;
  gateway_name: GatewayName;
  gateway_reference: string;
  gateway_fee_minor: number;
  amount_minor: number;
  currency: CurrencyCode;
  status: PaymentStatus;
  transaction_date: string; // ISO timestamp UTC
}

export interface SettlementRecord {
  settlement_id: string;
  gateway_name: GatewayName;
  settlement_date: string; // ISO date UTC
  expected_settlement_date: string; // ISO date UTC
  currency: CurrencyCode;
  gross_amount_minor: number;
  fees_minor: number;
  refunds_minor: number;
  other_adjustments_minor: number;
  net_amount_minor: number;
  actual_bank_amount_minor: number;
  status: 'SETTLED' | 'MISSING' | 'PARTIAL' | 'DELAYED' | 'EXCESS';
}

export interface SettlementDetail {
  settlement_detail_id: string;
  settlement_id: string;
  transaction_id: string;
  settled_amount_minor: number;
}

export interface RefundRecord {
  refund_id: string;
  transaction_id: string;
  refund_amount_minor: number;
  refund_status: RefundStatus;
  refund_date: string; // ISO timestamp UTC
  gateway_refund_reference: string;
  source: 'INTERNAL' | 'GATEWAY_ONLY' | 'INTERNAL_ONLY' | 'BOTH';
  reflected_in_settlement: boolean;
}

export interface WebhookEvent {
  event_id: string;
  transaction_id: string;
  event_type: 'payment.created' | 'payment.authorized' | 'payment.succeeded' | 'payment.failed' | 'refund.processed';
  idempotency_key: string;
  received_at: string; // ISO timestamp UTC
  processing_status: 'PROCESSED' | 'IGNORED_DUPLICATE' | 'FAILED';
  processing_reference: string;
}

export interface FeeConfiguration {
  fee_id: string;
  gateway_name: GatewayName;
  merchant_id: string | 'ALL';
  payment_rail: PaymentRail;
  fee_percentage: number; // e.g. 2.15 means 2.15%
  fixed_fee_minor: number;
  minimum_fee_minor: number;
  maximum_fee_minor: number;
  tax_percentage: number; // e.g. 18 means 18% GST/VAT on fee
  currency: CurrencyCode;
  effective_from: string; // ISO date
  effective_to: string; // ISO date
}

export interface Promotion {
  promotion_id: string;
  promotion_code: string;
  discount_percentage: number;
  maximum_discount_minor: number;
  minimum_order_value_minor: number;
  combinable: boolean;
  eligible_tiers: Array<'STANDARD' | 'VIP' | 'NEW'>;
  start_date: string;
  end_date: string;
  currency: CurrencyCode;
}

export interface AppliedDiscount {
  application_id: string;
  transaction_id: string;
  promotion_id: string;
  discount_amount_minor: number;
}

export interface ReconciliationLog {
  run_id: string;
  execution_date: string;
  records_processed: number;
  records_matched: number;
  records_flagged: number;
  run_status: 'COMPLETED' | 'WARNING' | 'FAILED';
  execution_duration_ms: number;
  stage_summary: string;
}

export interface AuditFinding {
  finding_id: string;
  transaction_id: string;
  gateway_name: GatewayName | 'N/A';
  merchant_id: string;
  payment_rail: PaymentRail | 'N/A';
  anomaly_type: AnomalyCategory;
  rule_code: string;
  discrepancy_amount_minor: number;
  currency: CurrencyCode;
  severity: Severity;
  status: FindingStatus;
  description: string;
  detected_at: string;
  recovered_amount_minor: number;
  related_finding_id: string | null;
  suppressed_duplicate: boolean; // True when linked to a canonical finding to prevent double-counting
  is_confirmed_category: boolean; // False for statistical review candidates & duplicate deliveries
  evidence: string;
}

export interface DatasetBundle {
  customers: Customer[];
  merchants: Merchant[];
  transactions: TransactionRecord[];
  gatewayTransactions: GatewayTransaction[];
  settlements: SettlementRecord[];
  settlementDetails: SettlementDetail[];
  refunds: RefundRecord[];
  webhookEvents: WebhookEvent[];
  feeConfigurations: FeeConfiguration[];
  promotions: Promotion[];
  appliedDiscounts: AppliedDiscount[];
  seed: number;
  generatedAt: string;
  isCleanMode: boolean;
}

export interface AuditConfig {
  defaultCurrency: CurrencyCode;
  seed: number;
  transactionCount: number;
  anomalyRatePercent: number; // e.g., 6 means ~6% targeted anomalies
  isCleanMode: boolean;
  reconciliationDateToleranceDays: number;
  settlementDelayThresholdDays: number;
  feeDiscrepancyToleranceMinor: number; // e.g., 2 cents
  zScoreThreshold: number;
  iqrMultiplier: number;
  roundingRule: RoundingRule;
  timezone: string;
  enabledAnomalies: {
    missingGateway: boolean;
    missingInternal: boolean;
    duplicates: boolean;
    feeOvercharge: boolean;
    settlementIssues: boolean;
    refundIssues: boolean;
    webhookIssues: boolean;
    discountStacking: boolean;
  };
}

export interface ReconciliationRow {
  key: string;
  transaction_id: string;
  gateway_transaction_id: string | null;
  gateway_name: GatewayName | 'N/A';
  merchant_id: string;
  payment_rail: PaymentRail | 'N/A';
  currency: CurrencyCode;
  transaction_date: string;
  internal_amount_minor: number | null;
  gateway_amount_minor: number | null;
  internal_status: PaymentStatus | null;
  gateway_status: PaymentStatus | null;
  classification: ReconciliationClass;
  match_method: 'EXACT_ID' | 'GATEWAY_REF' | 'CONTROLLED_FALLBACK' | 'UNMATCHED';
  match_confidence: number;
  diff_minor: number;
}

export interface FeeAuditRow {
  transaction_id: string;
  gateway_name: GatewayName;
  merchant_id: string;
  payment_rail: PaymentRail;
  currency: CurrencyCode;
  transaction_date: string;
  amount_minor: number;
  fee_id: string;
  expected_fee_minor: number;
  actual_fee_minor: number;
  discrepancy_minor: number; // actual - expected (+ overcharge, - undercharge)
  flagged: boolean;
}

export interface SettlementAuditRow {
  settlement_id: string;
  gateway_name: GatewayName;
  settlement_date: string;
  expected_settlement_date: string;
  delay_days: number;
  currency: CurrencyCode;
  gross_amount_minor: number;
  fees_minor: number;
  refunds_minor: number;
  other_adjustments_minor: number;
  expected_settlement_minor: number;
  actual_bank_amount_minor: number;
  difference_minor: number; // expected - actual
  issue_type: 'NOMINAL' | 'MISSING' | 'PARTIAL' | 'DELAYED' | 'EXCESS' | 'UNEXPLAINED_DEDUCTION';
}

export interface RefundAuditRow {
  refund_id: string;
  transaction_id: string;
  gateway_name: GatewayName | 'N/A';
  currency: CurrencyCode;
  refund_date: string;
  original_amount_minor: number | null;
  refund_amount_minor: number;
  refund_status: RefundStatus;
  reflected_in_settlement: boolean;
  issue_type:
    | 'VALID'
    | 'DUPLICATE_REFUND'
    | 'EXCESSIVE_REFUND'
    | 'ORPHAN_REFUND'
    | 'MISSING_IN_INTERNAL'
    | 'NOT_PROCESSED'
    | 'NOT_REFLECTED_IN_SETTLEMENT';
  discrepancy_minor: number;
}

export interface WebhookAuditRow {
  event_id: string;
  transaction_id: string;
  event_type: WebhookEvent['event_type'];
  idempotency_key: string;
  received_at: string;
  processing_status: WebhookEvent['processing_status'];
  processing_reference: string;
  classification:
    | 'LEGITIMATE_UPDATE'
    | 'DUPLICATE_DELIVERY'
    | 'DUPLICATE_BUSINESS_PROCESSING'
    | 'INVALID_REFERENCE'
    | 'UNEXPECTED_SEQUENCE';
  financial_impact_minor: number;
  currency: CurrencyCode;
}

export interface DiscountAuditRow {
  transaction_id: string;
  merchant_id: string;
  currency: CurrencyCode;
  transaction_date: string;
  order_amount_minor: number;
  applied_codes: string[];
  expected_discount_minor: number;
  actual_discount_minor: number;
  discrepancy_minor: number;
  issue_type:
    | 'VALID'
    | 'VALID_COMBINABLE'
    | 'UNAUTHORIZED_STACKING'
    | 'EXPIRED_PROMO'
    | 'MIN_ORDER_VIOLATION'
    | 'INELIGIBLE_CUSTOMER'
    | 'EXCEEDS_MAX_DISCOUNT';
}

export interface StatisticalCandidate {
  id: string;
  metric: 'FEE_RATIO' | 'REFUND_RATIO' | 'SETTLEMENT_VARIANCE' | 'DISCOUNT_RATIO';
  entity_id: string;
  currency: CurrencyCode;
  observed_value: number;
  mean: number;
  std_dev: number;
  z_score: number;
  iqr_flag: boolean;
  severity: Severity;
  note: string;
}

export interface CurrencyLeakageSummary {
  currency: CurrencyCode;
  grossTransactionValueMinor: number; // SUCCESS + REFUNDED + PARTIALLY_REFUNDED only (never FAILED!)
  totalTransactions: number;
  successfulTransactions: number;
  failedTransactions: number;
  pendingTransactions: number;
  matchedTransactions: number;
  unmatchedTransactions: number;
  matchRatePercent: number;
  expectedSettlementMinor: number;
  actualSettlementMinor: number;
  settlementDiffMinor: number;
  expectedFeesMinor: number;
  actualFeesMinor: number;
  feeDiscrepancyMinor: number;
  totalRefundsMinor: number;
  refundDiscrepancyMinor: number;
  duplicateWebhookDeliveries: number;
  duplicateBusinessProcessing: number;
  unauthorizedDiscountCount: number;
  unauthorizedDiscountMinor: number;
  grossPotentialExposureMinor: number;
  confirmedLeakageMinor: number;
  recoveredAmountMinor: number;
  netConfirmedLeakageMinor: number;
  outstandingExposureMinor: number;
  suppressedDuplicateMinor: number;
  leakageRatePercent: number;
  recoveryRatePercent: number;
}

export interface AuditResult {
  reconciliation: ReconciliationRow[];
  fees: FeeAuditRow[];
  settlements: SettlementAuditRow[];
  refunds: RefundAuditRow[];
  webhooks: WebhookAuditRow[];
  discounts: DiscountAuditRow[];
  statisticalCandidates: StatisticalCandidate[];
  findings: AuditFinding[];
  summariesByCurrency: Record<CurrencyCode, CurrencyLeakageSummary>;
  logs: ReconciliationLog[];
  durationMs: number;
}
