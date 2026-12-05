import {createDoorSpeech} from './media/C03 门内说话 · 轻幅缩放/web/door-speech.mjs';
import {createActorSpeech} from './media/E03 门槛内说话与眨眼/web/actor-speech.mjs';
import {createAngrySpeech} from './media/E06 愤怒说话 · 咬牙斥责/web/actor-angry-speech.mjs';
import {createFearSpeech} from './media/E12 恐惧说话 · 缩肩应答/web/actor-fear-speech.mjs';

const clipBase = new URL('./media/J01 右墙对话框 · 交互版/preview.html', import.meta.url);
const clips = Object.fromEntries(Object.entries(window.visitMedia).map(([id, path]) => [id, new URL(path, clipBase)]));
export const closed = new URL('./media/B04 组屋门前 · 横版/apartment-hall-wide/scene.png', import.meta.url);
export const open = new URL('./media/B07 开门静景 · 胡子小人/coloured-doorway/img/open.png', import.meta.url);
const rigs = {C03:createDoorSpeech, E03:createActorSpeech, E06:createAngrySpeech, E12:createFearSpeech};

export function createScreen(visit, report) {
  const stage = document.querySelector('#stage');
  const film = document.querySelector('#film');
  const still = document.querySelector('#still');
  const drawing = document.querySelector('#drawing');
  const contexts = new Map();
  let release = () => {};
  let panel = null;
  let frame = 0;
  let active = 0;
  let muted = false;
  function enter(id) {
    release();
    cancelAnimationFrame(frame);
    active++;
    panel = visit.setScene(id);
    stage.classList.toggle('chat', Boolean(panel));
    stage.dataset.scene = id;
    film.pause();
    film.hidden = still.hidden = drawing.hidden = true;
    return active;
  }
  function image(id, src) {
    enter(id);
    still.src = src;
    still.hidden = false;
  }
  function clip(id, {loop=false, from=0, fallback=closed, silent=false}={}) {
    const turn = enter(id);
    film.loop = loop;
    film.muted = muted || silent;
    film.dataset.silent = String(silent);
    film.poster = fallback;
    film.hidden = false;
    film.src = clips[id];
    return new Promise(resolve => {
      const events = new AbortController();
      let finished = false;
      function done() {
        if(finished) return;
        finished = true;
        events.abort();
        release = () => {};
        resolve();
      }
      release = done;
      function fail() {
        if (active !== turn || finished) return;
        film.hidden = true;
        still.src = fallback;
        still.hidden = false;
        report('The scene could not play on this device.');
        done();
      }
      film.addEventListener('ended',done,{signal:events.signal});
      film.addEventListener('error',fail,{signal:events.signal});
      if(from) film.addEventListener('loadedmetadata',() => {film.currentTime=from;},{once:true,signal:events.signal});
      film.play().catch(async error => {
        if(finished || turn !== active || error.name==='AbortError') return;
        if(error.name!=='NotAllowedError') return fail();
        film.muted = true;
        try {await film.play();} catch {fail();}
      });
    });
  }
  // Each loader draws an initial pose, so give each rig its own offscreen canvas.
  function prepareRig(id) {
    if(!contexts.has(id)) {
      const canvas = document.createElement('canvas');
      contexts.set(id, rigs[id](canvas).then(rig=>({rig,canvas})).catch(()=>null));
    }
    return contexts.get(id);
  }
  function rigSpeech(id, readTime, readLevel) {
    const version = active;
    prepareRig(id).then(actor=>{
      if(!actor || version!==active) return;
      drawing.width=actor.canvas.width;
      drawing.height=actor.canvas.height;
      const target=drawing.getContext('2d');
      function draw() {
        if(version!==active) return;
        actor.rig.draw(readTime(),{level:readLevel()});
        target.drawImage(actor.canvas,0,0);
        frame=requestAnimationFrame(draw);
      }
      film.pause();
      drawing.hidden=false;
      film.hidden=true;
      draw();
    });
  }
  return {clip,image,enter,prepareRig,rigSpeech,drawing,
    get panel(){return panel;},
    setMuted(value){muted=value;film.muted=value || film.dataset.silent==='true';},
    finishClip(){film.pause();release();}
  };
}
