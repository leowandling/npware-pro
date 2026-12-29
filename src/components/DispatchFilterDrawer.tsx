'use client'

interface VenueOption {
  id: string | number
  venue_name?: string | null
  company?: string | null
}

interface EmployerOption {
  id: string | number
  legal_name?: string | null
  company_name?: string | null
  name?: string | null
}

interface StewardOption {
  id: string | number
  first_name?: string | null
  last_name?: string | null
}

export interface DispatchFilterDrawerProps {
  open: boolean
  venues: VenueOption[]
  employers: EmployerOption[]
  stewards: StewardOption[]
  venueId: string
  setVenueId: (id: string) => void
  employerId: string
  setEmployerId: (id: string) => void
  stewardId: string
  setStewardId: (id: string) => void
  onClear: () => void
}

function formatStewardLabel(st: StewardOption): string {
  const parts = [st.last_name, st.first_name].map((s) => (s || '').trim()).filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : String(st.id)
}

export function DispatchFilterDrawer({ open, venues, employers, stewards, venueId, setVenueId, employerId, setEmployerId, stewardId, setStewardId, onClear }: DispatchFilterDrawerProps) {
  if (!open) return null
  const hasVenue = !venueId || venues.some((v) => String(v.id) === venueId)
  const hasEmployer = !employerId || employers.some((emp) => String(emp.id) === employerId)
  const hasSteward = !stewardId || stewards.some((st) => String(st.id) === stewardId)

  return (
    <div className="grid grid-cols-1 gap-2.5 rounded border border-cyan-500/40 bg-slate-900 p-3 text-xs md:grid-cols-4">
      <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white">
        <option value="">All Venues</option>
        {!hasVenue && <option value={venueId}>Selected Venue (Inactive)</option>}
        {venues.map((v) => <option key={String(v.id)} value={String(v.id)}>{v.venue_name || v.company || String(v.id)}</option>)}
      </select>
      <select value={employerId} onChange={(e) => setEmployerId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white">
        <option value="">All Employers</option>
        {!hasEmployer && <option value={employerId}>Selected Employer (Inactive)</option>}
        {employers.map((emp) => <option key={String(emp.id)} value={String(emp.id)}>{emp.legal_name || emp.company_name || emp.name || String(emp.id)}</option>)}
      </select>
      <select value={stewardId} onChange={(e) => setStewardId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white">
        <option value="">All Stewards</option>
        {!hasSteward && <option value={stewardId}>Selected Steward (Inactive)</option>}
        {stewards.map((st) => <option key={String(st.id)} value={String(st.id)}>{formatStewardLabel(st)}</option>)}
      </select>
      <button type="button" onClick={onClear} className="rounded bg-slate-700 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-600">Reset Filters</button>
    </div>
  )
}