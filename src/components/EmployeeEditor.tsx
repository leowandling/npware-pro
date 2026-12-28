'use client'

import {
  EmployeeEditorForm,
  type EmployeeEditorRecord,
  type EmployeeSkillOption,
} from '@/components/forms/EmployeeEditorForm'
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'

export type { EmployeeEditorRecord, EmployeeSkillOption }

export interface EmployeeEditorProps {
  emp: EmployeeEditorRecord
  allSkills: EmployeeSkillOption[]
  assignedSkillIds: Array<string | number>
  canEdit?: boolean
  canViewRates?: boolean
  onClose: () => void
  onSaved: () => void
}

/**
 * Inline Employee Editor card container (used inside `EmployeeCard` on `/crew`).
 */
export function EmployeeEditor({
  emp,
  allSkills,
  assignedSkillIds,
  canEdit,
  canViewRates,
  onClose,
  onSaved,
}: EmployeeEditorProps) {
  return (
    <div className="mt-2 rounded-lg border border-cyan-500/50 bg-[#0F172A] p-4">
      <EmployeeEditorForm
        emp={emp}
        allSkills={allSkills}
        assignedSkillIds={assignedSkillIds}
        canEdit={canEdit}
        canViewRates={canViewRates}
        showHeader
        onSave={onSaved}
        onCancel={onClose}
      />
    </div>
  )
}

export interface EmployeeEditorDrawerProps {
  open: boolean
  emp: EmployeeEditorRecord | null
  allSkills: EmployeeSkillOption[]
  assignedSkillIds: Array<string | number>
  canEdit?: boolean
  canViewRates?: boolean
  onClose: () => void
  onSaved: () => void
}

/**
 * Thin SlideOverDrawer wrapper around standalone `EmployeeEditorForm` for popup triggers.
 */
export function EmployeeEditorDrawer({
  open,
  emp,
  allSkills,
  assignedSkillIds,
  canEdit,
  canViewRates,
  onClose,
  onSaved,
}: EmployeeEditorDrawerProps) {
  return (
    <SlideOverDrawer
      open={Boolean(open && emp)}
      onClose={onClose}
      title={emp ? `Edit Employee: ${emp.last_name || ''}, ${emp.first_name || ''}` : 'Edit Employee'}
      size="4xl"
      accentBorderClassName="border-cyan-500/50"
    >
      {emp && (
        <EmployeeEditorForm
          key={String(emp.id)}
          emp={emp}
          allSkills={allSkills}
          assignedSkillIds={assignedSkillIds}
          canEdit={canEdit}
          canViewRates={canViewRates}
          showHeader={false}
          onSave={() => {
            onSaved()
            onClose()
          }}
          onCancel={onClose}
        />
      )}
    </SlideOverDrawer>
  )
}
