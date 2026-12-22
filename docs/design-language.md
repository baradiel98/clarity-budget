# Clarity design language

**Current direction: Phase 27, "Daybreak" (last section), on the layout of Phases 23 and 24.** Where sections disagree, the later one wins.

Phase 10A (2026-11-27). One design system, defined in `packages/design-system/src/tokens.ts` and used by both apps
(web through the generated `apps/web/src/styles/tokens.css`, native through `type`, `fontSize` and the colour schemes).
This page records the rules; the tokens are the source of truth.

## Principles

1. **Readability first.** Nothing below 13 px. A figure is never smaller than the label beside it.
2. **One headline per screen.** Safe to Spend on Home is the only hero figure; everything else steps down.
3. **Craft over decoration.** No gradients on content, no coloured glows, no decorative icons, no illustrations.
   Personality comes from type, spacing, alignment and how things move.
4. **One level of container.** Since Phase 24 a section is one white card on the pale ground, with hairlines between its rows.
   No box inside a box. Cards have one soft shadow in light and none in dark.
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

## Phase 10C: visual-first direction (brand surface, fewer words)

**Direction.** Numbers, bars and short labels carry the information; sentences appear only where a figure needs a
qualification. A confident brand blue frames the app; content stays on light surfaces.

**Brand surface** (tokens `brand`, `onBrand`, `onBrandMuted`, `onBrandNegative`; light #1E47B5, dark #17337A):
- the desktop sidebar (white text; the current item on a lighter blue with a white marker; *Add Transaction* is a
  white button);
- the **screen header** (`PageHero`, `.hero-band`): the screen's title, its controls and its one headline figure.
  Full-bleed on phones, a panel at the top of the content on wider screens.
- On the blue, figures are white. Income, spending and over-budget keep their meaning through labels and signs, and
  the over-budget fill uses `onBrandNegative`. Green and red text are not used on blue (not readable).
- Contrast (tests): white on brand 8.0:1 (light) and 10.5:1 (dark); muted text 5.7:1 and 7.3:1.

**Figure sizes on a screen header**: the headline figure is 34/40 (Safe to Spend alone uses the 48 px hero);
companions 24/30.

**Words.** Removed when a figure or control already says it; never removed when it qualifies a figure (estimates,
pending, planned, currency, not included). Long rules move behind a disclosure ("How spending is counted").

**Budget**: header = Left to spend (or Over budget), spent of budgeted, a progress bar with a labelled *Today* mark,
the status. Cards: *Budgets* (only budgeted categories), *Not budgeted* (every category with spending, with its total),
then the categories with no budget and no spending collapsed into one disclosure. Budget amounts are quiet filled
fields that look like values until hovered or focused.

**Transactions**: header = the period's Spending (headline), Income and Net, plus one scope line ("11 recorded
transactions · November 2026", with filtered / planned / currency qualifiers when they apply). Phones: search, *Filters*
(a sheet with period, account, category and type; a count when any are set) and *Select* (checkboxes appear only in
select mode) share one row; rows show the category icon, payee, date · category, status badges and the amount.
Desktop keeps the sortable table with the filters inline.

## Phase 10D: direction B, "Statement" (current)

Chosen by the owner from two working prototypes (A "Ink", monochrome; B "Statement"). It **supersedes the Phase 10C
blue sidebar and full-width blue header band**; the 10C rules above stay for history.

- **Typeface:** Manrope (variable, self-hosted from `@fontsource-variable/manrope`; `styles/fonts.css` declares the Latin,
  Latin Extended, Cyrillic, Greek and Vietnamese faces; the 2.5 KB Cyrillic Extended face is left out because the build
  would inline it as a `data:` URL, which the CSP blocks). Weights on the web: body 500, emphasis 600, figures and titles
  700, tight tracking on figures. The native app keeps its system face.
- **Ground and groups:** a soft neutral ground (`bg` #EDF0F4 / #0A0D13) with white groups (`surface` #FFFFFF /
  #141922) that have no outline and no shadow. Shadows stay on floating layers only.
- **Shape:** controls 10, groups 16, dialogs, sheets and the statement 20.
- **The statement:** each screen's one headline figure sits on a single brand-blue panel: Safe to Spend on Home, Left
  to spend on Budget, the period's totals on Transactions. Titles and controls stay on the neutral page head
  (`PageHero` renders both). Text on the statement is white or the muted on-brand tint; buttons are translucent white;
  shortfalls use `onBrandNegative`.
- **Sidebar:** white; the current page in the accent on a soft accent tint; *Add Transaction* is the solid accent button.
- **Lists:** icons are plain glyphs (no tinted tiles); dividers are inset past the glyph.
- **Status words:** plain coloured text (Pending, Estimated, Refund, Planned), not chips.
- **Copy:** no em dashes or en dashes in visible text. Clause breaks use a comma or a colon; ranges use a hyphen
  ("Nov 1-13") or "to" ("Oct 1 to Nov 13"). Input parsers still accept dashes typed by people.
- **Charts:** label widths and line boxes are measured in the page's own font (no per-font constants).

## Phase 10E: Planning and Insights in direction B

- **Planning:** the page head holds the title and *Planned expense* / *Add bill*. The statement is the forecast's lowest
  projected balance for the chosen scope (34 px; "Projected below zero" and the negative tint when it is under zero),
  its date, *Today* (the ledger's start of today) and *Through* (the forecast end). A card scope has no lowest balance,
  so it has no statement; the panel says why. The low-point panel no longer repeats the headline; it starts with what
  leads to it.
  Stays visible: the scope chooser, the card and shortfall notes, and the line relating the forecast to Safe to Spend's
  period (including "Next after …, not included"). Behind *About this forecast*: what the balance means and that the
  explanation uses the same forecast.
- **Insights:** the statement counts the findings each section lists (repeated payments, spending changes, unusual
  activity; dismissed ones are not counted), with one qualification on the blue: "Based only on what you have recorded
  or imported. A finding doesn’t mean anything is wrong." With no findings it says *None* and shows no row of zeros.
  The screen intro and the boundary sit behind *How Insights works*; each section's method sits behind *How this is
  compared*. Every empty-state and "not listed" line stays visible.

## Phase 10F: "Tiles and Glass" (superseded by 10G)

Taken from the owner's two reference shots (a bills and finance mobile concept) and Apple's Liquid Glass. It
**supersedes the Phase 10D colours, radii and Home layout**; the 10D statement rule (one blue headline panel per
screen) and every copy rule stay.

- **Ground and tiles:** a neutral grey ground (`bg` #EEEEF1 / #0B0B0E) with white tiles (`surface` #FFFFFF / #1A1A1F),
  radius 24, no outline, no shadow. Neutrals are neutral (no navy tint); text is near-black #111216.
- **Section titles sit above their tiles** (`.group` > `.group-head` > `.tile`), with the section's link ("View all",
  "Open Planning") on the right, as in the references. Home uses this for Accounts, What happens next, Upcoming,
  Needs attention and Recent transactions.
- **Shape:** every button is a pill; inputs 14; tiles 24; sheets, dialogs and the statement 28.
- **Colour:** one electric blue (`brand` #1F28C9 / #2A33C7, `accent` #2633D9 / #9AA3FF) for the statement, links and
  selection. The main action is **ink** (near-black; in dark, the light text colour): *Add Transaction*, the phone
  **+**, *Add bill*, the current sidebar item and the front card's action.
- **Type:** iOS-style large titles (34/40, weight 700). Figures at weight 600. Headline figures show the **cents
  smaller and lighter** ("$2,421" + ".42", never below 13 px); the text stays one string for screen readers and tests.
- **Home:** Safe to Spend statement; Accounts as small tiles (an icon square, the name, the balance) and a recorded
  balance tile; What happens next as two metric tiles (each with its *Why this number?* in the corner) and one tile
  with the next income and the chart; Upcoming as a **tucked stack**: each card slides 18 px under the one before,
  the soonest is the front card (soft blue, ink action). Every status word and estimate mark stays on the cards.
- **Glass (navigation layer only):** the phone tab bar (a floating capsule), the round Ask and Capture buttons on
  phones, segmented controls, dialogs and sheets, toasts and the update banner. Content (tiles, the statement, lists,
  figures) is never glass. This is a **web approximation** of Apple's Liquid Glass (blur 22 px, saturation 190 %, a
  specular top edge and an inner hairline); Apple's material exists only on Apple platforms.
  - The tab bar keeps a 90 % fill under the blur (Phase 3C finding 9: its 13 px labels must stay readable over content).
  - Dialogs use a denser glass (88 %) so forms stay crisp.
  - Solid fallback when the system asks for more contrast or reduced transparency, or the browser lacks
    `backdrop-filter`.
- **Long amounts** in the metric tiles shrink to fit their tile (about 0.6 em per character) instead of overflowing.
- **Not taken from the references** (they would invent features or remove qualifications): savings targets,
  streaks and fire emoji, "You are on Top of your Finances" style claims, card freeze, Add Money, merchant avatars.

## Phase 10G: the owner's Moonsight look with iOS conventions (superseded by 10H)

The owner's own app, Moonsight, is the reference (its stylesheet's values were used directly). It **supersedes the
10F look**; every copy rule and qualification rule stays.

- **Type:** Schibsted Grotesk for text (`@fontsource-variable/schibsted-grotesk`, approved). **Numbers** use Apple's
  system face: SF Pro on iPhone, iPad and Mac (the device's own font; Apple's licence forbids bundling it), Inter
  elsewhere (`--font-num`). Numbers keep tabular figures. Body 400, labels 500, figures 700, titles and headlines 800.
- **Colour (Moonsight palette):** ground #F2F5FA / #0F1726, cards #FFFFFF / #1A2638, text #17243A / #E6ECF5, secondary
  text #4A5A70 / #A9B6C8, accent #2F57D9 / #8EA6F2 (Moonsight's #355FE5 / #6585EA darkened or lightened just enough to
  pass the contrast tests). Category squares use Moonsight's nine colours.
- **Headlines on the page:** every screen's headline figure sits on the page, never in a coloured box: 64 px wide
  screens, 13.5 vw on phones (at most 58 px); long amounts step down (11-12 characters 38 px, 13 or more 32 px) so a
  seven-figure amount fits a 320 px phone. Cents are smaller and in the secondary colour.
- **Cards:** white, radius 20, a hairline edge; section headers in small capitals (13 px, 700, tracked) above them.
- **Icon squares:** list icons are white glyphs on a coloured rounded square (the category's colour; income green).
- **Phones:** a solid top bar with the underlined wordmark and Ask, Capture and More (44 px buttons); a four-tab glass
  capsule (Home, Transactions, Budget, Planning; 90 % fill so labels stay readable) with the blue round **+** beside it,
  both in one navigation landmark. Labels from 370 px; icons only below.
- **Add Transaction:** Today and Tomorrow buttons, then the date field itself (any date).
- **Settings:** the sections are one grouped list with icon squares and chevrons on phones.
- **Controls:** 12 px corners; the primary action is the accent blue.

## Phase 10H: native iOS look (superseded by 10I)

From the owner-approved prototype ("looks better") and the owner's choice of font (option 6 of six free faces).
Supersedes the 10G look; the 10G phone structure (top actions, four tabs plus the add button) and every copy and
qualification rule stay.

- **Type:** **Inter** for all text and numbers on every device (SIL Open Font License; Schibsted Grotesk removed).
  Large titles 34/41 weight 700; section headers 13 px uppercase in the secondary grey; headline figures weight 600.
- **Colour (iOS):** ground #F2F2F7 / #000000, groups #FFFFFF / #1C1C1E, text #000000 / #FFFFFF, secondary text
  #57575D / #B8B8BD (darker than iOS's own greys so they keep 5.5:1), system blue #0066D6 / #74B1FF (darkened /
  lightened from #007AFF / #0A84FF to pass 4.5:1 as text), green #1E7A35 / #30D158, orange #C93400 / #FF9F0A.
- **Surfaces:** flat grouped lists (radius 22, no outline, no shadow); values right-aligned; no icon squares
  (category icons are plain grey glyphs; income glyphs green); Settings sections without icons.
- **Buttons:** capsules; the primary is the system blue. Phones: Ask, Capture and More are 44 px glass circles at the
  top right (no wordmark; Home is a tab); the add button is a glass circle beside the four-tab glass capsule.
- **Home order:** Safe to Spend (with its low point and caveats), What happens next (the month's figures in one split
  box, next income, the chart), Upcoming, Accounts, **this month's budget** (new on Home: left to spend, spent of
  budgeted, a Today mark; only when a budget is set), then Needs attention and Recent. Wide screens: Safe to Spend and
  the forecast on the left; Upcoming, Accounts and the budget on the right.
- **Upcoming rows:** a calendar date block ("18 NOV"; the full date stays for screen readers), the name and status, the
  amount with Mark paid or Record under it.

## Phase 10I: the "runway" direction and the glass tab bar (current; 10J adds colour and charts)

From the owner-approved prototype ("That looks a lot better"), chosen after the owner rejected looking too much like
Copilot (no centred title in a coloured band, no pill tabs in the header, no raised $ sign, no uppercase tinted category
pills, no TOTAL SPENT / INCOME / NET strip). Supersedes the 10H look; Inter, the phone structure and every copy and
qualification rule stay.

- **Ground:** a soft blue wash at the top of each page fading into #F3F5F9 (dark: #14213A into #0C1018).
- **Page head:** the date above a left-aligned title (30/36 on phones); the title stays the h1.
- **Cards:** white, radius 22, a soft shadow (none in dark mode). Headline panels (Safe to Spend, Budget, Transactions
  and the other statements) are cards again.
- **Colour:** text #0F1B2D / #EEF2F8; secondary greys #3A4558, #4F596A / #C7CFDB, #A3AEBF; blue #1A5BC8 / #6EA4FF;
  green #127842 / #45CC8A; orange #A94E0A / #F0A24C; red #C4314B / #FF7A8A. Contrast tests unchanged.
- **The runway (signature visual):** Safe to Spend's period as a line from today to its last day; paydays are green
  marks above it, cash bills and transfers grey marks below, the lowest point a ring (red when below zero). It draws
  only the dashboard's own items and Safe to Spend's own low point, and is described in one sentence for screen
  readers. The low-point line under it carries the same ring; its amount and date stay in words.
- **Home order:** Safe to Spend (with the runway), Upcoming, Accounts, this month's budget, then What happens next,
  Needs attention and Recent. Wide screens keep Safe to Spend and the forecast on the left.
- **Upcoming:** soft blue calendar tiles. **Recent:** a category dot before the date instead of an icon.
- **Transactions summary:** Income and Spending side by side, one split bar in proportion (decorative; the figures say
  it), the Net under it.
- **Tab bar (phones):** a liquid-glass capsule (web approximation: 86 % fill / 86 % in dark, blur and saturation, bright
  inner edge) with a lighter glass lens on the current tab. Press and slide left or right to move the lens; letting go
  opens that tab; tapping still works. Scrolling down slides the tabs away; scrolling up, the top or end of the page, a
  page change or keyboard focus brings them back. **Add never hides:** a 58 px blue rounded square beside the bar.
  Readability rule (replaces "at least 90 % opaque"): every label is at least 4.5:1 against the fill composited over
  the background, a card, the blue and body text.

## Phase 10J: colour and charts (current, on top of 10I)

From the owner-approved prototype ("That looks way better"), drawn from reference apps the owner shared; the solid
blue header band from those references was left out (it conflicts with the 10I decision against a coloured band).

- **Category circles:** a 40 px circle in the category's colour (the existing per-category palette, `--cat-1…8`)
  with a white glyph (the dark ground colour in dark mode) in Transactions and Recent; income green; transfers, splits
  and uncategorized neutral grey. Decorative (`aria-hidden`): the category name is always in the row.
- **This week (Home, before Recent):** "Spent in the last 7 days" (spending = purchases − refunds) with one bar per day
  stacked by category in its colour (bars are purchases); today marked in blue; one sentence names the largest day;
  "Recorded spending only" (and the refunds when there are any). Described day by day for screen readers.
- **Where it went (Budget, after the Budgets and Not budgeted lists; owner: budgets first):** the month's recorded purchases by category as a ring, largest first, the
  month's spending in the centre, the five largest listed with "% of purchases" (the Reports rule), the rest in a
  disclosure. The ring is decorative; the list says it in words.
- **Budget rows on phones:** a progress ring around the category circle (spent of budget; red when over; a dot for
  today). The bar stays in the row for assistive technology and is the visible progress on wide screens.
- **One colour per category (owner: "do not share colours"):** 24 colours per theme (the first 8 unchanged; 16 more
  picked from standard hue families to be as different as possible, closest pair ΔE ≈ 14), at least 3:1 on the card.
  Categories past 24 get a generated colour (golden-angle hue, fixed lightness), so none repeat. Colours follow the
  category's position, so reordering categories changes them (as before).
- **No category looks like income (Phase 10K fix):** the palette has no greens or teals (every colour at least ΔE 30
  from the positive green; generated colours skip that hue range), so green always means money coming in. The 12
  defaults get the vivid colours (Rent fuchsia, Health rose, Other slate); muted greys and browns come last.
- **Low point on phones:** the date sits on its own line under "Lowest through …" (the "·" is hidden there only).
- **Phase 10K, default categories (owner: "do not record too many categories, take the most famous"):** new workspaces
  start with 12 spending categories: Groceries, Dining out, Transport, Shopping, Entertainment, Health, Rent &
  mortgage, Utilities, Internet & phone, Insurance, Subscriptions, Other (income: Paycheck, Other income). Existing
  workspaces keep theirs; anyone can add more in Settings.

## Phase 10L: the mobile app in the same design (superseded in part by Phase 11: wash, card shadow, grey cents, four tabs)

The Expo app now follows the web's 10I–10K design with native components (no new dependencies: React Native
`Animated` and `PanResponder`, and `react-native-svg`, already used).

