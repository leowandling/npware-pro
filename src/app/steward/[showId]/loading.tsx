export default function LoadingStewardShow() {
  return (
    <div className="space-y-3 text-xs text-white animate-pulse">
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-36 rounded-lg bg-slate-800" />
            <div className="h-6 w-64 rounded bg-slate-700" />
          </div>
          <div className="flex gap-2">
            <div className="h-8 w-40 rounded bg-slate-800" />
            <div className="h-8 w-28 rounded bg-slate-800" />
            <div className="h-8 w-24 rounded bg-slate-800" />
          </div>
        </div>
        <div className="h-8 w-full rounded bg-slate-900" />
      </div>
      <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-2">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div key={idx} className="h-7 w-full rounded bg-slate-800/70" />
        ))}
      </div>
    </div>
  )
}
