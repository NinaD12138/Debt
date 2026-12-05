import {contact, release, duration, applyStruggle, createBillPainter} from './payment-tug.mjs';
const layoutURL = new URL('./assets/payment/layout.json', import.meta.url);
const clamp = v => Math.max(0, Math.min(1, v));
function ease(v) { const x = clamp(v); return x*x*(3-2*x); }
const mix = (a,b,t) => a+(b-a)*t;
const point = (x,y) => ({x,y});
function ramp(t,a,b) { return ease((t-a)/(b-a)); }
function blend(a,b,w) { return point(mix(a.x,b.x,w),mix(a.y,b.y,w)); }
function keys(t, rows) {
  if(t<=rows[0][0])return rows[0].slice(1);
  for(let i=1;i<rows.length;i++){
    if(t>rows[i][0])continue;
    const a=rows[i-1],b=rows[i],u=ramp(t,a[0],b[0]);
    return a.slice(1).map((v,j)=>mix(v,b[j+1],u));
  }
  return rows[rows.length-1].slice(1);
}
const stages=[0,.24,.82,1.36,1.75,2.23,2.56,2.86,3.36,4.04,4.40];
const angryTimes=[0,.29,.83,1.21,1.49,1.79,contact,release,5.36,5.99,duration];
function stageTime(t,angry){
  if(!angry)return Math.min(stages.at(-1),Math.max(0,t));
  if(t<=0)return 0;
  for(let i=1;i<stages.length;i++){
    if(t<=angryTimes[i])return mix(stages[i-1],stages[i],(t-angryTimes[i-1])/(angryTimes[i]-angryTimes[i-1]));
  }
  return stages.at(-1);
}
const npcPin=point(268,21), playerPin=point(39,89);
function rotateOffset(from,to,s,rot){
  const a=rot*Math.PI/180,dx=(to.x-from.x)*s,dy=(to.y-from.y)*s;
  return point(Math.cos(a)*dx-Math.sin(a)*dy,Math.sin(a)*dx+Math.cos(a)*dy);
}
function attached(anchor,from,to,s,rot){
  const off=rotateOffset(from,to,s,rot);
  return point(anchor.x+off.x,anchor.y+off.y);
}
function pivot(c,localX,localY,target,s,rot) {
  c.translate(target.x,target.y);c.rotate(rot*Math.PI/180);c.scale(s,s);c.translate(-localX,-localY);
}
const joinWrist=point(1101,776), joinScale=.92, joinAngle=-8;
const joinHand=attached(joinWrist,npcPin,playerPin,joinScale,joinAngle);
function choreography(seconds,angry){
  const t=stageTime(seconds,angry),rest=point(1091,810);
  const hard=angry?1:0;
  let [wx,wy,s,rot]=keys(t,[
    [0,rest.x,rest.y,.25,-80],[.24,rest.x,rest.y,.25,-80],
    [.82,1066,857,.26,-78],[1.01,1071,846,.27,-77],
    [1.43,1088,785,.43,-66],[1.73,1111,779,.51,-35],
    [2.14,1103+7*hard,779-7*hard,.86+.13*hard,-12-5*hard],
    [2.36,joinWrist.x,joinWrist.y,joinScale,joinAngle],[4.4,joinWrist.x,joinWrist.y,joinScale,joinAngle]
  ]);
  let wrist=point(wx,wy);
  const back=ramp(t,2.89,3.78);
  if(back>0){
    wrist=blend(joinWrist,rest,back);
    wrist.x+=18*Math.sin(Math.PI*back);wrist.y-=7*Math.sin(Math.PI*back);
  }
  let moneyHand=attached(point(wx,wy),npcPin,playerPin,s,rot);
  let moneyAnchor=point(wx,wy),pin=npcPin;
  if(t>=2.86){
    const [hx,hy,ms,ra]=keys(t,[[2.86,joinHand.x,joinHand.y,joinScale,joinAngle],
      [3.27,848,894,1.08,-6],[3.95,736,923,1.28,-7],[4.4,736,923,1.28,-7]]);
    moneyHand=moneyAnchor=point(hx,hy);pin=playerPin;s=ms;rot=ra;
  }
  let playerGrip;
  if(t<2.52){
    const [hx,hy]=keys(t,[[0,505,1375],[1.60,505,1375],[2.02,787,995],[2.32,joinHand.x-38,joinHand.y+24],[2.52,joinHand.x,joinHand.y]]);
    playerGrip=point(hx,hy);
  }else playerGrip=moneyHand;
  const reach=ramp(t,.18,.70)*(1-ramp(t,3.38,3.91));
  const headDip=4.0*ramp(t,.24,.72)*(1-ramp(t,1.18,1.76));
  const nod=(1-hard)*2.85*ramp(t,2.79,3.08)*(1-ramp(t,3.1,3.62));
  const glare=hard*ramp(t,1.46,1.96)*(1-ramp(t,3.0,3.66));
  const pinchScale=.83+.40*ramp(t,1.45,2.23)-.27*back;
  const pose={t,wrist,s,rot,pin,moneyAnchor,playerGrip,reach,headDip,nod,glare,pinchScale,
    restWeight:1-ramp(t,.20,.42)+ramp(t,3.66,3.90),
    handScale:1.17+.12*ramp(t,2.86,3.92),handRotation:mix(-7,4,ramp(t,1.66,2.52))-9*ramp(t,2.86,3.94),
    thumbClose:ramp(t,2.25,2.55),visible:ramp(t,.80,.96)};
  return applyStruggle(pose,seconds);
}
function drawArm(c,p,angry){
  const lean=(p.lean??0)*Math.PI/180;
  const shoulderX=1063-1013,shoulderY=740-870;
  const sh=point(1013+shoulderX*Math.cos(lean)-shoulderY*Math.sin(lean),870+shoulderX*Math.sin(lean)+shoulderY*Math.cos(lean)),w=p.wrist;
  const poke=ramp(p.t,1.43,2.2)*(1-ramp(p.t,2.93,3.70));
  const down=ramp(p.t,.22,.82)*(1-ramp(p.t,1.15,1.50));
  const elbow=point(1128-11*down+6*poke+(p.elbowFollow??0),759+41*down+20*poke-4*(angry?1:0)*poke+(p.elbowDrop??0));
  const end=point(w.x-2+9*poke,w.y+4-7*poke);
  c.save();c.lineJoin='round';c.lineCap='round';c.strokeStyle='#211013';
  c.lineWidth=15.5+3*poke;c.beginPath();c.moveTo(sh.x,sh.y);
  c.quadraticCurveTo((sh.x+elbow.x)/2+5,(sh.y+elbow.y)/2-4,elbow.x,elbow.y);
  c.quadraticCurveTo(elbow.x+1,elbow.y+8,end.x,end.y);c.stroke();
  c.fillStyle='#211013';c.translate(w.x+6*poke,w.y-4*poke);c.rotate(-.35+.23*poke);
  c.beginPath();c.ellipse(0,1,20*p.pinchScale,16*p.pinchScale,0,0,Math.PI*2);c.fill();c.restore();
}
function drawPinch(c,p){
  const alpha=p.fingerOpacity??(ramp(p.t,.61,.94)*(1-ramp(p.t,2.9,3.30)));
  if(alpha<=0)return;
  c.save();c.globalAlpha=alpha;c.translate(p.wrist.x,p.wrist.y);c.rotate((p.rot+12)*Math.PI/180);
  const k=p.pinchScale*(1-.25*ramp(p.t,2.84,3.16));c.scale(k,k);c.fillStyle='#291719';
  c.beginPath();c.moveTo(13,-15);c.bezierCurveTo(4,-14,-4,-10,-14,-6);c.bezierCurveTo(-24,-2,-22,7,-15,8);
  c.bezierCurveTo(-9,9,-5,4,1,3);c.bezierCurveTo(11,1,19,-5,17,-12);c.closePath();c.fill();c.restore();
}
export async function createPayment(canvas){
  const response=await fetch(layoutURL);if(!response.ok)throw Error('无法载入交钱场景 '+response.status);
  const spec=await response.json();const angry=spec.expression==='angry';
  async function read(file){const img=new Image();img.src=new URL(file,layoutURL).href;await img.decode();return img}
  const images={};
  await Promise.all(Object.entries(spec.sprites).map(async([name,obj])=>{images[name]=await read(obj.file)}));
  const c=canvas.getContext('2d');canvas.width=1920;canvas.height=1080;
  const paintBill=createBillPainter(images.cash);
  function leanTorso(p){c.translate(1013,870);c.rotate((p.lean??0)*Math.PI/180);c.translate(-1013,-870)}
  function sprite(key){const n=spec.sprites[key];c.drawImage(images[key],n.x||0,n.y||0)}
  function draw(seconds,options={}){
    const layer=options.layer??'scene',p=choreography(Number.isFinite(seconds)?seconds:0,angry);
    const want=name=>layer==='scene'||layer==='foreground'||layer===name;
    c.clearRect(0,0,1920,1080);
    if(layer==='scene'||layer==='background')sprite('background');
    if(layer==='background')return;
    if(want('npc')){
      if(p.lean){
        sprite('legs');c.save();leanTorso(p);sprite('upperBody');c.restore();
      }else sprite('body');
      if(p.restWeight>0){c.save();c.globalAlpha=p.restWeight;sprite('restArm');c.restore()}
      if(p.restWeight<1){c.save();c.globalAlpha=1-p.restWeight;drawArm(c,p,angry);c.restore()}
      if(p.reach>.001){
        // The cloth pulls open for the pocket, then settles flat when the hand returns.
        c.save();leanTorso(p);c.globalAlpha=p.reach;c.strokeStyle='#aa7385';c.lineWidth=2.8;c.lineCap='round';
        c.beginPath();c.moveTo(1048,856);c.quadraticCurveTo(1061,855,1076,837);c.stroke();c.restore();
      }
      c.save();leanTorso(p);pivot(c,1013,733,point(1013+1.6*p.glare,733+p.headDip*.42+3*p.glare),
        1+.009*p.glare,p.headDip+p.nod-2.3*p.glare);sprite('head');c.restore();
      if(p.t<=.18||p.t>=3.91){
        // Draw the original hold at both ends for continuity with the adjacent clip.
        c.clearRect(816,350,392,620);if(layer==='scene'){c.drawImage(images.background,816,350,392,620,816,350,392,620)}sprite('hold');
      }
    }
    if(want('playerBack')){
      c.save();pivot(c,572,148,p.playerGrip,p.handScale,p.handRotation);sprite('player');c.restore();
    }
    if(want('money')&&p.visible>0){
      c.save();c.globalAlpha=p.visible;
      if(p.t<1.76){c.beginPath();c.moveTo(-2000,-2000);c.lineTo(3300,-2000);
        c.lineTo(3300,847-.39*(3300-1068));c.lineTo(-2000,847-.39*(-2000-1068));c.closePath();c.clip()}
      pivot(c,p.pin.x,p.pin.y,p.moneyAnchor,p.s,p.rot);paintBill(c,p.billBend);c.restore();
    }
    if(want('npcFingers'))drawPinch(c,p);
    if(want('playerThumb')&&p.thumbClose>0){
      c.save();c.globalAlpha=p.thumbClose;pivot(c,572,148,p.playerGrip,p.handScale,p.handRotation);
      sprite('thumb');c.restore();
    }
  }
  draw(0);
  return {draw,duration,contact,release};
}
