'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import {
  FileText,
  Plus,
  Trash2,
  Upload,
  ExternalLink,
  Download,
  Calendar,
  X,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import { appConfirm, appToast } from '@/components/AppDialogHost'
import { supabase } from '@/lib/supabase'

export interface ShowNote {
  id: string
  show_id: string
  note_text: string
  is_public_calendar: boolean
  created_by_name: string | null
  created_at: string
}

export interface ShowDocument {
  id: string
  show_id: string
  file_name: string
  storage_path: string
  display_in_calendar: boolean
  display_in_dispatch?: boolean
  created_by_name: string | null
  created_at: string
  is_legacy?: boolean
}

interface ShowNotesAndDocumentsProps {
  showId: string
}

function formatFileSize(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function formatDateTime(isoStr: string): string {
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return isoStr
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return isoStr
  }
}

export function ShowNotesAndDocuments({ showId }: ShowNotesAndDocumentsProps) {
  // Notes state
  const [notes, setNotes] = useState<ShowNote[]>([])
  const [loadingNotes, setLoadingNotes] = useState(true)
  const [notesError, setNotesError] = useState('')
  const [isAddingNote, setIsAddingNote] = useState(false)
  const [newNoteText, setNewNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set())

  // Documents state
  const [documents, setDocuments] = useState<ShowDocument[]>([])
  const [loadingDocs, setLoadingDocs] = useState(true)
  const [docsError, setDocsError] = useState('')
  const [stagedFiles, setStagedFiles] = useState<File[]>([])
  const [isDraggingFiles, setIsDraggingFiles] = useState(false)
  const [selectedStaged, setSelectedStaged] = useState<Set<number>>(new Set())
  const [askDispatchModalOpen, setAskDispatchModalOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [updatingDocId, setUpdatingDocId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Auth helper for API requests
  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    try {
      const { data } = await supabase.auth.getSession()
      const token = data?.session?.access_token
      if (token) {
        return { Authorization: `Bearer ${token}` }
      }
    } catch {}
    return {}
  }, [])

  // Fetch Notes
  const fetchNotes = useCallback(async () => {
    if (!showId) return
    setLoadingNotes(true)
    setNotesError('')
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`/api/shows/${encodeURIComponent(showId)}/notes`, {
        headers,
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setNotesError(json.error || 'Unable to load notes for this show.')
      } else {
        setNotes(json.notes || [])
      }
    } catch {
      setNotesError('Network error loading show notes. Please try again.')
    } finally {
      setLoadingNotes(false)
    }
  }, [showId, getAuthHeaders])

  // Fetch Documents
  const fetchDocuments = useCallback(async () => {
    if (!showId) return
    setLoadingDocs(true)
    setDocsError('')
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`/api/shows/${encodeURIComponent(showId)}/documents`, {
        headers,
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setDocsError(json.error || 'Unable to load documents for this show.')
      } else {
        setDocuments(json.documents || [])
      }
    } catch {
      setDocsError('Network error loading show documents. Please try again.')
    } finally {
      setLoadingDocs(false)
    }
  }, [showId, getAuthHeaders])

  useEffect(() => {
    fetchNotes()
    fetchDocuments()
  }, [fetchNotes, fetchDocuments])

  // Handle Save Note
  const handleSaveNote = async () => {
    const trimmed = newNoteText.trim()
    if (!trimmed) return

    setSavingNote(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`/api/shows/${encodeURIComponent(showId)}/notes`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          note_text: trimmed,
        }),
      })

      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        appToast(json.error || 'Failed to save note.')
      } else {
        setNotes((prev) => [json.note, ...prev])
        setNewNoteText('')
        setIsAddingNote(false)
        appToast('Note added successfully.')
      }
    } catch {
      appToast('Network error saving note. Please try again.')
    } finally {
      setSavingNote(false)
    }
  }

  // Handle Delete Note
  const handleDeleteNote = async (note: ShowNote) => {
    const ok = await appConfirm(
      'Are you sure you want to delete this note?',
      'Delete Note',
      'Delete'
    )
    if (!ok) return

    try {
      const headers = await getAuthHeaders()
      const res = await fetch(
        `/api/shows/${encodeURIComponent(showId)}/notes?noteId=${encodeURIComponent(note.id)}`,
        {
          method: 'DELETE',
          headers,
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        appToast(json.error || 'Failed to delete note.')
      } else {
        setNotes((prev) => prev.filter((n) => n.id !== note.id))
        appToast('Note deleted.')
      }
    } catch {
      appToast('Network error deleting note. Please try again.')
    }
  }

  // Toggle Note Expand
  const toggleNoteExpand = (id: string) => {
    setExpandedNotes((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  // Handle Staging Files
  const stageIncomingFiles = (files: File[]) => {
    if (files.length === 0) return
    setStagedFiles((prev) => {
      const existing = new Set(prev.map((f) => `${f.name}_${f.size}`))
      return [...prev, ...files.filter((f) => !existing.has(`${f.name}_${f.size}`))]
    })
  }
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    stageIncomingFiles(Array.from(e.target.files || []))
    e.target.value = ''
  }

  // Toggle Staged Checkbox
  const toggleStagedSelection = (idx: number) => {
    setSelectedStaged((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) {
        next.delete(idx)
      } else {
        next.add(idx)
      }
      return next
    })
  }

  // Delete Selected Staged Files
  const handleDeleteSelectedStaged = () => {
    if (selectedStaged.size === 0) {
      // If nothing explicitly checked, clear all staged
      setStagedFiles([])
      setSelectedStaged(new Set())
      return
    }
    setStagedFiles((prev) => prev.filter((_, idx) => !selectedStaged.has(idx)))
    setSelectedStaged(new Set())
  }

  // Cancel All Staged
  const handleCancelUpload = () => {
    setStagedFiles([])
    setSelectedStaged(new Set())
    setUploadMessage('')
  }

  // Start Upload
  const handleStartUpload = () => {
    if (stagedFiles.length === 0) return
    setAskDispatchModalOpen(true)
  }

  const executeUpload = async (floatInDispatch: boolean) => {
    setAskDispatchModalOpen(false)
    if (stagedFiles.length === 0) return

    setUploading(true)
    setUploadMessage('Uploading documents...')
    try {
      const headers = await getAuthHeaders()
      const fd = new FormData()
      stagedFiles.forEach((file) => {
        fd.append('files', file)
      })

      const res = await fetch(`/api/shows/${encodeURIComponent(showId)}/documents`, {
        method: 'POST',
        headers,
        body: fd,
      })

      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setUploadMessage('')
        appToast(json.error || 'Failed to upload documents.')
      } else {
        setStagedFiles([])
        setSelectedStaged(new Set())
        setUploadMessage('')
        if (floatInDispatch && Array.isArray(json.documents) && json.documents.length > 0) {
          const ids = json.documents.map((d: { id: string }) => d.id).filter(Boolean)
          if (ids.length > 0) {
            await (supabase as unknown as { from: (tbl: string) => { update: (v: Record<string, unknown>) => { in: (c: string, ids: string[]) => Promise<unknown> } } }).from('show_documents').update({ display_in_dispatch: true }).in('id', ids)
          }
        }
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('npware:show-docs-updated'))
        appToast(floatInDispatch ? 'Uploaded & pinned to Dispatch header.' : 'Document(s) uploaded successfully.')
        // Refresh document list
        await fetchDocuments()
      }
    } catch {
      setUploadMessage('')
      appToast('Network error uploading documents. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  const handleToggleDispatch = async (doc: ShowDocument, display: boolean) => {
    if (Boolean(doc.display_in_dispatch) === display) return
    setUpdatingDocId(doc.id)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch('/api/shows/' + encodeURIComponent(showId) + '/documents', { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ docId: doc.id, display_in_dispatch: display }) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) { appToast(json.error || 'Failed to update Dispatch display setting.'); return }
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, display_in_dispatch: display, id: json.document?.id || d.id, is_legacy: false } : d)))
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('npware:show-docs-updated'))
      appToast('Show in Dispatch set to ' + (display ? 'Yes' : 'No') + '.')
    } finally { setUpdatingDocId(null) }
  }

  // Toggle Display In Calendar
  const handleToggleCalendar = async (doc: ShowDocument, display: boolean) => {
    if (doc.display_in_calendar === display) return

    setUpdatingDocId(doc.id)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`/api/shows/${encodeURIComponent(showId)}/documents`, {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          docId: doc.id,
          display_in_calendar: display,
        }),
      })

      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        appToast(json.error || 'Failed to update calendar display setting.')
      } else {
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === doc.id
              ? { ...d, display_in_calendar: display, id: json.document?.id || d.id }
              : d
          )
        )
        appToast(`Calendar visibility set to ${display ? 'Yes' : 'No'}.`)
      }
    } catch {
      appToast('Network error updating calendar setting.')
    } finally {
      setUpdatingDocId(null)
    }
  }

  // Delete Document
  const handleDeleteDoc = async (doc: ShowDocument) => {
    const ok = await appConfirm(
      `Are you sure you want to delete "${doc.file_name}"?`,
      'Delete Document',
      'Delete'
    )
    if (!ok) return

    try {
      const headers = await getAuthHeaders()
      const res = await fetch(
        `/api/shows/${encodeURIComponent(showId)}/documents?docId=${encodeURIComponent(doc.id)}`,
        {
          method: 'DELETE',
          headers,
        }
      )

      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        appToast(json.error || 'Failed to delete document.')
      } else {
        setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
        appToast('Document deleted.')
      }
    } catch {
      appToast('Network error deleting document. Please try again.')
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* ========================================================================= */}
      {/* LEFT COLUMN: AUDIT & PUBLCAL NOTES */}
      {/* ========================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg flex flex-col justify-between">
        <div>
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <FileText className="h-4 w-4 text-cyan-400" />
                <span>Notes:</span>
              </h3>
              <span className="rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
                {notes.length}
              </span>
            </div>

            {!isAddingNote && (
              <button
                type="button"
                onClick={() => setIsAddingNote(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 shadow-sm text-xs transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ Add Note</span>
              </button>
            )}
          </div>

          {/* Subtitle / Tip */}
          <p className="text-[11px] text-slate-400 mt-2 mb-3 leading-relaxed">
            Prefix a note with <code className="text-amber-300 font-mono font-bold bg-slate-900/80 px-1 py-0.5 rounded border border-slate-700">pubcal://</code> to display it on the public calendar (e.g.{' '}
            <span className="italic text-slate-300 font-mono">pubcal://Doors open at 7pm</span>).
          </p>

          {/* Inline Add Note Form */}
          {isAddingNote && (
            <div className="mb-3 rounded-lg border border-slate-700 bg-slate-900/90 p-3 space-y-2 shadow-inner">
              <textarea
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                placeholder="Write an internal dispatch note, or start with pubcal:// for public calendar..."
                rows={3}
                autoFocus
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
              />
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">
                  {newNoteText.trim().toLowerCase().startsWith('pubcal://') ? (
                    <span className="text-amber-300 font-semibold flex items-center gap-1">
                      <Calendar className="h-3 w-3" /> Will display on Public Calendar
                    </span>
                  ) : (
                    <span>Internal Show Note</span>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingNote(false)
                      setNewNoteText('')
                    }}
                    disabled={savingNote}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    disabled={savingNote || !newNoteText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-3 py-1.5 text-xs shadow-sm transition"
                  >
                    {savingNote ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Save Note</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Notes List */}
          {loadingNotes ? (
            <div className="py-8 text-center text-slate-400 flex items-center justify-center gap-2 text-xs">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span>Loading notes...</span>
            </div>
          ) : notesError ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{notesError}</span>
            </div>
          ) : notes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-slate-500 text-xs italic">
              No notes recorded for this show yet. Click &quot;+ Add Note&quot; to write an audit or public calendar notice.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
              {notes.map((n) => {
                const isLong = n.note_text.length > 200
                const isExpanded = expandedNotes.has(n.id)
                const displayedText = isLong && !isExpanded
                  ? n.note_text.slice(0, 200) + '...'
                  : n.note_text

                return (
                  <div
                    key={n.id}
                    className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-3 space-y-1.5 shadow-sm transition hover:border-slate-600"
                  >
                    {/* Note Meta / Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-400 border-b border-slate-800 pb-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {n.is_public_calendar && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-400/15 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                            <Calendar className="h-3 w-3" />
                            <span>Public Calendar</span>
                          </span>
                        )}
                        <span className="font-mono text-slate-300">
                          {formatDateTime(n.created_at)}
                        </span>
                        <span className="text-slate-500">&bull;</span>
                        <span>
                          Dispatched by:{' '}
                          <span className="text-slate-200 font-semibold">
                            {n.created_by_name || 'Dispatcher'}
                          </span>
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteNote(n)}
                        className="rounded p-1 text-slate-500 hover:bg-rose-950/60 hover:text-rose-400 transition"
                        title="Delete note"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Note Content */}
                    <div className="text-xs text-slate-200 whitespace-pre-wrap break-words leading-relaxed pt-1">
                      {displayedText}
                    </div>

                    {isLong && (
                      <button
                        type="button"
                        onClick={() => toggleNoteExpand(n.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-400 hover:text-cyan-300 pt-0.5"
                      >
                        {isExpanded ? (
                          <>
                            <span>Show less</span>
                            <ChevronUp className="h-3 w-3" />
                          </>
                        ) : (
                          <>
                            <span>Show more</span>
                            <ChevronDown className="h-3 w-3" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RIGHT COLUMN: SHOW DOCUMENTS & UPLOAD TOOLBAR */}
      {/* ========================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 shadow-lg flex flex-col justify-between">
        <div>
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <FileText className="h-4 w-4 text-amber-400" />
                <span>Documents:</span>
              </h3>
              <span className="rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                {documents.length}
              </span>
            </div>

            {/* Hidden multi-file input */}
            <input
              type="file"
              multiple
              ref={fileInputRef}
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>

          {/* Upload Documents Toolbar */}
      <div onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!isDraggingFiles) setIsDraggingFiles(true) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDraggingFiles(false) }} onDrop={(e) => { e.preventDefault(); setIsDraggingFiles(false); stageIncomingFiles(Array.from(e.dataTransfer.files || [])) }} className={`mt-2 mb-3 rounded-lg border p-2.5 space-y-2 transition ${isDraggingFiles ? 'border-dashed border-cyan-400 bg-cyan-950/35 ring-1 ring-cyan-400/50' : 'border-slate-800 bg-slate-900/60'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                <span>Upload Documents:</span>
              </span>
            <span className="text-[11px] font-normal text-slate-400">(or drag &amp; drop files here)</span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 rounded-md bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold px-2.5 py-1 text-xs shadow-sm transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ Add Files</span>
                </button>

                {stagedFiles.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleStartUpload}
                      disabled={uploading}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold px-2.5 py-1 text-xs shadow-sm transition"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-3 w-3" />
                          <span>Start Upload</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleCancelUpload}
                      disabled={uploading}
                      className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2 py-1 text-xs font-medium text-slate-300 transition"
                      title="Cancel all staged files"
                    >
                      Cancel Upload
                    </button>

                    <button
                      type="button"
                      onClick={handleDeleteSelectedStaged}
                      disabled={uploading}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-800/80 bg-rose-950/60 hover:bg-rose-900/80 px-2 py-1 text-xs font-medium text-rose-300 transition"
                      title="Remove selected or all staged files"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Delete</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Staged Files List */}
            {stagedFiles.length > 0 && (
              <div className="mt-2 space-y-1 rounded border border-slate-800 bg-slate-950/80 p-2 max-h-32 overflow-y-auto">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 pb-1">
                  Ready to upload ({stagedFiles.length} file{stagedFiles.length === 1 ? '' : 's'}):
                </div>
                {stagedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}_${idx}`}
                    className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-slate-900/60"
                  >
                    <label className="flex items-center gap-2 cursor-pointer truncate">
                      <input
                        type="checkbox"
                        checked={selectedStaged.has(idx)}
                        onChange={() => toggleStagedSelection(idx)}
                        className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                      />
                      <FileText className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate text-slate-200">{file.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        ({formatFileSize(file.size)})
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-500 hover:text-rose-400 transition"
                      title="Remove file"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {uploadMessage && (
              <div className="flex items-center gap-1.5 text-xs text-cyan-300 pt-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{uploadMessage}</span>
              </div>
            )}
          </div>

          {/* Attached Documents List */}
          {loadingDocs ? (
            <div className="py-8 text-center text-slate-400 flex items-center justify-center gap-2 text-xs">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              <span>Loading documents...</span>
            </div>
          ) : docsError ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{docsError}</span>
            </div>
          ) : documents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-slate-500 text-xs italic">
              No documents attached to this show yet. Click &quot;+ Add Files&quot; to upload call sheets, maps, or rider documents.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
              {documents.map((doc) => {
                const isUpdating = updatingDocId === doc.id
                return (
                  <div
                    key={doc.id}
                    className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-3 space-y-2 shadow-sm transition hover:border-slate-600"
                  >
                    {/* Top Row: File icon, name, created by, timestamp */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                      <div className="flex items-center gap-2 min-w-0 max-w-full">
                        <FileText className="h-4 w-4 text-amber-300 shrink-0" />
                        <span className="font-bold text-cyan-200 text-xs truncate max-w-[240px] sm:max-w-[320px]" title={doc.file_name}>
                          {doc.file_name}
                        </span>
                        {doc.is_legacy && (
                          <span className="rounded bg-cyan-950 border border-cyan-500/40 px-1.5 py-0.2 font-mono text-[10px] font-bold text-cyan-300 shrink-0">
                            Primary
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                        <span className="font-mono">{formatDateTime(doc.created_at)}</span>
                        <span className="text-slate-600">&bull;</span>
                        <span>
                          By:{' '}
                          <span className="text-slate-200 font-semibold">
                            {doc.created_by_name || 'Dispatcher'}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Bottom Controls Row: Display in Calendar radio + View/Download/Delete */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                      {/* Inline Display In Calendar Radio Group */}
                      <div className="flex items-center gap-2.5 text-slate-300">
                        <span className="text-slate-400 font-medium text-[11px]">
                          Display In Calendar:
                        </span>
                        <label className="inline-flex items-center gap-1 cursor-pointer text-xs">
                          <input
                            type="radio"
                            name={`disp_cal_${doc.id}`}
                            checked={doc.display_in_calendar === true}
                            disabled={isUpdating}
                            onChange={() => handleToggleCalendar(doc, true)}
                            className="text-cyan-500 focus:ring-0"
                          />
                          <span className={doc.display_in_calendar === true ? 'text-cyan-300 font-bold' : 'text-slate-400'}>
                            Yes
                          </span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer text-xs">
                          <input
                            type="radio"
                            name={`disp_cal_${doc.id}`}
                            checked={doc.display_in_calendar !== true}
                            disabled={isUpdating}
                            onChange={() => handleToggleCalendar(doc, false)}
                            className="text-cyan-500 focus:ring-0"
                          />
                          <span className={doc.display_in_calendar !== true ? 'text-slate-300 font-bold' : 'text-slate-400'}>
                            No
                          </span>
                        </label>
                        {isUpdating && <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />}
                        <span className="text-slate-600">|</span>
                        <span className="text-slate-400 font-medium text-[11px]">Show In Dispatch:</span>
                        <label className="inline-flex items-center gap-1 cursor-pointer text-xs"><input type="radio" name={'disp_hdr_' + doc.id} checked={doc.display_in_dispatch === true} disabled={isUpdating} onChange={() => void handleToggleDispatch(doc, true)} className="text-cyan-500 focus:ring-0" /><span className={doc.display_in_dispatch === true ? 'text-cyan-300 font-bold' : 'text-slate-400'}>Yes</span></label>
                        <label className="inline-flex items-center gap-1 cursor-pointer text-xs"><input type="radio" name={'disp_hdr_' + doc.id} checked={doc.display_in_dispatch !== true} disabled={isUpdating} onChange={() => void handleToggleDispatch(doc, false)} className="text-cyan-500 focus:ring-0" /><span className={doc.display_in_dispatch !== true ? 'text-slate-300 font-bold' : 'text-slate-400'}>No</span></label>
                      </div>

                      {/* Action Links & Buttons */}
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`/api/shows/${encodeURIComponent(showId)}/documents/${encodeURIComponent(doc.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 px-2.5 py-1 text-[11px] font-bold transition shadow-sm"
                          title="Open document in a new tab"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>View</span>
                        </a>

                        <a
                          href={`/api/shows/${encodeURIComponent(showId)}/documents/${encodeURIComponent(doc.id)}?download=1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={doc.file_name}
                          className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-2.5 py-1 text-[11px] font-bold transition shadow-sm"
                          title="Download document to device"
                        >
                          <Download className="h-3 w-3" />
                          <span>Download</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc)}
                          className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-rose-950/80 text-rose-300 border border-slate-700 hover:border-rose-800/80 px-2.5 py-1 text-[11px] font-bold transition shadow-sm"
                          title="Delete document"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
      {askDispatchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={() => setAskDispatchModalOpen(false)}>
          <div className="w-full max-w-md rounded-xl border border-cyan-500/50 bg-[#0B1220] p-5 text-white shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-cyan-300">Display in Dispatch Header?</h3>
            <p className="text-xs text-slate-300">
              Do you want the uploaded document(s) to float as clickable pills in the main Dispatch header so dispatchers see employer call changes right away?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" autoFocus onClick={() => void executeUpload(false)} className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700">No (Default)</button>
              <button type="button" onClick={() => void executeUpload(true)} className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400">Yes, Show in Dispatch</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
