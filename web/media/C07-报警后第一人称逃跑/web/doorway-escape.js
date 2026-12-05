(() => {
  'use strict';
  const defaultSrc = new URL('../../../assets/video/end_police.mp4', document.currentScript.src).href;
  const width = 1920, height = 1080, turn = .39;
  function cover(ctx, image, x, w) {
    const iw = image.videoWidth || image.naturalWidth || image.width;
    const ih = image.videoHeight || image.naturalHeight || image.height;
    const scale = Math.max(w / iw, height / ih);
    const cropW = w / scale, cropH = height / scale;
    ctx.drawImage(image, (iw - cropW)/2, (ih - cropH)/2, cropW, cropH, x, 0, w, height);
  }
  function createPlayer(canvas, {src=defaultSrc, muted=false, onEnded}={}) {
    const video=document.createElement('video');
    video.src=src;video.preload='auto';video.playsInline=true;video.muted=muted;
    const ctx=canvas.getContext('2d',{alpha:false});
    const still=document.createElement('canvas');still.width=width;still.height=height;
    let captured=false, frame=0, disposed=false, active=false, serial=0;
    function paint() {
      const time=video.currentTime;
      if (captured && (video.readyState<2 || time<.001)) {
        ctx.drawImage(still,0,0,width,height);return;
      }
      if (video.readyState<2) return;
      if (!captured || time>=turn) {ctx.drawImage(video,0,0,width,height);return;}
      const u=Math.min(1,time/turn),p=u*u*(3-2*u);
      const edge=Math.round(width*p);
      // The held doorway exits to the right, continuing the leftward camera turn in the footage.
      ctx.drawImage(video,edge-width,0,width+1,height);
      ctx.drawImage(still,edge,0,width*(1+.024*p),height*(1+.024*p));
      const streak=Math.sin(u*Math.PI)*.13;
      ctx.globalAlpha=streak;
      ctx.drawImage(still,edge+9,0,width*(1+.024*p),height*(1+.024*p));
      ctx.globalAlpha=1;
    }
    function tick(){
      if(disposed||!active)return;
      paint();
      if(!video.ended&&!video.paused)frame=requestAnimationFrame(tick);
    }
    video.addEventListener('ended',()=>{
      if(disposed||!active)return;
      active=false;cancelAnimationFrame(frame);paint();onEnded?.();
    });
    async function play({sourceFrame}={}) {
      if(disposed)throw Error('逃跑播放器已销毁');
      const current=++serial;
      cancelAnimationFrame(frame);active=false;video.pause();
      captured=Boolean(sourceFrame);
      // Snapshot before resizing: the game may render its scene into this very canvas.
      if(captured)cover(still.getContext('2d'),sourceFrame,0,width);
      canvas.width=width;canvas.height=height;video.currentTime=0;
      if(captured)ctx.drawImage(still,0,0);else {ctx.fillStyle='#211e19';ctx.fillRect(0,0,width,height)}
      try{await video.play()}catch(e){if(serial===current&&!disposed)throw e;return}
      if(disposed||serial!==current)return;active=true;tick();
    }
    function stop(){serial++;active=false;cancelAnimationFrame(frame);video.pause();}
    function dispose(){stop();disposed=true;video.removeAttribute('src');video.load();}
    return {play,stop,dispose,setMuted(value){video.muted=Boolean(value)}};
  }
  window.DoorwayEscape=Object.freeze({createPlayer});
})();
