(() => {
  'use strict';
  const media=window.visitMedia;
  const states={
    C05:['走近门口','C02'], C02:['敲门','C03'], C03:['门内回应','D10'], D10:['开门出场','E09'],
    E09:['平静待机','loop'], E03:['平静说话','E09'], blink:['单次眨眼','E09'],
    E04:['转为愤怒','E10'], E10:['愤怒待机','loop'], E11:['恐惧待机','loop'], E12:['恐惧说话','E11'], E06:['愤怒说话','E10'],
    E07:['平静交钱','I01'], E08:['愤怒交钱','I01'], I01:['本次收款',null],
    C07:['报警后逃跑',null], E05:['摔门',null], F01:['门口遇袭至病房',null], transfer:['送医',null], ward:['病房醒来',null]
  };
  const screen=document.querySelector('#screen'), film=document.querySelector('#film');
  const choices=document.querySelector('#scene'), toggle=document.querySelector('#play'), sound=document.querySelector('#sound');
  const error=document.querySelector('#error');
  const replies=['All right. I’m listening.','Give me a moment to think about that.'];
  const visit=DoorwayDialogue.createVisit(screen,{onSend(){
    if(!['C03','D10','E09','E03','blink','E04','E10','E11','E12','E06'].includes(state))return;
    const reply=replies.shift();
    if(reply)visit.arrive().addNPC(reply);
  }});
  const lines={C03:'Who is it?',D10:'You knocked?',E03:'What brings you here?'};
  const spoken=new Set();
  let state, turn=0;
  function option(id){
    const item=document.createElement('option');item.value=id;item.textContent=states[id][0];
    choices.add(item);return item;
  }
  for(const id of Object.keys(states))if(media[id])option(id);
  const approach=choices.querySelector('option[value="C05"]');
  function paintControls(){
    toggle.textContent=film.ended?'重播':film.paused?'播放':'暂停';
    sound.textContent=film.muted?'开启声音':'关闭声音';sound.setAttribute('aria-pressed',String(!film.muted));
  }
  async function play(){
    const active=turn;
    try{await film.play()}catch(e){
      if(active!==turn||e.name==='AbortError')return;
      if(e.name!=='NotAllowedError'){error.textContent='这段动画暂时无法播放。';error.hidden=false}
    }
    if(active===turn)paintControls();
  }
  function enter(id, autoplay=true){
    if(!media[id])return;
    turn++;state=id;choices.value=id;choices.disabled=id==='C05';error.hidden=true;
    if(id!=='C05'&&approach)approach.disabled=true;
    const wasTyping=screen.querySelector('.wd-panel')?.contains(document.activeElement);
    const chat=visit.setScene(id);
    screen.classList.toggle('arrived',Boolean(chat));
    if(chat&&lines[id]&&!spoken.has(id)){spoken.add(id);chat.addNPC(lines[id])}
    if(!chat){spoken.clear();if(wasTyping&&!choices.disabled)choices.focus()}
    screen.dataset.state=id;
    film.loop=states[id][1]==='loop';
    film.setAttribute('aria-label',states[id][0]);
    film.src=media[id];film.load();
    if(autoplay)play();else paintControls();
  }
  film.addEventListener('ended',()=>{
    if(!film.ended)return;
    const next=states[state][1];
    if(next&&next!=='loop'&&media[next])enter(next);
    else if(next&&next!=='loop'&&next!=='E11'&&media.E09)enter('E09');
    else paintControls();
  });
  film.addEventListener('error',()=>{
    error.textContent='无法读取此场景动画，请检查素材目录。';error.hidden=false;paintControls();
  });
  for(const event of ['play','pause','volumechange'])film.addEventListener(event,paintControls);
  toggle.onclick=()=>{
    if(film.ended)enter(state);
    else if(film.paused)play();
    else film.pause();
  };
  sound.onclick=()=>{film.muted=!film.muted;paintControls()};
  choices.onchange=()=>{if(choices.value!=='C05')enter(choices.value)};
  window.addEventListener('pagehide',e=>{if(!e.persisted)visit.destroy()});
  const requested=new URLSearchParams(location.search).get('state');
  const first=Object.hasOwn(states,requested)&&media[requested]?requested:'C05';
  enter(first,!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
})();
