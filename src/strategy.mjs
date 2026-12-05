import '../dist/research.js';
const research=globalThis.ConquestResearch;
import '../dist/strategy.js';
export const strategy=globalThis.ConquestStrategy;
export const isAdvanced=w=>w.mode==='grand-strategy';
export function initializeEmpire(w,p){
 p.strategy={tax:'normal',unrest:10,tech:{warfare:0,commerce:0,logistics:0,engineering:0},project:null};
 for(const a of w.armies.filter(a=>a.owner===p.id)){a.units={infantry:80,archers:40,cavalry:20,siege:10};strategy.initialize(a);}
 w.diplomacy??={offers:[],treaties:[]};
}
export function normalizeArmies(w){if(isAdvanced(w))for(const a of w.armies)strategy.initialize(a);}
export function economy(w,p){
 const base=w.provinces.filter(s=>s.owner===p.id).reduce((n,s)=>n+26+s.market*20,0),s=p.strategy;
 const trade=w.diplomacy.treaties.some(t=>t.type==='trade'&&t.parties.includes(p.id)&&t.expires>w.turn)?1.1:1;
 const gross=Math.floor(base*strategy.taxes[s.tax].income*(1+.1*s.tech.commerce)*(s.unrest>=50?.75:1)*trade);
 const wages=Math.ceil(w.armies.filter(a=>a.owner===p.id).reduce((n,a)=>n+a.troops,0)/10)*2;
 return{gross,wages,net:gross-wages};
}
export function protectedByTruce(w,a,b){return w.diplomacy.treaties.some(t=>t.type==='truce'&&t.expires>w.turn&&t.parties.includes(a)&&t.parties.includes(b));}
export function advancedAction(w,p,action,args,c){
 const {fail,spend,unit,province,record,map,supply}=c,s=p.strategy;
 if(action==='tax'){fail(typeof args.level!=='string'||!Object.hasOwn(strategy.taxes,args.level),'Choose a valid tax level.');s.tax=args.level;record(w,`${p.name} sets ${s.tax} taxes.`);return true;}
 if(action==='research'){
  fail(typeof args.branch!=='string'||!Object.hasOwn(s.tech,args.branch),'Choose a research branch.');fail(!!s.project,'Finish the current research project first.');fail(s.tech[args.branch]>=research.maxLevel,'This technology is complete.');
  const level=s.tech[args.branch]+1,missing=research.missing(s.tech,args.branch,level);fail(missing.length>0,'Requires '+missing.map(p=>research.branches[p.branch].label+' level '+p.level).join(' and ')+'.');spend(p,research.cost(level));s.project={branch:args.branch,level,remaining:research.duration(level)};record(w,`${p.name} begins ${args.branch} research, level ${level}.`);return true;
 }
 if(action==='diplomacy'){
  const other=w.players.find(o=>o.id===args.playerId);fail(!other||other===p||other.eliminated,'Choose a surviving rival kingdom.');
  const pair=t=>t.parties.includes(p.id)&&t.parties.includes(other.id);
  if(args.decision==='offer'){
   fail(!['truce','trade'].includes(args.type),'Choose a truce or trade agreement.');
   fail(w.diplomacy.offers.some(o=>pair(o)&&o.type===args.type)||w.diplomacy.treaties.some(t=>pair(t)&&t.type===args.type&&t.expires>w.turn),'This agreement already exists.');
   w.diplomacy.offers.push({from:p.id,to:other.id,parties:[p.id,other.id],type:args.type,expires:w.turn+2});record(w,`${p.name} offers ${other.name} a ${args.type} agreement.`);
  }else{
   fail(!['accept','decline'].includes(args.decision),'Choose a diplomatic response.');const offer=w.diplomacy.offers.find(o=>o.from===other.id&&o.to===p.id&&o.type===args.type&&o.expires>w.turn);fail(!offer,'This offer is no longer available.');
   if(args.decision==='accept')w.diplomacy.treaties.push({parties:offer.parties,type:offer.type,expires:w.turn+3});w.diplomacy.offers=w.diplomacy.offers.filter(o=>o!==offer);record(w,`${p.name} ${args.decision}s the ${offer.type} offer from ${other.name}.`);
  }return true;
 }
 if(!['recruit','formation','rest','siege'].includes(action))return false;
 const a=unit(w,p,args.armyId);strategy.initialize(a);
 if(action==='formation'){fail(typeof args.formation!=='string'||!Object.hasOwn(strategy.formations,args.formation),'Choose a formation.');fail(a.moves!==3,'Set formation before moving this season.');a.formation=args.formation;return true;}
 if(action==='rest'){fail(a.moves!==3,'Rest requires all three moves.');a.moves=0;a.morale=Math.min(100,a.morale+15);a.fatigue=Math.max(0,a.fatigue-30);return true;}
 if(action==='recruit'){
  fail(w.provinces[a.province].owner!==p.id,'Recruit only on owned land.');fail(typeof args.type!=='string'||!Object.hasOwn(strategy.units,args.type),'Choose a troop type.');fail(a.troops>1000000,'This army is too large.');spend(p,strategy.units[args.type].cost);a.units[args.type]+=30;a.troops+=30;a.morale=Math.max(20,a.morale-3);record(w,`${a.name} recruits 30 ${strategy.units[args.type].label.toLowerCase()}.`);return true;
 }
 const target=province(w,args.target);fail(target.owner===p.id||!map[a.province].neighbors.includes(args.target),'Siege an adjacent hostile province.');fail(protectedByTruce(w,p.id,target.owner),'A truce protects this province.');fail(target.fort<1,'There are no walls to besiege.');fail(a.units.siege<10,'At least 10 siege crew troops are needed.');fail(a.moves<2,'A siege requires two moves.');fail(!supply.spend(w.provinces,map,p.id,a.province,15),'A siege needs 15 local food.');
 w.diplomacy.treaties=w.diplomacy.treaties.filter(t=>!(t.type==='trade'&&t.parties.includes(p.id)&&t.parties.includes(target.owner)));
 a.moves-=2;target.fort--;const damage=Math.ceil(a.units.siege*.7*(1+.2*s.tech.engineering));target.garrison=Math.max(0,target.garrison-damage);a.troops-=Math.min(a.troops-1,Math.ceil(a.troops*.05));a.fatigue=Math.min(100,a.fatigue+15);record(w,`${a.name} breaches one wall level at ${map[args.target].name}, inflicting ${damage} garrison casualties.`);return true;
}
export function endAdvancedSeason(w,p,map,record){
 const s=p.strategy;
 s.unrest=Math.max(0,Math.min(100,s.unrest+strategy.taxes[s.tax].unrest));
 if(s.project&&--s.project.remaining===0){s.tech[s.project.branch]=s.project.level;record(w,`${p.name} completes ${s.project.branch} level ${s.project.level}.`);s.project=null;}
 if(s.unrest>=80){const i=w.provinces.findIndex((v,i)=>v.owner===p.id&&i!==p.capital&&!w.armies.some(a=>a.province===i));if(i>=0){w.provinces[i].owner='free';w.provinces[i].garrison=40;w.provinces[i].fort=Math.max(0,w.provinces[i].fort-1);s.unrest-=15;record(w,`${map[i].name} rebels against ${p.name}'s taxes.`);}}
 for(const a of w.armies.filter(a=>a.owner===p.id)){a.morale=Math.min(100,a.morale+8);a.fatigue=Math.max(0,a.fatigue-20);}
}
