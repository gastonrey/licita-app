// EU Tenders AI Operator Console CSS — Ledger / Registry structural DNA.
// Mineral canvas (#F5F8FC), Obsidian signal instruments (#081224),
// Electric Cobalt (#0B5FFF), Verdigris (#047857), Bricolage / Plus Jakarta / JetBrains Mono.

export const DASHBOARD_CSS = `
/* === DESIGN TOKENS (aligned with EU Tenders AI landing system) === */
:root {
  color-scheme: light;

  /* Surfaces */
  --op-canvas: #F5F8FC;
  --op-surface: #FFFFFF;
  --op-tint: #EBF2FB;
  --op-tint-subtle: #F8FAFD;
  --op-obsidian: #081224;
  --op-obsidian-soft: #10203C;
  --op-obsidian-muted: #94A3B8;

  /* Ink & Borders */
  --op-ink: #0B1324;
  --op-ink-light: #1B2840;
  --op-ink-mid: #334155;
  --op-muted: #526075;
  --op-border: #D8E2EE;
  --op-border-strong: #C5D3E4;
  --op-border-subtle: #E7EEF7;
  --op-border-dark: rgba(148, 179, 220, 0.20);
  --op-border-dark-strong: rgba(148, 179, 220, 0.34);

  /* Signal & Semantic Accents */
  --op-cobalt: #0B5FFF;
  --op-cobalt-deep: #0047CC;
  --op-cobalt-soft: rgba(11, 95, 255, 0.08);
  --op-verdigris: #047857;
  --op-verdigris-soft: #ECFDF5;
  --op-verdigris-border: #A7F3D0;
  --op-amber: #B45309;
  --op-amber-soft: #FFFBEB;
  --op-amber-border: #FDE68A;
  --op-crimson: #B42318;
  --op-crimson-soft: #FEF2F2;
  --op-crimson-border: #FECACA;

  /* Typography */
  --font-display: "Bricolage Grotesque", "Cantarell", ui-sans-serif, system-ui, sans-serif;
  --font-body: "Plus Jakarta Sans", "Cantarell", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace;

  /* Architectural Radii (tightened for dense ledger scanning) */
  --radius-xs: 4px;
  --radius-sm: 6px;
  --radius-md: 8px;

  /* Spacing & Shell */
  --rail-w: 224px;
  --rail-w-collapsed: 56px;
  --topbar-h: 52px;
  --inspector-w: 440px;

  /* Motion */
  --ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1);
  --t-fast: 140ms var(--ease-out-expo);
  --t-drawer: 240ms var(--ease-out-expo);
  --t-boot: 320ms var(--ease-out-expo);

  /* Overlay Elevation (reserved strictly for floating drawers/modals/tooltips) */
  --shadow-popover: 0 12px 32px rgba(8, 18, 36, 0.14), 0 1px 3px rgba(8, 18, 36, 0.08);
  --shadow-drawer: -12px 0 40px rgba(8, 18, 36, 0.16);
}

/* === BASE RESET === */
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--op-canvas);
  color: var(--op-ink);
  font-family: var(--font-body);
  font-size: 0.875rem;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
::selection { background: rgba(11, 95, 255, 0.18); color: var(--op-ink); }
[hidden], section[hidden] { display: none !important; }

h1, h2, h3 {
  font-family: var(--font-display);
  margin: 0;
  color: var(--op-ink);
  letter-spacing: -0.025em;
  text-wrap: balance;
}
h1 { font-size: 1.125rem; font-weight: 700; line-height: 1.2; }
h2 { font-size: 0.95rem; font-weight: 700; line-height: 1.25; }
h3, .micro-head {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--op-muted);
  margin: 0 0 0.625rem;
}
p { margin: 0; }
a { color: var(--op-cobalt-deep); text-decoration: none; }
a:hover { text-decoration: underline; text-underline-offset: 2px; }
code, .mono { font-family: var(--font-mono); font-size: 0.8125rem; }
.muted { color: var(--op-muted); }
.err { color: var(--op-crimson); }
.num { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }

/* === ACCESSIBLE FOCUS === */
:focus-visible {
  outline: 2px solid var(--op-cobalt);
  outline-offset: 2px;
}

/* === CONTROLS === */
input, button, select { font: inherit; color: inherit; }
button {
  cursor: pointer;
  touch-action: manipulation;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--radius-sm);
  transition: background-color var(--t-fast), border-color var(--t-fast), color var(--t-fast);
}
button:disabled { opacity: 0.45; cursor: not-allowed; }

input[type="date"],
input[type="password"],
input[type="search"],
input[type="text"],
select {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-sm);
  background: var(--op-surface);
  color: var(--op-ink);
  font-size: 0.8125rem;
  transition: border-color var(--t-fast), box-shadow var(--t-fast);
}
input:focus-visible, select:focus-visible {
  outline: none;
  border-color: var(--op-cobalt);
  box-shadow: 0 0 0 3px rgba(11, 95, 255, 0.16);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  font-size: 0.8125rem;
  font-weight: 600;
  border-radius: var(--radius-sm);
  white-space: nowrap;
}
.btn-sm {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-sm);
  background: var(--op-surface);
  color: var(--op-ink);
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
}
.btn-sm:hover:not(:disabled) { border-color: var(--op-cobalt); color: var(--op-cobalt-deep); background: var(--op-tint-subtle); }
.btn-primary {
  background: var(--op-cobalt);
  color: #FFFFFF;
  border-color: var(--op-cobalt);
}
.btn-primary:hover:not(:disabled) { background: var(--op-cobalt-deep); border-color: var(--op-cobalt-deep); }
.btn-danger {
  background: var(--op-crimson-soft);
  color: var(--op-crimson);
  border-color: var(--op-crimson-border);
}
.btn-danger:hover:not(:disabled) { background: #FEE2E2; border-color: var(--op-crimson); }

.kbd-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 500;
  line-height: 1;
  padding: 3px 5px;
  border-radius: var(--radius-xs);
  border: 1px solid var(--op-border-strong);
  background: var(--op-canvas);
  color: var(--op-muted);
}

/* === SLIM COLLAPSIBLE RAIL === */
.rail {
  position: fixed;
  top: 0;
  left: 0;
  width: var(--rail-w);
  height: 100vh;
  background: var(--op-obsidian);
  color: #E2E8F0;
  border-right: 1px solid var(--op-border-dark);
  display: flex;
  flex-direction: column;
  z-index: 90;
  transition: width var(--t-drawer);
}
body.rail-collapsed .rail { width: var(--rail-w-collapsed); }
.rail :focus-visible { outline-color: #93C5FD; }

.rail-head {
  height: var(--topbar-h);
  padding: 0 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--op-border-dark);
}
.rail-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  color: #FFFFFF;
  text-decoration: none;
  min-width: 0;
}
.rail-brand:hover { text-decoration: none; opacity: 0.92; }
.rail-brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.rail-brand-name {
  font-family: var(--font-display);
  font-size: 0.95rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.1;
  color: #FFFFFF;
}
.rail-brand-sub {
  font-family: var(--font-mono);
  font-size: 0.625rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--op-obsidian-muted);
  margin-top: 2px;
}
.rail-collapse-btn {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  color: var(--op-obsidian-muted);
  border-radius: var(--radius-xs);
  flex-shrink: 0;
}
.rail-collapse-btn:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
body.rail-collapsed .rail-brand-text,
body.rail-collapsed .rail-section-label,
body.rail-collapsed .rail-nav-label,
body.rail-collapsed .rail-nav-key,
body.rail-collapsed .rail-footer-meta { display: none; }
body.rail-collapsed .rail-head { justify-content: center; padding: 0 8px; }
body.rail-collapsed .rail-brand { display: none; }

.rail-section-label {
  font-family: var(--font-mono);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgba(148, 163, 184, 0.72);
  padding: 16px 14px 6px;
}
.rail-nav {
  flex: 1;
  padding: 4px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}
.rail-nav [role="tab"] {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  color: rgba(226, 232, 240, 0.76);
  font-size: 0.8125rem;
  font-weight: 500;
  text-align: left;
  position: relative;
}
body.rail-collapsed .rail-nav [role="tab"] { justify-content: center; padding: 9px 0; }
.rail-nav [role="tab"]:hover:not(:disabled) {
  color: #FFFFFF;
  background: rgba(255, 255, 255, 0.06);
}
.rail-nav [role="tab"][aria-selected="true"] {
  color: #FFFFFF;
  background: rgba(11, 95, 255, 0.18);
  font-weight: 600;
}
.rail-nav [role="tab"][aria-selected="true"]::before {
  content: "";
  position: absolute;
  left: -8px;
  top: 6px;
  bottom: 6px;
  width: 2.5px;
  background: var(--op-cobalt);
  border-radius: 0 2px 2px 0;
}
.rail-nav-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  opacity: 0.88;
}
.rail-nav-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rail-nav-key {
  font-family: var(--font-mono);
  font-size: 0.625rem;
  color: rgba(148, 163, 184, 0.6);
}

.rail-footer {
  padding: 12px 14px;
  border-top: 1px solid var(--op-border-dark);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
body.rail-collapsed .rail-footer { align-items: center; padding: 12px 6px; }
.key-pill {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  color: var(--op-obsidian-muted);
}
.key-pill-state { display: inline-flex; align-items: center; gap: 6px; }
.status-pip {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #64748B;
  flex-shrink: 0;
}
.status-pip.is-ok { background: #10B981; }
.status-pip.is-warn { background: #F59E0B; }
.status-pip.is-err { background: #EF4444; }
.status-pip.is-live { animation: pipPulse 2.4s ease-in-out infinite; }

.rail-lock-btn {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  color: rgba(226, 232, 240, 0.72);
  padding: 3px 6px;
  border: 1px solid var(--op-border-dark);
  border-radius: var(--radius-xs);
}
.rail-lock-btn:hover { color: #FFFFFF; border-color: rgba(255, 255, 255, 0.35); background: rgba(255, 255, 255, 0.06); }
.rail-escape {
  font-size: 0.75rem;
  color: rgba(226, 232, 240, 0.72);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rail-escape:hover { color: #FFFFFF; text-decoration: none; }

/* === MAIN WORKSPACE === */
.main-content {
  margin-left: var(--rail-w);
  min-height: 100vh;
  transition: margin-left var(--t-drawer);
}
body.rail-collapsed .main-content { margin-left: var(--rail-w-collapsed); }

/* === STICKY 52PX TOP BAR === */
.header-bar {
  position: sticky;
  top: 0;
  z-index: 60;
  min-height: var(--topbar-h);
  padding: 8px clamp(20px, 2vw, 32px);
  background: rgba(245, 248, 252, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--op-border);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.sync-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
  transition: opacity 160ms ease;
}
.header-bar.is-syncing .sync-progress { opacity: 1; }
.sync-progress::after {
  content: "";
  display: block;
  width: 38%;
  height: 100%;
  background: var(--op-cobalt);
  animation: syncSweep 1.1s var(--ease-out-expo) infinite;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.topbar-breadcrumb {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--op-muted);
}
.topbar-sep { color: var(--op-border-strong); font-family: var(--font-mono); }
.topbar-spacer { flex: 1; min-width: 8px; }

.filter-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.filter-chips:empty { display: none; }
.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-xs);
  background: var(--op-surface);
  color: var(--op-ink-mid);
}
.filter-chip button {
  padding: 0 2px;
  font-size: 0.75rem;
  color: var(--op-muted);
  border-radius: 2px;
}
.filter-chip button:hover { color: var(--op-crimson); }

.range-group {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-sm);
  background: var(--op-surface);
  padding: 2px;
  gap: 2px;
}
.range-group .chip {
  height: 26px;
  padding: 0 9px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--op-muted);
  border-radius: var(--radius-xs);
}
.range-group .chip:hover { color: var(--op-ink); background: var(--op-canvas); }
.range-group .chip[aria-pressed="true"] {
  background: var(--op-obsidian);
  color: #FFFFFF;
  font-weight: 600;
}

.date-popover-wrap, .sync-popover-wrap { position: relative; }
.popover-panel {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 80;
  min-width: 260px;
  background: var(--op-surface);
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-popover);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.popover-panel label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--op-muted);
}
.popover-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.auto-label {
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 8px;
  font-family: var(--font-body) !important;
  font-size: 0.8125rem !important;
  text-transform: none !important;
  letter-spacing: 0 !important;
  color: var(--op-ink) !important;
  cursor: pointer;
}
.auto-label input[type="checkbox"] { accent-color: var(--op-cobalt); width: 15px; height: 15px; }

.freshness-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-sm);
  background: var(--op-surface);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--op-ink-mid);
  white-space: nowrap;
}
.freshness-pill:hover { border-color: var(--op-cobalt); }
.freshness-pill.is-ok { border-color: var(--op-verdigris-border); background: var(--op-verdigris-soft); color: var(--op-verdigris); }
.freshness-pill.is-warn { border-color: var(--op-amber-border); background: var(--op-amber-soft); color: var(--op-amber); }
.freshness-pill.is-err { border-color: var(--op-crimson-border); background: var(--op-crimson-soft); color: var(--op-crimson); }

.cmdk-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 8px 0 10px;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-sm);
  background: var(--op-surface);
  color: var(--op-muted);
  font-size: 0.78rem;
}
.cmdk-trigger:hover { border-color: var(--op-cobalt); color: var(--op-ink); }

/* === STATUS & ALERT STRIPS === */
.status-strip {
  padding: 6px clamp(20px, 2vw, 32px);
  border-bottom: 1px solid var(--op-border);
  background: var(--op-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--op-muted);
}
.status-strip-left, .status-strip-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px clamp(20px, 2vw, 32px);
  border-bottom: 1px solid var(--op-border);
  font-size: 0.8125rem;
}
.banner.err { background: var(--op-crimson-soft); border-bottom-color: var(--op-crimson-border); color: var(--op-crimson); }
.banner.warn { background: var(--op-amber-soft); border-bottom-color: var(--op-amber-border); color: var(--op-amber); }
.banner-inner { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; max-width: 86ch; }
.banner a, .banner button.banner-action {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  padding: 2px 4px;
}

/* === MOBILE DOMAIN TABS (< 768px) === */
.mobile-tabs {
  display: none;
  overflow-x: auto;
  gap: 4px;
  padding: 8px 12px;
  background: var(--op-obsidian);
  border-bottom: 1px solid var(--op-border-dark);
}
.mobile-tabs [role="tab"] {
  flex: 0 0 auto;
  padding: 6px 12px;
  font-size: 0.78rem;
  font-weight: 500;
  color: rgba(226, 232, 240, 0.75);
  border-radius: var(--radius-xs);
  border: 1px solid transparent;
  white-space: nowrap;
}
.mobile-tabs [role="tab"][aria-selected="true"] {
  background: rgba(11, 95, 255, 0.24);
  border-color: rgba(11, 95, 255, 0.55);
  color: #FFFFFF;
  font-weight: 600;
}

/* === WORKSPACE CONTENT AREA === */
.content-area {
  width: 100%;
  max-width: none;
  padding: 18px clamp(20px, 2vw, 32px) 36px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
section[role="tabpanel"] {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* === SIGNATURE ELEMENT: OBSIDIAN SIGNAL STRIP === */
.signal-strip {
  background: var(--op-obsidian);
  border: 1px solid var(--op-obsidian-soft);
  border-radius: var(--radius-md);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  overflow: hidden;
}
.signal-cell {
  position: relative;
  padding: 16px 18px 14px;
  border-right: 1px solid var(--op-border-dark);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  transition: background-color var(--t-fast);
}
.signal-cell:last-child { border-right: none; }
.signal-cell::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: transparent;
  transition: background-color var(--t-fast);
}
.signal-cell.is-clickable { cursor: pointer; text-align: left; }
.signal-cell.is-clickable:hover { background: var(--op-obsidian-soft); }
.signal-cell.is-clickable:hover::before { background: var(--op-cobalt); }
.signal-cell.tone-ok::before { background: var(--op-verdigris); }
.signal-cell.tone-warn::before { background: #F59E0B; }
.signal-cell.tone-err::before { background: #EF4444; }
.signal-cell.is-boot {
  opacity: 0;
  transform: translateY(6px);
  animation: stripBoot var(--t-boot) forwards;
}

.signal-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.signal-label {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--op-obsidian-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.signal-val {
  font-family: var(--font-display);
  font-size: clamp(1.35rem, 2vw, 1.8rem);
  font-weight: 700;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: #FFFFFF;
  line-height: 1.1;
}
.signal-foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
}
.signal-meta {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: rgba(148, 163, 184, 0.85);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.signal-meta.is-ok { color: #34D399; }
.signal-meta.is-warn { color: #FBBF24; }
.signal-meta.is-err { color: #F87171; }
.signal-spark { width: 52px; height: 18px; flex-shrink: 0; display: block; }

/* === HAIRLINE LEDGER FRAMES (NO DROP-SHADOW CARD SOUP) === */
.ledger-frame {
  background: var(--op-surface);
  border: 1px solid var(--op-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.ledger-split {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(0, 1fr);
  background: var(--op-surface);
  border: 1px solid var(--op-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.ledger-split-even {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  background: var(--op-surface);
  border: 1px solid var(--op-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.ledger-split-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  background: var(--op-surface);
  border: 1px solid var(--op-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.ledger-pane {
  min-width: 0;
  border-right: 1px solid var(--op-border);
  display: flex;
  flex-direction: column;
}
.ledger-pane:last-child { border-right: none; }

.ledger-head {
  padding: 13px 16px;
  border-bottom: 1px solid var(--op-border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.ledger-head-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ledger-sub { font-size: 0.78rem; color: var(--op-muted); max-width: 80ch; }
.ledger-body { padding: 14px 16px; }
.ledger-body-flush { padding: 0; }
.ledger-foot {
  padding: 9px 16px;
  border-top: 1px solid var(--op-border-subtle);
  background: var(--op-tint-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--op-muted);
}

/* === COMPACT METRIC GRID (secondary KPIs inside panels) === */
.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
  border-bottom: 1px solid var(--op-border-subtle);
}
.kpi {
  padding: 10px 16px;
  border-right: 1px solid var(--op-border-subtle);
  background: var(--op-surface);
}
.kpi:last-child { border-right: none; }
.kpi-label {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--op-muted);
  margin-bottom: 3px;
}
.kpi-val {
  font-family: var(--font-display);
  font-size: 1.18rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--op-ink);
  line-height: 1.15;
}

/* === PAYMENT HEALTH & FUNNEL TILES === */
.payment-health-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
  gap: 1px;
  background: var(--op-border-subtle);
  border-bottom: 1px solid var(--op-border-subtle);
}
.payment-tile {
  background: var(--op-surface);
  padding: 12px 15px;
  border-left: 3px solid transparent;
}
.payment-tile.is-ok { border-left-color: var(--op-verdigris); }
.payment-tile.is-warn { border-left-color: var(--op-amber); }
.payment-tile.is-err { border-left-color: var(--op-crimson); }
.payment-tile-label {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--op-muted);
  margin-bottom: 4px;
}
.payment-tile-val {
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--op-ink);
}

/* === FIAT READINESS MATRIX === */
.readiness-grid { display: flex; flex-direction: column; }
.readiness-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--op-border-subtle);
  cursor: pointer;
  transition: background-color var(--t-fast);
}
.readiness-row:last-child { border-bottom: none; }
.readiness-row:hover { background: var(--op-tint-subtle); }
.readiness-name { font-weight: 600; font-size: 0.8125rem; color: var(--op-ink); }
.readiness-state {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: var(--radius-xs);
  border: 1px solid transparent;
}
.readiness-state.is-ok { color: var(--op-verdigris); background: var(--op-verdigris-soft); border-color: var(--op-verdigris-border); }
.readiness-state.is-warn { color: var(--op-amber); background: var(--op-amber-soft); border-color: var(--op-amber-border); }
.readiness-state.is-no { color: var(--op-muted); background: var(--op-canvas); border-color: var(--op-border); }

/* === INTERACTIVE TRAJECTORY CHART === */
.chart-toggle {
  display: inline-flex;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-xs);
  overflow: hidden;
}
.chart-toggle button {
  padding: 3px 8px;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  color: var(--op-muted);
  border-radius: 0;
}
.chart-toggle button[aria-pressed="true"] {
  background: var(--op-tint);
  color: var(--op-cobalt-deep);
  font-weight: 600;
}
.traffic-chart { position: relative; margin: 0; }
.traffic-chart svg { display: block; width: 100%; height: auto; max-height: 280px; margin: 0 auto; }
.traffic-chart .grid-line { stroke: var(--op-border-subtle); stroke-width: 1; stroke-dasharray: 3 3; }
.traffic-chart .traffic-line { fill: none; stroke: var(--op-cobalt); stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round; }
.traffic-chart .paid-line { fill: none; stroke: var(--op-verdigris); stroke-width: 2.25; stroke-linecap: round; stroke-linejoin: round; }
.traffic-chart .axis-label { fill: var(--op-muted); font-family: var(--font-mono); font-size: 10.5px; }
.traffic-chart .traffic-dot { fill: var(--op-surface); stroke: var(--op-cobalt); stroke-width: 2; cursor: pointer; transition: r var(--t-fast), fill var(--t-fast); }
.traffic-chart .traffic-dot:hover, .traffic-chart .traffic-dot:focus { fill: var(--op-cobalt); outline: none; }
.traffic-chart .traffic-dot:focus-visible { stroke: var(--op-obsidian); stroke-width: 2.5; }
.traffic-chart .traffic-dot[aria-pressed="true"] { fill: var(--op-cobalt); r: 6; stroke: var(--op-surface); stroke-width: 2.5; }
.traffic-chart .paid-dot { fill: var(--op-verdigris); stroke: var(--op-surface); stroke-width: 1.5; pointer-events: none; }
.traffic-chart .chart-hit { cursor: pointer; }
.traffic-chart .chart-cursor { stroke: var(--op-cobalt); stroke-width: 1; stroke-dasharray: 3 3; pointer-events: none; opacity: 0.65; }
.chart-tooltip {
  position: absolute;
  transform: translate(-50%, -100%);
  background: var(--op-obsidian);
  color: #F8FAFC;
  border: 1px solid var(--op-border-dark-strong);
  padding: 6px 10px;
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  line-height: 1.45;
  display: flex;
  flex-direction: column;
  gap: 2px;
  pointer-events: none;
  box-shadow: var(--shadow-popover);
  white-space: nowrap;
  z-index: 15;
}
.chart-tooltip strong { color: #FFFFFF; font-weight: 600; }
.chart-hint { font-size: 0.75rem; margin-top: 8px; max-width: 80ch; }
.chart-filter-banner {
  background: var(--op-tint);
  border: 1px solid rgba(11, 95, 255, 0.30);
  border-radius: var(--radius-xs);
  padding: 6px 10px;
  margin: 0 0 10px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  display: flex;
  align-items: center;
  gap: 8px;
}
.traffic-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 10px;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--op-muted);
}
.traffic-legend strong { color: var(--op-ink); }
.traffic-legend .total::before,
.traffic-legend .paid::before {
  content: "";
  display: inline-block;
  width: 10px;
  height: 2.5px;
  margin-right: 6px;
  vertical-align: middle;
  background: var(--op-cobalt);
}
.traffic-legend .paid::before { background: var(--op-verdigris); }

/* === ENDPOINT RANKED BARS === */
.endpoint-bars { display: flex; flex-direction: column; }
.endpoint-bar {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(4rem, 1fr) auto;
  gap: 10px;
  align-items: center;
  padding: 8px 14px;
  border-bottom: 1px solid var(--op-border-subtle);
  border-radius: 0;
  text-align: left;
  width: 100%;
}
.endpoint-bar:last-child { border-bottom: none; }
.endpoint-bar:hover { background: var(--op-tint-subtle); }
.endpoint-bar[aria-pressed="true"] { background: var(--op-tint); }
.endpoint-bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.endpoint-bar-label code { font-size: 0.78rem; color: var(--op-ink); }
.endpoint-bar-track { height: 6px; background: var(--op-border-subtle); border-radius: 2px; overflow: hidden; }
.endpoint-bar-fill { display: block; height: 100%; border-radius: 2px; transition: width 260ms var(--ease-out-expo); }
.endpoint-bar-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--op-muted);
  white-space: nowrap;
}
.endpoint-bar-visits { color: var(--op-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.endpoint-bar-share { font-variant-numeric: tabular-nums; }
.endpoint-bar-rate {
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--op-verdigris);
  background: var(--op-verdigris-soft);
  border: 1px solid var(--op-verdigris-border);
  padding: 1px 6px;
  border-radius: var(--radius-xs);
}
.endpoint-bar-rate--free { color: var(--op-muted); background: var(--op-canvas); border-color: var(--op-border); }
.endpoint-bars-rest { font-size: 0.75rem; padding: 10px 14px; border-top: 1px solid var(--op-border-subtle); }

/* === LEDGER TABLES === */
.table-wrap { overflow-x: auto; max-width: 100%; }
table { border-collapse: collapse; width: 100%; font-size: 0.8125rem; }
thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--op-tint-subtle);
  color: var(--op-muted);
  font-family: var(--font-mono);
  font-weight: 600;
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  text-align: left;
  padding: 9px 14px;
  white-space: nowrap;
  border-bottom: 1px solid var(--op-border);
}
tbody td {
  padding: 9px 14px;
  border-bottom: 1px solid var(--op-border-subtle);
  vertical-align: middle;
}
tbody tr:last-child td { border-bottom: none; }
tbody tr[data-inspect] { cursor: pointer; transition: background-color var(--t-fast); }
tbody tr[data-inspect]:hover { background: var(--op-tint); }
tbody tr[data-inspect].is-selected { background: var(--op-tint); box-shadow: inset 3px 0 0 var(--op-cobalt); }
td.num, th.num { text-align: right; white-space: nowrap; }

/* === TRUNCATED / EXPANDABLE URL & ENDPOINT CELLS === */
.cell-url-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: min(88ch, 54vw);
  min-width: 0;
  vertical-align: middle;
}
.cell-url-wrap.is-compact { max-width: min(38ch, 32vw); }
.cell-url-text {
  display: inline-block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cell-url-wrap.is-expanded {
  max-width: none;
  align-items: flex-start;
}
.cell-url-wrap.is-expanded .cell-url-text {
  white-space: normal;
  word-break: break-all;
  overflow: visible;
  text-overflow: clip;
}
.cell-expand-btn {
  flex-shrink: 0;
  height: 20px;
  min-width: 22px;
  padding: 0 5px;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-xs);
  background: var(--op-canvas);
  color: var(--op-muted);
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 600;
  line-height: 1;
}
.cell-expand-btn:hover {
  border-color: var(--op-cobalt);
  color: var(--op-cobalt-deep);
  background: var(--op-tint);
}
.cell-expand-btn[aria-expanded="true"] {
  border-color: var(--op-cobalt);
  background: var(--op-tint);
  color: var(--op-cobalt-deep);
}

/* === FLAT TINTED STATUS BADGES === */
.badge, .status-badge, .payment-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: var(--radius-xs);
  border: 1px solid var(--op-border);
  background: var(--op-canvas);
  color: var(--op-ink-mid);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1.5;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.badge.is-ok, .status-badge.st-2, .payment-badge.is-ok { color: var(--op-verdigris); background: var(--op-verdigris-soft); border-color: var(--op-verdigris-border); }
.badge.is-warn, .status-badge.st-4 { color: var(--op-amber); background: var(--op-amber-soft); border-color: var(--op-amber-border); }
.badge.is-err, .status-badge.st-5, .payment-badge.is-err { color: var(--op-crimson); background: var(--op-crimson-soft); border-color: var(--op-crimson-border); }
.badge.is-cobalt { color: var(--op-cobalt-deep); background: var(--op-tint); border-color: rgba(11, 95, 255, 0.28); }

/* === INLINE FILTERS & PAGINATION === */
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 10px 16px;
  border-bottom: 1px solid var(--op-border-subtle);
  background: var(--op-tint-subtle);
}
.filters label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--op-muted);
}
.pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 9px 16px;
  border-top: 1px solid var(--op-border-subtle);
  background: var(--op-tint-subtle);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--op-muted);
}
.pagination:empty { display: none; }
.pagination-summary {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pagination-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.pager-size-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--op-muted);
  margin-right: 4px;
}
.pager-size-select {
  height: 28px;
  padding: 0 6px;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  border-radius: var(--radius-xs);
  border: 1px solid var(--op-border-strong);
  background: var(--op-surface);
  color: var(--op-ink);
}
.pager-nav {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.pagination button {
  min-width: 28px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-xs);
  background: var(--op-surface);
  color: var(--op-ink);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pagination button:not(:disabled):hover {
  border-color: var(--op-cobalt);
  color: var(--op-cobalt-deep);
  background: var(--op-tint-subtle);
}
.pagination button[aria-current="page"] {
  background: var(--op-obsidian);
  border-color: var(--op-obsidian);
  color: #FFFFFF;
}
.pager-ellipsis {
  padding: 0 3px;
  color: var(--op-muted);
  user-select: none;
}

/* === INLINE COMPLETION / SPLIT BARS === */
.bar-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 0;
  border-bottom: 1px solid var(--op-border-subtle);
}
.bar-row:first-child { padding-top: 2px; }
.bar-row:last-child { border-bottom: none; padding-bottom: 2px; }
.bar-row-head { display: flex; justify-content: space-between; gap: 8px; font-size: 0.8125rem; }
.bar-track { height: 7px; background: var(--op-border-subtle); border-radius: 2px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 2px; background: var(--op-cobalt); }
.bar-fill.is-ok { background: var(--op-verdigris); }
.bar-fill.is-warn { background: var(--op-amber); }

/* === LEAD STATUS INLINE SELECT === */
.lead-status-select {
  height: 26px;
  padding: 0 6px;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  border-radius: var(--radius-xs);
}

/* === 440PX RIGHT-HAND SLIDE-OVER ANOMALY INSPECTOR === */
.drawer-scrim {
  position: fixed;
  inset: 0;
  background: rgba(8, 18, 36, 0.24);
  z-index: 120;
  transition: opacity var(--t-drawer);
}
.anomaly-inspector {
  position: fixed;
  top: 0;
  right: 0;
  width: min(var(--inspector-w), 100vw);
  height: 100vh;
  background: var(--op-surface);
  border-left: 1px solid var(--op-border-strong);
  box-shadow: var(--shadow-drawer);
  z-index: 130;
  display: flex;
  flex-direction: column;
  animation: drawerIn var(--t-drawer) forwards;
}
.inspector-head {
  background: var(--op-obsidian);
  color: #FFFFFF;
  padding: 14px 18px;
  border-bottom: 1px solid var(--op-border-dark);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.inspector-head-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.inspector-kind {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  color: var(--op-obsidian-muted);
}
.inspector-title {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-weight: 600;
  color: #FFFFFF;
  word-break: break-word;
}
.inspector-close {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: rgba(226, 232, 240, 0.85);
  border: 1px solid var(--op-border-dark-strong);
  border-radius: var(--radius-xs);
}
.inspector-close:hover { background: rgba(255, 255, 255, 0.1); color: #FFFFFF; }
.inspector-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.inspector-diagnosis {
  padding: 11px 13px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--op-border);
  background: var(--op-canvas);
  font-size: 0.8125rem;
  line-height: 1.45;
}
.inspector-diagnosis.is-err { background: var(--op-crimson-soft); border-color: var(--op-crimson-border); color: var(--op-crimson); }
.inspector-diagnosis.is-warn { background: var(--op-amber-soft); border-color: var(--op-amber-border); color: var(--op-amber); }
.inspector-diagnosis.is-ok { background: var(--op-verdigris-soft); border-color: var(--op-verdigris-border); color: var(--op-verdigris); }

.kv-grid {
  border: 1px solid var(--op-border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}
.kv-row {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr);
  gap: 10px;
  padding: 8px 11px;
  border-bottom: 1px solid var(--op-border-subtle);
  font-size: 0.78rem;
}
.kv-row:last-child { border-bottom: none; }
.kv-key { font-family: var(--font-mono); font-size: 0.7rem; color: var(--op-muted); text-transform: uppercase; letter-spacing: 0.05em; }
.kv-val { font-family: var(--font-mono); word-break: break-word; color: var(--op-ink); }

.inspector-foot {
  padding: 12px 18px;
  border-top: 1px solid var(--op-border);
  background: var(--op-tint-subtle);
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* === ⌘K COMMAND PALETTE & CONFIRMATION MODAL === */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 150;
  background: rgba(8, 18, 36, 0.44);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(14vh, 110px) 16px 24px;
}
.cmdk-dialog, .confirm-dialog {
  width: min(560px, 100%);
  background: var(--op-surface);
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
  animation: modalIn 180ms var(--ease-out-expo) forwards;
}
.cmdk-head {
  background: var(--op-obsidian);
  padding: 12px 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--op-border-dark);
}
.cmdk-head input {
  flex: 1;
  background: transparent;
  border: none;
  color: #FFFFFF;
  font-size: 0.9rem;
  height: 30px;
  padding: 0;
}
.cmdk-head input::placeholder { color: var(--op-obsidian-muted); }
.cmdk-head input:focus-visible { box-shadow: none; outline: none; }
.cmdk-list {
  max-height: 360px;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cmdk-group {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--op-muted);
  padding: 8px 10px 4px;
}
.cmdk-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-xs);
  text-align: left;
  font-size: 0.8125rem;
  color: var(--op-ink);
}
.cmdk-item:hover, .cmdk-item.is-active { background: var(--op-tint); color: var(--op-cobalt-deep); }
.cmdk-item-meta { font-family: var(--font-mono); font-size: 0.7rem; color: var(--op-muted); }
.cmdk-foot {
  padding: 8px 14px;
  border-top: 1px solid var(--op-border-subtle);
  background: var(--op-tint-subtle);
  display: flex;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  color: var(--op-muted);
}

.confirm-head {
  background: var(--op-obsidian);
  color: #FFFFFF;
  padding: 14px 18px;
  border-bottom: 1px solid var(--op-border-dark);
}
.confirm-head h2 { color: #FFFFFF; font-size: 1rem; }
.confirm-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; font-size: 0.84rem; }
.confirm-foot {
  padding: 12px 18px;
  border-top: 1px solid var(--op-border-subtle);
  background: var(--op-tint-subtle);
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

/* === LOCKED VAULT GATE === */
#login {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background-color: var(--op-canvas);
  background-image: radial-gradient(var(--op-border-strong) 1px, transparent 1px);
  background-size: 20px 20px;
}
#login-form {
  width: min(420px, 100%);
  background: var(--op-surface);
  border: 1px solid var(--op-border-strong);
  border-radius: var(--radius-md);
  overflow: hidden;
  box-shadow: var(--shadow-popover);
}
.vault-head {
  background: var(--op-obsidian);
  color: #FFFFFF;
  padding: 18px 22px;
  border-bottom: 1px solid var(--op-border-dark);
  display: flex;
  align-items: center;
  gap: 12px;
}
.vault-head h1 { color: #FFFFFF; font-size: 1.05rem; }
.vault-head-sub {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--op-obsidian-muted);
}
.vault-body {
  padding: 20px 22px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.vault-body label {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--op-ink-mid);
}
.vault-body input[type="password"] { height: 38px; font-family: var(--font-mono); }
.vault-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
#login-msg { font-family: var(--font-mono); font-size: 0.78rem; min-height: 1.1em; }
#login-msg:empty { display: none; }
.vault-note {
  padding-top: 12px;
  border-top: 1px solid var(--op-border-subtle);
  font-size: 0.78rem;
  color: var(--op-muted);
}

/* === SKELETON SHIMMERS === */
.skeleton-bar {
  display: block;
  height: 14px;
  border-radius: var(--radius-xs);
  background: linear-gradient(90deg, var(--op-border-subtle) 25%, #DCE6F2 50%, var(--op-border-subtle) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}
.skeleton-dark {
  background: linear-gradient(90deg, rgba(148,179,220,0.10) 25%, rgba(148,179,220,0.22) 50%, rgba(148,179,220,0.10) 75%);
  background-size: 200% 100%;
}

/* === EMPTY STATE === */
.empty-state {
  padding: 22px 16px;
  color: var(--op-muted);
  font-size: 0.8125rem;
  text-align: left;
  max-width: 78ch;
}

/* === KEYFRAMES === */
@keyframes stripBoot {
  to { opacity: 1; transform: translateY(0); }
}
@keyframes drawerIn {
  from { transform: translateX(24px); opacity: 0.6; }
  to { transform: translateX(0); opacity: 1; }
}
@keyframes modalIn {
  from { transform: translateY(-8px) scale(0.985); opacity: 0; }
  to { transform: translateY(0) scale(1); opacity: 1; }
}
@keyframes syncSweep {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(360%); }
}
@keyframes pipPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

/* === RESPONSIVE === */
@media (max-width: 1120px) {
  .signal-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .signal-cell:nth-child(2) { border-right: none; }
  .signal-cell:nth-child(1), .signal-cell:nth-child(2) { border-bottom: 1px solid var(--op-border-dark); }
  .ledger-split, .ledger-split-even, .ledger-split-3 { grid-template-columns: 1fr; }
  .ledger-pane { border-right: none; border-bottom: 1px solid var(--op-border); }
  .ledger-pane:last-child { border-bottom: none; }
}

@media (max-width: 768px) {
  .rail { display: none; }
  .mobile-tabs { display: flex; }
  .main-content, body.rail-collapsed .main-content { margin-left: 0; }
  .header-bar { padding: 8px 12px; gap: 6px 8px; }
  .topbar-breadcrumb, .topbar-sep { display: none; }
  .topbar-left { order: 1; }
  .topbar-spacer { order: 2; }
  .sync-popover-wrap { order: 3; }
  .cmdk-trigger { order: 4; padding: 0 7px; }
  .range-group { order: 5; }
  .date-popover-wrap { order: 6; }
  .filter-chips { order: 7; width: 100%; }
  .range-group .chip { padding: 0 7px; font-size: 0.72rem; }
  .freshness-pill { padding: 0 8px; font-size: 0.7rem; }
  .status-strip { padding: 6px 12px; }
  .content-area { padding: 12px 12px 28px; }
  .signal-cell { padding: 12px 14px; }
  .cmdk-trigger .cmdk-label { display: none; }
  .anomaly-inspector { width: 100vw; }
  .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cell-url-wrap, .cell-url-wrap.is-compact { max-width: min(26ch, 62vw); }
  .pagination { padding: 8px 12px; gap: 8px; }
  .pager-page-num, .pager-ellipsis, .pager-edge-btn { display: none; }
}

/* === REDUCED MOTION === */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  .status-pip.is-live { animation: none !important; opacity: 1 !important; }
  .signal-cell.is-boot { opacity: 1 !important; transform: none !important; }
}
`;
