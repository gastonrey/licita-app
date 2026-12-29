// EU Tenders AI Operator Console HTML Shell — 5 consolidated domains:
// Overview, Acquisition, Usage & Radar, Revenue, Data Quality.

import { DASHBOARD_CSS } from './styles.js';
import { DASHBOARD_CLIENT_JS } from './client.js';

const BRAND_MARK = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 18A11 11 0 0 1 18 4" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="square"/><path d="M8.5 18A6.5 6.5 0 0 1 18 8.5" stroke="#0B5FFF" stroke-width="2.1" stroke-linecap="square"/><circle cx="17.5" cy="17.5" r="2.6" fill="#0B5FFF"/></svg>`;

const FAVICON_DATA = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23081224'/%3E%3Ctext x='16' y='21' text-anchor='middle' font-family='Arial,sans-serif' font-size='13' font-weight='700' fill='%23FFFFFF'%3EEU%3C/text%3E%3Ccircle cx='25' cy='25' r='3.2' fill='%230B5FFF'/%3E%3C/svg%3E`;

interface NavDomain {
  id: string;
  label: string;
  shortcut: string;
  icon: string;
}

const NAV_DOMAINS: NavDomain[] = [
  {
    id: 'overview',
    label: 'Overview',
    shortcut: 'G O',
    icon: `<svg class="rail-nav-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2" width="5" height="5" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="2" width="5" height="5" stroke="currentColor" stroke-width="1.4"/><rect x="2" y="9" width="5" height="5" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="9" width="5" height="5" stroke="currentColor" stroke-width="1.4"/></svg>`,
  },
  {
    id: 'acquisition',
    label: 'Acquisition',
    shortcut: 'G A',
    icon: `<svg class="rail-nav-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 12L6 8L9 10.5L14 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/><path d="M10.5 4H14V7.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/></svg>`,
  },
  {
    id: 'usage',
    label: 'Usage & Radar',
    shortcut: 'G U',
    icon: `<svg class="rail-nav-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.4"/><path d="M8 8L11.5 4.5" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/></svg>`,
  },
  {
    id: 'revenue',
    label: 'Revenue',
    shortcut: 'G R',
    icon: `<svg class="rail-nav-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 13V8.5M8 13V5.5M13 13V3" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/></svg>`,
  },
  {
    id: 'data-quality',
    label: 'Data Quality',
    shortcut: 'G D',
    icon: `<svg class="rail-nav-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><ellipse cx="8" cy="4" rx="5.5" ry="2" stroke="currentColor" stroke-width="1.3"/><path d="M2.5 4V12C2.5 13.1 4.96 14 8 14C11.04 14 13.5 13.1 13.5 12V4" stroke="currentColor" stroke-width="1.3"/><path d="M2.5 8C2.5 9.1 4.96 10 8 10C11.04 10 13.5 9.1 13.5 8" stroke="currentColor" stroke-width="1.3"/></svg>`,
  },
];

function railTabButtons(): string {
  return NAV_DOMAINS.map(
    (d, i) =>
      `<button role="tab" aria-controls="panel-${d.id}" type="button" data-tab-button="${d.id}" data-view="${d.id}" aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}" title="${d.label}">${d.icon}<span class="rail-nav-label">${d.label}</span><span class="rail-nav-key">${d.shortcut}</span></button>`,
  ).join('\n    ');
}

function mobileTabButtons(): string {
  return NAV_DOMAINS.map(
    (d, i) =>
      `<button role="tab" aria-controls="panel-${d.id}" type="button" data-tab-button="${d.id}" data-view="${d.id}" aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}">${d.label}</button>`,
  ).join('\n      ');
}

function signalStripSkeleton(id: string): string {
  return `<div id="${id}" class="signal-strip" aria-label="Primary telemetry">
    <div class="signal-cell"><span class="skeleton-bar skeleton-dark" style="width:55%;height:10px"></span><span class="skeleton-bar skeleton-dark" style="width:70%;height:26px"></span><span class="skeleton-bar skeleton-dark" style="width:85%;height:10px"></span></div>
    <div class="signal-cell"><span class="skeleton-bar skeleton-dark" style="width:50%;height:10px"></span><span class="skeleton-bar skeleton-dark" style="width:65%;height:26px"></span><span class="skeleton-bar skeleton-dark" style="width:80%;height:10px"></span></div>
    <div class="signal-cell"><span class="skeleton-bar skeleton-dark" style="width:60%;height:10px"></span><span class="skeleton-bar skeleton-dark" style="width:55%;height:26px"></span><span class="skeleton-bar skeleton-dark" style="width:75%;height:10px"></span></div>
    <div class="signal-cell"><span class="skeleton-bar skeleton-dark" style="width:58%;height:10px"></span><span class="skeleton-bar skeleton-dark" style="width:60%;height:26px"></span><span class="skeleton-bar skeleton-dark" style="width:80%;height:10px"></span></div>
  </div>`;
}

