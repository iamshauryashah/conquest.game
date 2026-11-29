import { DurableObject } from 'cloudflare:workers';
import { createWorld,joinWorld,applyAction,publicState,GameError } from './engine.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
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
   const token=request.headers.get('Authorization')?.replace(/^Bearer /,'')||input.token;
   if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw new GameError('A valid kingdom key is required.',401);
   const tokenHash=await digest(token);
   // No awaits from this read through the synchronous write: commands are serialized and atomic.
   let w=this.read();
   if(kind==='create'){
    if(w){const existing=w.players.find(p=>p.tokenHash===tokenHash);if(!existing||existing.id!==w.host)throw new GameError('World code already in use.',409);return json(publicState(w,existing.id));}
    w=createWorld(code);const p=joinWorld(w,input.name,tokenHash);this.write(w);return json(publicState(w,p.id),201);
   }
   if(!w)throw new GameError('World not found. Check the world code.',404);
   if(kind==='join'){const p=joinWorld(w,input.name,tokenHash);this.write(w);return json(publicState(w,p.id));}
   const p=w.players.find(p=>p.tokenHash===tokenHash);if(!p)throw new GameError('This kingdom key does not belong to this world.',401);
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
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  if(url.pathname==='/api/health')return json({multiplayer:true});
  if(!/^\/api\/worlds\/[A-HJ-NP-Z2-9]{8}(?:\/(create|join|action))?$/.test(url.pathname))return json({error:'Endpoint not found.'},404);
  const kind=url.pathname.split('/')[4];
  if((kind&&request.method!=='POST')||(!kind&&request.method!=='GET'))return json({error:'Method not allowed.'},405);
  const origin=request.headers.get('Origin');if(origin&&origin!==url.origin)return json({error:'Use the game website to issue orders.'},403);
  try{const code=url.pathname.split('/')[3];return await env.WORLDS.get(env.WORLDS.idFromName(code)).fetch(request);}catch{return json({error:'Multiplayer is temporarily unavailable. Your last order can be retried.'},503);}
 }
};
