import { describe, expect, it } from 'vitest'
import {
  canAccessMasterContract,
  evaluateCbaAccess,
  filterAllowedMasterContracts,
  isActiveStewardAssignmentStatus,
  isStewardSlotLabel,
} from '@/lib/cbaAccess'

const SAMPLE_CBAS = [
  { id: 'cba-1', title: 'Arena CBA' },
  { id: 'cba-2', title: 'Convention Center CBA' },
  { id: 'cba-3', title: 'Amphitheater CBA' },
]

describe('evaluateCbaAccess', () => {
  it('grants Admins full access even when showCbasToDispatch is false', () => {
    const decision = evaluateCbaAccess({
      role: 'ADMIN',
      isCommitteeMember: false,
      showCbasToDispatch: false,
      assignedStewardCbaIds: [],
    })
    expect(decision.scope).toBe('ALL')
    expect(decision.canViewAnyCba).toBe(true)
    expect(decision.canBrowseAllCbas).toBe(true)
    expect(canAccessMasterContract(decision, 'cba-1')).toBe(true)
    expect(filterAllowedMasterContracts(SAMPLE_CBAS, decision)).toHaveLength(3)
  })

  it('grants Named Committee Members full access regardless of role or dispatch toggle', () => {
    const crewCommittee = evaluateCbaAccess({
      role: 'CREW',
      isCommitteeMember: true,
      showCbasToDispatch: false,
      assignedStewardCbaIds: [],
    })
    expect(crewCommittee.scope).toBe('ALL')
    expect(crewCommittee.isCommitteeMember).toBe(true)
    expect(crewCommittee.canBrowseAllCbas).toBe(true)
    expect(canAccessMasterContract(crewCommittee, 'cba-3')).toBe(true)

    const dispatchCommittee = evaluateCbaAccess({
      role: 'DISPATCHER',
      isCommitteeMember: true,
      showCbasToDispatch: false,
    })
    expect(dispatchCommittee.scope).toBe('ALL')
    expect(dispatchCommittee.canViewAnyCba).toBe(true)
  })

  it('allows Dispatchers full CBA access when showCbasToDispatch is true or omitted', () => {
    const decision = evaluateCbaAccess({
      role: 'DISPATCHER',
      showCbasToDispatch: true,
    })
    expect(decision.scope).toBe('ALL')
    expect(decision.canViewAnyCba).toBe(true)
    expect(decision.canBrowseAllCbas).toBe(true)
    expect(canAccessMasterContract(decision, 'cba-2')).toBe(true)
  })

  it('blocks Dispatchers when showCbasToDispatch is false', () => {
    const decision = evaluateCbaAccess({
      role: 'DISPATCHER',
      isCommitteeMember: false,
      showCbasToDispatch: false,
      assignedStewardCbaIds: ['cba-1'],
    })
    expect(decision.scope).toBe('NONE')
    expect(decision.canViewAnyCba).toBe(false)
    expect(decision.canBrowseAllCbas).toBe(false)
    expect(canAccessMasterContract(decision, 'cba-1')).toBe(false)
    expect(filterAllowedMasterContracts(SAMPLE_CBAS, decision)).toEqual([])
  })

  it('locks Stewards to only their 1 assigned show CBA and blocks other contracts', () => {
    const decision = evaluateCbaAccess({
      role: 'STEWARD',
      isCommitteeMember: false,
      showCbasToDispatch: true,
      assignedStewardCbaIds: ['cba-2', 'cba-2', '', null],
    })
    expect(decision.scope).toBe('STEWARD_ASSIGNED')
    expect(decision.canViewAnyCba).toBe(true)
    expect(decision.canBrowseAllCbas).toBe(false)
    expect(decision.allowedContractIds).toEqual(['cba-2'])
    expect(canAccessMasterContract(decision, 'cba-2')).toBe(true)
    expect(canAccessMasterContract(decision, 'cba-1')).toBe(false)
    expect(canAccessMasterContract(decision, null)).toBe(false)
    expect(filterAllowedMasterContracts(SAMPLE_CBAS, decision)).toEqual([
      { id: 'cba-2', title: 'Convention Center CBA' },
    ])
  })

  it('allows Stewards with multiple assigned show CBAs to switch only among those CBAs', () => {
    const decision = evaluateCbaAccess({
      role: 'CREW',
      assignedStewardCbaIds: ['cba-1', 'cba-3'],
    })
    expect(decision.scope).toBe('STEWARD_ASSIGNED')
    expect(decision.canBrowseAllCbas).toBe(false)
    expect(filterAllowedMasterContracts(SAMPLE_CBAS, decision).map((c) => c.id)).toEqual([
      'cba-1',
      'cba-3',
    ])
    expect(canAccessMasterContract(decision, 'cba-2')).toBe(false)
  })

  it('denies Stewards/Crew who have 0 assigned show CBAs when askCbaAccess is scoped', () => {
    const decision = evaluateCbaAccess({
      role: 'STEWARD',
      askCbaAccess: 'scoped',
      assignedStewardCbaIds: [],
    })
    expect(decision.scope).toBe('NONE')
    expect(decision.canViewAnyCba).toBe(false)
    expect(canAccessMasterContract(decision, 'cba-1')).toBe(false)
    expect(filterAllowedMasterContracts(SAMPLE_CBAS, decision)).toEqual([])
  })

  it('grants Crew access to Master CBAs when askCbaAccess is "all"', () => {
    const decision = evaluateCbaAccess({
      role: 'CREW',
      isCommitteeMember: false,
      askCbaAccess: 'all',
      assignedStewardCbaIds: [],
    })
    expect(decision.scope).toBe('ALL')
    expect(decision.canViewAnyCba).toBe(true)
    expect(decision.canBrowseAllCbas).toBe(true)
    expect(canAccessMasterContract(decision, 'cba-1')).toBe(true)
  })
})

describe('Steward slot helpers', () => {
  it('identifies Steward slot titles cleanly', () => {
    expect(isStewardSlotLabel('Job Steward')).toBe(true)
    expect(isStewardSlotLabel('Head Steward / Audio')).toBe(true)
    expect(isStewardSlotLabel('Audio A1')).toBe(false)
    expect(isStewardSlotLabel(null)).toBe(false)
  })

  it('filters out declined/cancelled assignment statuses', () => {
    expect(isActiveStewardAssignmentStatus('confirmed')).toBe(true)
    expect(isActiveStewardAssignmentStatus('accepted')).toBe(true)
    expect(isActiveStewardAssignmentStatus('offered')).toBe(true)
    expect(isActiveStewardAssignmentStatus('declined')).toBe(false)
    expect(isActiveStewardAssignmentStatus('cancelled')).toBe(false)
    expect(isActiveStewardAssignmentStatus('released')).toBe(false)
  })
})
