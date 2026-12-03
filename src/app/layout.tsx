import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { getLang } from '@/lib/lang';
import '@/styles/site.css';

// Self-hosted variable fonts (latin subset from Google Fonts, OFL). Fetching them from Google
// at build time failed intermittently on Vercel, so the files live in the repo.
const sans = localFont({
  src: './fonts/schibsted-grotesk-latin.woff2',
  weight: '400 800',
  variable: '--font-sans',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'Arial', 'sans-serif'],
});
const mono = localFont({
  src: './fonts/jetbrains-mono-latin.woff2',
  weight: '400 500',
  variable: '--font-mono',
  fallback: ['ui-monospace', 'Consolas', 'monospace'],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: { default: 'ALLEND | Anur Mustakim, Fullstack Web Developer', template: '%s | ALLEND' },
  description: 'Fullstack web developer: HRIS, ERP, sistem manajemen servis, dan platform jurnal.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F1EEE6' },
    { media: '(prefers-color-scheme: dark)', color: '#12110D' },
  ],
};

// Runs before paint: marks JS as available and applies the saved or system theme.
const BOOT = `(function(){var d=document.documentElement,t;d.classList.add('js');try{t=localStorage.getItem('theme')}catch(e){}d.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
