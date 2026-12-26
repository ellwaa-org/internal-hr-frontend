const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const jwt = (seconds) => 'header.' + Buffer.from(JSON.stringify({exp:Date.now()/1000+seconds})).toString('base64url') + '.signature';
const storage = () => { const data=new Map(); return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)} };
const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
function client(fetch, store=storage(), locks) {
  const exports={};
  class ApiError extends Error { constructor(message,status){super(message);this.status=status} }
  const source=fs.readFileSync('src/lib/api.ts','utf8').replaceAll('import.meta.env','({})');
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
    exports, fetch, localStorage:store, navigator:{locks}, atob, crypto:globalThis.crypto, Response, Headers, FormData, URLSearchParams, console,
    require(name) {
      if(name==='./errors')return {ApiError,translateErrorMessage:m=>m};
      if(name==='./toast')return {notify:{error(){}}};
      if(name==='./schemas')return {};
      return require(name);
    },
  });
  return {...exports,store};
}
function session(c){c.setToken(jwt(-60));c.setRefreshToken('refresh-1')}
test('expired JSON and attachment calls share one renewal and rotate tokens',async()=>{
  let refreshes=0;const fresh=jwt(3600);
  const c=client(async(url,init)=>{if(url.endsWith('/auth/refresh')){refreshes++;await new Promise(r=>setTimeout(r,5));return json({accessToken:fresh,refreshToken:'refresh-2'})}assert.equal(init.headers.Authorization,'Bearer '+fresh);return json({ok:true})});
  session(c);await Promise.all([c.request('/auth/me',{},c.getToken()),c.fetchBlob('/policies/files/file',c.getToken())]);assert.equal(refreshes,1);assert.equal(c.getRefreshToken(),'refresh-2');
});
test('temporary refresh outage preserves credentials and reports retryable failure',async()=>{
  const c=client(async()=>json({},503));session(c);
  await assert.rejects(c.request('/auth/me',{},c.getToken()),e=>e.status===503);assert.equal(c.getRefreshToken(),'refresh-1');assert.ok(c.getToken());
});
test('revoked refresh credentials still require login',async()=>{
  const c=client(async()=>json({},401));session(c);await assert.rejects(c.request('/auth/me',{},c.getToken()),e=>e.status===401);assert.equal(c.getRefreshToken(),null);
});
test('a delayed renewal cannot restore a session after sign-out',async()=>{
  let finish;const c=client(()=>new Promise(r=>finish=r));session(c);const pending=c.refreshSession();c.clearToken();finish(json({accessToken:jwt(3600),refreshToken:'refresh-2'}));await pending;assert.equal(c.getToken(),null);assert.equal(c.getRefreshToken(),null);
});
test('two tabs serialize rotating refresh tokens',async()=>{
  let queue=Promise.resolve(),refreshes=0;
  const locks={request(_name,fn){const next=queue.then(fn);queue=next.catch(()=>{});return next}};
  const shared=storage(),fresh=jwt(3600);
  const fetch=async()=>{refreshes++;await new Promise(r=>setTimeout(r,5));return json({accessToken:fresh,refreshToken:'refresh-2'})};
  const a=client(fetch,shared,locks),b=client(fetch,shared,locks);session(a);
  const results=await Promise.all([a.refreshSession(),b.refreshSession()]);assert.equal(refreshes,1);assert.deepEqual(results,[fresh,fresh]);
});
test('failed login never renews or removes the existing session',async()=>{
  let calls=0;const c=client(async(url)=>{calls++;assert.equal(url,'/api/auth/login');return json({},401)});session(c);await assert.rejects(c.request('/auth/login',{method:'POST'}),e=>e.status===401);assert.equal(calls,1);assert.equal(c.getRefreshToken(),'refresh-1');
});
test('file download retries with a renewed token after a 401',async()=>{
  let files=0,refreshes=0;const fresh=jwt(3600);
  const c=client(async(url,init)=>{if(url.endsWith('/auth/refresh')){refreshes++;return json({accessToken:fresh,refreshToken:'refresh-2'})}files++;return files===1?json({},401):new Response('file')});c.setToken(jwt(3600));c.setRefreshToken('refresh-1');
  assert.equal(await(await c.fetchBlob('/policies/files/file',c.getToken())).text(),'file');assert.equal(files,2);assert.equal(refreshes,1);
});
