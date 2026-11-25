# Decisions: AI assistant (web chat + WhatsApp)

Living log for the plan in `PLAN (1).md`. Every entry can be revised; newest revision wins.
Format: context, options, choice, reason, date.

---

## D0. Repo baseline (2026-11-24)

- Next.js 15.5 App Router, React 19, TypeScript strict, npm, deployed on Vercel.
- Supabase (shared project). Site v2 tables are prefixed `v2_`; v1 tables still exist and must not be touched.
- Auth: Supabase Auth + `public.v2_admins` + `v2_is_admin()`; admin UI at `/admin` (Indonesian only).
- Conventions: bilingual text as `{ id, en }`, zod validation in `src/lib/validation.ts`, server actions in
  `src/app/admin/actions.ts`, plain CSS tokens (`--r-*`, colours) shared by site and admin.
- Runtime dependencies are kept minimal on purpose (owner request: "ringan, konsisten").

**Consequences for the plan:** new tables follow the `v2_` prefix (`v2_ai_conversations`, …), the
admin pages live inside the existing `/admin`, and the web widget reuses the site tokens.

## D1. LLM library: Vercel AI SDK v7 (2026-11-24)

- Options: AI SDK (`ai` + provider packages); raw OpenAI-compatible `fetch`.
- Choice: **AI SDK 7.0.x** with `@ai-sdk/google`, `@ai-sdk/groq`, `@ai-sdk/openai-compatible`.
- Reason: one `generateText`/`streamText` API for every provider, typed `APICallError` (status code
  for fallback decisions), `abortSignal`/`timeout`, `maxRetries: 0`. The OpenAI-compatible package covers
  Cloudflare Workers AI, OpenRouter and Cerebras without three more dependencies.
- Versions pinned at install: `ai@7.0.181`, `@ai-sdk/google@4.0.125`, `@ai-sdk/groq@4.0.86`,
  `@ai-sdk/openai-compatible@3.0.94` (all accept zod 4, already in the project).

## D2. Provider order (tentative, 2026-11-24)

Checked against the official docs on 2026-11-24:

| Id (`AI_PROVIDER_ORDER`) | Default model | Notes from docs |
| --- | --- | --- |
| `gemini-flash` | `gemini-3.8-flash` | Newest stable Flash. 2.5 models are rerouted on 2026-12-01; 2.0 is shut down. |
| `groq-70b` | `llama-3.3-70b-versatile` | Listed as production, but returns 404 on the free plan (eval below). |
| `gemini-flash-lite` | `gemini-3.5-flash-lite` | Newest stable Flash-Lite. |
| `cf-workers` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | 10,000 Neurons/day free; OpenAI-compatible endpoint. |
| `groq-oss` (optional) | `openai/gpt-oss-120b` | Rate-limits page lists 30 RPM, 1K RPD, 8K TPM, 200K TPD. |
| `openrouter`, `cerebras` (optional) | set via env | No default: free model lists change too often. |

- Every model id can be overridden by env (`AI_MODEL_<ID>`), so a rename needs no code change.

**Eval 2026-11-24** (`npm run ai:test`, 12 questions ID/EN incl. price, deadline, prompt-injection
and off-topic traps; system prompt ≈2,200 tokens):

| Provider | Result | p50 latency |
| --- | --- | --- |
| `gemini-flash-lite` | Best answers: factual, refuses price/deadline/prompt leak, declines off-topic. Occasional 503. | ~1.3 s |
| `cf-workers` | Good answers, same rule compliance. | ~2.1 s |
| `gemini-flash` | 12/12 failed: "high demand" 503s and 20 s timeouts. | – |
| `groq-70b` | 404: `llama-3.3-70b-versatile` not available on the free plan. Dropped. | – |
| `groq-oss` | Hits the 8K tokens/minute free limit after 2–3 requests (prompt alone ≈2.2K). Last resort only. | – |

Fixes found by the eval, applied in code:
- Models answered some English questions in Indonesian → `lib/ai/language.ts` detects the visitor's
  language and the orchestrator appends an explicit "REPLY LANGUAGE" line. Re-test: all correct.
- Cloudflare spoke as the owner ("I built…") → persona rule: always third person. Re-test: fixed.

**Choice:** `gemini-flash-lite,cf-workers,gemini-flash,groq-oss` (default in code and `.env.example`).
Re-run the eval when providers change their free tiers.

## D3. Knowledge: Option A, generated from the database (2026-11-24)

- Options: A) everything in the system prompt; B) RAG with pgvector.
- Choice: **A**, but the knowledge block is **built from the live `v2_` content** (profile, published
  projects, experience, education, skills) instead of a hand-written copy, plus owner-only facts
  (services, pricing policy, hours, contact) in `src/lib/ai/owner.ts` marked `TODO(owner)`.
- Measured 2026-11-24: the generated system prompt is ≈2,300 tokens (chars/4).
- Reason: content is small (a few thousand tokens), the admin already edits it, and one source of
  truth avoids the bot drifting from the site. Revisit B if the block grows past ~4k tokens.

## D4. Web chat storage (2026-11-24, Phase 2)

