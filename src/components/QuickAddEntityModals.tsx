'use client'

import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'
import { EmployerEditorForm } from '@/components/forms/EmployerEditorForm'
import { VenueEditorForm, type VenueEmployerOption } from '@/components/forms/VenueEditorForm'

export function QuickAddEmployerModal({
  open,
  canEdit = true,
  onClose,
  onCreated,
}: {
  open: boolean
  canEdit?: boolean
  onClose: () => void
  onCreated: (emp: Record<string, unknown>) => void
}) {
  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="+ Quick Add Employer"
      ariaLabel="Quick Add Employer"
      size="md"
      zIndex={9999}
      accentBorderClassName="border-cyan-500/50"
    >
      <EmployerEditorForm
        canEdit={canEdit}
        onSave={(created) => {
          onCreated(created)
          onClose()
        }}
        onCancel={onClose}
      />
    </SlideOverDrawer>
  )
}

export function QuickAddVenueModal({
  open,
  employers,
  defaultEmployerId,
  canEdit = true,
  onClose,
  onCreated,
}: {
  open: boolean
  employers: VenueEmployerOption[]
  defaultEmployerId?: string
  canEdit?: boolean
  onClose: () => void
  onCreated: (ven: Record<string, unknown>) => void
}) {
  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      ariaLabel="Quick Add Venue"
      size="md"
      zIndex={9999}
      hideHeader
      bodyClassName="p-0"
      accentBorderClassName="border-amber-500/60"
    >
      <VenueEditorForm
        mode="create"
        employers={employers}
        defaultEmployerId={defaultEmployerId}
        canEdit={canEdit}
        onSave={(created) => {
          onCreated(created as unknown as Record<string, unknown>)
          onClose()
        }}
        onCancel={onClose}
      />
    </SlideOverDrawer>
  )
}
