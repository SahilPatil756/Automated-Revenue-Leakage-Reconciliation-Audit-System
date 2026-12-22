/**
 * Exact monetary arithmetic using minor units (integer cents / paise).
 * Eliminates floating-point drift across fee, settlement, refund, and leakage calculations.
 */

export type RoundingRule = 'HALF_UP' | 'HALF_EVEN' | 'DOWN';

export type CurrencyCode = 'USD' | 'INR' | 'EUR';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; locale: string; label: string }
> = {
  USD: { symbol: '$', locale: 'en-US', label: 'US Dollar' },
  INR: { symbol: '₹', locale: 'en-IN', label: 'Indian Rupee' },
  EUR: { symbol: '€', locale: 'de-DE', label: 'Euro' },
};

/** Parse decimal string or number into exact integer minor units (e.g. 12.34 -> 1234). */
export function toMinorUnits(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round(value * 100);
  }
  const cleaned = value.trim().replace(/,/g, '');
  if (!/^[-+]?\d+(\.\d+)?$/.test(cleaned)) return NaN;
  const neg = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[-+]/, '');
  const [intPart, fracPart = ''] = unsigned.split('.');
  const fracPadded = (fracPart + '000').slice(0, 3);
  let cents = parseInt(intPart, 10) * 100 + parseInt(fracPadded.slice(0, 2), 10);
  if (parseInt(fracPadded[2], 10) >= 5) cents += 1;
  return neg ? -cents : cents;
}

export function fromMinorUnits(minor: number): number {
  return minor / 100;
}

export function toDecimalString(minor: number): string {
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

/** Multiply minor units by a percentage (e.g. 2.15%) using BigInt exact scaling. */
export function applyPercentageMinor(
  amountMinor: number,
  percentBasis: number, // e.g., 2.15 means 2.15%
  rule: RoundingRule = 'HALF_UP'
): number {
  // Scale percentage to integer basis points * 100 (1e-4 precision)
  const pctScaled = BigInt(Math.round(percentBasis * 10000));
  const amtBig = BigInt(Math.round(amountMinor));
  const denom = BigInt(100 * 10000); // 100% * 10000
  const numer = amtBig * pctScaled;
  return divideWithRounding(numer, denom, rule);
}

function divideWithRounding(numer: bigint, denom: bigint, rule: RoundingRule): number {
  const neg = (numer < 0n) !== (denom < 0n);
  const n = numer < 0n ? -numer : numer;
  const d = denom < 0n ? -denom : denom;
  const q = n / d;
  const r = n % d;
  const twiceR = r * 2n;

  let rounded = q;
  if (rule === 'HALF_UP') {
    if (twiceR >= d) rounded += 1n;
  } else if (rule === 'HALF_EVEN') {
    if (twiceR > d || (twiceR === d && q % 2n === 1n)) rounded += 1n;
  }
  const result = neg ? -rounded : rounded;
  return Number(result);
}

export function sumMinor(values: number[]): number {
  let acc = 0;
  for (let i = 0; i < values.length; i += 1) acc += values[i];
  return acc;
}

export function calcRatePercent(numeratorMinor: number, denominatorMinor: number): number {
  if (denominatorMinor <= 0) return 0;
  return Math.round((numeratorMinor / denominatorMinor) * 10000) / 100;
}

export function formatMoney(
  minorUnits: number,
  currency: CurrencyCode,
  compact = false
): string {
  const meta = CURRENCY_META[currency];
  const val = fromMinorUnits(minorUnits);
  if (compact) {
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1_000_000) {
      return `${sign}${meta.symbol}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 10_000) {
      return `${sign}${meta.symbol}${(abs / 1_000).toFixed(1)}K`;
    }
  }
  return new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatInt(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}
