'use strict';
// Shared worlds use server-validated orders; local campaigns keep their existing rules and saves.
const multiplayer={session:null,snapshot:null,busy:false,pending:null,timer:null,polling:false};
const localGame={render,save,march,raiseArmy,reinforceGarrison,reinforceArmy,splitArmy,mergeArmies,renameArmy,setArmyNamingStyle,setArmyColor,upgrade,endTurn,resetGame,renderArmyMap,select,defense,localDefense,combatGuide};
const originalFaction={...FACTIONS.player};
let worldAttempt=null,accountEpoch=0,observedUser;
function worldCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n%alphabet.length]).join('');}
function normalizedCode(value){return String(value).toUpperCase().replace(/[\s-]/g,'');}
function setSession(session){multiplayer.session=session;}
async function worldFetch(session,kind='',input=null,revision=null){
 const headers={};if(input)headers['Content-Type']='application/json';if(revision!==null)headers['If-None-Match']=String(revision);
 const response=await fetch(`https://auth.shauryaswebsites.com/api/conquest/worlds/${session.code}${kind?'/'+kind:''}`,{method:input?'POST':'GET',credentials:'include',headers,body:input?JSON.stringify(input):undefined,cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(response.status===304)return null;
 let data;try{data=await response.json();}catch{throw new Error('Multiplayer needs the Cloudflare game server. Single-player is still available.');}
 if(!response.ok){const error=new Error(data.error||'The multiplayer request failed.');error.status=response.status;error.snapshot=data.state;throw error;}return data;
}
function invitationCode(value){
 try{const url=new URL(value);if(url.origin!==location.origin&&url.origin!==new URL(location.href).origin)return '';return normalizedCode(url.searchParams.get('world')||'');}catch{return '';}
}
async function openMultiplayer(){
 try{await accountRequest('/api/account/worlds');}catch(e){accountError(e);return;}
 const invite=new URL(location.href).searchParams.get('world');
 showModal('<span class="eyebrow">ONE REALM. RIVAL CROWNS.</span><h2>Play with friends</h2><p>Your kingdom saves automatically to your login account.</p><form id="world-form"><label class="splitlabel" for="kingdom-name">Kingdom name</label><input class="world-input" id="kingdom-name" maxlength="64" autocomplete="off" placeholder="The Silver Crown"><label class="splitlabel" for="world-mode">Mode <small>for new worlds</small></label><select id="world-mode" class="world-input"><option value="classic">Classic</option><option value="established-empires">Established Empires</option><option value="grand-strategy">Grand Strategy · Advanced</option></select><div id="world-player-count-settings" hidden><label class="splitlabel" for="world-player-count">Players</label><select id="world-player-count" class="world-input"><option value="2">2 players</option><option value="3" selected>3 players</option><option value="4">4 players</option><option value="5">5 players</option><option value="6">6 players</option><option value="7">7 players</option><option value="8">8 players</option></select></div><p id="mode-description">Classic: 2–4 players. Start with 2 provinces; first to 72 wins.</p><label class="splitlabel" for="world-invite">Invitation link <small>for joining</small></label><input class="world-input" id="world-invite" type="url" autocomplete="off" placeholder="Paste an invitation link"><p class="world-error" id="world-error" role="alert"></p><div class="world-form-actions"><button type="button" id="create-world" class="primary">Create world</button><button type="submit" id="join-world">Join world</button></div></form><button id="my-worlds" class="resume-world">My worlds</button>');
 $('world-mode').onchange=updateWorldSettings;$('world-player-count').onchange=updateWorldSettings;updateWorldSettings();
 $('world-invite').value=invite?new URL(location.href).href:'';$('my-worlds').onclick=openAccountWorlds;
 $('create-world').onclick=()=>connectWorld('create');$('world-form').onsubmit=e=>{e.preventDefault();return connectWorld('join');};$('kingdom-name').focus();
}
async function connectWorld(mode,existing=null){
 if(multiplayer.busy)return;
 const nameValue=$('kingdom-name')?.value||'',gameMode=$('world-mode')?.value||'classic',playerCount=gameMode==='grand-strategy'?Number($('world-player-count')?.value||3):null,reuse=mode==='create'&&worldAttempt?.name===nameValue&&worldAttempt?.mode===gameMode&&worldAttempt?.playerCount===playerCount;
 const code=existing?.code||(mode==='create'?(reuse?worldAttempt.code:worldCode()):invitationCode($('world-invite')?.value));
 const error=$('world-error');if(error)error.textContent='';
 if(!/^[A-HJ-NP-Z2-9]{8}$/.test(code)){if(error)error.textContent='Paste a valid invitation link from this game.';return;}
 if(mode!=='resume'&&!nameValue.trim()){if(error)error.textContent='Enter a kingdom name.';return;}
 const epoch=accountEpoch;multiplayer.busy=true;
 for(const id of ['create-world','join-world'])if($(id))$(id).disabled=true;
 try{
  if(mode==='create')worldAttempt={code,name:nameValue,mode:gameMode,playerCount};
  const session={code,account:true};
  const snapshot=await worldFetch(session,mode==='resume'?'':mode,mode==='resume'?null:mode==='create'?{name:nameValue,mode:gameMode,...(gameMode==='grand-strategy'?{playerCount}:{})}:{name:nameValue});
  if(epoch!==accountEpoch)return;
  worldAttempt=null;if(typeof resetWorldResult==='function')resetWorldResult();setSession({...session,playerId:snapshot.you});multiplayer.snapshot=null;multiplayer.pending=null;
  applyWorld(snapshot,true);$('modal').close();startWorldPolling();toast(snapshot.phase==='lobby'?'Invite your friends, then start the campaign.':'Your kingdom is connected.');
 }catch(e){if(error)error.textContent=e.message;if(e.status===401)accountError(e);}
 finally{multiplayer.busy=false;for(const id of ['create-world','join-world'])if($(id))$(id).disabled=false;if(multiplayer.session)render();}
}
function applyWorld(snapshot,force=false){
 if(!multiplayer.session||snapshot.code!==multiplayer.session.code||(!force&&multiplayer.snapshot&&snapshot.revision<=multiplayer.snapshot.revision))return;
 const previous=state.activeArmyId,had=multiplayer.snapshot;
 multiplayer.snapshot=snapshot;const me=snapshot.players.find(p=>p.id===snapshot.you);
 FACTIONS.player={name:me.name,color:me.color};for(const p of snapshot.players)if(p.id!==me.id)FACTIONS[p.id]={name:p.name,color:p.color};
 const foreignStrength=new Map();for(const a of snapshot.armies)if(a.owner!==me.id)foreignStrength.set(a.province,(foreignStrength.get(a.province)||0)+a.troops);
 state={version:4,supplyVersion:1,serverGarrisons:true,turn:snapshot.turn,gold:snapshot.gold,food:snapshot.food,seed:0,ended:true,armyNameStyle:snapshot.armyNameStyle||'standard',nextArmyId:1,activeArmyId:previous,armies:snapshot.armies.filter(a=>a.owner===me.id).map(a=>({...a})),provinces:snapshot.provinces.map((p,i)=>({...p,owner:p.owner===me.id?'player':p.owner,garrison:p.garrison+(p.owner!==me.id?(foreignStrength.get(i)||0):0)})),logs:snapshot.logs};
 if(!state.armies.some(a=>a.id===state.activeArmyId))state.activeArmyId=state.armies[0]?.id??null;
 if(!had){locatedArmyId=null;selected=me.capital;camera={x:geometry[selected].x,y:geometry[selected].y};zoom=HOME_ZOOM;}
 render();
}
function decorateWorld(){
 const snap=multiplayer.snapshot;if(!snap)return;const me=snap.players.find(p=>p.id===snap.you),goal=snap.goal||72,minPlayers=snap.minPlayers||2;
 $('progresscount').textContent=me.lands+' / '+goal;$('progress').style.width=Math.min(100,me.lands/goal*100)+'%';$('rank').textContent=me.lands>=goal?'An empire, forged by you':snap.mode!=='classic'?'An established empire':me.lands>=10?'A rising great power':me.lands>=5?'A kingdom on the rise':'A humble beginning';
 document.querySelector('.kingdom p').textContent=`Reach ${goal} provinces to claim the imperial crown.`;
 $('online-world').hidden=false;$('world-code-display').textContent=me.name;
 $('world-status').textContent=multiplayer.pending?'Order unconfirmed. Retry it to reconnect.':snap.phase==='lobby'?`${snap.modeTitle||'Classic'} · ${snap.players.length}/${snap.maxPlayers||4} players · Invite your friends`:snap.phase==='finished'?`${snap.players.find(p=>p.id===snap.winner)?.name||'A kingdom'} wins the crown!`:me.eliminated?'Your kingdom has fallen · Spectating':me.ready?'Ready · Waiting for the other kingdoms':'Campaign in progress';
 const contenders=snap.players.filter(p=>!p.eliminated),mostLand=Math.max(0,...contenders.map(p=>p.lands)),leaders=contenders.filter(p=>p.lands===mostLand);
 $('world-players').innerHTML=snap.players.map(p=>`<div class="world-player${snap.phase!=='lobby'&&(snap.winner?p.id===snap.winner:leaders.some(l=>l.id===p.id))?' leading':''}" style="--kingdom-color:${p.color}"><strong>${escapeHTML(p.name)}${p.id===snap.you?' (you)':''}</strong><span>${p.lands} provinces · ${p.troops} troops</span><small>${snap.phase!=='lobby'&&(snap.winner?p.id===snap.winner:leaders.some(l=>l.id===p.id))?(snap.winner?'♛ Winner · ':leaders.length>1?'♛ Joint lead · ':'♛ Leading · '):''}${p.eliminated?'Fallen':snap.phase==='lobby'?(p.deploymentReady?'Deployment ready':p.id===snap.host?'Host':'Placing armies'):p.ready?'Ready':'Issuing orders'}</small></div>`).join('');
 $('start-world').hidden=snap.phase!=='lobby'||snap.host!==snap.you;$('start-world').disabled=snap.players.length<minPlayers||multiplayer.busy||!!multiplayer.pending||(snap.mode==='grand-strategy'&&snap.players.some(p=>!p.deploymentReady));
 $('retry-order').hidden=!multiplayer.pending;$('retry-order').disabled=multiplayer.busy;
 $('army-name-style').disabled=multiplayer.busy||!!multiplayer.pending||!['lobby','playing'].includes(snap.phase)||me.ready||me.eliminated;
 const blocked=multiplayer.busy||!!multiplayer.pending||snap.phase!=='playing'||me.ready||me.eliminated;
 for(const b of document.querySelectorAll('#actions button,#march-panel button,#split-army,#merge-armies,.army-rename,.army-color-button'))if(blocked)b.disabled=true;
 $('endturn').textContent=me.ready?'Cancel ready':'Ready for next season';$('endturn').disabled=multiplayer.busy||!!multiplayer.pending||snap.phase!=='playing'||me.eliminated;
 $('savebadge').textContent=multiplayer.pending?'ORDER PENDING':'WORLD SYNCED';$('newgame').disabled=true;
 document.querySelector('.kingdom h2').textContent=me.name;document.querySelector('.campaignbar .eyebrow').textContent='MULTIPLAYER · '+(snap.modeTitle||'Classic');document.querySelector('.campaignbar h1').textContent=snap.mode!=='classic'?(snap.mode==='grand-strategy'?'Rival empires. One crown.':'Three empires. One crown.'):'A small kingdom. A great ambition.';document.querySelector('.campaignbar p').textContent=snap.mode!=='classic'?`Begin with ${startingProvinceRange(snap)} provinces. Reach ${goal} to claim the crown.`:'Build your lands. Rally your banners. Claim the crown.';
 const legend=document.querySelector('.legend');legend.innerHTML=snap.players.map(p=>`<span><i style="--c:${p.color}"></i>${escapeHTML(p.name)}</span>`).join('')+(snap.mode!=='classic'?(snap.players.length<snap.maxPlayers?'<span><i style="--c:#d4cfb2"></i>Awaiting players</span>':''):'<span><i style="--c:#c39b85"></i>House Varyn</span><span><i style="--c:#b1adc3"></i>Frosthold</span><span><i style="--c:#d7c18b"></i>Sunreach</span><span><i style="--c:#d4cfb2"></i>Free lands</span>');
 if(snap.phase==='lobby')$('army-instruction').textContent='Select an army, select an owned province on the map, then use Place selected army here.';
 renderDeployment();renderCouncil();
 if(me.ready||snap.phase!=='playing')$('advice').textContent=snap.phase==='lobby'?(snap.mode!=='classic'?`The host starts when all ${snap.maxPlayers} kingdoms have joined. Each begins with ${startingProvinceRange(snap)} provinces; first to ${goal} wins.`:'The host starts after 2–4 kingdoms have joined.'):snap.phase==='finished'?'Create another world to begin a new campaign.':'All surviving kingdoms must be ready before the season advances.';
 if(typeof renderWorldResult==='function')renderWorldResult(snap);
}
async function sendWorldOrder(action,args={},retry=false){
 if(!multiplayer.session||multiplayer.busy||(!retry&&multiplayer.pending))return false;
 const packet=retry?multiplayer.pending:{action,args,revision:multiplayer.snapshot.revision,requestId:crypto.randomUUID()};
 const session=multiplayer.session;multiplayer.busy=true;decorateWorld();
 try{
  const snapshot=await worldFetch(session,'action',packet);if(multiplayer.session!==session)return false;multiplayer.pending=null;applyWorld(snapshot,true);return true;
 }catch(e){
  if(multiplayer.session!==session)return false;
  if(!e.status||e.status>=500){multiplayer.pending=packet;toast('Connection interrupted. Use Retry order; it will not spend resources twice.');}
  else{multiplayer.pending=null;if(e.snapshot)applyWorld(e.snapshot,true);toast(e.message);}
  return false;
 }finally{multiplayer.busy=false;render();}
}
async function pollWorld(){
 if(!multiplayer.session||multiplayer.busy||multiplayer.polling||document.hidden)return;
 const session=multiplayer.session;multiplayer.polling=true;try{const snapshot=await worldFetch(session,'',null,multiplayer.snapshot?.revision??null);if(multiplayer.session!==session)return;if(snapshot)applyWorld(snapshot);$('world-connection').textContent='Connected';}catch{$('world-connection').textContent='Reconnecting…';}finally{multiplayer.polling=false;}
}
function startWorldPolling(){clearInterval(multiplayer.timer);multiplayer.timer=setInterval(pollWorld,2500);}
function leaveWorld(force=false){
 if(multiplayer.busy&&force!==true){toast('Wait for your current order to finish.');return;}
 if(typeof resetWorldResult==='function')resetWorldResult();locatedArmyId=null;multiplayer.session=null;multiplayer.snapshot=null;multiplayer.pending=null;multiplayer.busy=false;clearInterval(multiplayer.timer);
 try{state=loadCampaign(JSON.parse(localStorage.getItem('crown-conquest-v1')));}catch{state=initial();}
 document.querySelector('.kingdom p').textContent='Unite 72 provinces to claim the imperial crown.';FACTIONS.player={...originalFaction};$('online-world').hidden=true;$('newgame').disabled=false;document.querySelector('.kingdom h2').textContent='Alden';document.querySelector('.campaignbar .eyebrow').textContent='THE ALDEN CAMPAIGN';document.querySelector('.campaignbar h1').textContent='A small kingdom. A great ambition.';document.querySelector('.campaignbar p').textContent='Build your lands. Rally your banners. Claim the crown.';$('endturn').textContent='End season';document.querySelector('.legend').innerHTML='<span><i style="--c:#9caf83"></i>Your kingdom</span><span><i style="--c:#c39b85"></i>House Varyn</span><span><i style="--c:#b1adc3"></i>Frosthold</span><span><i style="--c:#d7c18b"></i>Sunreach</span><span><i style="--c:#d4cfb2"></i>Free lands</span>';
 selected=owned()[0]??13;camera={x:geometry[selected].x,y:geometry[selected].y};render();toast('Your single-player campaign is restored. You can resume your kingdom later.');
}
// Keep single-player behavior intact, while replacing multiplayer mutations with authoritative commands.
render=function(){localGame.render();if(multiplayer.session)decorateWorld();else{if($('deployment-panel'))$('deployment-panel').hidden=true;if($('strategy-panel'))$('strategy-panel').hidden=true;}};
select=function(i){localGame.select(i);if(multiplayer.session)decorateWorld();};
defense=function(i){return multiplayer.snapshot?.mode==='grand-strategy'?multiplayer.snapshot.defenses[i]:localGame.defense(i);};
localDefense=function(i){return multiplayer.snapshot?.mode==='grand-strategy'?multiplayer.snapshot.defenses[i]:localGame.localDefense(i);};
combatGuide=function(){return multiplayer.snapshot?.mode==='grand-strategy'?advancedGuide():localGame.combatGuide();};
save=function(){if(!multiplayer.session)localGame.save();};
march=function(target){return multiplayer.session?sendWorldOrder('march',{armyId:activeArmy()?.id,target}):localGame.march(target);};
raiseArmy=function(province=selected){return multiplayer.session?sendWorldOrder('raise',{province}):localGame.raiseArmy(province);};
reinforceGarrison=function(province=selected){return multiplayer.session?sendWorldOrder('garrison',{province}):localGame.reinforceGarrison(province);};
reinforceArmy=function(){return multiplayer.session?sendWorldOrder('reinforce',{armyId:activeArmy()?.id,province:selected}):localGame.reinforceArmy();};
splitArmy=function(count){return multiplayer.session?sendWorldOrder('split',{armyId:activeArmy()?.id,count}):localGame.splitArmy(count);};
mergeArmies=function(){return multiplayer.session?sendWorldOrder('merge',{armyId:activeArmy()?.id}):localGame.mergeArmies();};
setArmyNamingStyle=function(style){return multiplayer.session?sendWorldOrder('naming-style',{style}):localGame.setArmyNamingStyle(style);};
setArmyColor=function(id,color){return multiplayer.session?sendWorldOrder('color',{armyId:id,color}):localGame.setArmyColor(id,color);};
renameArmy=function(id,name){return multiplayer.session?sendWorldOrder('rename',{armyId:id,name}):localGame.renameArmy(id,name);};
upgrade=function(type){return multiplayer.session?sendWorldOrder('upgrade',{province:selected,type}):localGame.upgrade(type);};
endTurn=function(){return multiplayer.session?sendWorldOrder('ready',{ready:!multiplayer.snapshot.players.find(p=>p.id===multiplayer.snapshot.you).ready}):localGame.endTurn();};
resetGame=function(){if(multiplayer.session){toast('Return to single-player before starting a new local campaign.');return;}return localGame.resetGame();};
renderArmyMap=function(){
 localGame.renderArmyMap();const snap=multiplayer.snapshot;if(!snap)return;const layer=$('army-map-layer');
 for(const a of snap.armies.filter(a=>a.owner!==snap.you)){
  const p=geometry[a.province],kingdom=snap.players.find(p=>p.id===a.owner);const g=svg('g',{class:'army-marker rival-army',role:'button',tabindex:0,'aria-label':`${kingdom.name}: ${a.name} at ${p.name}, ${a.troops} troops`,style:'--army-color:'+a.color+';--kingdom-color:'+kingdom.color},layer);
  $('label-'+a.province).setAttribute('y',p.y-64);
  const strengthOutline=armyStrengthOutline(a.troops);
  svg('path',{d:`M${p.x},${p.y-44}l14,14 -14,14 -14,-14Z`,class:'army-token',...(strengthOutline?{style:`stroke:${strengthOutline};stroke-width:3.5`}:{})},g);const t=svg('text',{x:p.x,y:p.y-24,class:'army-symbol'},g);t.textContent='⚑';const title=svg('title',{},g);title.textContent=`${kingdom.name} · ${a.name} · ${a.troops} troops`+(a.units?` · ${Object.entries(a.units).map(([k,n])=>n+' '+k).join(', ')} · morale ${a.morale} · fatigue ${a.fatigue} · ${a.formation}`:'');const inspect=()=>{if(!suppressClick)select(a.province);};g.addEventListener('click',inspect);g.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();inspect();}});
 }
};
$('multiplayer-button').onclick=openMultiplayer;$('endturn').onclick=()=>endTurn();$('merge-armies').onclick=()=>mergeArmies();$('start-world').onclick=()=>sendWorldOrder('start');$('retry-order').onclick=()=>sendWorldOrder('',{},true);$('leave-world').onclick=leaveWorld;$('my-account-worlds').onclick=openAccountWorlds;
$('copy-world-invite').onclick=async()=>{const invite=new URL(location.href);invite.search='';invite.searchParams.set('world',multiplayer.session.code);try{await navigator.clipboard.writeText(invite.href);toast('Invitation link copied.');}catch{showModal('<h2>Invite friends</h2><input id="invitation-link" class="world-input" readonly>');$('invitation-link').value=invite.href;}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollWorld();});
// Never restore a multiplayer identity from this device. Account worlds are fetched after login.
window.addEventListener('shaurya:auth-changed',event=>{
 const id=event.detail?.user?.id||null;if(observedUser===id)return;
 const previous=observedUser;observedUser=id;accountEpoch++;worldAttempt=null;if(previous!==undefined)$('modal').close();
 if(multiplayer.session?.account&&(id===null||previous!==undefined)){leaveWorld(true);toast('Account changed. Open My account worlds to choose your kingdom.');}
 else if(id){const url=new URL(location.href);if(url.searchParams.has('my-worlds'))openAccountWorlds();else if(url.searchParams.has('world'))openMultiplayer();}
});
// Discard obsolete device credentials; they no longer authorize multiplayer access.
for(const obsolete of ['conquest-world-session','conquest-world-attempt','conquest-play-mode'])try{localStorage.removeItem(obsolete);}catch{}
if(new URL(location.href).searchParams.get('my-worlds')==='1')openAccountWorlds();
else if(new URL(location.href).searchParams.get('world'))openMultiplayer();

