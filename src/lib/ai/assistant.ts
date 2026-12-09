import 'server-only';
import { unstable_cache } from 'next/cache';
import { after } from 'next/server';
import { CONTENT_TAG } from '@/lib/content';
import { publicDb } from '@/lib/supabase/public';
import { serviceDb } from '@/lib/supabase/service';
import { fetchKnowledge } from './knowledge';
import { askAI, type AskResult, type ChatTurn, type Lang } from './orchestrator';
import { buildSystemPrompt, type Channel } from './persona';

// App-side glue around the channel-agnostic orchestrator: cached prompt, conversation
// storage and usage counting. Channel adapters (web chat, WhatsApp) call `reply()`.

/** System prompt per channel, rebuilt when site content changes (same tag as the pages). */
const systemPrompt = unstable_cache(
  async (channel: Channel) => buildSystemPrompt(await fetchKnowledge(publicDb), channel),
  ['ai:system-prompt'],
  { tags: [CONTENT_TAG], revalidate: 3600 },
);

const HISTORY_LIMIT = Number(process.env.AI_MAX_HISTORY) || 8;

export type Conversation = { id: string; status: 'ai' | 'human' };

export async function getConversation(channel: Channel, externalId: string, lang?: Lang): Promise<Conversation> {
  const db = serviceDb();
  const { data, error } = await db
    .from('v2_ai_conversations')
    .upsert({ channel, external_id: externalId, lang, last_message_at: new Date().toISOString() }, { onConflict: 'channel,external_id' })
    .select('id, status')
    .single();
  if (error) throw new Error(`conversation upsert failed: ${error.message}`);
  return data as Conversation;
}

async function loadHistory(conversationId: string): Promise<ChatTurn[]> {
  const { data } = await serviceDb()
    .from('v2_ai_messages')
    .select('role, content')
    .eq('conversation_id', conversationId)
    .in('role', ['user', 'assistant'])
    .order('created_at', { ascending: false })
    .limit(HISTORY_LIMIT);
  return ((data ?? []) as ChatTurn[]).reverse();
}

export async function saveMessage(conversationId: string, role: 'user' | 'assistant' | 'owner', content: string, extra: { provider?: string; externalMsgId?: string } = {}) {
  const { error } = await serviceDb().from('v2_ai_messages').insert({
    conversation_id: conversationId,
    role,
    content: content.slice(0, 4000),
    provider: extra.provider ?? null,
    external_msg_id: extra.externalMsgId ?? null,
  });
  return error;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Answer the latest user turn of a stored conversation and store the reply. Either the caller
 * saved the user's message already (WhatsApp needs that insert for dedup before the spam gate),
 * or it passes it as `latest` and the save runs alongside the prompt and history reads.
 * Bookkeeping (usage counter, storing the answer) runs after the response is sent.
 */
export async function reply(channel: Channel, conversation: Conversation, opts: { lang?: Lang; signal?: AbortSignal; latest?: string } = {}): Promise<AskResult> {
  const [system, stored] = await Promise.all([
    systemPrompt(channel),
    loadHistory(conversation.id),
    opts.latest ? saveMessage(conversation.id, 'user', opts.latest) : null,
  ]);
  // The parallel save may or may not have landed before the read: add the turn if missing.
  const history = [...stored];
  const last = history.at(-1);
  if (opts.latest && !(last?.role === 'user' && last.content === opts.latest)) history.push({ role: 'user', content: opts.latest });

  const result = await askAI(history, {
    system,
    lang: opts.lang,
    signal: opts.signal,
  });

  after(async () => {
    if (!result.ok || !result.provider) return;
    await Promise.all([
      serviceDb().rpc('v2_ai_usage_bump', { p_period: today(), p_key: `llm:${result.provider}` }),
      channel === 'web' ? saveMessage(conversation.id, 'assistant', result.text, { provider: `${result.provider}:${result.model}` }) : null,
    ]);
  });
  return result;
}

/** Hands a conversation to the owner (AI stops replying) or back to the AI. */
export async function setStatus(conversationId: string, status: Conversation['status']) {
  await serviceDb().from('v2_ai_conversations').update({ status }).eq('id', conversationId);
}

/** Monthly counter, e.g. WhatsApp replies against Meta's free service-message tier. */
export const month = () => new Date().toISOString().slice(0, 7);

export async function usage(period: string, key: string): Promise<number> {
  const { data } = await serviceDb().from('v2_ai_usage').select('count').eq('period', period).eq('key', key).maybeSingle();
  return (data as { count: number } | null)?.count ?? 0;
}

export async function bumpUsage(period: string, key: string): Promise<number> {
  const { data } = await serviceDb().rpc('v2_ai_usage_bump', { p_period: period, p_key: key });
  return (data as number | null) ?? 0;
}
