// Test-only Cloudflare adapter: executes the real Worker fetch handlers against real SQLite.
// No app code or production bindings are substituted in a deployment.
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/worker.mjs',import.meta.url),'utf8');
const engineURL=new URL('../src/engine.mjs',import.meta.url).href;
const executable=source.replace("import { DurableObject } from 'cloudflare:workers';",'class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env;} }').replace("'./engine.mjs'",JSON.stringify(engineURL));
export const {default:worker,ConquestWorld}=await import('data:text/javascript;base64,'+Buffer.from(executable).toString('base64'));
export function makeEnvironment(){
 const databases=new Map();
 return {ASSETS:{fetch:async()=>new Response('static asset')},WORLDS:{idFromName:code=>code,get(code){
  if(!databases.has(code))databases.set(code,new DatabaseSync(':memory:'));
  const db=databases.get(code),storage={sql:{exec(sql,...args){const statement=db.prepare(sql);if(/^SELECT\b/i.test(sql))return{toArray:()=>statement.all(...args)};statement.run(...args);return{toArray:()=>[]};}},transactionSync(fn){db.exec('BEGIN');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}};
  // Recreate the DO for every fetch: persistence cannot accidentally depend on instance fields.
  return{fetch:request=>new ConquestWorld({storage},{}).fetch(request)};
 }}};
}
