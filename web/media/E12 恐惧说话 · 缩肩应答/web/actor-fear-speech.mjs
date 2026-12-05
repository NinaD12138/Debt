import {createRig} from './actor-speech-rig.mjs';
import {eyelidAt, paintEyelid} from './actor-blink.mjs';

import {demoLevel,duration} from './actor-speech-time.mjs';
import {whiskerPainter} from './actor-whiskers.mjs';
export {demoLevel,duration,createSpeechMeter} from './actor-speech-time.mjs';
const manifest = new URL('./assets/actor-fear-speech/manifest.json', import.meta.url);
const clamp = x => Math.max(0, Math.min(1,x));
const mix = (a,b,k) => a+(b-a)*k;
const smooth = x => { const k=clamp(x); return k*k*(3-2*k); };
function accent(t,start,peak,release,end) {
  return smooth((t-start)/(peak-start))*(1-smooth((t-release)/(end-release)));
}

// The closed shape comes from E11. Both vowel shapes follow the same contour,
// so the corners can pinch in for a rounded vowel without changing silhouettes abruptly.
const rest = [
  [3,30],[8,22,19,11,25,9],[33,6,41,12,47,10],[54,7,62,10,69,17],
  [76,23,79,31,76,34],[73,37,65,34,58,32],[48,29,44,33,36,31],
  [25,28,20,30,13,34],[7,38,1,36,3,30]
];
const open = [
  [3,25],[8,16,18,10,25,9],[32,7,42,9,47,9],[58,8,68,11,74,16],
  [80,20,78,28,74,34],[68,45,62,52,54,55],[48,58,38,58,32,55],
  [24,52,18,45,12,39],[5,33,1,29,3,25]
];
const round = [
  [16,27],[16,17,22,11,29,9],[34,7,40,8,46,9],[53,8,58,13,61,19],
  [65,26,65,32,62,39],[60,47,57,53,51,58],[46,62,39,62,34,60],
  [27,58,24,53,21,47],[18,41,15,33,16,27]
];
function paintMouth(ctx,img,node,jaw,rounding) {
  if (jaw<.012) {ctx.drawImage(img,node.x,node.y);return;}
  ctx.translate(node.x,node.y);
  const p = rest.map((segment,i)=>segment.map((v,j)=>{
    const target=mix(open[i][j],round[i][j],rounding);
    // Keep the lower contour inside the actor's hand-inked chin.
    const travel=j%2===1 && target>v ? .72 : 1;
    return mix(v,target,jaw*travel);
  }));
  ctx.beginPath();ctx.moveTo(...p[0]);
  for (const segment of p.slice(1)) ctx.bezierCurveTo(...segment);
  ctx.closePath();ctx.fillStyle='#331b1e';ctx.fill();ctx.clip();
  const bottom=mix(32,mix(56,61,rounding),jaw*.72);
  ctx.fillStyle='#c1796a';ctx.beginPath();ctx.moveTo(23,bottom-3);
  ctx.bezierCurveTo(29,bottom-8-jaw*3,37,bottom-9-jaw*3,44,bottom-7-jaw*3);
  ctx.bezierCurveTo(51,bottom-8-jaw*3,62,bottom-5,65,bottom-1);
  ctx.bezierCurveTo(56,bottom-3,47,bottom+1,39,bottom-2);
  ctx.bezierCurveTo(33,bottom-4,28,bottom-4,23,bottom-3);ctx.fill();
  ctx.globalAlpha*=smooth((jaw-.28)/.44)*(1-.72*rounding);
  ctx.fillStyle='#ffe6b7';ctx.beginPath();ctx.moveTo(12,14);
  ctx.quadraticCurveTo(38,6,69,14);ctx.quadraticCurveTo(49,22,33,19);
  ctx.quadraticCurveTo(19,20,12,14);ctx.fill();
}

