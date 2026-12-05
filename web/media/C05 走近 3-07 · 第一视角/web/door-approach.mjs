// Eye-height walk to flat 3-07. Wide co-ordinates are in the 1536 × 864 plate;
// near co-ordinates are in the 1920 × 1080 knock plate. Pairs mark the same feature.
export const duration = 5.6;
const WIDTH = 1920, HEIGHT = 1080;
const [horizontal,vertical] = [[[0, -9300], [180, -5650], [392, -2750], [548, -1180], [643, -225], [671, 0], [710, 162], [742, 332], [810, 616], [823, 661], [889, 962], [952, 1258], [978, 1375], [1051, 1800], [1061, 1920], [1108, 2390], [1200, 3480], [1350, 5680], [1536, 9400]], [[0, -4650], [100, -2400], [190, -730], [240, -145], [269, 0], [273, 17], [291.5, 94], [298, 110], [319, 219], [376, 449], [414, 584], [505, 983], [509, 995], [517, 1055], [522, 1080], [553, 1300], [645, 2200], [755, 3980], [864, 6000]]];
const bounds = {left:400,top:330,width:2720,height:1810};
const steps = [.04,.65,1.20,1.71,2.23,2.73,3.25,3.74,4.27,4.83,5.40];
const clamp=x=>Math.max(0,Math.min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
function ease(x){x=clamp(x);return x*x*(3-2*x);}
function travel(x){
  const r=.14;x=clamp(x);
  if(x<r)return x*x/(2*r*(1-r));
  if(x>1-r)return 1-(1-x)**2/(2*r*(1-r));
  return (x-r/2)/(1-r);
}
function gait(t){
  for(let k=1;k<steps.length;k++)if(t<=steps[k])return k-1+clamp((t-steps[k-1])/(steps[k]-steps[k-1]));
  return steps.length-1;
}
export function sampleCamera(seconds){
  const t=duration*clamp(Number(seconds)/duration||0);
  const phase=gait(t)*Math.PI;
  const amp=ease((t-.04)/.55)*ease((5.4-t)/.75);
  const side=Math.sin(phase-.33), impact=Math.cos(phase*2+.1)+.22*Math.cos(phase*4+.62);
  const distance=travel((t-.04)/5.36);
  const p=distance+.0028*Math.sin(phase*2-.35)*amp;
  // Perspective advance: the foreground pillars travel through a greater angle.
  const advance=p*(1-.62)/(1-.62*p);
  return {
    progress:distance, advance, x:(10.7*side+2.1*Math.sin(phase+.56))*amp,
    y:(-8.4*impact+1.1*Math.sin(phase-.68))*amp,
    roll:(1.03*side+.09*Math.sin(phase*3+.55))*Math.PI/180*amp,
    detail:ease((distance-.045)/.42)
  };
}
function positions(knots,c){
  return knots.map(([far,near])=>mix(far,near*.8,c.advance));
}
function glRenderer(wide,atlas) {
  const surface=document.createElement('canvas');surface.width=WIDTH;surface.height=HEIGHT;
  const gl=surface.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!gl)return null;
  if(gl.getParameter(gl.MAX_TEXTURE_SIZE)<bounds.width ||
     gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)<48 ||
     !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT).precision){
    gl.getExtension('WEBGL_lose_context')?.loseContext();return null;
  }
  // Sorted screen landmarks map continuously through both art plates. All map
  // segments meet at a shared point, including those on the sill and the mat.
  const axisSource=(axis,knots)=>`
    uniform float screen${axis}[${knots.length}];
    vec2 map${axis}(float q){
      ${knots.slice(1).map(([f,n],i)=>`
        ${i<knots.length-2?'if(q<=screen'+axis+'['+(i+1)+'])':''}{
          float a=(q-screen${axis}[${i}])/(screen${axis}[${i+1}]-screen${axis}[${i}]);
          return mix(vec2(${knots[i][0].toFixed(3)},${knots[i][1].toFixed(3)}),vec2(${f.toFixed(3)},${n.toFixed(3)}),a);
        }`).join('')}
    }`;
  const fragment=`precision highp float;
    uniform sampler2D wideArt,nearArt; uniform vec2 head; uniform float roll, detail;
    ${axisSource('X',horizontal)} ${axisSource('Y',vertical)}
    void main(){
      vec2 q=vec2(gl_FragCoord.x,1080.-gl_FragCoord.y)*.8-vec2(768.,432.)-head;
      float c=cos(roll),s=sin(roll);
      q=vec2(c*q.x+s*q.y,-s*q.x+c*q.y)+vec2(768.,432.);
      vec2 xx=mapX(q.x),yy=mapY(q.y);
      vec4 far=texture2D(wideArt,vec2(xx.x/1536.,yy.x/864.));
      vec2 uv=(vec2(xx.y,yy.y)+vec2(400.,330.))/vec2(2720.,1810.);
      vec2 edge=min(uv,1.-uv)*vec2(2720.,1810.);
      float weight=detail*smoothstep(0.,120.,min(edge.x,edge.y));
      gl_FragColor=mix(far,texture2D(nearArt,uv),weight);
    }`;
  const program=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'],[gl.FRAGMENT_SHADER,fragment]]){
    const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program,sh);gl.deleteShader(sh);
  }
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
  const textures=[wide,atlas].map((im,i)=>{
    const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
    gl.uniform1i(gl.getUniformLocation(program,i?'nearArt':'wideArt'),i);return tex;
  });
  const loc=Object.fromEntries(['screenX[0]','screenY[0]','head','roll','detail'].map(k=>[k,gl.getUniformLocation(program,k)]));
  return {draw(ctx,c,x,y){
    gl.uniform1fv(loc['screenX[0]'],x);gl.uniform1fv(loc['screenY[0]'],y);
    gl.uniform2f(loc.head,c.x,c.y);gl.uniform1f(loc.roll,c.roll);gl.uniform1f(loc.detail,c.detail);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);ctx.drawImage(surface,0,0);
  },dispose(){textures.forEach(v=>gl.deleteTexture(v));gl.deleteProgram(program);gl.deleteBuffer(buf);gl.getExtension('WEBGL_lose_context')?.loseContext();}};
}
function canvasRenderer(wide,atlas){
  return {draw(ctx,c,x,y){
    ctx.save();ctx.scale(1.25,1.25);ctx.translate(768+c.x,432+c.y);ctx.rotate(c.roll);ctx.translate(-768,-432);
    for(let j=0;j<y.length-1;j++)for(let i=0;i<x.length-1;i++){
      if(x[i+1]<-40||x[i]>1576||y[j+1]<-40||y[j]>904)continue;
      const [fw,nw]=horizontal[i],[fe,ne]=horizontal[i+1],[ft,nt]=vertical[j],[fb,nb]=vertical[j+1];
      const dw=x[i+1]-x[i],dh=y[j+1]-y[j];
      ctx.globalAlpha=1;ctx.drawImage(wide,fw,ft,fe-fw,fb-ft,x[i],y[j],dw+.45,dh+.45);
      const left=Math.max(nw,-bounds.left),right=Math.min(ne,bounds.width-bounds.left);
      const top=Math.max(nt,-bounds.top),bottom=Math.min(nb,bounds.height-bounds.top);
      if(right<=left||bottom<=top)continue;
      ctx.globalAlpha=c.detail;
      ctx.drawImage(atlas,left+bounds.left,top+bounds.top,right-left,bottom-top,x[i]+dw*(left-nw)/(ne-nw),y[j]+dh*(top-nt)/(nb-nt),dw*(right-left)/(ne-nw)+.45,dh*(bottom-top)/(nb-nt)+.45);
    }ctx.restore();
  },dispose(){}};
}
function bitmap(url){
  return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Could not load '+url));im.src=url;});
}
export async function createDoorApproach(canvas,{assetRoot=new URL('./assets/door-approach/',import.meta.url)}={}){
  const root=new URL(assetRoot,document.baseURI);
  const [wide,end,atlas]=await Promise.all(['gallery.webp','threshold.png','landing-atlas.webp'].map(n=>bitmap(new URL(n,root))));
  canvas.width=WIDTH;canvas.height=HEIGHT;
  const ctx=canvas.getContext('2d');
  const renderer=glRenderer(wide,atlas)??canvasRenderer(wide,atlas);
  function draw(seconds,{layer='scene'}={}){
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,WIDTH,HEIGHT);
    if(layer!=='scene'&&layer!=='background')return;
    const c=sampleCamera(seconds);
    if(c.progress===0){ctx.drawImage(wide,0,0,WIDTH,HEIGHT);return;}
    if(c.progress===1){ctx.drawImage(end,0,0);return;}
    renderer.draw(ctx,c,positions(horizontal,c),positions(vertical,c));
  }
  draw(0);return {duration,draw,dispose:()=>renderer.dispose()};
}
