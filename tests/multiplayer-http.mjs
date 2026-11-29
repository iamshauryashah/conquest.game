// Run against `npm run dev` (a local Cloudflare Worker, never the production host).
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
const base=process.env.CONQUEST_TEST_URL||'http://127.0.0.1:4173';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw new Error('Integration tests require a local Worker.');
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',code=Array.from(randomBytes(8),n=>alphabet[n%32]).join('');
const ids=[0,1,2].map(()=>({token:randomBytes(32).toString('hex')}));
async function request(index,kind='',body=null,extra={}){const response=await fetch(base+'/api/worlds/'+code+(kind?'/'+kind:''),{method:body?'POST':'GET',headers:{'Content-Type':'application/json','Authorization':'Bearer '+ids[index].token,...extra},body:body?JSON.stringify(body):null});const data=response.status===304?null:await response.json();return{status:response.status,data};}
let r=await request(0,'create',{name:'North Crown'});assert.equal(r.status,201);ids[0].id=r.data.you;
assert.equal((await request(0,'create',{name:'North Crown'})).data.you,ids[0].id);
assert.equal((await request(1,'create',{name:'Other'})).status,409);
const joins=await Promise.all([request(1,'join',{name:'Silver Crown'}),request(2,'join',{name:'Golden Crown'})]);joins.forEach((r,i)=>{assert.equal(r.status,200);ids[i+1].id=r.data.you;});
let snapshot=(await request(0)).data;assert.equal(snapshot.players.length,3);assert(!JSON.stringify(snapshot).includes(ids[0].token));assert(!JSON.stringify(snapshot).includes('tokenHash'));
assert.equal((await request(0,'',null,{'If-None-Match':String(snapshot.revision)})).status,304);
const packet=(action,args,revision=snapshot.revision)=>({action,args,revision,requestId:randomUUID()});
r=await request(1,'action',packet('start',{}));assert.equal(r.status,403);
r=await request(0,'action',packet('start',{}));assert.equal(r.status,200);snapshot=r.data;assert.equal(snapshot.phase,'playing');
assert.equal((await request(1,'join',{name:'ignored'})).data.you,ids[1].id);
const own=snapshot.armies.find(a=>a.owner===ids[0].id),other=snapshot.armies.find(a=>a.owner===ids[1].id);
assert.equal((await request(0,'action',packet('rename',{armyId:other.id,name:'Stolen'}))).status,403);
// An acknowledged or unacknowledged order can be retried without a second charge.
const purchase=packet('reinforce',{armyId:own.id,province:own.province});
r=await request(0,'action',purchase);assert.equal(r.status,200);const paidGold=r.data.gold;assert.equal(paidGold,130);snapshot=r.data;
r=await request(0,'action',purchase);assert.equal(r.status,200);assert.equal(r.data.gold,paidGold);assert.equal(r.data.armies.find(a=>a.id===own.id).troops,120);
assert.equal((await request(0,'action',{...purchase,args:{armyId:own.id,province:19}})).status,409);
// Racing commands cannot overwrite one another. The losing revision returns the current world.
const renameA=packet('rename',{armyId:own.id,name:'North Guard'}),renameB=packet('rename',{armyId:other.id,name:'Silver Guard'});
const race=await Promise.all([request(0,'action',renameA),request(1,'action',renameB)]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);assert(race.find(r=>r.status===409).data.state);
snapshot=(await request(0)).data;
for(let i=0;i<ids.length;i++){r=await request(i,'action',packet('ready',{ready:true}));assert.equal(r.status,200);snapshot=(await request(0)).data;if(i<ids.length-1)assert.equal(snapshot.turn,0);}
assert.equal(snapshot.turn,1);assert(snapshot.players.every(p=>!p.ready));assert(snapshot.armies.every(a=>a.moves===3));
const recover=(await request(1)).data;assert.equal(recover.you,ids[1].id);assert.equal(recover.turn,1);assert(recover.gold>180);
assert.equal((await request(0,'action',packet('raise',{province:own.province}),{Origin:'https://untrusted.example'})).status,403);
assert.equal((await request(0,'action',{huge:'x'.repeat(9000)})).status,413);
const bad=await fetch(base+'/api/worlds/'+code,{headers:{Authorization:'Bearer '+randomBytes(32).toString('hex')}});assert.equal(bad.status,401);
console.log('PASS: real Worker/SQLite worlds, concurrent joins, private identities, host controls, server ownership, idempotent orders, racing revisions, shared season, recovery, origin/body limits and authentication.');
