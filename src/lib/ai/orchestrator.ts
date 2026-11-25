// askAI: try each provider in order until one returns a non-empty answer.
//   429            → cool the provider down (honours Retry-After), try the next one
//   5xx / timeout  → short cooldown, next
//   other 4xx      → misconfiguration (bad key, unknown model): log loudly, long cooldown, next
//   empty text     → next
// If everything fails the visitor gets a friendly message with the owner's contact, never an error.
// Channel-agnostic: web chat and WhatsApp are thin adapters around this.

import { APICallError, generateText } from 'ai';
import { detectLang, replyLanguageRule, type Lang } from './language';
import { ownerContact } from './owner';
import { providerChain, type Provider, type ProviderId } from './providers';

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type { Lang };

export type Attempt = { provider: ProviderId; outcome: 'ok' | 'empty' | 'rate_limited' | 'server_error' | 'timeout' | 'config_error' | 'error' | 'cooling'; ms: number; status?: number };

export type AskResult = {
  text: string;
  /** false when every provider failed and `text` is the friendly fallback. */
  ok: boolean;
  provider?: ProviderId;
  model?: string;
  attempts: Attempt[];
  ms: number;
};

export type AskOptions = {
  system: string;
  lang?: Lang;
  signal?: AbortSignal;
  /** Optional quota guard (e.g. Supabase usage counters). Return true to skip a provider. */
  exhausted?: (provider: ProviderId) => Promise<boolean>;
  /** Called once per successful answer, e.g. to count usage. */
  onUsage?: (provider: ProviderId) => Promise<void> | void;
};

const MAX_HISTORY = Number(process.env.AI_MAX_HISTORY) || 8;
const MAX_OUTPUT_TOKENS = Number(process.env.AI_MAX_OUTPUT_TOKENS) || 400;
const MAX_TURN_CHARS = 2000;

const COOLDOWN_MS = { rate_limited: 60_000, server_error: 15_000, timeout: 15_000, config_error: 10 * 60_000, error: 15_000 } as const;

/** Per-instance cooldowns. Serverless instances don't share them; that is fine for a soft brake. */
const coolingUntil = new Map<ProviderId, number>();

function classify(err: unknown): { outcome: Attempt['outcome']; status?: number; retryAfterMs?: number } {
  if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) return { outcome: 'timeout' };
  if (APICallError.isInstance(err)) {
    const status = err.statusCode;
    const retryAfter = Number(err.responseHeaders?.['retry-after']);
    if (status === 429) return { outcome: 'rate_limited', status, retryAfterMs: Number.isFinite(retryAfter) ? retryAfter * 1000 : undefined };
    if (status && status >= 500) return { outcome: 'server_error', status };
    if (status && status >= 400) return { outcome: 'config_error', status };
    return { outcome: 'error', status };
  }
  return { outcome: 'error' };
}

/** Keep the last turns, cap each one, and make sure the window starts with a user turn. */
export function trimHistory(history: ChatTurn[]): ChatTurn[] {
  const recent = history
    .filter((t) => t.content.trim())
    .slice(-MAX_HISTORY)
    .map((t) => ({ role: t.role, content: t.content.slice(0, MAX_TURN_CHARS) }));
  while (recent.length && recent[0].role !== 'user') recent.shift();
  return recent;
}

export function fallbackMessage(lang?: Lang): string {
  const contact = ownerContact();
  if (lang === 'en') return `Sorry, the assistant is busy right now. Please reach the owner directly: ${contact}.`;
  if (lang === 'id') return `Maaf, asisten sedang sibuk. Silakan hubungi pemilik langsung lewat ${contact}.`;
  return `Maaf, asisten sedang sibuk. Silakan hubungi pemilik langsung lewat ${contact}.\nSorry, the assistant is busy right now; please use the contact above.`;
}

async function callProvider(provider: Provider, system: string, messages: ChatTurn[], signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(provider.timeoutMs);
  const { text } = await generateText({
    model: provider.model,
    system,
    messages,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    temperature: 0.4,
    maxRetries: 0,
    abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  return text.trim();
}

export async function askAI(history: ChatTurn[], opts: AskOptions): Promise<AskResult> {
  const started = performance.now();
  const messages = trimHistory(history);
  // State the reply language explicitly; models drift when the knowledge mixes languages.
  const lastUser = [...messages].reverse().find((t) => t.role === 'user')?.content ?? '';
  const lang = detectLang(lastUser, opts.lang ?? 'id');
  const system = `${opts.system}

${replyLanguageRule(lang)}`;
  const attempts: Attempt[] = [];
  const { active, skipped } = providerChain();
  if (skipped.length) log('ai.providers_skipped', { skipped });

  if (!messages.length) return { text: fallbackMessage(opts.lang), ok: false, attempts, ms: 0 };

  for (const provider of active) {
    if (opts.signal?.aborted) break;
    if ((coolingUntil.get(provider.id) ?? 0) > Date.now() || (await opts.exhausted?.(provider.id))) {
      attempts.push({ provider: provider.id, outcome: 'cooling', ms: 0 });
      continue;
    }

    const t0 = performance.now();
    try {
      const text = await callProvider(provider, system, messages, opts.signal);
      const ms = Math.round(performance.now() - t0);
      if (!text) {
        attempts.push({ provider: provider.id, outcome: 'empty', ms });
        continue;
      }
      attempts.push({ provider: provider.id, outcome: 'ok', ms });
      await opts.onUsage?.(provider.id);
      const result = { text, ok: true, provider: provider.id, model: provider.modelId, attempts, ms: Math.round(performance.now() - started) };
      log('ai.reply', { provider: provider.id, model: provider.modelId, ms: result.ms, attempts });
      return result;
    } catch (err) {
      const { outcome, status, retryAfterMs } = classify(err);
      attempts.push({ provider: provider.id, outcome, status, ms: Math.round(performance.now() - t0) });
      const cooldown = outcome === 'rate_limited' && retryAfterMs ? retryAfterMs : COOLDOWN_MS[outcome as keyof typeof COOLDOWN_MS] ?? COOLDOWN_MS.error;
      coolingUntil.set(provider.id, Date.now() + cooldown);
      if (outcome === 'config_error') log('ai.provider_misconfigured', { provider: provider.id, model: provider.modelId, status }, 'error');
    }
  }

  const ms = Math.round(performance.now() - started);
  log('ai.all_failed', { ms, attempts }, 'warn');
  return { text: fallbackMessage(lang), ok: false, attempts, ms };
}

/** Structured log line. Never includes message content or secrets. */
function log(event: string, data: Record<string, unknown>, level: 'info' | 'warn' | 'error' = 'info') {
  console[level](JSON.stringify({ event, ...data }));
}
