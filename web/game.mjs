import {mountDebtIntro} from './media/A01 英文七幕序章/web/debt-intro.mjs';
import {createSettlement} from './media/I01 收款成功 · 结算收据/web/settlement.mjs';
import {createSpeechMeter} from './media/E03 门槛内说话与眨眼/web/actor-speech-time.mjs';
import {createScreen,closed,open} from './scenes.mjs';

import {newVisit, getTurn, replayPath, mock, offline, loadReplay, replayTurn, showMeter, logTurn} from './session.mjs';

const MAX_NPC_SPEECH_SECONDS = 10;
const $ = id => document.getElementById(id);
const skip = $('skip'), phase = $('phase'), status = $('status');
const idle = {calm:'E09',suspicious:'E09',angry:'E10',scared:'E11'};
const speech = {calm:'E03',suspicious:'E03',angry:'E06',scared:'E12'};
const resultTitles = {paid:'Collection successful',police:'The police were called',slammed:'The door stays shut',kicked:'He shut you out',fight:'Waking up in hospital'};
let state = newVisit();
let ready=false, muted=false, lastMood='calm', intro, skipAction;
let audioContext, masterGain, receiptSound;
const visit = window.DoorwayDialogue.createVisit($('stage'),{
  canSubmit:()=>ready && !replayPath, onSend:message=>submitTurn(message.text), dictationOnly:true,
  speechLanguage:'en-MY', npcName:'Wang Jianguo'
});
function report(text='') {status.textContent=text;}
const screen=createScreen(visit,report);

function allowInput(value) {
  ready=value;
  screen.panel?.refresh();
}
function allowSkip(label,action) {
  skip.hidden=!action;
  skipAction=action;
  if(action) skip.textContent=label;
}
skip.onclick=()=>skipAction?.();
$('restart').onclick=()=>location.reload();
function unlockAudio() {
  try {
    if(!audioContext) {
      audioContext=new AudioContext();
      masterGain=audioContext.createGain();
      masterGain.gain.value=muted?0:1;
      masterGain.connect(audioContext.destination);
    }
    if(audioContext.state==='suspended') audioContext.resume().catch(()=>{});
  } catch { /* Text and the supplied silent performances remain available. */ }
}
function updateSound() {
  screen.setMuted(muted);
  if(muted) window.speechSynthesis?.cancel();
  const movie=$('opening').querySelector('video');
  if(movie) movie.muted=muted;
  if(masterGain) masterGain.gain.value=muted?0:1;
  if(receiptSound) receiptSound.muted=muted;
  $('sound').textContent=muted?'Sound off':'Sound on';
  $('sound').setAttribute('aria-pressed',String(!muted));
}
$('sound').onclick=()=>{unlockAudio();muted=!muted;updateSound();};

function waitingPose() {
  if(state.stage===1) screen.image('C03',closed);
  else void screen.clip(idle[lastMood],{loop:true,fallback:open,silent:true});
}
async function arrive() {
  intro?.dispose();
  phase.textContent='On the landing';
  const approach=screen.clip('C05');
  allowSkip('Skip walk',()=>screen.finishClip());
  await approach;
  allowSkip('',null);
  phase.textContent=mock?'Practice · Talk your way in':replayPath?'Replay':'Talk your way in';
  showMeter(state);
  await screen.clip('C02');
  waitingPose();
  allowInput(true);
  if(replayPath) {
    try {
      for(const entry of await loadReplay()) {
        screen.panel?.addMessage({role:'player',text:entry.text});
        if(!await submitTurn(entry.text,entry) || state.ending) break;
      }
    } catch {report('The replay could not be loaded.');}
  }
}
intro=await mountDebtIntro($('opening'),{onComplete:arrive});
allowSkip('Skip prologue',arrive);
$('opening').addEventListener('click',unlockAudio,{once:true});
if(replayPath) $('stage').classList.add('replay');
document.querySelector('.debt-intro-stage').focus({preventScroll:true});

