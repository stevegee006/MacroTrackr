# HANDOFF — MacroTrackr

_Last updated: 2026-12-05 (through `dbe3333` on the **`mobile` branch** — a
native iOS app built with Capacitor 8 around the existing Next.js frontend,
now **live on TestFlight (internal testing only)** as build 1.0 (1). Covers:
the static-export build target, a local HealthKit plugin, a native AVFoundation
barcode scanner, a long-press quick-action sheet, and the home-screen shortcut.
See "iOS app (Capacitor)" and sharp edges #49–#62. The web/PWA sections below
were last revised 2026-05-03 and are still accurate for `main`.
Written as a handoff for the next engineer (or AI session) picking this up.
The user-facing feature list and setup instructions live in
[README.md](README.md); **this file is about intent, state, and sharp edges** —
the things you would otherwise have to rediscover by breaking something._

> **Working on the iOS app? Read #49–#62 first.** If you only read three:
> **#49** (a Capacitor plugin compiled into the App target is never
> auto-registered — the native scanner silently fell back to the web scanner
> for six commits because of this), **#50** (`packages/web/ios/` is not in
> git; `scripts/ios-configure.mjs` is the source of truth for every native
> file we touch), and **#53** (the Mac must run `pnpm install && pnpm
> cap:sync` after every pull, or new plugins and Swift changes don't land).
>
> **Read sharp edges #30–#48 before touching OpenFoodFacts, iOS splash assets,
> passkeys, AI ingest, the docker entrypoint, or anything that reads a Redis
> cache.** Those are the ones that cost the most time. If you only read three:
> **#30–#33** (OFF search is a swamp — v2 endpoints return HTML 503, legacy
> cgi works, search-a-licious does OR matching so "Subway cold cut" returned
> German deli meat until the two-query fix), **#40** (splash images bake into
> the iOS home-screen icon so a redeploy does nothing; version the filename
> as `v2-…` or reinstall), and **#1** (the docker entrypoint used to fall
> back to `db push`; it now fails hard — read the container log if the API
> won't start).
>
> **No test suite exists.** All verification is by TypeScript, `next build`,
> and the author using the deployed app.

## Goal

A self-hosted, privacy-first macro nutrition tracker for Steve Gee, run as an
installable PWA against his own Docker stack. Sibling project to FitTrackr
(same author, same stack choices, same server) — the two apps are deliberately
separate deployments that happen to share a parent domain, which was the
source of the most recent sharp edge (passkeys, #4).

Design stance: real production app, not a toy — Postgres + Redis + JWT auth +
multi-user + admin panel. But it has **one real user**, so throughput and
horizontal scaling have never been a design constraint, and several places
assume a single API replica (noted below). AI features are **bring-your-own-key**
per user; no vendor key is ever baked in.

The primary use case that drives UX decisions: **logging a food on a phone,
one-handed, while sitting at a restaurant table or standing in a kitchen.**
That is why the serving-size field accepts math expressions, number inputs
auto-select on focus, macro pill badges color-code every row at a glance, and
the Track sheet's `+` logs a recent food at your last serving in one tap.
Anything that adds a tap or forces a keyboard toggle in the log flow is a
regression.

## How to run

```bash
cd D:\dev\MacroTracker
pnpm install
pnpm dev              # turbo: api on :4000, web on :3000
```

Requires a reachable Postgres + Redis (`DATABASE_URL`, `REDIS_URL`). For a
full local stack:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

| Command | Does |
|---|---|
| `pnpm dev` | turbo dev, all packages, hot reload |
| `pnpm build` | turbo build (api → dist, web → .next) |
| `pnpm db:migrate` | `prisma migrate dev` — **interactive, prompts for a name** |
| `pnpm db:push` | `prisma db push` — schema sync without a migration |
| `pnpm db:seed` | seed sample food items |
| `pnpm db:studio` | Prisma Studio |

**Migration gotcha:** `pnpm db:migrate` is `migrate dev` and will sit there
asking for a migration name — it is for authoring migrations, not applying
them. To apply existing migrations to a deployed DB use
`cd packages/api && npx prisma migrate deploy`. In practice you rarely need
to: see "Deployment" below, the container migrates itself on boot.

## Deployment

Docker Hub images built by GitHub Actions on every push to `main`:
`geaves006/macrotrackr-api` and `geaves006/macrotrackr-web`, tags `latest` +
branch + sha. Runs as a **Portainer stack** — db, redis, api, web. "Pull and
redeploy" in Portainer (with **"Re-pull image and redeploy" ON**) is the entire
update procedure — without that toggle it recreates the containers from the
cached image and nothing changes.

Live at `macros.geehive.com` / `macros-api.geehive.com`. Fastify is built with
`trustProxy: true`, so a reverse proxy sits in front of the API.

**`packages/api/docker-entrypoint.sh` runs migrations on every container
start** (`prisma migrate deploy`), so a redeploy applies pending migrations
with no manual step. If a migration fails the container exits instead of
starting — see sharp edge #1.

## Architecture

pnpm 10 workspaces + Turborepo. ESM throughout on the API side (`"type":
"module"`, so **relative imports must carry a `.js` extension** even in
TypeScript source).

| Package | Role |
|---|---|
| `packages/shared` (`@macrotracker/shared`) | Types, Zod schemas, constants. Imported by both api and web — **the contract**. Changing a schema here changes validation on the server and types on the client at once. |
| `packages/api` (`@macrotracker/api`) | Fastify 5 + Prisma 6, port 4000, prefix `/api/v1`. |
| `packages/web` (`@macrotracker/web`) | Next.js 15 App Router + React 19 + Tailwind 4 + TanStack Query v5, port 3000. |

### API layout — `packages/api/src`

`index.ts` → `buildApp()` in `app.ts` → seed sample foods → listen on
`0.0.0.0:API_PORT`. Fastify is created with `trustProxy: true`.

Registration order in `app.ts`: cors → cookie → helmet
(`contentSecurityPolicy: false`) → rate-limit → prisma → redis → auth. Then
every route inside one encapsulated plugin at prefix `/api/v1`. Unprefixed:
`GET /health`, `GET /health/ready` (pings Postgres + Redis).

**Error handler** is the single funnel: `AppError` subclasses → their own
status + `{error:{code,message}}`; `ZodError` → **422** `VALIDATION_ERROR`;
anything else → 500 `INTERNAL_ERROR`. Throw typed errors from
`utils/errors.ts` (`ValidationError` / `UnauthorizedError` / `ForbiddenError` /
`NotFoundError` / `ConflictError`) and the shape takes care of itself.

**Plugins** (all `fastify-plugin`-wrapped): `prisma.ts` (module-level
singleton client), `redis.ts` (ioredis), `auth.ts` (`@fastify/jwt` HS256,
**15 min** access tokens, decorates `fastify.authenticate`).

Routes: `auth/{index,oauth,passkey,sso}`, `users`, `food/{index}`,
`food-log/{index}`, `macro-plan`, `meal-plan`, `measurements`,
`progress-photos`, `admin`.

Services (`src/services/`) hold the business logic; routes are thin. Notable:

| File | Purpose |
|---|---|
| `auth.service.ts` | Login, register, token rotation, password reset |
| `user.service.ts` | Profile CRUD, settings, age calc from birthday |
| `food.service.ts` | Food CRUD, barcode lookup orchestration (DB → Redis → OFF), search (local + external merged), AI scan, food estimation |
| `food-log.service.ts` | Log CRUD, daily summaries, range queries, **frequent foods by meal type** (new) |
| `food-ingest.service.ts` | **Admin AI bulk-import** (PDF/images/CSV → FoodItems), custom CSV parser, JSON-repair for truncated AI responses |
| `measurement.service.ts` | Body measurements with **weight auto-sync to profile** |
| `progress-photo.service.ts` | Encrypted photo paths (AES-256-GCM), file GC left to users |
| `macro-plan.service.ts` | AI macro-target generation |
| `meal-plan.service.ts` | AI meal-plan generation |
| `ai-provider.service.ts` | Multi-provider AI abstraction — the only place that talks to OpenAI/Anthropic/Gemini |
| `openfoodfacts.service.ts` | **Rebuilt** — search-a-licious primary, brand-tag via v2, legacy cgi fallback |
| `usda.service.ts` | USDA FoodData Central integration |
| `passkey.service.ts` | WebAuthn — rpID is **full hostname** as of `733cf3d` |
| `admin.service.ts` | Admin CRUD for users, food items |
| `sso.service.ts` | SAML/OIDC provider management |

### Data model — `packages/api/prisma/schema.prisma`

Postgres, all PKs `uuid @db.Uuid`, snake_case via `@map`/`@@map`. Models:
`User` (+ `UserProfile`, `UserSettings` 1-1), `Passkey`, `FoodItem`, `FoodLog`,
`MacroPlan`, `MealPlan`, `BodyMeasurement`, `ProgressPhoto`, `SsoProvider`,
`AppConfig`, `Recipe`, `RecipeIngredient`.

Key invariants — the non-obvious ones:

- **`UserProfile.weightKg` is display-only now.** It used to be user-editable
  on the profile form, but is now derived: the latest `BodyMeasurement` with
  a `weightKg` value auto-updates it via `measurement.service.ts`. The
  profile form shows it as a read-only chip with "Log via Measurements tab"
  underneath. **If you re-add a weight input to the profile form you break
  the invariant** — two writers means the older wins whenever they disagree.
- **`FoodItem.barcode` is unique**, but for USDA imports it is synthesized as
  `usda:<fdcId>` — real barcodes look like digits, so a search on a real
  barcode won't collide. For OFF, we use the actual barcode.
- **`FoodItem.source` is a `FoodSource` enum** with values `OPENFOODFACTS`,
  `MANUAL`, `LABEL_SCAN`, `AI_ESTIMATE`, `USDA`, `AI_INGEST`, `RECIPE`.
  `AI_INGEST` arrived in migration `20250416_add_ai_ingest_source` and is
  only written by the admin ingest flow; `RECIPE` arrived in
  `20261208_recipes`. **Adding a value is `ALTER TYPE ADD VALUE`** and
  it is additive only — you cannot remove or rename in place while any row
  references it.
- **`FoodLog` totals are precomputed at write time.** `createLogEntry` takes
  `servingQty` and `servingSizeG`, multiplies against the food's per-100g
  values, and stores `totalCalories`/`totalProteinG`/…/`totalSugarG`. Any
  daily summary is `SUM()` of those columns — the frontend never
  re-calculates. **Editing a food's per-100g values does not retroactively
  update logs.** That is deliberate: a food correction should not silently
  rewrite yesterday's numbers.
- **`BodyMeasurement` has 12 circumferences plus weight/body-fat/lean-mass**
  (waist, hip, abdomen, chest, thigh L/R, bicep L/R, neck, calf L/R,
  shoulder). All are `Float?` — nulls are the norm because most users log 1–3
  fields per weigh-in.
- **`ProgressPhoto.filePath` stores ciphertext**, not a path — so it is not
  queryable or sortable, and it is unrecoverable if `ENCRYPTION_KEY` changes.
- **`Passkey.counter` is `BigInt`** — convert at every boundary; it is not
  JSON-serializable by default.
- `AppConfig` is a generic KV table keyed by `key`.
- **A recipe is a private `FoodItem`.** `Recipe` (name, servings, notes)
  points at its own `FoodItem` (`source: RECIPE`, `ownerId` = the user)
  holding the whole dish per 100 g, with `servingSizeG` = total weight ÷
  servings and `servingUnit: 'serving'`, so it searches, favorites and logs
  like any food. `RecipeIngredient` is `{ foodItemId, grams, position }`.
  The math is shared (`constants/recipe.ts`: `recipeTotals`, `recipeFood`,
  `recipePerServing`). Rules:
  - **`FoodItem.ownerId` null = shared, set = private to that user.** Search
    adds `owner_id IS NULL OR owner_id = $user`; `getFoodById`, favorites
    and food-log reject someone else's private food; admin lists, stats,
    dedupe and ingest only touch `ownerId: null`. Any new food query must
    keep this filter.
  - A recipe food is only edited through its recipe (`PATCH /food/:id`
    throws `ValidationError`), and recipes can't be ingredients.
  - Changing an ingredient food (edit, label rescan, admin edit/delete,
    dedupe merge, which repoints `recipe_ingredients`) recomputes every
    recipe using it (`recipeIdsUsing` + `refreshRecipes`). Past logs keep
    their numbers, as with any food.
  - Deleting a recipe sets `foodLog.foodItemId` null and copies the name onto
    the log first, then deletes the food (cascading to recipe, ingredients,
    favorites).

### Migrations

The MacroTrackr tree mixes hand-numbered migrations (from FitTrackr's
convention) with Prisma-authored timestamp names. The most recent ones added
during this session:

| Migration | Does |
|---|---|
| `20250411_add_birthdate_measurements_photos` | Adds `birth_date` to `user_profiles`, creates `body_measurements` and `progress_photos` |
| `20250411_add_bodyfat_leanmass` | Adds `body_fat_pct` and `lean_mass_kg` columns |
| `20250413_add_weight_to_measurements` | Adds `weight_kg` to `body_measurements` — the column that auto-syncs to profile |
| `20250416_add_ai_ingest_source` | `ALTER TYPE "FoodSource" ADD VALUE 'AI_INGEST'` |
| `20261208_recipes` | `food_items.owner_id`, `FoodSource` `RECIPE`, `recipes` and `recipe_ingredients` tables |

### Auth

Three separate mechanisms, all landing on the same `User` row.

**Access tokens** — `@fastify/jwt`, HS256, `JWT_SECRET`, **15 minutes**,
payload `{ sub, email, isAdmin }`. `fastify.authenticate` verifies.

**Refresh tokens are NOT JWTs.** `auth.service.ts` mints random hex bytes,
SHA-256 hashes them, and stores `refresh:<sha256> → userId` in Redis with a
**7-day** TTL (**30 days** with `rememberMe`, stored in the value as
`userId:remember` and kept on rotation). Refresh **rotates**: a new pair is
issued and the old key gets a 30 s grace (`EXPIRE … LT`) instead of being
deleted, so racing refreshes don't sign the user out. Logout deletes the key.
Passwords are bcrypt. The web client refreshes single-flight
(`refreshSession()`) and forgets tokens only on 401/403; network errors and
5xx keep the session and the dashboard shows "Can't reach the server" with
Try again.

**Passkeys / WebAuthn** — `@simplewebauthn/server`,
`services/passkey.service.ts`. Registration passes `excludeCredentials`. The
client origin is stored next to the challenge in Redis so verification
recomputes an identical rpID/origin.

**rpID is the FULL hostname** as of `733cf3d` — `new URL(origin).hostname`,
no eTLD+1 stripping. Deliberately: FitTrackr and MacroTrackr live on sibling
subdomains of the same parent domain, and the old registrable-domain helper
was making the browser offer FitTrackr's passkeys when logging into
MacroTrackr and vice-versa. See sharp edge #4. **Every passkey registered
before that commit is dead** and must be re-registered — there is no
migration for this, just a user-facing "your passkey no longer works, log in
with password and add a new one" flow.

**No passkeys in the iOS app** (decided 2026-12-05). One App Store build
serves every self-hosted server, and a web view only allows passkeys for
domains in the app's Associated Domains, so the app has none of those.
`lib/passkeys.ts` `passkeysSupported()` hides the passkey button (login is
passkey-first on the web) and Profile's passkey card in the app; sign-in is
email + password with `autocomplete` hints, so Apple Passwords and 1Password
fill it after the user searches once (no automatic suggestion without a
linked domain). Don't add Associated Domains or bake a domain or Team ID
into the repo.

### AI

Three providers, chosen **per user** (`UserSettings.aiProvider`): OpenAI,
Anthropic, Gemini. Keys are per-user, encrypted at rest, never global. SDKs
are **dynamically `import()`ed inside each call**, so a missing SDK is a 502
at request time rather than a boot failure.

`services/ai-provider.service.ts` is the only place that talks to a provider.
It resolves + decrypts the key for the user's chosen provider, maps a **tier**
to a concrete model, and normalizes errors.

Entry points: `aiChatCompletion` (text-only, JSON), `aiVisionCompletion`
(images, JSON), `aiPdfCompletion` (**Anthropic-only**, uses the native
`document` content type, `maxTokens: 32000`, throws 400 `PDF_NOT_SUPPORTED`
otherwise). Timeouts 120 s / 180 s for PDF.

**Encryption** — `utils/encryption.ts`: AES-256-GCM, key =
`Buffer.from(ENCRYPTION_KEY, 'hex')` (hence the 64-hex-char validation),
random 16-byte IV, format `base64(iv):base64(tag):base64(ciphertext)`. The
same primitive protects user API keys, SSO secrets, and progress-photo paths —
**one key, three blast radii**.

### External food sources

Three code paths, none of them turn-key. In order of what actually works:

1. **OpenFoodFacts search-a-licious** (`search.openfoodfacts.org/search`) —
   the primary text search backend as of `fcf7a4f`. Returns proper products
   with `hits[]`, brands as `string[]` (not a string — see #33). Does OR
   matching across query words, which is why we run it **twice in parallel**
   (once with just the first word for brand hits, once with the full query
   for text hits) and merge with brand-hits winning priority. See #30.
2. **OpenFoodFacts v2 brand_tags** (`world.openfoodfacts.org/api/v2/search`)
   — was being used for brand filtering but has been returning **HTTP 503
   with HTML error pages** for the duration of this project. Disabled in the
   current code. May work again in the future. See #31.
3. **OpenFoodFacts legacy cgi/search.pl** — kept as a fallback. Working, but
   flaky ranking. Text-only, not brand-aware.
4. **USDA FoodData Central** (`api.nal.usda.gov`) — requires an API key set
   by admin. Reliable for branded packaged foods, sparse on restaurants.
   `dataType: 'Branded,Survey (FNDDS)'` deliberately — recipes and legacy
   SR data would add noise.

**OFF and USDA are combined in `food.service.ts:searchExternalFoods`**, run
in parallel, merged into a unified `ExternalSearchResult` shape with a
`source: 'USDA' | 'OPENFOODFACTS'` tag that drives the badge in the UI.
Redis cache key is `external:search:v5:<query>:<limit>` — **the `v5` part
matters, bump it whenever search behavior changes** or old results will keep
being served for 24 h.

**Restaurant coverage in OFF is poor.** OFF is a packaged-goods database;
Subway, McDonald's, Chipotle etc. have a handful of items each, most without
nutrition data. This is a fundamental data-source limitation, not a bug. The
path for restaurant menus is the **AI Ingest feature in the admin panel** —
upload the restaurant's own nutrition PDF once and every user gets local
search results forever. See the admin section.

### Admin AI Ingest — `services/food-ingest.service.ts`

Admins can bulk-add foods from a PDF, one or more images, or a CSV. Two-step
flow, review-then-approve:

1. `POST /admin/food-items/ingest/parse` — accepts one of three shapes
   (`{type: 'pdf'|'images'|'csv', data}`), runs the appropriate parser, and
   returns a `ParsedFoodItem[]` array **without saving anything**.
2. `POST /admin/food-items/ingest/import` — accepts the (possibly edited)
   array and bulk-creates FoodItem rows.

Body limit is **25 MB** to fit large PDFs. Deduplication is
case-insensitive on `(name, brand)` — an admin importing Subway twice gets
`{ created: 0, skipped: 42 }` the second time.

**PDF parsing is Anthropic-only** — uses the native `document` content type.
`maxTokens: 32000` because Subway's PDF alone has 100+ items and each item's
JSON is 250–400 tokens. **JSON responses are aggressively repaired** — if
the model runs out of tokens mid-object, `repairTruncatedArray()` walks the
response tracking brace depth and closes the array at the last complete
object. Better to save 80 of 100 items than to error out entirely. See
sharp edge #37.

**CSV parser is hand-written** (~30 lines, no dependency). Handles quoted
fields, tolerates a variety of header aliases (`name`/`product_name`,
`calories`/`kcal`, `carbs`/`carbs_g`). Requires at minimum `name` and
`calories` columns. See sharp edge #35.

### Environment variables

Validated by Zod in `packages/api/src/config/env.ts`, which logs field errors
and `process.exit(1)` **at import time** if anything is missing.

| Var | Required | Notes |
|---|---|---|
| `DATABASE_URL` | **yes** | |
| `JWT_SECRET` | **yes** | min 32 chars |
| `JWT_REFRESH_SECRET` | **yes** | min 32 chars — validated, never read (refresh tokens are opaque random) |
| `ENCRYPTION_KEY` | **yes** | 64 hex chars (32-byte key) |
| `NODE_ENV` | no | def `development` |
| `API_PORT` | no | def 4000 |
| `REDIS_URL` | no | def `redis://localhost:6379` |
| `FRONTEND_URL` | no | def `http://localhost:3000`; drives CORS + OAuth redirects |
| `API_BASE_URL` | no | def `http://localhost:4000`; drives OAuth/SSO callback URLs |
| `GOOGLE_CLIENT_ID` / `_SECRET` | no | both required together or the whole OAuth plugin no-ops |
| `USDA_FDC_API_KEY` | no | Actively used by the external food search. Admin can also set it via `AppConfig` |
| `MCP_PORT` | no | def 3100; the **mcp** container's port (`mcp-main.ts`). docs/MCP.md |

