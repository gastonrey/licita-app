---
name: EU Tenders AI
description: Agent-native, evidence-first EU public procurement intelligence.
colors:
  cobalt-signal: "#0B5FFF"
  cobalt-deep: "#0047CC"
  verdigris-proof: "#047857"
  mineral-paper: "#F5F8FC"
  elevated-white: "#FFFFFF"
  tint-mist: "#EBF2FB"
  observatory-ink: "#081224"
  observatory-soft: "#10203C"
  ink: "#0B1324"
  ink-light: "#1B2840"
  ink-mid: "#334155"
  muted-slate: "#526075"
  hairline: "#D8E2EE"
  control-border: "#C5D3E4"
  control-border-hover: "#8FA7C6"
  grid-line: "#E7EEF7"
  amber-warning: "#B45309"
  red-destructive: "#B42318"
typography:
  display:
    fontFamily: "Newsreader, Iowan Old Style, Palatino Linotype, Georgia, serif"
    fontSize: "clamp(2.6rem, 5vw, 4.15rem)"
    fontWeight: 500
    lineHeight: 1.06
    letterSpacing: "-0.018em"
    fontVariation: "'opsz' 6..72, 'wght' 500"
  headline:
    fontFamily: "Newsreader, Iowan Old Style, Palatino Linotype, Georgia, serif"
    fontSize: "clamp(1.75rem, 2.8vw, 2.35rem)"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Newsreader, Iowan Old Style, Palatino Linotype, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Public Sans, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.62
  label:
    fontFamily: "Azeret Mono, Cascadia Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.08em"
rounded:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "22px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "20px"
  space-6: "24px"
  space-7: "28px"
  space-8: "32px"
  space-10: "40px"
  space-12: "48px"
  space-16: "64px"
  space-20: "80px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-signal}"
    textColor: "{colors.elevated-white}"
    rounded: "{rounded.sm}"
    padding: "0 22px"
    height: "48px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-deep}"
    textColor: "{colors.elevated-white}"
    rounded: "{rounded.sm}"
    padding: "0 22px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.elevated-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 22px"
    height: "48px"
    typography: "{typography.body}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-mid}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "48px"
  input-field:
    backgroundColor: "{colors.elevated-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 15px"
    height: "48px"
    typography: "{typography.body}"
  price-card:
    backgroundColor: "{colors.elevated-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "28px"
  tag:
    backgroundColor: "{colors.tint-mist}"
    textColor: "{colors.cobalt-deep}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  site-header:
    backgroundColor: "rgba(255, 255, 255, 0.94)"
    textColor: "{colors.ink}"
    height: "68px"
  evidence-band:
    backgroundColor: "{colors.observatory-ink}"
    textColor: "{colors.elevated-white}"
---

# Design System: EU Tenders AI

## Overview

**Creative North Star: "El Expediente Europeo"**

EU Tenders AI behaves like a well-edited European public-procurement dossier: mineral-paper canvas, observatory-dark evidence bands, ink-blue type, cobalt signals, and verdigris proof marks. It should communicate civic authority, traceability, and calm precision to agents and integrators while remaining legible and reassuring to human procurement professionals. Every visual choice should feel authored for evidence-first intelligence, not borrowed from generic AI-generated SaaS.

The interface is editorial rather than decorative. Hierarchy is typography-led, data is framed as evidence, and motion is restrained to reveal and state changes. Atmospheric gradients and obsidian bands separate live-intelligence and evidence moments from the mineral canvas; they must never become a neon or glassmorphic showcase. Components stay precise and contained: hairline borders, restrained radius, functional shadows, and clear focus states.

**Key Characteristics:**
- Mineral-paper canvas with deep ink type and high-contrast obsidian evidence bands.
- Cobalt as the signal and action color; verdigris reserved for verified provenance and success.
- Typography-led hierarchy with Newsreader editorial display, Public Sans body, and Azeret Mono data labels.
- Hairline rules, restrained radii (6–22px), and functional shadows instead of heavy elevation.
- Editorial data presentation: ledger rows, evidence cards, and dense tables that reflow on mobile.

## Colors

