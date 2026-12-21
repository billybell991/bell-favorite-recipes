import { authenticate, sameOrigin } from './_lib/auth.js';
import { isPublicPath, wantsPage } from './_lib/gate.js';
import { json } from './_lib/http.js';

// Runs in front of everything, static pages and images included, so the whole site is private.
export const onRequest = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);

  if (isPublicPath(url.pathname)) return context.next();

  const email = await authenticate(request, env);
  if (!email) {
    // Someone opening a page goes to sign-in and comes back to it afterwards (e.g. a shared recipe link)
    if (wantsPage(request)) {
      const next = encodeURIComponent(url.pathname + url.search);
      return new Response(null, { status: 302, headers: { Location: `/login?next=${next}`, 'Cache-Control': 'no-store' } });
    }
    return json({ error: 'Unauthorized' }, 401);
  }
  if (!sameOrigin(request)) return json({ error: 'Cross-site request blocked' }, 403);
  context.data.email = email;

  const resp = await context.next();
  const out = new Response(resp.body, resp);
  // Signed-in content: keep shared caches out of it (API answers already say no-store)
  if (!(out.headers.get('Cache-Control') ?? '').includes('no-store')) out.headers.set('Cache-Control', 'private, no-cache');
  return out;
};
