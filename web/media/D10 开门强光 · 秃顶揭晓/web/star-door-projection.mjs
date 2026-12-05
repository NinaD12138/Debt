export function createDoorProjector(config,face,aperture,canvas) {
  const [x0, y0, w, h] = config.sourceBounds;
  const [hingeX] = config.hinge;
  const [vx, vy] = config.vanishingPoint;
  const panel = canvas(w,h), slab = canvas(w,h), edge = canvas(w,h);
  const pc = panel.getContext('2d'), sc = slab.getContext('2d'), ec = edge.getContext('2d');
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
  return function drawProjectedDoor(ctx,angle) {
    project(angle);
    ctx.drawImage(slab,x0,y0);
  };
}
