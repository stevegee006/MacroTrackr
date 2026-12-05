# MacroTrackr UX Redesign Spec

Source: UX review of https://macros.geehive.com on 2026-12-05.
Goal: fewer taps to log food, one home screen, consistent numbers.

Work through the phases in order. Each phase should ship on its own and leave the app working
(one web redeploy plus one TestFlight build per phase, since the nav is shared by both).
Before starting a phase, read the relevant existing components and routes and confirm the plan
with the author.
Keep the current dark theme, colors, and fonts. Macro colors stay: protein red, carbs orange,
fat blue, fiber green, sugar purple.

Mockups (sample data): [`ux-mockups/`](ux-mockups/). Where a mockup and this spec disagree,
this spec wins; the differences are listed under "Mockup deltas" at the end.

**Revision 2026-12-05 (review with Claude).** Changes from the first draft:
- Keep the macro **rings**, nested (calories outside, protein, carbs, fat inside), and keep the
  share image. Replaces "one calorie ring + three bars".
- Profile gets a **settings gear**; Account, Data and Admin move behind it.
- **Quick add** is stored by making the food optional on log entries (schema change), not by
  creating throwaway foods.
- Added implementation constraints the first draft missed (shared food table, static export,
  iOS shortcut, tutorial, desktop delete, test runner). See "Implementation constraints".

## Current state (as found)

Routes: `/dashboard` (Home), `/log`, `/scan` (Add Food), `/trends`, `/nutrition`, `/profile`.

Bottom nav: `Log | Trends | [Home] | Nutrition | Profile`.
- Center button (aria-label "Home (hold to add food)") navigates to `/dashboard` on tap and opens an "Add Food" bottom sheet on long press. The sheet has only Search, Scan, Label.
- `/dashboard` and `/log` both render the same macro rings card and the same day's entries. `/log` adds prev/next day arrows and an "Add Food" FAB.
- Add entry points: dashboard "Add food" tile, "+ Add Your First Food", Log FAB, long-press sheet. All except the sheet go to `/scan`.
- `/scan` has 5 method tabs (Search, Barcode, Label, Manual, AI Estimate) plus a second toggle (Saved Foods / Restaurant & Brands). No back/close button, no nav item highlighted. Search shows nothing until you type.
- Search results list kcal per 100g (beef stick shows 317) while the detail card shows per serving (100). Duplicate saved foods exist (e.g. "Classic Beef Bone Broth" twice).
- Detail step: date picker, servings stepper, serving size (g), meal chips (defaults to Breakfast), "Add to Log". After adding, user leaves the flow.
- Rings show the remaining amount in the center but show the full target (e.g. 1980) when nothing is logged, which reads as consumed.
- Log entry cards repeat the macros twice (chips and a text line).
- `/trends` Nutrition: 6 stacked 7-day bar charts. Bars scale to the max value in range, not to target, so a 100 kcal day renders full height. No target line.
- `/trends` Body: empty even though Profile has weight 180. Cause to be confirmed in Phase 3 (Profile weight is already meant to sync from measurements).
- `/nutrition`: Macro Plan / Meal Plans tabs, each with Manual / AI sub-tabs. The create form sits above the list, and the active plan is buried in the list.
- `/profile`: Bio (Profile, Measurements), Photos, Security, Settings tabs. Profile has its own Goal select ("Lose Weight") that conflicts with the active plan ("Body Recomp"). "Current Macro Targets" duplicates Plans. Sign Out appears on every tab.

## Target information architecture

Bottom nav: `Dashboard | Trends | [+ Track] | Plans | Profile`

| Tab | Route | Contents |
|---|---|---|
| Dashboard | `/dashboard` (default) | Week strip, expandable month calendar, nested macro rings for selected day, entries grouped by meal |
| Trends | `/trends` | Range picker (7D, 30D, 90D) and Body. Body includes measurements and progress photos |
| + Track | none (opens sheet) | Slide-up Track sheet over the current screen |
| Plans | `/plans` | Active plan, other plans, meal plans, "+ New plan" |
| Profile | `/profile` | About you and Sign out; gear icon opens Settings (`/profile/settings`) |

