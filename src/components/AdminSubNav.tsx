'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

const CATEGORIES = [
  { id: 'setup', label: 'Setup & Data', items: [
    { href: '/admin/rules', label: 'Rules & Branding' },
    { href: '/admin/import-export', label: 'Onboarding & Import' },
    { href: '/admin/venues', label: 'Venues & Employers', soon: true },
  ]},
  { id: 'contracts', label: 'Contracts & Rates', items: [
    { href: '/admin/cbas', label: 'Master CBAs' },
    { href: '/admin/rate-sheets', label: 'Rate Sheets' },
    { href: '/admin/skills', label: 'Skills & Levels' },
  ]},
  { id: 'aliases', label: 'Skill Aliases', items: [
    { href: '/admin/skill-aliases', label: 'Canonical Skill Aliases' },
  ]},
  { id: 'roster', label: 'Crew & Roster', items: [
    { href: '/admin/seniority', label: 'Seniority List' },
    { href: '/admin/referrals', label: 'Referral Tiers', soon: true },
  ]},
  { id: 'system', label: 'Security & Reports', items: [
    { href: '/admin/users', label: 'Users & Security' },
    { href: '/admin/reports', label: 'Admin Reports', soon: true },
    { href: '/admin/audit', label: 'Audit Logs', soon: true },
  ]},
];

export default function AdminSubNav() {
  const pathname = usePathname();
  const router = useRouter();
  const matched = CATEGORIES.find(c => c.items.some(i => pathname?.startsWith(i.href)))?.id || 'setup';
  const [manualCat, setManualCat] = useState<{ pathname: string | null; cat: string } | null>(null);
  const cat = manualCat?.pathname === pathname ? manualCat.cat : matched;
  const activeGroup = CATEGORIES.find(c => c.id === cat) || CATEGORIES[0];

  return (
    <nav className="w-full max-w-6xl mx-auto mb-4 rounded-xl border border-slate-700/80 bg-slate-900/95 shadow-lg overflow-hidden">
      <div className="flex items-center justify-start px-4 py-2 border-b border-slate-800 bg-slate-950/60 gap-3 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0 pr-2 border-r border-slate-800">
          <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">Admin</span>
        </div>
        <div className="flex items-center gap-1.5">
          {CATEGORIES.map(c => {
            const firstItem = c.items.find(i => !i.soon) || c.items[0];
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setManualCat({ pathname, cat: c.id });
                  if (firstItem) {
                    router.push(firstItem.href);
                  }
                }}
                className={`whitespace-nowrap px-3 py-1 rounded-md text-xs font-bold transition ${cat === c.id ? 'bg-slate-800 text-cyan-300 border border-cyan-500/40' : 'text-slate-400 hover:text-white hover:bg-slate-800/50'}`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-start gap-2 px-4 py-2 overflow-x-auto">
        {activeGroup.items.map(tab => {
          const active = pathname === tab.href;
          return (
            <Link key={tab.href} href={tab.soon ? '/admin/rules' : tab.href} onClick={e => { if (tab.soon) e.preventDefault(); }} className={`whitespace-nowrap px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${active ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30' : tab.soon ? 'bg-slate-900/50 text-slate-500 border border-slate-800 cursor-default' : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 hover:text-white'}`}>
              <span>{tab.label}</span>
              {tab.soon && <span className="text-[9px] uppercase px-1 rounded bg-slate-800 text-slate-400">Soon</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
