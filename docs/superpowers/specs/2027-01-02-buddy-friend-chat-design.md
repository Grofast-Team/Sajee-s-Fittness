# Buddy — the friend chat

Date: 2027-01-02. Status: design, awaiting the owner's approval.

## Why

My Buddy is a personal app for one person. The owner wants it to feel like a
gentle best friend for health and money, not a form-filling tracker. Talking is
easier than tapping through screens, so the friend is a chat: type or speak in
Tanglish, get a warm short reply, and have the boring recording done for you.

The single rule above everything else: **Buddy never makes the owner feel bad.**
No scolding about money or food, no guilt, no "you went over". Facts stated
kindly, always with a next step.

## Goals

1. A **Buddy** chat screen, one tap away in the bottom menu.
2. Type or use the existing 🎤 mic. Buddy replies in Tanglish written in English
   letters, warm and short.
3. **Spends are saved straight away.** "petrol ku 300 potten" → ₹300 saved under
   the topic "Petrol". A card in the chat shows what was saved, with **Undo**.
4. **Meals are saved straight away.** "2 dosa saaptaen" → logged to the food
   diary with calories from the food database (never invented by the AI). If
   the amount is unclear ("konjam sadham"), Buddy asks one short question
   first, then saves. Same card + Undo.
5. **A get-to-know-me interview** the first time Buddy is opened: one long
   conversational interview (the owner chose this over spreading it out). It
   can be paused any time and resumes where it stopped.
6. **Buddy remembers.** Facts from the interview and from everyday chat are
   kept, and fed back into every conversation.
7. **"What Buddy knows about me"** page listing every remembered fact, each
   deletable in one tap.
8. **Read aloud**: a 🔊 button on each reply, plus an "always read replies
   aloud" switch, default off.
9. Chat history is kept and scrollable, with **Clear chat**. Clearing the chat
   does not touch memories.

## Non-goals (this version)

- Credit cards, bank accounts, cash/UPI "paid with" — the next project. Buddy
  will learn to catch "HDFC card la 300" once that exists.
- Phone push notifications, Buddy messaging first.
- OpenAI speech-to-text. The free phone mic is used for now.
- Meal prep, budgets with Plan B.
- Replies in Tamil script.

## Anti-goals (failure even if it "works")

- Any shaming or judgemental wording about spending, food, weight or missed days.
- The AI inventing calories or nutrition numbers.
- Saving something without a visible card and Undo.
- Remembering something the owner cannot see or delete.
- The API key reaching the browser or the Android app.
- Sign-up, multi-user, or anything that weakens the single-user lock.

## Constraints

- Next.js 16 App Router, React 19, Supabase with RLS, Vercel. AI SDK `ai@6`
  (installed 6.0.271); read `node_modules/ai/docs/` and
  `node_modules/next/dist/docs/` before writing code, not memory.
- AI goes through the **Vercel AI Gateway** already wired in `src/lib/config.ts`
  (`aiConfigured`, `MODELS`). The owner's **OpenAI key is added to the gateway
  as bring-your-own-key in the Vercel dashboard** — never in code, env files
  committed to git, or chat. Add `MODELS.buddy` from `AI_MODEL_BUDDY`, default
  an OpenAI chat model the gateway lists at build time (check the list; do not
  guess an id).
- Money stays in integer paise. Spends go through `insertSpends`
  (`src/lib/spends/record.ts`) with `topic` support; food through the same
  resolution path as `logFood` (`src/lib/actions/food.ts`), so a chat-saved
  meal is identical to a hand-logged one.
- Dark purple on white, Poppins, minimal text (`docs/DESIGN.md`).
- Works inside the Android Capacitor shell (remote URL) and in Chrome.

## Approaches considered

1. **One chat model with tools — chosen.** `streamText` with tools
   `save_spend`, `save_meal`, `remember`. Natural conversation; handles mixed
   messages ("lunch ku 2 dosa, 80 rupees" → one meal + one spend); the
   interview is just a mode of the same chat. Tools call existing, tested save
   code, so the AI never writes to the database directly and never produces
   nutrition numbers.
2. Classify then code (the current `/api/coach` pattern). More predictable but
   robotic; mixed and chatty messages fall through. Rejected for feel.
3. Browser calls OpenAI directly. Rejected: exposes the key.

## Design

### Screens

- **/buddy** — chat. Messages stream in. Under the input: 🎤 mic (existing
  `MicButton`) and Send. Each Buddy reply has 🔊. Saved-item cards render
  inside the reply:
  ```
  ✎ Petrol   ₹300            [Undo]
  🍽 2 × dosa  ~260 kcal       [Undo]
  ```
  After Undo the card reads "Removed" and stays in the history.
  Header menu: "What Buddy knows", "Read replies aloud" switch, "Clear chat".
- **/buddy/memory** — "What Buddy knows about me": list of facts, newest first,
  each with ✕. Empty state: one line.
- **Bottom menu**: Buddy gets a primary slot next to Home (it is always on, not
  a switchable category).

### The interview

- Starts automatically the first time /buddy opens (interview status
  `not_started`). Buddy greets and explains in one line that it wants to know
  the owner, and that "later" pauses it.
