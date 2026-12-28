# NPWare Pro — Architecture, Schema & Parser Rules (Anti Handoff)

## 1. Core Architectural & Coding Rules
- **Zero Hardcoding**: Never hardcode employer names, venue names, role titles, or rate numbers in source code. All mappings must resolve dynamically from Supabase (`contracts`, `contract_level_rates`, `rate_sheet_position_overrides`, `positions`, `skills`, `skill_aliases`, `employer_format_memory`).
- **UTF-8 No-BOM File Writes**: Always read and write `.ts`/`.tsx` files with explicit UTF-8 without BOM to prevent mojibake (`Â·`, `Ã‚Â·`).

## 2. Verified Supabase Schema & Query Constraints
- **PostgREST 1,000-Row Cap**: `contract_level_rates` has `30 rows * N contracts` (exceeds 1,000 rows). Always query `.eq('contract_id', rateSheetId)` when resolving rates for an active Rate Sheet rather than fetching the entire table unfiltered.
- **`labor_calls` Foreign Key**: `labor_calls.rate_sheet_id` references legacy `rate_sheets(id)`, NOT `contracts(id)`. Store `rate_sheet_id: null` on `labor_calls` inserts while storing `contract_id: rateSheetId` and `rate_sheet_id: rateSheetId` on `shows`, alongside `resolved_level` and `base_pay_rate` per call row.
- **`contracts` Columns**: Uses `contract_name` (no `title` column).
- **`contract_level_rates` Columns**: Composite key `(contract_id, level_number)` with `base_pay_rate` and `show_call_rate` (no `id` column).

## 3. Call-Sheet AI Parser & Role Resolution Rules
- **Preserve Leadership Prefixes (`Head` / `Lead`)**: Never strip `Head` or `Lead` from titles (`Head Electrician`, `Head Rigger`, `Head Audio`, `Head Carpenter`, `Lead Rigger`) in either the Gemini prompt (`src/app/api/parse-callsheet/route.ts`) or `resolveCanonicalSkillName` (`src/lib/parserCore.ts`).
- **Same-Department `Head` Matching**: In `fuzzyMatch` (`src/app/jobs/new/page.tsx`), a `Head <Dept>` role must only match a `Head` position sharing a non-`head`/`lead` department token.
- **Exact Position Priority Over Stale Memory**: Check exact `positions.position_title` match before falling back to `employer_format_memory` so stale memory entries never override an exact title match.
- **Functional State Updates**: Always use functional `setCalls((prev) => ...)` in `/jobs/new` so consecutive field updates (`position_id` + `level_override`) never overwrite each other.

## 4. Next Up
1. Build the **1-Line Fast Manual Call Builder** (`8 riggers, 24 hands, 8 loaders`) + Role Quick-Chips on `/jobs/new`.
2. Test **AVE parser jobs** end-to-end.
3. Complete full **Dispatch -> Timecards -> Payroll -> Billing** walkthrough.