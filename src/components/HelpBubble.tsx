'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface HelpBubbleProps {
  text: string
  title?: string
  align?: 'center' | 'left' | 'right'
}

interface TooltipPosition {
  left: number
  top: number
  width: number
  arrowLeft: number
  placement: 'top' | 'bottom'
}

/**
 * Compact "?" help badge that renders a 100% solid opaque, high-contrast
 * portal tooltip on hover or click without getting clipped by overflow containers.
 */
export function HelpBubble({ text, title, align = 'center' }: HelpBubbleProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<TooltipPosition | null>(null)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<number | null>(null)

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const computePosition = useCallback((): TooltipPosition | null => {
    const el = triggerRef.current
    if (!el || typeof window === 'undefined') return null
    const rect = el.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const width = Math.min(288, Math.max(220, viewportW - 24))
    const centerX = rect.left + rect.width / 2

    let left =
      align === 'left'
        ? rect.left
        : align === 'right'
          ? rect.right - width
          : centerX - width / 2

    left = Math.max(12, Math.min(left, viewportW - width - 12))
    const arrowLeft = Math.max(12, Math.min(centerX - left, width - 12))
    const placeAbove = rect.bottom + 180 > viewportH && rect.top > 180

    return {
      left,
      top: placeAbove ? rect.top - 8 : rect.bottom + 8,
      width,
      arrowLeft,
      placement: placeAbove ? 'top' : 'bottom',
    }
  }, [align])

  const openPopover = useCallback(() => {
    clearCloseTimer()
    setPos(computePosition())
    setOpen(true)
  }, [clearCloseTimer, computePosition])

  const scheduleClose = useCallback(() => {
    clearCloseTimer()
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false)
    }, 120)
  }, [clearCloseTimer])

  useEffect(() => {
    return () => clearCloseTimer()
  }, [clearCloseTimer])

  useEffect(() => {
    if (!open) return

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        triggerRef.current?.contains(target) ||
        tooltipRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }

    const onViewportChange = () => {
      setPos(computePosition())
    }

    document.addEventListener('mousedown', onDocMouseDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onViewportChange, true)
    window.addEventListener('resize', onViewportChange)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onViewportChange, true)
      window.removeEventListener('resize', onViewportChange)
    }
  }, [open, computePosition])

  const tooltipNode =
    open && pos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
            style={{
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              width: `${pos.width}px`,
              backgroundColor: '#020617',
              opacity: 1,
            }}
            className={`fixed z-[9999] ${
              pos.placement === 'top' ? '-translate-y-full' : ''
            } whitespace-normal rounded-lg border-2 border-cyan-400 bg-slate-950 opacity-100 p-3 text-left text-[11px] font-medium leading-relaxed text-slate-50 shadow-2xl shadow-black`}
          >
            {title && (
              <span className="mb-1 block text-xs font-bold text-cyan-300">
                {title}
              </span>
            )}
            <span className="block text-slate-50">{text}</span>
            <span
              style={{ left: `${pos.arrowLeft}px` }}
              className={`pointer-events-none absolute -translate-x-1/2 border-[6px] border-transparent ${
                pos.placement === 'top'
                  ? 'top-full border-t-cyan-400'
                  : 'bottom-full border-b-cyan-400'
              }`}
            />
          </div>,
          document.body
        )
      : null

  return (
    <span
      ref={triggerRef}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={openPopover}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (open) {
            clearCloseTimer()
            setOpen(false)
          } else {
            openPopover()
          }
        }}
        onFocus={openPopover}
        onBlur={scheduleClose}
        aria-label={title ? `Help: ${title}` : 'Help'}
        aria-expanded={open}
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-cyan-400 bg-cyan-950 text-[10px] font-bold leading-none text-cyan-200 transition hover:bg-cyan-400 hover:text-slate-950 focus:outline-none focus:ring-2 focus:ring-cyan-400"
      >
        ?
      </button>
      {tooltipNode}
    </span>
  )
}
