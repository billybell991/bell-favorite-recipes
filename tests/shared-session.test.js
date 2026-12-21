import { describe, expect, it } from 'vitest';
import { clearSessionCookies, cookieDomain, createSessionCookie, readSession } from '../functions/_lib/session.js';

const env = { SESSION_SECRET: 'x'.repeat(40) };
const asRequest = (cookieHeader) => new Request('https://x.test/', { headers: cookieHeader ? { Cookie: cookieHeader } : {} });
const valueOf = (setCookie) => setCookie.split(';')[0]; // "session=<jwt>"

describe('cookieDomain()', () => {
  it('covers the family domain and its subdomains, and nothing that merely looks similar', () => {
    expect(cookieDomain('bellfamilystuff.ca')).toBe('.bellfamilystuff.ca');
    expect(cookieDomain('recipes.bellfamilystuff.ca')).toBe('.bellfamilystuff.ca');
    expect(cookieDomain('bell-favorite-recipes.pages.dev')).toBeNull();
    expect(cookieDomain('localhost')).toBeNull();
    expect(cookieDomain('evilbellfamilystuff.ca')).toBeNull();
    expect(cookieDomain('bellfamilystuff.ca.evil.example')).toBeNull();
  });
});

describe('session cookie scope', () => {
  it('is shared across the family domain, but stays host-only elsewhere', async () => {
    expect(await createSessionCookie(env, 'a@b.c', true, 'recipes.bellfamilystuff.ca')).toContain('Domain=.bellfamilystuff.ca');
    expect(await createSessionCookie(env, 'a@b.c', true, 'bell-favorite-recipes.pages.dev')).not.toContain('Domain=');
    expect(await createSessionCookie(env, 'a@b.c', true, 'recipes.bellfamilystuff.ca')).toMatch(/HttpOnly.*Secure|Secure.*HttpOnly/);
  });

  it('is cleared both for the whole domain and for the single host', () => {
    expect(clearSessionCookies(true, 'books.bellfamilystuff.ca')).toHaveLength(2);
    expect(clearSessionCookies(true, 'books.bellfamilystuff.ca').some((c) => c.includes('Domain=.bellfamilystuff.ca'))).toBe(true);
    expect(clearSessionCookies(true, 'bell-song-book.pages.dev')).toHaveLength(1);
  });
});

describe('signing in once', () => {
  it("lets every site that shares the secret accept the hub's cookie", async () => {
    const cookie = valueOf(await createSessionCookie(env, 'Family@Example.com', true, 'bellfamilystuff.ca'));
    // a different site (same secret, separate deployment) reads it
    expect(await readSession(asRequest(cookie), { SESSION_SECRET: 'x'.repeat(40) })).toBe('family@example.com');
  });

  it('rejects a cookie signed with a different secret, and a missing or weak secret', async () => {
    const cookie = valueOf(await createSessionCookie(env, 'a@b.c', true, 'bellfamilystuff.ca'));
    expect(await readSession(asRequest(cookie), { SESSION_SECRET: 'y'.repeat(40) })).toBeNull();
    expect(await readSession(asRequest(cookie), { SESSION_SECRET: 'short' })).toBeNull();
    expect(await readSession(asRequest(''), env)).toBeNull();
  });

  it('still finds the valid session when an old single-site cookie comes first', async () => {
    const good = valueOf(await createSessionCookie(env, 'a@b.c', true, 'bellfamilystuff.ca'));
    const stale = valueOf(await createSessionCookie({ SESSION_SECRET: 'z'.repeat(40) }, 'a@b.c', true, 'bellfamilystuff.ca'));
    expect(await readSession(asRequest(`${stale}; other=1; ${good}`), env)).toBe('a@b.c');
    expect(await readSession(asRequest(`session=garbage; ${good}`), env)).toBe('a@b.c');
  });
});
