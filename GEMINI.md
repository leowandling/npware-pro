# NPware Pro â€” Master Rules, Access Blueprint & Roadmap

## 1. Core Engineering & Coding Standards
- **Zero Hardcoding:** Never hardcode union names, logos, rates, overtime rules, meal windows, or benefit percentages. Tie all logic to configurable Admin/Rate Sheet variables (ules_json, local_holidays, eferral_lists, ate_sheet_position_overrides).
- **Clean Skill Names:** Never add venue or employer prefixes to skill or position names (use Steward, not SAP Steward).
- **Modular Code & UTF-8:** Keep React/JSX files modular and write all files in UTF-8 without BOM.
- **Table Navigation:** Reuse src/lib/tableNav.ts (gridCellProps, handleTableArrowKey) for Excel-style Up/Down/Left/Right/Enter arrow-key navigation across editable grids.
- **Privacy & Security:** Mask SSNs to L4 (L4SS) in all standard UI views; restrict Full SSN visibility to authorized Admin reports (can_view_full_ssn).

## 2. Dispatch Architecture & Guardrails (Current Priority)
- **Strict Separation from Payroll:** Dispatch views block same-day double-bookings (every new call defaults to end time 23:59 unless explicitly overridden) and vacation/day-off blocks. Do NOT show turnaround or 6th/7th consecutive day warnings in Dispatchâ€”reserve those exclusively for /steward/[showId].
- **CallAssignDrawer.tsx:** Filter candidates strictly to crew qualified for the active call's skill/position, sorted by referral list tier (eferral_lists) and seniority. Display 5 color-coded candidate status badges (**Available**, **Passed**, **Declined**, **Vacation / Day Off**, **Booked: [Show Name]**) and the technician's preferred contact method pill (**Instant Work Call Web Push**, **Email**, or **Phone/SMS**).
- **Group View & Reconfirmation:** Support both Individual Calls and Group/Bulk Calls filling, bulk call-time edits, AF (Autofill) checkboxes, and an automatic reconfirmation queue when call times change.
- **CallSteward Parity Suite:** Master color-coded Monthly Dispatch Calendar with quick-preview job modals, Job Details Command Center (KPI alerts, 8-stage Payroll/Paperwork pipeline, Job/Employer chat toggles, audit notes, document uploads), Phone Sheet view (Confirm/Pass/Decline/Clear/Mark Called/Notify, Batch Notify, Notify/Action logs), Printable Sign-In Sheet, Clone Job modal (with optional "Copy assignments?" conflict check), and live presence badges.
## 3. Steward Reconciliation Grid (/steward/[showId]) & Payroll Math
- **Layout & Navigation:** Clean Aâ€“Z spreadsheet grid (sorted by Last Name, First Name) with position-grouping toggle, keyboard row-down navigation, and interactive ADP / ABI entry checkmarks.
- **Manual Steward Overrides:** Never auto-populate meal penalties (M_P_Hrs) or overnight double-time (12:00 AMâ€“7:00/8:00 AM); show visual window alerts so the steward enters them manually.
- **6th/7th Consecutive Day Alerts:** Track across multi-venue shows (event_series + fuzzy event match) and employer-wide schedules; display a high-visibility flashy alert badge for Event 6th/7th days and a muted badge for Employer 6th/7th days.
- **Payroll Blocks & Spare Columns:** Support numbered payroll blocks (Payroll 1, Payroll 2, + Add Payroll) with an active checkbox scoping Vacation (Vac) and benefits to that period. Place the 4 spare column pairs (spSho 1 with editable label, spSho 2, Spec 1, Spec 2) immediately before SubTot and benefits (Vac, Gross, Flex, 401k, Dues).
- **Access DB Formula Parity (docs/Access_Blueprint_*.txt):**
  - OT_RATE = Int(-100*(cRate*1.5)*1)/-100, DT_RATE = cRate*2, HDT_RATE = cRate*2.5
  - CSubTotal = HrsSubToT + MP_TOT + REC_TOT + ShCallSubToT + TA_SubToT + SPEC_R_TOT
  - VacTot = CSubTotal * Vac_Plan; Gross = CSubTotal + VacTot; Flex = Gross * Flex_Plan; 401k = Gross * Ret_Plan; Dues = Gross * 134_Dues
  - Key Access tables: Employees, Projects, Project Hours, Tech_Jobs (PayLevels 1â€“30), Rates ([1]..[30], SHO1..SHO8), StewardsReport, crew_infractions.

