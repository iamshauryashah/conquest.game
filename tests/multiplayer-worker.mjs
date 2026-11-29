import {worker,makeEnvironment} from './worker-harness.mjs';
const env=makeEnvironment();
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,options)=>worker.fetch(new Request(url,options),env);
try{await import('./multiplayer-http.mjs');}finally{globalThis.fetch=nativeFetch;}
