import {spawn} from 'node:child_process';
// Accept the standard --port/--strictPort dev-server flags used by preview tools.
const args=process.argv.slice(2);let port=Number(process.env.PORT)||4173;
for(let i=0;i<args.length;i++)if(args[i]==='--port')port=Number(args[++i]);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid development port.');
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--ip','0.0.0.0','--port',String(port),'--show-interactive-dev-session=false'],{stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('exit',code=>process.exit(code??0));
