import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,joinWorld,applyAction,advanceSeason,publicState,TOPOLOGY,defense} from '../src/engine.mjs';
import {strategy,economy} from '../src/strategy.mjs';
function lobby(mode='grand-strategy'){const w=createWorld('ABCDEFGH',mode);for(let i=0;i<3;i++)joinWorld(w,'Realm '+i,'a'+i);return w;}
function setup(){const w=lobby();for(const p of w.players)applyAction(w,p.id,'deploy-ready',{ready:true});applyAction(w,'p1','start');return w;}
function conserved(w){for(const a of w.armies){assert.equal(Object.values(a.units).reduce((n,v)=>n+v,0),a.troops);assert(Object.values(a.units).every(n=>Number.isInteger(n)&&n>=0));assert(a.moves>=0);assert(a.morale>=20&&a.morale<=100);}}
test('owned starting armies can be placed freely only in the lobby; advanced start requires every confirmation',()=>{
 for(const mode of ['classic','established-empires','grand-strategy']){
  const w=lobby(mode),a=w.armies[0],other=w.armies.find(b=>b.owner==='p2'),target=w.provinces.findIndex((p,i)=>p.owner==='p1'&&i!==a.province),before=[w.players[0].gold,w.players[0].food,a.troops,a.moves];
  assert.throws(()=>applyAction(w,'p1','deploy',{armyId:other.id,province:target}));assert.throws(()=>applyAction(w,'p1','deploy',{armyId:a.id,province:other.province}));
  applyAction(w,'p1','deploy-ready',{ready:true});applyAction(w,'p1','deploy',{armyId:a.id,province:target});assert.equal(w.players[0].deploymentReady,false);assert.equal(a.province,target);assert.deepEqual([w.players[0].gold,w.players[0].food,a.troops,a.moves],before);
  const restored=JSON.parse(JSON.stringify(w));assert.equal(publicState(restored,'p1').armies[0].province,target);
  if(mode==='grand-strategy')assert.throws(()=>applyAction(w,'p1','start'),/confirm/);
  for(const p of w.players)applyAction(w,p.id,'deploy-ready',{ready:true});applyAction(w,'p1','start');assert.throws(()=>applyAction(w,'p1','deploy',{armyId:a.id,province:target}));
 }
});
test('mixed types persist through typed recruiting, ordinary reinforcement, split, merge and starvation',()=>{
 const w=setup(),a=w.armies[0],p=w.players[0];assert.deepEqual(a.units,{infantry:80,archers:40,cavalry:20,siege:10});
 applyAction(w,p.id,'recruit',{armyId:a.id,type:'cavalry'});assert.equal(a.units.cavalry,50);assert.equal(p.gold,1090);
 applyAction(w,p.id,'reinforce',{armyId:a.id,province:a.province});assert.equal(a.units.infantry,110);conserved(w);
 const before={...a.units};applyAction(w,p.id,'split',{armyId:a.id,count:70});const b=w.armies.at(-1);for(const t of Object.keys(before))assert.equal(a.units[t]+b.units[t],before[t]);conserved(w);
 applyAction(w,p.id,'merge',{armyId:a.id});assert.deepEqual(a.units,before);conserved(w);
 const local=w.provinces[a.province];w.provinces.forEach(s=>{s.foodStock=0;if(s.owner===p.id)s.owner='free';});local.owner=p.id;local.farm=0;a.troops=10000;a.units={infantry:4000,archers:3000,cavalry:2000,siege:1000};advanceSeason(w);conserved(w);assert(a.troops<10000);
});
test('formation, terrain, morale, fatigue, experience and warfare all change actual battle power',()=>{
 const a={troops:100,units:{infantry:0,archers:0,cavalry:100,siege:0},morale:100,fatigue:0,experience:0,formation:'balanced'};
 assert(strategy.power(a,'Plains')>strategy.power(a,'Mountains'));
 const base=strategy.power(a,'Plains');assert(strategy.power({...a,morale:40},'Plains')<base);assert(strategy.power({...a,fatigue:60},'Plains')<base);assert(strategy.power({...a,experience:2},'Plains')>base);assert(strategy.power(a,'Plains',0,2)>base);
 assert(strategy.power({...a,formation:'assault'},'Plains')>base);assert(strategy.power({...a,formation:'shield'},'Plains',0,0,true)>base);
 const w=setup(),army=w.armies[0],p=w.players[0],target=TOPOLOGY[army.province].neighbors[0];applyAction(w,p.id,'formation',{armyId:army.id,formation:'shield'});applyAction(w,p.id,'rest',{armyId:army.id});assert.equal(army.moves,0);assert.throws(()=>applyAction(w,p.id,'formation',{armyId:army.id,formation:'assault'}));assert.throws(()=>applyAction(w,'p2','recruit',{armyId:army.id,type:'siege'}));conserved(w);
});
test('research takes two seasons; tax policy changes income and high unrest triggers rebellions',()=>{
 const w=setup(),p=w.players[0];applyAction(w,p.id,'research',{branch:'commerce'});assert.equal(p.gold,950);assert.throws(()=>applyAction(w,p.id,'research',{branch:'warfare'}));
 advanceSeason(w);assert.equal(p.strategy.project.remaining,1);advanceSeason(w);assert.equal(p.strategy.tech.commerce,1);assert.equal(p.strategy.project,null);
 const normal=economy(w,p).gross;applyAction(w,p.id,'tax',{level:'high'});assert(economy(w,p).gross>normal);p.strategy.unrest=75;const lands=w.provinces.filter(s=>s.owner===p.id).length;advanceSeason(w);assert.equal(w.provinces.filter(s=>s.owner===p.id).length,lands-1);assert(p.strategy.unrest<80);
 applyAction(w,p.id,'tax',{level:'low'});const unrest=p.strategy.unrest;advanceSeason(w);assert(p.strategy.unrest<unrest);
 assert.equal(publicState(w,'p1').players[1].strategy,undefined);assert.equal(publicState(w,'p1').strategy.tech.commerce,1);
});
test('truces need mutual acceptance, block attacks and sieges before spending, and expire; trades increase income',()=>{
 const w=setup(),a=w.armies.find(a=>a.owner==='p1'&&TOPOLOGY[a.province].neighbors.some(n=>w.provinces[n].owner==='p2')),target=TOPOLOGY[a.province].neighbors.find(n=>w.provinces[n].owner==='p2');
 applyAction(w,'p1','diplomacy',{playerId:'p2',type:'truce',decision:'offer'});assert.equal(w.diplomacy.treaties.length,0);assert.throws(()=>applyAction(w,'p1','diplomacy',{playerId:'p2',type:'truce',decision:'accept'}));
 applyAction(w,'p2','diplomacy',{playerId:'p1',type:'truce',decision:'accept'});w.provinces[target].fort=2;
 const before=[a.moves,w.players[0].food];assert.throws(()=>applyAction(w,'p1','march',{armyId:a.id,target}),/truce/);assert.throws(()=>applyAction(w,'p1','siege',{armyId:a.id,target}),/truce/);assert.deepEqual([a.moves,w.players[0].food],before);
 const income=economy(w,w.players[0]).gross;applyAction(w,'p1','diplomacy',{playerId:'p3',type:'trade',decision:'offer'});applyAction(w,'p3','diplomacy',{playerId:'p1',type:'trade',decision:'accept'});assert(economy(w,w.players[0]).gross>income);
 for(let i=0;i<3;i++)advanceSeason(w);assert.equal(w.diplomacy.treaties.length,0);
});
test('sieges consume local food and movement and remove walls without capturing; battles preserve unit totals',()=>{
 const w=setup(),a=w.armies.find(a=>a.owner==='p1'&&TOPOLOGY[a.province].neighbors.some(n=>w.provinces[n].owner!=='p1')),target=TOPOLOGY[a.province].neighbors.find(n=>w.provinces[n].owner!=='p1'),p=w.provinces[target];p.fort=2;const owner=p.owner,food=w.players[0].food;
 applyAction(w,'p1','siege',{armyId:a.id,target});assert.equal(p.fort,1);assert.equal(p.owner,owner);assert.equal(a.moves,1);assert.equal(w.players[0].food,food-15);conserved(w);
 advanceSeason(w);a.troops=1000;a.units={infantry:600,archers:200,cavalry:100,siege:100};const enemy=defense(w,target);assert(enemy>0);applyAction(w,'p1','march',{armyId:a.id,target});assert.equal(p.owner,'p1');conserved(w);assert.equal(a.experience,1);
 const copy=JSON.parse(JSON.stringify(w));assert.deepEqual(publicState(copy,'p1').strategy,publicState(w,'p1').strategy);
});
test('logistics reduces actual attack food and engineering increases actual siege damage',()=>{
 const w=setup(),a=w.armies.find(a=>a.owner==='p1'&&TOPOLOGY[a.province].neighbors.some(n=>w.provinces[n].owner!=='p1')),target=TOPOLOGY[a.province].neighbors.find(n=>w.provinces[n].owner!=='p1'),p=w.players[0];
 p.strategy.tech.engineering=3;w.provinces[target].fort=2;w.provinces[target].garrison=100;
 applyAction(w,p.id,'siege',{armyId:a.id,target});assert.equal(w.provinces[target].garrison,88);advanceSeason(w);
 p.strategy.tech.logistics=3;a.troops=1000;a.units={infantry:1000,archers:0,cavalry:0,siege:0};w.provinces[target].foodStock=0;const food=p.food;
 applyAction(w,p.id,'march',{armyId:a.id,target});assert.equal(w.provinces[target].owner,p.id);assert.equal(p.food,food-11);conserved(w);
});

