// First-touch campaign capture, GDPR marketing consent, and gated ad pixels.
// Pixels load only after Accept. Pixel ids are public; the CAPI token stays server-side.

import type { AppConfig } from '../config.js';
import { t, type LocaleCode } from './i18n.js';

export function consentBanner(locale: LocaleCode): string {
  return `<aside id="consent-banner" class="consent-banner" hidden role="dialog" aria-labelledby="consent-title" aria-describedby="consent-body">
  <div class="consent-banner-inner">
    <div class="consent-copy">
      <h2 id="consent-title">${t(locale, 'consent.title')}</h2>
      <p id="consent-body">${t(locale, 'consent.body')}</p>
    </div>
    <div class="consent-actions">
      <button type="button" class="btn" data-consent="accept">${t(locale, 'consent.accept')}</button>
      <button type="button" class="btn btn-secondary" data-consent="reject">${t(locale, 'consent.reject')}</button>
    </div>
  </div>
</aside>`;
}

export function trackingBoot(config: AppConfig | undefined): string {
  const payload = {
    metaPixelId: config?.metaPixelId ?? '',
    xPixelId: config?.xPixelId ?? '',
    xConversionEventId: config?.xConversionEventId ?? '',
  };
  return `<script type="application/json" id="eu-tenders-pixels">${JSON.stringify(payload).replace(/</g, '\\u003c')}</script>
<script>
(function(){
  var ATTR_KEY='euTendersAttribution';
  var CONSENT_KEY='euTendersMarketingConsent';
  function readAttr(){
    try { return JSON.parse(sessionStorage.getItem(ATTR_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeAttr(value){
    try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(value)); } catch (e) {}
  }
  function captureAttribution(){
    var existing = readAttr() || {};
    var params = new URLSearchParams(location.search);
    // First touch wins for every field, including an empty referrer: a direct
    // visit keeps referrer '' instead of picking up an internal referrer later.
    function pick(key, incoming){
      return Object.prototype.hasOwnProperty.call(existing, key) ? existing[key] : incoming;
    }
    var next = {
      utm_source: pick('utm_source', params.get('utm_source') || ''),
      utm_medium: pick('utm_medium', params.get('utm_medium') || ''),
      utm_campaign: pick('utm_campaign', params.get('utm_campaign') || ''),
      utm_content: pick('utm_content', params.get('utm_content') || ''),
      utm_term: pick('utm_term', params.get('utm_term') || ''),
      referrer: pick('referrer', document.referrer || ''),
      landing_path: pick('landing_path', location.pathname + location.search)
    };
    writeAttr(next);
    return next;
  }
  function consentState(){
    try { return localStorage.getItem(CONSENT_KEY) || ''; } catch (e) { return ''; }
  }
  function setConsent(value){
    try { localStorage.setItem(CONSENT_KEY, value); } catch (e) {}
  }
  function pixelConfig(){
    var el = document.getElementById('eu-tenders-pixels');
    if (!el) return {};
    try { return JSON.parse(el.textContent || '{}'); } catch (e) { return {}; }
  }
  function loadMeta(id){
    if (!id || window.fbq) return;
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window, document,'script',
    ['https://connect', '.facebook.net/en_US/fbevents.js'].join(''));
    window.fbq('init', id);
    window.fbq('track', 'PageView');
  }
  function loadX(id){
    if (!id || window.twq) return;
    !function(e,t,n,s,u,a){e.twq||(s=e.twq=function(){s.exe?s.exe.apply(s,arguments):s.queue.push(arguments);
    },s.version='1.1',s.queue=[],u=t.createElement(n),u.async=!0,u.src=['https://static.ads-twitter','.com/uwt.js'].join(''),
    a=t.getElementsByTagName(n)[0],a.parentNode.insertBefore(u,a))}(window,document,'script');
    window.twq('config', id);
  }
  function bootPixels(){
    if (consentState() !== 'accepted') return;
    var cfg = pixelConfig();
    if (cfg.metaPixelId) loadMeta(cfg.metaPixelId);
    if (cfg.xPixelId) loadX(cfg.xPixelId);
  }
  function eventId(){
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'evt-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }
  window.euTendersMarketingConsent = function(){ return consentState() === 'accepted'; };
  window.euTendersAttributionPayload = function(){
    var attr = readAttr() || captureAttribution();
    return {
      utm_source: attr.utm_source || undefined,
      utm_medium: attr.utm_medium || undefined,
      utm_campaign: attr.utm_campaign || undefined,
      utm_content: attr.utm_content || undefined,
      utm_term: attr.utm_term || undefined,
      referrer: attr.referrer || undefined,
      landing_path: attr.landing_path || undefined,
      marketing_consent: consentState() === 'accepted',
      event_id: eventId()
    };
  };
  window.euTendersTrackSignup = function(id){
    if (consentState() !== 'accepted') return;
    var cfg = pixelConfig();
    if (cfg.metaPixelId && window.fbq) window.fbq('track', 'CompleteRegistration', {}, { eventID: id });
    if (cfg.xPixelId && cfg.xConversionEventId && window.twq) window.twq('event', cfg.xConversionEventId, {});
  };
  captureAttribution();
  var banner = document.getElementById('consent-banner');
  if (banner && !consentState()) banner.hidden = false;
  if (banner) {
    banner.addEventListener('click', function(e){
      var btn = e.target && e.target.closest && e.target.closest('[data-consent]');
      if (!btn) return;
      var previous = consentState();
      var choice = btn.getAttribute('data-consent') === 'accept' ? 'accepted' : 'rejected';
      setConsent(choice);
      banner.hidden = true;
      if (choice === 'accepted') bootPixels();
      // Withdrawing consent must stop pixels already loaded on this page.
      if (previous === 'accepted' && choice === 'rejected') location.reload();
    });
  }
  var settingsBtn = document.querySelector('[data-consent-open]');
  if (settingsBtn && banner) {
    settingsBtn.addEventListener('click', function(){
      banner.hidden = false;
      var first = banner.querySelector('[data-consent]');
      if (first && first.focus) first.focus();
    });
  }
  bootPixels();
})();
</script>`;
}
