# Buddy friend chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Tanglish friend chat at /buddy that saves spends and meals straight away (with Undo), runs a get-to-know-me interview, remembers facts the owner can see and delete, and reads replies aloud.

**Architecture:** One `/api/buddy` route runs AI SDK 6 `streamText` through the Vercel AI Gateway with four server tools (`save_spend`, `save_meal`, `remember`, `interview_progress`). Tools call the app's existing save paths (`insertSpends`, `logFood`), so the model never writes rows or numbers itself. Messages, memories and interview/read-aloud state live in three new RLS-protected tables; the client uses `useChat` and sends only the newest message.

**Tech Stack:** Next.js 16 App Router, React 19, AI SDK `ai@6.0.271` + `@ai-sdk/react`, Supabase (RLS), vitest, playwright-core e2e, Capacitor 8 (`@capacitor-community/text-to-speech@8.0.2`).

**Spec:** `docs/superpowers/specs/2027-01-02-buddy-friend-chat-design.md`

## Global Constraints

- Read `node_modules/ai/docs/` (esp. `04-ai-sdk-ui/03-chatbot-tool-usage.mdx`, `03-chatbot-message-persistence.mdx`, `03-ai-sdk-core/55-testing.mdx`) and `node_modules/next/dist/docs/` before writing code; do not rely on memory.
- AI only through the gateway: `aiConfigured` / `MODELS` in `src/lib/config.ts`. Add `MODELS.buddy = process.env.AI_MODEL_BUDDY ?? <an OpenAI chat model id listed by the gateway>`; verify the id against the gateway model list, do not guess.
- No API key in code, client bundles, the APK, commits or chat.
- Money in integer paise; spends only via `insertSpends` (`src/lib/spends/record.ts`). Meals only via `logFood` (`src/lib/actions/food.ts`); calories never come from the model.
- Memories: English sentences, 1–200 chars. Message text max 1000 chars.
- RLS on every new table: `to authenticated`, `(select auth.uid()) = user_id`; update policies have `with check`.
- Tone rule in every prompt: Tanglish in English letters, short, warm, never shame/lecture/moralise.
- Single-user app: no sign-up paths. UI: white + dark purple tokens, Poppins, minimal text (`docs/DESIGN.md`).
- Migrations created with `npx supabase migration new`, renamed if needed so the timestamp sorts after `20270102130000`; push with `npx supabase db push --remote --dry-run` then `--remote --yes`.

## Review Focus

- Mixed message "lunch ku 2 dosa, 80 rupees" → one meal AND one spend saved, two cards. (Task 4 mock-model test.)
- Undo pressed twice, or after a reload → second press says "Already removed", no error, totals unchanged. (Task 5 test.)
- Food not in the database / no matching serving ("konjam sadham") → nothing saved, Buddy asks one question. (Task 3 test.)
- AI not configured or gateway error → calm one-line message, typed text kept, rest of app unaffected. (Task 4 test.)
- Fitness switched off → meal not saved, spend still saved. (Task 3 test.)

---

### Task 1: Buddy tables

**Files:**
- Create: `supabase/migrations/<ts>_buddy.sql`
- Test: `tests/rls/buddy.rls.test.ts` (runs under `npm run test:rls`)

**Interfaces:**
- Produces tables:
  - `buddy_messages(id text pk, user_id uuid fk auth.users on delete cascade, role text check in ('user','assistant'), parts jsonb not null, created_at timestamptz default now())`, index `(user_id, created_at)`. `id` is the AI SDK UIMessage id.
  - `buddy_memories(id uuid pk default gen_random_uuid(), user_id, fact text check char_length(btrim(fact)) between 1 and 200, source text check in ('interview','chat'), created_at)`.
  - `buddy_state(user_id uuid pk, interview_status text not null default 'not_started' check in ('not_started','in_progress','paused','done'), interview_topics_done text[] not null default '{}', read_aloud boolean not null default false, updated_at timestamptz default now())` with the existing `private.touch_updated_at()` trigger.
  - Policies: select/insert/delete on all three; update on `buddy_messages` and `buddy_state`. Grants to `authenticated`.

- [ ] **Step 1:** Write `buddy.rls.test.ts` following the existing `tests/rls/` pattern: user A inserts one row in each table; user B's select returns 0 rows; B's insert with `user_id = A` fails; B's update/delete affects 0 rows.
- [ ] **Step 2:** Run `npm run test:rls -- buddy` → FAIL (relations missing).
- [ ] **Step 3:** Write the migration; dry-run, then push.
- [ ] **Step 4:** Run `npm run test:rls -- buddy` → PASS.
- [ ] **Step 5:** Commit migration + test.

