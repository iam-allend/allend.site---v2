// LLM provider registry. Which providers run, in what order and with which model ids is
// all configured through env (see .env.example), so swapping a model needs no code change.
// Imports are relative on purpose: scripts/test-ai.ts runs this outside Next.js.

import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel, ProviderMetadata } from 'ai';

export type ProviderId = 'gemini-flash' | 'gemini-flash-lite' | 'groq-70b' | 'groq-oss' | 'cf-workers' | 'openrouter' | 'cerebras';

export type Provider = {
  id: ProviderId;
  modelId: string;
  timeoutMs: number;
  model: LanguageModel;
  /** Per-model request options, e.g. turning thinking down for a fast chat reply. */
  options?: ProviderMetadata;
};

// Order from the 2026-12-09 latency check: flash-lite ~0.7–1.3 s, gpt-oss ~0.8–1.5 s,
// Cloudflare ~4 s; gemini-3.8-flash kept timing out, so it only runs as a last resort.
const DEFAULT_ORDER: ProviderId[] = ['gemini-flash-lite', 'groq-oss', 'cf-workers', 'gemini-flash'];
const DEFAULT_TIMEOUT_MS = 8000;

/** Default model per provider (docs checked 2026-11-24, see docs/DECISIONS.md D2). */
const DEFAULT_MODELS: Partial<Record<ProviderId, string>> = {
  'gemini-flash': 'gemini-3.8-flash',
  'gemini-flash-lite': 'gemini-3.5-flash-lite',
  'groq-oss': 'openai/gpt-oss-120b',
  'cf-workers': '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
};

/** Short chat answers need no long reasoning; thinking adds seconds before the first word. */
const OPTIONS: Partial<Record<ProviderId, ProviderMetadata>> = {
  'gemini-flash-lite': { google: { thinkingConfig: { thinkingLevel: 'minimal' } } },
  'groq-oss': { groq: { reasoningEffort: 'low' } },
};

const env = (name: string) => process.env[name]?.trim() || undefined;
const envKey = (id: ProviderId) => `AI_MODEL_${id.toUpperCase().replace(/-/g, '_')}`;

/** Builds the model for one provider, or null when its credentials or model id are missing. */
function build(id: ProviderId, modelId: string): LanguageModel | null {
  switch (id) {
    case 'gemini-flash':
    case 'gemini-flash-lite': {
      const apiKey = env('GOOGLE_GENERATIVE_AI_API_KEY');
      return apiKey ? createGoogleGenerativeAI({ apiKey })(modelId) : null;
    }
    case 'groq-70b':
    case 'groq-oss': {
      const apiKey = env('GROQ_API_KEY');
      return apiKey ? createGroq({ apiKey })(modelId) : null;
    }
    case 'cf-workers': {
      const account = env('CLOUDFLARE_ACCOUNT_ID');
      const apiKey = env('CLOUDFLARE_API_TOKEN');
      if (!account || !apiKey) return null;
      const baseURL = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`;
      return createOpenAICompatible({ name: 'cloudflare', baseURL, apiKey }).chatModel(modelId);
    }
    case 'openrouter': {
      const apiKey = env('OPENROUTER_API_KEY');
      return apiKey ? createOpenAICompatible({ name: 'openrouter', baseURL: 'https://openrouter.ai/api/v1', apiKey }).chatModel(modelId) : null;
    }
    case 'cerebras': {
      const apiKey = env('CEREBRAS_API_KEY');
      return apiKey ? createOpenAICompatible({ name: 'cerebras', baseURL: 'https://api.cerebras.ai/v1', apiKey }).chatModel(modelId) : null;
    }
  }
}

const isProviderId = (v: string): v is ProviderId =>
  ['gemini-flash', 'gemini-flash-lite', 'groq-70b', 'groq-oss', 'cf-workers', 'openrouter', 'cerebras'].includes(v);

export type ChainReport = { active: Provider[]; skipped: { id: string; reason: string }[] };

/**
 * The provider chain from AI_PROVIDER_ORDER. Unknown ids and providers without a key or
 * model id are skipped and reported, never thrown, so a missing key degrades gracefully.
 */
export function providerChain(order = env('AI_PROVIDER_ORDER')): ChainReport {
  const ids = order ? order.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_ORDER;
  const timeoutMs = Number(env('AI_TIMEOUT_MS')) || DEFAULT_TIMEOUT_MS;
  const active: Provider[] = [];
  const skipped: ChainReport['skipped'] = [];

  for (const id of ids) {
    if (!isProviderId(id)) {
      skipped.push({ id, reason: 'unknown provider id' });
      continue;
    }
    const modelId = env(envKey(id)) ?? DEFAULT_MODELS[id];
    if (!modelId) {
      skipped.push({ id, reason: `set ${envKey(id)}` });
      continue;
    }
    const model = build(id, modelId);
    if (!model) {
      skipped.push({ id, reason: 'missing API key' });
      continue;
    }
    active.push({ id, modelId, timeoutMs, model, options: OPTIONS[id] });
  }
  return { active, skipped };
}
