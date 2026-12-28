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

export function DispatchFilterDrawer({ open, venues, employers, stewards, venueId, setVenueId, employerId, setEmployerId, stewardId, setStewardId, onClear }: DispatchFilterDrawerProps) {
  if (!open) return null
  return (
    <div className="grid grid-cols-1 gap-2.5 rounded border border-cyan-500/40 bg-slate-900 p-3 text-xs md:grid-cols-4">
      <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white">
        <option value="">All Venues</option>
        {venues.map((v) => <option key={v.id} value={v.id}>{v.venue_name || v.company}</option>)}
      </select>
      <select value={employerId} onChange={(e) => setEmployerId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white">
        <option value="">All Employers</option>
        {employers.map((emp) => <option key={emp.id} value={emp.id}>{emp.legal_name || emp.company_name || emp.name}</option>)}
      </select>
      <select value={stewardId} onChange={(e) => setStewardId(e.target.value)} className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white">
        <option value="">All Stewards</option>
        {stewards.map((st) => <option key={st.id} value={st.id}>{st.last_name || ''}, {st.first_name || ''}</option>)}
      </select>
      <button type="button" onClick={onClear} className="rounded bg-slate-700 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-600">Reset Filters</button>
    </div>
  )
}
