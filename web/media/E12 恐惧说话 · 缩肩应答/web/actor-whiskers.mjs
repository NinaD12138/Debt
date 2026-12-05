// Transform each column before rotating the complete head. No cut through the middle of the hair.
export function whiskerPainter(detail){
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

