/* Load with a classic script so the handoff preview also works from a local folder. */
(() => {
  'use strict';
  const art = new URL('./assets/wall-dialogue/', document.currentScript.src);
  const path = name => new URL(name, art).href;
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  function icon(name) {
    const img = element('img', 'wd-icon');
    img.src = path(name + '.png'); img.alt = ''; return img;
  }
  function button(cls, label) {
    const node = element('button', cls); node.type = 'button';
    node.title = label; node.setAttribute('aria-label', label); return node;
  }
  function timeLabel(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function mount(host, {messages = [], onSend, title = 'At the door', unit = '3-07',
                         canSubmit = () => true, dictationOnly = false,
                         npcName = 'Resident', playerName = 'You', speechLanguage = navigator.language || 'en-MY'} = {}) {
    const panel = element('section', 'wd-panel');
    panel.setAttribute('aria-label', title);
    const board = element('div','wd-board'), rail = element('header','wd-rail');
    rail.append(element('h2','wd-title',title), element('span','wd-number',unit));
    const leaf = element('div','wd-leaf'), log = element('div','wd-log');
    log.setAttribute('role','log'); log.setAttribute('aria-live','polite'); log.setAttribute('aria-label','Conversation'); log.tabIndex=0;
    const composer = element('form','wd-compose');
    const info = element('div','wd-info'); info.setAttribute('role','status'); info.hidden=true;
    const menu=element('div','wd-menu'); menu.hidden=true; menu.setAttribute('role','group'); menu.setAttribute('aria-label','Voice input options');
    const recordOption=button('','Record a voice note'), dictateOption=button('','Dictate as text');
    recordOption.textContent='Record a voice note';dictateOption.textContent='Dictate as text';
    menu.append(recordOption,dictateOption);
    const draftRow=element('div','wd-draft');draftRow.hidden=true;
    const tools=element('div','wd-tools'), entry=element('div','wd-entry');
    const input=element('textarea','wd-input');input.rows=1;if(dictationOnly)input.maxLength=1000;input.placeholder='Write a reply…';
    input.setAttribute('aria-label','Your reply');
    const mic=button('wd-mic','Voice input'); mic.append(icon('mic'));mic.setAttribute('aria-expanded','false');
    const send=button('wd-send','Send reply');send.type='submit';send.append(icon('send'));
    const audioFile=element('input');audioFile.type='file';audioFile.accept='audio/*';audioFile.setAttribute('capture','user');audioFile.hidden=true;
    entry.append(input,mic);tools.append(entry,send);composer.append(info,draftRow,tools,menu,audioFile);
    leaf.append(log,composer);board.append(rail,leaf);panel.append(board);host.append(panel);

    const life = new AbortController(), URLs = new Set(), players = new Set();
    const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(dictationOnly){
      recordOption.hidden=true;
      if(!Recognizer){mic.disabled=true;mic.title='Dictation unavailable. Type your reply.';}
    }
    if (!Recognizer) {dictateOption.disabled=true;dictateOption.title='Dictation is unavailable in this browser';}
    let closed=false, session=null, draft=null, draftPlayer=null, serial=0, playing=null, timer=0;

    function report(text='') { info.textContent=text;info.hidden=!text; }
    function showMenu(open) { menu.hidden=!open;mic.setAttribute('aria-expanded',String(open)); }
    function canSend() { return canSubmit() && !session && Boolean(input.value.trim() || draft); }
    function controls() {
      const mode=session?.type;
      const busy=Boolean(mode);
      const label=mode==='record'?'Stop recording':mode==='dictate'?'Finish dictation':busy?'Cancel microphone request':'Voice input';
      mic.setAttribute('aria-label',label);mic.title=label;mic.dataset.active=String(busy);
      mic.replaceChildren(icon(busy?'stop':'mic'));
      send.setAttribute('aria-disabled',String(!canSend()));
      recordOption.disabled=Boolean(draft);
    }
    function resize() { input.style.height='auto';input.style.height=Math.min(input.scrollHeight,parseFloat(getComputedStyle(input).fontSize)*4.8)+'px'; }
    function makePlayer(blob,seconds) {
      const url=URL.createObjectURL(blob);URLs.add(url);
      const audio=new Audio(url);audio.preload='metadata';players.add(audio);
      const b=button('wd-voiceplay','Play voice note');
      function paint(){
        const label=audio.paused?'Play voice note':'Pause voice note';
        b.setAttribute('aria-label',label);b.title=label;
        const length=Number.isFinite(audio.duration)?audio.duration:seconds;
        b.replaceChildren(icon(audio.paused?'play':'pause'),document.createTextNode('Voice note'+(length>0?' · '+timeLabel(length):'')));
      }
      function dispose(){
        audio.pause();audio.removeAttribute('src');audio.load();players.delete(audio);
        if(playing===audio)playing=null;
        URL.revokeObjectURL(url);URLs.delete(url);
      }
      for(const event of ['play','pause','ended','loadedmetadata'])audio.addEventListener(event,paint);
      b.onclick=async()=>{
        if(!audio.paused){audio.pause();return;}
        if(playing && playing!==audio)playing.pause();playing=audio;
        try{await audio.play();}catch{report('This recording could not be played.');}
      };
      paint();return {button:b,dispose};
    }
    function addMessage({role,text='',audio=null,seconds=0}) {
      if(closed || !['npc','player'].includes(role))return;
      const body=String(text).trim();
      if(!body && !audio)return;
      const own=role==='player',nearBottom=log.scrollHeight-log.scrollTop-log.clientHeight<35;
      const row=element('div','wd-row'+(own?' wd-you':''));row.dataset.role=role;
      const stack=element('div','wd-stack'),bubble=element('div','wd-bubble');
      if(body)bubble.append(element('p','wd-text',body));
      if(audio)bubble.append(makePlayer(audio,seconds).button);
      stack.append(element('span','wd-who',own?playerName:npcName),bubble);row.append(stack);log.append(row);
      if(nearBottom||own)log.scrollTop=log.scrollHeight;
    }
    function clearDraft(){
      draftPlayer?.dispose();draftPlayer=null;draft=null;draftRow.replaceChildren();draftRow.hidden=true;controls();
    }
    function setDraft(blob,seconds){
      clearDraft();draft={audio:blob,seconds};draftPlayer=makePlayer(blob,seconds);
      const discard=button('wd-clear','Discard voice note');discard.textContent='Discard';
      discard.onclick=()=>{clearDraft();report();input.focus();};
      draftRow.append(draftPlayer.button,discard);draftRow.hidden=false;report();controls();
    }
    function finish(s) {
      clearTimeout(s.quiet);clearTimeout(s.limit);
      clearInterval(timer);
      if(s.stream)s.stream.getTracks().forEach(track=>track.stop());
      if(session===s)session=null;
      if(!closed)controls();
    }
    function cancelSession() {
      const s=session;if(!s)return;
      s.cancelled=true;
      if(s.rec && s.rec.state!=='inactive')s.rec.stop();
      if(s.speech)try{s.speech.abort();}catch{}
      finish(s);report();
    }
    function stopSession() {
      const s=session;if(!s)return;
      if(s.type==='request'){cancelSession();return;}
      if(s.type==='record' && s.rec.state==='recording'){s.rec.stop();report('Preparing your recording…');}
      if(s.type==='dictate')try{s.speech.stop();}catch{cancelSession();}
    }
    function micError(err) {
      return ['NotAllowedError','SecurityError','not-allowed','service-not-allowed'].includes(err)
        ? 'Microphone access was denied. Allow it in your browser, or type a reply.'
        : 'Microphone unavailable. Check your input device or type a reply.';
    }
    async function record() {
      if(session||draft||closed)return;showMenu(false);report();
      if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder){audioFile.click();return;}
      const s={type:'request',cancelled:false};session=s;controls();report('Waiting for microphone access…');
      try {
        const stream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(closed||session!==s){stream.getTracks().forEach(t=>t.stop());return;}
        s.stream=stream;s.rec=new MediaRecorder(stream);s.type='record';
        const parts=[];s.rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
        s.rec.onerror=()=>{if(session!==s)return;cancelSession();report('Couldn’t record audio. Try again or type a reply.');};
        s.rec.onstop=()=>{
          if(closed||s.cancelled||session!==s)return;
          const seconds=(performance.now()-s.start)/1000;
          const blob=new Blob(parts,{type:s.rec.mimeType||parts[0]?.type||'audio/webm'});
          finish(s);
          if(blob.size){setDraft(blob,seconds);mic.focus();}else report('No audio was captured. Try recording again.');
        };
        s.rec.start();s.start=performance.now();controls();
        const tick=()=>report('Recording · '+timeLabel((performance.now()-s.start)/1000)+' · tap ■ to stop');
        tick();timer=setInterval(tick,250);mic.focus();
      }catch(err){if(session===s){finish(s);report(micError(err.name));}}
    }
    function dictate() {
      if(!Recognizer||session||closed)return;showMenu(false);
      const s={type:'dictate',speech:new Recognizer(),text:'',cancelled:false};session=s;controls();
      s.speech.lang=speechLanguage;s.speech.interimResults=true;s.speech.continuous=true;
      s.speech.onresult=event=>{
        if(session!==s)return;
        if(dictationOnly){clearTimeout(s.quiet);s.quiet=setTimeout(stopSession,3000);}
        s.text=Array.from(event.results,r=>r[0].transcript.trim()).filter(Boolean).join(' ');
        report(s.text || 'Listening…');
      };
      function finishDictation(error=''){
        if(session!==s||closed)return;
        if(s.text && !s.cancelled){input.value=[input.value.trimEnd(),s.text].filter(Boolean).join(' ');if(dictationOnly)input.value=input.value.slice(0,1000);resize();}
        finish(s);report(error||(!s.text?'No speech captured. Try again or type a reply.':''));input.focus();
      }
      s.speech.onerror=e=>{
        const message=e.error==='no-speech'?'No speech heard. Try again or record a voice note.':
          (e.error==='not-allowed'||e.error==='service-not-allowed'?micError(e.error):'Dictation unavailable. Record a voice note or type a reply.');
        finishDictation(dictationOnly ? message.replace('Record a voice note or type a reply.', 'Type a reply.').replace('or record a voice note.', 'or type a reply.') : message);
      };
      s.speech.onend=()=>finishDictation();
      if(dictationOnly){
        s.limit=setTimeout(stopSession,15000);
        s.speech.onspeechend=()=>{clearTimeout(s.quiet);s.quiet=setTimeout(stopSession,3000);};
      }
      try{s.speech.start();report('Listening… tap ■ when finished.');mic.focus();}
      catch{finish(s);report('Dictation unavailable. Record a voice note or type a reply.');}
    }
    mic.onclick=()=>{
      if(session){stopSession();return;}
      if(dictationOnly){dictate();return;}
      showMenu(menu.hidden);
      if(!menu.hidden)(!recordOption.disabled?recordOption:dictateOption).focus();
    };
    recordOption.onclick=record;dictateOption.onclick=dictate;
    audioFile.onchange=()=>{const file=audioFile.files[0];if(file)setDraft(file,0);audioFile.value='';};
    input.oninput=()=>{resize();send.setAttribute('aria-disabled',String(!canSend()));};
    input.onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();composer.requestSubmit();}
    };
    composer.onsubmit=e=>{
      e.preventDefault();if(!canSend())return;
      const msg={id:++serial,role:'player',text:input.value.trim(),audio:draft?.audio||null,seconds:draft?.seconds||0};
      addMessage(msg);input.value='';clearDraft();resize();showMenu(false);report();input.focus();
      onSend?.(msg);
    };
    panel.addEventListener('keydown',e=>{
      if(e.key==='Escape'){if(session)cancelSession();showMenu(false);mic.focus();}
    });
    document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!mic.contains(e.target))showMenu(false);},{signal:life.signal});
    function destroy(){
      if(closed)return;closed=true;cancelSession();life.abort();
      for(const p of players){p.pause();p.removeAttribute('src');p.load();}
      for(const url of URLs)URL.revokeObjectURL(url);
      players.clear();URLs.clear();panel.remove();
    }
    window.addEventListener('pagehide',cancelSession,{signal:life.signal});
    messages.forEach(addMessage);log.scrollTop=log.scrollHeight;controls();
    return {refresh:controls,addNPC:text=>addMessage({role:'npc',text}),addMessage,destroy,element:panel};
  }
  const conversationScenes=new Set(['C02','C03','D10','E09','E03','blink','E04','E10','E11','E12','E06']);
  // Keep a single panel while speaking. Dispose of the microphone and messages on exit.
  function createVisit(host, options) {
    let panel = null, ended = false;
    function arrive() {
      if (!ended && !panel) panel = mount(host, options);
      return panel;
    }
    function leave() {
      panel?.destroy();
      panel = null;
    }
    return {arrive, leave,
      setScene(id) {
        if (conversationScenes.has(id)) return arrive();
        leave();
        return null;
      },
      destroy() {ended = true;leave()}
    };
  }
  window.DoorwayDialogue=Object.freeze({mount,createVisit});
})();
