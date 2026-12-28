'use client'
import { useEffect, useState } from 'react'

type ConfirmReq = {
  kind: 'confirm'
  title: string
  message: string
  defaultValue?: string
  confirmLabel?: string
  resolve: (v: boolean) => void
}
type PromptReq = {
  kind: 'prompt'
  title: string
  message: string
  defaultValue?: string
  confirmLabel?: string
  resolve: (v: string | null) => void
}
type AlertReq = {
  kind: 'alert'
  title: string
  message: string
  confirmLabel?: string
  resolve: () => void
}
type Req = ConfirmReq | PromptReq | AlertReq
let listener: ((r: Req) => void) | null = null
let toastListener: ((msg: string) => void) | null = null

export function appConfirm(message = 'Are you sure you want to delete this?', title = 'Confirm Action', confirmLabel = 'Delete'): Promise<boolean> {
  return new Promise((resolve) => listener ? listener({ kind: 'confirm', title, message, confirmLabel, resolve }) : resolve(true))
}

export function appPrompt(title: string, defaultValue = '', message = ''): Promise<string | null> {
  return new Promise((resolve) => listener ? listener({ kind: 'prompt', title, message, defaultValue, confirmLabel: 'Save', resolve }) : resolve(null))
}

export function appAlert(message: string, options?: { title?: string; confirmLabel?: string }): Promise<void> {
  return new Promise((resolve) => listener ? listener({ kind: 'alert', title: options?.title || 'Notice', message, confirmLabel: options?.confirmLabel || 'OK', resolve }) : resolve())
}

export function appToast(message: string) { toastListener?.(message) }
export function AppDialogHost() {
  const [req, setReq] = useState<Req | null>(null)
  const [val, setVal] = useState('')
  const [toast, setToast] = useState('')

  useEffect(() => {
    listener = (r) => { setVal('defaultValue' in r ? (r.defaultValue || '') : ''); setReq(r) }
    toastListener = (m) => { setToast(m); setTimeout(() => setToast(''), 2600) }
    return () => { listener = null; toastListener = null }
  }, [])

  const close = (ans: boolean | string | null) => {
    if (!req) return
    if (req.kind === 'confirm') {
      req.resolve(Boolean(ans))
    } else if (req.kind === 'prompt') {
      req.resolve(typeof ans === 'string' ? ans : null)
    } else if (req.kind === 'alert') {
      req.resolve()
    }
    setReq(null)
  }

  return (
    <>
      {toast && <div className="fixed bottom-4 right-4 z-[9999] rounded-lg border border-emerald-500/50 bg-slate-950 px-4 py-2 text-xs font-bold text-emerald-300 shadow-2xl">{toast}</div>}
      {req && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/70 p-4" onClick={() => close(req.kind === 'confirm' ? false : req.kind === 'prompt' ? null : true)}>
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-white">{req.title}</h3>
            {req.message && <p className="text-xs text-slate-300">{req.message}</p>}
            {req.kind === 'prompt' && <input autoFocus value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && close(val)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white" />}
            <div className="flex justify-end gap-2 pt-1">
              {req.kind !== 'alert' && (
                <button type="button" onClick={() => close(req.kind === 'confirm' ? false : null)} className="rounded bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700">Cancel</button>
              )}
              <button type="button" onClick={() => close(req.kind === 'confirm' ? true : req.kind === 'prompt' ? val : true)} className={`rounded px-3 py-1.5 text-xs font-bold ${req.kind === 'confirm' ? 'bg-rose-600 text-white hover:bg-rose-500' : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'}`}>{req.confirmLabel || 'OK'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}