- **Shell:** the blue wash at the top of each tab page; the date above a left-aligned 30 pt title; white cards (radius
  22, soft shadow; flat with a hairline in dark mode); 13 pt uppercase section titles.
- **Top actions:** Ask Clarity, Clarity Capture and More as 44 pt glass circles at the top right of every tab page.
- **Tab bar:** Home, Transactions, Budget, Planning in a glass capsule (native Liquid Glass on iOS 26, blur on earlier
  iOS, a translucent surface on Android) with a lighter lens on the current tab. Press and slide left or right to move
  the lens; letting go opens that tab; tapping still works. Scrolling down slides the tabs (and the sample-data note)
  away; scrolling up, the top or end of the page, or a page change brings them back. The Add button never hides. With a
  screen reader on, the tabs never hide; with Reduce Motion, nothing animates. More is a tab route without a tab.
- **Sample data:** a banner at the top of each page ("Sample data. Fictional numbers…" and Exit demo), as the web;
  headline figures show the cents smaller and grey, as the web.
- **Home:** Safe to Spend with the runway and the low point (its date on its own line), Upcoming with calendar tiles and
  Mark paid / Record under the amount, Accounts, this month's budget, What happens next, Needs attention, This week
  (last 7 days by category), Recent with category circles.
- **Transactions:** Income and Spending side by side, the split bar, the Net; category circles in the list.
- **Budget (now a tab, not in More):** Left to spend; Budgets with a progress ring per category (today's dot); Not
  budgeted; categories with no spending collapsed; Where it went after the lists.
- **Same numbers:** every figure comes from the same shared view models as the web (`buildHomeView`, `buildBudgetView`,
  `buildWeekSpending`, `buildSpendingShare`, `balanceRows`), and the category colours from `categoryColorFor`.

## Phase 11: Budget First (superseded on Home by Phase 23; owner-approved spec, built in phases)

The owner chose direction B, "Budget First", after two rounds of prototypes, and approved the full specification
(every screen, web and native). Implementation runs in phases: 11A foundations, 11B Home, 11C Budget and
Transactions, 11D Planning, Reports and Balance by day, 11E sheets and the remaining screens.

### 11A: foundations (done)
- **Colour (tokens.ts):** Light: system grey ground #F2F2F7, white groups, ink #111215, blue #2457D6, green #157F3F
  (income, Paid, Received only), red #C0261B (over, Short by, Overdue), amber #A84B05 (Estimated). Text greys
  #4C4F57 / #55585F keep the Phase 10A rule (≥ 5.5:1 on every surface, pressed rows included), so they are a little
  darker than the spec draft's #6C6F77, which was about 5.0:1. New `iconMuted` grey for icons, chevrons and
  borders only, never text.
- **Two dark styles:** Settings › Preferences › Dark style: **Dim** (default) or **OLED**, used whenever the app is dark
  (Theme Dark, or System while the device is dark).
  - Dim: ground #18191C, groups #232428, text #E7E8EB; never pure black or white.
  - OLED: ground #000000, groups #0D0D0F with a hairline, text #F4F4F6.
  - Both use the existing dark category colours (dark icons inside).
  - Web: `data-dark-style="oled"` on the root swaps the OLED variables in only while dark.
  - Native: `ThemeProvider darkStyle`, `useTheme().oled`.
- **Groups:** grouped lists with no shadow, 18 px corners (`radius.card`), and a hairline in OLED only. The blue page
  wash is gone (plain system-grey ground).
- **Headline cents:** smaller, same colour as the dollars (owner); red figures stay red. Replaces the grey cents of
  10F/10L.
- **Navigation:** the 10I liquid-glass tab bar, unchanged in look and behaviour, now with five tabs: Home ·
  Transactions · Budget · Planning · Reports. Each tab is as wide as its label; labels are 12 px, and 11 px under
  390 px. Reports left More (More: Ask Clarity, Insights, Clarity Capture, then Settings). The desktop sidebar and
  shortcuts are unchanged.

### 11B: Home (done; web and native)
Home is five grouped lists, in this order (web phones and the native app; the web desktop splits them into two
columns from 1100 px):
1. **Safe to Spend:** the figure (cents smaller, same colour), its ⓘ "Why this number?", the caption, its own low
   point, the next payment after the horizon, income not counted, and "Can I afford this?" as a row. A shortfall reads
   "Short by" in red inside the figure. Then **Needs attention**: the first 2 warnings, "N more in Planning".
2. **Budgets:** what is left of the month's budgets, one pace bar (fill = share of the budget spent, a mark = share of
   the month gone, "25% spent" · "43% of November gone"), then one row per budgeted category (remaining amount in
   bold, "left" or "over", a thin bar with the same month mark, "spent of budget"). Categories without a budget are
   folded ("Not budgeted · N").
