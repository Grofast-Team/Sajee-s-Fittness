# Design direction

## The thesis

This product's one distinctive belief is **honest measurement**. It refuses to
invent a calorie count from a photo. It shows a range when it does not know. It
says "too early to tell" rather than drawing a trend line through noise. It
separates what was *weighed* from what was *guessed*.

The interface has a second job alongside that one: it has to feel like a **calm
personal coach**, not a bodybuilding app and not a clinical dashboard. The
audience is a beginner who does not know nutrition, using a cheap Android phone
while cooking or walking. Everything below serves those two things together —
the design stays quiet so that the one moment of uncertainty stands out.

## Palette

A white page and one accent: a deep royal purple. The app is light only — white and purple whatever the phone's setting (user's choice, 2027-01-01). No pale lavender surfaces: the top bar, sidebar, login header and buttons are deep purple; pages and cards are white with a purple border (user's choice, 2027-01-01, "white + strong dark purple").
It carries progress, navigation and the primary action. Amber carries doubt,
and nothing else may use it.

| Token | Value | Role |
| --- | --- | --- |
| `--primary` | `#3D1163` | primary actions, progress, active navigation, links |
| `--primary-dark` | `#2A0A47` | text on light purple, hover |
| `--primary-light` | `#EFE5FA` | active nav background, empty progress track |
| `--bg` | `#FFFFFF` | the page |
| `--panel` | `#FFFFFF` | sections: white cards with a purple border (`--primary-border`) |
| `--surface` | `#FFFFFF` | controls inside sections (inputs, outline buttons) |
| `--accent-surface` | `#3D1163` | the one bold surface per screen (Today's ring) |
| `--fg` / `--fg-muted` / `--fg-subtle` | `#1F1A24` / `#665D6D` / `#8C8392` | text |
| `--signal` | `#B45309` | **estimated** — moderate confidence, a range, a photo guess |
| `--confirm` | `#047857` | **measured** — weighed, completed, target met |
| `--alarm` | `#DC2626` | invalid input, failed save, safety limits, destructive actions |

Sections are separated by a tint and whitespace, not by borders and shadows:
a page of identical outlined cards with grey shadows is the template look this
replaced. Inside `.on-accent` the tokens are redefined, so the ring, text and
button on the bold surface invert without any component knowing.

Chart series colours are unchanged and validated separately; see globals.css.

There is no dark mode. It was removed on 2027-01-01 at the user's request so
the app is white and purple everywhere; `color-scheme: light` and a white
`themeColor` keep a phone set to dark from restyling it.

## Signature: the range-aware ring

Progress rings are the default answer for a wellness app, and an ordinary ring
cannot express uncertainty — it forces a single position where the truth is a
range.

This one can:

- A **measured** value closes as a solid blue arc with a rounded cap.
- An **estimated** value draws as a translucent amber band spanning the range we
  actually believe, with no cap — because a cap implies a value landed there.

That is the product's argument made visual: the app shows you the width of what
it does not know. `Rail` carries the same distinction laid flat, for places
where rings would crowd — four targets on a narrow phone, or a secondary metric
beside a primary one.

Rings are used sparingly. One per screen, at hero size; everything else is a
rail. A dashboard of six competing rings communicates less than one.

## Type

Two families with clearly different jobs.

| Role | Treatment | Why |
| --- | --- | --- |
| Display | Fraunces, weight 450, soft axis 60 | Page titles, section headings and the one hero number: the calm, considered voice of a coach |
| Body | Figtree, 15–16px | Legible on a cheap Android screen, and not the default Inter |
| Data | Figtree with `tabular-nums`; hero numbers in Fraunces | Tabular figures stop columns twitching as digits change |

Both are variable fonts, self-hosted by next/font and subset to Latin, so the
cost is two files. Section labels are **sentence case**, not tracked-out
capitals. Buttons are pills; inputs keep a 12px radius.

## Layout and responsiveness

One application with responsive layouts, never a separate mobile and desktop
build. The same components and the same data adapt to the viewport.

| Width | Shape |
| --- | --- |
| < 768px | Compact header, one column, bottom navigation |
| 768–1023px | Compact header, two-column grids, bottom navigation |
| ≥ 1024px | Fixed 248px sidebar, multi-column content, no bottom bar |

The sidebar and the bottom bar are never on screen together — two navigations
competing is how a responsive app ends up feeling like two apps stitched
together. Content stops at 1280px so text does not stretch into an unreadable
line on a 1920px monitor. Page gutters step 16 / 24 / 32px with the viewport.

Desktop is not the phone layout with wider cards. On Today, the day's decisions
take the left column and the slower-moving picture — weight, hydration, sleep —
takes the right. Coach keeps a single centred column at every width, because it
is a conversation and chat stretched to 1200px is unreadable.

## Restraint

One bold element: the ring. Everything around it stays quiet — thin borders,
barely-there shadows, no gradients, no decorative animation. Radius steps with
importance rather than being one value everywhere: 10px controls, 16px cards,
20px feature cards.

Motion is limited to progress settling on load and state changes at 180–260ms,
and everything is disabled under `prefers-reduced-motion`.

## Rules that are not negotiable

- **Never communicate with colour alone.** Confidence is labelled in words
  ("Weighed", "Estimated"); alerts pair an icon with text.
- **Never invent a number.** Missing stays missing — "not recorded", with the
  action to fix it.
- **Never ship a dead control.** A button that looks pressable and does nothing
  is worse than a sentence saying the feature is not built yet.
- **44px minimum touch target.** This gets used one-handed, walking.
- **Labels are real elements, never placeholders.** A placeholder disappears the
  moment someone starts typing, which is exactly when a beginner still needs it.
- **No shame.** A missed target is a distance still to cover, never a failure.
