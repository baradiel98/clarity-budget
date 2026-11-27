# Clarity design language

Phase 10A (2026-11-27). One design system, defined in `packages/design-system/src/tokens.ts` and used by both apps
(web through the generated `apps/web/src/styles/tokens.css`, native through `type`, `fontSize` and the colour schemes).
This page records the rules; the tokens are the source of truth.

## Principles

1. **Readability first.** Nothing below 13 px. A figure is never smaller than the label beside it.
2. **One headline per screen.** Safe to Spend on Home is the only hero figure; everything else steps down.
3. **Craft over decoration.** No gradients on content, no coloured glows, no decorative icons, no illustrations.
   Personality comes from type, spacing, alignment and how things move.
4. **Fewer containers.** Cards are a hairline border on the surface colour, without a resting shadow. Shadows belong
   to floating layers only (dialogs, sheets, menus, toasts, the phone tab bar).
5. **Restrained colour.** One blue accent for actions and selection. Green and red only for money in and out or
   shortfalls; orange only for estimates and warnings. Text greys carry the hierarchy.
6. **Qualifications stay visible.** Financial caveats (estimates, pending, not included, currency notes) are never
   removed to make a screen look cleaner.

## Type

| Role | Size / line (px) | Weight | Token |
|---|---|---|---|
| Hero (Safe to Spend) | 48 / 52 wide, 44 / 48 phones (≤ 600 px) and native | 600 | `--fs-hero`, `--fs-hero-compact` |
| Display (single metrics, e.g. Balance on a date) | 34 / 40 | 600 | `--fs-xxl` |
| Page title | 26 / 32 | 600 | `--fs-title` |
| Key secondary figure | 24 / 30 | 600 | `--fs-xl` |
| Section and card title | 18 / 24 | 600 | `--fs-lg` |
| Body, list primary text, amounts in lists | 16 / 24 | 400–600 | `--fs-md` |
| Secondary and explanatory text, figure labels, buttons | 14 / 20 | 400–500 (buttons 600) | `--fs-sm` |
| Captions, table headers, chart axes, badges | 13 / 18 | 500–600 | `--fs-xs` |

Weights are 400, 500 and 600 only. Every amount uses tabular figures (`.money`, `.num`). Body line height is the ratio
1.5, so inherited text keeps proportional spacing.

## Colour

Text greys, checked against every background token (bg, bgElevated, surface, surfaceMuted, surfacePressed):

| | Light | Dark |
|---|---|---|
| Primary text | #12263F (12.5–15.3:1) | #EEF3FB (12.4–17.2:1) |
| Secondary | #3A4A60 (7.4–9.0:1) | #B8C3D5 (7.8–10.8:1) |
| Tertiary (meta, hints) | **#4E5C71** (5.6–6.8:1; was #5E6C80, 4.9:1 on bg) | **#9AA7BC** (5.7–7.9:1; was #8593A9) |

`packages/design-system/test/tokens.test.ts` keeps every text grey ≥ 5.5:1 on every background and the three greys
in strictly decreasing order.

## Space and proportion

- 24 px between cards on a page; 32 px between the page heading and its content.
- Cards: 24 px padding (20 px at ≤ 900 px), radius 10.
- List rows at least 56 px tall; table cells 12 px vertical padding.
- Controls: buttons 36 px (small 32, large 44), radius 6; inputs 44 px on touch widths.

## Components (shared classes)

| Component | Rule |
|---|---|
| `.card`, `.card-title` | Hairline border, no resting shadow; 18/24 title; a standalone title keeps 12 px before content |
| `.overline`, `.fig .k`, `.summary .k`, `.totals .k` | Figure labels 14 px weight 500 in the secondary grey (no tiny bold labels) |
| `.fig .v`, `.summary .v` | Key figures 24/30 |
| `.list-row`, `.tx-main` | 56 px minimum, 16 px primary text, 14 px meta; a pressed state |
| `table.data` | 13 px headers in the secondary grey; group rows 14 px; a total row (`tr.group.total`) 16 px |
| `.hint`, `.callout` | 14/20 |
| `.budget-row` | What is left leads (16 px, 600 on phones); the budget input is a quiet filled field until hovered or focused |
| `.empty` | The empty-state title reads as a section title (18 px) |
| `.btn-primary` | Solid accent, no coloured glow |

