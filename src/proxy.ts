import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

/**
 * Request proxy: refreshes the Supabase auth session and gates the app routes.
 *
 * Named `proxy` rather than `middleware` — Next.js 16 renamed the convention
 * and warns on the old one.
 *
 * `getUser()` is used rather than `getSession()` deliberately: `getSession()`
 * reads the cookie without verifying it, so it can be spoofed. `getUser()`
 * validates the token against the auth server, which is the difference between
 * a real check and a decorative one.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Without Supabase configured the app runs in sample mode, so there is no
  // session to refresh and nothing to protect.
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // API routes are excluded from the redirect. They authenticate themselves and
  // return JSON status codes; bouncing them to /login would hand a `fetch()` a
  // 307 and an HTML page, which silently breaks every client error path.
  const isApi = path.startsWith('/api/');

  const isPublic =
    isApi ||
    path.startsWith('/login') ||
    path.startsWith('/auth') ||
    path === '/welcome' ||
    path === '/' ||
    path.startsWith('/_next');

  if (!user && !isPublic) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('next', path);
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Everything except static assets, image files and the web app
     * manifest - matching those would add an auth round-trip to every icon
     * request, and a manifest redirected to /login makes the app
     * uninstallable.
     */
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
