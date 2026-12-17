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
async function admin(previous,boxPage) {
 const win=new JSDOM('<body><div id="ree-app"></div></body>',{url:url+'wp-admin/admin.php',runScripts:'outside-only'}).window;
 const d=win.document,query=s=>d.querySelector(s);
 let last=null;
 win.reeConfig={boxPage,api:url+'api/',dashboard:url+'main',boxUrl:url+'settings',home:url,site:'Demo',logo:'/demo.png',version:'1.2.0'};
 win.AbortSignal=AbortSignal;win.scrollTo=()=>{};win.HTMLElement.prototype.scrollIntoView=()=>{};
 win.fetch=async (path,req)=>{if(path===url)return {ok:true,text:async()=>''};if(req?.body)last=JSON.parse(req.body);
 return {ok:true,json:async()=>({settings:last?.data??previous,revision:'rev',tests:[],pages:[]})};};
 win.eval(source('prompt'));win.eval(source('admin'));await tick();
 const click=async action=>{const node=query('[data-do="'+action+'"]');assert(node,action);node.click();await tick();};
 const field=(k,v)=>{const el=query('[data-box="'+k+'"]');el.value=v;el.dispatchEvent(new win.Event('input',{bubbles:true}));};
 return {query,click,field,last:()=>last,win};
}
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
