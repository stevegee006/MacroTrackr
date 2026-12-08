<p align="center">
  <img src="packages/web/public/logo.svg" alt="MacroTrackr Logo" width="100" />
</p>

<h1 align="center">MacroTrackr</h1>

<p align="center">
  <strong>Self-hosted, privacy-first macro nutrition tracker</strong><br>
  Barcode scanning &bull; Recipes &bull; Bring-your-own-key AI &bull; Installable PWA &bull; Native iOS app
</p>

<p align="center">
  <img src="https://img.shields.io/badge/docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/PWA-installable-5A0FC8?style=flat-square&logo=pwa&logoColor=white" alt="PWA" />
  <img src="https://img.shields.io/badge/iOS-Capacitor_8-000000?style=flat-square&logo=apple&logoColor=white" alt="iOS" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js_15-black?style=flat-square&logo=next.js" alt="Next.js" />
  <img src="https://img.shields.io/badge/Fastify_5-202020?style=flat-square&logo=fastify" alt="Fastify" />
  <img src="https://img.shields.io/badge/PostgreSQL_17-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Redis_7-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/Prisma_6-2D3748?style=flat-square&logo=prisma" alt="Prisma" />
</p>

---

## What is MacroTrackr?

A complete nutrition tracker you host yourself. Scan barcodes, search foods, build recipes, log meals, and let AI write your macro and meal plans, while your data stays on your server. Use it in the browser, install it as a PWA, or run the native iOS app against your own server.

It's built for logging a food on a phone, one-handed, at a restaurant table or in the kitchen: the Track button is always one tap away, and a recent food logs at your last serving in one more.

### Highlights

- **Track in a tap:** one Track button for search, barcode, label scan, AI estimate, quick add, favorites and recent foods. Long-press it to go straight to the barcode scanner.
- **Dashboard:** nested macro rings, a week strip and month calendar with a ring for every day, copy a day, and swipe to delete with Undo.
- **Food data:** OpenFoodFacts and USDA FoodData Central, merged and de-duplicated, plus your own foods.
- **Recipes:** build a recipe from ingredients once, then log it by the serving.
- **AI (bring your own key):** macro plans, meal plans, nutrition label scanning and macro estimates from text, with OpenAI, Anthropic or Gemini.
- **Body tracking:** weight, body fat, measurements, encrypted progress photos and trend charts.
- **AI assistants (MCP):** connect Claude, ChatGPT or Claude Code to read your log, get feedback and log by chat, with per-area permissions. See [docs/MCP.md](docs/MCP.md).
- **iOS app:** native barcode scanner with torch, and Apple Health sync. One app connects to any MacroTrackr server.
- **Self-hosted and multi-user:** Docker Compose, an admin panel, Google, OIDC or SAML sign-in, and passkeys on the web.

### Screenshots

<table>
<tr>
<td align="center" width="33%"><img src="docs/screenshots/dashboard.png" alt="Dashboard with macro rings and week strip" width="240" /><br><sub><b>Dashboard</b>: rings, week strip, today's meals</sub></td>
<td align="center" width="33%"><img src="docs/screenshots/track.png" alt="Track sheet with search, scan and recent foods" width="240" /><br><sub><b>Track</b>: search, scan, AI, quick add, recents</sub></td>
<td align="center" width="33%"><img src="docs/screenshots/calendar.png" alt="Month calendar with a ring for every day" width="240" /><br><sub><b>Calendar</b>: a ring for every day</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/trends.png" alt="Nutrition trends with calorie chart and macro grid" width="240" /><br><sub><b>Trends</b>: calories and macros on target</sub></td>
<td align="center"><img src="docs/screenshots/body.png" alt="Body trends with weight and body fat charts" width="240" /><br><sub><b>Body</b>: weight, body fat, measurements</sub></td>
<td align="center"><img src="docs/screenshots/plans.png" alt="Plans with the active macro plan and recipes" width="240" /><br><sub><b>Plans</b>: targets, meal plans, recipes</sub></td>
</tr>
</table>

<sub>Screenshots are from a demo account with sample data.</sub>

---

## Quick Start

### Option A: Docker Compose (recommended)

Pre-built images from Docker Hub, so there's no build step.

**1. Create a project directory**

```bash
mkdir macrotracker && cd macrotracker
```

**2. Create `docker-compose.yml`**

