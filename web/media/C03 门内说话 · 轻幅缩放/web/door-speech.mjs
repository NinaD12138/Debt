const assetBase = new URL('./assets/img/', import.meta.url);
const canvasWidth = 1920, canvasHeight = 1080;
export const duration = 3.8;

// Each entry is one syllable: onset, duration, stress. The gaps separate three phrases.
const syllables = [
  [0.25, 0.22, 0.60], [0.44, 0.36, 0.97],
  [1.06, 0.26, 0.69], [1.25, 0.21, 0.54], [1.42, 0.30, 0.94],
  [1.66, 0.20, 0.57], [1.80, 0.37, 1.00],
  [2.47, 0.28, 0.84], [2.68, 0.23, 0.63], [2.85, 0.23, 0.69], [3.01, 0.38, 0.91]
];

function clamp(value) { return Math.max(0, Math.min(1, value)); }
function smooth(value) { const x = clamp(value); return x * x * (3 - 2 * x); }

export function demoLevel(seconds) {
  let level = 0;
  for (const [onset, length, stress] of syllables) {
    const beat = (seconds-onset)/length;
    if (beat <= 0 || beat >= 1) continue;
    const attack = smooth(beat/0.24);
    const tail = 1-smooth((beat-0.38)/0.62);
    level = Math.max(level, stress * attack * tail);
  }
  return level;
}

// One stress contracts the panel, punches it forward, then settles it back onto the jamb.
const stressKeys = [
  [0,0], [0.048,-0.36], [0.119,1], [0.155,0.94], [0.265,-0.11], [0.335,0]
];
function stressShape(age) {
  if(age<=0 || age>=0.335)return 0;
  for(let i=1;i<stressKeys.length;i++){
    const [end,to]=stressKeys[i];
    if(age<=end){
      const [start,from]=stressKeys[i-1];
      return from+(to-from)*smooth((age-start)/(end-start));
    }
  }
  return 0;
}
function demoStress(seconds) {
  let impulse=0;
  for(const [onset,,weight] of syllables){
    if(weight>0.75)impulse+=stressShape(seconds-onset)*smooth((weight-0.67)/0.33);
  }
  return impulse;
}

const lineNames = ['inner-wave','outer-wave','upper-ray','middle-ray','lower-ray','door-tremor'];
function imageFrom(url) {
  return new Promise((resolve,reject)=>{
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取 '+url));
    image.src = url;
  });
}

