'use client';

import Link from 'next/link';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { Lang } from '@/lib/i18n';
import { BIT_SVG, signalBit } from '@/lib/mascot/svg';
import type { ChatText } from './Chat';

type Msg = { role: 'user' | 'assistant'; content: string };
type Status = 'ok' | 'fallback' | 'human' | 'limited' | 'blocked' | 'error';

const STORE = 'allend-chat';
const KEEP = 30;

type Saved = { sessionId: string; messages: Msg[]; blocked?: boolean };

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '') as Saved;
    if (s.sessionId && Array.isArray(s.messages)) return s;
  } catch {}
  return { sessionId: crypto.randomUUID(), messages: [] };
}

function save(s: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...s, messages: s.messages.slice(-KEEP) }));
  } catch {}
}

/** One line: **bold** and [links](/path or https://…). Anything else stays plain text. */
function Inline({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  return text.split(/(\*\*.+?\*\*|\[[^\]]+\]\([^)\s]+\)|\*[^*\s][^*]*\*)/g).map((part, k) => {
    const bold = /^\*\*(.+)\*\*$/.exec(part);
    if (bold) return <strong key={k}><Inline text={bold[1]} onNavigate={onNavigate} /></strong>;
    const em = /^\*([^*]+)\*$/.exec(part);
    if (em) return <em key={k}>{em[1]}</em>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      // Site paths navigate in place (and close the panel on phones); only https links leave the site.
      if (href.startsWith('/') && !href.startsWith('//')) return <Link key={k} href={href} onClick={onNavigate}>{label}</Link>;
      if (href.startsWith('https://')) return <a key={k} href={href} target="_blank" rel="noopener noreferrer">{label}</a>;
      return label;
    }
    return part;
  });
}

/** Tiny safe formatter: paragraphs, line breaks, **bold** and links. React escapes everything else. */
function Rich({ text, onNavigate = () => {} }: { text: string; onNavigate?: () => void }) {
  return text.split(/\n{2,}/).map((para, i) => (
    <p key={i}>
      {para.split('\n').map((line, j) => (
        <Fragment key={j}>
          {j > 0 && <br />}
          <Inline text={line.replace(/^\s*[*-]\s+/, '• ')} onNavigate={onNavigate} />
        </Fragment>
      ))}
    </p>
  ));
}

export default function ChatPanel({ lang, text, open, onClose }: { lang: Lang; text: ChatText; open: boolean; onClose: () => void }) {
  const [state, setState] = useState<Saved>(() => ({ sessionId: '', messages: [] }));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setState(load()), []);
  useEffect(() => {
    if (state.sessionId) save(state);
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [state, busy]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  async function send(message: string) {
    message = message.trim();
    if (!message || busy || state.blocked || !state.sessionId) return;
    setDraft('');
    setBusy(true);
    signalBit('thinking');
    setState((s) => ({ ...s, messages: [...s.messages, { role: 'user', content: message }] }));

    let status: Status = 'error';
    let reply = text.errors.server;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: state.sessionId, message, lang }),
      });
      const data = (await res.json()) as { status: Status; reply?: string };
      status = data.status;
      reply = data.reply || reply;
    } catch {}

    setState((s) => ({ ...s, blocked: status === 'blocked' || s.blocked, messages: [...s.messages, { role: 'assistant', content: reply }] }));
    setBusy(false);
    signalBit(status === 'ok' || status === 'human' ? 'replied' : status === 'blocked' || status === 'limited' ? 'blocked' : 'error');
  }

  // On phones the panel covers the page, so following a link closes it.
  const closeOnPhone = () => { if (window.matchMedia('(max-width: 560px)').matches) onClose(); };
  const reset = () => setState({ sessionId: crypto.randomUUID(), messages: [] });

  return (
    <section id="chat-panel" className="chat" data-open={open || undefined} aria-label={text.title} aria-hidden={!open} inert={!open}>
      <header className="chat-head">
        <span className={`bit bit-avatar ${state.blocked ? 'mood-annoyed' : busy ? 'mood-curious think' : 'mood-happy'}`} dangerouslySetInnerHTML={{ __html: BIT_SVG }} />
        <div className="chat-who">
          <strong>{text.title}</strong>
          <span>{text.subtitle}</span>
        </div>
        {state.messages.length > 0 && !state.blocked && (
          <button type="button" className="chat-link" onClick={reset} disabled={busy}>{text.reset}</button>
        )}
        <button type="button" className="chat-close" aria-label={text.close} onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      <div className="chat-log" ref={log} aria-live="polite">
        <div className="chat-msg bot"><Rich text={text.hello} /></div>
        {state.messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role === 'user' ? 'me' : 'bot'}`}><Rich text={m.content} onNavigate={closeOnPhone} /></div>
        ))}
        {busy && <div className="chat-msg bot chat-typing" aria-label={text.typing}><i /><i /><i /></div>}
        {state.messages.length === 0 && (
          <div className="chat-starters">
            {text.starters.map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}
          </div>
        )}
      </div>

      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <textarea
          ref={input} rows={1} maxLength={1000} value={draft} placeholder={text.placeholder} aria-label={text.placeholder}
          disabled={state.blocked} onChange={(e) => { setDraft(e.target.value); signalBit('typing'); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft); } }}
        />
        <button type="submit" aria-label={text.send} disabled={busy || state.blocked || !draft.trim()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
        </button>
      </form>

      <footer className="chat-foot">
        <p>{text.privacy}</p>
        <Link href="/contact" onClick={onClose}>{text.direct} →</Link>
      </footer>
    </section>
  );
}
