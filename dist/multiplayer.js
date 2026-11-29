'use strict';
// Shared worlds use server-validated orders; local campaigns keep their existing rules and saves.
const multiplayer={session:null,snapshot:null,busy:false,pending:null,timer:null,polling:false};
const localGame={render,save,march,raiseArmy,reinforceArmy,splitArmy,mergeArmies,renameArmy,upgrade,endTurn,resetGame,renderArmyMap};
const originalFaction={...FACTIONS.player};
const sessionKey='conquest-world-session',modeKey='conquest-play-mode',attemptKey='conquest-world-attempt';
let worldAttempt=null;
function savedAttempt(){return worldAttempt;}
const legacyWorld=()=>{try{return JSON.parse(localStorage.getItem(sessionKey));}catch{return null;}};
function credential(){return Array.from(crypto.getRandomValues(new Uint8Array(32))).map(n=>n.toString(16).padStart(2,'0')).join('');}
function worldCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n%alphabet.length]).join('');}
function normalizedCode(value){return String(value).toUpperCase().replace(/[\s-]/g,'');}
function clearDeviceWorld(){try{localStorage.removeItem(sessionKey);localStorage.removeItem(attemptKey);localStorage.removeItem(modeKey);}catch{}}
function setSession(session){multiplayer.session=session;}
async function worldFetch(session,kind='',input=null,revision=null){
 const headers={};if(session.token)headers.Authorization='Bearer '+session.token;if(session.account||session.authenticated)headers['X-Conquest-Account']='1';if(input)headers['Content-Type']='application/json';if(revision!==null)headers['If-None-Match']=String(revision);
 const response=await fetch(`/api/worlds/${session.code}${kind?'/'+kind:''}`,{method:input?'POST':'GET',credentials:'same-origin',headers,body:input?JSON.stringify(input):undefined,cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(response.status===304)return null;
 let data;try{data=await response.json();}catch{throw new Error('Multiplayer needs the Cloudflare game server. Single-player is still available.');}
 if(!response.ok){const error=new Error(data.error||'The multiplayer request failed.');error.status=response.status;error.snapshot=data.state;throw error;}return data;
}
function openMultiplayer(){
 const last=legacyWorld(),invite=normalizedCode(new URL(location.href).searchParams.get('world')||'');
 showModal('<span class="eyebrow">ONE REALM. RIVAL CROWNS.</span><h2>Play with friends</h2><p>Create a world or join with a world code. Logged-in kingdoms save automatically to your account. Guest kingdoms last for this visit.</p><form id="world-form"><label class="splitlabel" for="kingdom-name">Kingdom name</label><input class="world-input" id="kingdom-name" maxlength="64" autocomplete="off" placeholder="The Silver Crown"><label class="splitlabel" for="world-code">World code <small>for joining</small></label><input class="world-input" id="world-code" maxlength="12" autocomplete="off" placeholder="8-character code"><details><summary>Rejoin a kingdom on another device</summary><label class="splitlabel" for="kingdom-key">Kingdom key</label><input class="world-input" id="kingdom-key" type="password" autocomplete="off" placeholder="Your private kingdom key"></details><p class="world-error" id="world-error" role="alert"></p><div class="world-form-actions"><button type="button" id="create-world" class="primary">Create world</button><button type="submit" id="join-world">Join world</button></div></form><button id="my-worlds" class="resume-world">My account worlds</button><button id="resume-world" class="resume-world" hidden>Move previous kingdom to account</button>');
 $('world-code').value=invite;$('my-worlds').onclick=openAccountWorlds;
 $('resume-world').hidden=!last;$('resume-world').onclick=()=>connectWorld('migrate',last);
 $('create-world').onclick=()=>connectWorld('create');
 $('world-form').onsubmit=e=>{e.preventDefault();return connectWorld('join');};
 $('kingdom-name').focus();
}
async function connectWorld(mode,existing=null){
 if(multiplayer.busy)return;
 const nameValue=$('kingdom-name')?.value||'',key=$('kingdom-key')?.value?.trim(),attempt=savedAttempt(),reuse=mode==='create'&&attempt?.mode==='create'&&attempt.name===nameValue,code=mode==='create'?(reuse?attempt.session.code:worldCode()):normalizedCode($('world-code')?.value);
 let session=existing||(reuse?attempt.session:mode==='join'&&attempt?.session.code===code&&attempt.name===nameValue&&!key?attempt.session:{code,token:key||credential()});
 const error=$('world-error');error.textContent='';
 if(!/^[A-HJ-NP-Z2-9]{8}$/.test(session.code)){error.textContent='Enter an 8-character world code.';return;}
 if(!session.account&&!/^[a-f0-9]{64}$/.test(session.token)){error.textContent='Enter the complete kingdom key.';return;}
 if(!['resume','migrate'].includes(mode)&&!key&&!nameValue.trim()){error.textContent='Enter a kingdom name.';return;}
 multiplayer.busy=true;for(const id of ['create-world','join-world','resume-world'])if($(id))$(id).disabled=true;
 try{
  // Retry credentials exist only in memory for this visit.
  worldAttempt={mode,name:nameValue,session};
  let signedIn=false;try{await accountRequest('/api/account/worlds');signedIn=true;}catch(e){if(e.status!==401)throw e;}
  if((mode==='migrate'||session.account)&&!signedIn){const e=new Error('Log in to resume your account worlds.');e.status=401;throw e;}
  if(signedIn)session={...session,authenticated:true};
  const epoch=accountEpoch;
  const recovering=mode==='resume'||mode==='migrate'||!!key;
  let snapshot=await worldFetch(session,recovering?'':mode,recovering?null:{name:nameValue});
  if(signedIn&&!snapshot.accountSaved){await worldFetch(session,'save',{});snapshot={...snapshot,accountSaved:true};}
  if(epoch!==accountEpoch)return;
  worldAttempt=null;
  if(signedIn){session={code:session.code,account:true};clearDeviceWorld();}
  setSession({...session,playerId:snapshot.you});multiplayer.snapshot=null;multiplayer.pending=null;
  applyWorld(snapshot,true);$('modal').close();startWorldPolling();toast(snapshot.phase==='lobby'?'Share the world code, then start when everyone has joined.':'Your kingdom is connected.');
 }catch(e){error.textContent=e.message;if(e.status===401)accountError(e);}
 finally{multiplayer.busy=false;for(const id of ['create-world','join-world','resume-world'])if($(id))$(id).disabled=false;if(multiplayer.session)render();}
}
function applyWorld(snapshot,force=false){
 if(!multiplayer.session||snapshot.code!==multiplayer.session.code||(!force&&multiplayer.snapshot&&snapshot.revision<=multiplayer.snapshot.revision))return;
 const previous=state.activeArmyId,had=multiplayer.snapshot;
 multiplayer.snapshot=snapshot;const me=snapshot.players.find(p=>p.id===snapshot.you);
 FACTIONS.player={name:me.name,color:me.color};for(const p of snapshot.players)if(p.id!==me.id)FACTIONS[p.id]={name:p.name,color:p.color};
 const foreignStrength=new Map();for(const a of snapshot.armies)if(a.owner!==me.id)foreignStrength.set(a.province,(foreignStrength.get(a.province)||0)+a.troops);
 state={version:4,turn:snapshot.turn,gold:snapshot.gold,food:snapshot.food,seed:0,ended:true,nextArmyId:1,activeArmyId:previous,armies:snapshot.armies.filter(a=>a.owner===me.id).map(a=>({...a})),provinces:snapshot.provinces.map((p,i)=>({...p,owner:p.owner===me.id?'player':p.owner,garrison:p.garrison+(p.owner!==me.id?(foreignStrength.get(i)||0):0)})),logs:snapshot.logs};
 if(!state.armies.some(a=>a.id===state.activeArmyId))state.activeArmyId=state.armies[0]?.id??null;
 if(!had){selected=me.capital;camera={x:geometry[selected].x,y:geometry[selected].y};zoom=HOME_ZOOM;}
 render();
}
function decorateWorld(){
 const snap=multiplayer.snapshot;if(!snap)return;const me=snap.players.find(p=>p.id===snap.you);
 $('online-world').hidden=false;$('save-account-world').textContent=snap.accountSaved?'Saved to account':'Save to account';$('world-code-display').textContent=snap.code;
 $('world-status').textContent=multiplayer.pending?'Order unconfirmed. Retry it to reconnect.':snap.phase==='lobby'?'Lobby · Invite your friends':snap.phase==='finished'?`${snap.players.find(p=>p.id===snap.winner)?.name||'A kingdom'} wins the crown!`:me.eliminated?'Your kingdom has fallen · Spectating':me.ready?'Ready · Waiting for the other kingdoms':'Campaign in progress';
 $('world-players').innerHTML=snap.players.map(p=>`<div class="world-player" style="--kingdom-color:${p.color}"><strong>${escapeHTML(p.name)}${p.id===snap.you?' (you)':''}</strong><span>${p.lands} provinces · ${p.troops} troops</span><small>${p.eliminated?'Fallen':snap.phase==='lobby'?(p.id===snap.host?'Host':'Joined'):p.ready?'Ready':'Issuing orders'}</small></div>`).join('');
 $('start-world').hidden=snap.phase!=='lobby'||snap.host!==snap.you;$('start-world').disabled=snap.players.length<2||multiplayer.busy;
 $('retry-order').hidden=!multiplayer.pending;$('retry-order').disabled=multiplayer.busy;
 const blocked=multiplayer.busy||!!multiplayer.pending||snap.phase!=='playing'||me.ready||me.eliminated;
 for(const b of document.querySelectorAll('#actions button,#march-panel button,#split-army,#merge-armies,.army-rename'))if(blocked)b.disabled=true;
 $('endturn').textContent=me.ready?'Cancel ready':'Ready for next season';$('endturn').disabled=multiplayer.busy||!!multiplayer.pending||snap.phase!=='playing'||me.eliminated;
 $('savebadge').textContent=multiplayer.pending?'ORDER PENDING':'WORLD SYNCED';$('newgame').disabled=true;
 document.querySelector('.kingdom h2').textContent=me.name;document.querySelector('.campaignbar .eyebrow').textContent=`MULTIPLAYER · ${snap.code}`;
 const legend=document.querySelector('.legend');legend.innerHTML=snap.players.map(p=>`<span><i style="--c:${p.color}"></i>${escapeHTML(p.name)}</span>`).join('')+'<span><i style="--c:#c39b85"></i>House Varyn</span><span><i style="--c:#b1adc3"></i>Frosthold</span><span><i style="--c:#d7c18b"></i>Sunreach</span><span><i style="--c:#d4cfb2"></i>Free lands</span>';
 if(me.ready||snap.phase!=='playing')$('advice').textContent=snap.phase==='lobby'?'The host starts after 2–4 kingdoms have joined.':snap.phase==='finished'?'Create another world to begin a new campaign.':'All surviving kingdoms must be ready before the season advances.';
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
 multiplayer.session=null;multiplayer.snapshot=null;multiplayer.pending=null;multiplayer.busy=false;clearInterval(multiplayer.timer);
 try{state=loadCampaign(JSON.parse(localStorage.getItem('crown-conquest-v1')));}catch{state=initial();}
 FACTIONS.player={...originalFaction};$('online-world').hidden=true;$('newgame').disabled=false;document.querySelector('.kingdom h2').textContent='Alden';document.querySelector('.campaignbar .eyebrow').textContent='THE ALDEN CAMPAIGN';$('endturn').textContent='End season';document.querySelector('.legend').innerHTML='<span><i style="--c:#9caf83"></i>Your kingdom</span><span><i style="--c:#c39b85"></i>House Varyn</span><span><i style="--c:#b1adc3"></i>Frosthold</span><span><i style="--c:#d7c18b"></i>Sunreach</span><span><i style="--c:#d4cfb2"></i>Free lands</span>';
 selected=owned()[0]??13;camera={x:geometry[selected].x,y:geometry[selected].y};render();toast('Your single-player campaign is restored. You can resume your kingdom later.');
}
function showKingdomKey(){const session=multiplayer.session;if(!session)return;if(session.account){toast('This kingdom is linked to your account. Resume it from My account worlds.');return;}showModal('<h2>Your kingdom key</h2><p>Use this with your world code to rejoin your kingdom on another device. Share only the world code with friends.</p><label class="splitlabel" for="recovery-key">Kingdom key</label><input id="recovery-key" class="world-input" readonly><button id="copy-key" class="primary">Copy kingdom key</button>');$('recovery-key').value=session.token;$('copy-key').onclick=async()=>{try{await navigator.clipboard.writeText(session.token);$('copy-key').textContent='Copied';}catch{$('recovery-key').select();}};}
// Keep single-player behavior intact, while replacing multiplayer mutations with authoritative commands.
render=function(){localGame.render();if(multiplayer.session)decorateWorld();};
save=function(){if(!multiplayer.session)localGame.save();};
march=function(target){return multiplayer.session?sendWorldOrder('march',{armyId:activeArmy()?.id,target}):localGame.march(target);};
raiseArmy=function(province=selected){return multiplayer.session?sendWorldOrder('raise',{province}):localGame.raiseArmy(province);};
reinforceArmy=function(){return multiplayer.session?sendWorldOrder('reinforce',{armyId:activeArmy()?.id,province:selected}):localGame.reinforceArmy();};
splitArmy=function(count){return multiplayer.session?sendWorldOrder('split',{armyId:activeArmy()?.id,count}):localGame.splitArmy(count);};
mergeArmies=function(){return multiplayer.session?sendWorldOrder('merge',{armyId:activeArmy()?.id}):localGame.mergeArmies();};
renameArmy=function(id,name){return multiplayer.session?sendWorldOrder('rename',{armyId:id,name}):localGame.renameArmy(id,name);};
upgrade=function(type){return multiplayer.session?sendWorldOrder('upgrade',{province:selected,type}):localGame.upgrade(type);};
endTurn=function(){return multiplayer.session?sendWorldOrder('ready',{ready:!multiplayer.snapshot.players.find(p=>p.id===multiplayer.snapshot.you).ready}):localGame.endTurn();};
resetGame=function(){if(multiplayer.session){toast('Return to single-player before starting a new local campaign.');return;}return localGame.resetGame();};
renderArmyMap=function(){
 localGame.renderArmyMap();const snap=multiplayer.snapshot;if(!snap)return;const layer=$('army-map-layer');
 for(const a of snap.armies.filter(a=>a.owner!==snap.you)){
  const p=geometry[a.province],kingdom=snap.players.find(p=>p.id===a.owner);const g=svg('g',{class:'army-marker rival-army',role:'button',tabindex:0,'aria-label':`${kingdom.name}: ${a.name} at ${p.name}, ${a.troops} troops`,style:'--army-color:'+a.color+';--kingdom-color:'+kingdom.color},layer);
  svg('path',{d:`M${p.x},${p.y-32}l14,14 -14,14 -14,-14Z`,class:'army-token'},g);const t=svg('text',{x:p.x,y:p.y-12,class:'army-symbol'},g);t.textContent='⚑';const title=svg('title',{},g);title.textContent=`${kingdom.name} · ${a.name} · ${a.troops} troops`;const inspect=()=>{if(!suppressClick)select(a.province);};g.addEventListener('click',inspect);g.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();inspect();}});
 }
};
$('multiplayer-button').onclick=openMultiplayer;$('endturn').onclick=()=>endTurn();$('merge-armies').onclick=()=>mergeArmies();$('start-world').onclick=()=>sendWorldOrder('start');$('retry-order').onclick=()=>sendWorldOrder('',{},true);$('leave-world').onclick=leaveWorld;$('kingdom-key-button').onclick=showKingdomKey;$('save-account-world').onclick=saveAccountWorld;$('my-account-worlds').onclick=openAccountWorlds;
$('copy-world-code').onclick=async()=>{try{await navigator.clipboard.writeText(multiplayer.session.code);toast('World code copied.');}catch{toast('World code: '+multiplayer.session.code);}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollWorld();});
// Never restore a multiplayer identity from this device. Account worlds are fetched after login.
let accountEpoch=0,observedUser;
window.addEventListener('shaurya:auth-changed',event=>{
 const id=event.detail?.user?.id||null;if(observedUser===id)return;
 const previous=observedUser;observedUser=id;accountEpoch++;if(previous!==undefined)$('modal').close();
 if(multiplayer.session?.account&&(id===null||previous!==undefined)){leaveWorld(true);toast('Account changed. Open My account worlds to choose your kingdom.');}
 else if(id&&multiplayer.session&&!multiplayer.busy)saveAccountWorld();
});
if(new URL(location.href).searchParams.get('my-worlds')==='1')openAccountWorlds();
else if(new URL(location.href).searchParams.get('world'))openMultiplayer();

