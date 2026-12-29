'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

type NavItem = { href: string; label: string; help: string; soon?: boolean };
type NavCat = { id: string; label: string; help: string; items: NavItem[] };

const CATEGORIES: NavCat[] = [
  { id: 'setup', label: 'Setup & Data', help: 'Configure your union local name, global dispatch defaults, and bulk-import rosters or skills.', items: [
    { href: '/admin/rules', label: 'Rules & Branding', help: 'Set your union local name, logo, default call end time (23:59), and global dispatch rules.' },
    { href: '/admin/import-export', label: 'Onboarding & Import', help: 'Import or export employee rosters, skills, and historical CSV spreadsheets.' },
    { href: '/admin/venues', label: 'Venues & Employers', help: 'Manage concert venues, arenas, and employer company profiles.', soon: true },
  ]},
  { id: 'contracts', label: 'Contracts & Rates', help: 'Manage Master Union Contracts (CBAs), Employer Rate Sheets, and your full Skills & Positions list.', items: [
    { href: '/admin/cbas', label: 'Master CBAs', help: 'Upload parent union contracts (CBAs), track expiration countdowns, and link child rate sheets.' },
    { href: '/admin/rate-sheets', label: 'Rate Sheets', help: 'Set hourly/show pay rates (Levels 1–30), benefits, overtime rules, and Clone Annual schedules.' },
    { href: '/admin/skills', label: 'Skills & Levels', help: 'View, add, edit default pay levels, or delete your master skills and job positions.' },
  ]},
  { id: 'aliases', label: 'Skill Aliases', help: 'Teach the call-sheet parser how promoter shorthand maps to your real union skills.', items: [
    { href: '/admin/skill-aliases', label: 'Canonical Skill Aliases', help: 'Map incoming abbreviations (like A1, Carp, or Truck Loader) to exact canonical skills.' },
  ]},
  { id: 'roster', label: 'Crew & Roster', help: 'Manage union seniority rankings and referral/dispatch lists used when booking calls.', items: [
    { href: '/admin/seniority', label: 'Seniority List', help: 'View and audit official union seniority numbers and employee roster standings.' },
    { href: '/admin/dispatch-lists', label: 'Dispatch Lists', help: 'Set the default booking list (like WR List) and move crew members between referral lists.' },
  ]},
  { id: 'system', label: 'Security & Reports', help: 'Control user roles, SSN privacy permissions, and administrative audit reports.', items: [
    { href: '/admin/users', label: 'Users & Security', help: 'Assign Admin, Dispatcher, Steward, or Crew roles and control Full SSN report access.' },
    { href: '/admin/reports', label: 'Admin Reports', help: 'Run union-wide hours, employer summaries, and benefit audit reports.', soon: true },
    { href: '/admin/audit', label: 'Audit Logs', help: 'Review system change history and dispatch/payroll audit trails.', soon: true },
  ]},
];

function HelpTip({ text }: { text: string }) {
  return (
    <span className="group/tip relative inline-flex items-center" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      <span className="ml-1 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-current/40 text-[9px] font-bold opacity-75 group-hover/tip:opacity-100">?</span>
      <span className="pointer-events-none invisible fixed z-50 mt-14 w-64 rounded-lg border border-cyan-500/40 bg-slate-950/95 p-2.5 text-left text-[11px] font-normal leading-snug text-slate-100 shadow-2xl group-hover/tip:visible">
        {text}
      </span>
    </span>
  );
}
export default function AdminSubNav() {
  const pathname = usePathname();
  const router = useRouter();
  const matched = CATEGORIES.find(c => c.items.some(i => pathname?.startsWith(i.href)))?.id || 'setup';
  const [manualCat, setManualCat] = useState<{ pathname: string | null; cat: string } | null>(null);
  const cat = manualCat?.pathname === pathname ? manualCat.cat : matched;
  const activeGroup = CATEGORIES.find(c => c.id === cat) || CATEGORIES[0];

  return (
    <nav className="w-full max-w-6xl mx-auto mb-4 rounded-xl border border-slate-700/80 bg-slate-900/95 shadow-lg overflow-visible">
      <div className="flex items-center justify-start px-4 py-2 border-b border-slate-800 bg-slate-950/60 gap-3 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0 pr-2 border-r border-slate-800">
          <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">Admin</span>
        </div>
        <div className="flex items-center gap-1.5">
          {CATEGORIES.map(c => {
            const firstItem = c.items.find(i => !i.soon) || c.items[0];
            const subList = c.items.map(i => i.soon ? `${i.label} (Soon)` : i.label).join(' • ');
            const fullHelp = `${c.help} Submenus: ${subList}.`;
            return (
              <button
                key={c.id}
                type="button"
                title={fullHelp}
                onClick={() => {
                  setManualCat({ pathname, cat: c.id });
                  if (firstItem) router.push(firstItem.href);
                }}
                className={`whitespace-nowrap px-3 py-1 rounded-md text-xs font-bold transition flex items-center ${cat === c.id ? 'bg-slate-800 text-cyan-300 border border-cyan-500/40' : 'text-slate-400 hover:text-white hover:bg-slate-800/50'}`}
              >
                <span>{c.label}</span>
                <HelpTip text={fullHelp} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-start gap-2 px-4 py-2 overflow-x-auto">
        {activeGroup.items.map(tab => {
          const active = pathname === tab.href;
          return (
            <Link key={tab.href} href={tab.soon ? '/admin/rules' : tab.href} title={tab.help} onClick={e => { if (tab.soon) e.preventDefault(); }} className={`whitespace-nowrap px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 ${active ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30' : tab.soon ? 'bg-slate-900/50 text-slate-500 border border-slate-800 cursor-default' : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 hover:text-white'}`}>
              <span>{tab.label}</span>
              <HelpTip text={tab.help} />
              {tab.soon && <span className="text-[9px] uppercase px-1 rounded bg-slate-800 text-slate-400">Soon</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
