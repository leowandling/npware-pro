'use client'

import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'
import { VenueEditorForm } from '@/components/forms/VenueEditorForm'
import type { VenueMapRecord } from '@/components/VenueMapField'

export interface VenueEditModalProps {
  venueId?: string | number | null
  venue?: VenueMapRecord | null
  isOpen: boolean
  canEdit?: boolean
  onClose: () => void
  onSaved: (updatedVenue: VenueMapRecord) => void
}

/**
 * Thin SlideOverDrawer wrapper around standalone `VenueEditorForm`.
 */
export function VenueEditModal({
  venueId,
  venue,
  isOpen,
  canEdit = true,
  onClose,
  onSaved,
}: VenueEditModalProps) {
  const resolvedId = String(venueId ?? venue?.id ?? '').trim()

  return (
    <SlideOverDrawer
      open={Boolean(isOpen && resolvedId)}
      onClose={onClose}
      ariaLabel="Edit Venue Details"
      size="md"
      zIndex={9999}
      hideHeader
      bodyClassName="p-0"
      accentBorderClassName="border-amber-500/60"
    >
      <VenueEditorForm
        key={resolvedId}
        mode="edit"
        venueId={resolvedId}
        initialVenue={venue}
        canEdit={canEdit}
        onSave={(updated) => {
          onSaved(updated)
          onClose()
        }}
        onCancel={onClose}
      />
    </SlideOverDrawer>
  )
}
