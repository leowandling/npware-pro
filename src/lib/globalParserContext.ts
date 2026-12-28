import {
  buildDynamicPrefixList,
  type AdminGlobalSettingsRecord,
  type SkillAliasRecord,
} from '@/lib/parserCore'
import {
  normalizeAnnualIncreases,
  type AnnualWageIncrease,
  type MasterContractSummaryRef,
} from '@/lib/masterContracts'

interface VenueNameRow {
  venue_name?: string | null
}

interface EmployerSummaryRow {
  id?: string | null
  legal_name?: string | null
}

export interface GlobalParserMasterContract extends MasterContractSummaryRef {
  id: string
  title: string
  employer_id: string | null
  contract_start_date: string | null
  contract_end_date: string | null
  default_rules_json: Record<string, unknown>
  annual_increases_json: AnnualWageIncrease[]
  is_test: boolean
}

export interface GlobalParserContext {
  globalSettings: AdminGlobalSettingsRecord
  aliases: SkillAliasRecord[]
  knownPrefixes: string[]
  employers: Array<{ id: string; legal_name: string }>
  masterContracts: GlobalParserMasterContract[]
  positions: Array<{ id: number; position_title: string; level_number: number }>
  skills: Array<{ id: number; skill_name: string; level_number: number }>
}

const DEFAULT_GLOBAL_SETTINGS: AdminGlobalSettingsRecord = {
  default_call_end_time: '23:59',
  default_rules_json: {
    overnight_dt_start: '00:00',
    overnight_dt_end: '07:00',
    daily_ot_after_hours: 8,
    daily_dt_after_hours: 12,
    meal_penalty_after_hours: 5,
    turnaround_hours: 8,
    min_call_hours: 4,
    hour_increment: 1,
    ot_multiplier: 1.5,
    dt_multiplier: 2,
    hdt_multiplier: 2.5,
    alert_6th_day: true,
    alert_7th_day: true,
    consecutive_day_scope: 'EMPLOYER',
  },
  strip_venue_prefixes: true,
  known_venue_employer_prefixes: [],
}

/**
 * Shared server-side loader used by both /api/parse-ratesheet and /api/parse-callsheet
 * so every parser reads the live `admin_global_settings`, `skill_aliases`, `venues`,
 * `employers`, `master_contracts`, `positions`, and `skills` tables with zero hardcoded local assumptions.
 */
export async function loadGlobalParserContext(): Promise<GlobalParserContext> {
  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!sbUrl || !sbKey) {
    return {
      globalSettings: DEFAULT_GLOBAL_SETTINGS,
      aliases: [],
      knownPrefixes: [],
      employers: [],
      masterContracts: [],
      positions: [],
      skills: [],
    }
  }

  const headers = { apikey: sbKey, Authorization: `Bearer ${sbKey}` }

  try {
    const [gsRes, saRes, posRes, skRes, venRes, empRes, mcRes] = await Promise.all([
      fetch(`${sbUrl}/rest/v1/admin_global_settings?select=*&limit=1`, { headers }),
      fetch(`${sbUrl}/rest/v1/skill_aliases?select=id,alias_text,alias_normalized,canonical_skill_name,position_id,skill_id&order=alias_text`, { headers }),
      fetch(`${sbUrl}/rest/v1/positions?select=id,position_title,level_number&order=level_number`, { headers }),
      fetch(`${sbUrl}/rest/v1/skills?select=id,skill_name,level_number&order=level_number`, { headers }),
      fetch(`${sbUrl}/rest/v1/venues?select=venue_name&limit=300`, { headers }),
      fetch(`${sbUrl}/rest/v1/employers?select=id,legal_name&limit=500`, { headers }),
      fetch(`${sbUrl}/rest/v1/master_contracts?select=id,title,employer_id,contract_start_date,contract_end_date,default_rules_json,annual_increases_json,is_test&order=created_at.desc&limit=300`, { headers }),
    ])

    const gsRows = gsRes.ok ? await gsRes.json().catch(() => []) : []
    const gsRow = Array.isArray(gsRows) && gsRows[0] ? gsRows[0] : null
    const globalSettings: AdminGlobalSettingsRecord = {
      ...DEFAULT_GLOBAL_SETTINGS,
      ...(gsRow || {}),
      default_rules_json: {
        ...DEFAULT_GLOBAL_SETTINGS.default_rules_json,
        ...(gsRow?.default_rules_json && typeof gsRow.default_rules_json === 'object'
          ? gsRow.default_rules_json
          : {}),
      },
      known_venue_employer_prefixes: Array.isArray(gsRow?.known_venue_employer_prefixes)
        ? gsRow.known_venue_employer_prefixes
        : [],
    }

    const aliases: SkillAliasRecord[] = saRes.ok ? await saRes.json().catch(() => []) : []
    const positions = posRes.ok ? await posRes.json().catch(() => []) : []
    const skills = skRes.ok ? await skRes.json().catch(() => []) : []
    const venues: VenueNameRow[] = venRes.ok ? await venRes.json().catch(() => []) : []
    const employers: EmployerSummaryRow[] = empRes.ok ? await empRes.json().catch(() => []) : []
    const rawMasterContracts: unknown[] = mcRes.ok ? await mcRes.json().catch(() => []) : []

    const masterContracts: GlobalParserMasterContract[] = Array.isArray(rawMasterContracts)
      ? rawMasterContracts
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r)))
          .filter((r) => Boolean(r.id && r.title))
          .map((r) => ({
            id: String(r.id),
            title: String(r.title),
            employer_id: r.employer_id ? String(r.employer_id) : null,
            contract_start_date: r.contract_start_date ? String(r.contract_start_date) : null,
            contract_end_date: r.contract_end_date ? String(r.contract_end_date) : null,
            default_rules_json:
              r.default_rules_json &&
              typeof r.default_rules_json === 'object' &&
              !Array.isArray(r.default_rules_json)
                ? (r.default_rules_json as Record<string, unknown>)
                : {},
            annual_increases_json: normalizeAnnualIncreases(r.annual_increases_json),
            is_test: Boolean(r.is_test),
          }))
      : []

    const knownPrefixes = buildDynamicPrefixList(
      (Array.isArray(venues) ? venues : []).map((v: VenueNameRow) => String(v?.venue_name || '')),
      (Array.isArray(employers) ? employers : []).map((e: EmployerSummaryRow) => String(e?.legal_name || '')),
      globalSettings.known_venue_employer_prefixes
    )

    return {
      globalSettings,
      aliases: Array.isArray(aliases) ? aliases : [],
      knownPrefixes,
      employers: Array.isArray(employers)
        ? employers
            .filter((e: EmployerSummaryRow): e is { id: string; legal_name: string } => Boolean(e?.id && e?.legal_name))
            .map((e) => ({ id: String(e.id), legal_name: String(e.legal_name) }))
        : [],
      masterContracts,
      positions: Array.isArray(positions) ? positions : [],
      skills: Array.isArray(skills) ? skills : [],
    }
  } catch {
    return {
      globalSettings: DEFAULT_GLOBAL_SETTINGS,
      aliases: [],
      knownPrefixes: [],
      employers: [],
      masterContracts: [],
      positions: [],
      skills: [],
    }
  }
}