async function post(route,body,signal) {
  const res=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  if(!res.ok) {
    const detail=await res.json().catch(()=>({}));
    throw new Error(detail.error || 'HTTP '+res.status);
  }
  return res;
}
async function* streamAudio(stage,line,signal) {
  const res=await post('/api/tts/stream',{stage,text:line},signal);
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let tail='';
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done) throw new Error('Incomplete voice stream.');
      const lines=(tail+value).split('\n');
      tail=lines.pop();
      for(const record of lines) {
        if(!record.trim()) continue;
        const packet=JSON.parse(record);
        if(packet.type==='done') return;
        if(packet.type==='error') throw new Error('Streaming voice failed.');
        if(packet.type!=='pcm') continue;
        const bytes=Uint8Array.from(atob(packet.audio),char=>char.charCodeAt(0));
        const view=new DataView(bytes.buffer);
        const buffer=audioContext.createBuffer(1,bytes.length/2,48000);
        const channel=buffer.getChannelData(0);
        for(let i=0;i<channel.length;i++) channel[i]=view.getInt16(i*2,true)/32768;
        yield buffer;
      }
    }
  } finally {
    await reader.cancel().catch(()=>{});
  }
}
async function getVoice(stage,line,signal) {
  if(offline || muted || !audioContext || audioContext.state!=='running') return null;
  const stream=streamAudio(stage,line,signal);
  try {
    const first=await stream.next();
    if(!first.done) return {buffer:first.value,stream};
  } catch(error) {
    if(signal.aborted) throw error;
  }
  try {
    const res=await post('/api/tts',{stage,text:line},signal);
    const buffer=await audioContext.decodeAudioData(await res.arrayBuffer());
    signal.throwIfAborted();
    return {buffer};
  } catch(error) {
    if(signal.aborted) throw error;
    console.warn('Stage '+stage+' TTS unavailable:',error.message);
    report(window.speechSynthesis?'Using the browser voice.':'NPC voice is unavailable. Showing subtitles.');
    return null;
  }
}
async function speak({buffer,stream},id,controller) {
  const analyser=audioContext.createAnalyser();
  let output=analyser;
  if(id==='C03') {
    const filter=audioContext.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value=900;filter.Q.value=0.7;
    filter.connect(analyser);output=filter;
  }
  analyser.connect(masterGain);
  const start=audioContext.currentTime;
  const cutoff=start+MAX_NPC_SPEECH_SECONDS;
  let next=start;
  function schedule(chunk) {
    const source=audioContext.createBufferSource();
    source.buffer=chunk;
    source.connect(output);
    const done=new Promise(resolve=>{source.onended=()=>{source.disconnect();resolve();};});
    const at=Math.max(next,audioContext.currentTime);
    source.start(at,0,Math.min(chunk.duration,cutoff-at));
    next=Math.min(cutoff,at+chunk.duration);
    return done;
  }
  let finished=schedule(buffer);
  screen.rigSpeech(id,()=>audioContext.currentTime-start,createSpeechMeter(analyser));
  const timer=setTimeout(()=>controller.abort(),MAX_NPC_SPEECH_SECONDS*1000);
  try {
    if(stream) for await(const chunk of stream) {
      if(Math.max(next,audioContext.currentTime)>=cutoff) break;
      finished=schedule(chunk);
    }
  } catch(error) {
    if(!controller.signal.aborted) console.warn('Speech stream interrupted:',error.message);
  } finally {
    await finished;
    clearTimeout(timer);
    if(output!==analyser) output.disconnect();
    analyser.disconnect();
  }
}
function browserVoice(line,stage) {
  if(muted || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return null;
  const utterance=new SpeechSynthesisUtterance(line);
  window.Voice.configureUtterance(utterance,stage);
  return new Promise(resolve=>{
    const finish=()=>{clearTimeout(timer);resolve();};
    const timer=setTimeout(()=>{speechSynthesis.cancel();finish();},MAX_NPC_SPEECH_SECONDS*1000);
    utterance.onend=utterance.onerror=finish;
    speechSynthesis.speak(utterance);
  });
}
async function submitTurn(text,recorded=null) {
  if(!ready || !text) return;
  allowInput(false);
  unlockAudio();
  report();
  const act=state.stage;
  const before=state;
  const controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),15000);
  const filler=setTimeout(()=>report('Waiting for Wang Jianguo…'),700);
  try {
    const {response,reason}=recorded ? {response:replayTurn(before,recorded)} : await getTurn(before,text,controller.signal);
    clearTimeout(filler);
    report();
    if(response.void){
      logTurn(text,response);
      const messages={
        missing_key:'Dialogue is offline. Set OPENAI_API_KEY on the game server and restart it.',
        http_401:'The dialogue service rejected the API key. Check the server configuration.',
        http_429:'The dialogue service reached its rate or usage limit. Try again later.',
        timeout:'Wang’s reply timed out. Try sending your line again.'
      };
      report(messages[reason] || 'This turn did not count. Try again.');
      return true;
    }
    const id=act===1?'C03':speech[response.emotion];
    if(!id) throw new Error('Unknown emotion');
    if(!muted) void screen.prepareRig(id);
    const warning=response.events.includes('fight_warning');
    const transition=act===2 && (warning || (response.emotion==='angry' && lastMood!=='angry'))
      ? screen.clip('E04',{fallback:open}) : Promise.resolve();
    const waitForVoice=Promise.all([getVoice(act,response.line,controller.signal),transition]);
    const expired=new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true}));
    const [voice]=await Promise.race([waitForVoice,expired]);
    controller.signal.throwIfAborted();
    const browserSpeech=voice ? null : browserVoice(response.line,act);
    const performance=screen.clip(id,{loop:Boolean(voice || browserSpeech),fallback:act===1?closed:open,silent:true});
    const spoken=voice?speak(voice,id,controller):(browserSpeech ?? performance);
    screen.panel.addNPC(response.line);
    state=response.state;
    logTurn(text,response);
    if(!response.events.includes('door_open')) showMeter(state);
    clearTimeout(deadline);
    lastMood=response.emotion;
    await spoken;
    if(response.ending) {await finishGame(response.ending,act);return true;}
    if(response.events.includes('door_open')) {
      phase.textContent=replayPath?'Replay':mock?'Practice · Collect the debt':'Collect the debt';
      await screen.clip('D10');
      lastMood='calm';
      showMeter(state);
    }
    return true;
  } catch {
    report(controller.signal.aborted?'Reply timed out. This turn did not count.':'Could not complete the reply. Please try again.');
  } finally {
    clearTimeout(filler);
    clearTimeout(deadline);
    if(!state.ending){waitingPose();allowInput(true);}
  }
}

