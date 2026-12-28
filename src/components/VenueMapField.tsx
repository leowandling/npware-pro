'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ExternalLink,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pencil,
  X,
} from 'lucide-react'

interface GoogleLatLng {
  lat: () => number
  lng: () => number
}

interface GooglePlaceResult {
  formatted_address?: string
  url?: string
  geometry?: {
    location?: GoogleLatLng
  }
}

interface GoogleAutocompleteInstance {
  addListener: (event: string, cb: () => void) => { remove: () => void }
  getPlace: () => GooglePlaceResult
}

interface GoogleMarkerInstance {
  setPosition: (pos: { lat: number; lng: number }) => void
  addListener: (event: string, cb: (ev: { latLng?: GoogleLatLng }) => void) => { remove: () => void }
}

interface GoogleMapInstance {
  setCenter: (pos: { lat: number; lng: number }) => void
}

interface GoogleMapsNamespace {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapInstance
    Marker: new (opts: Record<string, unknown>) => GoogleMarkerInstance
    places?: {
      Autocomplete: new (
        input: HTMLInputElement,
        opts?: Record<string, unknown>
      ) => GoogleAutocompleteInstance
    }
  }
}

declare global {
  interface Window {
    google?: GoogleMapsNamespace
  }
}

let googleMapsLoaderPromise: Promise<boolean> | null = null

function loadGoogleMapsPlaces(apiKey: string): Promise<boolean> {
  if (typeof window === 'undefined' || !apiKey) return Promise.resolve(false)
  if (window.google?.maps?.places) return Promise.resolve(true)
  if (googleMapsLoaderPromise) return googleMapsLoaderPromise

  googleMapsLoaderPromise = new Promise<boolean>((resolve) => {
    if (!document.querySelector('style[data-npware-pac-z="true"]')) {
      const styleEl = document.createElement('style')
      styleEl.dataset.npwarePacZ = 'true'
      styleEl.textContent = '.pac-container { z-index: 10050 !important; }'
      document.head.appendChild(styleEl)
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-npware-gmaps="true"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.google?.maps?.places)), { once: true })
      existing.addEventListener('error', () => resolve(false), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`
    script.async = true
    script.defer = true
    script.dataset.npwareGmaps = 'true'
    script.onload = () => resolve(Boolean(window.google?.maps?.places))
    script.onerror = () => resolve(false)
    document.head.appendChild(script)
  })
  return googleMapsLoaderPromise
}

export function parseCoord(v?: number | string | null): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function buildGoogleMapsLinks(params: {
  venueName?: string | null
  address?: string | null
  latitude?: number | string | null
  longitude?: number | string | null
  mapUrl?: string | null
}): { hasLocation: boolean; externalUrl: string; embedUrl: string; queryLabel: string } {
  const lat = parseCoord(params.latitude)
  const lng = parseCoord(params.longitude)
  const addr = String(params.address || '').trim()
  const name = String(params.venueName || '').trim()
  const rawUrl = String(params.mapUrl || '').trim()
  const validCustomUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : ''

  const coordQuery = lat !== null && lng !== null ? `${lat},${lng}` : ''
  const textQuery = addr || name
  const query = coordQuery || textQuery

  if (!query && !validCustomUrl) {
    return { hasLocation: false, externalUrl: '', embedUrl: '', queryLabel: '' }
  }

  const encoded = encodeURIComponent(query || textQuery)
  const externalUrl = validCustomUrl || `https://www.google.com/maps/search/?api=1&query=${encoded}`
  const embedUrl = query
    ? `https://maps.google.com/maps?q=${encoded}&t=&z=15&ie=UTF8&iwloc=&output=embed`
    : ''

  return {
    hasLocation: Boolean(query || validCustomUrl),
    externalUrl,
    embedUrl,
    queryLabel: coordQuery ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : textQuery,
  }
}

export interface VenueMapPatch {
  address?: string
  latitude?: number | null
  longitude?: number | null
  map_url?: string | null
}

export interface VenueAddressAutocompleteInputProps {
  value: string
  onChange: (patch: VenueMapPatch) => void
  placeholder?: string
  className?: string
  style?: React.CSSProperties
}

export function VenueAddressAutocompleteInput({
  value,
  onChange,
  placeholder,
  className,
  style,
}: VenueAddressAutocompleteInputProps) {
  const apiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim()
  const inputRef = useRef<HTMLInputElement>(null)
  const onChangeRef = useRef(onChange)
  const [placesReady, setPlacesReady] = useState(false)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    if (!apiKey) return
    let active = true
    void loadGoogleMapsPlaces(apiKey).then((ok) => {
      if (active) setPlacesReady(ok)
    })
    return () => {
      active = false
    }
  }, [apiKey])

  useEffect(() => {
    if (!placesReady || !inputRef.current || !window.google?.maps?.places) return
    const ac = new window.google.maps.places.Autocomplete(inputRef.current, {
      fields: ['formatted_address', 'geometry', 'url', 'name'],
    })
    const listener = ac.addListener('place_changed', () => {
      const place = ac.getPlace()
      const loc = place.geometry?.location
      const nextLat = loc ? Number(loc.lat().toFixed(6)) : null
      const nextLng = loc ? Number(loc.lng().toFixed(6)) : null
      const nextAddr = place.formatted_address || inputRef.current?.value || ''
      const nextUrl =
        place.url ||
        (nextLat !== null && nextLng !== null
          ? `https://www.google.com/maps/search/?api=1&query=${nextLat},${nextLng}`
          : null)
      onChangeRef.current({
        address: nextAddr,
        latitude: nextLat,
        longitude: nextLng,
        map_url: nextUrl,
      })
    })
    return () => {
      listener?.remove?.()
    }
  }, [placesReady])

  return (
    <input
      ref={inputRef}
      value={value}
      onChange={(e) => {
        const nextVal = e.target.value
        if (!nextVal.trim()) {
          onChange({ address: nextVal, latitude: null, longitude: null, map_url: null })
        } else {
          onChange({ address: nextVal })
        }
      }}
      placeholder={
        placeholder ||
        (placesReady
          ? 'Street address (Places Autocomplete)...'
          : 'Street Address, City, State ZIP')
      }
      style={style}
      className={
        className ||
        'w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none'
      }
    />
  )
}

