import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {worker,makeEnvironment} from './worker-harness.mjs';
const env=makeEnvironment();const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const sources=await Promise.all(['world.js','armies.js','game.js','multiplayer.js'].map(f=>readFile(new URL('../dist/'+f,import.meta.url),'utf8')));
function client(storage=new Map()){
 const {document,window}=parseHTML(html);
 window.HTMLElement.prototype.focus=function(){};window.HTMLInputElement.prototype.select=function(){};
 const modal=document.getElementById('modal');modal.showModal=()=>modal.setAttribute('open','');modal.close=()=>modal.removeAttribute('open');
 const transport={loseNextAction:false,cookie:null};
 const ctx=vm.createContext({document,window,CustomEvent:window.CustomEvent,location:{href:'http://127.0.0.1:4173/'},navigator:{clipboard:{writeText:async()=>{}}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},crypto:globalThis.crypto,URL,AbortSignal,console,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},fetch:async(url,options)=>{const response=await worker.fetch(new Request(new URL(url,'http://127.0.0.1:4173'),{...options,headers:{...options?.headers,...(transport.cookie?{Cookie:transport.cookie}:{})}}),env);if(transport.loseNextAction&&String(url).endsWith('/action')){transport.loseNextAction=false;throw new TypeError('Test response lost after commit');}return response;}});
 const run=s=>vm.runInContext(s,ctx);for(const src of sources)run(src);
 return{document,storage,transport,run,get:id=>document.getElementById(id)};
}
const a=client(),b=client();const localSave=a.storage.get('crown-conquest-v1');
a.get('multiplayer-button').onclick();a.get('kingdom-name').value='North & <Crown>';await a.get('create-world').onclick();assert.equal(a.run('multiplayer.snapshot.phase'),'lobby');
const code=a.get('world-code-display').textContent;assert.match(code,/^[A-HJ-NP-Z2-9]{8}$/);
b.get('multiplayer-button').onclick();b.get('kingdom-name').value='Southern Crown';b.get('world-code').value=code;await b.get('world-form').onsubmit({preventDefault(){}});assert.equal(b.run('multiplayer.snapshot.players.length'),2);
await a.run('pollWorld()');assert.equal(a.get('start-world').disabled,false);await a.get('start-world').onclick();await b.run('pollWorld()');assert.equal(a.run('multiplayer.snapshot.phase'),'playing');assert.equal(b.run('multiplayer.snapshot.phase'),'playing');assert.equal(a.get('endturn').disabled,false);assert.equal(b.get('endturn').disabled,false);
assert.equal(a.document.querySelectorAll('.world-player').length,2);assert.equal(a.document.querySelector('.kingdom h2').textContent,'North & <Crown>');assert(!a.get('world-players').querySelector('crown'));
assert(a.run('state.armies.every(a=>a.owner===multiplayer.snapshot.you)'));assert(b.run('state.armies.every(a=>a.owner===multiplayer.snapshot.you)'));
// Orders update both independent clients through the actual UI handlers.
const initialGold=a.run('state.gold');
// Button handlers use addEventListener, so explicitly use the same public action function.
await a.run('reinforceArmy()');assert.equal(a.run('state.gold'),initialGold-50);await b.run('pollWorld()');assert.equal(b.run('multiplayer.snapshot.armies.find(a=>a.owner!==multiplayer.snapshot.you).troops'),120);
// A dropped response after commit must leave a safe retry, not double-spend.
a.transport.loseNextAction=true;await a.run('reinforceArmy()');assert(a.run('!!multiplayer.pending'));await a.get('retry-order').onclick();assert.equal(a.run('state.gold'),initialGold-100);assert.equal(a.run('activeArmy().troops'),150);assert.equal(a.run('multiplayer.pending'),null);
// Modal renaming supports asynchronous server confirmation and escapes display names.
a.run('openRenameArmy(activeArmy().id)');a.get('army-name').value='Silver <Guard>';await a.get('rename-army-form').onsubmit({preventDefault(){}});assert.equal(a.run('activeArmy().name'),'Silver <Guard>');assert(!a.get('army-roster').querySelector('guard'));
await a.get('endturn').onclick();assert.equal(a.get('endturn').textContent,'Cancel ready');assert.equal(a.run('state.turn'),0);await b.run('pollWorld()');await b.get('endturn').onclick();await a.run('pollWorld()');assert.equal(a.run('state.turn'),1);assert.equal(b.run('state.turn'),1);assert.equal(a.get('endturn').disabled,false);
// A fresh device can recover an existing kingdom without supplying a new kingdom name.
const session=a.run('({...multiplayer.session})'),c=client();c.get('multiplayer-button').onclick();c.get('world-code').value=code;c.get('kingdom-key').value=session.token;await c.get('world-form').onsubmit({preventDefault(){}});assert.equal(c.run('multiplayer.snapshot.you'),a.run('multiplayer.snapshot.you'));assert.equal(c.run('activeArmy().name'),'Silver <Guard>');assert.equal(c.get('endturn').disabled,false);
// Local saves never get replaced by a multiplayer snapshot.
assert.equal(a.storage.get('crown-conquest-v1'),localSave);a.get('leave-world').onclick();assert.equal(a.run('multiplayer.session'),null);assert.equal(a.run('state.turn'),0);assert.equal(a.run('activeArmy().troops'),90);assert.equal(a.get('online-world').hidden,true);
console.log('PASS: two DOM clients create/join/start, independent kingdoms, synced commands/seasons, safe retries, async naming, kingdom recovery and single-player isolation.');

