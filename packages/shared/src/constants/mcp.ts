/**
 * What an AI assistant's token may do at /mcp: three areas, each off, view
 * or change. Used by the API (which tools a token is offered, and every
 * check) and by Settings and the connector consent screen.
 */
export const TOKEN_AREAS = ['food', 'body', 'plans'] as const;
export type TokenArea = (typeof TOKEN_AREAS)[number];
export type TokenLevel = 'off' | 'view' | 'change';
export type TokenScopes = Record<TokenArea, TokenLevel>;

export const TOKEN_AREA_INFO: Record<TokenArea, { label: string; covers: string }> = {
  food: { label: 'Food', covers: 'Food log, foods, recipes and streak' },
  body: { label: 'Body', covers: 'Weight and measurements' },
  plans: { label: 'Plans', covers: 'Daily targets, macro plan and meal plans' },
};

/** Raw token prefix, so a token is recognisable in a config file or a leak scan. */
export const API_TOKEN_PREFIX = 'mtk_';
export const API_TOKEN_RE = /^mtk_[A-Za-z0-9_-]{43}$/;
/** Tokens per user; at the limit the oldest-used connector makes room. */
export const MAX_API_TOKENS = 10;

const RANK: Record<TokenLevel, number> = { off: 0, view: 1, change: 2 };

export const NO_SCOPES: TokenScopes = { food: 'off', body: 'off', plans: 'off' };

/** Whether `scopes` reach `level` in `area`. */
export function scopeAllows(scopes: TokenScopes, area: TokenArea, level: Exclude<TokenLevel, 'off'>): boolean {
  return RANK[scopes[area] ?? 'off'] >= RANK[level];
}

/** Coerces stored or posted JSON into scopes; anything unknown is off. */
export function normalizeScopes(raw: unknown): TokenScopes {
  const out: TokenScopes = { ...NO_SCOPES };
  if (raw && typeof raw === 'object') {
    for (const area of TOKEN_AREAS) {
      const v = (raw as Record<string, unknown>)[area];
      if (v === 'view' || v === 'change') out[area] = v;
    }
  }
  return out;
}

/** True when nothing is granted. */
export function scopesEmpty(scopes: TokenScopes): boolean {
  return TOKEN_AREAS.every((a) => scopes[a] === 'off');
}

/** OAuth scope string: "food:view body:change". Areas that are off are left out. */
export function scopeString(scopes: TokenScopes): string {
  return TOKEN_AREAS.filter((a) => scopes[a] !== 'off')
    .map((a) => `${a}:${scopes[a]}`)
    .join(' ');
}

/**
 * Parses an OAuth scope string. "food:change" implies view; unknown words
 * (offline_access, openid…) are ignored here and read by the caller.
 */
export function parseScope(scope: string | null | undefined): TokenScopes {
  const out: TokenScopes = { ...NO_SCOPES };
  for (const word of (scope ?? '').split(/\s+/)) {
    const [area, level] = word.split(':');
    if (!(TOKEN_AREAS as readonly string[]).includes(area)) continue;
    if (level !== 'view' && level !== 'change') continue;
    const a = area as TokenArea;
    if (RANK[level] > RANK[out[a]]) out[a] = level;
  }
  return out;
}

/** Every scope word a client may ask for, for the OAuth metadata. */
export const SCOPES_SUPPORTED = TOKEN_AREAS.flatMap((a) => [`${a}:view`, `${a}:change`]);

/** What a connector gets when it asks for nothing in particular: see everything, log food. */
export const DEFAULT_CONNECTOR_SCOPES: TokenScopes = { food: 'change', body: 'view', plans: 'view' };
