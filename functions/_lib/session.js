import { SignJWT, jwtVerify } from 'jose';

const COOKIE = 'session';
export const SESSION_SECONDS = 30 * 24 * 3600;

// The family's sites (bellfamilystuff.ca and its subdomains) share one sign-in: the cookie is set for the whole
// domain, and every site holds the same SESSION_SECRET. Each site still checks the session (and its own allowlist).
const FAMILY_DOMAIN = 'bellfamilystuff.ca';

function key(env) {
  const secret = env.SESSION_SECRET;
  // Refuse weak or missing secrets rather than signing sessions with them
  return secret && secret.length >= 32 ? new TextEncoder().encode(secret) : null;
}

/** '.bellfamilystuff.ca' on the family domain and its subdomains; null elsewhere (a host-only cookie, e.g. on pages.dev). */
export function cookieDomain(host) {
  return host === FAMILY_DOMAIN || host.endsWith('.' + FAMILY_DOMAIN) ? '.' + FAMILY_DOMAIN : null;
}

const attrs = (secure, domain) => `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${domain ? `; Domain=${domain}` : ''}`;

/** Returns a Set-Cookie value for a fresh 30-day session. */
export async function createSessionCookie(env, email, secure, host = '') {
  const k = key(env);
  if (!k) throw new Error('SESSION_SECRET is not configured');
  const jwt = await new SignJWT({ email })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(k);
  return `${COOKIE}=${jwt}; Max-Age=${SESSION_SECONDS}; ${attrs(secure, cookieDomain(host))}`;
}

/** Set-Cookie values that clear the session everywhere it may live: the shared domain, and this host alone (older sign-ins). */
export function clearSessionCookies(secure, host = '') {
  const domain = cookieDomain(host);
  const out = [`${COOKIE}=; Max-Age=0; ${attrs(secure, null)}`];
  if (domain) out.push(`${COOKIE}=; Max-Age=0; ${attrs(secure, domain)}`);
  return out;
}

/**
 * The signed-in email from the session cookie, or null. A browser can hold more than one `session` cookie
 * (an older single-site one next to the shared one), so every copy is tried, not just the first.
 */
export async function readSession(request, env) {
  const k = key(env);
  if (!k) return null;
  const candidates = (request.headers.get('Cookie') ?? '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => c.startsWith(`${COOKIE}=`))
    .map((c) => c.slice(COOKIE.length + 1));

  for (const raw of candidates) {
    try {
      const { payload } = await jwtVerify(raw, k, { algorithms: ['HS256'] });
      if (typeof payload.email === 'string') return payload.email.toLowerCase();
    } catch {
      // try the next copy
    }
  }
  return null;
}
