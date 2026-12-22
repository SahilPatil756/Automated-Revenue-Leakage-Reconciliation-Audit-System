export interface DaxMeasureSpec {
  name: string;
  folder: string;
  dax: string;
  contextNote: string;
}

export const DAX_MEASURES: DaxMeasureSpec[] = [
  {
    name: 'Total Transactions',
    folder: 'Volume & Recon',
    dax: `Total Transactions = COUNTROWS(fact_transactions)`,
    contextNote: 'Grain: 1 row per internal transaction_id. Respects DimDate, DimMerchant, DimGateway, DimCurrency filters.',
  },
  {
    name: 'Total Transaction Value',
    folder: 'Volume & Recon',
    dax: `Total Transaction Value =\nCALCULATE(\n    SUM(fact_transactions[amount]),\n    fact_transactions[status] IN {"SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"}\n)`,
    contextNote: 'Mandatory rule: excludes FAILED and PENDING records from Gross Transaction Value. Always filter to single currency.',
  },
  {
    name: 'Matched Transactions',
    folder: 'Volume & Recon',
    dax: `Matched Transactions =\nCALCULATE(\n    COUNTROWS(fact_transactions),\n    fact_transactions[recon_classification] = "MATCHED"\n)`,
    contextNote: 'Counts internal records matched cleanly via exact ID or controlled fallback.',
  },
  {
    name: 'Unmatched Transactions',
    folder: 'Volume & Recon',
    dax: `Unmatched Transactions = [Total Transactions] - [Matched Transactions]`,
    contextNote: 'Includes MISSING_GATEWAY_RECORD, AMOUNT_MISMATCH, STATUS_MISMATCH, and POTENTIAL_DUPLICATE.',
  },
  {
    name: 'Reconciliation Match Rate',
    folder: 'Volume & Recon',
    dax: `Reconciliation Match Rate =\nDIVIDE([Matched Transactions], [Total Transactions], 0)`,
    contextNote: 'Format as percentage (0.00%).',
  },
  {
    name: 'Expected Settlement',
    folder: 'Settlement',
    dax: `Expected Settlement = SUM(fact_settlements[expected_settlement])`,
    contextNote: 'Equals Gross - Fees - Refunds - Other Adjustments at settlement batch grain.',
  },
  {
    name: 'Actual Settlement',
    folder: 'Settlement',
    dax: `Actual Settlement = SUM(fact_settlements[actual_bank_amount])`,
    contextNote: 'Bank-deposited amount reported per settlement_id.',
  },
  {
    name: 'Settlement Difference',
    folder: 'Settlement',
    dax: `Settlement Difference = [Expected Settlement] - [Actual Settlement]`,
    contextNote: 'Positive value indicates shortfall / missing deposit; negative indicates excess credit.',
  },
  {
    name: 'Expected Processing Fees',
    folder: 'Fees',
    dax: `Expected Processing Fees = SUM(fact_gateway_fees[expected_fee])`,
    contextNote: 'Computed using effective-dated contract percentage, fixed fee, min/max cap, and tax.',
  },
  {
    name: 'Actual Processing Fees',
    folder: 'Fees',
    dax: `Actual Processing Fees = SUM(fact_gateway_fees[actual_fee])`,
    contextNote: 'Fee actually charged in gateway_transactions.',
  },
  {
    name: 'Fee Discrepancy',
    folder: 'Fees',
    dax: `Fee Discrepancy = [Actual Processing Fees] - [Expected Processing Fees]`,
    contextNote: 'Positive indicates potential overcharging; negative indicates undercharging.',
  },
  {
    name: 'Total Refund Amount',
    folder: 'Refunds',
    dax: `Total Refund Amount = SUM(fact_refunds[refund_amount])`,
    contextNote: 'Grain: 1 row per refund_id.',
  },
  {
    name: 'Refund Discrepancy',
    folder: 'Refunds',
    dax: `Refund Discrepancy = SUM(fact_refunds[discrepancy_amount])`,
    contextNote: 'Captures duplicate, excessive, orphan, and unreflected refunds.',
  },
  {
    name: 'Duplicate Webhook Events',
    folder: 'Webhooks',
    dax: `Duplicate Webhook Events =\nCALCULATE(\n    COUNTROWS(fact_webhook_events),\n    fact_webhook_events[classification] = "DUPLICATE_DELIVERY"\n)`,
    contextNote: 'Safe idempotent retries. MUST NOT be treated as financial loss.',
  },
  {
    name: 'Confirmed Duplicate Processing',
    folder: 'Webhooks',
    dax: `Confirmed Duplicate Processing =\nCALCULATE(\n    COUNTROWS(fact_webhook_events),\n    fact_webhook_events[classification] = "DUPLICATE_BUSINESS_PROCESSING"\n)`,
    contextNote: 'Distinct processing references executed more than once for payment.succeeded.',
  },
  {
    name: 'Confirmed Leakage',
    folder: 'Leakage & Recovery',
    dax: `Confirmed Leakage =\nCALCULATE(\n    SUM(fact_audit_findings[discrepancy_amount]),\n    fact_audit_findings[suppressed_duplicate] = "FALSE",\n    fact_audit_findings[status] IN {"CONFIRMED", "RECOVERY_INITIATED", "RECOVERED"}\n)`,
    contextNote: 'Canonical exposure only — excludes suppressed duplicates and false positives.',
  },
  {
    name: 'Potential Exposure',
    folder: 'Leakage & Recovery',
    dax: `Potential Exposure =\nCALCULATE(\n    SUM(fact_audit_findings[discrepancy_amount]),\n    fact_audit_findings[suppressed_duplicate] = "FALSE",\n    fact_audit_findings[status] IN {"OPEN", "UNDER_INVESTIGATION"}\n)`,
    contextNote: 'Unconfirmed review exposure; kept strictly separate from Confirmed Leakage.',
  },
  {
    name: 'Recovered Amount',
    folder: 'Leakage & Recovery',
    dax: `Recovered Amount =\nCALCULATE(\n    SUM(fact_audit_findings[recovered_amount]),\n    fact_audit_findings[suppressed_duplicate] = "FALSE"\n)`,
    contextNote: 'Confirmed recoveries credited back by gateways or adjustments.',
  },
  {
    name: 'Outstanding Exposure',
    folder: 'Leakage & Recovery',
    dax: `Outstanding Exposure = ([Confirmed Leakage] - [Recovered Amount]) + [Potential Exposure]`,
    contextNote: 'Total unrecovered financial exposure remaining open.',
  },
  {
    name: 'Leakage Rate',
    folder: 'Leakage & Recovery',
    dax: `Leakage Rate =\nDIVIDE([Confirmed Leakage] - [Recovered Amount], [Total Transaction Value], 0)`,
    contextNote: 'Net Confirmed Leakage / Gross Transaction Value. Requires single-currency slicer.',
  },
  {
    name: 'Recovery Rate',
    folder: 'Leakage & Recovery',
    dax: `Recovery Rate = DIVIDE([Recovered Amount], [Confirmed Leakage], 0)`,
    contextNote: 'Share of confirmed losses recovered.',
  },
];

