'use client'

import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export type SlideOverSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl'

const SIZE_MAX_WIDTH: Record<SlideOverSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '4xl': 'max-w-4xl',
}

// Track open drawer stack so nested drawers (e.g. VenueEditModal over JobQuickPreviewModal)
// keep body scroll locked and Escape closes only the topmost drawer.
const openDrawerStack: symbol[] = []
let savedBodyOverflow: string | null = null

export interface SlideOverDrawerProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  headerBadges?: ReactNode
  headerActions?: ReactNode
  /** Optional custom header slot rendered instead of the default title bar. */
  header?: ReactNode
  /** Set true when the inner panel supplies its own top header bar (e.g. map banner or inline edit header). */
  hideHeader?: boolean
  footer?: ReactNode
  ariaLabel?: string
  size?: SlideOverSize
  zIndex?: number
  accentBorderClassName?: string
  bodyClassName?: string
  children: ReactNode
}

/**
 * Reusable generic SlideOverDrawer shell:
 * - Lazy-mounts children ONLY when `open` is true.
 * - Handles Escape-key close (topmost drawer only), backdrop click, and nested body scroll locking.
 * - Renders via `createPortal(..., document.body)` so parent overflow/stacking contexts never clip it.
 */
export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  headerBadges,
  headerActions,
  header,
  hideHeader = false,
  footer,
  ariaLabel,
  size = '2xl',
  zIndex = 60,
  accentBorderClassName = 'border-slate-700',
  bodyClassName = 'p-4',
  children,
}: SlideOverDrawerProps) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return

    const token = Symbol('SlideOverDrawer')
    if (openDrawerStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    openDrawerStack.push(token)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (openDrawerStack[openDrawerStack.length - 1] !== token) return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)

    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      const idx = openDrawerStack.lastIndexOf(token)
      if (idx !== -1) openDrawerStack.splice(idx, 1)
      if (openDrawerStack.length === 0 && savedBodyOverflow !== null) {
        document.body.style.overflow = savedBodyOverflow
        savedBodyOverflow = null
      }
    }
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null

  const resolvedAriaLabel =
    ariaLabel || (typeof title === 'string' ? title : 'Details Drawer')

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={resolvedAriaLabel}
      style={{ zIndex }}
      className="fixed inset-0 flex h-dvh max-h-dvh justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex h-full w-full ${SIZE_MAX_WIDTH[size]} flex-col overflow-hidden border-l ${accentBorderClassName} bg-[#0B1220] text-slate-100 shadow-2xl`}
      >
        {!hideHeader &&
          (header ? (
            <div className="shrink-0 border-b border-slate-800 bg-slate-900/90">
              {header}
            </div>
          ) : (
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {title && (
                    <h2 className="truncate text-base font-bold text-white">{title}</h2>
                  )}
                  {headerBadges}
                </div>
                {subtitle && <div className="text-xs text-slate-300">{subtitle}</div>}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {headerActions}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close drawer"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5 text-xs font-bold text-slate-100 transition hover:border-rose-400 hover:bg-rose-600 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Close</span>
                </button>
              </div>
            </div>
          ))}

        <div className={`min-h-0 flex-1 flex flex-col overflow-y-auto ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-slate-800 bg-slate-950/95 px-4 py-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export default SlideOverDrawer