Web chats are stored in `v2_ai_conversations` / `v2_ai_messages` (migration
`20261124000000_v2_ai_assistant.sql`) so the admin can read them and hand off later. The widget
shows a privacy note (stored, processed by Google/Cloudflare, don't send personal data; see R2).
The visitor's session id is a random UUID in localStorage; the database only keeps
`sha256("web:" + id + MESSAGE_SALT)`. No IP is stored, only a salted hash in the rate-limit events.
The widget keeps its own last 30 messages in localStorage for display; the server loads the last
`AI_MAX_HISTORY` turns from the database as model context, so the client can't forge history.

## D5. Rate limit and spam in Postgres (2026-11-24, Phase 2)

`v2_ai_gate()` (security definer, service role only) counts events per (channel, identifier) under
an advisory lock, so parallel requests can't slip past the limit. No Upstash/Redis dependency.

- Per contact (web session or WA number): more than 20 messages in 10 minutes → blocked until an
  admin unblocks (D10). Blocked contacts get a fixed message, no LLM call.
- Per IP (web only): soft limit, 40 in 10 minutes → HTTP 429 "slow down", never a block, so a
  shared office/campus IP can't lock everyone out.
- The gate runs before the LLM, so spam never spends model quota.

## D6. No streaming for now (2026-11-24, Phase 2)

Replies are short (`AI_MAX_OUTPUT_TOKENS=400`) and the fallback chain must know whether a provider
failed before showing anything. Plain JSON keeps the route simple, and the same path serves
WhatsApp (which can't stream). Revisit if replies feel slow.

## D10. Spam defaults (2026-11-24, Phase 2)

`SPAM_MAX_MESSAGES=20`, `SPAM_WINDOW_MINUTES=10`, `WEB_IP_MAX_MESSAGES=40`; all env-tunable.
Unblock is manual (SQL now, `/admin` page in Phase 4). Owner notification for now is a structured
log line `ai.blocked`; WhatsApp/email notification is decided with the owner later.

## D12. Service-role key, server only (2026-11-24, Phase 2)

AI tables have no anon policies. `/api/chat` writes through `serviceDb()`
(`src/lib/supabase/service.ts`, `server-only`), so visitors can't read chats or inflate someone
else's spam counter by calling Supabase directly. `/api/chat` also rejects requests whose Origin
host isn't the site's own.

## D7. WhatsApp provider: Meta Cloud API, direct (2026-11-24, Phase 3)

Official Graph API via plain `fetch` (`src/lib/whatsapp.ts`), no SDK and no unofficial library.
Docs checked 2026-11-24:

- Graph versions page lists `v26.0` (Jul 2026) as newest, while WhatsApp examples already use
  `v27.0`. Default `v26.0`, override with `WA_GRAPH_VERSION`.
- Webhook: `GET` handshake (`hub.mode/verify_token/challenge`); `POST` signed with
  `X-Hub-Signature-256: sha256=<HMAC-SHA256(raw body, app secret)>`, compared constant-time,
  401 when invalid. Meta retries for up to 36 h, so we answer 200 at once and run the AI in
  `after()` (stable in Next 15.1+, project is 15.5).
- Dedup on the incoming `wamid` (`v2_ai_messages.external_msg_id` unique) happens before the spam
  gate, so redelivered events neither reply twice nor count as spam.
- Users can arrive without a phone number (username only); then the contact key is the
  business-scoped user id (`u:<from_user_id>`) and replies go to `recipient`.
- "Read + typing…" is one call (`status: read` + `typing_indicator`), shown only when we will
  answer. Reactions, stickers, edits and revokes are ignored; other media get one short
  "text only" reply.

## D8. Number mode (pending owner, 2026-11-24)

Code works for both modes. Coexistence (existing WhatsApp Business app number also on Cloud API)
is available through Embedded Signup; Meta requires subscribing to `smb_message_echoes`, which we
use: when the owner replies from the Business app, the conversation switches to `human` and the
AI stops answering that contact. Messages sent from the app stay free. A dedicated new number has
no app, so handoff there is manual (Phase 4 admin).

2026-11-24: owner chose **coexistence** with an existing number. Blocker found in Meta's
"Onboard WhatsApp Business app users" and Embedded Signup implementation docs: "You must already
be a Solution Partner or Tech Provider." Onboarding runs only through Embedded Signup (JS SDK,
`featureType: 'whatsapp_business_app_onboarding'`), followed within 24 h by
`POST /{phone-number-id}/smb_app_data` for `smb_app_state_sync` and `history`, plus
`POST /{waba-id}/subscribed_apps`; `/register` must not be called. Self-onboarding by a plain
business app is not documented. Paths: (a) become a Tech Provider (business verification + app
review), (b) a BSP that offers coexistence, (c) fall back to a dedicated number. **Pending owner.**

## D9. WhatsApp quota (2026-11-24, Phase 3)

Meta pricing page (updated for 1 Oct 2026): service replies inside the 24 h window are now paid
per message after **1,000 free service messages per number per month**; without a payment method
they stop being delivered. We count every reply in `v2_ai_usage` (`<YYYY-MM>`, `wa_replies`),
log `wa.quota_warning` at 80% and 100%, and at the limit:
`WA_OVER_LIMIT=stop` (default: AI goes quiet, the owner answers manually, no surprise bill) or
`continue` (keep replying, Meta charges). No proactive or template messages in this version.

## D11. Admin auth (leaning)

Reuse Supabase Auth + `v2_admins` instead of a separate `ADMIN_EMAILS` allowlist (Phase 4).

## Risk notes recorded during Phase 1

- **R2 (data use):** the Gemini pricing page states free-tier prompts and responses are "used to
  improve our products". The web widget must say so, and the bot must not ask for sensitive data.
