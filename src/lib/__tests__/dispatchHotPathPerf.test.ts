import { describe, expect, it } from 'vitest'
import {
  buildCandidateStatusIndex,
  buildConsolidatedCallGroups,
  isActiveAssignmentStatus,
  resolveCallWindow,
  resolveCandidateStatus,
  toLocalDateKey,
  toLocalHHMM,
  type CallAssignmentRecord,
  type CrewMemberRecord,
  type EmployeeBlackoutRecord,
  type EmployeeSkillRecord,
  type EmployeeUnavailabilityRecord,
  type LaborCallRecord,
} from '@/lib/dispatchCandidates'
import {
  buildDispatchCandidates,
  parseNaturalDispatchQuery,
  rankDispatchCandidates,
} from '@/lib/dispatchRanking'

function createLargeShowFixture(callCount = 780, crewCount = 1500) {
  const days = Array.from({ length: 10 }, (_, i) => `2026-06-${String(i + 1).padStart(2, '0')}`)
  const startTimes = ['07:00', '08:00', '13:00', '17:00']
  const endTimes = ['15:00', '16:00', '21:00', '23:00']
  const positions = [
    { id: 1, title: 'Stagehand', skillId: 10 },
    { id: 2, title: 'Audio A1', skillId: 20 },
    { id: 3, title: 'Lighting L1', skillId: 30 },
    { id: 4, title: 'Rigger', skillId: 40 },
    { id: 5, title: 'Video V1', skillId: 50 },
    { id: 6, title: 'Carpentry', skillId: 60 },
  ]

  const crew: CrewMemberRecord[] = Array.from({ length: crewCount }, (_, i) => ({
    id: `emp-${i + 1}`,
    first_name: `Tech${i + 1}`,
    last_name: `Crew${String(i + 1).padStart(4, '0')}`,
    sen_number: i + 1,
    is_overhire: i >= 600,
    active: true,
    phone: `408-555-${String(1000 + (i % 9000))}`,
    email: `tech${i + 1}@example.com`,
    city: i % 2 === 0 ? 'San Jose' : 'Oakland',
    postal_code: i % 2 === 0 ? '95113' : '94607',
    cs_notes: i % 25 === 0 ? 'DND SJCC' : '',
    notify_enabled: true,
  }))

  const empSkills: EmployeeSkillRecord[] = []
  for (let i = 0; i < crewCount; i++) {
    const eid = `emp-${i + 1}`
    // All crew qualified for skill 10 (worst-case 1,500 eligible), plus rotated secondary skills
    empSkills.push({ employee_id: eid, skill_id: 10, priority_tier: (i % 3) + 1 })
    empSkills.push({ employee_id: eid, skill_id: positions[(i % 5) + 1].skillId, priority_tier: 1 })
  }

  const calls: LaborCallRecord[] = Array.from({ length: callCount }, (_, i) => {
    const day = days[i % days.length]
    const slot = i % startTimes.length
    const pos = positions[i % positions.length]
    return {
      id: `call-${i + 1}`,
      show_id: 'show-780',
      position_id: pos.id,
      required_skill_id: pos.skillId,
      call_start: `${day}T${startTimes[slot]}:00.000Z`,
      call_end: `${day}T${endTimes[slot]}:00.000Z`,
      headcount_needed: (i % 3) + 1,
      call_instructions: i % 5 === 0 ? 'Load in dock B' : null,
    }
  })

  const assignments: CallAssignmentRecord[] = []
  const allAssignments: CallAssignmentRecord[] = []
  for (let i = 0; i < callCount; i++) {
    const cid = `call-${i + 1}`
    const eid = `emp-${(i % crewCount) + 1}`
    const st = i % 7 === 0 ? 'offered' : i % 11 === 0 ? 'passed' : 'confirmed'
    const row: CallAssignmentRecord = {
      id: `asg-${i + 1}`,
      call_id: cid,
      employee_id: eid,
      status: st,
      needs_reconfirmation: i % 19 === 0,
    }
    assignments.push(row)
    allAssignments.push(row)
    // Extra cross-show / history assignments to simulate ~1,560 total assignments
    allAssignments.push({
      id: `hist-${i + 1}`,
      call_id: `call-${((i + 37) % callCount) + 1}`,
      employee_id: `emp-${((i + 13) % crewCount) + 1}`,
      status: i % 4 === 0 ? 'declined' : 'confirmed',
    })
  }

  const blackouts: EmployeeBlackoutRecord[] = Array.from({ length: 120 }, (_, i) => ({
    id: `blk-${i + 1}`,
    employee_id: `emp-${(i * 11) % crewCount + 1}`,
    start_at: '2026-06-01T00:00:00.000Z',
    end_at: '2026-06-03T23:59:59.000Z',
    reason: 'Vacation',
  }))

  const unavailabilities: EmployeeUnavailabilityRecord[] = Array.from({ length: 120 }, (_, i) => ({
    id: `unav-${i + 1}`,
    employee_id: `emp-${(i * 7) % crewCount + 1}`,
    unavailable_date: '2026-06-01',
    reason: 'Day Off',
  }))

  const posMap = new Map(positions.map((p) => [p.id, p.title]))
  const resolvePositionLabel = (c: LaborCallRecord) => posMap.get(Number(c.position_id)) ?? 'Call'

  return {
    crew,
    empSkills,
    calls,
    assignments,
    allAssignments,
    blackouts,
    unavailabilities,
    resolvePositionLabel,
  }
}