// draw() uses seconds and optional normalized voice level. See the README for audio synchronization.
export async function createDoorSpeech(canvas, { imagesURL = assetBase } = {}) {
  const root = new URL(imagesURL, document.baseURI);
  const [hall, door, ...brushes] = await Promise.all(
    ['hallway.png','door.png', ...lineNames.map(n=>'speech-lines/'+n+'.png')]
      .map(path=>imageFrom(new URL(path,root)))
  );
  const ink = Object.fromEntries(lineNames.map((name,i)=>[name,brushes[i]]));
  canvas.width = canvasWidth; canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');
  const tau = Math.PI*2;

  const pivotX=960, pivotY=631;
  const shadow=document.createElement('canvas');
  // Cache a small, soft silhouette. A small offset at the crest gives the panel depth.
  shadow.width=624;shadow.height=919;
  const shadowCtx=shadow.getContext('2d');
  shadowCtx.filter='blur(5px)';
  shadowCtx.drawImage(door,670,113,581,875,21,22,581,875);
  shadowCtx.filter='none';
  shadowCtx.globalCompositeOperation='source-in';
  shadowCtx.fillStyle='#513328';shadowCtx.fillRect(0,0,shadow.width,shadow.height);

  let lastTime=-Infinity, liveOnset=-Infinity, peak=0, armed=true;
  function liveStress(t,level) {
    if(t<lastTime || t-lastTime>0.4 || level===0){
      armed=true;liveOnset=-Infinity;peak=0;
    }
    lastTime=t;
    if(level<0.38)armed=true;
    if(armed && level>=0.59 && t-liveOnset>=0.21){
      armed=false;liveOnset=t;peak=level;
    }
    const age=t-liveOnset;
    if(age<0.16)peak=Math.max(peak,level);
    return stressShape(age)*(0.37+0.63*smooth((peak-0.59)/0.39));
  }

  function doorPose(t, v, impulse) {
    const sway=Math.sin(t*tau*3.85+0.6*Math.sin(t*tau*1.25));
    const lean=Math.sin(t*tau*1.43-0.9);
    const punch=Math.max(0,impulse);
    const body=v*v;
    const sx=1+0.016*body+0.113*impulse;
    const sy=1+0.008*body+0.068*impulse;
    const dx=v*(7.2*sway+4.2*lean)+5*punch*lean;
    const dy=v*(3.3*Math.sin(t*tau*3.65-.65)-1.2)-6.5*punch;
    const degrees=v*(1.0*sway+0.38*lean)+2.1*impulse*lean;
    const skew=v*0.005*Math.sin(t*tau*3.2+1.6);
    const matrix=new DOMMatrix().translate(pivotX+dx,pivotY+dy).rotate(degrees)
      .multiply(new DOMMatrix([1,0,skew,1,0,0]))
      .scale(sx,sy).translate(-pivotX,-pivotY);
    return {matrix,punch};
  }

  function stamp(key,x,y,ax,ay,sx,sy,angle,opacity) {
    if(opacity<=0 || sx===0 || sy===0)return;
    ctx.save();ctx.globalAlpha=clamp(opacity);
    ctx.translate(x,y);ctx.rotate(angle);ctx.scale(sx,sy);
    ctx.drawImage(ink[key],-ax,-ay);ctx.restore();
  }

  function lines(t,v,pose,shake) {
    if(v<=0)return;
    const breath=Math.sin(t*tau*1.68), flick=Math.sin(t*tau*4.15);
    const power=smooth(v/0.82), entrance=smooth(v/0.22);
    // A pair of irregular wavefronts emerge outside the latch side, clear of the doorbell.
    const root=pose.matrix.transformPoint({x:1254,y:690});
    const kick=0.72*pose.punch;
    const x=root.x+3+8*power+8*kick, y=root.y+6*breath;
    const spread=0.69+0.37*power+0.22*kick;
    stamp('inner-wave',x,y,3,38,spread,spread,0.05*breath,entrance);
    stamp('outer-wave',x+18+13*power+9*kick,y-3,3,56,spread,spread,0.03*breath-0.025,
          smooth((v-0.13)/0.39));
    const edge=x+44+15*power+18*kick;
    const rayStrength=smooth((v-0.30)/0.52), long=0.42+0.65*power+0.46*kick;
    stamp('upper-ray',edge-1,y-44-6*power,1,41,long,spread,-0.04+0.06*breath,rayStrength);
    stamp('middle-ray',edge+7,y+1,1,9,long*(1+0.05*flick),spread,0.014*flick,rayStrength);
    stamp('lower-ray',edge-1,y+37+8*power,1,3,long*0.92,spread,0.035*breath,
          smooth((v-0.43)/0.43));
    if(shake){
      const stress=smooth((v-0.43)/0.48);
      const left=pose.matrix.transformPoint({x:659,y:371});
      stamp('door-tremor',left.x,left.y,14,40,0.96+0.10*kick,0.90+0.15*power+0.14*kick,0.15,stress);
      stamp('door-tremor',left.x-12-3*kick,left.y-4,14,40,0.65,0.61+0.12*kick,0.19,stress*0.80);
    }
  }

  function draw(seconds,{level,shake=true,voiceLines=true,layer='scene'}={}) {
    const demo=level===undefined;
    const v=demo?demoLevel(seconds):(Number.isFinite(level)?clamp(level):0);
    const impulse=demo?demoStress(seconds):liveStress(seconds,v);
    const pose=doorPose(seconds,shake?v:0,shake?impulse:0);
    ctx.clearRect(0,0,canvasWidth,canvasHeight);
    if(layer==='scene')ctx.drawImage(hall,0,0);
    if(layer==='scene'||layer==='door'){
      ctx.save();
      const m=pose.matrix;
      ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
      if(pose.punch>0){
        ctx.globalAlpha=pose.punch*0.30;
        ctx.drawImage(shadow,649+7*pose.punch,91+11*pose.punch);
        ctx.globalAlpha=1;
      }
      ctx.drawImage(door,0,0);ctx.restore();
    }
    if(voiceLines && (layer==='scene'||layer==='lines'))lines(seconds,v,pose,shake);
  }
  draw(0);
  return {draw};
}

// Connect an existing Web Audio source to a separate analyser upstream of this meter.
export function createSpeechMeter(analyser) {
  analyser.fftSize = 1024;
  const samples = new Float32Array(analyser.fftSize);
  let level = 0, last = 0;
  return function readLevel() {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for(const sample of samples)sum += sample*sample;
    const rms = Math.sqrt(sum/samples.length);
    const target = clamp((rms-0.014)/0.14);
    const now = analyser.context.currentTime;
    const dt = last ? Math.min(0.25, Math.max(0,now-last)) : 1/60;
    last = now;
    const smoothing = target>level ? 0.022 : 0.052;
    level += (target-level)*(1-Math.exp(-dt/smoothing));
    if(level<0.012 && target===0)level=0;
    return level;
  };
}
