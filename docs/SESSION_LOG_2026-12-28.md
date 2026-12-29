# NPware Pro — Session Log (December 28–29, 2026)

## Completed Features & Fixes
1. **CallSteward CS Notes Import & Inline Editing (`CallAssignDrawer.tsx`):**
   - Parsed and imported `cs_notes` into `public.crew_members.cs_notes`.
   - Updated `CallAssignDrawer.tsx` so `CS Notes` wrap cleanly for full-text readability and support inline editing saved directly to Supabase.
2. **Dispatch & Referral Lists Manager (`/admin/dispatch-lists`):**
   - Wired **Dispatch Lists** into `AdminSubNav.tsx` under **Crew & Roster**.
   - Built `DispatchListsClient.tsx` + Server Component `page.tsx` (`export const instant = false`) supporting all 13 imported CallSteward lists (including `WR List` with 320 members), **Default Booking List** (`is_default`) selection, member search, `+ Add` / `Remove`, and 1-click **`Move to...`** list transfers.
3. **Call-Sheet Parser `Loader` vs. `Fly Loader` / `G-Cloader` Fix (AI + Local Parsers):**
   - Deleted legacy typo skill/position `G-Cloader` (`skill_id: 88`, `position_id: 549`) from Supabase and mapped `Loader`, `Loaders`, and `Truck Loader` aliases directly to canonical **`Loaders` (L1, `skill_id: 257`, `position_id: 634`)**.
   - Added explicit `Loader` vs. `Fly Loader` guardrails across **both** the AI parser (`/api/parse-callsheet/route.ts`) and the Local/Offline parser (`src/lib/parserCore.ts` + `src/app/jobs/new/page.tsx`) so `Loader` never cross-matches `Fly Loader` unless `"fly"` appears in the source text.
4. **Admin Sub-Navigation Plain-English Help Bubbles (`AdminSubNav.tsx`):**
   - Added `?` help bubbles to every top-level Admin category (`Setup & Data`, `Contracts & Rates`, `Skill Aliases`, `Crew & Roster`, `Security & Reports`) and every sub-tab button.
   - Configured top-level category help bubbles to automatically list all submenu shortcuts inside each section (`Submenus: ...`).

## Standing Rules & Backlog Notes Added
- **Top-Level Menu Help Bubble Rule:** Every top-level navigation category help bubble must explicitly list all submenu shortcuts inside that section in plain English.
- **Dual-Parser Verification Rule:** Every parser update must be applied and verified across **both** the AI parser and the Local/Offline parser, and documented in `GEMINI.md`.
- **Dispatcher Access Backlog Note:** Grant Dispatchers access to the **Dispatch Lists Manager** later without requiring full Admin privileges.
