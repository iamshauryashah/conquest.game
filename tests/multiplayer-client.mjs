import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {worker,makeEnvironment} from './worker-harness.mjs';
const env=makeEnvironment();const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const sources=await Promise.all(['world.js','garrisons.js','supply.js','research.js','strategy.js','naming.js','armies.js','game.js','multiplayer.js','results.js'].map(f=>readFile(new URL('../dist/'+f,import.meta.url),'utf8')));
let nextUser=1;const nativeFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{assert.equal(url,'https://auth.shauryaswebsites.com/api/me');const id=options.headers.Cookie;return Response.json(id?{id}:null);};
function client(storage=new Map(),cookie='user-'+nextUser++){
 const {document,window}=parseHTML(html);
 window.HTMLElement.prototype.focus=function(){};window.HTMLInputElement.prototype.select=function(){};
 for(const id of ['modal','world-result']){const modal=document.getElementById(id);modal.showModal=()=>modal.setAttribute('open','');modal.close=()=>modal.removeAttribute('open');}
 const transport={loseNextAction:false,cookie};
 const ctx=vm.createContext({document,window,CustomEvent:window.CustomEvent,location:{href:'http://127.0.0.1:4173/'},navigator:{clipboard:{writeText:async()=>{}}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},crypto:globalThis.crypto,URL,AbortSignal,console,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},fetch:async(url,options)=>{const routed=new URL(url,'http://127.0.0.1:4173');if(routed.pathname.startsWith('/api/conquest/')){assert.equal(routed.origin,'https://auth.shauryaswebsites.com');assert.equal(options.credentials,'include');routed.pathname=routed.pathname==='/api/conquest/worlds'?'/api/account/worlds':routed.pathname.replace('/api/conquest/','/api/');}const response=await worker.fetch(new Request(routed,{...options,headers:{...options?.headers,...(transport.cookie?{Cookie:transport.cookie}:{})}}),env);if(transport.loseNextAction&&String(url).endsWith('/action')){transport.loseNextAction=false;throw new TypeError('Test response lost after commit');}return response;}});
 const run=s=>vm.runInContext(s,ctx);for(const src of sources)run(src);
 return{document,storage,transport,run,get:id=>document.getElementById(id)};
}
const a=client(),b=client();const localSave=a.storage.get('crown-conquest-v1');
await a.get('multiplayer-button').onclick();a.get('kingdom-name').value='North & <Crown>';await a.get('create-world').onclick();assert.equal(a.run('multiplayer.snapshot.phase'),'lobby');
const code=a.run('multiplayer.session.code');assert.match(code,/^[A-HJ-NP-Z2-9]{8}$/);
await b.get('multiplayer-button').onclick();b.get('kingdom-name').value='Southern Crown';b.get('world-invite').value='http://127.0.0.1:4173/?world='+code;await b.get('world-form').onsubmit({preventDefault(){}});assert.equal(b.run('multiplayer.snapshot.players.length'),2);
await a.run('pollWorld()');assert.equal(a.get('start-world').disabled,false);await a.get('start-world').onclick();await b.run('pollWorld()');assert.equal(a.run('multiplayer.snapshot.phase'),'playing');assert.equal(b.run('multiplayer.snapshot.phase'),'playing');assert.equal(a.get('endturn').disabled,false);assert.equal(b.get('endturn').disabled,false);
assert.equal(a.document.querySelectorAll('.world-player').length,2);assert.equal(a.document.querySelector('.kingdom h2').textContent,'North & <Crown>');assert(!a.get('world-players').querySelector('crown'));
assert(a.run('state.armies.every(a=>a.owner===multiplayer.snapshot.you)'));assert(b.run('state.armies.every(a=>a.owner===multiplayer.snapshot.you)'));
// Every country's army marker uses the same strict troop-count thresholds.
for(const [troops,color] of [[50,null],[51,'#43a047'],[100,'#43a047'],[101,'#fdd835'],[300,'#fdd835'],[301,'#e53935'],[500,'#e53935'],[501,'#000000']]){
 a.run(`state.armies[0].troops=${troops};multiplayer.snapshot.armies.find(a=>a.owner!==multiplayer.snapshot.you).troops=${troops};renderArmyMap()`);
 for(const selector of ['.army-marker:not(.rival-army) .army-token','.rival-army .army-token']){
  const marker=a.get('army-map-layer').querySelector(selector);assert(marker);
  assert.equal(marker.getAttribute('style'),color?`stroke:${color};stroke-width:3.5`:null);
 }
}
await a.run('worldFetch(multiplayer.session).then(s=>applyWorld(s,true))');
console.log('PASS: own and opposing army outlines agree at every troop threshold.');
// The defence overlay is optional and uses the same effective defence for either viewer.
for(const viewer of [a,b]){
 assert.equal(viewer.get('province-defences').getAttribute('display'),'none');
 viewer.get('show-defence').checked=true;viewer.get('show-defence').onchange();
 assert.equal(viewer.get('province-defences').getAttribute('display'),'inline');
 assert.equal(viewer.get('province-defences').children.length,900);
 const snap=viewer.run('multiplayer.snapshot');
 for(const kingdom of snap.players){const i=kingdom.capital,p=snap.provinces[i],terrain=viewer.run(`geometry[${i}].terrain`),factor=terrain==='Mountains'?1.55:terrain==='Hills'?1.2:terrain==='Forest'?1.15:1;const troops=snap.armies.filter(a=>a.province===i).reduce((sum,a)=>sum+a.troops,0);assert.equal(+viewer.get('defence-'+i).textContent,Math.round((p.garrison+troops)*factor*(1+p.fort*.3)));}
 viewer.get('show-defence').checked=false;viewer.get('show-defence').onchange();assert.equal(viewer.get('province-defences').getAttribute('display'),'none');
}
// Orders update both independent clients through the actual UI handlers.
assert.match(a.get('actions').textContent,/Reinforce border garrison/);
const beforeGarrison=a.run('state.provinces[13].garrison'),beforeGold=a.run('state.gold');
await a.run('reinforceGarrison(13)');assert.equal(a.run('state.provinces[13].garrison'),beforeGarrison+25);assert.equal(a.run('state.gold'),beforeGold-50);
await b.run('pollWorld()');assert.equal(b.run('multiplayer.snapshot.provinces[13].garrison'),beforeGarrison+25);
const initialGold=a.run('state.gold');
// Button handlers use addEventListener, so explicitly use the same public action function.
await a.run('reinforceArmy()');assert.equal(a.run('state.gold'),initialGold-50);await b.run('pollWorld()');assert.equal(b.run('multiplayer.snapshot.armies.find(a=>a.owner!==multiplayer.snapshot.you).troops'),120);
// A dropped response after commit must leave a safe retry, not double-spend.
a.transport.loseNextAction=true;await a.run('reinforceArmy()');assert(a.run('!!multiplayer.pending'));await a.get('retry-order').onclick();assert.equal(a.run('state.gold'),initialGold-100);assert.equal(a.run('activeArmy().troops'),150);assert.equal(a.run('multiplayer.pending'),null);
// Modal renaming supports asynchronous server confirmation and escapes display names.
a.run('openRenameArmy(activeArmy().id)');a.get('army-name').value='Silver <Guard>';await a.get('rename-army-form').onsubmit({preventDefault(){}});assert.equal(a.run('activeArmy().name'),'Silver <Guard>');assert(!a.get('army-roster').querySelector('guard'));
// Color changes travel through the modal, server, other client, and reconnect.
a.run('openArmyColor(activeArmy().id)');a.get('army-color').value='#123abc';await a.get('army-color-form').onsubmit({preventDefault(){}});
assert.equal(a.run('activeArmy().color'),'#123abc');await b.run('pollWorld()');assert.equal(b.run('multiplayer.snapshot.armies.find(x=>x.owner!==multiplayer.snapshot.you).color'),'#123abc');
// Naming preference follows the server snapshot, and user-chosen names stay custom.
a.get('army-name-style').querySelector('option[value="shock"]').selected=true;await a.get('army-name-style').onchange();assert.equal(a.run('multiplayer.snapshot.armyNameStyle'),'shock');assert.equal(a.run('activeArmy().name'),'Silver <Guard>');
await a.run('splitArmy(30)');const namedSplit=a.run('state.armies.find(a=>a.name==="1st Shock Army")?.id');assert(namedSplit);a.run(`chooseArmy(${namedSplit})`);assert.equal(a.run('activeArmy().name'),'1st Shock Army');await b.run('pollWorld()');assert.equal(b.run('multiplayer.snapshot.armyNameStyle'),'standard');assert(b.run('multiplayer.snapshot.armies.some(a=>a.name==="1st Shock Army")'));
await a.run('mergeArmies()');await a.run('renameArmy(activeArmy().id,"Silver <Guard>")');
// Built farms appear once per upgrade for both the owner and other kingdoms.
const builtProvince=a.run('selected');await a.run('upgrade("farm")');await b.run('pollWorld()');
for(const viewer of [a,b])assert.equal(viewer.get('improvements-'+builtProvince).querySelectorAll('[data-building="farm"]').length,1);
await a.get('endturn').onclick();assert.equal(a.get('endturn').textContent,'Cancel ready');assert.equal(a.run('state.turn'),0);await b.run('pollWorld()');await b.get('endturn').onclick();await a.run('pollWorld()');assert.equal(a.run('state.turn'),1);assert.equal(b.run('state.turn'),1);assert.equal(a.get('endturn').disabled,false);
// A fresh device resumes from its account with no private recovery controls.
const c=client(new Map(),a.transport.cookie);await c.get('multiplayer-button').onclick();await c.get('my-worlds').onclick();await c.get('account-world-list').querySelector('button').onclick();assert.equal(c.run('multiplayer.snapshot.you'),a.run('multiplayer.snapshot.you'));assert.equal(c.run('activeArmy().name'),'Silver <Guard>');
assert.equal(c.get('kingdom-key'),null);assert.equal(c.get('kingdom-key-button'),null);assert.equal(c.get('resume-world'),null);
// Local saves never get replaced by a multiplayer snapshot.
assert.equal(a.storage.get('crown-conquest-v1'),localSave);a.get('leave-world').onclick();assert.equal(a.run('multiplayer.session'),null);assert.equal(a.run('state.turn'),0);assert.equal(a.run('activeArmy().troops'),90);assert.equal(a.get('online-world').hidden,true);
console.log('PASS: two DOM clients create/join/start, independent kingdoms, synced commands/seasons, safe retries, async naming, kingdom recovery and single-player isolation.');


