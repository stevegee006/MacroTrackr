import type { FastifyCorsOptions } from '@fastify/cors';
import { env } from './env.js';

// The iOS app's fixed origin (Capacitor's default scheme and hostname). One
// App Store build talks to every self-hosted server, so every server
// accepts it. Auth is bearer tokens, not cookies, so this grants nothing a
// non-browser client couldn't do already.
const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost']);

export const corsOptions: FastifyCorsOptions = {
  origin: (origin, cb) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return cb(null, true);
    // Allow the configured frontend URL and the iOS app
    if (origin === env.FRONTEND_URL || APP_ORIGINS.has(origin)) return cb(null, true);
    // Allow any subdomain of the same base domain
    try {
      const frontendHost = new URL(env.FRONTEND_URL).hostname;
      const requestHost = new URL(origin).hostname;
      // e.g. both end with .example.com
      const baseDomain = frontendHost.split('.').slice(-2).join('.');
      if (requestHost === baseDomain || requestHost.endsWith(`.${baseDomain}`)) return cb(null, true);
    } catch {
      // invalid URL, reject
    }
    cb(new Error('Not allowed by CORS'), false);
  },
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
