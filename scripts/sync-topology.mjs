import fs from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({});vm.runInContext(fs.readFileSync('dist/world.js','utf8')+';this.data=WORLD_MAP;',context);
fs.writeFileSync('src/topology.json',JSON.stringify(context.data.provinces.map(({id,name,terrain,x,y,neighbors,owner})=>({id,name,terrain,x,y,neighbors,owner}))));