test('research has 40 named technologies and every branch reaches ten through the real project lifecycle',()=>{
 let w=setup();const R=globalThis.ConquestResearch,branches=Object.keys(R.branches);
 assert.equal(branches.length,4);assert.equal(R.maxLevel,10);
 for(let level=1;level<=10;level++)for(const branch of branches){
  const p=w.players[0],node=R.node(branch,level);p.gold=1000000;
  applyAction(w,p.id,'research',{branch});assert.equal(p.gold,1000000-node.cost);assert.equal(p.strategy.project.remaining,node.duration);
  w=JSON.parse(JSON.stringify(w));
  for(let season=0;season<node.duration;season++)advanceSeason(w);
  assert.equal(w.players[0].strategy.tech[branch],level);assert.equal(w.players[0].strategy.project,null);
 }
 assert.deepEqual(w.players[0].strategy.tech,{warfare:10,commerce:10,logistics:10,engineering:10});
 for(const branch of branches)assert.throws(()=>applyAction(w,'p1','research',{branch}),/complete/);
});
test('advanced research enforces supporting branches, sequential progression, prices, time and single-project limits',()=>{
 const w=setup(),p=w.players[0],R=globalThis.ConquestResearch;p.gold=20000;p.strategy.tech.warfare=3;
 const before=p.gold;assert.throws(()=>applyAction(w,p.id,'research',{branch:'warfare'}),/Logistics level 2/);assert.equal(p.gold,before);
 p.strategy.tech.logistics=2;applyAction(w,p.id,'research',{branch:'warfare'});assert.deepEqual(p.strategy.project,{branch:'warfare',level:4,remaining:3});assert.equal(p.gold,before-1250);
 const gold=p.gold;assert.throws(()=>applyAction(w,p.id,'research',{branch:'commerce'}),/current research/);assert.equal(p.gold,gold);
 assert.equal(R.cost(1),250);assert.equal(R.cost(3),750);assert.equal(R.cost(10),6875);assert.equal(R.duration(10),5);
 assert.deepEqual(R.missing({warfare:9,logistics:5},'warfare',10),[{branch:'logistics',level:6}]);
});
test('level-ten logistics always consumes food and existing in-progress projects finish on their saved timer',()=>{
 const R=globalThis.ConquestResearch;
 for(let level=0;level<=10;level++){assert(R.logisticsFactor(level)>0);if(level)assert(R.logisticsFactor(level)<R.logisticsFactor(level-1));}
 assert.equal(Math.round((1-R.logisticsFactor(10))*100),58);
 const w=setup(),p=w.players[0],a=w.armies.find(a=>a.owner==='p1'&&TOPOLOGY[a.province].neighbors.some(n=>w.provinces[n].owner!=='p1'));
 const target=TOPOLOGY[a.province].neighbors.find(n=>w.provinces[n].owner!=='p1');p.strategy.tech.logistics=10;
 a.troops=1000;a.units={infantry:1000,archers:0,cavalry:0,siege:0};w.provinces[target].foodStock=0;const food=p.food;
 applyAction(w,p.id,'march',{armyId:a.id,target});assert.equal(p.food,food-7);
 const old=setup(),oldPlayer=old.players[0];oldPlayer.strategy.tech.warfare=2;oldPlayer.strategy.project={branch:'warfare',level:3,remaining:1};
 const restored=JSON.parse(JSON.stringify(old));advanceSeason(restored);assert.equal(restored.players[0].strategy.tech.warfare,3);assert.equal(restored.players[0].strategy.project,null);
});
