export interface SqlScriptItem {
  id: string;
  number: number;
  title: string;
  fileName: string;
  category: 'Reconciliation' | 'Audit' | 'Performance' | 'Executive';
  description: string;
  sql: string;
}

export const POSTGRES_SCHEMA_SQL = `-- RevenueGuard PostgreSQL Schema (database: revenueguard_db)
-- Strict monetary precision (NUMERIC(18,2)), UTC timestamps (TIMESTAMPTZ), ISO 4217 currency checks

CREATE TABLE IF NOT EXISTS customers (
    customer_id       VARCHAR(32) PRIMARY KEY,
    customer_name     VARCHAR(160) NOT NULL,
    registration_date DATE NOT NULL,
    customer_tier     VARCHAR(24) NOT NULL DEFAULT 'STANDARD'
);

CREATE TABLE IF NOT EXISTS merchants (
    merchant_id   VARCHAR(32) PRIMARY KEY,
    merchant_name VARCHAR(160) NOT NULL,
    industry      VARCHAR(80) NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id   VARCHAR(32) PRIMARY KEY,
    customer_id      VARCHAR(32) NOT NULL REFERENCES customers(customer_id),
    merchant_id      VARCHAR(32) NOT NULL REFERENCES merchants(merchant_id),
    transaction_date TIMESTAMPTZ NOT NULL,
    amount           NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    currency         CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    payment_rail     VARCHAR(40) NOT NULL,
    status           VARCHAR(32) NOT NULL CHECK (status IN ('SUCCESS','FAILED','PENDING','REFUNDED','PARTIALLY_REFUNDED'))
);

CREATE TABLE IF NOT EXISTS gateway_transactions (
    gateway_transaction_id VARCHAR(32) PRIMARY KEY,
    transaction_id         VARCHAR(32) NOT NULL,
    gateway_name           VARCHAR(64) NOT NULL,
    gateway_reference      VARCHAR(96) NOT NULL UNIQUE,
    gateway_fee            NUMERIC(18,2) NOT NULL CHECK (gateway_fee >= 0),
    amount                 NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    currency               CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    status                 VARCHAR(32) NOT NULL,
    transaction_date       TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS settlements (
    settlement_id            VARCHAR(32) PRIMARY KEY,
    gateway_name             VARCHAR(64) NOT NULL,
    settlement_date          DATE NOT NULL,
    expected_settlement_date DATE NOT NULL,
    currency                 CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    gross_amount             NUMERIC(18,2) NOT NULL CHECK (gross_amount >= 0),
    fees                     NUMERIC(18,2) NOT NULL CHECK (fees >= 0),
    refunds                  NUMERIC(18,2) NOT NULL CHECK (refunds >= 0),
    other_adjustments        NUMERIC(18,2) NOT NULL DEFAULT 0,
    net_amount               NUMERIC(18,2) NOT NULL,
    actual_bank_amount       NUMERIC(18,2) NOT NULL CHECK (actual_bank_amount >= 0)
);

CREATE TABLE IF NOT EXISTS settlement_details (
    settlement_detail_id VARCHAR(32) PRIMARY KEY,
    settlement_id        VARCHAR(32) NOT NULL REFERENCES settlements(settlement_id) ON DELETE CASCADE,
    transaction_id       VARCHAR(32) NOT NULL REFERENCES transactions(transaction_id),
    settled_amount       NUMERIC(18,2) NOT NULL,
    UNIQUE (settlement_id, transaction_id)
);

CREATE TABLE IF NOT EXISTS refunds (
    refund_id                VARCHAR(32) PRIMARY KEY,
    transaction_id           VARCHAR(32) NOT NULL,
    refund_amount            NUMERIC(18,2) NOT NULL CHECK (refund_amount > 0),
    refund_status            VARCHAR(24) NOT NULL CHECK (refund_status IN ('REQUESTED','PROCESSED','FAILED')),
    refund_date              TIMESTAMPTZ NOT NULL,
    gateway_refund_reference VARCHAR(96) NOT NULL UNIQUE,
    reflected_in_settlement  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS webhook_events (
    event_id             VARCHAR(32) PRIMARY KEY,
    transaction_id       VARCHAR(32) NOT NULL,
    event_type           VARCHAR(64) NOT NULL,
    idempotency_key      VARCHAR(128) NOT NULL,
    received_at          TIMESTAMPTZ NOT NULL,
    processing_status    VARCHAR(32) NOT NULL,
    processing_reference VARCHAR(96) NOT NULL
);

CREATE TABLE IF NOT EXISTS fee_configurations (
    fee_id         VARCHAR(32) PRIMARY KEY,
    gateway_name   VARCHAR(64) NOT NULL,
    merchant_id    VARCHAR(32) NOT NULL DEFAULT 'ALL',
    payment_rail   VARCHAR(40) NOT NULL,
    fee_percentage NUMERIC(7,4) NOT NULL CHECK (fee_percentage >= 0),
    fixed_fee      NUMERIC(18,2) NOT NULL DEFAULT 0,
    minimum_fee    NUMERIC(18,2) NOT NULL DEFAULT 0,
    maximum_fee    NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax_percentage NUMERIC(6,3) NOT NULL DEFAULT 0,
    currency       CHAR(3) NOT NULL,
    effective_from DATE NOT NULL,
    effective_to   DATE NOT NULL,
    CHECK (effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS promotions (
    promotion_id        VARCHAR(32) PRIMARY KEY,
    promotion_code      VARCHAR(48) NOT NULL,
    discount_percentage NUMERIC(6,2) NOT NULL CHECK (discount_percentage >= 0),
    maximum_discount    NUMERIC(18,2) NOT NULL CHECK (maximum_discount >= 0),
    minimum_order_value NUMERIC(18,2) NOT NULL DEFAULT 0,
    combinable          BOOLEAN NOT NULL DEFAULT FALSE,
    start_date          DATE NOT NULL,
    end_date            DATE NOT NULL,
    currency            CHAR(3) NOT NULL,
    CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS applied_discounts (
    application_id  VARCHAR(32) PRIMARY KEY,
    transaction_id  VARCHAR(32) NOT NULL REFERENCES transactions(transaction_id),
    promotion_id    VARCHAR(32) NOT NULL REFERENCES promotions(promotion_id),
    discount_amount NUMERIC(18,2) NOT NULL CHECK (discount_amount >= 0)
);

CREATE TABLE IF NOT EXISTS reconciliation_logs (
    run_id             VARCHAR(32) PRIMARY KEY,
    execution_date     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    records_processed  INTEGER NOT NULL,
    records_matched    INTEGER NOT NULL,
    records_flagged    INTEGER NOT NULL,
    run_status         VARCHAR(24) NOT NULL,
    execution_duration INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_findings (
    finding_id           VARCHAR(32) PRIMARY KEY,
    transaction_id       VARCHAR(32) NOT NULL,
    anomaly_type         VARCHAR(48) NOT NULL,
    discrepancy_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
    currency             CHAR(3) NOT NULL,
    severity             VARCHAR(16) NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
    status               VARCHAR(24) NOT NULL CHECK (status IN ('OPEN','UNDER_INVESTIGATION','CONFIRMED','RECOVERY_INITIATED','RECOVERED','CLOSED','FALSE_POSITIVE')),
    description          TEXT NOT NULL,
    detected_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    recovered_amount     NUMERIC(18,2) NOT NULL DEFAULT 0,
    related_finding_id   VARCHAR(32) NULL REFERENCES audit_findings(finding_id),
    suppressed_duplicate BOOLEAN NOT NULL DEFAULT FALSE
);`;

