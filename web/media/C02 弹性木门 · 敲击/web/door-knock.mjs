const size = [1920, 1080];
const bounds = [670, 113, 581, 875];
const base = new URL('.', import.meta.url);
export const duration = 2;
export const beats = [{time: 0.20, strength: 0.93}, {time: 0.60, strength: 0.86}, {time: 1.05, strength: 1}];
const press = 0.05, hold = 1/60, release = 0.20;
const motionDuration = press + hold + release;

function tension(age) {
  if (age <= 0 || age >= motionDuration) return 0;
  if (age < press) {
    const t = age / press;
    return t*t*(3-2*t);
  }
  if (age <= press + hold) return 1;
  const t = (age - press - hold) / release;
  return (1-t)*(1-t);
}

// An evenly tessellated board forms one continuous surface. The side edges carry the load.
const vert = `
precision highp float;
attribute vec2 pos;
uniform float pull;
uniform float hardwarePass;
varying vec2 uv;
varying float shade;
varying float light;
const vec2 origin = vec2(670.,113.);
const vec2 extent = vec2(581.,875.);
const vec2 centre = vec2(960.,550.);
const vec2 eye = vec2(960.,478.);
float depth(vec2 p) {
  vec2 n=(p-centre)/vec2(279.,432.);
  float span=max(0.,1.-n.x*n.x);
  float lengthwise=clamp(1.-n.y*n.y,0.,1.);
  return pull*.83*span*(.34+.66*lengthwise);
}
vec2 projected(vec2 p) { return eye+(p-eye)/(1.+depth(p)); }
void main() {
  vec2 p=origin+pos*extent;
  uv=p;
  // The centre of the handle rides on the panel, while its round face stays rigid.
  vec2 screen;
  if (hardwarePass>.5) {
    vec2 pivot=vec2(1142.,602.);
    float scale=1./(1.+depth(pivot));
    screen=projected(pivot)+(p-pivot)*scale;
  } else {
    screen=projected(p);
  }
  vec2 dz=vec2(depth(p+vec2(1,0))-depth(p-vec2(1,0)),
               depth(p+vec2(0,1))-depth(p-vec2(0,1)))*.5;
  vec3 normal=normalize(vec3(dz*205.,1.));
  vec3 sun=normalize(vec3(-.66,-.48,1.));
  float diffuse=dot(normal,sun)-sun.z;
  shade=clamp(-diffuse*.54+depth(p)*.092,0.,.37);
  light=clamp(diffuse*.80,0.,.25);
  vec2 ndc=(screen-origin)/extent*2.-1.;
  gl_Position=vec4(ndc.x,-ndc.y,0.,1.);
}`;
const frag = `
precision highp float;
uniform sampler2D wood;
uniform sampler2D fitting;
uniform float hardwarePass;
varying vec2 uv;
varying float shade;
varying float light;
void main(){
  vec2 patch=uv-vec2(1104.,564.);
  vec4 c;
  if(hardwarePass>.5) {
    if(any(lessThan(patch,vec2(-.5)))||any(greaterThan(patch,vec2(76.5,75.5)))) discard;
    c=texture2D(fitting,(patch+vec2(79.,1.))/vec2(156.,77.));
  } else {
    c=texture2D(wood,uv/vec2(1920.,1080.));
    if(all(greaterThanEqual(patch,vec2(0.)))&&all(lessThan(patch,vec2(76.,75.))))
      c=texture2D(fitting,(patch+1.)/vec2(156.,77.));
  }
  if(c.a<.001)discard;
  c.rgb*=1.-shade*vec3(.90,1.05,1.16);
  c.rgb+=(vec3(1.,.84,.57)-c.rgb)*light*smoothstep(.08,.38,c.r);
  gl_FragColor=vec4(c.rgb*c.a,c.a);
}`;

