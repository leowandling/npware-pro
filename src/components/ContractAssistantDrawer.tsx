'use client'

import { BookOpenCheck } from 'lucide-react'
import { AskYourCbaPanel, type AskYourCbaPanelProps } from '@/components/AskYourCbaPanel'
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer'

export interface ContractAssistantDrawerProps extends AskYourCbaPanelProps {
  open: boolean
  onClose: () => void
}

/**
 * Thin SlideOverDrawer shell rendering the standalone `AskYourCbaPanel` inside.
 * Lazy-mounts only when `open` is true and shares topmost Escape / backdrop-click behavior.
 */
export function ContractAssistantDrawer({
  open,
  onClose,
  ...panelProps
}: ContractAssistantDrawerProps) {
  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2 text-cyan-300">
          <BookOpenCheck className="h-5 w-5 shrink-0 text-cyan-400" />
          <span>Ask CBA</span>
        </span>
      }
      ariaLabel="Ask CBA"
      size="xl"
      zIndex={9995}
      bodyClassName="p-0 overflow-hidden"
      accentBorderClassName="border-cyan-400/70"
    >
      <AskYourCbaPanel {...panelProps} />
    </SlideOverDrawer>
  )
}

export default ContractAssistantDrawer