### Task 2: Pure Buddy engine

**Files:**
- Create: `src/lib/engines/buddy.ts`
- Test: `tests/buddy-engine.test.ts`

**Interfaces:**
- Produces:
  - `INTERVIEW_TOPICS = ['routine','food','money','health','talking'] as const; type InterviewTopic`
  - `type InterviewStatus = 'not_started'|'in_progress'|'paused'|'done'`
  - `nextInterviewState(cur: {status: InterviewStatus; done: InterviewTopic[]}, ev: {type:'start'}|{type:'topic_done'; topic: InterviewTopic}|{type:'pause'}): {status; done}` — `topic_done` adds once; all five done → `'done'`; `pause` only from `in_progress`; `start` from `not_started|paused` → `in_progress`; `done` is terminal.
  - `rupeesToPaise(r: number): number | null` — null for ≤0, NaN, > 1e9 rupees; rounds to whole paise.
  - `normaliseFact(s: string): string` (trim, collapse spaces, first letter upper, cap 200) and `isDuplicateFact(fact: string, existing: string[]): boolean` (case/space/trailing-full-stop insensitive).
  - `resolveDay(word: 'today'|'yesterday'|undefined, todayIso: string): string`.

- [ ] **Step 1:** Tests: `rupeesToPaise(300) === 30000`, `(12.5) === 1250`, `(0)`/`(-5)`/`(NaN)` → null; `isDuplicateFact('Salary comes on the 5th.', ['salary comes  on the 5th'])` true; interview: start→in_progress, topic_done ×5 → done, duplicate topic_done counted once, pause from not_started unchanged; `resolveDay('yesterday','2027-01-01') === '2026-12-31'`.
- [ ] **Step 2:** `npx vitest run tests/buddy-engine.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit.

### Task 3: Buddy tools and context

**Files:**
- Modify: `src/lib/actions/food.ts` — `LogResult` ok branch gains `logId: string` (insert `.select('id').single()`).
- Create: `src/lib/buddy/tools.ts`, `src/lib/buddy/context.ts`
- Test: `tests/buddy-tools.test.ts`, `tests/buddy-context.test.ts`

**Interfaces:**
- Consumes: Task 2 engine; `insertSpends`, `logFood`, `requireCategoryEnabled`, `search_foods` RPC, `food_servings`.
- Produces:
  - `buddyTools(deps: { supabase; userId: string; todayIso: string; logFood?: typeof logFood })` → AI SDK `ToolSet` with:
    - `save_spend` input `{ amountRupees: number; topic?: string (≤40); category?: SpendCategory; note?: string; day?: 'today'|'yesterday' }` → output `{ kind:'spend'; ok:true; spendId; label; amountPaise } | { kind:'spend'; ok:false; error }`. Topic given → category `'other'`.
    - `save_meal` input `{ food: string; count?: number; grams?: number; meal?: Meal; day?: 'today'|'yesterday' }` → `{ kind:'meal'; ok:true; logId; description; kcal } | { kind:'meal'; ok:false; needsClarification?: string; error? }`. Resolution: top `search_foods(q, 1)` hit; grams → `{grams}`; count → first `food_servings` row for that food (ordered by unit_label) as `{serving:{unitLabel,count}}`; neither → `needsClarification` naming the food and its unit labels. No hit → `needsClarification: "I couldn't find <food> — what is it made of?"`. Fitness off → `ok:false, error:'fitness_off'`.
    - `remember` input `{ fact: string }` → `{ kind:'memory'; saved: boolean }` (skips duplicates of existing facts; source `'chat'` or `'interview'` passed in deps).
    - `interview_progress` input `{ event: 'start'|'topic_done'|'pause'; topic?: InterviewTopic }` → new state, persisted to `buddy_state`.
  - `buildBuddySystem(ctx: BuddyContext): string` and `loadBuddyContext(supabase, userId): Promise<BuddyContext>` where `BuddyContext = { name; nowLocal: string; timezone; profileLines: string[]; ownWords: {question;answer}[]; memories: string[] (≤150 newest); todaySpentPaise; todayKcal: number|null; recentTopics: string[]; interview: {status; done} }`.
  - System prompt contains: the tone rule verbatim from Global Constraints; "never state calorie numbers except those returned by save_meal"; "save a spend or meal immediately with the tool, then confirm in a few words"; "use remember only for lasting facts about the person, never for a spend or meal"; interview instructions when status is `not_started|in_progress` (one question at a time, skip topics in `done` and anything already in profile/ownWords/memories, call `interview_progress`); when `paused`, offer once to continue. Medical: gentle, suggest a doctor for anything serious.

- [ ] **Step 1:** Tool tests with a hand-rolled fake Supabase client (pattern: see existing tests that fake `from()`): spend ₹300 topic Petrol → `insertSpends` row `{amount_paise:30000, category:'other', topic:'Petrol'}`; `amountRupees: 0` → ok:false, nothing inserted; meal "dosa" count 2 → `logFood` called with `{serving:{unitLabel:<first label>, count:2}}`; meal with no count/grams → `needsClarification`, `logFood` not called; unknown food → `needsClarification`; fitness off → `error:'fitness_off'`; remember duplicate → `saved:false`.
- [ ] **Step 2:** Context test: `buildBuddySystem` includes "never", the owner's name, each memory, and the interview block only for `not_started|in_progress`.
- [ ] **Step 3:** Run both → FAIL. Implement. Run → PASS. Also `npx vitest run tests/food*` stays green after the `logId` change.
- [ ] **Step 4:** Commit.

### Task 4: `/api/buddy` route

**Files:**
- Modify: `src/lib/config.ts` (add `MODELS.buddy`)
- Create: `src/lib/buddy/model.ts`, `src/app/api/buddy/route.ts`
- Test: `tests/buddy-route.test.ts`

**Interfaces:**
- Produces: `POST /api/buddy` body `{ message: UIMessage }` (client sends only the newest). Loads stored messages (last 60) + new one, `streamText({ model: buddyModel(), system, messages: await convertToModelMessages(all), tools, stopWhen: stepCountIs(5), maxOutputTokens: 600 })`, returns `toUIMessageStreamResponse({ originalMessages, generateMessageId, onFinish })`; `onFinish` upserts the user message and the response message into `buddy_messages`. Responses: 401 signed out; 503 `{error:'ai_unavailable'}` when `!aiConfigured`; 400 bad body / text > 1000 chars.
- `buddyModel(): LanguageModel` — returns `MODELS.buddy` string; when `process.env.BUDDY_MOCK === '1'` and `NODE_ENV !== 'production'`, returns a `MockLanguageModelV3` scripted from the last user text: contains "petrol" → `save_spend {amountRupees:<first number>, topic:'Petrol'}`; contains "dosa" → `save_meal {food:'dosa', count:<number before dosa>}`; both words → both calls; "remember " prefix → `remember`; else plain text "Seri!".

- [ ] **Step 1:** Route tests with `BUDDY_MOCK=1` and mocked Supabase/auth (pattern: `tests/coach-route-degradation.test.ts`): signed out → 401; `aiConfigured` false → 503 and no DB call; 1001-char text → 400; "lunch ku 2 dosa, 80 rupees petrol" → stream contains one `save_spend` and one `save_meal` tool result and `onFinish` stores 2 messages.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Commit.

### Task 5: Buddy server actions

**Files:**
- Create: `src/lib/actions/buddy.ts`
- Test: `tests/buddy-actions.test.ts`

**Interfaces:**
- Produces (all `'use server'`, signed-in user only):
  - `undoBuddySave(input: { messageId: string; toolCallId: string }): Promise<{ ok: true; message: 'Removed' | 'Already removed' } | { ok: false; error: string }>` — finds the tool part in the stored message, calls `deleteSpend(spendId)` or `deleteFoodLog(logId)`, then sets `undone: true` on that part's output. Second call → `'Already removed'`.
  - `clearBuddyChat(): Promise<{ ok: boolean }>` — deletes `buddy_messages` only.
  - `deleteBuddyMemory(id: string): Promise<{ ok: boolean }>`
  - `setReadAloud(on: boolean): Promise<{ ok: boolean }>` (upsert `buddy_state`).
  - All revalidate `/buddy` (and `/buddy/memory`, `/money`, `/food` where relevant).

- [ ] **Step 1:** Tests with fake client: undo spend calls `deleteSpend` once and marks `undone`; second undo → `'Already removed'`, no delete call; unknown toolCallId → ok:false; `clearBuddyChat` never touches `buddy_memories`.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS. Commit.

### Task 6: Chat screen and menu entry

**Files:**
- Create: `src/app/(app)/buddy/page.tsx`, `src/components/buddy/buddy-chat.tsx`, `src/components/buddy/saved-card.tsx`, `src/lib/data/buddy.ts`
- Modify: `src/components/app-nav.tsx` (Buddy item after Home in BottomNav and Sidebar, `MessageCircleHeart` icon), `src/lib/engines/categories.ts` (`BOTTOM_NAV_PRIMARY_COUNT` 3 → 2 so the bar stays at five), `tests/bottom-nav-split.test.ts` (expect 2).

**Interfaces:**
- Consumes: Task 4 route, Task 5 actions, `MicButton` + `appendDictation`, Task 7 `speak()`.
- Produces: `getBuddyPage(): Promise<{ messages: UIMessage[]; readAloud: boolean; interviewStatus; aiReady: boolean }>`.
- UI: `useChat({ id:'buddy', messages: initial, transport: new DefaultChatTransport({ api:'/api/buddy', prepareSendMessagesRequest: ({messages}) => ({ body: { message: messages.at(-1) } }) }) })`. Header: "Buddy" + menu (What Buddy knows → `/buddy/memory`, "Read replies aloud" switch, "Clear chat" with inline confirm). Bubbles: user right dark purple, Buddy left white (see spec mock). Tool parts with ok output render `SavedCard` (`✎ <label> ₹<amount>` or `🍽 <description> ~<kcal> kcal`, Undo → "Removed"). Each Buddy text has a 🔊 button. Input: textarea (maxLength 1000) + `MicButton` + Send; on error show "I couldn't reply just now — try again" and keep the text. `aiReady` false → one line "Buddy needs the AI key set up" and no input. First visit with `interviewStatus === 'not_started'` and no messages → auto-send a hidden-from-history kickoff `"[start]"` so Buddy opens the interview (route treats `[start]` as the start event and does not store it).

- [ ] **Step 1:** Update `tests/bottom-nav-split.test.ts` → run → FAIL; change the constant → PASS.
- [ ] **Step 2:** Build the page and components; `npx tsc --noEmit` exit 0; eslint clean on changed files.
- [ ] **Step 3:** Commit.

### Task 7: Read aloud

**Files:**
- Create: `src/lib/voice/speak.ts`
- Modify: `package.json` (`@capacitor-community/text-to-speech@8.0.2`, exact)
- Test: `tests/voice-speak.test.ts`

**Interfaces:**
- Produces: `speakable(text: string): string` (strips markdown/emoji, cap 600 chars) and `speak(text: string): Promise<void>` / `stopSpeaking(): void` — native → lazily imported `TextToSpeech.speak({ text, lang:'en-IN', rate: 1.0 })`; browser → `speechSynthesis` with an `en-IN` voice if available. `BuddyChat` calls `speak` for each finished reply when `readAloud` is on.

- [ ] **Step 1:** Test `speakable('**Seri!** Saved it 👍')` → `'Seri! Saved it'`; long text capped at 600.
- [ ] **Step 2:** FAIL → implement → PASS. Install plugin; `npx -y -p node@22 -- node node_modules/@capacitor/cli/bin/capacitor sync android`. Commit.

### Task 8: What Buddy knows page

**Files:**
- Create: `src/app/(app)/buddy/memory/page.tsx`, `src/components/buddy/memory-list.tsx`

**Interfaces:**
- Consumes: `deleteBuddyMemory`. Lists `buddy_memories` newest first: fact + "From the interview"/"From chat" + ✕ (aria-label `Forget: <fact>`), optimistic removal. Empty state: "Nothing yet. Chat with Buddy and it will learn." Back link to /buddy.

- [ ] **Step 1:** Build; tsc exit 0; eslint clean. Commit.

### Task 9: End-to-end check and device build

**Files:**
- Create: `scripts/e2e/buddy.mjs`

- [ ] **Step 1:** Script (pattern: `scripts/e2e/spend-topic.mjs`, dev server started with `BUDDY_MOCK=1 npx next dev -p 3123`), throwaway user with fitness on:
  - PASS "interview opens on first visit" (a Buddy message appears without typing).
  - Send "petrol ku 300 potten" → `spends` row topic Petrol 30000; card visible; click Undo → row gone, card reads "Removed"; reload → still "Removed".
  - Send "2 dosa" → `food_logs` row, card shows kcal from the DB row.
  - Send "remember veg on tuesday" → appears on /buddy/memory; ✕ removes it from DB.
  - "Clear chat" → `buddy_messages` empty, `buddy_memories` unchanged.
  - Second throwaway user cannot select the first user's `buddy_messages`/`buddy_memories` via the publishable key.
  - Users deleted in `finally`.
- [ ] **Step 2:** Run → all PASS. Full `npx vitest run` green. Stop dev server (kill PID on 3123), `rm -rf .next/dev/types`.
- [ ] **Step 3:** Rebuild APK (`./gradlew.bat assembleDebug` with Java 21, IPv4 opts), copy to `C:\Users\sajee\Downloads\MyBuddy.apk`.
- [ ] **Step 4:** Commit, push to master; confirm `/buddy` returns 307 (login) on the live site.
- [ ] **Step 5:** Give the owner the Vercel AI Gateway bring-your-own-key steps for the OpenAI key; after they confirm, one live chat check ("petrol ku 10 potten", then Undo).
