import 'server-only';
import { serviceDb } from '@/lib/supabase/service';

// Anti-spam gate (plan §7.6). Runs before any LLM call so spam never spends model quota.
// Counting and blocking are atomic inside the v2_ai_gate() SQL function.

import type { Channel } from '@/lib/ai/persona';
export type { Channel };
export type GateResult = 'ok' | 'blocked' | 'just_blocked' | 'limited';

const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const spamConfig = () => ({
  /** Messages allowed per contact inside the window before an automatic block. */
  max: num('SPAM_MAX_MESSAGES', 20),
  windowMinutes: num('SPAM_WINDOW_MINUTES', 10),
  /** Soft per-IP limit for the web widget (no block, just "slow down"). */
  ipMax: num('WEB_IP_MAX_MESSAGES', 40),
});

async function gate(channel: Channel, identifier: string, max: number, windowMinutes: number, block: boolean): Promise<GateResult> {
  const { data, error } = await serviceDb().rpc('v2_ai_gate', {
    p_channel: channel,
    p_identifier: identifier,
    p_max: max,
    p_window_minutes: windowMinutes,
    p_block: block,
  });
  if (error) throw new Error(`antispam gate failed: ${error.message}`);
  return data as GateResult;
}

/** Spam check for one contact: may block it until an admin unblocks. */
export function checkContact(channel: Channel, identifier: string) {
  const { max, windowMinutes } = spamConfig();
  return gate(channel, identifier, max, windowMinutes, true);
}

/** Soft rate limit for a web visitor's IP hash (never blocks). */
export function checkIp(ipHash: string) {
  const { ipMax, windowMinutes } = spamConfig();
  return gate('web', `ip:${ipHash}`, ipMax, windowMinutes, false);
}

/** Records that the blocked contact was told; returns true only the first time. */
export async function markNotified(channel: Channel, identifier: string): Promise<boolean> {
  const { data } = await serviceDb()
    .from('v2_ai_blocked')
    .update({ notified: true })
    .eq('channel', channel)
    .eq('identifier', identifier)
    .is('unblocked_at', null)
    .eq('notified', false)
    .select('id');
  return (data?.length ?? 0) > 0;
}

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Buffer.from(digest).toString('hex');
}
