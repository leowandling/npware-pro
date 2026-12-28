import { daysUntilContractExpiry } from '@/lib/masterContracts'

/** Reads the Master CBA alert window from Admin settings (falls back to 365 days). */
export function resolveCbaAlertDays(org: unknown): number {
  const raw = (org as { cba_expiry_alert_days?: number | string | null } | null | undefined)?.cba_expiry_alert_days
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 365
}

/** Plain-text countdown for <option> labels. */
export function cbaCountdownText(endDate: string | null | undefined, alertDays = 365): string {
  const days = daysUntilContractExpiry(endDate)
  if (days === null) return ''
  if (days < 0) return `EXPIRED ${Math.abs(days)}d ago`
  return days <= alertDays ? `Expires in ${days}d` : `${days}d left`
}

export function CbaExpiryBadge({
  endDate,
  alertDays = 365,
  label = '',
}: {
  endDate: string | null | undefined
  alertDays?: number
  label?: string
}) {
  const days = daysUntilContractExpiry(endDate)
  if (days === null) return null
  const tone =
    days < 0
      ? 'border-rose-400 bg-rose-950 text-rose-200'
      : days <= alertDays
        ? 'border-amber-400 bg-amber-950 text-amber-200'
        : 'border-emerald-500/60 bg-emerald-950 text-emerald-200'
  return (
    <span
      title={`Master CBA ends ${String(endDate).slice(0, 10)}`}
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${tone}`}
    >
      {label}
      {cbaCountdownText(endDate, alertDays)}
    </span>
  )
}