```yaml
services:
  db:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: macrotracker
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-changeme}
      POSTGRES_DB: macrotracker
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U macrotracker"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  api:
    image: geaves006/macrotrackr-api:latest
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    environment: &api-env
      NODE_ENV: production
      DATABASE_URL: postgresql://macrotracker:${POSTGRES_PASSWORD:-changeme}@db:5432/macrotracker
      REDIS_URL: redis://redis:6379
      JWT_SECRET: ${JWT_SECRET}
      JWT_REFRESH_SECRET: ${JWT_REFRESH_SECRET}
      ENCRYPTION_KEY: ${ENCRYPTION_KEY}
      FRONTEND_URL: ${FRONTEND_URL:-http://localhost:3000}
      API_BASE_URL: ${API_BASE_URL:-http://localhost:4000}
      API_PORT: 4000
      DATA_DIR: /app/data
      GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID:-}
      GOOGLE_CLIENT_SECRET: ${GOOGLE_CLIENT_SECRET:-}
      USDA_FDC_API_KEY: ${USDA_FDC_API_KEY:-}
    volumes:
      - api_data:/app/data   # progress photos
    ports:
      - "${API_PORT:-4000}:4000"

  # AI assistants (docs/MCP.md). Leave this service out to turn them off.
  mcp:
    image: geaves006/macrotrackr-mcp:latest
    restart: unless-stopped
    depends_on:
      - api
    environment: *api-env

  web:
    image: geaves006/macrotrackr-web:latest
    restart: unless-stopped
    depends_on:
      - api
    environment:
      NEXT_PUBLIC_API_URL: ${NEXT_PUBLIC_API_URL:-http://localhost:4000/api/v1}
      MCP_URL: http://mcp:3100   # where the web container forwards /mcp
    ports:
      - "${WEB_PORT:-3000}:3000"

volumes:
  pg_data:
  redis_data:
  api_data:
```

> The `api_data` volume holds progress photos. Without it, photos are lost when the API container is recreated.

**3. Create `.env`**

```env
# Required: generate with `openssl rand -hex 32`
JWT_SECRET=<random-string-at-least-32-chars>
JWT_REFRESH_SECRET=<another-random-string-at-least-32-chars>
ENCRYPTION_KEY=<64-hex-char-string-for-aes-256>
POSTGRES_PASSWORD=<strong-db-password>

# URLs: change these for production or a reverse proxy
FRONTEND_URL=http://localhost:3000
API_BASE_URL=http://localhost:4000
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1

# Optional: Google sign-in
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Optional: USDA food database (free key: https://fdc.nal.usda.gov/api-key-signup)
USDA_FDC_API_KEY=
```

> **Tip:** generate all the secrets at once:
> ```bash
> echo "JWT_SECRET=$(openssl rand -hex 32)"
> echo "JWT_REFRESH_SECRET=$(openssl rand -hex 32)"
> echo "ENCRYPTION_KEY=$(openssl rand -hex 32)"
> echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)"
> ```

**4. Start**

```bash
docker compose up -d
```

Open `http://localhost:3000` and create your account. The API applies database migrations on startup; if it won't start, the reason is in its container log.

**Update to the latest version:**

```bash
docker compose pull && docker compose up -d
```

---

### Option B: Portainer stack

1. Go to **Stacks** > **Add stack** and name it `macrotracker`.
2. Paste the `docker-compose.yml` above into the **Web editor**.
3. Under **Environment variables**, add each `.env` value:

   | Name | Value |
   |------|-------|
   | `JWT_SECRET` | *(output of `openssl rand -hex 32`)* |
   | `JWT_REFRESH_SECRET` | *(output of `openssl rand -hex 32`)* |
   | `ENCRYPTION_KEY` | *(output of `openssl rand -hex 32`)* |
   | `POSTGRES_PASSWORD` | *(strong password)* |
   | `FRONTEND_URL` | `https://macros.example.com` |
   | `API_BASE_URL` | `https://macros-api.example.com` |
   | `NEXT_PUBLIC_API_URL` | `https://macros-api.example.com/api/v1` |

4. Click **Deploy the stack**.

> **Updating:** open the stack and click **Pull and redeploy**, with "Re-pull image" turned on.

### Behind a reverse proxy

Serve the web app and the API on their own hostnames (as in the table above) over HTTPS, and set the three URL variables to match. AI requests can take a minute or more, so raise the proxy's read timeout for the API host. AI assistants connect at `https://<web host>/mcp`: the web container forwards `/mcp`, `/oauth/` and `/.well-known/oauth-*` to the `mcp` container, so proxy the whole web host with `Host` and `X-Forwarded-Proto` passed through ([docs/MCP.md](docs/MCP.md)).

---

## The iOS app

