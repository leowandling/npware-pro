'use client'

/**
 * Shared two-tier Stale-While-Revalidate (SWR) cache:
 *  - Tier 1: In-memory Map (0ms synchronous hits across Next.js route transitions)
 *  - Tier 2: IndexedDB (persists large rosters like crew_members & employee_skills across reloads)
 *  - Fallback: sessionStorage / memory-only when IndexedDB is unavailable
 */

export const SWR_KEYS = {
  CREW: 'swr:crew_members:v1',
  EMPLOYEE_SKILLS: 'swr:employee_skills:v1',
  SKILLS: 'swr:skills:v1',
  POSITIONS: 'swr:positions:v1',
  ORG_SETTINGS: 'swr:org_settings:v1',
  CONTRACTS: 'swr:contracts:v1',
  LABEL_LISTS: 'swr:label_lists:v1',
  LABEL_MEMBERS: 'swr:label_members:v1',
} as const

export type DispatchSortMode = 'SENIORITY' | 'CALL_LIST'

export function normalizeDispatchSortMode(value: unknown): DispatchSortMode {
  return String(value || '').trim().toUpperCase() === 'CALL_LIST' ? 'CALL_LIST' : 'SENIORITY'
}

interface CacheEnvelope<T = unknown> {
  key: string
  data: T
  updatedAt: number
}

export interface SwrOptions<T> {
  /** Freshness window before background revalidation triggers (default 2 minutes). */
  ttlMs?: number
  /** Hard expiry after which cached data is ignored and fetched fresh (default 30 minutes). */
  maxAgeMs?: number
  /** Skip returning cached data and fetch fresh immediately. */
  forceRefresh?: boolean
  /** Callback invoked when background revalidation finishes with fresh data. */
  onRevalidate?: (fresh: T) => void
}

const DB_NAME = 'npware_swr_cache_v1'
const STORE_NAME = 'entries'
const DEFAULT_TTL_MS = 2 * 60 * 1000
const DEFAULT_MAX_AGE_MS = 30 * 60 * 1000

const memoryCache = new Map<string, CacheEnvelope>()
const inFlight = new Map<string, Promise<unknown>>()
let dbPromise: Promise<IDBDatabase | null> | null = null

function isValidPayload<T>(val: T): boolean {
  if (val === null || val === undefined) return false
  if (Array.isArray(val) && val.length === 0) return false
  return true
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  if (dbPromise) return dbPromise

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })

  return dbPromise
}

async function idbGet<T>(key: string): Promise<CacheEnvelope<T> | null> {
  const db = await openDb()
  if (!db) {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.sessionStorage.getItem(key)
        if (raw) return JSON.parse(raw) as CacheEnvelope<T>
      } catch {
        // ignore storage errors
      }
    }
    return null
  }
  return new Promise<CacheEnvelope<T> | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve((req.result as CacheEnvelope<T> | undefined) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbSet<T>(envelope: CacheEnvelope<T>): Promise<void> {
  const db = await openDb()
  if (!db) {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(envelope.key, JSON.stringify(envelope))
      } catch {
        // ignore quota errors
      }
    }
    return
  }
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(envelope)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

async function idbDeleteMatching(keyOrPrefix?: string): Promise<void> {
  const db = await openDb()
  if (!db) {
    if (typeof window !== 'undefined') {
      try {
        if (!keyOrPrefix) {
          for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
            const k = window.sessionStorage.key(i)
            if (k && k.startsWith('swr:')) window.sessionStorage.removeItem(k)
          }
        } else {
          window.sessionStorage.removeItem(keyOrPrefix)
        }
      } catch {
        // ignore
      }
    }
    return
  }
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      if (!keyOrPrefix) {
        store.clear()
      } else {
        const req = store.getAllKeys()
        req.onsuccess = () => {
          const keys = (req.result || []) as string[]
          for (const k of keys) {
            if (k === keyOrPrefix || k.startsWith(keyOrPrefix)) {
              store.delete(k)
            }
          }
        }
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

/** Synchronous Tier-1 memory lookup for zero-latency initial state. */
export function readSwrSync<T>(key: string): T | null {
  const hit = memoryCache.get(key)
  return hit ? (hit.data as T) : null
}

/** Manually prime or update a cache entry (e.g. from an RPC bundle response). */
export function setSwrCache<T>(key: string, data: T): void {
  if (!isValidPayload(data)) return
  const envelope: CacheEnvelope<T> = { key, data, updatedAt: Date.now() }
  memoryCache.set(key, envelope)
  void idbSet(envelope)
}

/**
 * Fetch data using Stale-While-Revalidate semantics backed by Memory + IndexedDB.
 * Returns cached data immediately (< 50ms) and revalidates in the background when stale.
 */
export async function getSwrCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: SwrOptions<T> = {}
): Promise<T> {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS
  const now = Date.now()

  const runFetch = (): Promise<T> => {
    const existing = inFlight.get(key) as Promise<T> | undefined
    if (existing) return existing

    const promise = fetcher()
      .then((fresh) => {
        if (isValidPayload(fresh)) {
          const envelope: CacheEnvelope<T> = { key, data: fresh, updatedAt: Date.now() }
          memoryCache.set(key, envelope)
          void idbSet(envelope)
        }
        return fresh
      })
      .finally(() => {
        inFlight.delete(key)
      })

    inFlight.set(key, promise)
    return promise
  }

  if (!options.forceRefresh) {
    let cached = memoryCache.get(key) as CacheEnvelope<T> | undefined
    if (!cached) {
      const fromIdb = await idbGet<T>(key)
      if (fromIdb && isValidPayload(fromIdb.data)) {
        cached = fromIdb
        memoryCache.set(key, fromIdb)
      }
    }

    if (cached && isValidPayload(cached.data)) {
      const age = now - cached.updatedAt
      if (age <= maxAgeMs) {
        if (age > ttlMs) {
          void runFetch()
            .then((fresh) => {
              if (isValidPayload(fresh)) options.onRevalidate?.(fresh)
            })
            .catch(() => {
              // keep stale data on transient network failure
            })
        }
        return cached.data
      }
    }
  }

  return runFetch()
}

/** Invalidate a specific key, a key prefix, or the entire SWR cache. */
export async function invalidateSwrCache(keyOrPrefix?: string): Promise<void> {
  if (!keyOrPrefix) {
    memoryCache.clear()
  } else {
    for (const k of Array.from(memoryCache.keys())) {
      if (k === keyOrPrefix || k.startsWith(keyOrPrefix)) {
        memoryCache.delete(k)
      }
    }
  }
  await idbDeleteMatching(keyOrPrefix)
}
