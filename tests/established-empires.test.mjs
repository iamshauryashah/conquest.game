import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,joinWorld,applyAction,advanceSeason,publicState,TOPOLOGY,GameError} from '../src/engine.mjs';
const count=(w,id)=>w.provinces.filter(p=>p.owner===id).length;
function setup(){const w=createWorld('ABCDEFGH','established-empires');for(let i=0;i<3;i++)joinWorld(w,'Empire '+i,'account'+i);return w;}
test('exactly three equal connected empires cover all 900 provinces without AI kingdoms',()=>{
 const w=setup();assert.equal(new Set(w.provinces.map(p=>p.owner)).size,3);
 for(const p of w.players){assert.equal(count(w,p.id),300);const lands=w.provinces.flatMap((s,i)=>s.owner===p.id?[i]:[]),seen=new Set([p.capital]),q=[p.capital];for(const i of q)for(const n of TOPOLOGY[i].neighbors)if(w.provinces[n].owner===p.id&&!seen.has(n)){seen.add(n);q.push(n);}assert.equal(seen.size,300);assert.equal(w.provinces[p.capital].owner,p.id);assert(w.armies.filter(a=>a.owner===p.id).every(a=>w.provinces[a.province].owner===p.id));}
 assert.throws(()=>joinWorld(w,'Fourth','fourth'),e=>e instanceof GameError&&e.status===409);assert.equal(joinWorld(w,'Ignored','account0').id,'p1');
});
test('host must wait for all three accounts; no starting win at 300 or win at 371',()=>{
 const w=createWorld('ABCDEFGH','established-empires');joinWorld(w,'West','a');assert.throws(()=>applyAction(w,'p1','start'));joinWorld(w,'Middle','b');assert.throws(()=>applyAction(w,'p1','start'));joinWorld(w,'East','c');assert.throws(()=>applyAction(w,'p2','start'));applyAction(w,'p1','start');
 for(const p of w.players)applyAction(w,p.id,'ready',{ready:true});assert.equal(w.turn,1);assert.equal(w.phase,'playing');assert.equal(w.winner,null);
 const acquired=w.provinces.flatMap((p,i)=>p.owner==='p2'?[i]:[]).slice(0,71);for(const i of acquired)w.provinces[i].owner='p1';advanceSeason(w);assert.equal(count(w,'p1'),371);assert.equal(w.phase,'playing');
 let from,target;for(let i=0;i<w.provinces.length;i++)if(w.provinces[i].owner==='p1'){const n=TOPOLOGY[i].neighbors.find(n=>w.provinces[n].owner!=='p1');if(n!==undefined){from=i;target=n;break;}}
 const army=w.armies.find(a=>a.owner==='p1');army.province=from;army.troops=50000;army.moves=3;w.players[0].food=50000;w.provinces[target].garrison=0;
 applyAction(w,'p1','march',{armyId:army.id,target});assert.equal(count(w,'p1'),372);assert.equal(w.phase,'finished');assert.equal(w.winner,'p1');
});
test('mode and goal survive persistence; Classic and older worlds retain the existing rules',()=>{
 const w=JSON.parse(JSON.stringify(setup())),snap=publicState(w,'p1');assert.equal(snap.mode,'established-empires');assert.equal(snap.goal,372);assert.equal(snap.minPlayers,3);assert.equal(snap.maxPlayers,3);assert.equal(snap.players[0].lands,300);
 const classic=createWorld('ABCDEFGH');joinWorld(classic,'Classic','a');assert.equal(count(classic,'p1'),2);assert.equal(publicState(classic,'p1').goal,72);delete classic.mode;assert.equal(publicState(classic,'p1').mode,'classic');
 for(const mode of ['invalid',null,{},'__proto__'])assert.throws(()=>createWorld('ABCDEFGH',mode),GameError);
});

