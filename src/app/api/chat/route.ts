import { z } from 'zod';
import { checkContact, checkIp, markNotified, sha256 } from '@/lib/antispam';
import { getConversation, reply, saveMessage } from '@/lib/ai/assistant';
import { copy } from '@/lib/copy';
import { tr, type Lang } from '@/lib/i18n';

// Web chat endpoint (plan phase 2). Order matters: cheap checks first, LLM last.
//   origin → body → per-IP soft limit + per-session spam gate (parallel) → human handoff → askAI

export const maxDuration = 30;

const bodySchema = z.object({
  sessionId: z.uuid(),
  message: z.string().trim().min(1).max(1000),
  lang: z.enum(['id', 'en']).optional(),
});

type ChatResponse = { status: 'ok' | 'fallback' | 'human' | 'limited' | 'blocked' | 'error'; reply?: string };

const json = (body: ChatResponse, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** Browsers always send Origin on cross-site POSTs; reject anything not from this host. */
function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host'));
  } catch {
    return false;
  }
}

const salt = () => process.env.MESSAGE_SALT ?? 'allend';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ status: 'error' }, 403);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ status: 'error' }, 400);
  const { sessionId, message } = parsed.data;
  const lang: Lang = parsed.data.lang ?? 'id';
  const errors = copy.chat.errors;

  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
    // The raw session id stays in the visitor's browser; the database only sees its hash.
    const [ipHash, contact] = await Promise.all([sha256(`${ip}:${salt()}`), sha256(`web:${sessionId}:${salt()}`)]);
    // Both gates in one round trip; the IP limit still wins when both trip.
    const [ipGate, gate] = await Promise.all([checkIp(ipHash), checkContact('web', contact)]);
    if (ipGate === 'limited') return json({ status: 'limited', reply: tr(errors.limited, lang) }, 429);
    if (gate === 'blocked' || gate === 'just_blocked') {
      if (gate === 'just_blocked') console.warn(JSON.stringify({ event: 'ai.blocked', channel: 'web' }));
      await markNotified('web', contact);
      return json({ status: 'blocked', reply: tr(errors.blocked, lang) });
    }

    const conversation = await getConversation('web', contact, lang);
    if (conversation.status === 'human') {
      await saveMessage(conversation.id, 'user', message);
      return json({ status: 'human', reply: tr(errors.human, lang) });
    }

    const result = await reply('web', conversation, { lang, latest: message, signal: AbortSignal.timeout(25_000) });
    return json({ status: result.ok ? 'ok' : 'fallback', reply: result.text });
  } catch (err) {
    console.error(JSON.stringify({ event: 'chat.error', message: err instanceof Error ? err.message : String(err) }));
    return json({ status: 'error', reply: tr(errors.server, lang) }, 500);
  }
}
