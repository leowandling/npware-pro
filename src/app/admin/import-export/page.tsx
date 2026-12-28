'use client';
import { useState } from 'react';
import Link from 'next/link';
import AdminSubNav from '@/components/AdminSubNav';
import ImportExportWizard from '@/components/ImportExportWizard';
import AccessJobsHoursImporter from '@/components/AccessJobsHoursImporter';

const STEPS = [
  { id: 1, title: '1. Local Branding & Rules', desc: 'Set Local #, logo, dispatch rules, and fringe defaults.', kind: null, link: '/admin/rules' },
  { id: 2, title: '2. Employers & Venues', desc: 'Import client & payroll companies (ignores duplicate company names).', kind: 'employers' as const },
  { id: 3, title: '3. Skills & Global Levels', desc: 'Import call sheet positions & default pay levels (1-12).', kind: 'skills' as const },
  { id: 4, title: '4. Crew Roster', desc: 'Import technicians with multi-signal same-name collision checks.', kind: 'employees' as const },
  { id: 5, title: '5. Crew Skills & Go-Live', desc: 'Assign skills to technicians & verify first live call sheet.', kind: 'skills' as const },
  { id: 6, title: '6. CSV Importer: Jobs & Hours', desc: 'Bulk-import Jobs, Crew, Shift Hours, and Positions from standardized CSV files.', kind: null },
];

export default function AdminImportExportPage() {
  const [step, setStep] = useState(4);
  const active = STEPS.find(s => s.id === step) || STEPS[3];

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-4 text-slate-100">
      <AdminSubNav />
      <div className="rounded-xl border border-slate-800 bg-[#1E293B] p-4 space-y-4">
        <div>
          <h1 className="text-lg font-bold text-white">Self-Service Onboarding &amp; Data Import / Export</h1>
          <p className="text-xs text-slate-400">5-step local setup wizard with smart deduplication (email, 10-digit phone, and same-name collision review).</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
          {STEPS.map(s => (
            <button key={s.id} type="button" onClick={() => setStep(s.id)} className={`p-2.5 rounded-lg border text-left transition ${step === s.id ? 'border-cyan-400 bg-cyan-950/40 text-white' : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800'}`}>
              <div className="text-xs font-bold">{s.title}</div>
              <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{s.desc}</div>
            </button>
          ))}
        </div>
        <div className="rounded-lg border border-slate-700 bg-slate-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-cyan-300">{active.title}</h2>
              <p className="text-xs text-slate-400">{active.desc}</p>
            </div>
            {active.link && <Link href={active.link} className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400">Open Rules Console</Link>}
          </div>
          {step === 6 ? <AccessJobsHoursImporter /> : active.kind ? <ImportExportWizard key={active.id} kind={active.kind} /> : (
            <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              Placeholder wired to <span className="text-cyan-300 font-semibold">/admin/rules</span>. Configure your Local name, logo, and global dispatch toggles there, then advance to Step 2.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
