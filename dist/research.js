'use strict';
// Technology definitions and calculations shared by the server and research-map UI.
globalThis.ConquestResearch=Object.freeze((()=>{
 const maxLevel=10;
 const branches=Object.freeze({
  warfare:{label:'Warfare',color:'#dca16d',requires:'logistics',names:['Drill formations','Shield discipline','Field archery','Cavalry maneuvers','Combined arms','Battle signals','Officer corps','Army organization','Veteran academies','Mastery of war']},
  commerce:{label:'Commerce',color:'#d3c960',requires:'engineering',names:['Local markets','Trade routes','Guild charters','Minting standards','Merchant houses','Regional fairs','Treasury administration','Commercial law','Banking networks','Imperial exchange']},
  logistics:{label:'Logistics',color:'#63c9bc',requires:'commerce',names:['Grain stores','Supply carts','Military roads','Forward depots','Convoy escorts','Quartermasters','Regional granaries','Campaign planning','Supply networks','Imperial logistics']},
  engineering:{label:'Engineering',color:'#9db5ff',requires:'warfare',names:['Siegecraft','Reinforced frames','Counterweights','Field workshops','Sapper training','Improved winches','Siege depots','Advanced mechanisms','Siege coordination','Master engineers']}
 });
 const valid=(branch,level)=>typeof branch==='string'&&Object.hasOwn(branches,branch)&&Number.isInteger(level)&&level>=1&&level<=maxLevel;
 const cost=level=>Math.round(250*level*(1+.25*Math.max(0,level-3))/25)*25;
 const duration=level=>2+Math.floor((level-1)/3);
 const logisticsFactor=level=>1-.1*Math.min(3,level)-.04*Math.max(0,Math.min(maxLevel,level)-3);
 function prerequisites(branch,level){const result=level>1?[{branch,level:level-1}]:[];if(level>=4)result.push({branch:branches[branch].requires,level:level>=10?6:level>=7?4:2});return result;}
 function missing(tech,branch,level){return prerequisites(branch,level).filter(p=>(tech[p.branch]||0)<p.level);}
 function benefit(branch,level){return branch==='warfare'?'+'+(8*level)+'% army power':branch==='commerce'?'+'+(10*level)+'% tax income':branch==='engineering'?'+'+(20*level)+'% siege garrison damage':Math.round((1-logisticsFactor(level))*100)+'% less march/attack food';}
 function node(branch,level){if(!valid(branch,level))throw new Error('Choose a valid technology.');return{branch,level,name:branches[branch].names[level-1],cost:cost(level),duration:duration(level),benefit:benefit(branch,level),prerequisites:prerequisites(branch,level)};}
 return{maxLevel,branches,valid,cost,duration,logisticsFactor,prerequisites,missing,benefit,node};
})());