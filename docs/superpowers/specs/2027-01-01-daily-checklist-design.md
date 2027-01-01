# Daily checklist — short design (2027-01-01)

**Why:** the Checklist category existed in Profile but had no page (404). The
user wants a daily habit checklist with reminders.

**Decided by the user:** a *daily* checklist: the same items every day, ticks
clear each morning, with a streak. Each item may have its own reminder time,
and it reminds only while that item is still unticked.

**Approaches considered:** daily checklist (picked), one-off to-do list,
both on one page. Reminder: a time per item (picked), one evening nudge, or both.

**Design**
- Tables: `checklist_items` (label, optional `remind_at`, `position`) and
  `checklist_ticks` (item, local date). Owner-only RLS on both; a tick's
  item must belong to the same user.
- `/checklist`: today's progress (n / total), streak, tick list, add form
  (label and optional time), delete.
- Reminders: no cron. The Dashboard works out which items are past their time
  and unticked today (user's timezone) and shows them at the top with a tick
  button. A time on an item that is already ticked never nags.
- Streak: consecutive days, ending today (if complete) or yesterday, where
  every item that existed that day was ticked.
- Out of scope: phone push notifications (separate, planned work); editing
  an item (delete and re-add).
