import {createRig} from './actor-speech-rig.mjs';
import {eyelidAt, paintEyelid} from './actor-blink.mjs';

export const duration = 12;
const defaultManifest = new URL('./assets/actor-angry-idle/manifest.json', import.meta.url);
const wrap = (t, period) => ((t % period) + period) % period;

function breath(t, period, inhale, lag=0) {
  if (t<=lag) return 0;
  const phase=(t-lag)*period/(period-lag);
  return phase<=inhale
    ? (1-Math.cos(Math.PI*phase/inhale))/2
    : (1+Math.cos(Math.PI*(phase-inhale)/(period-inhale)))/2;
}

function calmPose(t, strength) {
  const phase=wrap(t,4), sample=lag=>strength*breath(phase,4,1.55,lag);
  const ribs=sample(0),shoulders=sample(.055),nod=sample(.105),hair=sample(.18);
  return {
    torso:{scaleX:1+.055*ribs,scaleY:1+.044*ribs,y:-3.6*ribs},
    collar:{scaleX:1+.026*shoulders,y:-7.2*shoulders},
    arm_l:{x:-2.7*shoulders,y:-6.5*shoulders,rotation:1.5*shoulders},
    arm_r:{x:2.5*shoulders,y:-6.9*shoulders,rotation:-1.15*shoulders},
    head_rig:{y:-8.8*nod,rotation:-.23*nod},
    moustache:{y:1.6*hair,scaleY:1-.015*hair,rotation:.18*hair}
  };
}

function angryPose(t, strength) {
  const phase=wrap(t,3), sample=lag=>strength*breath(phase,3,1.03,lag);
  const ribs=sample(0),shoulders=sample(.045),jaw=sample(.125),hair=sample(.19);
  return {
    upper_body:{rotation:-.75*ribs,x:-.7*ribs},
    torso:{scaleX:1+.072*ribs,scaleY:1+.032*ribs,y:-3.4*ribs},
    collar:{scaleX:1+.042*shoulders,y:-8.6*shoulders},
    arm_l:{x:-3.5*shoulders,y:-8*shoulders,rotation:3.1*shoulders},
    arm_r:{x:2.9*shoulders,y:-8.5*shoulders,rotation:-2.7*shoulders},
    head_rig:{x:-1.2*jaw,y:-3.2*jaw,rotation:.78*jaw,scaleX:1+.006*jaw},
    brow_l:{x:1.6*jaw,y:1.7*jaw,rotation:1.6*jaw},
    brow_r:{x:-1.2*jaw,y:1.3*jaw,rotation:-1.45*jaw},
    nose:{y:.4*jaw,scaleX:1+.013*jaw}, moustache:{rotation:.58*hair,y:-1.45*hair},
    lower_lip:{y:-1.1*jaw}
  };
}

// Each block reserves open eyes at both ends. A seed and absolute time make replay and seeking deterministic.
function jitter(block, event, seed) {
  let bits=(Math.imul(block+1,0x9e3779b1)^Math.imul(event+1,0x27d4eb2d)^seed)>>>0;
  bits=Math.imul(bits^(bits>>>16),0x85ebca6b);
  bits=Math.imul(bits^(bits>>>13),0xc2b2ae35);
  return ((bits^(bits>>>16))>>>0)/4294967296;
}
function blinkElapsed(t, angry, seed) {
  const starts=angry?[3.12,7.65,10.65]:[1.78,6.54,9.18];
  const block=Math.floor(t/duration),phase=wrap(t,duration);
  for(let i=0;i<starts.length;i++){
    const offset=block===0 && seed===0 ? 0 : (jitter(block,i,seed)-.5)*1.5;
    const elapsed=(phase-starts[i]-offset)*(angry?1.24:1);
    if(elapsed>=0 && elapsed<.30)return elapsed;
  }
  return -1;
}

export async function createAngryIdle(canvas,{manifestURL=defaultManifest,seed=0}={}) {
  const url=new URL(manifestURL,document.baseURI),response=await fetch(url);
  if(!response.ok)throw Error('无法读取待机人物清单 '+response.status);
  const spec=await response.json(),angry=spec.mood==='angry';
  const background=new Image();background.src=new URL(spec.background,url).href;
  const [rig]=await Promise.all([createRig(spec,url),background.decode()]);
  canvas.width=spec.canvas.width;canvas.height=spec.canvas.height;
  const ctx=canvas.getContext('2d');
  function draw(seconds,{layer='scene',strength=1,blink=true}={}) {
    const t=Number.isFinite(seconds)?seconds:0;
    const gain=Number.isFinite(strength)?Math.max(0,Math.min(1,strength)):1;
    const elapsed=blink?blinkElapsed(t,angry,seed|0):-1;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(layer==='scene'||layer==='background')ctx.drawImage(background,0,0);
    if(layer==='background')return;
    const pose=angry?angryPose(t,gain):calmPose(t,gain);
    const painters={};
    if(elapsed>=0){
      for(const id of ['eye_l','eye_r']){
        const closed=eyelidAt(elapsed,id==='eye_r')*gain;
        painters[id]=(c,img,node)=>paintEyelid(c,img,node,closed);
      }
    }
    rig.draw(ctx,pose,painters);
  }
  draw(0);return {draw,duration,crop:spec.crop};
}