The web container reads `MCP_URL` (def `http://mcp:3100`; empty turns the
forwarding off) in `serve.mjs`, at run time.

`DATA_DIR` (progress photos) is read straight from `process.env` in
`progress-photo.service.ts` with a `'./data'` fallback, relative to the
process's working directory. In the image the entrypoint `cd /app`s before
starting node, so the default is **`/app/data`**; the dev override runs from
`packages/api`, where it would be `packages/api/data`. `docker-compose.yml`
and the README example therefore set `DATA_DIR: /app/data` and mount the
`api_data` volume there; the live Portainer stack mounts `photo_data:/app/data`
(correct, leave it). Without a volume at that path photos are lost when the
container is recreated. See #71.

Frontend uses `NEXT_PUBLIC_API_URL`.

### Web layout — `packages/web/src`

Next.js 15 App Router, `output: 'standalone'`. **Practically the entire app
is `'use client'`** — treat it as an SPA that happens to be built with Next.

Provider nesting in `app/layout.tsx`: `ThemeProvider > QueryProvider >
AuthProvider`.

**One layout at every screen size (2026-12-05).** `app/(dashboard)/layout.tsx`
is a single centered column (`max-w-[640px] px-4`) with `BottomNav` fixed
full-width at the bottom (its tabs centered in the same 640px band), like
openNutrition. There is no desktop sidebar any more (`SidebarNav.tsx` was
deleted) and pages carry no `md:`/`lg:` multi-column grids. Do not add
desktop-only layouts back without asking; the author wants desktop to match
the phone. The only breakpoint left in the shell is `lg:pt-6` (top gap on
desktop, where there is no safe-area inset).

**UX redesign Phase 1: Track sheet (2026-12-05).** Spec:
[`docs/UX_REDESIGN.md`](docs/UX_REDESIGN.md). Phase 2 is below; Phases 3 and 4
are not built yet.
- Nav is `Dashboard | Trends | [+ Track] | Nutrition | Profile`. `/log` is
  gone (Phase 2); the Dashboard nav item stays lit on `/log` while it redirects.
- The center **Track** button (`BottomNav.tsx`, `TrackButton`) opens the
  Track sheet; holding it opens the barcode camera inside the sheet. Keyboard
  works (click with `detail === 0`).
- `components/track/`: `TrackProvider` (one sheet for the app, `useTrack()`
  to open it with a preset date/meal, `useTrackViewedDate()` so Dashboard and
  Log make Track default to the day they show), `TrackContent` (search, the
  Scan/Label/AI/Manual/Quick methods, Log weight, Recent/Frequent/Favorites,
  merged saved + brand search), `ServingStep`, `QuickAddForm`,
  `LogWeightForm`. `/scan` renders the same `TrackContent` full-page and
  still honours `?tab=` (incl. `estimate`), `?date=`, `?foodId=`, so the iOS
  "Scan Barcode" shortcut keeps working.
