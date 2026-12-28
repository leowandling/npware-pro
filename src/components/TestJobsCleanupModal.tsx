'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { createClient } from '@supabase/supabase-js'
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react'
import {
  escapeLikePattern,
  getCleanupMatchPrefix,
  isPrefixSafeForCleanup,
  isSafeTestShowToDelete,
  normalizeTestPrefix,
} from '@/lib/testModeJobs'

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

interface TestShowRow {
  id: string
  project_name: string
  job_number?: string | null
  start_date?: string | null
  end_date?: string | null
  status?: string | null
  created_at?: string | null
  callCount: number
  invoiceCount: number
  paymentCount: number
}

export interface TestJobsCleanupModalProps {
  open: boolean
  testPrefix: string
  onClose: () => void
  onCleanedUp?: (deletedIds: string[]) => void
}

function fmtShortDate(iso?: string | null): string {
  if (!iso) return 'TBD'
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function TestJobsCleanupModal({
  open,
  testPrefix,
  onClose,
  onCleanedUp,
}: TestJobsCleanupModalProps) {
  const prefix = normalizeTestPrefix(testPrefix)
  const cleanupMatchPrefix = getCleanupMatchPrefix(prefix)
  const prefixSafe = isPrefixSafeForCleanup(prefix) && isPrefixSafeForCleanup(cleanupMatchPrefix)

  const [rows, setRows] = useState<TestShowRow[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmStep, setConfirmStep] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const loadTestShows = useCallback(async () => {
    if (!prefixSafe) {
      setRows([])
      setSelectedIds(new Set())
      setErrMsg(
        `Configured test prefix "${prefix}" is too short or unsafe for bulk cleanup. Update Test Prefix in Admin Rules (at least 3 characters, e.g. zzzzz_).`
      )
      return
    }

    setLoading(true)
    setErrMsg(null)
    setConfirmStep(false)

    const pattern = `${escapeLikePattern(cleanupMatchPrefix)}%`
    const { data: showData, error: showErr } = await sb
      .from('shows')
      .select('id, project_name, job_number, start_date, end_date, status, created_at')
      .ilike('project_name', pattern)
      .order('created_at', { ascending: false })
      .limit(200)

    if (showErr) {
      setLoading(false)
      setErrMsg(`Failed loading test jobs: ${showErr.message}`)
      return
    }

    const safeShows = ((showData || []) as Array<{
      id: string
      project_name: string
      job_number?: string | null
      start_date?: string | null
      end_date?: string | null
      status?: string | null
      created_at?: string | null
    }>).filter((s) => isSafeTestShowToDelete(s, prefix))

    if (safeShows.length === 0) {
      setRows([])
      setSelectedIds(new Set())
      setLoading(false)
      return
    }

    const ids = safeShows.map((s) => String(s.id))
    const [callsRes, invRes, payRes] = await Promise.all([
      sb.from('labor_calls').select('show_id').in('show_id', ids).limit(5000),
      sb.from('invoices').select('show_id').in('show_id', ids).limit(2000),
      sb.from('project_payments').select('show_id').in('show_id', ids).limit(2000),
    ])

    if (callsRes.error || invRes.error || payRes.error) {
      setErrMsg(
        `Safety check error: ${callsRes.error?.message || invRes.error?.message || payRes.error?.message}`
      )
      setLoading(false)
      return
    }

    const callCounts = new Map<string, number>()
    for (const c of (callsRes.data || []) as Array<{ show_id: string }>) {
      const sid = String(c.show_id)
      callCounts.set(sid, (callCounts.get(sid) || 0) + 1)
    }

    const invoiceCounts = new Map<string, number>()
    for (const inv of (invRes.data || []) as Array<{ show_id: string }>) {
      const sid = String(inv.show_id)
      invoiceCounts.set(sid, (invoiceCounts.get(sid) || 0) + 1)
    }

    const paymentCounts = new Map<string, number>()
    for (const pay of (payRes.data || []) as Array<{ show_id: string }>) {
      const sid = String(pay.show_id)
      paymentCounts.set(sid, (paymentCounts.get(sid) || 0) + 1)
    }

    const mapped: TestShowRow[] = safeShows.map((s) => {
      const sid = String(s.id)
      return {
        ...s,
        id: sid,
        callCount: callCounts.get(sid) || 0,
        invoiceCount: invoiceCounts.get(sid) || 0,
        paymentCount: paymentCounts.get(sid) || 0,
      }
    })

    setRows(mapped)
    setSelectedIds(
      new Set(mapped.filter((r) => r.invoiceCount === 0 && r.paymentCount === 0).map((r) => r.id))
    )
    setLoading(false)
  }, [prefix, cleanupMatchPrefix, prefixSafe])

  useEffect(() => {
    if (!open) return
    let active = true
    void Promise.resolve().then(() => {
      if (!active) return
      setSuccessMsg(null)
      void loadTestShows()
    })
    return () => {
      active = false
    }
  }, [open, loadTestShows])

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, deleting, onClose])

  const deletableRows = useMemo(
    () => rows.filter((r) => r.invoiceCount === 0 && r.paymentCount === 0),
    [rows]
  )
  const selectedDeletableRows = useMemo(
    () =>
      deletableRows.filter((r) => selectedIds.has(r.id) && isSafeTestShowToDelete(r, prefix)),
    [deletableRows, selectedIds, prefix]
  )
  const allDeletableSelected =
    deletableRows.length > 0 && selectedDeletableRows.length === deletableRows.length

  const toggleOne = (id: string) => {
    setConfirmStep(false)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    setConfirmStep(false)
    if (allDeletableSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(deletableRows.map((r) => r.id)))
    }
  }

  const handleConfirmDelete = async () => {
    if (!prefixSafe || selectedDeletableRows.length === 0 || deleting) return
    setDeleting(true)
    setErrMsg(null)
    setSuccessMsg(null)

    const targetIds = selectedDeletableRows.map((r) => r.id)
    const { data: sessData } = await sb.auth.getSession()
    const token = sessData?.session?.access_token
    const res = await fetch('/api/admin/cleanup-test-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify({ ids: targetIds, matchPrefix: cleanupMatchPrefix }),
    })
    const json = await res.json().catch(() => ({}))

    setDeleting(false)
    setConfirmStep(false)

    if (!res.ok || json?.error) {
      setErrMsg('Cleanup failed: ' + String(json?.error || res.statusText))
      return
    }

    const deletedIds: string[] = Array.isArray(json?.deletedIds) ? json.deletedIds.map(String) : []
    setSuccessMsg(
      `Safely deleted ${deletedIds.length} test job${deletedIds.length === 1 ? '' : 's'} prefixed with "${prefix}" (along with cascaded calls & assignments).`
    )
    onCleanedUp?.(deletedIds)
    await loadTestShows()
  }

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Safe Test Jobs Cleanup Helper"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.75)',
        padding: '16px',
        boxSizing: 'border-box',
      }}
      onClick={() => {
        if (!deleting) onClose()
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          borderRadius: '12px',
          border: '1px solid rgba(245, 158, 11, 0.45)',
          backgroundColor: '#0B1220',
          color: '#f1f5f9',
          fontSize: '12px',
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.75)',
          boxSizing: 'border-box',
        }}
      >
        {/* Sticky Header */}
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '12px 16px',
            borderBottom: '1px solid #1e293b',
            backgroundColor: '#111a2c',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <Trash2 style={{ width: '16px', height: '16px', color: '#fbbf24', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: '14px',
                  fontWeight: 700,
                  color: '#ffffff',
                }}
              >
                Safe Test Jobs Cleanup Helper
              </h2>
              <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                Scoped strictly to shows prefixed with{' '}
                <code
                  style={{
                    color: '#fcd34d',
                    backgroundColor: 'rgba(245,158,11,0.14)',
                    padding: '1px 5px',
                    borderRadius: '4px',
                    fontWeight: 700,
                  }}
                >
                  {prefix}
                </code>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <button
              type="button"
              disabled={loading || deleting}
              onClick={() => void loadTestShows()}
              title="Refresh test jobs list"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                borderRadius: '6px',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#e2e8f0',
                padding: '5px 9px',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RefreshCw style={{ width: '12px', height: '12px' }} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={onClose}
              aria-label="Close cleanup modal"
              style={{
                width: '28px',
                height: '28px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '6px',
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <X style={{ width: '15px', height: '15px', strokeWidth: 2.5 }} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxSizing: 'border-box',
          }}
        >
          {/* Safety Guardrail Callout */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              backgroundColor: 'rgba(12, 74, 110, 0.28)',
              padding: '10px 12px',
              fontSize: '11.5px',
              color: '#bae6fd',
              lineHeight: 1.4,
            }}
          >
            <ShieldAlert style={{ width: '16px', height: '16px', flexShrink: 0, marginTop: '1px' }} />
            <div>
              Only shows whose name begins with <strong>{prefix}</strong>
              {cleanupMatchPrefix !== prefix ? (
                <>
                  {' '}
                  (or legacy <strong>{cleanupMatchPrefix}*</strong>)
                </>
              ) : null}{' '}
              can be listed or deleted here. Production shows are never touched, and any test show
              with linked invoices or payments is automatically locked to protect billing integrity.
            </div>
          </div>

          {errMsg && (
            <div
              style={{
                borderRadius: '8px',
                border: '1px solid rgba(244, 63, 94, 0.5)',
                backgroundColor: 'rgba(76, 5, 25, 0.65)',
                padding: '9px 12px',
                color: '#fecdd3',
                fontSize: '11.5px',
              }}
            >
              {errMsg}
            </div>
          )}

          {successMsg && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                borderRadius: '8px',
                border: '1px solid rgba(16, 185, 129, 0.5)',
                backgroundColor: 'rgba(6, 78, 59, 0.55)',
                padding: '9px 12px',
                color: '#a7f3d0',
                fontSize: '11.5px',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 style={{ width: '15px', height: '15px', flexShrink: 0 }} />
              <span>{successMsg}</span>
            </div>
          )}

          {loading ? (
            <div
              style={{
                borderRadius: '8px',
                border: '1px solid #1e293b',
                backgroundColor: '#0f172a',
                padding: '24px',
                textAlign: 'center',
                color: '#94a3b8',
              }}
            >
              Scanning for {prefix} test jobs...
            </div>
          ) : rows.length === 0 ? (
            <div
              style={{
                borderRadius: '8px',
                border: '1px dashed #334155',
                backgroundColor: 'rgba(15, 23, 42, 0.6)',
                padding: '28px 16px',
                textAlign: 'center',
                color: '#94a3b8',
              }}
            >
              No test jobs prefixed with <strong>{prefix}</strong> found in the database.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 2px',
                }}
              >
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    cursor: deletableRows.length > 0 ? 'pointer' : 'default',
                    color: '#e2e8f0',
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={allDeletableSelected}
                    disabled={deletableRows.length === 0 || deleting}
                    onChange={toggleAll}
                  />
                  <span>
                    Select All Safe Test Jobs ({selectedDeletableRows.length}/{deletableRows.length})
                  </span>
                </label>
                <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                  {rows.length} total matching &quot;{prefix}&quot;
                </span>
              </div>

              <div
                style={{
                  borderRadius: '8px',
                  border: '1px solid #1e293b',
                  backgroundColor: '#0f172a',
                  overflow: 'hidden',
                }}
              >
                {rows.map((r, idx) => {
                  const locked = r.invoiceCount > 0 || r.paymentCount > 0
                  const checked = !locked && selectedIds.has(r.id)
                  return (
                    <div
                      key={r.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '9px 12px',
                        borderBottom:
                          idx < rows.length - 1 ? '1px solid rgba(30, 41, 59, 0.9)' : 'none',
                        backgroundColor: checked ? 'rgba(245, 158, 11, 0.08)' : 'transparent',
                        opacity: locked ? 0.72 : 1,
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '9px',
                          minWidth: 0,
                          flex: 1,
                          cursor: locked ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked || deleting}
                          onChange={() => toggleOne(r.id)}
                          style={{ marginTop: '3px', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <span
                              style={{
                                fontWeight: 700,
                                color: '#ffffff',
                                wordBreak: 'break-word',
                              }}
                            >
                              {r.project_name}
                            </span>
                            {r.job_number && (
                              <span
                                style={{
                                  fontFamily: 'monospace',
                                  fontSize: '10.5px',
                                  color: '#fcd34d',
                                  backgroundColor: 'rgba(245,158,11,0.16)',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                }}
                              >
                                #{r.job_number}
                              </span>
                            )}
                            {locked && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  color: '#fecdd3',
                                  backgroundColor: 'rgba(225, 29, 72, 0.3)',
                                  border: '1px solid rgba(244, 63, 94, 0.5)',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                }}
                              >
                                {r.invoiceCount > 0
                                  ? `Invoiced (${r.invoiceCount}) â€” Protected`
                                  : `Paid (${r.paymentCount}) â€” Protected`}
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              marginTop: '2px',
                              fontSize: '10.5px',
                              color: '#94a3b8',
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '10px',
                            }}
                          >
                            <span>Dates: {fmtShortDate(r.start_date)}</span>
                            <span>
                              {r.callCount} labor call{r.callCount === 1 ? '' : 's'}
                            </span>
                            <span>Status: {r.status || 'OPEN'}</span>
                          </div>
                        </div>
                      </label>

                      <Link
                        href={`/dispatch/${r.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          flexShrink: 0,
                          borderRadius: '5px',
                          border: '1px solid #334155',
                          backgroundColor: '#1e293b',
                          color: '#7dd3fc',
                          padding: '4px 8px',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          textDecoration: 'none',
                        }}
                      >
                        Open
                      </Link>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Two-Step Inline Confirmation Banner */}
          {confirmStep && selectedDeletableRows.length > 0 && (
            <div
              style={{
                borderRadius: '8px',
                border: '1px solid rgba(239, 68, 68, 0.65)',
                backgroundColor: 'rgba(127, 29, 29, 0.45)',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  fontWeight: 700,
                  color: '#fecaca',
                }}
              >
                <AlertTriangle style={{ width: '15px', height: '15px', flexShrink: 0 }} />
                <span>
                  Permanently delete {selectedDeletableRows.length} test job
                  {selectedDeletableRows.length === 1 ? '' : 's'} and all cascaded calls/timecards?
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmStep(false)}
                  style={{
                    borderRadius: '6px',
                    border: '1px solid #475569',
                    backgroundColor: '#1e293b',
                    color: '#e2e8f0',
                    padding: '6px 12px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  style={{
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    padding: '6px 14px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: deleting ? 'wait' : 'pointer',
                  }}
                >
                  {deleting
                    ? 'Deleting...'
                    : `Yes, Delete ${selectedDeletableRows.length} Test Job${selectedDeletableRows.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '10px 16px',
            borderTop: '1px solid #1e293b',
            backgroundColor: '#111a2c',
            boxSizing: 'border-box',
          }}
        >
          <span style={{ fontSize: '11px', color: '#94a3b8' }}>
            Prefix configured in{' '}
            <Link
              href="/admin/rules"
              style={{ color: '#38bdf8', textDecoration: 'underline' }}
              onClick={onClose}
            >
              Admin Rules
            </Link>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              disabled={deleting}
              onClick={onClose}
              style={{
                borderRadius: '6px',
                border: '1px solid #475569',
                backgroundColor: '#1e293b',
                color: '#e2e8f0',
                padding: '7px 14px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            {!confirmStep && (
              <button
                type="button"
                disabled={!prefixSafe || selectedDeletableRows.length === 0 || deleting || loading}
                onClick={() => void handleConfirmDelete()}
                style={{
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor:
                    !prefixSafe || selectedDeletableRows.length === 0 || deleting || loading
                      ? '#475569'
                      : '#dc2626',
                  color: '#ffffff',
                  padding: '7px 14px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor:
                    !prefixSafe || selectedDeletableRows.length === 0 || deleting || loading
                      ? 'not-allowed'
                      : 'pointer',
                  opacity:
                    !prefixSafe || selectedDeletableRows.length === 0 || deleting || loading
                      ? 0.55
                      : 1,
                }}
              >
                Delete Selected ({selectedDeletableRows.length})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}