export const POSTGRES_INDEXES_SQL = `-- RevenueGuard Performance Indexes
CREATE INDEX IF NOT EXISTS idx_tx_date_currency ON transactions (transaction_date, currency);
CREATE INDEX IF NOT EXISTS idx_tx_status_merchant ON transactions (status, merchant_id);
CREATE INDEX IF NOT EXISTS idx_gw_tx_id ON gateway_transactions (transaction_id);
CREATE INDEX IF NOT EXISTS idx_gw_date_name ON gateway_transactions (transaction_date, gateway_name);
CREATE INDEX IF NOT EXISTS idx_stl_gateway_date ON settlements (gateway_name, settlement_date, currency);
CREATE INDEX IF NOT EXISTS idx_stl_det_tx ON settlement_details (transaction_id);
CREATE INDEX IF NOT EXISTS idx_rfd_tx_status ON refunds (transaction_id, refund_status);
CREATE INDEX IF NOT EXISTS idx_whk_tx_event ON webhook_events (transaction_id, event_type, received_at);
CREATE INDEX IF NOT EXISTS idx_whk_idem ON webhook_events (idempotency_key);
CREATE INDEX IF NOT EXISTS idx_fee_lookup ON fee_configurations (gateway_name, payment_rail, currency, effective_from, effective_to);
CREATE INDEX IF NOT EXISTS idx_disc_tx ON applied_discounts (transaction_id);
CREATE INDEX IF NOT EXISTS idx_findings_status_sev ON audit_findings (status, severity, currency) WHERE suppressed_duplicate = FALSE;`;

