// Exercise the production relay and the actual .gs file entirely offline.
// Only Google-provided services and the network boundary are replaced.
import { readFileSync } from 'node:fs';
import { createHmac, randomUUID, webcrypto } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const script = readFileSync(new URL('../sheets/Soundcheck.gs',import.meta.url),'utf8');
const server = ts.transpileModule(readFileSync(new URL('../src/soundcheck/server.ts',import.meta.url),'utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText;
class Tab {
  constructor(name,id) { this.name = name; this.id = id; this.rows = []; }
  getName() { return this.name; }
  getSheetId() { return this.id; }
  setFrozenRows() {} setFrozenColumns() {} setRowHeight() {} setColumnWidth() {} hideColumns() {} setTabColor() {}
  appendRow(row) { this.rows.push(Array.from(row)); }
  getLastRow() { return this.rows.length; }
  getRange(r,c,n=1,m=1) {
    if (typeof r === 'string') return {setNumberFormat(){}};
    const rows=this.rows;
    return {
      setBackground(){return this},setFontColor(){return this},setFontWeight(){return this},setVerticalAlignment(){return this},
      setValues(matrix){
        if (matrix.length !== n || matrix.some(row=>row.length !== m)) throw Error('Bad size');
        matrix.forEach((row,i)=>row.forEach((v,j)=>{ (rows[r-1+i]??=[])[c-1+j]=v; }));
        return this;
      },
      getValues(){return rows.slice(r-1,r-1+n).map(row=>row.slice(c-1,c-1+m))},
      setValue(value){return this.setValues([[value]])},
      createTextFinder(key){
        return {matchEntireCell(){return this},findNext(){
          const index=rows.slice(r-1,r-1+n).findIndex(row=>row[c-1]===key);
          return index<0 ? null : {getRow:()=>r+index};
        }};
      }
    };
  }
}
export function simulator(origin='https://demo.test') {
  const tabs = new Map(), props = {}, calls = [], statuses={busy:false,locked:false,failFlush:false};
  const book = {
    getId:()=> 'local-only',
    getSheetByName:name=>tabs.get(name),
    insertSheet(name){const sheet=new Tab(name,tabs.size+1);tabs.set(name,sheet);return sheet;},
    setActiveSheet(){}
  };
  const env = {
    SpreadsheetApp:{
      getActiveSpreadsheet:()=>book, getUi:()=>({alert(){}}),
      openById(id){if(id!=='local-only')throw Error('Unknown file');return book;},
      flush(){if(statuses.failFlush) throw Error('Interrupted');}
    },
    LockService:{getScriptLock:()=>({
      tryLock(){if(statuses.busy || statuses.locked)return false;statuses.locked=true;return true},
      releaseLock(){statuses.locked=false}
    })},
    PropertiesService:{getScriptProperties:()=>({
      getProperties:()=>({...props}),getProperty:key=>props[key],setProperties:obj=>Object.assign(props,obj)
    })},
    Utilities:{getUuid:randomUUID,Charset:{UTF_8:'utf8'},
      computeHmacSha256Signature:(message,key)=>new Int8Array(createHmac('sha256',key).update(message).digest())},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:value=>({setMimeType:()=>JSON.parse(value)})}
  };
  runInNewContext(script,env);
  env.setupSoundcheck();
  const post = raw=>env.doPost({postData:{contents:raw}});
  const endpoint='https://script.google.com/macros/s/LOCAL_SIMULATION/exec';
  const replies=new Map();
  async function intercept(url,init) {
    calls.push({url:String(url),init});
    if(statuses.offline) throw Error('Offline');
    if(String(url)===endpoint && init.method==='POST'){
      const result = post(init.body);
      const location='https://script.googleusercontent.com/macros/echo?key='+randomUUID();
      replies.set(location,result);
      return new Response(null,{status:302,headers:{Location:statuses.redirect || location}});
    }
    if(replies.has(String(url)) && !init.body){
      const result=replies.get(String(url));
      replies.delete(String(url));
      return Response.json(result);
    }
    throw Error('Unexpected network request');
  }
  const modules = {exports:{},crypto:webcrypto, TextEncoder,TextDecoder,URL,Response,AbortController,
    setTimeout,clearTimeout,fetch:intercept};
  runInNewContext(server,modules);
  const config={origin,webAppUrl:endpoint,secret:props.secret,experiments:{
    'kayak-button-v1':'click','kayak-headline-v1':'click','kayak-form-v1':'submit','confirmed-v1':'custom'
  }};
  const create=modules.exports.createSheetsHandler;
  return {post,config,create,handle:create(config),calls,statuses,setup:env.setupSoundcheck,
    results:tabs.get('Soundcheck results').rows,log:tabs.get('Soundcheck log').rows};
}
