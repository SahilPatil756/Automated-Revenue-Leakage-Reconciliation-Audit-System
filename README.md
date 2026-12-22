# RevenueGuard — Automated Revenue Leakage & Reconciliation Audit System

An interactive financial analytics and payment reconciliation auditing platform that detects, quantifies, investigates, and monitors revenue leakage across payment gateways, bank settlements, processing fees, refunds, webhook events, and promotional discounts.

> **Important disclaimer:** RevenueGuard is strictly an analytical auditing tool. It never initiates real payments, refunds, bank transfers, or ledger adjustments. All figures reported below come from a **deterministic synthetic dataset** (`seed #42`) and do not represent actual losses at any real company.

---

## Dashboard Snapshots

All five snapshots below are vector SVG renders generated programmatically from the live RevenueGuard audit engine (`npx tsx scripts/generate_snapshots.ts`) using the default USD cohort (`seed #42`, `3,600` total transactions across USD, INR, and EUR).

### 1. Executive Financial Audit Overview
Gross Transaction Value (excluding failed/pending orders), reconciliation match rate, confirmed leakage vs. separate potential exposure, recovered amount, net leakage rate, monthly trend, exposure by audit category, gateway performance, and anomaly severity distribution.

![RevenueGuard Executive Financial Audit Overview](docs/snapshots/01_executive_overview.svg)

### 2. Transaction & Settlement Reconciliation
Exact ID matching with controlled fallback (never matching by amount alone), expected vs. actual bank settlements per gateway (`Expected = Gross − Fees − Refunds − Adjustments`), settlement SLA delay tracking, and exception drill-down.

![RevenueGuard Transaction and Settlement Reconciliation](docs/snapshots/02_reconciliation.svg)

### 3. Fee & Payment Rail Audit
Effective-dated fee agreement validation supporting percentage + fixed fees, minimum/maximum fee caps, applicable taxes, and configurable rounding rules (`HALF_UP`, `HALF_EVEN`, `DOWN`), with gateway variance, payment-rail overcharges, and merchant rankings.

![RevenueGuard Fee and Payment Rail Audit](docs/snapshots/03_fee_audit.svg)

### 4. Refund, Webhook & Discount Audit
Audits duplicate/excessive/orphan refunds, checks promotion combinability/expiry/tier eligibility, and explicitly separates **safe duplicate webhook deliveries** (`$0.00` exposure) from **duplicate business processing** (real measurable financial loss).

![RevenueGuard Refund, Webhook, and Discount Audit](docs/snapshots/04_refund_webhook_discount.svg)

### 5. Revenue Leakage & Recovery Analysis
Canonical exposure calculation enforcing zero double-counting via `related_finding_id` linkage, status-based investigation workflow (`OPEN`, `UNDER_INVESTIGATION`, `CONFIRMED`, `RECOVERY_INITIATED`, `RECOVERED`, `CLOSED`, `FALSE_POSITIVE`), and suppressed-duplicate tracking.

![RevenueGuard Revenue Leakage and Recovery Analysis](docs/snapshots/05_leakage_cases.svg)

---

## Verified Synthetic Audit Results (`seed #42`)

**Generated dataset volume** (reproducible from `DEFAULT_AUDIT_CONFIG`):
- `1,620` customers · `8` merchants · `3,600` internal transactions · `3,593` gateway records
- `513` settlement batches · `3,145` settlement detail rows · `362` refund records
- `7,363` webhook events · `120` effective-dated fee configurations · `18` promotions · `644` applied discounts
- `263` audit findings · `28` statistical review candidates