async function accountRequest(path,options={}){
 const endpoint=path==='/api/account/worlds'?'https://auth.shauryaswebsites.com/api/conquest/worlds':path;
 const response=await fetch(endpoint,{...options,credentials:'include',cache:'no-store',signal:AbortSignal.timeout(12000)});
 const data=await response.json();if(!response.ok){const error=new Error(data.error||'Could not load your account worlds.');error.status=response.status;throw error;}return data;
}
function accountError(error){toast(error.message);if(error.status===401){$('modal').close();window.dispatchEvent(new CustomEvent('shaurya:auth-open'));}}
async function openAccountWorlds(){
 if(multiplayer.busy){toast('Wait for your current order to finish.');return;}
 try{
  const epoch=accountEpoch;const {worlds}=await accountRequest('/api/account/worlds');if(epoch!==accountEpoch)return;
  showModal('<span class="eyebrow">YOUR SHARED CAMPAIGNS</span><h2>My worlds</h2><p>Resume your kingdom. Everyone continues in the same shared world.</p><div id="account-world-list"></div><p id="world-error" class="world-error" role="alert"></p>');
  const list=$('account-world-list');if(!worlds.length)list.textContent='No worlds yet. Create one or join a friend through an invitation link.';
  for(const world of worlds){const button=document.createElement('button');button.className='resume-world';button.textContent=world.name;button.onclick=()=>connectWorld('resume',{code:world.code,account:true});list.appendChild(button);}
 }catch(error){accountError(error);}
}

