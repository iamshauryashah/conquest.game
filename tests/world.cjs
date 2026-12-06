const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const elements=new Map();let storage={},creations=0;
function element(){creations++;return{style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v},appendChild(){},append(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false}};}
const ctx=vm.createContext({document:{getElementById(id){if(!elements.has(id))elements.set(id,element());return elements.get(id)},createElement:element,createElementNS:element},localStorage:{getItem:k=>storage[k]||null,setItem:(k,v)=>storage[k]=v},setTimeout:()=>0,clearTimeout(){}});
const run=s=>vm.runInContext(s,ctx);
for(const file of ['world.js','garrisons.js','supply.js','research.js','naming.js','armies.js','game.js'])run(fs.readFileSync('dist/'+file,'utf8'));
assert.equal(run('geometry.length'),900);assert.equal(run('new Set(geometry.map(p=>p.name)).size'),900);
assert(run('geometry.every(p=>p.d.startsWith("M")&&!p.d.includes("NaN")&&p.area>50&&p.neighbors.length>0&&p.neighbors.every(n=>geometry[n].neighbors.includes(p.id)))'));
assert.equal(run('(()=>{let seen=new Set([0]),queue=[0];while(queue.length)for(let n of geometry[queue.shift()].neighbors)if(!seen.has(n)){seen.add(n);queue.push(n)}return seen.size})()'),900);
for(const faction of ['player','frost','varyn','sun'])assert(run(`(()=>{let all=new Set(geometry.filter(p=>p.owner==='${faction}').map(p=>p.id)),seen=new Set([all.values().next().value]),queue=[...seen];while(queue.length)for(let n of geometry[queue.shift()].neighbors)if(all.has(n)&&!seen.has(n)){seen.add(n);queue.push(n)}return all.size===seen.size})()`));
assert(run('WORLD_MAP.edges.length>2400&&WORLD_MAP.edges.every(e=>geometry[e.a].neighbors.includes(e.b))'));
assert.equal(run('totalTroops()'),90);assert.equal(run('activeArmy().province'),13);assert.equal(run('activeArmy().moves'),3);
// Split units keep their location and remaining allowance. Each can attack a different front.
run('state=initial();state.armies[0].troops=800;state.food=10000');assert(run('splitArmy(400)'));
assert.equal(run('state.armies.length'),2);assert.equal(run('totalTroops()'),800);assert(run('state.armies.every(a=>a.province===13&&a.moves===3)'));
run('let fronts=geometry[13].neighbors.filter(n=>state.provinces[n].owner!=="player");state.activeArmyId=1');assert(run('march(fronts[0])'));
assert.equal(run('state.armies.find(a=>a.id===1).province'),run('fronts[0]'));assert.equal(run('state.armies.find(a=>a.id===1).moves'),2);assert.equal(run('state.armies.find(a=>a.id===2).moves'),3);
run('state.activeArmyId=2');assert(run('march(fronts[1])'));assert.equal(run('state.armies.find(a=>a.id===2).province'),run('fronts[1]'));assert.equal(run('owned().length'),4);
// Three successive border crossings exhaust just one army, never every army.
run('state=initial();state.food=10000;activeArmy().troops=1000');
for(let i=0;i<3;i++){assert(run('march(geometry[activeArmy().province].neighbors.find(n=>state.provinces[n].owner!=="player"))'));assert.equal(run('activeArmy().moves'),2-i);}
let armyAt=run('activeArmy().province');assert.equal(run('march(geometry[activeArmy().province].neighbors.find(n=>state.provinces[n].owner!=="player"))'),false);assert.equal(run('activeArmy().province'),armyAt);
run('endTurn()');assert.equal(run('activeArmy().moves'),3);
// Friendly transit is paid by distance, and enemy territory cannot be crossed as a shortcut.
run('state=initial();state.provinces.forEach(p=>p.owner="player");let longRoute=[...armyRoutes(activeArmy(),10).values()].find(p=>p.length===5);let closeRoute=longRoute.slice(0,4);state.food=150');
assert.equal(run('march(longRoute[4])'),false);assert(run('march(closeRoute[3])'));assert.equal(run('state.food'),141);assert.equal(run('activeArmy().moves'),0);assert.equal(run('activeArmy().province'),run('closeRoute[3]'));
run('state=initial();state.provinces.forEach(p=>p.owner="free");state.provinces[13].owner="player";let twoAway=[...armyRoutes(activeArmy(),10).keys()].find(n=>n!==13&&!geometry[13].neighbors.includes(n));');
assert.equal(run('armyRoutes(activeArmy()).size'),run('geometry[13].neighbors.length+1'));
// Raise and reinforce exactly where selected; neither action refreshes movement.
run('state=initial();selected=19');assert(run('raiseArmy()'));assert.equal(run('activeArmy().province'),19);assert.equal(run('activeArmy().moves'),0);assert.equal(run('totalTroops()'),120);assert.equal(run('state.gold'),130);assert.equal(run('march(13)'),false);
run('selected=13');assert.equal(run('reinforceArmy()'),false);assert.equal(run('state.gold'),130);run('selected=19');assert(run('reinforceArmy()'));assert.equal(run('activeArmy().troops'),60);assert.equal(run('activeArmy().moves'),0);run('endTurn()');assert(run('state.armies.every(a=>a.moves===3)'));
run('state=initial();state.gold=0;selected=19');assert.equal(run('raiseArmy()'),false);assert.equal(run('state.armies.length'),1);
// Split/merge cannot recover movement, and invalid splits conserve all troops.
run('state=initial();activeArmy().moves=1');assert.equal(run('splitArmy(85)'),false);assert.equal(run('splitArmy(10.5)'),false);assert(run('splitArmy(30)'));assert(run('state.armies.every(a=>a.moves===1)'));run('state.armies[0].moves=0');assert(run('mergeArmies()'));assert.equal(run('activeArmy().moves'),0);assert.equal(run('totalTroops()'),90);
// Failed assaults consume movement and food, but do not enter enemy territory.
run('state=initial();activeArmy().troops=10;let target=geometry[13].neighbors.find(n=>state.provinces[n].owner!=="player");state.provinces[target].garrison=1000');assert(run('march(target)'));assert.equal(run('activeArmy().province'),13);assert.equal(run('activeArmy().moves'),2);assert.equal(run('state.food'),135);assert(run('activeArmy().troops<10'));
// Faraway troops do not defend a province. Survivors retreat one border, without movement.
run('state=initial();state.armies[0].province=19;state.armies[0].troops=10000');assert.equal(run('localDefense(13)'),run('defense(13)'));
run('state=initial();invadeProvince("varyn",13,100000)');assert.equal(run('activeArmy().province'),19);assert.equal(run('activeArmy().moves'),0);assert.equal(run('activeArmy().troops'),54);
run('state=initial();for(let n of geometry[13].neighbors)state.provinces[n].owner="varyn";invadeProvince("varyn",13,100000)');assert.equal(run('state.armies.length'),0);
// Loss distribution and food shortages never create negative soldiers.
run('state=initial();splitArmy(10);armyLosses([...state.armies],89)');assert.equal(run('totalTroops()'),1);run('armyLosses([...state.armies],1000)');assert.equal(run('totalTroops()'),0);assert.equal(run('state.armies.length'),0);
run('state=initial();activeArmy().troops=2000;state.food=0;endTurn()');assert.equal(run('state.food'),0);assert(run('totalTroops()<2000&&totalTroops()>=0'));
// All three prior campaign versions migrate with exact resources, provinces and troops.
for(const [version,count] of [[1,30],[2,120],[3,900]]){
  run(`state=initial();let old${version}={...state,version:${version},gold:1234,food:876,army:321,marched:true,turn:12,ended:true,provinces:state.provinces.slice(0,${count})};delete old${version}.armies;old${version}.provinces[14].owner='player';old${version}.provinces[13].market=3;state=loadCampaign(old${version});`);
  assert.equal(run('state.version'),4);assert.equal(run('state.provinces.length'),900);assert.equal(run('state.gold'),1234);assert.equal(run('totalTroops()'),321);assert.equal(run('state.food'),876);assert.equal(run('state.turn'),12);assert.equal(run('state.provinces[13].market'),3);assert.equal(run('activeArmy().province'),13);assert.equal(run('activeArmy().moves'),0);assert.equal(run('state.ended'),true);assert.equal(run('Object.hasOwn(state,"army")'),false);
}
run('state.provinces[13].owner="varyn";let migrated={...state,version:3,army:99,marched:false};delete migrated.armies;state=loadCampaign(migrated)');assert.equal(run('activeArmy().province'),14);assert.equal(run('activeArmy().moves'),3);
run('state=initial();splitArmy(30);state.armies[0].moves=1;state.armies[1].moves=2;save();state=loadCampaign(JSON.parse(localStorage.getItem("crown-conquest-v1")))');assert.equal(run('state.armies.length'),2);assert.equal(run('state.armies[0].moves'),1);assert.equal(run('state.armies[1].moves'),2);
// Renaming preserves army identity, position, strength and moves; names remain plain text.
run('state=initial();activeArmy().moves=2');assert(run('renameArmy(1,"  The   Silver Guard  ")'));assert.equal(run('activeArmy().name'),'The Silver Guard');assert.equal(run('activeArmy().id'),1);assert.equal(run('activeArmy().province'),13);assert.equal(run('activeArmy().troops'),90);assert.equal(run('activeArmy().moves'),2);
assert.equal(run('renameArmy(1,"   ")'),false);assert.equal(run('renameArmy(1,"x".repeat(41))'),false);assert.equal(run('renameArmy(999,"Missing")'),false);assert.equal(run('activeArmy().name'),'The Silver Guard');
assert(run('renameArmy(1,"<b>Queen’s Guard & Co.</b>")'));assert(elements.get('logs').innerHTML.includes('&lt;b&gt;'));assert(!elements.get('logs').innerHTML.includes('<b>Queen'));assert(elements.get('march-panel').innerHTML.includes('&lt;B&gt;'));
run('save();state=loadCampaign(JSON.parse(localStorage.getItem("crown-conquest-v1")))');assert.equal(run('activeArmy().name'),'<b>Queen’s Guard & Co.</b>');assert.equal(run('activeArmy().moves'),2);
// Army colors survive old saves, renaming, splitting, reinforcement and reloads.
run('state=initial();ensureArmyColors();let originalColor=activeArmy().color;');assert(run('/^#[0-9a-f]{6}$/i.test(originalColor)'));assert(run('splitArmy(30)'));assert.notEqual(run('state.armies[0].color'),run('state.armies[1].color'));run('renameArmy(1,"Emerald Guard");chooseArmy(1)');assert.equal(run('activeArmy().color'),run('originalColor'));run('selected=13;reinforceArmy();save();state=loadCampaign(JSON.parse(localStorage.getItem("crown-conquest-v1")));ensureArmyColors()');assert.equal(run('activeArmy().color'),run('originalColor'));
run('state.armies=Array.from({length:30},(_,i)=>({id:i+1,name:"Army "+(i+1),province:13,troops:10,moves:3}));ensureArmyColors()');assert.equal(run('new Set(state.armies.map(a=>a.color)).size'),30);assert(run('state.armies.every(a=>/^#[0-9a-f]{6}$/i.test(a.color))'));run('state.armies[0].color="url(bad)";ensureArmyColors()');assert(run('/^#[0-9a-f]{6}$/i.test(state.armies[0].color)'));
run('state=initial();ensureArmyColors()');
let before=creations;run('renderMap()');assert(creations-before<100);
run('state=initial();for(let i=0;i<100;i++)endTurn()');assert(run('state.gold>=0&&state.food>=0&&totalTroops()>=0&&state.armies.every(a=>a.moves>=0&&a.moves<=3&&state.provinces[a.province].owner==="player")'));
console.log('PASS: geography, independent multi-front armies, three-move limits, friendly pathfinding, enemy blocking, local recruitment/defense, split/merge safeguards, failed assaults, retreat/surrounding, starvation, v1-v4 saves, cached rendering and 100 seasons.');
// Local captures use the same one-level damage rule as multiplayer.
for(const fort of [0,1,2,3]){run(`state=initial();state.armies[0].troops=10000;var wallTarget=geometry[13].neighbors.find(n=>state.provinces[n].owner!=='player');state.provinces[wallTarget].garrison=1;state.provinces[wallTarget].fort=${fort};march(wallTarget)`);assert.equal(run("state.provinces[activeArmy().province].fort"),Math.max(0,fort-1));}
run('state=initial();state.provinces[13].fort=2;invadeProvince("varyn",13,1)');assert.equal(run('state.provinces[13].fort'),2);
run('invadeProvince("varyn",13,100000)');assert.equal(run('state.provinces[13].fort'),1);
console.log('PASS: local capture wall downgrades, zero-level floor and repelled invasions.');

