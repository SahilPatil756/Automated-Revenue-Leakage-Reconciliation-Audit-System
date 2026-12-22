import { applyPercentageMinor, type CurrencyCode } from './decimal';
import type {
  AppliedDiscount,
  AuditConfig,
  Customer,
  DatasetBundle,
  FeeConfiguration,
  GatewayName,
  GatewayTransaction,
  Merchant,
  PaymentRail,
  PaymentStatus,
  Promotion,
  RefundRecord,
  SettlementDetail,
  SettlementRecord,
  TransactionRecord,
  WebhookEvent,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MERCHANTS: Merchant[] = [
  { merchant_id: 'MRC-001', merchant_name: 'Northstar Commerce', industry: 'Retail' },
  { merchant_id: 'MRC-002', merchant_name: 'Meridian Cloud SaaS', industry: 'Software' },
  { merchant_id: 'MRC-003', merchant_name: 'Harbor Logistics', industry: 'Freight' },
  { merchant_id: 'MRC-004', merchant_name: 'Alder Health Systems', industry: 'Healthcare' },
  { merchant_id: 'MRC-005', merchant_name: 'Kestrel Travel Group', industry: 'Travel' },
  { merchant_id: 'MRC-006', merchant_name: 'Brampton Digital Media', industry: 'Subscriptions' },
  { merchant_id: 'MRC-007', merchant_name: 'Cedar & Co Apparel', industry: 'Apparel' },
  { merchant_id: 'MRC-008', merchant_name: 'Veridian Education', industry: 'EdTech' },
];

const FIRST_NAMES = [
  'Aarav', 'Maya', 'Liam', 'Sophia', 'Noah', 'Priya', 'Lucas', 'Elena',
  'Rohan', 'Hannah', 'Ethan', 'Ananya', 'Oliver', 'Claire', 'Kabir', 'Zoe',
  'Mateo', 'Nadia', 'Julian', 'Diya', 'Arthur', 'Sora', 'Daniel', 'Amira',
];
const LAST_NAMES = [
  'Patel', 'Bennett', 'Sharma', 'Morales', 'Kulkarni', 'Fischer', 'Nguyen',
  'Carter', 'Verma', 'Lindqvist', 'Hayes', 'Desai', 'Brooks', 'Tanaka', 'Reed',
];

const GATEWAYS: GatewayName[] = ['Stripe', 'Razorpay', 'Adyen', 'PayU'];
const RAILS: PaymentRail[] = ['Credit Card', 'Debit Card', 'UPI', 'Net Banking', 'Wallet'];
const CURRENCIES: CurrencyCode[] = ['USD', 'INR', 'EUR'];

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export const DEFAULT_AUDIT_CONFIG: AuditConfig = {
  defaultCurrency: 'USD',
  seed: 42,
  transactionCount: 3600,
  anomalyRatePercent: 6.5,
  isCleanMode: false,
  reconciliationDateToleranceDays: 2,
  settlementDelayThresholdDays: 3,
  feeDiscrepancyToleranceMinor: 2,
  zScoreThreshold: 2.8,
  iqrMultiplier: 1.5,
  roundingRule: 'HALF_UP',
  timezone: 'UTC',
  enabledAnomalies: {
    missingGateway: true,
    missingInternal: true,
    duplicates: true,
    feeOvercharge: true,
    settlementIssues: true,
    refundIssues: true,
    webhookIssues: true,
    discountStacking: true,
  },
};

export function buildFeeConfigurations(): FeeConfiguration[] {
  const rails: PaymentRail[] = ['Credit Card', 'Debit Card', 'UPI', 'Net Banking', 'Wallet'];
  const basePct: Record<PaymentRail, number> = {
    'Credit Card': 2.25,
    'Debit Card': 1.15,
    UPI: 0.35,
    'Net Banking': 1.45,
    Wallet: 1.75,
  };
  const gatewaySpread: Record<GatewayName, number> = {
    Stripe: 0.15,
    Razorpay: -0.05,
    Adyen: 0.05,
    PayU: 0.22,
  };
  const fixedBase: Record<CurrencyCode, number> = {
    USD: 30,
    INR: 200, // ₹2.00
    EUR: 25,
  };

  const configs: FeeConfiguration[] = [];
  let idx = 1;
  for (const gw of GATEWAYS) {
    for (const rail of rails) {
      for (const currency of CURRENCIES) {
        // Historical agreement (2025)
        configs.push({
          fee_id: `FEE-${String(idx++).padStart(3, '0')}`,
          gateway_name: gw,
          merchant_id: 'ALL',
          payment_rail: rail,
          fee_percentage: Number((basePct[rail] + gatewaySpread[gw] + 0.15).toFixed(2)),
          fixed_fee_minor: fixedBase[currency],
          minimum_fee_minor: currency === 'INR' ? 200 : 25,
          maximum_fee_minor: currency === 'INR' ? 250000 : 3500,
          tax_percentage: currency === 'INR' ? 18 : currency === 'EUR' ? 19 : 0,
          currency,
          effective_from: '2025-01-01',
          effective_to: '2026-06-30',
        });
        // Current effective-dated agreement (2026 H2)
        configs.push({
          fee_id: `FEE-${String(idx++).padStart(3, '0')}`,
          gateway_name: gw,
          merchant_id: 'ALL',
          payment_rail: rail,
          fee_percentage: Number((basePct[rail] + gatewaySpread[gw]).toFixed(2)),
          fixed_fee_minor: fixedBase[currency],
          minimum_fee_minor: currency === 'INR' ? 150 : 20,
          maximum_fee_minor: currency === 'INR' ? 200000 : 2800,
          tax_percentage: currency === 'INR' ? 18 : currency === 'EUR' ? 19 : 0,
          currency,
          effective_from: '2026-07-01',
          effective_to: '2027-12-31',
        });
      }
    }
  }
  return configs;
}

export function buildPromotions(): Promotion[] {
  const promos: Promotion[] = [];
  let idx = 1;
  const templates = [
    { code: 'WELCOME10', pct: 10, max: { USD: 5000, INR: 400000, EUR: 4500 }, min: { USD: 5000, INR: 300000, EUR: 4500 }, comb: false, tiers: ['NEW'] as const, start: '2026-01-01', end: '2026-12-31' },
    { code: 'VIP15', pct: 15, max: { USD: 12000, INR: 900000, EUR: 10000 }, min: { USD: 10000, INR: 700000, EUR: 9000 }, comb: false, tiers: ['VIP'] as const, start: '2026-01-01', end: '2026-12-31' },
    { code: 'LOYAL5', pct: 5, max: { USD: 3000, INR: 250000, EUR: 2500 }, min: { USD: 3000, INR: 200000, EUR: 2500 }, comb: true, tiers: ['STANDARD', 'VIP'] as const, start: '2026-01-01', end: '2026-12-31' },
    { code: 'FESTIVE20', pct: 20, max: { USD: 15000, INR: 1200000, EUR: 14000 }, min: { USD: 12000, INR: 1000000, EUR: 11000 }, comb: false, tiers: ['STANDARD', 'VIP', 'NEW'] as const, start: '2026-07-01', end: '2026-11-30' },
    { code: 'FLASH8', pct: 8, max: { USD: 4000, INR: 300000, EUR: 3500 }, min: { USD: 4000, INR: 250000, EUR: 3500 }, comb: true, tiers: ['STANDARD', 'VIP', 'NEW'] as const, start: '2026-05-01', end: '2026-12-31' },
    { code: 'SPRING12', pct: 12, max: { USD: 8000, INR: 600000, EUR: 7000 }, min: { USD: 7500, INR: 500000, EUR: 6500 }, comb: false, tiers: ['STANDARD', 'VIP', 'NEW'] as const, start: '2026-03-01', end: '2026-06-30' },
  ];

  for (const t of templates) {
    for (const currency of CURRENCIES) {
      promos.push({
        promotion_id: `PRM-${String(idx++).padStart(3, '0')}`,
        promotion_code: t.code,
        discount_percentage: t.pct,
        maximum_discount_minor: t.max[currency],
        minimum_order_value_minor: t.min[currency],
        combinable: t.comb,
        eligible_tiers: [...t.tiers],
        start_date: t.start,
        end_date: t.end,
        currency,
      });
    }
  }
  return promos;
}

export function findApplicableFeeConfig(
  configs: FeeConfiguration[],
  gateway: GatewayName,
  rail: PaymentRail,
  currency: CurrencyCode,
  txDateIso: string,
  merchantId?: string
): FeeConfiguration {
  const datePart = txDateIso.slice(0, 10);
  const exact = configs.find(
    (c) =>
      c.gateway_name === gateway &&
      c.payment_rail === rail &&
      c.currency === currency &&
      (c.merchant_id === merchantId || c.merchant_id === 'ALL') &&
      c.effective_from <= datePart &&
      datePart <= c.effective_to
  );
  if (exact) return exact;
  return (
    configs.find(
      (c) =>
        c.gateway_name === gateway &&
        c.payment_rail === rail &&
        c.currency === currency
    ) || configs[0]
  );
}

export function computeExpectedFeeMinor(
  amountMinor: number,
  config: FeeConfiguration,
  roundingRule: AuditConfig['roundingRule'] = 'HALF_UP'
): number {
  const pctFee = applyPercentageMinor(amountMinor, config.fee_percentage, roundingRule);
  let subtotal = pctFee + config.fixed_fee_minor;
  if (config.minimum_fee_minor > 0 && subtotal < config.minimum_fee_minor) {
    subtotal = config.minimum_fee_minor;
  }
  if (config.maximum_fee_minor > 0 && subtotal > config.maximum_fee_minor) {
    subtotal = config.maximum_fee_minor;
  }
  const tax = config.tax_percentage > 0
    ? applyPercentageMinor(subtotal, config.tax_percentage, roundingRule)
    : 0;
  return subtotal + tax;
}

export function generateSyntheticDataset(config: AuditConfig): DatasetBundle {
  const rand = mulberry32(config.seed);
  const clean = config.isCleanMode;
  const anomalyProb = clean ? 0 : Math.min(0.35, Math.max(0.005, config.anomalyRatePercent / 100));

  const customerCount = Math.max(250, Math.min(10000, Math.round(config.transactionCount * 0.45)));
  const customers: Customer[] = [];
  const startReg = new Date('2024-06-01T00:00:00Z');
  for (let i = 1; i <= customerCount; i += 1) {
    const r = rand();
    const tier: Customer['tier'] = r < 0.16 ? 'VIP' : r < 0.34 ? 'NEW' : 'STANDARD';
    customers.push({
      customer_id: `CUS-${String(i).padStart(5, '0')}`,
      customer_name: `${pick(FIRST_NAMES, rand)} ${pick(LAST_NAMES, rand)}`,
      registration_date: isoDate(addDays(startReg, Math.floor(rand() * 750))),
      tier,
    });
  }

  const feeConfigurations = buildFeeConfigurations();
  const promotions = buildPromotions();

  const transactions: TransactionRecord[] = [];
  const gatewayTransactions: GatewayTransaction[] = [];
  const refunds: RefundRecord[] = [];
  const webhookEvents: WebhookEvent[] = [];
  const appliedDiscounts: AppliedDiscount[] = [];

  const periodStart = new Date('2026-06-01T00:00:00Z');
  const periodDays = 180; // 6-month executive reporting window (Jun - Nov 2026)

  let gwSeq = 1;
  let refSeq = 1;
  let evtSeq = 1;
  let appSeq = 1;

  for (let i = 1; i <= config.transactionCount; i += 1) {
    const txId = `TXN-${String(i).padStart(6, '0')}`;
    const customer = pick(customers, rand);
    const merchant = pick(MERCHANTS, rand);

    // Weighted currency mix (55% USD, 30% INR, 15% EUR)
    const cr = rand();
    const currency: CurrencyCode = cr < 0.55 ? 'USD' : cr < 0.85 ? 'INR' : 'EUR';

    // Weighted gateway mix
    const gr = rand();
    const gateway: GatewayName =
      currency === 'INR'
        ? gr < 0.62 ? 'Razorpay' : gr < 0.88 ? 'PayU' : 'Stripe'
        : gr < 0.52 ? 'Stripe' : gr < 0.82 ? 'Adyen' : 'PayU';

    const rail: PaymentRail =
      currency === 'INR'
        ? pick(['UPI', 'UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet'], rand)
        : pick(['Credit Card', 'Credit Card', 'Debit Card', 'Wallet', 'Net Banking'], rand);

    const dayOffset = Math.floor(rand() * periodDays);
    const txDateObj = new Date(periodStart.getTime() + dayOffset * 86400_000 + Math.floor(rand() * 86000) * 1000);
    const txDate = txDateObj.toISOString();

    // Realistic order amounts in minor units
    const baseUsdCents = Math.round((45 + Math.pow(rand(), 1.9) * 1450) * 100);
    const amountMinor =
      currency === 'INR'
        ? Math.round(baseUsdCents * 0.82) * 100 // ₹369 – ₹122,000 realistic ticket range
        : currency === 'EUR'
        ? Math.round(baseUsdCents * 0.92)
        : baseUsdCents;

    const sr = rand();
    const status: PaymentStatus =
      sr < 0.78 ? 'SUCCESS' : sr < 0.87 ? 'FAILED' : sr < 0.90 ? 'PENDING' : sr < 0.96 ? 'PARTIALLY_REFUNDED' : 'REFUNDED';

    transactions.push({
      transaction_id: txId,
      customer_id: customer.customer_id,
      merchant_id: merchant.merchant_id,
      transaction_date: txDate,
      amount_minor: amountMinor,
      currency,
      payment_rail: rail,
      status,
      gateway_hint: gateway,
    });

    // Inject missing gateway record anomaly
    const isMissingGw =
      !clean &&
      config.enabledAnomalies.missingGateway &&
      status !== 'FAILED' &&
      rand() < anomalyProb * 0.16;

    const feeCfg = findApplicableFeeConfig(feeConfigurations, gateway, rail, currency, txDate, merchant.merchant_id);
    const expectedFee = computeExpectedFeeMinor(amountMinor, feeCfg, config.roundingRule);

    if (!isMissingGw) {
      let gwFee = expectedFee;
      let gwAmount = amountMinor;
      let gwStatus: PaymentStatus = status;

      // Fee overcharge / undercharge anomaly
      if (
        !clean &&
        config.enabledAnomalies.feeOvercharge &&
        (status === 'SUCCESS' || status === 'PARTIALLY_REFUNDED' || status === 'REFUNDED') &&
        rand() < anomalyProb * 0.42
      ) {
        const surchargePct = 0.35 + rand() * 1.45;
        gwFee = expectedFee + applyPercentageMinor(amountMinor, surchargePct, config.roundingRule);
      } else if (
        !clean &&
        config.enabledAnomalies.feeOvercharge &&
        status === 'SUCCESS' &&
        rand() < anomalyProb * 0.06
      ) {
        gwFee = Math.max(0, expectedFee - Math.round(amountMinor * 0.002));
      }

      // Amount mismatch anomaly
      if (!clean && config.enabledAnomalies.duplicates && status === 'SUCCESS' && rand() < anomalyProb * 0.07) {
        gwAmount = amountMinor + Math.round(amountMinor * (0.04 + rand() * 0.08));
      }

      // Status mismatch anomaly (internal PENDING/FAILED vs gateway SUCCESS)
      if (!clean && config.enabledAnomalies.missingInternal && status === 'PENDING' && rand() < anomalyProb * 0.55) {
        gwStatus = 'SUCCESS';
      }

      const gwRef = `${gateway.slice(0, 3).toUpperCase()}-${String(100000 + gwSeq)}`;
      gatewayTransactions.push({
        gateway_transaction_id: `GTW-${String(gwSeq++).padStart(6, '0')}`,
        transaction_id: txId,
        gateway_name: gateway,
        gateway_reference: gwRef,
        gateway_fee_minor: gwFee,
        amount_minor: gwAmount,
        currency,
        status: gwStatus,
        transaction_date: new Date(txDateObj.getTime() + Math.floor(rand() * 180) * 1000).toISOString(),
      });

      // Duplicate gateway transaction anomaly (potential double charge)
      if (
        !clean &&
        config.enabledAnomalies.duplicates &&
        status === 'SUCCESS' &&
        rand() < anomalyProb * 0.08
      ) {
        gatewayTransactions.push({
          gateway_transaction_id: `GTW-${String(gwSeq++).padStart(6, '0')}`,
          transaction_id: txId,
          gateway_name: gateway,
          gateway_reference: `${gwRef}-DUP`,
          gateway_fee_minor: expectedFee,
          amount_minor: amountMinor,
          currency,
          status: 'SUCCESS',
          transaction_date: new Date(txDateObj.getTime() + 45 * 1000).toISOString(),
        });
      }
    }

    // Refunds for REFUNDED / PARTIALLY_REFUNDED transactions
    if (status === 'REFUNDED' || status === 'PARTIALLY_REFUNDED') {
      const refAmount =
        status === 'REFUNDED' ? amountMinor : Math.round(amountMinor * (0.25 + rand() * 0.45));
      const refDateObj = new Date(txDateObj.getTime() + (1 + Math.floor(rand() * 8)) * 86400_000);
      const isExcessive =
        !clean && config.enabledAnomalies.refundIssues && rand() < anomalyProb * 0.45;
      const isMissingInSettlement =
        !clean && config.enabledAnomalies.refundIssues && rand() < anomalyProb * 0.35;
      const isDupRefund =
        !clean && config.enabledAnomalies.refundIssues && rand() < anomalyProb * 0.3;

      refunds.push({
        refund_id: `RFD-${String(refSeq++).padStart(5, '0')}`,
        transaction_id: txId,
        refund_amount_minor: isExcessive ? Math.round(amountMinor * 1.15) : refAmount,
        refund_status: 'PROCESSED',
        refund_date: refDateObj.toISOString(),
        gateway_refund_reference: `GRF-${String(refSeq).padStart(6, '0')}`,
        source: 'BOTH',
        reflected_in_settlement: !isMissingInSettlement,
      });

      if (isDupRefund) {
        refunds.push({
          refund_id: `RFD-${String(refSeq++).padStart(5, '0')}`,
          transaction_id: txId,
          refund_amount_minor: refAmount,
          refund_status: 'PROCESSED',
          refund_date: new Date(refDateObj.getTime() + 3600_000).toISOString(),
          gateway_refund_reference: `GRF-${String(refSeq).padStart(6, '0')}`,
          source: 'BOTH',
          reflected_in_settlement: false,
        });
      }
    }

    // Webhook events: payment.created + final event
    const createdKey = `idem_${txId}_created`;
    const finalType: WebhookEvent['event_type'] =
      status === 'FAILED' ? 'payment.failed' : 'payment.succeeded';
    const finalKey = `idem_${txId}_final`;

    webhookEvents.push({
      event_id: `EVT-${String(evtSeq++).padStart(6, '0')}`,
      transaction_id: txId,
      event_type: 'payment.created',
      idempotency_key: createdKey,
      received_at: txDate,
      processing_status: 'PROCESSED',
      processing_reference: `PROC-${txId}-1`,
    });

    webhookEvents.push({
      event_id: `EVT-${String(evtSeq++).padStart(6, '0')}`,
      transaction_id: txId,
      event_type: finalType,
      idempotency_key: finalKey,
      received_at: new Date(txDateObj.getTime() + 120_000).toISOString(),
      processing_status: 'PROCESSED',
      processing_reference: `PROC-${txId}-2`,
    });

    // Safe duplicate delivery (IGNORED_DUPLICATE — no financial loss!)
    if (!clean && config.enabledAnomalies.webhookIssues && rand() < anomalyProb * 0.65) {
      webhookEvents.push({
        event_id: `EVT-${String(evtSeq++).padStart(6, '0')}`,
        transaction_id: txId,
        event_type: finalType,
        idempotency_key: finalKey,
        received_at: new Date(txDateObj.getTime() + 260_000).toISOString(),
        processing_status: 'IGNORED_DUPLICATE',
        processing_reference: `PROC-${txId}-2`,
      });
    }

    // Duplicate business processing (PROCESSED twice with DIFFERENT processing reference!)
    if (
      !clean &&
      config.enabledAnomalies.webhookIssues &&
      status === 'SUCCESS' &&
      rand() < anomalyProb * 0.09
    ) {
      webhookEvents.push({
        event_id: `EVT-${String(evtSeq++).padStart(6, '0')}`,
        transaction_id: txId,
        event_type: 'payment.succeeded',
        idempotency_key: `${finalKey}_retry`,
        received_at: new Date(txDateObj.getTime() + 420_000).toISOString(),
        processing_status: 'PROCESSED',
        processing_reference: `PROC-${txId}-DUP`,
      });
    }

    // Applied promotional discounts (~22% of successful orders)
    if (status === 'SUCCESS' && rand() < 0.22) {
      const currencyPromos = promotions.filter((p) => p.currency === currency);
      const txDay = txDate.slice(0, 10);
      const validPromo = currencyPromos.find(
        (p) =>
          p.start_date <= txDay &&
          txDay <= p.end_date &&
          amountMinor >= p.minimum_order_value_minor &&
          p.eligible_tiers.includes(customer.tier)
      );

      if (validPromo) {
        const expectedDisc = Math.min(
          applyPercentageMinor(amountMinor, validPromo.discount_percentage, config.roundingRule),
          validPromo.maximum_discount_minor
        );
        appliedDiscounts.push({
          application_id: `DSC-${String(appSeq++).padStart(5, '0')}`,
          transaction_id: txId,
          promotion_id: validPromo.promotion_id,
          discount_amount_minor: expectedDisc,
        });

        // Occasionally stack another promo
        if (!clean && config.enabledAnomalies.discountStacking && rand() < anomalyProb * 0.72) {
          const second = currencyPromos.find((p) => p.promotion_id !== validPromo.promotion_id && p.promotion_code !== 'SPRING12');
          if (second) {
            const extraDisc = Math.min(
              applyPercentageMinor(amountMinor, second.discount_percentage, config.roundingRule),
              second.maximum_discount_minor
            );
            appliedDiscounts.push({
              application_id: `DSC-${String(appSeq++).padStart(5, '0')}`,
              transaction_id: txId,
              promotion_id: second.promotion_id,
              discount_amount_minor: extraDisc,
            });
          }
        }
      } else if (!clean && config.enabledAnomalies.discountStacking && rand() < anomalyProb * 0.25) {
        // Expired SPRING12 promo applied after June 30
        const expired = currencyPromos.find((p) => p.promotion_code === 'SPRING12');
        if (expired && txDay > expired.end_date) {
          const disc = Math.min(
            applyPercentageMinor(amountMinor, expired.discount_percentage, config.roundingRule),
            expired.maximum_discount_minor
          );
          appliedDiscounts.push({
            application_id: `DSC-${String(appSeq++).padStart(5, '0')}`,
            transaction_id: txId,
            promotion_id: expired.promotion_id,
            discount_amount_minor: disc,
          });
        }
      }
    }
  }

  // Inject orphan gateway transactions (missing internal record)
  if (!clean && config.enabledAnomalies.missingInternal) {
    const orphanCount = Math.max(4, Math.round(config.transactionCount * anomalyProb * 0.08));
    for (let k = 1; k <= orphanCount; k += 1) {
      const currency = pick(CURRENCIES, rand);
      const gw = pick(GATEWAYS, rand);
      const amt = currency === 'INR' ? Math.round((800 + rand() * 9000) * 100) : Math.round((40 + rand() * 550) * 100);
      const dt = addDays(periodStart, Math.floor(rand() * periodDays)).toISOString();
      gatewayTransactions.push({
        gateway_transaction_id: `GTW-${String(gwSeq++).padStart(6, '0')}`,
        transaction_id: `TXN-EXT-${String(k).padStart(4, '0')}`,
        gateway_name: gw,
        gateway_reference: `${gw.slice(0, 3).toUpperCase()}-ORPH-${k}`,
        gateway_fee_minor: Math.round(amt * 0.021),
        amount_minor: amt,
        currency,
        status: 'SUCCESS',
        transaction_date: dt,
      });
    }
  }

  // Build daily settlement batches per gateway + currency
  const gwByTx = new Map<string, GatewayTransaction>();
  for (const gt of gatewayTransactions) {
    if (!gwByTx.has(gt.transaction_id)) gwByTx.set(gt.transaction_id, gt);
  }
  const refByTx = new Map<string, number>();
  for (const rf of refunds) {
    if (rf.reflected_in_settlement && rf.refund_status === 'PROCESSED') {
      refByTx.set(rf.transaction_id, (refByTx.get(rf.transaction_id) || 0) + rf.refund_amount_minor);
    }
  }

  const batchMap = new Map<string, { gw: GatewayName; currency: CurrencyCode; date: string; txs: TransactionRecord[] }>();
  for (const tx of transactions) {
    if (tx.status === 'FAILED' || tx.status === 'PENDING') continue;
    const gt = gwByTx.get(tx.transaction_id);
    if (!gt) continue;
    const dateKey = tx.transaction_date.slice(0, 10);
    // Bucket into 3-day rolling settlement cohorts for crisp settlement batches
    const dObj = new Date(`${dateKey}T00:00:00Z`);
    const dayIdx = Math.floor((dObj.getTime() - periodStart.getTime()) / 86400_000);
    const bucketDay = Math.floor(dayIdx / 3) * 3;
    const bucketDate = isoDate(addDays(periodStart, bucketDay));
    const key = `${gt.gateway_name}|${tx.currency}|${bucketDate}`;
    const existing = batchMap.get(key) || { gw: gt.gateway_name, currency: tx.currency, date: bucketDate, txs: [] };
    existing.txs.push(tx);
    batchMap.set(key, existing);
  }

  const settlements: SettlementRecord[] = [];
  const settlementDetails: SettlementDetail[] = [];
  let stSeq = 1;
  let stdSeq = 1;

  for (const batch of batchMap.values()) {
    const gross = batch.txs.reduce((acc, t) => acc + t.amount_minor, 0);
    const fees = batch.txs.reduce((acc, t) => acc + (gwByTx.get(t.transaction_id)?.gateway_fee_minor || 0), 0);
    const refundTotal = batch.txs.reduce((acc, t) => acc + (refByTx.get(t.transaction_id) || 0), 0);
    const otherAdj = 0;
    const netExpected = gross - fees - refundTotal - otherAdj;

    const expDate = addDays(new Date(`${batch.date}T00:00:00Z`), 2);
    let actDate = expDate;
    let actualBank = netExpected;
    let stStatus: SettlementRecord['status'] = 'SETTLED';

    const roll = rand();
    if (!clean && config.enabledAnomalies.settlementIssues) {
      if (roll < anomalyProb * 0.25) {
        actualBank = 0;
        stStatus = 'MISSING';
      } else if (roll < anomalyProb * 0.72) {
        const shortfall = Math.round(gross * (0.015 + rand() * 0.055));
        actualBank = Math.max(0, netExpected - shortfall);
        stStatus = 'PARTIAL';
      } else if (roll < anomalyProb * 1.15) {
        actDate = addDays(expDate, 4 + Math.floor(rand() * 6));
        stStatus = 'DELAYED';
      } else if (roll < anomalyProb * 1.25) {
        actualBank = netExpected + Math.round(gross * 0.012);
        stStatus = 'EXCESS';
      }
    }

    const stId = `STL-${String(stSeq++).padStart(5, '0')}`;
    settlements.push({
      settlement_id: stId,
      gateway_name: batch.gw,
      settlement_date: isoDate(actDate),
      expected_settlement_date: isoDate(expDate),
      currency: batch.currency,
      gross_amount_minor: gross,
      fees_minor: fees,
      refunds_minor: refundTotal,
      other_adjustments_minor: otherAdj,
      net_amount_minor: netExpected,
      actual_bank_amount_minor: actualBank,
      status: stStatus,
    });

    for (const tx of batch.txs) {
      const fee = gwByTx.get(tx.transaction_id)?.gateway_fee_minor || 0;
      const rf = refByTx.get(tx.transaction_id) || 0;
      settlementDetails.push({
        settlement_detail_id: `STD-${String(stdSeq++).padStart(6, '0')}`,
        settlement_id: stId,
        transaction_id: tx.transaction_id,
        settled_amount_minor: tx.amount_minor - fee - rf,
      });
    }
  }

  return {
    customers,
    merchants: MERCHANTS,
    transactions,
    gatewayTransactions,
    settlements,
    settlementDetails,
    refunds,
    webhookEvents,
    feeConfigurations,
    promotions,
    appliedDiscounts,
    seed: config.seed,
    generatedAt: new Date().toISOString(),
    isCleanMode: clean,
  };
}
