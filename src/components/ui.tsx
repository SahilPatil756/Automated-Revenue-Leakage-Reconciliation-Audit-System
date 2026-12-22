import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Info, ShieldAlert } from 'lucide-react';

export function Panel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-white border border-slate-200 rounded-lg ${className}`}>
      {children}
    </div>
  );
}

export function PanelHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-4 border-b border-slate-100">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-slate-900 leading-snug">{title}</h3>
        {subtitle && (
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function KpiCell({
  label,
  value,
  note,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  note?: string;
  tone?: 'neutral' | 'blue' | 'teal' | 'red' | 'amber' | 'green';
}) {
  const valueColor =
    tone === 'red'
      ? 'text-[#B91C1C]'
      : tone === 'amber'
      ? 'text-[#B45309]'
      : tone === 'green'
      ? 'text-[#15803D]'
      : tone === 'blue'
      ? 'text-[#1D4ED8]'
      : tone === 'teal'
      ? 'text-[#0F766E]'
      : 'text-slate-900';

  return (
    <div className="p-4 sm:p-5 bg-white flex flex-col justify-between gap-2 min-w-0">
      <div className="text-xs font-medium text-slate-500 truncate">{label}</div>
      <div className={`text-xl lg:text-[22px] font-semibold font-mono tabular-nums tracking-tight truncate ${valueColor}`}>
        {value}
      </div>
      {note && <div className="text-[11px] text-slate-500 leading-snug truncate">{note}</div>}
    </div>
  );
}

/**
 * Unboxed typographic status label (zero pill enclosures!) with icon pairing
 * so semantic state is never conveyed by color alone.
 */
export function StatusText({
  value,
}: {
  value: string;
}) {
  const label = value.replace(/_/g, ' ');
  const upper = value.toUpperCase();

  let color = 'text-slate-700';
  let Icon = Info;

  if (
    upper === 'MATCHED' ||
    upper === 'NOMINAL' ||
    upper === 'VALID' ||
    upper === 'VALID_COMBINABLE' ||
    upper === 'RECOVERED' ||
    upper === 'COMPLETED' ||
    upper === 'LEGITIMATE_UPDATE' ||
    upper === 'SETTLED' ||
    upper === 'LOW'
  ) {
    color = 'text-[#15803D]';
    Icon = CheckCircle2;
  } else if (
    upper === 'CRITICAL' ||
    upper === 'MISSING' ||
    upper === 'MISSING_SETTLEMENT' ||
    upper === 'MISSING_GATEWAY_RECORD' ||
    upper === 'MISSING_INTERNAL_RECORD' ||
    upper === 'DUPLICATE_BUSINESS_PROCESSING' ||
    upper === 'DUPLICATE_PROCESSING' ||
    upper === 'POTENTIAL_DUPLICATE' ||
    upper === 'DUPLICATE_REFUND' ||
    upper === 'EXCESSIVE_REFUND' ||
    upper === 'CONFIRMED' ||
    upper === 'FAILED'
  ) {
    color = 'text-[#B91C1C]';
    Icon = ShieldAlert;
  } else if (
    upper === 'HIGH' ||
    upper === 'AMOUNT_MISMATCH' ||
    upper === 'STATUS_MISMATCH' ||
    upper === 'PARTIAL' ||
    upper === 'UNEXPLAINED_DEDUCTION' ||
    upper === 'UNAUTHORIZED_STACKING' ||
    upper === 'EXPIRED_PROMO' ||
    upper === 'FEE_OVERCHARGE' ||
    upper === 'OPEN'
  ) {
    color = 'text-[#B45309]';
    Icon = AlertTriangle;
  } else if (
    upper === 'MEDIUM' ||
    upper === 'DELAYED' ||
    upper === 'UNDER_INVESTIGATION' ||
    upper === 'RECOVERY_INITIATED' ||
    upper === 'NOT_REFLECTED_IN_SETTLEMENT' ||
    upper === 'DUPLICATE_DELIVERY'
  ) {
    color = 'text-[#1D4ED8]';
    Icon = Clock;
  } else if (upper === 'CLOSED' || upper === 'FALSE_POSITIVE') {
    color = 'text-slate-500';
    Icon = AlertCircle;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              active
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {opt.label}
            {typeof opt.count === 'number' && (
              <span className="ml-1.5 font-mono tabular-nums text-[11px] text-slate-400">
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center">
      <p className="text-sm font-medium text-slate-800">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
