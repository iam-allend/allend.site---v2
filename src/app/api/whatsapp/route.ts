import { after } from 'next/server';
import { bumpUsage, getConversation, month, reply, saveMessage, setStatus, usage } from '@/lib/ai/assistant';
import { detectLang } from '@/lib/ai/language';
import { checkContact, markNotified } from '@/lib/antispam';
import { markReadTyping, readPayload, sendText, validSignature, waConfigured, type WaEcho, type WaMessage, type WaPayload } from '@/lib/whatsapp';

// WhatsApp Cloud API webhook (plan phase 3).
//   GET  verification handshake from Meta.
//   POST verify signature on the raw body → answer 200 at once → process in after():
//        dedup (wamid) → spam gate → handoff → monthly quota → askAI → send → store.

export const maxDuration = 60;

const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ event, ...data }));

export function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const token = process.env.WA_VERIFY_TOKEN?.trim();
  if (token && p.get('hub.mode') === 'subscribe' && p.get('hub.verify_token') === token) {
    return new Response(p.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('forbidden', { status: 403 });
}

export async function POST(req: Request) {
  if (!waConfigured()) return new Response('not configured', { status: 503 });
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'))) return new Response('bad signature', { status: 401 });

  let payload: WaPayload;
  try {
    payload = JSON.parse(raw) as WaPayload;
  } catch {
    return new Response('bad json', { status: 400 });
  }

  // Meta retries for 36 h unless it gets a fast 200, so the AI work runs after the response.
  const { messages, echoes } = readPayload(payload);
  after(async () => {
    for (const echo of echoes) await safely(() => handleEcho(echo));
    for (const msg of messages) await safely(() => handleMessage(msg));
  });
  return new Response('ok', { status: 200 });
}

async function safely(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    log('wa.error', { message: err instanceof Error ? err.message : String(err) });
  }
}

// ---------------------------------------------------------------------------

/** Ignored without a reply: they cost a paid message and carry no question. */
const SILENT = new Set(['reaction', 'sticker', 'edit', 'revoke', 'unsupported', 'system', 'ephemeral', 'request_welcome']);

const TEXT_ONLY =
  'Maaf, asisten otomatis hanya bisa membaca pesan teks. Silakan tulis pertanyaannya. / Sorry, the assistant can only read text messages. Please type your question.';
const BLOCKED =
  'Balasan otomatis untuk nomor ini dihentikan karena terlalu banyak pesan. Pemilik akan meninjau dan membalas langsung. / Automatic replies to this number were paused for too many messages. The owner will review and reply in person.';

const quota = () => ({
  limit: Number(process.env.WA_MONTHLY_LIMIT) || 1000,
  // 'stop': no AI replies once the free tier is used up (default, no surprise bill).
  // 'continue': keep replying; Meta then charges per service message.
  over: process.env.WA_OVER_LIMIT === 'continue' ? 'continue' : 'stop',
});

/** Phone number when present, otherwise the business-scoped user id. */
const contactOf = (m: { phone?: string; userId?: string }) => (m.phone ? m.phone : m.userId ? `u:${m.userId}` : null);

async function handleMessage(msg: WaMessage) {
  if (SILENT.has(msg.type)) return;
  const to = { phone: msg.from, userId: msg.from_user_id };
  const contact = contactOf(to);
  if (!contact) return;

  const text = msg.type === 'text' ? msg.text?.body?.trim() ?? '' : `[${msg.type}]`;
  if (!text) return;

  // 1. Dedup: the unique wamid makes a redelivered event fail here and stop.
  const conversation = await getConversation('whatsapp', contact);
  const dup = await saveMessage(conversation.id, 'user', text, { externalMsgId: msg.id });
  if (dup) {
    if (dup.code !== '23505') throw new Error(`save failed: ${dup.message}`);
    return;
  }

  // 2. Spam gate, before any paid or LLM call.
  const gate = await checkContact('whatsapp', contact);
  if (gate === 'blocked') return;
  if (gate === 'just_blocked') {
    log('ai.blocked', { channel: 'whatsapp' });
    if (await markNotified('whatsapp', contact)) await send(conversation.id, to, BLOCKED, 'system');
    return;
  }

  // 3. Owner took over: stay quiet.
  if (conversation.status === 'human') return;

  // 4. Monthly free tier of service messages.
  const { limit, over } = quota();
  const used = await usage(month(), 'wa_replies');
  if (used >= limit && over === 'stop') {
    log('wa.quota_reached', { used, limit });
    return;
  }

  await markReadTyping(msg.id);

  if (msg.type !== 'text') {
    await send(conversation.id, to, TEXT_ONLY, 'system');
    return;
  }

  const result = await reply('whatsapp', conversation, { lang: detectLang(text), signal: AbortSignal.timeout(40_000) });
  await send(conversation.id, to, result.text, result.ok ? `${result.provider}:${result.model}` : 'fallback');
}

async function send(conversationId: string, to: { phone?: string; userId?: string }, body: string, provider: string) {
  const res = await sendText(to, body);
  if (!res.ok) {
    log('wa.send_failed', { error: res.error });
    return;
  }
  await saveMessage(conversationId, 'assistant', body, { provider, externalMsgId: res.id });
  const used = await bumpUsage(month(), 'wa_replies');
  const { limit } = quota();
  if (used === Math.ceil(limit * 0.8) || used === limit) log('wa.quota_warning', { used, limit });
}

/** The owner replied from the WhatsApp Business app (coexistence): hand the chat over. */
async function handleEcho(echo: WaEcho) {
  const contact = contactOf({ phone: echo.to, userId: echo.to_user_id });
  if (!contact) return;
  const conversation = await getConversation('whatsapp', contact);
  const body = echo.type === 'text' ? echo.text?.body ?? '' : `[${echo.type}]`;
  const dup = await saveMessage(conversation.id, 'owner', body || '[empty]', { externalMsgId: echo.id });
  if (dup?.code === '23505') return;
  if (conversation.status !== 'human') {
    await setStatus(conversation.id, 'human');
    log('wa.handoff', { reason: 'owner_replied' });
  }
}
