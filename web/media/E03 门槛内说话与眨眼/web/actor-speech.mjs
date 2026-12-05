import {eyelidAt, paintEyelid} from './actor-blink.mjs';
import {createRig} from './actor-speech-rig.mjs';
import {demoLevel,duration} from './actor-speech-time.mjs';
export {demoLevel,duration,createSpeechMeter} from './actor-speech-time.mjs';

const defaultManifest = new URL('./assets/actor-speech/manifest.json', import.meta.url);
const tau=2*Math.PI;
const nativeToScene=0.421;
function clamp(v){return Math.max(0,Math.min(1,v));}

// Transform each column before rotating the complete head. No cut through the middle of the hair.
function whiskerPainter(detail){
  const tile=document.createElement('canvas');
  const source=document.createElement('canvas');
  const margin=65;
  let left=0,right=0,lip=0;
  function draw(ctx,image,node){
    if(!left&&!right&&!lip){ctx.drawImage(image,node.x,node.y);return;}
    const w=detail.width,h=detail.height;
    if(tile.width!==w+margin*2||tile.height!==h+margin*2){
      tile.width=w+margin*2;tile.height=h+margin*2;
      source.width=w;source.height=h;source.getContext('2d').drawImage(detail,0,0);
    }
    const tx=tile.getContext('2d');
    tx.clearRect(0,0,tile.width,tile.height);
    const centre=w*.488;
    for(let i=-10;i<w+10;i++){
      const span=i+.5-centre;
      const edge=Math.min(1,Math.abs(span)/(span<0?centre:w-centre));
      const flex=edge*edge*(2.25-1.25*edge);
      const tip=span<0?left:right;
      const sx=i+tip*flex*(span<0?1:-1)*4.0;
      if(sx<0||sx+1>w)continue;
      const dy=flex*tip*57;
      const stretch=1+tip*flex*.06-lip*.044*(1-flex);
      tx.drawImage(source,sx,0,1,h,i+margin,margin+dy+lip*(1-flex)*1.5,1,h*stretch);
    }
    const sx=node.width/w,sy=node.height/h;
    ctx.drawImage(tile,node.x-margin*sx,node.y-margin*sy,tile.width*sx,tile.height*sy);
  }
  return {draw,set(l,r,jaw){left=l;right=r;lip=jaw;}};
}

export async function createActorSpeech(canvas,{manifestURL=defaultManifest,spec}={}){
  const base=new URL(manifestURL,document.baseURI);
  if(!spec){
    const response=await fetch(base);
    if(!response.ok)throw Error('角色图层清单加载失败 '+response.status);
    spec=await response.json();
  }
  async function loadImage(path){
    const image=new Image();image.src=new URL(path,base).href;await image.decode();return image;
  }
  const [rig,bg,vowel,detail,neutral,neutralPatch]=await Promise.all([
    createRig(spec,base),loadImage('background.png'),loadImage(spec.vowel),
    loadImage(spec.hairDetail),loadImage('neutral-actor.png'),loadImage('neutral-patch.png')
  ]);
  canvas.width=spec.canvas.width;canvas.height=spec.canvas.height;
  const ctx=canvas.getContext('2d'),hair=whiskerPainter(detail);
  const {x,y}=spec.crop;
  let opening=0;
  function paintMouth(ctx,image,n){
    ctx.drawImage(image,n.x,n.y);
    if(opening>0){ctx.globalAlpha*=opening;ctx.drawImage(vowel,n.x,n.y);}
  }
  const eyes = spec.nodes.filter(n => n.id === 'eye_l' || n.id === 'eye_r');
  const eyeImages = new Map();
  const face = document.createElement('canvas');
  face.width = spec.crop.width;
  face.height = spec.crop.height;
  const faceCtx = face.getContext('2d');
  faceCtx.translate(-x, -y);
  function saveEye(ctx, image, node) { eyeImages.set(node.id, image); }
  rig.draw(faceCtx, {}, {eye_l: saveEye, eye_r: saveEye});
  let leftLid = 0, rightLid = 0;
  const painters = {
    moustache: hair.draw, mouth: paintMouth,
    eye_l: (ctx, image, node) => paintEyelid(ctx, image, node, leftLid),
    eye_r: (ctx, image, node) => paintEyelid(ctx, image, node, rightLid)
  };
  function draw(seconds,{level=demoLevel(seconds),body=true,whiskers=true,layer='scene',blinkAt=1.43}={}){
    const v=Number.isFinite(level)?clamp(level):0;
    const age = Number.isFinite(blinkAt) ? seconds - blinkAt : -1;
    leftLid = eyelidAt(age);
    rightLid = eyelidAt(age, true);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(layer==='scene')ctx.drawImage(bg,0,0);
    if(v===0){
      ctx.drawImage(layer==='scene'?neutralPatch:neutral,x,y);
      for (const eye of eyes) {
        const closed = eye.id === 'eye_l' ? leftLid : rightLid;
        if (!closed) continue;
        ctx.drawImage(face, eye.x-x, eye.y-y, eye.width, eye.height,
                      eye.x, eye.y, eye.width, eye.height);
        paintEyelid(ctx, eyeImages.get(eye.id), eye, closed);
      }
      return;
    }
    const t=seconds, phase=t*tau;
    // Alternating accents bend one tip up as the other hesitates, with short irregular flutters.
    const cadence=phase*3.34+.87*Math.sin(phase*.96);
    const left=v*(-.24+.66*Math.sin(cadence)+.26*Math.sin(phase*6.35+.3));
    const right=v*(-.22+.69*Math.sin(cadence+2.04)+.24*Math.sin(phase*5.73-1.1));
    const jaw=v*(.77+.23*Math.sin(cadence-.60));
    opening=clamp((jaw-.12)/.70);
    hair.set(whiskers?left:0,whiskers?right:0,whiskers?jaw:0);
    const weight=body?v:0;
    const lean=weight*(1.52*Math.sin(phase*.84-.6)+.45*Math.sin(phase*1.73+.18));
    const nod=weight*(.66+.46*Math.sin(cadence-.25));
    const px=nativeToScene;
    const pose={
      upper_body:{rotation:lean,y:px*weight*(1.4-2.2*Math.sin(phase*1.47-.44))},
      head_rig:{rotation:-.32*lean-.55*nod,y:px*2.6*nod},
      arm_l:{rotation:-.62*lean+.56*nod},arm_r:{rotation:-.38*lean-.77*nod},
      mouth:{x:px*v*1.7*Math.sin(cadence),y:px*jaw*13,scaleX:1-.17*jaw,scaleY:1+.36*jaw},
      lower_lip:{y:px*jaw*11,x:px*v*Math.sin(cadence+.3)},
      brow_l:{y:-px*4.1*jaw,rotation:v*1.48*Math.sin(cadence*.46)},
      brow_r:{y:-px*2.2*jaw,rotation:-v*1.7*Math.sin(cadence*.44+.7)}
    };
    rig.draw(ctx,pose,painters);
  }
  draw(0);
  function drawBlink(seconds, {layer='scene'}={}) {
    draw(seconds, {level:0, blinkAt:0, layer});
  }
  return {draw,drawBlink,width:canvas.width,height:canvas.height,duration};
}