assert.equal(c.storage.has('conquest-world-session'),false);
c.run("window.dispatchEvent(new CustomEvent('shaurya:auth-changed',{detail:{user:{id:'user-1'}}}))");
c.transport.cookie=null;c.run("window.dispatchEvent(new CustomEvent('shaurya:auth-changed',{detail:{user:null}}))");assert.equal(c.run('multiplayer.session'),null);
const reloaded=client(a.storage,a.transport.cookie);assert.equal(reloaded.run('multiplayer.session'),null);
const guest=client(new Map(),null);await guest.get('multiplayer-button').onclick();assert.equal(guest.get('create-world'),null);
console.log('PASS: account-only client recovery, no recovery controls, no device credentials, logout isolation and login-gated multiplayer.');
// The creation selector and all gameplay copy follow the persisted mode.
const empireHost=client();await empireHost.get('multiplayer-button').onclick();empireHost.get('kingdom-name').value='Established Crown';empireHost.get('world-mode').querySelector('option[value="established-empires"]').selected=true;empireHost.get('world-mode').onchange();assert.match(empireHost.get('mode-description').textContent,/300 provinces each/);assert.match(empireHost.get('mode-description').textContent,/three equal pie-shaped realms/);assert.match(empireHost.get('mode-description').textContent,/6 farms, 6 markets, 3 armies of 150 troops, 1,200 gold and 2,000 provisions/);await empireHost.get('create-world').onclick();assert.equal(empireHost.run('multiplayer.snapshot.mode'),'established-empires');assert.equal(empireHost.get('progresscount').textContent,'300 / 372');assert.equal(empireHost.get('start-world').disabled,true);assert.equal(empireHost.run('state.gold'),1200);assert.equal(empireHost.run('state.food'),2000);assert.equal(empireHost.run('state.armies.length'),3);
const empireCode=empireHost.run('multiplayer.session.code');for(let i=0;i<2;i++){const guestEmpire=client();await guestEmpire.get('multiplayer-button').onclick();guestEmpire.get('kingdom-name').value='Empire Guest '+i;guestEmpire.get('world-invite').value='http://127.0.0.1:4173/?world='+empireCode;await guestEmpire.get('world-form').onsubmit({preventDefault(){}});assert.equal(guestEmpire.run('multiplayer.snapshot.mode'),'established-empires');assert.equal(guestEmpire.get('progresscount').textContent,'300 / 372');await empireHost.run('pollWorld()');assert.equal(empireHost.get('start-world').disabled,i===0);}
await empireHost.get('start-world').onclick();assert.equal(empireHost.run('multiplayer.snapshot.phase'),'playing');empireHost.get('help').onclick();assert.match(empireHost.get('modalbody').textContent,/first to reach 372 provinces wins/);assert(!empireHost.get('modalbody').textContent.includes('Rival invasions begin'));assert.match(empireHost.get('modalbody').textContent,/Starting resources: 6 farms, 6 markets, 3 armies of 150 troops, 1,200 gold and 2,000 provisions/);empireHost.get('leave-world').onclick();assert.equal(empireHost.get('progresscount').textContent,'2 / 72');assert.match(empireHost.document.querySelector('.kingdom p').textContent,/72 provinces/);
console.log('PASS: Established Empires creation/join UI, 300/372 progress, exactly-three-player start and mode-specific help; single-player restores Classic goal.');
const pocket=client();pocket.run(`state=initial();state.supplyVersion=1;state.provinces.forEach(p=>{p.owner='free';p.foodStock=0;});const distant=geometry.find(p=>p.id!==13&&!geometry[13].neighbors.includes(p.id)).id;state.provinces[13].owner='player';state.provinces[distant].owner='player';state.provinces[distant].foodStock=10000;state.armies=[{id:1,name:'Encircled',province:13,troops:1000,moves:3},{id:2,name:'Supplied',province:distant,troops:90,moves:3}];state.activeArmyId=1;state.nextArmyId=3;selected=13;render();`);assert.match(pocket.get('march-panel').textContent,/Connected supply: 1 provinces/);assert.match(pocket.get('march-panel').textContent,/964 troops at risk/);pocket.run('endTurn()');assert.equal(pocket.run('state.armies.find(a=>a.id===1).troops'),36);assert.equal(pocket.run('state.armies.find(a=>a.id===2).troops'),90);assert(pocket.run('state.food>9000'));
console.log('PASS: single-player encircled supply warning and proportional local starvation despite plentiful distant reserves.');
globalThis.fetch=nativeFetch;