export function renderDashboardHtml(title = 'Dashboard — EU Tenders AI (operator)'): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#081224">
<title>${title}</title>
<link rel="icon" type="image/svg+xml" href="${FAVICON_DATA}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,500&family=Public+Sans:wght@400;500;600&family=Azeret+Mono:wght@400;500;600&display=swap">
<style>${DASHBOARD_CSS}</style>
</head>
<body>

<!-- Desktop collapsible domain rail -->
<aside class="rail" aria-label="Operator console navigation">
  <div class="rail-head">
    <a class="rail-brand" href="/dashboard">
      ${BRAND_MARK}
      <span class="rail-brand-text">
        <span class="rail-brand-name">EU Tenders AI</span>
        <span class="rail-brand-sub">Operator console</span>
      </span>
    </a>
    <button id="rail-toggle" class="rail-collapse-btn" type="button" aria-label="Collapse navigation rail" aria-expanded="true" title="Toggle rail">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"/></svg>
    </button>
  </div>

  <div class="rail-section-label">Operations</div>
  <nav class="rail-nav" role="tablist" aria-label="Operator domains">
    ${railTabButtons()}
  </nav>

  <div class="rail-footer">
    <div class="key-pill">
      <span class="key-pill-state">
        <span id="key-pip" class="status-pip" aria-hidden="true"></span>
        <span class="rail-footer-meta">Key: <strong id="key-status" style="color:#E2E8F0">locked</strong></span>
      </span>
      <button id="lock-session" class="rail-lock-btn rail-footer-meta" type="button" hidden>Lock</button>
    </div>
    <a class="rail-escape rail-footer-meta" href="/radar" target="_blank" rel="noreferrer">Customer Radar ↗</a>
  </div>
</aside>

