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
