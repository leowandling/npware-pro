export default function LoadingDispatchDirectory() {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="h-28 rounded-lg border border-slate-800 bg-[#1E293B]" />
      {Array.from({ length: 8 }).map((_, idx) => (
        <div
          key={idx}
          className="grid grid-cols-1 items-center gap-3 rounded-lg border border-slate-800 bg-[#1E293B] p-3 lg:grid-cols-12"
        >
          <div className="h-12 rounded bg-slate-800 lg:col-span-4" />
          <div className="h-12 rounded bg-slate-800 lg:col-span-3" />
          <div className="h-12 rounded bg-slate-800 lg:col-span-5" />
        </div>
      ))}
    </div>
  )
}