- Covers these topics, one question at a time, skipping anything already known
  from the Fitness setup (`profiles`, `profiles.own_words`) or memory:
  daily routine (wake, sleep, work hours); food (usual meals by time, likes,
  dislikes, cooking vs eating out, veg days); money (salary day, fixed monthly
  costs, what they want money-wise, what worries them); activity and health;
  how they like to be talked to, and what they never want Buddy to say.
  About 20–25 questions total.
- Each answer becomes one or more memories (`source = 'interview'`).
- "later" / "stop" / "naaliku" pauses it (status `paused`, topics done kept).
  Next visit Buddy offers to continue. When all topics are done, status
  `done` and Buddy says so once.
- Spends or meals mentioned during the interview are still saved.

### Memory

- Facts are short sentences in English ("Veg on Tuesdays and Saturdays",
  "Salary comes on the 5th"). Max 200 chars each.
- Written only through the `remember` tool. The prompt tells the model to save
  durable facts about the person, not one-off events (a spend is not a memory).
- Before saving, a near-duplicate (case/space-insensitive equal text) is
  skipped. Updating a fact = model saves the new one; the page lets the owner
  delete the old. (Smarter merging is left for later.)
- Every request includes: all memories (cap ~150, newest first), the profile
  basics, own-words answers, today's date and time in the profile timezone
  (default Asia/Kolkata), today's spends total and food total, recent spend
  topics.

### Tools (server-side, all scoped to the signed-in user)

- `save_spend({ amountRupees, topic?, category?, note?, spentOn? })` →
  converts to paise once, `insertSpends`. Use `topic` for the person's own
  words ("Petrol"), `category` only when it clearly maps. Returns
  `{ spendId, label, amountPaise }` for the card.
- `save_meal({ food, count?, grams?, meal? })` → search foods with the existing
  `search_foods` RPC and resolve the portion exactly as `logFood` does. If no
  match or the portion is unclear, returns `{ needsClarification, question }`
  and nothing is saved; Buddy asks. Returns `{ logId, description, kcal }`.
- `remember({ fact })` → insert into `buddy_memories`.
- Undo is a server action per card (`deleteSpend` exists; food uses
  `deleteFoodLog`), not a tool.
- Limits per request: max 5 tool steps, bounded output tokens.

### Data (new migration, RLS on, owner-only policies with `to authenticated`
and `(select auth.uid()) = user_id`, update policies with `with check`)

- `buddy_messages(id, user_id, role 'user'|'assistant', content text,
  parts jsonb — tool results for cards incl. undone flag, created_at)`.
- `buddy_memories(id, user_id, fact text 1–200, source 'interview'|'chat',
  created_at)`.
- `buddy_state(user_id pk, interview_status 'not_started'|'in_progress'|
  'paused'|'done', interview_topics_done text[], read_aloud bool default
  false, updated_at)`.

### Voice

- In: existing `MicButton` / `dictate()` (phone recogniser in the app, Web
  Speech in Chrome, en-IN).
- Out: `speechSynthesis` with an en-IN voice in Chrome. The Android WebView's
  `speechSynthesis` is unreliable, so inside the app use a Capacitor TTS
  plugin (e.g. `@capacitor-community/text-to-speech`, version matching
  Capacitor 8 — verify), lazily imported like the health bridge. Requires a
  new APK.

### Tone (system prompt essentials)

Tanglish in English letters, short, warm, like a close friend. Never shame,
lecture or moralise. When a spend or meal is saved, confirm in a few words.
If asked about money or food limits, state facts kindly with one helpful next
step. Never state calorie numbers except those returned by `save_meal`. Medical
questions: gentle, suggest a doctor for anything serious (reuse the safety
wording in `src/lib/coach/safety-responses.ts` where it fits).

### When AI is not available

If `aiConfigured` is false or the gateway errors, /buddy shows one calm line:
"Buddy needs the AI key set up" (owner) — and the rest of the app keeps
working. Errors mid-chat show "I couldn't reply just now — try again" without
losing the typed message.

## Testing

- Unit: rupees→paise in the spend tool, memory dedupe, interview state
  transitions, prompt context builder.
- Tool handlers tested with a mocked Supabase client.
- e2e (throwaway user, `scripts/e2e/buddy.mjs`) with a stubbed model
  (AI SDK mock provider) so it runs without spending money: spend saved + Undo
  removes it; meal saved with DB calories; memory appears on the page and
  deletes; interview pause/resume; RLS — another user cannot read messages or
  memories.
- One manual live check with the real key after the owner adds it.

## Calls made by the designer (check these)

- Buddy in the bottom menu, always on.
- Read-aloud default off.
- Clearing chat keeps memories.
- Memories are English sentences even when the chat is Tanglish (easier to
  read and edit on the memory page).
- Duplicate memories: exact-match skip only for now.
- Interview topics list above; ~20–25 questions.
- `save_meal` only works when the Fitness section is on (the food diary lives
  there); otherwise Buddy says "turn on Fitness to log food" and saves nothing.
  Spends always save.
- Interview answers become memories only; they never change Fitness setup
  values (weight, targets). Changing those stays on the setup screen.
- "nethu" / "yesterday" etc. map to `spentOn` / the meal date; default today.

## Left to the builder

Exact model id (from the gateway list), streaming UI details, message
pagination, TTS plugin version, prompt wording within the tone rules.
