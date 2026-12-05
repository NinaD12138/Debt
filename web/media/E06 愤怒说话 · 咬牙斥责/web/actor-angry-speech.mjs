export const duration = 4.2;
export const crop = Object.freeze({x:816,y:350,width:392,height:620});
const defaultManifest = new URL('./assets/actor-angry-speech/manifest.json', import.meta.url);
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => {const t=clamp(x);return t*t*(3-2*t)};
const mix = (a,b,t) => a+(b-a)*t;
const beats = [
  // Short challenge, a tumbling second phrase, then a drawn-out final stress.
  [.14,.21,.63], [.36,.32,.98], [.69,.16,.41],
  [1.12,.17,.59], [1.31,.24,.87], [1.55,.18,.58], [1.74,.32,1.0], [2.06,.19,.53],
  [2.60,.15,.51], [2.76,.19,.69], [2.96,.23,.85], [3.19,.43,1.0], [3.64,.24,.61]
];
const phrases = [[.08,.90,.84],[1.04,2.36,1],[2.48,4.02,1]];
export function demoLevel(t){
  let jaw=0;
  for(const [a,d,stress] of beats){
    const u=(t-a)/d;
    if(u>=0&&u<=1)jaw=Math.max(jaw, stress*smooth(u/.27)*(1-smooth((u-.45)/.55)));
  }
  return jaw;
}
function phraseWeight(t){
  let weight=0;
  for(const [start,end,strength] of phrases){
    weight=Math.max(weight,strength*smooth((t-start)/.16)*(1-smooth((t-end+.22)/.22)));
  }
  return weight;
}
function pivot(ctx,x,y,dx,dy,angle,sx=1,sy=1){
  ctx.translate(x+dx,y+dy);ctx.rotate(angle*Math.PI/180);ctx.scale(sx,sy);ctx.translate(-x,-y);
}
// Draw the mouth under the moustache. The upper teeth stay attached to the upper jaw.
function openMouth(ctx,jaw,round){
  const aperture=smooth((jaw-.035)/.965);
  const bottom=mix(704,731,aperture), top=674-2*aperture;
  ctx.save();ctx.translate(1010,0);ctx.scale(1-.17*round*aperture,1);ctx.translate(-1010,0);
  ctx.beginPath();ctx.moveTo(960,701);
  ctx.bezierCurveTo(964,692,984,top+2,1013,top);
  ctx.bezierCurveTo(1037,top-2,1054,top+6,1061,693);
  ctx.bezierCurveTo(1066,704,1053,bottom+2,1020,bottom+2);
  ctx.bezierCurveTo(995,bottom+4,975,bottom+1,964,708);
  ctx.bezierCurveTo(960,707,958,704,960,701);ctx.closePath();
  ctx.fillStyle='#311b20';ctx.fill();ctx.lineWidth=4.8;ctx.lineJoin='round';ctx.strokeStyle='#271719';ctx.stroke();
  ctx.save();ctx.clip();
  ctx.fillStyle='#fff0d2';ctx.beginPath();ctx.moveTo(959,694);
  ctx.bezierCurveTo(979,674,1038,657,1062,689);ctx.lineTo(1060,696);
  ctx.bezierCurveTo(1041,686,1002,687,968,704);ctx.quadraticCurveTo(963,705,959,704);ctx.fill();
  if(aperture>.09){
    ctx.fillStyle='#a94e4e';ctx.beginPath();ctx.moveTo(977,bottom+5);
    ctx.bezierCurveTo(988,bottom-9,1005,bottom-13,1017,bottom-9);
    ctx.bezierCurveTo(1032,bottom-16,1045,bottom-11,1050,bottom+3);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#76373d';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(1017,bottom-9);ctx.quadraticCurveTo(1013,bottom-8,1010,bottom-5);ctx.stroke();
  }
  ctx.restore();ctx.restore();
}
export async function createAngrySpeech(canvas,{manifestURL=defaultManifest}={}){
  const url=new URL(manifestURL,document.baseURI);
  const response=await fetch(url);if(!response.ok)throw new Error('无法加载愤怒说话图层 '+response.status);
  const spec=await response.json();
  async function image(path){const i=new Image();i.src=new URL(path,url);await i.decode();return i}
  const nodes=new Map(await Promise.all(spec.layers.map(async n=>[n.id,{...n,img:await image(n.src)}])));
  const [background,hold,holdScene]=await Promise.all(['background.png','hold.png','hold-scene.png'].map(image));
  canvas.width=spec.canvas.width;canvas.height=spec.canvas.height;
  const ctx=canvas.getContext('2d');
  function paint(id){const n=nodes.get(id);ctx.drawImage(n.img,n.x,n.y)}
  function posed(id,px,py,dx,dy,angle,sx=1,sy=1){
    ctx.save();pivot(ctx,px,py,dx,dy,angle,sx,sy);paint(id);ctx.restore();
  }
  const hair=nodes.get('moustache'),pad=27,warp=document.createElement('canvas');
  warp.width=hair.img.width;warp.height=hair.img.height+2*pad;
  const wc=warp.getContext('2d');
  function paintHair(t,jaw,force){
    wc.clearRect(0,0,warp.width,warp.height);
    const left=-10*jaw-4*force*Math.sin(31*t);
    const right=-8*jaw+5*force*Math.sin(31*t+.85);
    const w=hair.img.width,h=hair.img.height,mid=w*.50;
    for(let x=0;x<w;x++){
      const delta=x-mid,bend=(Math.abs(delta)/mid)**1.7;
      const shift=bend*(delta<0?left:right)-3.5*jaw;
      wc.drawImage(hair.img,x,0,1,h,x,pad+shift,1,h);
    }
    ctx.drawImage(warp,hair.x,hair.y-pad);
  }
  // level is optional. Passing it gives the game direct control of each spoken beat.
  function draw(seconds,options={}){
    const t=Number.isFinite(seconds)?seconds:0;
    const external=Number.isFinite(options.level);
    const jaw=external?clamp(options.level):demoLevel(t);
    const phrase=external?jaw:phraseWeight(t);
    const force=.80*phrase+.20*jaw;
    const layer=options.layer??'scene';
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(layer==='scene'||layer==='background')ctx.drawImage(background,0,0);
    if(layer==='background')return;
    if(!force&&!jaw){
      ctx.drawImage(layer==='actor'?hold:holdScene,crop.x,crop.y);return;
    }
    const release=external?0:smooth((t-3.10)/.20)*(1-smooth((t-3.65)/.35));
    const accent=jaw+release*.20;
    // The feet are stationary. The upper-body gesture carries through the neck pivot.
    paint('leg_l');paint('leg_r');ctx.save();
    pivot(ctx,1013.48,869.67,-1.9*force,1.4*accent,
          -1.40*force+.36*Math.sin(8*t)*force,1+.009*accent,1-.011*accent);
    posed('arm_l',970.86,748.29,0,0,6.4*force+2.5*accent);
    paint('torso');posed('arm_r',1061.77,737.65,0,0,-3.4*accent);paint('collar');
    ctx.save();pivot(ctx,1012.76,733.39,-1.3*force,3.2*accent,
                     -1.1*force+.68*accent,1+.016*force,1+.011*force);
    paint('head');paint('flush');paint('creases');
    posed('eye_l',934,559,0,.75*jaw,0,1,1-.038*accent);
    posed('eye_r',1078,545,0,.75*jaw,0,1,1-.030*accent);
    posed('brow_l',949,528,1.3*force,2.4*accent,2.8*accent);
    posed('brow_r',1054,516,-1.5*force,1.9*accent,-2.5*accent);
    posed('lower_lip',1014,720,.3*jaw,15.0*jaw,1.0*jaw,1-.12*jaw,1);
    const transition=smooth((jaw-.025)/.20);
    if(transition<1)paint('mouth');
    if(transition>0){ctx.save();ctx.globalAlpha=transition;openMouth(ctx,jaw,.52+.48*Math.cos(t*14.5));ctx.restore()}
    paintHair(t,jaw,force);
    posed('nose',1010,620,-.3*accent,-1.0*jaw,0,1+.016*accent,1-.014*jaw);
    ctx.restore();ctx.restore();
  }
  draw(0);return {draw,duration,crop};
}
