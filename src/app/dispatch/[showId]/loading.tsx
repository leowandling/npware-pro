export default function LoadingDispatchShow() {
  return (
    <div className="space-y-3 text-xs text-white animate-pulse">
      <div className="rounded-lg border border-slate-800 bg-[#1E293B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="space-y-1.5">
            <div className="h-3.5 w-32 rounded bg-slate-700" />
            <div className="h-6 w-64 rounded bg-slate-700" />
          </div>
          <div className="flex gap-2">
            <div className="h-7 w-28 rounded bg-slate-800" />
            <div className="h-7 w-28 rounded bg-slate-800" />
            <div className="h-7 w-24 rounded bg-slate-800" />
          </div>
        </div>
        <div className="flex flex-wrap gap-4">
          <div className="h-4 w-44 rounded bg-slate-800" />
          <div className="h-4 w-40 rounded bg-slate-800" />
          <div className="h-4 w-36 rounded bg-slate-800" />
        </div>
      </div>
      <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-2.5">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="h-8 w-full rounded bg-slate-800/70" />
        ))}
      </div>
    </div>
  )
}