## 4. Rates Admin, AI Parsers & Scaling Roadmap
- **Master CBAs & Rate Sheets:** Separate parent CBAs (contract_start_date, contract_end_date with 365-day expiration countdown) from child rate sheets (ules_json, ate_sheet_position_overrides, Clone Annual with COLA %). Support PayLevels 1â€“30, custom benefit definitions (% Gross, % Straight-Time, Flat $/Hr), and Dual-Rate / Split-Department shifts on the same day.
- **Intake & Parsers:** /jobs/new requires selecting Employer first (filtering to active rate sheets), Test Mode toggle (zzzzz_ prefix), manual review lock before saving, and /api/parse-callsheet (gemini-3.5-flash-lite) with silo grouping. /api/parse-ratesheet includes a Level 1â€“30 admin review/edit screen and canonical skill creation.
- **Reports & Technician Portal:** 19-tile Reports Hub (including instant Employee Rate Sheet switcher on Employee Reports, Aâ€“Z ABI Quick-Entry + CSV export, Technician Shift Count & Hours report, and crew_infractions E-Board reports) plus mobile technician calendar and Wishlist.
- **Venues & Google Maps:** Venue forms (src/app/venues/page.tsx, QuickAddEntityModals.tsx) must include Google Maps address autocomplete/preview (supporting NEXT_PUBLIC_GOOGLE_MAPS_API_KEY with automatic zero-key embed fallback) and store map_url / coordinates alongside dock and parking instructions.

- **Venues & Dispatch Map Previews:** Reuse src/components/VenueMapField.tsx (Places autocomplete with automatic zero-key Google Maps iframe fallback + directions link) in src/app/venues/page.tsx, QuickAddEntityModals.tsx, and the Dispatch Job Quick-Preview Modal alongside dock/parking instructions.

- **Map Previews Everywhere:** Display VenueMapCard (live Google Maps embed/pin, address, dock/parking notes, and directions link) inside the Dispatch Show View (dispatch/[showId]), the User Calendar click modal (calendar), the Dispatch Job Quick-Preview Modal, and Venue forms.

- **Clickable Venue Edit in Dispatch:** Clicking a venue badge or map header in /dispatch, /dispatch/[showId], or the Job Quick-Preview Modal opens VenueEditModal inline (with VenueMapField autocomplete/preview, phone, and dock/parking instructions) and refreshes the active view on save.
- **Compact Map Thumbnails & Modal Close:** Keep VenueMapCard map embeds sized as compact thumbnails (max-h-28) by default with an optional expand toggle, and ensure all modals (VenueEditModal, Dispatch/Calendar popups) cap height at max-h-[85vh] overflow-y-auto and close via X, Cancel, backdrop click, and Escape.
- **Venue Calendar Colors & Clean Calendar Calls Modal:** Venues store calendar_color (with a preset + hex color picker in enues/page.tsx and VenueEditModal.tsx) to color-code /calendar job pills. Clicking a job on /calendar opens a dedicated compact CalendarJobCallsModal displaying only Date, Position, Techs Assigned, and Start Time, governed by an Admin Show/Hide Calls toggle (org_settings.show_calendar_calls).
- **Supabase MCP Schema Edits:** Whenever creating or altering live Supabase tables, columns, indexes, or RLS policies via MCP, always save a matching idempotent .sql file in supabase/migrations/ so Git and other machines stay in sync.
## Extended NPware Pro Feature Roadmap (15+ Core & AI Features)

### Layer 1: Smarter Intake & AI Parsing
1. **Employer Format Memory:** Remember layout signatures per employer so recurring call sheets map columns, times, and silos automatically.
2. **Automatic Rate-Sheet Cross-Checking:** Match parsed roles against active contract levels (1â€“30), flag unmapped skills for instant canonical creation (+ Add & Map), and verify dollar rates before saving.
3. **Rule Extraction into ules_json:** Auto-populate overtime windows, meal rules, and minimums from uploaded rate sheets into structured JSONB toggles.
4. **Crew Headcount & Skill Gap Prediction:** Analyze incoming call sheets against active roster availability and flag short-handed positions early.

### Layer 2: Intelligent Dispatch Assist
5. **Best-Fit Candidate Ranking:** Rank eligible crew by seniority, list tier, venue familiarity, Wishlist match, and consecutive-day awareness.
6. **Automated Staggered Offer Waves:** Send timed dispatch offer waves with auto-escalation when calls go unanswered.
7. **Natural-Language Dispatch Search:** Query the candidate pool in plain English (e.g., *"Available A1s who worked SJCC last month"*).
8. **AI Call-Out & Emergency Fill Autopilot:** Rapidly fill last-minute call-outs using ranked standby candidates and instant multi-channel alerts.
### Layer 3: Proactive Steward & Payroll Guardrails
9. **Pre-Payroll Anomaly Audit:** Flag missing meals, $0 rates, unverified walk-ins, and unexpected OT spikes before ABI/ADP export.
10. **Multi-Venue 6th/7th-Day Exposure Radar:** Track cumulative consecutive workdays across shows and employers (flashy badge for Event, muted badge for Employer) for manual verification.
11. **AI Steward Floor-Note Summarizer:** Convert raw show-floor notes into formatted E-Board or Business Agent reports (referencing crew_infractions when applicable).
12. **Voice-to-Grid Steward Assistant & Photo OCR:** Dictate floor adjustments or scan paper tear-offs/sign-in sheets directly into draft grid rows.

