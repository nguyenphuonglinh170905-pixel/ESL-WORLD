import { createClient } from '@supabase/supabase-js';
import { STUDENT_DOMAIN } from './shared';

let client;
export function sb() {
  if (!client) client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return client;
}

// Students sign in with a username; teachers with their email.
export function loginEmail(id) {
  const v = String(id || '').trim().toLowerCase();
  return v.includes('@') ? v : `${v}@${STUDENT_DOMAIN}`;
}

export async function api(action, payload = {}) {
  const { data: { session } } = await sb().auth.getSession();
  const r = await fetch('/api/action', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (session?.access_token || '') },
    body: JSON.stringify({ action, ...payload }),
  });
  const j = await r.json().catch(() => ({ error: 'The server did not answer.' }));
  if (!r.ok || j.error) throw new Error(j.error || 'Something went wrong.');
  return j;
}

// Reads every row of a query, 1000 at a time.
export async function all(build) {
  let out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out = out.concat(data || []);
    if (!data || data.length < 1000) return out;
  }
}