async function accountRequest(path,options={}){
 const response=await fetch(path,{...options,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
 const data=await response.json();if(!response.ok){const error=new Error(data.error||'Could not load your account worlds.');error.status=response.status;throw error;}return data;
}
function accountError(error){toast(error.message);if(error.status===401){$('modal').close();window.dispatchEvent(new CustomEvent('shaurya:auth-open'));}}
async function saveAccountWorld(){
 if(!multiplayer.session||multiplayer.busy)return;
 const session=multiplayer.session,epoch=accountEpoch,button=$('save-account-world');button.disabled=true;
 try{await worldFetch(session,'save',{});if(multiplayer.session===session&&epoch===accountEpoch){setSession({code:session.code,account:true,playerId:session.playerId});clearDeviceWorld();worldAttempt=null;multiplayer.snapshot.accountSaved=true;button.textContent='Saved to account';toast('Kingdom saved. Resume it from My account worlds on any device.');}}
 catch(error){accountError(error);}finally{button.disabled=false;}
}
async function openAccountWorlds(){
 if(multiplayer.busy){toast('Wait for your current order to finish.');return;}
 try{
  const epoch=accountEpoch;const {worlds}=await accountRequest('/api/account/worlds');if(epoch!==accountEpoch)return;
  showModal('<span class="eyebrow">YOUR SHARED CAMPAIGNS</span><h2>My worlds</h2><p>Resume your kingdom. Everyone continues in the same shared world.</p><div id="account-world-list"></div><p id="world-error" class="world-error" role="alert"></p>');
  const list=$('account-world-list');if(!worlds.length)list.textContent='No saved worlds yet. Enter a multiplayer world and choose Save to account.';
  for(const world of worlds){const button=document.createElement('button');button.className='resume-world';button.textContent=world.name+' · '+world.code;button.onclick=()=>connectWorld('resume',{code:world.code,account:true});list.appendChild(button);}
 }catch(error){accountError(error);}
}
