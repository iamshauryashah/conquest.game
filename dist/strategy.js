'use strict';
// Shared battle math for the authoritative server and the battle preview.
globalThis.ConquestStrategy=Object.freeze((()=>{
 const units=Object.freeze({infantry:{label:'Infantry',cost:50},archers:{label:'Archers',cost:75},cavalry:{label:'Cavalry',cost:110},siege:{label:'Siege crews',cost:140}});
 const formations=Object.freeze({balanced:'Balanced',assault:'Assault',shield:'Shield wall',skirmish:'Skirmish'});
 const taxes=Object.freeze({low:{income:.75,unrest:-8},normal:{income:1,unrest:-2},high:{income:1.35,unrest:10}});
 function resize(a,total=a.troops){
  const old=a.units||{infantry:a.troops,archers:0,cavalry:0,siege:0},sum=Object.values(old).reduce((n,v)=>n+v,0);
  const entries=Object.keys(units).map((key,index)=>{const exact=sum?total*(old[key]||0)/sum:key==='infantry'?total:0;return{key,index,count:Math.floor(exact),fraction:exact-Math.floor(exact)};});
  let left=total-entries.reduce((n,x)=>n+x.count,0);for(const e of [...entries].sort((a,b)=>b.fraction-a.fraction||a.index-b.index))if(left>0){e.count++;left--;}
  return Object.fromEntries(entries.map(e=>[e.key,e.count]));
 }
 function initialize(a){a.units=resize(a);a.morale??=80;a.fatigue??=0;a.experience??=0;a.formation??='balanced';}
 function power(a,terrain,fort=0,warfare=0,defending=false){
  const u=resize(a),rough=['Forest','Hills','Mountains'].includes(terrain);
  let base=u.infantry+u.archers*(terrain==='Forest'?1.5:1.25)+u.cavalry*(rough?.9:1.6)+u.siege*(defending?.6:fort?1.8:.5);
  let formation=a.formation==='assault'?(defending?.85:1.2):a.formation==='shield'?(defending?1.2:.85):a.formation==='skirmish'?(terrain==='Forest'?1.15:.95):1;
  return base*formation*(.5+(a.morale??80)/200)*(1-(a.fatigue||0)/200)*(1+.08*warfare)*(1+.05*(a.experience||0));
 }
 const terrainFactor=t=>t==='Mountains'?1.55:t==='Hills'?1.2:t==='Forest'?1.15:1;
 function defense(province,terrain,armies,warfare=0){return Math.round((province.garrison+armies.reduce((n,a)=>n+power(a,terrain,province.fort,warfare,true),0))*terrainFactor(terrain)*(1+.3*province.fort));}
 function forecast(a,province,terrain,defenders,attackTech=0,defenseTech=0){const attack=power(a,terrain,province.fort,attackTech),guard=defense(province,terrain,defenders,defenseTech);return{attack,defense:guard,chance:Math.max(0,Math.min(1,(1.15-guard/Math.max(.01,attack))/.3))};}
 return{units,formations,taxes,resize,initialize,power,defense,forecast};
})());