The same Next.js app, wrapped in a native shell with [Capacitor](https://capacitorjs.com/). It adds:

- A native camera barcode scanner, with torch, close-range focus, and buttons at the bottom for one-handed use
- Apple Health: active energy burned on the dashboard, body measurements, and nutrition written back to Health
- A home-screen quick action that opens the scanner

**One app for every server.** Nothing about your server is built into the app. On first launch you enter your server's address, and you can change it later in Settings. Passkeys are web-only, because they're tied to a domain.

The app is in TestFlight testing and isn't in the App Store yet. To build it yourself you need a Mac with Xcode and an Apple developer account:

```bash
git clone https://github.com/stevegee006/MacroTrackr.git
cd MacroTrackr && pnpm install
cd packages/web && pnpm cap:sync    # static export, native config, cap sync ios
pnpm exec cap open ios              # then set your signing team in Xcode and Run
```

Run `pnpm install && pnpm cap:sync` again after every pull. `scripts/ios-configure.mjs` writes every native file the project changes, so edit that script rather than files under `ios/`.

---

## Features

<table>
<tr>
<td width="50%">

### Tracking
- Track sheet: search, barcode, label scan, AI estimate, manual entry
- Quick add, favorites and recent foods
- Long-press Track to open the barcode scanner
- Serving sizes accept math (`2*85`, `340/4`)
- Meals: breakfast, lunch, dinner, snack
- Edit entries, swipe to delete with Undo
- Copy a whole day
- Food log export (CSV)

</td>
<td width="50%">

### Food data and recipes
- OpenFoodFacts and USDA FoodData Central search
- Duplicate results merged by name and brand
- Your own custom foods
- Recipes built from ingredients, logged by the serving
- Recipe search for long lists
- Import recipes from [Mealie](https://mealie.io/) into meal plans

</td>
</tr>
<tr>
<td>

### AI (bring your own key)
- Personalized macro plans
- Meal plans (1, 3 or 7 days)
- Nutrition label photo scanning
- Macro estimates from a description
- OpenAI, Anthropic or Gemini
- Keys encrypted at rest (AES-256-GCM)
- MCP server for Claude, ChatGPT and Claude Code: feedback on your log, logging by chat ([docs/MCP.md](docs/MCP.md))

</td>
<td>

### Dashboard and trends
- Nested macro rings, tap for a breakdown
- Week strip and month calendar with a ring per day
- Targets saved per day, so past days keep their own targets
- Calorie and macro adherence charts
- Weight and measurement trends
- Streaks and a contextual greeting

</td>
</tr>
<tr>
<td>

### Body and progress
- Weight, with your profile kept in sync
- Body fat % and lean mass
- 12 body measurements
- Progress photos (encrypted storage)
- Apple Health sync on iOS

</td>
<td>

### Accounts and admin
- Multi-user, with an admin panel
- Email and password, Google, OIDC and SAML sign-in
- Passkeys (web)
- Admin AI ingest: add a restaurant's menu from a PDF, images or CSV
- Dark mode, imperial or metric units, guided tutorial

</td>
</tr>
</table>

---

## Tech Stack

| Layer | Technology |
|:------|:-----------|
| **Frontend** | Next.js 15 (App Router), React 19, Tailwind CSS 4, TanStack Query 5 |
| **iOS** | Capacitor 8 around a static export of the frontend, plus a local HealthKit plugin and native scanner |
| **Backend** | Fastify 5, Prisma 6, PostgreSQL 17, Redis 7 |
| **AI** | OpenAI, Anthropic, Google Gemini (user-provided keys) |
| **Food data** | OpenFoodFacts, USDA FoodData Central |
| **Auth** | JWT (access and refresh), Google OAuth, OIDC, SAML, passkeys (WebAuthn) |
| **PWA** | Serwist service worker |
| **Tests** | Vitest |
| **Monorepo** | pnpm 10 workspaces, Turborepo |
| **Deploy** | Docker Compose, GitHub Actions to Docker Hub |

---

## Architecture

```
        ┌──────────────┐          ┌──────────────┐
        │   Browser    │          │   iOS app    │
        │  (web / PWA) │          │ (Capacitor)  │
        └──────┬───────┘          └──────┬───────┘
               │                         │
        ┌──────▼──────┐                  │
        │  Next.js 15 │                  │
        │    :3000    │                  │
        └──────┬──────┘                  │
               │                         │
               └───────────┐  ┌──────────┘
                         ┌─▼──▼────────┐
                         │  Fastify 5  │
                         │    :4000    │
                         └──────┬──────┘
               ┌────────────────┼─────────────────┐
        ┌──────▼─────┐   ┌──────▼─────┐   ┌───────▼────────┐
        │  Postgres  │   │   Redis    │   │ External APIs  │
        │   (data)   │   │  (tokens,  │   │ AI providers,  │
        │            │   │   cache)   │   │ OFF, USDA      │
        └────────────┘   └────────────┘   └────────────────┘
```

The iOS app bundles the frontend itself and talks straight to the API at the server address you enter.

---

## Project Structure

```
MacroTrackr/
├── packages/
│   ├── shared/            # Types, Zod schemas, constants (shared by api and web)
│   ├── api/               # Fastify backend
│   │   ├── prisma/        #   Schema and migrations
│   │   └── src/
│   │       ├── plugins/   #   Auth, Prisma, Redis
│   │       ├── routes/    #   API route handlers
│   │       ├── services/  #   Business logic
│   │       └── utils/     #   Encryption, errors, helpers
│   ├── web/               # Next.js frontend and iOS app
│   │   ├── src/
│   │   │   ├── app/        #   Route groups: (auth), (dashboard)
│   │   │   ├── components/ #   UI, Track sheet, scanner, charts, plans
│   │   │   ├── providers/  #   Auth, Query, Theme, Toast
│   │   │   └── lib/        #   API client, dates, plans, utilities
│   │   └── scripts/       #   iOS configure and brand assets
│   └── healthkit/         # Local Capacitor plugin for Apple Health
├── docker-compose.yml
├── docker-compose.dev.yml
└── turbo.json
```

---

## Development Setup

### Prerequisites

- [Node.js 22+](https://nodejs.org/)
- [pnpm 10+](https://pnpm.io/)
- [Docker and Docker Compose](https://docs.docker.com/get-docker/)

### Getting started

```bash
git clone https://github.com/stevegee006/MacroTrackr.git
cd MacroTrackr
pnpm install
cp .env.example .env   # then fill in your secrets
```

### Run with Docker (build from source)

```bash
docker compose up --build
```

### Run with hot reload

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

### Run without Docker

Start PostgreSQL and Redis yourself, then:

```bash
pnpm db:migrate    # Apply Prisma migrations
pnpm db:seed       # Seed sample foods (optional)
pnpm dev           # Start everything via Turborepo
```

### Commands

| Command | Description |
|:--------|:------------|
| `pnpm dev` | Start all packages in dev mode |
| `pnpm build` | Build all packages |
| `pnpm db:migrate` | Create and apply Prisma migrations |
| `pnpm db:push` | Push the schema to the database (dev only) |
| `pnpm db:seed` | Seed sample food items |
| `pnpm db:studio` | Open Prisma Studio |
| `pnpm --filter @macrotracker/shared test` | Shared package tests |
| `pnpm --filter @macrotracker/web test` | Web tests |
| `pnpm --filter @macrotracker/web cap:sync` | Build the iOS app's web bundle and sync it (Mac) |

---

## Database Models

| Model | Description |
|:------|:------------|
| **User** | Credentials, display name, admin flag, sign-in providers |
| **UserProfile** | Height, weight, age, sex, activity level, goal, macro targets |
| **UserSettings** | Encrypted AI keys, AI provider, units, dark mode, timezone, Mealie connection |
| **Passkey** | WebAuthn credentials |
| **SsoProvider** | OIDC and SAML sign-in providers |
| **AppConfig** | Server-wide settings set by an admin |
| **FoodItem** | Nutrition per 100 g, barcode, brand, source |
| **FavoriteFood** | A user's favorite foods |
| **Recipe** / **RecipeIngredient** | Recipes and their ingredients, logged through a linked food item |
| **FoodLog** | Daily entries with totals computed when saved, grouped by meal |
| **DailyTarget** | The targets in effect on each day |
| **BodyMeasurement** | Weight, body fat %, lean mass, 12 measurements |
| **ProgressPhoto** | Encrypted photo files, date, notes |
| **MacroPlan** | AI or manual calorie and macro targets |
| **MealPlan** | Daily meals, recipes and macros as structured JSON |
| **StreakRecovery** | Missed days covered by a streak recovery token |
| **ApiToken** | AI assistant tokens and connector connections (hashed, scoped) |

---

## CI/CD

GitHub Actions builds and pushes both Docker images on every push to `main` and on `v*` tags:

| Image | Description |
|:------|:------------|
| `geaves006/macrotrackr-api` | Fastify API (applies migrations on startup) |
| `geaves006/macrotrackr-web` | Next.js standalone build |

`main` is published as `latest`, every build is also tagged with its commit SHA, and `v*` tags get version tags.

---

## License

[MIT](LICENSE)