- `components/ui/Sheet.tsx` is the reusable bottom sheet (openNutrition
  motion, drag only on the grabber zone so the body scrolls, Escape, focus
  trap). `providers/ToastProvider.tsx` is the Undo toast.
- One-tap `+` and the serving step log via `lib/use-track-logger.ts`: save,
  refresh every log query, toast "{Food} added to {Meal}" with Undo (deletes
  the entry). **The Apple Health write waits until the 5 s Undo window
  closes** (`lib/undo-window.ts`), because a Health sample can't be removed.
- Meal by time of day is one function, `defaultMealForTime` in
  `@macrotracker/shared` (before 10:30 breakfast, to 15:00 lunch, to 17:00
  snack, then dinner), using the user's timezone setting. The old 11/15/20
  and 10/14/17 copies are gone.
- Removed: the hold-to-add `QuickActionMenu`, `AddToLogForm`,
  `FoodSearchForm`, the Dashboard "Add food" tile and suggestion strip, the
  Log page's floating Add Food button.
- **Quick add:** `food_logs.food_item_id` is nullable and `food_logs.name`
  holds the quick add's name (migration `20261205_quick_add_and_favorites`).
  Show entry names with `foodLogEntryName()` from shared, never
  `entry.foodItem.name` alone. Editing a quick add edits its totals only.
- **Favorites:** `favorite_foods` table (per user, since `food_items` is
  shared by everyone). API: `GET /favorites`, `GET /favorites/ids`,
  `PUT|DELETE /favorites/:foodId`. Also new: `GET /food-log/recent`;
  `GET /food-log/frequent` takes an optional `mealType` now.
- Tests: `pnpm --filter @macrotracker/shared test` and
  `pnpm --filter @macrotracker/web test` (Vitest). There are still no API
  tests.

**UX redesign Phase 2: Dashboard replaces Home and Log (2026-12-05).**
- `/dashboard?date=YYYY-MM-DD` is the day view (no param = today; future
  dates fall back to today). Track logs to the selected day.
  `/log?date=` is a client-side redirect to it (`logRedirectTarget` in
  `lib/dates.ts`); nothing links to `/log`.
- `components/dashboard/`: `WeekStrip` (Sun to Sat, swipe or arrows, no
  weeks after the current one), `MonthCalendar` (tapping a day selects it
  for the whole Dashboard and keeps the calendar open; legend with text;
  "Copy {day} to today" for a past logged day), `DayRing` (each day's number
  inside its four rings: calories in the adherence colour, then P/C/F),
  `use-swipe.ts` (paging that follows the finger and slides in the next
  week/month; arrows use the same animation; rubber-bands where blocked),
  `NestedRings` (calories outside, then P/C/F; centre is kcal left/over,
  never the bare target; tap rings or a macro for the per-meal breakdown),
  `MealGroups` (per-meal kcal, one line per entry, dashed "+ Add to {next
  meal}"), `SwipeToDelete`, `EditEntrySheet` (has Delete, for mice),
  `share-image.ts` (share PNG drawn with the same ring layout, `rings.ts`).
- **Delete with Undo** (`use-pending-deletes.ts`): the entry is hidden and
  subtracted from the totals at once; the DELETE is only sent when the 5 s
  window closes (or the page unmounts / app backgrounds), so Undo keeps the
  same entry id.
- **Adherence** buckets live in `@macrotracker/shared`
  (`constants/adherence.ts`): on target 90 to 105%, close 80 to <90%, over
  >105%, under <80%, not logged. Today shows no colour while it is under or
  close ("in progress").
- **Daily targets:** `daily_targets` table (migration
  `20261206_daily_targets`, `services/daily-target.service.ts`). Logging,
  moving or copying food to a day snapshots the current targets for it:
  today and later are kept in step with the plan, a past day keeps the
  snapshot it has. `GET /food-log/range` now returns `targets` per day and
  `GET /food-log/summary` uses that day's targets. Days logged before this
  migration use the current targets.
- **Copy day:** `POST /food-log/copy { fromDate, toDate }` copies every entry
  (same meals, servings and totals, new ids); returns `{ copied }`.
- Removed: `components/log/MacroRings.tsx` (the 4-across rings), the Log
  page UI, the Dashboard's "Full log" link.

**UX redesign Phase 3: data consistency (2026-12-05).**
- **Duplicate foods (Admin > Food):** `DuplicateFoodsCard`.
  `GET /admin/food-items/duplicates` is a dry run;
  `POST /admin/food-items/duplicates/merge { groups: [{ keepId, removeIds }] }`
  moves log entries and favorites to the kept food and deletes the copies,
  all groups in one transaction. Rules live in `@macrotracker/shared`
  (`constants/food-dedupe.ts`, tested): exact = same name and brand (case
  and spacing ignored), serving size and unit, and every per-100g nutrient
  (missing only matches missing); two different barcodes never merge; a
  copy without a barcode merges into the one with it. Keeper: barcode, then
  most logs, then oldest. Near duplicates (same name/serving, different
  nutrients) are listed for review and merged one group at a time. Logged
  totals never change. Manual, Label and AI food creation reuse an exact
  match (`createUnlessExact` in `food.service.ts`).
- **Trends:** 7D / 30D / 90D (30D and 90D are weekly averages over logged
  days). `CalorieChart` (fixed y-axis = 120% of target or the top value,
  dashed labelled target line, adherence colours with values, today / this
  week muted "in progress"), `MacroGrid` (P/C/F/fiber, check when within
  10%, arrows for under/over), tiles show % of target in words. Logic in
  `lib/trends.ts` (tested). Uses each day's stored target.
- **Body:** was empty because Profile weight was never a measurement.
  Migration `20261207_seed_weight_measurements` seeds one weight record from
  the profile for users with none; saving weight on Profile now records
  today's measurement; the profile weight follows the latest weigh-in (a
  back-dated entry no longer overwrites it). Body follows the range picker;
  "Current weight" is the latest record of all time.
- **Apple Health body data (shipped in Build 8):** native
  `getBodyMeasurements({ days })` reads weight, body fat % and lean mass,
  one record per day (the day's latest reading); the permission request now
  includes those types (iOS asks once more). `useHealthBodySync` imports on
  app open at most every 6 h (90 days the first time, then 14) and from
  "Sync from Apple Health" on Body. `POST /measurements/import` only fills
  empty fields, so values entered in the app win.
- Known, pre-existing: any signed-in user can `PATCH /food/:id` on the
  shared food table (private foods and recipe foods are now refused).

| URL | Purpose |
|---|---|
| `/` | Client redirect gate → `/dashboard` or `/login` |
| `/login`, `/register`, `/change-password` | Auth. Login and register both have password eye toggles (as of this session); register has a confirm-password field with live mismatch feedback |
| `/oauth-callback` | Exchanges `?code` for tokens |
| `/dashboard` | Home and day view (`?date=`): week strip / month calendar with adherence colours, nested rings + share, entries grouped by meal (tap to edit, swipe to delete), one-line smart greeting on today |
| `/log` | Client redirect to `/dashboard`, keeping `?date=` |
| `/scan` | Full-page fallback of the Track sheet (same content); keeps `?tab=`, `?date=`, `?foodId=` links and the iOS shortcut working |
| `/plans` | Daily targets (macro plans), meal plans and **Recipes** (cards with per-serving macros; Log opens Track on that food) |
| `/connect` | iOS app only: the server picker, shown until a server is saved |
| `/trends` | **Nutrition tab**: 7-day macro bar charts. **Body tab**: 30-day line charts for weight, body fat, lean mass, plus circumferences that have data. Smooth catmull-rom curves with data-point dots, not the earlier jagged straight lines |
| `/profile` | Phase 4: "About you" rows (body details and activity in sheets, goal from the active plan, Log weight) and Sign out; gear → Settings. Weight is **read-only** — synced from measurements |
| `/profile/settings` | Account (Security, AI, units, dark mode, Apple Health, Server in the app) and Data (Mealie, Export, tutorial, feedback) row groups, each opening a sheet; Admin row. Swipe back → `/profile`. `/settings` redirects here |
| `/admin` | Admin-only, 5 tabs: stats, users, food, sso, settings. Food tab has the collapsible **AI Ingest** card at the top. Swipe back → `/profile/settings` |

**Swipe back** (`components/layout/SwipeBack.tsx`, native app or installed
PWA only): a touch starting within 24 px of the left edge (not inside a
`[role=dialog]`) drags the page; past ⅓ of the width or a flick (velocity
over the last 100 ms) goes back. `useTrackPreviousPath()` in the dashboard
layout decides between `router.back()` (came from the parent) and
`replace(to)`. No permanent `will-change` on the wrapper — it would make it
the containing block for `position: fixed` children.

### Auth-code handoff

Google OAuth and SSO never put tokens in the URL. `auth.service` stores
`authcode:<hex> → {accessToken, refreshToken}` in Redis for **60 s, single
use**, redirects to `${FRONTEND_URL}/oauth-callback?code=…`, and the SPA
calls `POST /auth/exchange-code`.

### Frontend auth & networking

`src/lib/api-client.ts` is the entire networking layer.

- **The access token lives in a module-level `let accessToken` variable** —
  never persisted, so it is lost on every reload.
- **The refresh token lives in `localStorage['refreshToken']`** — XSS-exposed;
  there is no httpOnly-cookie option.
- On mount `AuthProvider` reads the stored refresh token, calls
  `POST /auth/refresh`, sets both, then `GET /users/me`. **A cold PWA launch
  therefore always requires network before anything renders.**
- `apiFetch` sets `Content-Type: application/json` **only when a body
  exists** — deliberate, to avoid Fastify empty-body JSON parse errors.
- `deriveApiUrl()` order (web): `NEXT_PUBLIC_API_URL` → a hostname
  heuristic (`deriveApiHost`: `macros.example.com` → `macros-api.example.com`)
  → `http://localhost:4000/api/v1`. `NEXT_PUBLIC_*` is **inlined at build
  time**, so changing it at runtime in the container does nothing.
- **The iOS app has no built-in server.** `lib/server.ts` keeps the chosen
  API in Preferences (`serverApiUrl`) and calls `setApiUrl()`; with none
  saved the app shows `/connect`. `lib/server-address.ts` (unit-tested)
  turns what was typed into candidates — the address itself, the `-api`
  host, or `:4000` on a home-network host — and takes the first whose
  `GET /health` returns `{ status: 'ok', app: 'macrotrackr' }`. Settings →
  Server switches servers (signs out). The API's CORS allows
  `capacitor://localhost`; ATS has `NSAllowsLocalNetworking` for plain http
  on the home network.
- On 401 with an access token present it refreshes and retries once.

### The food logger — `app/(dashboard)/log/page.tsx`

Grouped by meal type. Each meal card has a colored left bar (amber/blue/
purple/rose for breakfast/lunch/dinner/snack). The meal header shows totals
as **pill badges** (green calories, red protein, amber carbs, blue fat).
Individual entries have the same pill treatment. Editing an entry opens an
inline form with **`MathInput`** for serving-size — you can type `150-32` and
it evaluates to 118. Operator buttons appear above the field on focus for
mobile number pads.

### The dashboard — `app/(dashboard)/dashboard/page.tsx`

Three things worth knowing:

1. **The greeting is contextual** — checks birthday against today's MM-DD
   for "Happy Birthday!", then macro state (protein on target, protein close,
   calories over, calories close, low protein warning), then streak
   milestones (3/7/14/30+ days), then time-of-day fallbacks (good morning
   / afternoon / evening). All computed client-side from data already
   fetched; no extra API call.
2. **The quick-add strip is gone (Phase 1).** The Track sheet's Frequent tab
   replaces it (`GET /food-log/frequent`, all meals, 30 days).
3. **`MacroRings` share button generates a high-DPI (3×) PNG** with the
   rings, fiber/sugar/streak pill badges, and a "macrotrackr" wordmark.
   Uses `canvas.toBlob` + `navigator.share` with files.

### PWA

- `@serwist/next` generates `public/sw.js` from `src/sw.ts` at build.
- **Splash screens live at `public/splash/v2-*.png`** — the `v2-` prefix is
  cache-busting. iOS caches splash images against the installed home-screen
  icon, and neither a redeploy nor Safari "Clear website data" invalidates
  them. When the splash needs to change, **rename the file** and update the
  media-query links in `app/layout.tsx`. See sharp edge #40.
- Every iPhone shipping through 2026 has a media query — 15/15 Pro/Pro Max,
  16/16 Plus/Pro/Pro Max, iPad Air/Pro/mini. All are portrait-only.
- **`apple-mobile-web-app-capable` is hand-written in `<head>`** because
  Next only emits the modern `mobile-web-app-capable`. iOS still checks the
  Apple-prefixed name for splash-screen support. See sharp edge #41.

### Tutorial

`hooks/useTutorial.ts` + `components/tutorial/`. **14 declarative steps**
(rewritten during this session — up from 12) covering: welcome → macro rings
→ smart quick-add → the 5 ways to add food → search → logging flow →
navigating between days → food entries and pill badges → trends
(Nutrition + Body tabs) → AI macro & meal plans → profile & biometrics →
body measurements & progress photos → sharing macro rings → finish. Pages
opt in by tagging elements `data-tutorial="key"`. It auto-starts 600 ms
after mount unless the completion flag is set. Restart from
Profile → Settings.

**If you rename or remove a `data-tutorial` attribute, the tour silently
stalls on that step.**

### iOS app (Capacitor) — `mobile` branch

**Merged to `main` 2026-12-05** (merge commit, history kept). Keep
developing iOS on `main` or a fresh branch; `mobile` is done.
The same Next.js app is bundled into a native iOS shell; there is no separate
mobile codebase.

**Build split: Windows authors, Mac builds.** Code is written on the Windows
machine (`D:\dev\MacroTracker`) and pushed; the Mac
(`~/MacroTrackr/packages/web`) pulls and builds in Xcode. The loop is:

```bash
# on the Mac, after every pull
git pull && pnpm install && pnpm cap:sync
# then Xcode: Product → Clean Build Folder (⇧⌘K) if any Swift/storyboard changed, then Run
```

`pnpm cap:sync` (in `packages/web`) chains: `build:mobile` (builds
`@macrotracker/shared` and `@macrotracker/healthkit`, then
`NEXT_MOBILE=1 next build` → static export to `out/`, no API address baked
in — see the server picker under Frontend auth & networking) →
`generate-brand-assets.mjs` → **`ios-configure.mjs`** → `cap sync ios` →
`capacitor-assets generate`.

**`capacitor.config.ts`** (`packages/web`): appId `com.geehive.macrotrackr`,
`webDir: 'out'`, `contentInset: 'never'` (the CSS handles safe areas). Since
Build 9 there is no `server.hostname`: the web view runs at the default
`capacitor://localhost` origin, which the API's CORS allows. (Testers moving
from Build 8 saw the Connect screen once and signed in again, because the
origin — and so localStorage — changed.) Native SplashScreen is hidden manually from
`AppSplash.tsx` so the HTML "ignite" animation is visible.

