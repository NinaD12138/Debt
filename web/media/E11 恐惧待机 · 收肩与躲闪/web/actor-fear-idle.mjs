import {createRig} from './actor-speech-rig.mjs';
import {blinkDuration, eyelidAt, paintEyelid} from './actor-blink.mjs';

export const duration = 12;
const manifest = new URL('./assets/actor-fear-idle/manifest.json', import.meta.url);
const tau = 2*Math.PI;
const wrap = (t,period) => ((t%period)+period)%period;
function ease(x){
  const v=Math.max(0,Math.min(1,x));
  return v*v*(3-2*v);
}
function envelope(t,inAt,crest,release,end){
  return ease((t-inAt)/(crest-inAt))*(1-ease((t-release)/(end-release)));
}
function blinkPhase(seconds,seed){
  const block=Math.floor(seconds/duration),phase=wrap(seconds,duration);
  // The short pair shares its offset, so the second closure always follows the first.
  const offset=(i)=>{
    if(!block&&!seed)return 0;
    let x=Math.imul(block+1,0x45d9f3b)^Math.imul(i+3,0x27d4eb2d)^seed;
    x=Math.imul(x^(x>>>16),0x85ebca6b);
    return ((x>>>0)/4294967296-.5)*.6;
  };
  for(const [i,start] of [[0,1.37],[1,5.14],[1,5.46],[2,9.68]]){
    const local=(phase-start-offset(i))*1.17;
    if(local>=0&&local<blinkDuration)return local;
  }
  return -1;
}
function breathe(t,delay=0){
  const x=wrap(t,2.4);
  if(x<=delay)return 0;
  const local=(x-delay)*2.4/(2.4-delay);
  return local<.71?ease(local/.71):1-ease((local-.71)/1.69);
}
export async function createFearIdle(canvas,{manifestURL=manifest,seed=0}={}){
  const url=new URL(manifestURL,document.baseURI),response=await fetch(url);
  if(!response.ok)throw Error('无法读取恐惧待机人物清单 '+response.status);
  const spec=await response.json();
  async function loadImage(path){
    const image=new Image();image.src=new URL(path,url).href;await image.decode();return image;
  }
  const [rig,background,pupil]=await Promise.all([createRig(spec,url),loadImage(spec.background),loadImage(spec.pupil)]);
  canvas.width=spec.canvas.width;canvas.height=spec.canvas.height;
  const ctx=canvas.getContext('2d');
  const eyeBuffers=new Map();
  for(const eye of spec.nodes.filter(n=>n.id==='eye_l'||n.id==='eye_r')){
    const buffer=document.createElement('canvas');buffer.width=eye.width;buffer.height=eye.height;
    eyeBuffers.set(eye.id,buffer);
  }
  function draw(seconds,{layer='scene',strength=1,blink=true}={}){
    const time=Number.isFinite(seconds)?seconds:0,t=wrap(time,duration);
    const gain=Number.isFinite(strength)?Math.max(0,Math.min(1,strength)):1;
    const chest=gain*breathe(t),shoulder=gain*breathe(t,.07),head=gain*breathe(t,.14);
    const flinch=gain*(envelope(t,2.12,2.27,2.48,3.32)+.79*envelope(t,7.43,7.61,7.90,8.85));
    const tremor=flinch*(.8*Math.sin(tau*5.4*t)+.2*Math.sin(tau*8.1*t));
    const glance=gain*(-envelope(t,1.86,2.04,2.88,3.38)+.87*envelope(t,6.87,7.06,8.18,8.76)-.38*envelope(t,10.32,10.56,10.93,11.34));
    const gazeDown=gain*envelope(t,4.43,4.73,5.46,5.92);
    const bead=gain*envelope(t,6.99,7.43,8.12,8.80);
    const phase=blink?blinkPhase(time,seed|0):-1;
    const pose={
      upper_body:{x:3.2+1.1*tremor,y:2,rotation:1.25+.65*flinch},
      torso:{scaleX:.972+.026*chest,scaleY:.98+.024*chest,y:-1.8*chest},
      collar:{y:-1.4-3.4*shoulder},
      arm_l:{x:1.7*shoulder+1.1*tremor,y:-3.7*shoulder-3.9*flinch,rotation:-1.3*shoulder-2.8*flinch},
      arm_r:{x:-1.6*shoulder-1.4*tremor,y:-4.3*shoulder-3.7*flinch,rotation:1.7*shoulder+3.1*flinch},
      head_rig:{x:1.2+1.3*tremor+1.4*glance,y:5.3-3.6*head+3.4*flinch,rotation:1.65+.7*glance+.42*tremor},
      brow_l:{y:-2.4*head-3.5*flinch,rotation:-2.1*flinch},
      brow_r:{y:-1.9*head-2.6*flinch,rotation:1.7*flinch},
      mouth:{x:.6*tremor,y:1+1.5*head+flinch,scaleY:1+.095*head},
      lower_lip:{x:.95*tremor,y:.9*head+.85*flinch},
      moustache:{y:-2-1.5*head+.85*tremor,rotation:.45*tremor},
      sweat:{visible:bead>.0001,y:gain*10*ease((t-7.04)/1.67)}
    };
    const eyePainter=(c,img,n)=>{
      const buffer=eyeBuffers.get(n.id),eye=buffer.getContext('2d'),[cx,cy]=spec.pupilCenters[n.id];
      eye.clearRect(0,0,n.width,n.height);eye.drawImage(img,0,0);
      eye.drawImage(pupil,cx-pupil.width/2+5.4*glance,cy-pupil.height/2+1.1+2.7*gazeDown);
      paintEyelid(c,buffer,n,eyelidAt(phase,n.id==='eye_r')*gain);
    };
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(layer!=='actor')ctx.drawImage(background,0,0);
    if(layer==='background')return;
    rig.draw(ctx,pose,{eye_l:eyePainter,eye_r:eyePainter,sweat(c,img,n){c.globalAlpha*=bead;c.drawImage(img,n.x,n.y)}});
  }
  draw(0);return {draw,duration,crop:spec.crop};
}