## Motion

Purpose: motion explains a change (something appeared, moved, was saved), never decorates.

| Token | ms | Use |
|---|---|---|
| `--motion-instant` | 80 | Press feedback (`:active`) |
| `--motion-fast` | 140 | Hover, focus, small state changes, every exit |
| `--motion-base` | 220 | Page change, sections appearing, disclosures, a changed value |
| `--motion-slow` | 320 | Dialogs and sheets |
| `--motion-chart` | 700 | A chart drawing in once |
| `--motion-stagger` | 45 | Between sections; no section waits more than 135 ms |

Easing: `--ease` (state changes), `--ease-out` (entrances), `--ease-in` (exits). No bounce, loops, parallax, scroll- or
cursor-driven effects.

Rules:
- **Figures** animate only when their value changes, never on first render, and fade in already exact: a balance never
  counts through values it never had.
- **Pages** fade and rise 4 px in 220 ms; sections follow with a 45 ms stagger.
- **Disclosures** (`<details>`) open and close with their natural height where the browser supports
  `::details-content` (Chromium 131+, Safari 18.4+); elsewhere they open instantly, as before.
- **Feedback**: a pressed button or row answers within 80 ms; actions run on release and never wait for an animation.
  Saved rows are briefly highlighted (`.fresh`); dialogs and toasts leave faster than they arrive.
- **Reduced motion**: every animation and transition becomes instant (spinners keep turning slowly so progress stays
  visible).

## Home (Phase 10B)

One story, read in this order on every width (DOM order = reading order):

1. **Safe to Spend**, the only hero figure, with its period ("through Dec 31"), its low point, what is not included,
   *Can I afford this?* and *Why this number?*
2. **Accounts**: each spendable account and card (cards as "owed" or "in credit"), then the *Current recorded balance*
   they add up to (18 px, a supporting figure) and the card total owed. Accounts in another currency are named by the
   engine's own notice ("Some accounts are not included…"); nothing is converted or added across currencies.
3. **What happens next**: one sentence relating its period to Safe to Spend's, the projected month-end and the month's
   lowest balance (24 px, each with *Why this number?*), the next income as a line, and the forecast chart.
4. **Upcoming**, then Insights (when there are findings), Needs attention and Recent transactions.

Wide screens (≥ 1081 px): Safe to Spend and What happens next are one panel (no gap, a hairline between the parts);
Accounts and Upcoming sit beside it. Tablets: Safe to Spend beside Accounts, then full-width rows. Phones: one column.

## Navigation (Phase 10B)

| | Wide screens (sidebar) | Phones (tab bar + More) |
|---|---|---|
| Main action | *Add Transaction* first, under the name | the centre **+** in the tab bar |
| Main destinations | Home, Transactions, Budget, Planning, Reports (keys 1–5) | Home, Transactions, Budget, Planning tabs; Reports first in More |
| Tools | a labelled *Tools* group: Insights, Ask Clarity, Clarity Capture, Import Statement | in More, after Reports |
| Settings, privacy, Lock | at the foot of the sidebar | in More, after a divider |

- Routes, deep links and browser history are unchanged; the keyboard shortcuts are unchanged (1–6, N, C, /, ?).
- Tab slots are as wide as their labels (13 px), each at least 44 × 44 px. Below 350 px the six labels no longer fit at
  13 px, so the tabs show icons only and keep their names for assistive technology (and as tooltips).
- Selection: a short accent bar grows in beside the current sidebar item (140 ms); the current tab's icon sits on a
  soft accent. *More* is marked current while one of its pages is open.

## Not yet done (later phases)

- Screen-level layout work: Planning summary-first, Insights findings-first, Reports chart axis and palette, mobile
  Transactions filters (see the Phase 10 audit).
- The native app's Home and navigation (Phase 10B changed the web app only).
- The native app uses the new type scale through the shared tokens; its screens were checked by unit tests and bundle
  export only, not on devices.
