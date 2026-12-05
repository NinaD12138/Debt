import {createDoorProjector} from './door-slam-projection.mjs';

export const duration = 3.6;
export const cues = Object.freeze({grip: 0.43, swing: 0.49, slam: 0.8});
const W=1920, H=1080, rad=Math.PI/180;
const pivot={leg_l:[879,859,963.76,871.09],leg_r:[1051,859,1063.9,871.09],
  arm_l:[857,740,970.86,748.29],arm_r:[1056,728,1061.77,737.65],
  torso:[940,708],collar:[974,734],head:[853,384,1012.76,733.39]};
const plateFiles={room:'interior.webp',back:'closed-aperture.webp',face:'door.webp',
  open:'open-leaf.webp',mask:'aperture.webp',atlas:'debris-atlas.png',powder:'plaster-dust.png'};
const projection={sourceBounds:[670,113,581,875],hinge:[696.79,598.25],
  vanishingPoint:[960,525],cameraDistance:1500,thickness:10,aperture:{x:671,y:115}};
const clamp=x=>Math.max(0,Math.min(1,x));
function smooth(t,a,b){const x=clamp((t-a)/(b-a));return x*x*(3-2*x);}
function mix(a,b,t){return a+(b-a)*t;}
function angleAt(t){
  const f=clamp((t-cues.swing)/(cues.slam-cues.swing));
  return 82*(1-(.13*f+.87*f*f));
}
function freeEdge(angle){
  const u=534,z=u*Math.sin(angle*rad)/1500;
  return [(696.79+u*Math.cos(angle*rad)+960*z)/(1+z),(821+525*z)/(1+z)];
}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function transform(ctx,m){ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);}
function pivotMatrix(px,py,rot,sx=1,sy=1){
  return new DOMMatrix().translate(px,py).rotate(rot).scale(sx,sy).translate(-px,-py);
}
function stonePosition(p,t){
  const age=t-p.t, fall=Math.min(age,p.land);
  const drift=p.kind==='plaster'?9*Math.sin(4*fall+p.phase)*Math.sin(Math.PI*fall/p.land):0;
  let x=p.x+p.vx*fall+drift,y=p.y+p.vy*fall+.5*p.g*fall*fall,rotation=p.angle+p.spin*fall;
  let contact=age-p.land,flight=2*p.up/p.g,up=p.up;
  if(contact>=0){
    x+=p.vx*.34*(1-Math.exp(-4*contact))/4;
    // Each arc starts and finishes at floor level. Angular motion also settles.
    let elapsed=contact;
    for(let i=0;i<2 && elapsed>=flight;i++){elapsed-=flight;up*=.36;flight=2*up/p.g;}
    y=p.floor-(elapsed<flight ? Math.max(0,up*elapsed-.5*p.g*elapsed*elapsed) : 0);
    rotation+=p.spin*.18*(1-Math.exp(-5*contact));
  }
  return {x,y,rotation,contact};
}

