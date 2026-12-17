(() => {
  'use strict';
  const c = window.reeConfig;
  const root = document.getElementById('ree-app');
  const $ = (s, box = root) => box.querySelector(s);
  const $$ = (s, box = root) => [...box.querySelectorAll(s)];
  const esc = x => String(x ?? '').replace(/[&<>"']/g, x => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[x]));
  const icons = {
    page:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M10 9v11M6 6.5h1"/>',
    form:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M9 6h6M9 10h6M9 14h4M11 19h2"/>',
    copy:'<path d="M4 8V5h16v3M12 5v14M9 19h6"/>',
    cta:'<path d="M11 11l10 4-4 2-2 4zM11 5V2M5 11H2M5 5l2 2M5 17l2-2M17 5l-2 2"/>',
    next:'<path d="M4 12h16m-7-7 7 7-7 7"/>', plus:'<path d="M5 12h14M12 5v14"/>',
    check:'<path d="M4 12l5 5L20 6"/>', chart:'<path d="M5 19v-4m7 4V5m7 14V9"/>',
    local:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0"/>',
    gtm:'<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1"/>',
    shield:'<path d="M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5zM8 11l3 3 5-5"/>',
    gear:'<path d="M4 7h8m4 0h4M4 17h3m4 0h9"/><circle cx="14" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/>',
    eye:'<path d="M2 12c4-9 16-9 20 0-4 9-16 9-20 0Z"/><circle cx="12" cy="12" r="3"/>'
  };
  const icon = k => '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[k] + '</svg>';
  const types = {page:['Full page','Compare two published pages or templates.'],copy:['Wording','Change a headline or a line of text.'],cta:['Call to action','Try a new label, link or colour.'],form:['Form layout','Swap two forms or sections on one page.']};
  const devices = {all:'All devices',mobile:'Mobile only',desktop:'Desktop only'};
  const goals = {click:'Element click',thanks:'Confirmation page',gravity:'Gravity Forms · AJAX confirmation',cf7:'Contact Form 7 · Mail sent',submit:'Form submission attempt',custom:'Custom success event'};
  const modes = {gtag:'Existing Google tag', load:'Load a Google tag', gtm:'Google Tag Manager', local:'WordPress only'};
  const consents = {prompt:'Ask on test pages',wp:'WP Consent API',bridge:'Custom consent signal'};
  const blank = {name:'', page:'', alternate:'', type:'cta', target:'', second:'', text:'', href:'', color:'', bg:'', device:'all', split:50, goal:'click', goalTarget:'', thanks:''};
  let state, settings, editor, step = 0, scan = {}, busy = false, preview, notice = '', pickingPage = '', selected = '';
  const api = async (path, data) => {
    const r = await fetch(c.api + path, {
      headers: {'X-WP-Nonce':c.nonce, 'Content-Type':'application/json'},
      method:data ? 'POST' : 'GET', body:data ? JSON.stringify(data) : undefined, cache:'no-store'
    });
    const json = await r.json().catch(() => null);
    if (!r.ok || !json) throw new Error(json?.message || 'WordPress could not load the test data. Check REST access and reload.');
    return json;
  };
  const btn = (action, label, kind = '', attr = '') => '<button type="button" data-do="' + action + '" class="re-btn ' + kind + '" ' + attr + '>' + label + '</button>';
  const small = (v) => '<span class="re-hint">' + v + '</span>';
  const title = (h, p = '') => '<div><h2>' + esc(h) + '</h2>' + (p ? '<p class="re-intro">' + esc(p) + '</p>' : '') + '</div>';
  const option = (name, val, values) => '<select id="re-' + name + '" data-field="' + name + '">' + Object.keys(values).map(k => '<option value="' + k + '"' + (val === k ? ' selected' : '') + '>' + esc(values[k]) + '</option>').join('') + '</select>';
  const input = (key, value, placeholder = '', extra = '') => '<input type="text" id="re-' + key + '" data-field="' + key + '" value="' + esc(value) + '" placeholder="' + esc(placeholder) + '" ' + extra + '>';
  const field = (key, label, control, help = '') => '<div class="re-field"><label for="re-' + key + '">' + esc(label) + '</label>' + control + (help ? small(help) : '') + '</div>';
  const page = id => state.pages[id];
  const status = t => '<span class="re-status ' + t.status + '">' + esc(t.status) + '</span>';
  const row = (key, v) => '<div class="re-row"><span>' + esc(key) + '</span><strong>' + esc(v) + '</strong></div>';
  const note = (content, warn = false) => '<div class="re-note' + (warn ? ' re-warn' : '') + '">' + content + '</div>';
  const test = () => state.tests.find(t => t.id === selected);
  const navigate = () => { window.scrollTo(0,0); };
  function fail(error) {
    const box = $('#re-error');
    if (box) {
      box.hidden = false;
      box.textContent = error.message || String(error);
      box.scrollIntoView({block:'center'});
    } else root.textContent = error.message || String(error);
  }
  const settingsLink = (label,kind) => '<a class="re-btn ' + kind + '" href="' + esc(c.settingsUrl) + '">' + icon('gear') + ' ' + label + '</a>';
  function layout(content) {
    const nav = state.settings?.origin === c.home;
    root.innerHTML = '<div class="re-top"><img class="re-brand" src="' + esc(c.logo) + '" width="240" height="80" alt="Red Ear Soundcheck">' +
      (nav ? '<nav>' + btn('home','Tests','plain') +
        '<a class="re-btn plain" href="' + esc(c.boxUrl) + '">' + icon('shield') + ' Consent Box</a>' +
        settingsLink('Settings','plain') + '</nav>' : '') +
      '<span class="re-site">' + esc(new URL(c.home).host) + '</span></div><div id="re-error" hidden role="alert"></div>' +
      (notice ? note(esc(notice)) : '') + content + '<div class="re-foot">Red Ear Media &nbsp; / &nbsp; Soundcheck ' + esc(c.version) + '</div>';
    notice = '';
  }
  function card(key, value, cur, label, desc, symbol, disabled = false) {
    return '<label class="re-choice' + (cur === value ? ' active' : '') + (disabled ? ' disabled' : '') + '"><input type="radio" name="' + key + '" data-field="' + key + '" value="' + value + '"' + (cur === value ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span class="re-symbol">' + icon(symbol) + '</span><span><b>' + label + '</b>' + small(desc) + '</span></label>';
  }
  async function detect(auto) {
    scan = {busy:true};
    const el = $('#re-scan');
    if (el) el.innerHTML = scanPanel();
    try {
      const response = await fetch(c.home, {credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8500)});
      if (!response.ok) throw Error();
      const html = await response.text();
      const ids = re => [...new Set(html.match(re) || [])].slice(0, 6);
      scan = {ids:ids(/\bG-[A-Z0-9]{5,18}\b/g), tags:ids(/\bGTM-[A-Z0-9]{4,16}\b/g)};
      if (auto && !settings.mode && step === 1) {
        if (scan.ids.length === 1) {
          settings.mode = 'gtag'; settings.measurement = scan.ids[0];
        } else if (!scan.ids.length && scan.tags.length) settings.mode = 'gtm';
        wizard();
      }
    } catch (_) { scan = {failed:true}; }
    if ($('#re-scan')) $('#re-scan').innerHTML = scanPanel();
  }
  function scanPanel() {
    return '<div class="re-kicker">Homepage scan</div><h3>' + esc(c.site) + '</h3>' +
      (scan.busy ? '<p>Checking public page tags…</p>' : scan.failed ? '<p>Scan unavailable. You can enter your tag manually.</p>' :
        '<p>' + (scan.ids?.length || scan.tags?.length ? 'Found in public HTML' : 'No tags found in public HTML.') + '</p>' +
        (scan.ids || []).map(id => btn('use-id',esc(id),'chip','data-value="' + id + '"')).join('') +
        (scan.tags || []).map(id => '<code>' + esc(id) + '</code>').join('') +
        small('A banner or tag manager may hide tags. Confirm the destination in GA4 before launching.') + btn('scan','Scan again','link')) +
        '<hr><h4>Always included</h4><p>WordPress keeps local counts so your team can compare versions here.</p>';
  }
  function beginSettings() {
    const previous = state.settings && state.settings.origin === c.home ? state.settings : null;
    settings = previous ? {...previous} : {mode:'', measurement:'', consent:c.consentAPI ? 'wp' : 'prompt', width:767};
    if (!previous && c.palette?.swatches.length) settings.box = {...window.RedEarPrompt.defaults,theme:'auto'};
    editor = null; step = 1; wizard(); detect(!previous); navigate();
  }
  let boxDraft, previewOpen = true;
  const branding = window.RedEarPrompt;
  const palette = (c.palette?.swatches || []).filter(s => branding.validHex(s.hex));
  const autoColors = branding.readable(c.palette?.colors || {
    paper:'#ffffff',text:'#162438',declineBg:'#075f59',declineText:'#ffffff',
    allowBg:'#075f59',allowText:'#ffffff',reopenBg:'#075f59',reopenText:'#ffffff'
  });
  const resolvedBox = () => boxDraft.theme === 'auto' ? {...boxDraft,colors:autoColors} : boxDraft;
  function colorControl(key,label) {
    const hex = boxDraft.colors[key];
    return '<div class="re-colour-field">' +
      '<input type="color" data-picker="' + key + '" aria-label="Pick ' + label + '" value="' + hex + '">' +
      '<input type="text" data-hex="' + key + '" aria-label="' + label + ' hex" maxlength="7" autocomplete="off" spellcheck="false" value="' + hex + '">' +
      (palette.length ? btn('palette','▾','plain','aria-label="Theme colours for ' + label + '" aria-expanded="false" data-key="' + key + '"') : '') + '</div>';
  }
  function showColors() {
    const panel = $('#re-colours');
    const mode = boxDraft.theme;
    if (mode === 'auto') {
      const tiles = Object.entries({paper:'Box',text:'Text',allowBg:'Buttons',allowText:'Labels'}).map(([k,name]) =>
        '<span><i style="background:' + autoColors[k] + '"></i>' + name + '</span>').join('');
      panel.innerHTML = '<div class="re-auto">' + (palette.length
        ? 'Follows the site’s colours and button styles. Text adjusts for readability.'
        : 'Using global styles where available, with Soundcheck defaults for missing colours.') +
        '<div class="re-colour-tiles">' + tiles + '</div>' + btn('customize','Customize these colours','link') + '</div>';
    } else if (mode === 'custom') {
      if (!boxDraft.colors) boxDraft.colors = {...autoColors};
      panel.innerHTML = '<div class="re-actions"><h4>Custom colours</h4>' +
        btn('use-theme','Copy theme colours','link push') + '</div>' +
        small('Use a colour picker, enter a hex code' + (palette.length ? ' or open ▾ to choose a theme colour.' : '.') +
          ' Custom colours stay fixed when the theme changes.') +
        branding.pairs.map(([bg,fg,label]) => '<div class="re-colour-group"><div class="re-row"><b>' + label +
          '</b><span data-ratio="' + bg + '"></span></div><div class="re-pair"><div>Background' +
          colorControl(bg,label + ' background') + '</div><div>Text' + colorControl(fg,label + ' text') +
          '</div></div><div class="re-swatches" hidden></div></div>').join('') +
        '<div class="re-note re-warn" id="re-contrast" role="status" hidden>Some text has low contrast. Aim for at least 4.5 to 1. ' +
        btn('fix-contrast','Improve text contrast','link') + '</div>';
      updateContrast();
    } else panel.replaceChildren();
  }
  function updateContrast() {
    let warn = false;
    for (const [bg,fg] of branding.pairs) {
      const ratio = branding.contrast(boxDraft.colors[bg],boxDraft.colors[fg]);
      const tag = $('[data-ratio="' + bg + '"]');
      tag.textContent = (ratio < 4.5 ? 'Low contrast · ' : '') + (Math.floor(ratio * 100) / 100) + ':1';
      tag.classList.toggle('low', ratio < 4.5);
      warn = warn || ratio < 4.5;
    }
    $('#re-contrast').hidden = !warn;
  }
  function setColor(key,value,typing = false) {
    const hex = value.trim().replace(/^#?/,'#').toLowerCase();
    const input = $('[data-hex="' + key + '"]');
    input.setAttribute('aria-invalid', String(!branding.validHex(hex)));
    if (!branding.validHex(hex)) return;
    boxDraft.colors[key] = hex;
    if (!typing) input.value = hex;
    $('[data-picker="' + key + '"]').value = hex;
    updateContrast();
    renderBoxPreview(!key.startsWith('reopen'));
  }
  function togglePalette(el,key) {
    const open = el.getAttribute('aria-expanded') === 'true';
    $$('.re-swatches').forEach(node => { node.hidden = true; });
    $$('[data-do="palette"]').forEach(node => node.setAttribute('aria-expanded','false'));
    if (open) return;
    el.setAttribute('aria-expanded','true');
    const group = $('.re-swatches',el.closest('.re-colour-group'));
    group.innerHTML = palette.map(({name,hex}) => btn('swatch','', 're-chip',
      'data-key="' + key + '" data-value="' + hex + '" style="background:' + hex +
      '" title="' + esc(name + ' ' + hex) + '" aria-label="' + esc(name + ' ' + hex) + '"')).join('');
    group.hidden = false;
  }
  const positions = {left:'Bottom left',center:'Bottom centre',right:'Bottom right'};
  function renderBoxPreview(open) {
    previewOpen = open;
    const surface = $('#re-box-surface');
    const restoreFocus = surface.contains(document.activeElement);
    const view = window.RedEarPrompt.render({mode:settings.mode, box:resolvedBox()},open,
      () => renderBoxPreview(false), () => renderBoxPreview(true));
    surface.dataset.position = boxDraft.position;
    surface.replaceChildren(view);
    if (restoreFocus) view.querySelector('button').focus({preventScroll:true});
    $('#re-box-caption').textContent = positions[boxDraft.position] + ' · ' + (open ? 'First visit' : 'After a choice');
  }
  function boxEditor(reset = false) {
    const prompt = window.RedEarPrompt;
    boxDraft = {...prompt.defaults, ...(reset ? {} : settings.box)};
    if (boxDraft.colors) boxDraft.colors = {...boxDraft.colors};
    const b = boxDraft;
    const control = (key,label,html,hint) => field(key,label,html.replace('data-field=', 'data-box='),hint);
    const textField = (key,label,max,hint = '') => control(key,label,input(key,b[key],'','maxlength="' + max + '"'),hint);
    const policy = c.privacy ? btn('policy','Use this site’s privacy policy','link') : 'Leave blank to hide the link.';
    const inactive = settings.consent !== 'prompt';
    const lead = inactive ? note('The built-in box is off. This site uses ' + esc(consents[settings.consent]) +
      '. Saving these options keeps that connection. To switch, select <strong>Ask on test pages</strong> in Settings.',true) : '';
    const cancel = step ? btn('box-back','Cancel','plain') : '<a class="re-btn plain" href="' + esc(c.dashboard) + '">Back to tests</a>';
    layout('<div class="re-heading">' + title('Consent box','Ask visitors before including them in a Soundcheck test.') +
      '<div class="re-actions">' + btn('box-colours','Edit colours') + cancel + '</div></div>' +
      lead + '<div class="re-grid re-box-editor"><section class="re-panel"><h3>Message and buttons</h3>' +
      textField('heading','Heading (optional)',80) +
      control('message','Message','<textarea rows="5" maxlength="600" id="re-message" data-field="message" placeholder="' +
        esc(prompt.message(settings.mode)) + '">' + esc(b.message) + '</textarea>',
        'Leave blank for the default message. Explain the 30-day assignment, the goal and any use of Google Analytics.') +
      '<div class="re-pair">' + textField('decline','Decline button',32) + textField('allow','Allow button',32) + '</div>' +
      textField('reopen','Reopen button',48,'Visitors can change their choice at any time on test pages.') +
      textField('privacy','Privacy policy URL (optional)',1000,policy) +
      '<hr><h3>Appearance and timing</h3><div class="re-pair">' +
      control('position','Position',option('position',b.position,positions)) +
      control('theme','Colour scheme',option('theme',b.theme,{auto:'Follow theme',custom:'Custom',light:'Light',dark:'Dark',sage:'Sage'})) +
      '</div><div id="re-colours"></div>' +
      control('days','Remember choice (days)',input('days',b.days,'180','maxlength="3" inputmode="numeric"'),
        'Choose 1–180 days. Applies to new decisions. Existing choices keep their expiry date.') +
      '<div class="re-actions">' + btn('box-reset','Restore defaults','link') +
      btn('box-save',step ? 'Return to setup' : 'Save consent box','primary push') + '</div></section>' +
      '<aside class="re-panel re-box-preview"><div class="re-kicker">Live preview</div><h3 id="re-box-caption"></h3>' +
      '<div id="re-box-surface"></div><p>Try either button to see how visitors reopen the box. Preview clicks stay here.</p>' +
      '<hr><p>' + (step ? 'Your changes take effect when you finish setup.' :
        'This prompt controls Soundcheck experiments only. Use an existing site banner if one is already active.') + '</p></aside></div>');
    showColors();
    renderBoxPreview(true);
    navigate();
  }
  function checkBox() {
    const b = {...boxDraft};
    if (b.theme !== 'custom') delete b.colors;
    else if ($('[data-hex][aria-invalid="true"]')) throw Error('Enter a six-digit hex code for each colour, such as #075f59.');
    for (const key of Object.keys(b)) if (key !== 'colors') b[key] = String(b[key]).trim();
    if (!b.allow || !b.decline || !b.reopen) throw Error('Fill in all three button labels.');
    if (b.allow.toLowerCase() === b.decline.toLowerCase()) throw Error('Give Allow and Decline different labels.');
    if (!/^\d{1,3}$/.test(b.days) || +b.days < 1 || +b.days > 180) throw Error('Remember choices for 1 to 180 days.');
    if (b.privacy && !window.RedEarPrompt.validPolicy(b.privacy)) throw Error('Enter a complete HTTP or HTTPS privacy policy URL.');
    if ([b.heading,b.message,b.allow,b.decline,b.reopen].some(v => /[<>]/.test(v))) throw Error('Use plain text without HTML.');
    return b;
  }
  function analyticsHelp(mode) {
    if (mode === 'gtm') return note('Pushes <code>ree_exposure</code> and <code>ree_conversion</code> to dataLayer. In GTM, create a custom event trigger for both names and a GA4 event tag using the Event variable. Map the data layer variables <code>experiment_id</code>, <code>experiment_variant</code> and <code>experiment_goal</code>. Publish the container before testing.');
    if (mode === 'local') return note('You can add Google Analytics later in Settings.');
    if (!mode) return '';
    return field('measurement', 'GA4 measurement ID', input('measurement',settings.measurement,'G-XXXXXXXXXX','maxlength="22" autocapitalize="characters"'),
      'In GA4, open Admin → Data streams and select the client’s web stream. Use its G- ID.') +
      (mode === 'load' ? note('Only choose this if no Google tag is installed. The plugin loads Google’s script after consent with automatic page views off. Other GA4 features depend on your property settings.', true) : '');
  }
  function wizard() {
    const returning = state.settings?.origin === c.home;
    const head = '<div class="re-heading">' + title(returning ? 'Site settings' : 'Set up your first test','Choose how this site measures experiments. You can change these settings later.') + '</div>' +
      '<ol class="re-steps">' + ['Analytics','Consent & devices','Review'].map((label,i) => '<li class="' + (i + 1 === step ? 'current' : i < step ? 'done' : '') + '"><span>' + (i < step - 1 ? icon('check') : i+1) + '</span>' + label + '</li>').join('') + '</ol>';
    const s = settings;
    let body, aside;
    if (step === 1) {
      body = '<h3>Where should results go?</h3><p>Choose one route for this site.</p><div class="re-choices">' +
        card('mode','gtag',s.mode,modes.gtag,'Send events to a GA4 stream already tagged on the site.','chart') +
        card('mode','gtm',s.mode,modes.gtm,'Use an existing GTM container with custom event tags.','gtm') +
        card('mode','load',s.mode,modes.load,'Set up experiment events on a site without a Google tag.','plus') +
        card('mode','local',s.mode,modes.local,'Keep results on this site. No Google events.','local') +
        '</div>' + analyticsHelp(s.mode);
      aside = '<div id="re-scan">' + scanPanel() + '</div>';
    } else if (step === 2) {
      body = '<h3>When can a visitor join?</h3><p>Choose where analytics permission comes from.</p><div class="re-choices">' +
        card('consent','prompt',s.consent,consents.prompt,'Show a small experiment consent prompt. Use only if there’s no existing banner.','shield') +
        card('consent','wp',s.consent,consents.wp,'Wait for statistics permission from an opt-in banner. ' + (c.consentAPI ? 'API detected.' : 'API not detected.'),'page',!c.consentAPI) +
        card('consent','bridge',s.consent,consents.bridge,'Let your own cookie banner tell the plugin when to start.','gear') + '</div>' +
        (s.consent === 'bridge' ? note('Set <code>window.reeAnalyticsConsent = true</code> before page load when permitted. On changes, dispatch <code>window.dispatchEvent(new CustomEvent("ree:consent", {detail: true}))</code>. Use false to revoke.') : '') +
        (s.consent === 'wp' ? note('The banner must set an opt-in consent type and grant <code>statistics</code>. The API alone won’t enrol visitors.') : '') +
        (s.consent === 'prompt' ? btn('box-edit',icon('shield') + ' Customize consent box','link re-box-link') : '') +
        field('width','Mobile breakpoint (px)',input('width',s.width,'767','inputmode="numeric" maxlength="4"'),'Mobile includes this width. Larger viewports count as desktop.');
      aside = '<div class="re-kicker">Visitor experience</div><h3>A stays in place until permission.</h3><p>Each test stores a random browser assignment for up to 30 days. No form answers are collected by the plugin.</p><hr><h4>Staff stay out</h4><p>Signed-in users are excluded. Use the preview tools to inspect both versions.</p>';
    } else {
      body = '<h3>Check your setup</h3>' + row('Website',new URL(c.home).host) + row('Reporting',modes[s.mode]) +
        (['gtag','load'].includes(s.mode) ? row('GA4 stream',s.measurement) : '') + row('Consent',consents[s.consent]) +
        row('Mobile width','≤ ' + s.width + ' px') + row('Default split','50% A / 50% B') + note('Saving your setup won’t send any traffic to B. You decide when each test starts.');
      aside = '<div class="re-kicker">Next up</div><h3>' + (returning ? 'Back to your tests' : 'Create your first experiment') + '</h3><p>Pick a page, define the change and choose one goal. Save a draft to review each version.</p>' +
        (s.mode === 'local' ? '' : '<hr><h4>Verify in GA4</h4><p>Check Realtime or DebugView after a consented visit. This wizard can’t verify receipt in Google.</p>');
    }
    layout(head + (state.settings && !returning ? note('This site address has changed. Confirm a new setup. Copied tests will be paused.',true) : '') +
      '<div class="re-grid"><section class="re-panel">' + body + '<div class="re-actions">' +
      (step > 1 ? btn('back','Back') : returning ? btn('home','Cancel','plain') : '') +
      btn('next',(step < 3 ? 'Continue' : returning ? 'Save settings' : 'Save & create a test') + icon('next'),'primary push') +
      '</div></section><aside class="re-aside">' + aside + '</aside></div>');
  }


  function pageField(key, label) {
    const p = page(editor[key]);
    return field(key,label,btn('pick-page', '<span>' + (p ? esc(p.title) + small(esc(p.url)) : 'Select a published page') + '</span><span aria-hidden="true">⌄</span>', 'select-page', 'id="re-' + key + '" data-key="' + key + '"'));
  }
  function targetField(key, label, placeholder, help = '') {
    return field(key,label,'<div class="re-inline">' + input(key,editor[key],placeholder,'maxlength="400" spellcheck="false"') +
      (key !== 'second' ? btn('picker',icon('cta') + ' Pick on page','','data-key="' + key + '"') : '') + '</div>',help);
  }
  function variantFields(t) {
    if (t.type === 'page') return pageField('alternate','B · Alternate page') +
      small('Assign the alternate template in the WordPress page editor. Use a published page on this domain. ' +
      '<a href="' + esc(c.newPage) + '" target="_blank" rel="noopener">Create a page ↗</a>') +
      note('Visitors assigned to B are redirected to its URL. Keep that page out of navigation and consider excluding it from search indexes.');
    if (t.type === 'form') return targetField('target','A · Original form or wrapper','#current-form') +
      targetField('second','B · Hidden wrapper selector','#form-b','Place the B form on the same page inside <code>&lt;div id="form-b" hidden&gt;…&lt;/div&gt;</code> or wrap its shortcode in <code>[ree_alternative id="form-b"]…[/ree_alternative]</code>. Keep form IDs distinct.');
    return targetField('target',t.type === 'cta' ? 'Button or link selector' : 'Text selector',t.type === 'cta' ? '#hero .button' : 'h1',
      'A uses the current page. Select one element with a single text label.') +
      field('text',t.type === 'cta' ? 'B · Button label' : 'B · Replacement wording',input('text',t.text,t.type === 'cta' ? 'Keep existing label' : 'Enter the new wording')) +
      (t.type === 'cta' ? field('href','B · Link destination (optional)',input('href',t.href,'/get-a-quote/'),'For links only. Leave blank to keep the current destination.') +
        '<div class="re-pair">' + field('bg','Background (optional)',input('bg',t.bg,'#153D50','maxlength="7"')) +
        field('color','Text colour (optional)',input('color',t.color,'#FFFFFF','maxlength="7"')) + '</div>' : '');
  }
  function goalFields(t) {
    switch (t.goal) {
      case 'cf7':
      case 'gravity': return field('goalTarget','Form IDs','<div class="re-inline">' + input('goalTarget',t.goalTarget,'12, 15') + btn('form-ids','Find form IDs') + '</div><div id="re-found" aria-live="polite"></div>',
        'Include the IDs for both versions, separated by commas. ' + (t.goal === 'cf7' ? 'Requires the AJAX mail-sent event.' : 'Requires an inline AJAX confirmation. Use a confirmation page goal for redirects.'));
      case 'thanks': return pageField('thanks','Confirmation page') + small('Counts the first visit after exposure, even if the visitor navigates away and returns within the assignment period.');
      case 'custom': return field('goalTarget','Browser event name',input('goalTarget',t.goalTarget,'lead_confirmed'),
        'Fire only on success on the tested page, for example <code>window.dispatchEvent(new Event("lead_confirmed"))</code>.');
      case 'submit': return t.type === 'form' ? note('Counts a submit attempt inside the visible version only. For confirmed leads, choose a confirmation page or success event.') : targetField('goalTarget','Form selector','form.contact','Counts the submit event before the server confirms success. For AJAX forms, prefer a confirmation page or success event.');
      default: return targetField('goalTarget','Click selector','.hero a','Use a selector present in both versions. Multiple matches are allowed.');
    }
  }
  async function findForms() {
    const box = $('#re-found');
    const t = {...editor};
    const pages = (t.type === 'page' ? [t.page, t.alternate] : [t.page]).map(page);
    if (pages.some(p => !p)) throw new Error('Choose the test page or pages first.');
    box.textContent = 'Checking the public HTML…';
    const found = new Set();
    for (const p of pages) {
      const r = await fetch(p.url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9000)});
      if (!r.ok) { box.textContent = 'Page unavailable. Enter the form IDs manually.'; return; }
      const doc = document.implementation.createHTMLDocument('');
      doc.documentElement.innerHTML = await r.text();
      const cf = t.goal === 'cf7';
      for (const el of doc.querySelectorAll(cf ? 'input[type=hidden][name="_wpcf7"]' : 'form[id^="gform_"]')) {
        const id = cf ? el.getAttribute('value') : el.id.slice(6);
        if (/^[1-9]\d*$/.test(id)) found.add(id);
      }
    }
    if (!box.isConnected) return;
    box.innerHTML = found.size ? small('Choose each form to include.') + [...found].map(id => btn('add-form','+ Form ' + id,'chip','data-key="' + id + '"')).join('') :
      small('No matching form IDs found in the public HTML. Enter the IDs manually if forms load dynamically.');
  }
  function edit(t) {
    editor = {...blank,...t};
    const e = editor;
    layout('<div class="re-heading">' + title(e.id ? 'Edit draft' : 'New experiment','Set up one change and one goal for this page.') + btn('home','Cancel','plain') + '</div>' +
      '<section class="re-panel"><h3>What are you testing?</h3><div class="re-types">' +
      Object.entries(types).map(([k,v]) => card('type',k,e.type,v[0],v[1],k)).join('') +
      '</div>' + field('name','Experiment name',input('name',e.name,'e.g. Mobile quote requests','maxlength="120"')) + '</section>' +
      '<div class="re-grid builder"><section class="re-panel"><h3>Versions</h3>' + pageField('page','A · Original page') + variantFields(e) +
      '<hr><h3>Conversion goal</h3>' + field('goal','Count a conversion when',option('goal',e.goal,goals)) + goalFields(e) +
      '</section><aside><section class="re-panel"><h3>Audience</h3>' + field('device','Include',option('device',e.device,devices),
        'Mobile is ' + esc(state.settings.width) + ' px and below.') +
      field('split','Traffic split','<div class="re-range"><span id="re-a">A · ' + (100-e.split) + '%</span><span id="re-b">B · ' + e.split + '%</span></div><input id="re-split" type="range" min="10" max="90" step="5" data-field="split" value="' + e.split + '">',
        'Each eligible browser stays in its version for up to 30 days.') +
      '<hr>' + btn('draft','Save & review ' + icon('next'),'primary wide') + small('No traffic changes until you start the test.') + '</section>' +
      '<div class="re-aside"><h4>Reporting</h4><p>' + esc(modes[state.settings.mode]) + ' · ' + esc(consents[state.settings.consent]) + '</p></div></aside></div>');
  }
  const n = v => Number(v).toLocaleString();
  const pct = value => value.toLocaleString(undefined,{maximumFractionDigits:2,minimumFractionDigits:1}) + '%';
  const rate = a => a[0] ? pct(100*a[1]/a[0]) : '—';
  const lift = (a,b) => !a[1] || !b[0] ? '—' : ((b[1]/b[0] > a[1]/a[0]) ? '+' : '') + pct(100 * ((b[1]/b[0])/(a[1]/a[0]) - 1));
  function results(t) {
    const {A:a,B:b} = t.totals;
    const max = Math.max(...[a,b].map(x => x[1]/(x[0] || 1))) || 1;
    const rows = [a,b].map((x,i) => '<tr><th><strong class="re-letter ' + (i ? 'b' : '') + '">' + (i ? 'B' : 'A') + '</strong>' + (i ? 'Variation' : 'Original') + '</th><td>' + n(x[0]) + '</td><td>' + n(x[1]) + '</td><td><b>' + rate(x) + '</b><div class="re-bar"><div style="width:' + (100*x[1]/(x[0] || 1)/max) + '%"></div></div></td><td>' + (i ? lift(a,b) : 'Baseline') + '</td></tr>').join('');
    let insight = 'Waiting for traffic in both versions. Rates are based on unique browser assignments.';
    if (a[0] && b[0]) {
      const wilson = ([total,hits]) => {
        const z = 1.96, p = hits / total, f = z*z / total;
        const center = (p + f/2)/(1+f), radius = z*Math.sqrt(p*(1-p)/total + f/(4*total))/(1+f);
        return [p,center-radius,center+radius];
      };
      const [pa,la,ua] = wilson(a), [pb,lb,ub] = wilson(b);
      const diff = pb-pa, lo = diff - Math.hypot(pb-lb,ua-pa), hi = diff + Math.hypot(ub-pb,pa-la);
      const pp = v => (v>0?'+':'') + (v*100).toFixed(2);
      insight = 'B − A is <b>' + pp(diff) + ' percentage points</b>. The approximate 95% interval runs from ' + pp(lo) + ' to ' + pp(hi) + ' points. ' +
        (lo <= 0 && hi >= 0 ? 'The data are consistent with no difference.' : 'Review at your planned stopping point. Repeated checks can overstate evidence.');
    }
    return '<div class="re-heading"><h3>Conversion rates</h3>' + btn('csv','Export CSV','link') + '</div><div class="re-table"><table><thead><tr><th>Version</th><th>Visitors</th><th>Conversions</th><th>Rate</th><th>Relative lift</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + note(insight);
  }
  function home() {
    selected = ''; editor = null;
    const items = state.tests;
    const live = items.filter(t => t.status === 'running').length;
    const cards = items.map(t => {
      const {A:a,B:b} = t.totals;
      return '<button type="button" class="re-test" data-do="detail" data-key="' + t.id + '"><span class="re-symbol">' + icon(t.type) + '</span><span class="re-name"><b>' + esc(t.name) + '</b>' +
        small(esc(page(t.page)?.title || 'Page unavailable') + ' · ' + devices[t.device]) + '</span>' + status(t) +
        '<span>' + small('Visitors') + n(a[0]+b[0]) + '</span><span>' + small('A rate') + rate(a) + '</span><span>' + small('B rate') + rate(b) + '</span>' + icon('next') + '</button>';
    }).join('');
    layout('<div class="re-heading">' + title('A/B tests',live + ' running · ' + esc(modes[state.settings.mode]) + (state.settings.measurement ? ' · ' + state.settings.measurement : '')) + btn('new',icon('plus') + ' New test','primary') + '</div>' +
      (cards || '<section class="re-panel re-empty">' + icon('chart') + '<h3>Start with one change</h3><p>Choose a page, test a variation and measure the result.</p>' + btn('new','Create a test','primary') + '</section>') +
      '<div class="re-actions">' + btn('refresh','Refresh results','link') + settingsLink('Reporting & consent','link push') + '</div>');
  }
  function detail(id) {
    selected = id; editor = null;
    const t = test();
    if (!t) return home();
    const draft = t.status === 'draft', live = t.status === 'running', paused = t.status === 'paused';
    let actions = draft ? btn('edit','Edit draft') + btn('start','Start test','primary') : live ? btn('pause','Pause test','primary') :
      paused ? btn('finish','Finish test') + btn('start','Resume test','primary') : '';
    const view = '<div class="re-actions">' + btn('preview',icon('eye') + ' Preview A','','data-key="A"') + btn('preview',icon('eye') + ' Preview B','','data-key="B"') + '</div>';
    const version = t.type === 'page' ? row('Page B',page(t.alternate)?.title || 'Unavailable') :
      row('A selector',t.target) + (t.second ? row('B wrapper',t.second) : '') + (t.text ? row('B wording',t.text) : '') +
      (t.href ? row('B link',t.href) : '') + (t.bg || t.color ? row('B colours',[t.bg,t.color].filter(Boolean).join(' / ')) : '');
    layout(btn('home','← All tests','link') +
      '<div class="re-heading"><div>' + status(t) + title(t.name) + '</div><div class="re-actions">' + actions + '</div></div>' +
      (draft ? '' : '<section class="re-panel">' + results(t) + '</section>') +
      '<div class="re-grid builder"><section class="re-panel"><h3>' + (draft ? 'Review both versions' : 'Test details') + '</h3>' +
      row('Test type',types[t.type][0]) + row('Page A',page(t.page)?.url || 'Unavailable') + version +
      row('Goal',goals[t.goal]) + row(t.goal === 'thanks' ? 'Destination' : 'Goal target',t.goalTarget || page(t.thanks)?.url || 'Unavailable') +
      view + small('Previews use your signed-in view. The plugin records no preview events. The public theme may differ.') +
      (t.status === 'finished' ? '' : '<hr><div class="re-heading"><h4>Public page check</h4>' + btn('recheck','Check again','link') + '</div><div id="re-health" aria-live="polite"></div>') +
      '</section><aside><section class="re-panel"><h3>Delivery</h3>' + row('Audience',devices[t.device]) + row('Split',(100-t.split) + '% A / ' + t.split + '% B') +
      row('Experiment ID',t.id) + (t.started ? row('Started',new Date(t.started*1000).toLocaleDateString()) : '') +
      (t.finished ? row('Finished',new Date(t.finished*1000).toLocaleDateString()) : '') +
      '<div class="re-actions">' + btn('duplicate','Duplicate','link') + (!live ? btn('delete','Delete','link danger push') : btn('refresh','Refresh','link push')) + '</div></section>' +
      '<div class="re-aside"><h4>' + (draft ? 'Before you launch' : 'Counting rules') + '</h4><p>' +
      (draft ? 'Check both previews at the target width. Clear page and CDN caches after starting, pausing or changing settings.' : 'Each browser counts once per assignment. A browser can convert once. Signed-in users are excluded.') + '</p></div></aside></div>');
    if (t.status !== 'finished') checkPages(t);
  }
  async function checkPages(t) {
    const host = $('#re-health');
    if (!host) return;
    const box = document.createElement('div');
    box.textContent = 'Checking pages as a signed-out visitor…';
    host.replaceChildren(box);
    const issues = new Set();
    const configs = [t.page, t.alternate, t.thanks].filter(Boolean);
    const route = url => {
      const u = new URL(url);
      return u.origin + u.pathname.replace(/\/+$/,'') + u.search;
    };
    await Promise.all(configs.map(async id => {
      const p = page(id);
      if (!p) { issues.add('A page is no longer public.'); return; }
      try {
        const r = await fetch(p.url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9000)});
        if (!r.ok || route(r.url) !== route(p.url)) {
          issues.add(p.title + ' redirects or is unavailable. Check the public URL.'); return;
        }
        const html = await r.text();
        const tagged = html.includes(t.id) && html.includes('reeConfig');
        if (t.status === 'running' && !tagged) issues.add(p.title + ' is missing the test script. Clear page and CDN caches and check again.');
        if (t.status === 'paused' && tagged) issues.add(p.title + ' still serves the test. Clear page and CDN caches.');
        if (t.status === 'paused') return;
        const markup = html.replace(/window\.reeConfig\s*=[^\n]+/g,'');
        if (state.settings.mode === 'gtag' && !markup.includes(state.settings.measurement)) issues.add('GA4 ID not visible on ' + p.title + '. Verify the existing tag after consent.');
        if (state.settings.mode === 'gtm' && !/GTM-[A-Z0-9]{4,}/.test(markup)) issues.add('GTM not visible on ' + p.title + '. Check the container after consent.');
        if (state.settings.mode === 'load' && /googletagmanager\.com\/(gtag\/js|gtm\.js)/.test(markup)) issues.add('An existing Google tag may already be installed on ' + p.title + '. Check for duplicate tags.');
        if (id === t.thanks) return;
        // This detached document does not execute theme scripts or submit forms.
        const doc = document.implementation.createHTMLDocument('');
        doc.documentElement.innerHTML = html;
        try {
          window.RedEarVariant.apply(doc,t,'B');
          window.RedEarVariant.goalNodes(doc,t);
        } catch (e) { issues.add(p.title + ' · ' + e.message); }
      } catch (_) { issues.add('Unable to fetch ' + p.title + '. Check the public page manually.'); }
    }));
    box.innerHTML = issues.size ? note([...issues].map(esc).join('<br>'),true) :
      note(icon('check') + ' ' + (t.status === 'paused' ? 'No active copy of this test found on the checked pages.' :
        'Public pages and selectors passed.' + (t.status === 'running' ? ' Test script found.' : '')));
    box.innerHTML += small('This checks the initial HTML. Preview dynamic content and confirm actual conversions separately.');
  }
  function modal(titleText, body, wide = false) {
    const dialog = document.createElement('dialog');
    dialog.className = 're-dialog' + (wide ? ' big' : '');
    dialog.setAttribute('aria-label',titleText);
    dialog.innerHTML = '<div class="re-dialog-head"><h3>' + esc(titleText) + '</h3>' + btn('close','Close ×','plain push') + '</div>' + body;
    root.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
    return dialog;
  }
  function pickPage(key) {
    pickingPage = key;
    const dlg = modal('Choose a page','<input type="search" id="re-search" aria-label="Search pages" placeholder="Search by title or post ID"><div class="re-list" aria-live="polite"></div>');
    const search = $('#re-search'), list = $('.re-list');
    let timer;
    async function find() {
      const q = search.value.trim();
      list.textContent = 'Searching…';
      try {
        const pages = await api('pages' + (c.api.includes('?') ? '&' : '?') + 'q=' + encodeURIComponent(q));
        if (!dlg.open || q !== search.value.trim()) return;
        pages.forEach(p => { state.pages[p.id] = p; });
        list.innerHTML = pages.map(p => btn('choose',esc(p.title) + small(esc(p.url)),'item','data-key="' + esc(p.id) + '"')).join('') || 'No published pages found.';
      } catch (e) { list.textContent = e.message; }
    }
    search.oninput = () => { clearTimeout(timer); timer = setTimeout(find,200); };
    search.focus(); find();
  }
  function selector(el) {
    const doc = el.ownerDocument;
    const unique = s => doc.querySelectorAll(s).length === 1;
    let path = '';
    while (el && el !== doc.body) {
      if (el.id && unique('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id) + (path ? ' ' + path : '');
      const tag = el.localName;
      let segment = tag;
      for (const cls of [...el.classList].filter(x => !/^(is-|has-|active|hover|focus)/.test(x)).slice(0,3)) {
        segment += '.' + CSS.escape(cls);
        const s = segment + (path ? ' ' + path : '');
        if (unique(s)) return s;
      }
      const peers = [...el.parentElement.children].filter(x => x.localName === tag);
      if (peers.length > 1) segment += ':nth-of-type(' + (peers.indexOf(el)+1) + ')';
      path = segment + (path ? ' ' + path : '');
      if (unique(path)) return path;
      el = el.parentElement;
    }
    return 'body ' + path;
  }
  function viewer(t, arm, key) {
    const p = page(arm === 'B' && t.type === 'page' ? t.alternate : t.page);
    if (!p || new URL(p.url).origin !== location.origin) throw new Error('Choose a published page on the same origin as this admin screen first.');
    const dlg = modal(key ? 'Select an element' : 'Version ' + arm + (arm === 'A' ? ' · Original' : ' · Variation'),
      '<div class="re-tools">' + btn('size','Mobile','', 'data-key="mobile"') + btn('size','Desktop','','data-key="desktop"') +
      '<span role="status" id="re-report">Opening page…</span></div><div class="re-screen"></div>',true);
    const screen = $('.re-screen',dlg), report = $('#re-report',dlg);
    function draw(device) {
      const frame = document.createElement('iframe');
      const width = device === 'mobile' ? Math.min(390,state.settings.width) : Math.max(1280,state.settings.width+1);
      frame.title = 'Preview of ' + p.title;
      frame.setAttribute('sandbox','allow-same-origin allow-scripts');
      frame.style.width = width + 'px';
      frame.style.height = '100%';
      frame.style.visibility = 'hidden';
      report.textContent = 'Opening page…';
      frame.onload = () => {
        if (!dlg.open || !frame.isConnected) return;
        try {
          const doc = frame.contentDocument;
          if (!doc || !doc.body || doc.location.origin !== location.origin || doc.location.pathname.replace(/\/+$/,'') !== new URL(p.url).pathname.replace(/\/+$/,'')) throw new Error('Preview blocked or redirected. Check the public URL and frame settings.');
          const bar = doc.getElementById('wpadminbar');
          if (bar) bar.style.display = 'none';
          doc.documentElement.style.setProperty('margin-top','0','important');
          doc.addEventListener('submit',e => {e.preventDefault(); e.stopImmediatePropagation();},true);
          let hovered, previous;
          function highlight(el) {
            if (hovered) hovered.style.outline = previous;
            hovered = el; previous = el.style.outline;
            el.style.outline = '3px solid #ef553f';
          }
          function candidate(target) {
            const targetGoal = key === 'goalTarget';
            if (targetGoal && t.goal === 'submit') return target.closest('form');
            if ((targetGoal && t.goal === 'click') || t.type === 'cta') return target.closest('a,button,input[type=submit],input[type=button],[role=button]') || target;
            if (t.type === 'form') return target.closest('form') || target;
            return target;
          }
          doc.addEventListener('click', e => {
            e.preventDefault(); e.stopImmediatePropagation();
            if (!key) return;
            const el = candidate(e.target);
            if (!el || el === doc.body || !doc.body.contains(el)) return;
            setTarget(key,selector(el));
            dlg.close(); edit(editor);
          },true);
          frame.style.visibility = 'visible';
          if (key) {
            report.textContent = 'Point at the page and click to use an element.';
            doc.addEventListener('mouseover', e => {
              const el = candidate(e.target);
              if (el && doc.body.contains(el) && el !== doc.body) {
                highlight(el); report.textContent = selector(el);
              }
            });
          } else {
            const el = window.RedEarVariant.apply(doc,t,arm);
            if (t.type !== 'page') {
              if (!window.RedEarVariant.visible(el)) throw new Error('Target hidden at this width. Try another device or selector.');
              el.scrollIntoView({block:'center'});
              highlight(el);
            }
            const goalsFound = window.RedEarVariant.goalNodes(doc,t);
            if (goalsFound.length && !goalsFound.some(window.RedEarVariant.visible)) throw new Error('The goal matches only hidden elements at this width.');
            report.textContent = width + ' px · ' + (t.type === 'page' ? 'Page loaded' : 'Target found') +
              (goalsFound.length ? ' · ' + goalsFound.length + ' goal match(es)' : ' · Verify the goal separately');
          }
        } catch (error) { report.textContent = error.message; }
      };
      frame.src = p.url;
      screen.replaceChildren(frame);
    }
    preview = draw;
    draw(t.device === 'mobile' ? 'mobile' : 'desktop');
  }
  function setTarget(key, value) {
    if (key === 'target' && editor.type === 'cta' && editor.goal === 'click' && (!editor.goalTarget || editor.goalTarget === editor.target)) {
      editor.goalTarget = value;
      if ($('#re-goalTarget')) $('#re-goalTarget').value = value;
    }
    editor[key] = value;
  }
  function afterSetup() {
    step = 0;
    notice = 'Settings saved. Clear any page and CDN caches after settings changes.';
    if (!state.tests.length) edit({...blank,type:'cta'}); else home();
  }
  async function save(action, id, data) {
    if (busy) return;
    busy = true; root.setAttribute('aria-busy','true');
    try {
      state = await api('save',{action,revision:state.revision,id:id||'',data});
      if (action === 'settings') {
        if (!step && c.boxPage) {
          settings = {...state.settings};
          notice = 'Consent box saved. Clear the page and CDN caches to show the new settings.';
          boxEditor();
          return;
        }
        if (c.settingsPage || c.boxPage) {
          location.replace(c.dashboard + '#settings-saved');
          return;
        }
        afterSetup();
      } else if (action === 'delete') {
        notice = 'Experiment deleted.'; home();
      } else {
        notice = {draft:'Draft saved. Preview A and B before starting.',duplicate:'Created a new draft with fresh counts.',start:'Test running. Clear page and CDN caches now, then verify a signed-out visit.',pause:'Test paused. Clear page and CDN caches to remove cached variations.',finish:'Test finished. The totals are saved and individual records have been removed.'}[action];
        detail(state.changed);
      }
      navigate();
    } finally { busy = false; root.removeAttribute('aria-busy'); }
  }
  function exportResults(t) {
    const rows = [['experiment_id','variant','visitors','conversions','conversion_rate_percent']];
    for (const arm of ['A','B']) {
      const [users,goals] = t.totals[arm];
      rows.push([t.id,arm,users,goals,users?(goals*100/users).toFixed(4):'']);
    }
    const url = URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv'}));
    const a = document.createElement('a');
    a.href = url; a.download = 'experiment-' + t.id + '.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  root.addEventListener('input', e => {
    const el = e.target, field = el.dataset.field;
    if (el.dataset.hex || el.dataset.picker) {
      setColor(el.dataset.hex || el.dataset.picker,el.value,!!el.dataset.hex);
      return;
    }
    if (el.dataset.box) {
      boxDraft[el.dataset.box] = el.value;
      if (el.dataset.box === 'theme') { showColors(); renderBoxPreview(true); return; }
      renderBoxPreview(el.dataset.box === 'reopen' ? false :
        ['heading','message','privacy','allow','decline'].includes(el.dataset.box) ? true : previewOpen);
      return;
    }
    if (!field || el.type === 'radio' || el.tagName === 'SELECT') return;
    if (step) settings[field] = el.value;
    else if (editor) {
      setTarget(field,el.value);
      if (field === 'split') {
        $('#re-a').textContent = 'A · ' + (100-el.value) + '%';
        $('#re-b').textContent = 'B · ' + el.value + '%';
      }
    }
  });
  root.addEventListener('change', e => {
    const el = e.target, key = el.dataset.field;
    if (!key || !(el.type === 'radio' || el.tagName === 'SELECT')) return;
    if (step) { settings[key] = el.value; wizard(); }
    else if (editor) {
      editor[key] = el.value;
      if (key === 'type') {
        const form = el.value === 'form';
        Object.assign(editor,{target:'',second:form?'#form-b':'',text:'',href:'',bg:'',color:'',goal:form ? 'thanks' : 'click',goalTarget:'',device:form?'mobile':'all'});
      }
      if (key === 'goal') editor.goalTarget = el.value === 'click' && editor.type === 'cta' ? editor.target :
        el.value === 'submit' && editor.type === 'form' ? 'form' : '';
      edit(editor);
    }
    $('[data-field="' + key + '"]:checked,select[data-field="' + key + '"]')?.focus({preventScroll:true});
  });
  root.addEventListener('click', async e => {
    const el = e.target.closest('[data-do]');
    if (!el || busy) return;
    const action = el.dataset.do, key = el.dataset.key;
    if ($('#re-error')) $('#re-error').hidden = true;
    try {
      switch (action) {
        case 'home':
          if (c.boxPage || c.settingsPage) { location.assign(c.dashboard); break; }
          step = 0; home(); navigate(); break;
        case 'box-edit': boxEditor(); break;
        case 'box-reset': boxEditor(true); break;
        case 'box-colours':
          $('#re-theme').scrollIntoView({block:'center'});
          $('#re-theme').focus({preventScroll:true}); break;
        case 'customize':
        case 'use-theme':
          $('#re-theme').value = boxDraft.theme = 'custom';
          boxDraft.colors = {...autoColors};
          showColors(); renderBoxPreview(true); break;
        case 'fix-contrast':
          boxDraft.colors = branding.readable(boxDraft.colors);
          showColors(); renderBoxPreview(previewOpen); break;
        case 'palette': togglePalette(el,key); break;
        case 'swatch': {
          setColor(key,el.dataset.value);
          const trigger = $('[data-do="palette"][data-key="' + key + '"]');
          togglePalette(trigger,key); trigger.focus({preventScroll:true}); break;
        }
        case 'policy':
          $('#re-privacy').value = boxDraft.privacy = c.privacy;
          renderBoxPreview(true); break;
        case 'box-back': wizard(); navigate(); break;
        case 'box-save': {
          const box = checkBox();
          if (step) { settings.box = box; wizard(); navigate(); }
          else await save('settings','',{...settings,box});
          break;
        }
        case 'scan': detect(false); break;
        case 'use-id': settings.mode = 'gtag'; settings.measurement = el.dataset.value; wizard(); break;
        case 'next':
          if (!settings.mode) throw new Error('Choose a reporting option.');
          settings.measurement = settings.measurement.trim().toUpperCase();
          if (['gtag','load'].includes(settings.mode) && !/^G-[A-Z0-9]{4,20}$/.test(settings.measurement)) throw new Error('Enter the G- measurement ID of the web stream.');
          if (step === 2 && (!/^\d+$/.test(settings.width) || settings.width < 320 || settings.width > 1600)) throw new Error('Choose a breakpoint from 320 to 1600 pixels.');
          if (step === 3) await save('settings','',settings);
          else { step++; wizard(); navigate(); }
          break;
        case 'back': step--; wizard(); navigate(); break;
        case 'new': edit(blank); navigate(); break;
        case 'edit': edit(test()); navigate(); break;
        case 'pick-page': pickPage(key); break;
        case 'choose': editor[pickingPage] = key; $('dialog').close(); edit(editor); break;
        case 'close': el.closest('dialog').close(); break;
        case 'picker': viewer(editor,'A',key); break;
        case 'form-ids': await findForms(); break;
        case 'add-form':
          editor.goalTarget = [...new Set([...editor.goalTarget.split(',').map(s=>s.trim()).filter(Boolean),key])].join(', ');
          $('#re-goalTarget').value = editor.goalTarget;
          break;
        case 'preview': viewer(test(),key); break;
        case 'size': preview(key); break;
        case 'draft':
          for (const k of ['target','second','goalTarget']) {
            if (editor[k] && !(k === 'goalTarget' && !['submit','click'].includes(editor.goal))) {
              try { document.createDocumentFragment().querySelector(editor[k]); }
              catch (_) { throw new Error('Check the CSS selector “' + editor[k] + '”.'); }
            }
          }
          await save(action,editor.id,editor); break;
        case 'detail': detail(key); navigate(); break;
        case 'refresh': await refresh(); break;
        case 'csv': exportResults(test()); break;
        case 'recheck': checkPages(test()); break;
        case 'duplicate': await save(action,selected); break;
        case 'delete':
        case 'finish':
        case 'pause':
        case 'start': {
          const message = {start:'Start sending eligible visitors to these versions? Check both previews first. Clear all page caches afterwards.',pause:'Pause the test and stop counting new events?',finish:'Finish permanently? Only aggregate results will be kept. You cannot resume a finished test.',delete:'Permanently delete this test and all results?'}[action];
          if (window.confirm(message)) await save(action,selected);
          break;
        }
      }
    } catch (err) { fail(err); }
  });
  async function refresh() {
    state = await api('state');
    if (c.settingsPage || !state.settings || state.settings.origin !== c.home || new URL(location.href).searchParams.get('setup') === '1') beginSettings();
    else if (c.boxPage) { settings = {...state.settings}; boxEditor(); }
    else if (location.hash === '#settings-saved') {
      history.replaceState(null, '', c.dashboard);
      afterSetup();
    }
    else if (selected) detail(selected);
    else home();
  }
  refresh().catch(fail);
})();
