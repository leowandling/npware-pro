'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { HelpBubble } from '@/components/HelpBubble';
import { appAlert } from '@/components/AppDialogHost';
import { normalizeRole } from '@/lib/ssnGovernance';

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type NavItem = { href: string; label: string; help: string; soon?: boolean; adminOnly?: boolean };
type NavCat = { id: string; label: string; help: string; items: NavItem[]; adminOnly?: boolean };

const CATEGORIES: NavCat[] = [
  { id: 'setup', label: 'Setup & Data', help: 'Configure your union local name, global dispatch defaults, and bulk-import rosters or skills.', adminOnly: true, items: [
    { href: '/admin/rules', label: 'Rules & Branding', help: 'Set your union local name, logo, default call end time (23:59), and global dispatch rules.', adminOnly: true },
    { href: '/admin/import-export', label: 'Onboarding & Import', help: 'Import or export employee rosters, skills, and historical CSV spreadsheets.', adminOnly: true },
    { href: '/admin/venues', label: 'Venues & Employers', help: 'Manage concert venues, arenas, and employer company profiles.', soon: true, adminOnly: true },
  ]},
  { id: 'contracts', label: 'Contracts & Rates', help: 'Manage Master Union Contracts (CBAs), Employer Rate Sheets, and your full Skills & Positions list.', adminOnly: true, items: [
    { href: '/admin/cbas', label: 'Master CBAs', help: 'Upload parent union contracts (CBAs), track expiration countdowns, and link child rate sheets.', adminOnly: true },
    { href: '/admin/rate-sheets', label: 'Rate Sheets', help: 'Set hourly/show pay rates (Levels 1–30), benefits, overtime rules, and Clone Annual schedules.', adminOnly: true },
    { href: '/admin/skills', label: 'Skills & Levels', help: 'View, add, edit default pay levels, or delete your master skills and job positions.', adminOnly: true },
  ]},
  { id: 'aliases', label: 'Skill Aliases', help: 'Teach the call-sheet parser how promoter shorthand maps to your real union skills.', adminOnly: true, items: [
    { href: '/admin/skill-aliases', label: 'Canonical Skill Aliases', help: 'Map incoming abbreviations (like A1, Carp, or Truck Loader) to exact canonical skills.', adminOnly: true },
  ]},
  { id: 'roster', label: 'Crew & Roster', help: 'Manage union seniority rankings and referral/dispatch lists used when booking calls.', adminOnly: false, items: [
    { href: '/admin/seniority', label: 'Seniority List', help: 'View and audit official union seniority numbers and employee roster standings.', adminOnly: true },
    { href: '/admin/dispatch-lists', label: 'Dispatch Lists', help: 'Set the default booking list (like WR List) and move crew members between referral lists.', adminOnly: false },
  ]},
  { id: 'system', label: 'Security & Reports', help: 'Control user roles, SSN privacy permissions, and administrative audit reports.', adminOnly: true, items: [
    { href: '/admin/users', label: 'Users & Security', help: 'Assign Admin, Dispatcher, Steward, or Crew roles and control Full SSN report access.', adminOnly: true },
    { href: '/admin/reports', label: 'Admin Reports', help: 'Run union-wide hours, employer summaries, and benefit audit reports.', soon: true, adminOnly: true },
    { href: '/admin/audit', label: 'Audit Logs', help: 'Review system change history and dispatch/payroll audit trails.', soon: true, adminOnly: true },
  ]},
];

