// Game flow: state machine, screens, pressure meter, subtitles, endings.
// The API contract and state object are described in README-Web.md.
// How to open:
//   Normal (real backend):   http://localhost:3000
//   Mock (no backend):       http://localhost:3000/?mock=1
//   Replay a recorded game:  http://localhost:3000/?replay=replays/xxx.json   (format at the bottom of this file)
(() => {
  const params = new URLSearchParams(location.search);
  const MOCK = params.has("mock");
  const REPLAY = params.get("replay");
  const TURN_TIMEOUT = 15000; // ★ max ms from sending a line until the NPC starts speaking
  const FILLER_DELAY = 700;   // ★ play a filler line ("Uh...") if the reply takes longer than this
  const NPC_NAME = "Wang";    // ★ the debtor's name shown in subtitles

  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const el = {
    title: $("title"), play: $("play"), end: $("end"),
    door: $("door"), npc: $("npc"), video: $("cutscene"), skipTip: $("skip-tip"),
    pressure: $("pressure"), needle: $("needle"), pnum: $("pressure-num"),
    stageTip: $("stage-tip"), brakeTip: $("brake-tip"),
    subNpc: $("sub-npc"), subPlayer: $("sub-player"),
    form: $("input-row"), input: $("input"), mic: $("btn-mic"),
    endBg: $("end-bg"), endTitle: $("end-title"), endReason: $("end-reason"), endQuote: $("end-quote"),
    moodTip: $("mood-tip"),
    debug: $("debug"), dState: $("debug-state"), dLog: $("debug-log")
  };

  // ★ Ending screens. The keys (paid, fight, ...) come from the backend and must not change.
  const ENDINGS = {
    paid:   { win: true,  title: "You got paid",          reason: `${NPC_NAME} finally agreed to pay back part of it.` },
    fight:  { win: false, title: "It got physical",       reason: `You pushed ${NPC_NAME} too far. He came at you with a bottle.` },
    police: { win: false, title: "He called the police",  reason: `You slipped up at the door, and ${NPC_NAME} called the cops.` },
    kicked: { win: false, title: "Door slammed",          reason: `You went in circles. ${NPC_NAME} shut the door on you.` }
  };

  // Emotions: the frontend accepts English values or the original Chinese ones from the API contract
  const EMOTIONS = ["suspicious", "calm", "scared", "angry"];
  const EMOTION_ALIAS = { "怀疑": "suspicious", "平静": "calm", "害怕": "scared", "生气": "angry" };
  const toEnEmotion = (e) => EMOTION_ALIAS[e] || e;
  const isAngry = (e) => toEnEmotion(e) === "angry";

  const newState = () => ({ stage: 1, turn: 0, fooled: 0, busted: 0, pressure: 30, greenStreak: 0, history: [] });
  let state = newState();
  let busy = false;
  let micOn = false;
  let record = []; // every turn of this game, for export / replay

  // ---------- Images: use the file if it exists, otherwise keep the placeholder ----------
  function loadImg(node, url) {
    if (!url) return;
    const img = new Image();
    img.onload = () => { node.style.backgroundImage = `url("${url}")`; node.classList.add("has-img"); };
    img.onerror = () => { node.style.backgroundImage = ""; node.classList.remove("has-img"); };
    img.src = url;
  }
  document.querySelectorAll("[data-img]").forEach((n) => loadImg(n, n.dataset.img));

  let npcFace = "";
  function setFace(emotion) {
    const angry = isAngry(emotion) || state.pressure >= 80;
    const face = angry ? "angry" : "calm";
    el.npc.classList.toggle("angry", angry);
    if (face !== npcFace) { npcFace = face; loadImg(el.npc, `assets/img/npc_${face}.png`); }
  }

  // ---------- Switching screens ----------
  function show(name) {
    [el.title, el.play, el.end].forEach((s) => s.classList.remove("active"));
    el[name].classList.add("active");
  }

  // ---------- Door bounce / NPC pulse (follows the voice volume) ----------
  let wobble = 0;
  let animStage = 1;      // which act the current speech belongs to (the door-opening line still counts as Act 1)
  let speaker = "";       // who is speaking: only "npc" moves the door or the NPC; "player" during replays
  Voice.onLoudness((v) => {
    if (speaker !== "npc") return; // not the NPC talking → nothing moves
    if (animStage === 1) {
      if (v > 0.02) wobble = (Math.random() * 4 - 2); // sound → random tilt between -2° and +2°
      else wobble *= 0.8;                              // silence → ease back to straight
      el.door.style.transform = `scale(${1 + 0.06 * v}) rotate(${wobble.toFixed(2)}deg)`;
    } else {
      el.npc.style.transform = `scale(${1 + 0.03 * v})`;
    }
  });
  // Visual only (a quick "slam"). Sound is decided once per turn in applyTurn.
  function slam(node) {
    node.classList.remove("slam"); void node.offsetWidth; node.classList.add("slam"); // restart the CSS animation
  }

  // ---------- Mood hint: shows for 2.5 seconds, then hides ----------
  let moodTimer = 0;
  function showMood(text, color) {
    el.moodTip.textContent = text;
    el.moodTip.className = color;           // "green" or "red" (colors are in style.css)
    clearTimeout(moodTimer);
    moodTimer = setTimeout(() => el.moodTip.classList.add("hidden"), 2500);
  }

  // ---------- Pressure meter ----------
  function renderPressure() {
    el.needle.style.bottom = `${state.pressure}%`;
    el.pnum.textContent = state.pressure;
  }

  function renderStage() {
    if (state.stage === 1) {
      el.stageTip.textContent = `Act 1: Get him to open the door · Convinced ${state.fooled}/2 · Busted ${state.busted}/2`;
      el.pressure.classList.add("hidden");
    } else {
      el.stageTip.textContent = `Act 2: Get him to pay · Line ${state.turn}/8 · Green streak ${state.greenStreak}/2`;
      el.pressure.classList.remove("hidden");
      renderPressure();
    }
    renderDebug();
  }

  // ---------- Debug panel ----------
  function renderDebug() {
    const { history, ...rest } = state;
    el.dState.textContent = JSON.stringify(rest, null, 1);
  }
  function logDebug(text, res) {
    const li = document.createElement("li");
    li.textContent = `[${res.label}] ${text} → ${res.line} (${res.emotion})` +
      (res.events.length ? ` events:${res.events.join(",")}` : "") +
      (res.ending ? ` ending:${res.ending}` : "");
    el.dLog.appendChild(li);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "`" && document.activeElement !== el.input) el.debug.classList.toggle("hidden");
  });
  $("btn-export").onclick = () => {
    const blob = new Blob([JSON.stringify({ source: "human", at: new Date().toISOString(), turns: record }, null, 1)],
      { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `game_${Date.now()}.json`;
    a.click();
  };

  // ---------- Calling the backend ----------
  async function callTurn(st, text) {
    if (MOCK) return MockAI.turn(st, text);
    const r = await fetch("/api/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: st, text })
    });
    if (!r.ok) throw new Error("turn " + r.status);
    return r.json();
  }
  // Check the backend reply before touching the game state.
  // Missing optional fields get defaults; a missing state or line makes the turn fail.
  function normalize(res) {
    if (!res || typeof res !== "object") throw new Error("reply is not an object");
    if (!res.state || typeof res.state !== "object" || typeof res.state.stage !== "number")
      throw new Error("reply has no valid state");
    if (typeof res.line !== "string" || !res.line.trim()) throw new Error("reply has no line");
    const emo = EMOTIONS.includes(toEnEmotion(res.emotion)) ? res.emotion : "suspicious";
    return {
      state: res.state,
      label: typeof res.label === "string" ? res.label : "?",
      line: res.line.trim(),
      emotion: emo,                 // kept as sent, so /api/tts gets the value the backend expects
      events: Array.isArray(res.events) ? res.events : [],
      ending: res.ending || null
    };
  }

  function withTimeout(p, ms) {
    return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
  }

  // ---------- One turn ----------
  function lock(on) {
    busy = on;
    el.form.classList.toggle("locked", on);
    if (micOn) on ? Voice.pause() : Voice.resume();
  }

  async function playerSays(text) {
    text = (text || "").trim();
    if (!text || busy) return;
    lock(true);
    el.subPlayer.classList.remove("draft");
    el.subPlayer.textContent = `You: ${text}`;
    el.input.value = "";

    const t0 = performance.now(); // the 15-second budget runs from here until the NPC starts speaking
    const fillerTimer = setTimeout(() => Voice.playFiller(state.stage), FILLER_DELAY);
    let res;
    try {
      res = normalize(await withTimeout(callTurn(state, text), TURN_TIMEOUT)); // validate first, then change state
    } catch (e) {
      clearTimeout(fillerTimer);
      console.warn("[turn] failed:", e.message);
      // This turn doesn't count; the state stays the same
      el.subNpc.textContent = `${NPC_NAME}: Huh? What'd you say?`;
      speaker = "npc";
      await Voice.speak("Huh? What'd you say?", "suspicious", { local: true }); // local voice, no TTS request
      speaker = "";
      lock(false);
      return;
    }
    clearTimeout(fillerTimer);
    // Whatever time is left goes to TTS, at most 5 seconds; with none left, use the browser voice
    const left = TURN_TIMEOUT - (performance.now() - t0);
    try {
      await applyTurn(text, res, Math.max(0, Math.min(5000, left)));
    } catch (e) {
      // If anything goes wrong while presenting, never leave the input locked
      console.error("[turn] error while presenting:", e);
      speaker = "";
      if (!el.end.classList.contains("active")) lock(false);
    }
  }

  // Present a reply. Live games and replays both go through here.
  async function applyTurn(text, res, ttsTimeout = 5000) {
    const prevStage = state.stage;
    const hist = [...(state.history || []), { who: "player", text }, { who: "npc", text: res.line }].slice(-6);
    state = { ...res.state, history: hist };
    record.push({ text, label: res.label, line: res.line, emotion: res.emotion,
                  events: res.events || [], ending: res.ending || null, state: { ...state, history: undefined } });
    logDebug(text, res);

    // Warning sound: angry, brake, or entering red → play it once for the whole turn
    const events = res.events || [];
    const angry = isAngry(res.emotion);
    const warn = angry || events.includes("brake") || events.includes("enter_red");

    // The NPC reacts
    if (prevStage === 1) {
      if (angry) slam(el.door);
    } else {
      setFace(res.emotion);
      if (angry) slam(el.npc);
    }
    el.subNpc.textContent = `${NPC_NAME}: ${res.line}`;
    if (prevStage === 2) renderPressure(); // move the needle first, then he talks
    if (events.includes("brake")) {
      el.moodTip.classList.add("hidden");   // the brake warning wins over "He's starting to cave"
      el.brakeTip.classList.remove("hidden");
      el.pressure.classList.remove("flash"); void el.pressure.offsetWidth; el.pressure.classList.add("flash");
    } else if (prevStage === 2) {
      el.brakeTip.classList.add("hidden");
    }
    if (warn) Voice.playSfx("warn"); // once per turn
    // Help players read the meter (no extra hint when the brake warning is already showing)
    if (events.includes("enter_green")) showMood("He's starting to cave", "green");
    else if (events.includes("enter_red") && !events.includes("brake")) showMood("He's about to snap", "red");

    animStage = prevStage;
    speaker = "npc";
    // stage tells the backend which voice to use: Act 1 = closed-door voice, Act 2 = open-door voice.
    // (The muffled filter is separate: it's the physical door, not his voice.)
    await Voice.speak(res.line, res.emotion, { muffled: prevStage === 1, stage: prevStage, ttsTimeout });
    speaker = "";
    wobble = 0;                       // done talking → door and NPC straighten up
    el.door.style.transform = "";
    el.npc.style.transform = "";

    if (events.includes("door_open")) await doorOpen();
    animStage = state.stage;
    renderStage();

    if (res.ending) return endGame(res.ending, res.line);
    lock(false);
    if (!micOn) el.input.focus();
  }

  // ---------- Cutscenes (shared) ----------
  // Plays assets/video/<name>.mp4 and finishes when it ends, is skipped, or fails.
  // Returns true if it actually played; false if the file is missing or can't play.
  // ★ To add a cutscene: put the video in assets/video/ and call  await playCutscene("name")
  const CUTSCENE_MAX = 30000; // 30-second cap so a stuck video can't block the game
  function playCutscene(name) {
    return new Promise((resolve) => {
      const v = el.video;
      let done = false, started = false, timer = 0;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        v.pause();
        v.removeAttribute("src"); v.load();     // release the video
        v.classList.add("hidden");
        el.skipTip.classList.add("hidden");
        v.onended = v.onerror = v.onplaying = v.onclick = null;
        document.removeEventListener("keydown", onKey);
        resolve(started);
      };
      const onKey = (e) => {
        if (e.key === " " || e.key === "Enter" || e.key === "Escape") { e.preventDefault(); finish(); }
      };
      v.onended = finish;
      v.onerror = finish;                        // missing file → finish right away, returns false
      v.onplaying = () => {                      // only show it once it's actually playing
        started = true;
        v.classList.remove("hidden");
        el.skipTip.classList.remove("hidden");
      };
      v.onclick = finish;                        // click to skip
      document.addEventListener("keydown", onKey);
      timer = setTimeout(finish, CUTSCENE_MAX);
      v.muted = false;                           // videos keep their own sound
      v.src = `assets/video/${name}.mp4`;
      v.play().catch(() => {                     // browser blocked sound → retry muted
        v.muted = true;
        v.play().catch(finish);
      });
    });
  }

  // ---------- Door opening ----------
  async function doorOpen() {
    Voice.playSfx("door_open");
    const played = await playCutscene("door_open");
    if (played) {                                // with a video: swap straight to the NPC
      el.door.classList.add("hidden");
      el.npc.classList.remove("hidden");
      setFace("calm");
      return;
    }
    // Without a video: door fades out, NPC fades in
    el.door.classList.add("fade-out");
    el.npc.classList.remove("hidden");
    el.npc.style.opacity = 0;
    setFace("calm");
    requestAnimationFrame(() => (el.npc.style.opacity = 1));
    await sleep(2000);
    el.door.classList.add("hidden");
  }

  // ---------- Endings ----------
  async function endGame(ending, lastLine) {
    const e = ENDINGS[ending] || ENDINGS.kicked;
    if (!ENDINGS[ending]) ending = "kicked";
    // Show the NPC's last line, so the ending always matches the conversation
    el.endQuote.textContent = lastLine ? `${NPC_NAME}: "${lastLine}"` : "";
    stopMic();
    Voice.stopLoop();
    busy = true;
    await sleep(600);                          // hold the last frame for a moment
    await playCutscene(`end_${ending}`);       // end_paid / end_fight / end_police / end_kicked
    Voice.playSfx(e.win ? "win" : "lose");
    el.endTitle.textContent = e.title;
    el.endReason.textContent = e.reason;
    el.endBg.className = "bg " + (e.win ? "win" : "lose");
    loadImg(el.endBg, `assets/img/end_${e.win ? "win" : "lose"}.png`);
    show("end");
    busy = false;
  }

  // ---------- Starting a game ----------
  function reset() {
    state = newState();
    animStage = 1;
    speaker = "";
    record = [];
    npcFace = "";
    el.dLog.innerHTML = "";
    el.door.className = "sprite placeholder-door";
    loadImg(el.door, "assets/img/door.png");
    el.door.style.transform = "";
    el.npc.className = "sprite placeholder-npc hidden";
    el.npc.style.opacity = "";
    el.brakeTip.classList.add("hidden");
    el.moodTip.classList.add("hidden");
    el.subNpc.textContent = "(You're standing outside Unit 3-07)";
    el.subPlayer.textContent = "";
    renderStage();
    lock(false);
  }

  let introSeen = false;
  async function startGame() {
    Voice.unlock(); // browsers only allow sound after the user clicks something
    if (!introSeen) {                          // the intro plays on the first game only, not on "Play again"
      introSeen = true;
      await playCutscene("intro");
    }
    reset();
    show("play");
    Voice.playLoop("ambience");
    Voice.playSfx("knock");
    if (REPLAY) return runReplay(REPLAY);
    el.input.focus();
  }

  // ---------- Microphone ----------
  function startMic() {
    const ok = Voice.listen({
      onPartial(t) { if (!busy) { el.subPlayer.classList.add("draft"); el.subPlayer.textContent = `You: ${t}…`; } },
      onFinal(t) { if (!busy) playerSays(t); },
      onError() { stopMic(); alert("Microphone access was blocked. You can keep playing by typing."); }
    });
    if (!ok) return alert("This browser doesn't support speech recognition. Please use Chrome, or type instead.");
    micOn = true;
    el.mic.classList.add("on");
    if (busy) Voice.pause();
  }
  function stopMic() { micOn = false; Voice.stop(); el.mic.classList.remove("on"); }
  el.mic.onclick = () => (micOn ? stopMic() : startMic());

  el.form.onsubmit = (e) => { e.preventDefault(); playerSays(el.input.value); }; // stop the page from reloading
  $("btn-start").onclick = startGame;
  $("btn-again").onclick = () => show("title");

  // ---------- Replay ----------
  // Replay file format (AI self-play output uses it too; the debug panel exports human games in it):
  // { "source": "ai" | "human",
  //   "turns": [ { "text": "what the collector said", "label": "convincing", "line": "the NPC's reply",
  //                "emotion": "suspicious", "events": [], "ending": null, "state": { ...state after this turn... } }, ... ] }
  async function runReplay(url) {
    el.form.classList.add("hidden");
    let data;
    try { data = await (await fetch(url)).json(); }
    catch (e) { el.subNpc.textContent = "Couldn't load replay file: " + url; return; }
    const turns = data.turns || [];
    await sleep(1200);
    for (const t of turns) {
      busy = true;
      el.subPlayer.textContent = `${data.source === "human" ? "Player" : "AI collector"}: ${t.text}`;
      el.subNpc.textContent = "";
      speaker = "player";               // collector speaking: door and NPC stay still
      await Voice.speak(t.text, "calm", { local: true }); // browser voice, so the collector doesn't sound like Wang
      speaker = "";
      await sleep(300);
      let turn;
      try { turn = normalize(t); }
      catch (e) { el.subNpc.textContent = "Bad turn in replay file: " + e.message; return; }
      await applyTurn(t.text, turn);
      if (t.ending) return;
      await sleep(600);
    }
  }

  // Show which mode the page is in
  $("mode-tip").textContent =
    REPLAY ? `Replay mode: ${REPLAY}` : MOCK ? "Mock mode (no backend, keyword-based judging)" : "Press ` to open the debug panel";
})();
