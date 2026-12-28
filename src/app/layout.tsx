import './globals.css'
import { AppShell } from '@/components/AppShell'

export const metadata = {
  title: 'NPware Pro — Dispatch & Payroll',
  description: 'Call Steward & Labor Dispatch Platform',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-[#111827] text-slate-100 antialiased" suppressHydrationWarning>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  )
}
