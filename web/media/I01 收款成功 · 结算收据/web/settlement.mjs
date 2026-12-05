const artRoot = new URL('./assets/settlement/', import.meta.url);
export const duration = 4.60;
export const cues = Object.freeze({ deposit: 1.48, countStart: 1.58, countEnd: 2.44, stamp: 2.97 });
const example = { amount: 120, currency: 'RM', unit: '3-07', collector: '018' };
const en = { office:'COLLECTIONS OFFICE', title:'Collection receipt', unit:'Unit', collector:'Collector no.', amount:'Amount received' };
const formatter=new Intl.NumberFormat('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const mix=(a,b,k)=>a+(b-a)*k;
const smooth=x=>{const v=clamp(x);return v*v*(3-2*v)};
const ramp=(t,a,b)=>smooth((t-a)/(b-a));
const radians=degrees=>degrees*Math.PI/180;
function track(t,frames){
  if(t<=frames[0][0]) return frames[0].slice(1);
  for(let i=1;i<frames.length;i++){
    if(t>frames[i][0])continue;
    const a=frames[i-1],b=frames[i],k=ramp(t,a[0],b[0]);
    return a.slice(1).map((v,j)=>mix(v,b[j+1],k));
  }
  return frames.at(-1).slice(1);
}
function transform(c,x,y,angle=0,scale=1){c.translate(x,y);c.rotate(radians(angle));c.scale(scale,scale)}
function normalise(data){
  const value=data.amount??example.amount;
  if(!Number.isFinite(value)||value<0||!Number.isSafeInteger(Math.round(value*100)))throw new RangeError('amount 应为可用分表示的非负金额');
  return {cents:Math.round(value*100),currency:String(data.currency??example.currency),unit:String(data.unit??example.unit),
    collector:String(data.collector??example.collector),labels:{...en,...data.labels}};
}
function fitted(c,text,x,y,maxWidth,fontSize,family,weight='normal'){
  c.font=weight+' '+fontSize+'px '+family;
  const width=c.measureText(text).width;
  if(width>maxWidth)c.font=weight+' '+(fontSize*maxWidth/width)+'px '+family;
  c.fillText(text,x,y);
}
const sheetFrames=[
 [.38,1888,1086,11,.91],[.64,1738,899,8,.94],[1.12,1245,528,-3.7,1],
 [1.36,1257,539,-2.5,1],[2.97,1257,539,-2.5,1],[3.015,1258,543,-2.33,.998],
 [3.11,1257,539,-2.5,1]
];
const handPath=[[0,736,923,1.29,-5],[.18,736,923,1.29,-5],[.68,742,858,1.23,-6],[1.19,554,709,1.14,-9],
 [1.48,464,677,1.12,-10],[1.66,464,677,1.12,-10],[1.83,409,765,1.13,-15],[2.15,192,1197,1.22,-19],[2.35,111,1495,1.22,-20]];
const notePath=[[0,736,923,1.28,-7],[.18,736,923,1.28,-7],[.68,742,858,1.30,-9],[1.19,554,709,1.34,-11],
 [1.48,464,677,1.36,-12],[1.57,463,679,1.36,-12],[1.68,464,678,1.36,-12]];
const penPath=[[2.49,380,-990,32,.98],[2.71,76,-370,15,1.13],[2.85,6,-86,3,1.27],
 [2.97,0,0,0,1.27],[3.055,0,0,0,1.27],[3.20,31,-155,6,1.22],[3.48,190,-520,17,1.07],[3.68,360,-1000,27,1]];
async function loadImage(url){const im=new Image();im.src=url;await im.decode();return im;}
// Create soft shadows from the actual silhouette once instead of blurring every frame.
function makeShadow(im,blur){
  const pad=Math.ceil(blur*3)+2,canvas=document.createElement('canvas');
  canvas.width=im.naturalWidth+2*pad;canvas.height=im.naturalHeight+2*pad;
  const c=canvas.getContext('2d');c.filter='blur('+blur+'px)';c.drawImage(im,pad,pad);
  c.filter='none';c.globalCompositeOperation='source-in';c.fillStyle='#30271c';c.fillRect(0,0,canvas.width,canvas.height);
  return {canvas,pad};
}
export async function createSettlement(canvas,options={}){
  const result=normalise(options);
  const mood=options.openingMood??'angry';
  if(!['calm','angry'].includes(mood))throw new RangeError('openingMood 应为 calm 或 angry');
  const resources={door:mood+'-doorway.jpg',desk:'desk.webp',stock:'receipt-stock.png',cash:'green-notes.png',
    hand:'player-hand.png',thumb:'player-thumb.png',badge:'badge.png',tool:'stamp-tool.png',ink:'received-ink.png'};
  const images=Object.fromEntries(await Promise.all(Object.entries(resources).map(async([key,file])=>[key,await loadImage(new URL(file,artRoot))])));
  const shadows={};for(const [k,b] of [['stock',12],['badge',12],['cash',10],['tool',11]])shadows[k]=makeShadow(images[k],b);
  canvas.width=1920;canvas.height=1080;const c=canvas.getContext('2d');
  function cast(k,x,y,w,h,opacity){
    const {canvas:sh,pad}=shadows[k],im=images[k],sx=w/im.naturalWidth,sy=h/im.naturalHeight;
    c.save();c.globalAlpha*=opacity;c.drawImage(sh,x-pad*sx,y-pad*sy,sh.width*sx,sh.height*sy);c.restore();
  }
  function officeMark(x,y){
    c.save();c.translate(x,y);c.rotate(-Math.PI/4);c.fillStyle='#2b5548';c.fillRect(-13,-13,26,26);
    c.fillStyle='#efe0ba';c.fillRect(-4,-4,8,8);c.restore();
  }
  function receipt(t,inkOnly=false){
    const [x,y,rot,scale]=track(t,sheetFrames);c.save();transform(c,x,y,rot,scale);c.translate(-446,-392);
    if(inkOnly){
      if(t>=cues.stamp){
        transform(c,597,674,-7);c.globalAlpha*=ramp(t,cues.stamp+.065,cues.stamp+.142);
        c.drawImage(images.ink,-179,-52.5,358,105);
      }
      c.restore();return;
    }
    cast('stock',10,16,892,784,.42);
    c.drawImage(images.stock,0,0);
    officeMark(80,76);c.fillStyle='#285045';
    fitted(c,result.labels.office,111,85,625,26,'Arial, sans-serif','bold');
    c.fillRect(64,113,761,3);c.fillRect(64,120,761,1);
    c.fillStyle='#352c22';fitted(c,result.labels.title,62,222,762,78,'Georgia, serif','bold');
    c.fillStyle='#615a46';fitted(c,result.labels.unit,66,298,318,26,'Georgia, serif');
    fitted(c,result.labels.collector,491,298,320,26,'Georgia, serif');
    c.fillStyle='#3a3930';fitted(c,result.unit,64,350,337,44,'Georgia, serif','bold');
    fitted(c,result.collector,487,350,330,44,'Georgia, serif','bold');
    c.fillStyle='#99947a';c.fillRect(65,380,759,2);
    if(options.showAmount===false){c.restore();return;}
    c.fillStyle='#365247';fitted(c,result.labels.amount,64,438,757,34,'Georgia, serif');
    if(t>=cues.countStart){
      const progress=clamp((t-cues.countStart)/(cues.countEnd-cues.countStart));
      const k=Math.min(1,Math.floor(progress*14)/14);
      const counted=Math.round(result.cents*(1-(1-k)**2));
      const number=formatter.format(counted/100);
      c.save();c.globalAlpha*=ramp(t,cues.countStart,cues.countStart+.09);c.fillStyle='#244c40';
      c.font='bold 44px Georgia, serif';
      const prefixWidth=Math.min(205,c.measureText(result.currency).width);
      fitted(c,result.currency,65,551,205,44,'Georgia, serif','bold');
      fitted(c,number,65+prefixWidth+24,555,733-prefixWidth,98,'Georgia, serif','bold');
      c.restore();
    }
    c.restore();
  }
  function stampTool(t){
    if(t<penPath[0][0]||t>penPath.at(-1)[0])return;
    const [dx,dy,rot,scale]=track(t,penPath),[px,py,paperRot,ss]=track(t,sheetFrames);
    c.save();transform(c,px,py,paperRot,ss);c.translate(597-446,674-392);c.rotate(radians(-7));
    c.save();const height=clamp(-dy/570);c.globalAlpha*=1-height;
    cast('tool',-158+26*height,-274+21*height,312,280,.20+.13*(1-height));c.restore();
    transform(c,dx,dy,rot,scale);c.drawImage(images.tool,-141,-278,280,300);c.restore();
  }
  function draw(seconds,{layer='scene'}={}){
    const t=clamp(Number.isFinite(seconds)?seconds:0,0,duration),blend=ramp(t,.36,.78);
    const want=k=>layer==='scene'||layer===k;
    c.clearRect(0,0,1920,1080);
    if(want('background')){
      if(blend<1)c.drawImage(images.door,0,0,1920,1080);
      if(blend>0){c.save();c.globalAlpha=blend;c.drawImage(images.desk,0,0,1920,1080);c.restore()}
    }
    if(want('badge')&&blend>0){
      c.save();c.globalAlpha=blend;transform(c,474,355,-12);
      cast('badge',-102+6,-124+9,204,247,.54);c.drawImage(images.badge,-102,-124,204,247);c.restore();
    }
    if(want('receipt')&&t>.38){
      c.save();c.globalAlpha=ramp(t,.38,.80);receipt(t);c.restore();
    }
    if(want('stampInk')&&t>=cues.stamp)receipt(t,true);
    const [hx,hy,hs,hr]=track(t,handPath),[nx,ny,ns,nr]=track(t,notePath);
    if(want('cashShadow')&&blend>0){
      c.save();c.globalAlpha=blend;transform(c,nx,ny,nr,ns);const above=1-ramp(t,.74,1.50);
      cast('cash',-39+5+9*above,-89+7+19*above,286,134,.32-.13*above);c.restore();
    }
    if(want('handBack')&&t<2.35){c.save();transform(c,hx,hy,hr,hs);c.drawImage(images.hand,-572,-148);c.restore()}
    if(want('cash')){c.save();transform(c,nx,ny,nr,ns);c.drawImage(images.cash,-39,-89,286,134);c.restore()}
    if(want('thumb')&&t<1.83){
      c.save();c.globalAlpha=1-ramp(t,1.62,1.83);transform(c,hx,hy,hr,hs);c.drawImage(images.thumb,472-572,127-148);c.restore();
    }
    if(want('stampTool'))stampTool(t);
  }
  draw(0);return {draw,duration,cues};
}
