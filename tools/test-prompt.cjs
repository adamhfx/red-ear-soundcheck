const {JSDOM}=require('jsdom');
const fs=require('node:fs'), assert=require('node:assert/strict'), test=require('node:test');
const folder=__dirname+'/../redear-experiments/assets/';
const url='https://soundcheck.test/';
const source=key=>fs.readFileSync(folder+key+'.js','utf8');
const tick=()=>new Promise(r=>setImmediate(r));
const custom={heading:'Your privacy',message:'A custom message with an &.\nMore info.',theme:'dark',position:'right',privacy:'https://example.test/privacy/',decline:'No thanks',allow:'Yes please',reopen:'My choice',days:12};
const settings={mode:'local',width:767,consent:'prompt',origin:url,measurement:''};
const visitor=async (s={},choice)=> {
  const win=new JSDOM('<body><p class="sample">original</p><a class="cta"></a></body>',{url,runScripts:'outside-only'}).window;
  const doc=win.document, get=()=>doc.querySelector('#ree-consent'), events=[];
  win.reeConfig={store:'ree:test:',settings:{...settings,...s},tests:[{page:url,type:'copy',id:'xtest',target:'.sample',goalTarget:'.cta',goal:'click',device:'all',split:50,text:'B'}]};
  win.matchMedia=()=>({matches:false});
  win.fetch=async (_,cfg)=>{events.push(JSON.parse(cfg.body).event);return {ok:true};};
  win.RedEarVariant={apply:()=>doc.querySelector('.sample'),visible:()=>true};
  if(choice)win.localStorage.setItem('ree:test:choice',JSON.stringify(choice));
  if(!s.consent||s.consent==='prompt')win.eval(source('prompt'));
  win.eval(source('visitor')); await tick();
  return {win,doc,get,events,button:i=>get().querySelectorAll('button')[i],choice:()=>JSON.parse(win.localStorage.getItem('ree:test:choice'))};
};
test('upgraded visitor gets both defaults and existing choices remain valid',async()=>{
 const v=await visitor();assert.equal(v.choice(),null);assert.deepEqual(v.events,[]);
 assert(!v.get().textContent.includes('Google'));assert.equal(v.button(0).textContent,'Decline');assert.equal(v.button(1).textContent,'Allow');
 v.button(0).click();assert.equal(v.choice().allow,false);assert(Math.abs(v.choice().until-Date.now()-180*86400000)<5000);assert.equal(v.button(0).textContent,'Test preferences');
 const saved=await visitor({box:custom},v.choice());assert.equal(saved.button(0).textContent,'My choice');assert.deepEqual(saved.events,[]);
 const expired=await visitor({box:custom},{allow:true,until:Date.now()-100});assert.equal(expired.button(0).textContent,'No thanks');assert.deepEqual(expired.events,[]);
});
test('configured message, choice expiry, opt-in then revoke, no early measurement',async()=>{
 const v=await visitor({box:custom});assert.equal(v.get().dataset.position,'right');assert.equal(v.get().dataset.theme,'dark');assert.equal(v.get().querySelector('a').href,custom.privacy);
 assert.equal(v.get().querySelector('p').textContent,custom.message);assert.equal(v.get().querySelector('strong').textContent,custom.heading);assert.equal(v.button(1).textContent,'Yes please');assert.equal(v.win.localStorage.length,0);
 v.button(1).focus();v.button(1).click();await tick();assert.deepEqual(v.events,['view']);assert.equal(v.doc.activeElement,v.button(0));assert.equal(v.choice().allow,true);assert(Math.abs(v.choice().until-Date.now()-12*86400000)<5000);
 v.button(0).click();v.button(0).click();assert.equal(v.choice().allow,false);assert.equal(v.win.localStorage.getItem('ree:test:xtest'),null);
 v.doc.querySelector('.cta').click();await tick();assert.deepEqual(v.events,['view']);
});
test('integrations stay independent of prompt and escape unsafe URLs', async()=>{
 for(const consent of ['wp','bridge']){const v=await visitor({consent,box:custom});assert.equal(v.get(),null);assert.equal(v.win.localStorage.length,0);assert.deepEqual(v.events,[]);}
 const v=await visitor({mode:'gtm',box:{heading:'<img>',privacy:'javascript:alert(1)'}});assert.equal(v.get().querySelector('img,a'),null);assert(v.get().textContent.includes('Google Analytics'));
});
async function admin(previous,boxPage,palette,settingsPage=false,fragment='') {
 const win=new JSDOM('<body><div id="ree-app"></div></body>',{url:url+'wp-admin/admin.php'+fragment,runScripts:'outside-only'}).window;
 const d=win.document,query=s=>d.querySelector(s);
 let last=null;
 win.reeConfig={boxPage,settingsPage,palette,api:url+'api/',dashboard:url+'main',boxUrl:url+'consent',settingsUrl:url+'settings',home:url,site:'Demo',logo:'/demo.png',version:'1.3.2'};
 win.AbortSignal=AbortSignal;win.scrollTo=()=>{};win.HTMLElement.prototype.scrollIntoView=()=>{};
 win.fetch=async (path,req)=>{if(path===url)return {ok:true,text:async()=>''};if(req?.body)last=JSON.parse(req.body);
 return {ok:true,json:async()=>({settings:last?.data??previous,revision:'rev',tests:[],pages:[]})};};
 win.eval(source('prompt'));win.eval(source('admin'));await tick();
 const click=async action=>{const node=query('[data-do="'+action+'"]');assert(node,action);node.click();await tick();};
 const field=(k,v)=>{const el=query('[data-box="'+k+'"]');el.value=v;el.dispatchEvent(new win.Event('input',{bubbles:true}));};
 return {query,click,field,last:()=>last,win};
}
test('Settings opens the existing configuration without writing and the dashboard shortcuts use its URL',async()=>{
 const prior={...settings,mode:'gtag',measurement:'G-TEST001',width:820,box:custom};
 for (const isBox of [false,true]) {
  const a=await admin(prior,isBox);
  assert.equal(a.query('nav a[href="'+url+'settings"]').textContent.trim(),'Settings');
  if (!isBox) assert.equal(a.query('a.push').href,url+'settings');
 }
 const a=await admin(prior,false,null,true);
 assert.equal(a.query('h2').textContent,'Site settings');
 assert.equal(a.query('#re-measurement').value,prior.measurement);
 assert.equal(a.query('.re-actions [data-do=home]').textContent,'Cancel');
 await a.click('next');assert.equal(a.query('#re-width').value,'820');
 assert(a.query('[name=consent][value=prompt]').checked);
 await a.click('box-edit');assert.equal(a.query('#re-heading').value,custom.heading);
 await a.click('box-back');await a.click('next');
 assert.match(a.query('[data-do=next]').textContent,/Save settings/);assert.equal(a.last(),null);
});
test('Tests, Consent Box and every Settings step share the sidebar order and header layout',async()=>{
 const dashboard=await admin(settings,false);
 const links=Array.from(dashboard.query('nav').children);
 assert.deepEqual(links.map(el=>el.textContent.trim()),['Tests','Consent Box','Settings']);
 assert.deepEqual(links.map(el=>el.href||el.dataset.do),['home',url+'consent',url+'settings']);
 const header=dashboard.query('.re-top').outerHTML;
 const check=a=>{
  assert.equal(a.query('.re-top').outerHTML,header);
  assert(a.query('#ree-app > .re-heading h2'));
 };
 check(await admin(settings,true));
 const wizard=await admin(settings,false,null,true);
 check(wizard);await wizard.click('next');check(wizard);
 await wizard.click('box-edit');check(wizard);
 await wizard.click('box-back');await wizard.click('next');check(wizard);
 const first=await admin(null,false);
 assert(first.query('.re-top .re-brand'));assert(!first.query('nav'));
});
test('returning from Settings shows a one-time confirmation and keeps the first-test workflow',async()=>{
 const a=await admin(settings,false,null,false,'#settings-saved');
 assert.match(a.query('.re-note').textContent,/Settings saved/);
 assert.equal(a.win.location.href,url+'main');
 assert.equal(a.query('h2').textContent,'New experiment');assert.equal(a.last(),null);
});
test('dedicated editor updates live, reset only changes draft, no preview storage, settings saved',async()=>{
 const a=await admin(settings,true);await a.click('box-reset');
 for(const [key,value] of Object.entries(custom))a.field(key,value);
 a.field('heading',custom.heading);
 assert.equal(a.query('#ree-consent strong').textContent,custom.heading);
 a.query('#ree-consent button').click();assert.equal(a.query('#ree-consent button').textContent,custom.reopen);a.query('#ree-consent button').click();
 assert.equal(a.win.localStorage.length,0);assert.equal(a.last(),null);
 a.field('days','500');await a.click('box-save');assert.equal(a.last(),null);assert.match(a.query('#re-error').textContent,/180/);
 a.field('days',12);await a.click('box-save');assert.deepEqual(a.last().data,{...settings,box:{...custom,days:'12'}});assert(a.query('[data-box="message"]'));
 await a.click('box-reset');assert.equal(a.query('[data-box="heading"]').value,'');assert.equal(a.last().data.box.heading,custom.heading);
});
test('wizard can cancel a draft then retain custom settings across review and save',async()=>{
 const a=await admin(null,false);a.query('[name=mode][value=local]').click();await a.click('next');
 await a.click('box-edit');a.field('heading','Discarded');await a.click('box-back');await a.click('box-edit');assert.equal(a.query('#re-heading').value,'');
 a.field('heading','Ready');await a.click('box-save');assert.equal(a.last(),null);await a.click('next');await a.click('next');
 assert.equal(a.last().data.box.heading,'Ready');assert.equal(a.last().data.consent,'prompt');
});
test('editing an inactive prompt keeps the existing consent provider and analytics',async()=>{
 const prior={...settings,consent:'bridge',mode:'gtag',measurement:'G-TEST001',width:820};
 const a=await admin(prior,true);assert(a.query('.re-warn'));await a.click('box-save');
 const {box,...rest}=a.last().data;assert.deepEqual(rest,prior);
});
const colors={paper:'#fefefe',text:'#162438',allowBg:'#ffee58',allowText:'#ffffff',
  declineBg:'#075f59',declineText:'#ffffff',reopenBg:'#335577',reopenText:'#ffffff'};