// Save via UI, then recover from a new device with no local kingdom key.
const nativeFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{assert.equal(url,'https://auth.shauryaswebsites.com/api/me');return Response.json(options.headers.Cookie==='session=alice'?{id:'alice'}:null);};
try{
 c.transport.cookie='session=alice';await c.get('save-account-world').onclick();assert.equal(c.get('save-account-world').textContent,'Saved to account');
 const d=client();d.transport.cookie='session=alice';d.get('multiplayer-button').onclick();await d.get('my-worlds').onclick();
 const entry=d.get('account-world-list').querySelector('button');assert(entry.textContent.includes(code));await entry.onclick();
 assert.equal(d.run('multiplayer.snapshot.you'),c.run('multiplayer.snapshot.you'));assert.equal(d.run('multiplayer.session.token'),undefined);assert.equal(d.run('activeArmy().name'),'Silver <Guard>');
 await d.run('renameArmy(activeArmy().id,"Account Guard")');assert.equal(d.run('activeArmy().name'),'Account Guard');
 assert.equal(c.storage.has('conquest-world-session'),false);assert.equal(d.storage.has('conquest-world-attempt'),false);
 d.run("window.dispatchEvent(new CustomEvent('shaurya:auth-changed',{detail:{user:{id:'alice'}}}))");
 d.transport.cookie=null;d.run("window.dispatchEvent(new CustomEvent('shaurya:auth-changed',{detail:{user:null}}))");assert.equal(d.run('multiplayer.session'),null);assert.equal(d.get('online-world').hidden,true);
 const e=client();e.transport.cookie='session=alice';e.get('multiplayer-button').onclick();e.get('kingdom-name').value='Account Crown';await e.get('create-world').onclick();assert.equal(e.run('multiplayer.session.account'),true);assert.equal(e.run('multiplayer.snapshot.accountSaved'),true);assert.equal(e.run('multiplayer.session.token'),undefined);assert.equal(e.storage.has('conquest-world-session'),false);
 // Reload on the same device has no remembered multiplayer identity.
 const reloaded=client(e.storage);assert.equal(reloaded.run('multiplayer.session'),null);
 // Old device saves are offered only as an explicit one-time account migration.
 const oldStorage=new Map([['conquest-world-session',JSON.stringify(session)],['conquest-play-mode','online']]);const legacy=client(oldStorage);assert.equal(legacy.run('multiplayer.session'),null);legacy.transport.cookie='session=alice';legacy.get('multiplayer-button').onclick();await legacy.get('resume-world').onclick();assert.equal(legacy.run('multiplayer.session.account'),true);assert.equal(oldStorage.has('conquest-world-session'),false);
 console.log('PASS: automatic account attachment, no device identity on reload, logout isolation and explicit legacy migration.');
 console.log('PASS: save-to-account UI, My worlds list, fresh-device resume without kingdom key, and authenticated commands.');
}finally{globalThis.fetch=nativeFetch;}