Redirects: `/log` -> `/dashboard` (preserve `?date=`), `/nutrition` -> `/plans`. These must be
**client-side redirect pages**: the iOS app is a static export, where Next.js `redirects()` does
nothing. Keep `/scan` working as a full-screen fallback that renders the same Track content, so
existing links, PWA shortcuts and the iOS home-screen "Scan Barcode" shortcut
(`/scan?tab=barcode`) still work.

## Phase 1: Track button and Track sheet

1. Center nav button: icon `+`, label "Track", tap opens the Track sheet. Remove the tap-to-home behavior. Long press opens the barcode camera directly (kept as a power shortcut, with the existing haptic). The button must be a real `<button>` with `aria-label="Track food"` and work with keyboard (Enter/Space).
2. Track sheet (bottom sheet, drag handle, swipe down or backdrop tap to close, Escape closes, focus trapped while open):
   - Header: "Track" plus a context chip "{Date} · {Meal}" that opens a small picker. Date defaults to the day currently selected on the Dashboard (today otherwise). Meal defaults by local time: before 10:30 Breakfast, 10:30 to 15:00 Lunch, 15:00 to 17:00 Snack, after 17:00 Dinner. Use the user's timezone setting. **One shared constant** in `@macrotracker/shared`, also used by `GET /food-log/frequent` (which currently uses 10/14/17).
   - Search input. **Autofocus on desktop only.** On phones, focus only when the user taps, so the keyboard does not cover recents (the 2-tap case).
   - Method row, one tap each: Scan (barcode), Label (photo), AI (describe), Manual, Quick (calories and optional macros, no saved food).
   - Segmented: Recent | Frequent | Favorites. Shown when the search box is empty.
     - Recent: last 20 distinct foods logged, newest first.
     - Frequent: top 20 by log count over 30 days.
     - Favorites: starred foods.
   - Each row: name, brand or last serving, kcal per that serving, and a `+` button.
   - `+` logs immediately using the last serving size used for that food (or 1 default serving), to the chip's date and meal. Show a toast "{Food} added to {Meal}" with Undo (5 s). The sheet stays open.
   - Tapping the row (not the `+`) opens the serving step inside the sheet.
   - Saved Foods vs Restaurant & Brands: merge into one result list with section headers ("Your foods" first, then Restaurant & Brands). "Your foods" = foods this user has logged or created (see constraints: the food table is shared).