run('state=initial();selected=13;state.gold=1000');
for(const [level,gold] of [[1,940],[2,860],[3,710]]){run('upgrade("fort")');assert.equal(run('state.provinces[13].fort'),level);assert.equal(run('state.gold'),gold);}
run('upgrade("fort")');assert.equal(run('state.provinces[13].fort'),3);assert.equal(run('state.gold'),710);
run('state.provinces[13].fort=2;state.gold=149;upgrade("fort")');assert.equal(run('state.provinces[13].fort'),2);assert.equal(run('state.gold'),149);
console.log('PASS: local fortification prices 60/80/150, level-three cap and insufficient-gold safeguards.');

// Custom colors preserve army identity and survive save migration; names reuse available roster numbers.
run('state=initial();setArmyColor(1,"#Ab12Cd");save();state=loadCampaign(JSON.parse(localStorage.getItem("crown-conquest-v1")))');
assert.equal(run('activeArmy().color'),'#ab12cd');assert.equal(run('setArmyColor(1,"red")'),false);assert.equal(run('setArmyColor(999,"#123456")'),false);
run('state.nextArmyId=99;splitArmy(30)');assert.equal(run('activeArmy().id'),99);assert.equal(run('activeArmy().name'),'Army 1');run('raiseArmy(13)');assert.equal(run('activeArmy().name'),'Army 2');
console.log('PASS: custom color validation/persistence and roster numbering independent of army IDs.');
// Locate shades the actual province and follows the army until another province is selected.
run('state=initial();locateArmy(1)');assert.equal(elements.get('located-province').d,run('geometry[13].d'));assert.equal(run('selected'),13);
run('state.armies[0].province=19;render()');assert.equal(elements.get('located-province').d,run('geometry[19].d'));
run('select(13)');assert.equal(elements.get('located-province').d,'');
console.log('PASS: locating an army shades its current province and selecting another province clears it.');
run('state=initial();setArmyNamingStyle("ordinal")');assert.equal(run('activeArmy().name'),'1st Army');run('splitArmy(30)');assert.equal(run('activeArmy().name'),'2nd Army');run('renameArmy(1,"The Silver Guard");setArmyNamingStyle("shock")');assert.equal(run('state.armies[0].name'),'The Silver Guard');assert.equal(run('state.armies[1].name'),'1st Shock Army');assert.equal(run('setArmyNamingStyle("invalid")'),false);
run('save();state=loadCampaign(JSON.parse(localStorage.getItem("crown-conquest-v1")))');assert.equal(run('state.armyNameStyle'),'shock');assert.equal(run('state.armies[0].autoName'),false);assert.equal(run('state.armies[0].name'),'The Silver Guard');assert.equal(run('state.armies[1].name'),'1st Shock Army');
console.log('PASS: solo naming styles, custom-name preservation and saved naming preferences.');

run('state=initial();state.gold=1000;selected=13');
assert(run('reinforceGarrison(13)'));assert.equal(run('state.gold'),950);
run('state.provinces[13].garrison=200;geometry[13].neighbors.forEach(n=>state.provinces[n].owner="player")');
assert.equal(run('provinceGarrison(13)'),5);assert.equal(run('reinforceGarrison(13)'),false);
assert.equal(run('state.provinces[13].garrison'),200);
run('state.provinces[geometry[13].neighbors[0]].owner="free"');assert.equal(run('provinceGarrison(13)'),200);
