import {createDoorProjector} from './star-door-projection.mjs';
import {createRig} from './star-actor-rig.mjs';

export const duration=4.8;
export const cues=Object.freeze({doorOpen:.80,lightRecedes:1.16,crownFlash:3.12,roomNormal:4.42});
const S=1920,H=1080,pi=Math.PI,apX=671,apY=115;
const make=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
const unit=x=>Math.max(0,Math.min(1,x));
function ease(t,a,b){const f=unit((t-a)/(b-a));return f*f*(3-2*f);}
function bump(t,a,b,c,d){return ease(t,a,b)*(1-ease(t,c,d));}
const geometry={sourceBounds:[670,113,581,875],hinge:[696.79,598.25],vanishingPoint:[960,525],cameraDistance:1500,thickness:10,aperture:{x:apX,y:apY}};
function pivot(x,y,rot){return new DOMMatrix().translate(x,y).rotate(rot).translate(-x,-y);}
function use(ctx,m){ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);}
function poseAt(t){
  const lift=bump(t,1.23,2.19,3.87,4.40);
  const tilt=bump(t,2.29,2.93,3.55,4.34);
  const glance=bump(t,2.67,3.07,3.61,4.14);
  const upper=lift*1.4,head=lift*1.2-tilt*7.1,hy=-lift*2.4;
  const m=pivot(1013.48,869.67,upper).translate(0,hy).multiply(pivot(1012.76,733.39,head));
  return {head:m,pose:{upper_body:{rotation:upper},head_rig:{rotation:head,y:hy},
    arm_l:{rotation:2.7*lift},arm_r:{rotation:-2.3*lift},brow_r:{y:-3.4*glance},moustache:{rotation:-.8*tilt}}};
}
function hotspot(t){
  const slide=ease(t,2.48,3.31);
  return {x:956+61*slide,y:420-19*Math.sin(slide*pi*.57)};
}
function ellipse(ctx,x,y,rx,ry,stops){
  if(rx<=0||ry<=0)return;
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  for(const [n,col] of stops)g.addColorStop(n,col);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
const warm=(r,g,b,a)=>'rgba('+r+','+g+','+b+','+unit(a)+')';
async function image(url){const im=new Image();im.src=url.href;await im.decode();return im;}
export async function createGlareEntrance(canvas,{assets=new URL('./assets/',import.meta.url)}={}){
  const assetRoot=new URL(assets,document.baseURI),shared=new URL('star-entrance/',assetRoot);
  const src={room:'interior.webp',closed:'closed-aperture.webp',face:'door.webp',open:'open-leaf.webp',mask:'aperture.webp',shadow:'shadow.png',sheen:'scalp-sheen.png',star:'crown-flash.png'};
  const response=await fetch(new URL('actor.json',shared));if(!response.ok)throw Error('Cannot load character rig');
  const spec=await response.json();
  const [entries,rig,rays]=await Promise.all([Promise.all(Object.entries(src).map(async([id,file])=>[id,await image(new URL(file,shared))])),
    createRig(spec,shared),image(new URL('glare-entrance/rays.webp',assetRoot))]);
  const art=Object.fromEntries(entries);canvas.width=S;canvas.height=H;const ctx=canvas.getContext('2d');
  const project=createDoorProjector(geometry,art.face,art.mask,make);
  const local=make(art.mask.width,art.mask.height),p=local.getContext('2d');
  const matte=make(local.width,local.height),mc=matte.getContext('2d');
  mc.drawImage(art.mask,0,0);mc.globalCompositeOperation='source-in';mc.fillStyle='#fff8e9';mc.fillRect(0,0,local.width,local.height);
  const brushed=make(art.sheen.width,art.sheen.height),bc=brushed.getContext('2d');
  function room(angle,t,light){
    ctx.drawImage(art.room,0,0);
    if(angle<4){ctx.save();ctx.globalAlpha=1-angle/4;ctx.drawImage(art.closed,665,109);ctx.restore();}
    if(!light||angle<=0)return;
    // The furniture takes slightly longer than the figure to recover its colour.
    const level=.72*(1-ease(t,1.80,3.28));
    if(level>0){ctx.save();ctx.globalAlpha=level;ctx.drawImage(matte,apX,apY);ctx.restore();}
  }
  function leaf(angle){
    if(angle<=0){ctx.drawImage(art.face,0,0);return;}
    if(angle>=82){ctx.drawImage(art.open,688,184);return;}
    project(ctx,angle);
  }
  function spill(t,angle){
    const light=ease(angle,3,68)*(1-ease(t,1.13,2.96));
    if(light<=0)return;
    ellipse(ctx,1015,977,278,39,[[0,warm(255,240,172,.44*light)],[.62,warm(255,225,151,.20*light)],[1,'transparent']]);
    ellipse(ctx,1235,482,74,383,[[0,warm(255,223,148,.30*light)],[.60,warm(255,226,152,.11*light)],[1,'transparent']]);
  }
  function veil(t,point){
    if(t>=3.68)return;
    const x=point.x-apX,y=point.y-apY,w=local.width,h=local.height;
    p.clearRect(0,0,w,h);
    const floor=1-ease(t,cues.lightRecedes,2.76);
    const k=ease(t,1.19,3.15),radius=1325*Math.pow(42/1325,k);
    const energy=1-ease(t,2.98,3.68);
    const shaft=bump(t,1.07,1.61,2.78,3.25);
    if(shaft>0){
      p.save();p.translate(x,y);p.rotate(-.10+.11*ease(t,1.24,3.08));p.globalAlpha=.79*shaft;
      const width=2*radius+94;p.drawImage(rays,-width*.5,-width*.5,width,width);p.restore();
    }
    ellipse(p,x,y,radius*1.06,radius,[[0,warm(255,255,250,energy)],[.32,warm(255,254,241,.97*energy)],
      [.53,warm(255,248,212,.92*energy)],[.70,warm(255,233,170,.57*energy)],[.87,warm(255,210,123,.16*energy)],[1,'transparent']]);
    const streak=bump(t,1.24,1.93,2.79,3.43);
    if(streak>0){
      const width=36+231*(1-ease(t,1.83,3.36));
      p.save();p.translate(x,y);p.rotate(-.075);
      ellipse(p,0,0,width,3+8*(1-k),[[0,warm(255,255,250,.82*streak)],[.22,warm(255,249,207,.75*streak)],[.58,warm(255,208,138,.37*streak)],[1,'transparent']]);
      p.restore();
    }
    if(floor>0){p.fillStyle=warm(255,253,242,floor);p.fillRect(0,0,w,h);}
    p.globalCompositeOperation='destination-in';p.drawImage(art.mask,0,0);p.globalCompositeOperation='source-over';
    ctx.drawImage(local,apX,apY);
  }
  function crown(t,s,spot){
    if(t<2.39||t>=4.32)return;
    ctx.save();use(ctx,s.head);
    const coat=bump(t,2.39,2.72,3.62,4.12);
    if(coat>0){
      const band=-12+152*ease(t,2.45,3.68),g=bc.createLinearGradient(band-27,0,band+27,0);
      g.addColorStop(0,'transparent');g.addColorStop(.36,'white');g.addColorStop(.65,'white');g.addColorStop(1,'transparent');
      bc.clearRect(0,0,brushed.width,brushed.height);bc.drawImage(art.sheen,0,0);bc.globalCompositeOperation='destination-in';
      bc.fillStyle=g;bc.fillRect(0,0,brushed.width,brushed.height);bc.globalCompositeOperation='source-over';
      ctx.globalAlpha=coat;ctx.drawImage(brushed,918,395);ctx.globalAlpha=1;
    }
    function flash(x,y,power,size,rot){
      if(power<=0)return;
      const d=size*(.12+.88*power);
      ellipse(ctx,x,y,d*.62,d*.34,[[0,warm(255,255,246,power*.94)],[.23,warm(255,235,158,.61*power)],[.69,warm(255,196,95,.13*power)],[1,'transparent']]);
      ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.globalAlpha=unit(power*2);
      ctx.drawImage(art.star,-d/2,-d/2,d,d);ctx.restore();
    }
    const peak=bump(t,2.67,cues.crownFlash,3.18,3.56);
    flash(spot.x,spot.y,peak,183,-.44+.25*ease(t,2.65,3.56));
    const secondary=bump(t,3.40,3.59,3.61,3.94);
    flash(1036,404,secondary,59,.20);
    const last=bump(t,3.76,3.88,3.90,4.19);
    flash(1043,406,last,19,-.1);ctx.restore();
  }
  function draw(seconds,{layer='scene',actor=true,light=true,glint=true}={}){
    const t=Math.min(duration,Math.max(0,seconds)),angle=82*ease(t,.08,cues.doorOpen);
    const s=poseAt(t),spot=hotspot(t),point=s.head.transformPoint(new DOMPoint(spot.x,spot.y));
    const on=name=>layer==='scene'||layer===name;
    ctx.clearRect(0,0,S,H);
    if(on('room'))room(angle,t,light);
    // Fully overexposed frames deliberately contain no visible actor, even at the anti-aliased edge.
    if(actor && t>cues.lightRecedes && on('actor')){ctx.drawImage(art.shadow,816,931);rig.draw(ctx,s.pose);}
    if(light&&angle>0&&on('veil'))veil(t,point);
    if(light&&on('spill'))spill(t,angle);
    if(actor&&glint&&on('crown'))crown(t,s,spot);
    if(on('door'))leaf(angle);
  }
  draw(0);return {draw,duration,cues};
}
