import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { extractSupabaseAccessToken } from '@/lib/cbaAccessServer'
import { extractRawSsn, formatMaskedSsn } from '@/lib/ssnGovernance'
import {
  calculateCustomBenefits,
  type CustomBenefitDefinition,
} from '@/lib/payrollMath'
import {
  buildStewardPacketPdf,
  type StewardPdfData,
  type StewardReportType,
} from '@/lib/stewardPdfReports'
import { DISPATCH_DOC_BUCKET, sanitizePdfFileName } from '@/lib/contractPdfStorage'
import type {
  PayrollReportRow,
  PrintTotals,
  WorkerPrintInfo,
} from '@/components/UnionPrintReports'

function createServerSupabase(req?: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const key = serviceKey || anonKey
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or Supabase API key')
  }

  const authHeader = !serviceKey ? req?.headers.get('authorization') : null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(authHeader ? { global: { headers: { Authorization: authHeader } } } : {}),
  })
}

interface ContractLevelRateRow {
  contract_id?: string | number
  level_number?: number
  level?: number
  base_pay_rate?: number
  base_rate?: number
  show_call_rate?: number
  sho_rate?: number
}

interface RateOverrideRow {
  rate_sheet_id?: string | number
  position_id?: number
  override_level?: number
  override_hourly_rate?: number
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl
  const showId = url.searchParams.get('showId')?.trim()
  if (!showId) {
    return NextResponse.json({ error: 'Missing required showId parameter.' }, { status: 400 })
  }

  const typeParam = (url.searchParams.get('type')?.trim().toLowerCase() || 'packet') as StewardReportType
  const validTypes: StewardReportType[] = ['packet', 'cover', 'hours', 'benefits', 'employer']
  const reportType = validTypes.includes(typeParam) ? typeParam : 'packet'

  const wantsFullSsn = url.searchParams.get('reveal_ssn') === 'true'
  const singleEmpId = url.searchParams.get('single_emp_id')?.trim() || null
  const payrollPeriodId = url.searchParams.get('payroll_id')?.trim() || null

  // Date range & Rate Sheet PARA filters
  const startDate = (url.searchParams.get('startDate') || url.searchParams.get('dateFrom'))?.trim() || null
  const endDate = (url.searchParams.get('endDate') || url.searchParams.get('dateTo'))?.trim() || null
  const rateId = (url.searchParams.get('rateId') || url.searchParams.get('rateKey'))?.trim() || null

