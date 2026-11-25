'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { Lang } from '@/lib/i18n';
import { signalBit } from '@/lib/mascot/svg';

export type ChatText = {
  open: string; close: string; title: string; subtitle: string; hello: string; starters: string[];
  greet: string; greetCta: string; dismiss: string;
  placeholder: string; send: string; typing: string; privacy: string; direct: string; reset: string;
  errors: { server: string };
};

// The panel (and its logic) only downloads the first time the visitor opens the chat.
const ChatPanel = dynamic(() => import('./ChatPanel'), { ssr: false });

const GREETED = 'bit-greeted';
const GREET_AFTER = 5000;
const GREET_FOR = 14000;

export function Chat({ lang, text }: { lang: Lang; text: ChatText }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [greeting, setGreeting] = useState(false);

  // Bit says hello once per browser session, a few seconds after the first page loads.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(GREETED)) return;
    } catch {
      return;
    }
    const show = window.setTimeout(() => {
      try { sessionStorage.setItem(GREETED, '1'); } catch { /* ignore */ }
      setGreeting(true);
      signalBit('greet');
    }, GREET_AFTER);
    return () => clearTimeout(show);
  }, []);

  useEffect(() => {
    if (!greeting) return;
    const hide = window.setTimeout(() => setGreeting(false), GREET_FOR);
    return () => clearTimeout(hide);
  }, [greeting]);

  const setChat = (next: boolean) => {
    setLoaded(true);
    setGreeting(false);
    setOpen(next);
    signalBit(next ? 'open' : 'close');
  };

  return (
    <>
      {loaded && <ChatPanel lang={lang} text={text} open={open} onClose={() => setChat(false)} />}
      {greeting && !open && (
        <div className="chat-hello" role="status">
          <button type="button" className="chat-hello-x" aria-label={text.dismiss} onClick={() => setGreeting(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
          </button>
          <p>{text.greet}</p>
          <button type="button" className="chat-hello-cta" onClick={() => setChat(true)}>{text.greetCta} →</button>
        </div>
      )}
      <button type="button" className="chat-fab" data-open={open || undefined} aria-expanded={open} aria-controls="chat-panel" aria-label={open ? text.close : text.open} onClick={() => setChat(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="i-chat"><path d="M4 5h16v11H9l-5 4z" /></svg>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="i-x"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </>
  );
}
