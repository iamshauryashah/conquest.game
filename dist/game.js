'use strict';
const $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg';
const FACTIONS={player:{name:'Kingdom of Alden',color:'#9caf83'},varyn:{name:'House Varyn',color:'#c39b85'},frost:{name:'Frosthold',color:'#b1adc3'},sun:{name:'Sunreach',color:'#d7c18b'},free:{name:'Free lands',color:'#d4cfb2'}};
const FORT_COSTS=[60,80,150];
const WORLD={width:WORLD_MAP.width,height:WORLD_MAP.height,goal:72};
const geometry=WORLD_MAP.provinces;
function startingOwner(p){return p.owner;}
const HOME_ZOOM=3;
let locatedArmyId=null;
let state,selected=13,zoom=HOME_ZOOM,camera={x:geometry[13].x,y:geometry[13].y},toastTimer,drag=null,suppressClick=false,mapBuilt=false,showDefence=false;
function initial(){return{version:4,turn:0,gold:180,food:150,armies:[{id:1,name:"Royal Army",province:13,troops:90,moves:ARMY_MOVES}],activeArmyId:1,nextArmyId:2,ended:false,seed:9328,provinces:geometry.map((p,i)=>({owner:startingOwner(p,i),garrison:[13,19].includes(i)?25:25+(i*17%35),market:0,farm:0,fort:0})),logs:[{turn:0,text:'Your banner rises over Alden. A new kingdom is born.'},{turn:0,text:'Your council advises securing the neighboring free lands.'}]};}
function rand(){state.seed=(Math.imul(state.seed,1664525)+1013904223)>>>0;return state.seed/4294967296;}
function owned(){return state.provinces.map((p,i)=>p.owner==='player'?i:-1).filter(i=>i>=0);}
function prepareLocalSupply(){ConquestSupply.ensure(state.provinces,'player',state);}
function selectedSupply(army=activeArmy()){prepareLocalSupply();return ConquestSupply.at(state.provinces,geometry,'player',army?.province,state.armies);}
function income(){prepareLocalSupply();let ids=owned();return{gold:ids.reduce((s,i)=>s+26+state.provinces[i].market*20,0),food:ids.reduce((s,i)=>s+(geometry[i].terrain==='Farmland'?35:20)+state.provinces[i].farm*25,0),upkeep:ConquestSupply.regions(state.provinces,geometry,'player',state.armies).reduce((n,r)=>n+r.upkeep+r.civilian,0)};}
function date(turn=state.turn){return ['Spring','Summer','Autumn','Winter'][turn%4]+' '+(1248+Math.floor(turn/4));}
function log(text){state.logs.unshift({turn:state.turn,text});state.logs=state.logs.slice(0,30);}
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4000);}
function save(){try{localStorage.setItem('crown-conquest-v1',JSON.stringify(state));$('savebadge').textContent='● AUTOSAVED';}catch{$('savebadge').textContent='SESSION ONLY';}}
function defense(i){let p=state.provinces[i],t=geometry[i].terrain;return Math.round(provinceGarrison(i)*(t==='Mountains'?1.55:t==='Hills'?1.2:t==='Forest'?1.15:1)*(1+p.fort*.3));}
function adjacent(i){return geometry[i].neighbors.some(n=>state.provinces[n].owner==='player');}
function render(){prepareLocalSupply();$('food').title='Total food stores. Each army can use only stores in its connected friendly territory.';ensureArmyColors();let inc=income(),lands=owned().length;$('gold').innerHTML=state.gold+' <em>+'+inc.gold+'</em>';$('food').innerHTML=state.food+' <em>+'+(inc.food-inc.upkeep)+'</em>';$('army').innerHTML=totalTroops()+' <em>in '+state.armies.length+(state.armies.length===1?' army':' armies')+'</em>';$('realm').innerHTML=lands+' <em>/ '+geometry.length+'</em>';$('date').textContent=date();$('progresscount').textContent=Math.min(lands,WORLD.goal)+' / '+WORLD.goal;$('progress').style.width=Math.min(100,lands/WORLD.goal*100)+'%';$('rank').textContent=lands>=WORLD.goal?'An empire, forged by you':lands>=10?'A rising great power':lands>=5?'A kingdom on the rise':'A humble beginning';$('goldincome').textContent='+'+inc.gold;$('foodincome').textContent='+'+inc.food;$('upkeep').textContent='−'+inc.upkeep+' food';$('advice').textContent=state.armies.some(a=>a.moves>0)?'Each army can cross up to 3 provinces per season. Position troops where you need them.':'End the season to restore army movement and collect income.';renderChronicle();$('endturn').disabled=owned().length===0;renderMap();renderProvince();renderArmies();save();}
function renderChronicle(){
  const entries=$('logs'),content=state.logs.map(l=>`<div class="log"><time>${date(l.turn)}</time><span>${escapeHTML(l.text)}</span></div>`).join('');
  // Leave the scroll position alone when other parts of the game update.
  if(entries.chronicleContent===content)return;
  entries.chronicleContent=content;entries.innerHTML=content;
}
function svg(tag,attrs,parent=$('map')){let el=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));parent.appendChild(el);return el;}
function renderMap(){
  const m=$('map');
  if(!mapBuilt){
    m.innerHTML='';
    const defs=svg('defs',{});
    defs.innerHTML='<pattern id="waves" width="80" height="42" patternUnits="userSpaceOnUse"><path d="M8 20q12-6 24 0t24 0" fill="none" stroke="#476e69" stroke-opacity=".15" stroke-width="1.5"/></pattern><pattern id="grain" width="37" height="31" patternUnits="userSpaceOnUse"><circle cx="4" cy="8" r=".7" fill="#344f36" opacity=".12"/><circle cx="23" cy="19" r=".6" fill="#fff8d7" opacity=".18"/></pattern>';
    // Reusable drawings keep every upgrade visible without duplicating SVG paths.
    const market=svg('symbol',{id:'market-icon',viewBox:'0 0 16 16'},defs);
    market.innerHTML='<path d="M3 7v7h10V7" fill="#bd8954" stroke="#63482f"/><path d="M2 6l2-4h8l2 4v2H2z" fill="#f1d994" stroke="#63482f" stroke-linejoin="round"/><path d="M6 2L5 8h3V2zm4 0l1 6h3V6l-2-4z" fill="#af5545"/><path d="M2 11h12v3H2z" fill="#e5bb78" stroke="#63482f"/><circle cx="5" cy="10" r="1" fill="#bc5440"/><circle cx="10" cy="10" r="1" fill="#738544"/>';
    const farm=svg('symbol',{id:'farm-icon',viewBox:'0 0 16 16'},defs);
    farm.innerHTML='<path d="M1 4h14v11H1z" fill="#bba36a" stroke="#65563b"/><path d="M3 7h10M3 10h10M3 13h10" stroke="#6b8042" stroke-width="2"/><path d="M4 7V4m4 3V4m4 3V4M4 10V8m4 2V8m4 2V8M4 13v-2m4 2v-2m4 2v-2" stroke="#d9d482" stroke-width="1.2" stroke-linecap="round"/>';
    const wall=svg('symbol',{id:'wall-icon',viewBox:'0 0 20 14'},defs);
    wall.innerHTML='<path d="M1 13V3h3v3h3V3h3v3h3V3h3v3h3v7z" fill="#aaa99b" stroke="#4b514b" stroke-linejoin="round"/><path d="M1 9h18M5 6v3m8-3v3m-4 0v4m7-4v4" fill="none" stroke="#73796e"/><path d="M8 13V9a2 2 0 014 0v4" fill="#424c42"/>';
    const strongWall=svg('symbol',{id:'strong-wall-icon',viewBox:'0 0 30 22'},defs);
    strongWall.innerHTML='<path d="M2 21V2h3v3h3V2h3v7h8V2h3v3h3V2h3v19z" fill="#929c97" stroke="#343e3b" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 12V7h3v3h4V7h3v5" fill="#b6bcb1" stroke="#343e3b"/><path d="M2 8h8m10 0h8M2 13h26M2 17h26M6 8v5m18-5v5M5 17v4m20-4v4M10 13v4m10-4v4" stroke="#5a6862" fill="none"/><path d="M12 21v-6a3 3 0 016 0v6" fill="#29372f" stroke="#d1c9a8"/><path d="M14 15v6m2-6v6" stroke="#88907d"/><path d="M1 21h28" stroke="#343e3b" stroke-width="2"/>';
    const citadel=svg('symbol',{id:'citadel-wall-icon',viewBox:'0 0 40 28'},defs);
    citadel.innerHTML='<path d="M2 27V5h3v3h3V5h3v7h5V2h3v3h3V2h3v10h4V5h3v3h3V5h3v22z" fill="#899792" stroke="#293d36" stroke-width="1.7" stroke-linejoin="round"/><path d="M11 17v-5h4v3h10v-3h4v5" fill="#c2c6b5" stroke="#293d36"/><path d="M2 12h9m18 0h9M2 19h36M2 23h36M6 12v7m28-7v7M8 23v4m24-4v4M12 19v4m16-4v4" stroke="#4f655b" fill="none"/><path d="M15 27v-7a5 5 0 0110 0v7" fill="#23372e" stroke="#ddd4ae" stroke-width="1.5"/><path d="M18 19v8m4-8v8M16 23h8" stroke="#a1a78e"/><path d="M18 10h4v4h-4zM5 14h3v3H5zm27 0h3v3h-3z" fill="#2e4538"/><path d="M1 27h38" stroke="#293d36" stroke-width="2"/>';
    const clip=svg('clipPath',{id:'continent'},defs);svg('path',{d:WORLD_MAP.outline},clip);
    svg('rect',{width:WORLD.width,height:WORLD.height,fill:'#a9c6c0'});
    svg('rect',{width:WORLD.width,height:WORLD.height,fill:'url(#waves)'});
    svg('path',{d:WORLD_MAP.outline,fill:'#dedac0',stroke:'#6f9690','stroke-width':28,'stroke-opacity':.25,'stroke-linejoin':'round'});
    svg('path',{d:WORLD_MAP.outline,fill:'#dedac0',stroke:'#dce1c9','stroke-width':10,'stroke-linejoin':'round'});
    const lands=svg('g',{id:'territories'});
    for(const p of geometry){
      const el=svg('path',{id:'region-'+p.id,d:p.d,class:'region',tabindex:p.id===selected?0:-1,role:'button','data-province':p.id},lands);
      const title=svg('title',{},el);title.textContent=p.name;
      el.addEventListener('click',()=>{if(!suppressClick)select(p.id);});
      el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(p.id);}});
    }
    const textures=svg('g',{id:'terrain-detail',class:'deco','clip-path':'url(#continent)',opacity:.38});
    for(const [t,d] of Object.entries(WORLD_MAP.decor))svg('path',{d,fill:t==='Forest'?'#4a704e':'none',stroke:t==='Farmland'?'#8a8549':'#5a704e','stroke-width':1.3},textures);
    const rivers=svg('g',{class:'deco','clip-path':'url(#continent)',fill:'none',stroke:'#75aaa9','stroke-width':4,'stroke-linecap':'round'});
    for(const d of ['M1590 380 Q1510 570 1550 690 T1500 970 Q1450 1070 1500 1200 T1470 1460 Q1380 1630 1440 1760 T1370 2060 Q1350 2200 1420 2400','M2280 590 Q2180 670 2160 810 T2010 1050 Q1990 1210 2120 1320 T2180 1530 Q2140 1610 2250 1750 T2310 1950 Q2290 2140 2420 2310','M2880 1000 Q2690 1040 2660 1170 T2410 1290 Q2240 1290 2120 1320','M800 680 Q880 830 840 950 T880 1190 Q950 1380 870 1540 T900 1800 Q920 2000 800 2110'])svg('path',{d},rivers);
    svg('rect',{width:WORLD.width,height:WORLD.height,fill:'url(#grain)','clip-path':'url(#continent)',class:'deco'});
    svg('path',{id:'empire-frontiers',fill:'none',stroke:'#4a5946','stroke-width':3.4,'stroke-opacity':.8,'stroke-linejoin':'round',class:'deco'});
    svg('path',{id:'player-frontiers',fill:'none',stroke:'#ecd592','stroke-width':4.4,'stroke-linejoin':'round',class:'deco'});
    const towns=svg('g',{id:'towns',class:'deco'}),labels=svg('g',{id:'province-labels',class:'deco'});
    for(const p of geometry){
      svg('circle',{cx:p.x,cy:p.y-3,r:2.5,fill:'#46533b',stroke:'#e9dfbb','stroke-width':.6},towns);
      const t=svg('text',{x:p.x,y:p.y-24,id:'label-'+p.id,class:'maplabel'+(p.id===13?' capital':'')},labels);t.textContent=p.name;
    }
    const improvements=svg('g',{id:'province-improvements',class:'deco','aria-hidden':'true'});
    for(const p of geometry)svg('g',{id:'improvements-'+p.id,transform:`translate(${p.x} ${p.y})`},improvements);
    const defences=svg('g',{id:'province-defences',class:'deco','aria-hidden':'true',display:'none'});
    for(const p of geometry)svg('text',{id:'defence-'+p.id,x:p.x,y:p.y+28,class:'map-defence'},defences);
    svg('g',{id:'empire-labels',class:'deco'});
    svg('path',{id:'located-province',class:'located-province deco'});
    svg('path',{id:'selected-outline',fill:'none',stroke:'#fff0b9','stroke-width':4,'stroke-linejoin':'round',class:'deco'});
    mapBuilt=true;
  }
  for(const p of geometry){const owner=state.provinces[p.id].owner,el=$('region-'+p.id);el.setAttribute('fill',FACTIONS[owner].color);el.setAttribute('aria-label',`${p.name}, ${FACTIONS[owner].name}, ${p.terrain}, ${state.provinces[p.id].market||0} markets, ${state.provinces[p.id].farm||0} farms, level ${state.provinces[p.id].fort||0} defences`);el.setAttribute('tabindex',p.id===selected?0:-1);el.classList.toggle('selected',p.id===selected);$('label-'+p.id).classList.toggle('owned-label',owner==='player');$('label-'+p.id).setAttribute('y',p.y-24);}
  renderProvinceImprovements();renderProvinceDefences();
  let frontiers='',player='';for(const e of WORLD_MAP.edges){const a=state.provinces[e.a].owner,b=state.provinces[e.b].owner;if(a!==b){if(a!=='free'||b!=='free')frontiers+=e.d;if(a==='player'||b==='player')player+=e.d;}}
  const located=state.armies.find(a=>a.id===locatedArmyId);$('located-province').setAttribute('d',located?geometry[located.province].d:'');
  $('empire-frontiers').setAttribute('d',frontiers);$('player-frontiers').setAttribute('d',player);$('selected-outline').setAttribute('d',geometry[selected].d);
  const labels=$('empire-labels');labels.innerHTML='';
  for(const f of ['frost','varyn','sun']){const members=geometry.filter(p=>state.provinces[p.id].owner===f);if(!members.length)continue;const cx=members.reduce((s,p)=>s+p.x,0)/members.length,cy=members.reduce((s,p)=>s+p.y,0)/members.length;const center=members.reduce((a,b)=>Math.hypot(a.x-cx,a.y-cy)<Math.hypot(b.x-cx,b.y-cy)?a:b);const t=svg('text',{x:center.x,y:center.y,class:'empirelabel'},labels);t.textContent=FACTIONS[f].name.toUpperCase();}
  updateCamera();renderArmyMap();
}
// Distance to the nearest province edge keeps the whole icon group inside its border.
const provinceIconRadii=geometry.map(p=>{
  const points=[...p.d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(m=>[+m[1],+m[2]]);
  return Math.min(...points.map(([x,y],i)=>{
    const [bx,by]=points[(i+1)%points.length],dx=bx-x,dy=by-y;
    const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(p.x-x-t*dx,p.y-y-t*dy);
  }));
});
function renderProvinceImprovements(){
  for(const p of geometry){
    const province=state.provinces[p.id],markets=province.market||0,farms=province.farm||0,fort=province.fort||0;
    const group=$('improvements-'+p.id),signature=markets+':'+farms+':'+fort;
    // Most updates only move armies or change selection. Rebuild changed buildings only.
    if(group.improvementLevels===signature)continue;
    group.improvementLevels=signature;group.innerHTML='';
    const wallWidth=fort?(fort>=3?40:fort===2?30:20):0,wallHeight=fort?(fort>=3?28:fort===2?22:14):0;
    const rows=(markets?1:0)+(farms?1:0),rowHeight=rows?rows*16-2:0;
    const rowWidth=Math.max(markets,farms)*16-(rows?2:0),gap=fort&&rows?4:0;
    // Reserve the level-three wall's space so upgrading never shrinks the group.
    const wallSlotWidth=fort?40:0;
    const width=wallSlotWidth+gap+rowWidth,height=Math.max(fort?28:0,rowHeight);
    const scale=width?Math.min(1,provinceIconRadii[p.id]*.85/Math.hypot(width/2,height/2)):1;
    group.setAttribute('transform',`translate(${p.x} ${p.y}) scale(${scale})`);
    const rowCenter=(wallSlotWidth+gap)/2;
    for(const [type,count,y] of [['market',markets,-rowHeight/2],['farm',farms,-rowHeight/2+(markets?16:0)]]){
      for(let i=0;i<count;i++)svg('use',{href:'#'+type+'-icon',x:rowCenter+(i-(count-1)/2)*16-7,y,width:14,height:14,'data-building':type},group);
    }
    if(fort)svg('use',{href:fort>=3?'#citadel-wall-icon':fort===2?'#strong-wall-icon':'#wall-icon',x:-width/2+(wallSlotWidth-wallWidth)/2,y:-wallHeight/2,width:wallWidth,height:wallHeight,'data-building':'fort','data-level':fort},group);
  }
}
function renderProvinceDefences(){
  $('province-defences').setAttribute('display',showDefence?'inline':'none');
  if(!showDefence)return;
  for(const p of geometry)$('defence-'+p.id).textContent=state.provinces[p.id].owner==='player'?localDefense(p.id):defense(p.id);
}
$('show-defence').onchange=()=>{showDefence=$('show-defence').checked;renderProvinceDefences();};
function select(i){locatedArmyId=null;selected=i;$('maphint').textContent=geometry[i].name+' · '+geometry[i].terrain;renderMap();renderProvince();}
function actionButton(label,cost,fn,disabled=false,primary=false){let b=document.createElement('button');b.className='action'+(primary?' primary':'');b.innerHTML=`<span>${escapeHTML(label)}</span><small>${escapeHTML(cost)}</small>`;b.disabled=disabled;b.addEventListener('click',fn);return b;}
function combatGuide() {
  const online = typeof multiplayer !== 'undefined' && !!multiplayer.session;
  return `<details class="combat-guide"><summary>How battles, casualties, and defenses work</summary>
  <p><b>Defense</b> = (garrison + armies stationed here) × terrain × fort bonus, rounded to the nearest whole number. Plains and Farmland: ×1; Forest: ×1.15; Hills: ×1.20; Mountains: ×1.55. Fort levels 1 / 2 / 3: ×1.30 / ×1.60 / ×1.90. Terrain and walls multiply: 100 defending troops in hills behind level-1 walls give 156 defense. Walls protect this province; they do not boost attacks. Capture removes one wall level.</p>
  <p><b>Luck</b>: the attacking army rolls between 85% and 115% of its troop count. It wins if that strength meets or exceeds defense. A smaller army can win a close battle: 90 attackers against 100 defense have about a 13% chance. Defense above 115% of your troops cannot be beaten by luck. Forecasts include terrain, walls, and stationed defenders.</p>
  <p><b>Attacking casualties</b>: on victory, lose 25–50% of the enemy's defense strength (round up, keep at least 1 attacker). On defeat, lose 30–50% of your attacking troops (round up); the enemy garrison is reduced by 45% of your losses, rounded up, with a minimum remaining garrison of 10.</p>
  <p><b>Defending armies</b>: when their province falls, they lose 40% of stationed troops (rounded up), shared proportionally. Survivors retreat to adjacent friendly land with no moves left; surrounded survivors are lost. ${online?'On a successful player capture, the old garrison is replaced by 20 troops.':'Your successful captures replace the garrison with 20 troops; AI captures replace it with 55% of invasion power, rounded.'} Repelling an AI invasion costs stationed armies 12% of invasion power (rounded up, capped at their total troops). Rounding remainders are distributed one troop at a time.</p>
  <p>Only the selected army attacks. Other armies help only when defending their own province. Food shortages cause separate losses at season end.</p></details>`;
}
function renderProvince(){
  const i=selected,p=geometry[i],s=state.provinces[i],mine=s.owner==='player',army=activeArmy(),stationed=armiesAt(i);
  $('province').innerHTML=`<span class="eyebrow">${mine?'YOUR PROVINCE':'SCOUT REPORT'}</span><h2>${p.name}</h2><div class="terrain">${p.terrain==='Mountains'?'△':p.terrain==='Forest'?'♠':'⌁'} ${p.terrain} ${i===13?' · Ancestral capital':''}</div><span class="pill" style="color:${FACTIONS[s.owner].color}">${FACTIONS[s.owner].name}</span><div class="provstats"><div><small>${mine?'LOCAL DEFENSE':'ENEMY DEFENSE'}</small><strong>${mine?localDefense(i):defense(i)}</strong></div><div><small>${mine?'STATIONED TROOPS':'ENEMY TROOPS'}</small><strong>${mine?stationed.reduce((sum,a)=>sum+a.troops,0):provinceGarrison(i)}</strong></div><div><small>${mine?'GOLD / SEASON':'TERRAIN BONUS'}</small><strong>${mine?'+'+(26+s.market*20):p.terrain==='Mountains'?'+55%':p.terrain==='Hills'?'+20%':p.terrain==='Forest'?'+15%':'None'}</strong></div><div><small>${mine?'FOOD / SEASON':'FORTIFICATION'}</small><strong>${mine?'+'+((p.terrain==='Farmland'?35:20)+s.farm*25):s.fort?'Level '+s.fort:'None'}</strong></div></div><section id="march-panel" class="march-panel"></section><div class="actions" id="actions"></div><p class="note" id="provnote"></p>`;
  const panel=$('march-panel'),order=marchOrder(i,army);panel.setAttribute('style',army?'--army-color:'+armyColor(army):'');
  panel.innerHTML=`<span class="eyebrow">${army?escapeHTML(army.name.toUpperCase()):'ARMY ORDERS'}</span><p class="order-status">${order.ok?`${order.steps} / ${army.moves} moves · ${order.food} food`:escapeHTML(order.reason)}</p>`;
  if(order.ok){
    const route=document.createElement('p');route.className='route-description';route.textContent=order.path.map(n=>geometry[n].name).join(' · ');panel.append(route);
    if(order.attack){const enemy=defense(i),chance=Math.max(0,Math.min(1,(1.15-enemy/army.troops)/.3));const forecast=document.createElement('p');forecast.className='battlechance';forecast.textContent=`${army.troops} attackers vs ${enemy} defense · ${chance===0?'No chance of victory':chance===1?'Victory assured':`About ${Math.max(1,Math.min(99,Math.round(chance*100)))}% chance of victory`} · Luck: ±15%`;panel.append(forecast);
      const losses=document.createElement('p');losses.className='route-description';losses.textContent=`Attacker losses if victorious: ${Math.min(army.troops-1,Math.ceil(enemy*.25))}–${Math.min(army.troops-1,Math.ceil(enemy*.5))}; if repelled: ${Math.ceil(army.troops*.3)}–${Math.ceil(army.troops*.5)}.`;panel.append(losses);}
    panel.append(actionButton(order.attack?'Attack '+p.name:'March to '+p.name,`${order.steps} move${order.steps===1?'':'s'}`,()=>march(i),false,true));
  }
  if(army){const supply=selectedSupply(army),info=document.createElement('p');info.className='route-description';info.textContent=`Connected supply: ${supply.provinces.length} provinces · ${supply.stock} stored food · +${supply.harvest} harvest · ${supply.upkeep+supply.civilian} food needed per season. ${supply.atRisk?`${supply.atRisk} troops at risk of starvation next season in this pocket.`:'Enough food for next season.'}`;panel.append(info);}
  const explanation=document.createElement('div');explanation.innerHTML=combatGuide();panel.append(explanation);
  const actions=$('actions');
  if(mine){
    const border=ConquestGarrisons.border(state.provinces,geometry,i);const info=document.createElement('p');info.className='note';info.textContent=`${border?'Border':'Interior'} garrison: ${provinceGarrison(i)} troops. Interior defense uses at most 5 garrison troops; stationed armies defend at full strength.`;actions.append(info);
    if(border)actions.append(actionButton('Reinforce border garrison',s.garrison>=250?'Complete':'+25 troops · 50 gold',()=>reinforceGarrison(i),state.gold<50||s.garrison>=250));
    if(army&&army.province===i)actions.append(actionButton('Reinforce '+army.name,'30 troops · 50 gold',reinforceArmy,state.gold<50));
    for(const local of stationed.filter(a=>a.id!==army?.id))actions.append(actionButton('Command '+local.name,`${local.troops} troops · ${local.moves} moves`,()=>chooseArmy(local.id)));
    actions.append(actionButton('Raise new army here','30 troops · 50 gold',()=>raiseArmy(i),state.gold<50));
    actions.append(actionButton('Build market · '+s.market+'/3',s.market>=3?'Complete':'60 gold',()=>upgrade('market'),s.market>=3||state.gold<60));
    actions.append(actionButton('Expand farms · '+s.farm+'/3',s.farm>=3?'Complete':'55 gold',()=>upgrade('farm'),s.farm>=3||state.gold<55));
    actions.append(actionButton('Raise defenses · '+s.fort+'/3',s.fort>=3?'Complete':FORT_COSTS[s.fort]+' gold · +'+((s.fort+1)*30)+'% defence',()=>upgrade('fort'),s.fort>=3||state.gold<FORT_COSTS[s.fort]));
    $('provnote').textContent='New armies muster here and move next season. Reinforcements join only the selected army stationed here. Market: +20 gold · Farm: +25 food · Fort: +30% local defense per level, up to +90%.';
  }else $('provnote').textContent='Only the selected army fights. It must reach this border through friendly provinces, and it moves into the target only after victory.';
}
function upgrade(type){
  if(type==='recruit')return reinforceArmy();
  const p=state.provinces[selected],costs={market:60,farm:55,fort:FORT_COSTS[p.fort]},cost=costs[type];
  if(!cost||p.owner!=='player'||state.gold<cost||p[type]>=3)return;
  state.gold-=cost;p[type]++;
  log(`${geometry[selected].name}: ${type==='market'?'a new market brings prosperity.':type==='farm'?'farmland expands to feed the realm.':'new fortifications protect the garrison and stationed armies.'}`);render();
}
function attack(i){return march(i);}
function endTurn(){
  if(!owned().length)return;
  prepareLocalSupply();state.turn++;for(const a of state.armies)a.moves=ARMY_MOVES;
  const inc=income();state.gold+=inc.gold;
  for(const lost of ConquestSupply.settle(state.provinces,geometry,'player',state.armies))log(`${lost.name} loses ${lost.lost} troops to a local food shortage near ${geometry[lost.province].name}.`);
  state.armies=state.armies.filter(a=>a.troops>0);ConquestSupply.sync(state.provinces,'player',state);
  log(`The ${date().split(' ')[0].toLowerCase()} harvest brings ${inc.gold} gold and ${inc.food} food.`);
  for(const f of ['varyn','frost','sun']){
    const all=state.provinces.map((p,i)=>p.owner===f?i:-1).filter(i=>i>=0);
    all.forEach(i=>state.provinces[i].garrison=Math.min(100,state.provinces[i].garrison+3));
    if(rand()>.55)continue;
    const targets=[...new Set(all.flatMap(i=>geometry[i].neighbors))].filter(i=>state.provinces[i].owner==='free'||(state.turn>4&&state.provinces[i].owner==='player'));
    if(!targets.length)continue;
    const target=targets[Math.floor(rand()*targets.length)],p=state.provinces[target];
    if(p.owner==='player')invadeProvince(f,target,32+state.turn*2);
    else{captureProvince(target,f);p.garrison=30+Math.min(40,state.turn*2);log(`${FACTIONS[f].name} annexed ${geometry[target].name}.`);}
  }
  if(state.turn%4===0){const bonus=30+owned().length*5;state.gold+=bonus;log(`The spring fair adds ${bonus} gold to the treasury.`);}
  tidyArmies();render();checkEnd();toast(`A new season begins: ${date()}. Army movement restored.`);
}
function showModal(html){$('modalbody').innerHTML=html;$('modal').showModal();}
function checkEnd(){let n=owned().length;if(n>=WORLD.goal&&!state.ended){state.ended=true;save();showModal('<span class="eyebrow">THE CROWN IS YOURS</span><h2>Long live the emperor.</h2><p>From two humble provinces, you have united seventy-two lands beneath one banner. Your kingdom is now an empire.</p><p>Your reign took '+(state.turn+1)+' seasons. Continue to unite all 900 provinces, or begin a new campaign.</p><button class="primary" onclick="document.getElementById(\'modal\').close()">Continue your reign →</button>');}if(n===0){showModal('<h2>The last banner falls.</h2><p>Your lands have been conquered. The royal chronicles will remember your ambition. A new kingdom awaits.</p><button class="primary" onclick="resetGame()">Begin again →</button>');}}
function resetGame(){locatedArmyId=null;state=initial();selected=13;zoom=HOME_ZOOM;camera={x:geometry[13].x,y:geometry[13].y};$('modal').close();render();toast('A new chapter begins in Alden.');}
function showGameHelp(){
  showModal(`<article class="game-help"><span class="eyebrow">THE ROYAL FIELD GUIDE</span><h2>How to play Crown &amp; Conquest</h2>
  <p>Unite <b>72 provinces</b> to become emperor. Grow your kingdom, protect your borders, and keep your armies fed.</p>
  <section class="help-start"><h3>Your first season</h3><ol><li><b>Select an army</b> from Your armies. Its flag marks where it is stationed.</li><li><b>Select a neighboring province</b> on the map. Read the route, food cost, and battle forecast, then use the march or attack button.</li><li><b>Develop your land.</b> Build farms for food, markets for gold, and walls or garrisons where your frontier needs protection.</li><li id="help-season-step"><b>End the season</b> when your orders are complete. Collect income and harvest, pay food upkeep, and restore army movement.</li></ol></section>
  <section id="help-multiplayer" hidden></section>
  <details class="help-topic"><summary>Explore the map and choose a province</summary><p>Drag the map or use its navigation controls. + and − change zoom; the compass shows the whole world; the castle returns to your kingdom. Province colors identify owners. Select a province to see its terrain, local defense, buildings, and available orders.</p><p>Use Show defence strength to compare defenses. Army outlines indicate troop count: more than 50 green, more than 100 yellow, more than 300 red, and more than 500 black. Locate an army to highlight its province.</p></details>
  <details class="help-topic"><summary>Move, recruit, and organize armies</summary><p>Every army has <b>3 province moves per season</b>. Friendly land can be crossed; hostile provinces must be captured first. Only the selected army attacks. Separate armies can receive different orders in the same season. A failed attack uses movement and food, and survivors remain in the last friendly province.</p><p>Ordinary marching costs 3 food per province, plus 12 for an attack. Grand Strategy logistics research reduces these costs. Always check the route preview.</p><p>Raise a new army of 30 troops in an owned province for 50 gold, or reinforce an army with 30 troops for 50 gold where it is stationed. New armies move next season. Splitting must leave at least 10 troops in each army and preserves remaining movement. Merge armies in the same province; the combined army keeps the lowest remaining movement allowance.</p><p>Rename armies or choose a naming style, such as ordinal, shock, or reserve armies. Set each army’s color from its card. Changing names or colors does not change orders or strength.</p></details>
  <details class="help-topic"><summary>Earn gold, build farms, and feed your armies</summary><p>Each province produces 26 gold per season plus 20 per market level. Each province harvests 20 food, or 35 on Farmland, plus 25 per farm level. Markets cost 60 gold per level and farms cost 55, up to 3 levels each. Grand Strategy taxes, research, wages, and treaties also affect your treasury.</p><p><b>Army upkeep: 1 food per 2 troops each season</b>, rounded up per connected territory. For example, 100 troops eat 50 food. Provinces also use 2 food each per season.</p><p>Armies share food stores and harvest only through connected friendly provinces. An encircled pocket cannot eat food stored elsewhere. If local food is insufficient, every army in that pocket loses troops proportionally until the survivors can be fed. Check the selected army’s supply warning before ending the season. Build farms, reconnect territory, or reduce troops when supplies run short.</p></details>
  <details class="help-topic"><summary>Strengthen borders, garrisons, and walls</summary><p>A border province touches land owned by another kingdom or neutral land. Select your border province and choose <b>Reinforce border garrison</b>: 50 gold adds up to 25 troops, capped at 250.</p><p>Interior garrisons contribute at most <b>5 defenders</b>. Their reserve is retained and returns if the province becomes a border again. Armies stationed in a province always defend at full strength. Garrisons stay in their province; they cannot march.</p><p>Walls cost 60, 80, then 150 gold for levels 1, 2, and 3. They add 30%, 60%, or 90% defense, multiplying the terrain bonus. Walls protect defenders, not attackers. Capturing a province reduces its wall level by one.</p></details>
  ${combatGuide()}
  <details class="help-topic"><summary>Seasons, victory, and saved games</summary><p id="help-seasons">Use End season to collect income and restore movement. Rival invasions begin in season six. Follow the Royal Chronicle for battles, construction, and other events. The Road to empire counter shows your current territory and winning target.</p><p>Classic begins with a small kingdom. Established Empires begins with three equal empires of 300 provinces; the first to 372 wins. Grand Strategy adds troop types, formations, morale, fatigue, research, taxes, diplomacy, and sieges, with 2–8 players and starting territories divided across the map. Its victory target depends on player count.</p><p>After a multiplayer victory, the winner receives a celebration and the other players see the winning kingdom and encouragement to try again. View the final map or start another campaign.</p></details>
  <p class="help-save">Your solo campaign saves automatically in this browser. New campaign replaces that local campaign.</p>
  <button class="primary" id="return-from-help">Return to the realm</button></article>`);
  $('return-from-help').onclick=()=>$('modal').close();
}
$('help').onclick=showGameHelp;
$('split-army').onclick=openSplitArmy;$('merge-armies').onclick=mergeArmies;
$('newgame').onclick=()=>showModal('<h2>A new beginning?</h2><p>Starting a new campaign will replace your current progress.</p><button class="primary" onclick="resetGame()">Start new campaign</button>');$('closemodal').onclick=()=>$('modal').close();$('endturn').onclick=endTurn;$('zoomin').onclick=()=>changeZoom(1.25);$('zoomout').onclick=()=>changeZoom(.8);$('resetview').onclick=()=>{zoom=1;camera={x:WORLD.width/2,y:WORLD.height/2};updateCamera();};
$('homemap').onclick=()=>{let id=owned().includes(13)?13:owned()[0]??13;zoom=HOME_ZOOM;camera={x:geometry[id].x,y:geometry[id].y};updateCamera();};
function updateCamera(){let w=WORLD.width/zoom,h=WORLD.height/zoom;camera.x=Math.max(w/2,Math.min(WORLD.width-w/2,camera.x));camera.y=Math.max(h/2,Math.min(WORLD.height-h/2,camera.y));$('map').setAttribute('viewBox',`${camera.x-w/2} ${camera.y-h/2} ${w} ${h}`);$('zoomlevel').textContent=Math.round(zoom*100)+'%';$('zoomin').disabled=zoom>=8;$('zoomout').disabled=zoom<=1;mapDetail();}
function mapDetail(){if(!mapBuilt)return;$('map').classList.toggle('detail-view',zoom>=3.5);$('map').classList.toggle('regional-view',zoom>=2);$('map').classList.toggle('world-view',zoom<2);}
function changeZoom(factor){zoom=Math.max(1,Math.min(8,zoom*factor));updateCamera();}
function pan(dx,dy){camera.x+=dx*WORLD.width/zoom*.18;camera.y+=dy*WORLD.height/zoom*.18;updateCamera();}
for(let direction of ['north','south','east','west'])$('pan-'+direction).onclick=()=>pan(direction==='east'?1:direction==='west'?-1:0,direction==='south'?1:direction==='north'?-1:0);
const map=$('map');
map.addEventListener('pointerdown',e=>{if(e.button!==0)return;suppressClick=false;drag={x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,scale:map.getScreenCTM().a,moved:false,id:e.pointerId};});
map.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5&&!drag.moved){drag.moved=true;map.setPointerCapture(e.pointerId);map.classList.add('dragging');}if(drag.moved){camera.x=drag.cx-dx/drag.scale;camera.y=drag.cy-dy/drag.scale;updateCamera();}});
function finishDrag(e){if(!drag||e.pointerId!==drag.id)return;suppressClick=drag.moved;drag=null;map.classList.remove('dragging');}
map.addEventListener('pointerup',finishDrag);map.addEventListener('pointercancel',finishDrag);map.addEventListener('lostpointercapture',finishDrag);
map.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();changeZoom(e.deltaY<0?1.15:1/1.15);},{passive:false});
map.addEventListener('keydown',e=>{let keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(keys[e.key]){e.preventDefault();pan(...keys[e.key]);}else if(e.key==='+'||e.key==='='){e.preventDefault();changeZoom(1.25);}else if(e.key==='-'){e.preventDefault();changeZoom(.8);}});
function loadCampaign(saved){
  const fresh=initial();if(!saved||!Array.isArray(saved.provinces))return fresh;
  if(saved.version===4&&saved.provinces.length===geometry.length&&Array.isArray(saved.armies))return saved;
  if((saved.version===1&&saved.provinces.length===30)||(saved.version===2&&saved.provinces.length===120)||(saved.version===3&&saved.provinces.length===900)){
    const provinces=[...saved.provinces,...fresh.provinces.slice(saved.provinces.length)],capital=provinces[13].owner==='player'?13:provinces.findIndex(p=>p.owner==='player'),troops=Math.max(0,Math.floor(saved.army||0));
    const converted={...saved,version:4,provinces,armies:troops&&capital>=0?[{id:1,name:'Royal Army',province:capital,troops,moves:saved.marched?0:ARMY_MOVES}]:[],activeArmyId:troops&&capital>=0?1:null,nextArmyId:2,logs:[{turn:saved.turn,text:'Your field troops now form the Royal Army, stationed in '+(capital>=0?geometry[capital].name:'your fallen realm')+'. Each army has 3 province moves per season.'},...saved.logs].slice(0,30)};
    delete converted.army;delete converted.marched;return converted;
  }
  return fresh;
}
try{state=loadCampaign(JSON.parse(localStorage.getItem('crown-conquest-v1')));}catch{state=initial();}tidyArmies();render();
