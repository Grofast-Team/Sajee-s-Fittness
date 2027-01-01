import type { MetadataRoute } from 'next';

/**
 * Makes the site installable: with this, Chrome on Android offers to install
 * My Buddy as an app (its own icon, full screen, no address bar), and
 * src/components/install-prompt.tsx turns that offer into a button.
 * Icons come from scripts/make-icons.mjs.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'My Buddy',
    short_name: 'My Buddy',
    description: 'Your food, fitness, money and day, in one private app.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#2a0a47',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
