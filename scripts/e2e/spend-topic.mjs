// End-to-end check of "Your own" spend topics: save ₹300 as "Petrol", see it
// in the list and breakdown, and reuse it with one tap. Throwaway user deleted.
//
// Usage: node --env-file=.env.local scripts/e2e/spend-topic.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { WebSocket } from 'ws';
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = WebSocket;

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.env.SHOTS ?? '.';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const email = `rls-e2e-topic-${Date.now()}@example.test`, password = `Test-${Math.random().toString(36).slice(2, 12)}!9`;
const { data: made, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;
const uid = made.user.id;
let browser;
const rows = async () => (await admin.from('spends').select('amount_paise, category, topic').eq('user_id', uid).order('created_at')).data ?? [];
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#username', email); await page.fill('#password', password); await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding-name/, { timeout: 90000 });
  await page.fill('#displayName', 'Sajee'); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/onboarding-name'), { timeout: 90000 });

  await page.goto(`${BASE}/money`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#spend-amount', '300');
  await page.getByRole('button', { name: 'Your own' }).click();
  await page.getByLabel('Your own topic').fill('Petrol');
  await page.screenshot({ path: `${OUT}/topic-entry.png`, fullPage: true });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('₹300 recorded.').waitFor({ timeout: 30000 });
  let r = await rows();
  check('saved as Petrol under Other', r.length === 1 && r[0].topic === 'Petrol' && r[0].category === 'other' && Number(r[0].amount_paise) === 30000, JSON.stringify(r));

  await page.reload({ waitUntil: 'networkidle' });
  const body = await page.locator('body').innerText();
  check('list and breakdown say Petrol', (body.match(/Petrol/g) ?? []).length >= 3, `${(body.match(/Petrol/g) ?? []).length} mentions`);
  const reuse = page.getByRole('button', { name: 'Petrol', exact: true });
  check('Petrol is now a one-tap button', await reuse.isVisible());

  await page.fill('#spend-amount', '150');
  await reuse.click();
  await page.getByText('₹150 recorded.').waitFor({ timeout: 30000 });
  r = await rows();
  check('one tap saves another Petrol spend', r.length === 2 && r[1].topic === 'Petrol');
  await page.reload({ waitUntil: 'networkidle' });
  const after = await page.locator('body').innerText();
  check('breakdown adds them into one Petrol line', after.includes('₹450'));
  check('need-or-want list says Petrol, not Other', !/Other ₹/.test(after) && /Petrol ₹300/.test(after.replace(/\s+/g, ' ')));
  await page.screenshot({ path: `${OUT}/topic-money.png`, fullPage: true });
} catch (e) {
  check('run completed', false, e.message.split('\n')[0]);
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(uid);
  console.log('throwaway user deleted');
}
process.exit(results.every(Boolean) ? 0 : 1);