3. Serving step (inside the sheet, with Back that keeps the search query):
   - Food name, brand, star toggle for Favorites, basis label ("per bowl (340g)").
   - Servings stepper plus quick picks ½, 1, 1½, 2. Amount in grams kept in sync both ways.
   - Meal chips, preselected from the context chip.
   - Impact preview: kcal added and P/C/F bars showing current day total plus this entry against target. Put the "+66g → 134/180" text on its own line, not over the bar.
   - Primary button "Add to {Meal}". After add, return to the list with the toast. Do not navigate away.
   - Date is changed via the context chip only (drop the mockup's duplicate "Logging to Today · change date" line).
4. Remove the redundant add entry points: dashboard "Add food" tile and Log FAB. Empty state button opens the Track sheet instead of routing to `/scan`.
5. Add a "Log weight" action that writes a measurement record, so Trends Body gets data. The five-method row is full: put it in an overflow (⋯) or a small text action under the method row.
6. Rewrite the tutorial steps that point at the Log tab and the hold gesture (they break when the nav changes).
7. Quick add storage: `FoodLog.foodItemId` becomes optional and `FoodLog` gets its own name field. Every place that shows entries (dashboard, export, per-meal breakdown) falls back to that name when there is no food.

Acceptance:
- Logging a recent food is 2 taps from any screen (Track, `+`).
- Logging a new searched food is: Track, type, tap result, Add.
- Sheet never routes to another page for Search, Recent, serving, or Quick add.
- Undo removes the entry and the totals update.
- Closing the sheet always restores the bottom nav.

## Phase 2: Dashboard replaces Home and Log

1. Header: "Dashboard", selected date subtitle, calendar icon button.
2. Week strip (Sun to Sat, current week, swipe for previous weeks). Selected day highlighted. Under each day a dot colored by adherence (see buckets below). Not logged = no dot.
3. Calendar icon expands the strip into a month grid. Days use the same adherence colors with a legend that includes text labels (On target, Close, Over, Not logged). Each day cell has an accessible label (e.g. "Dec 4, close, 85%"). Selecting a day shows a summary card (ring with % of calories, kcal of target, macros, item count) with one "View day" action (not both a link and a chevron) and "Copy this day to today".
4. Summary card for the selected day:
   - **Nested rings**, as now but concentric like openNutrition: calories outermost, then protein, carbs, fat. Center text is "{remaining} kcal left" (or "{over} kcal over" in the over color). When nothing is logged it must still say "1,980 kcal left", never the bare target number. A line under the rings: "{eaten} of {target} kcal eaten".
   - Per-macro "{eaten} / {target}g" labels beside or under the rings, in macro colors.
   - Fiber and sugar as a smaller secondary row.
   - **Share button stays.** The share PNG is redrawn to match the nested rings.
   - Tapping the rings opens the existing per-meal breakdown modal.
5. Entries grouped by meal (Breakfast, Lunch, Dinner, Snack) with per-meal kcal subtotals. Each entry shows name, serving, kcal once. Macros appear on expand or in the edit view only (remove the duplicate chips + text line). Swipe left to delete (with undo), tap to edit. **Delete is also in the edit view**, because desktop uses the same layout and mice don't swipe.
6. After the last meal group, a dashed row "+ Add to {next meal}" that opens the Track sheet preset to that meal.
7. Keep the greeting line optional; drop it if space is tight.
8. URL state: `/dashboard?date=YYYY-MM-DD` so a day is linkable and survives refresh.

Adherence buckets (calories, thresholds are constants in one place in `@macrotracker/shared`):
- On target: within 10% of target.
- Close: 10% to 20% under target.
- Over: more than 5% over target.
- Under: more than 20% under. Muted grey, separate from Close, labelled "Under" in the legend.
- Not logged: no entries.

Acceptance:
- `/log` redirects and nothing links to it.
- Selecting any past day shows that day's totals and entries, and the Track sheet logs to that day by default.

## Phase 3: Data consistency fixes

1. Search results and recents show kcal per default serving, with the serving label. Per 100g only in the detail "Per 100g values" disclosure.
2. Dedupe saved foods: add a uniqueness check on (normalized name, brand, serving size). Provide a one-time merge script for existing duplicates that repoints log entries to the kept record. **The food table is shared by all users**, so the script is admin-only and runs as a dry run first; show the duplicate list to the author before merging.
3. Trends:
   - Fixed y axis per chart (target times 1.2, or max value if higher). Dashed target line labeled with the target.
   - Bar color by bucket plus the value shown above the bar. Today rendered muted as "in progress".
   - Replace the six stacked charts with: one calorie chart, and a macro adherence grid (rows Protein, Carbs, Fat, Fiber; columns days; filled cell with a check when within 10%).
   - Range picker 7D, 30D, 90D. For 30D and 90D use weekly averages.
   - Summary tiles: Avg kcal, Avg protein, Days logged. Express vs target as a percentage with text, not just an arrow.
4. Body tab: weight, body fat, lean mass charts from measurement records. Find out why it is empty for the author first; seed one record from the current Profile weight if none exist.

## Phase 4: Plans, Profile and Settings

1. Rename Nutrition to Plans (route `/plans`, label, page title).
2. Plans page:
   - Active plan card pinned at top: name, start date, goal, kcal/P/C/F, "Edit targets", "Why these numbers?" (existing reasoning).
   - Other plans list with Activate.
   - "+ New plan" button opens a sheet with Manual and AI Generate options (move the existing create forms there).
   - Meal Plans section below, "+ New meal plan" button with Manual Builder, AI Generate, Import from Mealie.
3. Profile page (rows with chevrons that open detail screens or sheets), with a **settings gear** in the header:
   - About you: Body details (height, birthday/age, sex), Activity level, Goal (read only, shows the active plan's goal and links to Plans), Weight (read only, latest measurement, with a link to log weight).
   - Single Sign out at the bottom.
4. Settings screen (`/profile/settings`, opened by the gear), one grouped list:
   - Account: Security (passkeys, password), AI provider and keys, Units and timezone, Dark mode.
   - Data: Mealie, Export food log, App tutorial, Send feedback.
   - Admin: link to `/admin`, shown only to admins.
5. Remove from Profile: Goal select (source of truth is the active plan), Current Macro Targets card, Measurements tab (moved to Trends Body and the Track sheet), Photos tab (moved to Trends Body).

## Cross-cutting requirements

- Touch targets at least 44x44 px. Small macro chips and text under 12px should be enlarged.
- Text contrast at least 4.5:1 on the dark background (several grey labels are currently too dim).
- Never use color alone for status; pair with a label, value, or icon.
- Bottom sheet must respect safe areas (iOS home indicator) and not cover the nav permanently.
- Keep existing API endpoints where possible. If a new endpoint is needed (recents, frequent, favorites, quick add, copy day, dedupe), propose it first.
- Add or update tests for: meal default by time, adherence bucket function, quick add with last serving, undo, `/log` and `/nutrition` redirects.

## Implementation constraints (found in review)

- **Food items are global.** `FoodItem` has no `userId`; "Saved Foods" today is the whole table. Favorites need a new per-user table (migration). "Your foods" means foods the user has logged or created. Deduping touches every user's log entries.
- **Quick add schema change.** `FoodLog.foodItemId` is required today. Make it optional and add a name field to `FoodLog` (decided 2026-12-05; throwaway foods rejected because they would pollute shared search).
- **Static export.** The iOS app is built with `output: 'export'`: no server redirects, and pages using `useSearchParams` need a Suspense boundary.
- **iOS home-screen shortcut** routes to `/scan?tab=barcode` (see `lib/app-lifecycle.ts`). Keep that URL working.
- **Tutorial** steps target nav items via `data-tutorial`; update them in Phases 1 and 2.
- **Undo for deletes:** hold the delete for 5 s, then commit, rather than delete then re-create (which would change the entry id).
- **No frontend test runner yet.** Phase 1 adds Vitest to `packages/web`.
- **New endpoints to propose:** recent foods, favorites (add/remove/list), quick add (or `POST /food-log` accepting a name with no food), copy day, and possibly a calendar adherence summary if `GET /food-log/range` is not enough.

## Decisions on the review's open questions

- Search autofocus: desktop yes, phone no (recents first, keyboard on tap).
- Adherence thresholds: as drafted; "Under" is muted grey with its own legend label.
- Long press on Track: keep, opens the barcode camera.

## Mockup deltas (spec wins)

- Dashboard: mockup shows one ring + bars; spec uses nested rings, plus the fiber/sugar row and share button the mockup omits.
- Calendar: drop the duplicate chevron on the summary card; add accessible day labels.
- Track sheet: add the Log weight action; search is not autofocused on phones.
- Serving step: impact text on its own line; drop the bottom "change date" line.
- Trends: show each day's value on its bar.
- Profile: mockup predates the settings gear (no mockup image is kept in the repo for Profile because it shows a personal email address).

## Out of scope for now

- Visual rebrand, new fonts, or light theme changes.
- Changes to AI prompts for plan or meal generation.
- Mealie integration internals.