const soloHelp=$('help').onclick;
$('help').onclick=()=>{
 soloHelp();const snap=multiplayer.snapshot;if(!snap)return;
 const section=$('help-multiplayer');section.hidden=false;section.innerHTML='<h3>Playing with other people</h3><p>Sign in with your shared account, then use Multiplayer to create a world or join with its world code or invite link. The host chooses the mode and player count. Saved worlds follow your account across devices.</p><p>In the lobby, select a starting army and an owned province, then choose Place selected army here. Grand Strategy requires every player to confirm placement before the host starts.</p><p>During the campaign, players can issue orders in the same season. Choose Ready when finished; ready players must cancel readiness before issuing more orders. The season advances only when every surviving player is ready.</p>';
 if(snap.mode==='grand-strategy')section.innerHTML+='<p><b>Your Grand Strategy council:</b> choose troop types and formations, manage taxes and unrest, and open the research map to inspect 40 technologies across four branches with ten levels each. Research one project at a time. Negotiate trade agreements or truces; both players must accept. Use siege troops to breach walls before attacking. Open Grand Strategy rules and formulas below for exact effects and costs.</p>';
 $('help-season-step').innerHTML='<b>Choose Ready</b> when your orders are complete. Once all surviving players are ready, the season advances, income and harvest arrive, upkeep is paid, and army movement resets.';
 $('help-seasons').innerHTML=$('help-seasons').innerHTML.replace('Use End season','Choose Ready');
 const paragraphs=$('modalbody').querySelectorAll('p');paragraphs[0].textContent=snap.mode!=='classic'?(snap.mode==='grand-strategy'?'Grand Strategy':'Established Empires')+`: ${snap.maxPlayers} players begin with ${startingProvinceRange(snap)} provinces each. The first to reach ${snap.goal} provinces wins.`:`Reach ${snap.goal||72} provinces to become emperor.`;
 if(snap.startPackage){const p=snap.startPackage;paragraphs[0].textContent+=` Starting resources: ${p.farms} farms, ${p.markets} markets, ${p.armies} armies of ${p.troopsPerArmy} troops, ${p.gold.toLocaleString()} gold and ${p.food.toLocaleString()} provisions. One army starts at the capital and the others on the frontier, all ready to march.`;}
 paragraphs[paragraphs.length-1].textContent='Your multiplayer kingdom saves to your login account. All surviving players must be ready to advance the season.';
 if(snap.mode!=='classic')for(const item of $('modalbody').querySelectorAll('p'))if(item.textContent.includes('Rival invasions'))item.innerHTML=item.innerHTML.replace('Rival invasions begin in season six.',`This mode has ${snap.maxPlayers} player empires and no AI kingdoms.`);
};

