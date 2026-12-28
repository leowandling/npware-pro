import {
  findVacationBlock,
  resolveCallWindow,
  type CallAssignmentRecord,
  type CrewMemberRecord,
  type EmployeeBlackoutRecord,
  type EmployeeSkillRecord,
  type EmployeeUnavailabilityRecord,
  type LaborCallRecord,
} from '@/lib/dispatchCandidates'

export interface EmployerRoleAlias {
  position_id: number
  position_title: string
}

export interface EmployerFormatMemory {
  roleAliases?: Record<string, EmployerRoleAlias>
  defaultSilos?: string[]
  layoutSignature?: {
    prefersRoomSilo?: boolean
    typicalStartTime?: string
    typicalEndTime?: string
    headerHints?: string[]
  }
  customPromptHint?: string
  sampleCount?: number
  updatedAt?: string
}

export function normalizeRoleAliasKey(rawRole?: string | null): string {
  return String(rawRole || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Generates a concise prompt instruction block from an employer's saved
 * format memory so /api/parse-callsheet maps columns, times, roles, and silos consistently.
 */
export function buildEmployerFormatPromptHint(memory?: EmployerFormatMemory | null): string {
  if (!memory || typeof memory !== 'object') return ''
  const lines: string[] = []
  const aliases = memory.roleAliases || {}
  const aliasEntries = Object.entries(aliases).slice(0, 30)
  if (aliasEntries.length > 0) {
    lines.push(
      'Known Employer Role Mappings: ' +
        aliasEntries.map(([raw, mapped]) => `"${raw}" -> "${mapped.position_title}"`).join('; ')
    )
  }
  if (Array.isArray(memory.defaultSilos) && memory.defaultSilos.length > 0) {
    lines.push(`Known Employer Silos/Rooms: ${memory.defaultSilos.slice(0, 12).join(', ')}`)
  }
  if (memory.layoutSignature?.prefersRoomSilo) {
    lines.push('This employer groups calls by room/silo—preserve room/silo names on every row.')
  }
  if (memory.layoutSignature?.typicalStartTime) {
    lines.push(`Typical load-in start time: ${memory.layoutSignature.typicalStartTime}`)
  }
  if (memory.customPromptHint?.trim()) {
    lines.push(`Employer Layout Note: ${memory.customPromptHint.trim()}`)
  }
  return lines.join('\n')
}

/**
 * Resolves a role_name against an employer's remembered role aliases,
 * returning the valid position_id if it still exists in the master positions list.
 */
export function matchEmployerRememberedPosition(
  rawRoleName: string,
  memory: EmployerFormatMemory | null | undefined,
  positions: Array<{ id: string | number; position_title?: string }>
): string {
  const key = normalizeRoleAliasKey(rawRoleName)
  if (!key || !memory?.roleAliases) return ''
  const hit = memory.roleAliases[key]
  if (!hit) return ''
  const exists = positions.find((p) => String(p.id) === String(hit.position_id))
  return exists ? String(exists.id) : ''
}

/**
 * Learns / merges layout signatures, role aliases, and silos from a confirmed call sheet
 * into the employer's format_memory_json record.
 */
export function learnEmployerFormatMemory(params: {
  existing?: EmployerFormatMemory | null
  calls: Array<{
    role_name?: string
    position_id?: string | number | null
    silo?: string
    start_time?: string
    end_time?: string
  }>
  positions: Array<{ id: string | number; position_title?: string }>
  rawHeaderSnippet?: string
}): EmployerFormatMemory {
  const { existing, calls, positions, rawHeaderSnippet } = params
  const prev: EmployerFormatMemory =
    existing && typeof existing === 'object' ? existing : {}
  const posById = new Map(positions.map((p) => [String(p.id), p]))

  const nextAliases: Record<string, EmployerRoleAlias> = { ...(prev.roleAliases || {}) }
  const siloSet = new Set<string>(Array.isArray(prev.defaultSilos) ? prev.defaultSilos : [])
  const startCounts = new Map<string, number>()

  for (const c of calls) {
    const rawKey = normalizeRoleAliasKey(c.role_name)
    const pos = c.position_id ? posById.get(String(c.position_id)) : undefined
    if (rawKey && pos && pos.position_title) {
      nextAliases[rawKey] = {
        position_id: Number(pos.id),
        position_title: String(pos.position_title),
      }
    }
    const silo = String(c.silo || '').trim()
    if (silo && silo.toLowerCase() !== 'main call') {
      siloSet.add(silo)
    }
    const st = String(c.start_time || '').trim()
    if (/^\d{2}:\d{2}$/.test(st)) {
      startCounts.set(st, (startCounts.get(st) || 0) + 1)
    }
  }

  let typicalStart = prev.layoutSignature?.typicalStartTime
  let bestCount = 0
  for (const [st, cnt] of startCounts.entries()) {
    if (cnt > bestCount) {
      bestCount = cnt
      typicalStart = st
    }
  }

  const headerHints = new Set<string>(prev.layoutSignature?.headerHints || [])
  if (rawHeaderSnippet) {
    const firstLine = rawHeaderSnippet
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length >= 4 && l.length <= 100)
    if (firstLine) headerHints.add(firstLine.slice(0, 80))
  }

  return {
    ...prev,
    roleAliases: nextAliases,
    defaultSilos: Array.from(siloSet).slice(0, 20),
    layoutSignature: {
      ...(prev.layoutSignature || {}),
      prefersRoomSilo: siloSet.size > 0 || Boolean(prev.layoutSignature?.prefersRoomSilo),
      typicalStartTime: typicalStart,
      headerHints: Array.from(headerHints).slice(-5),
    },
    sampleCount: Number(prev.sampleCount || 0) + 1,
    updatedAt: new Date().toISOString(),
  }
}

export type SkillGapSeverity = 'CRITICAL' | 'TIGHT' | 'HEALTHY'

export interface SkillGapForecastRow {
  key: string
  date: string
  positionId: string
  positionTitle: string
  skillId: string | null
  needed: number
  totalQualified: number
  bookedCount: number
  vacationCount: number
  availableCount: number
  shortfall: number
  severity: SkillGapSeverity
}

export interface SkillGapForecastSummary {
  rows: SkillGapForecastRow[]
  criticalCount: number
  tightCount: number
  healthyCount: number
  totalShortfall: number
}

const ACTIVE_BOOKING_STATUSES = new Set([
  'confirmed',
  'offered',
  'accepted',
  'assigned',
  'scheduled',
  'pending',
  'called',
  'checked_in',
])

/**
 * Predicts crew headcount & skill gaps for incoming staged call sheet rows
 * against the active qualified roster, overlapping bookings, and vacation/blackout blocks.
 */
export function predictCallSheetSkillGaps(params: {
  calls: Array<{
    date?: string
    start_time?: string
    end_time?: string
    qty?: number | string
    position_id?: string | number | null
    skill_id?: string | number | null
    role_name?: string
  }>
  positions: Array<{ id: string | number; position_title?: string | null; skill_id?: string | number | null }>
  skills: Array<{ id: string | number; skill_name?: string | null }>
  crew: CrewMemberRecord[]
  empSkills: EmployeeSkillRecord[]
  existingCalls: LaborCallRecord[]
  existingAssignments: CallAssignmentRecord[]
  blackouts: EmployeeBlackoutRecord[]
  unavailabilities: EmployeeUnavailabilityRecord[]
  defaultCallEndTime?: string
}): SkillGapForecastSummary {
  const {
    calls,
    positions,
    skills,
    crew,
    empSkills,
    existingCalls,
    existingAssignments,
    blackouts,
    unavailabilities,
    defaultCallEndTime = '23:59',
  } = params

  const posById = new Map(positions.map((p) => [String(p.id), p]))
  const skillByNormName = new Map(
    skills.map((s) => [normalizeRoleAliasKey(s.skill_name), String(s.id)])
  )
  const activeCrewIds = new Set(
    crew.filter((c) => c.active !== false).map((c) => String(c.id))
  )

  // Map skill_id -> Set<active employee_id>
  const qualifiedBySkill = new Map<string, Set<string>>()
  for (const es of empSkills) {
    const eid = String(es.employee_id)
    if (!activeCrewIds.has(eid)) continue
    const sid = String(es.skill_id)
    let set = qualifiedBySkill.get(sid)
    if (!set) {
      set = new Set<string>()
      qualifiedBySkill.set(sid, set)
    }
    set.add(eid)
  }

  // Index existing calls and active assignments by call_id
  const callById = new Map(existingCalls.map((c) => [String(c.id), c]))
  const activeAssignmentsByEmp = new Map<string, LaborCallRecord[]>()
  for (const a of existingAssignments) {
    const status = String(a.status || '').trim().toLowerCase()
    if (!ACTIVE_BOOKING_STATUSES.has(status)) continue
    const linked = callById.get(String(a.call_id))
    if (!linked || linked.cancelled_at) continue
    const eid = String(a.employee_id)
    let list = activeAssignmentsByEmp.get(eid)
    if (!list) {
      list = []
      activeAssignmentsByEmp.set(eid, list)
    }
    list.push(linked)
  }

  // Aggregate staged calls by (date, position_id)
  const grouped = new Map<
    string,
    {
      date: string
      positionId: string
      positionTitle: string
      skillId: string | null
      needed: number
      earliestStart: string
      latestEnd: string
    }
  >()

  for (const c of calls) {
    const qty = Math.max(0, Number(c.qty || 0))
    const date = String(c.date || '').trim()
    const posId = String(c.position_id || '').trim()
    if (qty <= 0 || !date || !posId) continue

    const pos = posById.get(posId)
    const positionTitle = String(pos?.position_title || c.role_name || `Position #${posId}`)
    const resolvedSkillId =
      (c.skill_id ? String(c.skill_id) : null) ||
      (pos?.skill_id ? String(pos.skill_id) : null) ||
      skillByNormName.get(normalizeRoleAliasKey(positionTitle)) ||
      null

    const key = `${date}::${posId}`
    const st = /^\d{2}:\d{2}$/.test(String(c.start_time || '')) ? String(c.start_time) : '08:00'
    const et = /^\d{2}:\d{2}$/.test(String(c.end_time || '')) ? String(c.end_time) : defaultCallEndTime

    const ex = grouped.get(key)
    if (ex) {
      ex.needed += qty
      if (st < ex.earliestStart) ex.earliestStart = st
      if (et > ex.latestEnd) ex.latestEnd = et
    } else {
      grouped.set(key, {
        date,
        positionId: posId,
        positionTitle,
        skillId: resolvedSkillId,
        needed: qty,
        earliestStart: st,
        latestEnd: et,
      })
    }
  }

  const rows: SkillGapForecastRow[] = []
  let criticalCount = 0
  let tightCount = 0
  let healthyCount = 0
  let totalShortfall = 0

  for (const [key, g] of grouped.entries()) {
    const qualifiedSet = g.skillId ? qualifiedBySkill.get(g.skillId) : undefined
    const qualifiedIds = qualifiedSet ? Array.from(qualifiedSet) : []
    const targetWindow = resolveCallWindow(
      `${g.date}T${g.earliestStart}:00`,
      g.latestEnd === defaultCallEndTime ? null : `${g.date}T${g.latestEnd}:00`,
      defaultCallEndTime
    )

    let bookedCount = 0
    let vacationCount = 0
    let availableCount = 0

    for (const eid of qualifiedIds) {
      const vac = findVacationBlock(eid, targetWindow, blackouts, unavailabilities)
      if (vac) {
        vacationCount++
        continue
      }

      const empCalls = activeAssignmentsByEmp.get(eid) || []
      const hasConflict = empCalls.some((oc) => {
        const ow = resolveCallWindow(oc.call_start, oc.call_end, defaultCallEndTime)
        return ow.startMs < targetWindow.endMs && ow.endMs > targetWindow.startMs
      })
      if (hasConflict) {
        bookedCount++
        continue
      }
      availableCount++
    }

    const shortfall = Math.max(0, g.needed - availableCount)
    let severity: SkillGapSeverity = 'HEALTHY'
    if (shortfall > 0) {
      severity = 'CRITICAL'
      criticalCount++
      totalShortfall += shortfall
    } else if (availableCount - g.needed <= 2 || availableCount < g.needed * 1.25) {
      severity = 'TIGHT'
      tightCount++
    } else {
      healthyCount++
    }

    rows.push({
      key,
      date: g.date,
      positionId: g.positionId,
      positionTitle: g.positionTitle,
      skillId: g.skillId,
      needed: g.needed,
      totalQualified: qualifiedIds.length,
      bookedCount,
      vacationCount,
      availableCount,
      shortfall,
      severity,
    })
  }

  const severityRank: Record<SkillGapSeverity, number> = {
    CRITICAL: 0,
    TIGHT: 1,
    HEALTHY: 2,
  }
  rows.sort(
    (a, b) =>
      severityRank[a.severity] - severityRank[b.severity] ||
      b.shortfall - a.shortfall ||
      a.date.localeCompare(b.date) ||
      a.positionTitle.localeCompare(b.positionTitle)
  )

  return {
    rows,
    criticalCount,
    tightCount,
    healthyCount,
    totalShortfall,
  }
}
