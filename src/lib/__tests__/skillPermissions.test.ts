import { describe, expect, it } from 'vitest'
import {
  applySelfEditToggle,
  applySkillEditLevelSelection,
  canUserEditEmployeeSkills,
  normalizeSkillEditSettings,
} from '@/lib/skillPermissions'

describe('skillPermissions', () => {
  it('defaults safely to admin_only with self-edit disabled', () => {
    expect(normalizeSkillEditSettings(null)).toEqual({
      allow_employee_skill_self_edit: false,
      skill_edit_level: 'admin_only',
    })
  })

  it('syncs the self-edit switch with the 4-tier selector', () => {
    expect(applySelfEditToggle(true, 'admin_dispatch')).toEqual({
      allow_employee_skill_self_edit: true,
      skill_edit_level: 'all_users',
    })
    expect(applySelfEditToggle(false, 'admin_dispatch')).toEqual({
      allow_employee_skill_self_edit: false,
      skill_edit_level: 'admin_dispatch',
    })
    expect(applySelfEditToggle(false, 'admin_only')).toEqual({
      allow_employee_skill_self_edit: false,
      skill_edit_level: 'admin_only',
    })
    expect(applySkillEditLevelSelection('all_users')).toEqual({
      allow_employee_skill_self_edit: true,
      skill_edit_level: 'all_users',
    })
    expect(applySkillEditLevelSelection('admin_dispatch_steward')).toEqual({
      allow_employee_skill_self_edit: false,
      skill_edit_level: 'admin_dispatch_steward',
    })
  })

  it('enforces role permissions across all 4 tiers and restricts crew to their own skills', () => {
    const adminOnly = applySkillEditLevelSelection('admin_only')
    expect(
      canUserEditEmployeeSkills({
        role: 'ADMIN',
        currentUserCrewId: 'u-admin',
        targetEmployeeId: 'u-crew-1',
        settings: adminOnly,
      })
    ).toBe(true)
    expect(
      canUserEditEmployeeSkills({
        role: 'DISPATCHER',
        currentUserCrewId: 'u-disp',
        targetEmployeeId: 'u-crew-1',
        settings: adminOnly,
      })
    ).toBe(false)
    expect(
      canUserEditEmployeeSkills({
        role: 'STEWARD',
        currentUserCrewId: 'u-stew',
        targetEmployeeId: 'u-crew-1',
        settings: adminOnly,
      })
    ).toBe(false)
    expect(
      canUserEditEmployeeSkills({
        role: 'CREW',
        currentUserCrewId: 'u-crew-1',
        targetEmployeeId: 'u-crew-1',
        settings: adminOnly,
      })
    ).toBe(false)

    const adminDispatch = applySkillEditLevelSelection('admin_dispatch')
    expect(
      canUserEditEmployeeSkills({
        role: 'DISPATCHER',
        currentUserCrewId: 'u-disp',
        targetEmployeeId: 'u-crew-1',
        settings: adminDispatch,
      })
    ).toBe(true)
    expect(
      canUserEditEmployeeSkills({
        role: 'STEWARD',
        currentUserCrewId: 'u-stew',
        targetEmployeeId: 'u-crew-1',
        settings: adminDispatch,
      })
    ).toBe(false)

    const adminDispatchSteward = applySkillEditLevelSelection('admin_dispatch_steward')
    expect(
      canUserEditEmployeeSkills({
        role: 'STEWARD',
        currentUserCrewId: 'u-stew',
        targetEmployeeId: 'u-crew-1',
        settings: adminDispatchSteward,
      })
    ).toBe(true)
    expect(
      canUserEditEmployeeSkills({
        role: 'CREW',
        currentUserCrewId: 'u-crew-1',
        targetEmployeeId: 'u-crew-1',
        settings: adminDispatchSteward,
      })
    ).toBe(false)

    const allUsers = applySkillEditLevelSelection('all_users')
    // Crew can edit OWN skills
    expect(
      canUserEditEmployeeSkills({
        role: 'CREW',
        currentUserCrewId: 'u-crew-1',
        targetEmployeeId: 'u-crew-1',
        settings: allUsers,
      })
    ).toBe(true)
    // Crew CANNOT edit another employee's skills
    expect(
      canUserEditEmployeeSkills({
        role: 'CREW',
        currentUserCrewId: 'u-crew-1',
        targetEmployeeId: 'u-crew-2',
        settings: allUsers,
      })
    ).toBe(false)
    // Staff retain editing access under all_users
    expect(
      canUserEditEmployeeSkills({
        role: 'DISPATCHER',
        currentUserCrewId: 'u-disp',
        targetEmployeeId: 'u-crew-2',
        settings: allUsers,
      })
    ).toBe(true)
  })
})
