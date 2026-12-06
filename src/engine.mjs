import '../dist/garrisons.js';
const garrisons=globalThis.ConquestGarrisons;
import '../dist/naming.js';
const naming=globalThis.ConquestNaming;
import {strategy,isAdvanced,initializeEmpire,normalizeArmies,economy,protectedByTruce,advancedAction,endAdvancedSeason} from './strategy.mjs';
import '../dist/supply.js';
const supply=globalThis.ConquestSupply;
import map from './topology.json' with { type: 'json' };
export const TOPOLOGY=map;
export class GameError extends Error { constructor(message,status=400){super(message);this.status=status;} }
const fail=(condition,message,status=400)=>{if(condition)throw new GameError(message,status);};
const FORT_COSTS=[60,80,150];
const colors=['#78b894','#dca16d','#8eade0','#d58baa','#b58bd4','#ddc467','#65bfcf','#c78962'];
const armyColors=['#63c9bc','#eea15f','#9db5ff','#e985ac','#d3c960','#ae94dc','#83ca78','#e67765','#71bbdf','#dba9d7','#b9c792','#dbc19f'];
const int=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function name(value,max=32){fail(typeof value!=='string','Enter a name.');const s=value.normalize('NFC').replace(/\s+/g,' ').trim();fail(!s||Array.from(s).length>max,`Use 1–${max} characters.`);return s;}
export const MODES=Object.freeze({
 classic:Object.freeze({id:'classic',title:'Classic',minPlayers:2,maxPlayers:4,goal:72,startProvinces:2}),
 'grand-strategy':Object.freeze({id:'grand-strategy',title:'Grand Strategy',minPlayers:3,maxPlayers:3,goal:372,startProvinces:300}),
 'established-empires':Object.freeze({id:'established-empires',title:'Established Empires',minPlayers:3,maxPlayers:3,goal:372,startProvinces:300})
});
export const worldRules=w=>{
 const base=MODES[Object.hasOwn(MODES,w.mode)?w.mode:'classic'];
 if(w.mode!=='grand-strategy'||!int(w.playerCount,2,8))return base;
 const startProvinces=Math.floor(map.length/w.playerCount),startProvincesMax=Math.ceil(map.length/w.playerCount);
 return{...base,minPlayers:w.playerCount,maxPlayers:w.playerCount,startProvinces,startProvincesMax,goal:Math.ceil(startProvincesMax*1.24)};
};
// Preserve the original strip allocation for saved lobbies created before radial empires.
const imperialRegions=[...map].sort((a,b)=>
 (a.x+120*Math.sin(a.y/270)+60*Math.sin(a.y/120))-(b.x+120*Math.sin(b.y/270)+60*Math.sin(b.y/120))||a.id-b.id
).map(p=>p.id);
// Sort around the center for radial realms; the original three-sector layout is retained for saved worlds.
const empireCenter={x:map.reduce((sum,p)=>sum+p.x,0)/map.length,y:map.reduce((sum,p)=>sum+p.y,0)/map.length};
const sectorAngle=p=>(Math.atan2(p.y-empireCenter.y,p.x-empireCenter.x)+Math.PI*5/6+Math.PI*2)%(Math.PI*2);
const radialRegions=[...map].sort((a,b)=>sectorAngle(a)-sectorAngle(b)||a.id-b.id).map(p=>p.id);
// A six-degree rotation avoids isolated provinces in the eight-sector allocation.
const eightPlayerRegions=[...map].sort((a,b)=>((sectorAngle(a)+Math.PI/30)%(Math.PI*2))-((sectorAngle(b)+Math.PI/30)%(Math.PI*2))||a.id-b.id).map(p=>p.id);
export const empireProvinces=(slot,layout='radial-v1',count=3)=>{
 const regions=layout==='radial-v2'?(count===8?eightPlayerRegions:radialRegions):layout==='radial-v1'?radialRegions:imperialRegions;
 const size=Math.floor(map.length/count),extra=map.length%count,start=slot*size+Math.min(slot,extra);
 return regions.slice(start,start+size+(slot<extra?1:0));
};
const IMPERIAL_START=Object.freeze({farms:6,markets:6,armies:3,troopsPerArmy:150,gold:1200,food:2000});
// Spread settlements through the realm and place field armies on separate frontier provinces.
function startingSites(candidates,count,capital){
 const sites=[capital];
 while(sites.length<count){const remaining=candidates.filter(i=>!sites.includes(i));if(!remaining.length)break;
  const distance=i=>Math.min(...sites.map(j=>(map[i].x-map[j].x)**2+(map[i].y-map[j].y)**2));
  sites.push(remaining.reduce((a,b)=>distance(b)>distance(a)?b:a));
 }
 return sites;
}
export function createWorld(code,mode='classic',playerCount=3){
 fail(typeof mode!=='string'||!Object.hasOwn(MODES,mode),'Choose a valid game mode.');
 fail(!int(playerCount,2,8),'Choose between 2 and 8 players.');fail(mode!=='grand-strategy'&&playerCount!==3,'Player count is configurable only in Grand Strategy.');
 return{schema:1,code,mode,playerCount:mode==='grand-strategy'?playerCount:null,empireLayout:mode==='grand-strategy'?'radial-v2':mode==='established-empires'?'radial-v1':null,startPackage:mode!=='classic'?{...IMPERIAL_START}:null,phase:'lobby',revision:0,turn:0,seed:9328,host:null,players:[],armies:[],nextPlayerId:1,nextArmyId:1,winner:null,requests:[],logs:[],provinces:map.map((p,i)=>({owner:mode!=='classic'?'free':p.owner==='player'?'free':p.owner,garrison:25+i*17%35,market:0,farm:0,fort:0}))};
}
const territories=(w,id)=>w.provinces.flatMap((p,i)=>p.owner===id?[i]:[]);
const troops=(w,id)=>w.armies.filter(a=>a.owner===id).reduce((s,a)=>s+a.troops,0);
function record(w,text){w.logs.unshift({turn:w.turn,text});w.logs=w.logs.slice(0,40);}
function random(w){w.seed=(Math.imul(w.seed,1664525)+1013904223)>>>0;return w.seed/4294967296;}
function factor(i){return map[i].terrain==='Mountains'?1.55:map[i].terrain==='Hills'?1.2:map[i].terrain==='Forest'?1.15:1;}
const stationed=(w,i)=>w.armies.filter(a=>a.province===i&&a.troops>0);
export function defense(w,i){if(isAdvanced(w)){const p=w.players.find(p=>p.id===w.provinces[i].owner);return strategy.defense({...w.provinces[i],garrison:garrisons.strength(w.provinces,map,i)},map[i].terrain,stationed(w,i),p?.strategy.tech.warfare||0);}return Math.round((garrisons.strength(w.provinces,map,i)+stationed(w,i).reduce((s,a)=>s+a.troops,0))*factor(i)*(1+w.provinces[i].fort*.3));}
function loss(w,units,count){let total=units.reduce((s,a)=>s+a.troops,0),left=Math.min(total,Math.max(0,Math.floor(count))),amount=left;const shares=units.map(a=>Math.floor(amount*a.troops/Math.max(1,total)));units.forEach((a,i)=>{a.troops-=shares[i];left-=shares[i];});for(const a of units){if(!left)break;if(a.troops>0){a.troops--;left--;}}w.armies=w.armies.filter(a=>a.troops>0);return amount;}
function nextArmyName(w,owner){return naming.next(w.armies.filter(a=>a.owner===owner),w.players.find(p=>p.id===owner)?.armyNameStyle||'standard');}
function armyColor(w,id){const i=id-1;if(i<armyColors.length)return armyColors[i];const hue=(i*137.508)%360,a=.62*.35;return '#'+[0,8,4].map(n=>{const k=(n+hue/30)%12;return Math.round(255*(.65-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');}).join('');}
export function prepareSupply(w){for(const p of w.players)supply.ensure(w.provinces,p.id,p);}
function syncSupply(w){for(const p of w.players)supply.sync(w.provinces,p.id,p);}
export function joinWorld(w,rawName,accountId){
 prepareSupply(w);
 const existing=w.players.find(p=>p.accountId===accountId);if(existing)return existing;
 fail(w.phase!=='lobby','This campaign has started. Resume it from your account worlds.',409);fail(w.players.length>=worldRules(w).maxPlayers,`This mode allows ${worldRules(w).maxPlayers} players.`,409);
 const kingdom=name(rawName);fail(w.players.some(p=>p.name.toLowerCase()===kingdom.toLowerCase()),'That kingdom name is already in use.');
 const slot=w.players.length,id='p'+w.nextPlayerId++,imperial=w.mode==='established-empires'||isAdvanced(w);
 const empire=imperial?empireProvinces(slot,w.empireLayout||'strips-v1',worldRules(w).maxPlayers):null;
 let capital,second;
 if(imperial){
  const x=empire.reduce((n,i)=>n+map[i].x,0)/empire.length,y=empire.reduce((n,i)=>n+map[i].y,0)/empire.length;
  capital=empire.reduce((a,b)=>Math.hypot(map[a].x-x,map[a].y-y)<Math.hypot(map[b].x-x,map[b].y-y)?a:b);
 }else{
  const targets=[[840,760],[1190,1020],[1050,1450],[1530,1320]];
  let candidates=map.filter(p=>w.provinces[p.id].owner==='free'&&p.neighbors.some(n=>w.provinces[n].owner==='free'));
  candidates=candidates.filter(p=>w.players.every(other=>Math.hypot(p.x-map[other.capital].x,p.y-map[other.capital].y)>220));
  fail(!candidates.length,'No starting territory remains.',409);
  const [tx,ty]=targets[slot];capital=slot===0?13:candidates.reduce((a,b)=>Math.hypot(a.x-tx,a.y-ty)<Math.hypot(b.x-tx,b.y-ty)?a:b).id;
  second=slot===0?19:map[capital].neighbors.find(n=>w.provinces[n].owner==='free');
 }
 const pack=imperial?w.startPackage:null;
 const p={id,name:kingdom,accountId,color:colors[slot],capital,gold:pack?pack.gold:180,food:pack?pack.food:150,ready:false,eliminated:false};
 for(const i of empire||[capital,second])w.provinces[i]={owner:id,garrison:25,market:0,farm:0,fort:0};
 if(pack){
  const settlements=startingSites(empire,Math.max(pack.farms,pack.markets),capital);
  settlements.forEach((i,n)=>{w.provinces[i].farm=n<pack.farms?1:0;w.provinces[i].market=n<pack.markets?1:0;});
 }
 const ownedLand=imperial?new Set(empire):null;
 const sites=pack?startingSites(empire.filter(i=>map[i].neighbors.some(n=>!ownedLand.has(n))),pack.armies,capital):[capital];
 sites.forEach((province,n)=>{const aid=w.nextArmyId++;w.armies.push({id:aid,owner:id,name:n?`Army ${n}`:'Royal Army',province,troops:pack?pack.troopsPerArmy:90,moves:3,color:armyColor(w,aid)});});
 w.players.push(p);if(isAdvanced(w))initializeEmpire(w,p);supply.ensure(w.provinces,p.id,p);w.host??=id;w.revision++;record(w,`${kingdom} joins the realm.`);return p;
}
function player(w,id){const p=w.players.find(p=>p.id===id);fail(!p,'Kingdom not found.',401);return p;}
function unit(w,p,id){fail(!int(id,1,10000000),'Choose an army.');const a=w.armies.find(a=>a.id===id);fail(!a||a.owner!==p.id,'You can command only your own armies.',403);return a;}
function province(w,i){fail(!int(i,0,map.length-1),'Choose a province.');return w.provinces[i];}
function spend(p,gold=0){fail(p.gold<gold,'Not enough gold.');p.gold-=gold;}
export function route(w,a,target){const q=[[a.province]],seen=new Set([a.province]);for(let h=0;h<q.length;h++){const path=q[h],i=path.at(-1);if(i===target)return path;if(path.length-1>=a.moves||w.provinces[i].owner!==a.owner)continue;for(const n of map[i].neighbors)if(!seen.has(n)){seen.add(n);q.push([...path,n]);}}return null;}
function captureProvince(w,i,owner){
 const p=w.provinces[i];if(p.owner!==owner){p.fort=Math.max(0,(p.fort||0)-1);p.owner=owner;}
}
function retreat(w,i,newOwner,power){
 const old=w.provinces[i].owner,units=stationed(w,i);loss(w,units,Math.ceil(units.reduce((s,a)=>s+a.troops,0)*.4));
 const exits=map[i].neighbors.filter(n=>w.provinces[n].owner===old).sort((a,b)=>defense(w,b)-defense(w,a));
 for(const a of units.filter(a=>a.troops>0))if(exits.length){a.province=exits[0];a.moves=0;record(w,`${a.name} retreats to ${map[a.province].name}.`);}else{a.troops=0;record(w,`${a.name} is surrounded and lost.`);}
 w.armies=w.armies.filter(a=>a.troops>0);captureProvince(w,i,newOwner);w.provinces[i].garrison=Math.max(20,Math.round(power*.35));
}
function checkWinner(w){for(const p of w.players){p.eliminated=territories(w,p.id).length===0;if(p.eliminated)p.ready=false;}const alive=w.players.filter(p=>!p.eliminated),winner=alive.find(p=>territories(w,p.id).length>=worldRules(w).goal)||(alive.length===1?alive[0]:null);if(winner){w.winner=winner.id;w.phase='finished';record(w,`${winner.name} claims the imperial crown!`);}}
export function advanceSeason(w){
 prepareSupply(w);w.turn++;for(const a of w.armies)a.moves=3;
 for(const p of w.players){if(p.eliminated)continue;const lands=territories(w,p.id),gold=lands.reduce((s,i)=>s+26+w.provinces[i].market*20,0);
 p.gold=Math.max(0,Math.min(1e9,p.gold+(isAdvanced(w)?economy(w,p).net:gold)+(w.turn%4===0?30+lands.length*5:0)));p.ready=false;
 for(const lost of supply.settle(w.provinces,map,p.id,w.armies.filter(a=>a.owner===p.id)))record(w,`${lost.name} loses ${lost.lost} troops to a local food shortage near ${map[lost.province].name}.`);
 supply.sync(w.provinces,p.id,p);if(isAdvanced(w))endAdvancedSeason(w,p,map,record);}
 w.armies=w.armies.filter(a=>a.troops>0);
 for(const f of ['varyn','frost','sun']){const lands=territories(w,f);lands.forEach(i=>w.provinces[i].garrison=Math.min(100,w.provinces[i].garrison+3));if(random(w)>.55)continue;const targets=[...new Set(lands.flatMap(i=>map[i].neighbors))].filter(i=>w.provinces[i].owner==='free'||(w.turn>4&&w.players.some(p=>p.id===w.provinces[i].owner)));if(!targets.length)continue;const i=targets[Math.floor(random(w)*targets.length)],power=32+w.turn*2;if(w.provinces[i].owner==='free'){captureProvince(w,i,f);w.provinces[i].garrison=30+Math.min(40,w.turn*2);record(w,`${f} annexes ${map[i].name}.`);}else if(defense(w,i)>=power){loss(w,stationed(w,i),Math.ceil(power*.12));record(w,`${f} is repelled at ${map[i].name}.`);}else{retreat(w,i,f,power);record(w,`${f} captures ${map[i].name}.`);}}
 if(isAdvanced(w)){w.diplomacy.offers=w.diplomacy.offers.filter(o=>o.expires>w.turn);w.diplomacy.treaties=w.diplomacy.treaties.filter(t=>t.expires>w.turn);normalizeArmies(w);}
 syncSupply(w);record(w,'A new season begins. All kingdoms receive their income.');checkWinner(w);
}
export function applyAction(w,id,action,args={}){prepareSupply(w);try{return performAction(w,id,action,args);}finally{normalizeArmies(w);syncSupply(w);}}
function performAction(w,id,action,args={}){
 const p=player(w,id);fail(!args||typeof args!=='object'||Array.isArray(args),'Invalid order.');
 if(action==='deploy'||action==='deploy-ready'){
  fail(w.phase!=='lobby','Starting armies can only be placed before the campaign starts.',409);
  if(action==='deploy-ready'){fail(typeof args.ready!=='boolean','Choose deployment readiness.');p.deploymentReady=args.ready;return;}
  const a=unit(w,p,args.armyId),target=province(w,args.province);fail(target.owner!==id,'Place starting armies only in your own provinces.',403);a.province=args.province;p.deploymentReady=false;record(w,`${p.name} deploys ${a.name} to ${map[args.province].name}.`);return;
 }
 if(action==='naming-style'){
  fail(!['lobby','playing'].includes(w.phase),'This campaign is not accepting changes.',409);fail(p.ready||p.eliminated,'Cancel ready before changing army names.',409);fail(!naming.valid(args.style),'Choose a valid army naming style.');
  p.armyNameStyle=args.style;naming.apply(w.armies.filter(a=>a.owner===id),args.style);record(w,`${p.name} changes army naming style to ${naming.styles[args.style]}.`);return;
 }
 if(action==='start'){fail(w.host!==id,'Only the host can start the campaign.',403);fail(w.phase!=='lobby','The campaign has already started.',409);fail(w.players.length<worldRules(w).minPlayers,`Invite ${worldRules(w).minPlayers} players in total to start ${worldRules(w).title}.`);fail(isAdvanced(w)&&w.players.some(p=>!p.deploymentReady),'Every player must confirm starting army placement.');w.phase='playing';record(w,'The multiplayer campaign begins.');return;}
 fail(w.phase!=='playing','The campaign is not accepting orders.',409);fail(p.eliminated,'Your kingdom has fallen.',403);
 if(action==='ready'){fail(typeof args.ready!=='boolean','Choose ready or not ready.');p.ready=args.ready;record(w,`${p.name} is ${p.ready?'ready for the next season':'issuing orders again'}.`);if(w.players.filter(p=>!p.eliminated).every(p=>p.ready))advanceSeason(w);return;}
 fail(p.ready,'Cancel ready before issuing more orders.',409);
 if(isAdvanced(w)&&advancedAction(w,p,action,args,{fail,spend,unit,province,record,map,supply}))return;
 if(action==='garrison'){
  const i=args.province,s=province(w,i);fail(s.owner!==id,'Reinforce only your own border provinces.',403);fail(!garrisons.border(w.provinces,map,i),'Only border provinces can be reinforced.');fail(s.garrison>=250,'This garrison is already at its 250 troop limit.');spend(p,50);const added=Math.min(25,250-s.garrison);s.garrison+=added;record(w,`${p.name} reinforces ${map[i].name} with ${added} garrison troops.`);return;
 }
 if(action==='raise'){const i=args.province,s=province(w,i);fail(s.owner!==id,'Raise armies only in your own provinces.',403);fail(w.armies.filter(a=>a.owner===id).length>=40,'You can field up to 40 armies.');spend(p,50);const aid=w.nextArmyId++;w.armies.push({id:aid,owner:id,name:nextArmyName(w,id),autoName:true,province:i,troops:30,moves:0,color:armyColor(w,aid)});record(w,`${p.name} raises an army at ${map[i].name}.`);return;}
 if(action==='upgrade'){const s=province(w,args.province),costs={market:60,farm:55,fort:FORT_COSTS[s.fort]};fail(typeof args.type!=='string'||!Object.hasOwn(costs,args.type),'Unknown upgrade.');const cost=costs[args.type];fail(s.owner!==id,'Develop only your own provinces.',403);fail(s[args.type]>=3,'This improvement is complete.');spend(p,cost);s[args.type]++;record(w,`${p.name} develops ${map[args.province].name}.`);return;}
 const a=unit(w,p,args.armyId);
 if(action==='color'){fail(typeof args.color!=='string'||!/^#[0-9a-f]{6}$/i.test(args.color),'Choose a valid army color.');a.color=args.color.toLowerCase();return;}
 if(action==='rename'){a.name=name(args.name,40);a.autoName=false;record(w,`${p.name} names an army ${a.name}.`);return;}
 if(action==='reinforce'){fail(args.province!==a.province||w.provinces[a.province].owner!==id,'Reinforce the army where it is stationed.');spend(p,50);a.troops+=30;if(isAdvanced(w))a.units.infantry+=30;record(w,`${a.name} gains 30 troops.`);return;}
 if(action==='split'){fail(!int(args.count,10,a.troops-10),'Leave at least 10 troops in each army.');fail(w.armies.filter(a=>a.owner===id).length>=40,'You can field up to 40 armies.');a.troops-=args.count;const aid=w.nextArmyId++,newArmy={id:aid,owner:id,name:nextArmyName(w,id),autoName:true,province:a.province,troops:args.count,moves:a.moves,color:armyColor(w,aid)};if(isAdvanced(w)){newArmy.units=strategy.resize(a,args.count);for(const type of Object.keys(newArmy.units))a.units[type]-=newArmy.units[type];for(const key of ['morale','fatigue','experience','formation'])newArmy[key]=a[key];}w.armies.push(newArmy);record(w,`${p.name} divides its forces at ${map[a.province].name}.`);return;}
 if(action==='merge'){const others=stationed(w,a.province).filter(b=>b.owner===id&&b.id!==a.id);fail(!others.length,'No other friendly armies are stationed here.');a.moves=Math.min(a.moves,...others.map(b=>b.moves));for(const b of others){if(isAdvanced(w)){for(const key of Object.keys(strategy.units))a.units[key]+=b.units[key];a.morale=Math.min(a.morale,b.morale);a.fatigue=Math.max(a.fatigue,b.fatigue);a.experience=Math.min(a.experience,b.experience);}a.troops+=b.troops;b.troops=0;}w.armies=w.armies.filter(b=>b.troops>0);record(w,`${p.name} combines armies at ${map[a.province].name}.`);return;}
 fail(action!=='march','Unknown order.');const i=args.target,s=province(w,i);fail(i===a.province,'Your army is already there.');fail(a.moves<=0,'This army has no moves remaining.');const path=route(w,a,i);fail(!path,'This province is outside your movement range.');const hostile=s.owner!==id,steps=path.length-1;fail(isAdvanced(w)&&hostile&&protectedByTruce(w,id,s.owner),'A truce protects this province.');fail(hostile&&a.troops<10,'At least 10 troops are needed to attack.');fail(!supply.spend(w.provinces,map,id,a.province,Math.ceil((steps*3+(hostile?12:0))*(isAdvanced(w)?globalThis.ConquestResearch.logisticsFactor(p.strategy.tech.logistics):1))),'Not enough food in this army’s connected territory.');a.moves-=steps;a.province=path.at(-2);
 if(isAdvanced(w)&&!hostile)a.fatigue=Math.min(100,a.fatigue+steps*5);
 if(!hostile){a.province=i;record(w,`${p.name}: ${a.name} marches to ${map[i].name}.`);return;}
 const enemy=defense(w,i),attack=isAdvanced(w)?strategy.power(a,map[i].terrain,s.fort,p.strategy.tech.warfare):a.troops,strength=attack*(.85+random(w)*.3);
 if(isAdvanced(w)){w.diplomacy.treaties=w.diplomacy.treaties.filter(t=>!(t.type==='trade'&&t.parties.includes(id)&&t.parties.includes(s.owner)));a.fatigue=Math.min(100,a.fatigue+15);}
 if(strength>=enemy){const lost=Math.min(a.troops-1,Math.ceil(enemy*(.25+random(w)*.25)));a.troops-=lost;retreat(w,i,id,0);a.province=i;record(w,`${p.name} captures ${map[i].name} with ${a.name}, losing ${lost} troops.`);}else{const lost=Math.ceil(a.troops*(.3+random(w)*.2));a.troops-=lost;s.garrison=Math.max(10,s.garrison-Math.ceil(lost*.45));record(w,`${a.name} is repelled at ${map[i].name}, losing ${lost} troops.`);}
 if(isAdvanced(w)){a.morale=Math.max(20,Math.min(100,a.morale+(strength>=enemy?8:-15)));if(strength>=enemy)a.experience=Math.min(5,a.experience+1);}
 w.armies=w.armies.filter(a=>a.troops>0);checkWinner(w);
 // Eliminating an unready kingdom must not stall players who are already ready.
 if(w.phase==='playing'&&w.players.filter(p=>!p.eliminated).every(p=>p.ready))advanceSeason(w);
}
export function publicState(w,id){prepareSupply(w);const me=player(w,id);return{code:w.code,startPackage:w.startPackage||null,mode:worldRules(w).id,modeTitle:worldRules(w).title,goal:worldRules(w).goal,minPlayers:worldRules(w).minPlayers,maxPlayers:worldRules(w).maxPlayers,startProvinces:worldRules(w).startProvinces,startProvincesMax:worldRules(w).startProvincesMax||worldRules(w).startProvinces,phase:w.phase,revision:w.revision,turn:w.turn,host:w.host,winner:w.winner,you:id,accountSaved:!!me.accountId,armyNameStyle:me.armyNameStyle||'standard',strategy:isAdvanced(w)?{...me.strategy,economy:economy(w,me),diplomacy:w.diplomacy}:null,defenses:isAdvanced(w)?w.provinces.map((_,i)=>defense(w,i)):null,players:w.players.map(p=>({id:p.id,name:p.name,color:p.color,capital:p.capital,ready:p.ready,eliminated:p.eliminated,deploymentReady:!!p.deploymentReady,warfare:p.strategy?.tech.warfare||0,lands:territories(w,p.id).length,troops:troops(w,p.id)})),gold:me.gold,food:me.food,provinces:w.provinces.map((p,i)=>{const {foodStock,...data}=p;data.garrison=garrisons.strength(w.provinces,map,i);return p.owner===id?{...data,foodStock}:data;}),armies:w.armies,logs:w.logs};}