The palette reads as a civic observatory on mineral paper: cobalt for signals and action, verdigris for verified proof, deep ink for reading, and a mineral-tinted dark surface for evidence moments.

### Primary
- **Cobalt Signal** (`{colors.cobalt-signal}`): primary action, active states, focus rings, signal lines, and accent marks.
- **Deep Cobalt** (`{colors.cobalt-deep}`): hover states, links, labels, and signal text on light surfaces.

### Secondary
- **Verified Verdigris** (`{colors.verdigris-proof}`): verified provenance, success states, live/healthy indicators, and positive data emphasis only.

### Neutral
- **Mineral Paper** (`{colors.mineral-paper}`): page canvas and quiet section background.
- **Elevated White** (`{colors.elevated-white}`): cards, controls, and elevated content surfaces.
- **Tint Mist** (`{colors.tint-mist}`): subtle selected, code, and tag backgrounds.
- **Observatory Ink** (`{colors.observatory-ink}`): deep evidence bands, CTA bands, and dark chart surfaces.
- **Observatory Soft** (`{colors.observatory-soft}`): nested dark cards and evidence containers.
- **Ink** (`{colors.ink}`): primary text and headings.
- **Soft Ink** (`{colors.ink-light}`): form labels and secondary dark text.
- **Mid Slate** (`{colors.ink-mid}`): body copy on light surfaces and nav links.
- **Muted Slate** (`{colors.muted-slate}`): metadata, captions, placeholders, and inactive labels.
- **Hairline** (`{colors.hairline}`): structural rules and card borders.
- **Control Border** (`{colors.control-border}`): input and secondary-control outlines.
- **Control Border Hover** (`{colors.control-border-hover}`): hovered control outlines.
- **Grid Line** (`{colors.grid-line}`): table row dividers and subtle surface boundaries.
- **Amber Warning** (`{colors.amber-warning}`): warning badges and caution states.
- **Destructive Red** (`{colors.red-destructive}`): errors and destructive states.

### Named Rules
**The One Signal Rule.** Cobalt is used on at most a small share of any screen — actions, focus, links, active states, and signal marks. Its rarity is what makes it read as a signal.

**The Proof-Only Green Rule.** Verdigris marks verified provenance, success, and healthy live states. Never use it as decorative contrast or a generic secondary accent.

## Typography

**Display Font:** Newsreader (fallback Iowan Old Style, Palatino Linotype, Georgia, serif)
**Body Font:** Public Sans (fallback system-ui, -apple-system, sans-serif)
**Label/Mono Font:** Azeret Mono (fallback Cascadia Mono, ui-monospace, monospace)

**Character:** An editorial public-record display serif paired with a calm civic sans for reading and a precise mono for evidence data. Headlines carry authored authority without startup heaviness; body copy stays quiet, legible, and institutional; mono is reserved for machine-readable codes, dates, amounts, provenance, and compact overline labels. Overline labels and form labels use Public Sans; the generic AI-template pairing of display grotesque plus geometric body plus developer mono is an explicit anti-reference.

### Hierarchy
- **Display** (500, `clamp(2.6rem, 5vw, 4.15rem)`, 1.06, -0.018em): landing hero headline only, with `text-wrap: balance`.
- **Headline** (600, `clamp(1.75rem, 2.8vw, 2.35rem)`, 1.12, -0.015em): section headings; secondary-page h1 uses the `--text-3xl` step (`clamp(2.1rem, 4.1vw, 3rem)`).
- **Title** (600, 1.125rem, 1.25, -0.015em): card titles, h3, and FAQ summaries.
- **Body** (400, 1rem, 1.62): paragraphs, descriptions, and reading copy; `.band-lead`, FAQ answers, and coverage notes are constrained to 34rem (~65–75 rendered characters) with `text-wrap: pretty`.
- **Label** (600, 0.75rem, 1.2, 0.08em uppercase): Azeret Mono for provenance metadata, codes, tags, and data tables; Public Sans 600 handles kickers, eyebrows, plan labels, and form labels.

