'use strict';
// Result presentation is local to the viewer; only the server declares a winner.
const worldResult={shown:null,winner:false,audio:null,sequence:0};
function resultCopy(snap){
 const winner=snap.players.find(p=>p.id===snap.winner),me=snap.players.find(p=>p.id===snap.you);if(!winner||!me)return null;
 const won=winner.id===me.id;
 return{won,winner,me,title:won?'The crown is yours!':'Your next campaign awaits.',message:won?`Congratulations, ${me.name}! You have led your kingdom to victory.`:`${winner.name} has won the imperial crown.`,encouragement:won?'Your strategy, courage and perseverance have earned their place in the royal chronicle.':`Hold your banner high, ${me.name}. Every campaign brings new lessons. Rally your armies and try for the crown again.`};
}
function stopWorldAudio(){
 worldResult.sequence++;const audio=worldResult.audio;worldResult.audio=null;
 if(audio&&audio.state!=='closed')try{Promise.resolve(audio.close()).catch(()=>{});}catch{}
 if($('result-mute'))$('result-mute').hidden=true;
}
function dismissWorldResult(){stopWorldAudio();const dialog=$('world-result');if(dialog?.hasAttribute('open'))dialog.close();}
function resetWorldResult(){dismissWorldResult();worldResult.shown=null;worldResult.winner=false;}
async function playWorldFanfare(){
 if(!worldResult.winner||!$('world-result').hasAttribute('open'))return false;
 const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return false;
 stopWorldAudio();const sequence=worldResult.sequence;
 try{
  const audio=new Audio();worldResult.audio=audio;if(audio.state==='suspended')await audio.resume();
  if(sequence!==worldResult.sequence||audio.state!=='running'||!$('world-result').hasAttribute('open')){if(audio.state!=='closed')await audio.close();return false;}
  const notes=[[0,523.25,.16],[.19,659.25,.16],[.38,783.99,.28],[.73,1046.5,.4],[1.22,783.99,.18],[1.46,1046.5,.24],[1.8,1046.5,1.1],[1.8,659.25,1.1],[1.8,783.99,1.1]];
  const start=audio.currentTime+.04;
  for(const [delay,frequency,duration]of notes){const oscillator=audio.createOscillator(),gain=audio.createGain(),time=start+delay;oscillator.type='triangle';oscillator.frequency.value=frequency;gain.gain.setValueAtTime(.0001,time);gain.gain.exponentialRampToValueAtTime(.055,time+.025);gain.gain.exponentialRampToValueAtTime(.0001,time+duration);oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(time);oscillator.stop(time+duration+.03);}
  $('result-mute').hidden=false;
  setTimeout(()=>{if(worldResult.audio===audio)stopWorldAudio();},3200);return true;
 }catch{if(sequence===worldResult.sequence)stopWorldAudio();return false;}
}
function renderWorldResult(snap){
 if(snap.phase!=='finished'||!snap.winner)return;
 const copy=resultCopy(snap);if(!copy)return;
 const key=snap.code+':'+snap.winner,dialog=$('world-result');
 if(worldResult.shown===key){if($('result-play-again'))$('result-play-again').disabled=multiplayer.busy||!!multiplayer.pending;return;}
 stopWorldAudio();worldResult.shown=key;worldResult.winner=copy.won;
 if($('modal').hasAttribute('open'))$('modal').close();
 const particles=Array.from({length:copy.won?42:16},(_,i)=>`<span class="result-particle" style="--left:${(i*37+11)%100}%;--delay:${-(i%9)*.6}s;--duration:${copy.won?4+i%4:10+i%5}s;--drift:${(i%2?1:-1)*(25+i%5*12)}px;--color:${['#e6c56c','#a5c29a','#fff0b5','#d8a87a'][i%4]}">${copy.won?'':'✧'}</span>`).join('');
 dialog.setAttribute('data-outcome',copy.won?'win':'consolation');
 dialog.innerHTML=`<button type="button" id="result-close" class="result-close" aria-label="Close campaign results">×</button><div class="result-effects" aria-hidden="true">${particles}</div><div class="result-glow" aria-hidden="true"></div><section class="result-content"><span class="eyebrow">${copy.won?'IMPERIAL VICTORY':'A CROWN CLAIMED. ANOTHER STORY TO WRITE.'}</span><div class="result-emblem" aria-hidden="true">${copy.won?'♛':'⚑'}</div><h1 id="result-title">${copy.title}</h1><p id="result-message" class="result-message">${escapeHTML(copy.message)}</p><p id="result-encouragement">${escapeHTML(copy.encouragement)}</p><p class="result-score">${escapeHTML(copy.me.name)} · ${copy.me.lands} provinces · ${copy.me.troops} troops</p><div class="result-actions"><button type="button" id="result-play-again" class="primary" ${multiplayer.busy||multiplayer.pending?'disabled':''}>Play again</button><button type="button" id="result-view-map" autofocus>View final map</button></div>${copy.won?'<div class="result-sound"><button type="button" id="result-fanfare">Play fanfare ♫</button><button type="button" id="result-mute" hidden>Stop sound</button></div>':''}</section>`;
 $('result-close').onclick=dismissWorldResult;$('result-view-map').onclick=dismissWorldResult;
 $('result-play-again').onclick=()=>{if(multiplayer.busy||multiplayer.pending)return;dismissWorldResult();openMultiplayer();};
 if(copy.won){$('result-fanfare').onclick=playWorldFanfare;$('result-mute').onclick=stopWorldAudio;}
 dialog.showModal();$('result-view-map').focus();if(copy.won)void playWorldFanfare();
}
$('world-result').addEventListener('close',stopWorldAudio);$('world-result').addEventListener('cancel',stopWorldAudio);
if(multiplayer.snapshot)renderWorldResult(multiplayer.snapshot);
