// End-to-end check of "Something else" in the Fitness setup: answer one
// option question in your own words, finish setup, and confirm the words
// land in profiles.own_words with the question beside them. The throwaway
// user is deleted at the end.
//
// Usage: node --env-file=.env.local scripts/e2e/own-words.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { WebSocket } from 'ws';
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = WebSocket;

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.env.SHOTS ?? '.';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };

const email = `rls-e2e-ow-${Date.now()}@example.test`, password = `Test-${Math.random().toString(36).slice(2, 12)}!9`;
const { data: c, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;
const id = c.user.id;
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#username', email); await page.fill('#password', password); await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding-name/, { timeout: 90000 });
  await page.fill('#displayName', 'Sajee'); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/onboarding-name'), { timeout: 90000 });

  await page.goto(`${BASE}/onboarding`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#name', 'Sajee'); await page.fill('#age', '30');
  await page.getByRole('button', { name: 'Male', exact: true }).click();
  await page.fill('#heightCm', '172'); await page.fill('#weightKg', '88');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Walk forward until the diet question shows, answering it in own words.
  let found = false;
  for (let i = 0; i < 12 && !found; i++) {
    const box = page.locator('label[for="diet"]');
    if (await box.count()) {
      const group = box.locator('xpath=..');
      await group.getByRole('button', { name: 'Something else' }).click();
      await page.getByLabel(/in your own words/).first().fill('Veg on Tuesdays and Saturdays, chicken other days');
      found = true;
      await page.screenshot({ path: `${OUT}/ow-diet.png` });
      break;
    }
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  check('diet question offers "Something else" with a text box', found);

  for (let i = 0; i < 12; i++) {
    if (await page.getByRole('button', { name: 'Build my plan' }).count()) break;
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await page.getByRole('button', { name: 'Build my plan' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForURL(/\/today/, { timeout: 90000 });
  check('setup saves and opens Today', true);

  const { data: prof } = await admin.from('profiles').select('own_words').eq('user_id', id).single();
  const d = prof?.own_words?.diet;
  check('own words saved with the question', !!d && d.answer.includes('Tuesdays') && d.question.length > 5, JSON.stringify(prof?.own_words));
} catch (e) {
  check('run completed', false, e.message.split('\n')[0]);
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(id);
  console.log('throwaway user deleted');
}
process.exit(results.every(Boolean) ? 0 : 1);
