export default function LoadingJobs() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 text-xs text-slate-100">
      <div className="h-7 w-64 animate-pulse rounded bg-slate-800" />
      <div className="h-9 w-full animate-pulse rounded bg-slate-900" />
      <div className="h-96 w-full animate-pulse rounded border border-slate-800 bg-slate-900" />
    </div>
  )
}