'use client'

import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'
import {
  JobDetailsForm,
  type QuickPreviewCallLine,
  type QuickPreviewShow,
} from '@/components/forms/JobDetailsForm'
import type { VenueMapRecord } from '@/components/VenueMapField'

export type { QuickPreviewCallLine, QuickPreviewShow }

export interface JobQuickPreviewModalProps {
  show: QuickPreviewShow | null
  venue?: VenueMapRecord | null
  venueNameFallback?: string | null
  employerName?: string | null
  stewardName?: string | null
  headcount?: { conf: number; off: number; need: number } | null
  highlightCall?: QuickPreviewCallLine | null
  canEdit?: boolean
  canViewRates?: boolean
  initialEditing?: boolean
  onVenueUpdated?: (updatedVenue: VenueMapRecord) => void
  onShowUpdated?: (
    updatedShow: Partial<QuickPreviewShow> & { id: string },
    meta?: { venue?: VenueMapRecord | null }
  ) => void
  onClose: () => void
}

/**
 * Thin SlideOverDrawer wrapper around standalone `JobDetailsForm`.
 * Preserves full backwards compatibility for `/jobs`, `/dispatch`, and `/calendar` triggers.
 */
export function JobQuickPreviewModal({
  show,
  venue,
  venueNameFallback,
  employerName,
  stewardName,
  headcount,
  highlightCall,
  canEdit = true,
  canViewRates = true,
  initialEditing,
  onVenueUpdated,
  onShowUpdated,
  onClose,
}: JobQuickPreviewModalProps) {
  return (
    <SlideOverDrawer
      open={Boolean(show)}
      onClose={onClose}
      ariaLabel={show ? `Job Details: ${show.project_name}` : 'Job Details'}
      size="2xl"
      zIndex={9990}
      hideHeader
      bodyClassName="p-0"
      accentBorderClassName="border-cyan-500/50"
    >
      {show && (
        <JobDetailsForm
          key={String(show.id)}
          show={show}
          venue={venue}
          venueNameFallback={venueNameFallback}
          employerName={employerName}
          stewardName={stewardName}
          headcount={headcount}
          highlightCall={highlightCall}
          canEdit={canEdit}
          canViewRates={canViewRates}
          initialEditing={initialEditing ?? canEdit}
          onVenueUpdated={onVenueUpdated}
          onSave={onShowUpdated}
          onCancel={onClose}
        />
      )}
    </SlideOverDrawer>
  )
}
