type Arm = 'A' | 'B';
type Goal = 'click' | 'submit' | 'custom';
type SheetRow = { receipt: string; exposedAt: number; convertedAt: number | null; pending: boolean };
type Assignment = { variant: Arm; goal: Goal; until: number; seen?: boolean; converted?: boolean; sheet?: SheetRow };
type Test = HTMLElement & { dataset: { test: string; goal: Goal } & DOMStringMap };
type Targets = { a: HTMLTemplateElement; b: HTMLTemplateElement; engaged: boolean };
type AnalyticsWindow = Window & {
  reeAnalyticsConsent?: boolean;
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

const prefix = 'ree:astro:v1:';
const duration = 30 * 86400000;
const initialized = new WeakMap<Test, Targets>();
const active = new Map<Test, { entry: Assignment; observer?: IntersectionObserver }>();
const configured = new Set<string>();
const memory = new Map<string, Arm>();
let started = false;

function config() {
  return document.querySelector<HTMLMetaElement>('meta[name="red-ear-soundcheck"]');
}
function allowed() {
  const answer = (window as AnalyticsWindow).reeAnalyticsConsent;
  return !!config() && (answer === true || (answer === undefined && config()?.dataset.consent === 'granted'));
}
function preview(id: string) {
  if (config()?.dataset.previews !== 'yes') return;
  const arm = new URL(location.href).searchParams.get('sc_preview');
  if (arm === id + ':A') return 'A';
  if (arm === id + ':B') return 'B';
}
function randomArm(): Arm {
  return crypto.getRandomValues(new Uint8Array(1))[0] < 128 ? 'A' : 'B';
}
function read(id: string): Assignment | undefined {
  try {
    const item = JSON.parse(localStorage.getItem(prefix + id) || 'null');
    if (item?.until > Date.now() && ['A', 'B'].includes(item.variant) &&
        ['click','submit','custom'].includes(item.goal)) return item;
  } catch { /* Blocked or corrupt storage. */ }
}
function write(id: string, value: Assignment) {
  try {
    localStorage.setItem(prefix + id, JSON.stringify(value));
    return true;
  } catch { return false; }
}
function removeAssignments(expiredOnly = false) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) && (!expiredOnly || !read(key.slice(prefix.length)))) localStorage.removeItem(key);
    }
  } catch { /* No storage access. */ }
}

function send(id: string, entry: Assignment, event: 'ree_exposure' | 'ree_conversion') {
  const tag = config();
  if (!tag || !allowed()) return;
  const params = { experiment_id: id, experiment_variant: entry.variant, experiment_goal: entry.goal };
  const w = window as AnalyticsWindow;
  try {
    if (tag.content === 'gtm') {
      (w.dataLayer ??= []).push({ event, ...params });
    } else if (tag.content === 'gtag') {
      const stream = tag.dataset.stream;
      const gtag = w.gtag ?? function () { (w.dataLayer ??= []).push(arguments); };
      if (stream && tag.dataset.load === 'yes' && !configured.has(stream)) {
        const existing = document.querySelector('script[src*="googletagmanager.com/gtag/js"]');
        if (!existing) {
          w.gtag ??= gtag;
          gtag('js', new Date());
          const script = document.createElement('script');
          script.async = true;
          script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(stream);
          document.head.append(script);
        }
        gtag('config', stream, { send_page_view: false });
        configured.add(stream);
      }
      gtag('event', event, stream ? { ...params, send_to: stream } : params);
    }
    window.dispatchEvent(new CustomEvent('ree:record', { detail: { event, ...params } }));
  } catch { /* An unavailable analytics provider must never break the page. */ }
}

// Re-read the assignment to avoid reporting twice across reloads or stale tabs.
function record(id: string, goal: Goal, exposure: boolean, expected?: Assignment) {
  if (!allowed() || isPreview(id)) return;
  const item = read(id);
  if (!item || goal !== item.goal || (expected &&
    (expected.until !== item.until || expected.variant !== item.variant))) return;
  if (exposure ? item.seen : (!item.seen || item.converted)) return;
  if (exposure) item.seen = true;
  else item.converted = true;
  if (config()?.dataset.sheets === 'yes') {
    if (exposure) {
      const receipt = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
      item.sheet = { receipt, exposedAt: Date.now(), convertedAt: null, pending: true };
    } else if (item.sheet) {
      item.sheet.convertedAt = Math.max(Date.now(), item.sheet.exposedAt);
      item.sheet.pending = true;
    }
  }
  if (!write(id, item)) return;
  if (item.sheet?.pending) void sync(id);
  send(id, item, exposure ? 'ree_exposure' : 'ree_conversion');
}

