import { pageAccess } from './page-access.mjs';
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { createWorld,joinWorld,applyAction,publicState,GameError } from './engine.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// A fresh campaign requested by the owner; only this verified login can provision it.
const assignedWorld={code:'BTLR7XQ9',avatar:'thegoodshaurya',name:'The Battle'};
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(n=>n.toString(16).padStart(2,'0')).join('');
async function body(request){const reader=request.body?.getReader();if(!reader)return{};let size=0,chunks=[];while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new GameError('Order too large.',413);}chunks.push(value);}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw new GameError('Invalid JSON.');}}
export class ConquestWorld extends DurableObject {
 constructor(ctx,env){super(ctx,env);ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS campaign (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');}
 read(){const rows=this.ctx.storage.sql.exec('SELECT data FROM campaign WHERE id=1').toArray();return rows.length?JSON.parse(rows[0].data):null;}
 write(w){this.ctx.storage.transactionSync(()=>this.ctx.storage.sql.exec('INSERT INTO campaign (id,data) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',JSON.stringify(w)));}
 async fetch(request){
  try{
   const url=new URL(request.url),code=url.pathname.split('/')[3],kind=url.pathname.split('/')[4]||'state';
   const input=request.method==='POST'?await body(request):{};
   const account=request.headers.get('X-Verified-Account');
   if(url.pathname==='/internal/account-worlds'){
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS saved_worlds (code TEXT PRIMARY KEY, name TEXT NOT NULL)');
    if(request.method==='POST'){if(!/^[A-HJ-NP-Z2-9]{8}$/.test(input.code)||typeof input.name!=='string')throw new GameError('Invalid saved world.');this.ctx.storage.sql.exec('INSERT INTO saved_worlds(code,name) VALUES (?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name',input.code,input.name);}
    return json({worlds:this.ctx.storage.sql.exec('SELECT code,name FROM saved_worlds ORDER BY code').toArray()});
   }
   if(!account)throw new GameError('Log in to play multiplayer.',401);
   let w=this.read();
   if(kind==='create'){
    if(w){const existing=w.players.find(p=>p.accountId===account);if(!existing||existing.id!==w.host)throw new GameError('World already exists.',409);return json(publicState(w,existing.id));}
    w=createWorld(code,input.mode,input.playerCount);const p=joinWorld(w,input.name,account);this.write(w);return json(publicState(w,p.id),201);
   }
   if(!w)throw new GameError('World not found. Ask the host for an invitation.',404);
   if(kind==='join'){const p=joinWorld(w,input.name,account);this.write(w);return json(publicState(w,p.id));}
   const p=w.players.find(p=>p.accountId===account);if(!p)throw new GameError('This account has no kingdom in this world.',403);
   if(request.method==='GET'){
    if(request.headers.get('If-None-Match')===String(w.revision))return new Response(null,{status:304,headers:{'Cache-Control':'no-store'}});
    return json(publicState(w,p.id));
   }
   if(kind!=='action')throw new GameError('Endpoint not found.',404);
   if(typeof input.requestId!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(input.requestId))throw new GameError('Invalid order identifier.');
   const signature=JSON.stringify([input.action,input.args]);
   const previous=w.requests.find(r=>r.player===p.id&&r.id===input.requestId);
   if(previous){if(previous.signature!==signature)throw new GameError('Order identifier already used.',409);return json(publicState(w,p.id));}
   if(input.revision!==w.revision)return json({error:'The world changed. Review the updated map and try again.',state:publicState(w,p.id)},409);
   applyAction(w,p.id,input.action,input.args);w.revision++;w.requests.push({player:p.id,id:input.requestId,signature});w.requests=w.requests.slice(-128);this.write(w);return json(publicState(w,p.id));
  }catch(error){if(error instanceof GameError)return json({error:error.message},error.status);console.error('Multiplayer command failed',error?.stack);return json({error:'The server could not finish that order. Retry the same order.'},500);}
 }
}
// This private entrypoint receives only the verified identity supplied by the common
// login capability. It does not process cookies or call a login endpoint.
export class AuthenticatedGame extends WorkerEntrypoint {
 async fetch(request){return gameApi.fetch(request,this.env);}
}
const gameApi = {

 async fetch(request,env){
  const url=new URL(request.url);
  const denied=await pageAccess(request,env);
  if(denied)return denied;
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  if(url.pathname==='/api/health')return json({multiplayer:true,accountWorlds:true,loginOnly:true});
  const listing=url.pathname==='/api/account/worlds';
  const failure=(error,status)=>json({error},status);
  try{
   if(!listing&&!/^\/api\/worlds\/[A-HJ-NP-Z2-9]{8}(?:\/(create|join|action))?$/.test(url.pathname))return json({error:'Endpoint not found.'},404);
   const kind=url.pathname.split('/')[4];
   if(listing?request.method!=='GET':((kind&&request.method!=='POST')||(!kind&&request.method!=='GET')))return json({error:'Method not allowed.'},405);
   const userId=request.headers.get('X-Shaurya-User-Id');
   if(!userId)return failure('Verified account required.',401);
   // Hash only for compatibility with existing world ownership records. This is storage mapping, not login validation.
   const account=await digest(userId),identity={avatar:decodeURIComponent(request.headers.get('X-Shaurya-Avatar')||'').toLowerCase()};
   const index=()=>env.WORLDS.get(env.WORLDS.idFromName('account:'+account));
   // Provision the requested new campaign for the verified account, never for an invitation holder.
   if(listing&&identity.avatar===assignedWorld.avatar){
    const reserved=await env.WORLDS.get(env.WORLDS.idFromName(assignedWorld.code)).fetch(new Request('https://internal/api/worlds/'+assignedWorld.code+'/create',{method:'POST',headers:{'Content-Type':'application/json','X-Verified-Account':account},body:JSON.stringify({name:assignedWorld.name})}));
    if(!reserved.ok)throw new GameError('Your assigned campaign could not be opened. Please contact the site owner.',409);
    await index().fetch(new Request('https://internal/internal/account-worlds',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:assignedWorld.code,name:assignedWorld.name})}));
   }
   if(!listing&&url.pathname.split('/')[3]===assignedWorld.code&&kind==='create')throw new GameError('This campaign is reserved for its assigned account.',403);
   if(listing){
    const response=await index().fetch(new Request('https://internal/internal/account-worlds'));
    const headers=new Headers(response.headers);
    return new Response(response.body,{status:response.status,headers});
   }
   const headers=new Headers(request.headers);headers.delete('X-Verified-Account');if(account)headers.set('X-Verified-Account',account);
   const forwarded=new Request(request,{headers});
   const code=url.pathname.split('/')[3];const response=await env.WORLDS.get(env.WORLDS.idFromName(code)).fetch(forwarded);
   if(['create','join'].includes(kind)&&response.ok){const result=await response.clone().json();const saved={code:result.code,name:result.players.find(p=>p.id===result.you).name};await index().fetch(new Request('https://internal/internal/account-worlds',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(saved)}));return response;}
   return response;
  }catch(error){if(error instanceof GameError)return failure(error.message,error.status);return failure('Multiplayer is temporarily unavailable. Your last order can be retried.',503);}
 }
};

// Public assets remain available to everyone. Client-supplied identity headers cannot
// enter the private application API, even if the caller also sends a valid cookie.
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path==='/api/health')return json({multiplayer:true,accountWorlds:true,loginOnly:true,commonLogin:true});
  if(path.startsWith('/api/'))return json({error:'Use the shared account service to access multiplayer.'},401);
  return env.ASSETS.fetch(request);
 }
};
