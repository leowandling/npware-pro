'use client'

import { useState } from 'react'
import {
  EmployeeEditorForm,
  type EmployeeEditorRecord,
  type EmployeeSkillOption,
} from '@/components/forms/EmployeeEditorForm'
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'
import { formatDbError } from '@/lib/friendlyErrors'
import { appAlert } from '@/components/AppDialogHost'

export type { EmployeeEditorRecord, EmployeeSkillOption }

function clearCrewSessionCaches() {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem('np_crew_v3')
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i)
      if (k && (k.startsWith('np_dispatch_snap_') || k.startsWith('np_steward_snap_') || k.startsWith('np_crew'))) {
        window.sessionStorage.removeItem(k)
      }
    }
  } catch {}
}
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
  const [saveErr, setSaveErr] = useState<string | null>(null)

  const sanitizedEmp = {
    ...emp,
    email: emp.email && typeof emp.email === 'string' && emp.email.trim() ? emp.email.trim() : null,
  }
  if ('full_name' in sanitizedEmp) {
    delete (sanitizedEmp as any).full_name
  }

  async function handleSaved() {
    setSaveErr(null)
    clearCrewSessionCaches()
    onSaved()
  }

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-cyan-500/50 bg-[#0F172A] p-4">
      {saveErr && (
        <div className="rounded border border-rose-500/60 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
          {saveErr}
        </div>
      )}
      <EmployeeEditorForm
        emp={sanitizedEmp}
        allSkills={allSkills}
        assignedSkillIds={assignedSkillIds}
        canEdit={canEdit}
        canViewRates={canViewRates}
        showHeader
        onSave={handleSaved}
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
  const sanitizedEmp = emp ? {
    ...emp,
    email: emp.email && typeof emp.email === 'string' && emp.email.trim() ? emp.email.trim() : null,
  } : null
  if (sanitizedEmp && 'full_name' in sanitizedEmp) {
    delete (sanitizedEmp as any).full_name
  }

  return (
    <SlideOverDrawer
      open={Boolean(open && sanitizedEmp)}
      onClose={onClose}
      title={sanitizedEmp ? `Edit Employee: ${sanitizedEmp.last_name || ''}, ${sanitizedEmp.first_name || ''}` : 'Edit Employee'}
      size="4xl"
      accentBorderClassName="border-cyan-500/50"
    >
      {sanitizedEmp && (
        <EmployeeEditorForm
          key={String(sanitizedEmp.id)}
          emp={sanitizedEmp}
          allSkills={allSkills}
          assignedSkillIds={assignedSkillIds}
          canEdit={canEdit}
          canViewRates={canViewRates}
          showHeader={false}
          onSave={() => {
            clearCrewSessionCaches()
            onSaved()
            onClose()
          }}
          onCancel={onClose}
        />
      )}
    </SlideOverDrawer>
  )
}