export async function createFearSpeech(canvas,{manifestURL=manifest}={}) {
  const url=new URL(manifestURL,document.baseURI);
  const response=await fetch(url);
  if (!response.ok) throw Error('无法读取恐惧说话素材清单 '+response.status);
  const spec=await response.json();
  async function image(path) {
    const bitmap=new Image();bitmap.src=new URL(path,url).href;await bitmap.decode();return bitmap;
  }
  const [rig,bg,pupil,hairDetail]=await Promise.all([
    createRig(spec,url), image(spec.background), image(spec.pupil), image('layers/moustache-detail.png')
  ]);
  const hair=whiskerPainter(hairDetail);
  canvas.width=spec.canvas.width;canvas.height=spec.canvas.height;
  const ctx=canvas.getContext('2d');
  const eyes=new Map();
  for (const n of spec.nodes.filter(n=>n.id==='eye_l'||n.id==='eye_r')) {
    const buffer=document.createElement('canvas');buffer.width=n.width;buffer.height=n.height;
    eyes.set(n.id,buffer);
  }
  function draw(seconds,{layer='scene',level,blink=true,blinkAt=1.43}={}) {
    const time=Number.isFinite(seconds)?Math.max(seconds,0):0;
    const jaw=Number.isFinite(level)?clamp(level):demoLevel(time);
    const t=time;
    const phase=t*2*Math.PI;
    const cadence=phase*3.34+.87*Math.sin(phase*.96);
    const rounding=.52+.38*Math.cos(cadence-.6);
    const opening=jaw*(.87+.13*Math.sin(cadence-.60));
    const left=jaw*(-.24+.66*Math.sin(cadence)+.26*Math.sin(phase*6.35+.3));
    const right=jaw*(-.22+.69*Math.sin(cadence+2.04)+.24*Math.sin(phase*5.73-1.1));
    hair.set(left*.76,right*.76,opening);
    // A small recoil keeps the rhythm of E03 while maintaining E11's guarded posture.
    const lean=jaw*(1.36*Math.sin(phase*.84-.6)+.40*Math.sin(phase*1.73+.18));
    const nod=jaw*(.66+.46*Math.sin(cadence-.25));
    const inhale=accent(t,.82,.93,.98,1.15)+.68*accent(t,2.16,2.27,2.35,2.49);
    const glance=-.72*accent(t,.37,.56,.92,1.15)+.56*accent(t,2.11,2.28,2.57,2.87);
    const down=.65*accent(t,2.70,3.02,3.23,3.55);
    const flutter=jaw*Math.sin(phase*4.85);
    const blinkAge=blink && Number.isFinite(blinkAt)?t-blinkAt:-1;
    const pose={
      upper_body:{x:3.2+.52*flutter,y:2+.8*nod,rotation:1.25+lean},
      torso:{scaleX:.972+.016*inhale,scaleY:.98+.016*inhale,y:-1.5*inhale},
      collar:{y:-1.4-2.8*inhale-1.2*jaw},
      arm_l:{x:jaw+.7*inhale,y:-2.7*inhale-2.3*jaw,rotation:-.62*lean-.8*nod},
      arm_r:{x:-jaw-.7*inhale,y:-3.1*inhale-2.7*jaw,rotation:-.38*lean+1.1*nod},
      head_rig:{x:1.2+.9*glance,y:5.3-2.2*inhale+1.9*nod,rotation:1.65-.32*lean-.55*nod+.52*glance},
      brow_l:{y:-1.7*opening-.9*inhale,rotation:-1.3*nod},brow_r:{y:-1.1*opening,rotation:1.05*nod},
      mouth:{x:.7*jaw*Math.sin(cadence),y:1-2.2*opening},
      lower_lip:{x:.55*flutter,y:(9+1.7*rounding)*opening,scaleX:1-.18*opening},
      moustache:{y:-2-2.7*opening},
      nose:{y:-.75*opening},
      sweat:{visible:false}
    };
    function paintEye(c,img,n) {
      const buffer=eyes.get(n.id),eye=buffer.getContext('2d'),[cx,cy]=spec.pupilCenters[n.id];
      eye.clearRect(0,0,n.width,n.height);eye.drawImage(img,0,0);
      eye.drawImage(pupil,cx-pupil.width/2+6.2*glance,cy-pupil.height/2+1.1+2.9*down);
      paintEyelid(c,buffer,n,eyelidAt(blinkAge,n.id==='eye_r'));
    }
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if (layer!=='actor') ctx.drawImage(bg,0,0);
    if (layer!=='background') rig.draw(ctx,pose,{eye_l:paintEye,eye_r:paintEye,moustache:hair.draw,mouth:(c,i,n)=>paintMouth(c,i,n,opening,rounding)});
  }
  draw(0);return {draw,duration,crop:spec.crop};
}
