import { DurableObject } from 'cloudflare:workers';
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
    w=createWorld(code);const p=joinWorld(w,input.name,account);this.write(w);return json(publicState(w,p.id),201);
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
// Only the fixed central identity service may establish an account identity.
async function accountIdentity(request,env){
 const cookie=request.headers.get('Cookie');if(!cookie)throw new GameError('Log in to access your saved worlds.',401);
 let response;try{const send=env.AUTH?env.AUTH.fetch.bind(env.AUTH):fetch;response=await send('https://auth.shauryaswebsites.com/api/me',{headers:{Cookie:cookie},redirect:'error',signal:AbortSignal.timeout(8000)});}catch{throw new GameError('Login service unavailable. Try again shortly.',503);}
 if(!response.ok)throw new GameError('Login service unavailable. Try again shortly.',503);
 const user=await response.json();if(!user||typeof user.id!=='string'||!user.id)throw new GameError('Log in to access your saved worlds.',401);
 return {id:await digest(user.id),avatar:typeof user.avatarName==='string'?user.avatarName.toLowerCase():''};
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  if(url.pathname==='/api/health')return json({multiplayer:true,accountWorlds:true,loginOnly:true});
  const origin=request.headers.get('Origin');
  const listing=url.pathname==='/api/account/worlds';
  // Shared account widget can read only the signed-in user's world list
  // from first-party Shaurya's Websites sites. Mutations stay same-origin.
  const accountOrigin=(()=>{if(!origin)return null;try{
    const parsed=new URL(origin);
    return parsed.protocol==='https:'&&!parsed.port&&
      ['shauryaswebsites.com','shauryaswebsite.com'].some(domain=>parsed.hostname===domain||parsed.hostname.endsWith('.'+domain))
      ? parsed.origin:null;
  }catch{return null;}})();
  const accountCors=listing&&accountOrigin
    ? {'Access-Control-Allow-Origin':accountOrigin,'Access-Control-Allow-Credentials':'true','Vary':'Origin'}
    : {};
  const failure=(error,status)=>{const response=json({error},status);for(const [key,value] of Object.entries(accountCors))response.headers.set(key,value);return response;};
  if(origin&&origin!==url.origin&&(!listing||!accountOrigin))return json({error:'Use the game website to issue orders.'},403);
  try{
   if(!listing&&!/^\/api\/worlds\/[A-HJ-NP-Z2-9]{8}(?:\/(create|join|action))?$/.test(url.pathname))return json({error:'Endpoint not found.'},404);
   const kind=url.pathname.split('/')[4];
   if(listing?request.method!=='GET':((kind&&request.method!=='POST')||(!kind&&request.method!=='GET')))return json({error:'Method not allowed.'},405);
   const identity=await accountIdentity(request,env),account=identity.id;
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
    for(const [key,value] of Object.entries(accountCors))headers.set(key,value);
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