export interface VenueModalMapBannerProps {
  title: string
  venueName?: string | null
  address?: string | null
  latitude?: number | string | null
  longitude?: number | string | null
  mapUrl?: string | null
  onClose: () => void
}

export function VenueModalMapBanner({
  title,
  venueName,
  address,
  latitude,
  longitude,
  mapUrl,
  onClose,
}: VenueModalMapBannerProps) {
  const latNum = parseCoord(latitude)
  const lngNum = parseCoord(longitude)
  const trimmedAddress = String(address || '').trim()
  const rawQuery =
    latNum !== null && lngNum !== null ? `${latNum},${lngNum}` : trimmedAddress

  const [debouncedQuery, setDebouncedQuery] = useState(rawQuery)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(rawQuery), 300)
    return () => clearTimeout(t)
  }, [rawQuery])

  const hasAddressOrPin = Boolean(trimmedAddress || (latNum !== null && lngNum !== null))

  const links = useMemo(
    () =>
      buildGoogleMapsLinks({
        venueName,
        address: debouncedQuery || trimmedAddress,
        latitude: latNum,
        longitude: lngNum,
        mapUrl,
      }),
    [venueName, debouncedQuery, trimmedAddress, latNum, lngNum, mapUrl]
  )

  const closeBtnStyle: React.CSSProperties = {
    width: '28px',
    height: '28px',
    borderRadius: '9999px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    color: '#ffffff',
    border: '1.5px solid rgba(226, 232, 240, 0.85)',
    cursor: 'pointer',
    flexShrink: 0,
  }

  if (hasAddressOrPin && links.embedUrl) {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '72px',
          flexShrink: 0,
          overflow: 'hidden',
          backgroundColor: '#0f172a',
          borderBottom: '1px solid #334155',
        }}
      >
        <iframe
          title={`Google Map thumbnail for ${venueName || trimmedAddress || title}`}
          src={links.embedUrl}
          loading="lazy"
          tabIndex={-1}
          referrerPolicy="no-referrer-when-downgrade"
          style={{ width: '100%', height: '72px', border: 0, display: 'block' }}
        />

        {links.externalUrl && (
          <a
            href={links.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              position: 'absolute',
              left: '8px',
              bottom: '6px',
              zIndex: 20,
              backgroundColor: 'rgba(11, 18, 32, 0.88)',
              border: '1px solid rgba(52, 211, 153, 0.55)',
              color: '#a7f3d0',
              fontSize: '10px',
              fontWeight: 700,
              lineHeight: 1.1,
              padding: '3px 7px',
              borderRadius: '9999px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
            }}
            className="shadow-md transition hover:bg-emerald-950"
          >
            <span>Open in Google Maps ↗</span>
          </a>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          style={{
            ...closeBtnStyle,
            position: 'absolute',
            top: '6px',
            right: '6px',
            zIndex: 25,
          }}
          className="shadow-md transition hover:border-rose-300 hover:bg-rose-600"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }

  return (
    <div
      style={{
        height: '44px',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        padding: '0 12px',
        backgroundColor: '#0B1220',
        borderBottom: '1px solid #334155',
      }}
    >
      <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-amber-300">
        <MapPin className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{title}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close modal"
        style={closeBtnStyle}
        className="transition hover:border-rose-300 hover:bg-rose-600"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export interface VenueMapFieldProps {
  venueName?: string
  address: string
  latitude?: number | string | null
  longitude?: number | string | null
  mapUrl?: string | null
  onChange: (patch: VenueMapPatch) => void
  compact?: boolean
  inModal?: boolean
}

export function VenueMapField({
  venueName,
  address,
  latitude,
  longitude,
  mapUrl,
  onChange,
  compact = false,
  inModal = false,
}: VenueMapFieldProps) {
  const apiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim()
  const inputRef = useRef<HTMLInputElement>(null)
  const mapCanvasRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<GoogleMapInstance | null>(null)
  const markerInstanceRef = useRef<GoogleMarkerInstance | null>(null)
  const onChangeRef = useRef(onChange)

  const [placesReady, setPlacesReady] = useState(false)
  const [showCoords, setShowCoords] = useState(false)
  const [debouncedQuery, setDebouncedQuery] = useState('')

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const latNum = parseCoord(latitude)
  const lngNum = parseCoord(longitude)

  // Load Google Places Autocomplete when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured
  useEffect(() => {
    if (!apiKey) return
    let active = true
    void loadGoogleMapsPlaces(apiKey).then((ok) => {
      if (active) setPlacesReady(ok)
    })
    return () => {
      active = false
    }
  }, [apiKey])

  // Bind Places Autocomplete to the address input
  useEffect(() => {
    if (!placesReady || !inputRef.current || !window.google?.maps?.places) return
    const ac = new window.google.maps.places.Autocomplete(inputRef.current, {
      fields: ['formatted_address', 'geometry', 'url', 'name'],
    })
    const listener = ac.addListener('place_changed', () => {
      const place = ac.getPlace()
      const loc = place.geometry?.location
      const nextLat = loc ? Number(loc.lat().toFixed(6)) : null
      const nextLng = loc ? Number(loc.lng().toFixed(6)) : null
      const nextAddr = place.formatted_address || inputRef.current?.value || ''
      const nextUrl =
        place.url ||
        (nextLat !== null && nextLng !== null
          ? `https://www.google.com/maps/search/?api=1&query=${nextLat},${nextLng}`
          : null)
      onChangeRef.current({
        address: nextAddr,
        latitude: nextLat,
        longitude: nextLng,
        map_url: nextUrl,
      })
    })
    return () => {
      listener?.remove?.()
    }
  }, [placesReady])

  // Render interactive Google Map pin when API key is active and coordinates are available
  useEffect(() => {
    if (!placesReady || latNum === null || lngNum === null || !mapCanvasRef.current || !window.google?.maps) {
      mapInstanceRef.current = null
      markerInstanceRef.current = null
      return
    }
    const pos = { lat: latNum, lng: lngNum }
    if (!mapInstanceRef.current) {
      const map = new window.google.maps.Map(mapCanvasRef.current, {
        center: pos,
        zoom: 15,
        mapTypeControl: false,
        streetViewControl: false,
      })
      const marker = new window.google.maps.Marker({
        position: pos,
        map,
        draggable: true,
        title: venueName || address || 'Venue Pin',
      })
      marker.addListener('dragend', (ev) => {
        if (!ev.latLng) return
        const nextLat = Number(ev.latLng.lat().toFixed(6))
        const nextLng = Number(ev.latLng.lng().toFixed(6))
        onChangeRef.current({
          latitude: nextLat,
          longitude: nextLng,
          map_url: `https://www.google.com/maps/search/?api=1&query=${nextLat},${nextLng}`,
        })
      })
      mapInstanceRef.current = map
      markerInstanceRef.current = marker
    } else {
      mapInstanceRef.current.setCenter(pos)
      markerInstanceRef.current?.setPosition(pos)
    }
  }, [placesReady, latNum, lngNum, venueName, address])

  // Debounce fallback iframe query so typing doesn't flicker the embed
  const rawQuery = useMemo(() => {
    if (latNum !== null && lngNum !== null) return `${latNum},${lngNum}`
    return address.trim()
  }, [address, latNum, lngNum])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(rawQuery), 350)
    return () => clearTimeout(t)
  }, [rawQuery])

  const links = useMemo(
    () =>
      buildGoogleMapsLinks({
        venueName,
        address: debouncedQuery || address,
        latitude: latNum,
        longitude: lngNum,
        mapUrl,
      }),
    [venueName, debouncedQuery, address, latNum, lngNum, mapUrl]
  )

  const useInteractiveJsMap = placesReady && latNum !== null && lngNum !== null
  const forceCompactMap = compact || inModal
  const mapHeightPx = forceCompactMap ? '80px' : '112px'

  return (
    <div className="space-y-2 rounded-lg border border-slate-700/90 bg-slate-950/60 p-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300">
          <MapPin className="h-3 w-3 shrink-0" />
          <span>Address &amp; Map</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCoords((v) => !v)}
            className="text-[10px] font-semibold text-slate-400 hover:text-cyan-300"
          >
            {showCoords ? 'Hide Pin' : 'Pin / URL'}
          </button>
          {links.hasLocation && (
            <a
              href={links.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900"
            >
              <ExternalLink className="h-2.5 w-2.5" />
              Google Maps
            </a>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        value={address}
        onChange={(e) => onChange({ address: e.target.value })}
        placeholder={
          placesReady
            ? 'Street address (Places Autocomplete)...'
            : 'Street Address, City, State ZIP'
        }
        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
      />

      {showCoords && (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <input
            type="number"
            step="any"
            value={latitude ?? ''}
            onChange={(e) =>
              onChange({ latitude: e.target.value === '' ? null : Number(e.target.value) })
            }
            placeholder="Latitude"
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white"
          />
          <input
            type="number"
            step="any"
            value={longitude ?? ''}
            onChange={(e) =>
              onChange({ longitude: e.target.value === '' ? null : Number(e.target.value) })
            }
            placeholder="Longitude"
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-white"
          />
          <input
            type="url"
            value={mapUrl ?? ''}
            onChange={(e) => onChange({ map_url: e.target.value || null })}
            placeholder="Custom Maps URL"
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
          />
        </div>
      )}

      {useInteractiveJsMap ? (
        <div className="space-y-1">
          <div
            style={{
              width: '100%',
              height: mapHeightPx,
              maxHeight: mapHeightPx,
              overflow: 'hidden',
              borderRadius: '8px',
              position: 'relative',
              zIndex: 0,
            }}
            className="border border-slate-700 bg-slate-900"
          >
            <div
              ref={mapCanvasRef}
              style={{ width: '100%', height: mapHeightPx }}
              className="pointer-events-auto"
            />
          </div>
          <div className="text-[10px] text-slate-400">
            Pin: {latNum.toFixed(5)}, {lngNum.toFixed(5)}
          </div>
        </div>
      ) : debouncedQuery && links.embedUrl ? (
        <div
          style={{
            width: '100%',
            height: mapHeightPx,
            maxHeight: mapHeightPx,
            overflow: 'hidden',
            borderRadius: '8px',
            position: 'relative',
            zIndex: 0,
          }}
          className="border border-slate-700 bg-slate-900"
        >
          <iframe
            title={`Google Map thumbnail for ${venueName || debouncedQuery}`}
            src={links.embedUrl}
            loading="lazy"
            tabIndex={-1}
            referrerPolicy="no-referrer-when-downgrade"
            style={{
              width: '100%',
              height: mapHeightPx,
              border: 0,
              display: 'block',
            }}
            className="pointer-events-auto"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-800 bg-slate-900/50 px-2.5 py-1.5 text-[11px] text-slate-400">
          <Navigation className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>Enter an address to show the Google Map thumbnail.</span>
        </div>
      )}
    </div>
  )
}

export interface VenueMapPreviewCardProps {
  venueName?: string | null
  address?: string | null
  latitude?: number | string | null
  longitude?: number | string | null
  mapUrl?: string | null
}

export function VenueMapPreviewCard({
  venueName,
  address,
  latitude,
  longitude,
  mapUrl,
}: VenueMapPreviewCardProps) {
  const [expanded, setExpanded] = useState(false)
  const links = useMemo(
    () => buildGoogleMapsLinks({ venueName, address, latitude, longitude, mapUrl }),
    [venueName, address, latitude, longitude, mapUrl]
  )

  if (!links.hasLocation) return null

  const latNum = parseCoord(latitude)
  const lngNum = parseCoord(longitude)

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <a
          href={links.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900"
        >
          <ExternalLink className="h-3 w-3" />
          Open in Google Maps
        </a>
        {links.embedUrl && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-slate-800"
          >
            <MapIcon className="h-3 w-3" />
            {expanded ? 'Hide Map' : 'Map Preview'}
          </button>
        )}
        {latNum !== null && lngNum !== null && (
          <span className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            {latNum.toFixed(4)}, {lngNum.toFixed(4)}
          </span>
        )}
      </div>

      {expanded && links.embedUrl && (
        <div
          style={{
            width: '100%',
            height: '80px',
            overflow: 'hidden',
            borderRadius: '8px',
            position: 'relative',
            zIndex: 0,
          }}
          className="border border-slate-700 bg-slate-900"
        >
          <iframe
            title={`Google Map for ${venueName || address || 'Venue'}`}
            src={links.embedUrl}
            loading="lazy"
            tabIndex={-1}
            referrerPolicy="no-referrer-when-downgrade"
            style={{ width: '100%', height: '80px', border: 0, display: 'block' }}
            className="pointer-events-auto"
          />
        </div>
      )}
    </div>
  )
}

