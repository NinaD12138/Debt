// The live game, keyword practice, and recorded games share the same scene player.
const params = new URLSearchParams(location.search);
export const replayPath = params.get('replay');
export const mock = !replayPath && params.get('mock') === '1';
export const offline = Boolean(replayPath || mock);
const turns = [];
const rules = offline ? window.MockAI.RULES : await fetch('/api/rules')
  .then(r => r.ok ? r.json() : window.MockAI.RULES).catch(() => window.MockAI.RULES);

export function newVisit() {
  return {stage:1, turn:0, stageTurn:0, trust:rules.stage1.initialTrust, fear:0, warned:false, ending:null, history:[]};
}
export async function getTurn(state, text, signal) {
  if (mock) return {response:await window.MockAI.turn(state,text)};
  const http = await fetch('/api/turn',{
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({state,text}), signal
  });
  if (!http.ok) throw new Error('Turn service returned '+http.status);
  return {response:await http.json(), reason:http.headers.get('X-Debt-Dialogue-Status')};
}
export async function loadReplay() {
  const url = new URL(replayPath, location.href);
  if (url.origin !== location.origin) throw new Error('Use a local replay file.');
  const res = await fetch(url);
  if (!res.ok) throw new Error('Replay file unavailable.');
  const data = await res.json();
  if (!Array.isArray(data.turns) || !data.turns.length) throw new Error('Empty replay.');
  for (const t of data.turns) {
    if (!t || ![1,2].includes(t.state?.stage) || typeof t.text !== 'string' || typeof t.line !== 'string' ||
        !['calm','suspicious','angry','scared'].includes(t.emotion) || !Array.isArray(t.events) ||
        ![null,undefined,'paid','police','slammed','kicked','fight'].includes(t.ending)) throw new Error('Invalid replay turn.');
  }
  return data.turns;
}
// Older recordings reset their turn counter by act and store pressure in place of fear.
// Replay the recorded events without sending legacy states to the live judge.
export function replayTurn(before, entry) {
  return {...entry, state:{...entry.state, ending:entry.ending ?? null,
    history:[...before.history,{who:'player',text:entry.text},{who:'npc',text:entry.line}].slice(-20)}};
}
export function showMeter(state) {
  const meter=document.getElementById('meter');
  const legacy=Number.isFinite(state.pressure) && !Number.isFinite(state.trust);
  const first=state.stage===1;
  const label=legacy?'Pressure':first?'Trust':'Fear';
  const value=legacy?state.pressure:first?state.trust:state.fear;
  const goal=legacy?100:first?rules.stage1.openAt:rules.stage2.payAt;
  meter.hidden=!Number.isFinite(value);
  document.getElementById('meter-value').textContent=label+' '+value+(legacy?'':' / '+goal);
  const warning=document.getElementById('warning');
  warning.textContent=first?'Police warning':'Last warning';
  warning.hidden=state.warned!==true;
  const bar=meter.querySelector('progress');bar.max=goal;bar.value=value;
}
export function logTurn(text,response) {
  const {history,...snapshot}=response.state;
  turns.push({text,score:response.score??null,line:response.line,emotion:response.emotion,events:response.events,
    ending:response.ending??null,void:Boolean(response.void),state:snapshot});
  document.getElementById('debug-state').textContent=JSON.stringify(snapshot,null,2)+'\n'+turns.map((t,i)=>
    (i+1)+'. '+t.text+' → '+(t.void?'void':t.score??'recorded')).join('\n');
}
document.addEventListener('keydown',e=>{
  if(e.code==='Backquote' && !e.isComposing && !e.target.closest('input,textarea,[contenteditable=true]')){
    const box=document.getElementById('debug');box.hidden=!box.hidden;
  }
});
document.getElementById('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({source:mock?'mock':replayPath?'replay':'human',turns},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='debt-replay.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
