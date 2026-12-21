import { authenticate, sameOrigin } from './auth.js';
import { handleAuth } from './authRoutes.js';
import { geminiProxy } from './gemini.js';
import { json } from './http.js';

/** The only things reachable without a session: the sign-in page and the sign-in API. */
export const isPublicPath = (pathname) =>
  pathname === '/login' || pathname === '/login/' || pathname === '/login.html' || pathname.startsWith('/api/auth/');

const wantsPage = (request) =>
  (request.method === 'GET' || request.method === 'HEAD') && (request.headers.get('Accept') ?? '').includes('text/html');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname.startsWith('/api/auth/')) return handleAuth(request, env, pathname);
    if (isPublicPath(pathname)) return env.ASSETS.fetch(request);
    if (pathname === '/api/health') return json({ status: 'ok' });

    const email = await authenticate(request, env);
    if (!email) {
      if (wantsPage(request)) {
        const next = encodeURIComponent(pathname + url.search);
        return new Response(null, { status: 302, headers: { Location: `/login?next=${next}`, 'Cache-Control': 'no-store' } });
      }
      return json({ error: 'Unauthorized' }, 401);
    }
    if (!sameOrigin(request)) return json({ error: 'Cross-site request blocked' }, 403);

    if (pathname === '/api/me') return json({ email });
    if (pathname === '/api/gemini') return geminiProxy(request, env);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);

    // The recipes themselves: served only to signed-in people, so keep shared caches out of it
    const asset = await env.ASSETS.fetch(request);
    const out = new Response(asset.body, asset);
    out.headers.set('Cache-Control', 'private, no-cache');
    return out;
  },
};
