import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

// Minimal WhatsApp Cloud API client (official Meta Graph API only; no unofficial libraries).
// Docs checked 2026-11-24, see docs/DECISIONS.md D7.

const cfg = () => ({
  version: process.env.WA_GRAPH_VERSION?.trim() || 'v26.0',
  token: process.env.WA_ACCESS_TOKEN?.trim(),
  phoneId: process.env.WA_PHONE_NUMBER_ID?.trim(),
  secret: process.env.WA_APP_SECRET?.trim(),
});

export const waConfigured = () => {
  const c = cfg();
  return Boolean(c.token && c.phoneId && c.secret);
};

/** X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(raw body, app secret). Constant-time compare. */
export function validSignature(raw: string, header: string | null) {
  const { secret } = cfg();
  if (!secret || !header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(raw, 'utf8').digest('hex'));
  const given = Buffer.from(header.slice(7));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// ---- Webhook payload (only the fields we use) ----

export type WaMessage = {
  id: string;
  from?: string;          // phone number; may be missing for username-only users
  from_user_id?: string;  // business-scoped user id (BSUID)
  timestamp: string;
  type: string;
  text?: { body: string };
};

export type WaEcho = { id: string; to?: string; to_user_id?: string; type: string; text?: { body: string } };

type Change = {
  field: string;
  value: { metadata?: { phone_number_id?: string }; messages?: WaMessage[]; message_echoes?: WaEcho[] };
};

export type WaPayload = { object?: string; entry?: { changes?: Change[] }[] };

/** Flattens a webhook batch into incoming messages and owner echoes for our phone number. */
export function readPayload(payload: WaPayload) {
  const { phoneId } = cfg();
  const messages: WaMessage[] = [];
  const echoes: WaEcho[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (phoneId && v.metadata?.phone_number_id && v.metadata.phone_number_id !== phoneId) continue;
      if (change.field === 'messages') messages.push(...(v.messages ?? []));
      if (change.field === 'smb_message_echoes') echoes.push(...(v.message_echoes ?? []));
    }
  }
  return { messages, echoes };
}

// ---- Sending ----

async function post(body: object): Promise<{ ok: boolean; id?: string; error?: string }> {
  const { version, token, phoneId } = cfg();
  if (!token || !phoneId) return { ok: false, error: 'not configured' };
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { code?: number; message?: string } };
    if (!res.ok) return { ok: false, error: `${res.status} ${data.error?.code ?? ''} ${data.error?.message ?? ''}`.trim() };
    return { ok: true, id: data.messages?.[0]?.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Blue ticks + "typing…" (dismissed on reply or after 25 s). Free; failures are ignored. */
export const markReadTyping = (messageId: string) =>
  post({ status: 'read', message_id: messageId, typing_indicator: { type: 'text' } });

/** Plain text reply. `to` is a phone number, or a BSUID when the user has no number. */
export const sendText = (to: { phone?: string; userId?: string }, body: string) =>
  post({
    recipient_type: 'individual',
    ...(to.phone ? { to: to.phone } : { recipient: to.userId }),
    type: 'text',
    text: { preview_url: false, body: body.slice(0, 4096) },
  });