3. **Bills and income · <Month>:** a checklist for the calendar month (`buildMonthChecklist`, packages/data): "x of y
   done", an open circle per item still to come (tap: Mark paid / Record), the weekday date and its status label, the
   amount (≈ for estimates). Done items (Paid, Received, Skipped) are folded under "Done · N"; past-due items are one
   line that opens the Planning review; "Later · also counted in Safe to Spend" is folded. The qualification "Nothing
   here is recorded until you record it or mark it paid. Estimated amounts (≈) may change." stays visible under the
   list.
4. **Accounts:** each account's balance, the recorded balance, the projected month-end balance (with its change),
   the low points that are not repeats, "Balance by day".
5. **Insights** (only when there are findings, one link row) and **Recent** (the 3 latest, "View all").

Type and targets on Home: the Safe to Spend figure keeps the 10H/10I sizes (64 px wide, 13.5 vw up to 50 px on phones)
and only shrinks, by its group's width, for a long figure; its label 14 px; section titles 13/18 semibold in sentence
case above each group; list figures 17 px, the budget total 26 px; meta lines 14 px tertiary grey; nothing under 13 px.
The checklist circle is 28 px with a 44 px target. Group rows answer a press in 80 ms. Each column's groups enter with
the stagger.

Moved off Home, unchanged: the runway and the cash chart → Planning ("Cash over time", first after the header; web
keeps the Month-end / 30 / 90 days range and the next income); "This week" → Reports (first section).

## Phase 12: the combined design (restyled by Phase 23; owner-approved, after the Copilot, "Track Your Money" and "Overview" references)

The owner approved one design combining principles from several reference apps. Their layouts, colours, emoji and
logos were not copied. Prototype: https://claude.ai/artifact/KtjW67LjyQzJP7PeA6tith (Combined · Home,
Bright Reports, transaction sheet).

- **Type:** rounded. Web: Nunito (self-hosted, Latin and Latin Extended), Inter behind it. iPhone: the system rounded
  face (SF Pro Rounded, `ui-rounded`), with every Inter weight mapped centrally (bold one step heavier). Android keeps
  Inter.
- **Safe to Spend** is the one blue card: #2457D6 in Light, #2A55C4 in Dim and OLED, red (#C0261B / #A8231B) when Short
  by. All text on it is white (≥ 4.5:1, tested). It shows "$49.41 a day" (Safe to Spend spread over the days it
  covers, rounded down), a "Why?" pill (Why this number?), and Can I afford this? as its white button.
- **Budgets:** what is left, then the pace chart. It shows this month's budgeted spending added up day by day (green;
  red when over), last month's (faint) and an even pace through the budget (dotted), with a flag at today ("$176.75
  under") and one sentence ("$176.75 under an even pace. $14.00 less than October by the 13th."). Then one ring per
  budget, with what is left under it (60 px ring, 44 px+ target, no arc when nothing is spent).
- **Bills and income:** each row says how far away it is ("In 5 days · Wed, Nov 18").
- **Recent:** the category as a pill (a coloured dot, body-colour text on a light tint).
- **Reports:** starts with "<Month> so far": the total, spending by week (1–7 … 29–end) with last month's weeks as
  dashed outlines, the started weeks listed with last month beside them, and one comparison line.
- **Edit transaction:** that merchant's recorded history by month (same currency only), three months then the rest.
  It sits in the existing Edit screen rather than a separate sheet.
- Not taken from the references: net worth, budget rules (50/30/10/10), a "to review" queue, AI recategorizing,
  investments, emoji, greetings with a name.

### Phase 13: Budget and Transactions in the combined design
- **Budget:** a "This month’s pace" card (current month only) before the budgets: the same chart, flag and sentence as
  Home. The summary bar with its Today mark stays; past months show no pace card.
- **Transactions:** the category is the same pill as on Home's Recent (coloured dot, body-colour text), on phone rows
  and in the desktop table. On iPhone the account name follows the pill.

### Phase 14: Planning in the combined design
- **Tiles:** scheduled bills and their timeline items show their category's coloured circle (the same colours as
  Home and Budget); paychecks keep the green inflow tile; items without a category keep the arrow tile.
- **How far away, in words:** each next date reads "next Nov 18 · In 5 days"; Next paydays add "· In 6 days"; the
  timeline's day headers add "Today", "Tomorrow" or "In N days" (shared `relativeDay`). Dates stay; the words are extra.
- Figures, warnings, the forecast and every financial qualification are unchanged.

## Phase 10M: Balance by day, paychecks, table cards (web and mobile)

The owner's EveryDollar screenshot was used for **look only, not features**: table cards, a month dropdown and the
Planned / Spent / Left ring tabs. Copilot Money and Rocket Money were named as ideas; nothing was copied from them.

- **Table card** (`.tcard` on web, `Card` with a right-aligned column label on mobile): an uppercase title row with
  column labels at the right, hairline rows, and an optional footer action in accent blue ("+ Add paycheck").