| Metric | USD | INR | EUR |
| :--- | ---: | ---: | ---: |
| Transactions Audited | 2,035 | 1,007 | 558 |
| Gross Transaction Value (excl. failed/pending) | $971,143.89 | ₹3,78,92,197.00 | 257.578,24 € |
| Match Rate | 98.19% | 97.54% | 97.86% |
| Expected Settlement | $872,145.61 | ₹3,37,22,392.01 | 230.445,75 € |
| Actual Bank Deposit | $852,666.53 | ₹3,34,10,705.56 | 216.210,90 € |
| Settlement Difference | $19,479.08 | ₹3,11,686.45 | 14.234,85 € |
| Expected vs. Actual Fees | $18,865.33 / $19,167.61 | ₹5,50,086.28 / ₹5,64,229.65 | 5.830,96 € / 5.903,65 € |
| Net Fee Discrepancy | +$302.28 | +₹14,143.37 | +72,69 € |
| Confirmed Leakage | $23,510.35 | ₹6,42,278.68 | 15.988,47 € |
| Recovered Amount | $996.60 | ₹10,723.65 | 148,81 € |
| Net Confirmed Leakage | $22,513.75 | ₹6,31,555.03 | 15.839,66 € |
| Potential Exposure (Unconfirmed) | $13,384.20 | ₹11,29,547.24 | 4.717,08 € |
| Suppressed Duplicate Exposure | $16.20 | ₹1,331.05 | 8,25 € |
| Safe Duplicate Webhook Deliveries (`$0` loss) | 84 | 41 | 21 |
| Confirmed Duplicate Business Processings | 9 | 4 | 4 |
| Unauthorized Discount Orders | 13 ($326.14) | 8 (₹14,984.45) | 6 (78,39 €) |
| Net Leakage Rate (% of GTV) | 2.32% | 1.67% | 6.15% |
| Recovery Rate (% of Confirmed) | 4.24% | 1.67% | 0.93% |

**Clean Baseline Verification (`isCleanMode: true`):**
Across **USD**, **INR**, and **EUR**, the clean baseline run verified **100% match rate**, **0 confirmed leakage**, and **0 fee discrepancy**.

---

## Key Features & Modules

| View / Module | Capabilities |
| :--- | :--- |
| **Executive Overview** | 8-KPI hairline grid, monthly leakage & recovery trend, canonical exposure by category, gateway performance summary, anomaly severity breakdown, reconciliation status counts |
| **Reconciliation** | Exact ID matching + controlled fallback, missing gateway/internal detection, amount/currency/status mismatches, duplicate captures, settlement net formula audit, delay SLA tracking, CSV export |
| **Fee Audit** | Effective-dated fee contracts (percentage, fixed, min/max caps, GST/VAT tax, rounding modes), gateway/rail variance charts, top merchants by fee discrepancy, CSV export |
| **Refunds & Promo** | Duplicate/excessive/orphan/unreflected refunds, strict webhook classification (legitimate update vs. safe duplicate delivery vs. duplicate processing), promotion combinability/expiry/tier checks |
| **Leakage & Cases** | Canonical formula calculator (`Net Confirmed Leakage = Confirmed − Recovered`), anti-double-count suppression linked by `related_finding_id`, interactive case status editor persisted in `localStorage` |
| **Anomaly Lab** | Configurable **Z-score** and **IQR** sliders flagging statistical review candidates (explicitly separated from confirmed losses), outlier scatter plot |
| **Data Ingestion** | RFC-4180 CSV uploader + dirty sample loader, UTC timestamp & ISO 4217 currency validation, status normalization, duplicate source detection, downloadable quarantine CSV for rejected rows |
| **SQL Studio** | PostgreSQL `schema.sql` (13 tables), `indexes.sql` (12 indexes), and all **15 parameterized analytics queries** with copy, `.sql` download, `.zip` suite download, and live equivalent preview |
| **Power BI Spec** | Interactive Star-Schema SVG relationship map (7 fact + 5 dimension tables), complete Data Dictionary, **21 DAX measures** with filter-context notes, and 1-click **12-table CSV `.zip` export** |
| **Reports & Config** | Live **Daily, Weekly, and Monthly Executive PDF reports** (`jspdf` + `jspdf-autotable`), synthetic dataset controls (up to `20,000` transactions, clean vs. anomaly-injected, seed, anomaly rate, rounding rule, tolerances), pipeline execution log, and downloadable `config.yaml`, `docker-compose.yml`, and `requirements.txt` |

