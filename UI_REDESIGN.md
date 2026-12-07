# UI Redesign — Design System

Source: Valorant official identity (playvalorant.com tokens), Aim Lab /
KovaaK's / tracker.gg patterns, 2026 dark-tool trends. Research synthesis
from web sources (see parent task report). This file is the single source of
truth for the redesign on branch `ui/redesign`.

## Identity (do not invent a new brand)

Valorant, refined — not a reskin. Dark navy + Valorant red + bone text,
hard corners, condensed display type. The tool must still read as a
precision instrument, not a marketing page.

## Palette

| Token                 | Value     | Use / contrast                                                                                                        |
| --------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| `--color-void`        | `#0F1923` | Page background (official Valorant bg, never pure black)                                                              |
| `--color-panel`       | `#1A242E` | Cards                                                                                                                 |
| `--color-panel-2`     | `#212D39` | Raised / hover surface, inputs                                                                                        |
| `--color-line`        | `#2A3641` | Hairline borders                                                                                                      |
| `--color-fg`          | `#ECE8E1` | Bone body text — ~14:1 on void                                                                                        |
| `--color-dim`         | `#9AA6B1` | Secondary text — ~7:1 on void, safe at 12px                                                                           |
| `--color-accent`      | `#FF4655` | Valorant red — CTAs, verdicts, active states. White text on it is 4.5:1 (AA, just); never small red body text on dark |
| `--color-accent-2`    | `#FF6B73` | Red hover / light red text                                                                                            |
| `--color-accent-deep` | `#D62836` | Pressed state                                                                                                         |
| `--color-good`        | `#52F485` | Success (kept from before — brighter than #22C55E, better on navy)                                                    |
| `--color-warn`        | `#F5B942` | Warning                                                                                                               |

## Typography

- Display: **Oswald** 600/700, uppercase, tight leading (0.95–1.1) — free
  Tungsten stand-in, loaded via `next/font/google` (self-hosted at build,
  no runtime CDN; CSP `font-src 'self'` still holds). Fallback:
  `"Arial Narrow", Impact, sans-serif`.
- Body/UI: **Inter** 400/500/700. Fallback: system-ui stack.
- Numbers/stats: **JetBrains Mono** 400/500/700, tabular numerals so
  results don't jitter. Fallback: ui-monospace stack.
- Scale (fluid where it matters): hero `clamp(3rem, 9vw, 6rem)` display;
  H1 `2.5rem`, H2 `1.75rem` display; eyebrow/label `0.75rem`, 700,
  uppercase, tracking 0.18em; body `0.9375–1rem`, lh 1.6; button `0.875rem`,
  700, uppercase, tracking 0.08em. Body text never below 13px.

## Geometry & spacing

- Radius: **2px** on cards, buttons, inputs, panels (Valorant hard
  corners). Pill (999px) only for tier/confidence badges. No soft shadows;
  hairline borders + a 2px red top-stripe on featured cards instead.
- Spacing: 4pt base — 4/8/12/16/20/24/32/40/56/72. Section padding
  56–72px desktop, 24–32px mobile. Card padding 20–24px (32px only on
  the results hero). Max content width 1152px (max-w-6xl).
- Primary CTA skew: hero CTA only, `-6deg` with counter-skewed label.
  Skewing every button would look gimmicky.

## Components

- **Buttons:** primary = red fill, white text, hover `#FF6B73`, pressed
  `#D62836`, disabled 40%. Ghost = transparent, 1px bone/30 border;
  hover fills bone with dark text. Focus-visible everywhere: 2px solid
  accent outline + 2px offset (never `outline:none` without replacement).
- **Inputs:** bg panel-2, 1px strong border, bone text, radius 2px;
  focus = red border + red ring; error = red border + red 12px message
  with icon (never colour alone). DPI/sensitivity right-aligned mono.
- **Cards:** bg panel, 1px hairline, radius 2px; hover = border
  brightens toward red + translateY(-2px), no shadow. Stat card anatomy:
  12px tracked label (dim, uppercase) → 32px value (mono/display) →
  12px context line.
- **Panels with a top stripe:** results hero, setup form, trend chart —
  2px red gradient stripe at the top edge.
- **Stepper:** Setup → Test → Results, persistent, current step red,
  done steps green check, future steps dim. On setup + results pages.
- **Tables:** sticky header, hairline dividers, row hover, best row
  highlighted with a red left border + tint.

## Test screen (do not clutter)

- Arena stays near-black and empty: no gradients, no decoration inside
  the canvas. HUD is the only chrome — restrained glass
  (`rgba(15,25,35,0.85)` + blur), display-font test title, mono
  progress counter, candidate sensitivity + eDPI on the right.
- Ready/pause overlays: same glass, display title, one clear primary
  action, Esc hint as a `<kbd>` chip. Pause uses a warm icon, ready
  uses the red crosshair mark.

## Motion

Tokens: fast 100ms (hover/press), standard 180ms (cards), slow 260ms
(panels), cinematic 420ms (verdict reveal only). Easing
`cubic-bezier(0.65, 0, 0.35, 1)`. Motion is feedback, not decoration:
press scale 0.98, card lift 2px, count-up only on the results hero
number (skipped under reduced motion). Under
`prefers-reduced-motion: reduce`: no transforms/translations/count-ups,
opacity fades only.

## Responsive

Breakpoints 480 / 768 / 1024 / 1280. Mobile: single column, stepper
collapses to compact "2/3 · 测试", primary CTA full-width, min touch
target 44px. Desktop: setup form single column with live summary card
inside the form (kept, restyled); results bento 2fr/1fr where used.

## Page-by-page changes

- **Home:** oversized Oswald hero, red CTA (skewed), test-type strip,
  numbered 01/02/03 how-it-works cards, result demo rebuilt as a
  bento with a range bar + confidence bar, "why not copy pros" kept.
- **Setup:** stepper, form panel with red top stripe, sectioned
  inputs, larger mode cards with check mark, bigger eDPI hero readout,
  crosshair swatches with ring focus.
- **Test:** cleaner HUD (display title, mono counter), restyled
  ready/pause overlays, resume card, pointer-block page. Arena
  untouched.
- **Results:** recommendation hero (display numerals, range bar,
  confidence bar, copy button), score cards with per-item bars,
  profile/analysis panels with stripes, candidate table with sticky
  header + best-row highlight, next-steps panel.
- **History:** trend panel with stripe, record rows with verdict tag,
  sticky details panel, better empty state.
- **Global:** Navbar with display wordmark + red CTA, focus-visible
  rings, 2px radii, bone/dim text tokens.

## What was deliberately NOT changed

Scoring, sensitivity math, test logic, routes, localStorage schema,
copy meaning. No light theme. No external font/CDN at runtime
(`next/font/google` self-hosts at build time).