// One drawing per actual building, no phantom upgrades, and cached icons survive selection.
pocket.run('state=initial();state.provinces[13].market=3;state.provinces[13].farm=2;renderMap()');
const buildings=pocket.get('improvements-13');
assert.equal(buildings.querySelectorAll('[data-building="market"]').length,3);
assert.equal(buildings.querySelectorAll('[data-building="farm"]').length,2);
const firstMarket=buildings.firstElementChild;pocket.run('select(14)');assert.equal(buildings.firstElementChild,firstMarket);
pocket.run('state.provinces[13].market=1;state.provinces[13].farm=3;renderMap()');
assert.equal(buildings.querySelectorAll('[data-building="market"]').length,1);
assert.equal(buildings.querySelectorAll('[data-building="farm"]').length,3);
assert.match(pocket.get('region-13').getAttribute('aria-label'),/1 markets, 3 farms/);
pocket.run('state=initial();renderMap()');assert.equal(buildings.children.length,0);
console.log('PASS: market/farm drawings match upgrade counts, update across multiplayer clients, retain cached nodes, and clear for a new campaign.');

// Territory alone determines the lead; ties, lobbies, and final winners are explicit.
const standings=client();const example=b.run('JSON.stringify(multiplayer.snapshot)');
standings.run(`setSession({code:JSON.parse(${JSON.stringify(example)}).code});applyWorld(JSON.parse(${JSON.stringify(example)}),true)`);
standings.run("multiplayer.snapshot.phase='playing';multiplayer.snapshot.players.forEach(p=>{p.lands=2;p.eliminated=false});decorateWorld()");assert.equal(standings.document.querySelectorAll('.world-player.leading').length,2);assert.match(standings.get('world-players').textContent,/Joint lead/);
standings.run('multiplayer.snapshot.players[1].lands=3;decorateWorld()');assert.equal(standings.document.querySelectorAll('.world-player.leading').length,1);assert.match(standings.get('world-players').textContent,/Leading/);
standings.run("multiplayer.snapshot.phase='lobby';decorateWorld()");assert.equal(standings.document.querySelectorAll('.world-player.leading').length,0);
standings.run("multiplayer.snapshot.phase='finished';multiplayer.snapshot.winner=multiplayer.snapshot.players[0].id;decorateWorld()");assert.equal(standings.document.querySelectorAll('.world-player.leading').length,1);assert.match(standings.get('world-players').textContent,/Winner/);
// Final results are different for the winner and the other players, and announce the server winner safely.
assert.equal(standings.get('world-result').hasAttribute('open'),true);assert.equal(standings.get('world-result').getAttribute('data-outcome'),'consolation');
assert(standings.get('result-message').textContent.includes(standings.run('multiplayer.snapshot.players[0].name')));assert(!standings.get('world-result').querySelector('crown'));assert.match(standings.get('result-encouragement').textContent,/try for the crown again/);
standings.get('result-view-map').onclick();assert.equal(standings.get('world-result').hasAttribute('open'),false);standings.run('decorateWorld()');assert.equal(standings.get('world-result').hasAttribute('open'),false);
standings.run('multiplayer.snapshot.winner=multiplayer.snapshot.you;decorateWorld()');assert.equal(standings.get('world-result').getAttribute('data-outcome'),'win');assert.match(standings.get('result-message').textContent,/Congratulations/);assert(standings.get('result-fanfare'));
standings.run(`window.startedNotes=0;window.closedAudio=0;window.AudioContext=class {constructor(){this.state='running';this.currentTime=0;this.destination={};}createOscillator(){return{frequency:{value:0},connect(){},start(){window.startedNotes++;},stop(){}};}createGain(){return{gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}close(){this.state='closed';window.closedAudio++;return Promise.resolve();}resume(){this.state='running';return Promise.resolve();}};`);
assert.equal(await standings.run('playWorldFanfare()'),true);assert.equal(standings.run('window.startedNotes'),9);standings.get('result-mute').onclick();assert.equal(standings.run('window.closedAudio'),1);
standings.run(`window.AudioContext=class {constructor(){this.state='suspended';}resume(){return Promise.reject(new Error('Autoplay blocked'));}close(){this.state='closed';return Promise.resolve();}};`);assert.equal(await standings.run('playWorldFanfare()'),false);assert(standings.get('result-fanfare'));
standings.run('openMultiplayer=()=>{window.playAgainOpened=true;}');standings.get('result-play-again').onclick();assert.equal(standings.run('window.playAgainOpened'),true);assert.equal(standings.get('world-result').hasAttribute('open'),false);
console.log('PASS: winner/other-player result screens, safe winner announcement, one-time display, fanfare scheduling, mute, autoplay fallback and play-again flow.');
standings.get('help').onclick();assert.match(standings.get('modalbody').textContent,/25–50%/);assert.match(standings.get('modalbody').textContent,/156 defense/);assert.match(standings.get('modalbody').textContent,/login account/);
console.log('PASS: custom color server/client persistence, territory leaders, joint leaders, lobby and finished winner states, combat help.');
// Grand Strategy is created via the real settings and persisted through the Worker.
const grand=client();await grand.get('multiplayer-button').onclick();grand.get('kingdom-name').value='Grand Crown';grand.get('world-mode').querySelector('option[value="grand-strategy"]').selected=true;grand.get('world-mode').onchange();assert.equal(grand.get('world-player-count-settings').hidden,false);grand.get('world-player-count').querySelector('option[value="5"]').selected=true;grand.get('world-player-count').onchange();assert.match(grand.get('mode-description').textContent,/5 players, 180 provinces each/);assert.match(grand.get('mode-description').textContent,/first to 224/);assert.match(grand.get('mode-description').textContent,/morale/);await grand.get('create-world').onclick();assert.equal(grand.run('multiplayer.snapshot.maxPlayers'),5);assert.equal(grand.get('progresscount').textContent,'180 / 224');
const grandCode=grand.run('multiplayer.session.code'),grandRivals=[];
for(let i=0;i<4;i++){const rival=client();await rival.get('multiplayer-button').onclick();rival.get('kingdom-name').value='Grand Rival '+i;rival.get('world-invite').value='http://127.0.0.1:4173/?world='+grandCode;await rival.get('world-form').onsubmit({preventDefault(){}});grandRivals.push(rival);}
await grand.run('pollWorld()');assert.equal(grand.get('start-world').disabled,true);assert.equal(grand.get('deployment-panel').hidden,false);assert.equal(grand.get('strategy-panel').hidden,false);
const deployTarget=grand.run("state.provinces.findIndex((p,i)=>p.owner==='player'&&i!==activeArmy().province)");grand.run(`select(${deployTarget})`);await grand.get('deploy-here').onclick();assert.equal(grand.run('activeArmy().province'),deployTarget);
grand.document.querySelector('.army-locate').onclick();assert.equal(grand.get('located-province').getAttribute('d'),grand.run('geometry[activeArmy().province].d'));
for(const c of [grand,...grandRivals]){await c.run('pollWorld()');await c.get('deployment-ready').onclick();}await grand.run('pollWorld()');assert.equal(grand.get('start-world').disabled,false);await grand.get('start-world').onclick();assert.equal(grand.get('deployment-panel').hidden,true);
assert.match(grand.get('strategy-panel').textContent,/80 infantry/);const goldBeforeRecruit=grand.run('state.gold');await grand.document.querySelector('[data-strategy-action="recruit"]').onclick();assert.equal(grand.run('activeArmy().units.infantry'),110);assert.equal(grand.run('state.gold'),goldBeforeRecruit-50);
grand.get('open-research-map').onclick();assert.equal(grand.get('research-map').querySelectorAll('[data-research-branch]').length,40);
grand.get('research-map').querySelector('[data-research-branch="warfare"][data-research-level="10"]').onclick();assert.equal(grand.get('start-map-research').disabled,true);assert.match(grand.get('research-map').textContent,/Mastery of war/);
grand.get('research-map').querySelector('[data-research-branch="warfare"][data-research-level="1"]').onclick();await grand.get('start-map-research').onclick();assert.equal(grand.run('multiplayer.snapshot.strategy.project.remaining'),2);grand.get('modal').close();
grand.get('strategy-tax').querySelector('option[value="high"]').selected=true;await grand.get('strategy-tax').onchange();assert.equal(grand.run('multiplayer.snapshot.strategy.tax'),'high');
grand.get('help').onclick();assert.match(grand.get('modalbody').textContent,/Grand Strategy/);assert.match(grand.get('modalbody').textContent,/5 players begin with 180 provinces each/);assert.match(grand.get('modalbody').textContent,/Army power/);grand.get('leave-world').onclick();assert.equal(grand.get('strategy-panel').hidden,true);
console.log('PASS: five-player Grand Strategy settings, scaled territory/goal/help, server-persisted deployment, all-player confirmations, province shading, typed recruitment, research, taxes and mode-specific help.');
