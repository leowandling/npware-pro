'use client'

import { resolveContractRules, type CustomBenefitDefinition } from '@/lib/payrollMath'
import {
  buildDepartmentPerformanceColumns,
  normalizePrintTemplateStyle,
  resolveEtcpHeadRiggerRate,
  resolveLocalHolidays,
  resolvePrintableAssignedSkills,
  type OrgReportTemplateSource,
  type PrintableLevelRateRef,
  type PrintableOverrideRef,
  type PrintablePositionRef,
  type PrintTemplateStyle,
  type RateSheetReportTemplateSource,
} from '@/lib/reportTemplates'
import { formatConsecutiveDayScopeLabel } from '@/lib/rateSheetRules'

export interface PrintableRateSheetProps {
  org?: OrgReportTemplateSource | null
  sheet: RateSheetReportTemplateSource
  employerName?: string | null
  venueSubtitle?: string | null
  parentCbaTitle?: string | null
  levels: readonly PrintableLevelRateRef[]
  positions: readonly PrintablePositionRef[]
  overrides: readonly PrintableOverrideRef[]
  templateStyleOverride?: PrintTemplateStyle
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function formatIsoDateLong(raw?: string | null): string {
  const s = String(raw || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || ''
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatMoney(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—'
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function formatBenefitPct(raw: unknown, exempt: boolean): string {
  if (exempt) return 'Exempt (0%)'
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return '—'
  const pct = n <= 1 ? n * 100 : n
  return `${Number(pct.toFixed(2))}%`
}

export function PrintableRateSheet({
  org,
  sheet,
  employerName,
  venueSubtitle,
  parentCbaTitle,
  levels,
  positions,
  overrides,
  templateStyleOverride,
}: PrintableRateSheetProps) {
  const sheetRules = asRecord(sheet.rules_json)
  const legacyRules = asRecord(sheet.parsing_rules)
  const orgRules = asRecord(org?.default_rules_json)
  const rules = resolveContractRules<Record<string, unknown>>(
    sheetRules,
    legacyRules,
    orgRules
  )

  const style: PrintTemplateStyle = normalizePrintTemplateStyle(
    templateStyleOverride ??
      sheet.print_template_style ??
      sheetRules.print_template_style
  )

  const otMult = Number(rules.ot_multiplier || 1.5)
  const dtMult = Number(rules.dt_multiplier || 2)
  const hdtMult = Number(rules.hdt_multiplier || 2.5)
  const minCall = Number(sheet.min_call_hours ?? rules.min_call_hours ?? 4)
  const showCallHrs =
    rules.show_call_hours != null && Number(rules.show_call_hours) > 0
      ? Number(rules.show_call_hours)
      : null
  const dailyOt = Number(rules.daily_ot_after_hours ?? 8)
  const weeklyOt =
    rules.weekly_ot_after_hours != null && Number(rules.weekly_ot_after_hours) > 0
      ? Number(rules.weekly_ot_after_hours)
      : 40
  const dailyDt = Number(rules.daily_dt_after_hours ?? 12)
  const mealHrs = Number(
    rules.meal_penalty_after_hours ?? sheet.meal_penalty_trigger_hours ?? 5
  )
  const turnaroundHrs = Number(
    rules.turnaround_hours ?? sheet.turnaround_window_hours ?? 8
  )
  const overnightStart = String(rules.overnight_dt_start || '00:00')
  const overnightEnd = String(rules.overnight_dt_end || '07:00')
  const consecutiveLabel = formatConsecutiveDayScopeLabel(
    rules.consecutive_day_scope,
    'BOTH',
    typeof rules.alert_6th_day === 'boolean' ? rules.alert_6th_day : undefined,
    typeof rules.alert_7th_day === 'boolean' ? rules.alert_7th_day : undefined
  )

  const assignedSkills = resolvePrintableAssignedSkills({
    positions,
    overrides,
    levels,
    sheetId: sheet.id,
  })

  const levelByNum = new Map<number, PrintableLevelRateRef>()
  for (const lr of levels) {
    const n = Number(lr.level_number)
    if (Number.isFinite(n) && n >= 1 && n <= 30) levelByNum.set(n, lr)
  }

  const coreLevelRows = [1, 2, 3].map((lvlNum) => {
    const lr = levelByNum.get(lvlNum)
    return {
      key: `L${lvlNum}`,
      label: String(lr?.label || lr?.level_name || `Level ${lvlNum}`).trim(),
      base: Number(lr?.base_pay_rate || 0),
      show: Number(lr?.show_call_rate || 0),
    }
  })

  const etcpHeadRigger = resolveEtcpHeadRiggerRate({ assignedSkills, levels })

  const levelScheduleRows = [
    ...coreLevelRows,
    ...(etcpHeadRigger
      ? [
          {
            key: 'ETCP_HR',
            label: etcpHeadRigger.label,
            base: etcpHeadRigger.hourlyRate,
            show: etcpHeadRigger.showCallRate,
          },
        ]
      : []),
  ]

  const hasAnyShowCallRate = levelScheduleRows.some((r) => r.show > 0)

  const deptColumns = buildDepartmentPerformanceColumns({
    assignedSkills,
    levels,
  })

  const skillsByLevel: Record<1 | 2 | 3, string[]> = {
    1: assignedSkills.filter((s) => s.levelNumber === 1).map((s) => s.title),
    2: assignedSkills.filter((s) => s.levelNumber === 2).map((s) => s.title),
    3: assignedSkills.filter((s) => s.levelNumber >= 3).map((s) => s.title),
  }

  const holidays = resolveLocalHolidays({ org, rateSheet: sheet })

  const startFmt = formatIsoDateLong(sheet.contract_start_date)
  const endFmt = formatIsoDateLong(sheet.contract_end_date)
  const effectiveBanner =
    startFmt && endFmt
      ? `Effective ${startFmt} – ${endFmt}`
      : startFmt
        ? `Effective ${startFmt}`
        : endFmt
          ? `Effective Through ${endFmt}`
          : 'Effective Schedule'

  const subtitleParts = [
    String(employerName || '').trim(),
    String(venueSubtitle || '').trim(),
    parentCbaTitle ? `Under ${parentCbaTitle}` : '',
  ].filter(Boolean)

  const activeCustomBenefits: CustomBenefitDefinition[] = Array.isArray(sheet.custom_benefits)
    ? (sheet.custom_benefits as CustomBenefitDefinition[]).filter(
        (b) => b && b.active !== false && Number(b.rate || 0) > 0
      )
    : []

  const benefitCells = [
    {
      label: 'Vacation / PTO',
      value: formatBenefitPct(sheet.vac_plan_rate, Boolean(rules.exempt_vac_plan_rate)),
    },
    {
      label: 'Health / Flex Plan',
      value: formatBenefitPct(sheet.flex_plan_rate, Boolean(rules.exempt_flex_plan_rate)),
    },
    {
      label: '401(k) / Retirement',
      value: formatBenefitPct(sheet.ret_plan_rate, Boolean(rules.exempt_ret_plan_rate)),
    },
    {
      label: 'Training Fund',
      value: formatBenefitPct(
        sheet.training_fund_rate,
        Boolean(rules.exempt_training_fund_rate)
      ),
    },
    {
      label: 'Working Dues',
      value: formatBenefitPct(sheet.dues_rate, Boolean(rules.exempt_dues_rate)),
    },
  ]

  return (
    <div className="bg-white text-black px-6 py-5 font-serif text-[11px] leading-snug max-w-[8.5in] mx-auto">
      {/* Dynamic Local Header */}
      <div className="flex items-center justify-between border-b-2 border-black pb-2 mb-2.5">
        <div className="w-14 h-14 flex items-center justify-center shrink-0">
          {org?.logo_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={org.logo_url}
              alt="Local Logo"
              className="max-h-14 max-w-14 object-contain"
            />
          ) : (
            <div className="h-12 w-12 rounded-full border-2 border-black flex items-center justify-center font-sans font-black text-xs">
              {org?.badge_monogram || org?.local_code || 'LOCAL'}
            </div>
          )}
        </div>
        <div className="text-center flex-1 px-2">
          <div className="text-xl font-bold tracking-wide uppercase">
            {org?.org_name || 'UNION LOCAL'}
          </div>
          {org?.office_address && (
            <div className="text-[10.5px]">{org.office_address}</div>
          )}
          {(org?.officer_name || org?.office_phone) && (
            <div className="text-[10px] font-bold mt-0.5">
              {org?.officer_name
                ? `${org?.officer_title || 'Business Agent'}: ${org.officer_name}`
                : ''}
              {org?.officer_name && org?.office_phone ? '  •  ' : ''}
              {org?.office_phone ? `Office: ${org.office_phone}` : ''}
            </div>
          )}
        </div>
        <div className="w-14 h-14 flex items-center justify-center shrink-0">
          {org?.logo_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={org.logo_url}
              alt="Local Logo"
              className="max-h-14 max-w-14 object-contain"
            />
          ) : (
            <div className="h-12 w-12 rounded-full border-2 border-black flex items-center justify-center font-sans font-black text-xs">
              {org?.badge_monogram || org?.local_code || 'LOCAL'}
            </div>
          )}
        </div>
      </div>

      {/* Schedule Title, Employer/Venue Subtitle & Effective Date Banner */}
      <div className="text-center mb-2.5">
        <div className="text-base font-extrabold uppercase tracking-wide">
          {sheet.contract_name || sheet.name || 'Wage Rate Schedule'}
        </div>
        {subtitleParts.length > 0 && (
          <div className="text-[11.5px] font-bold text-gray-800 mt-0.5">
            {subtitleParts.join(' — ')}
          </div>
        )}
        <div className="mt-1.5 border-y-2 border-black bg-gray-100 py-1 px-3 text-xs font-extrabold uppercase tracking-wider">
          {effectiveBanner}
        </div>
      </div>

      {/* Rate Grid */}
      {style === 'level_schedule' ? (
        <div className="mb-2.5">
          <table className="w-full border-collapse border-2 border-black text-[11px]">
            <thead>
              <tr className="bg-gray-200 font-sans text-[10px] uppercase">
                <th className="border border-black px-2 py-1.5 text-left">
                  Classification / Pay Level
                </th>
                <th className="border border-black px-2 py-1.5 text-right w-24">
                  Straight Time (1.0x)
                </th>
                <th className="border border-black px-2 py-1.5 text-right w-24">
                  Overtime ({otMult}x)
                </th>
                <th className="border border-black px-2 py-1.5 text-right w-24">
                  Double Time ({dtMult}x)
                </th>
                <th className="border border-black px-2 py-1.5 text-right w-24">
                  Holiday ({hdtMult}x)
                </th>
                {hasAnyShowCallRate && (
                  <th className="border border-black px-2 py-1.5 text-right w-24">
                    Show Call
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {levelScheduleRows.map((row) => (
                <tr
                  key={row.key}
                  className={row.key === 'ETCP_HR' ? 'bg-gray-50 font-bold' : ''}
                >
                  <td className="border border-black px-2 py-1.5 font-bold">
                    {row.label}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono font-bold">
                    {formatMoney(row.base)}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono">
                    {formatMoney(row.base * otMult)}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono">
                    {formatMoney(row.base * dtMult)}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right font-mono">
                    {formatMoney(row.base * hdtMult)}
                  </td>
                  {hasAnyShowCallRate && (
                    <td className="border border-black px-2 py-1.5 text-right font-mono font-bold">
                      {formatMoney(row.show)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mb-2.5">
          <table className="w-full border-collapse border-2 border-black text-[10.5px]">
            <thead>
              <tr className="bg-gray-200 font-sans text-[9.5px] uppercase">
                <th className="border border-black px-2 py-1.5 text-left w-32">
                  Pay Basis
                </th>
                {deptColumns.map((col) => (
                  <th
                    key={col.department}
                    className="border border-black px-1.5 py-1.5 text-center"
                  >
                    {col.department}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-2 py-1.5 font-bold">
                  Hourly Straight Time
                </td>
                {deptColumns.map((col) => (
                  <td
                    key={col.department}
                    className="border border-black px-1.5 py-1.5 text-center font-mono font-bold"
                  >
                    {formatMoney(col.hourlyRate)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-black px-2 py-1">
                  Hourly Overtime ({otMult}x)
                </td>
                {deptColumns.map((col) => (
                  <td
                    key={col.department}
                    className="border border-black px-1.5 py-1 text-center font-mono"
                  >
                    {formatMoney(col.hourlyRate * otMult)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-black px-2 py-1">
                  Hourly Double Time ({dtMult}x)
                </td>
                {deptColumns.map((col) => (
                  <td
                    key={col.department}
                    className="border border-black px-1.5 py-1 text-center font-mono"
                  >
                    {formatMoney(col.hourlyRate * dtMult)}
                  </td>
                ))}
              </tr>
              <tr className="bg-gray-50 font-bold">
                <td className="border border-black px-2 py-1.5">
                  Performance / Show Call
                  {showCallHrs ? ` (${showCallHrs} hr)` : ''}
                </td>
                {deptColumns.map((col) => (
                  <td
                    key={col.department}
                    className="border border-black px-1.5 py-1.5 text-center font-mono font-bold"
                  >
                    {formatMoney(col.showCallRate)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Call Minimums & Work Rules Line */}
      <div className="mb-2.5 border border-black bg-gray-50 px-2.5 py-1.5 text-[10px]">
        <span className="font-sans font-extrabold uppercase mr-1.5">
          Call Minimums &amp; Work Rules:
        </span>
        <span>
          <strong>{minCall}-Hr Minimum Call</strong>
          {showCallHrs ? `  •  ${showCallHrs}-Hr Performance / Show Call` : ''}
          {`  •  OT (${otMult}x) after ${dailyOt} hrs/day or ${weeklyOt} hrs/wk`}
          {`  •  DT (${dtMult}x) after ${dailyDt} hrs/day`}
          {`  •  Overnight DT: ${overnightStart}–${overnightEnd}`}
          {`  •  Meal Break every ${mealHrs} hrs`}
          {`  •  ${turnaroundHrs}-Hr Turnaround`}
          {consecutiveLabel !== 'Off' ? `  •  6th/7th Day: ${consecutiveLabel}` : ''}
        </span>
      </div>

      {/* Benefits Percentages Row */}
      <div className="mb-2.5">
        <div className="font-sans text-[9.5px] font-extrabold uppercase tracking-wider mb-1">
          Employer Benefits &amp; Deductions
        </div>
        <div className="grid grid-cols-5 border border-black text-center">
          {benefitCells.map((b, idx) => (
            <div
              key={b.label}
              className={`px-1.5 py-1 ${idx > 0 ? 'border-l border-black' : ''}`}
            >
              <div className="font-sans text-[9px] font-bold uppercase text-gray-700">
                {b.label}
              </div>
              <div className="font-mono text-[11px] font-extrabold mt-0.5">
                {b.value}
              </div>
            </div>
          ))}
        </div>
        {activeCustomBenefits.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-3 border border-t-0 border-black px-2 py-1 text-[9.5px]">
            {activeCustomBenefits.map((cb, idx) => (
              <span key={cb.id || idx}>
                <strong>{cb.name}:</strong>{' '}
                {cb.calcMode === 'pct_gross' || cb.calcMode === 'pct_st'
                  ? `${Number(cb.rate) <= 1 ? (Number(cb.rate) * 100).toFixed(2) : Number(cb.rate).toFixed(2)}%`
                  : formatMoney(Number(cb.rate))}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4-Column Local Holidays Grid */}
      <div className="mb-2.5 border border-black p-2">
        <div className="font-sans text-[9.5px] font-extrabold uppercase tracking-wider border-b border-black pb-0.5 mb-1.5">
          Recognized Local Holidays ({hdtMult}x Holiday Rate)
        </div>
        <div className="grid grid-cols-4 gap-x-3 gap-y-0.5 text-[9.5px]">
          {holidays.map((holiday, idx) => (
            <div key={`${holiday}-${idx}`} className="truncate">
              &bull; {holiday}
            </div>
          ))}
        </div>
      </div>

      {/* Level 1 / Level 2 / Level 3 Job Titles Lists (Level-Based Schedule) */}
      {style === 'level_schedule' && (
        <div className="border border-black p-2">
          <div className="font-sans text-[9.5px] font-extrabold uppercase tracking-wider border-b border-black pb-0.5 mb-1.5">
            Job Classifications by Pay Level
          </div>
          <div className="grid grid-cols-3 gap-3 text-[9.5px]">
            {([1, 2, 3] as const).map((lvl) => {
              const lvlLabel =
                String(
                  levelByNum.get(lvl)?.label ||
                    levelByNum.get(lvl)?.level_name ||
                    `Level ${lvl}`
                ).trim()
              const titles = skillsByLevel[lvl]
              return (
                <div
                  key={lvl}
                  className={lvl > 1 ? 'border-l border-gray-400 pl-2.5' : ''}
                >
                  <div className="font-sans font-extrabold uppercase text-[9.5px] underline mb-1">
                    {lvl === 3 ? `${lvlLabel} & Lead / Specialist` : lvlLabel}
                  </div>
                  {titles.length > 0 ? (
                    <ul className="space-y-0.5">
                      {titles.map((title) => (
                        <li key={title} className="leading-tight">
                          {title}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="italic text-gray-500">
                      No roles assigned to Level {lvl}.
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Optional Contract Notes Footer */}
      {sheet.notes && String(sheet.notes).trim() && (
        <div className="mt-2 border-t border-black pt-1 text-[9.5px] text-gray-800 whitespace-pre-line">
          <strong className="font-sans uppercase text-[9px] mr-1">Notes:</strong>
          {String(sheet.notes).trim()}
        </div>
      )}
    </div>
  )
}
