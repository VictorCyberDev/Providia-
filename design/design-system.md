# Providia Design System v1.0

> Derived from the **Design System** board (`design/canvas/DesignSystem.dc.html`, text in `design/canvas-text/DesignSystem.txt`). The implementation tokens are in `design/tokens.css` and mapped to Tailwind in `src/app/globals.css`.

**Calm, clear, one green.** No logo existed, so the board proposes one: a single-stroke **P** whose bowl opens forward, guided by a small four-point star. There is one accent, **Providia Green**. It reads as growth and money, and in the product it means "safe / verified". Everything else is a warm neutral.

## Logo

| Asset | Rule |
| --- | --- |
| Primary lockup | `providia`, Inter 720, −4.5% tracking, lowercase. Clearspace = the star's width on every side. |
| On dark | The accent lifts to `#3CD6A3`. |
| App icon | Mark only below 48px. The star is never removed. |
| Files | `design/logo-mark.svg`, `design/logo-lockup.svg`, `design/app-icon.svg` |

## Colour

Dark mode is **not inverted**. Surfaces step up in lightness for depth (bg → surface → surface 2), and the accent brightens. Every text pair meets WCAG AA 4.5:1. Trust states always use an icon and a label, never colour alone.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| Background | `#F5F6F4` | `#090D0B` | Page ground |
| Surface | `#FFFFFF` | `#121815` | Cards, sheets |
| Surface 2 | `#ECEFEC` | `#1A221E` | Grouped rows, fills |
| Ink | `#0D1310` | `#EEF3F0` | Primary text |
| Ink 2 | `#3F4943` | `#B7C1BB` | Secondary text |
| Ink 3 | `#5C6660` | `#8F9A94` | Captions (AA) |
| Accent | `#0A7A5A` | `#3CD6A3` | Primary fills. Light: white text at 5.3:1. Dark: fill with dark ink. |
| Accent text | `#08664B` | `#5FE3B7` | Links |
| Accent soft | `#E2F1EA` | `rgba(60,214,163,0.14)` | Verified chip, soft buttons |
| Warning | `#9A4705` | `#F5AE6B` | Amber: deadlines and "check" states |
| Warning soft | `#FCEFDF` | `rgba(245,174,107,0.14)` | |
| Danger | `#B42318` | `#FF8F80` | **Only** for Warning listings and destructive actions |
| Danger soft | `#FCEBE9` | `rgba(255,143,128,0.14)` | |
| Glass | `rgba(255,255,255,0.74)` | `rgba(18,24,21,0.72)` | Blur 20–24, saturation 1.6 |
| Line | `rgba(13,19,16,0.09)` | `rgba(238,243,240,0.10)` | Hairlines |
| Focus | `#0A7A5A` | `#5FE3B7` | 3px ring |

Tailwind classes: `bg-bg`, `bg-surface`, `bg-surface-2`, `text-ink`, `text-ink-2`, `text-ink-3`, `border-line`, `bg-accent`, `text-accent-ink`, `bg-accent-soft`, `text-accent-soft-ink`, `bg-warning-soft`, `text-warning`, `bg-danger-soft`, `text-danger`, `bg-glass`. Never hard-code hex values in components.

## Type

The typeface is Inter (OFL), with optical sizes on.

| Style | Size / line | Weight | Tracking | Sample |
| --- | --- | --- | --- | --- |
| Display | 56 / 60 | 740 | −0.04em | Your next scholarship, found for you. |
| Large title | 34 / 40 | 720 | −0.03em | Good morning, Chidera |
| Title 1 | 28 / 33 | 720 | −0.03em | Enter your JAMB score |
| Title 2 | 22 / 28 | 700 | −0.02em | Best matches for you |
| Headline | 17 / 22 | 650 | −0.01em | Delta Futures Engineering Scholarship |
| Body | 17 / 24 | 400 | −0.006em | We only ask for what this scholarship needs. |
| Callout | 15 / 21 | 450 | 0 | Full tuition plus a yearly stipend. |
| Footnote | 13 / 18 | 500 | 0 | Encrypted. Only you can see this. Delete anytime. |
| Caption | 11 / 14 | 600, uppercase | 0.02em | 6 DAYS LEFT |

- The type supports Dynamic and large text. All sizes are in rem at runtime, and layouts re-flow to one column at 200%.
- Use tabular numerals for countdowns, CGPA and money (`.tabular`).

## Space, radius, depth

| Group | Values |
| --- | --- |
| Spacing (4-pt) | 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 56 |
| Radius | 12 chip / box · 16 control · 22 card · 28 sheet · pill |
| Elevation | none · Card (`shadow-1`) · Float (`shadow-2`) · Glass (blur + hairline) · Sheet (`shadow-3`) · accent glow on the primary button (`shadow-accent`) |
| Touch | Targets ≥ 44px (primary 54px). Primary actions sit in the bottom third. The bottom nav has 54px targets plus the safe area. |

## Components

| Component | Rules from the board |
| --- | --- |
| **Buttons** | One primary per screen. Variants on the board: Continue (primary), Continue with Google (secondary), Save for later (soft), Email me a code instead (text), Delete account (danger). Pressed = scale 0.97. There is a disabled state. Primary height is 54px. |
| **Fields** | 54px tall, radius 16. Inline, friendly help ("Did you mean gmail.com?"). The phone field has a country prefix (`NG +234`) and a "Not verified" chip. Password strength hint: "Add 3 more characters. Longer is stronger." |
| **Trust chips** | Verified by Providia (green shield + label), Unverified (neutral, "check the official page"), Warning (red, with an icon). |
| **Chips** | Deadline ("6 days left", amber when close, never pulsing), country, funding, New, and the region segments Local · Africa · Global. |
| **Progress** | Profile ring (72%), small percentage ring (35%). |
| **Privacy line** | "Encrypted. Only you can see this. Delete anytime." with a lock icon. |
| **Opportunity card** | Headline, **2 lines**, deadline, match %, trust. Nothing else: no logos, no amount chips, no badge pile. |
| **Bottom nav** | Glass. Home · Explore · Applications · Vault · Me, plus a labelled **Ask** pill above the nav in the right thumb zone, with 112px clearance. |
| **States** | Every list has all five: loading (skeletons that match the layout), empty ("say why, then offer one next step"), error ("Couldn't load new matches. We'll retry automatically."), offline ("You're offline. Showing 12 saved opportunities."), success ("Saved. We'll remind you 7 days before."). |

## Iconography

- **Lucide** (ISC) is the production set: 1.8px stroke on a 24px grid, with round caps. **Phosphor** (MIT) is the fallback.
- Icons always come with a label. The exceptions are the nav bar and well-known actions (back, close, share), which carry `aria-label`s.

## Voice

Calm, specific and blame-free. Urgency is never manufactured.

| Do | Don't |
| --- | --- |
| "That code didn't match. Try again or get a new one." | "Error 401: invalid OTP entered by user." |
| "You're 80% ready. One document left." | "Hurry! Only 2 hours left to win BIG!" |
| "We're sending a lot of codes right now." | "Email limit reached (429)" |
| "It's not you. Your work is saved." | "Oops!" |

More rules from the self-critique notes:
- Red is used only for Warning.
- Deadlines are amber and factual ("6 days").
- "Sponsored" is an amber text label, never the green shield.
- Prices show as `[PRICE]` until they are set.
