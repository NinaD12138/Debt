// Grip anchors are registered to the two fingers on the original banknote artwork.
export const contact = 2.14;
export const release = 4.92;
export const duration = 6.40;
const npcPin = {x:268,y:21};
const playerPin = {x:39,y:89};
const mix = (a,b,t) => a+(b-a)*t;
const limit = x => Math.max(0,Math.min(1,x));
const ease = x => {const v=limit(x);return v*v*(3-2*v)};
function poseAt(t,poses){
  if(t<=poses[0][0])return poses[0].slice(1);
  for(let i=1;i<poses.length;i++){
    const a=poses[i-1], b=poses[i];
    if(t<=b[0]){
      const u=ease((t-a[0])/(b[0]-a[0]));
      return a.slice(1).map((v,j)=>mix(v,b[j+1],u));
    }
  }
  return poses.at(-1).slice(1);
}
// Time, far grip x/y, apparent size, bill angle, paper arch, torso lean, player wrist angle.
// The reversals have short, unequal holds so that each character reads as taking a turn.
const grips=[
  [2.14,1101,776,.920,-8,  0,  0.0, 4],
  [2.40,1097,779,.928,-8,  8,   .1, 3],
  [2.78,1046,809,1.05,-15, -6, -2.4, 1],
  [2.99,1036,815,1.07,-16, -2, -3.1, 0],
  [3.15,1040,812,1.06,-15, -3, -2.8, 0],
  [3.46,1142,753,.850, -5, 16,  3.9,-9],
  [3.64,1136,753,.845, -6, 10,  4.2,-8],
  [3.82,1129,759,.869, -7,  4,  3.5,-6],
  [4.15,1047,814,1.05,-17,-14, -2.1, 2],
  [4.36,1028,822,1.09,-18, -2, -3.8, 1],
  [4.56,1075,785,.973, -9, 11,  1.1,-3],
  [4.76,1065,790,.985,-10,  3,  1.6,-2],
  [4.92,1039,808,1.04,-14, -2, -1.5, 0]
];
function nearGrip(w,s,rot){
  const rad=rot*Math.PI/180, dx=(playerPin.x-npcPin.x)*s,dy=(playerPin.y-npcPin.y)*s;
  return {x:w.x+dx*Math.cos(rad)-dy*Math.sin(rad),y:w.y+dx*Math.sin(rad)+dy*Math.cos(rad)};
}
const releaseHand=nearGrip({x:1039,y:808},1.04,-14);
// After release the two hands travel in opposite directions, then settle independently.
const received=[
  [release,releaseHand.x,releaseHand.y,1.04,-14,-2,0],
  [5.09,735,949,1.23,-24,21,-13],
  [5.27,725,945,1.27,-17,-8,-10],
  [5.48,754,918,1.24, -7, 4, -6],
  [5.78,736,923,1.28, -7, 0, -5]
];
const recoil=[
  [release,1039,808,-1.5],[5.10,1125,746,5.0],[5.25,1133,752,3.6],
  [5.48,1106,780,-.8],[5.83,1091,810,0]
];
export function applyStruggle(p,time){
  if(time<contact)return p;
  if(time<=release){
    const [x,y,k,angle,arch,lean,twist]=poseAt(time,grips);
    // A small strain vibration appears only when both hands have reached a stop.
    const strain=ease((time-2.83)/.12)*(1-ease((time-3.10)/.12))
               +ease((time-4.26)/.12)*(1-ease((time-4.49)/.1));
    const flutter=strain*Math.sin((time-contact)*34);
    p.wrist={x:x+1.2*flutter,y:y-.8*flutter};
    p.s=k;p.rot=angle;p.moneyAnchor=p.wrist;p.pin=npcPin;
    p.playerGrip=nearGrip(p.wrist,k,angle);
    p.handRotation=twist;p.billBend=arch+1.25*flutter;p.lean=lean;
    p.handScale=1.17+.34*(k-.92);p.thumbClose=1;
    p.elbowFollow=(x-1101)*.47;p.elbowDrop=(y-776)*.39;
    p.glare=1;p.restWeight=0;
  }else{
    const [hx,hy,s,angle,bend,twist]=poseAt(time,received);
    const [wx,wy,lean]=poseAt(time,recoil);
    p.wrist={x:wx,y:wy};p.playerGrip={x:hx,y:hy};
    p.moneyAnchor=p.playerGrip;p.pin=playerPin;p.s=s;p.rot=angle;
    p.handRotation=twist;p.billBend=bend;p.lean=lean;p.thumbClose=1;
    p.handScale=mix(1.17+.34*(1.04-.92),1.29,ease((time-release)/.55));
    p.elbowFollow=(wx-1091)*.43*(1-ease((time-5.50)/.32));
    p.elbowDrop=(wy-810)*.36*(1-ease((time-5.50)/.32));
    p.restWeight=ease((time-5.58)/.25);
    p.fingerOpacity=1-ease((time-release)/.075);
  }
  return p;
}
// Warp between the two grasp points. The displacement vanishes at both pins, so the note
// can bow and flatten while each finger keeps hold of the same printed corner.
export function createBillPainter(image){
  const srcW=286,srcH=134,scale=image.width/srcW,pad=28;
  const surface=document.createElement('canvas');surface.width=image.width;surface.height=image.height+2*pad*scale;
  const brush=surface.getContext('2d');
  return function paint(ctx,bend=0){
    if(Math.abs(bend)<.1){ctx.drawImage(image,0,0,srcW,srcH);return}
    brush.clearRect(0,0,surface.width,surface.height);
    for(let x=0;x<image.width;x+=2){
      const u=limit(((x+1)/scale-playerPin.x)/(npcPin.x-playerPin.x));
      const arch=Math.sin(Math.PI*u)**2;
      brush.drawImage(image,x,0,2,image.height,x,(pad+bend*arch)*scale,2,image.height);
    }
    brush.save();brush.globalCompositeOperation='source-atop';
    const light=brush.createLinearGradient(0,0,image.width,0),dark=Math.min(.16,Math.abs(bend)*.008);
    light.addColorStop(0,'transparent');light.addColorStop(.34,'transparent');
    light.addColorStop(.53,'rgba(23,54,33,'+dark+')');light.addColorStop(.60,'rgba(249,241,192,'+(dark*.6)+')');
    light.addColorStop(.77,'transparent');light.addColorStop(1,'transparent');
    brush.fillStyle=light;brush.fillRect(0,0,surface.width,surface.height);brush.restore();
    ctx.drawImage(surface,0,-pad,srcW,srcH+2*pad);
  };
}