function renderDeployment(){
 const snap=multiplayer.snapshot;let panel=$('deployment-panel');if(!panel){panel=document.createElement('section');panel.id='deployment-panel';panel.className='deployment-panel';$('online-world').appendChild(panel);}
 panel.hidden=snap.phase!=='lobby';if(panel.hidden)return;
 const me=snap.players.find(p=>p.id===snap.you),a=activeArmy(),mine=state.provinces[selected].owner==='player',blocked=multiplayer.busy||!!multiplayer.pending;
 panel.innerHTML=`<h2>Place your starting armies</h2><p>Select an army below, then select an owned province on the map. Placement is free while the lobby is open. ${snap.mode==='grand-strategy'?'Every player must confirm placement before the host can start.':'The host starts the campaign when everyone has finished.'}</p><p>${a?escapeHTML(a.name):'No army selected'} → ${escapeHTML(geometry[selected].name)}</p><button id="deploy-here" ${!a||!mine||blocked?'disabled':''}>Place selected army here</button><button id="deployment-ready" ${blocked?'disabled':''}>${me.deploymentReady?'Change placement':'Confirm placement'}</button><p>${me.deploymentReady?'Placement confirmed. Moving an army clears this confirmation.':'Choose your starting positions, then confirm placement.'}</p>`;
 $('deploy-here').onclick=()=>sendWorldOrder('deploy',{armyId:activeArmy()?.id,province:selected});$('deployment-ready').onclick=()=>sendWorldOrder('deploy-ready',{ready:!me.deploymentReady});
}
function advancedGuide(){const snap=multiplayer.snapshot;return `<details class="combat-guide"><summary>Grand Strategy rules and formulas</summary>
<p>${snap?.maxPlayers||3} empires begin with ${snap?startingProvinceRange(snap):'300'} provinces, 6 farms, 6 markets, 1,200 gold and 2,000 local provisions. Each of 3 armies starts with 80 infantry, 40 archers, 20 cavalry and 10 siege crew troops. First to ${snap?.goal||372} provinces wins. Every player confirms starting placement before the host starts.</p>
<p><b>Troops:</b> infantry power 1; archers 1.25 (1.5 in forests); cavalry 1.6 in open country, 0.9 in forests, hills or mountains; siege crews 1.8 against walls, 0.5 in open battle, 0.6 defending. Recruiting adds 30 of the selected type: infantry 50, archers 75, cavalry 110, siege 140 gold. Recruitment lowers morale by 3. Ordinary Reinforce adds 30 infantry for 50 gold.</p>
<p><b>Formation:</b> balanced is neutral; assault gives ×1.2 attack, ×0.85 defense; shield wall ×0.85 attack, ×1.2 defense; skirmish ×1.15 in forests, ×0.95 elsewhere. Change formation before using any moves.</p>
<p><b>Army power</b> = weighted troops × formation × (0.5 + morale / 200) × (1 − fatigue / 200) × (1 + 0.08 × warfare level) × (1 + 0.05 × experience). The attacker then rolls ±15% luck. Defense = (garrison + defending army power) × terrain × (1 + 0.3 × wall level), rounded. Terrain: mountains ×1.55, hills ×1.2, forests ×1.15, others ×1.</p>
<p><b>Casualties:</b> victory costs 25–50% of defense strength, rounded up, with at least 1 attacker surviving. Defeat costs 30–50% of attackers, rounded up. A conquered province's stationed defenders lose 40%, then retreat to adjacent friendly land or are lost if surrounded. Capture removes 1 wall level. Casualties and starvation preserve the army's troop proportions; splits divide every type, and merges retain the lower morale and experience and higher fatigue.</p>
<p><b>Morale, fatigue and experience:</b> armies begin at morale 80. Victory adds 8 morale and 1 experience level (max 5); defeat removes 15 morale (min 20). Attacking adds 15 fatigue; friendly marching adds 5 per province. Each season restores 8 morale and removes 20 fatigue. Rest consumes all 3 moves, restores 15 morale and removes 30 fatigue. Armies still have 3 moves per season.</p>
<p><b>Research:</b> warfare, commerce, logistics and engineering each have 10 named levels (40 technologies). Open the research map to inspect progress, prerequisites, prices and times. One project at a time. Levels 1–3 take 2 seasons, 4–6 take 3, 7–9 take 4, and level 10 takes 5. Later levels cost more gold. Levels 4, 7 and 10 require supporting research in another branch at levels 2, 4 and 6 respectively. Warfare adds 8% power per level; commerce adds 10% tax income per level; engineering adds 20% siege garrison damage per level. Logistics cuts march/attack food by 10 percentage points per level for the first 3 levels, then 4 points per level, reaching 58% at level 10. Food costs are rounded up.</p>
<p><b>Garrisons and food:</b> border garrisons can gain 25 troops for 50 gold up to 250. Interior garrisons contribute at most 5 defenders; their reserve returns if they become a border again. Stationed armies always contribute full defense. Army food upkeep is 1 food per 2 troops each season, rounded up per connected territory. Shortages reduce troops to the number that local food can support.</p><p><b>Economy:</b> low / normal / high taxes produce 75% / 100% / 135% of base income and change unrest by −8 / −2 / +10 per season. Unrest starts at 10. At 50 unrest income falls by 25%; at 80 an ungarrisoned-by-armies province outside the capital rebels and unrest falls by 15. Army wages cost 2 gold per 10 troops, rounded up. Commerce and trade multiply income; annual tribute still applies. Food stays local to connected owned land; seasonal harvest and starvation use the standard rules.</p>
<p><b>Diplomacy:</b> offer a trade agreement or truce; the other player must accept. Offers expire after 2 seasons. Treaties last 3 seasons. Trade gives +10% income (multiple treaties do not stack); attacking your trade partner ends the trade treaty. A truce blocks attacks and sieges for both players; it cannot be broken early.</p>
<p><b>Sieges:</b> an army adjacent to hostile walls with at least 10 siege crew troops can spend 2 moves and 15 local food to remove 1 wall level. Garrison casualties = ceiling(siege crews × 0.7 × (1 + 0.2 × engineering level)). The besieger loses 5% of its troops, rounded up, keeps at least 1 survivor, and gains 15 fatigue. Sieges do not capture territory.</p></details>`;}
function renderCouncil(){
 const snap=multiplayer.snapshot;let panel=$('strategy-panel');if(!panel){panel=document.createElement('section');panel.id='strategy-panel';panel.className='strategy-panel';document.querySelector('.army-command').appendChild(panel);}
 panel.hidden=snap.mode!=='grand-strategy';if(panel.hidden)return;
 const rules=ConquestStrategy,c=snap.strategy,a=activeArmy(),me=snap.players.find(p=>p.id===snap.you),blocked=multiplayer.busy||!!multiplayer.pending||snap.phase!=='playing'||me.ready||me.eliminated;
 const button=(text,action,args,disabled=false)=>`<button data-strategy-action="${action}" data-order="${escapeHTML(JSON.stringify(args))}" ${blocked||disabled?'disabled':''}>${escapeHTML(text)}</button>`;
 let army='Select an army to issue military orders.';
 if(a){army=`<p>${Object.entries(a.units).map(([key,n])=>`${n} ${rules.units[key].label.toLowerCase()}`).join(' · ')}<br>Morale ${a.morale}/100 · Fatigue ${a.fatigue}/100 · Experience ${a.experience}/5</p><label>Formation <select id="strategy-formation" ${blocked||a.moves!==3?'disabled':''}>${Object.entries(rules.formations).map(([key,label])=>`<option value="${key}" ${a.formation===key?'selected':''}>${label}</option>`).join('')}</select></label>${Object.entries(rules.units).map(([key,v])=>button(`Recruit 30 ${v.label} · ${v.cost} gold`,'recruit',{armyId:a.id,type:key},snap.gold<v.cost)).join('')}${button('Rest this season','rest',{armyId:a.id},a.moves!==3)}`;
 const province=snap.provinces[selected];if(province.owner!==snap.you&&geometry[a.province].neighbors.includes(selected)&&province.fort)army+=button('Besiege walls · 2 moves / 15 food','siege',{armyId:a.id,target:selected},a.moves<2||a.units.siege<10||c.diplomacy.treaties.some(t=>t.type==='truce'&&t.parties.includes(snap.you)&&t.parties.includes(province.owner)));
 }
 const research=Object.entries(c.tech).map(([key,level])=>{const next=level+1,done=level>=ConquestResearch.maxLevel;return button(`${ConquestResearch.branches[key].label}: ${level}/10${!done?` · Research ${ConquestResearch.cost(next)} gold`:''}`,'research',{branch:key},!!c.project||done||(!done&&(snap.gold<ConquestResearch.cost(next)||ConquestResearch.missing(c.tech,key,next).length>0)));}).join('')+'<button id="open-research-map">Open research map · 40 technologies</button>';
 const diplomacy=snap.players.filter(p=>p.id!==snap.you&&!p.eliminated).map(p=>`<p><b>${escapeHTML(p.name)}</b></p>${['truce','trade'].map(type=>{const treaty=c.diplomacy.treaties.find(t=>t.type===type&&t.parties.includes(p.id)&&t.parties.includes(snap.you));const incoming=c.diplomacy.offers.find(o=>o.type===type&&o.from===p.id&&o.to===snap.you);const outgoing=c.diplomacy.offers.some(o=>o.type===type&&o.from===snap.you&&o.to===p.id);return treaty?`<p>${type}: ${treaty.expires-snap.turn} seasons remaining</p>`:incoming?button(`Accept ${type}`,'diplomacy',{playerId:p.id,type,decision:'accept'})+button('Decline','diplomacy',{playerId:p.id,type,decision:'decline'}):button(outgoing?`${type} offered`:`Offer ${type}`,'diplomacy',{playerId:p.id,type,decision:'offer'},outgoing);}).join('')}`).join('');
 panel.innerHTML=`<h2>Grand Strategy council</h2><div class="strategy-grid"><div><h3>Army command</h3>${army}</div><div><h3>Treasury and research</h3><p>Income ${c.economy.gross} − wages ${c.economy.wages} = ${c.economy.net} gold / season<br>Unrest ${c.unrest}/100</p><label>Tax policy <select id="strategy-tax" ${blocked?'disabled':''}>${Object.keys(rules.taxes).map(key=>`<option value="${key}" ${c.tax===key?'selected':''}>${key}</option>`).join('')}</select></label><p>${c.project?`${c.project.branch} level ${c.project.level}: ${c.project.remaining} seasons remaining`:'Choose one research project.'}</p>${research}</div><div><h3>Diplomacy</h3>${diplomacy}</div></div>${advancedGuide()}`;
 for(const b of panel.querySelectorAll('[data-strategy-action]'))b.onclick=()=>sendWorldOrder(b.getAttribute('data-strategy-action'),JSON.parse(b.getAttribute('data-order')));
 $('open-research-map').onclick=()=>openResearchMap();
 $('strategy-tax').onchange=()=>sendWorldOrder('tax',{level:$('strategy-tax').value});if($('strategy-formation'))$('strategy-formation').onchange=()=>sendWorldOrder('formation',{armyId:a.id,formation:$('strategy-formation').value});
 $('goldincome').textContent=(c.economy.net>=0?'+':'')+c.economy.net;$('gold').innerHTML=snap.gold+' <em>'+c.economy.net+'</em>';
 const forecast=document.querySelector('#march-panel .battlechance');if(a&&forecast){const v=snap.provinces[selected],owner=snap.players.find(p=>p.id===v.owner),f=rules.forecast(a,v,geometry[selected].terrain,snap.armies.filter(b=>b.province===selected),c.tech.warfare,owner?.warfare||0);forecast.textContent=`${Math.round(f.attack)} army power vs ${f.defense} defense · ${Math.round(f.chance*100)}% chance of victory · Luck ±15%`;if(c.diplomacy.treaties.some(t=>t.type==='truce'&&t.parties.includes(snap.you)&&t.parties.includes(v.owner))){forecast.textContent='A truce protects this province. Attacks and sieges are blocked until it expires.';for(const b of document.querySelectorAll('#march-panel button'))b.disabled=true;}}
}

