import { approvalEnabled, statusOf } from './approval.js';
import { readSession } from './session.js';

export const parseEmails = (s) =>
  (s ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

const isLocalhost = (request) => ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname);

/**
 * The signed-in email, or null. Locally DEV_USER_EMAIL (from .dev.vars) stands in for a login,
 * but only on localhost. ALLOWED_EMAILS, when set, narrows access to just those addresses.
 */
export async function authenticate(request, env) {
  if (env.DEV_USER_EMAIL && isLocalhost(request)) return env.DEV_USER_EMAIL.toLowerCase();

  const email = await readSession(request, env);
  if (!email) return null;

  const allowed = parseEmails(env.ALLOWED_EMAILS);
  if (allowed.length && !allowed.includes(email)) return null;
  // Checked on every request so removing someone takes effect at once, not when their cookie expires
  if (approvalEnabled(env) && (await statusOf(env, email)) !== 'approved') return null;
  return email;
}

/** Blocks cross-site writes: browsers send Origin on POST/PUT/DELETE. */
export function sameOrigin(request) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}

/** Constant-time check of an `Authorization: Bearer <token>` header against a secret. */
export function bearerMatches(request, secret) {
  if (!secret) return false;
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(secret);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
