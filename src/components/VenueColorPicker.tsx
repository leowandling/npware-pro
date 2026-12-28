'use client'

export const DEFAULT_VENUE_COLOR = '#3b82f6'

export const VENUE_COLOR_SWATCHES = [
  { hex: '#3b82f6', label: 'Stage Blue' },
  { hex: '#06b6d4', label: 'Cyan Spot' },
  { hex: '#10b981', label: 'Emerald Rig' },
  { hex: '#f59e0b', label: 'Amber Gold' },
  { hex: '#f97316', label: 'Safety Orange' },
  { hex: '#ef4444', label: 'Cue Red' },
  { hex: '#ec4899', label: 'Magenta Gel' },
  { hex: '#8b5cf6', label: 'Violet Wash' },
  { hex: '#14b8a6', label: 'Teal Backstage' },
  { hex: '#eab308', label: 'House Yellow' },
] as const

export function normalizeHexColor(raw?: string | null, fallback = DEFAULT_VENUE_COLOR): string {
  const s = String(raw || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    const r = s[1]
    const g = s[2]
    const b = s[3]
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return fallback
}

export interface VenueColorPickerProps {
  value?: string | null
  onChange: (hex: string) => void
  compact?: boolean
  label?: string
}

export function VenueColorPicker({
  value,
  onChange,
  compact = false,
  label = 'Calendar Color',
}: VenueColorPickerProps) {
  const current = normalizeHexColor(value)

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? '4px' : '6px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span
          style={{ fontSize: compact ? '10px' : '11px', fontWeight: 600 }}
          className="text-slate-300"
        >
          {label}
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            fontSize: '10px',
            padding: '1px 6px',
          }}
          className="rounded border border-slate-700 bg-slate-900 font-mono font-semibold uppercase text-slate-200"
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '9999px',
              backgroundColor: current,
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          {current}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: compact ? '5px' : '6px',
        }}
      >
        {VENUE_COLOR_SWATCHES.map((swatch) => {
          const selected = current === swatch.hex
          return (
            <button
              key={swatch.hex}
              type="button"
              title={`${swatch.label} (${swatch.hex.toUpperCase()})`}
              aria-label={`Select ${swatch.label}`}
              aria-pressed={selected}
              onClick={() => onChange(swatch.hex)}
              style={{
                width: compact ? '18px' : '22px',
                height: compact ? '18px' : '22px',
                borderRadius: '9999px',
                backgroundColor: swatch.hex,
                border: selected ? '2px solid #ffffff' : '1.5px solid rgba(148, 163, 184, 0.45)',
                boxShadow: selected ? '0 0 0 2px rgba(6, 182, 212, 0.85)' : 'none',
                cursor: 'pointer',
                padding: 0,
                flexShrink: 0,
              }}
            />
          )
        })}

        <label
          title="Pick custom color"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            cursor: 'pointer',
            marginLeft: '2px',
          }}
          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-cyan-400"
        >
          <input
            type="color"
            value={current}
            onChange={(e) => onChange(normalizeHexColor(e.target.value))}
            aria-label="Custom venue color"
            style={{
              width: compact ? '16px' : '20px',
              height: compact ? '16px' : '20px',
              padding: 0,
              border: 0,
              background: 'transparent',
              cursor: 'pointer',
            }}
          />
          <span>Custom</span>
        </label>
      </div>
    </div>
  )
}