function isPreview(id: string) {
  return !!preview(id) || [...document.querySelectorAll<Test>('ree-test[data-preview]')].some(t => t.dataset.test === id);
}

// Send complete snapshots. A fast conversion can arrive before its exposure.
// Keep only the latest snapshot inside the existing consent-scoped assignment.
const sending = new Map<string, AbortController>();
const retries = new Map<string, number>();
function syncEnabled() { return allowed() && config()?.dataset.sheets === 'yes'; }
function cancelSync() {
  for (const timer of retries.values()) window.clearTimeout(timer);
  retries.clear();
  for (const request of sending.values()) request.abort();
  sending.clear();
}
function resumeSync() {
  if (!syncEnabled()) return;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (read(id)?.sheet?.pending) void sync(id);
    }
  } catch { /* Storage may be disabled. */ }
}
async function sync(id: string, attempt = 0) {
  if (!syncEnabled() || isPreview(id)) return;
  const item = read(id);
  const row = item?.sheet;
  if (!item || !row?.pending) return;
  const key = row.receipt + ':' + (row.convertedAt ?? 0);
  if (sending.has(key) || retries.has(key)) return;
  const controller = new AbortController();
  sending.set(key, controller);
  const timeout = window.setTimeout(() => controller.abort(), 18000);
  let success = false;
  let retry = true;
  try {
    const response = await fetch('/api/soundcheck', {
      method: 'POST', credentials: 'omit', mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, keepalive: true, signal: controller.signal,
      body: JSON.stringify({ id, goal: item.goal, variant: item.variant, receipt: row.receipt,
        exposedAt: row.exposedAt, convertedAt: row.convertedAt })
    });
    // Hosts sometimes return an HTML fallback with status 200 for missing API routes.
    success = response.status === 204;
    retry = [408, 429].includes(response.status) || response.status >= 500;
  } catch { /* Retry network failures separately from analytics. */ }
  finally {
    window.clearTimeout(timeout);
    sending.delete(key);
  }
  if (!syncEnabled() || isPreview(id)) return;
  const current = read(id);
  if (!current?.sheet || current.sheet.receipt !== row.receipt || current.sheet.convertedAt !== row.convertedAt) return;
  if (success) {
    current.sheet.pending = false;
    write(id, current);
  } else if (retry && attempt < 3) {
    retries.set(key, window.setTimeout(() => {
      retries.delete(key);
      void sync(id, attempt + 1);
    }, 2000 * (4 ** attempt) + Math.random() * 500));
  }
  window.dispatchEvent(new CustomEvent('ree:sheets', {
    detail: { experiment_id: id, status: success ? 'saved' : retries.has(key) ? 'retrying' : 'pending' }
  }));
}

function disable(test: Test) {
  active.get(test)?.observer?.disconnect();
  active.delete(test);
}
function track(test: Test, entry: Assignment) {
  const { test: id, goal } = test.dataset;
  active.set(test, { entry });
  if (entry.seen) return;
  const expose = () => {
    if (!test.isConnected || document.visibilityState === 'hidden' || active.get(test)?.entry !== entry) return;
    active.get(test)?.observer?.disconnect();
    record(id, goal, true, entry);
  };
  // display:contents has no box. Observe rendered descendants, including Astro islands.
  const boxes: Element[] = [];
  function collect(el: Element) {
    for (const child of el.children) {
      if (['SCRIPT','STYLE','LINK','TEMPLATE','NOSCRIPT'].includes(child.tagName)) continue;
      if (getComputedStyle(child).display === 'contents') collect(child);
      else boxes.push(child);
    }
  }
  collect(test);
  if (!('IntersectionObserver' in window) || !boxes.length) {
    if (boxes.length || test.textContent?.trim()) expose();
    return;
  }
  const observer = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting && e.intersectionRect.width > 0 &&
      e.intersectionRect.height > 0 && getComputedStyle(e.target).visibility === 'visible')) expose();
  });
  active.set(test, { entry, observer });
  boxes.forEach(node => observer.observe(node));
}