function loadImage(src) {
  return new Promise((resolve,reject)=>{
    const im=new Image();
    im.onload=()=>resolve(im);
    im.onerror=()=>reject(new Error('无法读取木门动画素材 '+src.toString().slice(0,100)));
    im.src=src;
  });
}
function makeSurface(door, fitting) {
  const surface=document.createElement('canvas');
  surface.width=bounds[2]; surface.height=bounds[3];
  const gl=surface.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false});
  if(!gl) throw new Error('此设备无法启用 WebGL，可播放随包的敲门视频。');
  function compile(type,source){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const program=gl.createProgram();
  const shaders=[compile(gl.VERTEX_SHADER,vert),compile(gl.FRAGMENT_SHADER,frag)];
  shaders.forEach(s=>gl.attachShader(program,s));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buf=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  const cols=84,rows=84;
  const positions=new Float32Array((cols+1)*(rows+1)*2);
  for(let r=0;r<=rows;r++){
    for(let c=0;c<=cols;c++){
      const i=2*(r*(cols+1)+c);
      positions[i]=c/cols; positions[i+1]=r/rows;
    }
  }
  gl.bufferData(gl.ARRAY_BUFFER,positions,gl.STATIC_DRAW);
  const indices=new Uint16Array(cols*rows*6);
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const a=r*(cols+1)+c,b=a+cols+1;
      indices.set([a,b,a+1,a+1,b,b+1],(r*cols+c)*6);
    }
  }
  const triangles=gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'pos');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  const textures=[['wood',door],['fitting',fitting]].map(([key,im],i)=>{
    const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
    gl.uniform1i(gl.getUniformLocation(program,key),i);
    return texture;
  });
  const pull=gl.getUniformLocation(program,'pull');
  const hardware=gl.getUniformLocation(program,'hardwarePass');
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  return {
    draw(amount){
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(pull,amount);
      for(const pass of [0,1]){
        gl.uniform1f(hardware,pass);
        gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
      }
      return surface;
    },
    dispose(){
      textures.forEach(t=>gl.deleteTexture(t));gl.deleteBuffer(buf);gl.deleteBuffer(triangles);gl.deleteProgram(program);
      shaders.forEach(s=>gl.deleteShader(s));gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
}

// Input coordinates use the original artboard. draw() can also be driven by a game's clock.
export async function createKnockDoor(canvas, { hallwayURL = new URL('assets/img/hallway.png',base),
  soundURL = new URL('assets/audio/three-knocks.wav',base), muted = false,
  doorURL = new URL('assets/img/door.png',base), fittingURL = new URL('door-knock/fitting.png',base) }={}) {
  const [hallway,door,fitting]=await Promise.all([hallwayURL,doorURL,fittingURL].map(loadImage));
  const surface=makeSurface(door,fitting);
  canvas.width=size[0];canvas.height=size[1];
  const ctx=canvas.getContext('2d');
  const [x,y,w,h]=bounds;
  const hitCanvas=document.createElement('canvas');hitCanvas.width=w;hitCanvas.height=h;
  const hitCtx=hitCanvas.getContext('2d');hitCtx.drawImage(door,x,y,w,h,0,0,w,h);
  const mask=hitCtx.getImageData(0,0,w,h).data;
  function contains(px,py){
    const i=Math.floor(px-x),j=Math.floor(py-y);
    return i>=0&&i<w&&j>=0&&j<h&&mask[(j*w+i)*4+3]>160;
  }
  const sound=new Audio(soundURL);sound.preload='auto';sound.muted=muted;
  let timer=0, active=null, disposed=false;
  ctx.drawImage(hallway,0,0);ctx.drawImage(door,0,0);
  function draw(time,events=beats){
    if(disposed)return;
    // Ignore overlapping strikes, as the interactive entry point does.
    let last=-Infinity, amount=0;
    for(const e of events){
      if(e.time<last+motionDuration||e.time>time)continue;
      last=e.time;
      amount=tension(time-e.time)*Math.max(0,Math.min(1.3,e.strength??1));
    }
    ctx.drawImage(hallway,x,y,w,h,x,y,w,h);
    if(amount>0)ctx.drawImage(surface.draw(amount),x,y);
    else ctx.drawImage(door,x,y,w,h,x,y,w,h);
  }
  function tick(ms){
    if(!active || disposed)return;
    const elapsed=(ms-active.start)/1000;
    draw(elapsed,active.events);
    if(elapsed<duration)timer=requestAnimationFrame(tick);
    else {timer=0;active=null;}
  }
  function start(strength){
    sound.pause();sound.currentTime=0;
    sound.play().catch(()=>{});
    active={start:performance.now(),events:beats.map(b=>({...b,strength:b.strength*strength}))};
    if(!timer)timer=requestAnimationFrame(tick);
  }
  function knock(px=960,py=550,strength=1){
    if(disposed||active||!contains(px,py)||!Number.isFinite(strength)||strength<=0)return false;
    start(Math.min(1.3,strength));return true;
  }
  function replay(){if(!disposed)start(1);}
  function dispose(){
    cancelAnimationFrame(timer);active=null;disposed=true;sound.pause();surface.dispose();
  }
  return {knock,replay,draw,contains,dispose};
}