async function receipt(mood) {
  screen.enter('I01');
  const canvas=screen.drawing;
  const animation=await createSettlement(canvas,{openingMood:mood,showAmount:false});
  canvas.hidden=false;
  receiptSound=new Audio(new URL('./media/I01 收款成功 · 结算收据/web/assets/audio/collection_receipt.wav',import.meta.url));
  receiptSound.muted=muted;
  receiptSound.play().catch(()=>{});
  await new Promise(resolve=>{
    const start=performance.now();
    function draw(now) {
      const t=Math.min((now-start)/1000,animation.duration);
      animation.draw(t);
      if(t<animation.duration) requestAnimationFrame(draw);
      else resolve();
    }
    requestAnimationFrame(draw);
  });
}
async function finishGame(ending,act) {
  const mood=lastMood==='angry'?'angry':'calm';
  allowInput(false);
  report();
  phase.textContent='Visit complete';
  $('meter').hidden=true;
  try {
    if(ending==='paid') {
      await screen.clip(mood==='angry'?'E08':'E07',{fallback:open});
      await receipt(mood);
    } else if(ending==='fight') {
      await screen.clip('F01',{fallback:open});
    } else if(ending==='police') {
      await screen.clip('C07',{fallback:act===1?closed:open});
    } else {
      // The closed-door ending starts at impact. Both cuts share the E05 overlay state.
      await screen.clip('E05',{asset:ending==='slammed'?'slammed':'E05',fallback:closed});
    }
  } catch {report('The closing animation could not be displayed.');}
  $('result').querySelector('h2').textContent=resultTitles[ending];
  $('result').hidden=false;
  $('restart').focus({preventScroll:true});
}
window.addEventListener('pagehide',event=>{if(!event.persisted) visit.destroy();receiptSound?.pause();});
