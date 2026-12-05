// Game flow: state machine, screens, trust / fear meter, subtitles, endings.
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
    meter: $("meter"), meterLabel: $("meter-label"), meterFill: $("meter-fill"), meterNum: $("meter-num"),
    tickLow: $("tick-low"), tickHigh: $("tick-high"),
    stageTip: $("stage-tip"),
    subNpc: $("sub-npc"), subPlayer: $("sub-player"),
    form: $("input-row"), input: $("input"), mic: $("btn-mic"),
    endBg: $("end-bg"), endTitle: $("end-title"), endReason: $("end-reason"), endQuote: $("end-quote"),
    moodTip: $("mood-tip"),
    debug: $("debug"), dState: $("debug-state"), dLog: $("debug-log")
  };

  // ★ Ending screens. The keys come from the backend (README: police, slammed, paid, kicked) and must not change.
  //   police can happen in either act, so it has one reason per act.
  const ENDINGS = {
    paid:    { win: true,  title: "You got paid",         reason: `${NPC_NAME} cracked and agreed to pay.` },
    slammed: { win: false, title: "Door slammed",         reason: `Three tries and the door never opened. ${NPC_NAME} told you to get lost.` },
    fight:   { win: false, title: "Waking up in hospital", reason: `You kept provoking ${NPC_NAME} after his warning.` },
    kicked:  { win: false, title: "Kicked out",           reason: `You talked in circles until ${NPC_NAME} threw you out.` },
    police:  { win: false, title: "He called the police",
               reason: { 1: `${NPC_NAME} called the police when the threats continued outside his door.`,
                         2: `You couldn't scare him. Once ${NPC_NAME} saw you were all talk, he called the cops.` } }
  };

  // ★ Rule numbers used only for the meter display. The server's data/rules.json is the source of truth;
  //   keep these in sync if the thresholds change there.
  const METER = {
    1: { label: "Trust", key: "trust", max: 100, low: 0, high: 70, turns: null },   // 70 or higher opens the door
    2: { label: "Fear",  key: "fear",  max: 100, low: 0, high: 85, turns: null }   // 85 or higher → paid
  };

  // Emotions: the frontend accepts English values or the original Chinese ones from the API contract
  const EMOTIONS = ["suspicious", "calm", "scared", "angry"];
  const EMOTION_ALIAS = { "怀疑": "suspicious", "平静": "calm", "害怕": "scared", "生气": "angry" };
  const toEnEmotion = (e) => EMOTION_ALIAS[e] || e;
  const isAngry = (e) => toEnEmotion(e) === "angry";

  // Starting state from the backend README. After that, always send back the state the server returned.
  const newState = () => ({ stage: 1, turn: 0, stageTurn: 0, trust: 30, fear: 0, warned: false, ending: null, history: [] });
  let state = newState();
  let busy = false;
  let micOn = false;
  let record = []; // every turn of this game, for export / replay

  // ---------- Images: use the file if it exists, otherwise keep the placeholder ----------
  // Only the latest request for a node wins, so a slow image can't overwrite a newer one.
  function loadImg(node, url, fallback) {
    if (!url) return;
    const token = (node._imgToken = (node._imgToken || 0) + 1);
    const img = new Image();
    img.onload = () => {
      if (node._imgToken !== token) return;
      node.style.backgroundImage = `url("${url}")`; node.classList.add("has-img");
    };
    img.onerror = () => {
      if (node._imgToken !== token) return;
      if (fallback) return loadImg(node, fallback);
      node.style.backgroundImage = ""; node.classList.remove("has-img");
    };
    img.src = url;
  }
  document.querySelectorAll("[data-img]").forEach((n) => loadImg(n, n.dataset.img));

  // ★ One image per emotion: assets/img/npc_suspicious.png, npc_calm.png, npc_scared.png, npc_angry.png.
  //   A missing one falls back to npc_calm.png. All four are preloaded so switching is instant.
  EMOTIONS.forEach((e) => { new Image().src = `assets/img/npc_${e}.png`; });
  let npcFace = "";
  function setFace(emotion) {
    const e = toEnEmotion(emotion);
    const face = EMOTIONS.includes(e) ? e : "calm";
    el.npc.classList.toggle("angry", face === "angry");
    if (face !== npcFace) {
      npcFace = face;
      loadImg(el.npc, `assets/img/npc_${face}.png`, face === "calm" ? null : "assets/img/npc_calm.png");
    }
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

  // ---------- Meter: trust in Act 1, fear in Act 2 ----------
  const pct = (v, max) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  function renderMeter() {
    const m = METER[state.stage];
    const value = state[m.key];
    el.meter.dataset.stage = state.stage;
    el.meterLabel.textContent = m.label;
    const warning = $("warning");
    warning.textContent = state.stage === 1 ? "Police warning" : "Last warning";
    warning.hidden = state.warned !== true;
    el.meterFill.style.height = pct(value, m.max);
    el.meterNum.textContent = value;
    el.tickLow.style.bottom = pct(m.low, m.max);
    el.tickHigh.style.bottom = pct(m.high, m.max);
  }

  function renderStage() {
    if (state.stage === 1) {
      el.stageTip.textContent = `Act 1: Get him to open the door · Turn ${state.stageTurn}`;
    } else {
      el.stageTip.textContent = `Act 2: Get him to pay · Turn ${state.stageTurn}`;
    }
    renderMeter();
    renderDebug();
  }

  // ---------- Debug panel ----------
  function renderDebug() {
    const { history, ...rest } = state;
    el.dState.textContent = JSON.stringify(rest, null, 1);
  }
  function logDebug(text, res) {
    const li = document.createElement("li");
    const tag = res.void ? "void" : `score ${res.score}`;
    li.textContent = `[${tag}] ${text} → ${res.line} (${res.emotion})` +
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
    if (!r.ok) { const err = new Error("turn " + r.status); err.status = r.status; throw err; }
    return r.json();
  }
  // Check the backend reply before touching the game state.
  // Missing optional fields get defaults; a missing state or line makes the turn fail.
  function normalize(res) {
    if (!res || typeof res !== "object") throw new Error("reply is not an object");
    const s = res.state;
    if (!s || typeof s !== "object" || ![1, 2].includes(s.stage) ||
        !["turn", "stageTurn", "trust", "fear"].every((k) => Number.isInteger(s[k])) || !Array.isArray(s.history))
      throw new Error("reply has no valid state");
    if (typeof res.line !== "string" || !res.line.trim()) throw new Error("reply has no line");
    const emo = EMOTIONS.includes(toEnEmotion(res.emotion)) ? res.emotion : "suspicious";
    return {
      state: s,                     // kept exactly as the server sent it (including its 20-line history)
      score: Number.isInteger(res.score) ? res.score : null,
      void: res.void === true,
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
      if (e.status === 409) {        // the server says this game already ended → back to the title screen
        lock(false);
        show("title");
        $("mode-tip").textContent = "That game had already ended. Press Start for a new one.";
        return;
      }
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
    const prevStage = state.stage;       // the stage at submission time picks the voice (README)
    const before = state;
    logDebug(text, res);

    // Void turn: the server could not judge the line. Say "What?" and change nothing.
    if (res.void) {
      el.subNpc.textContent = `${NPC_NAME}: ${res.line}`;
      animStage = prevStage;
      speaker = "npc";
      await Voice.speak(res.line, res.emotion, { muffled: prevStage === 1, stage: prevStage, ttsTimeout });
      speaker = "";
      wobble = 0;
      el.door.style.transform = "";
      el.npc.style.transform = "";
      lock(false);
      if (!micOn) el.input.focus();
      return;
    }

    record.push({ text, score: res.score, line: res.line, emotion: res.emotion, events: res.events,
                  ending: res.ending, void: false, state: { ...res.state, history: undefined } });

    const events = res.events;
    const angry = isAngry(res.emotion);
    if (prevStage === 2 && events.includes("fight_warning")) await playCutscene("npc_angry_onset");

    // The old state stays on screen until the NPC starts speaking (README). Then everything updates at once.
    let applied = false;
    const commit = () => {
      if (applied) return;
      applied = true;
      state = res.state;                 // exactly as the server sent it
      if (prevStage === 1) {
        if (angry) slam(el.door);
      } else {
        setFace(res.emotion);
        if (angry) slam(el.npc);
      }
      if (angry) Voice.playSfx("warn");
      el.subNpc.textContent = `${NPC_NAME}: ${res.line}`;
      renderMeter();                     // the meter still shows this act; the act switch happens after door_open
      renderDebug();
      // Help players read the meter in Act 2
      if (prevStage === 2 && before.fear <= 75 && state.fear > 75 && !res.ending) showMood("He's starting to cave", "green");
    };

    animStage = prevStage;
    speaker = "npc";
    // stage tells the backend which voice to use: Act 1 = closed-door voice, Act 2 = open-door voice.
    // (The muffled filter is separate: it's the physical door, not his voice.)
    await Voice.speak(res.line, res.emotion, { muffled: prevStage === 1, stage: prevStage, ttsTimeout, onStart: commit });
    commit();                            // in case no audio could play at all
    speaker = "";
    wobble = 0;                       // done talking → door and NPC straighten up
    el.door.style.transform = "";
    el.npc.style.transform = "";

    if (events.includes("door_open")) await doorOpen();
    animStage = state.stage;
    renderStage();

    if (res.ending) return endGame(res.ending, res.line, prevStage);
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
  async function endGame(ending, lastLine, stage = state.stage) {
    if (!ENDINGS[ending]) { console.warn("[ending] unknown ending:", ending); ending = "kicked"; }
    const e = ENDINGS[ending];
    const reason = typeof e.reason === "string" ? e.reason : e.reason[stage] || e.reason[1];
    // Show the NPC's last line, so the ending always matches the conversation
    el.endQuote.textContent = lastLine ? `${NPC_NAME}: "${lastLine}"` : "";
    stopMic();
    Voice.stopLoop();
    busy = true;
    await sleep(600);                          // hold the last frame for a moment
    const cutscene = ending === "paid" && npcFace === "angry" ? "end_paid_angry" : `end_${ending}`;
    await playCutscene(cutscene);
    Voice.playSfx(e.win ? "win" : "lose");
    el.endTitle.textContent = e.title;
    el.endReason.textContent = reason;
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
    await playCutscene("door_knock");
    if (REPLAY) return runReplay(REPLAY);
    el.input.focus();
  }

  // ---------- Microphone ----------
  function startMic() {
    const ok = Voice.listen({
      onPartial(t) { if (!busy) { el.subPlayer.classList.add("draft"); el.subPlayer.textContent = `You: ${t}…`; } },
      onFinal(t) { if (!busy) playerSays(t); },   // fires after 3 s of silence or 15 s in total (voice.js)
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
  //   "turns": [ { "text": "what the collector said", "score": 30, "line": "the NPC's reply",
  //                "emotion": "suspicious", "events": [], "ending": null, "void": false,
  //                "state": { ...the server's state after this turn... } }, ... ] }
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
      // Replay files store the state without its history, so give it an empty one
      try { turn = normalize({ ...t, state: { history: [], ending: t.ending ?? null, ...t.state } }); }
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
