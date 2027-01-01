// End-to-end check of the daily checklist: add items through the page, tick
// one, see the Dashboard reminder for an unticked overdue item, and confirm
// RLS stops another user ticking someone else's item. Throwaway users are
// deleted at the end, pass or fail.
//
// Usage: node --env-file=.env.local scripts/e2e/checklist.mjs [baseUrl]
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
const a = await mk('cl-a'), b = await mk('cl-b');
let browser;
try {
  await admin.from('profiles').update({ timezone: 'Asia/Kolkata' }).eq('user_id', a.id);
  await admin.from('user_categories').insert({ user_id: a.id, category_key: 'checklist', enabled: true, enabled_at: new Date().toISOString() }).throwOnError();

  browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#username', a.email); await page.fill('#password', a.password); await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding-name/, { timeout: 90000 });
  await page.fill('#displayName', 'Sajee'); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/onboarding-name'), { timeout: 90000 });

  await page.goto(`${BASE}/checklist`, { waitUntil: 'networkidle', timeout: 120000 });
  check('checklist page opens (no 404)', (await page.title()).startsWith('Checklist'));

  const add = async (label, time) => {
    if (!(await page.locator('#c-label').count())) await page.getByRole('button', { name: 'Add an item' }).click();
    await page.fill('#c-label', label);
    if (time) { await page.getByLabel("Remind me if it's not done").check(); await page.fill('#c-time', time); }
    await page.getByRole('button', { name: 'Add it' }).click();
    await page.getByRole('checkbox', { name: label }).waitFor({ timeout: 30000 });
  };
  await add('Walk 30 minutes', '00:01');
  await add('Drink 3 litres water', '00:02');
  await add('Read 10 minutes', null);
  const { data: items } = await admin.from('checklist_items').select('id, label, remind_at').eq('user_id', a.id);
  check('three items saved, two with a reminder time', items.length === 3 && items.filter((i) => i.remind_at).length === 2);

  await page.getByRole('checkbox', { name: 'Walk 30 minutes' }).click();
  let ticks = [];
  for (let i = 0; i < 20 && ticks.length === 0; i++) { await page.waitForTimeout(500); ({ data: ticks } = await admin.from('checklist_ticks').select('item_id, day').eq('user_id', a.id)); ticks ??= []; }
  check('ticking saves a row for today', ticks.length === 1);
  await page.reload({ waitUntil: 'networkidle' });
  check('tick survives a reload', (await page.getByRole('checkbox', { name: 'Walk 30 minutes' }).getAttribute('aria-checked')) === 'true');
  check('progress shows 1/3', (await page.locator('body').innerText()).includes('1/3'));
  await page.screenshot({ path: `${OUT}/cl-page.png`, fullPage: true });

  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle', timeout: 120000 });
  const due = page.getByRole('region', { name: 'Checklist reminders' });
  const dueText = (await due.count()) ? await due.innerText() : '';
  check('dashboard reminds about the unticked overdue item only', dueText.includes('Drink 3 litres water') && !dueText.includes('Walk 30') && !dueText.includes('Read 10'), dueText.replace(/\n/g, ' | '));
  check('dashboard tile shows progress', (await page.locator('body').innerText()).includes('1 of 3 done today'));
  await page.screenshot({ path: `${OUT}/cl-dashboard.png`, fullPage: true });

  // RLS: user B signs in via the API and tries to tick and read A's item.
  const bc = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  await bc.auth.signInWithPassword({ email: b.email, password: b.password });
  const victim = items.find((i) => i.label.startsWith('Drink'));
  const { error: insErr } = await bc.from('checklist_ticks').insert({ item_id: victim.id, user_id: b.id, day: '2027-01-01' });
  check('another user cannot tick my item', !!insErr, insErr?.message);
  const { data: seen } = await bc.from('checklist_items').select('id').eq('user_id', a.id);
  check('another user cannot see my items', (seen ?? []).length === 0);
} catch (e) {
  check('run completed', false, e.message.split('\n')[0]);
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(a.id); await admin.auth.admin.deleteUser(b.id);
  console.log('throwaway users deleted');
}
process.exit(results.every(Boolean) ? 0 : 1);
