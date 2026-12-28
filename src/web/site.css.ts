import { EARLY_ACCESS_CSS } from './early-access.js';

export const HUMAN_CSS = `
/* ========================================================================
   EU Tenders AI — public procurement intelligence design system.
   European civic precision + high-velocity signal engineering.
   Atmospheric mineral canvas, obsidian contrast bands, electric cobalt.
   ======================================================================== */

/* === PRIMITIVES & DESIGN TOKENS === */
:root {
  /* Surfaces */
  --surface-canvas: #F5F8FC;
  --surface-elevated: #FFFFFF;
  --surface-obsidian: #081224;
  --surface-obsidian-soft: #10203C;
  --surface-tint: #EBF2FB;

  /* Ink & Borders */
  --color-ink: #0B1324;
  --color-ink-light: #1B2840;
  --color-ink-mid: #334155;
  --color-paper: var(--surface-canvas);
  --color-surface: var(--surface-elevated);
  --border-hairline: #D8E2EE;
  --border-control: #C5D3E4;
  --border-control-hover: #8FA7C6;
  --border-obsidian: rgba(148, 179, 220, 0.24);
  --color-rule: var(--border-hairline);
  --color-grid-line: #E7EEF7;

  /* Signal Accents */
  --accent-cobalt: #0B5FFF;
  --accent-cobalt-deep: #0047CC;
  --accent-verdigris: #047857;
  --color-signal: var(--accent-cobalt);
  --color-signal-text: var(--accent-cobalt-deep);
  --color-signal-hover: var(--accent-cobalt-deep);
  --color-verified: var(--accent-verdigris);
  --color-green-600: var(--accent-verdigris);
  --color-amber-600: #B45309;
  --color-red-600: #B42318;
  --color-muted: #526075;

  /* Spacing (4px base) */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-5: 1.25rem;
  --space-6: 1.5rem;
  --space-7: 1.75rem;
  --space-8: 2rem;
  --space-10: 2.5rem;
  --space-12: 3rem;
  --space-16: 4rem;
  --space-20: 5rem;

  /* Expressive Typography */
  --font-display: "Newsreader", "Iowan Old Style", "Palatino Linotype", Georgia, serif;
  --font-heading: var(--font-display);
  --font-body: "Public Sans", system-ui, -apple-system, sans-serif;
  --font-mono: "Azeret Mono", "Cascadia Mono", ui-monospace, monospace;
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-lg: 1.125rem;
  --text-xl: 1.375rem;
  --text-2xl: clamp(1.75rem, 2.8vw, 2.35rem);
  --text-3xl: clamp(2.1rem, 4.1vw, 3rem);
  --text-hero: clamp(2.6rem, 5vw, 4.15rem);

  /* Architectural Radii (cohesive progression, tactile, never puffy pills) */
  --radius-xs: 6px;
  --radius-sm: 10px;
  --radius-default: 16px;
  --radius-lg: 22px;

  /* Control height rhythm (generous tactile scale + pixel-aligned rows) */
  --control-h-sm: 2.5rem;
  --control-h: 3rem;
  --control-h-lg: 3.375rem;

  /* Subtle single-layer elevation */
  --shadow-sm: 0 1px 2px rgba(8, 18, 36, 0.05), 0 1px 1px rgba(8, 18, 36, 0.03);
  --shadow-control: 0 1px 2px rgba(8, 18, 36, 0.04);
  --shadow-md: 0 12px 32px rgba(8, 18, 36, 0.08);

  /* Motion */
  --ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1);
  --transition-fast: 150ms var(--ease-out-expo);
  --transition-base: 260ms var(--ease-out-expo);

  /* Layout */
  --content-width: 78rem;
  --section-pad-y: clamp(3.25rem, 6vw, 5.5rem);
  --header-h: 4.25rem;
}

/* === SEMANTIC === */
:root {
  --color-foreground: var(--color-ink);
  --color-foreground-light: var(--color-ink-light);
  --color-foreground-mid: var(--color-ink-mid);
  --color-background: var(--surface-canvas);
  --color-surface-alt: var(--surface-elevated);
  --color-border: var(--border-hairline);
  --color-brand: var(--accent-cobalt);
  --color-brand-hover: var(--accent-cobalt-deep);
  --color-success: var(--accent-verdigris);
  --color-warning: var(--color-amber-600);
  --color-destructive: var(--color-red-600);
  --color-muted-foreground: var(--color-muted);
  --link-color: var(--accent-cobalt-deep);
}

/* === COMPONENT TOKENS === */
:root {
  --card-bg: var(--color-surface-alt);
  --card-border: var(--color-border);
  --btn-bg: var(--color-brand);
  --btn-fg: #FFFFFF;
  --chart-line: var(--color-success);
  --chart-paid: var(--color-brand);
}

/* ========================================================================
   KEYFRAMES — INTENTIONAL MOTION
   ======================================================================== */
@keyframes heroRise {
  from {
    opacity: 0;
    transform: translateY(16px);
    filter: blur(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
    filter: blur(0);
  }
}

@keyframes horizonScan {
  0% {
    transform: translateX(0);
    opacity: 0.25;
  }
  12% {
    opacity: 1;
  }
  84% {
    opacity: 1;
  }
  100% {
    transform: translateX(338px);
    opacity: 0.15;
  }
}

@keyframes signalPulse {
  0%, 100% {
    opacity: 0.92;
  }
  50% {
    opacity: 0.48;
  }
}

@keyframes statusSlideIn {
  from {
    opacity: 0;
    transform: translateY(-4px);
    filter: blur(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
    filter: blur(0);
  }
}

@keyframes livePulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.45);
  }
  50% {
    box-shadow: 0 0 0 5px rgba(52, 211, 153, 0);
  }
}

/* ========================================================================
   RESET & BASE
   ======================================================================== */
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--color-background);
  color: var(--color-foreground);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: 1.62;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  overflow-x: clip;
}
img, svg { max-width: 100%; height: auto; display: block; }

/* ========================================================================
   TYPOGRAPHY
   ======================================================================== */
h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-display);
  font-weight: 600;
  color: var(--color-foreground);
  text-wrap: balance;
  line-height: 1.12;
  letter-spacing: -0.015em;
}
h1 { font-size: var(--text-3xl); letter-spacing: -0.02em; margin: 0 0 var(--space-4); }
h2 {
  font-size: var(--text-2xl);
  margin: var(--space-6) 0 var(--space-3);
  color: var(--color-foreground);
}
main:has(> h1) h2 { border-bottom-color: color-mix(in srgb, var(--color-border) 40%, transparent); }
h3 { font-size: var(--text-lg); margin: var(--space-5) 0 var(--space-2); line-height: 1.25; }
h4 { font-size: var(--text-base); font-weight: 600; margin: var(--space-4) 0 var(--space-2); }
p { margin: 0 0 var(--space-3); text-wrap: pretty; }
main > p { max-width: 34rem; }
p:last-child { margin-bottom: 0; }
strong { font-weight: 600; }
a { color: var(--link-color); text-decoration: none; transition: color var(--transition-fast); }
a:hover { color: var(--color-ink); }
main :where(a:not(.btn):not(.chip):not(.usecase-card):not(.tag):not(.ledger-item):not(.discovery-link)) {
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-decoration-color: color-mix(in srgb, var(--accent-cobalt) 42%, transparent);
  text-underline-offset: 3px;
}
main a:hover { text-decoration-color: currentColor; }
code, .mono {
  font-family: var(--font-mono);
  font-size: 0.86em;
  background: var(--surface-tint);
  color: var(--color-ink);
  padding: 0.15em 0.4em;
  border-radius: var(--radius-xs);
  overflow-wrap: anywhere;
}
pre {
  background: var(--surface-obsidian);
  color: #E6EFFA;
  border-radius: var(--radius-default);
  padding: var(--space-4);
  overflow-x: auto;
  font-size: var(--text-sm);
  line-height: 1.55;
  margin: var(--space-3) 0;
}
pre code { background: none; padding: 0; color: inherit; }
.muted { color: var(--color-muted-foreground); }
.kicker {
  display: inline-block;
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent-cobalt-deep);
  margin: 0 0 var(--space-3);
}
.kicker-light { color: #7FB0FF; }
.visually-hidden {
  position: absolute;
  width: 1px; height: 1px;
  margin: -1px; padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.source-stamp {
  color: var(--color-success);
  font: var(--text-xs) var(--font-mono), monospace;
  letter-spacing: 0.02em;
}

/* ========================================================================
   LAYOUT (SECONDARY PAGES + FULL-BLEED HOME BANDS)
   ======================================================================== */
main { max-width: var(--content-width); margin: 0 auto; padding: var(--space-6) var(--space-6) var(--space-12); }
body.page-home main { max-width: none; margin: 0; padding: 0; }
body.page-home .site-footer { margin-top: 0; }

.band {
  position: relative;
  width: 100%;
  padding: var(--section-pad-y) 0;
}
.band::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent 0%, var(--border-hairline) 12%, var(--border-hairline) 88%, transparent 100%);
  pointer-events: none;
}
.band-surface { background: var(--surface-elevated); }
.band-canvas { background: var(--surface-canvas); }
.band-obsidian {
  background:
    radial-gradient(820px 420px at 88% 8%, rgba(11, 95, 255, 0.22), transparent 62%),
    radial-gradient(560px 320px at 12% 94%, rgba(4, 120, 87, 0.12), transparent 64%),
    var(--surface-obsidian);
  color: #E8F0FC;
}
.band-obsidian::before {
  background: linear-gradient(90deg, transparent 0%, rgba(148, 179, 220, 0.24) 14%, rgba(148, 179, 220, 0.24) 86%, transparent 100%);
}
.band-obsidian h2, .band-obsidian h3 { color: #FFFFFF; }
.band-obsidian p { color: rgba(226, 236, 250, 0.84); }
.band-obsidian a:not(.btn) { color: #8AB6FF; }
.band-obsidian a:not(.btn):hover { color: #FFFFFF; }

.band-inner {
  max-width: var(--content-width);
  margin: 0 auto;
  padding: 0 var(--space-6);
}
.band-head { max-width: 48rem; margin-bottom: var(--space-8); }
.band-head h2 { margin: 0 0 var(--space-3); }
.band-lead {
  font-size: var(--text-lg);
  color: var(--color-foreground-mid);
  line-height: 1.6;
  max-width: 34rem;
  text-wrap: pretty;
}
.coverage-inline p,
.faq-item .answer {
  max-width: 34rem;
  text-wrap: pretty;
}

/* Transform-only reveal — never park sections at opacity 0 for captures/print */
html.js-motion .reveal {
  transform: translateY(16px);
  transition: transform 620ms var(--ease-out-expo);
}
html.js-motion .reveal.is-visible {
  transform: none;
}
html.js-motion .reveal .workflow-step,
html.js-motion .reveal .ledger-item,
html.js-motion .reveal .price-card,
html.js-motion .reveal .evidence-card,
html.js-motion .reveal .api-surface-list,
html.js-motion .reveal .cta-form-shell {
  transform: translateY(16px) scale(0.985);
  transition:
    transform 580ms var(--ease-out-expo),
    border-color var(--transition-base),
    box-shadow var(--transition-base);
}
html.js-motion .reveal.is-visible .workflow-step,
html.js-motion .reveal.is-visible .ledger-item,
html.js-motion .reveal.is-visible .price-card,
html.js-motion .reveal.is-visible .evidence-card,
html.js-motion .reveal.is-visible .api-surface-list,
html.js-motion .reveal.is-visible .cta-form-shell {
  transform: none;
}
html.js-motion .reveal.is-visible .workflow-step:nth-child(2) { transition-delay: 90ms; }
html.js-motion .reveal.is-visible .workflow-step:nth-child(3) { transition-delay: 180ms; }
html.js-motion .reveal.is-visible .ledger-item:nth-child(2) { transition-delay: 70ms; }
html.js-motion .reveal.is-visible .ledger-item:nth-child(3) { transition-delay: 140ms; }
html.js-motion .reveal.is-visible .ledger-item:nth-child(4) { transition-delay: 210ms; }
html.js-motion .reveal.is-visible .price-card:nth-child(2) { transition-delay: 70ms; }
html.js-motion .reveal.is-visible .price-card:nth-child(3) { transition-delay: 140ms; }
html.js-motion .reveal.is-visible .price-card:nth-child(4) { transition-delay: 210ms; }
html.js-motion .reveal.is-visible .evidence-card {
  transition-delay: 110ms;
  transform: perspective(1100px) rotateX(var(--scroll-tilt, 0deg)) scale(var(--scroll-scale, 1));
}
html.js-motion .reveal.is-visible .api-surface-list,
html.js-motion .reveal.is-visible .cta-form-shell { transition-delay: 110ms; }
html.js-motion .reveal.is-visible .price-card:hover {
  transition-delay: 0ms;
  transform: translateY(-4px);
}

.grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-4); }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-4); }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-4); }
.section { padding: var(--section-pad-y) 0; }
.section-compact { padding-top: var(--space-6); padding-bottom: var(--space-4); }
.section h2 { margin-top: 0; }
.section-head { margin-bottom: var(--space-4); }
.section-head h2 { border: 0; margin: 0 0 var(--space-2); padding: 0; }

/* ========================================================================
   NAVIGATION — STICKY ARCHITECTURAL BAR
   ======================================================================== */
.site-header {
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-hairline);
  position: sticky;
  top: 0;
  z-index: 40;
  transition: box-shadow var(--transition-base), border-color var(--transition-base), background-color var(--transition-base);
}
.site-header.is-scrolled {
  background: rgba(255, 255, 255, 0.98);
  border-bottom-color: rgba(8, 18, 36, 0.14);
  box-shadow: 0 6px 24px rgba(8, 18, 36, 0.08);
}
.header-bar {
  max-width: var(--content-width);
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  height: var(--header-h);
  padding: 0 var(--space-6);
}
.site-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-family: var(--font-display);
  font-size: 1.375rem;
  font-weight: 600;
  color: var(--color-foreground);
  text-decoration: none;
  letter-spacing: -0.015em;
  white-space: nowrap;
}
.site-brand:hover { color: var(--accent-cobalt-deep); }
.brand-mark { flex: none; }
.site-nav {
  display: flex;
  gap: var(--space-6);
  align-items: center;
  flex-wrap: wrap;
}
.site-nav a {
  text-decoration: none;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-foreground-mid);
  transition: color var(--transition-fast);
}
.site-nav a:hover { color: var(--accent-cobalt-deep); }
.header-cta { white-space: nowrap; }
.lang-switch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--control-h-sm);
  padding: 0 0.85rem;
  border: 1px solid var(--border-control);
  border-radius: var(--radius-sm);
  background: var(--surface-elevated);
  color: var(--color-foreground-mid);
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  box-shadow: var(--shadow-control);
  transition: border-color var(--transition-fast), color var(--transition-fast), background-color var(--transition-fast);
}
.lang-switch:hover { border-color: var(--accent-cobalt); background: var(--surface-tint); color: var(--accent-cobalt-deep); }
.burger {
  display: none;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  min-width: 44px;
  min-height: 44px;
  border: 1px solid var(--border-control);
  border-radius: var(--radius-sm);
  background: var(--surface-elevated);
  color: var(--color-foreground);
  font: inherit;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  touch-action: manipulation;
  box-shadow: var(--shadow-control);
}
.burger:hover { border-color: var(--accent-cobalt); color: var(--accent-cobalt-deep); }
.skip-link {
  position: absolute;
  left: -999px;
  top: var(--space-4);
  background: var(--surface-obsidian);
  color: #FFFFFF;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-sm);
  z-index: 100;
}
.skip-link:focus { left: var(--space-4); top: 4.75rem; }

.checkout-return {
  max-width: calc(var(--content-width) - 2 * var(--space-6));
  margin: var(--space-6) auto;
  padding: var(--space-6);
  background: var(--surface-elevated);
  border: 1px solid var(--color-border);
  border-top: 3px solid var(--color-verified);
  border-radius: var(--radius-default);
}
main > .checkout-return:first-child { margin-top: var(--space-6); }
.checkout-return h2 { margin-top: 0; }
.checkout-return p { max-width: 65ch; }
@media (max-width: 80rem) { .checkout-return { margin-inline: var(--space-4); } }

/* ========================================================================
   FULL-BLEED LANDING HERO (ONE COMPOSITION, STRICT HERO BUDGET)
   ======================================================================== */
.landing-hero {
  position: relative;
  width: 100%;
  min-height: min(calc(100svh - var(--header-h)), 780px);
  display: flex;
  align-items: center;
  padding: clamp(2.75rem, 6vw, 5.25rem) 0 clamp(2.5rem, 5vw, 4.5rem);
  background:
    radial-gradient(920px 540px at 84% 10%, rgba(11, 95, 255, 0.12), transparent 62%),
    radial-gradient(620px 420px at 8% 92%, rgba(4, 120, 87, 0.06), transparent 60%),
    linear-gradient(180deg, #F8FBFF 0%, #EDF3FC 58%, #F5F8FC 100%);
  overflow: hidden;
}
.landing-hero::before {
  content: none;
}
.landing-hero-inner {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: var(--content-width);
  margin: 0 auto;
  padding: 0 var(--space-6);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.06fr);
  gap: clamp(2rem, 4vw, 3.75rem);
  align-items: center;
}
.hero-copy { max-width: 38rem; }
.landing-hero h1 {
  font-size: var(--text-hero);
  font-weight: 500;
  line-height: 1.06;
  letter-spacing: -0.018em;
  margin: 0 0 var(--space-5);
  color: var(--color-ink);
  animation: heroRise 620ms var(--ease-out-expo) 70ms both;
}
.hero-subtitle {
  font-size: clamp(1.0625rem, 1.35vw, 1.22rem);
  line-height: 1.58;
  color: var(--color-foreground-mid);
  max-width: 34rem;
  margin: 0;
  animation: heroRise 660ms var(--ease-out-expo) 140ms both;
}
.hero-ctas {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-8);
  animation: heroRise 700ms var(--ease-out-expo) 200ms both;
}
.hero-visual {
  margin: 0;
  width: 100%;
  animation: heroRise 760ms var(--ease-out-expo) 160ms both;
}
.hero-visual svg {
  width: 100%;
  height: auto;
  overflow: visible;
}
.horizon-sweep {
  animation: horizonScan 7.5s var(--ease-out-expo) infinite;
}
.signal-node-1 { animation: signalPulse 3.6s ease-in-out infinite; }
.signal-node-2 { animation: signalPulse 3.6s ease-in-out 1.1s infinite; }
.signal-node-3 { animation: signalPulse 3.6s ease-in-out 2.1s infinite; }

/* Secondary page header hero (e.g. /radar) */
.hero {
  padding: var(--space-8) 0 var(--space-6);
}
.hero-eyebrow {
  display: inline-block;
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent-cobalt-deep);
  margin: 0 0 var(--space-3);
}

/* ========================================================================
   WORKFLOW BAND — 3 HAIRLINE EDITORIAL COLUMNS (NO CARDS)
   ======================================================================== */
.workflow-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-8);
}
.workflow-step {
  border-top: 2px solid var(--color-ink);
  padding-top: var(--space-5);
}
.workflow-step .step-num {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--accent-cobalt-deep);
  margin-bottom: var(--space-3);
  font-variant-numeric: tabular-nums;
}
.workflow-step h3 {
  margin: 0 0 var(--space-3);
  font-size: clamp(1.15rem, 1.6vw, 1.35rem);
  color: var(--color-ink);
}
.workflow-step p {
  font-size: var(--text-sm);
  color: var(--color-foreground-mid);
  line-height: 1.65;
}

/* ========================================================================
   EVIDENCE BAND (DEEP OBSIDIAN SPLIT + LIVE INTERACTION CONTAINER)
   ======================================================================== */
.split-editorial {
  display: grid;
  grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
  gap: clamp(2rem, 4.5vw, 4.5rem);
  align-items: start;
}
.evidence-copy h2 {
  margin: 0 0 var(--space-4);
  font-size: clamp(1.65rem, 2.8vw, 2.35rem);
}
.evidence-copy p {
  font-size: var(--text-base);
  line-height: 1.7;
  max-width: 34rem;
}

/* Live evidence inspector container (interactive with Retry) */
.evidence-card {
  background: var(--surface-obsidian-soft);
  border: 1px solid var(--border-obsidian);
  border-radius: var(--radius-lg);
  overflow: hidden;
  color: #E8F0FC;
  box-shadow: 0 20px 44px rgba(4, 10, 22, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  transform-origin: center top;
  will-change: transform;
}
.evidence-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
  border-bottom: 1px solid var(--border-obsidian);
  background: rgba(8, 18, 36, 0.55);
}
.evidence-card-head .title {
  font: 600 0.72rem var(--font-mono);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: rgba(226, 236, 250, 0.85);
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.live-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #34D399;
  animation: livePulse 2.8s ease-in-out infinite;
}
.live-dot--neutral,
[data-live="empty"] .live-dot,
[data-live="error"] .live-dot {
  background: #94A3B8;
  animation: none;
}
.evidence-card-head .stamp {
  font: 600 0.7rem var(--font-mono);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #6EE7B7;
  border: 1px solid rgba(52, 211, 153, 0.35);
  padding: 0.15rem 0.5rem;
  border-radius: var(--radius-xs);
  white-space: nowrap;
}
.evidence-body { padding: var(--space-5); }
.evidence-rail {
  border-left: 3px solid var(--accent-cobalt);
  padding: var(--space-4) var(--space-5);
}
#demo-sample.evidence-rail {
  border: 0;
  border-radius: 0;
  background: none;
  padding: var(--space-5);
  min-height: 0;
}
#demo-sample h3 {
  font-family: var(--font-display);
  font-size: var(--text-lg);
  color: #FFFFFF;
  margin: 0 0 var(--space-2);
}
#demo-sample .finding-meta {
  font-size: var(--text-sm);
  color: rgba(226, 236, 250, 0.86);
}
#demo-sample .empty-note {
  margin: 0;
  padding: 0;
  background: transparent;
  border: 0;
  color: rgba(226, 236, 250, 0.88);
}
#demo-sample[data-state="loading"] { color: rgba(226, 236, 250, 0.72); }
#demo-sample .source-stamp {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: #7FB0FF;
  margin-top: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-obsidian);
  word-break: break-word;
}
#demo-sample .btn-secondary {
  background: rgba(255, 255, 255, 0.08);
  color: #FFFFFF;
  border-color: rgba(255, 255, 255, 0.34);
  box-shadow: none;
}
#demo-sample .btn-secondary:hover {
  background: rgba(255, 255, 255, 0.16);
  border-color: #FFFFFF;
  color: #FFFFFF;
  box-shadow: none;
}
.evidence-lines {
  list-style: none;
  padding: 0;
  margin: var(--space-3) 0;
}
.evidence-lines li {
  font-size: var(--text-sm);
  color: rgba(226, 236, 250, 0.85);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--border-obsidian);
}
.evidence-lines li:last-child { border-bottom: none; }

/* ========================================================================
   PRIMARY SOURCES LEDGER (HAIRLINE ROWS — NO CHIP CLUTTER)
   ======================================================================== */
.source-ledger {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--border-hairline);
  border-bottom: 1px solid var(--border-hairline);
}
.ledger-item {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: var(--space-5) var(--space-5) var(--space-5) 0;
  border-right: 1px solid var(--border-hairline);
  text-decoration: none;
  color: var(--color-ink);
  position: relative;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}
.ledger-item:not(:first-child) { padding-left: var(--space-5); }
.ledger-item:last-child { border-right: 0; padding-right: 0; }
.ledger-item:hover { color: var(--accent-cobalt-deep); }
.ledger-item:hover .ledger-arrow { transform: translateX(4px); color: var(--accent-cobalt); }
.ledger-kicker {
  font-family: var(--font-body);
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent-cobalt-deep);
}
.ledger-label {
  font-size: var(--text-base);
  font-weight: 600;
  line-height: 1.35;
}
.ledger-arrow {
  margin-top: auto;
  padding-top: var(--space-2);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-muted);
  transition: transform var(--transition-fast), color var(--transition-fast);
}
.coverage-inline {
  margin-top: var(--space-8);
  max-width: 50rem;
}
.coverage-inline h3 { margin: 0 0 var(--space-2); font-size: var(--text-xl); }
.coverage-links { font-size: var(--text-sm); margin-top: var(--space-2); }

/* ========================================================================
   API & MCP GATEWAY BAND
   ======================================================================== */
.split-api {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: clamp(2rem, 4.5vw, 4rem);
  align-items: start;
}
.api-copy h2 { margin: 0 0 var(--space-3); }
.api-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-6);
}
.api-surface-list {
  border-top: 2px solid var(--color-ink);
  padding-top: var(--space-4);
}
.api-surface-meta {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--accent-verdigris);
  margin: 0 0 var(--space-1);
}
.api-surface-sub {
  font-size: var(--text-sm);
  color: var(--color-muted);
  margin: 0 0 var(--space-4);
}
.discovery-ledger {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--border-hairline);
}
.discovery-ledger li {
  border-bottom: 1px solid var(--border-hairline);
}
.discovery-ledger a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) 0;
  text-decoration: none;
  color: var(--color-ink);
  transition: padding-left var(--transition-fast), color var(--transition-fast);
}
.discovery-ledger a::after {
  content: "→";
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-muted);
}
.discovery-ledger a:hover {
  padding-left: var(--space-2);
  color: var(--accent-cobalt-deep);
}
.discovery-ledger a:hover::after { color: var(--accent-cobalt); }
.discovery-ledger code {
  background: transparent;
  padding: 0;
  font-size: var(--text-sm);
  font-weight: 500;
}

/* ========================================================================
   BUTTONS
   ======================================================================== */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  height: var(--control-h);
  padding: 0 1.4rem;
  border: 1px solid var(--accent-cobalt);
  border-radius: var(--radius-sm);
  background: linear-gradient(180deg, #1E6EFF 0%, var(--accent-cobalt) 54%, #004EE0 100%);
  color: var(--btn-fg);
  font-family: var(--font-body);
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.01em;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  text-decoration: none;
  box-shadow: 0 2px 6px rgba(11, 95, 255, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  transition: background var(--transition-fast), border-color var(--transition-fast), box-shadow var(--transition-base), color var(--transition-fast), transform var(--transition-fast), filter var(--transition-fast);
}
.btn:hover {
  background: linear-gradient(180deg, #2877FF 0%, #0E5AF5 54%, #0046CC 100%);
  border-color: var(--accent-cobalt-deep);
  color: var(--btn-fg);
  transform: translateY(-1px);
  box-shadow: 0 8px 22px rgba(11, 95, 255, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.24);
}
.btn:active { transform: translateY(0); box-shadow: 0 2px 4px rgba(8, 18, 36, 0.16); }
.btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; box-shadow: none; }
.btn-lg { height: var(--control-h-lg); padding: 0 1.75rem; font-size: 1rem; }
.btn-primary-arrow .arrow { transition: transform var(--transition-fast); }
.btn-primary-arrow:hover .arrow { transform: translateX(4px); }
.btn-secondary {
  background: var(--surface-elevated);
  color: var(--color-ink);
  border: 1.5px solid var(--border-control);
  box-shadow: var(--shadow-control);
}
.btn-secondary:hover {
  background: var(--surface-tint);
  border-color: var(--accent-cobalt);
  color: var(--accent-cobalt-deep);
  box-shadow: 0 4px 12px rgba(11, 95, 255, 0.12);
}
.btn-ghost {
  background: transparent;
  color: var(--color-foreground-mid);
  border-color: transparent;
  box-shadow: none;
  padding: 0 0.9rem;
  height: var(--control-h);
}
.btn-ghost:hover {
  background: var(--surface-tint);
  border-color: transparent;
  color: var(--color-ink);
  box-shadow: none;
}
.btn-sm { height: var(--control-h-sm); padding: 0 0.95rem; font-size: 0.8125rem; }
.btn-group { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; margin: var(--space-4) 0; }

/* ========================================================================
   FORMS
   ======================================================================== */
input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="date"], select, textarea {
  display: block;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  height: var(--control-h);
  padding: 0 0.95rem;
  font-family: var(--font-body);
  font-size: 0.9375rem;
  line-height: 1.25;
  border: 1px solid var(--border-control);
  border-radius: var(--radius-sm);
  background-color: var(--surface-elevated);
  color: var(--color-foreground);
  box-shadow: var(--shadow-control);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast), background-color var(--transition-fast);
}
input:-webkit-autofill,
input:-webkit-autofill:hover,
input:-webkit-autofill:focus,
textarea:-webkit-autofill,
select:-webkit-autofill {
  -webkit-box-shadow: 0 0 0 1000px var(--surface-elevated) inset;
  -webkit-text-fill-color: var(--color-foreground);
  transition: background-color 5000s ease-in-out 0s;
}
textarea {
  height: auto;
  min-height: 6rem;
  padding: 0.65rem 0.875rem;
  line-height: 1.5;
}
input[type="search"] {
  -webkit-appearance: none;
  appearance: none;
}
select {
  -webkit-appearance: none;
  appearance: none;
  min-width: 0;
  max-width: 100%;
  padding-right: 2.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6.25L8 10.25L12 6.25' stroke='%23334155' stroke-width='1.65' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.75rem center;
  background-size: 1rem 1rem;
}
input::placeholder, textarea::placeholder {
  color: #64748B;
  opacity: 1;
}
input:hover:not(:disabled):not(:focus), select:hover:not(:disabled):not(:focus), textarea:hover:not(:disabled):not(:focus) {
  border-color: var(--border-control-hover);
}
input:focus, select:focus, textarea:focus {
  outline: none;
  border-color: var(--accent-cobalt);
  box-shadow: 0 0 0 3px rgba(11, 95, 255, 0.16);
}
input:focus-visible, select:focus-visible, textarea:focus-visible {
  outline: none;
  border-color: var(--accent-cobalt);
  box-shadow: 0 0 0 3px rgba(11, 95, 255, 0.24);
}
.btn:focus-visible, a:focus-visible, button:focus-visible, summary:focus-visible {
  outline: 2px solid var(--accent-cobalt);
  outline-offset: 3px;
}
label {
  display: block;
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.005em;
  color: var(--color-foreground-light);
  margin-bottom: 0.375rem;
}
.field-hint {
  margin: 0.35rem 0 0;
  font-size: var(--text-xs);
  line-height: 1.45;
  color: var(--color-muted);
  max-width: 34rem;
}
.cta-section .field-hint { color: rgba(214, 228, 248, 0.72); }

/* ========================================================================
   CTA BAND (#alta) — FULL-BLEED OBSIDIAN ON HOME, FRAMED BLOCK ON SUBPAGES
   ======================================================================== */
.cta-section {
  background:
    radial-gradient(620px 320px at 92% 10%, rgba(11, 95, 255, 0.2), transparent 64%),
    var(--surface-obsidian);
  color: #FFFFFF;
  padding: clamp(2rem, 4vw, 3rem);
  border-radius: var(--radius-lg);
  border: 1px solid rgba(148, 179, 220, 0.16);
  margin: var(--space-8) 0 var(--space-12);
}
.band.cta-section {
  margin: 0;
  border-radius: 0;
  border-left: 0;
  border-right: 0;
  padding: var(--section-pad-y) 0;
}
.split-cta {
  display: grid;
  grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
  gap: clamp(2rem, 4.5vw, 4.5rem);
  align-items: start;
}
.cta-section h2 {
  color: #FFFFFF;
  margin: 0 0 var(--space-3);
  font-size: clamp(1.75rem, 3vw, 2.45rem);
}
.cta-section p {
  color: rgba(226, 236, 250, 0.85);
  max-width: 38rem;
  margin-bottom: var(--space-4);
}
.cta-section .pricing-note {
  color: #BFDBFE;
  font-size: 0.9375rem;
  line-height: 1.55;
  border-left: 3px solid var(--accent-cobalt);
  padding-left: var(--space-3);
  margin-top: var(--space-3);
}
.cta-form-shell {
  position: relative;
  background: linear-gradient(180deg, rgba(20, 38, 70, 0.92) 0%, rgba(13, 27, 52, 0.92) 100%);
  border: 1px solid rgba(148, 179, 220, 0.26);
  border-radius: var(--radius-lg);
  padding: clamp(1.5rem, 3vw, 2.25rem);
  box-shadow: 0 18px 42px rgba(4, 10, 22, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.1);
}
.signup-form {
  display: grid;
  gap: 1.15rem;
  max-width: 36rem;
}
.cta-form-shell .signup-form { max-width: none; }
.form-field {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}
.form-field label {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.form-row-split {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: var(--space-3);
  align-items: end;
}
.signup-form input,
.signup-form select {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  height: 3.25rem;
}
.signup-form button[type="submit"] {
  width: 100%;
  height: var(--control-h-lg);
  margin-top: 0.35rem;
}
.cta-form label { color: rgba(236, 244, 255, 0.92); font-weight: 600; }
.cta-section .signup-form input,
.cta-section .signup-form select {
  background-color: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(186, 210, 245, 0.3);
  color: #FFFFFF;
  border-radius: var(--radius-sm);
  padding: 0 1rem;
  box-shadow: inset 0 1px 2px rgba(4, 10, 22, 0.24);
}
.cta-section .signup-form input:-webkit-autofill,
.cta-section .signup-form input:-webkit-autofill:hover,
.cta-section .signup-form input:-webkit-autofill:focus,
.cta-section .signup-form select:-webkit-autofill {
  -webkit-box-shadow: 0 0 0 1000px #162848 inset;
  -webkit-text-fill-color: #FFFFFF;
  transition: background-color 5000s ease-in-out 0s;
}
.cta-section .signup-form select {
  padding-right: 2.65rem;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6.25L8 10.25L12 6.25' stroke='%23CBD5E1' stroke-width='1.65' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.85rem center;
  background-size: 1rem 1rem;
}
.cta-section .signup-form input:hover:not(:focus),
.cta-section .signup-form select:hover:not(:focus) {
  border-color: rgba(186, 210, 245, 0.55);
  background-color: rgba(255, 255, 255, 0.11);
}
.cta-section .signup-form select option {
  background: var(--surface-obsidian);
  color: #FFFFFF;
}
.cta-section .signup-form input::placeholder { color: rgba(214, 228, 248, 0.68); }
.cta-section .signup-form input[aria-invalid="true"] {
  border-color: #F87171;
  box-shadow: 0 0 0 2px rgba(248, 113, 113, 0.25);
}
.cta-section .signup-form input:focus,
.cta-section .signup-form select:focus {
  border-color: #60A5FA;
  background-color: rgba(255, 255, 255, 0.12);
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.28);
}
.credit-pack-form .cta-message[data-tone="ok"] {
  color: #047857;
  background: rgba(4, 120, 87, 0.08);
  border: 1px solid rgba(4, 120, 87, 0.3);
  border-radius: var(--radius-sm);
  padding: 0.75rem 1rem;
}
.credit-pack-form .cta-message[data-tone="error"] {
  color: #9F1D14;
  background: rgba(180, 35, 24, 0.08);
  border: 1px solid rgba(180, 35, 24, 0.3);
  border-radius: var(--radius-sm);
  padding: 0.75rem 1rem;
}
.cta-message {
  min-height: 1.4em;
  margin: 0;
  color: #93C5FD;
  font-size: var(--text-sm);
  line-height: 1.5;
  animation: statusSlideIn 280ms var(--ease-out-expo) both;
}
.cta-message:empty {
  min-height: 0;
  display: none;
}
.cta-message[data-tone="ok"] {
  color: #A7F3D0;
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(52, 211, 153, 0.35);
  border-radius: var(--radius-sm);
  padding: 0.75rem 1rem;
}
.cta-message[data-tone="error"] {
  color: #FECACA;
  background: rgba(248, 113, 113, 0.12);
  border: 1px solid rgba(248, 113, 113, 0.38);
  border-radius: var(--radius-sm);
  padding: 0.75rem 1rem;
}

/* ========================================================================
   PRICING TIERS (#planes — INTERACTION CONTAINERS)
   ======================================================================== */
.pricing-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
  margin: var(--space-6) 0;
}
.price-card {
  background: var(--surface-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  padding: var(--space-7);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  transition: border-color var(--transition-base), transform var(--transition-base), box-shadow var(--transition-base);
}
.price-card:hover {
  border-color: rgba(11, 95, 255, 0.48);
  transform: translateY(-4px);
  box-shadow: 0 14px 30px rgba(8, 18, 36, 0.08);
}
.price-card.featured {
  border-color: var(--accent-cobalt);
  box-shadow: var(--shadow-md);
  background: linear-gradient(180deg, rgba(11, 95, 255, 0.04), transparent 42%);
}
.billing-interval-switch {
  display: inline-flex;
  gap: 0.35rem;
  padding: 0.35rem;
  margin: 0 0 var(--space-6);
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
}
.billing-interval-switch .billing-opt {
  min-height: 44px;
  padding: 0.55rem 1rem;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--color-foreground-mid);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.billing-interval-switch .billing-opt[aria-pressed="true"] {
  background: var(--accent-cobalt);
  color: #fff;
}
.billing-interval-switch .save-badge {
  margin-left: 0.35rem;
  font-size: 0.75rem;
  font-weight: 600;
  opacity: 0.92;
}
.field-error {
  margin: 0.35rem 0 0;
  font-size: var(--text-sm);
  color: #B91C1C;
}
.sticky-alta-cta {
  display: none;
}
.hero-caption {
  margin: var(--space-4) 0 0;
  max-width: 36rem;
  font-size: var(--text-sm);
  color: var(--color-foreground-mid);
  text-wrap: pretty;
}
.hero-visual-legend {
  display: none;
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-sm);
  color: var(--color-foreground-mid);
}
.api-inline {
  margin-top: var(--space-6);
  font-size: var(--text-base);
}
.api-inline a {
  font-weight: 600;
}
.historical-example {
  margin: var(--space-5) 0;
  padding: var(--space-4);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-default);
  background: var(--surface-elevated);
}
.historical-example figcaption {
  font-weight: 600;
  margin-bottom: var(--space-3);
}
.historical-note,
.coverage-line,
.ingestion-meta {
  font-size: var(--text-sm);
  color: var(--color-foreground-mid);
}
.empty-cta { margin-top: var(--space-4); }
.methodology-details {
  margin-top: var(--space-3);
  max-width: 34rem;
}
.methodology-details summary {
  cursor: pointer;
  font-weight: 600;
}
.nav-alta { display: none; }
.site-footer .footer-col h3 {
  font-size: var(--text-sm);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  margin: 0 0 var(--space-3);
}
.ledger-item,
.source-ledger a {
  min-height: 44px;
}
.price-card h3.plan {
  font-family: var(--font-body);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent-cobalt-deep);
  margin: 0;
}
.price-card .amount {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
  font-variant-numeric: tabular-nums;
  flex-wrap: wrap;
}
.price-card .amount .n {
  font-family: var(--font-display);
  font-size: 2rem;
  font-weight: 600;
  color: var(--color-ink);
  letter-spacing: -0.015em;
}
.price-card .amount .u {
  font-size: var(--text-xs);
  color: var(--color-muted);
  font-family: var(--font-mono);
}
.price-card .desc {
  font-size: var(--text-sm);
  color: var(--color-foreground-mid);
  flex: 1;
}
.price-card .btn { width: 100%; margin-top: auto; }
.pricing-note { font-size: var(--text-sm); color: var(--color-muted); margin-top: var(--space-3); }
.plans-foot { font-size: var(--text-sm); margin-top: var(--space-4); }
.plan-intervals {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.25rem;
  padding: 0.25rem;
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
}
.plan-intervals a,
main .plan-intervals a {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 44px;
  font: 600 0.8125rem/1.2 var(--font-body);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-decoration: none;
  background: var(--surface-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: 7px;
  padding: 0.45rem 0.75rem;
  color: var(--color-foreground-mid);
  box-shadow: 0 1px 1px rgba(8, 18, 36, 0.03);
  transition: border-color var(--transition-fast), background-color var(--transition-fast), color var(--transition-fast), box-shadow var(--transition-fast);
}
.plan-intervals a:hover,
main .plan-intervals a:hover {
  background: var(--surface-tint);
  border-color: rgba(11, 95, 255, 0.4);
  color: var(--accent-cobalt-deep);
  text-decoration: none;
}
.plan-intervals a[aria-current="true"],
main .plan-intervals a[aria-current="true"] {
  background: var(--accent-cobalt);
  border-color: var(--accent-cobalt);
  color: #FFFFFF;
  box-shadow: 0 2px 6px rgba(11, 95, 255, 0.2);
}

/* ========================================================================
   TABLES (LIVE RENEWAL HORIZON & RADAR)
   ======================================================================== */
table { border-collapse: collapse; width: 100%; font-size: var(--text-sm); }
thead th {
  text-align: left;
  padding: var(--space-3) var(--space-4);
  font-weight: 600;
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-foreground-mid);
  background: var(--surface-canvas);
  border-bottom: 2px solid var(--border-hairline);
}
tbody td {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-grid-line);
  vertical-align: top;
}
tbody tr:hover { background: rgba(11, 95, 255, 0.035); }
td.num, th.num { font-variant-numeric: tabular-nums; text-align: right; font-family: var(--font-mono); white-space: nowrap; }

.table-slot { position: relative; min-height: 4rem; overflow-x: clip; }
.table-count {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-muted);
  margin: 0 0 var(--space-3);
  font-variant-numeric: tabular-nums;
}
.empty-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin: 0;
  padding: var(--space-4) var(--space-5);
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  color: var(--color-foreground-mid);
}
.data-table { width: 100%; border-collapse: collapse; background: var(--surface-elevated); font-size: var(--text-sm); }
.data-table.stack { position: relative; display: block; background: transparent; overflow-x: clip; }
.data-table.stack thead {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}
.data-table.stack tbody { display: grid; gap: var(--space-3); }
.data-table.stack tr { display: block; border: 1px solid var(--border-hairline); border-radius: var(--radius-sm); background: var(--surface-elevated); }
.data-table.stack td {
  display: grid;
  grid-template-columns: minmax(6.25rem, 8.25rem) minmax(0, 1fr);
  gap: var(--space-2);
  padding: 0.5rem 0.75rem;
  font-size: 0.8125rem;
  line-height: 1.45;
  min-width: 0;
  overflow-wrap: anywhere;
  border-bottom: 1px solid var(--color-grid-line);
}
.data-table.stack td:last-child { border-bottom: 0; }
.data-table.stack td::before { content: attr(data-label); font-weight: 600; color: var(--color-muted-foreground); }
.data-table.stack td .row-meta { grid-column: 2; }
.data-table th, .data-table td { text-align: left; vertical-align: top; padding: var(--space-3); border-bottom: 1px solid var(--color-grid-line); }
.data-table th { font-size: var(--text-xs); letter-spacing: 0.05em; text-transform: uppercase; color: var(--color-muted-foreground); background: var(--surface-canvas); }
.data-table td.num, .data-table th.num { text-align: right; font-variant-numeric: tabular-nums; }
@media (min-width: 860px) {
  .data-table.stack {
    display: table;
    width: 100%;
    background: var(--surface-elevated);
    border: 1px solid var(--border-hairline);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .data-table.stack thead {
    position: static;
    display: table-header-group;
    width: auto;
    height: auto;
    margin: 0;
    overflow: visible;
    clip: auto;
    clip-path: none;
    white-space: normal;
  }
  .data-table.stack tbody { display: table-row-group; }
  .data-table.stack tr { display: table-row; border: 0; border-radius: 0; background: transparent; }
  .data-table.stack td { display: table-cell; grid-template-columns: none; padding: var(--space-3); font-size: var(--text-sm); border-bottom: 1px solid var(--color-grid-line); }
  .data-table.stack td::before { content: none; }
  .data-table.stack tbody tr:nth-child(even) { background: #FAFBFD; }
  .data-table.stack tbody tr:hover { background: #EFF5FF; }
}
.data-table .row-title { display: block; font-weight: 600; color: var(--color-ink); }
.data-table .row-meta { display: block; color: var(--color-muted); font-family: var(--font-mono); font-size: var(--text-xs); margin-top: 0.15rem; }
.source-badge {
  display: inline-block;
  font: 600 0.75rem var(--font-mono);
  letter-spacing: 0.05em;
  padding: 0.12rem 0.42rem;
  border-radius: var(--radius-xs);
  background: rgba(4, 120, 87, 0.1);
  color: var(--accent-verdigris);
}

/* ========================================================================
   BADGES & TAGS (USED ON /pricing, /developers, /docs)
   ======================================================================== */
.badge {
  display: inline-flex;
  align-items: center;
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  border-radius: var(--radius-xs);
  line-height: 1;
}
.badge-success { background: rgba(4, 120, 87, 0.12); color: var(--color-success); }
.badge-warning { background: rgba(180, 83, 9, 0.12); color: var(--color-warning); }
.badge-destructive { background: rgba(180, 35, 24, 0.12); color: var(--color-destructive); }
.badge-neutral { background: var(--color-grid-line); color: var(--color-foreground-mid); }
.tag {
  display: inline-block;
  background: var(--surface-tint);
  border: 1px solid rgba(11, 95, 255, 0.25);
  border-radius: var(--radius-xs);
  padding: 0.15rem 0.5rem;
  font-size: var(--text-xs);
  font-weight: 600;
  font-family: var(--font-mono);
  color: var(--accent-cobalt-deep);
}

/* ========================================================================
   FAQ ACCORDION
   ======================================================================== */
.split-faq {
  display: grid;
  grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr);
  gap: clamp(1.5rem, 4vw, 4rem);
  align-items: start;
}
@media (min-width: 901px) {
  .faq-head,
  .evidence-copy {
    position: sticky;
    top: calc(var(--header-h) + 2rem);
  }
}
.faq-head h2 { margin: 0 0 var(--space-2); }
.faq-list { margin-top: 0; border-top: 1px solid var(--border-hairline); max-width: 52rem; }
.split-faq .faq-list { max-width: none; }
.faq-item {
  border-bottom: 1px solid var(--border-hairline);
  background: transparent;
  overflow: hidden;
}
.faq-item summary {
  cursor: pointer;
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-5) 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-ink);
  transition: color var(--transition-fast);
}
.faq-item summary:hover { color: var(--accent-cobalt-deep); }
.faq-item summary::-webkit-details-marker { display: none; }
.faq-item summary:focus-visible { outline: 2px solid var(--accent-cobalt); outline-offset: 2px; }
.faq-item .chev { font-family: var(--font-mono); color: var(--accent-cobalt); transition: transform var(--transition-base); }
.faq-item[open] .chev { transform: rotate(180deg); }
.faq-item[open] .answer { animation: statusSlideIn 260ms var(--ease-out-expo) both; }
.faq-item .answer {
  padding: 0 0 var(--space-5);
  font-size: var(--text-base);
  color: var(--color-foreground-mid);
  max-width: 34rem;
}

/* ========================================================================
   RADAR FILTERS (SECONDARY /radar PAGE)
   ======================================================================== */
.radar-filters {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1.05fr) minmax(0, 1.45fr) minmax(0, 0.75fr) auto;
  gap: var(--space-3);
  align-items: end;
  margin: var(--space-5) 0 var(--space-5);
  padding: var(--space-4) var(--space-5);
  background: var(--surface-elevated);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-default);
  box-shadow: var(--shadow-sm);
}
.radar-filters label {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin: 0;
  min-width: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--color-foreground-mid);
}
.radar-filters input,
.radar-filters select {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  height: var(--control-h);
  margin: 0;
}
.radar-filters .btn {
  height: var(--control-h);
  min-width: 7.5rem;
  margin: 0;
  align-self: end;
  white-space: nowrap;
}

/* ========================================================================
   FOOTER
   ======================================================================== */
.site-footer {
  background: var(--surface-elevated);
  color: var(--color-ink);
  border-top: 1px solid var(--border-hairline);
  padding: var(--space-12) 0 var(--space-8);
  margin-top: var(--space-12);
}
.site-footer a { color: var(--color-foreground-mid); }
.site-footer a:hover { color: var(--accent-cobalt-deep); }
.footer-top {
  max-width: var(--content-width);
  margin: 0 auto;
  padding: 0 var(--space-6);
  display: grid;
  grid-template-columns: 2fr 1fr 1fr 1fr;
  gap: var(--space-8);
}
.footer-brand {
  font-family: var(--font-display);
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--color-foreground);
  margin-bottom: var(--space-3);
  letter-spacing: -0.015em;
}
.footer-desc {
  font-size: var(--text-sm);
  color: var(--color-muted);
  line-height: 1.6;
  max-width: 24rem;
}
.footer-col h3,
.footer-col h4 {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--color-foreground-mid);
  margin: 0 0 var(--space-3);
}
.footer-col ul { list-style: none; padding: 0; margin: 0; }
.footer-col li { margin-bottom: var(--space-2); }
.footer-col a { font-size: var(--text-sm); color: var(--color-muted); text-decoration: none; }
.footer-col a:hover { color: var(--accent-cobalt-deep); text-decoration: underline; text-underline-offset: 3px; }
.footer-bottom {
  max-width: calc(var(--content-width) - var(--space-12));
  margin: var(--space-8) auto 0;
  padding: var(--space-5) 0 0;
  border-top: 1px solid var(--border-hairline);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2) var(--space-7);
  flex-wrap: wrap;
  font-size: var(--text-xs);
  font-family: var(--font-mono);
  color: var(--color-muted);
}
.footer-bottom code { background: none; padding: 0; }
.footer-disclaimer {
  max-width: var(--content-width);
  margin: var(--space-4) auto 0;
  padding: 0 var(--space-6) var(--space-6);
  font-size: var(--text-sm);
  line-height: 1.55;
  color: var(--color-ink-mid);
}
.footer-machine a { color: var(--color-ink); text-decoration: underline; text-underline-offset: 2px; }

/* ========================================================================
   ACCESSIBILITY & REDUCED MOTION
   ======================================================================== */
:focus-visible {
  outline: 2px solid var(--accent-cobalt);
  outline-offset: 3px;
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  html.js-motion .reveal,
  html.js-motion .reveal .workflow-step,
  html.js-motion .reveal .ledger-item,
  html.js-motion .reveal .price-card,
  html.js-motion .reveal .evidence-card,
  html.js-motion .reveal .api-surface-list,
  html.js-motion .reveal .cta-form-shell {
    opacity: 1 !important;
    transform: none !important;
    filter: none !important;
    transition-delay: 0ms !important;
  }
}

/* ========================================================================
   RESPONSIVE BREAKPOINTS
   ======================================================================== */
@media (max-width: 1024px) {
  .landing-hero-inner {
    grid-template-columns: 1fr;
    gap: var(--space-8);
  }
  .landing-hero { min-height: auto; }
  .pricing-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .source-ledger { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ledger-item:nth-child(2) { border-right: 0; }
  .ledger-item:nth-child(n+3) { border-top: 1px solid var(--border-hairline); padding-left: 0; }
  .ledger-item:nth-child(4) { padding-left: var(--space-5); }
}

@media (max-width: 960px) {
  .radar-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3) var(--space-4);
  }
  .radar-filters .btn {
    grid-column: 1 / -1;
    justify-self: start;
    min-width: 10rem;
  }
}

@media (max-width: 900px) {
  .site-nav { gap: var(--space-4); }
  .workflow-steps,
  .split-editorial,
  .split-api,
  .split-cta,
  .split-faq { grid-template-columns: 1fr; gap: var(--space-6); }
}

@media (max-width: 768px) {
  main { padding: var(--space-4) var(--space-4) var(--space-8); }
  .band-inner, .landing-hero-inner { padding: 0 var(--space-4); }
  .grid-2, .grid-3, .grid-4, .pricing-grid { grid-template-columns: 1fr; }
  .source-ledger { grid-template-columns: 1fr; }
  .ledger-item, .ledger-item:not(:first-child), .ledger-item:nth-child(4) {
    border-right: 0;
    border-bottom: 1px solid var(--border-hairline);
    padding: var(--space-4) 0;
  }
  .ledger-item:last-child { border-bottom: 0; }
  .hero-ctas { flex-direction: column; align-items: stretch; }
  .hero-ctas .btn { width: 100%; }
  .cta-section { padding: var(--space-6) var(--space-4); }
  .cta-form-shell { padding: var(--space-5); }
  .footer-top { grid-template-columns: 1fr 1fr; gap: var(--space-6); padding: 0 var(--space-4); }
  .footer-bottom { max-width: none; margin: var(--space-8) var(--space-4) 0; flex-direction: column; text-align: center; padding: var(--space-4) 0 0; }
}

@media (max-width: 720px) {
  .header-bar { padding: 0 var(--space-4); gap: var(--space-2); }
  .site-brand { margin-right: auto; }
  .lang-switch { order: 2; height: 2.5rem; }
  .burger { order: 3; display: inline-flex; }
  .site-nav { display: none; }
  .site-nav.open {
    display: flex;
    position: absolute;
    top: var(--header-h);
    left: 0;
    right: 0;
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
    background: var(--surface-elevated);
    border-bottom: 1px solid var(--border-hairline);
    padding: var(--space-2) var(--space-4) var(--space-4);
  }
  .site-nav.open a { padding: var(--space-3) 0; width: 100%; }
  .header-cta { display: none; }
  .landing-hero { padding: 1.5rem 0 2rem; }
  .landing-hero-inner { gap: 1.25rem; }
  .landing-hero h1 { font-size: clamp(2rem, 8.2vw, 2.55rem); font-weight: 500; margin-bottom: var(--space-3); }
  .hero-subtitle { font-size: 0.975rem; line-height: 1.5; }
  .hero-ctas { margin-top: var(--space-4); gap: var(--space-2); }
  .hero-ctas .btn-lg { height: var(--control-h); padding: 0 var(--space-4); font-size: 0.9375rem; }
  input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="date"], select, textarea {
    font-size: 1rem;
  }
  .data-table thead {
    position: absolute;
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .data-table tr { display: block; margin: 0 0 var(--space-3); border: 1px solid var(--border-hairline); border-radius: var(--radius-sm); background: var(--surface-elevated); }
  .data-table td { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); gap: var(--space-2); padding: 0.5rem 0.75rem; font-size: 0.8125rem; min-width: 0; overflow-wrap: anywhere; border-bottom: 1px solid var(--color-grid-line); }
  .data-table td:last-child { border-bottom: 0; }
  .data-table td::before { content: attr(data-label); font-weight: 600; color: var(--color-muted-foreground); }
}

@media (max-width: 600px) {
  .radar-filters {
    grid-template-columns: 1fr;
    padding: var(--space-4);
    gap: 1rem;
  }
  .radar-filters .btn {
    width: 100%;
    justify-self: stretch;
    margin-top: 0.5rem;
  }
  .form-row-split {
    grid-template-columns: 1fr;
    gap: var(--space-4);
  }
}

@media (max-width: 720px) {
  .nav-alta {
    display: block;
    font-weight: 700;
  }
  .sticky-alta-cta {
    display: block;
    position: sticky;
    bottom: 0;
    z-index: 40;
    margin: 0;
    padding: 0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom, 0px));
    background: rgba(248, 251, 255, 0.94);
    border-top: 1px solid var(--border-hairline);
    backdrop-filter: blur(8px);
  }
  .sticky-alta-cta .btn {
    display: flex;
    width: 100%;
    min-height: 44px;
    justify-content: center;
  }
  .hero-svg-label { display: none; }
  .hero-visual-legend { display: grid; gap: 0.35rem; }
  .hero-visual svg { max-height: 220px; }
}

.consent-banner {
  position: fixed;
  left: 0.75rem;
  right: 0.75rem;
  bottom: 0.75rem;
  z-index: 50;
  background: var(--surface-elevated);
  color: var(--color-ink);
  border: 1px solid var(--border-hairline);
  box-shadow: 0 12px 32px rgba(8, 18, 36, 0.16);
  padding: 0.75rem 1rem;
}
.consent-banner[hidden] { display: none; }
.footer-link-btn {
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.footer-link-btn:focus-visible { outline: 2px solid var(--accent-cobalt); outline-offset: 2px; }
.consent-banner-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
}
.consent-banner h2 { font-size: 1rem; margin: 0 0 0.25rem; }
.consent-banner p { margin: 0; color: var(--color-ink-mid); max-width: 46rem; }
.consent-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.consent-actions .btn:focus-visible { outline: 2px solid var(--accent-cobalt); outline-offset: 2px; }
body:has(#consent-banner:not([hidden])) { padding-bottom: 7.5rem; }
body:has(#consent-banner:not([hidden])) .sticky-alta-cta { display: none; }
@media (max-width: 720px) {
  body:has(#consent-banner:not([hidden])) { padding-bottom: 13rem; }
}
.roi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin: 1rem 0 0;
}
.roi-grid dt { color: var(--color-ink-mid); font-size: 0.85rem; }
.roi-grid dd { margin: 0.2rem 0 0; font-weight: 600; }
.acquisition-list {
  display: grid;
  gap: 1rem;
  padding: 0;
  margin: 1rem 0 0;
  list-style: none;
}
.acquisition-list h3 { margin: 0 0 0.35rem; }
.calendar-offer { margin-top: 0.75rem; color: #d7e6ff; }
.calendar-offer a { color: #9ec5ff; }
.calendar-offer a:hover { color: #ffffff; }
@media (max-width: 800px) {
  .roi-grid { grid-template-columns: 1fr 1fr; }
}

@media print {
  html.js-motion .reveal,
  html.js-motion .reveal .workflow-step,
  html.js-motion .reveal .ledger-item,
  html.js-motion .reveal .price-card,
  html.js-motion .reveal .evidence-card,
  html.js-motion .reveal .api-surface-list,
  html.js-motion .reveal .cta-form-shell {
    opacity: 1 !important;
    transform: none !important;
    filter: none !important;
  }
  .sticky-alta-cta,
  .burger,
  .site-header { position: static; }
}
${EARLY_ACCESS_CSS}
`;