function researchMapHTML(snap,selection={branch:'warfare',level:1},busy=false){
 const R=ConquestResearch,c=snap.strategy,keys=Object.keys(R.branches),me=snap.players.find(p=>p.id===snap.you);
 const branch=Object.hasOwn(R.branches,selection.branch)?selection.branch:'warfare',level=R.valid(branch,selection.level)?selection.level:1,selectedNode=R.node(branch,level);
 const missing=R.missing(c.tech,branch,level),completed=(c.tech[branch]||0)>=level,current=c.project?.branch===branch&&c.project.level===level;
 const locked=missing.length>0,blocked=busy||snap.phase!=='playing'||me.ready||me.eliminated||completed||!!c.project||locked||snap.gold<selectedNode.cost;
 let reason=completed?'Completed':current?'Researching · '+c.project.remaining+' seasons remaining':locked?'Prerequisites unmet':c.project?'Finish the current project first':snap.phase!=='playing'?'Start the campaign to research':me.ready?'Cancel ready to issue orders':me.eliminated?'Your kingdom has fallen':snap.gold<selectedNode.cost?'Not enough gold':'Start research';
 const state=(b,l)=>(c.tech[b]||0)>=l?'completed':c.project?.branch===b&&c.project.level===l?'current':R.missing(c.tech,b,l).length?'locked':'available';
 let paths='',cards='';
 for(const [col,b]of keys.entries()){
  cards+='<div class="research-column-title" style="left:'+(col*260+10)+'px;--branch-color:'+R.branches[b].color+'"><b>'+R.branches[b].label+'</b><span>'+(c.tech[b]||0)+' / '+R.maxLevel+'</span></div>';
  for(let l=1;l<=R.maxLevel;l++){
   const node=R.node(b,l),status=state(b,l),x=col*260+130,y=60+(l-1)*94,chosen=branch===b&&level===l;
   if(l>1)paths+='<path d="M'+x+','+(y-22)+'V'+y+'" class="research-link '+(status==='completed'?'complete':'')+'"/>';
   if([4,7,10].includes(l))for(const req of node.prerequisites.filter(p=>p.branch!==b)){
    const sx=keys.indexOf(req.branch)*260+130,sy=60+(req.level-1)*94+72;
    paths+='<path d="M'+sx+','+sy+' C'+sx+','+(sy+35)+' '+x+','+(y-35)+' '+x+','+y+'" class="research-link cross '+((c.tech[req.branch]||0)>=req.level?'complete':'')+'"/>';
   }
   const label=R.branches[b].label+' level '+l+': '+node.name+', '+status;
   cards+='<button type="button" class="research-node '+status+(chosen?' chosen':'')+'" style="left:'+(col*260+10)+'px;top:'+y+'px;--branch-color:'+R.branches[b].color+'" data-research-branch="'+b+'" data-research-level="'+l+'" aria-pressed="'+chosen+'" aria-label="'+escapeHTML(label)+'"><small>LEVEL '+l+' · '+status.toUpperCase()+'</small><strong>'+escapeHTML(node.name)+'</strong><span>'+escapeHTML(node.benefit)+'</span></button>';
  }
 }
 const requirements=selectedNode.prerequisites.length?selectedNode.prerequisites.map(p=>R.branches[p.branch].label+' '+p.level+((c.tech[p.branch]||0)>=p.level?' ✓':' required')).join(' · '):'No prerequisites';
 return '<div id="research-map"><span class="eyebrow">GRAND STRATEGY · TECHNOLOGY TREE</span><h2>Imperial research map</h2><p>4 branches · 10 levels each · 40 technologies. Select any technology to inspect it. Scroll the map to explore later levels and sideways on smaller screens.</p><section class="research-inspector" aria-live="polite"><div><h3>'+R.branches[branch].label+' '+level+' · '+escapeHTML(selectedNode.name)+'</h3><p>'+escapeHTML(selectedNode.benefit)+' total at this level'+(level>1?' (previous: '+escapeHTML(R.benefit(branch,level-1))+')':'')+'</p><p>'+selectedNode.cost.toLocaleString()+' gold · '+selectedNode.duration+' seasons · '+escapeHTML(requirements)+'</p></div><button id="start-map-research" class="primary" '+(blocked?'disabled':'')+'>'+escapeHTML(reason)+'</button></section><p class="research-legend"><span>✓ Completed</span><span>◉ Researching</span><span>○ Available</span><span>◇ Locked</span></p><div id="research-scroll" class="research-scroll" role="region" tabindex="0" aria-label="Technology tree. Scroll to explore all 40 technologies."><div class="research-canvas"><svg viewBox="0 0 1040 1000" aria-hidden="true" class="research-connections">'+paths+'</svg>'+cards+'</div></div><p>Solid lines show each branch progression. Dashed lines show supporting research needed from another branch. One research project can run at a time; the season advances when all surviving players are ready.</p></div>';
}
function openResearchMap(branch='warfare',level=null){
 const snap=multiplayer.snapshot;if(!snap?.strategy)return;
 if(!Object.hasOwn(ConquestResearch.branches,branch))branch='warfare';
 if(!ConquestResearch.valid(branch,level))level=Math.min(ConquestResearch.maxLevel,(snap.strategy.tech[branch]||0)+1);
 const old=$('research-scroll'),top=old?.scrollTop||0,left=old?.scrollLeft||0;
 showModal(researchMapHTML(snap,{branch,level},multiplayer.busy||!!multiplayer.pending));
 $('research-scroll').scrollTop=top;$('research-scroll').scrollLeft=left;
 for(const button of $('research-map').querySelectorAll('[data-research-branch]')){
  button.onclick=()=>{openResearchMap(button.getAttribute('data-research-branch'),Number(button.getAttribute('data-research-level')));const chosen=$('research-map').querySelector('.chosen');if(chosen)chosen.focus();};
 }
 $('start-map-research').onclick=async()=>{
  const code=snap.code;const button=$('start-map-research');button.disabled=true;button.textContent='Starting research…';
  await sendWorldOrder('research',{branch});
  if(multiplayer.snapshot?.code===code&&$('research-map')&&$('modal').hasAttribute('open'))openResearchMap(branch,level);
 };
}

