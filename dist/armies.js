'use strict';
const ARMY_MOVES = 3;
const ARMY_COLORS = ['#63c9bc','#eea15f','#9db5ff','#e985ac','#d3c960','#ae94dc','#83ca78','#e67765','#71bbdf','#dba9d7','#b9c792','#dbc19f'];
function colorForIndex(index) {
  if (index < ARMY_COLORS.length) return ARMY_COLORS[index];
  const hue = (index * 137.508) % 360, saturation = .62, lightness = .65;
  const a = saturation * Math.min(lightness, 1-lightness);
  return '#' + [0,8,4].map(n => { const k=(n+hue/30)%12; return Math.round(255*(lightness-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0'); }).join('');
}
function armyColor(army) { return /^#[0-9a-f]{6}$/i.test(army?.color || '') ? army.color : colorForIndex(Math.max(0,(army?.id || 1)-1)); }
function armyStrengthOutline(troops) {
  return troops>500?'#000000':troops>300?'#e53935':troops>100?'#fdd835':troops>50?'#43a047':null;
}
function nextArmyColor(id) {
  const used = new Set(state.armies.filter(a=>/^#[0-9a-f]{6}$/i.test(a.color || '')).map(a=>a.color.toLowerCase()));
  let index = Math.max(0,id-1), color = colorForIndex(index);
  while (used.has(color.toLowerCase())) color = colorForIndex(++index);
  return color;
}
function ensureArmyColors() {
  for (const army of state.armies) if (!/^#[0-9a-f]{6}$/i.test(army.color || '')) army.color = nextArmyColor(army.id);
}
function escapeHTML(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function renameArmy(id, value) {
  const army = state.armies.find(a => a.id === id);
  if (!army || typeof value !== 'string') return false;
  const name = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name || Array.from(name).length > 40) return false;
  const previous = army.name;
  army.name = name; army.autoName = false;
  if (previous !== name) log(`${previous} is now known as ${name}.`);
  render(); toast(`${name} is ready for your orders.`); return true;
}
function openRenameArmy(id) {
  const army = state.armies.find(a => a.id === id); if (!army) return;
  showModal('<span class="eyebrow">YOUR BANNER, YOUR NAME</span><h2>Name your army</h2><form id="rename-army-form"><label class="splitlabel" for="army-name">Army name</label><input id="army-name" type="text" maxlength="80" autocomplete="off" aria-describedby="army-name-hint army-name-error" required><p id="army-name-hint">1–40 characters</p><p id="army-name-error" role="alert"></p><div class="rename-actions"><button type="button" id="cancel-rename">Cancel</button><button type="submit" class="primary">Save name</button></div></form>');
  $('army-name').value = army.name;
  $('rename-army-form').onsubmit = async event => {
    event.preventDefault();
    if (await renameArmy(id, $('army-name').value)) $('modal').close();
    else { $('army-name-error').textContent = 'Enter a name between 1 and 40 characters.'; $('army-name').focus(); }
  };
  $('cancel-rename').onclick = () => $('modal').close();
  $('army-name').focus(); $('army-name').select();
}
// Display numbers belong to this player's roster; IDs remain stable for orders and saves.
function nextArmyName(armies = state.armies) {
  return ConquestNaming.next(armies,state.armyNameStyle||'standard');
}
function setArmyNamingStyle(style) {
  if(!ConquestNaming.valid(style))return false;
  state.armyNameStyle=style;ConquestNaming.apply(state.armies,style);render();return true;
}
function setArmyColor(id, color) {
  const army = state.armies.find(a => a.id === id);
  if (!army || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return false;
  army.color = color.toLowerCase(); render(); return true;
}
function openArmyColor(id) {
  const army = state.armies.find(a => a.id === id); if (!army) return;
  showModal(`<h2>Army color</h2><form id="army-color-form"><label class="splitlabel" for="army-color">${escapeHTML(army.name)}</label><input id="army-color" type="color" value="${armyColor(army)}"><p id="army-color-error" role="alert"></p><button type="submit" class="primary">Save color</button></form>`);
  $('army-color-form').onsubmit = async event => {
    event.preventDefault();
    if (await setArmyColor(id, $('army-color').value)) $('modal').close();
    else $('army-color-error').textContent = 'Could not save this color. Try again.';
  };
}
function provinceGarrison(i){return state.serverGarrisons?state.provinces[i].garrison:ConquestGarrisons.strength(state.provinces,geometry,i);}
function reinforceGarrison(province=selected){const p=state.provinces[province];if(p?.owner!=='player'||state.gold<50||p.garrison>=250||!ConquestGarrisons.border(state.provinces,geometry,province))return false;state.gold-=50;p.garrison=Math.min(250,p.garrison+25);log(`Garrison reinforced at ${geometry[province].name}.`);render();return true;}
function totalTroops() { return state.armies.reduce((sum, a) => sum + a.troops, 0); }
function activeArmy() { return state.armies.find(a => a.id === state.activeArmyId) || null; }
function armiesAt(province) { return state.armies.filter(a => a.province === province && a.troops > 0); }
function tidyArmies() {
  state.armies = state.armies.filter(a => a.troops > 0);
  if (!activeArmy()) state.activeArmyId = state.armies[0]?.id ?? null;
}
// Losses are shared proportionally; rounding never creates or destroys extra troops.
function armyLosses(armies, amount) {
  const total = armies.reduce((sum, a) => sum + a.troops, 0);
  const loss = Math.min(total, Math.max(0, Math.floor(amount)));
  let remainder = loss;
  const shares = armies.map(a => Math.floor(loss * a.troops / Math.max(1, total)));
  armies.forEach((a, i) => { a.troops -= shares[i]; remainder -= shares[i]; });
  for (const a of armies) { if (!remainder) break; if (a.troops > 0) { a.troops--; remainder--; } }
  tidyArmies(); return loss;
}
// Friendly provinces may be crossed. A hostile province is an endpoint, never a shortcut.
function armyRoutes(army, limit = army?.moves ?? 0) {
  const routes = new Map();
  if (!army || army.troops <= 0 || state.provinces[army.province]?.owner !== 'player') return routes;
  routes.set(army.province, [army.province]);
  const queue = [army.province];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head], path = routes.get(current);
    if (path.length - 1 >= limit || state.provinces[current].owner !== 'player') continue;
    for (const neighbor of geometry[current].neighbors) {
      if (routes.has(neighbor)) continue;
      routes.set(neighbor, [...path, neighbor]);
      if (state.provinces[neighbor].owner === 'player') queue.push(neighbor);
    }
  }
  return routes;
}
function marchOrder(target, army = activeArmy()) {
  if (!army) return { ok: false, reason: 'Raise an army in one of your provinces to issue orders.' };
  if (army.province === target) return { ok: false, reason: `${army.name} is already stationed here.` };
  if (army.moves <= 0) return { ok: false, reason: `${army.name} has no moves left. End the season to restore its 3 moves.` };
  const path = armyRoutes(army).get(target);
  if (!path) return { ok: false, reason: 'Out of range. March through your own provinces; hostile lands must be captured one at a time.' };
  const steps = path.length - 1, attack = state.provinces[target].owner !== 'player', food = Math.ceil((steps * 3 + (attack ? 12 : 0)) * (typeof multiplayer !== 'undefined' && multiplayer.snapshot?.strategy ? ConquestResearch.logisticsFactor(multiplayer.snapshot.strategy.tech.logistics) : 1));
  if (attack && army.troops < 10) return { ok: false, reason: 'This army needs at least 10 troops to attack.' };
  prepareLocalSupply();
  if (selectedSupply(army).stock < food) return { ok: false, reason: `This order needs ${food} food. This army must draw it from its connected friendly land. Wait for a local harvest or reconnect the pocket.` };
  return { ok: true, path, steps, attack, food };
}
function chooseArmy(id) {
  if (!state.armies.some(a => a.id === id)) return;
  state.activeArmyId = id; render();
}
function locateArmy(id) {
  const a = state.armies.find(a => a.id === id); if (!a) return;
  locatedArmyId = id; state.activeArmyId = id; selected = a.province; zoom = HOME_ZOOM;
  camera = { x: geometry[selected].x, y: geometry[selected].y }; render();
}
function raiseArmy(province = selected) {
  if (state.gold < 50 || state.provinces[province]?.owner !== 'player') return false;
  state.gold -= 50; const id = state.nextArmyId++;
  const a = { id, name: nextArmyName(), autoName:true, province, troops: 30, moves: 0, color: nextArmyColor(id) };
  state.armies.push(a); state.activeArmyId = id;
  log(`${a.name} raised at ${geometry[province].name}: 30 troops, ready next season.`);
  render(); toast(`${a.name} is gathering at ${geometry[province].name}. Ready next season.`); return true;
}
function reinforceArmy() {
  const a = activeArmy();
  if (!a || a.province !== selected || state.provinces[selected].owner !== 'player' || state.gold < 50) return false;
  state.gold -= 50; a.troops += 30;
  log(`Thirty troops reinforce ${a.name} at ${geometry[selected].name}.`);
  render(); toast(`${a.name} gained 30 troops.`); return true;
}
function splitArmy(count) {
  const a = activeArmy();
  if (!a || !Number.isInteger(count) || count < 10 || a.troops - count < 10 || state.provinces[a.province].owner !== 'player') return false;
  const id = state.nextArmyId++;
  a.troops -= count;
  const split = { id, name: nextArmyName(), autoName:true, province: a.province, troops: count, moves: a.moves, color: nextArmyColor(id) };
  state.armies.push(split); state.activeArmyId = id;
  log(`${split.name} splits from ${a.name} at ${geometry[a.province].name} with ${count} troops.`);
  render(); toast(`${split.name} formed. Both armies keep their remaining moves.`); return true;
}
function openSplitArmy() {
  const a = activeArmy(); if (!a || a.troops < 20) return;
  showModal(`<span class="eyebrow">DIVIDE YOUR FORCES</span><h2>Split ${escapeHTML(a.name)}</h2><p>Create another army at ${geometry[a.province].name}. Leave at least 10 troops in each army. Both keep ${a.moves} remaining moves this season.</p><label class="splitlabel" for="split-count">Troops in the new army</label><input id="split-count" type="number" min="10" max="${a.troops - 10}" value="${Math.floor(a.troops / 2)}" step="1"><p id="split-error" role="alert"></p><button class="primary" id="confirm-split">Create army</button>`);
  $('confirm-split').onclick = async () => { if (await splitArmy(Number($('split-count').value))) $('modal').close(); else $('split-error').textContent = 'Choose a whole number leaving at least 10 troops in each army.'; };
}
function mergeArmies() {
  const a = activeArmy(); if (!a) return false;
  const others = armiesAt(a.province).filter(b => b.id !== a.id); if (!others.length) return false;
  a.moves = Math.min(a.moves, ...others.map(b => b.moves));
  for (const b of others) { a.troops += b.troops; b.troops = 0; }
  tidyArmies(); log(`Forces combine into ${a.name} at ${geometry[a.province].name}.`); render(); return true;
}
function captureProvince(province,owner){
  const p=state.provinces[province];
  if(p.owner!==owner){p.fort=Math.max(0,(p.fort||0)-1);p.owner=owner;}
}
function march(target) {
  const a = activeArmy(), order = marchOrder(target, a);
  if (!order.ok) return false;
  if(!ConquestSupply.spend(state.provinces,geometry,'player',a.province,order.food))return false;ConquestSupply.sync(state.provinces,'player',state); a.moves -= order.steps;
  // Transit happens even if the final assault fails.
  a.province = order.path[order.path.length - 2];
  if (!order.attack) {
    a.province = target;
    log(`${a.name} marches ${order.steps} province${order.steps === 1 ? '' : 's'} to ${geometry[target].name}.`);
    toast(`${a.name} arrived. ${a.moves} moves remain.`);
  } else {
    const enemy = defense(target), strength = a.troops * (.85 + rand() * .3);
    if (strength >= enemy) {
      const loss = Math.min(a.troops - 1, Math.ceil(enemy * (.25 + rand() * .25)));
      a.troops -= loss; a.province = target;
      captureProvince(target,'player'); state.provinces[target].garrison = 20;
      log(`${a.name} captures ${geometry[target].name}. ${loss} troops lost; ${a.moves} moves remain.`);
      toast(`${geometry[target].name} is yours. ${a.name}: ${a.moves} moves left.`);
    } else {
      const loss = Math.min(a.troops, Math.ceil(a.troops * (.3 + rand() * .2)));
      a.troops -= loss; state.provinces[target].garrison = Math.max(10, state.provinces[target].garrison - Math.ceil(loss * .45));
      log(`${a.name} is repelled at ${geometry[target].name}, losing ${loss} troops.`);
      toast(`Assault failed. ${a.name} remains in ${geometry[a.province].name}.`);
    }
  }
  tidyArmies(); render(); checkEnd(); return true;
}
function localDefense(province) {
  const p = state.provinces[province], t = geometry[province].terrain;
  const factor = t === 'Mountains' ? 1.55 : t === 'Hills' ? 1.2 : t === 'Forest' ? 1.15 : 1;
  return Math.round((provinceGarrison(province)+armiesAt(province).reduce((sum,a)=>sum+a.troops,0))*factor*(1+p.fort*.3));
}
function invadeProvince(faction, target, power) {
  const p = state.provinces[target], stationed = armiesAt(target), strength = localDefense(target);
  if (strength >= power) {
    const lost = armyLosses(stationed, Math.ceil(power * .12));
    log(`${FACTIONS[faction].name} repelled at ${geometry[target].name}. ${lost} stationed troops lost.`);
    return false;
  }
  armyLosses(stationed, Math.ceil(stationed.reduce((sum, a) => sum + a.troops, 0) * .4));
  captureProvince(target,faction); p.garrison = Math.round(power * .55);
  const exits = geometry[target].neighbors.filter(n => state.provinces[n].owner === 'player').sort((a, b) => localDefense(b) - localDefense(a));
  for (const a of stationed.filter(a => a.troops > 0)) {
    if (exits.length) { a.province = exits[0]; a.moves = 0; log(`${a.name} retreats to ${geometry[a.province].name}; it must regroup until next season.`); }
    else { log(`${a.name} is surrounded and lost at ${geometry[target].name}.`); a.troops = 0; }
  }
  tidyArmies(); log(`${FACTIONS[faction].name} seized ${geometry[target].name}.`); return true;
}
function renderArmies() {
  const style=ConquestNaming.valid(state.armyNameStyle)?state.armyNameStyle:'standard';
  $('army-name-style').innerHTML=Object.entries(ConquestNaming.styles).map(([key,label])=>`<option value="${key}" ${style===key?'selected':''}>${label}</option>`).join('');
  $('army-name-style').onchange=()=>setArmyNamingStyle($('army-name-style').value);
  const roster = $('army-roster'); roster.innerHTML = '';
  $('army-count').textContent = `${state.armies.length} ${state.armies.length === 1 ? 'army' : 'armies'} · ${totalTroops()} troops`;
  if (!state.armies.length) roster.innerHTML = '<p class="empty-armies">Select an owned province and raise an army.</p>';
  for (const a of state.armies) {
    const row = document.createElement('div'); row.className = 'army-card' + (a.id === state.activeArmyId ? ' active' : ''); row.setAttribute('style', '--army-color:'+armyColor(a)); row.setAttribute('data-army-id',a.id);
    const select = document.createElement('button'); select.className = 'army-choice'; select.setAttribute('aria-pressed', a.id === state.activeArmyId);
    select.innerHTML = `<strong><span class="army-card-flag" aria-hidden="true">⚑</span> ${escapeHTML(a.name)}</strong><span>${geometry[a.province].name} · ${a.troops} troops</span><small>${a.moves} / ${ARMY_MOVES} moves left</small>`;
    if(a.units)select.innerHTML+=`<small>Morale ${a.morale} · Fatigue ${a.fatigue} · ${escapeHTML(a.formation)}</small>`;
    select.onclick = () => chooseArmy(a.id);
    const locate = document.createElement('button'); locate.className = 'army-locate'; locate.textContent = 'Locate'; locate.setAttribute('aria-label', `Locate ${a.name}`); locate.onclick = () => locateArmy(a.id);
    const rename = document.createElement('button'); rename.className = 'army-rename'; rename.textContent = 'Rename'; rename.setAttribute('aria-label', `Rename ${a.name}`); rename.onclick = () => openRenameArmy(a.id);
    const color = document.createElement('button'); color.className = 'army-color-button'; color.textContent = 'Color'; color.setAttribute('aria-label', `Choose color for ${a.name}`); color.onclick = () => openArmyColor(a.id);
    const tools = document.createElement('div'); tools.className = 'army-card-tools'; tools.append(locate, rename, color);
    row.append(select, tools); roster.append(row);
  }
  const a = activeArmy();
  $('army-instruction').textContent = a ? `${a.name} selected · ${geometry[a.province].name} · ${a.moves} moves left. Choose a highlighted province to march.` : 'Choose where to raise your first army on the map.';
  $('army-instruction').setAttribute('style',a?'--army-color:'+armyColor(a):'');
  $('split-army').disabled = !a || a.troops < 20;
  $('merge-armies').disabled = !a || armiesAt(a.province).length < 2;
}
function renderArmyMap() {
  const m = $('map');
  let layer = $('army-map-layer');
  if (!document.getElementById('army-map-layer')) layer = svg('g', { id: 'army-map-layer' });
  layer.innerHTML = '';
  const a = activeArmy(), routes = armyRoutes(a);
  for (const p of geometry) {
    const el = $('region-' + p.id), reachable = p.id !== a?.province && routes.has(p.id);
    el.classList.toggle('reachable', reachable); el.classList.toggle('attackable', reachable && state.provinces[p.id].owner !== 'player');
  }
  const order = marchOrder(selected, a);
  if (order.ok) svg('path', { d: order.path.map((id, i) => `${i ? 'L' : 'M'}${geometry[id].x},${geometry[id].y}`).join(' '), class: 'march-route deco',style:'--army-color:'+armyColor(a) }, layer);
  const groups = new Map();
  for (const army of state.armies) { if (!groups.has(army.province)) groups.set(army.province, []); groups.get(army.province).push(army); }
  for (const [province, list] of groups) {
    const p = geometry[province];
    $('label-'+province).setAttribute('y',p.y-64-Math.floor((list.length-1)/4)*39);
    list.forEach((army,index) => {
      const row=Math.floor(index/4), rowSize=Math.min(4,list.length-row*4);
      const x=p.x+(index%4-(rowSize-1)/2)*32, y=p.y-29-row*39;
      const focused=army.id===a?.id;
      const g=svg('g',{class:'army-marker'+(focused?' focused':''),role:'button',tabindex:0,'aria-label':`Select ${army.name} at ${p.name}, ${army.troops} troops`,style:'--army-color:'+armyColor(army),'data-army-id':army.id},layer);
      const title=svg('title',{},g);title.textContent=`${army.name}: ${army.troops} troops, ${army.moves} moves`;
      const strengthOutline=armyStrengthOutline(army.troops);
      svg('circle',{cx:x,cy:y,r:13,class:'army-token',...(strengthOutline?{style:`stroke:${strengthOutline};stroke-width:3.5`}:{})},g);
      const flag=svg('text',{x,y:y+6,class:'army-symbol'},g);flag.textContent='⚑';
      const count=svg('text',{x,y:y-19,class:'army-strength'},g);count.textContent=army.troops;
      const activate=()=>{if(!suppressClick)chooseArmy(army.id);};
      g.addEventListener('click',activate);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}});
    });
  }
}
