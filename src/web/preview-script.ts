// Client script for the public renewal table and the radar page.
// Locale strings arrive as data-* attributes so this source stays identical
// on every page. Every dynamic value is escaped before it touches innerHTML.

const PREVIEW_JS = `
function euTendersEsc(v){
  return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}
function euTendersUrl(u){
  if (typeof u !== 'string') return '';
  var s = u.trim();
  if (!s || s === 'null' || s === 'undefined') return '';
  try {
    var x = new URL(s);
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return '';
    var path = x.pathname;
    while (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    if (!path) path = '/';
    if (path === '/null' || path.slice(-5) === '/null') return '';
    return s;
  } catch (e) {}
  return '';
}
function euTendersMoney(value, currency, notReported){
  if (value == null || value === '') return euTendersEsc(notReported);
  var n = Number(value);
  if (!isFinite(n) || n <= 0) return euTendersEsc(notReported);
  var formatted = new Intl.NumberFormat(document.documentElement.lang || 'en', { maximumFractionDigits: 0 }).format(n);
  if (!currency) return euTendersEsc(formatted) + ' · ' + euTendersEsc(notReported);
  try {
    return euTendersEsc(new Intl.NumberFormat(document.documentElement.lang || 'en', { style: 'currency', currency: currency, maximumFractionDigits: 0 }).format(n));
  } catch (e) {
    return euTendersEsc(formatted + ' ' + currency);
  }
}
function euTendersDay(iso, notReported){
  if (!iso) return euTendersEsc(notReported);
  var d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  if (isNaN(d.getTime())) return euTendersEsc(iso);
  return euTendersEsc(new Intl.DateTimeFormat(document.documentElement.lang || 'en', { dateStyle: 'medium' }).format(d));
}
function euTendersLabels(el){
  var d = el.dataset;
  return {
    notReported: d.notReported || 'Not reported',
    empty: d.empty || '',
    error: d.error || '',
    retry: d.retry || 'Retry',
    countMid: d.countMid || 'of',
    estimated: d.estimated || 'Estimated',
    extUntil: d.extUntil || 'Can be extended until',
    extYes: d.extYes || 'Can be extended',
    extMax: d.extMax || 'max.',
    extNone: d.extNone || 'No extensions',
    awards: d.awards || 'awards in this procedure',
    more: d.more || 'more',
    sig: { duration_expiry: d.sigDuration || 'duration_expiry', framework_expiry: d.sigFramework || 'framework_expiry', recurrence: d.sigRecurrence || 'recurrence' },
    conf: { low: d.confLow || 'low', medium: d.confMedium || 'medium', high: d.confHigh || 'high' }
  };
}
function euTendersSignal(type, labels){
  return labels.sig[type] || type || labels.notReported;
}
function euTendersConf(value, labels){
  return (value && labels.conf[value]) || value || labels.notReported;
}
function euTendersCount(shown, total, labels){
  return euTendersEsc(shown) + ' ' + euTendersEsc(labels.countMid) + ' ' + euTendersEsc(total);
}
function euTendersCell(label, html, cls){
  return '<td' + (cls ? ' class="' + cls + '"' : '') + ' data-label="' + euTendersEsc(label) + '">' + html + '</td>';
}
function euTendersSource(row){
  var name = row.source ? String(row.source).toUpperCase() : '';
  var href = euTendersUrl(row.url) || euTendersUrl(row.source_ref);
  var ref = row.source_ref ? euTendersEsc(row.source_ref) : '';
  var badge = name ? '<span class="source-badge">' + euTendersEsc(name) + '</span>' : '';
  var link = href && ref ? ' <a href="' + euTendersEsc(href) + '" rel="noreferrer">' + ref + '</a>' : (ref ? ' ' + ref : '');
  return badge + link;
}
function euTendersExtension(ext, labels){
  if (!ext) return '';
  var text = euTendersEsc(ext.allowed ? labels.extYes : labels.extNone);
  if (ext.allowed && ext.latest_end_date) text = euTendersEsc(labels.extUntil) + ' ' + euTendersDay(ext.latest_end_date, labels.notReported);
  else if (ext.allowed && ext.max_extensions) text += ' (' + euTendersEsc(labels.extMax) + ' ' + euTendersEsc(ext.max_extensions) + ')';
  return '<span class="row-meta">' + text + '</span>';
}
function euTendersRenewalTable(rows, labels, heads){
  var head = '<table class="data-table stack"><caption class="visually-hidden">' + euTendersEsc(heads.caption || '') + '</caption><thead><tr>'
    + ['contract','buyer','holder','value','end','confidence','source','calculation'].map(function(key){
      return '<th scope="col"' + (key === 'value' ? ' class="num"' : '') + '>' + euTendersEsc(heads[key] || key) + '</th>';
    }).join('') + '</tr></thead><tbody>';
  var body = rows.map(function(row){
    var contract = (row.contract && row.contract.title) || euTendersSignal(row.signal_type, labels);
    var buyer = row.buyer && row.buyer.name;
    var holder = row.incumbent && row.incumbent.name;
    var amount = row.contract ? euTendersMoney(row.contract.value, row.contract.currency, labels.notReported) : euTendersEsc(labels.notReported);
    if (row.contract && row.contract.value_kind === 'ceiling' && row.contract.value != null) amount += ' · ceiling';
    var endDate = row.contract && row.contract.end_date;
    var endText = euTendersDay(endDate, labels.notReported);
    if (endDate && row.contract.end_date_kind === 'estimated') endText += '<span class="row-meta">' + euTendersEsc(labels.estimated) + '</span>';
    endText += euTendersExtension(row.contract && row.contract.extension, labels);
    var procedure = row.procedure || {};
    var holderText = euTendersEsc(holder || labels.notReported);
    if (holder && procedure.suppliers > 1) holderText += '<span class="row-meta">+' + euTendersEsc(procedure.suppliers - 1) + ' ' + euTendersEsc(labels.more) + '</span>';
    var awardsText = procedure.awards > 1 ? '<span class="row-meta">' + euTendersEsc(procedure.awards) + ' ' + euTendersEsc(labels.awards) + '</span>' : '';
    return '<tr>'
      + euTendersCell(heads.contract, '<span class="row-title">' + euTendersEsc(contract || labels.notReported) + '</span>' + (row.cpv ? '<span class="row-meta">CPV ' + euTendersEsc(row.cpv) + '</span>' : '') + awardsText)
      + euTendersCell(heads.buyer, euTendersEsc(buyer || labels.notReported))
      + euTendersCell(heads.holder, holderText)
      + euTendersCell(heads.value, amount, 'num')
      + euTendersCell(heads.end, endText)
      + euTendersCell(heads.confidence, euTendersEsc(euTendersConf(row.confidence, labels)))
      + euTendersCell(heads.source, euTendersSource(row) || euTendersEsc(labels.notReported))
      + euTendersCell(heads.calculation, euTendersEsc(row.calculation || labels.notReported))
      + '</tr>';
  }).join('');
  return head + body + '</tbody></table>';
}
function euTendersOpportunityTable(rows, labels, heads){
  var cols = ['title','buyer','cpv','value','published','deadline','region','source'];
  var head = '<table class="data-table stack"><thead><tr>' + cols.map(function(key){
    return '<th scope="col"' + (key === 'value' ? ' class="num"' : '') + '>' + euTendersEsc(heads[key] || key) + '</th>';
  }).join('') + '</tr></thead><tbody>';
  var body = rows.map(function(row){
    return '<tr>'
      + euTendersCell(heads.title, euTendersEsc(row.title || labels.notReported))
      + euTendersCell(heads.buyer, euTendersEsc((row.buyer && row.buyer.name) || labels.notReported))
      + euTendersCell(heads.cpv, euTendersEsc(row.cpv || labels.notReported))
      + euTendersCell(heads.value, euTendersMoney(row.estimated_value, row.currency, labels.notReported), 'num')
      + euTendersCell(heads.published, euTendersDay(row.published_at, labels.notReported))
      + euTendersCell(heads.deadline, row.deadline ? euTendersEsc(new Intl.DateTimeFormat(document.documentElement.lang || 'en', { dateStyle: 'medium' }).format(new Date(row.deadline))) : euTendersEsc(labels.notReported))
      + euTendersCell(heads.region, euTendersEsc(row.region || labels.notReported))
      + euTendersCell(heads.source, euTendersSource(row) || euTendersEsc(labels.notReported))
      + '</tr>';
  }).join('');
  return head + body + '</tbody></table>';
}
function euTendersEmpty(message){
  return '<p class="empty-note">' + euTendersEsc(message) + '</p>';
}
function euTendersFail(labels){
  return '<p class="empty-note">' + euTendersEsc(labels.error) + ' <button type="button" class="btn btn-secondary btn-sm" data-retry="1">' + euTendersEsc(labels.retry) + '</button></p>';
}
function euTendersFill(target, html, state){
  target.dataset.state = state;
  target.setAttribute('aria-busy', state === 'loading' ? 'true' : 'false');
  target.innerHTML = html;
}
function bootDemoSample(sample){
  if (!sample) return;
  if (sample._euTendersLoad) { sample._euTendersLoad(); return; }
  var lab = function(key, fb){ return (sample.dataset && sample.dataset[key]) || fb || ''; };
  function paint(state, html){
    sample.dataset.state = state;
    sample.setAttribute('aria-busy', 'false');
    sample.innerHTML = html;
  }
  function lines(xs){
    var list = Array.isArray(xs) ? xs.filter(function(x){ return typeof x === 'string' && x; }) : [];
    if (!list.length) return '';
    return '<ul class="evidence-lines">' + list.map(function(x){ return '<li>' + euTendersEsc(x) + '</li>'; }).join('') + '</ul>';
  }
  function field(value){
    return value == null || value === '' ? euTendersEsc(lab('notReported', 'Not reported')) : euTendersEsc(value);
  }
  function render(data, meta){
    var t = data.tender && typeof data.tender === 'object' ? data.tender : null;
    var r = data.renewal && typeof data.renewal === 'object' ? data.renewal : null;
    if (!t && !r) {
      paint('empty', '<p class="empty-note">' + euTendersEsc(lab('empty', 'No sample row.')) + '</p><p class="source-stamp">' + euTendersEsc(lab('sourceStamp', 'GET /v1/demo')) + '</p>');
      return;
    }
    var html = '';
    if (t) {
      html += '<h3>' + field(t.title) + '</h3><p class="finding-meta"><strong>' + euTendersEsc(lab('buyer', 'Buyer')) + ':</strong> ' + field(t.buyer && t.buyer.name) + ' · <strong>' + euTendersEsc(lab('value', 'Value')) + ':</strong> ' + euTendersMoney(t.estimated_value, t.currency, lab('notReported', 'Not reported')) + ' · <strong>' + euTendersEsc(lab('published', 'Published')) + ':</strong> ' + euTendersDay(t.published_at, lab('notReported', 'Not reported')) + '</p>' + lines(t.evidence);
    }
    if (r) {
      html += '<p class="finding-meta"><strong>' + euTendersEsc(lab('renewal', 'Renewal')) + ':</strong> ' + field(r.signal_type) + ' · ' + field(r.confidence) + ' · ' + euTendersDay(r.contract && r.contract.end_date, lab('notReported', 'Not reported')) + '</p>' + lines(r.evidence);
    }
    var source = (t && t.source) || (r && r.source) || '';
    var ref = (t && t.source_ref) || (r && r.source_ref) || '';
    var when = meta && meta.generated_at ? ' · ' + euTendersEsc(meta.generated_at) : '';
    html += '<p class="source-stamp">' + field(source) + ' · ' + field(ref) + when + '</p>';
    var href = euTendersUrl(t && t.url) || euTendersUrl(r && r.url);
    if (href) {
      html += '<p><a class="upstream" href="' + euTendersEsc(href) + '" target="_blank" rel="noreferrer">' + euTendersEsc(lab('upstream', 'Open upstream source')) + '</a></p>';
    }
    var metaRows = Array.isArray(data.source_metadata) ? data.source_metadata : [];
    html += '<p class="source-stamp">source_metadata: ' + euTendersEsc(JSON.stringify(metaRows)) + '</p>';
    paint('ready', html);
  }
  function fail(){
    paint('error', '<p class="empty-note">' + euTendersEsc(lab('error', 'Sample unavailable.')) + ' <button type="button" class="btn btn-secondary btn-sm" data-retry="1">' + euTendersEsc(lab('retry', 'Retry')) + '</button></p>');
  }
  function load(){
    sample.dataset.state = 'loading';
    sample.setAttribute('aria-busy', 'true');
    sample.innerHTML = '<p>' + euTendersEsc(lab('loading', 'Loading…')) + '</p>';
    var opts = {};
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(8000);
    fetch('/v1/demo', opts).then(function(res){
      if (!res.ok) throw new Error('sample ' + res.status);
      return res.json();
    }).then(function(body){
      var data = body && body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('sample shape');
      render(data, (body && body.meta) || {});
    }).catch(fail);
  }
  sample._euTendersLoad = load;
  sample.addEventListener('click', function(e){
    var b = e.target && e.target.closest && e.target.closest('[data-retry]');
    if (b) load();
  });
  load();
}
function bootRenewalTable(root){
  var labels = euTendersLabels(root);
  var heads = {
    caption: root.dataset.caption || '',
    contract: root.dataset.hContract, buyer: root.dataset.hBuyer, holder: root.dataset.hHolder,
    value: root.dataset.hValue, end: root.dataset.hEnd, confidence: root.dataset.hConfidence,
    source: root.dataset.hSource, calculation: root.dataset.hCalculation
  };
  function load(){
    euTendersFill(root, '<p class="empty-note">' + euTendersEsc(root.dataset.loading || '') + '</p>', 'loading');
    fetch('/v1/radar/preview?cpv=72&window_months=12').then(function(r){
      if (!r.ok) throw new Error('preview ' + r.status);
      return r.json();
    }).then(function(body){
      var block = body.data && body.data.renewals;
      var rows = (block && block.rows) || [];
      if (!rows.length) {
        var emptyHtml = root.dataset.emptyHtml;
        euTendersFill(root, emptyHtml || euTendersEmpty(labels.empty), 'empty');
        root.setAttribute('data-live', 'empty');
        return;
      }
      root.setAttribute('data-live', 'ready');
      var count = '<p class="table-count">' + euTendersCount(block.shown, block.total, labels) + '</p>';
      euTendersFill(root, count + euTendersRenewalTable(rows, labels, heads), 'ready');
    }).catch(function(){
      euTendersFill(root, euTendersFail(labels), 'error');
    });
  }
  root.addEventListener('click', function(e){
    var b = e.target.closest('[data-retry]');
    if (b) load();
  });
  load();
}
function bootRadar(root){
  var labels = euTendersLabels(root);
  var renewalsEl = document.getElementById('radar-renewals');
  var oppsEl = document.getElementById('radar-opportunities');
  var statusEl = document.getElementById('radar-status');
  var form = document.getElementById('radar-filters');
  var heads = {
    caption: root.dataset.caption || '',
    contract: root.dataset.hContract, buyer: root.dataset.hBuyer, holder: root.dataset.hHolder,
    value: root.dataset.hValue, end: root.dataset.hEnd, confidence: root.dataset.hConfidence,
    source: root.dataset.hSource, calculation: root.dataset.hCalculation
  };
  var oppHeads = {
    title: root.dataset.oTitle, buyer: root.dataset.oBuyer, cpv: root.dataset.oCpv, value: root.dataset.oValue,
    published: root.dataset.oPublished, deadline: root.dataset.oDeadline, region: root.dataset.oRegion, source: root.dataset.oSource
  };
  function paramsFromForm(){
    var data = new FormData(form);
    var params = new URLSearchParams();
    ['cpv','buyer','region','window_months'].forEach(function(key){
      var value = String(data.get(key) || '').trim();
      if (value) params.set(key, value);
    });
    return params;
  }
  function paramsFromUrl(){
    var params = new URLSearchParams(location.search);
    if (!params.get('cpv')) params.set('cpv', '72');
    if (!params.get('window_months')) params.set('window_months', '12');
    return params;
  }
  function withAttributionParams(params){
    var current = new URLSearchParams(location.search);
    ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'].forEach(function(key){
      var value = current.get(key);
      if (value && !params.get(key)) params.set(key, value);
    });
    return params;
  }
  function applyParams(params){
    if (!form) return;
    ['cpv','buyer','region','window_months'].forEach(function(key){
      var field = form.elements[key];
      if (field) field.value = params.get(key) || (key === 'cpv' ? '72' : key === 'window_months' ? '12' : '');
    });
  }
  function load(params, push){
    params = withAttributionParams(params);
    if (push) history.pushState({}, '', location.pathname + (params.toString() ? '?' + params.toString() : ''));
    if (statusEl) statusEl.textContent = root.dataset.loading || '';
    if (renewalsEl) euTendersFill(renewalsEl, '', 'loading');
    if (oppsEl) euTendersFill(oppsEl, '', 'loading');
    var preview = new URLSearchParams();
    ['cpv','buyer','region','window_months'].forEach(function(key){
      var value = params.get(key);
      if (value) preview.set(key, value);
    });
    fetch('/v1/radar/preview?' + preview.toString()).then(function(r){
      if (!r.ok) return r.json().catch(function(){ return {}; }).then(function(body){ throw new Error((body.error && body.error.message) || ('preview ' + r.status)); });
      return r.json();
    }).then(function(body){
      var data = body.data || {};
      var renewals = data.renewals || { rows: [], shown: 0, total: 0 };
      var opps = data.opportunities || { rows: [], shown: 0, total: 0 };
      if (statusEl) statusEl.textContent = '';
      if (renewalsEl) {
        euTendersFill(renewalsEl, renewals.rows.length
          ? '<p class="table-count">' + euTendersCount(renewals.shown, renewals.total, labels) + '</p>' + euTendersRenewalTable(renewals.rows, labels, heads)
          : euTendersEmpty(labels.empty), renewals.rows.length ? 'ready' : 'empty');
      }
      if (oppsEl) {
        euTendersFill(oppsEl, opps.rows.length
          ? '<p class="table-count">' + euTendersCount(opps.shown, opps.total, labels) + '</p>' + euTendersOpportunityTable(opps.rows, labels, oppHeads)
          : euTendersEmpty(root.dataset.emptyOpps || labels.empty), opps.rows.length ? 'ready' : 'empty');
      }
    }).catch(function(err){
      if (statusEl) statusEl.textContent = err.message || labels.error;
      if (renewalsEl) euTendersFill(renewalsEl, euTendersFail(labels), 'error');
      if (oppsEl) euTendersFill(oppsEl, '', 'error');
    });
  }
  if (form) {
    form.addEventListener('submit', function(e){
      e.preventDefault();
      load(paramsFromForm(), true);
    });
  }
  root.addEventListener('click', function(e){
    if (e.target.closest('[data-retry]')) load(paramsFromUrl(), false);
  });
  window.addEventListener('popstate', function(){
    var params = paramsFromUrl();
    applyParams(params);
    load(params, false);
  });
  var initial = paramsFromUrl();
  applyParams(initial);
  load(initial, false);
}
function euTendersApplyPlan(){
  var params = new URLSearchParams(location.search);
  var plan = params.get('plan') || '';
  if (plan !== 'free' && plan !== 'radar' && plan !== 'pro' && plan !== 'team') plan = '';
  var interval = params.get('interval') === 'annual' ? 'annual' : 'monthly';
  if (plan === 'team' || plan === 'free') interval = 'monthly';
  if (plan) {
    document.querySelectorAll('input[name=plan]').forEach(function(el){ el.value = plan; });
  }
  document.querySelectorAll('input[name=interval]').forEach(function(el){ el.value = interval; });
  var note = document.getElementById('plan-choice');
  if (!note) return;
  var text = plan ? (note.dataset[plan] || '') : '';
  note.hidden = !text;
  note.textContent = text;
}
function euTendersNextMondayLabel(){
  var d=new Date();
  var day=d.getDay();
  var add=day===1?7:(8-day)%7||7;
  d.setDate(d.getDate()+add);
  try{return new Intl.DateTimeFormat(document.documentElement.lang||'es',{dateStyle:'medium'}).format(d);}catch(e){return d.toISOString().slice(0,10);}
}
function euTendersCpvText(value){
  return value==='72'||value==='48'?value:'48/72';
}
function euTendersFormatMessage(template, f, email){
  var region='';
  if(f.region && f.region.value && f.region.selectedIndex>=0){
    region=String(f.region.options[f.region.selectedIndex].textContent||'').trim();
  }
  return String(template||'')
    .split('{email}').join(email||'')
    .split('{cpv}').join(euTendersCpvText(f.cpv?f.cpv.value:''))
    .split('{date}').join(euTendersNextMondayLabel())
    .split('{region}').join(region);
}
function euTendersCalendarHtml(f){
  var url = f && f.dataset ? f.dataset.calendarUrl : '';
  if (!url || !/^https:\\/\\//i.test(url)) return '';
  return '<p class="calendar-offer">' + euTendersEsc(f.dataset.calendarOffer || '') + ' <a href="' + euTendersEsc(url) + '" target="_blank" rel="noopener">' + euTendersEsc(f.dataset.calendarCta || '') + '</a></p>';
}
function bindExtraSignups(){
  document.querySelectorAll('form[data-signup-source]').forEach(function(f){
    f.addEventListener('submit', function(e){
      e.preventDefault();
      var m = f.querySelector('[data-signup-message]');
      var b = f.querySelector('button[type="submit"]');
      if (m) { m.dataset.tone = 'pending'; m.textContent = f.dataset.pending || ''; }
      f.setAttribute('aria-busy', 'true');
      if (f.email) f.email.removeAttribute('aria-invalid');
      if (b) b.disabled = true;
      function done(){ f.removeAttribute('aria-busy'); if (b) b.disabled = false; }
      function fail(err){
        if (m) { m.dataset.tone = 'error'; m.textContent = err.message; }
        if (f.email) f.email.setAttribute('aria-invalid', 'true');
        done();
      }
      function registerInterest(){
        var email = String((f.email && f.email.value) || '').trim();
        var url = '/v1/demo/request?source=' + encodeURIComponent(f.dataset.signupSource || 'signup')
          + '&cpv=' + encodeURIComponent(f.cpv ? f.cpv.value : '')
          + '&region=' + encodeURIComponent(f.region ? f.region.value : '')
          + '&plan=' + encodeURIComponent(f.plan ? f.plan.value : '');
        if (f.interval && f.interval.value) url += '&interval=' + encodeURIComponent(f.interval.value);
        var payload = Object.assign({
          email: email,
          cpv: f.cpv ? f.cpv.value : '',
          region: f.region ? f.region.value : '',
          locale: document.documentElement.lang === 'es' ? 'es' : 'en'
        }, typeof euTendersAttributionPayload === 'function' ? euTendersAttributionPayload() : {});
        return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
          .then(function(r){ if (!r.ok) return r.json().catch(function(){ return {}; }).then(function(body){ var msg = r.status === 400 ? (f.dataset.error || 'Error') : ((body.error && (body.error.hint || body.error.message)) || f.dataset.error || 'Error'); throw new Error(msg); }); return r.json(); })
          .then(function(){
            if (typeof euTendersTrackSignup === 'function') euTendersTrackSignup(payload.event_id);
            if (m) {
              var success = f.dataset.success || '';
              if (f.dataset.successOutside && f.region && f.region.value && String(f.region.value).toUpperCase().indexOf('ES') !== 0) {
                success = f.dataset.successOutside;
              }
              m.dataset.tone = 'ok';
              m.textContent = euTendersFormatMessage(success, f, email);
              var oldOffer = f.querySelectorAll('.calendar-offer');
              for (var i = 0; i < oldOffer.length; i += 1) oldOffer[i].remove();
              var offer = euTendersCalendarHtml(f);
              if (offer) m.insertAdjacentHTML('afterend', offer);
            }
            f.reset();
            euTendersApplyPlan();
            done();
          })
          .catch(fail);
      }
      if (f.dataset.creditPack === '1') {
        fetch('/v1/creem/checkout', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: f.email.value,
            credits: f.credits ? f.credits.value : '',
            successUrl: location.origin + (document.documentElement.lang === 'es' ? '/es' : '/') + '?checkout=success',
            cancelUrl: location.origin + location.pathname + location.search
          })
        }).then(function(r){
          if (r.status !== 303 && !r.ok) return r.json().catch(function(){ return {}; }).then(function(body){ throw new Error((body.error && (body.error.hint || body.error.message)) || f.dataset.error || 'Error'); });
          return r.json().then(function(body){
            var url = body && body.data && body.data.url;
            if (!url) throw new Error(f.dataset.error || 'Error');
            if (m) { m.dataset.tone = 'ok'; m.textContent = f.dataset.success || ''; }
            location.assign(url);
          });
        }).catch(fail);
        return;
      }
      if (f.dataset.checkout === '1' && f.plan && f.plan.value && f.plan.value !== 'free') {
        fetch('/v1/creem/checkout', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: f.email.value,
            plan: f.plan.value,
            interval: (f.interval && f.interval.value) || 'monthly',
            cpv: f.cpv ? f.cpv.value : '',
            region: f.region ? f.region.value : '',
            locale: document.documentElement.lang === 'es' ? 'es' : 'en',
            successUrl: location.origin + (document.documentElement.lang === 'es' ? '/es' : '/') + '?checkout=success',
            cancelUrl: location.origin + location.pathname + location.search
          })
        }).then(function(r){
          if (r.status === 409) return registerInterest();
          if (r.status !== 303 && !r.ok) return r.json().catch(function(){ return {}; }).then(function(body){ throw new Error((body.error && (body.error.hint || body.error.message)) || f.dataset.error || 'Error'); });
          return r.json().then(function(body){
            var url = body && body.data && body.data.url;
            if (!url) throw new Error(f.dataset.error || 'Error');
            location.assign(url);
          });
        }).catch(fail);
        return;
      }
      registerInterest();
    });
  });
}
function bootScrollReveal(){
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof IntersectionObserver !== 'function') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var targets = document.querySelectorAll('.reveal');
  if (!targets.length) return;
  document.documentElement.classList.add('js-motion');
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
  targets.forEach(function(el){ io.observe(el); });
}
function bootScrollDepth(){
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof document.querySelector !== 'function' || typeof window.requestAnimationFrame !== 'function') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var card = document.querySelector('.evidence-card');
  if (!card) return;
  var raf = 0;
  function update(){
    raf = 0;
    if (window.innerWidth < 900) {
      card.style.removeProperty('--scroll-tilt');
      card.style.removeProperty('--scroll-scale');
      return;
    }
    var r = card.getBoundingClientRect();
    var vh = window.innerHeight || 800;
    var progress = Math.max(0, Math.min(1, (vh - r.top) / (vh * 0.72)));
    var tilt = ((1 - progress) * 4.5).toFixed(2) + 'deg';
    var scale = (0.97 + progress * 0.03).toFixed(4);
    card.style.setProperty('--scroll-tilt', tilt);
    card.style.setProperty('--scroll-scale', scale);
  }
  function schedule(){ if (!raf) raf = window.requestAnimationFrame(update); }
  update();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
}
function bootSmoothFaq(){
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof document.querySelectorAll !== 'function') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('details.faq-item').forEach(function(el){
    if (typeof el.animate !== 'function') return;
    var summary = el.querySelector('summary');
    if (!summary) return;
    var anim = null;
    summary.addEventListener('click', function(e){
      e.preventDefault();
      if (anim) anim.cancel();
      var isOpen = el.open;
      var startH = el.offsetHeight;
      if (isOpen) {
        var endH = summary.offsetHeight;
        anim = el.animate({ height: [startH + 'px', endH + 'px'] }, { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        anim.onfinish = function(){ el.open = false; el.style.height = ''; anim = null; };
        anim.oncancel = function(){ el.style.height = ''; anim = null; };
      } else {
        el.open = true;
        var fullH = el.offsetHeight;
        anim = el.animate({ height: [startH + 'px', fullH + 'px'] }, { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        anim.onfinish = function(){ el.style.height = ''; anim = null; };
        anim.oncancel = function(){ el.style.height = ''; anim = null; };
      }
    });
  });
}
euTendersApplyPlan();
bindExtraSignups();
bootScrollReveal();
bootScrollDepth();
bootSmoothFaq();
`;