const palette={colors,swatches:[{name:'Violet',hex:'#512da8'}]};
test('theme mode corrects contrast and sends no snapshot of the palette when saved',async()=>{
 const a=await admin(settings,true,palette);a.field('theme','auto');
 assert.equal(a.query('#ree-consent button:last-child').style.getPropertyValue('--ree-label'),'#000000');
 assert.equal(a.query('#ree-consent button').style.getPropertyValue('--ree-label'),'#ffffff');
 await a.click('box-save');assert.equal(a.last().data.box.theme,'auto');assert(!a.last().data.box.colors);
});
test('custom picker, swatches, invalid values, contrast fix and saved preview',async()=>{
 const a=await admin(settings,true,palette);a.field('theme','auto');await a.click('customize');
 const input=(s,value)=>{const el=a.query(s);el.value=value;el.dispatchEvent(new a.win.Event('input',{bubbles:true}));};
 await a.click('palette');await a.click('swatch');
 assert.equal(a.query('[data-hex=paper]').value,'#512da8');
 input('[data-picker=allowBg]','#112233');input('[data-hex=allowText]','112233');
 assert(!a.query('#re-contrast').hidden);await a.click('fix-contrast');
 assert(a.query('#re-contrast').hidden);assert.equal(a.query('[data-hex=allowText]').value,'#ffffff');
 input('[data-hex=text]','invalid');await a.click('box-save');assert.equal(a.last(),null);
 input('[data-hex=text]','ffffff');input('[data-hex=reopenBg]','#007766');
 assert.equal(a.query('#ree-consent button').style.getPropertyValue('--ree-fill'),'#007766');
 await a.click('box-save');const saved=a.last().data.box;
 assert.equal(saved.colors.paper,'#512da8');assert.equal(saved.colors.allowBg,'#112233');
 const v=await visitor({box:saved});
 assert.equal(v.get().style.getPropertyValue('--ree-paper'),'#512da8');
 assert.equal(v.button(1).style.getPropertyValue('--ree-fill'),'#112233');
 assert.equal(v.button(0).style.getPropertyValue('--ree-fill'),'#075f59');
 v.button(0).click();assert.equal(v.button(0).style.getPropertyValue('--ree-fill'),'#007766');
 assert.deepEqual(v.events,[]);
});
test('new installations can follow the theme without opening the box editor',async()=>{
 const a=await admin(null,false,palette);a.query('[name=mode][value=local]').click();
 await a.click('next');await a.click('next');await a.click('next');
 assert.equal(a.last().data.box.theme,'auto');assert(!a.last().data.box.colors);
});
