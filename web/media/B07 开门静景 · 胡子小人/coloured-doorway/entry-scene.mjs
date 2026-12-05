import { createRig } from './scene-rig.mjs';

export async function loadEntry(manifestURL = new URL('./manifest.json', import.meta.url)) {
  const url = new URL(manifestURL, document.baseURI);
  const response = await fetch(url);
  if (!response.ok) throw new Error('无法加载场景清单：' + response.status);
  const { rigs } = await response.json();
  return createEntry(rigs.apartment_hall_open, url, createRig);
}

export async function createEntry(spec, baseURL, makeRig) {
  const config = spec.doorAnimation;
  const getImage = async path => {
    const image = new Image();
    image.src = new URL(path, baseURL).href;
    await image.decode();
    return image;
  };
  const [rig, closed, face, aperture] = await Promise.all([
    makeRig(spec, baseURL), getImage(config.closed), getImage(config.source),
    getImage(config.aperture.src)
  ]);
  const canvas = (width, height) => {
    const value = document.createElement('canvas');
    value.width = width; value.height = height;
    return value;
  };
  const [x0, y0, w, h] = config.sourceBounds;
  const [hingeX] = config.hinge;
  const [vx, vy] = config.vanishingPoint;
  const panel = canvas(w,h), slab = canvas(w,h), edge = canvas(w,h);
  const pc = panel.getContext('2d'), sc = slab.getContext('2d'), ec = edge.getContext('2d');
  const back = canvas(rig.width, rig.height), bc = back.getContext('2d');
  let cacheKey = '';
  function project(angle) {
    const radians = angle * Math.PI / 180;
    const cosine = Math.cos(radians), depth = Math.sin(radians) / config.cameraDistance;
    const toScreen = u => (hingeX + u*cosine + vx*u*depth)/(1+u*depth);
    const toLocal = x => (x-hingeX)/(cosine+(vx-x)*depth);
    const left = Math.max(x0,Math.floor(toScreen(x0-hingeX)));
    const right = Math.min(x0+w,Math.ceil(toScreen(x0+w-hingeX)));
    pc.clearRect(0,0,w,h);
    for (let x=left;x<right;x++) {
      const a=Math.max(x0,hingeX+toLocal(x));
      const b=Math.min(x0+w,hingeX+toLocal(x+1));
      if (b<=a) continue;
      const z=toLocal(x+.5)*depth;
      const top=(y0+vy*z)/(1+z);
      pc.drawImage(face,a,y0,b-a,h,x-x0,top-y0,1,h/(1+z));
    }
    pc.globalCompositeOperation='source-atop';
    pc.fillStyle='rgba(0,0,0,'+(.22*Math.sin(radians))+')';pc.fillRect(0,0,w,h);
    pc.globalCompositeOperation='source-over';
    ec.clearRect(0,0,w,h);ec.drawImage(panel,0,0);
    ec.globalCompositeOperation='source-in';ec.fillStyle='#5b351c';ec.fillRect(0,0,w,h);
    ec.globalCompositeOperation='source-over';
    sc.clearRect(0,0,w,h);
    const thickness=Math.round(config.thickness*Math.sin(radians));
    for(let d=thickness;d>=1;d--) sc.drawImage(edge,d,0);
    sc.drawImage(panel,0,0);
    sc.globalCompositeOperation='destination-in';
    sc.drawImage(aperture,config.aperture.x-x0,config.aperture.y-y0);
    sc.globalCompositeOperation='source-over';
  }
  return {
    width:rig.width, height:rig.height, maxAngle:config.openAngle,
    draw(ctx, { angle=config.openAngle, visitor=true, mouth='open' } = {}) {
      ctx.clearRect(0,0,rig.width,rig.height);
      angle=Math.max(0,Math.min(config.openAngle,angle));
      if(angle===0){ ctx.drawImage(closed,0,0); return; }
      const pose = {
        visitor: { visible: visitor },
        actor_mouth: { visible: mouth !== 'closed' },
        actor_lower_lip: { y: mouth === 'closed' ? -5 : 0 }
      };
      if(angle===config.openAngle){ rig.draw(ctx,pose); return; }
      const nextKey=visitor+'|'+mouth;
      if(cacheKey!==nextKey){
        bc.clearRect(0,0,rig.width,rig.height);rig.draw(bc,{...pose,leaf_rig:{visible:false}});
        cacheKey=nextKey;
      }
      ctx.drawImage(back,0,0);project(angle);ctx.drawImage(slab,x0,y0);
    }
  };
}