---

## Financial & Data Integrity Rules

1. **Exact decimal arithmetic** — all monetary calculations run in integer minor units (cents/paise) with `BigInt`-scaled percentage math (`src/engine/decimal.ts`), eliminating floating-point drift.
2. **Failed transactions excluded from revenue** — `FAILED` and `PENDING` orders are excluded from Gross Transaction Value.
3. **No amount-only matching** — fallback reconciliation requires currency, amount, reference token, and date tolerance window.
4. **Strict currency isolation** — USD, INR, and EUR cohorts are never summed together without an explicit conversion rate.
5. **Delivery vs. business processing** — duplicate webhook deliveries with the same idempotency key are assigned zero financial exposure; only distinct duplicate `payment.succeeded` executions count as exposure.
6. **Zero double-counting** — fee overcharges that overlap with a short settlement batch are linked via `related_finding_id` and marked `suppressed_duplicate: true`.
7. **Review candidates stay separate** — statistical anomalies (Z-score/IQR) and `OPEN`/`UNDER_INVESTIGATION` findings are never counted as confirmed losses.
8. **Effective-dated contracts** — fee and promotion calculations evaluate only the rule active on the transaction date.
9. **Quarantine, never drop** — CSV ingestion preserves invalid rows with explicit rejection reasons in a downloadable quarantine export.

---

## Project Structure

