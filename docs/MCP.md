# AI assistants (MCP)

MacroTrackr serves a [Model Context Protocol](https://modelcontextprotocol.io) server at `https://<your web host>/mcp`. With it, Claude, ChatGPT, Claude Code and other MCP clients can:

- read your food log;
- give you feedback on what you ate;
- log food, weigh-ins and measurements for you;
- create foods and recipes;
- change your targets.

Each assistant gets only what you allow it, and you can disconnect it at any time.

It runs in its own **`mcp` container**, like openGym's:
- The image `geaves006/macrotrackr-mcp` is the API's code with a different entry point.
- It uses the same database and Redis, and takes the same environment as the api container.
- The **web container forwards** `/mcp`, `/oauth/` and `/.well-known/oauth-*` to it (`MCP_URL`, default `http://mcp:3100`), so the address is on your web domain and your reverse proxy needs no new route.
- To turn AI assistants off, leave the `mcp` service out of your stack.

The design follows [openGym's](https://github.com/DuarteSantos8/openGym/blob/main/docs/MCP_REMOTE.md):
- scoped tokens;
- a tool list filtered by what the token may do;
- stateless Streamable HTTP;
- an OAuth 2.1 sign-in so hosted assistants can add it as a custom connector.

## Connect an assistant

Everything starts in **Settings → AI assistants**, where you'll find the address, the steps and the list of what's connected.

### Claude and ChatGPT (sign in with MacroTrackr)

| App | Where |
|---|---|
| **Claude** (web, Desktop, mobile once added) | [Customize → Connectors](https://claude.ai/customize/connectors) → Add custom connector. Name it MacroTrackr, paste the address, leave the OAuth fields empty, then Connect. |
| **ChatGPT** | Settings → Apps & Connectors → Create (developer mode). Paste the address and pick OAuth. |

The assistant then sends you to MacroTrackr:
1. Sign in.
2. Choose what it may **see** or **change** in each area, and how long it stays connected.
3. Allow.

It shows up in Settings → AI assistants as a connector.

The assistant's servers call yours, so the web host must be **reachable from the internet over https** (a reverse proxy or a Cloudflare tunnel). A LAN-only server works with a token from a local client such as Claude Code, but not as a connector.

### Claude Code and other clients that take a header

1. In Settings → AI assistants, choose **New API token**. Pick the areas and an expiry.
2. Copy the token. It is shown once.
3. Settings also shows a ready command:

   ```bash
   claude mcp add --transport http macrotrackr https://macros.example.com/mcp --header "Authorization: Bearer mtk_…"
   ```

   For any other client, configure the address with the header `Authorization: Bearer mtk_…`.

Claude Code can also use the sign-in instead of a token. Add the server without `--header` and it opens the browser.

## What it can do

Areas and levels:

| Area | Covers |
|---|---|
| **Food** | Food log, foods, recipes, streak |
| **Body** | Weight, measurements |
| **Plans** | Daily targets, macro plan, meal plans |

**See** lists the read tools, and **Change** adds the write tools. A tool the token can't use isn't listed at all.

### Food

| Tool | Level | What it does |
|---|---|---|
| `get_day` | See | Everything on one day, by meal (each item with its amount and macros), the totals, the targets and what's left. |
| `review_period` | See | Up to 92 days. Each day against its targets, averages, days on target, the foods behind the calories, protein and sugar, and calories by meal. `include_entries` lists every item (14 days at most). |
| `list_recent_foods` | See | Recent and most frequent foods, with the usual serving. |
| `search_foods` | See | The user's foods and the library, then OpenFoodFacts and USDA. External results (`off:…`, `usda:…`) are imported when first logged. |
| `get_food` | See | One food. |
| `list_recipes` | See | Recipes with nutrition per serving. |
| `get_recipe` | See | One recipe with its ingredients and nutrition per serving. |
| `get_streak` | See | The logging streak, recovery tokens, and a missed day a token could cover. |
| `log_food` | Change | Log a food by grams or servings to a meal (`dry_run` previews). |
| `quick_add` | Change | Calories and macros with a name, without a saved food. |
| `update_log_entry` | Change | Move, resize or edit an entry. |
| `delete_log_entry` | Change | Delete an entry. Needs `confirm: true`. |
| `create_food` | Change | A food from label numbers, per 100 g or per serving. |
| `create_recipe` | Change | A recipe from foods in grams. |

### Body

| Tool | Level | What it does |
|---|---|---|
| `get_weight` | See | Weigh-ins, latest, change over the period and per week (kg, plus lb for imperial users). |
| `get_measurements` | See | Body measurements. |
| `log_weight` | Change | Record a day's weight. |
| `log_measurement` | Change | Record measurements. |

### Plans

| Tool | Level | What it does |
|---|---|---|
| `get_targets` | See | Current targets, goal, active macro plan, meal plans. |
| `set_targets` | Change | Change calorie and macro targets (`dry_run` shows the macro-calorie check). |

The server's `instructions` tell the assistant to:
- read before advising;
- find foods with `search_foods` and log by id;
- preview with `dry_run` when it had to guess;
- ask before deleting.

Writes go through the same code as the app, so they show up on every device at once.

## Security

**Tokens**
- Tokens look like `mtk_` plus 43 characters. Only their SHA-256 hash is stored.
- A token is checked on every request, so revoking it in Settings stops it at once.
- Each user can have at most 10 tokens. At the limit, the connector used longest ago makes room; hand-made tokens are never dropped.

**The sign-in** (`routes/oauth-server`)
- Discovery:
  - a 401 from `/mcp` carries `WWW-Authenticate: Bearer resource_metadata=…`;
  - `/.well-known/oauth-protected-resource/mcp`;
  - `/.well-known/oauth-authorization-server` (also as `openid-configuration`).
- Who the assistant is:
  - **Client ID Metadata Documents.** Claude and ChatGPT identify themselves with an https `client_id`. It is fetched from the public internet only (private, loopback and link-local addresses are refused), at most 5 KB, with a 5 s timeout, and cached for an hour.
  - **Dynamic Client Registration** (RFC 7591), for clients that use it.
  - Public clients only (no client secret; PKCE instead). ChatGPT's document prefers `private_key_jwt` but also lists `none`, which it uses with this server.
- The sign-in itself:
  - PKCE with S256 only;
  - the redirect must match exactly; a loopback redirect may use any port, for Claude Code;
  - `resource` (RFC 8707) must be this server's `/mcp`;
  - `iss` is on every answer (RFC 9207);
  - a consent screen in the web app, which warns when the redirect is a program on this computer.
- Tokens from the sign-in:
  - The access token lasts a day.
  - With `offline_access`, a refresh token rotates on every use. An old refresh token used within a minute (a race) is refused but harmless. Used after that, it ends the connection.
  - The connection lasts 30 days, 90 days or until revoked, as chosen on the consent screen.
  - Revocation is at `/oauth/revoke` (RFC 7009).

**Limits**
- `/mcp` takes 120 requests a minute per token, keyed by token rather than address, because Anthropic's and OpenAI's servers share addresses.
- 30 refused requests a minute per address, then 429.
- Registration and starting a sign-in are limited to 30 a minute per address.

**Origins and addresses**
- A browser page from another site is turned away: `Origin` must be absent, the web app, or the API itself.
- Addresses come from the request (`trustProxy`), so the issuer and resource are whatever host you pasted. Your reverse proxy must pass `Host` and `X-Forwarded-Proto` to the web container, which passes them on unchanged. Proxying the whole web host, as in the README, already does.

## Settings

| Variable | Default | |
|---|---|---|
| `MCP_URL` (web) | `http://mcp:3100` | Where the web container forwards the AI assistant paths. Empty turns the forwarding off. |
| `MCP_PORT` (mcp) | `3100` | The mcp container's port. |
| `FRONTEND_URL` (api, mcp) | | The consent screen is `FRONTEND_URL/authorize`, and Settings shows `FRONTEND_URL/mcp` as the address. |

For development, run `pnpm --filter @macrotracker/api dev:mcp` next to `pnpm dev`. `next dev` forwards the same paths to `localhost:3100`.

## Not yet

- A local stdio server (openGym also ships one). Every client that matters takes HTTP: Claude Code directly, and Claude Desktop through a connector.
- Photo logging through the assistant.
