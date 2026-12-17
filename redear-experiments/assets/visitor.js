(() => {
  'use strict';
  const cfg = window.reeConfig, renderer = window.RedEarVariant;
  if (!cfg || !renderer || window.top !== window || navigator.webdriver && !window.reeAutomation) return;
  const { settings, tests, store } = cfg;
  if (settings.origin && new URL(settings.origin).origin !== location.origin) return;
  const ls = {
    read(key) {
      try { return JSON.parse(localStorage.getItem(store + key)); } catch (_) { return null; }
    },
    put(key, data) {
      try { localStorage.setItem(store + key, JSON.stringify(data)); return true; } catch (_) { return false; }
    },
    clear() {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(store + 'x')) localStorage.removeItem(k);
      } catch (_) { /* fail closed */ }
    }
  };
  const ready = cb => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', cb, { once: true }) : cb();
  const now = () => Date.now();
  const day = 86400000;
  const mobile = matchMedia('(max-width:' + settings.width + 'px)').matches;
  const here = new URL(location.href);
  const path = u => u.pathname.replace(/\/+$/, '');
  const routing = ['page_id', 'p', 'pagename', 'post_type', 'name', 's', 'cat', 'attachment_id', 'preview', 'author', 'tag', 'paged'];
  function matches(url) {
    if (!url) return false;
    const dest = new URL(url);
    if (dest.origin !== here.origin || path(dest) !== path(here)) return false;
    const params = new Set([...routing, ...dest.searchParams.keys()]);
    for (const k of params) if (dest.searchParams.get(k) !== here.searchParams.get(k)) return false;
    return true;
  }
  const onEntry = t => matches(t.page) && (t.device === 'all' || mobile === (t.device === 'mobile'));
  const relevant = tests.some(t => onEntry(t) || matches(t.alternate) || matches(t.thanks));
  let granted = false, running = false, promptBox, formInUse = false;
  // Late permission must not replace a form someone has already started filling out.
  document.addEventListener('input', e => {
    if (!running && e.target instanceof Element && e.target.closest('form')) formInUse = true;
  }, true);
  const stops = [];
  function consent() {
    if (settings.consent === 'prompt') {
      const c = ls.read('choice');
      return c && c.until > now() ? c.allow : null;
    }
    if (settings.consent === 'bridge') return window.reeAnalyticsConsent === true;
    try {
      return ['optin', 'opt-in'].includes(window.wp_consent_type) &&
        typeof window.wp_has_consent === 'function' && window.wp_has_consent('statistics') === true;
    } catch (_) { return false; }
  }
  function prompt(expanded) {
    if (!relevant || settings.consent !== 'prompt' || !document.body) return;
    if (promptBox) promptBox.remove();
    const box = document.createElement('aside');
    box.id = 'ree-consent';
    box.setAttribute('aria-label', 'Website testing preferences');
    const button = (text, cb) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; b.addEventListener('click', cb); box.append(b);
    };
    if (expanded) {
      const copy = document.createElement('p');
      copy.textContent = 'May we try different page versions and measure what works? We’ll store your version in this browser for 30 days and count visits and goal completions' +
        (settings.mode === 'local' ? '.' : ' using Google Analytics and this website.') + ' You can change your choice anytime.';
      box.append(copy);
      const decide = allow => {
        if (ls.put('choice', { allow, until: now() + day * 180 })) update();
        else box.remove();
      };
      button('Decline', () => decide(false));
      button('Allow', () => decide(true));
    } else {
      box.className = 'ree-min';
      button('Test preferences', () => prompt(true));
    }
    promptBox = box;
    document.body.append(box);
  }

  // Send only experiment identifiers and goal type. Never inspect field values.
  let loaded = false;
  function ga(t, arm, event) {
    if (settings.mode === 'local' || consent() !== true) return;
    const name = event === 'view' ? 'ree_exposure' : 'ree_conversion';
    const params = { experiment_id: t.id, experiment_variant: arm, experiment_goal: t.goal };
    try {
      const dl = window.dataLayer = window.dataLayer || [];
      if (settings.mode === 'gtm') {
        dl.push({ event: name, ...params });
        return;
      }
      const tag = window.gtag || function () { dl.push(arguments); };
      if (settings.mode === 'load' && !loaded) {
        loaded = true;
        if (!document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) {
          const script = document.createElement('script');
          script.async = true;
          script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(settings.measurement);
          document.head.append(script);
          tag('js', new Date());
        }
        tag('config', settings.measurement, { send_page_view: false });
      }
      tag('event', name, { ...params, send_to: settings.measurement });
    } catch (_) { /* Local reporting is independent of Google. */ }
  }

  function assignment(t, create) {
    let a = ls.read(t.id);
    if (!a || !/^[0-9a-f]{32}$/.test(a.token) || !(a.until > now())) {
      if (!create || !window.crypto || !crypto.getRandomValues) return null;
      const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
      a = { token, until: now() + 30 * day };
      if (!ls.put(t.id, a)) return null;
    }
    a.arm = parseInt(a.token.slice(0, 6), 16) * 100 / 16777216 < t.split ? 'B' : 'A';
    return a;
  }

  function record(t, token, event) {
    if (!granted || consent() !== true) return;
    const a = assignment(t, false);
    if (!a || a.token !== token || (event === 'goal' && !a.view)) return;
    if (!a[event]) {
      a[event] = true;
      if (!ls.put(t.id, a)) return;
      ga(t, a.arm, event);
    }
    const ack = event + 'Sent';
    if (a[ack]) return;
    fetch(cfg.endpoint, {
      method: 'POST', credentials: 'omit', keepalive: true, cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: t.id, key: t.key, visitor: token, event })
    }).then(r => {
      if (!r.ok || !granted || consent() !== true) return;
      const current = assignment(t, false);
      if (!current || current.token !== token) return;
      current[ack] = true;
      ls.put(t.id, current);
    }).catch(() => {}); // Retry on the next eligible page. Server writes are idempotent.
  }

  function track(t, a, active) {
    record(t, a.token, 'view');
    if (a.goal) record(t, a.token, 'goal');
    const goal = () => record(t, a.token, 'goal');
    const listen = (node, name, fn) => {
      node.addEventListener(name, fn, true);
      stops.push(() => node.removeEventListener(name, fn, true));
    };
    if (t.goal === 'click') listen(document, 'click', e => {
      if (e.target instanceof Element && e.target.closest(t.goalTarget)) goal();
    });
    if (t.goal === 'submit') listen(document, 'submit', e => {
      if (e.target instanceof Element && e.target.matches(t.goalTarget) && (t.type !== 'form' || active.contains(e.target))) goal();
    });
    if (t.goal === 'custom') listen(window, t.goalTarget, goal);
    if (t.goal === 'gravity' || t.goal === 'cf7') {
      const ids = t.goalTarget.split(',').map(id => id.trim());
      function confirmForm(id) { if (ids.includes(String(id))) goal(); }
      if (t.goal === 'cf7') listen(document, 'wpcf7mailsent', e => confirmForm(e.detail?.contactFormId));
      else if (window.jQuery) {
        const handler = (event, id) => confirmForm(id);
        const doc = window.jQuery(document);
        doc.on('gform_confirmation_loaded', handler);
        stops.push(() => doc.off('gform_confirmation_loaded', handler));
      }
    }
  }

  function redirect(t, a) {
    // Admit only assigned browsers to the B count, and only after B renders.
    const dest = new URL(t.alternate);
    if (dest.origin !== here.origin || matches(t.alternate)) return;
    if (a.redirect && now() - a.redirect < 5000) return; // canonical redirect loop guard
    a.redirect = now();
    if (!ls.put(t.id, a)) return;
    for (const [key, value] of here.searchParams) {
      if (/^(utm_\w+|gclid|dclid|fbclid|msclkid|gbraid|wbraid)$/i.test(key)) dest.searchParams.set(key, value);
    }
    dest.hash = here.hash;
    location.replace(dest.href);
  }

  function run(t) {
    if (matches(t.thanks)) {
      const a = assignment(t, false);
      if (a && a.view) record(t, a.token, 'goal');
      return;
    }
    const entry = onEntry(t);
    if (!entry && !matches(t.alternate)) return;
    if (formInUse && (t.type === 'form' || t.type === 'page')) return;
    const a = assignment(t, entry);
    if (!a) return;
    if (t.type === 'page') {
      if (entry && a.arm === 'B') { redirect(t, a); return; }
      if (!entry && (a.arm !== 'B' || !a.redirect)) return;
      if (!entry) {
        a.redirect = 1; // Landing succeeded. A quick repeat visit may redirect again.
        ls.put(t.id, a);
      }
    }
    ready(() => {
      if (!granted || consent() !== true) return;
      try {
        const el = renderer.apply(document, t, a.arm);
        if (t.type !== 'page' && !renderer.visible(el)) {
          if (t.type === 'form' && a.arm === 'B') {
            el.hidden = true;
            const original = document.querySelector(t.target);
            original.hidden = false;
            original.style.removeProperty('display');
          }
          return;
        }
        track(t, a, el);
      } catch (_) { /* A changed template must never break navigation. */ }
    });
  }

  function update() {
    const answer = consent();
    granted = answer === true;
    if (settings.consent === 'prompt') ready(() => prompt(consent() === null));
    if (!granted) {
      if (running || (answer === false && settings.consent === 'prompt')) ls.clear();
      stops.splice(0).forEach(stop => stop());
      return;
    }
    if (running) return;
    running = true;
    // Clean expired assignments without reading any other plugin’s data.
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith(store + 'x') && !(ls.read(k.slice(store.length))?.until > now())) localStorage.removeItem(k);
      }
    } catch (_) { return; }
    if (relevant) tests.forEach(run);
  }
  if (settings.consent === 'bridge') {
    window.addEventListener('ree:consent', event => {
      window.reeAnalyticsConsent = event.detail === true;
      update();
    });
  }
  if (settings.consent === 'wp') {
    document.addEventListener('wp_consent_type_defined', update);
    document.addEventListener('wp_listen_for_consent_change', () => setTimeout(update, 0));
    ready(update);
    window.addEventListener('load', update, { once: true });
  }
  window.addEventListener('storage', e => { if (e.key === store + 'choice') update(); });
  update();
})();
