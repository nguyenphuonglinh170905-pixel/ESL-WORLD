import { createClient } from '@supabase/supabase-js';

let client;
export function admin() {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw httpError(500, 'The server is missing its Supabase keys. Check the environment variables on Vercel.');
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function must({ data, error }) {
  if (error) throw httpError(500, error.message);
  return data;
}

// Reads every row of a query, 1000 at a time.
export async function all(build) {
  let out = [];
  for (let from = 0; ; from += 1000) {
    const data = must(await build().range(from, from + 999));
    out = out.concat(data);
    if (data.length < 1000) return out;
  }
}
