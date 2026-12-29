import { parseEmails } from './auth.js';

// Who may use the family sites: one KV namespace (binding ACCESS) shared by every site, keys `email:<address>`.
// The hub (bellfamilystuff.ca/admin.html) is where the admin approves, denies or removes accounts.
const PREFIX = 'email:';
const DEFAULT_ADMIN = 'billybell991@gmail.com';

/** Without the KV binding (local dev, tests) no approval is enforced. */
export const approvalEnabled = (env) => Boolean(env.ACCESS);

/** 'approved' | 'pending' | 'denied' | 'unknown'. Admins are always approved. */
export async function statusOf(env, email) {
  if (parseEmails(env.ADMIN_EMAILS || DEFAULT_ADMIN).includes(email)) return 'approved';
  return (await env.ACCESS.get(PREFIX + email, 'json'))?.status ?? 'unknown';
}

/** Records a first sign-in attempt as pending; never overrides an approval or a denial. */
export async function requestAccess(env, email) {
  if ((await env.ACCESS.get(PREFIX + email)) === null) {
    await env.ACCESS.put(PREFIX + email, JSON.stringify({ status: 'pending', at: new Date().toISOString() }));
  }
}

/** Asks the hub to email the admin about a new pending account. Best-effort: sign-in must never fail because of it. */
export async function notifyHub(env, email, site) {
  if (!env.APPROVAL_SECRET) return;
  try {
    await fetch('https://bellfamilystuff.ca/api/auth/notify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.APPROVAL_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, site }),
    });
  } catch (err) {
    console.error('notifyHub failed', err);
  }
}