describe('Dispatch Hot-Path Optimization (780 calls / 1,500 crew)', () => {
  it('produces identical candidate statuses with preindexed buildDispatchCandidates and speeds up drawer open & tab switch', () => {
    const fx = createLargeShowFixture(780, 1500)
    const targetCall = fx.calls[0]
    const targetCallIdSet = new Set([String(targetCall.id)])
    const callById = new Map(fx.calls.map((c) => [String(c.id), c]))
    const targetWindow = resolveCallWindow(targetCall.call_start, targetCall.call_end, '23:59')

    const skillToEmpMap = new Map<string, Set<string>>()
    const skillTierMap = new Map<string, number>()
    for (const es of fx.empSkills) {
      const sid = String(es.skill_id)
      const eid = String(es.employee_id)
      let set = skillToEmpMap.get(sid)
      if (!set) {
        set = new Set<string>()
        skillToEmpMap.set(sid, set)
      }
      set.add(eid)
      if (sid === '10') skillTierMap.set(eid, Number(es.priority_tier || 1))
    }
    const assignedEmpSet = new Set<string>(['emp-1'])
    const listToEmpSetMap = new Map<string, Set<string>>([
      ['wr-list', new Set(fx.crew.slice(0, 750).map((c) => String(c.id)))],
    ])

    // BEFORE: Legacy un-indexed resolveCandidateStatus loop across 1,500 crew
    const legacyT0 = performance.now()
    const legacyStatuses = new Map<string, string>()
    for (const w of fx.crew) {
      const wid = String(w.id)
      if (assignedEmpSet.has(wid)) continue
      const st = resolveCandidateStatus({
        employeeId: wid,
        callId: String(targetCall.id),
        targetCallIds: targetCallIdSet,
        currentShowId: targetCall.show_id,
        currentShowName: 'Test Show 780',
        targetWindow,
        assignments: fx.assignments,
        allAssignments: fx.allAssignments,
        callById,
        blackouts: fx.blackouts,
        unavailabilities: fx.unavailabilities,
        defaultCallEndTime: '23:59',
      })
      legacyStatuses.set(wid, `${st.kind}|${st.label}`)
    }
    const legacyMs = performance.now() - legacyT0

    // AFTER: Pre-indexed buildCandidateStatusIndex + buildDispatchCandidates + rankDispatchCandidates
    const optT0 = performance.now()
    const preindexed = buildCandidateStatusIndex({
      allShowCalls: fx.calls,
      allAssignments: fx.allAssignments,
      assignments: fx.assignments,
      blackouts: fx.blackouts,
      unavailabilities: fx.unavailabilities,
      defaultCallEndTime: '23:59',
    })
    const built = buildDispatchCandidates({
      crew: fx.crew,
      requiredSkillId: 10,
      showOverhires: true,
      skillToEmpMap,
      skillTierMap,
      assignedEmpSet,
      callId: String(targetCall.id),
      targetCallIdSet,
      currentShowId: targetCall.show_id,
      currentShowName: 'Test Show 780',
      targetWindow,
      assignments: fx.assignments,
      allShowCalls: fx.calls,
      allAssignments: fx.allAssignments,
      callById,
      blackouts: fx.blackouts,
      unavailabilities: fx.unavailabilities,
      defaultCallEndTime: '23:59',
      employerName: 'SJCC',
      venueName: 'SJCC',
      preindexed,
    })
    const rankedInitial = rankDispatchCandidates(built, {
      listFilter: 'ALL',
      listToEmpSetMap,
      parsedSearch: parseNaturalDispatchQuery('', 'SJCC'),
      sortBy: 'TIER',
      sortDir: 'ASC',
      dispatchSortMode: 'SENIORITY',
    })
    const optOpenMs = performance.now() - optT0

    // Tab / referral list switch (reuses memoized `built`, zero eligibility recompute)
    const tabT0 = performance.now()
    const rankedWrList = rankDispatchCandidates(built, {
      listFilter: 'wr-list',
      listToEmpSetMap,
      parsedSearch: parseNaturalDispatchQuery('', 'SJCC'),
      sortBy: 'BEST_FIT',
      sortDir: 'ASC',
      dispatchSortMode: 'SENIORITY',
    })
    const optTabSwitchMs = performance.now() - tabT0

    console.info(
      `[BENCH CallAssignDrawer 780 calls / 1500 crew] BEFORE(un-indexed)=${legacyMs.toFixed(2)}ms | AFTER(open+rank)=${optOpenMs.toFixed(2)}ms | AFTER(list/tab switch)=${optTabSwitchMs.toFixed(2)}ms | speedup=${(legacyMs / Math.max(0.01, optOpenMs)).toFixed(1)}x`
    )

    // Exact parity check on all 1,499 candidates
    expect(rankedInitial.length).toBe(1499)
    expect(rankedWrList.length).toBe(749)
    for (const c of built) {
      expect(`${c.statusInfo.kind}|${c.statusInfo.label}`).toBe(legacyStatuses.get(String(c.id)))
    }
    expect(optOpenMs).toBeLessThan(legacyMs)
  })

  it('consolidates 780 calls in a single O(N) pass with pre-indexed maps and fast toggle', () => {
    const fx = createLargeShowFixture(780, 1500)
    const crewMap = new Map(fx.crew.map((c) => [String(c.id), c]))
    const assignmentsByCallId = new Map<string, CallAssignmentRecord[]>()
    for (const a of fx.assignments) {
      if (!isActiveAssignmentStatus(a.status)) continue
      const k = String(a.call_id)
      const arr = assignmentsByCallId.get(k)
      if (arr) arr.push(a)
      else assignmentsByCallId.set(k, [a])
    }

    // BEFORE: Simulate legacy un-indexed grouping with nested .filter() + toLocaleDateString
    const legacyT0 = performance.now()
    const legacyGroups = new Map<string, LaborCallRecord[]>()
    for (const c of fx.calls) {
      const d = new Date(c.call_start)
      const dayKey = d.toLocaleDateString('en-CA')
      const key = `${dayKey}|${toLocalHHMM(c.call_start, '00:00')}|${toLocalHHMM(c.call_end, '23:59')}|pos:${c.position_id}`
      const arr = legacyGroups.get(key) || []
      arr.push(c)
      legacyGroups.set(key, arr)
    }
    const legacyOut = Array.from(legacyGroups.entries()).map(([k, list]) => {
      const ids = new Set(list.map((x) => String(x.id)))
      const activeAsg = fx.assignments.filter(
        (a) => ids.has(String(a.call_id)) && isActiveAssignmentStatus(a.status)
      )
      const confirmed = activeAsg.filter((a) =>
        ['CONFIRMED', 'ACCEPTED'].includes(String(a.status || '').toUpperCase())
      ).length
      return { key: k, count: list.length, active: activeAsg.length, confirmed }
    })
    const legacyMs = performance.now() - legacyT0

    // AFTER: Single-pass O(N) buildConsolidatedCallGroups with pre-indexed maps
    const optT0 = performance.now()
    const grouped = buildConsolidatedCallGroups(
      fx.calls,
      fx.assignments,
      fx.resolvePositionLabel,
      'DISPATCH',
      '23:59',
      assignmentsByCallId,
      crewMap
    )
    const optColdMs = performance.now() - optT0

    // Individual slot expansion (precomputed posLabel + minSen)
    const indT0 = performance.now()
    const posLabelByCallId = new Map<string, string>()
    const minSenByCallId = new Map<string, number>()
    for (const c of fx.calls) {
      const cid = String(c.id)
      posLabelByCallId.set(cid, fx.resolvePositionLabel(c))
      const list = assignmentsByCallId.get(cid)
      let min = Number.POSITIVE_INFINITY
      if (list) {
        for (const asg of list) {
          const emp = crewMap.get(String(asg.employee_id))
          if (emp?.sen_number != null && emp.sen_number < min) min = emp.sen_number
        }
      }
      minSenByCallId.set(cid, min)
    }
    const sorted = [...fx.calls].sort((a, b) => {
      const sa = minSenByCallId.get(String(a.id)) ?? Number.POSITIVE_INFINITY
      const sb = minSenByCallId.get(String(b.id)) ?? Number.POSITIVE_INFINITY
      if (sa !== sb) return sa - sb
      return String(a.call_start).localeCompare(String(b.call_start))
    })
    const individualRows = []
    for (const c of sorted) {
      const qty = Math.max(1, Number(c.headcount_needed) || 1)
      const dayKey = toLocalDateKey(c.call_start)
      for (let idx = 0; idx < qty; idx++) {
        individualRows.push({ id: `${c.id}-${idx}`, dayKey })
      }
    }
    const optIndMs = performance.now() - indT0

    console.info(
      `[BENCH Individual<->Bulk 780 calls] BEFORE(legacy group)=${legacyMs.toFixed(2)}ms | AFTER(single-pass GROUPED)=${optColdMs.toFixed(2)}ms | AFTER(INDIVIDUAL expand)=${optIndMs.toFixed(2)}ms | groups=${grouped.length} | slots=${individualRows.length}`
    )

    expect(grouped.length).toBe(legacyOut.length)
    expect(grouped.reduce((s, g) => s + g._groupedCallIds.length, 0)).toBe(780)
    expect(optColdMs).toBeLessThan(legacyMs)
  })
})
