// All scene coordinates use the original 1920 by 1080 doorway frame.
export const duration = 9.6;
export const cues = Object.freeze({ grunt: 0.06, blade: 0.24, rush: 1.06, contact: 2.24, slowEnd: 3.67, card: 3.98, ward: 6.80, awake: 8.80 });
const size = [1920,1080], pi = Math.PI;
const bound = x => Math.max(0,Math.min(1,x));
function progress(t,a,b) {return bound((t-a)/(b-a));}
function smooth(t,a,b) {const x=progress(t,a,b);return x*x*(3-2*x);}
function lerp(a,b,t){return a+(b-a)*t;}
const parts = ['doorway','shadow','leg_l','leg_r','arm_l','torso','arm_r','collar','head','knife','police-car','hospital-lettering','ward-base','ward-lamp','ward-curtain','ward-iv'];
const registration = {leg_l:[879,859,963.76,871.09],leg_r:[1051,859,1063.9,871.09],arm_l:[857,740,970.86,748.29],arm_r:[1056,728,1061.77,737.65],torso:[940,708],collar:[974,734],head:[853,384,1012.76,733.39]};
const rootAnchor=[1013,735], hand=[881,832], grip=[98,121], tip=[8,8];
function spinAt(ctx,x,y,deg){ctx.translate(x,y);ctx.rotate(deg*pi/180);ctx.translate(-x,-y);}
function star(ctx,x,y,w,h,colour,rotation=0){
 ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.fillStyle=colour;ctx.beginPath();
 ctx.moveTo(0,-h);ctx.quadraticCurveTo(w*.15,-h*.14,w,0);ctx.quadraticCurveTo(w*.14,h*.13,0,h);
 ctx.quadraticCurveTo(-w*.16,h*.14,-w,0);ctx.quadraticCurveTo(-w*.12,-h*.14,0,-h);ctx.fill();ctx.restore();
}
const rays = Array.from({length:23},(_,i)=>({angle:2*pi*(i+.2*Math.sin(i*7.3))/23,span:55+(i*43)%104,near:.65+.2*Math.sin(i*2.3)}));
const sparks = Array.from({length:12},(_,i)=>({angle:2*pi*(i+.27*Math.cos(i*4.1))/12,speed:50+(i*43)%114,size:4+i%5}));
function rushLines(ctx,t,energy){
 if(energy<=0)return;
 ctx.save();ctx.globalAlpha=energy;
 for(const [i,r] of rays.entries()){
  const x=Math.cos(r.angle),y=Math.sin(r.angle),edge=Math.min(980/Math.max(.0001,Math.abs(x)),562/Math.max(.0001,Math.abs(y)));
  const pulse=.5+.5*Math.sin(t*22+i*1.7);
  const d=edge*(.89-.09*pulse),len=r.span*(.6+.7*pulse);
  ctx.beginPath();ctx.moveTo(976+x*(d-len*.68),525+y*(d-len*.68));
  ctx.lineTo(976+x*(d+len)-y*3.4,525+y*(d+len)+x*3.4);
  ctx.lineTo(976+x*(d+len)+y*1.3,525+y*(d+len)-x*1.3);
  ctx.closePath();ctx.fillStyle=i%3===0?'#59402e':'#fbe1a0';ctx.fill();
 }
 ctx.restore();
}
function impact(ctx,age){
 if(age<0||age>1.55)return;
 const burst=Math.exp(-age*5.7), linger=(1-smooth(age,.72,1.49));
 ctx.save();ctx.translate(960,540);ctx.rotate(-.13+age*.037);
 if(burst>.017){
  const outer=1+age*2.8;
  ctx.save();ctx.scale(outer,outer);
  ctx.fillStyle='rgba(255,232,171,'+(.95*burst)+')';ctx.strokeStyle='rgba(83,51,31,'+(.73*burst)+')';ctx.lineWidth=3;
  ctx.beginPath();
  for(let i=0;i<28;i++){
   const a=i*pi/14, d=i%2 ? 16+8*Math.sin(i*3.73):83+78*(.5+.5*Math.sin(i*2.91));
   const x=Math.cos(a)*d, y=Math.sin(a)*d;
   if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  ctx.closePath();ctx.fill();ctx.stroke();
  star(ctx,0,0,44,61,'rgba(255,250,225,'+burst+')');ctx.restore();
 }
 if(age<.52){
  const u=progress(age,0,.52),radius=62+138*(1-(1-u)**2);
  ctx.save();ctx.scale(1.13,.86);ctx.lineWidth=4*(1-u)+.6;
  ctx.strokeStyle='rgba(250,228,172,'+(.85*(1-u)**2)+')';
  for(const [start,end] of [[-.83,-.04],[.40,1.04],[1.77,2.59],[3.15,3.9]]){
   ctx.beginPath();ctx.arc(0,0,radius,start+u*.10,end+u*.1);ctx.stroke();
  }
  ctx.restore();
 }
 for(const [i,s] of sparks.entries()){
  const drift=25*(1-Math.exp(-age*12))+age*8;
  const r=38+s.speed*.43+drift*(s.speed/23);
  const x=Math.cos(s.angle)*r,y=Math.sin(s.angle)*r+age*age*9;
  ctx.save();ctx.globalAlpha=linger*(.72+.2*Math.sin(i+.4));ctx.translate(x,y);ctx.rotate(s.angle+age*.18);
  ctx.fillStyle=i%4===0?'#735440':'#f9de9c';
  ctx.beginPath();ctx.moveTo(-s.size*1.1,0);ctx.lineTo(s.size*1.7,-s.size*.25);ctx.lineTo(s.size*2.4,s.size*.14);ctx.lineTo(-s.size*.48,s.size*.45);ctx.closePath();ctx.fill();ctx.restore();
 }
 ctx.restore();
}
function spriteState(t){
 const g=progress(t,cues.rush,cues.contact), settle=smooth(t,2.03,cues.contact);
 const stride=Math.sin(2*pi*(2.1*g+.12*g*g));
 const envelope=Math.sin(pi*g)**.62;
 const rock=stride*envelope, anticipation=Math.sin(pi*smooth(t,.82,1.17));
 const slow=progress(t,cues.contact,3.76);
 const reach=smooth(t,1.81,2.24);
 const snap=smooth(t,2.105,2.24),drawBack=Math.sin(pi*smooth(t,1.92,2.12));
 const recoil=smooth(t,2.24,3.58);
 return {
  g,scale:1+1.61*g**2.12+.53*snap-.11*drawBack+.10*slow,
  x:1013+rock*(120+110*g)+18*anticipation,
  y:735+145*g-39*envelope*Math.abs(Math.sin(pi*(4.2*g)))+12*anticipation,
  roll:rock*8.2-anticipation*4+1.8*slow,lean:rock*3.2+3*reach,
  arm:13*smooth(t,.28,.77)+rock*22+22*reach-13*drawBack+22*snap-5*recoil,
  other:rock*-25-13*reach,leg:stride*envelope*24,
  hTilt:-rock*5.8+.7*slow,
  prop:smooth(t,.24,.79),
  propAngle:-11+22*reach+24*snap-5*recoil-15*(1-smooth(t,.26,.82)),
  propX:1+.22*reach+.38*snap-.10*recoil,propY:1+.10*drawBack-.53*snap+.08*recoil,
  extension:1+.52*snap+.12*reach-.06*recoil,settle,slow,energy:envelope*(.20+.66*g)
 };
}
function transforms(s) {
 const root = new DOMMatrix().translate(s.x,s.y).rotate(s.roll).scale(s.scale).translate(-rootAnchor[0],-rootAnchor[1]);
 const upper = new DOMMatrix().translate(1013,855).rotate(s.lean).translate(-1013,-855);
 const arm = upper.translate(970.86,748.29).scale(s.extension,1).rotate(s.arm).translate(-970.86,-748.29);
 const grow=.52+.48*s.prop;
 const knife=arm.translate(hand[0],hand[1]-(1-s.prop)*13).rotate(s.propAngle).scale(s.propX*grow,s.propY*grow).translate(-grip[0],-grip[1]);
 const end=root.multiply(knife).transformPoint(new DOMPoint(...tip));
 root.e+=(960-26*s.slow-end.x)*s.settle;root.f+=(540+49*s.slow-end.y)*s.settle;
 return {root,upper,arm,knife};
}
function apply(ctx,m){ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);}
export async function createAttackHospital(canvas,{assetBase=new URL('./assets/attack-hospital/layers/',import.meta.url)}={}) {
 const base=new URL(assetBase,document.baseURI);
 const images=Object.fromEntries(await Promise.all(parts.map(async id=>{
  const im=new Image();im.src=new URL(id+'.png',base);await im.decode();return [id,im];
 })));
 canvas.width=size[0];canvas.height=size[1];const ctx=canvas.getContext('2d');
 function imagePart(ctx,id){const [x,y]=registration[id];ctx.drawImage(images[id],x,y);}
 function rotatedPart(ctx,id,angle){const [x,y,px,py]=registration[id];ctx.save();spinAt(ctx,px,py,angle);ctx.drawImage(images[id],x,y);ctx.restore();}
 function drawPerson(ctx,t,s,show){
  const m=transforms(s);
  ctx.save();apply(ctx,m.root);
  if(show.actor){rotatedPart(ctx,'leg_l',s.leg);rotatedPart(ctx,'leg_r',-s.leg);}
  function prop(){
   ctx.save();apply(ctx,m.knife);ctx.globalAlpha=s.prop;ctx.drawImage(images.knife,0,0,116,152);
   const shine=Math.sin(pi*progress(t,.42,.78));
   if(show.effects && shine>.002)star(ctx,36,49,9*shine,15*shine,'#fff5c7',.12);
   ctx.restore();
  }
  const near=t>2.015;
  if(show.knife && s.prop>0 && !near)prop();
  if(show.actor){
   ctx.save();apply(ctx,m.arm);imagePart(ctx,'arm_l');ctx.restore();
   ctx.save();apply(ctx,m.upper);imagePart(ctx,'torso');
   rotatedPart(ctx,'arm_r',s.other);imagePart(ctx,'collar');rotatedPart(ctx,'head',s.hTilt);ctx.restore();
  }
  if(near && show.knife){
   prop();
   if(show.actor){
    ctx.save();apply(ctx,m.arm);
    ctx.drawImage(images.arm_l,0,67,54,45,857,807,54,45);
    ctx.restore();
   }
  }
  ctx.restore();
 }
 function attack(t,show){
  const s=spriteState(t),age=t-cues.contact;
  const recoil=show.effects ? smooth(age,0,.068)*(1-smooth(age,.095,1.32)) : 0;
  ctx.save();
  if(recoil){
   ctx.translate(960-10*recoil,540+14*recoil);
   ctx.rotate(-.019*recoil);ctx.scale(1+.075*recoil,1+.075*recoil);ctx.translate(-960,-540);
  }
  if(show.background){
   ctx.drawImage(images.doorway,0,0);
   const fade=1-smooth(t,1.66,2.12),zoom=1+.51*s.g;
   if(fade>0){ctx.save();ctx.globalAlpha=fade;ctx.translate(1013+(.36*(s.x-1013)),950+117*s.g);ctx.scale(zoom,zoom);ctx.drawImage(images.shadow,-197,-19);ctx.restore();}
  }
  if(show.effects)rushLines(ctx,t,s.energy);
  drawPerson(ctx,t,s,show);
  ctx.restore();
  if(recoil){
   const shade=ctx.createRadialGradient(960,540,330,960,540,1100);
   shade.addColorStop(0,'rgba(55,34,25,0)');shade.addColorStop(1,'rgba(55,34,25,'+.29*recoil+')');
   ctx.fillStyle=shade;ctx.fillRect(0,0,...size);
  }
  if(show.effects)impact(ctx,age);
  if(show.transition){const dim=.18*smooth(t,2.32,3.05)+.82*smooth(t,3.42,3.89);if(dim>0){ctx.fillStyle='rgba(0,0,0,'+dim+')';ctx.fillRect(0,0,...size);}}
 }
 function card(t,show){
  if(show.background){ctx.fillStyle='#000';ctx.fillRect(0,0,...size);}
  const age=t-cues.card,fade=1-smooth(t,6.42,6.78);
  if(fade<=0)return;
  if(show.text){
   const image=images['hospital-lettering'];
   // Word boundaries in the three-times-resolution English lettering strip.
   const edges=[0,125,239,398,475,589,867];
   for(let i=0;i<edges.length-1;i++){
    const p=smooth(age,.035*i,.26+.035*i);
    if(!p)continue;
    const left=edges[i], width=edges[i+1]-left;
    ctx.save();ctx.globalAlpha=p*fade;
    ctx.drawImage(image,left*3,0,width*3,image.height,399+left,478+(1-p)*12,width,image.height/3);
    ctx.restore();
   }
  }
  if(show.car){
   const enter=smooth(age,.13,.59),speed=1-enter;
   if(enter>0){const carX=1334-30*speed+6*Math.sin(age*4.5),carY=471+2.2*Math.sin(age*15);
    ctx.save();ctx.globalAlpha=enter*fade;
    ctx.strokeStyle='#b3a28a';ctx.lineWidth=3;ctx.lineCap='round';
    for(let i=0;i<3;i++){const q=.5+.5*Math.sin(age*9+i*1.6);ctx.beginPath();ctx.moveTo(carX-9+q*5,carY+52+i*9);ctx.lineTo(carX-21-q*(10+i*2),carY+53+i*9);ctx.stroke();}
    ctx.drawImage(images['police-car'],carX,carY,202,109.56);
    const b=.5+.5*Math.sin(age*6.4);ctx.globalAlpha*=.38+.55*b;
    star(ctx,carX+93,carY+10,2+2*b,3+3*b,'#ffd595',.24);ctx.restore();
   }
  }
 }
 function ward(t,show){
  const age=t-cues.ward, settle=smooth(age,.05,1.92), r=1-settle;
  ctx.save();ctx.translate(960,540);ctx.rotate((-.83*r)*pi/180);ctx.scale(1+.042*r,1+.042*r);ctx.translate(-960+5*r,-540+9*r);
  if(show.background)ctx.drawImage(images['ward-base'],0,0,1920,1080);
  if(show.lamp){
   ctx.save();ctx.translate(938,455);ctx.rotate(-.149);ctx.drawImage(images['ward-lamp'],-396,-96,792,201.16);ctx.restore();
  }
  if(show.curtain)ctx.drawImage(images['ward-curtain'],-30-7*r,-6-6*r,828,445);
  if(show.iv)ctx.drawImage(images['ward-iv'],1417+13*r,578+14*r,494,731.22);
  ctx.restore();
  if(show.transition&&settle<1){
   const eye=smooth(age,.07,1.73);
   const up=lerp(543,-134,eye),down=lerp(539,1214,eye),arc=Math.sin(pi*eye)*122;
   ctx.fillStyle='#000';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(1920,0);ctx.lineTo(1920,up+arc);ctx.quadraticCurveTo(940,up-2*arc,0,up+arc);ctx.closePath();ctx.fill();
   ctx.beginPath();ctx.moveTo(0,1080);ctx.lineTo(1920,1080);ctx.lineTo(1920,down-arc);ctx.quadraticCurveTo(990,down+arc,0,down-arc);ctx.closePath();ctx.fill();
   ctx.fillStyle='rgba(8,17,15,'+(.49*(1-settle))+')';ctx.fillRect(0,0,...size);
  }
 }
 function draw(seconds,visibility={}){
  const t=Math.max(0,Math.min(Number.isFinite(seconds)?seconds:0,duration));
  const show={background:true,actor:true,knife:true,effects:true,transition:true,text:true,car:true,lamp:true,curtain:true,iv:true,...visibility};
  ctx.clearRect(0,0,...size);
  if(t<cues.card)attack(t,show);else if(t<cues.ward)card(t,show);else ward(t,show);
 }
 draw(0);
 return {draw,duration,cues};
}