<div class="main-content">

  <!-- Locked Vault Gate -->
  <div id="login">
    <form id="login-form" method="post">
      <div class="vault-head">
        ${BRAND_MARK}
        <div>
          <h1>Operator console</h1>
          <div class="vault-head-sub">EU Tenders AI telemetry ledger</div>
        </div>
      </div>
      <div class="vault-body">
        <p class="muted">Internal operations console for traffic, acquisition, payments, and data quality. Contract renewals for buyers live on the <a href="/radar">renewal radar</a>.</p>
        <label for="key">Operator key</label>
        <input type="password" id="key" name="key" autocomplete="current-password" spellcheck="false" autofocus aria-describedby="login-help">
        <p id="login-help" class="muted" style="font-size:0.76rem">Paste the server <code>OPERATOR_KEY</code>. Stored in this browser tab's <code>sessionStorage</code> only.</p>
        <div class="vault-actions">
          <button type="submit" class="btn btn-primary">Unlock console</button>
          <a href="/radar" style="font-size:0.78rem">Open public radar →</a>
        </div>
        <p id="login-msg" class="err" role="alert"></p>
        <noscript><p class="err">This console requires JavaScript to load operator telemetry. The <a href="/radar">renewal radar</a> is the customer view.</p></noscript>
      </div>
    </form>
  </div>

  <!-- Unlocked Operator Workspace -->
  <div id="dash" hidden>

    <!-- Sticky 52px Operator Top Bar -->
    <header id="header-bar" class="header-bar">
      <div class="topbar-left">
        <span class="topbar-breadcrumb">EU Tenders AI</span>
        <span class="topbar-sep" aria-hidden="true">/</span>
        <h1 id="domain-title">Overview</h1>
      </div>

      <span id="filter-chips" class="filter-chips" aria-label="Active filters"></span>
      <span class="topbar-spacer"></span>

      <!-- Global Time-Range Controls -->
      <div class="range-group" role="group" aria-label="Preset time ranges">
        <button type="button" class="chip" data-preset="1">24h</button>
        <button type="button" class="chip" data-preset="7">7d</button>
        <button type="button" class="chip" data-preset="30" aria-pressed="true">30d</button>
        <button type="button" class="chip" data-preset="90">90d</button>
      </div>

      <div class="date-popover-wrap">
        <button id="custom-range-btn" class="btn-sm" type="button" aria-expanded="false" aria-controls="date-popover">Custom</button>
        <div id="date-popover" class="popover-panel" hidden>
          <label>From <input type="date" id="from"></label>
          <label>To <input type="date" id="to"></label>
          <div class="popover-row">
            <button id="clear-filters" class="btn-sm" type="button">All dates</button>
            <button id="close-date-popover" class="btn btn-primary" type="button">Done</button>
          </div>
        </div>
      </div>

      <!-- Pipeline Freshness & Sync Pill -->
      <div class="sync-popover-wrap">
        <button id="freshness-pill" class="freshness-pill" type="button" aria-expanded="false" aria-controls="sync-popover" aria-live="polite">
          <span id="freshness-pip" class="status-pip" aria-hidden="true"></span>
          <span id="freshness-label">Syncing…</span>
        </button>
        <div id="sync-popover" class="popover-panel" hidden>
          <div class="popover-row">
            <span class="micro-head" style="margin:0">Sync &amp; SLA</span>
            <span id="last-updated" class="mono muted" style="font-size:0.7rem" aria-live="polite">Loading…</span>
          </div>
          <label class="auto-label"><input type="checkbox" id="auto-refresh" checked> Auto-refresh 15s</label>
          <div id="sync-readiness-mini" class="muted mono" style="font-size:0.7rem">Probing readiness…</div>
          <div class="popover-row">
            <button id="refresh" class="btn-sm" type="button">Refresh now (R)</button>
            <button id="retry" class="btn-sm" type="button">Retry</button>
          </div>
        </div>
      </div>

      <!-- Command Palette Trigger -->
      <button id="cmdk-trigger" class="cmdk-trigger" type="button" aria-label="Open command palette">
        <span class="cmdk-label">Jump or search…</span>
        <kbd class="kbd-chip">⌘K</kbd>
      </button>

      <div class="sync-progress" aria-hidden="true"></div>
    </header>

    <!-- Mobile domain strip -->
    <nav class="mobile-tabs" role="tablist" aria-label="Operator domains">
      ${mobileTabButtons()}
    </nav>

    <!-- Compact Period & Live Sync Status Strip -->
    <div class="status-strip">
      <div class="status-strip-left">
        <span id="period" aria-live="polite">All available dates</span>
        <span aria-hidden="true">·</span>
        <span id="load-state" aria-live="polite">Loading…</span>
      </div>
      <div class="status-strip-right">
        <label class="auto-label" title="Successful operator /v1/stats polls and /health probes stay hidden unless this is checked. Failed or unauthorized attempts remain visible.">
          <input type="checkbox" id="show-internal-traffic"> Show internal traffic
        </label>
        <span id="surface-summary">English operator chrome · UTC / local timestamps</span>
      </div>
    </div>

    <!-- Conditional Stale Data Banner -->
    <div id="stale-banner" class="banner warn" hidden role="status" aria-live="polite">
      <div class="banner-inner">
        <strong>Stale snapshot:</strong>
        <span id="stale-banner-msg">Latest background refresh failed. Showing last successful telemetry.</span>
      </div>
      <button id="stale-retry" class="banner-action" type="button">Retry now</button>
    </div>

    <!-- Conditional Payment Incident Banner -->
    <div id="overview-alert" class="banner err" hidden role="alert">
      <div class="banner-inner">
        <strong>Payment incident:</strong>
        <span id="overview-alert-msg">Payment failures detected (proof rejected, no proof sent, or facilitator unavailable).</span>
      </div>
      <a href="/dashboard?view=revenue" class="link" data-jump-view="revenue">Review now →</a>
    </div>

    <main class="content-area">

      <!-- ================================================================
           DOMAIN 1: OVERVIEW (90-second triage cockpit)
           ================================================================ -->
      <section id="panel-overview" role="tabpanel" data-tab="overview" aria-label="Overview">
        ${signalStripSkeleton('signal-strip-overview')}

        <!-- Secondary KPI row (kept for complete telemetry scan) -->
        <div class="ledger-frame">
          <div id="kpis" class="kpis" aria-label="Overview summary metrics"></div>
        </div>

        <!-- 65 / 35 Trajectory & Endpoint Share Split -->
        <div class="ledger-split">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Traffic trajectory</h2>
                <span id="traffic-takeaway" class="ledger-sub">Daily REST + MCP volume and paid settlement trend.</span>
              </div>
              <div class="chart-toggle" role="group" aria-label="Chart series mode">
                <button type="button" id="chart-mode-paid" aria-pressed="true">Total &amp; Paid</button>
                <button type="button" id="chart-mode-source" aria-pressed="false">REST &amp; MCP</button>
              </div>
            </div>
            <div class="ledger-body">
              <div id="traffic-by-day"></div>
            </div>
            <div class="ledger-foot">
              <span id="traffic-freshness">Snapshot pending</span>
              <span>Click any day dot to filter the activity ledger</span>
            </div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Traffic by endpoint</h2>
                <span class="ledger-sub">Click a route to filter activity or inspect.</span>
              </div>
            </div>
            <div class="ledger-body-flush" id="by-endpoint" style="flex:1"></div>
            <div id="pager-endpoints" class="pagination" aria-label="Traffic by endpoint pagination"></div>
            <div class="ledger-foot">
              <span>Ranked by total calls</span>
              <span>Cobalt = monetized · Slate = free</span>
            </div>
          </div>
        </div>

        <!-- Compact Payment Health + Fiat Readiness Split -->
        <div class="ledger-split">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Payment health</h2>
                <span id="payment-health-summary" class="ledger-sub" aria-live="polite">Checking payment telemetry…</span>
              </div>
              <a href="/dashboard?view=revenue" class="btn-sm" data-jump-view="revenue">Open Revenue →</a>
            </div>
            <div id="payment-health-tiles" class="payment-health-grid" aria-label="Payment health tiles"></div>
            <div class="ledger-body" style="padding-bottom:0">
              <h3 class="micro-head">Recent payment failures</h3>
            </div>
            <div id="payment-health-failures" class="table-wrap"></div>
            <div id="pager-failures" class="pagination" aria-label="Recent payment failures pagination"></div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Fiat revenue readiness</h2>
                <span id="readiness-summary" class="ledger-sub" aria-live="polite">Read-only switch states — configure via environment variables.</span>
              </div>
            </div>
            <div id="readiness"></div>
          </div>
        </div>

        <!-- Actionable Live Activity Ledger -->
        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Recent activity</h2>
              <span id="recent-result-count" class="ledger-sub" aria-live="polite">Loading recent requests…</span>
              <span id="recent-internal-note" class="ledger-sub">Successful operator polls and health checks are hidden by default.</span>
            </div>
            <span class="mono muted" style="font-size:0.72rem">Click any row to open Anomaly Inspector</span>
          </div>
          <form id="recent-filters" class="filters" aria-label="Filter recent activity">
            <label>Endpoint <input id="recent-endpoint" name="recent_endpoint" type="search" placeholder="/v1/search"></label>
            <label>Source
              <select id="recent-source" name="recent_source">
                <option value="">All sources</option>
                <option value="rest">REST</option>
                <option value="mcp">MCP</option>
              </select>
            </label>
            <label>Payment
              <select id="recent-paid" name="recent_paid">
                <option value="">All requests</option>
                <option value="priced">Paid endpoint calls</option>
                <option value="paid">Charged</option>
                <option value="unpaid">Not charged</option>
              </select>
            </label>
            <label>Status
              <select id="recent-status" name="recent_status">
                <option value="">All statuses</option>
                <option value="2xx">2xx success</option>
                <option value="4xx">4xx client error</option>
                <option value="5xx">5xx server error</option>
              </select>
            </label>
            <button id="clear-recent-filters" class="btn-sm" type="button">Clear filters</button>
          </form>
          <div id="recent" class="table-wrap"></div>
          <div id="pager-recent" class="pagination" aria-label="Recent activity pagination"></div>
        </div>
      </section>

      <!-- ================================================================
           DOMAIN 2: ACQUISITION (Web traffic + CAQ + MCP Discovery + Leads)
           ================================================================ -->
      <section id="panel-acquisition" role="tabpanel" data-tab="acquisition" aria-label="Acquisition" hidden>
        ${signalStripSkeleton('signal-strip-acquisition')}

        <!-- Newly unlocked: Web traffic paths & Referrers -->
        <div class="ledger-split-even">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Web traffic by path</h2>
                <span class="ledger-sub">Human HTML page views served by public routes (<code>web_traffic</code>).</span>
              </div>
            </div>
            <div id="web-traffic-paths" class="table-wrap" style="flex:1"></div>
            <div id="pager-web-paths" class="pagination" aria-label="Web traffic by path pagination"></div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Top referrers &amp; channel acquisition</h2>
                <span class="ledger-sub">PII-safe referrer hosts and <code>caq_by_channel</code> split.</span>
              </div>
            </div>
            <div id="web-traffic-referrers" class="table-wrap"></div>
            <div id="pager-web-referrers" class="pagination" aria-label="Top referrers pagination"></div>
            <div class="ledger-body" style="border-top:1px solid var(--op-border-subtle)">
              <h3 class="micro-head">Channel mix (CAQ by channel)</h3>
              <div id="caq-by-channel" class="table-wrap"></div>
            </div>
          </div>
        </div>

        <!-- Growth cohorts & MCP discovery -->
        <div class="ledger-split-even">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Growth cohorts</h2>
                <span class="ledger-sub">Weekly active paying agents: <strong id="nsm" class="mono">0</strong></span>
              </div>
            </div>
            <div class="ledger-body">
              <div id="growth-funnel"></div>
              <div id="growth-rows" style="margin-top:14px"></div>
              <div id="funnel-warning" role="alert" style="margin-top:10px"></div>
            </div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>MCP discovery</h2>
                <span class="ledger-sub">Handshake &amp; tool-catalog telemetry for AI agent clients.</span>
              </div>
            </div>
            <div class="ledger-body" id="mcp-discovery"></div>
          </div>
        </div>

        <!-- Interactive Demo Lead Registry (masked by default + PATCH status) -->
        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Demo pipeline</h2>
              <span class="ledger-sub">Personal email addresses stay hidden until explicitly revealed by an authorized operator.</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <span id="lead-patch-status" class="mono muted" style="font-size:0.72rem" aria-live="polite"></span>
              <button id="open-details" class="btn-sm" type="button" aria-expanded="false">Reveal emails</button>
            </div>
          </div>
          <div id="lead-kpis" class="kpis" aria-label="Status: new Status: contacted Status: used Status: paid"></div>
          <div id="leads" class="table-wrap" hidden></div>
          <div id="pager-leads" class="pagination" aria-label="Demo pipeline pagination" hidden></div>
        </div>
      </section>

      <!-- ================================================================
           DOMAIN 3: USAGE & RADAR
           ================================================================ -->
      <section id="panel-usage" role="tabpanel" data-tab="usage" aria-label="Usage and Radar" hidden>
        ${signalStripSkeleton('signal-strip-usage')}

        <!-- Weekly Customer Radar Digest Operational Control -->
        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Weekly customer radar digest</h2>
              <span id="digest-status-copy" class="ledger-sub">Sends up to 5 real CPV 48/72 renewals to a free signup, or up to 25 when the address has an active paid plan (idempotent per UTC week).</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span id="digest-flag-badge" class="badge">Checking…</span>
              <button id="trigger-radar-digest" class="btn btn-primary" type="button">Send weekly digest…</button>
            </div>
          </div>
          <div class="ledger-foot">
            <span id="digest-run-result" aria-live="polite">No manual digest run triggered in this session.</span>
            <a href="/radar" target="_blank" rel="noreferrer">Preview public radar ↗</a>
          </div>
        </div>

        <!-- Repeat Paid Clients + User Agents -->
        <div class="ledger-split-even">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Repeat paid clients</h2>
                <span class="ledger-sub">Returning wallets / client keys with ≥ 2 paid calls.</span>
              </div>
            </div>
            <div id="repeat-clients" class="table-wrap" style="flex:1"></div>
            <div id="pager-repeat-clients" class="pagination" aria-label="Repeat paid clients pagination"></div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>User agents</h2>
                <span class="ledger-sub">Top HTTP and MCP client signatures in range.</span>
              </div>
            </div>
            <div id="user-agents" class="table-wrap" style="flex:1"></div>
            <div id="pager-user-agents" class="pagination" aria-label="User agents pagination"></div>
          </div>
        </div>

        <!-- Top Requested CPVs / Buyers / Companies -->
        <div class="ledger-split-3">
          <div class="ledger-pane">
            <div class="ledger-head"><h2>Top requested CPVs</h2></div>
            <div id="top-cpvs" class="table-wrap" style="flex:1"></div>
            <div id="pager-top-cpvs" class="pagination" aria-label="Top requested CPVs pagination"></div>
          </div>
          <div class="ledger-pane">
            <div class="ledger-head"><h2>Top requested buyers</h2></div>
            <div id="top-buyers" class="table-wrap" style="flex:1"></div>
            <div id="pager-top-buyers" class="pagination" aria-label="Top requested buyers pagination"></div>
          </div>
          <div class="ledger-pane">
            <div class="ledger-head"><h2>Top requested companies</h2></div>
            <div id="top-companies" class="table-wrap" style="flex:1"></div>
            <div id="pager-top-companies" class="pagination" aria-label="Top requested companies pagination"></div>
          </div>
        </div>
      </section>

      <!-- ================================================================
           DOMAIN 4: REVENUE (Payments + New vs Repeat + Unit Economics)
           ================================================================ -->
      <section id="panel-revenue" role="tabpanel" data-tab="revenue" aria-label="Revenue" hidden>
        ${signalStripSkeleton('signal-strip-revenue')}

        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Payments overview</h2>
              <span class="ledger-sub">Answer-first monetization: has anyone paid, and has anyone tried?</span>
            </div>
          </div>
          <div id="payments-kpis" class="kpis" aria-label="Payment KPIs: settled revenue, settled payments, distinct payers, failed attempts"></div>
          <div class="ledger-body" style="padding-bottom:8px">
            <h3 class="micro-head">Payment funnel</h3>
          </div>
          <div id="payments-funnel" class="payment-health-grid" aria-label="Payment funnel: checkout initiated, webhook confirmed, paying agents, settled"></div>
          <div id="payments-empty"></div>
        </div>

        <!-- Newly unlocked: New vs Repeat Revenue + Provider/Network Split -->
        <div class="ledger-split-even">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>New vs. repeat revenue</h2>
                <span class="ledger-sub">First-time vs. returning settled on-chain revenue (<code>revenue_new_vs_repeat</code>).</span>
              </div>
            </div>
            <div class="ledger-body" id="revenue-split"></div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>By network / provider</h2>
                <span class="ledger-sub">Settled and recorded payment rail breakdown.</span>
              </div>
            </div>
            <div id="payments-net" class="table-wrap"></div>
          </div>
        </div>

        <!-- Endpoint Unit Economics -->
        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Endpoint economics</h2>
              <span class="ledger-sub">Settled USD revenue, paid calls, and yield per call by route.</span>
            </div>
          </div>
          <div id="endpoint-economics" class="table-wrap"></div>
          <div id="pager-economics" class="pagination" aria-label="Endpoint economics pagination"></div>
        </div>

        <!-- Unified Payment Attempts Ledger -->
        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Payment attempts</h2>
              <span id="payment-attempts-summary" class="ledger-sub" aria-live="polite">Loading payment attempts…</span>
            </div>
            <span class="mono muted" style="font-size:0.72rem">Click any attempt to inspect proof or failure cause</span>
          </div>
          <div id="payment-attempts" class="table-wrap"></div>
          <div id="pager-attempts" class="pagination" aria-label="Payment attempts pagination"></div>
        </div>
      </section>

      <!-- ================================================================
           DOMAIN 5: DATA QUALITY (Completeness + Pipeline SLA + Data Gaps)
           ================================================================ -->
      <section id="panel-data-quality" role="tabpanel" data-tab="data-quality" aria-label="Data Quality" hidden>
        ${signalStripSkeleton('signal-strip-data-quality')}

        <!-- Newly unlocked: Award Field Completeness + Honest Slice 1 Pipeline Status -->
        <div class="ledger-split-even">
          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Award field completeness</h2>
                <span class="ledger-sub">Measured null rates across indexed award rows (<code>data_null_rates</code>).</span>
              </div>
            </div>
            <div class="ledger-body" id="data-completeness"></div>
          </div>

          <div class="ledger-pane">
            <div class="ledger-head">
              <div class="ledger-head-title">
                <h2>Pipeline &amp; schema readiness</h2>
                <span class="ledger-sub">Honest Slice 1 telemetry — per-source TED/PLACSP lag lands in Slice 2.</span>
              </div>
            </div>
            <div id="pipeline-sla-table" class="table-wrap"></div>
          </div>
        </div>

        <!-- Data Gaps / Zero-Result Queries -->
        <div class="ledger-frame">
          <div class="ledger-head">
            <div class="ledger-head-title">
              <h2>Data gaps</h2>
              <span class="ledger-sub">Measured zero-result queries by endpoint. Unavailable metrics stay labeled <code>Not available</code>, never coerced to zero.</span>
            </div>
            <button id="clear-gaps-filters" class="btn-sm" type="button">Reset date range</button>
          </div>
          <div class="ledger-body-flush">
            <div id="zero-result" class="table-wrap"></div>
            <div id="pager-zero-result" class="pagination" aria-label="Zero-result queries pagination"></div>
            <div id="zero-result-by-endpoint" class="table-wrap"></div>
            <div id="pager-zero-result-ep" class="pagination" aria-label="Zero-result by endpoint pagination"></div>
          </div>
        </div>
      </section>

    </main>
  </div><!-- /dash -->
