-- v2 AI assistant: conversations, messages, anti-spam and usage counters.
-- Run after the earlier v2 migrations.
--
-- Access model
--   * No anon access at all. The chat API and the WhatsApp webhook run on the server with the
--     service-role key (bypasses RLS); visitors cannot call these tables or functions directly,
--     so nobody can, say, inflate the spam counter of someone else's number.
--   * Admins (v2_is_admin()) can read everything and manage blocks from /admin.

-- ---------------------------------------------------------------------------
-- Conversations & messages
-- ---------------------------------------------------------------------------

create table public.v2_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('web', 'whatsapp')),
  external_id text not null check (char_length(external_id) <= 128),  -- WA number (E.164) or hashed web session
  status text not null default 'ai' check (status in ('ai', 'human')),
  lang text check (lang in ('id', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (channel, external_id)
);
create index v2_ai_conversations_recent_idx on public.v2_ai_conversations (last_message_at desc);

create trigger v2_ai_conversations_touch before update on public.v2_ai_conversations
  for each row execute function public.v2_touch_updated_at();

create table public.v2_ai_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.v2_ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'owner')),
  content text not null check (char_length(content) <= 4000),
  provider text,                       -- provider/model that answered (assistant turns)
  external_msg_id text unique,         -- WhatsApp wamid, for dedup
  created_at timestamptz not null default now()
);
create index v2_ai_messages_conversation_idx on public.v2_ai_messages (conversation_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Anti-spam
-- ---------------------------------------------------------------------------

create table public.v2_ai_blocked (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('web', 'whatsapp')),
  identifier text not null check (char_length(identifier) <= 128),
  reason text not null default 'spam' check (reason in ('spam', 'manual')),
  message_count integer,
  blocked_at timestamptz not null default now(),
  notified boolean not null default false,   -- contact already told it is blocked
  unblocked_at timestamptz,                  -- null = still blocked
  unblocked_by text,                         -- admin email
  note text check (char_length(note) <= 500)
);
create unique index v2_ai_blocked_active_idx on public.v2_ai_blocked (channel, identifier) where unblocked_at is null;
create index v2_ai_blocked_recent_idx on public.v2_ai_blocked (blocked_at desc);

create table public.v2_ai_events (
  id bigint generated always as identity primary key,
  channel text not null,
  identifier text not null,
  created_at timestamptz not null default now()
);
create index v2_ai_events_lookup_idx on public.v2_ai_events (channel, identifier, created_at desc);

-- ---------------------------------------------------------------------------
-- Usage counters (LLM per provider per day, WhatsApp replies per month)
-- ---------------------------------------------------------------------------

create table public.v2_ai_usage (
  period text not null,   -- '2026-11' or '2026-11-24'
  key text not null,      -- 'llm:gemini-flash-lite' | 'wa_replies'
  count integer not null default 0,
  primary key (period, key)
);

-- ---------------------------------------------------------------------------
-- Functions (service role only)
-- ---------------------------------------------------------------------------

-- Atomic gate, run before any LLM call.
--   Returns 'blocked'      contact already blocked (nothing recorded)
--           'just_blocked' this message crossed the limit; the contact is now blocked
--           'limited'      over the limit but p_block = false (soft rate limit, e.g. per IP)
--           'ok'           go ahead
-- An advisory lock per (channel, identifier) serialises parallel requests, so bursts can't
-- slip past the limit.
create function public.v2_ai_gate(
  p_channel text,
  p_identifier text,
  p_max integer,
  p_window_minutes integer,
  p_block boolean default true
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_channel || ':' || p_identifier, 0));

  if exists (
    select 1 from public.v2_ai_blocked
    where channel = p_channel and identifier = p_identifier and unblocked_at is null
  ) then
    return 'blocked';
  end if;

  insert into public.v2_ai_events (channel, identifier) values (p_channel, p_identifier);

  select count(*) into v_count from public.v2_ai_events
  where channel = p_channel and identifier = p_identifier
    and created_at > now() - make_interval(mins => p_window_minutes);

  if v_count <= p_max then
    return 'ok';
  end if;

  if not p_block then
    return 'limited';
  end if;

  insert into public.v2_ai_blocked (channel, identifier, reason, message_count)
  values (p_channel, p_identifier, 'spam', v_count)
  on conflict do nothing;
  return 'just_blocked';
end;
$$;

-- Increment a usage counter and return the new value.
create function public.v2_ai_usage_bump(p_period text, p_key text)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.v2_ai_usage (period, key, count) values (p_period, p_key, 1)
  on conflict (period, key) do update set count = public.v2_ai_usage.count + 1
  returning count;
$$;

revoke all on function public.v2_ai_gate from public, anon, authenticated;
revoke all on function public.v2_ai_usage_bump from public, anon, authenticated;
grant execute on function public.v2_ai_gate to service_role;
grant execute on function public.v2_ai_usage_bump to service_role;

-- ---------------------------------------------------------------------------
-- Row level security: admins only (the service role bypasses RLS)
-- ---------------------------------------------------------------------------

alter table public.v2_ai_conversations enable row level security;
alter table public.v2_ai_messages enable row level security;
alter table public.v2_ai_blocked enable row level security;
alter table public.v2_ai_events enable row level security;
alter table public.v2_ai_usage enable row level security;

create policy "admin all" on public.v2_ai_conversations for all to authenticated using (public.v2_is_admin()) with check (public.v2_is_admin());
create policy "admin all" on public.v2_ai_messages for all to authenticated using (public.v2_is_admin()) with check (public.v2_is_admin());
create policy "admin all" on public.v2_ai_blocked for all to authenticated using (public.v2_is_admin()) with check (public.v2_is_admin());
create policy "admin all" on public.v2_ai_events for all to authenticated using (public.v2_is_admin()) with check (public.v2_is_admin());
create policy "admin read" on public.v2_ai_usage for select to authenticated using (public.v2_is_admin());