export interface VenueMapRecord {
  id?: string | number
  venue_name?: string | null
  address?: string | null
  phone?: string | null
  dock_instructions?: string | null
  parking_instructions?: string | null
  calendar_color?: string | null
  latitude?: number | string | null
  longitude?: number | string | null
  map_url?: string | null
}

export interface VenueMapCardProps {
  venue?: VenueMapRecord | null
  fallbackName?: string | null
  compact?: boolean
  onEditVenue?: () => void
}

export function VenueMapCard({ venue, fallbackName, compact = true, onEditVenue }: VenueMapCardProps) {
  const venueName = venue?.venue_name || fallbackName || 'Venue TBD'
  const links = useMemo(
    () =>
      buildGoogleMapsLinks({
        venueName,
        address: venue?.address,
        latitude: venue?.latitude,
        longitude: venue?.longitude,
        mapUrl: venue?.map_url,
      }),
    [venueName, venue?.address, venue?.latitude, venue?.longitude, venue?.map_url]
  )

  const latNum = parseCoord(venue?.latitude)
  const lngNum = parseCoord(venue?.longitude)
  const hasDock = Boolean(venue?.dock_instructions?.trim())
  const hasParking = Boolean(venue?.parking_instructions?.trim())

  return (
    <div className="space-y-2 rounded-lg border border-slate-700/80 bg-slate-950/75 p-2.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          {onEditVenue ? (
            <button
              type="button"
              onClick={onEditVenue}
              title="Click to edit venue details"
              className="group flex max-w-full items-center gap-1.5 text-left font-bold text-white hover:text-amber-300"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate underline decoration-amber-400/40 underline-offset-2 group-hover:decoration-amber-300">
                {venueName}
              </span>
              <Pencil className="h-3 w-3 shrink-0 text-slate-400 group-hover:text-amber-300" />
            </button>
          ) : (
            <div className="flex items-center gap-1.5 font-bold text-white">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate">{venueName}</span>
            </div>
          )}
          <div className="text-[11px] leading-snug text-cyan-200">
            {venue?.address || 'Address not set on venue record'}
          </div>
          {(venue?.phone || (latNum !== null && lngNum !== null)) && (
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
              {venue?.phone && (
                <a href={`tel:${venue.phone}`} className="text-slate-300 hover:text-cyan-300">
                  Phone: {venue.phone}
                </a>
              )}
              {latNum !== null && lngNum !== null && (
                <span className="font-mono">
                  Pin: {latNum.toFixed(5)}, {lngNum.toFixed(5)}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {onEditVenue && (
            <button
              type="button"
              onClick={onEditVenue}
              className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900"
            >
              <Pencil className="h-3 w-3" />
              Edit Venue
            </button>
          )}
          {links.hasLocation && (
            <a
              href={links.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-900"
            >
              <ExternalLink className="h-3 w-3" />
              Open in Google Maps
            </a>
          )}
        </div>
      </div>

      {/* Explicit 80px Fixed-Height Map Thumbnail */}
      {links.embedUrl ? (
        <div
          style={{
            width: '100%',
            height: compact ? '80px' : '96px',
            overflow: 'hidden',
            borderRadius: '8px',
            position: 'relative',
            zIndex: 0,
          }}
          className="border border-slate-700 bg-slate-900"
        >
          <iframe
            title={`Google Map thumbnail for ${venueName}`}
            src={links.embedUrl}
            loading="lazy"
            tabIndex={-1}
            referrerPolicy="no-referrer-when-downgrade"
            style={{
              width: '100%',
              height: compact ? '80px' : '96px',
              border: 0,
              display: 'block',
            }}
            className="pointer-events-auto"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-800 bg-slate-900/50 px-2.5 py-1.5 text-[11px] text-slate-400">
          <Navigation className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>Add an address or pin to display a live Google Maps thumbnail.</span>
        </div>
      )}

      {(hasDock || hasParking) && (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {hasDock && (
            <div className="rounded border border-amber-500/30 bg-amber-950/30 px-2 py-1.5 text-[11px]">
              <div className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                Loading Dock
              </div>
              <div className="mt-0.5 text-slate-200">{venue?.dock_instructions}</div>
            </div>
          )}
          {hasParking && (
            <div className="rounded border border-cyan-500/30 bg-cyan-950/30 px-2 py-1.5 text-[11px]">
              <div className="text-[10px] font-bold uppercase tracking-wide text-cyan-300">
                Crew Parking
              </div>
              <div className="mt-0.5 text-slate-200">{venue?.parking_instructions}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
