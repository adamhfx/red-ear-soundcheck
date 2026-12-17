type Hit = { event: string; experiment_id: string; experiment_variant: string; experiment_goal: string };
const id = document.querySelector('main')!.dataset.demo!;
const experiment = document.querySelector('ree-test')!;
const queue = (window as Window & { demoQueue?: Hit[] }).demoQueue!;
const preview = new URL(location.href).searchParams.get('sc_preview');
const mode = preview === id + ':A' ? 'A' : preview === id + ':B' ? 'B' : 'live';
const feed = document.getElementById('events')!;
const hint = document.getElementById('hint')!;
const sheetDemo = !!document.getElementById('sheet-summary');
const historyKey = (sheetDemo ? 'demo:sheets:events:' : 'demo:events:') + id;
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

if (sheetDemo) {
  const status = document.getElementById('sync')!;
  const percentage = (value:number|'') => value === '' ? '—' : (value*100).toFixed(1)+'%';
  function renderTable(name:string, rows: (string|number)[][]) {
    const table=document.getElementById(name)!;
    table.replaceChildren();
    for (const row of rows) {
      const tr=document.createElement('tr');
      for(const value of row) {
        const cell=document.createElement('td');
        cell.textContent=String(value);
        tr.append(cell);
      }
      table.append(tr);
    }
  }
  let revision=0;
  async function refresh() {
    const request=++revision;
    try {
      const response=await fetch('/simulator/'+id,{cache:'no-store'});
      if(!response.ok) throw Error();
      const {summary, log}=await response.json();
      if(request!==revision) return;
      const [a,ga,ra,b,gb,rb,lift] = summary ?? [0,0,'',0,0,'',''];
      renderTable('sheet-summary',[['A',a,ga,percentage(ra)],['B',b,gb,percentage(rb)]]);
      document.getElementById('lift')!.textContent=lift === ''
        ? 'Lift needs a view in each variant and at least one A conversion.'
        : 'B lift over A   ' + (lift>0?'+':'') + percentage(lift);
      renderTable('sheet-log',log.map(([arm,goal,start,end]:string[])=>[arm,goal,start.slice(11,19),end?end.slice(11,19):'—']));
    } catch { status.textContent='Local simulator unavailable'; }
  }
  window.addEventListener('ree:sheets',e=>{
    const info=(e as CustomEvent).detail;
    if(info.experiment_id !== id) return;
    status.textContent=info.status==='saved'?'Saved locally':info.status==='retrying'?'Retrying…':'Pending';
    void refresh();
  });
  window.addEventListener('pageshow',refresh);
  void refresh();
}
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