  try {
    const sb = createServerSupabase(req)

    // 1. Verify user permissions for SSN reveal
    let canViewFullSsn = false
    const token = extractSupabaseAccessToken(req)
    if (token) {
      const { data: authData } = await sb.auth.getUser(token)
      if (authData?.user?.id) {
        const { data: crewUser } = await sb
          .from('crew_members')
          .select('role, can_view_full_ssn')
          .eq('auth_user_id', authData.user.id)
          .maybeSingle()
        if (
          crewUser &&
          crewUser.can_view_full_ssn === true &&
          String(crewUser.role).toUpperCase() !== 'CREW'
        ) {
          canViewFullSsn = true
        }
      }
    }

    // 2. Fetch Show details
    const { data: show, error: showErr } = await sb
      .from('shows')
      .select(
        'id, project_name, event_series, job_number, vendor_job_number, emp_job_number, status, start_date, end_date, employer_id, payroll_company_id, venue_id, master_contract_id, rate_sheet_id, contract_id, owner_steward_id, report_col_labels, payroll_periods, pay_start_1, pay_end_1, event_id_p1, pay_start_2, pay_end_2, event_id_p2'
      )
      .eq('id', showId)
      .maybeSingle()

    if (showErr || !show) {
      return NextResponse.json(
        { error: `Show not found: ${showErr?.message || 'Invalid ID'}` },
        { status: 404 }
      )
    }

    // 3. Fetch Organization Settings & Logo Buffer
    const { data: orgData } = await sb.from('org_settings').select('*').limit(1).maybeSingle()
    const org = orgData || null

    let logoBuffer: Buffer | null = null
    if (org?.logo_url) {
      try {
        const rawLogo = String(org.logo_url).trim()
        if (rawLogo.startsWith('data:image/')) {
          const b64Part = rawLogo.split(',')[1]
          if (b64Part) {
            logoBuffer = Buffer.from(b64Part, 'base64')
          }
        } else if (rawLogo.startsWith('http://') || rawLogo.startsWith('https://')) {
          const res = await fetch(rawLogo)
          if (res.ok) {
            const arr = await res.arrayBuffer()
            logoBuffer = Buffer.from(arr)
          }
        }
      } catch {
        logoBuffer = null
      }
    }

    // 4. Fetch Venue (exact column names: id, venue_name, address, phone)
    let venue: StewardPdfData['venue'] = null
    if (show.venue_id) {
      const { data: vData } = await sb
        .from('venues')
        .select('id, venue_name, address, phone')
        .eq('id', show.venue_id)
        .maybeSingle()
      if (vData) {
        venue = {
          venue_name: vData.venue_name,
          name: vData.venue_name,
        }
      }
    }

    // 5. Fetch Rate Sheet & Level Rates (scoped by rateId parameter if provided)
    const effectiveContractId = rateId || show.rate_sheet_id || show.contract_id
    let rateSheet: StewardPdfData['rateSheet'] = null
    let levelRates: ContractLevelRateRow[] = []
    let posOverrides: RateOverrideRow[] = []

    if (effectiveContractId) {
      const { data: cData } = await sb
        .from('contracts')
        .select('*')
        .eq('id', effectiveContractId)
        .maybeSingle()
      rateSheet = cData || null

      const [lrRes, ovRes] = await Promise.all([
        sb.from('contract_level_rates').select('*').eq('contract_id', effectiveContractId),
        sb
          .from('rate_sheet_position_overrides')
          .select('*')
          .eq('rate_sheet_id', effectiveContractId),
      ])
      levelRates = (lrRes.data || []) as ContractLevelRateRow[]
      posOverrides = (ovRes.data || []) as RateOverrideRow[]
    }

    // 6. Fetch Employer & Payroll Company (exact column names: id, legal_name, city, state, zip_code, business_phone, mobile_phone)
    let employer: StewardPdfData['employer'] = null
    let employerLogoBuffer: Buffer | null = null
    const effectiveEmployerId =
      show.employer_id ||
      (rateSheet as unknown as { employer_id?: string | null })?.employer_id ||
      null

    if (effectiveEmployerId) {
      const { data: empData } = await sb
        .from('employers')
        .select('id, legal_name, city, state, zip_code, business_phone, mobile_phone, format_memory_json')
        .eq('id', effectiveEmployerId)
        .maybeSingle()
      if (empData) {
        employer = {
          legal_name: empData.legal_name,
          company_name: empData.legal_name,
          address: [empData.city, empData.state, empData.zip_code].filter(Boolean).join(', '),
          phone: empData.business_phone || empData.mobile_phone || '',
        }

        // Fetch employer logo if set (column or format_memory_json)
        const empLogoUrl =
          (empData as unknown as { logo_url?: string | null }).logo_url ||
          ((empData.format_memory_json as Record<string, unknown> | null)?.logo_url as string | null)

        if (empLogoUrl) {
          try {
            const rawLogo = String(empLogoUrl).trim()
            if (rawLogo.startsWith('data:image/')) {
              const b64Part = rawLogo.split(',')[1]
              if (b64Part) {
                employerLogoBuffer = Buffer.from(b64Part, 'base64')
              }
            } else if (rawLogo.startsWith('http://') || rawLogo.startsWith('https://')) {
              const res = await fetch(rawLogo)
              if (res.ok) {
                const arr = await res.arrayBuffer()
                employerLogoBuffer = Buffer.from(arr)
              }
            }
          } catch {
            employerLogoBuffer = null
          }
        }
      }
    }

    let payrollCo: StewardPdfData['payrollCo'] = employer
    if (show.payroll_company_id && show.payroll_company_id !== effectiveEmployerId) {
      const { data: payData } = await sb
        .from('employers')
        .select('id, legal_name, city, state, zip_code, business_phone, mobile_phone')
        .eq('id', show.payroll_company_id)
        .maybeSingle()
      if (payData) {
        payrollCo = {
          legal_name: payData.legal_name,
          company_name: payData.legal_name,
          address: [payData.city, payData.state, payData.zip_code].filter(Boolean).join(', '),
          phone: payData.business_phone || payData.mobile_phone || '',
        }
      }
    }

    // 7. Fetch Steward Name
    let stewardName: string | null = null
    if (show.owner_steward_id) {
      const { data: stwMember } = await sb
        .from('crew_members')
        .select('first_name, last_name')
        .eq('id', show.owner_steward_id)
        .maybeSingle()
      if (stwMember) {
        stewardName = `${stwMember.first_name} ${stwMember.last_name}`.trim()
      }
    }

    // 8. Fetch Positions
    const { data: posData } = await sb.from('positions').select('id, position_title, level_number')
    const posMap = new Map((posData || []).map((p) => [Number(p.id), p]))

    // 9. Fetch Reconciled Steward Time Entries
    const { data: entries, error: entErr } = await sb
      .from('steward_time_entries')
      .select(
        'id, show_id, employee_id, position_id, date_worked, start_time, end_time, level_number, base_rate, show_call_rate, st_hours, ot_hours, dt_hours, meals, hdr_hours, mp_hours, num_show_calls, num_ext_shows, attendance_status, special_rate, special_rate_hours, sp_sho1_hours, sp_sho1_rate, sp_sho2_hours, sp_sho2_rate, special_rate2, special_rate2_hours, ta_rate1, ta_rate1_hours, ta_rate_spec, crew_members!steward_time_entries_employee_id_fkey(id, first_name, last_name, sen_number, phone, last4_ssn)'
      )
      .eq('show_id', showId)

    if (entErr) {
      return NextResponse.json({ error: `Failed to load entries: ${entErr.message}` }, { status: 500 })
    }
    // 9b. Fetch inline split-shift rows from steward_shift_splits (non-fatal if empty/unmigrated)
    const entryIds = (entries || []).map((e) => (e as Record<string, unknown>).id).filter(Boolean)
    type SplitRow = Record<string, unknown> & { entry_id?: string | number }
    const splitsByEntry = new Map<string, SplitRow[]>()
    if (entryIds.length > 0) {
      const { data: splitRows, error: splitErr } = await sb
        .from('steward_shift_splits')
        .select('*')
        .in('entry_id', entryIds)
      if (!splitErr && Array.isArray(splitRows)) {
        for (const sp of splitRows as SplitRow[]) {
          const k = String(sp.entry_id ?? '')
          if (!k) continue
          const bucket = splitsByEntry.get(k) || []
          bucket.push(sp)
          splitsByEntry.set(k, bucket)
        }
      }
    }

    const pct = (v: unknown) => {
      const n = Number(v || 0)
      return n > 1 ? n / 100 : n
    }

    const hdrMult = Number(org?.hdr_multiplier || 2.5)

    const activeCustomBenefits: CustomBenefitDefinition[] =
      Array.isArray(rateSheet?.custom_benefits) && rateSheet.custom_benefits.length > 0
        ? (rateSheet.custom_benefits as unknown as CustomBenefitDefinition[])
        : Array.isArray(org?.default_custom_benefits)
          ? (org.default_custom_benefits as unknown as CustomBenefitDefinition[])
          : []

    // Filter by payroll block if requested
    let periodStart: string | null = null
    let periodEnd: string | null = null
    if (payrollPeriodId && Array.isArray(show.payroll_periods)) {
      const pp = (show.payroll_periods as { id: number; start?: string; end?: string }[]).find(
        (x) => String(x.id) === String(payrollPeriodId)
      )
      if (pp) {
        periodStart = pp.start || null
        periodEnd = pp.end || null
      }
    }

    // 10. Assemble and compute payroll for each row
    const computedRows: PayrollReportRow[] = (entries || [])
      .filter((e) => {
        const d = String(e.date_worked || '')
        if (startDate && d && d < startDate) return false
        if (endDate && d && d > endDate) return false
        if (periodStart && d && d < periodStart) return false
        if (periodEnd && d && d > periodEnd) return false
        if (singleEmpId && String(e.employee_id) !== String(singleEmpId)) return false
        return true
      })
      .map((e) => {
        const pid = Number(e.position_id || 0)
        const p = posMap.get(pid)
        const ov = posOverrides.find((o) => Number(o.position_id) === pid)
        const lvl = effectiveContractId
          ? Number(ov?.override_level || p?.level_number || e.level_number || 1)
          : Number(e.level_number || 1)
        const lr = levelRates.find((r) => Number(r.level_number ?? r.level) === lvl)
        const base = effectiveContractId
          ? ov?.override_hourly_rate != null
            ? Number(ov.override_hourly_rate)
            : Number(lr?.base_pay_rate ?? lr?.base_rate ?? e.base_rate ?? 0)
          : Number(e.base_rate || 0)
        const showRate = effectiveContractId
          ? Number(lr?.show_call_rate ?? lr?.sho_rate ?? e.show_call_rate ?? 0)
          : Number(e.show_call_rate || 0)

        const sub =
          Number(e.st_hours || 0) * base +
          Number(e.ot_hours || 0) * base * 1.5 +
          Number(e.dt_hours || 0) * base * 2 +
          Number(e.hdr_hours || 0) * base * hdrMult +
          Number(e.mp_hours || 0) * base +
          Number(e.num_show_calls || 0) * showRate +
          Number(e.num_ext_shows || 0) * base * 1.5 +
          Number(e.sp_sho1_hours || 0) * Number(e.sp_sho1_rate || 0) +
          Number(e.sp_sho2_hours || 0) * Number(e.sp_sho2_rate || 0) +
          Number(e.special_rate_hours || 0) * Number(e.special_rate || 0) +
          Number(e.special_rate2_hours || 0) * Number(e.special_rate2 || 0) +
          Number(e.ta_rate1_hours || 0) * Number(e.ta_rate1 || 0) +
          Number(e.ta_rate_spec || 0)

        const vac = sub * pct(rateSheet?.vac_plan_rate)
        const gross = sub + vac

        const customRes = calculateCustomBenefits(
          {
            cRate: base,
            stHours: Number(e.st_hours || 0),
            otHours: Number(e.ot_hours || 0),
            dtHours: Number(e.dt_hours || 0),
            hdtHours: Number(e.hdr_hours || 0),
            numShowCalls: Number(e.num_show_calls || 0),
          },
          gross,
          activeCustomBenefits
        )

        const rawCrew = Array.isArray(e.crew_members) ? e.crew_members[0] : e.crew_members
        const w: WorkerPrintInfo | null = rawCrew
          ? {
              id: rawCrew.id,
              first_name: rawCrew.first_name,
              last_name: rawCrew.last_name,
              sen_number: rawCrew.sen_number,
              phone: rawCrew.phone,
              last4_ssn: rawCrew.last4_ssn,
              ssn: rawCrew.last4_ssn,
            }
          : null

        return {
          id: e.id,
          employee_id: e.employee_id,
          date_worked: e.date_worked,
          start_time: e.start_time,
          end_time: e.end_time,
          position_id: e.position_id,
          level_number: lvl,
          base_rate: base,
          st_hours: e.st_hours,
          ot_hours: e.ot_hours,
          dt_hours: e.dt_hours,
          meals: e.meals,
          mp_hours: e.mp_hours,
          hdr_hours: e.hdr_hours,
      num_show_calls: e.num_show_calls,
      num_ext_shows: e.num_ext_shows,
      show_call_rate: showRate,
      special_rate: e.special_rate,
      special_rate_hours: e.special_rate_hours,
      sp_sho1_hours: e.sp_sho1_hours,
      sp_sho1_rate: e.sp_sho1_rate,
      sp_sho2_hours: e.sp_sho2_hours,
      sp_sho2_rate: e.sp_sho2_rate,
      special_rate2: e.special_rate2,
      special_rate2_hours: e.special_rate2_hours,
      ta_rate1: e.ta_rate1,
      ta_rate1_hours: e.ta_rate1_hours,
      ta_rate_spec: e.ta_rate_spec,
          w,
          posTitle: p?.position_title || 'Stagehand',
          lvl,
          base,
          showRate,
          sub,
          vac,
          gross,
          flex: gross * pct(rateSheet?.flex_plan_rate),
          ret: gross * pct(rateSheet?.ret_plan_rate),
          training: gross * pct(rateSheet?.training_fund_rate),
          dues: gross * pct(rateSheet?.dues_rate),
          customTotal: customRes.total,
          customItems: customRes.items,
        }
      })
      .sort(
        (a, b) =>
          (a.w?.last_name || '').localeCompare(b.w?.last_name || '') ||
          (a.w?.first_name || '').localeCompare(b.w?.first_name || '') ||
          String(a.date_worked).localeCompare(String(b.date_worked))
      )
const entryById = new Map(
  (entries || []).map((e) => [String((e as Record<string, unknown>).id ?? ''), e as Record<string, unknown>])
)
const splitRowsMerged: PayrollReportRow[] = []
for (const row of computedRows) {
  const rec = row as unknown as Record<string, unknown>
  const candidates = [rec.id, rec.entry_id, rec.time_entry_id]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
  const parentId = candidates.find((k) => splitsByEntry.has(k)) || candidates[0] || ''
  const splits = splitsByEntry.get(parentId) || []
  const parentEntry = entryById.get(parentId) || {}
  for (const sp of splits) {
    const spSt = Number(sp.st_hours ?? 0)
    const spOt = Number(sp.ot_hours ?? 0)
    const spDt = Number(sp.dt_hours ?? 0)
    const spPid = Number(sp.position_id ?? parentEntry.position_id ?? 0)
    const spPos = spPid > 0 ? posMap.get(spPid) : undefined
    const spPosRec = (spPos || {}) as Record<string, unknown>
    const spPosTitle = String(
      spPosRec.position_title || spPosRec.title || spPosRec.name || sp.position_name || row.posTitle || ''
    ).trim()
    const baseRate = Number(sp.base_rate ?? spPosRec.base_rate ?? row.base ?? 0)
    const sub = spSt * baseRate + spOt * baseRate * 1.5 + spDt * baseRate * 2
    const vac = sub * pct(((rateSheet as unknown as Record<string, unknown> | null)?.vacation_pct ?? org?.default_vacation_pct ?? 0) as number)
    const gross = sub + vac
    const spEnd = String(sp.end_time ?? '').trim()
    splitRowsMerged.push({
      ...row,
      position_id: spPid || rec.position_id,
      posTitle: spPosTitle || row.posTitle,
      base: baseRate,
      st_hours: spSt,
      ot_hours: spOt,
      dt_hours: spDt,
      sub,
      vac,
      gross,
      flex: 0,
      ret: 0,
      training: 0,
      dues: 0,
      customTotal: 0,
      customItems: [],
      mp_hours: 0,
      hdr_hours: 0,
      num_show_calls: 0,
      num_ext_shows: 0,
      sp_sho1_hours: 0,
      sp_sho2_hours: 0,
      special_rate_hours: 0,
      special_rate2_hours: 0,
      ta_rate1_hours: 0,
      ta_rate_spec: 0,
      start_time: sp.start_time ?? parentEntry.start_time ?? null,
      end_time: spEnd || null,
      meals: sp.meals ?? parentEntry.meals ?? null,
    } as PayrollReportRow)
  }
}
if (splitRowsMerged.length > 0) {
  computedRows.push(...splitRowsMerged)
  computedRows.sort(
    (a, b) =>
      (a.w?.last_name || '').localeCompare(b.w?.last_name || '') ||
      (a.w?.first_name || '').localeCompare(b.w?.first_name || '') ||
      String(a.date_worked).localeCompare(String(b.date_worked))
  )
}

    // SSN formatting function with strict permissions
    const fmtSsn = (w?: WorkerPrintInfo | null) =>
      formatMaskedSsn(extractRawSsn(w), {
        canViewFullSsn,
        showFull: wantsFullSsn && canViewFullSsn,
        maskDefault: org?.ssn_mask_default !== false,
      })

    const totals: PrintTotals = computedRows.reduce(
      (acc, r) => ({
        vac: acc.vac + r.vac,
        sub: acc.sub + r.sub,
        gross: acc.gross + r.gross,
        flex: acc.flex + r.flex,
        ret: acc.ret + r.ret,
        training: (acc.training || 0) + (r.training || 0),
        dues: acc.dues + r.dues,
      }),
      { vac: 0, sub: 0, gross: 0, flex: 0, ret: 0, training: 0, dues: 0 }
    )

    const pdfData: StewardPdfData = {
      org,
      show,
      employer,
      payrollCo,
      venue,
      rateSheet,
      stewardName,
      rows: computedRows,
      totals,
      fmtSsn,
      singleEmpId,
      logoBuffer,
      employerLogoBuffer,
      startDate,
      endDate,
    }

    // 11. Generate PDF
    const pdfBytes = buildStewardPacketPdf(pdfData, reportType)

    // 12. Create safe filename
    const safeJobNum = show.job_number || show.project_name || showId
    const safeFileName = sanitizePdfFileName(
      `Steward_${reportType.toUpperCase()}_${safeJobNum}.pdf`
    )

    // 13. Optionally upload to private Supabase Storage (dispatch-docs)
    try {
      const storagePath = `steward-reports/${showId}/${Date.now()}_${safeFileName}`
      await sb.storage.from(DISPATCH_DOC_BUCKET).upload(storagePath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: true,
      })
    } catch {
      // Storage upload failure should not block direct streaming to user
    }

    // 14. Return downloadable PDF stream
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${safeFileName}"`,
        'Cache-Control': 'private, max-age=60',
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: `Failed to build PDF: ${msg}` }, { status: 500 })
  }
}
