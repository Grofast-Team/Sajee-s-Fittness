import type { Metadata, Viewport } from 'next';
import { Poppins } from 'next/font/google';
import './globals.css';

/**
 * One family: Poppins, for everything (user's choice, 2027-01-01). Headings
 * use a heavier weight than body text. Poppins is not a variable font, so the
 * weights the app uses are loaded explicitly; next/font self-hosts them,
 * subset to Latin. Both CSS variables point at it so existing styles keep
 * working.
 */
const body = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});
const display = Poppins({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'My Buddy',
  description:
    'A fat-loss coach built around your food, your budget and the time you actually have.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Light only: the app is white and purple whatever the phone's setting.
  themeColor: '#2a0a47',
  colorScheme: 'light',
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
