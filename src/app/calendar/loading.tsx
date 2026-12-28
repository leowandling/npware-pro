export default function LoadingCalendar() {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="h-28 rounded-lg border border-zinc-800 bg-zinc-900/95" />
      <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
        <div className="h-9 border-b border-zinc-800 bg-zinc-900" />
        <div className="divide-y divide-zinc-800">
          {Array.from({ length: 5 }).map((_, wIdx) => (
            <div key={wIdx} className="grid grid-cols-7 divide-x divide-zinc-800/80">
              {Array.from({ length: 7 }).map((__, dIdx) => (
                <div key={dIdx} className="h-24 p-2 space-y-1.5">
                  <div className="ml-auto h-3 w-4 rounded bg-zinc-800" />
                  <div className="h-4 w-full rounded bg-zinc-900" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
