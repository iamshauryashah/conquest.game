'use strict';
// Naming rules shared by solo campaigns, multiplayer validation and the settings UI.
globalThis.ConquestNaming=Object.freeze((()=>{
 const styles=Object.freeze({standard:'Army 1',ordinal:'1st Army',shock:'1st Shock Army',reserve:'1st Reserve Army',guards:'1st Guards Army'});
 const valid=value=>typeof value==='string'&&Object.hasOwn(styles,value);
 function ordinal(n){const mod=n%100;return n+(mod>=11&&mod<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th'));}
 function format(n,style){return style==='standard'?`Army ${n}`:`${ordinal(n)} ${style==='shock'?'Shock ':style==='reserve'?'Reserve ':style==='guards'?'Guards ':''}Army`;}
 function automatic(a){return a.autoName!==false&&(a.autoName===true||a.name==='Royal Army'||/^Army [1-9]\d*$/.test(a.name)||/^[1-9]\d*(st|nd|rd|th) (Shock |Reserve |Guards )?Army$/.test(a.name));}
 function next(armies,style='standard'){if(!valid(style))style='standard';const used=new Set(armies.map(a=>a.name));let n=1;while(used.has(format(n,style)))n++;return format(n,style);}
 function apply(armies,style){
  if(!valid(style))return false;
  const automaticArmies=armies.filter(automatic),used=armies.filter(a=>!automatic(a));
  for(const a of automaticArmies){a.name=next(used,style);a.autoName=true;used.push(a);}return true;
 }
 return{styles,valid,ordinal,format,automatic,next,apply};
})());
