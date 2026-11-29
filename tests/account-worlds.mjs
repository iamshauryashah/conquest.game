import assert from 'node:assert/strict';
import {worker,makeEnvironment} from './worker-harness.mjs';
const env=makeEnvironment(),nativeFetch=globalThis.fetch;
let calls=0;
globalThis.fetch=async(url,options)=>{assert.equal(url,'https://auth.shauryaswebsites.com/api/me');calls++;const cookie=options.headers.Cookie;return Response.json(cookie==='session=alice'?{id:'alice'}:cookie==='session=bob'?{id:'bob'}:null);};
const code='ABCDEFGH',token='a'.repeat(64),other='b'.repeat(64);
async function req(path,method='GET',data,headers={}){const r=await worker.fetch(new Request('https://conquest.shauryaswebsites.com'+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...headers},body:data?JSON.stringify(data):undefined}),env);return{status:r.status,data:await r.json()};}
try{
 const base='/api/worlds/'+code;
 const created=await req(base+'/create','POST',{name:'North'},{Authorization:'Bearer '+token});assert.equal(created.status,201);
 await req(base+'/join','POST',{name:'South'},{Authorization:'Bearer '+other});
 assert.equal((await req('/api/account/worlds')).status,401);
 assert.equal((await req('/api/account/worlds','GET',null,{Cookie:'session=expired'})).status,401);
 // Forged identity headers never authenticate or claim a kingdom.
 assert.equal((await req(base,'GET',null,{'X-Verified-Account':'alice'})).status,401);
 assert.equal((await req(base+'/save','POST',{}, {Authorization:'Bearer '+token,'X-Verified-Account':'alice'})).status,401);
 const alice={Cookie:'session=alice'},bob={Cookie:'session=bob'};
 assert.equal((await req(base+'/save','POST',{}, {...alice,Authorization:'Bearer '+other+'0'})).status,401);
 for(let i=0;i<2;i++)assert.equal((await req(base+'/save','POST',{}, {...alice,Authorization:'Bearer '+token})).status,200);
 assert.deepEqual((await req('/api/account/worlds','GET',null,alice)).data.worlds,[{code,name:'North'}]);
 assert.deepEqual((await req('/api/account/worlds','GET',null,bob)).data.worlds,[]);
 assert.equal((await req(base+'/save','POST',{}, {...bob,Authorization:'Bearer '+token})).status,409);
 assert.equal((await req(base+'/save','POST',{}, {...alice,Authorization:'Bearer '+other})).status,409);
 const resumed=await req(base,'GET',null,{...alice,'X-Conquest-Account':'1'});assert.equal(resumed.data.you,created.data.you);assert(!JSON.stringify(resumed.data).includes('accountId'));
 assert.equal((await req(base,'GET',null,{...bob,'X-Conquest-Account':'1'})).status,401);
 // Recovered account can command its kingdom with no key, after DO reconstruction.
 const started=await req(base+'/action','POST',{action:'start',args:{},revision:resumed.data.revision,requestId:'account-start-12345'},{...alice,'X-Conquest-Account':'1'});assert.equal(started.data.phase,'playing');
 assert.equal((await req('/api/account/worlds','GET',null,{...alice,Origin:'https://evil.example'})).status,403);

 // Device keys no longer bypass account ownership after a kingdom is attached.
 assert.equal((await req(base,'GET',null,{Authorization:'Bearer '+token})).status,401);
 assert.equal((await req(base+'/join','POST',{name:'Stolen'},{Authorization:'Bearer '+token})).status,401);
 const autoCode='JKLMNPQR',autoBase='/api/worlds/'+autoCode,accountHeaders={...bob,'X-Conquest-Account':'1',Authorization:'Bearer '+'c'.repeat(64)};
 const auto=await req(autoBase+'/create','POST',{name:'Automatic'},accountHeaders);assert.equal(auto.status,201);assert.equal(auto.data.accountSaved,true);
 assert.deepEqual((await req('/api/account/worlds','GET',null,bob)).data.worlds,[{code:autoCode,name:'Automatic'}]);
 // The same account joins again on a new device without making another kingdom.
 const again=await req(autoBase+'/join','POST',{name:'Other name'},{...accountHeaders,Authorization:'Bearer '+'d'.repeat(64)});
 assert.equal(again.data.you,auto.data.you);assert.equal(again.data.players.length,1);
 assert.equal((await req(autoBase,'GET',null,{'X-Conquest-Account':'1',Cookie:'session=expired'})).status,401);
 assert(calls>0);console.log('PASS: account saves, idempotent claims, cross-device resume and commands, isolation, expired login, forged headers and CSRF.');
}finally{globalThis.fetch=nativeFetch;}