- **Balance by day** ("Your bank should show"): ‹ date › with a date picker and a Today button; a Recorded pill
  (blue) for today and past days, a Projected pill (amber) for future days; the spendable cash as the headline figure;
  "Should be in your bank" per bank or cash account (credit cards are not listed: money owed is not money in the
  bank; paying the card shows in the paying account's rows) (Posted and Pending for recorded days, Projected otherwise); the day-by-day rows
  (date and what changed, the change, the running balance in bold). Before an account's opening date it says "Not
  known", never a guessed figure; beyond the Planning window it says how far projections run.
- **Budget ring tabs:** PLANNED · SPENT · LEFT under the ring card title (uppercase, an accent underline on the chosen
  tab; Phase 16: sentence case "Planned / Spent / Left", 14 px medium); the same ring and category circles, with the centre reading "budgeted", "spent in …" or "left to spend". Spent
  is the default. Web: the month name is also a dropdown ("November 2026 ▾") beside the arrows.
- **Paydays:** "Next paydays" (date, paycheck name, +amount in green) after Income on Planning; the scheduled-item form
  and onboarding show the next three dates as you choose them ("Next paydays: Fri, Nov 20 · Sat, Dec 5 · …"). Twice a
  month takes any two days (chips 1st–28th and Last day on mobile; for a bill the labels say "date", not "payday").
- **Entry points:** Home › Accounts "See by day"; Planning › a "Balance by day" link on the forecast summary card (not
  in the header, which keeps its two actions: Planned expense and Add bill).
- **Onboarding:** the first question asks for today's balance: "Today, Thu, Sep 3" above "How much is in your
  checking account today?".
- **Phone fit:** short card titles so the column label stays on one line ("The days before", "Until then" with the
  account name at the right).

## Phase 16 (2026-12-04): BoardUI look + Animate UI motion (web; owner-approved)

Owner: "use BoardUI for a complete restyle of the app" and "I want you to use Animate UI" (core slice). BoardUI's
values (boardui.com theme.css / typography.css) are applied as a CSS layer, `apps/web/src/styles/boardui.css`, loaded
after `base.css`; Clarity's accent (#2457D6 light, #8AABFF Dim), meaning colours (green/red/amber) and category
colours are kept.

- **Ground and surfaces:** page #F7F7F7 (neutral-100), white panels with a 1 px #EBEBEB border and a faint xs shadow,
  12 px corners; dialogs 16 px, solid white (no frosted glass). Dim: #121212 / #171717 / #262626 borders; OLED: #000.
- **Type:** Inter (already self-hosted) everywhere, letter-spacing 0; page title 24/34 semibold; card and section
  titles 14/20 semibold in sentence case (no small caps); body 14 px (line height kept at 1.5, 21 px); Safe to Spend keeps
  its 64 px headline (50 px on phones); cents stay smaller (10F/11A rule kept). Home section titles stay 13/18.
- **Safe to Spend:** a white card like the rest (no blue slab); the figure is text colour, red when short.
- **Navigation:** white sidebar with a hairline edge, 36 px items with 8 px corners, the current page an 8 % accent tint.
  Phone (16b, owner: "the bottom bar looks cramped"): a docked, edge-to-edge bottom bar (white, hairline top edge,
  safe-area padding) with the five tabs spread across the full width (13 px labels, about 20 px apart at 370 px); the
  current tab is a soft accent tile (10 px corners). Add is a 52 px, 14 px-corner gradient square floating 16 px above
  the bar on the right; when the bar hides on scroll, Add drops to the bottom. Below 370 px the tabs are icon-only.
  Phone (16c, owner: "too basic" → option A floating dock + Apple's Liquid Glass; then "looks matte", "like liquid", and
  a screenshot of the iOS 26 App Store tab bar as the reference; supersedes the 16b look): a floating glass pill (10 px
  inset, fully round ends) with light blur so the page stays recognisable through it, a bright gradient rim (a masked
  1.5 px ring) that catches light on the curved ends, and the current tab in a lighter translucent pill (draggable lens).
  Light: 86 % white veil, blur 12 px. Dark (Dim/OLED): 68 % veil of the page ground (#121212 / #000), blur 8 px; labels
  rgb(235,235,235), the current label white with the accent on its icon (a blue label on the lighter pill would fall
  under 4.5:1 over bright content). Add is a 56 px glass-tinted accent circle above the dock. More contrast / reduced
  transparency: solid. Liquid-glass plugin (owner: "go with your recommendation"): its rim recipe (three inset
  highlights + hairline border) and its refraction, ported to src/ui/liquidGlass.ts, on the bar and Add: the page bends
  at the rim through a baked displacement map (SVG backdrop filter). Chromium/Android only; iPhone Safari keeps the
  plain glass (blur 6 px light / 4 px dark), never blank. Not adopted from the plugin: its 6 % tint (labels would fail
  4.5:1) and its coloured ambient glow behind the app (would replace BoardUI's flat ground on every screen). Below 370 px labels still do not fit (as in 16b; the 13 px rule applies from 370 px).
- **Controls:** 12 px corners; the primary action is the accent blue.

## Phase 10H: native iOS look (superseded by 10I)

From the owner-approved prototype ("looks better") and the owner's choice of font (option 6 of six free faces).
Supersedes the 10G look; the 10G phone structure (top actions, four tabs plus the add button) and every copy and
qualification rule stay.

- **Type:** **Inter** for all text and numbers on every device (SIL Open Font License; Schibsted Grotesk removed).
  Large titles 34/41 weight 700; section headers 13 px uppercase in the secondary grey; headline figures weight 600.
- **Colour (iOS):** ground #F2F2F7 / #000000, groups #FFFFFF / #1C1C1E, text #000000 / #FFFFFF, secondary text
  #57575D / #B8B8BD (darker than iOS's own greys so they keep 5.5:1), system blue #0066D6 / #74B1FF (darkened /
  lightened from #007AFF / #0A84FF to pass 4.5:1 as text), green #1E7A35 / #30D158, orange #C93400 / #FF9F0A.
- **Surfaces:** flat grouped lists (radius 22, no outline, no shadow); values right-aligned; no icon squares
  (category icons are plain grey glyphs; income glyphs green); Settings sections without icons.
- **Buttons:** capsules; the primary is the system blue. Phones: Ask, Capture and More are 44 px glass circles at the
  top right (no wordmark; Home is a tab); the add button is a glass circle beside the four-tab glass capsule.
- **Home order:** Safe to Spend (with its low point and caveats), What happens next (the month's figures in one split
  box, next income, the chart), Upcoming, Accounts, **this month's budget** (new on Home: left to spend, spent of
  budgeted, a Today mark; only when a budget is set), then Needs attention and Recent. Wide screens: Safe to Spend and
  the forecast on the left; Upcoming, Accounts and the budget on the right.
- **Upcoming rows:** a calendar date block ("18 NOV"; the full date stays for screen readers), the name and status, the
  amount with Mark paid or Record under it.

## Phase 10I: the "runway" direction and the glass tab bar (current; 10J adds colour and charts)

From the owner-approved prototype ("That looks a lot better"), chosen after the owner rejected looking too much like
Copilot (no centred title in a coloured band, no pill tabs in the header, no raised $ sign, no uppercase tinted category
pills, no TOTAL SPENT / INCOME / NET strip). Supersedes the 10H look; Inter, the phone structure and every copy and
qualification rule stay.

- **Ground:** a soft blue wash at the top of each page fading into #F3F5F9 (dark: #14213A into #0C1018).
- **Page head:** the date above a left-aligned title (30/36 on phones); the title stays the h1.
- **Cards:** white, radius 22, a soft shadow (none in dark mode). Headline panels (Safe to Spend, Budget, Transactions
  and the other statements) are cards again.
- **Colour:** text #0F1B2D / #EEF2F8; secondary greys #3A4558, #4F596A / #C7CFDB, #A3AEBF; blue #1A5BC8 / #6EA4FF;
  green #127842 / #45CC8A; orange #A94E0A / #F0A24C; red #C4314B / #FF7A8A. Contrast tests unchanged.
- **The runway (signature visual):** Safe to Spend's period as a line from today to its last day; paydays are green
  marks above it, cash bills and transfers grey marks below, the lowest point a ring (red when below zero). It draws
  only the dashboard's own items and Safe to Spend's own low point, and is described in one sentence for screen
  readers. The low-point line under it carries the same ring; its amount and date stay in words.
- **Home order:** Safe to Spend (with the runway), Upcoming, Accounts, this month's budget, then What happens next,
  Needs attention and Recent. Wide screens keep Safe to Spend and the forecast on the left.
- **Upcoming:** soft blue calendar tiles. **Recent:** a category dot before the date instead of an icon.
- **Transactions summary:** Income and Spending side by side, one split bar in proportion (decorative; the figures say
  it), the Net under it.
- **Tab bar (phones):** a liquid-glass capsule (web approximation: 86 % fill / 86 % in dark, blur and saturation, bright
  inner edge) with a lighter glass lens on the current tab. Press and slide left or right to move the lens; letting go
  opens that tab; tapping still works. Scrolling down slides the tabs away; scrolling up, the top or end of the page, a
  page change or keyboard focus brings them back. **Add never hides:** a 58 px blue rounded square beside the bar.
  Readability rule (replaces "at least 90 % opaque"): every label is at least 4.5:1 against the fill composited over
  the background, a card, the blue and body text.

## Phase 10J: colour and charts (current, on top of 10I)

From the owner-approved prototype ("That looks way better"), drawn from reference apps the owner shared; the solid
blue header band from those references was left out (it conflicts with the 10I decision against a coloured band).

- **Category circles:** a 40 px circle in the category's colour (the existing per-category palette, `--cat-1…8`)
  with a white glyph (the dark ground colour in dark mode) in Transactions and Recent; income green; transfers, splits
  and uncategorized neutral grey. Decorative (`aria-hidden`): the category name is always in the row.
- **This week (Home, before Recent):** "Spent in the last 7 days" (spending = purchases − refunds) with one bar per day
  stacked by category in its colour (bars are purchases); today marked in blue; one sentence names the largest day;
  "Recorded spending only" (and the refunds when there are any). Described day by day for screen readers.
- **Where it went (Budget, after the Budgets and Not budgeted lists; owner: budgets first):** the month's recorded purchases by category as a ring, largest first, the
  month's spending in the centre, the five largest listed with "% of purchases" (the Reports rule), the rest in a
  disclosure. The ring is decorative; the list says it in words.
- **Budget rows on phones:** a progress ring around the category circle (spent of budget; red when over; a dot for
  today). The bar stays in the row for assistive technology and is the visible progress on wide screens.
- **One colour per category (owner: "do not share colours"):** 24 colours per theme (the first 8 unchanged; 16 more
  picked from standard hue families to be as different as possible, closest pair ΔE ≈ 14), at least 3:1 on the card.
  Categories past 24 get a generated colour (golden-angle hue, fixed lightness), so none repeat. Colours follow the
  category's position, so reordering categories changes them (as before).
- **No category looks like income (Phase 10K fix):** the palette has no greens or teals (every colour at least ΔE 30
  from the positive green; generated colours skip that hue range), so green always means money coming in. The 12
  defaults get the vivid colours (Rent fuchsia, Health rose, Other slate); muted greys and browns come last.
- **Low point on phones:** the date sits on its own line under "Lowest through …" (the "·" is hidden there only).
- **Phase 10K, default categories (owner: "do not record too many categories, take the most famous"):** new workspaces
  start with 12 spending categories: Groceries, Dining out, Transport, Shopping, Entertainment, Health, Rent &
  mortgage, Utilities, Internet & phone, Insurance, Subscriptions, Other (income: Paycheck, Other income). Existing
  workspaces keep theirs; anyone can add more in Settings.

## Phase 10L: the mobile app in the same design (superseded in part by Phase 11: wash, card shadow, grey cents, four tabs)

The Expo app now follows the web's 10I–10K design with native components (no new dependencies: React Native
`Animated` and `PanResponder`, and `react-native-svg`, already used).

- **Shell:** the blue wash at the top of each tab page; the date above a left-aligned 30 pt title; white cards (radius
  22, soft shadow; flat with a hairline in dark mode); 13 pt uppercase section titles.
- **Top actions:** Ask Clarity, Clarity Capture and More as 44 pt glass circles at the top right of every tab page.
- **Tab bar:** Home, Transactions, Budget, Planning in a glass capsule (native Liquid Glass on iOS 26, blur on earlier
  iOS, a translucent surface on Android) with a lighter lens on the current tab. Press and slide left or right to move
  the lens; letting go opens that tab; tapping still works. Scrolling down slides the tabs (and the sample-data note)
  away; scrolling up, the top or end of the page, or a page change brings them back. The Add button never hides. With a
  screen reader on, the tabs never hide; with Reduce Motion, nothing animates. More is a tab route without a tab.
- **Sample data:** a banner at the top of each page ("Sample data. Fictional numbers…" and Exit demo), as the web;
  headline figures show the cents smaller and grey, as the web.
- **Home:** Safe to Spend with the runway and the low point (its date on its own line), Upcoming with calendar tiles and
  Mark paid / Record under the amount, Accounts, this month's budget, What happens next, Needs attention, This week
  (last 7 days by category), Recent with category circles.
- **Transactions:** Income and Spending side by side, the split bar, the Net; category circles in the list.
- **Budget (now a tab, not in More):** Left to spend; Budgets with a progress ring per category (today's dot); Not
  budgeted; categories with no spending collapsed; Where it went after the lists.
- **Same numbers:** every figure comes from the same shared view models as the web (`buildHomeView`, `buildBudgetView`,
  `buildWeekSpending`, `buildSpendingShare`, `balanceRows`), and the category colours from `categoryColorFor`.

## Phase 11: Budget First (superseded on Home by Phase 23; owner-approved spec, built in phases)

The owner chose direction B, "Budget First", after two rounds of prototypes, and approved the full specification
(every screen, web and native). Implementation runs in phases: 11A foundations, 11B Home, 11C Budget and
Transactions, 11D Planning, Reports and Balance by day, 11E sheets and the remaining screens.

### 11A: foundations (done)
- **Colour (tokens.ts):** Light: system grey ground #F2F2F7, white groups, ink #111215, blue #2457D6, green #157F3F
  (income, Paid, Received only), red #C0261B (over, Short by, Overdue), amber #A84B05 (Estimated). Text greys
  #4C4F57 / #55585F keep the Phase 10A rule (≥ 5.5:1 on every surface, pressed rows included), so they are a little
  darker than the spec draft's #6C6F77, which was about 5.0:1. New `iconMuted` grey for icons, chevrons and
  borders only, never text.
- **Two dark styles:** Settings › Preferences › Dark style: **Dim** (default) or **OLED**, used whenever the app is dark
  (Theme Dark, or System while the device is dark).
  - Dim: ground #18191C, groups #232428, text #E7E8EB; never pure black or white.
  - OLED: ground #000000, groups #0D0D0F with a hairline, text #F4F4F6.
  - Both use the existing dark category colours (dark icons inside).
  - Web: `data-dark-style="oled"` on the root swaps the OLED variables in only while dark.
  - Native: `ThemeProvider darkStyle`, `useTheme().oled`.
- **Groups:** grouped lists with no shadow, 18 px corners (`radius.card`), and a hairline in OLED only. The blue page
  wash is gone (plain system-grey ground).
- **Headline cents:** smaller, same colour as the dollars (owner); red figures stay red. Replaces the grey cents of
  10F/10L.
- **Navigation:** the 10I liquid-glass tab bar, unchanged in look and behaviour, now with five tabs: Home ·
  Transactions · Budget · Planning · Reports. Each tab is as wide as its label; labels are 12 px, and 11 px under
  390 px. Reports left More (More: Ask Clarity, Insights, Clarity Capture, then Settings). The desktop sidebar and
  shortcuts are unchanged.

### 11B: Home (done; web and native)
Home is five grouped lists, in this order (web phones and the native app; the web desktop splits them into two
columns from 1100 px):
1. **Safe to Spend:** the figure (cents smaller, same colour), its ⓘ "Why this number?", the caption, its own low
   point, the next payment after the horizon, income not counted, and "Can I afford this?" as a row. A shortfall reads
   "Short by" in red inside the figure. Then **Needs attention**: the first 2 warnings, "N more in Planning".
2. **Budgets:** what is left of the month's budgets, one pace bar (fill = share of the budget spent, a mark = share of
   the month gone, "25% spent" · "43% of November gone"), then one row per budgeted category (remaining amount in
   bold, "left" or "over", a thin bar with the same month mark, "spent of budget"). Categories without a budget are
   folded ("Not budgeted · N").
3. **Bills and income · <Month>:** a checklist for the calendar month (`buildMonthChecklist`, packages/data): "x of y
   done", an open circle per item still to come (tap: Mark paid / Record), the weekday date and its status label, the
   amount (≈ for estimates). Done items (Paid, Received, Skipped) are folded under "Done · N"; past-due items are one
   line that opens the Planning review; "Later · also counted in Safe to Spend" is folded. The qualification "Nothing
   here is recorded until you record it or mark it paid. Estimated amounts (≈) may change." stays visible under the
   list.
4. **Accounts:** each account's balance, the recorded balance, the projected month-end balance (with its change),
   the low points that are not repeats, "Balance by day".
5. **Insights** (only when there are findings, one link row) and **Recent** (the 3 latest, "View all").

Type and targets on Home: the Safe to Spend figure keeps the 10H/10I sizes (64 px wide, 13.5 vw up to 50 px on phones)
and only shrinks, by its group's width, for a long figure; its label 14 px; section titles 13/18 semibold in sentence
case above each group; list figures 17 px, the budget total 26 px; meta lines 14 px tertiary grey; nothing under 13 px.
The checklist circle is 28 px with a 44 px target. Group rows answer a press in 80 ms. Each column's groups enter with
the stagger.

Moved off Home, unchanged: the runway and the cash chart → Planning ("Cash over time", first after the header; web
keeps the Month-end / 30 / 90 days range and the next income); "This week" → Reports (first section).

## Phase 12: the combined design (restyled by Phase 23; owner-approved, after the Copilot, "Track Your Money" and "Overview" references)

The owner approved one design combining principles from several reference apps. Their layouts, colours, emoji and
logos were not copied. Prototype: https://claude.ai/artifact/KtjW67LjyQzJP7PeA6tith (Combined · Home,
Bright Reports, transaction sheet).

