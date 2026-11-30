import test from 'node:test';
import assert from 'node:assert/strict';
import '../dist/supply.js';
import {createWorld,joinWorld,applyAction,advanceSeason,prepareSupply,publicState,TOPOLOGY} from '../src/engine.mjs';
const S=globalThis.ConquestSupply;
const map=Array.from({length:5},(_,id)=>({name:'Land '+id,terrain:'Plains',neighbors:[id-1,id+1].filter(n=>n>=0&&n<5)}));
const land=()=>['a','a','b','a','a'].map(owner=>({owner,farm:0,foodStock:0}));
test('encircled pockets cannot use food from richer disconnected friendly land or enemy land',()=>{
 const p=land();p[3].foodStock=10000;p[2].foodStock=10000;
 assert.equal(S.at(p,map,'a',0).stock,0);assert.equal(S.spend(p,map,'a',0,3),false);assert.equal(p[3].foodStock,10000);
 const armies=[{id:1,name:'One',province:0,troops:1000},{id:2,name:'Two',province:1,troops:500},{id:3,name:'Safe',province:4,troops:1000}];
 const losses=S.settle(p,map,'a',armies);assert.deepEqual(armies.map(a=>a.troops),[240,120,1000]);assert.equal(losses.length,2);assert(armies[0].troops+armies[1].troops<=36*10);assert.equal(S.at(p,map,'a',0).stock,0);assert(S.at(p,map,'a',4).stock>9000);assert.equal(p[2].foodStock,10000);
});
test('cutting and reconnecting a corridor changes supply access without moving stocks',()=>{
 const p=land();p[2].owner='a';p[4].foodStock=100;assert.equal(S.at(p,map,'a',0).stock,100);
 p[2].owner='b';assert.equal(S.at(p,map,'a',0).stock,0);assert.equal(p[4].foodStock,100);
 p[2].owner='a';assert(S.spend(p,map,'a',0,15));assert.equal(S.at(p,map,'a',4).stock,85);
});
test('local stores and farms feed only their own connected pocket; zero supply can wipe out armies',()=>{
 const p=land();p[0].farm=1;const armies=[{id:1,name:'Farms',province:0,troops:700},{id:2,name:'No land',province:2,troops:100}];S.settle(p,map,'a',armies);assert.equal(armies[0].troops,610);assert.equal(armies[1].troops,0);
 const small=[{id:1,province:0,troops:1},{id:2,province:0,troops:2},{id:3,province:0,troops:997}];p[0].farm=0;S.settle(p,map,'a',small);assert.equal(small.reduce((n,a)=>n+a.troops,0),360);assert(small.every(a=>a.troops>=0));
});
test('legacy reserves migrate once and remain local through save/reload and further cuts',()=>{
 const p=land(),account={food:151};delete p[0].foodStock;S.ensure(p,'a',account);assert.equal(account.food,151);const restored=JSON.parse(JSON.stringify({p,account}));S.ensure(restored.p,'a',restored.account);assert.equal(restored.account.food,151);
 restored.p[1].owner='b';const removed=restored.p[1].foodStock;S.ensure(restored.p,'a',restored.account);assert.equal(restored.account.food,151-removed);const again=restored.account.food;S.ensure(restored.p,'a',restored.account);assert.equal(restored.account.food,again);
});
for(const mode of ['classic','established-empires'])test(`${mode}: server applies local starvation and rejects global-food marching`,()=>{
 const w=createWorld('ABCDEFGH',mode);for(let i=0;i<(mode==='classic'?2:3);i++)joinWorld(w,'Realm '+i,'account'+i);applyAction(w,'p1','start');
 // Keep only one encircled province and a separate, wealthy friendly province.
 const home=w.players[0].capital,far=TOPOLOGY.find(p=>p.id!==home&&!TOPOLOGY[home].neighbors.includes(p.id)).id;
 for(const p of w.provinces){p.owner='p2';p.foodStock=0;}w.provinces[home].owner='p1';w.provinces[far].owner='p1';w.provinces[far].foodStock=10000;
 const a=w.armies.find(a=>a.owner==='p1');w.armies=w.armies.filter(b=>b.owner==='p1');a.province=home;a.troops=1000;prepareSupply(w);
 const target=TOPOLOGY[home].neighbors[0];assert.throws(()=>applyAction(w,'p1','march',{armyId:a.id,target}),/connected territory/);assert.equal(w.provinces[far].foodStock,10000);
 advanceSeason(w);const food=(TOPOLOGY[home].terrain==='Farmland'?35:20)-2;assert.equal(a.troops,food*10);assert.equal(w.provinces[home].foodStock,0);assert(w.provinces[far].foodStock>=10000);
 const view=publicState(w,'p1');assert(!Object.hasOwn(view.provinces[target],'foodStock'));assert(Object.hasOwn(view.provinces[home],'foodStock'));
});