export default function AdminSubNav() {
  const pathname = usePathname();
  const router = useRouter();
  const matched = CATEGORIES.find(c => c.items.some(i => pathname?.startsWith(i.href)))?.id || 'setup';
  const [manualCat, setManualCat] = useState<{ pathname: string | null; cat: string } | null>(null);
  const cat = manualCat?.pathname === pathname ? manualCat.cat : matched;
  const activeGroup = CATEGORIES.find(c => c.id === cat) || CATEGORIES[0];
  const [isAdmin, setIsAdmin] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const localRole = typeof window !== 'undefined' ? window.localStorage.getItem('npware_role') : null;
      if (localRole) {
        const norm = normalizeRole(localRole);
        if (active) setIsAdmin(norm === 'ADMIN');
        return;
      }
      const { data: userData } = await sb.auth.getUser();
      if (!userData?.user) {
        if (active) setIsAdmin(false);
        return;
      }
      const user = userData.user;
      const appMetaRole = user.app_metadata?.role;
      if (String(appMetaRole).toLowerCase().trim() === 'admin') {
        if (active) setIsAdmin(true);
        return;
      }
      const { data: crew } = await sb
        .from('crew_members')
        .select('role')
        .or(`auth_user_id.eq.${user.id},email.ilike.${user.email || 'none'}`)
        .maybeSingle();
      const norm = normalizeRole(crew?.role || appMetaRole);
      if (active) setIsAdmin(norm === 'ADMIN');
    })();
    return () => { active = false; };
  }, []);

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
            const isCategoryRestricted = !isAdmin && c.adminOnly;

            return (
              <div
                key={c.id}
                className={`whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-bold transition flex items-center gap-1.5 ${
                  cat === c.id
                    ? 'bg-slate-800 text-cyan-300 border border-cyan-500/40'
                    : isCategoryRestricted
                      ? 'text-slate-400/80 hover:bg-slate-800/40'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <button
                  type="button"
                  title={fullHelp}
                  onClick={async () => {
                    if (isCategoryRestricted) {
                      await appAlert(
                        'Administrative sections require an administrator account. As a dispatcher, you have full access to Dispatch Lists under Crew & Roster.',
                        { title: 'Administrator Privileges Required' }
                      );
                      return;
                    }
                    setManualCat({ pathname, cat: c.id });
                    if (firstItem) router.push(firstItem.href);
                  }}
                  className="inline-flex items-center gap-1 focus:outline-none"
                >
                  <span>{c.label}</span>
                  {isCategoryRestricted && (
                    <span className="rounded bg-slate-800/80 px-1 py-0.2 text-[9px] font-normal uppercase text-amber-400 border border-amber-500/20">
                      Admin
                    </span>
                  )}
                </button>
                <HelpBubble text={fullHelp} title={c.label} align="left" />
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-start gap-2 px-4 py-2 overflow-x-auto">
        {activeGroup.items.map(tab => {
          const active = pathname === tab.href;
          const isTabRestricted = !isAdmin && tab.adminOnly;

          return (
            <div
              key={tab.href}
              className={`whitespace-nowrap px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                active
                  ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30'
                  : tab.soon
                    ? 'bg-slate-900/50 text-slate-500 border border-slate-800 cursor-default'
                    : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {isTabRestricted ? (
                <button
                  type="button"
                  onClick={async () => {
                    await appAlert(
                      'This administrative screen requires full administrator privileges. Dispatchers have access to Dispatch Lists.',
                      { title: 'Administrator Privileges Required' }
                    );
                  }}
                  className="flex items-center gap-1 text-slate-400 hover:text-amber-300"
                >
                  <span>{tab.label}</span>
                  <span className="text-[9px] uppercase px-1 rounded bg-slate-900 text-amber-400 border border-amber-500/20">Admin</span>
                </button>
              ) : (
                <Link
                  href={tab.soon ? '/admin/rules' : tab.href}
                  title={tab.help}
                  onClick={e => { if (tab.soon) e.preventDefault(); }}
                  className="flex items-center gap-1 text-inherit"
                >
                  <span>{tab.label}</span>
                  {tab.soon && <span className="text-[9px] uppercase px-1 rounded bg-slate-800 text-slate-400">Soon</span>}
                </Link>
              )}
              <HelpBubble text={tab.help} title={tab.label} align="left" />
            </div>
          );
        })}
      </div>
    </nav>
  );
}