- **Type:** rounded. Web: Nunito (self-hosted, Latin and Latin Extended), Inter behind it. iPhone: the system rounded
  face (SF Pro Rounded, `ui-rounded`), with every Inter weight mapped centrally (bold one step heavier). Android keeps
  Inter.
- **Safe to Spend** is the one blue card: #2457D6 in Light, #2A55C4 in Dim and OLED, red (#C0261B / #A8231B) when Short
  by. All text on it is white (≥ 4.5:1, tested). It shows "$49.41 a day" (Safe to Spend spread over the days it
  covers, rounded down), a "Why?" pill (Why this number?), and Can I afford this? as its white button.
- **Budgets:** what is left, then the pace chart. It shows this month's budgeted spending added up day by day (green;
  red when over), last month's (faint) and an even pace through the budget (dotted), with a flag at today ("$176.75
  under") and one sentence ("$176.75 under an even pace. $14.00 less than October by the 13th."). Then one ring per
  budget, with what is left under it (60 px ring, 44 px+ target, no arc when nothing is spent).
- **Bills and income:** each row says how far away it is ("In 5 days · Wed, Nov 18").
- **Recent:** the category as a pill (a coloured dot, body-colour text on a light tint).
- **Reports:** starts with "<Month> so far": the total, spending by week (1–7 … 29–end) with last month's weeks as
  dashed outlines, the started weeks listed with last month beside them, and one comparison line.
- **Edit transaction:** that merchant's recorded history by month (same currency only), three months then the rest.
  It sits in the existing Edit screen rather than a separate sheet.
- Not taken from the references: net worth, budget rules (50/30/10/10), a "to review" queue, AI recategorizing,
  investments, emoji, greetings with a name.

### Phase 13: Budget and Transactions in the combined design
- **Budget:** a "This month’s pace" card (current month only) before the budgets: the same chart, flag and sentence as
  Home. The summary bar with its Today mark stays; past months show no pace card.
- **Transactions:** the category is the same pill as on Home's Recent (coloured dot, body-colour text), on phone rows
  and in the desktop table. On iPhone the account name follows the pill.

### Phase 14: Planning in the combined design
- **Tiles:** scheduled bills and their timeline items show their category's coloured circle (the same colours as
  Home and Budget); paychecks keep the green inflow tile; items without a category keep the arrow tile.
- **How far away, in words:** each next date reads "next Nov 18 · In 5 days"; Next paydays add "· In 6 days"; the
  timeline's day headers add "Today", "Tomorrow" or "In N days" (shared `relativeDay`). Dates stay; the words are extra.
- Figures, warnings, the forecast and every financial qualification are unchanged.

## Phase 10M: Balance by day, paychecks, table cards (web and mobile)

The owner's EveryDollar screenshot was used for **look only, not features**: table cards, a month dropdown and the
Planned / Spent / Left ring tabs. Copilot Money and Rocket Money were named as ideas; nothing was copied from them.

- **Table card** (`.tcard` on web, `Card` with a right-aligned column label on mobile): an uppercase title row with
  column labels at the right, hairline rows, and an optional footer action in accent blue ("+ Add paycheck").