```text
revenueguard/
├── docs/
│   └── snapshots/                      # Generated vector SVG dashboard snapshots
│       ├── 01_executive_overview.svg
│       ├── 02_reconciliation.svg
│       ├── 03_fee_audit.svg
│       ├── 04_refund_webhook_discount.svg
│       └── 05_leakage_cases.svg
├── scripts/
│   └── generate_snapshots.ts           # Reproducible snapshot generator using live engine
├── src/
│   ├── components/
│   │   ├── AnomalyLabView.tsx          # Z-score & IQR statistical anomaly lab
│   │   ├── DataIngestionView.tsx       # CSV upload, validation & quarantine table
│   │   ├── FeeAuditView.tsx            # Effective-dated fee & rail audit view
│   │   ├── LeakageCasesView.tsx        # Canonical leakage & case status workflow
│   │   ├── OverviewView.tsx            # Executive financial audit overview
│   │   ├── PowerBiSpecView.tsx         # Star-schema diagram, dictionary & 21 DAX measures
│   │   ├── ReconciliationView.tsx      # Transaction & settlement reconciliation
│   │   ├── RefundWebhookDiscountView.tsx
│   │   ├── ReportsConfigView.tsx       # Live PDF reports, config & run logs
│   │   ├── SqlStudioView.tsx           # 13-table DDL, indexes & 15 SQL queries
│   │   └── ui.tsx                      # Shared flat institutional UI primitives
│   ├── engine/
│   │   ├── auditEngine.ts              # Modules 3–10 exact-decimal audit pipeline
│   │   ├── csvIngestion.ts             # Modules 1–2 RFC-4180 parser & cleaner
│   │   ├── decimal.ts                  # Minor-unit integer & BigInt percentage math
│   │   ├── exports.ts                  # CSV, Power BI 12-table ZIP & jsPDF reports
│   │   ├── powerBiSpecs.ts             # DAX measures, dictionary & YAML/Docker assets
│   │   ├── sqlLibrary.ts               # PostgreSQL DDL, indexes & 15 analytics queries
│   │   ├── syntheticGenerator.ts       # Seeded PRNG clean/anomaly-injected generator
│   │   └── types.ts                    # Domain & audit schema TypeScript interfaces
│   ├── App.tsx                         # Sidebar layout, currency isolation & routing
│   ├── index.css                       # Tailwind v4 tokens & institutional typography
│   └── main.tsx                        # React entry point
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## SQL Analytics Suite (15 Executable PostgreSQL Queries)

Available interactively in **SQL Studio** and downloadable as `revenueguard_sql_suite.zip`:

1. `01_transaction_reconciliation.sql` — Full outer ledger vs. gateway classification
2. `02_missing_gateway_transactions.sql` — Non-failed internal orders absent from gateway
3. `03_duplicate_transactions.sql` — Multiple gateway captures per transaction ID
4. `04_settlement_reconciliation.sql` — Net settlement formula vs. bank deposit
5. `05_fee_discrepancy_audit.sql` — Effective-dated fee agreement audit with caps & tax
6. `06_refund_reconciliation.sql` — Orphan, duplicate, excessive, and unreflected refunds
7. `07_duplicate_webhook_detection.sql` — Duplicate delivery vs. duplicate processing
8. `08_discount_stacking_audit.sql` — Non-combinable promotion stacking violations
9. `09_payment_status_mismatch.sql` — Internal vs. gateway status disagreements
10. `10_settlement_delay_analysis.sql` — Gateway SLA breach latency analysis
11. `11_revenue_leakage_summary.sql` — Canonical leakage roll-up (no double-counting)
12. `12_gateway_performance_analysis.sql` — Volume, success rate, and fee totals by gateway
13. `13_payment_rail_analysis.sql` — Ticket size, GTV, and failure rate by rail
14. `14_anomaly_severity_analysis.sql` — Active findings by severity band
15. `15_executive_financial_audit_summary.sql` — GTV, net leakage, leakage rate, recovery rate

---

## Getting Started

### Prerequisites
- **Node.js** 20+ (tested on v22.24.0)
- **npm** (or Bun)

### Run Locally
```bash
npm install
npm run dev
```
The app starts on port `3000`.

### Type-Check & Production Build
```bash
npm run lint
npm run build
```

### Regenerate Dashboard Snapshots in `docs/snapshots/`
```bash
npx tsx scripts/generate_snapshots.ts
```

### Exported Companion Files (PostgreSQL & Power BI)
Inside the running app:
- Open **SQL Studio** → **Download SQL Suite (.zip)** for `database/schema.sql`, `database/indexes.sql`, and all 15 `.sql` scripts.
- Open **Power BI Spec** → **Export 12 CSV Tables (.zip)** for the star-schema CSVs ready to import into Power BI Desktop.
- Open **Reports & Config** → download `config.yaml`, `docker-compose.yml`, `requirements.txt`, and live **Daily / Weekly / Monthly PDF** audit reports.

To initialize PostgreSQL locally after exporting the SQL suite:
```bash
docker compose up -d
psql -U revenueguard -d revenueguard_db -f database/schema.sql
psql -U revenueguard -d revenueguard_db -f database/indexes.sql
```

---

## Limitations & Scope Notes

- **Browser-side execution:** The live preview executes the full audit engine in TypeScript directly inside the browser so it works immediately with zero external setup. It does not require a running PostgreSQL server or Python backend to explore.
- **Power BI `.pbix` authoring:** Power BI Desktop is Windows-only and cannot be generated natively inside this environment. The platform delivers the 12 clean CSV exports, star-schema diagram, Data Dictionary, and 21 DAX measures for manual PBIX assembly.
- **Client-side persistence:** Finding status overrides are stored in browser `localStorage` per device. For multi-user audit teams, connect the exported PostgreSQL schema and role-based backend authentication.
- **FX conversion:** Multi-currency cohorts (USD, INR, EUR) are intentionally isolated to avoid unverified cross-currency aggregation; no live FX rate feed is connected.
- **Snapshots:** The SVG snapshots under `docs/snapshots/` are programmatically rendered from the real audit engine output (exact figures and chart geometry) because headless Chromium is not installed in the sandbox environment.

---

## Future Improvements
- Connect a live FastAPI/Express backend backed by PostgreSQL (`revenueguard_db`) with scheduled APScheduler/cron jobs and shared multi-user case locking.
- Add optional FX rate tables with effective dates for consolidated reporting currency views.
- Add Isolation Forest / multivariate ML anomaly scoring alongside Z-score and IQR rules.
- Support direct Excel (`.xlsx`) ingestion in addition to CSV upload.
