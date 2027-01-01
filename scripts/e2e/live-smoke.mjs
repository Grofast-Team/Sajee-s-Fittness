// Smoke check that a deployment is really talking to its Supabase project:
// sign in through the login page, pass the name step, open Today, log a glass
// of water, and confirm the row landed in the database. Uses a throwaway
// @example.test user that is deleted at the end, pass or fail.
//
// Usage (from the project root):
//   node --env-file=.env.local scripts/e2e/live-smoke.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { WebSocket } from 'ws';

if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = WebSocket;

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.env.SHOTS ?? '.';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const email = `rls-e2e-smoke-${Date.now()}@example.test`;
const password = `Test-${Math.random().toString(36).slice(2, 12)}!9`;
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const { data: created, error: createError } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
});
if (createError) throw createError;
const userId = created.user.id;

let browser;
try {
  const { data: profile } = await admin.from('profiles').select('user_id').eq('user_id', userId).maybeSingle();
  check('signup trigger created a profile row', !!profile);

  await admin.from('plans').insert({
    user_id: userId, bmr_kcal: 1500, tdee_kcal: 2000, activity: 'light', energy_target_kcal: 1700,
    energy_floor_kcal: 1400, protein_g: 100, fat_g: 55, carb_g: 200, fibre_g: 25, step_target: 7000,
  }).throwOnError();
  await admin.from('user_categories').insert({
    user_id: userId, category_key: 'fitness', enabled: true, enabled_at: new Date().toISOString(),
  }).throwOnError();

  browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.fill('#username', email);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding-name/, { timeout: 60_000 });
  check('login accepted and a new user is sent to the name step', true);

  await page.fill('#displayName', 'Smoke Test');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/onboarding-name'), { timeout: 60_000 });
  check('name step saved and let the user into the app', true, new URL(page.url()).pathname);

  await page.goto(`${BASE}/today`, { waitUntil: 'networkidle', timeout: 90_000 });
  const text = await page.locator('body').innerText();
  check('Today is not in sample mode', !/sample/i.test(text));

  await page.getByRole('button', { name: 'Add a glass (250 ml)' }).click();
  let rows = [];
  for (let i = 0; i < 20 && rows.length === 0; i += 1) {
    await page.waitForTimeout(500);
    ({ data: rows } = await admin.from('water_logs').select('ml').eq('user_id', userId));
    rows ??= [];
  }
  check('a glass of water reached water_logs', rows.length === 1 && rows[0].ml === 250);
  await page.screenshot({ path: `${OUT}/live-smoke-today.png`, fullPage: true });
} catch (error) {
  check('run completed', false, error.message.split('\n')[0]);
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await page.screenshot({ path: `${OUT}/live-smoke-failure.png`, fullPage: true });
    console.log(`  at ${page.url()}\n  page says: ${(await page.locator('body').innerText()).slice(0, 400)}`);
  }
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(userId);
}

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