- **Balance by day** ("Your bank should show"): ‹ date › with a date picker and a Today button; a Recorded pill
  (blue) for today and past days, a Projected pill (amber) for future days; the spendable cash as the headline figure;
  "Should be in your bank" per bank or cash account (credit cards are not listed: money owed is not money in the
  bank; paying the card shows in the paying account's rows) (Posted and Pending for recorded days, Projected otherwise); the day-by-day rows
  (date and what changed, the change, the running balance in bold). Before an account's opening date it says "Not
  known", never a guessed figure; beyond the Planning window it says how far projections run.
- **Budget ring tabs:** PLANNED · SPENT · LEFT under the ring card title (uppercase, an accent underline on the chosen
  tab; Phase 16: sentence case "Planned / Spent / Left", 14 px medium); the same ring and category circles, with the centre reading "budgeted", "spent in …" or "left to spend". Spent
  is the default. Web: the month name is also a dropdown ("November 2026 ▾") beside the arrows.
- **Paydays:** "Next paydays" (date, paycheck name, +amount in green) after Income on Planning; the scheduled-item form
  and onboarding show the next three dates as you choose them ("Next paydays: Fri, Nov 20 · Sat, Dec 5 · …"). Twice a
  month takes any two days (chips 1st–28th and Last day on mobile; for a bill the labels say "date", not "payday").
- **Entry points:** Home › Accounts "See by day"; Planning › a "Balance by day" link on the forecast summary card (not
  in the header, which keeps its two actions: Planned expense and Add bill).
- **Onboarding:** the first question asks for today's balance: "Today, Thu, Sep 3" above "How much is in your
  checking account today?".
- **Phone fit:** short card titles so the column label stays on one line ("The days before", "Until then" with the
  account name at the right).

## Phase 16 (2026-12-04): BoardUI look + Animate UI motion (web; owner-approved)

Owner: "use BoardUI for a complete restyle of the app" and "I want you to use Animate UI" (core slice). BoardUI's
values (boardui.com theme.css / typography.css) are applied as a CSS layer, `apps/web/src/styles/boardui.css`, loaded
after `base.css`; Clarity's accent (#2457D6 light, #8AABFF Dim), meaning colours (green/red/amber) and category
colours are kept.

- **Ground and surfaces:** page #F7F7F7 (neutral-100), white panels with a 1 px #EBEBEB border and a faint xs shadow,
  12 px corners; dialogs 16 px, solid white (no frosted glass). Dim: #121212 / #171717 / #262626 borders; OLED: #000.
- **Type:** Inter (already self-hosted) everywhere, letter-spacing 0; page title 24/34 semibold; card and section
  titles 14/20 semibold in sentence case (no small caps); body 14 px (line height kept at 1.5, 21 px); Safe to Spend keeps
  its 64 px headline (50 px on phones); cents stay smaller (10F/11A rule kept). Home section titles stay 13/18.
- **Safe to Spend:** a white card like the rest (no blue slab); the figure is text colour, red when short.
- **Navigation:** white sidebar with a hairline edge, 36 px items with 8 px corners, the current page an 8 % accent tint.
  Phone (16b, owner: "the bottom bar looks cramped"): a docked, edge-to-edge bottom bar (white, hairline top edge,
  safe-area padding) with the five tabs spread across the full width (13 px labels, about 20 px apart at 370 px); the
  current tab is a soft accent tile (10 px corners). Add is a 52 px, 14 px-corner gradient square floating 16 px above
  the bar on the right; when the bar hides on scroll, Add drops to the bottom. Below 370 px the tabs are icon-only.
  Phone (16c, owner: "too basic" → option A "floating dock" with Apple's Liquid Glass; supersedes the 16b look): the
  bar floats 10 px in from the sides and bottom, 24 px corners, frosted glass (backdrop blur 24 px + saturation, an
  86 % white fill, bright inset top edge, hairline rim, soft drop shadow). Dark (owner: "looks matte … blend with the
  background … like liquid"): clear glass tinted with the page ground itself (70 % #121212, OLED 70 % #000), blur 20 px +
  saturate 220 %, a top sheen and bright rim; labels on the dock are #D4D4D4 and the current tab rgb(202,217,255) so they
  keep 4.5:1 over white content beneath the clearer fill (hand check: 4.8:1 and 5.1:1).
  The 86 % fill is what keeps 13 px labels at 4.5:1 over any content (over black it composites to rgb(219,219,219)).
  The current tab is a glass "lens" pill (18 px corners, faint accent tint, inset highlight) in accent at weight 600.
  Add is 56 px, 18 px corners, accent gradient with a glass top highlight, 96 px above the bottom. More contrast or
  reduced transparency: the bar turns solid surface with a strong border. Below 370 px the dock narrows to 6 px margins;
  labels at 320 px still do not fit (same as 16b; the 13 px rule is enforced from 370 px).
- **Controls:** buttons 10 px corners, 500 weight (Phase 15 primary recipe); inputs 8 px; tabs under a title
  ("Planned / Spent / Left") 14 px medium sentence case.
- **Motion (Animate UI):** segmented controls and the Budget tabs move one highlight to the chosen item (Highlight,
  parent mode: it wraps the buttons in a track; children mode was rejected because it nests a copy of the button inside
  the button); the dialog zooms in from 96 % and the drawer slides in 24 px (exit stays the CSS fade); folds ("Done",
  "Later", "About this forecast") open and close with height (Collapsible; closed content is not in the DOM).
- **Safe to Spend roll:** when the figure changes, its digits roll from the old value to the new one for about a
  second, then the plain exact text returns. This **supersedes the Phase 10A "never counting through other values"
  rule for this one figure only**, at the owner's choice; every other headline figure keeps the exact settle-in. While
  rolling, assistive tech reads the exact new value (rolling digits are aria-hidden). Not on first render, not for a
  change of sign or format ("Short by"), not under reduced motion.
- **Reduced motion:** `MotionConfig reducedMotion="user"` wraps the app, so every Animate UI piece is instant.
- **Not done:** the iPhone app keeps the Phase 12–14 look (Animate UI is web-only; a BoardUI look for native would be
  a separate phase).

## Phase 17 (2026-12-04): "Statement" direction, full UI pass with Liquid Glass, BoardUI and motion (web)

Owner brief: "Full Application UI Transformation Using Liquid Glass, boardUI, and Animation" (strong blue identity,
fewer words, consistent screens, no logic changes). Two directions were prototyped on the real screens: A
"Statement" (blue reserved for the Safe to Spend hero, brand touches elsewhere) and B (blue bands across screens).
**A chosen:** strongest hierarchy, works in Dim/OLED, and keeps red/green status text on white panels readable (on blue
they fail 4.5:1). B was not built.

- **Tokens (light):** ground #F3F5F9, text #0B1220, secondary #4A5363, tertiary #586173, border #E6EAF0 / strong
  #CFD5DF, hero gradient #2457D6 → #1A44B5. **Dim:** ground #0C0F15, surfaces #141922, muted #1B212C, border #222A36,
  text #F5F7FA / #A6AEBD, hero #1F48B8 → #142F7E. **OLED:** #000 ground, #0B0E14 surfaces.
- **Safe to Spend hero:** blue gradient card, all text white (notes 86 % white; warning caption #FFE2A8; negative low
  #FFD0D0). "a day" and "Why?" are liquid-glass chips (CSS chip tier, blur 6 px). "Can I afford this?" is a white
  button with hero-blue text. **Supersedes the Phase 16 white Safe to Spend card.** The red card on a shortfall stays.
- **Panels:** no visible border in light (one faint two-step shadow), 14 px corners; Dim/OLED use the border, no shadow.
- **Type:** page titles 28/34 weight 700, -0.02em; section titles 15/20 weight 600; the subtitle sits under the title.
- **Copy:** shorter intros (Capture, Import, Privacy, demo banner "Sample data. Nothing is saved."). Text that
  qualifies a figure (Reports, Ask, Insights, Settings sync notice, forecast notes) is kept word for word.
- **Categories:** a coloured dot plus the name; no filled pill. **Budget amounts:** quiet inline inputs, a border on
  hover, an accent ring on focus; "Set" in accent.
- **Liquid Glass (plugin tiers):** tab bar and Add (refraction, Phase 16c); phone top-bar buttons (Ask, Capture, More)
  are round glass with the plugin rim and refraction (Chromium only, plain blur elsewhere); the More sheet uses the
  **menu tier** (blur 22 px + 55 % surface wash). Form and figure dialogs stay solid (readability first). More contrast
  or reduced transparency: all of these turn solid.
- **Motion:** each screen fades in and rises 8 px (220 ms; content is interactive at once); the sidebar's current item
  is a sliding highlight (Animate UI Highlight, parent mode); buttons press to 98 %; the pace and forecast lines draw in
  once on arrival (700 ms) and never on later renders. Reduced motion: no movement, no draw-in.
- **Native:** brought to this look in Phase 18 (below). Web-only: Liquid Glass SVG refraction, Animate UI and the CSS.

### Phase 17b (2026-12-05): phone tab bar, icons + current name (owner chose option B)

- **Rule:** the five tabs show icons only (24 px); the **current** tab shows its icon and name side by side (name 13 px,
  weight 600, accent) inside the lens, with 16 px padding, so the name never touches the lens edge (≥ 12 px clearance
  each side, tested at 375 and 430 px). Other tabs keep the name as visually hidden text plus `aria-label`; every tab
  stays a 44 px target. Under 370 px the bar stays icon-only (existing rule).
- **Why:** with five labelled tabs the lens was exactly as wide as the text, so "Transactions" touched its edges
  (owner: "the words are not nicely inside the circle"). Option A (all labels, wider tabs) was offered and declined.
- **Lens geometry:** measured with sub-pixel rects and re-measured when any tab resizes (font load), so it sits exactly
  on the tab. **Supersedes** "labels ≥ 13 px on every tab from 370 px" (Phase 10G/11A).

## Phase 18 (2026-12-05): the native app in the Phase 17 look

Owner: "Go ahead with 1" (bring the native app up to the web's Phase 17 / 17b look).

- **Shared tokens now carry the Phase 17 palette** (`packages/design-system/src/tokens.ts`): light ground #F3F5F9,
  text #0B1220 / #4A5363 / **#545D6F**, icon grey **#808999**, border #E6EAF0 / #CFD5DF; Dim #0C0F15 / #141922 /
  #1B212C, text #F5F7FA / #A6AEBD / **#9AA2B1**; OLED #000 / #0B0E14; new `hero` / `heroEnd` (light #2457D6 →
  #1A44B5, dark #1F48B8 → #142F7E); `radius.card` 14. The web's overrides use the same values, so both apps match.
- **Three web values changed to pass the existing contrast rules** (bold above). The third grey was 5.3:1 on pressed
  rows (rule ≥ 5.5:1); the icon grey 2.4:1 (rule ≥ 3:1); Dim's second and third greys were identical (rule: three
  distinct steps). The new values meet all three; the web's look barely changes.
- **Native tab bar** = the web's 17b bar: a full-width pill, icons only, the current tab's icon and name side by side
  in the lens (16 pt padding), Add a 56 pt round accent button above the bar on the right (never hides; drops when
  the tabs slide away). iOS 26 native glass, earlier iOS blur, Android a solid surface (unchanged `Glass`).
- **Native Safe to Spend:** the shared hero gradient (react-native-svg, 155°), glass-style chips for "a day" and
  "Why?" (Why? keeps a 40 pt target), a white "Can I afford this?" in the deep blue; the red card on a shortfall is
  unchanged. **Panels:** 14 pt corners, a soft shadow in Light, a hairline in Dim and OLED. **Section titles:** 15 pt
  semibold, text colour, sentence case (was 13 pt uppercase). **Page titles:** 28/34 bold. **Sample-data note:** one
  pill line, "Sample data. Nothing is saved."
- **Not done on native:** motion (screen fade, chart draw-in) and the Liquid Glass menu tier for More.

## Phase 18b (2026-12-05): web tab bar, the whole name and one smooth curve

Owner's phone check (iPhone, Safari): V2 "I want the full name to show inside the pill, maybe make the font a bit
smaller"; V3 "they look so sloppy, I want them smooth"; V4 "It worked but its not smooth".

- **Font kept at 13 px.** 13 px is the app's minimum text size, so the name is not made smaller. Instead
  `TabBar.tsx` works out every tab's width: the current tab = 16 + 24 (icon) + 6 + the name's own width + 16 px; the
  other four share the rest (each ≥ 44 px). The lens is exactly the current tab. Owner (follow-up): "I want the whole
  name to appear always", so there is no case where it is hidden or cut: on narrow screens the side space shrinks
  (16 → 6 px) and the gap (6 → 4 px), and under 350 px the bar sits 4 px from the screen edges with 3 px inner side
  padding. Measured: "Transactions" (the longest, 83 px) fits whole at 320 px with the other tabs at 44 px.
  Supersedes the older rule that hid every name under 370 px (the other tabs' names stay hidden, as icons).
- **One curve, no bounce:** cubic-bezier(0.32, 0.72, 0, 1), 380 ms, for the lens (position and width together), the tab
  widths and the name opening. The old lens curve (y 1.15) overshot, and its position and width ran at different
  speeds; the tabs jumped to their new widths. Hiding on scroll: the bar and Add both use the same curve (360 ms),
  with no bounce on Add. Dragging: the lens follows the finger with one fixed width, slightly enlarged, and settles
  on the curve when let go. Reduced motion: no tab bar transitions.
- **Supersedes** Phase 17b's lens rules (browser-sized tabs, the 1.15 overshoot curve, different durations).
- Tests: `e2e/phase18b.spec.ts` (lens = current tab ± 0.5 px, name unclipped and ≥ 13 px, tabs inside the bar, others ≥ 44 px, at 320/344/360/375/390/430; every curve in
  the bar has y ≤ 1; the lens moves frame by frame in one direction without passing its target; reduced motion).
  Verified in Chromium only; Safari on the iPhone still needs the owner's re-check (V2–V4).
- **Not done:** the native tab bar has not been given the same motion (owner has not tested it yet).

## Phase 18c (2026-12-05): web tab bar, every name always shown

Owner: "I want the name to always appear, on All of them, not when choosing it". **Supersedes the Phase 17b "icons
only" bar (option B)** and Phase 18b's current-name-only layout.

- Every tab shows its icon with its whole name under it; the current tab is accent, the others the second text grey.
  Five names side by side with their icons do not fit a phone, so they sit under the icons.
- **Tab names are 12 px** (owner: "maybe make the font smaller it some words are out of the bubble"). This is the one
  exception to the 13 px floor; everything else stays ≥ 13 px (`phase10a` names the exception and still checks it is
  never under 12 px).
- `TabBar.tsx` sets each tab's width: its name's width + side space (at least 44 px), plus an equal share of the space
  left. The current tab always gets ≥ 12 px either side (14 when there is room) so its name stays inside the lens's
  rounded ends (the words poked out at the corners before); the other tabs' side space shrinks first (8 → 2 px).
  Tabs do not clip, so a name is never cut. Checked at 320, 344, 360, 375, 390 and 430 px.
- The lens is exactly the current tab (icon and name inside it) and keeps Phase 18b's one smooth curve.
- Tests: `e2e/phase18b.spec.ts` (all five names visible, whole, inside their tab, under their icon, 12 px; the current
  name's four corners inside the lens's capsule shape with ≥ 12 px either side; tabs ≥ 44 px and inside the bar; lens =
  current tab; at 320–430 px); `phase10b`, `phase11a`, `phase17` updated from the
  17b rule. Verified in Chromium only.

## Phase 18d (2026-12-05): the sample-data note on phones

Owner (iPhone): the "Sample data" note "goes down but its mixed with the settings and capture" buttons. Both were pinned
to the top, so after scrolling the note sat under the round Ask, Capture and More buttons. On phones (≤ 900 px) the
note now sits at the top of each page and scrolls away with it; only the round buttons stay pinned. Desktop keeps the
note pinned. The note's wording is unchanged and it still opens every screen. The update notice moves to the top on
phones, as without the note. The native app already scrolled its note with the page. Test: `e2e/phase18d.spec.ts`.

## Phase 19a: Net worth (web + native)

- Hero card: the net worth figure (cents split, as elsewhere), one change line ("Up $X since Oct 14"), a single line chart
  in the accent colour over a soft accent area (no axis grid; first date and "Today" only), then You own / You owe /
  Cash minus card debt.
- Two cards, What you own and What you owe (side by side ≥ 900 px, stacked below), grouped with small bold group heads.
  Each row: name, a quiet "Value from Nov 4" line (warning colour when older than 90 days), the amount, and one
  secondary **Update** button. Account rows link to their balance; they have no Update.
- All other actions (Rename, Sold/Paid off, Remove, removing one past value) live in the Update dialog, so phone rows
  stay one line. Rows keep the amount beside the name on phones.
- Native: the same order in cards; holding rows are the button (Update in accent text); add/update in a modal.

## Not yet done (later phases)

- Screen-level layout work: Reports chart axis and palette; What-if, Ask, Capture, Import and Settings have the
  direction B surfaces and type but no screen-level rework (see the Phase 10 audit).
- Native Liquid Glass (iOS 26) would need
  the `expo-glass-effect` package (a new dependency, not approved yet) and device testing.
- The native app uses the new type scale through the shared tokens; its screens were checked by unit tests and bundle
  export only, not on devices.

## Landing page (apps/landing)
Same tokens, font and accent as the app. Shape rule: buttons are pills, cards 24 px, phone frames 44 px. Glass (nav pill,
FAQ panel, the "On your phone" card) is the liquid-glass recipe: near-clear tint, three-highlight rim, refraction from
`liquidGlass.ts` in Chromium, plain blur elsewhere, solid under reduced transparency or more contrast. A fixed backdrop of
blue-family glows sits behind it (glass needs something to bend). Motion: the app's ease-out curve; reveal on scroll once,
hero parallax, a crossfading sticky phone for "How it works"; all off under reduced motion. Primary button text uses
`--c-accent-text` (dark mode's accent is light blue, so white text would fail contrast). Text ≥ 13 px.

## Phase 19c: "Your bank should show today" (Home, web and mobile)

A plain grouped list right after Safe to Spend: account name on the left, posted balance on the right (semibold, same
row style as Home's Accounts list), a 13 px pending line under the name only when something is pending, and one 13 px
note at the end. Heading on the left, the "Check against my bank" link on the right, as the other Home section titles.
No total row and no hero figure: Safe to Spend stays the one large number on Home.

## Phase 19b: Household owners

Owners stay out of the way until someone is added: no filter, no "Shared" labels, no owner field before that. Net worth
puts the filter (segmented on web, chips on the phone) between the page title and the figure it changes, with one
13 px line saying what is left out. Item rows add " · Name" to their existing hint line instead of a badge. The owner
field is a select on web and chips on the phone, with Shared last.

## Phase 19d: Bar style (Liquid / Classic)
- Phones only (web ≤ 900 px, and the native app). Liquid is the default; Classic is chosen in Settings → Preferences.
- **Liquid:** top = a 46 px round glass menu button (More) on the left and one 46 px glass pill on the right holding Ask
  and Capture (the buttons inside paint no surface of their own). Bottom = the floating capsule with the lens. Light
  glass: 62 % white, blur 16 px, saturate 190 %, a white sheen over the top 60 %, rim of three inset highlights. Tab
  names in ink #0B1220 (current: accent on a 90 % white lens). Dark: 68 % veil of the ground, names #EBEBEB, current
  white on a 14 % white lens, accent icon. Tokens `--lq-*` in boardui.css.
- **Classic:** solid `--c-surface` bars. Top: "Clarity" 20 px bold left, plain 44 px icons right, hairline under.
  Bottom: docked edge to edge, hairline on top, the home indicator area inside the bar; current tab on an accent-soft
  pill. Add floats 22 px above it.
- More contrast or reduced transparency: both styles solid.

## Phase 19e: Net worth change chip
- Under the net worth total: a pill (999 px radius, 14 px semibold, 4/12 px padding, 15 px arrow) holding the existing
  change sentence. Up: positive tint with the positive colour mixed 10 % toward black (5.23:1); down: negative on its
  soft tint (5.39:1); flat: secondary text on the muted surface. Until there is a trend, the plain line stays.
- No percentages on net worth: with debts the starting value can be negative or near zero.

## Phase 19f: Clear bar style
- A third Bar style for phones: Clear, the see-through glass (owner's iOS 26 reference). Same shapes as Liquid.
- Web: fill 16 % white, blur 2 px saturate 160 %, a brighter rim with a soft inner glow, a clear lens (34 % white).
  Dark: smoky 42 % grey, blur 1 px, glossy rim lit top-left and bottom-right, a dark lens (50 % black). Stronger rim
  refraction than Liquid (Chromium). Names and icons carry a halo in the opposite tone; that halo, not the fill, keeps them
  readable (ink on white 18.7:1, accent on white 6.2:1, rgb(245) on black 19.3:1).
- Native: Apple's clear glass on iOS 26 (`glassEffectStyle="clear"`), ultra-thin material on older iOS, 80 % surface
  on Android (no blur there, so not thinner).
- Liquid (frosted) was the default until Phase 19g; Classic unchanged. Solid in More contrast / Reduce transparency.
- Revision 2 (owner's guide, liquidglassdesign.com): Clear has no blur; Chromium bends and magnifies the page near the
  rims with a 2 % colour split; a 1.5 px specular ring brightest at the top left. Refraction, not frosted blur.
- Revision 6 (current, from the owner's screen recording): a smooth grey glass capsule with a 6 px blur, no shadow, no
  glossy ring, no fringe; a darker grey pill under the current tab; light grey names and current icon in dark.
- Revision 7 (current, owner's pick "B: fully clear"): no blur, 14 % tint, the page bends near the rims, a dark pill
  (45 % black) under the current tab, no shadow, sheen or glossy ring.

## Phase 19g: Clear by default, drag bubble
- Clear is the default bar style. Liquid and Classic remain in Settings → Bar style.
- Drag bubble (Clear, phone width): dragging along the tab bar turns the lens into a bubble 1.28× larger, 5 % white, with
  a white rim, a violet top edge and a blue bottom edge, above the names. The tab under it grows to 1.14×. Letting go opens
  that tab and the lens settles back to the resting pill. Reduced motion: no scale transition on the tabs.
- Native: same bubble on the lens; tabs are not magnified.

## Phase 19h: one glass for every glass control
- On phones, every control that was glass uses the bar's material and follows the Bar style: segmented controls (the
  track is the bar, the selected option sits on the tab lens), glass buttons, toasts, the update banner, the Capture bar.
- Add stays the blue call to action; chips on the blue Safe to Spend card keep white text on their own light tint.
- Classic: solid controls as before. More contrast and Reduce transparency: solid.

## Phase 19i: smoother, matte drag lens
- Dragging along the tab bar no longer makes a glossy bubble: the lens keeps its resting look, grows slightly (1.12 in
  Clear) and glides behind the finger; the tab under it grows to 1.06. Reduced motion: no glide.

## Phase 19j: the chosen tab is a visible pill
- Clear bar: the current tab sits on a pill that is clearly darker than the bar: 14 % accent in light, 72 % black on a 24 %
  grey bar in dark. The same pill marks the selected segment of phone segmented controls.

## Phase 19l: Clear on OLED
- On OLED's pure black the Clear bar is a denser grey (36 %) so the near-black chosen-tab pill still reads; the pill gets a
  faint 10 % white edge. Rule of thumb: the pill must differ from the bar by a visible step on every ground, not only Dim.

## Phase 20a: Spanish (es-419)
- Spanish runs 15–30 % longer. Text containers must wrap rather than clip: sidebar and settings-nav items use
  `height: auto` with a 36 px minimum (desktop) so a two-line name ("Importar estado de cuenta") grows the row.
- Short status chips use short Spanish words ("menos"/"más", "Al ritmo") rather than full phrases.
- Language switches on the landing page are a quiet text button with the language named in itself ("Español", `lang="es"`);
  on ≤420 px it shows "ES"/"EN" with the full name kept in `aria-label`.
- Exact UI names keep the glossary in PROJECT_MEMORY (Phase 20a); the decimal point and "$" stay as in English.
- (Phase 20b) "Disponible para gastar" names Safe to Spend only; a budget's "Left to spend" is "Queda por gastar", so the two figures never share a name. Kind labels are singular (Gasto, Ingreso); totals are plural (Ingresos, Gastos).
- (Phase 20b) Segmented options keep short Spanish ("2 semanas", "2 al mes") so they fit one line at 390 px.

## Phase 21 (2026-12-12): references refresh (web + native)
Owner brief: "make ours look better" using two reference UIs (a neutral iOS budget app; pastel finance dashboards) and
Copilot Money as examples. **Inspiration only:** no layout, artwork, wording or branding copied. Owner decisions kept:
Safe to Spend stays the blue card (Phase 17), Clear bars by default, outlined tab icons. Web CSS: `apps/web/src/styles/refresh.css`.
- **Budget headline = the dark "ink" card** (light #1D2433 → #0E121A; Dim #1E2533 → #141922 with the hairline; OLED
  #121722 → #0B0E14). White figure, 70 % white words (≥ 4.5:1, tested), a wallet chip, a 10 px bright meter
  (#7FA2FF → #4B78F4, red #FF8A8A when over) with the Today mark, spent and budgeted on the left, "N% of the budget spent"
  on the right. Only Budget uses ink; other screens keep the white headline card.
- **Budget rows (phones):** "$116.45 spent of [450.00]"; the budget amount sits in a soft filled pill so it reads as editable.
- **Reports month bars:** rounded pills; the chosen month is lit (blue/green gradient), the others faded to ~25 %; a dashed
  guide at the chosen month's spending with its amount in a pill at the left. The bars keep their spoken labels.
- **Reports month summary = three ring gauges** (Income, Spending, Net): 270° tracks on one scale (each amount over the larger
  of income and spending), an icon in the middle, the label and amount under it. The words are the figures; rings are decorative.
- **Where it went ring:** 18 px stroke, rounded segment ends with 3 px gaps; a sliver too short for round ends keeps square ends.
- **Motion (all once, all off with reduced motion):** gauges and Home budget rings sweep in (900 ms), ring segments sweep,
  This week's day bars rise with a 40 ms stagger, month bars grow (existing). Safe to Spend gets a soft corner sheen (max
  14 % white, away from the figure; removed with "more contrast").
- **Native:** the same ink card (`Meter tone="ink"`, `INK` colours in `src/ui/Meter.tsx`), gauges (`Gauge` in `src/ui/Charts.tsx`),
  lit month bars with the dashed guide, and the rounded ring segments.
- **Native motion (Phase 21b, 2026-12-12), the web's timings:** `src/ui/motion.ts` (React Native's own `Animated`, no new
  dependency). Gauges, the Where it went segments and the Home budget rings sweep in (900 ms, `EASE_OUT` = the web's
  `--ease-out`; Home rings 60 ms apart, at most 240 ms); meters grow from the left and This week's columns and the Reports
  month bars grow up (700 ms; columns and bars 40 ms apart); the Reports guide glides to the chosen month (320 ms) and
  bars fade between lit and dim (250 ms). Each runs once per mount. Charts keep their final geometry in their props; only
  a dash offset (SVG, JS thread) or a scale/opacity/translate (native driver) moves. Each Where it went segment's path now
  starts at its own angle so its dash can grow from there (same drawing as before, tested). Reduce Motion / Remove
  animations: everything drawn at once.
- **Start in view (Phase 21c, web + native):** chart animations start when the chart scrolls into view, not when the page
  opens, once per chart. Native: `Screen` provides a `RevealContext` and pings it on scroll; `useReveal()` measures the
  chart (`measureInWindow`) and starts it once its top is above the floating tab bar (window height − 60 pt) and its
  bottom below the top of the window; until then it is undrawn. Charts outside a `Screen` start at once. Web
  (`src/ui/reveal.ts`): a chart that appears more than 10 % of the viewport below the fold (or above it) is marked
  `data-reveal="wait"` and has no animation (it is complete, so printing, tests and "wait for animations" are unaffected);
  it is unmarked, and its animations run from the start, as it comes within 10 % of the viewport below the bottom edge.
  Charts on screen at load, hidden ones, and reduced motion are never marked.

## Phase 22 (2026-12-21): To review (web + native)
- Two groups: "Choose a category" (none suggested) first, then "Check the category", whose title row holds "Confirm all N".
- A row: category circle, payee, date and account, the bank's own words when they differ, amount; then the category, why it was
  chosen ("Same as last time", "Suggested by Clarity", "No suggestion", "Your choice") and Confirm. Row buttons are quiet
  (secondary; "Leave uncategorized" is ghost) because a statement repeats them many times.
- Below 1080 px the category and its button go on their own line under the payee; at 320 px a long button wraps under it.
- After Confirm the keyboard moves to the next row's button, or to the page title when the list is empty.

## Phase 23 (2026-12-21): "Timeline" (web + native; layout current, surfaces replaced by Phase 24)
Owner asked to "revisit the design", saw two directions on a canvas, and chose "Build A Timeline". Presentation only: every
figure still comes from the engine. Web CSS: `apps/web/src/styles/timeline.css` (last layer). Shared logic and words:
`packages/data/src/homeTimeline.ts`.
- **Ground and sections:** white ground (Dim #0C0F15, OLED black). A section is an 18/24 bold title and rows with hairlines; no
  box, border or shadow. Dialogs, menus and toasts are still surfaces.
- **One blue card:** Safe to Spend, flat #2457D6 (Dim #1F48B8), 20 px corners, 72 px figure (phones 13.5 vw, at most 52 px).
- **The line** on that card: today → end of the Safe to Spend period. Bright to the lowest point, then faded; a ring at the
  lowest point with its date and amount; green pins for paydays above, ticks for bills below. Phones name the first payday,
  wide cards each one that has room. The picture is one image with a spoken summary; "Lowest Dec 1: $2,621.42" stays text.
- **Home order:** Safe to Spend, attention and To review (only when needed), Next up, budgets, Your bank should show. From
  1100 px the last three sit side by side under the card.
- **Next up:** each item to come this month and what it leaves (projected cash at the end of its day). The whole row opens Mark
  paid / Record. Phones start with three. An item that does not move cash (on a card, amount unknown) shows no "leaves".
- **Budgets on Home:** "$720.75 left in budgets", then one coloured bar per category. The pace chart and rings are not on Home.
- **Your bank should show:** bank accounts, then cards as "owed"; **Balance details** (closed) holds the recorded, month-end and
  lowest balances, which exist nowhere else as figures.
- **Not on Home any more:** recent transactions (the top of Transactions), the checklist's "3 of 8 done", the budget rings.
- **Top bar (phones):** the screen's title, Ask (glass styles also Capture), More, and Add at the right end (44 px). The floating Add button is gone.
- **Bar style:** Classic (solid) is the default and comes first; Liquid and Clear remain in Settings. A stored choice is kept.
- **Budget:** the headline is text on the ground ("$239.25 spent of $960.00"), a 12 px bar with Today. The ink card (Phase 21) is gone.
- **Buttons:** flat accent, 14 px corners. **Categories:** a coloured dot and the name.
- **Table cells keep their tints** (hover, selected, new row, What-if) and the sticky heading row is painted: never set table
  backgrounds with a blanket `!important` rule.

## Phase 24 (2026-12-22): "Soft cards" (web + native; current)
Owner's reference: Copilot Money's app. Order, words and figures are Phase 23's; this changes surfaces and colour. Web CSS:
`apps/web/src/styles/soft.css` (last layer).
- **Ground:** #F5F7FB (Dim #0C0F15, OLED black). **Cards:** white, 20 px corners, hairline, soft shadow; Dim #141922 and OLED
  #0B0E14 with a hairline and no shadow. Padding 16 to 18 px; 10 to 14 px on phones up to 340 px wide.
- **Home's top** is blue (#2457D6, Dim #1F48B8) and fades into the ground behind Safe to Spend. White text on it (6.2:1, 7.9:1).
  No other screen has it.
- **Safe to Spend:** a white card, 24 px corners, figure in the text colour, red when Short by. The line is the accent, paydays
  green. "Can I afford this?" is the accent button.
- **Category icons:** the category's colour on a 13 % tint of it (dark 22 %), rounded square, at least 3:1.
- **Budgets on Home:** a ring per budget (spent share, the category's colour; red when over), the amount left, the name. Three across.
- **Transactions on phones:** icon, name, then date and category.
- **Not used:** emojis or illustrations.

## Phase 25 (2026-12-22): Planning on phones
Long lists show their first three rows, then a full-width blue row that says how many more there are and closes them again
("Show fewer"). A list you edit rarely is one closed card: its name, the item count and the monthly total. Warnings, the lowest
balance and what is not included are never inside a closed fold; the low-point explanation opens itself on a shortfall. Folds
are at least 44 px tall. Up to 760 px wide only.

## Phase 25b (2026-12-22): Clear bars by default
Phones start with the Clear bars (see-through glass, floating; Phases 19f–19j). Liquid and Classic stay in Settings →
Preferences → Bar style. This replaces "Classic is the default" from Phase 23.

## Phase 27: "Daybreak" (current; web + native)

- **Sky.** Every screen sits on a slowly moving sky of soft colours; at night it has stars. Six colours in Preferences, each in
  Light, Dim and OLED. Only the sky, accent, ink and liquids change; layout, type and meaning colours do not.
- **Glass.** A section is a clear pane with a lit top edge, 26 px corners. Inputs, menus and dialogs are near-solid so text reads.
- **Home.** Safe to Spend stands on the sky, not in a card. Under it the sun travels from today to the end of the window: swipe,
  tap or use the arrow keys to see a later day's projected balance. Larger dots are paydays, small ones bills, the ring the lowest day.
- **Budget.** One tile per budget, filled with liquid to the share spent. The amount left is the figure; the words say the rest.
- **Main action.** One dark ink button in light, white at night, with round ends. Text links use the accent.
- **Contrast.** Text ≥ 4.5:1 on every sky colour, greys ≥ 5.5:1 on panels, icons ≥ 3:1.
- **Motion.** The sky drifts, digits roll, liquid rises once then sways, the sun nudges twice as a hint. Reduce Motion stops all of it.
- **Narrow phones.** Under 360 px tiles drop their icon first. Words are not broken and amounts are never cut.

## Phase 28: Insights findings

- **One shape.** Icon, name with one or two tags, one plain sentence, at most one button, then "More". Figures, reasons, payments
  and Mark as reviewed / Dismiss are under "More". A caution about the finding itself is never hidden.
- **Nothing found is one line.** No illustration or large "None"; "How this is compared" holds the explanation.

## Phase 29: charts and the starter page (web + native)

- **Two amounts compared.** One row per week: this month's bar solid blue and taller, last month's grey-blue and thinner, each
  with its amount at its end. One scale from zero, no minimum length; an amount below zero has no bar. Never dashed: it read as "planned".
- **Ring.** Square ends, equal gaps, at most five categories and one grey part for the rest (six categories are all drawn).
  Colours `--ring-1` to `--ring-6`; a category keeps its colour on Planned, Spent and Left. One line per category: mark, name,
  share, amount. Category icons keep their own colours elsewhere.
- **Starter page.** Always the brand's blue (sky, main button #2559DB, focus), also on the passphrase and restore steps; the chosen
  colour starts inside the app. One headline, one sentence, three actions of falling weight, one privacy line that opens. The
  preview is Home's own Safe to Spend on the sample data, labelled "Sample data"; nothing is saved.

## Phase 11C: readable names on the Clear bar, and the out-of-date message
- **Clear bar:** every name keeps at least 4.5:1 over anything behind it, in all six colours, light, Dim and OLED. Light has a 64 % tint;
  dark keeps its 52 % tint and halves the brightness of what shows through. The pill, blur and names are unchanged.
- **Out-of-date message:** a card in the layout, under a form's title or at the top of the page; 14 px text and a 44 px button; it stays in view
  while scrolling and never lies over a field. Floating banners are only for messages that can wait.
- **Screens arrive** with the same fade and 8 px rise (220 ms), in CSS.
