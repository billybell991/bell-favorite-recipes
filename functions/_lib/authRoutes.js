import { createRemoteJWKSet, jwtVerify } from 'jose';
import { approvalEnabled, notifyHub, requestAccess, statusOf } from './approval.js';
import { parseEmails, sameOrigin } from './auth.js';
import { json } from './http.js';
import { clearNextCookie, readNext } from './next.js';
import { clearSessionCookies, createSessionCookie } from './session.js';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

const FORM_TYPE = 'application/x-www-form-urlencoded';

/** Checks the Google ID token (signature, audience, issuer, expiry) and the allowlist, then mints our session cookie. */
async function startSession(credential, request, env) {
  if (typeof credential !== 'string' || !credential || credential.length > 4096) {
    return { code: 'invalid', message: 'Missing credential', status: 400 };
  }

  let email;
  try {
    const { payload } = await jwtVerify(credential, googleKeys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: env.GOOGLE_CLIENT_ID,
    });
    if (payload.email_verified !== true || typeof payload.email !== 'string') {
      return { code: 'unverified', message: 'Your Google email address is not verified', status: 401 };
    }
    email = payload.email.toLowerCase();
  } catch {
    return { code: 'invalid', message: 'Google sign-in could not be verified', status: 401 };
  }

  // Empty ALLOWED_EMAILS means any Google account may sign in, same as Billy's Book Library
  const allowed = parseEmails(env.ALLOWED_EMAILS);
  if (allowed.length && !allowed.includes(email)) {
    return { code: 'denied', message: 'This account does not have access to the recipes', status: 403 };
  }

  if (approvalEnabled(env)) {
    const status = await statusOf(env, email);
    if (status === 'denied') return { code: 'denied', message: 'This account does not have access here', status: 403 };
    if (status !== 'approved') {
      await requestAccess(env, email);
      await notifyHub(env, email, 'Bell Favorite Recipes');
      return { code: 'pending', message: 'Your request was sent. You will have access once it is approved', status: 403 };
    }
  }

  try {
    const { protocol, hostname } = new URL(request.url);
    return { email, cookie: await createSessionCookie(env, email, protocol === 'https:', hostname) };
  } catch (err) {
    console.error(err);
    return { code: 'config', message: 'Sign-in is not configured', status: 503 };
  }
}

const redirect = (location, cookies = []) => {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
};

/**
 * Exchanges a Google ID token for our own session cookie. Google's redirect flow posts a form
 * (credential + g_csrf_token) from accounts.google.com and expects a redirect back; a same-origin
 * JSON post ({ credential }) also works.
 */
async function google(request, env) {
  const isForm = (request.headers.get('Content-Type') ?? '').startsWith(FORM_TYPE);

  if (isForm) {
    if (!env.GOOGLE_CLIENT_ID) return redirect('/login?error=config');
    // Google's double-submit CSRF check: the g_csrf_token cookie must match the form field
    const form = await request.formData().catch(() => null);
    const cookieToken = (request.headers.get('Cookie') ?? '')
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('g_csrf_token='))
      ?.slice('g_csrf_token='.length);
    const bodyToken = form?.get('g_csrf_token');
    if (!form || !cookieToken || typeof bodyToken !== 'string' || bodyToken !== cookieToken) {
      return redirect('/login?error=invalid');
    }

    const result = await startSession(form.get('credential'), request, env);
    if (!('cookie' in result)) return redirect(`/login?error=${result.code}`);
    // Back to the page they were trying to open (for example a recipe link someone shared)
    return redirect(readNext(request), [result.cookie, clearNextCookie()]);
  }

  if (!sameOrigin(request)) return json({ error: 'Cross-site request blocked' }, 403);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: 'Sign-in is not configured' }, 503);

  let credential;
  try {
    ({ credential } = await request.json());
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const result = await startSession(credential, request, env);
  if ('cookie' in result) return json({ email: result.email }, 200, { 'Set-Cookie': result.cookie });
  return json({ error: result.message }, result.status);
}

/** Everything under /api/auth/: reachable without a session. */
export async function handleAuth(request, env, pathname) {
  if (pathname === '/api/auth/config' && request.method === 'GET') {
    // The Google client ID is not a secret
    return json({ clientId: env.GOOGLE_CLIENT_ID ?? null });
  }
  if (pathname === '/api/auth/google' && request.method === 'POST') return google(request, env);
  if (pathname === '/api/auth/logout' && request.method === 'POST') {
    if (!sameOrigin(request)) return json({ error: 'Cross-site request blocked' }, 403);
    const { protocol, hostname } = new URL(request.url);
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    for (const cookie of clearSessionCookies(protocol === 'https:', hostname)) headers.append('Set-Cookie', cookie);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }
  return json({ error: 'Not found' }, 404);
}