</div><!-- /main-content -->

<!-- 440px Slide-Over Anomaly Inspector Drawer -->
<div id="inspector-scrim" class="drawer-scrim" hidden></div>
<aside id="anomaly-inspector" class="anomaly-inspector" role="dialog" aria-modal="true" aria-labelledby="inspector-title" hidden>
  <div class="inspector-head">
    <div class="inspector-head-top">
      <span id="inspector-kind" class="inspector-kind">INSPECTOR</span>
      <button id="inspector-close" class="inspector-close" type="button" aria-label="Close inspector">← Back <kbd class="kbd-chip" style="background:transparent;border-color:rgba(148,179,220,0.3);color:#CBD5E1">Esc</kbd></button>
    </div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span id="inspector-severity" class="badge">INFO</span>
      <span id="inspector-title" class="inspector-title">—</span>
    </div>
  </div>
  <div id="inspector-body" class="inspector-body"></div>
  <div id="inspector-foot" class="inspector-foot"></div>
</aside>

<!-- ⌘K Command Palette Modal -->
<div id="cmdk-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Command palette" hidden>
  <div class="cmdk-dialog">
    <div class="cmdk-head">
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.8" stroke="#94A3B8" stroke-width="1.5"/><path d="M10.7 10.7L14 14" stroke="#94A3B8" stroke-width="1.5" stroke-linecap="square"/></svg>
      <input id="cmdk-input" type="text" placeholder="Jump to domain, switch range, or inspect endpoint / client / CPV…" autocomplete="off" spellcheck="false">
      <kbd class="kbd-chip" style="background:transparent;border-color:rgba(148,179,220,0.3);color:#CBD5E1">Esc</kbd>
    </div>
    <div id="cmdk-list" class="cmdk-list" role="listbox"></div>
    <div class="cmdk-foot">
      <span>↑↓ navigate · ↵ select</span>
      <span>EU Tenders AI operator palette</span>
    </div>
  </div>
</div>

<!-- Guarded Weekly Customer Radar Digest Confirmation Modal -->
<div id="digest-confirm-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="digest-confirm-title" hidden>
  <div class="confirm-dialog">
    <div class="confirm-head">
      <h2 id="digest-confirm-title">Confirm weekly customer radar digest</h2>
    </div>
    <div class="confirm-body">
      <p>This triggers <code>POST /v1/radar/digest</code> using your active operator key and emails up to 5 real CPV 48/72 renewal signals to a free signup, or up to 25 when the address has an active paid plan, if that lead has not yet received this week's digest.</p>
      <p class="muted" style="font-size:0.78rem">Delivery is idempotent per UTC week (<code>radar_digest_sends</code>). Unsubscribed leads are skipped automatically.</p>
    </div>
    <div class="confirm-foot">
      <button id="digest-confirm-cancel" class="btn-sm" type="button">Cancel</button>
      <button id="digest-confirm-submit" class="btn btn-primary" type="button">Send digest now</button>
    </div>
  </div>
</div>

<script>${DASHBOARD_CLIENT_JS}</script>
</body>
</html>`;
}
