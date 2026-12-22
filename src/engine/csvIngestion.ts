import { toMinorUnits, type CurrencyCode } from './decimal';

export interface RejectedRow {
  rowNumber: number;
  rawLine: string;
  reasons: string[];
}

export interface CleaningReport {
  fileName: string;
  totalRows: number;
  validCount: number;
  warningCount: number;
  rejectedCount: number;
  duplicateCount: number;
  normalizedHeaders: string[];
  missingColumns: string[];
  validSample: Array<Record<string, string>>;
  warnings: Array<{ rowNumber: number; transaction_id: string; note: string }>;
  rejected: RejectedRow[];
  processedAt: string;
}

const VALID_CURRENCIES = new Set<CurrencyCode>(['USD', 'INR', 'EUR']);
const VALID_STATUSES = new Set(['SUCCESS', 'FAILED', 'PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED']);

const REQUIRED_TRANSACTION_COLS = [
  'transaction_id',
  'customer_id',
  'merchant_id',
  'transaction_date',
  'amount',
  'currency',
  'payment_rail',
  'status',
];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function normalizeStatus(raw: string): string {
  const up = raw.trim().toUpperCase().replace(/\s+/g, '_');
  if (up === 'PAID' || up === 'CAPTURED' || up === 'SUCCEEDED') return 'SUCCESS';
  if (up === 'DECLINED' || up === 'ERROR') return 'FAILED';
  if (up === 'PARTIAL_REFUND') return 'PARTIALLY_REFUNDED';
  return up;
}

export function ingestAndValidateTransactionsCsv(fileName: string, csvText: string): CleaningReport {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return {
      fileName,
      totalRows: 0,
      validCount: 0,
      warningCount: 0,
      rejectedCount: 0,
      duplicateCount: 0,
      normalizedHeaders: [],
      missingColumns: REQUIRED_TRANSACTION_COLS,
      validSample: [],
      warnings: [],
      rejected: [{ rowNumber: 1, rawLine: '(empty file)', reasons: ['CSV contains no header or data rows'] }],
      processedAt: new Date().toISOString(),
    };
  }

  const rawHeaders = parseCsvLine(lines[0]);
  const normalizedHeaders = rawHeaders.map(normalizeHeader);
  const missingColumns = REQUIRED_TRANSACTION_COLS.filter((c) => !normalizedHeaders.includes(c));

  if (missingColumns.length > 0) {
    return {
      fileName,
      totalRows: Math.max(0, lines.length - 1),
      validCount: 0,
      warningCount: 0,
      rejectedCount: Math.max(0, lines.length - 1),
      duplicateCount: 0,
      normalizedHeaders,
      missingColumns,
      validSample: [],
      warnings: [],
      rejected: [
        {
          rowNumber: 1,
          rawLine: lines[0],
          reasons: [`Missing required columns: ${missingColumns.join(', ')}`],
        },
      ],
      processedAt: new Date().toISOString(),
    };
  }

  const seenIds = new Set<string>();
  let validCount = 0;
  let duplicateCount = 0;
  const warnings: CleaningReport['warnings'] = [];
  const rejected: RejectedRow[] = [];
  const validSample: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const record: Record<string, string> = {};
    normalizedHeaders.forEach((h, idx) => {
      record[h] = cols[idx] ?? '';
    });

    const reasons: string[] = [];
    const txId = record.transaction_id;
    if (!txId) reasons.push('Missing transaction_id');
    if (txId && seenIds.has(txId)) {
      duplicateCount += 1;
      reasons.push(`Duplicate source transaction_id (${txId})`);
    }

    const parsedDate = new Date(record.transaction_date);
    if (!record.transaction_date || Number.isNaN(parsedDate.getTime())) {
      reasons.push(`Invalid UTC timestamp "${record.transaction_date}"`);
    } else {
      if (!record.transaction_date.endsWith('Z') && !record.transaction_date.includes('+')) {
        warnings.push({
          rowNumber: i + 1,
          transaction_id: txId || 'N/A',
          note: 'Timestamp had no timezone offset; standardized to UTC.',
        });
      }
      record.transaction_date = parsedDate.toISOString();
    }

    const cur = record.currency.toUpperCase() as CurrencyCode;
    if (!VALID_CURRENCIES.has(cur)) {
      reasons.push(`Unsupported ISO 4217 currency "${record.currency}" (allowed: USD, INR, EUR)`);
    } else {
      record.currency = cur;
    }

    const minor = toMinorUnits(record.amount);
    if (Number.isNaN(minor) || minor <= 0) {
      reasons.push(`Invalid monetary amount "${record.amount}"`);
    }

    const origStatus = record.status;
    const normStatus = normalizeStatus(origStatus);
    if (!VALID_STATUSES.has(normStatus)) {
      reasons.push(`Invalid status "${origStatus}"`);
    } else if (normStatus !== origStatus.toUpperCase()) {
      warnings.push({
        rowNumber: i + 1,
        transaction_id: txId || 'N/A',
        note: `Normalized status "${origStatus}" to "${normStatus}".`,
      });
      record.status = normStatus;
    }

    if (reasons.length > 0) {
      rejected.push({ rowNumber: i + 1, rawLine: lines[i], reasons });
    } else {
      seenIds.add(txId);
      validCount += 1;
      if (validSample.length < 15) validSample.push(record);
    }
  }

  return {
    fileName,
    totalRows: lines.length - 1,
    validCount,
    warningCount: warnings.length,
    rejectedCount: rejected.length,
    duplicateCount,
    normalizedHeaders,
    missingColumns: [],
    validSample,
    warnings,
    rejected,
    processedAt: new Date().toISOString(),
  };
}

export const SAMPLE_DIRTY_CSV = `transaction_id,customer_id,merchant_id,transaction_date,amount,currency,payment_rail,status
TXN-900001,CUS-00101,MRC-001,2026-11-02T10:15:00Z,249.50,USD,Credit Card,paid
TXN-900002,CUS-00102,MRC-002,2026-11-02 11:20:00,1450.00,INR,UPI,SUCCESS
TXN-900003,CUS-00103,MRC-003,not-a-timestamp,89.00,USD,Debit Card,SUCCESS
TXN-900004,CUS-00104,MRC-001,2026-11-03T08:00:00Z,-45.00,USD,Wallet,SUCCESS
TXN-900005,CUS-00105,MRC-004,2026-11-03T09:30:00Z,320.00,XYZ,Credit Card,SUCCESS
TXN-900001,CUS-00101,MRC-001,2026-11-02T10:15:00Z,249.50,USD,Credit Card,SUCCESS
TXN-900006,CUS-00106,MRC-005,2026-11-04T14:45:00Z,510.25,EUR,Net Banking,captured
TXN-900007,CUS-00107,MRC-006,2026-11-05T16:10:00Z,74.99,USD,Credit Card,UNKNOWN_STATUS
TXN-900008,CUS-00108,MRC-002,2026-11-05T17:20:00Z,980.00,USD,Credit Card,PARTIAL_REFUND`;
