'use strict';
// Keep reserves in saved state while using the current frontier for actual defense.
globalThis.ConquestGarrisons=Object.freeze({
  border(provinces,map,id){
    return map[id].neighbors.some(n=>provinces[n].owner!==provinces[id].owner);
  },
  strength(provinces,map,id){
    const troops=provinces[id].garrison;
    return this.border(provinces,map,id)?troops:Math.min(5,troops);
  }
});