### Layer 4: Contract, Operations & National Scaling
13. **Dual-Pipeline CBA Uploader & "Ask Your CBA" Q&A:** Separate parent CBAs (contract_start_date / contract_end_date with 365-day BA expiration alerts) from annual rate sheets, paired with a cited CBA Q&A copilot and pre-Clone Annual diffing.
14. **Employer Proposal Estimator & Dispute Explainer:** Generate labor quotes from historical call patterns and tie invoice premiums directly to CBA clauses.
15. **Legacy-to-NPware Onboarding Translator & National Scaling:** AI CSV/Excel mapper for new locals plus 6 scaling pillars: mid-show rate transitions, local_holidays, dynamic eferral_lists, Dual-Rate / Split-Department shifts on the same day, configurable rounding/minimums, and custom taxable vs. non-taxable payroll flags.
16. **Call Steward Parity & Live Presence:** Master color-coded /calendar, 8-stage Payroll Pipeline, Bulk Assign candidate pool, Phone Sheet, 19-tile Reports Hub (with Employee Rate Sheet switcher), and live "Who's viewing this show" badges.
### Additional Granular Specs (Security, Benefits & Phase 2â€“3)
17. **Two-Way AI SMS & Push Concierge:** Parse crew replies for partial-shift availability and status updates into Phone Sheet / Dispatch.
18. **Predictive Overhire & Certification Forecaster:** Forecast seasonal crew shortages and track expiring trade certifications.
19. **Admin User Security & SSN Governance:** Elevated-roles audit list (Admin/Steward/Dispatcher), full-SSN report permission flags, and L4-masked default toggles (***-**-1234) across standard UI views.
20. **Configurable Benefits (Levels 13â€“30) & Clone Annual COLA:** Custom benefit funds (% Gross, % ST, Flat $/Hr, Flat $/Call), Admin Global defaults vs. contract ules_json toggles, 90-day rate sheet alerts, and optional COLA % bump on Clone Annual.
### Steward Grid Layout Rule (/steward/[showId])
- Ensure parent flex/grid containers include min-w-0 max-w-full and the matrix wrapper uses w-full overflow-x-auto so the horizontal scrollbar is always accessible.
- Keep SubTot and Vac pinned via sticky right-0 (with solid opaque backgrounds and left border divider) so totals remain visible at all times without horizontal scrolling.
## Parent Contract (CBA) Parser & Steward Voice/Typed Q&A Spec
- **Schema Hierarchy:** master_contracts (Parent CBA with 	itle, contract_start_date, contract_end_date, clauses_json, default_rules_json, is_test) -> contracts (Child Rate Sheets linked via nullable parent_contract_id, supporting 'None / One-Off' and inheriting parent CBA dates while keeping annual rate sheet dates).
- **Contract Parser (/api/parse-contract & Admin UI):** Upload PDF/DOCX/TXT CBAs with a zzzzz_ Test Mode toggle, extract numbered articles/sections into clauses_json and baseline rules into ules_json, and verify schema foreign keys/RLS before saving.
- **Steward "Ask Your CBA" Copilot (/api/ask-contract):** Drawer on /steward/[showId] scoped to the show's Rate Sheet + Parent CBA, supporting both **typed questions** and **microphone voice input** (Web Speech API transcript), returning answers with exact CBA Article/Section citations.
## Global Admin Features & Unified Parser Audit (ANTI-06)
21. **Admin Global Defaults (dmin_global_settings):** Local-wide default OT thresholds, meal windows, overnight DT windows, 23:59 call lock, and rounding rules inherited by new rate sheets unless overridden.
22. **Global Skill Alias Dictionary (skill_aliases):** Shared synonym mapping (e.g., A1, FOH -> clean canonical skill without venue/employer prefixes) used by both /api/parse-ratesheet and /api/parse-callsheet.
23. **Global Dispatch & Notify Templates:** Local-branded SMS/Email/Push message templates and default wave escalation timers.
24. **Self-Service Payroll Export Profiles:** Configurable ABI/ADP/CSV column mappers, earn codes, and L4-default SSN masking rules.
25. **Global Audit Log & Soft-Delete Vault:** Unified change log and 30-day restore bin across jobs, calls, and steward grids.
### Steward Grid # Meals Column (ANTI-07)
- Place a # Meals input column immediately to the right of DT (ST, OT, DT, # Meals) in src/app/steward/[showId]/page.tsx.
- Never auto-populate # Meals (leave blank by default); store count in steward_time_entries (meals) separately from paid Meal Penalty hours (MP), wire 	ableNav keyboard navigation, and include # Meals in CSV/payroll exports.
### Steward Grid Compact Start & End Time Fields (ANTI-08)
- Add compact 54px 24-hour Start and End text inputs ( 800 ->  8:00 on blur, never <input type="time">) immediately before ST in src/app/steward/[showId]/page.tsx with 	ableNav keyboard navigation.
- Auto-inherit Start from labor_calls.start_time (editable by steward); leave End blank by default (never inheriting dispatch's 23:59 lock) and do not auto-populate meals or overwrite manual ST/OT/DT.
### Steward 6th/7th-Day Clickable Bubble -> Employee Job History (ANTI-09)
- Make the flashy (Event) and muted (Employer) 6th/7th consecutive day alert bubbles on /steward/[showId] clickable buttons.
- Clicking a bubble opens an EmployeeConsecutiveHistoryDrawer showing the technician's 10-day rolling shift history across shows, venues, and employers (date, show, event series, employer, venue, position, times/hours, and numbered streak days Day 1â€“Day 7+) so the steward can visually verify and manually enter 6th/7th-day pay without auto-calculation.
### Steward Grid Compact MM-DD-YY Date Column (ANTI-10)
- Format the Date column on /steward/[showId] as compact zero-padded MM-DD-YY (e.g., 10-09-26) with ont-mono text-xs whitespace-nowrap and tight cell width (w-[74px]) to save horizontal screen space while preserving underlying ISO YYYY-MM-DD sorting/filtering.
## Steward Reconciliation Grid Column & Layout Spec (ANTI-STEWARD-GRID)
- **Column Order:** ADP | Pos | Date (MM-DD-YY, e.g. 10-09-26, w-[74px]) | Assigned Tech | Start (54px 24h text input, inherited from labor_calls.start_time, editable) | End (54px 24h text input, blank by default) | Rate | ST | OT | DT | # Meals (32px count input right after DT, never auto-populated, excluded from SubTot dollar math) | HDR | MP | Sho# | Sho$ | Ext# | ... | SubTot & Vac (pinned via sticky right-0 with opaque backgrounds).
- **Scroll & Navigation:** Restore horizontal scrollbar (w-full overflow-x-auto with min-w-0 max-w-full on parent wrappers) and wire 	ableNav (gridCellProps / handleTableArrowKey) across all editable cells.
### Steward Grid Single-Line & Column Width Refinement (ANTI-STEWARD-GRID-V2)
- Remove the Meal? badge balloon under Assigned Tech so every technician row stays a single compact line.
- Label the # Meals column header simply Meals (with hover title "Number of Meals") and match its exact ST/OT/DT input width (w-[44px]) so all hour/count inputs align uniformly.
## Possible Future Features (Deferred Backlog â€” Do Not Build Yet)
1. **Optional Meal-Window Reminder Alerts/Badges on Steward Grid:** Deferredâ€”stewards track meal breaks and penalties manually per contract rules. Do not auto-render meal warning badges on /steward/[showId].
## Possible Future Features (Deferred Until Solid Alpha Core)
2. **Optional Overnight DT Visual Highlighter:** Subtle highlight for overnight windows without auto-calc.
3. **Photo-to-Grid Tear-Off & Sign-In Sheet OCR:** Scan paper sign-in sheets into draft grid rows.
4. **Voice-to-Grid Show-Floor Dictation:** Hands-free mobile dictation for steward grid updates.
5. **Offline Draft Backup & Auto-Sync (/steward/[showId]):** Local browser cache for spotty venue Wi-Fi.
6. **Two-Way AI SMS & Push Concierge:** Parse crew text replies into Phone Sheet status/notes.
7. **Automated Staggered Offer Waves & Emergency Call-Out Autopilot:** Auto-escalating timed offers.
8. **Predictive Overhire & Certification Forecaster:** Seasonal demand and expiring cert alerts.
9. **Intelligent Employer Proposal & Quote Estimator:** Historical labor cost estimator.
10. **5-Step One-Call Onboarding Wizard & Legacy-to-NPware Translator:** Guided self-onboarding after first 3-4 locals.
11. **Employer Self-Service Web Portal & Direct API Intake:** Direct employer labor request portal.
### Rate Sheet Parser Exception Level Editing (ANTI-11)
- In the rate sheet parser review / position exceptions table (src/app/admin/rate-sheets/page.tsx and src/components/RateSheetLevelBoard.tsx), render an interactive Level 1â€“30 dropdown (<select>) on every parsed row (both unsaved draft parser mode and saved rate sheets) so admins can freely adjust the assigned level before saving.
- Changing a row's Level must immediately update the draft state, recalculate the displayed effective dollar rate from contract_level_rates, and persist to ate_sheet_position_overrides (or update the global skill default when chosen).
### Contract & Rate Sheet Parser Employer Auto-Fill (ANTI-12)
- In /api/parse-ratesheet, /api/parse-contract, and src/app/admin/rate-sheets/page.tsx, extract the employer/signatory company name from the uploaded document and fuzzy-match it against the employers table.
- Automatically pre-select the matched employer_id in the Employer dropdown while keeping the dropdown editable (supporting multi-employer/area CBAs, and showing a + Quick Add Employer badge if the parsed name does not match an existing employer without creating duplicates).
### Rate Sheet Renewal Radar Filtering (ANTI-13)
- In src/app/admin/rate-sheets/page.tsx, filter the top Rate Sheet Renewal Radar banner by default to show **only upcoming expirations** (daysUntilExpiry >= 0 && daysUntilExpiry <= thresholdDays, excluding already-expired and zz-prefixed legacy/test sheets), sorted soonest-expiring first.
- Add a compact "Show Expired (N)" toggle pill inside the radar header so admins can still view past expired sheets on demand without cluttering the default view.
### Steward Payroll Blocks & Aâ€“Z ABI Quick-Entry (ANTI-14)
- Add optional numbered Payroll Blocks (Payroll 1, Payroll 2, + Add Payroll) at the top of /steward/[showId] with Start Date, End Date, Event/ABI ID, and an Active Checkbox that scopes Vacation (Vac) and benefit totals/exports strictly to that period (optional when left unchecked).
- Add an Aâ€“Z ABI Quick-Entry view/mode on /steward/[showId] sorted by Last Name, First Name with row-by-row entry checkmarks, 	ableNav down-arrow navigation, isolated Missed Meal (MP) hours, period-scoped Vacation pay, and a 1-click ABI Batch CSV export.
### Master Contract -> Clone Annual COLA Auto-Fill (ANTI-15)
- Extract scheduled annual wage increases or COLA formulas (nnual_increases_json) in /api/parse-contract on master_contracts.
- In Clone + COLA (src/app/admin/rate-sheets/page.tsx), automatically pre-fill the percentage increase box from the linked parent contract's matching year (with a "From Parent CBA" badge), while keeping the percentage input, CPI index calculator, and individual Level 1â€“30 rates fully editable before saving.
## Post-Audit Cleanup & Hardening Plan (ANTI-16 through ANTI-18)
- **ANTI-16 (DB Grants, Neutral Org Placeholder & zzzzz_ Filters):** Grant SELECT, INSERT on public.security_audit_logs to non (matching its RLS policy), remove duplicate 20261225_dispatch_lists_rls_and_reconfirmation.sql, replace any ...0134 fallback UUIDs with neutral  0000000-0000-0000-0000-000000000000, and add "Hide Test Jobs (zzzzz_)" toggles + [TEST] pills to /dispatch, /calendar, and /reports.
- **ANTI-17 (Generated Supabase Types):** Generate src/types/database.ts from live Supabase schema, type createClient<Database>, and exclude *.cjs scripts in eslint.config.mjs to eliminate @typescript-eslint/no-explicit-any errors.
- **ANTI-18 (React 19 ESLint Compliance):** Clean up eact-hooks/set-state-in-effect and preserve-manual-memoization errors across active Admin, Steward, and Dispatch routes so 
pm run lint passes cleanly.
## TypeScript & React 19 ESLint Standards (ANTI-17 & ANTI-18)
- **Typed Supabase Client:** Always import Database from @/types/database when initializing Supabase clients (createClient<Database>), and replace ny casts in pages/components with generated Tables<'table_name'> row types.
- **React 19 useEffect Hygiene:** Never call setState synchronously inside useEffect (eact-hooks/set-state-in-effect); use async fetch callbacks, derive values during render, or reset state via component key props instead.
- **ESLint Ignores:** Exclude root CommonJS utility scripts (*.cjs) in eslint.config.mjs.
### Master CBA -> Parsed Rate Sheet Initial Inheritance (ANTI-19)
- When a rate sheet is linked to a Parent CBA (parent_contract_id) in src/app/admin/rate-sheets/page.tsx or /api/parse-ratesheet, automatically seed initial (editable) ules_json, benefit percentages, employer, and contract term dates from master_contracts.default_rules_json, letting explicit rate-sheet PDF values take precedence.
- Surface matching year nnual_increases_json COLA percentages from the parent CBA as an editable pre-fill/apply badge during rate sheet parsing and creation (in addition to Clone + COLA).
### "Ask Your CBA" Full-Contract Recall & Synonym Search (ANTI-20)
- Ensure /api/parse-contract stores the complete untruncated CBA text (aw_text) alongside clauses_json and default_rules_json in master_contracts.
- In /api/ask-contract and ContractAssistantDrawer, pass the full aw_text (or all clauses_json + default_rules_json + active Rate Sheet ules_json) to Gemini so synonyms like "sixth consecutive day" / "6th day" / "seventh day" are always found and cited accurately, and clearly show which Parent CBA & Rate Sheet are active in the drawer header.
## Reference Screenshots Directory
- Visual UI reference screenshots (Call Steward parity layouts, Access grids, and mockups) are stored in docs/screenshots/.
- When asked to match or inspect a UI layout, check docs/screenshots/ for matching reference images.

## Standardized PDF Storage & Viewing Pattern (CBAs, Rate Sheets, Dispatch)
- Always store PDFs using \pdf_storage_path\ and \pdf_file_name\ columns backed by a private Supabase Storage bucket (\contract-pdfs\, \atesheet-pdfs\, \dispatch-docs\).
- Always route uploads and viewing through server-side Next.js endpoints (\POST /api//[id]/pdf\ and \GET /api//[id]/pdf\ returning a 302 redirect to a 1-hour signed URL via \SUPABASE_SERVICE_ROLE_KEY\) rather than browser-side \window.open\ popups.
- Always render stored PDF links in UI tables and headers as native \/\/pdf" target="_blank" rel="noopener noreferrer">\ links so browsers never block them.

## UI Naming & Contrast Standard
- **Solid Opaque Help Tooltips (`<HelpBubble>` / `<HelpTip>`):** All `<HelpBubble>` and `<HelpTip>` tooltip popovers across NPware Pro must render via a body portal (`createPortal(..., document.body)`) with viewport-aware positioning and a 100% solid opaque dark background (`bg-slate-950` / `opacity-100`, never `/opacity` modifiers or `backdrop-blur`), a crisp `border-2 border-cyan-400` border, high-contrast `text-slate-50 font-medium leading-relaxed` copy, `shadow-2xl shadow-black`, and `z-[9999]`.

## Org-Level Dispatch & Admin Feature Toggles
- **Optional CBA Visibility on Dispatch (`org_settings.show_cbas_to_dispatch`, boolean, default `true`):** Some locals want dispatchers to view CBA PDFs and use "Ask Your CBA" on Dispatch/Jobs screens, while other locals restrict CBA access to Admins/Business Agents and Stewards. Gate the Dispatch/Jobs **Master CBA selector, CBA PDF links, and "Ask Your CBA" button** behind an org-level toggle in **Admin -> Organization Settings** (mirroring this rule in `.agent/rules/npware-rules.md`).

## Role-Based Master CBA Visibility & Scoping
- **Database Columns (`supabase/migrations/20261226_24_cba_role_access_controls.sql`):** `public.org_settings.show_cbas_to_dispatch` (`boolean NOT NULL DEFAULT true`) and `public.crew_members.is_committee_member` (`boolean NOT NULL DEFAULT false`).
- **Role Scoping (`src/lib/cbaAccess.ts`, `src/lib/useCbaAccess.ts`, `src/lib/cbaAccessServer.ts`):**
  - **Admins (`role === 'ADMIN'`) & Named Committee Members (`is_committee_member === true`):** Full access to all `master_contracts`, CBA PDFs, and Ask Your CBA.
  - **Dispatchers (`role === 'DISPATCHER'`):** Controlled by `org_settings.show_cbas_to_dispatch` in **Admin -> Organization Settings** (`src/app/admin/rules/page.tsx`). When `false`, hide the Master CBA selector, CBA PDF links, and Ask Your CBA button across `/jobs`, `/jobs/new`, `/jobs/[id]/edit`, `/dispatch`, `/dispatch/[showId]`, and `JobQuickPreviewModal`.
  - **Stewards / Crew (non-admin, non-committee):** Strictly restricted to Master CBA(s) attached to show(s) where they are assigned as Steward (`shows.owner_steward_id` or active Steward `call_assignments`). With 1 assigned show CBA, lock the `ContractAssistantDrawer` selector to that CBA; with 0 assigned show CBAs, hide Ask Your CBA & CBA PDF links.
- **Server-Side Enforcement:** Both `GET /api/contracts/[id]/pdf` and `POST /api/ask-contract` verify the caller's Supabase JWT via `auth.getUser(token)` (from `Authorization: Bearer` header or synced `npware_sb_token` / Supabase SSR cookies) and enforce the exact same role/steward scope (`401`/`403` when denied) so restricted users cannot bypass UI hiding via direct URLs.

## End-to-End Call-to-Payroll Walkthrough & Verification Rules
When building, auditing, or running walkthrough tests from incoming call intake through steward payroll sign-off:
1. **Rate Resolution**: Require selecting an Employer first on /jobs/new and /api/parse-callsheet, filter to active Rate Sheets for that Employer (inheriting parent Master CBA contract_id), and resolve ase_pay_rate + show_call_rate from contract_level_rates (Levels 1-30) and ate_sheet_position_overrides using canonical skill names only (zero venue/employer prefixes).
2. **Dispatch Flow**: Default all new call slot end times to 23:59 unless explicitly overridden. Filter CallAssignDrawer.tsx strictly to crew qualified for the call's skill, sort by referral list tier + seniority, show the 5 status badges (Available, Passed, Declined, Vacation / Day Off, Booked: [Show Name]) + preferred contact pill, and enforce 23:59 double-booking and vacation blocks across Individual and Grouped call filling.
3. **Steward Grid & Sign-Off**: Pull confirmed crew into /steward/[showId] sorted A-Z (Last Name, First Name) with 	ableNav arrow navigation. Recalculate ST, OT (1.5x), DT (2.0x), HDT (2.5x), MP, Sho#, Ext #, and the 4 spare columns (spSho 1, spSho 2, Spec 1, Spec 2 with custom editable labels) into SubTot, Vac, Gross, Flex, 401k, and Dues on every keystroke—never auto-populating meals.
4. **Payroll Blocks & Exports**: Support optional numbered Payroll Blocks (Payroll 1, Payroll 2, + Add Payroll) to scope Vac and benefits, display 6th/7th consecutive day alerts (flashy for Event, muted for Employer) for manual verification, and verify Steward sign-off generates the A-Z ABI Quick-Entry report and 1-click CSV export.
5. **Walkthrough Cleanup**: Prefix all end-to-end test jobs with zzzzz_ and delete test records after verification.
## Component Architecture: Standalone Inner + Thin Modal Shell
- Never hardcode modal backdrops, fixed overlays, or drawer wrappers inside core data forms or viewers.
- Build reusable UI panels as standalone inner components (e.g., EmployeeJobHistory, EmployeeEditorForm, JobDetailsForm) that accept data/permission props (canViewRates, canEdit, onSave, onCancel).
- Wrap those inner components in thin, generic Modal or SlideOverDrawer shells only at the page/trigger level so every form works identically in modals, drawers, page tabs, and mobile views.
## Plain-English UI Labels (No Technical Jargon)
- Never display technical developer terms such as "fuzzy", "regex", "parse", or AI vendor names in user-facing labels, placeholders, tooltips, or dropdown options.
- Use plain-English search placeholders like "Search here..." or "Search by name, skill, or show...".
- Describe consecutive-day event matching in Admin and Steward views as "Matching or similar event names" rather than "fuzzy matching".
## Search Input Layout Standard
- Place magnifying glass (and clear 'X') icons on the RIGHT side of all search inputs (right-3), never on the left.
- Keep left padding clean (pl-3 or pl-3.5) and add right padding (pr-9 or pr-10) so typed text never collides with icons.
## Demo-Ready "Wow" Priorities (Overcoming Fear of Change)
- **Adoption Rule:** Preserve familiar Call Steward layouts/workflows while showcasing 5 standout upgrades:
  1. **AI Call Sheet & Rate Sheet Parser + Employer Format Memory** (/api/parse-callsheet, /api/parse-ratesheet)
  2. **"Ask Your CBA" Q&A Copilot & 365-Day Expiration Radar** (section citations + BA/committee countdown)
  3. **Steward A-Z Payroll Grid + 1-Click ABI / CSV Export** (	ableNav, period blocks, split-dept rates, 6th/7th-day flags)
  4. **Dispatcher Shield, Live Presence & Multi-Channel Offer Waves** ("Who's viewing", conflict/vacation pills, audit logs)
  5. **Offline-First Mobile Technician Portal & Digital Tear-Offs** (calendar, wishlists, preferred contact, arena offline mode)
- **Immediate Demo Loop Gate:** Lock down the 3-minute end-to-end walkthrough (/jobs/new zzzzz_ Test Mode parse -> CallAssignDrawer fill -> /steward/[showId] A-Z grid & ABI/CSV export) before building non-core backlog items.
## Business Agent (BA) Contract & Rate Sheet UX Standards
- **Contract Command Center Layout:** Keep Master CBAs (Parent) and Rate Sheets (Child) cleanly separated with plain-English labels (never use "Gemini" or "fuzzy" in UI).
- **Expiration Radar:** Surface **365-day CBA expiration countdowns** and **90-day Rate Sheet renewal alerts** at the top of the Admin/BA Rates screen.
- **1-Click Annual Renewal:** Support **Clone Annual + COLA %** on any rate sheet to advance wage schedule dates, apply % raises across Levels 1-30, inherit parent CBA dates, and preserve ules_json.
- **AI Parse & Side-by-Side Review:** Let BAs upload a CBA or Rate Sheet PDF (/api/.../pdf server-side pattern) and verify/edit extracted Level 1-30 rates, canonical skills (no venue prefixes), and rule toggles before saving.
- **Uncluttered Rule Accordions:** Group ules_json toggles into collapsible plain-English accordions (*Overtime/Turnaround*, *Minimum/Show Calls*, *Meals*, *Benefits/Dues*) with contextual Help Bubbles everywhere and clear "Inherited from Local Defaults" indicators.
## Email Server & Go-Live Checklist
- Admin Email Server settings live in org_settings (email_provider, email_from_name, email_from_address, email_reply_to, esend_api_key, smtp_host, smtp_port, smtp_user, smtp_password, smtp_secure) and /api/send-email.
- **Go-Live Note:** When ready for production, copy the union local's custom SMTP credentials into **Supabase Dashboard -> Project Settings -> Authentication -> SMTP Settings** (and verify SPF/DKIM/DMARC records) so self-serve password resets and auth emails deliver reliably without sandbox rate limits.
## Email Server & Go-Live Checklist
- Admin Email Server settings live in org_settings (email_provider, email_from_name, email_from_address, email_reply_to, esend_api_key, smtp_host, smtp_port, smtp_user, smtp_password, smtp_secure) and /api/send-email.
- **Go-Live Note:** When ready for production, copy the union local's custom SMTP credentials into **Supabase Dashboard -> Project Settings -> Authentication -> SMTP Settings** (and verify SPF/DKIM/DMARC records) so self-serve password resets and auth emails deliver reliably without sandbox rate limits.
## Update Log — Dec 27–28, 2026 (Last 36 Hours)
### Completed Features & Fixes
- **Git & GitHub Sync:** Initialized local Git (main) and synced to https://github.com/leowandling/npware-pro.git (.env.local excluded).
- **Dispatch Candidate Pool (CallAssignDrawer.tsx):** Added 5 color-coded status badges (Available, Passed, Declined, Vacation / Day Off, Booked: [Show Name]), ContactChannelPill, and lowercase call_assignments status normalization ('offered', 'confirmed', 'passed', 'declined').
- **Business Agent Reports & Widgets:** Built ContractRenewalRadarWidget (365-day CBA & 90-day Rate Sheet alerts), TechnicianShiftHoursReport (custom date range + union presets), AbiQuickEntryReport (A–Z grid + CSV export), and EmployerVenueSummaryReport (Employer/Venue shift, hours, wages & trust revenue summary).
- **Steward Grid Multi-Skill Split Shifts (StewardSplitShiftRows.tsx & /steward/[showId]):** Added + Add Shift (up to 3 split sub-rows with Skill, Start, # Meals, End), single-row cumulative ST/OT/DT & benefit roll-up (steward_shift_splits table), narrowed 2-digit columns, and widened Assigned Tech across standard and expanded views.
- **Fast Manual Call Builder & /jobs/new Polish (QuickCallBuilder.tsx & quickCallLineParser.ts):** Added 1-line shorthand entry (8 riggers, 24 hands), dynamic Role Quick-Chips, top ⚡ Save & Fast Call Builder button + jump anchor, and SSR hydration fixes.
- **Dispatch Confirm-All, Position Dropdown & Active Notify Shelf (/dispatch/[showId]):** Added dispatchStewardSync.ts (Confirm All Assigned -> steward_time_entries), inline Position <select> dropdown, Call Steward timers/autofill header controls, and Active Notify / Action Shelf positioned under Jump to Day (clearing/offering sets Pending badge and queues on shelf until confirmed/passed/declined).

### Active Guardrails & Upcoming Priorities
- **Zero-Hardcoding & Plain-English Errors:** No hardcoded local names, skills, or rates; map raw DB/SQL errors to plain-English dialogs (AppDialogHost / ppAlert).
- **Saved for Google Antigravity Quota Reset:** Full page-loading speed audit across all routes and end-to-end visual walkthrough (/jobs/new -> /dispatch/[showId] -> /steward/[showId] -> Reports).
- **Prime Roadmap Additions:** Treasurer Report & Health/Welfare Remittance Report, Admin Dispatch Rules & Rotation Modes console, Mobile PWA Web App, and Super-Admin Tenant Control Panel.

## Dual-Parser Parity Rule (AI + Local/Offline)
- Every parser enhancement, role/note-to-skill mapping, and rate-sheet resolution update in NPware Pro MUST be applied to and verified across **both** the Cloud AI Parser and the Local / Offline Parser.
- Shared post-parse resolution (reading notes + role text, matching default_level from skills, and auto-syncing missing positions) must run in the unified handleParse pipeline so both modes produce consistent results.

- **2026-12-28 Parser Rule (Loader vs Fly Loader):** Verified across both AI parser (/api/parse-callsheet) and Local/Offline parser (parserCore.ts + jobs/new/page.tsx) that Loader / Loaders / Truck Loader never fuzzy-matches Fly Loader unless ly is explicitly present in the source call sheet.

- **UI Help Bubble Rule (Top-Level Menus):** Every top-level navigation category help bubble must explicitly list all submenu pages/shortcuts inside that section (e.g., Crew & Roster -> Seniority List, Dispatch Lists) in plain English so admins immediately see where every sub-screen lives.

## Session Checkpoint (Dec 28–29, 2026)
- **Dispatch Lists Manager (`/admin/dispatch-lists`):** Live under `Admin -> Crew & Roster -> Dispatch Lists` with `is_default` booking list selector (`WR List`), `+ Add` / `Remove`, and 1-click `Move to...` employee transfers. *(Backlog: grant Dispatchers access later without full Admin rights.)*
- **CS Notes (`CallAssignDrawer.tsx`):** Populated `crew_members.cs_notes` and enabled full-text wrapping + inline Supabase save.
- **Parser Rule (`Loader` vs `Fly Loader`):** Verified across **both** AI parser (`/api/parse-callsheet`) and Local/Offline parser (`parserCore.ts` + `jobs/new/page.tsx`) that `Loader` / `Loaders` / `Truck Loader` maps to `Loaders` (L1) and never fuzzy-matches `Fly Loader` unless `"fly"` is in the source text.
- **Admin Navigation Help Bubble Rule:** Every top-level navigation category `?` help bubble must automatically list all submenu shortcuts inside that section (`Submenus: ...`) in plain English.

# Dual-Parser Parity (Dec 30, 2026)
- Route CSV/TSV via XLSX.read + extractMatrixCalls at top of /api/parse-callsheet.
- Keep normalizeMatrixRole & display_in_dispatch documented across AI & Local.

## Session Wrap — Jan 1, 2027 (Auth, Security Tiers & Default View Modes)
- **Multi-Browser Auth & Sign Out:** Added /api/auth/session first-party Set-Cookie sync, /logout route, and top-header + sidebar Sign Out buttons across Chrome, Edge, and Firefox.
- **4-Tier Security Audit:** Verified ADMIN, DISPATCHER, STEWARD, and CREW (default) enforcement in middleware.ts, AppShell.tsx, and crew_members.
- **Default View Modes:** Dispatch defaults to Bulk (illMode = 'GROUPED'); Steward defaults to un-grouped (groupBySkill = false) with special columns collapsed (showExtraRatesOverride = false).
- **Next Up (Antigravity Quota Reset — Jan 2, 2027):** Pre-indexed owsByDateMap (O(1) day switching) + @tanstack/react-virtual & React.memo virtualization on Steward and Dispatch grids, plus helpful status messaging around Sign In / Sign Out & Top-Right Account Bar.