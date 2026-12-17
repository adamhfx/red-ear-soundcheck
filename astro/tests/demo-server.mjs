// Local-only sandbox. No account, secrets, or connection to Google.
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { simulator } from './sheets-simulator.mjs';

const host='127.0.0.1', port=4341, origin='http://'+host+':'+port;
const sheets=simulator(origin);
const files=new Map();
for (const path of ['','form/','headline/']) {
  const html=readFileSync('dist/'+path+'index.html','utf8');
  if(!html.includes('data-sheets="yes"')) throw Error('Run npm run demo:sheets to build the local simulation.');
  files.set('/'+path,['text/html; charset=utf-8',html]);
}
files.set('/soundcheck.png',['image/png',readFileSync('dist/soundcheck.png')]);
for(const asset of readdirSync('dist/_astro')) {
  if(!/\.(js|css)$/.test(asset)) continue;
  files.set('/_astro/'+asset,[asset.endsWith('js')?'text/javascript':'text/css',readFileSync('dist/_astro/'+asset)]);
}
const server=http.createServer(async(req,res)=>{
  function send(status,type,body) {
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(body);
  }
  try {
    if(req.headers.host!==host+':'+port)return send(403,'text/plain');
    const path=req.url.split('?')[0];
    if(path==='/api/soundcheck' && req.method==='POST'){
      const body=[];
      let len=0;
      for await(const part of req) {
        len+=part.length;
        if(len>1024)return send(413,'text/plain');
        body.push(part);
      }
      const result=await sheets.handle(new Request(origin+path,{
        method:'POST',headers:req.headers,body:Buffer.concat(body)
      }));
      return send(result.status,'text/plain');
    }
    if(req.method==='GET' && path.startsWith('/simulator/')){
      const id=path.slice('/simulator/'.length);
      if(!Object.hasOwn(sheets.config.experiments,id))return send(404,'text/plain');
      const summary=sheets.results.find(row=>row[1]===id)?.slice(3) || null;
      const log=sheets.log.filter(row=>row[1]===id).slice(-10).reverse().map(row=>row.slice(2,6));
      return send(200,'application/json',JSON.stringify({summary,log}));
    }
    if(req.method==='GET' && files.has(path))return send(200,...files.get(path));
    send(404,'text/plain');
  } catch { send(500,'text/plain'); }
});
server.listen(port,host,()=>console.log('Soundcheck • local Sheets simulator at '+origin+'/'));