export const DATA_DICTIONARY = [
  { table: 'FactTransactions', grain: '1 row per internal transaction_id', pk: 'transaction_id', fks: 'date_key, merchant_id, gateway_name, payment_rail, currency' },
  { table: 'FactSettlements', grain: '1 row per gateway settlement batch (settlement_id)', pk: 'settlement_id', fks: 'settlement_date, gateway_name, currency' },
  { table: 'FactGatewayFees', grain: '1 row per billed non-failed transaction', pk: 'transaction_id', fks: 'date_key, merchant_id, gateway_name, payment_rail, currency' },
  { table: 'FactRefunds', grain: '1 row per refund_id', pk: 'refund_id', fks: 'transaction_id, refund_date, gateway_name, currency' },
  { table: 'FactWebhookEvents', grain: '1 row per webhook event_id', pk: 'event_id', fks: 'transaction_id, currency' },
  { table: 'FactDiscounts', grain: '1 row per transaction with applied promotion(s)', pk: 'transaction_id', fks: 'date_key, merchant_id, currency' },
  { table: 'FactAuditFindings', grain: '1 row per canonical or linked finding_id', pk: 'finding_id', fks: 'related_finding_id, merchant_id, gateway_name, payment_rail, currency' },
  { table: 'DimDate', grain: '1 row per UTC calendar date', pk: 'date_key', fks: '—' },
  { table: 'DimMerchant', grain: '1 row per merchant_id', pk: 'merchant_id', fks: '—' },
  { table: 'DimGateway', grain: '1 row per payment gateway', pk: 'gateway_name', fks: '—' },
  { table: 'DimPaymentRail', grain: '1 row per payment rail', pk: 'payment_rail', fks: '—' },
  { table: 'DimCurrency', grain: '1 row per ISO 4217 currency code', pk: 'currency_code', fks: '—' },
];

export const DOCKER_COMPOSE_YAML = `services:
  postgres:
    image: postgres:16-alpine
    container_name: revenueguard_postgres
    environment:
      POSTGRES_DB: \${POSTGRES_DB:-revenueguard_db}
      POSTGRES_USER: \${POSTGRES_USER:-revenueguard}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-changeme_local_only}
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./database/schema.sql:/docker-entrypoint-initdb.d/01_schema.sql
      - ./database/indexes.sql:/docker-entrypoint-initdb.d/02_indexes.sql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U revenueguard -d revenueguard_db"]
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  pgdata:`;

export const CONFIG_YAML_SAMPLE = `project:
  name: RevenueGuard
  default_currency: USD
  supported_currencies: [USD, INR, EUR]
  timezone: UTC

paths:
  raw_dir: data/raw
  processed_dir: data/processed
  rejected_dir: data/rejected
  exports_dir: dashboard/exports
  reports_dir: reports

reconciliation:
  date_tolerance_days: 2
  settlement_delay_threshold_days: 3
  fee_discrepancy_tolerance: 0.02

anomaly_detection:
  z_score_threshold: 2.8
  iqr_multiplier: 1.5
  isolation_forest_contamination: 0.03

synthetic_data:
  customers: 10000
  transactions: 20000
  seed: 42
  anomaly_percentage: 6.5

scheduler:
  daily_audit_cron: "0 2 * * *"
  weekly_report_cron: "0 6 * * 1"
  monthly_exec_cron: "0 7 1 * *"
  max_retries: 3`;

export const REQUIREMENTS_TXT = `SQLAlchemy>=2.0.30
psycopg[binary]>=3.1.18
pandas>=2.2.0
numpy>=1.26.0
pydantic>=2.7.0
PyYAML>=6.0.1
scikit-learn>=1.5.0
scipy>=1.13.0
matplotlib>=3.9.0
seaborn>=0.13.2
reportlab>=4.2.0
openpyxl>=3.1.2
APScheduler>=3.10.4
python-dotenv>=1.0.1
pytest>=8.2.0
pytest-cov>=5.0.0`;