export async function createDoorSlam(target,{assetBase=new URL('./assets/door-slam/',import.meta.url)}={}){
  const base=new URL(assetBase,document.baseURI);
  const files={...plateFiles,shadow:'shadow.png'};
  for(const key of Object.keys(pivot))files[key]=key+'.png';
  const [spec,entries]=await Promise.all([
    fetch(new URL('motion.json',base)).then(r=>{if(!r.ok)throw Error('Cannot load door slam motion');return r.json();}),
    Promise.all(Object.entries(files).map(async([id,file])=>{
      const img=new Image();img.src=new URL(file,base).href;await img.decode();return [id,img];
    }))
  ]);
  const img=Object.fromEntries(entries), hit=spec.hit;
  const project=createDoorProjector(projection,img.face,img.mask,canvas);
  target.width=W;target.height=H;
  const ctx=target.getContext('2d');
  function drawPart(id,m){
    const [x,y]=pivot[id];ctx.save();transform(ctx,m);ctx.drawImage(img[id],x,y);ctx.restore();
  }
  function drawActor(t,angle){
    const reach=smooth(t,.035,cues.grip),push=smooth(t,cues.swing,.755);
    const rock=Math.sin(Math.PI*push);
    const x=-54*reach+100*push, y=-13*reach+5*push-5*rock;
    const body=new DOMMatrix().translate(x,y).multiply(pivotMatrix(1013,948,-2.3*reach+4.6*push,1-.035*reach,1-.024*reach));
    const upper=body.multiply(pivotMatrix(1013,862,-4.2*reach+12*push));
    ctx.save();ctx.globalAlpha=.88+.12*(1-reach);ctx.drawImage(img.shadow,816+x*.82,931+y*.6);ctx.restore();
    for(const [id,tilt] of [['leg_l',6*reach-9*push],['leg_r',-7*reach+12*push]]){
      const [, ,px,py]=pivot[id];drawPart(id,body.multiply(pivotMatrix(px,py,tilt)));
    }
    const [sx,sy]=pivot.arm_l.slice(2), hx=881,hy=832;
    const start=upper.transformPoint(new DOMPoint(hx,hy));
    const edge=freeEdge(Math.max(angle,angleAt(.702)));
    const follow=smooth(t,.69,.765);
    const handX=mix(start.x,mix(edge[0]+5,1017,follow),reach);
    const handY=mix(start.y,mix(edge[1]+5,758,follow),reach);
    const local=upper.inverse().transformPoint(new DOMPoint(handX,handY));
    const dx=hx-sx,dy=hy-sy,ref=Math.atan2(dy,dx)/rad;
    const turn=Math.atan2(local.y-sy,local.x-sx)/rad;
    const scale=Math.hypot(local.x-sx,local.y-sy)/Math.hypot(dx,dy);
    const arm=upper.translate(sx,sy).rotate(turn).scale(scale,1).rotate(-ref).translate(-sx,-sy);
    drawPart('arm_l',arm);drawPart('torso',upper);
    drawPart('arm_r',upper.multiply(pivotMatrix(1061.77,737.65,-11*reach+25*push)));
    drawPart('collar',upper);
    drawPart('head',upper.multiply(pivotMatrix(1012.76,733.39,1.6*reach-6*push)));
    return arm;
  }
  function drawLeaf(t,angle){
    if(t<=cues.swing){ctx.drawImage(img.open,688,184);return;}
    if(angle<=0){ctx.drawImage(img.face,0,0);return;}
    project(ctx,angle);
    if(t<cues.swing+.055){
      ctx.save();ctx.globalAlpha=1-smooth(t,cues.swing,cues.swing+.055);ctx.drawImage(img.open,688,184);ctx.restore();
    }
  }
  function dust(x,y,w,h,alpha,tilt=0){
    if(alpha<=0)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(tilt);ctx.globalAlpha=alpha;
    ctx.drawImage(img.powder,-w*.5,-h*.5,w,h);ctx.restore();
  }
  function drawDust(age,t){
    if(age<=0)return;
    const spots=[[746,63,-72,.02],[826,31,30,.09],[1110,28,42,.044],[1182,76,90,.018],[695,151,-59,.01],[1227,146,76,0],[474,-14,-68,.14],[1505,-16,55,.18],[904,-10,-45,.24]];
    for(const [x,y,drift,delay] of spots){
      const a=age-delay;if(a<=0||a>=1.05)continue;
      const s=1-Math.exp(-4*a),al=.74*smooth(a,0,.07)*(1-smooth(a,.19,1.05));
      dust(x+drift*s,y+20*s+82*a*a,56+165*s,22+82*s,al,drift*.002);
    }
    for(const p of spec.particles){
      if(p.kind!=='stone')continue;
      const a=t-(p.t+p.land);
      if(a<=0||a>.43||p.floor>1085)continue;
      dust(p.x+p.vx*p.land,p.floor-6-18*a,24+150*a,9+41*a,.5*smooth(a,0,.027)*(1-smooth(a,.05,.43)));
    }
  }
  function drawDebris(t){
    for(const p of spec.particles){
      if(t<p.t)continue;
      const {x,y,rotation,contact}=stonePosition(p,t);
      if(y< -30 || y>1100)continue;
      if(p.kind==='stone' && y>p.floor-95){
        const v=clamp(1-(p.floor-y)/95);
        ctx.fillStyle='rgba(74,55,41,'+(v*.24)+')';
        ctx.beginPath();ctx.ellipse(x+2,p.floor+p.size*.19,p.size*(.21+.19*v),1.3+p.size*.045,0,0,2*Math.PI);ctx.fill();
      }
      ctx.save();ctx.translate(x,y);
      if(p.kind==='stone'&&contact<0&&y>220){
        const trail=clamp((y-220)/520);
        ctx.strokeStyle='rgba(92,73,55,'+(.18*trail)+')';ctx.lineWidth=1.25;
        ctx.beginPath();ctx.moveTo(-p.size*.11,-p.size*.35);ctx.lineTo(-p.size*.11-p.vx*.011,-p.size*.35-17*trail);ctx.stroke();
      }
      ctx.rotate(rotation);
      ctx.globalAlpha=p.alpha;
      const cell=96,side=p.size*1.43;
      ctx.drawImage(img.atlas,(p.tile%6)*cell,Math.floor(p.tile/6)*cell,cell,cell,-side/2,-side/2,side,side);
      ctx.restore();
    }
  }
  function draw(seconds,{room=true,actor=true,door=true,dust=true,debris=true,shake=true}={}){
    const t=Math.min(duration,Math.max(0,seconds)),age=t-hit,angle=angleAt(t);
    ctx.clearRect(0,0,W,H);ctx.save();
    if(shake&&age>=0&&age<.48){
      const env=Math.exp(-age*11)*(1-smooth(age,.38,.48));
      ctx.translate(960+env*9*Math.cos(age*70),540+env*12*Math.cos(age*61));
      ctx.rotate(env*.0028*Math.cos(age*73));ctx.scale(1+env*.033,1+env*.033);ctx.translate(-960,-540);
    }
    if(room){
      ctx.drawImage(img.room,0,0);
      if(door && angle<4){
        ctx.save();ctx.globalAlpha=1-angle/4;ctx.drawImage(img.back,665,109);ctx.restore();
      }
    }
    const arm=actor && (angle>0 || !door) ? drawActor(t,angle) : null;
    if(door)drawLeaf(t,angle);
    // The fingertips hook around the exposed edge only while it is in reach.
    if(arm && door && t>.31 && t<.68){
      ctx.save();ctx.globalAlpha=smooth(t,.31,.385)*(1-smooth(t,.627,.68));
      transform(ctx,arm);ctx.drawImage(img.arm_l,0,69,51,43,857,809,51,43);ctx.restore();
    }
    if(dust)drawDust(age,t);
    if(debris && age>=0)drawDebris(t);
    ctx.restore();
  }
  draw(0);
  return {duration,cues,draw};
}