function mount(test: Test) {
  const { test: id, goal, media } = test.dataset;
  let slots = initialized.get(test);
  if (!slots) {
    const a = test.querySelector<HTMLTemplateElement>(':scope > template[data-a]');
    const b = test.querySelector<HTMLTemplateElement>(':scope > template[data-b]');
    if (!a || !b) return;
    slots = { a, b, engaged: false };
    initialized.set(test, slots);
    const mark = () => { slots!.engaged = true; };
    for (const type of ['focusin','input','pointerdown','keydown','submit']) test.addEventListener(type, mark, true);
  }
  disable(test);
  const forced = test.dataset.preview || preview(id);
  const eligible = !media || matchMedia(media).matches;
  let variant: Arm = 'A';
  let entry: Assignment | undefined;
  if (forced) variant = forced === 'B' ? 'B' : 'A';
  else if (!eligible || (config() && !allowed())) {
    // Keep an in-progress form intact if permission changes.
    if (test.dataset.variant) return;
  } else if (!config()) {
    if (!memory.has(id)) memory.set(id, randomArm());
    variant = memory.get(id)!;
  } else {
    const saved = read(id);
    if (saved?.goal === goal) entry = saved;
    else if (!slots.engaged && !saved) {
      const fresh = { variant: randomArm(), goal, until: Date.now() + duration };
      if (write(id, fresh)) entry = fresh;
    }
    if (entry) variant = entry.variant;
  }
  if (slots.engaged && test.dataset.variant && test.dataset.variant !== variant) return;
  if (variant !== test.dataset.variant) {
    const selected = variant === 'A' ? slots.a : slots.b;
    test.dataset.variant = variant;
    test.replaceChildren(document.importNode(selected.content, true));
  }
  if (entry) track(test, entry);
}

function mountAll() {
  resumeSync();
  for (const el of active.keys()) if (!el.isConnected) disable(el);
  document.querySelectorAll<Test>('ree-test[data-test]').forEach(mount);
}

function handleGoal(event: Event) {
  const target = event.target;
  if (!(target instanceof Element) || !allowed()) return;
  const goal = event.type === 'submit' ? 'submit' : 'click';
  const marker = target.closest<HTMLElement>('[data-sc-goal]');
  const explicit = marker?.dataset.scGoal;
  if (goal === 'click' && !marker) return;
  const test = target.closest<Test>('ree-test[data-test]');
  if (test && (!explicit || explicit === test.dataset.test)) {
    const current = active.get(test);
    if (!current || test.dataset.goal !== goal) return;
    // A fast click may arrive before the first IntersectionObserver callback.
    record(test.dataset.test, goal, true, current.entry);
    record(test.dataset.test, goal, false, current.entry);
  } else if (explicit) record(explicit, goal, false);
}

export function boot() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const w = window as AnalyticsWindow;
  if (config() && w.reeAnalyticsConsent === false) removeAssignments();
  else if (allowed()) removeAssignments(true);
  window.addEventListener('ree:consent', e => {
    w.reeAnalyticsConsent = (e as CustomEvent).detail === true;
    if (!w.reeAnalyticsConsent) { cancelSync(); removeAssignments(); }
    else if (allowed()) removeAssignments(true);
    mountAll();
  });
  window.addEventListener('ree:convert', e => {
    const id = (e as CustomEvent).detail?.id;
    if (typeof id === 'string') record(id, 'custom', false);
  });
  document.addEventListener('click', handleGoal, true);
  document.addEventListener('submit', handleGoal, true);
  document.addEventListener('astro:page-load', mountAll);
  window.addEventListener('online', resumeSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && allowed()) {
      for (const test of [...active.keys()]) {
        if (test.isConnected && read(test.dataset.test)) mount(test);
        else disable(test);
      }
    }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) mountAll(); });
  window.addEventListener('storage', e => {
    if (e.key === null || (e.key.startsWith(prefix) && !e.newValue)) {
      for (const el of active.keys()) if (!e.key || prefix + el.dataset.test === e.key) disable(el);
    }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll, { once: true });
  else mountAll();
}
