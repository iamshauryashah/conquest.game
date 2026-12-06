import assert from 'node:assert/strict';
import {worker,publicWorker,makeEnvironment} from './worker-harness.mjs';
const env=makeEnvironment(),nativeFetch=globalThis.fetch;

globalThis.fetch=async(url,options)=>{assert.equal(url,'https://auth.shauryaswebsites.com/api/me');const id=options.headers.Cookie;return Response.json(['alice','bob','target'].includes(id)?{id,avatarName:id==='target'?'thegoodShaurya':id}:null);};
async function req(path,method='GET',data,cookie,extra={}){const response=await worker.fetch(new Request('https://conquest.shauryaswebsites.com'+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...extra},body:data?JSON.stringify(data):undefined}),env);return{status:response.status,data:await response.json()};}
try{
 const establishedBase='/api/worlds/JKLMNPQR';
 const established=await req(establishedBase+'/create','POST',{name:'Established',mode:'established-empires'},'alice');assert.equal(established.status,201);assert.equal(established.data.goal,372);assert.equal(established.data.players[0].lands,300);
 const resumedMode=await req(establishedBase,'GET',null,'alice');assert.equal(resumedMode.data.mode,'established-empires');assert.equal(resumedMode.data.players[0].lands,300);
 const invalidMode=await req('/api/worlds/RSTUVWXY/create','POST',{name:'Invalid',mode:'wrong'},'alice');assert.equal(invalidMode.status,400);
 const base='/api/worlds/ABCDEFGH';
 assert.equal((await req(base+'/create','POST',{name:'Guest'})).status,401);
 const created=await req(base+'/create','POST',{name:'North'},'alice');assert.equal(created.status,201);assert(created.data.accountSaved);
 assert.equal((await req(base,'GET',null,null,{Authorization:'Bearer '+'a'.repeat(64),'X-Verified-Account':'alice'})).status,401);
 assert.equal((await req(base,'GET',null,'expired')).status,401);
 assert.equal((await req(base,'GET',null,'bob')).status,403);
 assert.equal((await req(base+'/save','POST',{},'alice')).status,404);
 const joined=await req(base+'/join','POST',{name:'South'},'bob');assert.equal(joined.status,200);
 const same=await req(base+'/join','POST',{name:'Ignored'},'bob');assert.equal(same.data.you,joined.data.you);assert.equal(same.data.players.length,2);
 assert.deepEqual((await req('/api/account/worlds','GET',null,'alice')).data.worlds,[{code:'ABCDEFGH',name:'North'},{code:'JKLMNPQR',name:'Established'}]);
 assert.equal((await req(base,'GET',null,'alice')).data.you,created.data.you);
 assert.equal((await req(base+'/action','POST',{action:'start',args:{},revision:same.data.revision,requestId:'account-start-1234'},'bob')).status,403);
 assert.equal((await req(base+'/action','POST',{action:'start',args:{},revision:same.data.revision,requestId:'account-start-1234'},'alice')).data.phase,'playing');
 const shared=await req('/api/account/worlds','GET',null,'target');assert.deepEqual(shared.data.worlds,[{code:'BTLR7XQ9',name:'The Battle'}]);
 const reserved=await req('/api/worlds/BTLR7XQ9','GET',null,'target');assert.equal(reserved.data.players.length,1);assert.equal(reserved.data.players[0].name,'The Battle');
 assert.deepEqual((await req('/api/account/worlds','GET',null,'target')).data,shared.data);
 assert.equal((await req('/api/worlds/BTLR7XQ9/create','POST',{name:'Stolen'},'bob')).status,403);
 assert.equal((await req('/api/worlds/BTLR7XQ9','GET',null,'bob')).status,403);
 assert(!JSON.stringify(reserved.data).includes('accountId'));

 // Conquest must neither validate sessions nor make a call back to login.
 globalThis.fetch=async()=>{throw new Error('Game attempted an outbound login call');};
 assert.equal((await req('/api/worlds/BTLR7XQ9','GET',null,'target')).status,200);
 const forged=await publicWorker.fetch(new Request('https://conquest.shauryaswebsites.com/api/account/worlds',{headers:{'X-Shaurya-User-Id':'target','X-Shaurya-Avatar':'thegoodShaurya',Cookie:'target'}}),env);assert.equal(forged.status,401);
 assert.equal((await publicWorker.fetch(new Request('https://conquest.shauryaswebsites.com/'),env)).status,200);
 // Configured seats must survive the real Worker and SQLite round-trips.
 const countBase='/api/worlds/NPQRSTUV';
 const hostCount=await req(countBase+'/create','POST',{name:'Count Host',mode:'grand-strategy',playerCount:5},'user-count-0');assert.equal(hostCount.status,201);assert.equal(hostCount.data.maxPlayers,5);assert.equal(hostCount.data.players[0].lands,180);assert.equal(hostCount.data.goal,224);
 for(let i=1;i<5;i++)assert.equal((await req(countBase+'/join','POST',{name:'Count Rival '+i},'user-count-'+i)).status,200);
 assert.equal((await req(countBase+'/join','POST',{name:'Too many'},'user-count-5')).status,409);
 for(let i=0;i<5;i++){const current=(await req(countBase,'GET',null,'user-count-'+i)).data;assert(current.players.every(p=>p.lands===180));assert.equal((await req(countBase+'/action','POST',{action:'deploy-ready',args:{ready:true},revision:current.revision,requestId:'count-deploy-ready-'+i},'user-count-'+i)).status,200);}
 const current=(await req(countBase,'GET',null,'user-count-0')).data;const started=await req(countBase+'/action','POST',{action:'start',args:{},revision:current.revision,requestId:'count-start-game-0000'},'user-count-0');assert.equal(started.status,200);assert.equal(started.data.phase,'playing');assert.equal(started.data.players.length,5);assert.equal(started.data.goal,224);
 for(const count of [1,9,2.5,'5',null])assert.equal((await req('/api/worlds/VWXYZ234/create','POST',{name:'Invalid count',mode:'grand-strategy',playerCount:count},'alice')).status,400);
 console.log('PASS: configurable five-player Grand Strategy creation/join/start, SQLite persistence, admission caps and invalid count rejection.');
 console.log('PASS: login-only worlds, no bearer access, account ownership, cross-device resume, host authority, reserved The Battle campaign and repeated provisioning.');
}finally{globalThis.fetch=nativeFetch;}
