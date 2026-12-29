import { describe, expect, it } from 'vitest';
import { authenticate } from '../functions/_lib/auth.js';
import { createSessionCookie } from '../functions/_lib/session.js';

const kv = (initial = {}) => {
  const m = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return { get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null) };
};
const env = (access) => ({ SESSION_SECRET: 'x'.repeat(40), ADMIN_EMAILS: 'admin@example.com', ...(access ? { ACCESS: access } : {}) });

async function signedIn(email, e) {
  const cookie = (await createSessionCookie(e, email, true)).split(';')[0];
  return new Request('https://site.test/api/me', { headers: { Cookie: cookie } });
}

describe('account approval', () => {
  it('only lets approved accounts and admins through once the shared list is bound', async () => {
    const e = env(kv({ 'email:ok@example.com': { status: 'approved' }, 'email:wait@example.com': { status: 'pending' } }));
    expect(await authenticate(await signedIn('ok@example.com', e), e)).toBe('ok@example.com');
    expect(await authenticate(await signedIn('admin@example.com', e), e)).toBe('admin@example.com');
    expect(await authenticate(await signedIn('wait@example.com', e), e)).toBeNull();
    expect(await authenticate(await signedIn('stranger@example.com', e), e)).toBeNull();
  });

  it('enforces nothing when the list is not bound (local dev)', async () => {
    const e = env();
    expect(await authenticate(await signedIn('stranger@example.com', e), e)).toBe('stranger@example.com');
  });
});