**`scripts/ios-configure.mjs` is the source of truth for native files.** The
`ios/` folder is generated and **not committed** (#50), so every native change
is written by this script on each sync, idempotently:

| Writes / patches | Why |
|---|---|
| Podfile platform + pbxproj `IPHONEOS_DEPLOYMENT_TARGET` → 17.0 | Leftover from MLKit; could drop to ~15.5 now MLKit is gone |
| Info.plist: camera + HealthKit usage strings, `UIStatusBarStyle` light, `UIApplicationShortcutItems` (Scan Barcode) | |
| `App.entitlements` + `CODE_SIGN_ENTITLEMENTS` in pbxproj | HealthKit needs both or the prompt never appears |
| **`SceneDelegate.swift` — rewritten whole from a template** | Quick-action handlers. Regex patching corrupted it once (#55) |
| **`MacroTrackerBarcodeScannerPlugin.swift` — rewritten whole** | The native scanner plugin **and** `MainViewController` |
| **`Main.storyboard`** root controller → `MainViewController` (module `App`) | Registers the scanner plugin (#49) |

**Native pieces:**

- **HealthKit** — `packages/healthkit` is a **local npm workspace package**
  (`@macrotracker/healthkit`, podspec `MacrotrackerHealthkit`), so Capacitor
  auto-discovers it. Reads today's `ActiveEnergyBurned`, writes logged meals as
  dietary samples. `getActiveEnergyForDay({ date })` (added for Build 7)
  reads any local day, so the Dashboard's activity row shows for past days
  too (`useActiveEnergyForDay`); it is read from Health each time, not
  stored. JS side: `src/lib/healthkit.ts`,
  `components/health/AppleHealthCard.tsx`. Burn is shown as a **deficit**, not
  added to the calorie budget (deliberate, commit `1b3f9c8` — "I burned 400 so
  I can eat 400 more" works against a deficit).
- **Barcode scanner** — `MacroTrackerBarcodeScannerPlugin` (JS name
  `NativeBarcodeScanner`), ported from openNutrition's `OnScanPlugin`: pure
  AVFoundation, `AVCaptureMetadataOutput`, EAN-13/8, UPC-A/E, fullscreen modal
  via `bridge.viewController.present(.fullScreen)`, emerald reticle, ✕ to
  cancel (rejects `"scan canceled"`, which JS treats as null). Uses the
  **triple / dual-wide virtual camera** zoomed to the wide lens so iOS can drop
  to the ultra-wide macro lens up close (#58). JS wrapper
  `src/lib/native-barcode.ts`; `components/scanner/BarcodeScanner.tsx` uses it
  when `Capacitor.isPluginAvailable('NativeBarcodeScanner')`, else falls back to
  html5-qrcode (desktop/web only).
- **Quick-action sheet** — long-press (500 ms, native `touchstart`/`touchend`
  listeners, #57) the green center Home button in `BottomNav` → bottom sheet
  (`components/layout/QuickActionMenu.tsx`) with Search / Scan / Label tiles →
  `/scan?tab=…`. Arriving with `?tab=barcode` auto-opens the camera. Sheet
  values copied from openNutrition's `Sheet` primitive: 22px corners, 36×5
  grabber, 0.4 scrim + 2px blur, 340 ms open / 260 ms settle,
  `cubic-bezier(0.32,0.72,0,1)`, drag engages after 6px, dismiss on >120px or
  a >0.5 px/ms flick past 30px. **Colours are inline styles** (#59).
- **Home-screen shortcut** — long-press the app icon → "Scan Barcode".
  `SceneDelegate` writes `pendingQuickAction = "scan"`;
  `src/lib/app-lifecycle.ts` reads it via `@capacitor/preferences` on launch and
  on each `appStateChange` resume (retries at 0/150/400/800 ms) and routes to
  `/scan`. **Not confirmed working** — see current state.
- **Resume recovery** — `app-lifecycle.ts` hard-reloads the webview if the app
  was backgrounded >30 min, because iOS kills the WebContent process under
  memory pressure and leaves a blank screen. Any full load lands on the
  root page, which reloads at `/?resume=<path>` (#73).

**Distribution:** TestFlight, **internal testing only** — the author does not
want Apple review yet (#62).

---

## Things that failed / sharp edges (learn from these)

Ordered roughly by damage-per-effort of ignoring them.

### Deployment

1. **The docker entrypoint fails hard on a migration error (fixed
   2026-12-05).** It used to fall through `migrate deploy` → `db push` →
   "starting anyway", which could silently reshape the schema or run the
   API against an unmigrated DB. Now `prisma migrate deploy` failing prints
   `FATAL: … not starting the API` and exits 1, so the container restarts
   in a loop. **If the API won't come up after a redeploy, read the API
   container's log** — the Prisma error sits just above the FATAL line.
   Production was checked first with `npx prisma migrate status` ("Database
   schema is up to date!", all 10 migrations recorded), so no baselining was
   needed. A fresh DB that was ever built with `db push` would fail with
   P3005; fix with `prisma migrate resolve --applied <name>` per migration
   after confirming `prisma migrate diff` is empty — never by re-adding
   `db push`.

2. **Portainer redeploy needs the "Re-pull image" toggle.** Without it, the
   stack recreates containers from the cached image and nothing changes.
   This has already burned a "still broken after deploy" investigation.

3. **The API build is the only real gate.** No test framework, no linter
   (unless `next lint` counts and it doesn't do much without an eslint
   config). TS strict mode is the safety net; don't `any`-cast past it.

4. **Passkeys were cross-app leaking to a sibling deployment.**
   `passkey.service.ts` had a `getRegistrableDomain()` helper that stripped
   subdomains to eTLD+1 (`macros.geehive.com` → `geehive.com`). MacroTrackr
   and FitTrackr are separate apps on separate subdomains of the same
   parent, so they ended up sharing one rpID — and the browser offered the
   wrong app's passkeys. Fixed by using `url.hostname` directly (commit
   `733cf3d`). **Passkeys registered under the old rpID are dead and must
   be deleted and re-registered.** Do not "simplify" this back to a
   registrable-domain helper.

5. **rpID/origin are derived from client-controlled headers** (`Origin`,
   with a `Referer` fallback) and there is **no allowlist** checking the
   derived hostname is one this deployment actually serves. Design intent
   is fine; the missing allowlist is a real gap.

### Security

6. **`isAdmin` is baked into the 15-minute access token** and the admin
   hook reads it from the token, never the DB. Revoking admin leaves a
   working admin token for up to 15 minutes.

7. **`ENCRYPTION_KEY` rotation is unimplemented and destructive.** Rotating
   it orphans every user API key, every SSO cert/secret, and every
   `ProgressPhoto.filePath` — the photo files become both unreachable *and*
   undeletable through the API.

8. **Rate limiting is in-process, not Redis-backed**, despite Redis being
   right there. Multiplies by replica count.

9. **`decrypt()` does no format validation** — a malformed value throws a
   raw crypto error into the generic 500 handler instead of a typed error.

10. **Progress-photo files are never GC'd on user deletion.** `deleteUser`
    is a plain `prisma.user.delete`; the rows cascade but
    `DATA_DIR/progress-photos/<userId>/` stays on disk forever.

### Correctness / data

11. **`UserProfile.weightKg` has two potential writers.** It used to be
    user-editable on the profile form. It is now derived from the latest
    `BodyMeasurement.weightKg` (auto-synced by `measurement.service.ts`
    after a create). **If you re-add a weight input to the profile form,
    they will race** — whichever writes last wins, and the older value can
    silently overwrite the newer one. The read-only display + "Log via
    Measurements tab" copy is the invariant.

12. **The Nutritionix/USDA/OFF search-envelope shapes disagree by
    endpoint.** Most routes return `{ data }`, list endpoints return
    `{ data, pagination: { page, limit, total, totalPages } }`, and the
    measurements/photos range endpoints return `{ data, meta: { page,
    totalPages } }`. Frontend hooks assume the specific shape their
    endpoint uses. Do not "unify" without checking every consumer — this
    already caused a "why is nothing showing" bug during body-measurements
    build-out.

13. **`FoodLog` totals are precomputed and not re-derived.** If someone
    edits a `FoodItem`'s per-100g values, existing logs keep the old
    numbers. Correct behavior — a data fix should not silently rewrite
    yesterday — but worth knowing when someone asks "why didn't my summary
    change".

14. **Birthday input takes ISO date strings, profile stores as `DateTime
    @db.Date`.** The frontend must slice `p.birthDate` to `YYYY-MM-DD`
    (`.slice(0, 10)`) before feeding an `<input type="date">`, or the
    picker renders blank. This bit twice.

### External data / search — the OpenFoodFacts saga

15. **OFF is not a restaurant database.** It is a packaged-goods database
    with light coverage of restaurant items (Subway, McDonald's, etc.),
    most without nutrition data. If a user is asking "why can't I find
    Subway Cold Cut", the answer is that OFF does not have it — the AI
    Ingest feature (admin, PDF upload) is the path for restaurant
    coverage.

16. **OFF has three search endpoints and only two of them work.** The
    saga in ranked order:
    - `search.openfoodfacts.org/search` (**search-a-licious**) — works,
      returns proper JSON with a `hits[]` array and full nutrition data
      when it exists. Does **OR matching** across query words though —
      "subway cold cut" matches items with "cold" or "cut" alone, so
      German Rewe/Aldi deli products beat Subway items in ranking.
      Solution: run this query **twice in parallel**, once with just the
      first word (`subway`) and once with the full query, merging with
      first-word results winning priority.
    - `world.openfoodfacts.org/api/v2/search?brands_tags=…` (v2 brand
      filter) — was returning **HTTP 503 with HTML error pages** for
      the entire duration of this project. Disabled in current code;
      may work again in the future.
    - `world.openfoodfacts.org/cgi/search.pl` (legacy) — works, kept as
      a fallback. Text-only.

17. **The OFF User-Agent has to be a valid URL.** Was originally
    `MacroTrackr/1.0 (https://github.com/macrotrackr)` — a fake URL. OFF
    may throttle or block requests with invalid contact URLs; fixed to
    point at the real repo. Not proven to be the cause of any specific
    outage but worth keeping honest.

18. **OFF endpoints return HTML on error, not JSON.** Even with `200`
    status codes, `world.openfoodfacts.org` returns a maintenance page
    when the backend is down. `fetchOff()` now detects `<!DOCTYPE` /
    `<html` prefixes and treats them as empty responses rather than
    trying to `JSON.parse` an HTML error page.

19. **search-a-licious returns `brands` as an array `["Subway"]`, not a
    string.** My mapping originally passed the array through as-is,
    breaking the brand display in the UI. `openfoodfacts.service.ts`
    normalizes it to a comma-separated string.

20. **The brand tag is only the first word.** `toBrandTag("Subway,
    Italian BMT")` used to produce `subway-italian-bmt`, which is not a
    real OFF brand tag. Fixed to use only the first word (`subway`).

21. **Relevance filtering keeps out irrelevant results.** After all the
    above, the merged results are filtered with an `isRelevant()` check —
    the name/brand must contain at least one significant query word
    (3+ chars, not a stopword). Without this, the OFF text-search
    returned generic European deli meat when the query was "Subway
    Cold Cut". **If you widen this filter, keep the stopword list in
    mind** — "cold", "hot", "sandwich" are all filtered out because
    they match too broadly.

22. **Cache keys are versioned** (`external:search:v5:<query>:<limit>`).
    Bump the version whenever search behavior changes or 24 hours of
    stale results will be served after deploy. This bit exactly this way
    on `v3` and `v4`.

### AI ingest

23. **PDF ingest is Anthropic-only.** Uses the native `document` content
    type. `aiPdfCompletion` throws 400 `PDF_NOT_SUPPORTED` if the user's
    provider is OpenAI or Gemini. The error message tells them to switch
    provider in settings.

24. **A 100-item PDF hits token limits.** Subway's PDF alone would
    truncate at 8000 output tokens (each item's JSON is ~250–400
    tokens). Bumped to 32000 — Claude Sonnet supports up to 64k output
    tokens. If you see truncation again, bump further.

25. **AI JSON responses get truncated and need repair.** Even with 32k
    tokens, a truncated response leaves an unbalanced JSON array.
    `repairTruncatedArray()` walks the response tracking brace depth
    and closes the array at the last complete object. Better to save 80
    of 100 items than error out entirely. Falls back to `AI_PARSE_ERROR`
    with a helpful "try splitting the document" message.

26. **CSV parser is hand-written and permissive with headers.** Accepts
    aliases: `name`/`product_name`/`food_name`, `calories`/`kcal`/`cal`,
    `carbs`/`carbs_g`/`carbohydrates`. Requires at minimum `name` and
    a calorie column. See `CSV_HEADER_ALIASES` in
    `food-ingest.service.ts` — extend it there.

27. **Ingest deduplicates on `(name, brand)` case-insensitively.**
    Importing the same PDF twice returns `{ created: 0, skipped: N }`.
    If you want dedup to consider anything else (e.g. serving size), do
    it in `bulkImportFoods` — the check is a single `findFirst`.

### iOS / PWA

28. **iOS caches `apple-touch-startup-image` against the installed
    app.** A redeploy does not update the splash screen; deleting Safari
    website data does not update it; a device restart does not update
    it. The home-screen icon must be **deleted and re-added** — and even
    then, iOS may serve the cached image for the same URL. The
    working fix is to **rename the file** so the URL changes.
    `public/splash/*.png` is now `public/splash/v2-*.png`. If you change
    the splash, bump to `v3-…`.

29. **`apple-mobile-web-app-capable` must be in `<head>` manually.**
    Next.js only emits the modern `mobile-web-app-capable`. iOS Safari
    still checks the Apple-prefixed name to enable standalone mode and
    splash screens. Without it, tapping the home-screen icon opens
    inside Safari with the URL bar visible, and no splash appears. The
    tag is hand-written in `app/layout.tsx`.

30. **Splash design mismatch.** The generator script uses `sharp` +
    librsvg, which does not resolve `system-ui` — it silently falls back
    to a monospace font. **Name real fonts** (`Arial, Helvetica, sans-
    serif`) in anything sharp will rasterize. The wordmark also uses
    two-tone styling ("macro" bold `#f3f4f6` + "trackr" light `#6b7280`)
    to match the login page logo.

31. **The reverse proxy read timeout matters for AI requests.** AI calls
    take 30–120+ seconds. If the proxy in front of the API has a shorter
    timeout, the browser sees a `NETWORK_ERROR` rather than a 504. If
    an AI call fails with "Could not reach the server", check the proxy
    config before the code.

### Frontend

32. **The PWA is offline-shell, not offline-first.** Service worker
    caches JS/CSS/fonts/icons so the UI loads fast; every actual data
    call still requires network. Do not claim "works offline" — it
    doesn't. There is no IndexedDB, no sync queue, no mutation
    replay.

33. **The service worker is disabled in development.** Anything
    PWA-shaped (install, splash, offline behavior) can only be tested
    against a built or deployed instance.

34. **Number inputs auto-select on focus.** `Input.tsx` sets
    `onFocus={(e) => e.target.select()}` for `type="number"` and
    `MathInput` does the same. If you build a new input primitive,
    preserve this — the alternative is manual "select all" gestures
    every time you want to overwrite a value.

35. **`MathInput` reserves space for the operator buttons.** Uses
    `max-h-8`/`max-h-0` and `pb-1.5`/`pb-0` transitions rather than
    conditional render, or the input's border gets partly clipped when
    the buttons disappear on blur.

36. **Password inputs need `type="text"` when visible.** Toggling
    visibility works by swapping the type. The login and register pages
    both do this inline; there is no shared `PasswordInput` primitive.
    Keep them in sync if the pattern grows.

37. **Weight is read-only on the profile form.** The form displays
    `form.weightKg` in a gray box with "Log via Measurements tab"
    underneath. The submit handler no longer sends `weightKg` in the
    PUT body. **Do not add a weight input to the profile form** —
    measurements is the authoritative writer.

### Tooling hazards in this workspace

38. **The primary working directory may be `D:\dev\FitTrackr`, not
    MacroTracker, depending on session.** This bites the same way it
    does in FitTrackr:
    - Bare `git status` can silently report the wrong repository. Use
      `git -C /d/dev/MacroTracker` or `cd` first, sanity-check
      `git remote -v`.
    - `gh` resolves the wrong repo for the same reason. Pass
      `-R stevegee006/MacroTrackr` explicitly.
    - `preview_start` resolves `.claude/launch.json` from the primary
      working directory. A browser check run that way may be measuring
      the wrong app entirely.

39. **The API cannot be verified in this dev environment.** No local
    Postgres, no local Redis. TypeScript, `next build`, and unit tests
    over pure logic are the only local gates. Everything else is
    verified by the author using the deployed app.

40. **`curl` is your friend for third-party integrations.** The OFF
    saga was resolved by actually hitting the endpoints my code was
    using and looking at the raw responses. `world.openfoodfacts.org/
    api/v2/*` returning HTML 503, `search.openfoodfacts.org/search`
    returning proper hits, `brands: ["Subway"]` being an array not a
    string — none of that was findable by reading my code. Run the
    request before adding another commit.

### Consistency traps

41. **Response envelope shapes are inconsistent.** See #12. Most
    routes: `{ data }`. Paginated lists: `{ data, pagination }`.
    Measurements/photos range: `{ data, meta }`. Do not "unify"
    without checking every consumer.

42. **CSS is Tailwind 4 with `tailwind-merge` absent.** Conflicting
    utility classes don't dedupe cleanly. If a width or padding
    "isn't applying", check the compiled CSS order before assuming
    your class is wrong.

43. **`data-tutorial` attributes drive the tour.** Rename or remove
    one and the tour silently stalls on that step. If you add a new
    feature the tutorial should cover, add both a `data-tutorial=`
    attribute and a step in `tutorial-steps.ts`.

44. **The frequent-foods query uses meal type from client-side time
    inference.** `getCurrentMealType()` returns BREAKFAST / LUNCH /
    SNACK / DINNER by the hour. If you change those windows, the
    dashboard quick-add and the AddToLogForm default meal type both
    move — they use the same helper. Don't split into two copies.

45. **`isAdmin` is on the JWT.** Any hook that gates on `!request.user.
    isAdmin` is reading a 15-minute-stale value. Fine for now (one-user
    deploy) but worth knowing.

46. **Redis keys are versioned in-code** (`external:search:v5:…`,
    `webauthn:auth:…`, `refresh:…`). If you change how a cached value
    is shaped, bump the version segment, do not silently reuse. Stale
    entries for 24h have burned this project more than once.

47. **`@fastify/auth` and `@fastify/cookie` are registered but
    effectively unused** — auth is pure bearer JWT and no cookie is
    set. Vestigial.

48. **The AI Ingest schema is permissive.** `ingestParseSchema` uses
    a `z.discriminatedUnion` on `type`, but the `parsedFoodItemSchema`
    on the import path only validates the item shape, not the values.
    A garbage import ends up in the DB. Consider tighter validation if
    non-admin users ever gain access.

### iOS native app (Capacitor)

49. **A plugin compiled into the App target is never auto-registered.**
    Capacitor 8 only discovers plugins shipped as npm packages (that's why
    the HealthKit plugin "just works" — it's a workspace package). The
    scanner plugin lives in the App target, so it must be registered by
    hand: `MainViewController.capacitorDidLoad()` calls
    `bridge?.registerPluginInstance(...)`, and `Main.storyboard` must use
    `MainViewController`. Without it, `isPluginAvailable()` is false and
    `BarcodeScanner.tsx` **silently falls back to html5-qrcode**. Six commits
    (`4cecaa4`→`989590b`) were spent "fixing" the native modal's z-order
    when the native modal was never running. **Tell-tale: html5-qrcode's
    reticle is white corner brackets; ours is an emerald rounded rect.**
    If you add another app-target plugin, add it to `capacitorDidLoad`.

50. **`packages/web/ios/` is not committed** — and not gitignored either,
    so on the Mac it shows up as untracked; don't `git add -A` there. It's
    generated on the Mac by `cap add ios` / `cap sync`. Any edit made directly in Xcode to a file
    the script owns (SceneDelegate, the scanner plugin, Main.storyboard,
    Info.plist keys, entitlements) is overwritten on the next sync. Change
    `scripts/ios-configure.mjs` instead.

51. **Adding a NEW Swift file needs a one-time drag into Xcode.** The
    script writes the file but deliberately doesn't patch pbxproj
    file references (fragile). It prints a warning if pbxproj doesn't
    reference `MacroTrackerBarcodeScannerPlugin.swift`. Prefer appending new
    native classes to that existing file over creating new files.

52. **Windows can't run the native build.** Only `tsc`, `next build`, and
    `node --check scripts/ios-configure.mjs` are verifiable here. The Swift
    is only compiled on the Mac. Every native change is verified by the
    author on a device; ask for the Xcode console output when something
    fails — it showed the actual root cause twice this session.

53. **The Mac must run `pnpm install` after a pull that adds a
    dependency.** `@capacitor/keyboard` was added to package.json, the Mac
    skipped `pnpm install`, `cap sync` listed 6 plugins instead of 7, and
    the keyboard stopped appearing on the search input. Count the plugins
    in the cap sync output.

54. **Capacitor 8 uses the scene lifecycle.** Home-screen shortcuts arrive
    at `SceneDelegate` — `windowScene(_:performActionFor:completionHandler:)`
    on warm resume, `connectionOptions.shortcutItem` on cold launch.
    `AppDelegate.application(_:performActionFor:)` is **never called**.

55. **Never regex-patch Swift.** The old SceneDelegate patcher's
    strip regex (`\}\s*\}\s*`) ate the rest of the class on a re-run and
    left a truncated file. Native files are now emitted whole from
    templates in the script — idempotent by construction.

56. **`transform: translateZ(0)` on BottomNav creates a containing block.**
    Any `position: fixed` descendant is positioned relative to the nav, not
    the viewport. Full-screen overlays (QuickActionMenu, the web scanner
    fallback) are **portaled to `document.body`** for this reason. The nav
    still paints above body-level overlays on iOS, so BottomNav fades
    itself out (`opacity: 0`) while the sheet is open, and
    `body.scanner-active` hides the nav **and the Track sheet**
    (`[data-sheet]`) during a native scan (globals.css). The old selector
    (`nav.lg\:hidden`) silently stopped matching when the desktop layout
    change removed `lg:hidden`; check this rule if the nav ever shows over
    the camera again.

57. **Long-press uses native touch listeners, not React handlers.** React's
    synthetic pointer events were unreliable in WKWebView. `CenterButton`
    attaches `touchstart` with `{ passive: false }` + `preventDefault`, and
    `touch-action: none` / `-webkit-touch-callout: none` on the button.

58. **The plain wide lens can't focus on a barcode.** Pro iPhones' main
    camera has a ~20 cm minimum focus distance. Use the virtual
    `.builtInTripleCamera` / `.builtInDualWideCamera` and set
    `videoZoomFactor` to the first `virtualDeviceSwitchOverVideoZoomFactors`
    value, so framing matches the Camera app and iOS switches to the
    ultra-wide macro lens up close. **Fix shipped in `dbe3333`, not yet
    confirmed on device.**

59. **Tailwind classes in the portaled sheet rendered wrong on device.**
    Tiles rendered white and the `bg-gradient-to-br` icon tiles were blank,
    although the compiled CSS was verified correct (rules present, right
    layer, dark rule after `bg-white`). Root cause never found; the sheet
    now uses inline styles picked from `document.documentElement.classList
    .contains('dark')`. If other portaled UI shows the same symptom, suspect
    the same thing. Note: in dark mode the sheet uses iOS's elevated
    `#1c1c1e` — `#0e0e10` (openNutrition's) vanishes against our `#030712`.
    **Likely real cause (2026-12-05):** the Track sheet hit the same symptom
    on device, and the Mac's built CSS had none of the new classes
    (`grep -c grid-cols-5 out/_next/static/css/*.css` gave 0) while a clean
    build elsewhere had them. Only classes new to that build were missing,
    so a stale `packages/web/.next` cache on the Mac dropped them. `pnpm
    build:mobile` now deletes `.next` and `out` first (`clean:mobile`). If
    device styling looks wrong again, grep the built CSS for a class from
    the new code before suspecting WebKit.

60. **`@capacitor/preferences` key location (verified in source
    2026-12-05).** Preferences stores keys in `UserDefaults.standard` as
    `CapacitorStorage.<key>`.
    Writing `_cap_<key>` or `UserDefaults(suiteName: "CapacitorStorage")`
    from Swift reads back as `null` in JS — both confirmed by device logs.
    The `CapacitorStorage.<key>` form is in `dbe3333`'s template but **not
    verified**; if it's still null, read the plugin's `Preferences.swift`
    in `node_modules/@capacitor/preferences/ios` rather than guessing again.

61. **MLKit is gone, on purpose.** `@capacitor-mlkit/barcode-scanning`
    failed on iOS 26 with `Fig err=-12710` (both `scan()` and `startScan()`).
    `Fig err=-12710` also appears whenever WKWebView's getUserMedia opens the
    camera. **Correction (2026-12-05):** it also appears with the native
    AVFoundation scanner working correctly (seen right after
    `NativeBarcodeScanner scan` in the Xcode log), so it is NOT proof you're
    on the html5-qrcode path — check for `To Native -> NativeBarcodeScanner
    scan` in the log instead (#49).

62. **TestFlight: internal testing only, no Apple review.** Archive locally
    (Product → Archive, destination **Any iOS Device (arm64)**), Distribute
    App → **TestFlight Internal Only**. Bump the **Build** number every
    upload. **Don't use Xcode Cloud** — it only sees committed files, and the
    build depends on `cap:sync` output that isn't committed. Don't click "Add
    for Review" on Distribution, and keep builds out of the "MacroTrackr
    External" group (adding one triggers beta review; it would also need a
    demo login for Apple's reviewer). Export compliance answer: "None of the
    algorithms mentioned above" (only iOS-provided HTTPS/passkeys).


63. **CI installs with `--frozen-lockfile`; the Mac doesn't.** The Mac's
    plain `pnpm install` silently rewrites a stale `pnpm-lock.yaml`, so iOS
    builds work while the Docker images would fail. `mobile` carried a stale
    lock (still had MLKit, missing `@capacitor/keyboard`) until the merge
    check. **After any `package.json` change, run `pnpm install` on Windows
    and commit the lockfile.** Check: `pnpm install --frozen-lockfile
    --lockfile-only`.

64. **The web Dockerfile must copy every workspace package web imports.**
    `@macrotracker/healthkit` is imported statically by `lib/healthkit.ts`
    (a no-op on web), so `packages/web/Dockerfile` copies its package.json in
    `deps` and builds it in `development`/`build`. A new workspace package
    needs the same three lines, or `main`'s image build breaks.

66. **`assets/icon-foreground.png` always shows modified on the Mac.**
    `generate-brand-assets.mjs` regenerates it on every `cap:sync` and the
    Mac's sharp/librsvg produces different bytes. Harmless — discard it
    (`git checkout -- assets/icon-foreground.png`) if it blocks a pull.

65. **Native-only UI must not branch during render.** The static export
    prerenders the web branch; deciding on `Capacitor.isNativePlatform()`
    during render is a hydration mismatch (React #418). Default to the web
    output and flip in `useEffect` — see `BackgroundDecoration` and
    `AppSplash` (splash is native-only; starts `'gone'`, set to `'intro'`
    after mount while the native SplashScreen still covers the webview,
    `SplashScreen.hide()` after two animation frames).

67. **Don't put `env(safe-area-inset-*)` inside `max()`/`min()` for the
    WKWebView.** `pt-safe-min` (`max(env(safe-area-inset-top), 1.5rem)`)
    compiled correctly but resolved to the 1.5rem floor in the iOS app, so
    the dashboard ran under the status bar (caught before Build 3 shipped).
    Use plain `pt-safe` on mobile and a breakpoint variant (`lg:pt-6`) for
    desktop spacing instead. Check the top of the dashboard on device after
    any padding change.

68. **Postgres `date` columns arrive as UTC midnight.** `measuredAt` and
    `takenAt` come back as `"2026-11-22T00:00:00.000Z"`; `new Date(x)
    .toLocaleDateString()` shows the day before anywhere west of UTC (the
    second-pass review's B1). Use `dateOnly` / `dateOnlyLabel` from
    `lib/dates.ts` for any date-only API value.

69. **Sheets: use `title`, and `useSheetEscape` for sub-screens.** `Sheet`'s
    `title` prop draws the heading with the shared close X (`SheetClose`);
    only Track passes a custom `header`. Content with its own Back
    (Track) registers `useSheetEscape` so Escape steps back instead of
    closing. The toast reads `useAnySheetOpen()`: above the nav normally,
    at the top while a sheet is open so it never covers sheet rows.

70. **Bottom nav: size from the CSS variables.** `--nav-pad-bottom` and
    `--nav-h` in `globals.css` set the bar's height; page padding and the
    toast both read `--nav-h`, so change the height there, not in
    `BottomNav`. The fade above the bar sits under the tab grid (`relative
    z-10`); without that it covers the Track +. Don't put a solid ring
    around the + on the translucent bar (it showed black in dark mode).
    `html { scrollbar-gutter: stable; }` stops pages shifting sideways on
    desktop when one tab scrolls and another doesn't.

71. **Progress photos live in `/app/data`, not `/app/packages/api/data`.**
    The entrypoint runs migrations from `packages/api` but `cd /app`s again
    before `exec node`, so `./data` resolves to `/app/data`. 7aa68e5 mounted
    the volume at the wrong path from reading only the first `cd`; bb57e15
    fixed it and set `DATA_DIR` explicitly. Check the last `cd` before
    `exec`, or set `DATA_DIR`, before moving a volume.

72. **README screenshots: demo data only.** The repo is public. The
    pictures in `docs/screenshots/` come from a throwaway account ("Alex",
    three weeks of made-up meals and weigh-ins) on a local test stack, never
    the live server. To retake them: throwaway Postgres and Redis containers,
    `prisma migrate deploy`, API via tsx, seed through the API (it
    rate-limits, so retry on 429), web dev server, then headless Chrome over
    the DevTools protocol at 390 x 844, 2x: put the refresh token and
    `macrotrackr-tutorial-complete` in localStorage, and hide `nextjs-portal`
    (the dev badge). `PUT /users/me/profile` with `weightKg` also creates a
    weigh-in for today, so leave weight out of the seeded profile or the
    weight chart gets a spike.
73. **iOS: a full page load anywhere but `/` used to be a black screen.**
    Capacitor's iOS file server (`CapacitorRouter`) answers every path
    with no file extension with the root `index.html`. It does not look
    for `dashboard/index.html`. Client-side navigation never notices, but a
    full load does: the resume reload in `app-lifecycle.ts`, or Capacitor
    reloading after iOS kills the web view. The root page rendered while
    the router believed it was at `/dashboard/`, so its redirect went
    nowhere: splash, then black (Build 12). `app/page.tsx` now reloads at
    `/?resume=<path>` and returns there once signed in. Testing the export
    with a normal static server hides this; serve every extensionless path
    as `/index.html` to reproduce it.
74. **AI assistants (MCP) are their own container, reached through the web
    domain.** The `mcp` image is the API build with another entry point
    (`packages/api/Dockerfile` target `mcp`, `src/mcp-main.ts`/`mcp-app.ts`,
    CI publishes `macrotrackr-mcp`); it runs no migrations, the api
    container does. The web image's `serve.mjs` runs Next.js on an internal
    port (3001) and forwards `/mcp`, `/oauth/` and
    `/.well-known/{oauth-protected-resource,oauth-authorization-server,openid-configuration}`
    to `MCP_URL`, like openGym's nginx. Not Next.js middleware or route
    handlers: those break the iOS static export. `next dev` gets the same
    paths from a dev-only `rewrites()` (to `localhost:3100`, `pnpm --filter
    @macrotracker/api dev:mcp`). The API keeps the signed-in halves
    (`/api/v1/oauth/requests|consent`, `/api/v1/api-tokens`, which also
    returns `meta.mcpUrl = FRONTEND_URL/mcp` for Settings, since the iOS
    app's own origin is capacitor://localhost); pending requests and codes
    pass through Redis. Addresses (issuer, resource, the 401's
    `resource_metadata`) come from the request via `trustProxy`, so `Host`
    and `X-Forwarded-Proto` must survive both proxies. `/mcp` is rate
    limited **per token**, not per IP: Anthropic and OpenAI call from
    shared addresses. Tokens are `mtk_` + 43 chars, stored as SHA-256;
    revoking deletes the row (there's no `revokedAt`). A connector is one
    row whose access and refresh tokens rotate in place. Tools call the
    services directly with the token's user, so their numbers are the
    app's. When testing by hand, a JSON-RPC POST needs `Accept:
    application/json, text/event-stream` or the SDK answers 406. ChatGPT's
    Client ID Metadata Document (`chatgpt.com/oauth/client.json`) says
    `token_endpoint_auth_method: private_key_jwt` but lists `none` in
    `token_endpoint_auth_methods_supported`; `allowsPublicClient` reads the
    list, or ChatGPT gets "Only public clients are supported".
---

## Recent work log (this session)

Batches in the order they shipped, newest sections at the end. Recorded
because the *reasons* are not in the diffs — the what is in `git log`.

### Session 1 — body composition + trends body tab

- **`weightKg` on `BodyMeasurement`** (migration `20250413_…`) plus auto-sync
  to `UserProfile.weightKg` so the latest weigh-in becomes the profile
  weight. The weight input on the profile form became read-only — see
  sharp edge #11 for the invariant.
- **`GET /measurements/range`** — returns measurements between two dates
  ordered ASC for charting.
- **Trends page split into Nutrition / Body tabs** — nutrition tab
  unchanged, Body tab shows weight/body fat/lean mass on top plus every
  circumference that has data. LineChart uses catmull-rom smoothing with
  visible data-point dots — earlier version was jagged straight lines and
  distorted circles because `preserveAspectRatio="none"` stretched the SVG.
- **Body-measurements form** got weight/body-fat/lean-mass inputs with
  proper imperial↔metric conversion.

### Session 2 — smart quick-add and dashboard polish

- **`GET /food-log/frequent`** — new endpoint returning most-frequent foods
  by meal type over the last N days. Frontend `getCurrentMealType()`
  decides which meal window to fetch based on hour of day.
- **Smart contextual greeting** on the dashboard — birthday, macro state,
  streak milestones, time-of-day. All computed client-side.
- **Macro pill badges everywhere** — food-log entries and meal headers
  show P/C/F as colored pill badges with the calorie count on the left.
  2x2 grid layout on the dashboard, inline on the log page.
- **Login and register got password eye toggles**; register got a
  confirm-password field with live mismatch feedback.

### Session 3 — math input + input polish

- **`MathInput` component** — accepts `+`, `-`, `*`, `/`, parens. Type
  `150-32` and it evaluates to 118 on blur. Uses `new Function` on a
  regex-allowlisted string. Applied to `AddToLogForm` and the log-page
  edit form.
- **Operator buttons on mobile** — small `+ − × ÷` chips appear above the
  field on focus so users don't have to switch keyboards. Uses
  `onPointerDown` with `preventDefault` to keep the number pad open.
- **Number inputs auto-select on focus** — added to the shared `Input`
  and to `MathInput`. See sharp edge #34.

### Session 4 — admin AI Ingest

- **`AI_INGEST` FoodSource enum value** (migration
  `20250416_add_ai_ingest_source`).
- **`aiPdfCompletion()` in the AI provider service** — Anthropic-only,
  uses the native `document` content type. Throws `PDF_NOT_SUPPORTED` for
  OpenAI/Gemini.
- **`food-ingest.service.ts`** with `parsePdfIngest`, `parseImagesIngest`,
  `parseCsvIngest`, `bulkImportFoods`. Case-insensitive `(name, brand)`
  dedupe. Custom CSV parser with header aliases.
- **`POST /admin/food-items/ingest/{parse,import}`** — parse returns
  items without saving; import bulk-creates.
- **Admin UI: collapsible AI Ingest card** at the top of the Food tab.
  File picker accepts PDF, images (multiple), or CSV. Preview list has
  checkboxes and inline-editable fields for every macro. Success toast
  shows created/skipped counts.
- **JSON repair for truncated AI responses** — Subway's PDF has 100+
  items which was exceeding the 8000-token limit. Bumped to 32000 plus
  `repairTruncatedArray()` closes the array at the last complete object
  if the model still runs out. See sharp edge #25.

### Session 5 — OpenFoodFacts search saga (three iterations)

- **v1**: Merged USDA and OFF into one external search. Used OFF legacy
  cgi and v2 brand_tags. Restaurant queries returned zero OFF results
  because v2 was down and cgi returned only generic products lacking
  calorie data (my filter excluded them).
- **v2**: Added relevance filtering — required at least one significant
  query word to appear in name/brand. Fixed "Subway Cold Cut returns
  German cold cuts" but Subway items still weren't appearing because
  brand_tag was `subway-italian-bmt`, not `subway`.
- **v3**: `toBrandTag()` uses only the first word. Added
  search-a-licious as a third source. Still zero Subway results —
  turned out world.openfoodfacts.org was returning HTML 503 pages.
- **v4** (`fcf7a4f` — final): Verified endpoints with `curl`. Switched
  to running search-a-licious **twice in parallel** — once with just the
  first word, once with the full query — merged with first-word results
  winning priority. Detects HTML responses. Bumped cache key to v5. See
  sharp edges #15–22.

### Session 6 — PWA and iOS splash odyssey

- Generated splash screens for every iPhone shipping through 2026
  (iPhone 16 Pro/Pro Max/Plus, 17 series where dimensions overlap) plus
  iPad Air 11" and iPad mini 6.
- iOS refused to update the splash even after full Safari data clear,
  device reboot, and reinstall. Fixed by **renaming files with `v2-`
  prefix**, forcing a URL change (#40).
- Added `apple-mobile-web-app-capable` meta tag by hand — Next.js only
  emits the modern `mobile-web-app-capable` (#41).
- Font mismatch on splash: `system-ui` fell back to monospace in
  librsvg. Named real fonts (`Arial, Helvetica, sans-serif`) and used
  two-tone styling to match the login page logo (#42).

### Session 7 — passkey isolation

- **rpID switched from eTLD+1 to full hostname** (commit `733cf3d`).
  `getRegistrableDomain()` was deleted, replaced with a `getRpID()` that
  returns `url.hostname` directly. Fixed cross-app leakage between
  MacroTrackr and the sibling FitTrackr deploy on `fit.geehive.com`. All
  existing passkeys are dead — users must delete and re-register.

### Also this session

- **README revamp** with badges, architecture diagram, and Portainer
  stack deployment instructions.
- **Tutorial rewritten** from 12 to 14 steps covering all new features
  (smart quick-add, math expressions, macro pill badges, trends tabs,
  body measurements, share button, weight auto-sync).
- Weight measurement history displays now use bold `Wt:` label to
  distinguish from other body-composition metrics.
- Trends line chart redesigned — smooth catmull-rom curves, dots at
  each data point, proper aspect ratio.

### Session 8 — native iOS app (`mobile` branch, 2026-11-23 → 12-05)

- **Capacitor static-export target** (`a727a43`), API origin + CORS via
  `server.hostname` (`e8b5afe`), safe-area / white-strip / scroll-offset
  fixes for WKWebView, tutorial auto-start skipped on native.
- **Brand icon + animated launch splash** (`d3b3edf`…`2e4c7e1`), wordmark on
  its own GPU layer to stop a jiggle — that `translateZ(0)` habit is what
  later caused #56.
- **HealthKit** Phase 1 (read burn, write nutrition) and Phase 2 (burn shown
  as deficit). Several commits fighting plugin registration patterns before
  settling on pure `CAPBridgedPlugin` in a workspace package.
- **MLKit barcode scanning abandoned** (#61) → html5-qrcode → finally a
  native AVFoundation plugin ported from openNutrition
  (github.com/DuarteSantos8/openNutrition, `mobile/ios/App/App/OnScanPlugin.swift`).
  The detour: the plugin was never registered (#49), so every fix to its
  presentation (portal, top-VC, overlay UIWindow, CSS nav-hide) was aimed at
  the web fallback. openNutrition's `MainViewController` revealed the
  `registerPluginInstance` requirement.
- **Long-press quick-action sheet**, redesigned to openNutrition's Sheet
  values with swipe-to-dismiss; manual barcode entry removed from the Barcode
  tab; `@capacitor/keyboard` added (search input wouldn't raise the keyboard
  without it).
- **Home-screen shortcut** — SceneDelegate wiring confirmed firing via
  NSLog; JS still read null. User asked to drop it; a final key-format fix
  shipped unverified (#60).
- **TestFlight** — build 1.0 (1) uploaded 2026-12-04, internal group
  "MacroTrackr Test", installed and working on the author's iPhone.

### Session 9 — docs and photo volume (2026-12-05)

- **README rewritten** (9cd6e6b): iOS app section (one app for every
  server, Mac build steps), current features (Track sheet, calendar,
  recipes, Mealie, Apple Health, OIDC/SAML, admin ingest), updated stack,
  diagram, structure, commands, models and CI tags, and six demo-account
  screenshots in `docs/screenshots/` (#72). No domain or Team ID in it.
- **MIT `LICENSE` added** (7aa68e5); the README already claimed MIT.
- **Photo volume** in `docker-compose.yml` and the README example: `api_data`
  at `/app/data` with `DATA_DIR: /app/data` (7aa68e5, path fixed in
  bb57e15, #71). The live stack already had `photo_data:/app/data`.

### Session 10 — AI assistants / MCP (2026-12-06)

- **iOS black screen after resume fixed** (b2d0f76, #73). Builds 12 and 13
  uploaded.
- **MCP server** modelled on openGym (docs/MCP.md, #74): 20 tools (food
  log, feedback via `get_day`/`review_period`, search incl. OFF/USDA, log
  food, quick add, edit/delete entries, foods, recipes, weight,
  measurements, targets), scoped tokens (`ApiToken`, areas food/body/plans
  at off/see/change), OAuth 2.1 connector sign-in (PKCE S256, DCR + Client
  ID Metadata Documents, RFC 8707/9207, rotating refresh tokens with reuse
  detection), consent page `/authorize`, Settings → AI assistants. Login,
  register, SSO and change-password return to `/authorize` via
  `lib/next-path.ts`. Runs as its own `mcp` container behind the web
  domain, like openGym. Verified on a local stack with a scripted
  connector, then confirmed live with Claude and ChatGPT (ChatGPT needed
  3848ff1: its client document prefers `private_key_jwt` but lists
  `none`).
- **Dark mode kept after iOS restarts.** ThemeProvider saved "light" on its
  first render; the restart reload (#73) left before the correcting
  render. It now saves only when changed, and an inline `<head>` script
  applies the class before paint (`lib/theme.ts`).
- **Track sheet with the keyboard up (iOS).** The keyboard shrinks the web
  view and the sheet's scroller to a sliver, and WebKit doesn't scroll an
  inner scroller to the focused field, so Servings/Amount sat under the
  footer button. `Sheet` now scrolls the focused field (and its label) into
  the visible part of its scroller on focus and on every viewport resize.
  Tapping the scrim or swiping down while a field is focused only puts the
  keyboard away (the number pad has no Done key); it used to close the
  sheet and lose the entry. Amount fields select their value on focus
  (`lib/select-on-focus.ts`).
- **OpenFoodFacts imports failed** ("Couldn't save that food", 422) for
  search-a-licious hits: `categories` arrives as a list. Joined in
  `openfoodfacts.service.ts`, and the import schema also accepts a list,
  for results already cached in Redis and app builds that pass hits on.

---

## Current state

### iOS app (`main`, as of 2026-12-05)

On TestFlight (internal). Build **1.0.2 (7)** (from `main` at 994b546, uploaded
2026-12-05) is current: UX redesign Phase 2 (Dashboard replaces Home and Log,
week strip and month calendar with per-day rings and animated swipe, copy day,
daily target snapshots, edit / swipe-delete with Undo), Apple Health burn for
any day (new native `getActiveEnergyForDay`), and the Track sheet fade done
with a mask. Needs the API redeployed (daily_targets migration). Confirmed
on device 2026-12-05. 1.0.2 (6) (5ce8ede) added Track-themed Label, AI and
Manual screens and a fade under the Track header. 1.0.2 (5) (00824dd) had
UX redesign Phase 1 (Track button and Track sheet,
quick add, favorites, recent foods), scanner straight to camera with ✕ back
to the Track sheet, 65% sheet height, and the fixed Track header (no rows
showing through on iOS). All confirmed on device. 1.0.2 (4) (39ade24) was
1.0.2 (3) plus the single-column layout change (no visible change on a
phone). 1.0.2 (3) had everything in 1.0.2 (2)
(torch, #418 fix, shortcut fix, log cleanup) plus the native-only launch
splash and the restored safe-area top padding (#67). **Merged into `main` 2026-12-05; the Mac now builds from `main`.**
Deployed to Portainer the same day and confirmed live: no splash on web,
desktop dashboard top gap restored, service worker registered and active.

**Confirmed on device:** native fullscreen scanner (emerald frame, no nav
showing), close-range autofocus via the virtual multi-lens camera (#58),
quick-action sheet opens/closes/navigates with inline-style tile colours
(#59), search keyboard, HealthKit read/write, launch splash, resume recovery.

**Done 2026-12-05, not yet in a TestFlight build (ship as Build 2):**
- Diagnostic `NSLog`s and `console.log`s removed.
- `ITSAppUsesNonExemptEncryption = false` added to the Info.plist additions
  (no more export-compliance question per upload).
- **Torch toggle** in the native scanner (top-right, mirrors ✕, emerald when
  on; hidden if the camera has no torch; switched off on dismiss).
- **React #418 fixed** — `BackgroundDecoration` called
  `Capacitor.isNativePlatform()` during render; the static export prerenders
  the web branch (glow div present in `out/index.html`), native rendered
  `null` → hydration mismatch on every launch. Check now runs in `useEffect`.
  **Rule: never branch render output on `Capacitor.*` directly in a component
  that is in the prerendered HTML** — read it in an effect.
- Home-screen shortcut key verified against `@capacitor/preferences` 8.0.1
  source: `UserDefaults.standard`, key `CapacitorStorage.<key>` (default
  group; nothing in JS sets another). Should now work — test on Build 2.

**Home-screen icon shortcut (#60):** key format verified against the plugin
source, and confirmed on device: the shortcut now opens the app. It landed on
the Search tab because it routed to bare `/scan`; now routes to
`/scan?tab=barcode&go=<ts>`. `/scan` only reads `?tab=` into initial state, so
it's keyed on the query string (`KeyedScanPage`) and callers (shortcut +
quick-action sheet) add a `go=` nonce to force a remount when `/scan` is
already the current page. **Confirmed on device 2026-12-05** — cold launch,
warm resume from another page, already on /scan, and the sheet from /scan
all open the camera.

**Leftovers to clean up:**
- `IOS_MIN = '17.0'` in ios-configure.mjs only existed for MLKit. Kept
  deliberately (it's what shipped; nothing needs older devices).
- Stray untracked files in the repo root: `NUL` (Windows redirect
  artifact, git can't even add it), `PLAN.md` (old tutorial plan),
  `packages/web/next-env.d.ts`. `handoff.md` itself is untracked.

### Web / PWA (`main`)

Deployed and in daily use by the author. The Docker Hub images track `main`
automatically; the Portainer stack is updated by hand with "Pull and
redeploy" (with the re-pull toggle ON).

Desktop now uses the same single-column + bottom-nav layout as the phone
(see Web layout). In iOS Build 4; the web side needs a redeploy in
Portainer to reach users.

Live host: `macros.geehive.com`, API on `macros-api.geehive.com`. Reverse
proxy timeout has been raised to accommodate AI requests.

**Migrations:** all applied, including `20261210_api_tokens` (AI
assistants / MCP, deployed 2026-12-08 with the new `mcp` service and
`MCP_URL` on web). Claude and ChatGPT connectors both confirmed working
against the live server.

**Confirmed working against real data**: the smart quick-add (frequent
foods rotate by meal time), dashboard contextual greeting, math input on
serving sizes, macro pill badges, trends nutrition tab, trends body tab
(weight + measurements with smooth line charts), profile weight
auto-syncing from measurements, admin AI Ingest of the Subway PDF
(created many entries), OFF + USDA merged search including brand hits.

**Built, green in typecheck, but NOT yet seen in the app**:
- Passkey scoping change (`733cf3d`) — user needs to redeploy, delete
  existing passkey, and re-register.

Known outstanding user-facing items:

- **Any passkey registered before commit `733cf3d` is dead** (old
  eTLD+1 rpID) and must be deleted and re-registered.
- **Splash screens will show the old design until the PWA is
  reinstalled** (#28). The server serves the new files; iOS caches the
  old ones against the installed icon.
- **OpenFoodFacts search coverage for restaurant chains is poor** — this
  is a data limitation, not a bug. The AI Ingest feature exists exactly
  for this case: upload the restaurant's PDF once and every user gets
  local search results.
- **Nothing in this codebase has ever been driven in a browser from the
  development machine.** There is no local Postgres or Redis here, so
  every frontend change is verified by `tsc` and `next build` — then by
  the author using the deployed app.

---

## Next steps (not built, roughly by value)

### iOS app

M1. ~~Confirm `dbe3333` on device~~ — done 2026-12-05.
M2. ~~Merge `mobile` into `main`~~ — merged 2026-12-05. Checks: both Docker
    images build as CI builds them (after #63/#64 fixes), the web image
    serves `/`, `/login`, `/scan`, `/sw.js`, `/manifest.json`; `/api/config`
    is gone (404) and nothing referenced it. Web regressions fixed before
    merge: launch splash now native-only (author's call), and dashboard top
    padding became `pt-safe-min` = max(inset, 1.5rem) — which broke iOS
    (#67); replaced by `pt-safe lg:pt-6` in 5469717. `main`'s only extra commit is a
    README edit — merges clean. SW registration could not be tested in the
    in-app browser pane (fails identically on `main`'s image).
M3. ~~Remove the diagnostic logs, add `ITSAppUsesNonExemptEncryption`~~ —
    done 2026-12-05; ship it in Build 2.
M4. ~~React #418~~ — fixed 2026-12-05 (BackgroundDecoration); confirmed
    gone from the Xcode console.
M5. ~~Home-screen shortcut~~ — confirmed on device 2026-12-05.
M6. ~~Torch button~~ — confirmed on device 2026-12-05.
M7. Remaining TestFlight builds: bump the Build number each time. Build 14
    uploaded 2026-12-08 (c11f9b1: dark mode kept after iOS restarts;
    28bc117: Track fields stay visible with the keyboard up, tapping
    outside while typing only closes the keyboard, amount fields select on
    tap; Settings → AI assistants); the next upload is Build 15. Needs the
    API, web and new mcp containers (f7190b4, 3702507, 3848ff1; migration
    `20261210_api_tokens`), deployed 2026-12-08. **On-device check of the
    Track keyboard fix pending.** Build 13 (b2d0f76: the black screen after
    a resume reload is fixed, #73; confirmed on device; no API change).
    Build 12 (762061d, b79756a: goal celebrations, streak recovery
    tokens, dismissible missed-day banner) needed the API redeployed
    (`20261209_streak_recoveries`). Build 11 (5e1ebd9: compact bottom nav
    "option B", scanner close and torch moved to the bottom, scrollbar
    gutter; no API change). Build 10 (second-pass review fixes,
    b52abd3: date-only values, Escape as Back in Track, 7 s pausable Undo
    toast, Edit targets sheet with macro total, close X in every sheet,
    larger rings, recipe search). Build 9 (server picker, Phase 4,
    swipe back, recipes) needed the API redeployed (`20261208_recipes`,
    CORS for `capacitor://localhost`, `/health` `app` field). API
    redeployed for Build 10 (no migration); USDA names and the
    brand-aware duplicate check confirmed 2026-12-05.

### Web / backend

0. **Redeploy and confirm the passkey scoping change** with the author's
   own account. Old passkey deletion + new passkey registration is the
   verification.

1. **A frontend test runner.** Same gap as FitTrackr. `MathInput` eval
   logic, `getSmartGreeting`, the OFF search merge logic, and the
   api-client refresh path are all worth pinning. No test exists today
   in either package.

2. ~~**Make `docker-entrypoint.sh` fail hard**~~ — done 2026-12-05
   (sharp edge #1).

3. **Add an rpID allowlist** (#5) — a comma-separated env var of
   allowed hostnames, refuse anything else. The current design derives
   rpID from client-controlled headers with no bounds.

4. **Re-check admin from the DB in the admin hook** (#6) rather than
   trusting the 15-minute stale token claim.

5. **Bulk food-log endpoint.** Logging a meal with 5 items is 5 POSTs,
   any of which can fail mid-sequence. A `POST /food-log/bulk` would
   make it transactional.

6. **Optimistic updates.** No mutation in the app currently uses
   `onMutate`. Every log/edit/delete round-trips before the UI moves.
   On phone wifi this is the single biggest UX complaint.

7. **Nutritionix or Edamam integration** for better restaurant coverage
   (#15). Both have paid tiers with hundreds of thousands of restaurant
   items. Would slot into the existing `searchExternalFoods` merge
   pattern next to USDA and OFF.

8. **Progress-photo file GC on user deletion** (#10). Currently
   orphans files in `DATA_DIR/progress-photos/<userId>/`.

9. **Weight measurement chart auto-includes goal line** — user's target
   weight from the macro plan, if any. Would help visualize progress
   toward goals.

10. **Meal timing intelligence beyond "current meal type".** The
    quick-add strip could also learn "what day of the week" patterns
    (Sunday brunch, Wednesday post-workout, etc.) if the frequency
    query grew a day-of-week filter.

11. **Redis-backed rate limiting** (#8) — only matters if a second
    replica ever exists.

12. **Notification for daily logging reminder** — the app is a PWA,
    push notifications on iOS 16.4+ are technically supported. Would
    help retention. Requires `Notification.requestPermission()` at the
    right moment, service worker push handler, and a server-side
    scheduler.

13. **A separate `admin` API key concept** for AI Ingest — currently
    ingest uses the admin user's personal AI key. If ingest is a shared
    operation (multiple admins), a dedicated AppConfig-stored key would
    centralize the cost.

14. ~~**Split `profile/page.tsx`.**~~ — done in Phase 4 (2026-12-05):
    Profile, `/profile/settings` and `components/settings/*` sheets.

15. **CSV import for the personal food log** (not just admin ingest) —
    "here is my food log from another app, import it". The AI Ingest
    infrastructure is 90% of what would be needed; the piece missing is
    a `FoodLog` bulk-create with fuzzy food matching.

16. **Retire `USDA_FDC_API_KEY` and `AppConfig` duplication.** The
    admin panel can set the USDA key; the env var is a fallback.
    Consolidate to one source of truth (probably AppConfig, since it is
    changeable without redeploy).

17. **Two-way OFF product submission.** When AI Ingest creates a
    FoodItem, we could offer to contribute it back to OpenFoodFacts.
    Would improve the ecosystem the app depends on.

18. **Cache the barcode → food lookups in Redis** with proper eviction.
    Currently cached but no explicit LRU or size cap.

---

## Testing pattern used throughout

There is **no test framework and no working linter**. No tests exist in
either package.

For anything worth pinning, follow the pattern from the FitTrackr sibling
project: pure-logic modules in files without side-effect imports (so tests
can import them without `logger` → `config/env` → `process.exit(1)` on
missing env), plain node `.mjs` scripts with exit codes.

**Frontend logic is verified with throwaway harnesses** — copy the pure
part of the logic into a scratchpad `.mjs`, model the thing it talks to,
and assert against the reported failure *plus* the cases that must still
work.

**For third-party integrations, hit the endpoint with `curl` before
theorizing.** The OFF saga (session 5 above) burned three commits diagnosing
a fixed problem in the wrong place — the real answer was one 503 response
away and I didn't look for a full round trip of iteration. Do this first
next time.

**For anything DRAWN (icons, splash), rasterize it and look at it.** SVG
path data cannot be reviewed by reading it. The splash font issue was
invisible in the source and obvious in the output PNG.

Practical consequences worth internalizing:

- **The API build is the only real gate.** TS strict mode is the safety
  net; do not `any`-cast past it.
- **Schema changes touch three packages**: `prisma/schema.prisma`
  (+ a migration), `packages/shared/src/types/*` and `validation/*.
  schema.ts`, and then the service's create/update payloads. Missing
  the shared package causes silent runtime shape drift.
- **Test against the real deployment for anything mobile-shaped.** The
  dev server on desktop will not surface iOS splash, PWA install,
  standalone mode, or safe-area problems.
- **The service worker is disabled in development**, so anything
  PWA-shaped can only be tested against a built or deployed instance.
- **When a fix "doesn't work", check what is actually deployed before
  changing more code.** Two long detours this project came from not
  doing that: OFF cache serving stale results (bumping the cache key
  is now standard for any search-behavior change) and iOS splash cache
  serving old files even after redeploy (rename the file with a version
  prefix).
- **`curl` the asset**, compare byte counts to the committed file, and
  check `gh run list -R stevegee006/MacroTrackr` for the build before
  concluding a fix is broken.
