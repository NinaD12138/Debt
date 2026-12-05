// window.Voice: listening (speech-to-text), speaking (TTS), sound effects.
// The interface is described in README-Web.md.
window.Voice = (() => {
  // ★ Language for speech recognition and the browser's fallback voice.
  //   Change to "zh-CN" to play in Chinese.
  const LANG = "en-US";

  let ctx = null;
  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // ---------- Listening (Chrome's built-in speech recognition) ----------
  // A player's line ends after 3 seconds of silence or 15 seconds in total (backend README).
  // We decide when the line ends, not Chrome: results are collected until one of the two timers fires.
  const SILENCE_MS = 3000;   // ★ silence that ends a line
  const MAX_LINE_MS = 15000; // ★ longest a single line can run
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, paused = false, handlers = {};
  let finalText = "", interimText = "", silenceTimer = 0, maxTimer = 0, lineStarted = false;

  function clearLine() {
    clearTimeout(silenceTimer); clearTimeout(maxTimer);
    finalText = ""; interimText = ""; lineStarted = false;
  }
  function submitLine() {
    const text = (finalText + " " + interimText).replace(/\s+/g, " ").trim();
    clearLine();
    if (rec) rec.abort();      // drop anything Chrome is still holding for this line; onend restarts it
    if (text) handlers.onFinal && handlers.onFinal(text);
  }

  function startRec() {
    if (!SR || !listening || paused || rec) return;
    rec = new SR();
    rec.lang = LANG;
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      if (paused) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += " " + r[0].transcript; else interim += r[0].transcript;
      }
      interimText = interim;
      const sofar = (finalText + " " + interimText).replace(/\s+/g, " ").trim();
      if (!sofar) return;
      if (!lineStarted) { lineStarted = true; maxTimer = setTimeout(submitLine, MAX_LINE_MS); }
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(submitLine, SILENCE_MS);   // every new result means he's still talking
      handlers.onPartial && handlers.onPartial(sofar);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        listening = false;
        handlers.onError && handlers.onError(e.error);
      }
    };
    // Chrome can end a session on its own; restart while the mic is on. Text collected so far is kept.
    rec.onend = () => { rec = null; if (listening && !paused) setTimeout(startRec, 120); };
    try { rec.start(); } catch (_) { rec = null; }
  }
  function listen(h) {
    if (!SR) return false;
    handlers = h || {};
    listening = true; paused = false;
    clearLine();
    startRec();
    return true;
  }
  function stopListening() { listening = false; clearLine(); if (rec) rec.abort(); rec = null; }
  function pause() { paused = true; clearLine(); if (rec) rec.abort(); rec = null; }
  function resume() { paused = false; startRec(); }

  // ---------- Loudness callbacks (drive the door / character animation) ----------
  const loudCbs = [];
  const emit = (v) => loudCbs.forEach((cb) => { try { cb(v); } catch (_) {} });
  function onLoudness(cb) { loudCbs.push(cb); }

  // ---------- Playback ----------
  let filler = null;
  function stopFiller() { if (filler) { filler.pause(); filler = null; } }

  function playBuffer(buf, muffled, onStart) {
    return new Promise((resolve) => {
      const a = ac();
      const src = a.createBufferSource();
      src.buffer = buf;
      let node = src;
      if (muffled) { // muffled "through the door" sound
        const f = a.createBiquadFilter();
        f.type = "lowpass"; f.frequency.value = 900;
        node.connect(f); node = f;
      }
      const an = a.createAnalyser();
      an.fftSize = 512;
      node.connect(an); an.connect(a.destination);
      const data = new Uint8Array(an.fftSize);
      let raf = 0;
      const tick = () => {
        an.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const x = (data[i] - 128) / 128; sum += x * x; }
        emit(Math.min(1, Math.sqrt(sum / data.length) * 4)); // RMS volume, scaled to 0..1
        raf = requestAnimationFrame(tick);
      };
      src.onended = () => { cancelAnimationFrame(raf); emit(0); resolve(); };
      src.start();
      if (onStart) onStart();
      tick();
    });
  }

  function configureUtterance(u, stage) {
    u.lang = LANG; u.rate = 1.05;
    if (stage === 1 || stage === 2) {
      const voices = speechSynthesis.getVoices().filter(voice => /^en(?:-|$)/i.test(voice.lang));
      const british = voices.filter(voice => /^en-GB$/i.test(voice.lang));
      const daniel = british.find(voice => /\bDaniel\b/i.test(voice.name));
      const flo = british.find(voice => /\bFlo\b/i.test(voice.name));
      const closed = daniel ?? voices.find(voice => voice.default && voice !== flo)
        ?? voices.find(voice => voice !== flo) ?? voices[0];
      const open = flo ?? voices.find(voice => voice.voiceURI !== closed?.voiceURI) ?? closed;
      const voice = stage === 2 ? open : closed;
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      const preferredVoice = stage === 2 ? flo : daniel;
      if (!preferredVoice) u.pitch = stage === 2 ? 1.35 : 0.75;
      u.rate = stage === 2 ? 1.12 : 0.93;
    }
  }

  // Fallback when TTS fails: the browser's own voice, with a fake loudness wave
  function speakFallback(text, onStart, stage) {
    return new Promise((resolve) => {
      if (onStart) onStart();
      if (!window.speechSynthesis) return resolve();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      configureUtterance(u, stage);
      let raf = 0, t0 = performance.now(), done = false;
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        emit(0.35 + 0.3 * Math.abs(Math.sin(t * 9)) * Math.random());
        raf = requestAnimationFrame(tick);
      };
      const finish = () => { if (done) return; done = true; cancelAnimationFrame(raf); emit(0); resolve(); };
      u.onend = finish; u.onerror = finish;
      setTimeout(finish, text.length * 120 + 2500); // safety net in case onend never fires
      speechSynthesis.speak(u);
      tick();
    });
  }

  // opts.muffled:   apply the through-the-door filter
  // opts.local:     skip the TTS server and use the browser voice (for fallback lines like "Huh?")
  // opts.ttsTimeout: max milliseconds to wait for TTS before using the browser voice (default 5000)
  // opts.stage:     1 = door closed, 2 = door open; the backend picks the matching voice for that stage
  // opts.onStart:   called once, the moment the line starts playing (the game updates its state then)
  async function speak(text, emotion, opts = {}) {
    const wait = opts.ttsTimeout ?? 5000; // ?? keeps an explicit 0 ("no time left")
    if (opts.local || wait <= 0) {
      stopFiller();
      return speakFallback(text, opts.onStart, opts.local ? undefined : opts.stage ?? 1);
    }
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), wait);
      let data;
      try {
        const r = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, emotion, stage: opts.stage ?? 1 }),
          signal: ctl.signal
        });
        if (!r.ok) {
          const detail = await r.json().catch(() => ({}));
          throw new Error(detail.error || "TTS HTTP " + r.status);
        }
        data = await r.arrayBuffer(); // the timer stays active until the audio has fully downloaded
      } finally {
        clearTimeout(to);             // runs on success, error, or timeout
      }
      const buf = await ac().decodeAudioData(data);
      stopFiller();                   // the filler keeps going until the real line is ready
      return await playBuffer(buf, !!opts.muffled, opts.onStart);
    } catch (e) {
      console.warn(`[Voice] Stage ${opts.stage ?? 1} TTS unavailable; using a browser voice:`,
        e.name === "AbortError" ? "Timed out after " + wait + " ms" : e.message || e);
      stopFiller();
      return speakFallback(text, opts.onStart, opts.stage ?? 1);
    }
  }

  // ---------- Filler lines, sound effects, ambience ----------
  const FILLER_COUNT = 3; // ★ set to the number of filler files you actually have
  function playFiller(stage) {
    stopFiller();
    const n = 1 + Math.floor(Math.random() * FILLER_COUNT);
    filler = new Audio(`assets/voice/filler_s${stage}_${n}.mp3`);
    filler.play().catch(() => { filler = null; }); // no file → stay silent
  }
  function playSfx(name) {
    const a = new Audio(`assets/sfx/${name}.mp3`);
    a.play().catch(() => {});
  }
  let loop = null;
  function playLoop(name) {
    stopLoop();
    loop = new Audio(`assets/sfx/${name}.mp3`);
    loop.loop = true; loop.volume = 0.35;
    loop.play().catch(() => { loop = null; });
  }
  function stopLoop() { if (loop) { loop.pause(); loop = null; } }

  return {
    supported: !!SR, lang: LANG, unlock: ac,
    listen, stop: stopListening, pause, resume,
    speak, configureUtterance, onLoudness, playFiller, playSfx, playLoop, stopLoop
  };
})();