### Named Rules
**The One Display Moment Rule.** Reserve the largest display scale for the primary hero headline; section hierarchy uses headline and title steps rather than repeating hero scale.

**The Quiet Mono Rule.** Azeret Mono is for codes, dates, numbers, provenance, and compact data labels — never for prose or decorative eyebrows. Use `font-variant-numeric: tabular-nums` for data columns and counters.

The operator dashboard intentionally uses a denser registry sub-scale (roughly 0.625–0.95rem) for high-density monitoring; public surfaces use the type ramp above.

## Layout

The page system sits on a 78rem content measure (`--content-width`) with 24px side padding (`--space-6`), tightening to 16px (`--space-4`) at 768px and below. The homepage uses full-bleed bands with an inner 78rem container; secondary pages sit in the centered content shell. Vertical band rhythm is `clamp(3.25rem, 6vw, 5.5rem)` (`--section-pad-y`).

Desktop compositions favor editorial splits: hero 1fr / 1.06fr, evidence 0.92fr / 1.08fr, FAQ 0.72fr / 1.28fr, and ledgers with hairline-column grids. The four-column pricing grid collapses to two columns at 1024px and one at 768px; the four-column source ledger follows the same 4 → 2 → 1 reduction. Split sections collapse to one column at 900px. Navigation remains sticky at 68px (`--header-h`) and switches to a burger menu at 720px, where a sticky bottom CTA appears. Data tables switch to stacked label/value cards below 860px and adjust further at 720px. The spacing system is 4px-based, using 4–80px steps for padding, gaps, and internal rhythm.

## Elevation & Depth

**Tonal with functional shadow.** Depth comes primarily from tonal layering: Mineral Paper canvas, white surfaces, and Observatory Ink bands. Shadows are subtle and functional: controls get a faint resting affordance; primary buttons and cards lift on hover; the sticky header gains a soft shadow when scrolled. Atmospheric radial gradients appear only inside the hero and dark bands, never as neon glows.

### Shadow Vocabulary
- **Resting surface** (`0 1px 2px rgba(8, 18, 36, 0.05), 0 1px 1px rgba(8, 18, 36, 0.03)`): small cards and subtle resting separation.
- **Control** (`0 1px 2px rgba(8, 18, 36, 0.04)`): inputs, secondary buttons, language switch, and compact controls.
- **Elevated card** (`0 12px 32px rgba(8, 18, 36, 0.08)`): featured pricing card and elevated panels.
- **Primary action** (`0 2px 6px rgba(11, 95, 255, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.22)`): cobalt primary button at rest.
- **Primary action hover** (`0 8px 22px rgba(11, 95, 255, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.24)`): cobalt primary button on hover.
- **Obsidian card** (`0 20px 44px rgba(4, 10, 22, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.08)`): dark evidence inspector container.

### Named Rules
**The Functional Shadow Rule.** Surfaces are tonal at rest. Shadows explain affordance, hover lift, or evidence elevation — they do not decorate empty space.

**The Mineral Atmosphere Rule.** Gradients are low-contrast mineral washes within the existing canvas and obsidian bands; no neon halos, purple mesh reveals, or glassmorphism beyond the translucent sticky header.

## Shapes

The form language is precise and architectural. Small metadata and tags use 6px radius (`--radius-xs`), buttons and controls use 10px (`--radius-sm`), structural panels use 16px (`--radius-default`), and cards/CTA shells use 22px (`--radius-lg`). Borders are hairlines (`1px`), with `2px` rules reserved for starting marks such as workflow columns or API surface lists. Shapes are rectangular with gently eased corners — never pill-shaped except where a circular mark or live-status dot is semantically a dot.

### Named Rules
**The Hairline-First Rule.** Use 1px hairline rules and tonal contrast to structure the page; reach for 2px rules only to mark the start of a significant editorial block, and reserve heavy shadows for genuine elevation moments.

## Components

