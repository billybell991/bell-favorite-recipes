/** A post-login destination, only if it is a plain path on this site (no scheme, no //host, not the API or login). */
export function safeNext(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  if (/[\u0000-\u001f]/.test(value)) return '/';
  if (value.startsWith('/api/') || value === '/login' || value.startsWith('/login/') || value.startsWith('/login.html')) return '/';
  return value;
}

const NEXT_COOKIE = 'login_next';

/** Cookie that remembers where to send the person after Google brings them back (SameSite=None: Google's callback is a cross-site POST). */
export const readNext = (request) =>
  safeNext(
    decodeURIComponent(
      (request.headers.get('Cookie') ?? '')
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${NEXT_COOKIE}=`))
        ?.slice(NEXT_COOKIE.length + 1) ?? ''
    )
  );

export const clearNextCookie = () => `${NEXT_COOKIE}=; Max-Age=0; Path=/; Secure; SameSite=None`;
