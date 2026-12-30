import type { Metadata, Viewport } from 'next';
import { Figtree, Fraunces } from 'next/font/google';
import './globals.css';

/**
 * Two families, two jobs. See docs/DESIGN.md.
 *
 * Fraunces, a soft serif, sets titles, section headings and the one hero
 * number on a screen. Figtree sets everything else, with tabular figures for
 * data. Both are variable fonts, so each is a single file, self-hosted by
 * next/font and subset to Latin.
 */
const body = Figtree({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  axes: ['SOFT', 'WONK', 'opsz'],
});

export const metadata: Metadata = {
  title: 'FitCoach',
  description:
    'A fat-loss coach built around your food, your budget and the time you actually have.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#141117' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:px-4 focus:py-2 focus:shadow-lg"
          style={{ background: 'var(--surface)', color: 'var(--fg)' }}
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
