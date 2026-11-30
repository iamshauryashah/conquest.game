'use strict';
// The same connected-territory rules run in single-player and the multiplayer server.
globalThis.ConquestSupply=Object.freeze((()=>{
 const integer=n=>Number.isFinite(n)?Math.max(0,Math.floor(n)):0;
 function distribute(provinces,ids,amount){
  amount=integer(amount);if(!ids.length)return;
  const each=Math.floor(amount/ids.length),extra=amount%ids.length;
  ids.forEach((id,index)=>{provinces[id].foodStock=each+(index<extra?1:0);});
 }
 function sync(provinces,owner,account){account.food=provinces.reduce((n,p)=>n+(p.owner===owner?integer(p.foodStock):0),0);return account.food;}
 function ensure(provinces,owner,account){
  const ids=provinces.flatMap((p,i)=>p.owner===owner?[i]:[]);
  if(account.supplyVersion!==1){distribute(provinces,ids,account.food);account.supplyVersion=1;}
  for(const i of ids)provinces[i].foodStock=integer(provinces[i].foodStock);
  sync(provinces,owner,account);
 }
 function regions(provinces,map,owner,armies=[]){
  const seen=new Set(),byProvince=new Map(),result=[];
  for(let i=0;i<provinces.length;i++)if(provinces[i].owner===owner&&!seen.has(i)){
   const ids=[i];seen.add(i);for(let h=0;h<ids.length;h++)for(const n of map[ids[h]].neighbors)if(provinces[n].owner===owner&&!seen.has(n)){seen.add(n);ids.push(n);}
   const region={provinces:ids,armies:[]};for(const id of ids)byProvince.set(id,region);result.push(region);
  }
  const stranded=new Map();for(const a of armies){let region=byProvince.get(a.province);if(!region){region=stranded.get(a.province);if(!region){region={provinces:[],armies:[]};stranded.set(a.province,region);result.push(region);}}region.armies.push(a);}
  return result.map(region=>{
   const stock=region.provinces.reduce((n,i)=>n+integer(provinces[i].foodStock),0),harvest=region.provinces.reduce((n,i)=>n+(map[i].terrain==='Farmland'?35:20)+integer(provinces[i].farm)*25,0),civilian=region.provinces.length*2,troops=region.armies.reduce((n,a)=>n+a.troops,0),upkeep=Math.ceil(troops/10),available=Math.max(0,stock+harvest-civilian);
   return{...region,stock,harvest,civilian,troops,upkeep,atRisk:Math.max(0,troops-available*10)};
  });
 }
 function at(provinces,map,owner,province,armies=[]){return regions(provinces,map,owner,armies).find(r=>r.provinces.includes(province)||r.armies.some(a=>a.province===province))||{provinces:[],armies:[],stock:0,harvest:0,civilian:0,troops:0,upkeep:0,atRisk:0};}
 function spend(provinces,map,owner,province,amount){
  const region=at(provinces,map,owner,province);if(region.stock<amount)return false;
  distribute(provinces,region.provinces,region.stock-amount);return true;
 }
 function settle(provinces,map,owner,armies){
  const losses=[];
  for(const region of regions(provinces,map,owner,armies)){
   let available=Math.max(0,region.stock+region.harvest-region.civilian);
   if(region.troops>available*10){
    const capacity=Math.floor(available*10),allocations=region.armies.map((a,index)=>{const exact=capacity*a.troops/region.troops;return{a,index,keep:Math.floor(exact),fraction:exact-Math.floor(exact)};});
    let remaining=capacity-allocations.reduce((n,x)=>n+x.keep,0);
    for(const x of [...allocations].sort((a,b)=>b.fraction-a.fraction||a.index-b.index))if(remaining>0){x.keep++;remaining--;}
    for(const x of allocations){const lost=x.a.troops-x.keep;if(lost)losses.push({armyId:x.a.id,name:x.a.name,lost,province:x.a.province});x.a.troops=x.keep;}
   }
   const survivors=region.armies.reduce((n,a)=>n+a.troops,0);
   distribute(provinces,region.provinces,Math.min(1e9,Math.max(0,available-Math.ceil(survivors/10))));
  }
  return losses;
 }
 return{ensure,sync,regions,at,spend,settle};
})());