function startingProvinceRange(snap){return snap.startProvincesMax&&snap.startProvincesMax!==snap.startProvinces?`${snap.startProvinces}–${snap.startProvincesMax}`:String(snap.startProvinces);}
function grandSetupDescription(count){
 const low=Math.floor(geometry.length/count),high=Math.ceil(geometry.length/count),range=low===high?String(low):`${low}–${high}`;
 return `Grand Strategy: ${count} players, ${range} provinces each in connected pie-shaped realms; first to ${Math.ceil(high*1.24)} wins. Mixed troop types, formations, morale, fatigue, experience, research, taxes, unrest, diplomacy and sieges. Place armies in the lobby; every player confirms deployment.`;
}
function updateWorldSettings(){
 const mode=$('world-mode').value,advanced=mode==='grand-strategy';$('world-player-count-settings').hidden=!advanced;$('world-player-count').disabled=!advanced;
 $('mode-description').textContent=advanced?grandSetupDescription(Number($('world-player-count').value||3)):mode==='established-empires'?'Established Empires: exactly 3 players. Start with 300 provinces each in three equal pie-shaped realms; first to 372 wins. Each new empire gets 6 farms, 6 markets, 3 armies of 150 troops, 1,200 gold and 2,000 provisions.':'Classic: 2–4 players. Start with 2 provinces; first to 72 wins.';
}
