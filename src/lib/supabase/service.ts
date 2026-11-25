import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

let client: SupabaseClient | null = null;

/**
 * Service-role client for server-only work with no user session (AI chat API, WhatsApp
 * webhook). Bypasses RLS, so never import it from client components or expose its results raw.
 */
export function serviceDb() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY (server-only). See docs/SETUP.md.');
  client ??= createClient(env.supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}