test('new empires get equal developed settlements, distinct supplied armies and usable reserves',()=>{
 const w=setup();assert.equal(w.armies.length,9);assert.equal(new Set(w.armies.map(a=>a.id)).size,9);
 for(const p of w.players){
  const lands=w.provinces.filter(s=>s.owner===p.id),armies=w.armies.filter(a=>a.owner===p.id);
  assert.equal(p.gold,1200);assert.equal(p.food,2000);assert.equal(lands.reduce((n,s)=>n+s.foodStock,0),2000);
  assert.equal(lands.filter(s=>s.farm===1).length,6);assert.equal(lands.reduce((n,s)=>n+s.farm,0),6);
  assert.equal(lands.filter(s=>s.market===1).length,6);assert.equal(lands.reduce((n,s)=>n+s.market,0),6);
  assert.equal(armies.length,3);assert.equal(new Set(armies.map(a=>a.province)).size,3);assert.equal(new Set(armies.map(a=>a.color)).size,3);
  assert(armies.every(a=>a.troops===150&&a.moves===3&&w.provinces[a.province].owner===p.id));
  assert.equal(armies[0].province,p.capital);assert.deepEqual(armies.map(a=>a.name),['Royal Army','Army 1','Army 2']);
  assert(armies.slice(1).every(a=>TOPOLOGY[a.province].neighbors.some(n=>w.provinces[n].owner!==p.id)));
  const region=globalThis.ConquestSupply.at(w.provinces,TOPOLOGY,p.id,p.capital,armies);assert.equal(region.provinces.length,300);assert.equal(region.stock,2000);assert.equal(region.troops,450);assert.equal(region.atRisk,0);
 }
 applyAction(w,'p1','start');const harvests=w.players.map(p=>globalThis.ConquestSupply.at(w.provinces,TOPOLOGY,p.id,p.capital,w.armies.filter(a=>a.owner===p.id)).harvest);
 advanceSeason(w);for(const [i,p]of w.players.entries()){assert.equal(p.gold,1200+300*26+6*20);assert.equal(p.food,2000+harvests[i]-300*2-225);assert(w.armies.filter(a=>a.owner===p.id).every(a=>a.troops===150));}
});
test('saved starting packages persist, rejoining never replenishes them, and older lobbies stay unchanged',()=>{
 const w=JSON.parse(JSON.stringify(setup()));applyAction(w,'p1','start');applyAction(w,'p1','reinforce',{armyId:w.armies[0].id,province:w.players[0].capital});
 const before=JSON.stringify(w);joinWorld(w,'Ignored name','account0');assert.equal(JSON.stringify(w),before);assert.deepEqual(publicState(w,'p1').startPackage,{farms:6,markets:6,armies:3,troopsPerArmy:150,gold:1200,food:2000});
 const old=createWorld('ABCDEFGH','established-empires');delete old.startPackage;
 for(let i=0;i<3;i++)joinWorld(old,'Old Empire '+i,'old-'+i);
 for(const p of old.players){assert.equal(p.gold,180);assert.equal(p.food,150);const armies=old.armies.filter(a=>a.owner===p.id);assert.equal(armies.length,1);assert.equal(armies[0].troops,90);}
 assert(old.provinces.every(s=>s.farm===0&&s.market===0));assert.equal(publicState(old,'p1').startPackage,null);
 const classic=createWorld('ABCDEFGH');joinWorld(classic,'Classic','classic');assert.equal(classic.players[0].gold,180);assert.equal(classic.players[0].food,150);assert.equal(classic.armies.length,1);assert.equal(classic.armies[0].troops,90);assert(classic.provinces.every(s=>!s.farm&&!s.market));
});

test('pie sectors all reach the center and outer realm, with two rival borders apiece',()=>{
 const w=setup(),cx=TOPOLOGY.reduce((n,p)=>n+p.x,0)/900,cy=TOPOLOGY.reduce((n,p)=>n+p.y,0)/900;
 assert.equal(w.empireLayout,'radial-v1');
 for(const player of w.players){
  const lands=TOPOLOGY.filter(p=>w.provinces[p.id].owner===player.id);
  const rivals=new Set(lands.flatMap(p=>p.neighbors.map(n=>w.provinces[n].owner)).filter(id=>id!==player.id));
  assert.deepEqual([...rivals].sort(),w.players.filter(p=>p.id!==player.id).map(p=>p.id).sort());
  assert(lands.some(p=>Math.hypot(p.x-cx,p.y-cy)<100),'Each empire meets near the map center');
  assert(lands.some(p=>Math.hypot(p.x-cx,p.y-cy)>1000),'Each empire extends to the outer realm');
  assert(Math.hypot(TOPOLOGY[player.capital].x-cx,TOPOLOGY[player.capital].y-cy)>400,'No capital is trapped in the center');
 }
});
test('older partially joined lobbies retain strip borders when the remaining players join',()=>{
 let w=createWorld('ABCDEFGH','established-empires');delete w.empireLayout;
 joinWorld(w,'Existing','account0');const original=w.provinces.flatMap((p,i)=>p.owner==='p1'?[i]:[]);
 w=JSON.parse(JSON.stringify(w));joinWorld(w,'Second','account1');joinWorld(w,'Third','account2');
 assert.deepEqual(w.provinces.flatMap((p,i)=>p.owner==='p1'?[i]:[]),original);
 for(const p of w.players)assert.equal(count(w,p.id),300);
 const before=JSON.stringify(w);joinWorld(w,'Ignored','account0');assert.equal(JSON.stringify(w),before);
 const restored=JSON.parse(JSON.stringify(setup()));assert.equal(restored.empireLayout,'radial-v1');const borders=restored.provinces.map(p=>p.owner);joinWorld(restored,'Ignored','account1');assert.deepEqual(restored.provinces.map(p=>p.owner),borders);
});