/** Homepage script: renewal table, free signup, billing switch. */
export function homeScript(): string {
  return `<script>const sample=document.getElementById('demo-sample');${PREVIEW_JS}
if(sample&&!sample.hidden)bootDemoSample(sample);
(function(){
  var form=document.getElementById('demo-request');
  if(!form)return;
  var msg=document.getElementById('demo-message');
  var shell=form.closest('.cta-form-shell')||form.parentElement;
  function clearFieldErrors(){
    ['email','region'].forEach(function(name){
      var input=form[name];
      if(!input)return;
      input.removeAttribute('aria-invalid');
      var err=document.getElementById(input.id+'-error');
      if(err){err.hidden=true;err.textContent='';}
    });
  }
  function setFieldError(name, text){
    var input=form[name];
    if(!input)return;
    input.setAttribute('aria-invalid','true');
    var err=document.getElementById(input.id+'-error');
    if(err){err.hidden=false;err.textContent=text;}
  }
  form.addEventListener('submit',async function(e){
    e.preventDefault();
    var b=form.querySelector('button[type=submit]');
    clearFieldErrors();
    if(msg){msg.dataset.tone='pending';msg.textContent=form.dataset.pending||'Saving…';}
    form.setAttribute('aria-busy','true');
    if(b)b.disabled=true;
    var email=(form.email&&form.email.value||'').trim();
    if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)){
      setFieldError('email', form.dataset.emailError||form.dataset.error||'Invalid email');
      if(msg){msg.dataset.tone='error';msg.textContent=form.dataset.emailError||form.dataset.error||'';}
      form.removeAttribute('aria-busy');
      if(b)b.disabled=false;
      return;
    }
    try{
      var payload=Object.assign({email:email,region:form.region?form.region.value:'',cpv:form.cpv?form.cpv.value:'',locale:document.documentElement.lang==='es'?'es':'en'}, typeof euTendersAttributionPayload==='function'?euTendersAttributionPayload():{});
      var r=await fetch('/v1/demo/request?source=homepage&plan='+encodeURIComponent(form.plan?form.plan.value:'')+'&cpv='+encodeURIComponent(form.cpv?form.cpv.value:'')+'&region='+encodeURIComponent(form.region?form.region.value:''),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
      if(!r.ok){
        var body=await r.json().catch(function(){return {};});
        var fieldMsg='';
        if(r.status===429) fieldMsg=form.dataset.rateLimitError||'Too many requests';
        else if(r.status===400){
          var hint=(body.error&&(body.error.hint||body.error.message))||'';
          if(/region/i.test(hint)) { setFieldError('region', form.dataset.regionError||hint); fieldMsg=form.dataset.regionError||hint; }
          else { setFieldError('email', form.dataset.emailError||hint||form.dataset.error||''); fieldMsg=form.dataset.emailError||hint||form.dataset.error||''; }
        } else fieldMsg=(body.error&&(body.error.hint||body.error.message))||form.dataset.error||'Error';
        throw new Error(fieldMsg);
      }
      if(typeof euTendersTrackSignup==='function') euTendersTrackSignup(payload.event_id);
      var successTemplate=form.dataset.success||'';
      if(form.dataset.successOutside && form.region && form.region.value && String(form.region.value).toUpperCase().indexOf('ES')!==0) successTemplate=form.dataset.successOutside;
      var detail=euTendersFormatMessage(successTemplate, form, email);
      if(shell){
        shell.innerHTML='<div class="signup-success" role="status"><p class="cta-message" data-tone="ok">'+euTendersEsc(detail)+'</p>'+euTendersCalendarHtml(form)+'</div>';
      } else if(msg){
        msg.dataset.tone='ok';
        msg.textContent=detail;
        form.querySelectorAll('input,select,button').forEach(function(el){el.disabled=true;});
      }
    }catch(err){
      var text=err&&err.message?String(err.message):'';
      if(/Failed to fetch|NetworkError|network/i.test(text)||err instanceof TypeError){
        text=form.dataset.networkError||text;
      }
      if(msg){msg.dataset.tone='error';msg.textContent=text;}
    }finally{
      form.removeAttribute('aria-busy');
      if(b)b.disabled=false;
    }
  });
})();
(function(){
  var sw=document.querySelector('.billing-interval-switch');
  var grid=document.getElementById('planes');
  if(!sw||!grid)return;
  function applyBilling(interval){
    sw.dataset.interval=interval;
    grid.dataset.billing=interval;
    sw.querySelectorAll('[data-interval]').forEach(function(el){
      el.setAttribute('aria-pressed', el.getAttribute('data-interval')===interval?'true':'false');
    });
    grid.querySelectorAll('.price-card[data-plan]').forEach(function(card){
      var plan=card.getAttribute('data-plan');
      var annual=card.getAttribute('data-price-annual')||'';
      var useAnnual=interval==='annual' && annual && plan!=='free' && plan!=='team';
      var amount=card.querySelector('.amount .n');
      var period=card.querySelector('.amount .u[data-period]');
      if(amount){
        amount.textContent=useAnnual
          ? annual
          : (card.getAttribute('data-price-monthly')||amount.textContent);
      }
      if(period){
        period.textContent=useAnnual
          ? (card.getAttribute('data-period-annual')||period.textContent)
          : (card.getAttribute('data-period-monthly')||period.textContent);
      }
    });
    grid.querySelectorAll('a[data-plan-cta]').forEach(function(a){
      var plan=a.getAttribute('data-plan-cta');
      if(!plan||plan==='free')return;
      var url=new URL(a.getAttribute('href'), location.origin);
      url.searchParams.set('plan', plan);
      url.searchParams.set('interval', plan==='team'?'monthly':interval);
      a.setAttribute('href', url.pathname+url.search+url.hash);
    });
  }
  sw.addEventListener('click',function(e){
    var btn=e.target.closest('[data-interval]');
    if(!btn)return;
    var interval=btn.getAttribute('data-interval');
    if(!interval)return;
    applyBilling(interval);
  });
})();
if(document.getElementById('renewal-table'))bootRenewalTable(document.getElementById('renewal-table'));</script>`;
}

export function radarScript(): string {
  return `<script>${PREVIEW_JS}if(document.getElementById('radar-app'))bootRadar(document.getElementById('radar-app'));</script>`;
}

export function signupScript(): string {
  return `<script>${PREVIEW_JS}</script>`;
}
