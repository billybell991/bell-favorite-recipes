import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearNextCookie, readNext, safeNext } from '../functions/_lib/next.js';
import { createSessionCookie } from '../functions/_lib/session.js';
import { isPublicPath } from '../functions/_lib/gate.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as authRoute } from '../functions/api/auth/[[path]].js';
import { onRequest as geminiRoute } from '../functions/api/gemini.js';
import { onRequestGet as healthRoute } from '../functions/api/health.js';
import { onRequestGet as meRoute } from '../functions/api/me.js';

// Dispatch the way Cloudflare Pages does: the middleware first, then the matching function or the static file.
const worker = {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const context = { request, env, data: {} };
    context.next = async () => {
      if (pathname.startsWith('/api/auth/')) return authRoute(context);
      if (pathname === '/api/gemini') return geminiRoute(context);
      if (pathname === '/api/me') return meRoute(context);
      if (pathname === '/api/health') return healthRoute(context);
      return env.ASSETS.fetch(request);
    };
    return middleware(context);
  },
};

describe('safeNext()', () => {
  it('keeps plain site paths, including query strings', () => {
    expect(safeNext('/recipes/chicken-parmesan/')).toBe('/recipes/chicken-parmesan/');
    expect(safeNext('/categories/?x=1')).toBe('/categories/?x=1');
  });

  it.each([
    ['https://evil.example/'],
    ['//evil.example/'],
    ['/\\evil.example'],
    ['javascript:alert(1)'],
    ['recipes/no-leading-slash'],
    ['/api/gemini'],
    ['/login'],
    ['/login.html?error=denied'],
    ['/path\nwith-newline'],
    [''],
    [undefined],
    ['/' + 'a'.repeat(600)],
  ])('falls back to the home page for %j', (value) => {
    expect(safeNext(value)).toBe('/');
  });
});

describe('login_next cookie', () => {
  const req = (cookie) => new Request('https://x.test/api/auth/google', { headers: cookie ? { Cookie: cookie } : {} });

  it('reads and decodes the saved destination, ignoring unsafe ones', () => {
    expect(readNext(req('a=1; login_next=%2Frecipes%2Fsoup%2F; b=2'))).toBe('/recipes/soup/');
    expect(readNext(req('login_next=https%3A%2F%2Fevil.example'))).toBe('/');
    expect(readNext(req(''))).toBe('/');
  });

  it('can be cleared with the attributes it was set with', () => {
    expect(clearNextCookie()).toMatch(/Max-Age=0.*Secure.*SameSite=None/);
  });
});

describe('access gate', () => {
  const ASSET = new Response('<html>page</html>', { headers: { 'Content-Type': 'text/html' } });
  const env = {
    ASSETS: { fetch: async () => ASSET.clone() },
    SESSION_SECRET: 'x'.repeat(40),
    GOOGLE_CLIENT_ID: 'client-id',
  };
  const get = (path, headers = {}) => worker.fetch(new Request(`https://recipes.test${path}`, { headers }), env);

  it('only the sign-in page and sign-in API are public', () => {
    expect(isPublicPath('/login')).toBe(true);
    expect(isPublicPath('/api/auth/google')).toBe(true);
    expect(isPublicPath('/')).toBe(false);
    expect(isPublicPath('/recipes/soup/')).toBe(false);
    expect(isPublicPath('/images/recipes/soup.png')).toBe(false);
    expect(isPublicPath('/api/gemini')).toBe(false);
  });

  it('sends a signed-out visitor opening a page to sign-in, remembering where they were going', async () => {
    const resp = await get('/recipes/soup/', { Accept: 'text/html' });
    expect(resp.status).toBe(302);
    expect(resp.headers.get('Location')).toBe('/login?next=%2Frecipes%2Fsoup%2F');
  });

  it('refuses everything else without a session, and never reaches the Gemini key or the assets', async () => {
    expect((await get('/api/gemini')).status).toBe(401);
    expect((await get('/api/me')).status).toBe(401);
    expect((await get('/images/recipes/soup.png', { Accept: 'image/*' })).status).toBe(401);
  });

  it('serves the sign-in page and health check without a session', async () => {
    expect((await get('/login')).status).toBe(200);
    expect((await get('/api/health')).status).toBe(200);
    expect((await get('/api/auth/config')).status).toBe(200);
  });
});

describe('signed-in visitor', () => {
  const env = {
    ASSETS: { fetch: async () => new Response('<html>recipe</html>', { headers: { 'Cache-Control': 'public, max-age=0' } }) },
    SESSION_SECRET: 'x'.repeat(40),
    GEMINI_API_KEY: 'server-side-key',
  };

  afterEach(() => vi.unstubAllGlobals());

  async function cookie() {
    return (await createSessionCookie(env, 'someone@example.com', true)).split(';')[0];
  }

  it('gets the page, marked private so shared caches never hold it', async () => {
    const resp = await worker.fetch(new Request('https://recipes.test/recipes/soup/', { headers: { Cookie: await cookie() } }), env);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('Cache-Control')).toBe('private, no-cache');
  });

  it('proxies Gemini with the server-side key and a sanitised model name', async () => {
    const upstream = vi.fn(async () => Response.json({ candidates: [] }));
    vi.stubGlobal('fetch', upstream);

    const resp = await worker.fetch(
      new Request('https://recipes.test/api/gemini?model=gemini-2.5-flash/../evil', {
        method: 'POST',
        headers: { Cookie: await cookie(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [] }),
      }),
      env
    );

    expect(resp.status).toBe(200);
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash..evil:generateContent');
    expect(init.headers['x-goog-api-key']).toBe('server-side-key');
    expect(url).not.toContain('server-side-key');
  });

  it('blocks cross-site writes even with a valid session', async () => {
    const resp = await worker.fetch(
      new Request('https://recipes.test/api/gemini', { method: 'POST', headers: { Cookie: await cookie(), Origin: 'https://evil.example' } }),
      env
    );
    expect(resp.status).toBe(403);
  });
});