export const SQL_ANALYTICS_QUERIES: SqlScriptItem[] = [
  {
    id: 'q1',
    number: 1,
    title: 'Transaction Reconciliation',
    fileName: '01_transaction_reconciliation.sql',
    category: 'Reconciliation',
    description: 'Full outer comparison of internal ledger transactions vs. payment gateway records with classification labels.',
    sql: `-- Query 01: Transaction Reconciliation (parameterized date window)
WITH gw_dedup AS (
    SELECT
        transaction_id,
        COUNT(*) AS gw_record_count,
        MIN(gateway_name) AS gateway_name,
        MIN(amount) AS gw_amount,
        MIN(currency) AS gw_currency,
        MIN(status) AS gw_status
    FROM gateway_transactions
    WHERE transaction_date >= :start_date::timestamptz
      AND transaction_date <  :end_date::timestamptz
    GROUP BY transaction_id
)
SELECT
    COALESCE(t.transaction_id, g.transaction_id) AS transaction_id,
    g.gateway_name,
    COALESCE(t.currency, g.gw_currency) AS currency,
    t.amount AS internal_amount,
    g.gw_amount AS gateway_amount,
    t.status AS internal_status,
    g.gw_status AS gateway_status,
    CASE
        WHEN t.transaction_id IS NULL THEN 'MISSING_INTERNAL_RECORD'
        WHEN g.transaction_id IS NULL AND t.status <> 'FAILED' THEN 'MISSING_GATEWAY_RECORD'
        WHEN g.gw_record_count > 1 THEN 'POTENTIAL_DUPLICATE'
        WHEN t.currency <> g.gw_currency THEN 'CURRENCY_MISMATCH'
        WHEN t.amount <> g.gw_amount THEN 'AMOUNT_MISMATCH'
        WHEN t.status <> g.gw_status THEN 'STATUS_MISMATCH'
        ELSE 'MATCHED'
    END AS reconciliation_status
FROM transactions t
FULL OUTER JOIN gw_dedup g
  ON t.transaction_id = g.transaction_id
WHERE (t.transaction_date >= :start_date::timestamptz AND t.transaction_date < :end_date::timestamptz)
   OR t.transaction_id IS NULL;`,
  },
  {
    id: 'q2',
    number: 2,
    title: 'Missing Gateway Transactions',
    fileName: '02_missing_gateway_transactions.sql',
    category: 'Reconciliation',
    description: 'Non-failed internal transactions absent from payment gateway reports.',
    sql: `-- Query 02: Missing Gateway Transactions
SELECT
    t.transaction_id,
    t.merchant_id,
    t.payment_rail,
    t.currency,
    t.amount,
    t.status,
    t.transaction_date
FROM transactions t
LEFT JOIN gateway_transactions g
  ON g.transaction_id = t.transaction_id
WHERE g.gateway_transaction_id IS NULL
  AND t.status <> 'FAILED'
  AND t.transaction_date >= :start_date::timestamptz
  AND t.transaction_date <  :end_date::timestamptz
ORDER BY t.amount DESC;`,
  },
  {
    id: 'q3',
    number: 3,
    title: 'Duplicate Transactions',
    fileName: '03_duplicate_transactions.sql',
    category: 'Reconciliation',
    description: 'Identifies internal transaction IDs captured more than once by payment gateways.',
    sql: `-- Query 03: Duplicate Gateway Transactions
SELECT
    g.transaction_id,
    g.gateway_name,
    g.currency,
    COUNT(*) AS capture_count,
    SUM(g.amount) AS total_captured_amount,
    MIN(g.transaction_date) AS first_capture_at,
    MAX(g.transaction_date) AS last_capture_at
FROM gateway_transactions g
WHERE g.status = 'SUCCESS'
  AND g.transaction_date >= :start_date::timestamptz
  AND g.transaction_date <  :end_date::timestamptz
GROUP BY g.transaction_id, g.gateway_name, g.currency
HAVING COUNT(*) > 1
ORDER BY total_captured_amount DESC;`,
  },
  {
    id: 'q4',
    number: 4,
    title: 'Settlement Reconciliation',
    fileName: '04_settlement_reconciliation.sql',
    category: 'Reconciliation',
    description: 'Compares expected net settlement (Gross - Fees - Refunds - Adjustments) against bank deposits.',
    sql: `-- Query 04: Settlement Reconciliation
SELECT
    s.settlement_id,
    s.gateway_name,
    s.currency,
    s.settlement_date,
    s.gross_amount,
    s.fees,
    s.refunds,
    s.other_adjustments,
    (s.gross_amount - s.fees - s.refunds - s.other_adjustments) AS expected_settlement,
    s.actual_bank_amount,
    (s.gross_amount - s.fees - s.refunds - s.other_adjustments) - s.actual_bank_amount AS settlement_difference
FROM settlements s
WHERE s.settlement_date >= :start_date::date
  AND s.settlement_date <= :end_date::date
ORDER BY ABS((s.gross_amount - s.fees - s.refunds - s.other_adjustments) - s.actual_bank_amount) DESC;`,
  },
  {
    id: 'q5',
    number: 5,
    title: 'Fee Discrepancy Audit',
    fileName: '05_fee_discrepancy_audit.sql',
    category: 'Audit',
    description: 'Applies effective-dated fee agreements (percentage, fixed, min/max cap, and tax) to detect overcharging.',
    sql: `-- Query 05: Effective-Dated Fee Discrepancy Audit
WITH fee_calc AS (
    SELECT
        t.transaction_id,
        g.gateway_name,
        t.payment_rail,
        t.currency,
        t.amount,
        g.gateway_fee AS actual_fee,
        fc.fee_id,
        fc.tax_percentage,
        LEAST(
            GREATEST(
                ROUND((t.amount * fc.fee_percentage / 100.0) + fc.fixed_fee, 2),
                fc.minimum_fee
            ),
            CASE WHEN fc.maximum_fee > 0 THEN fc.maximum_fee ELSE 999999999 END
        ) AS base_expected_fee
    FROM transactions t
    INNER JOIN gateway_transactions g
      ON g.transaction_id = t.transaction_id
    INNER JOIN fee_configurations fc
      ON fc.gateway_name = g.gateway_name
     AND fc.payment_rail = t.payment_rail
     AND fc.currency = t.currency
     AND t.transaction_date::date BETWEEN fc.effective_from AND fc.effective_to
    WHERE t.status IN ('SUCCESS', 'REFUNDED', 'PARTIALLY_REFUNDED')
)
SELECT
    transaction_id,
    gateway_name,
    payment_rail,
    currency,
    fee_id,
    ROUND(base_expected_fee * (1 + tax_percentage / 100.0), 2) AS expected_fee,
    actual_fee,
    ROUND(actual_fee - (base_expected_fee * (1 + tax_percentage / 100.0)), 2) AS fee_discrepancy
FROM fee_calc
WHERE ABS(actual_fee - (base_expected_fee * (1 + tax_percentage / 100.0))) > 0.02
ORDER BY fee_discrepancy DESC;`,
  },
  {
    id: 'q6',
    number: 6,
    title: 'Refund Reconciliation',
    fileName: '06_refund_reconciliation.sql',
    category: 'Audit',
    description: 'Detects duplicate refunds, excessive refunds beyond original payment, and orphan refunds.',
    sql: `-- Query 06: Refund Reconciliation
WITH ref_ranked AS (
    SELECT
        r.*,
        t.amount AS original_amount,
        t.currency,
        ROW_NUMBER() OVER (PARTITION BY r.transaction_id ORDER BY r.refund_date, r.refund_id) AS ref_seq
    FROM refunds r
    LEFT JOIN transactions t
      ON t.transaction_id = r.transaction_id
)
SELECT
    refund_id,
    transaction_id,
    currency,
    refund_amount,
    original_amount,
    reflected_in_settlement,
    CASE
        WHEN original_amount IS NULL THEN 'ORPHAN_REFUND'
        WHEN ref_seq > 1 THEN 'DUPLICATE_REFUND'
        WHEN refund_amount > original_amount THEN 'EXCESSIVE_REFUND'
        WHEN NOT reflected_in_settlement THEN 'NOT_REFLECTED_IN_SETTLEMENT'
        ELSE 'VALID'
    END AS refund_audit_status
FROM ref_ranked
WHERE refund_date >= :start_date::timestamptz
  AND refund_date <  :end_date::timestamptz;`,
  },
  {
    id: 'q7',
    number: 7,
    title: 'Duplicate Webhook Detection',
    fileName: '07_duplicate_webhook_detection.sql',
    category: 'Audit',
    description: 'Separates safe duplicate deliveries (same idempotency key) from costly duplicate business processing.',
    sql: `-- Query 07: Duplicate Webhook Delivery vs. Duplicate Business Processing
SELECT
    transaction_id,
    event_type,
    COUNT(*) AS total_events,
    COUNT(DISTINCT idempotency_key) AS distinct_idempotency_keys,
    COUNT(DISTINCT CASE WHEN processing_status = 'PROCESSED' THEN processing_reference END) AS distinct_processed_refs,
    CASE
        WHEN COUNT(DISTINCT CASE WHEN processing_status = 'PROCESSED' THEN processing_reference END) > 1
            THEN 'DUPLICATE_BUSINESS_PROCESSING'
        WHEN COUNT(*) > COUNT(DISTINCT idempotency_key)
            THEN 'DUPLICATE_DELIVERY_ONLY'
        ELSE 'LEGITIMATE_EVENTS'
    END AS webhook_classification
FROM webhook_events
WHERE event_type = 'payment.succeeded'
GROUP BY transaction_id, event_type
HAVING COUNT(*) > 1;`,
  },
  {
    id: 'q8',
    number: 8,
    title: 'Discount Stacking Audit',
    fileName: '08_discount_stacking_audit.sql',
    category: 'Audit',
    description: 'Flags orders combining multiple promotions when any applied promotion is non-combinable.',
    sql: `-- Query 08: Unauthorized Promotion Stacking
SELECT
    ad.transaction_id,
    t.currency,
    t.amount AS order_amount,
    COUNT(*) AS promo_count,
    BOOL_OR(NOT p.combinable) AS contains_non_combinable,
    SUM(ad.discount_amount) AS total_discount_applied,
    STRING_AGG(p.promotion_code, ' + ' ORDER BY p.promotion_code) AS promo_codes
FROM applied_discounts ad
INNER JOIN promotions p
  ON p.promotion_id = ad.promotion_id
INNER JOIN transactions t
  ON t.transaction_id = ad.transaction_id
GROUP BY ad.transaction_id, t.currency, t.amount
HAVING COUNT(*) > 1 AND BOOL_OR(NOT p.combinable) = TRUE
ORDER BY total_discount_applied DESC;`,
  },
  {
    id: 'q9',
    number: 9,
    title: 'Payment Status Mismatch',
    fileName: '09_payment_status_mismatch.sql',
    category: 'Reconciliation',
    description: 'Lists internal ledger rows whose status disagrees with gateway settlement status.',
    sql: `-- Query 09: Payment Status Mismatch
SELECT
    t.transaction_id,
    g.gateway_name,
    t.currency,
    t.amount,
    t.status AS internal_status,
    g.status AS gateway_status,
    t.transaction_date
FROM transactions t
INNER JOIN gateway_transactions g
  ON g.transaction_id = t.transaction_id
WHERE t.status <> g.status
  AND t.transaction_date >= :start_date::timestamptz
  AND t.transaction_date <  :end_date::timestamptz;`,
  },
  {
    id: 'q10',
    number: 10,
    title: 'Settlement Delay Analysis',
    fileName: '10_settlement_delay_analysis.sql',
    category: 'Performance',
    description: 'Measures SLA breaches between expected and actual bank deposit dates per gateway.',
    sql: `-- Query 10: Settlement Delay SLA Analysis
SELECT
    gateway_name,
    currency,
    COUNT(*) AS total_batches,
    COUNT(*) FILTER (WHERE (settlement_date - expected_settlement_date) >= 3) AS delayed_batches,
    ROUND(AVG(GREATEST(0, settlement_date - expected_settlement_date)), 2) AS avg_delay_days,
    MAX(GREATEST(0, settlement_date - expected_settlement_date)) AS max_delay_days
FROM settlements
GROUP BY gateway_name, currency
ORDER BY avg_delay_days DESC;`,
  },
  {
    id: 'q11',
    number: 11,
    title: 'Revenue Leakage Summary',
    fileName: '11_revenue_leakage_summary.sql',
    category: 'Executive',
    description: 'Canonical leakage roll-up excluding suppressed duplicate findings and false positives.',
    sql: `-- Query 11: Canonical Revenue Leakage Summary (No Double-Counting)
SELECT
    currency,
    anomaly_type,
    COUNT(*) AS finding_count,
    SUM(CASE WHEN status IN ('CONFIRMED','RECOVERY_INITIATED','RECOVERED') THEN discrepancy_amount ELSE 0 END) AS confirmed_leakage,
    SUM(CASE WHEN status IN ('OPEN','UNDER_INVESTIGATION') THEN discrepancy_amount ELSE 0 END) AS potential_exposure,
    SUM(recovered_amount) AS recovered_amount
FROM audit_findings
WHERE suppressed_duplicate = FALSE
  AND status <> 'FALSE_POSITIVE'
GROUP BY currency, anomaly_type
ORDER BY currency, confirmed_leakage DESC;`,
  },
  {
    id: 'q12',
    number: 12,
    title: 'Gateway Performance Analysis',
    fileName: '12_gateway_performance_analysis.sql',
    category: 'Performance',
    description: 'Compares transaction volume, success ratio, total fees, and fee variance by payment gateway.',
    sql: `-- Query 12: Gateway Performance Analysis
SELECT
    g.gateway_name,
    g.currency,
    COUNT(*) AS gateway_records,
    COUNT(*) FILTER (WHERE g.status = 'SUCCESS') AS success_count,
    ROUND(100.0 * COUNT(*) FILTER (WHERE g.status = 'SUCCESS') / NULLIF(COUNT(*), 0), 2) AS success_rate_pct,
    SUM(g.amount) AS total_volume,
    SUM(g.gateway_fee) AS total_fees_charged
FROM gateway_transactions g
GROUP BY g.gateway_name, g.currency
ORDER BY g.currency, total_volume DESC;`,
  },
  {
    id: 'q13',
    number: 13,
    title: 'Payment Rail Analysis',
    fileName: '13_payment_rail_analysis.sql',
    category: 'Performance',
    description: 'Breaks down volume, failed rates, and average ticket size across UPI, Card, Net Banking, and Wallet rails.',
    sql: `-- Query 13: Payment Rail Breakdown
SELECT
    payment_rail,
    currency,
    COUNT(*) AS tx_count,
    ROUND(AVG(amount), 2) AS avg_ticket_size,
    SUM(CASE WHEN status IN ('SUCCESS','REFUNDED','PARTIALLY_REFUNDED') THEN amount ELSE 0 END) AS gross_tx_value,
    ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'FAILED') / NULLIF(COUNT(*), 0), 2) AS failure_rate_pct
FROM transactions
GROUP BY payment_rail, currency
ORDER BY currency, gross_tx_value DESC;`,
  },
  {
    id: 'q14',
    number: 14,
    title: 'Anomaly Severity Analysis',
    fileName: '14_anomaly_severity_analysis.sql',
    category: 'Audit',
    description: 'Distribution of active audit findings across LOW, MEDIUM, HIGH, and CRITICAL severity bands.',
    sql: `-- Query 14: Anomaly Severity Distribution
SELECT
    currency,
    severity,
    COUNT(*) AS active_findings,
    SUM(discrepancy_amount) AS total_exposure,
    SUM(recovered_amount) AS recovered_amount
FROM audit_findings
WHERE suppressed_duplicate = FALSE
  AND status <> 'FALSE_POSITIVE'
GROUP BY currency, severity
ORDER BY currency,
    CASE severity
        WHEN 'CRITICAL' THEN 1
        WHEN 'HIGH' THEN 2
        WHEN 'MEDIUM' THEN 3
        ELSE 4
    END;`,
  },
  {
    id: 'q15',
    number: 15,
    title: 'Executive Financial Audit Summary',
    fileName: '15_executive_financial_audit_summary.sql',
    category: 'Executive',
    description: 'Single management query computing GTV, Net Confirmed Leakage, Leakage Rate %, and Recovery Rate % per currency.',
    sql: `-- Query 15: Executive Financial Audit Summary
WITH gtv AS (
    SELECT
        currency,
        SUM(amount) AS gross_transaction_value
    FROM transactions
    WHERE status IN ('SUCCESS', 'REFUNDED', 'PARTIALLY_REFUNDED')
    GROUP BY currency
),
leak AS (
    SELECT
        currency,
        SUM(CASE WHEN status IN ('CONFIRMED','RECOVERY_INITIATED','RECOVERED') THEN discrepancy_amount ELSE 0 END) AS confirmed_leakage,
        SUM(CASE WHEN status IN ('OPEN','UNDER_INVESTIGATION') THEN discrepancy_amount ELSE 0 END) AS potential_exposure,
        SUM(recovered_amount) AS recovered_amount
    FROM audit_findings
    WHERE suppressed_duplicate = FALSE
      AND status <> 'FALSE_POSITIVE'
    GROUP BY currency
)
SELECT
    g.currency,
    g.gross_transaction_value,
    COALESCE(l.confirmed_leakage, 0) AS confirmed_leakage,
    COALESCE(l.recovered_amount, 0) AS recovered_amount,
    COALESCE(l.confirmed_leakage, 0) - COALESCE(l.recovered_amount, 0) AS net_confirmed_leakage,
    COALESCE(l.potential_exposure, 0) AS potential_exposure,
    ROUND(100.0 * (COALESCE(l.confirmed_leakage, 0) - COALESCE(l.recovered_amount, 0)) / NULLIF(g.gross_transaction_value, 0), 4) AS leakage_rate_pct,
    ROUND(100.0 * COALESCE(l.recovered_amount, 0) / NULLIF(l.confirmed_leakage, 0), 2) AS recovery_rate_pct
FROM gtv g
LEFT JOIN leak l ON l.currency = g.currency
ORDER BY g.currency;`,
  },
];
