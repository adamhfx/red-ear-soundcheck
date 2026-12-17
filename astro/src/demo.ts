type Hit = { event: string; experiment_id: string; experiment_variant: string; experiment_goal: string };
const id = document.querySelector('main')!.dataset.demo!;
const experiment = document.querySelector('ree-test')!;
const queue = (window as Window & { demoQueue?: Hit[] }).demoQueue!;
const preview = new URL(location.href).searchParams.get('sc_preview');
const mode = preview === id + ':A' ? 'A' : preview === id + ':B' ? 'B' : 'live';
const feed = document.getElementById('events')!;
const hint = document.getElementById('hint')!;
const historyKey = 'demo:events:' + id;
let events: Hit[] = [];
try { events = JSON.parse(localStorage.getItem(historyKey) || '[]'); } catch {}
document.querySelector('[data-mode="'+mode+'"]')?.setAttribute('aria-current','true');

function render() {
  const arm = experiment.getAttribute('data-variant');
  if (arm) document.getElementById('status')!.textContent = (mode === 'live' ? 'Variant ' : 'Preview ') + arm;
  for (const item of queue.splice(0)) {
    if (item.experiment_id !== id) continue;
    if (item.event === 'ree_exposure') events = [];
    events.push(item);
    try { localStorage.setItem(historyKey, JSON.stringify(events)); } catch {}
  }
  const visible = mode === 'live' ? events : [];
  document.querySelector('.count')!.textContent = String(visible.length);
  hint.textContent = mode !== 'live' ? 'Preview mode. Return to the live split to record events.' :
    visible.length > 1 ? 'Goal reached. Repeat actions count only once for this visitor.' :
    visible.length ? 'Try the ' + (id.includes('form') ? 'booking form' : 'tour button') + ' to record a conversion.' :
    'Waiting for the experiment to come into view.';
  feed.replaceChildren();
  for (const hit of visible) {
    const row = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = hit.event;
    row.append(title);
    for (const key of ['experiment_id','experiment_variant','experiment_goal'] as const) {
      const params = document.createElement('div');
      const value = document.createElement('b');
      value.textContent = hit[key];
      params.append(key, value);
      row.append(params);
    }
    feed.append(row);
  }
}
document.getElementById('reset')!.onclick = () => {
  try {
    localStorage.removeItem('ree:astro:v1:' + id);
    localStorage.removeItem(historyKey);
  } catch {}
  location.assign(location.pathname);
};
function complete() {
  document.getElementById('feedback')!.textContent = mode === 'live' ? 'Demo complete. No booking was made.' : 'Preview only. No events recorded.';
}
document.addEventListener('submit', e => { e.preventDefault(); complete(); });
document.addEventListener('click', e => {
  if (e.target instanceof Element && e.target.closest('button.cta') && !e.target.closest('form')) complete();
});
window.addEventListener('demo:received',render);
window.addEventListener('pageshow',render);
document.addEventListener('DOMContentLoaded',render);
render();