### Buttons
- **Shape:** 10px radius, 48px standard height (40px small, 54px large), 1px border.
- **Primary:** cobalt gradient (`#1E6EFF → #0B5FFF → #004EE0`), white text, Public Sans 600, horizontal padding 1.4rem (1.75rem large), subtle inset highlight. Hover deepens the gradient, lifts 1px, and increases shadow; active returns to rest; disabled drops to 60% opacity.
- **Secondary / Ghost:** secondary uses an elevated-white surface with a 1.5px control border and ink text; ghost is transparent with mid-slate text and a tint background on hover.
- **Focus:** 2px cobalt outline with 3px offset on all interactive elements.
- **Arrow behavior:** primary arrow buttons translate the arrow 4px on hover.

### Chips and Tags
- **Style:** 6px radius, Tint Mist background, 1px cobalt-tinted border, Azeret Mono 600 at 0.75rem, Deep Cobalt text; badges use 12% semantic tint backgrounds with semantic text colors.
- **Behavior:** compact, non-interactive markers for metadata, source provenance, and status; never use badges as decorative stickers.

### Cards and Containers
- **Corner Style:** 22px radius for price cards and CTA shells; 10px for smaller data containers.
- **Background:** elevated white on light bands; Observatory Ink/Soft for evidence and CTA bands; price card featured state adds a subtle cobalt top tint.
- **Border:** 1px hairline; featured card switches to cobalt.
- **Internal Padding:** 28px for price cards, 20–24px for evidence content, 16–24px for CTA shells.
- **Hover:** price cards lift 4px with a soft shadow; dark evidence cards are stable, with state changes handled inside the card.

### Inputs and Fields
- **Style:** 48px height, 10px radius, elevated-white fill, 1px control-border outline, 15px horizontal padding, Public Sans 0.9375rem; labels are 0.8125rem 600 in soft ink.
- **Focus:** cobalt border plus a 3px `rgba(11, 95, 255, 0.24)` ring; hover darkens the border. Mobile inputs step up to 16px text to avoid browser zoom.
- **Error / Disabled:** invalid fields show red field messages and `aria-invalid`; disabled controls reduce opacity and drop shadows.

### Navigation
- **Style:** sticky translucent-white header (94% opacity, 14px backdrop blur) with a hairline bottom border; on scroll it gains a soft shadow.
- **Typography:** Newsreader 600 at 1.375rem for the brand; Public Sans 500 at 0.875rem for links in mid-slate, cobalt-deep on hover.
- **Actions:** compact cobalt CTA and bordered language switch; below 720px links collapse into a burger-opened menu and the CTA moves to a sticky bottom bar.

### Signature Component: Evidence Inspector
- **Character:** an observatory-dark evidence card embedded in obsidian bands; cool mono header, live/status dot, source stamp, and hairline-separated evidence lines.
- **Treatment:** Observatory Soft background, 1px `rgba(148, 179, 220, 0.24)` border, 22px radius, deep layered shadow; text is high-contrast light ink while provenance/metadata stays mono and quiet.

## Do's and Don'ts

### Do:
- **Do** lead with mineral paper and ink, reserving observatory-dark bands for evidence, CTA, and high-contrast moments.
- **Do** use cobalt for action/signal and verdigris only for verified/success states.
- **Do** preserve hairline borders, restrained radii, and the existing functional shadow vocabulary.
- **Do** use tabular numbers and Azeret Mono labels for dates, amounts, CPV/NUTS codes, keys, and provenance.
- **Do** preserve keyboard-accessible focus rings, `aria-live` feedback, reduced-motion handling, and mobile-friendly controls.
- **Do** keep long-form prose columns readable; the 34rem (~65–75 character) measure used by `.band-lead`, FAQ answers, and coverage notes is the reference.

### Don't:
- **Don't** drift into generic AI-generated landing-page grammar: neon glows, purple mesh gradients, glassmorphic panels, or interchangeable startup typography.
- **Don't** use Azeret Mono for prose or apply wide letter-spacing to body copy; keep uppercase tracking for short labels and data/provenance metadata.
- **Don't** turn every surface into a card or add heavy pill shapes; the system relies on editorial rules, tonal bands, and contained components.
- **Don't** use verdigris decoratively or dilute warning/destructive semantics.
- **Don't** fabricate metrics, badges, certifications, coverage claims, or evidence visuals in the UI.
