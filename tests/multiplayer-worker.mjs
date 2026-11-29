import {worker,makeEnvironment} from './worker-harness.mjs';
const env=makeEnvironment();
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,options)=>{if(String(url)==='https://auth.shauryaswebsites.com/api/me'){const id=options.headers.Cookie;return Promise.resolve(Response.json(id?.startsWith('test-user-')?{id}:null));}return worker.fetch(new Request(url,options),env);};
try{await import('./multiplayer-http.mjs');}finally{globalThis.fetch=nativeFetch;}
