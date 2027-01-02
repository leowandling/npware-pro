# Dual-Parser Parity (Dec 30, 2026)
- Route CSV/TSV via XLSX.read + extractMatrixCalls at top of /api/parse-callsheet.
- Keep normalizeMatrixRole & display_in_dispatch documented across AI & Local.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Session Wrap — Jan 1, 2027 (Auth, Security Tiers, Ask CBA & Default View Modes)
- **Multi-Browser Auth & Sign Out:** Added `/api/auth/session` first-party `Set-Cookie` sync, `/logout` route, and top-header + sidebar Sign Out buttons across Chrome, Edge, and Firefox.
- **4-Tier Security Audit:** Verified `ADMIN` (`leowandling@gmail.com`, `lwandling@outlook.com`), `DISPATCHER`, `STEWARD` (`leo@stageevents.com` test login), and `CREW` (database default) enforcement in `src/middleware.ts`, `src/components/AppShell.tsx`, and `crew_members`.
- **Ask CBA Visibility:** Kept the Ask CBA button and `ContractAssistantDrawer` permanently visible on Steward and Dispatch views without loading flicker.
- **Default View Modes:** Dispatch defaults to Bulk (`fillMode = 'GROUPED'`); Steward defaults to un-grouped (`groupBySkill = false`) with special columns collapsed (`showExtraRatesOverride = false`).
- **Queued Polish Item:** Add helpful status messaging and active role/tier badge around the Sign In / Sign Out and Top-Right Account Bar.

## Antigravity Priority #1 — Jan 2, 2027
- **Pre-indexed `rowsByDateMap`:** O(1) day and "All Dates" switching on Steward and Dispatch grids.
- **Grid Virtualization:** Implement `@tanstack/react-virtual` + `React.memo` virtualization on Steward and Dispatch grids.
- **Guardrail:** Keep `src/app/admin/cbas/page.tsx` completely untouched.