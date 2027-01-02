// End-to-end check of voice typing: a fake speech engine "says" a sentence and
// the words must land in the checklist box. Throwaway user deleted at the end.
//
// Usage: node --env-file=.env.local scripts/e2e/voice.mjs [baseUrl]
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { WebSocket } from 'ws';
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = WebSocket;

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.env.SHOTS ?? '.';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const email = `rls-e2e-voice-${Date.now()}@example.test`, password = `Test-${Math.random().toString(36).slice(2, 12)}!9`;
const { data: made, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;
const uid = made.user.id;
let browser;
try {
  await admin.from('user_categories').insert({ user_id: uid, category_key: 'checklist', enabled: true, enabled_at: new Date().toISOString() }).throwOnError();
  browser = await chromium.launch({ channel: 'chrome' });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  // Fake Web Speech engine: hears "drink 3 litres water" in Indian English.
  await ctx.addInitScript(() => {
    window.__heardLang = null;
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() {
        window.__heardLang = this.lang;
        setTimeout(() => this.onresult?.({ results: [[{ transcript: 'drink 3 litres water' }]] }), 300);
        setTimeout(() => this.onend?.(), 350);
      }
      stop() {}
    };
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#username', email); await page.fill('#password', password); await page.click('button[type="submit"]');
  await page.waitForURL(/\/onboarding-name/, { timeout: 90000 });
  await page.fill('#displayName', 'Sajee'); await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/onboarding-name'), { timeout: 90000 });

  await page.goto(`${BASE}/checklist`, { waitUntil: 'networkidle', timeout: 120000 });
  if (!(await page.locator('#c-label').count())) await page.getByRole('button', { name: 'Add an item' }).click();
  const mic = page.getByRole('button', { name: 'Speak instead of typing' });
  check('mic button shows next to the box', await mic.isVisible());
  await page.fill('#c-label', 'Morning:');
  await mic.click();
  await page.waitForFunction(() => document.querySelector('#c-label')?.value.includes('water'), null, { timeout: 10000 });
  const val = await page.inputValue('#c-label');
  check('spoken words are added after typed words', val === 'Morning: drink 3 litres water', val);
  check('listens in Indian English', (await page.evaluate(() => window.__heardLang)) === 'en-IN');
  await page.screenshot({ path: `${OUT}/voice-checklist.png` });
  await page.getByRole('button', { name: 'Add it' }).click();
  await page.getByRole('checkbox', { name: 'Morning: drink 3 litres water' }).waitFor({ timeout: 30000 });
  check('spoken item saves', true);
} catch (e) {
  check('run completed', false, e.message.split('\n')[0]);
} finally {
  await browser?.close();
  await admin.auth.admin.deleteUser(uid);
  console.log('throwaway user deleted');
}
process.exit(results.every(Boolean) ? 0 : 1);
