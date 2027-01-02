// End-to-end check of Buddy with the pretend model (dev server started with
// BUDDY_MOCK=1): the interview opens itself, a spend and a meal are saved with
// Undo, a memory shows on its page and can be forgotten, Clear chat keeps
// memories, and another user can read none of it. Throwaway users deleted.
//
// Usage: BUDDY_MOCK=1 npx next dev -p 3123, then
//        node --env-file=.env.local scripts/e2e/buddy.mjs http://localhost:3123
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { WebSocket } from 'ws';
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = WebSocket;

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.env.SHOTS ?? '.';
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const mk = async (tag) => {
  const email = `rls-e2e-${tag}-${Date.now()}@example.test`, password = `Test-${Math.random().toString(36).slice(2, 12)}!9`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return { id: data.user.id, email, password };
};
const until = async (fn, ms = 20000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 400)); }
};
const a = await mk('buddy-a'), b = await mk('buddy-b');
let browser;
try {
  await admin.from('user_categories').insert({ user_id: a.id, category_key: 'fitness', enabled: true, enabled_at: new Date().toISOString() }).throwOnError();
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#username', a.email); await page.fill('#password', a.password); await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding-name/, { timeout: 90000 });
  await page.fill('#displayName', 'Sajee'); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/onboarding-name'), { timeout: 90000 });

  check('Buddy is in the bottom menu', await page.getByRole('link', { name: 'Buddy', exact: true }).first().isVisible());
  await page.goto(`${BASE}/buddy`, { waitUntil: 'networkidle', timeout: 120000 });
  const chat = page.getByRole('list', { name: 'Chat with Buddy' });
  await chat.getByText('Vanakkam').waitFor({ timeout: 60000 });
  check('interview opens on first visit', true);
  const state = await until(async () => (await admin.from('buddy_state').select('interview_status').eq('user_id', a.id).maybeSingle()).data);
  check('interview marked as started', state?.interview_status === 'in_progress', JSON.stringify(state));
  check('kickoff message is not shown', !(await chat.innerText()).includes('[start]'));

  const say = async (text) => {
    await page.getByLabel('Message Buddy').fill(text);
    await page.getByRole('button', { name: 'Send' }).click();
    await page.waitForFunction(() => !document.querySelector('button[aria-label="Send"] .animate-spin'), null, { timeout: 60000 });
  };

  await say('petrol ku 300 potten');
  const spend = await until(async () => (await admin.from('spends').select('id, amount_paise, topic').eq('user_id', a.id)).data?.[0]);
  check('spend saved as Petrol ₹300', spend?.topic === 'Petrol' && Number(spend?.amount_paise) === 30000, JSON.stringify(spend));
  const undo = page.getByRole('button', { name: 'Undo Petrol' });
  check('card with Undo shows', await undo.isVisible());
  await page.screenshot({ path: `${OUT}/buddy-chat.png` });
  await undo.click();
  await page.getByText('Removed').first().waitFor({ timeout: 20000 });
  const gone = await until(async () => ((await admin.from('spends').select('id').eq('user_id', a.id)).data ?? []).length === 0);
  check('Undo removes the spend', gone);
  await page.reload({ waitUntil: 'networkidle' });
  check('card still says Removed after reload', (await chat.innerText()).includes('Removed') && !(await page.getByRole('button', { name: 'Undo Petrol' }).count()));

  await say('lunch ku 2 dosa');
  const meal = await until(async () => (await admin.from('food_logs').select('id, kcal, description').eq('user_id', a.id)).data?.[0]);
  check('meal saved with calories from the database', !!meal && Number(meal.kcal) > 0, JSON.stringify(meal));
  if (meal) check('meal card shows the database calories', (await chat.innerText()).includes(`~${Math.round(Number(meal.kcal))} kcal`));

  await say('remember veg on tuesday');
  const mem = await until(async () => (await admin.from('buddy_memories').select('id, fact, source').eq('user_id', a.id)).data?.[0]);
  check('memory saved from the interview', mem?.fact === 'Veg on tuesday' && mem?.source === 'interview', JSON.stringify(mem));

  // Another user sees none of it.
  const bc = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await bc.auth.signInWithPassword({ email: b.email, password: b.password });
  const { data: seenMsgs } = await bc.from('buddy_messages').select('id').eq('user_id', a.id);
  const { data: seenMem } = await bc.from('buddy_memories').select('id').eq('user_id', a.id);
  check('another user cannot read the chat or memories', (seenMsgs ?? []).length === 0 && (seenMem ?? []).length === 0);

  await page.goto(`${BASE}/buddy/memory`, { waitUntil: 'networkidle' });
  check('memory page lists it', await page.getByText('Veg on tuesday').isVisible());
  await page.screenshot({ path: `${OUT}/buddy-memory.png` });

  // Clear chat keeps memories.
  await page.goto(`${BASE}/buddy`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Buddy menu' }).click();
  await page.getByRole('button', { name: 'Clear chat' }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  const cleared = await until(async () => ((await admin.from('buddy_messages').select('id').eq('user_id', a.id)).data ?? []).length === 0);
  const kept = ((await admin.from('buddy_memories').select('id').eq('user_id', a.id)).data ?? []).length;
  check('Clear chat empties the chat and keeps memories', cleared && kept === 1);

  await page.goto(`${BASE}/buddy/memory`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Forget: Veg on tuesday' }).click();
  const forgot = await until(async () => ((await admin.from('buddy_memories').select('id').eq('user_id', a.id)).data ?? []).length === 0);
  check('✕ makes Buddy forget', forgot);
} catch (e) {
  check('run completed', false, e.message.split('\n')[0]);
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(a.id); await admin.auth.admin.deleteUser(b.id);
  console.log('throwaway users deleted');
}
process.exit(results.every(Boolean) ? 0 : 1);
