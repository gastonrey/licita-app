# Google Search Console / analytics checklist (P2.8)

Ops-only. No analytics IDs or fake verification tokens are embedded in the app.

## Properties to claim

- [ ] Search Console property for `https://eutendersai.com/`
- [ ] Domain property (DNS) covering `eutendersai.com` + `api.eutendersai.com` **or** a separate URL-prefix property that documents api as a duplicate host whose canonicals already point at `eutendersai.com`
- [ ] Confirm preferred host remains **eutendersai.com** until a brand/domain decision lands (`docs/brand-domain-decision.md`)

## After claiming

- [ ] Submit `https://eutendersai.com/sitemap.xml`
- [ ] Inspect index coverage for new content cluster URLs: `/glossary`, `/guides/prioritize-public-it-renewals` (+ `/en/…`)
- [ ] Confirm `/dashboard` remains excluded (robots Disallow + noindex)
- [ ] Spot-check hreflang pairs (ES root / EN `/en…`) and single-locale `/docs`
- [ ] After any future domain migration: re-verify property, resubmit sitemap, set 301 monitoring

## Analytics (optional, out of repo by default)

- [ ] Decide whether to add GA4 / Plausible / other — only after privacy review
- [ ] If added, document the measurement ID in operator runbooks; do not commit secrets

## What not to invent

Do not check boxes above unless the step was actually performed in the live Search Console / analytics UI.
