// Mock backend, used only when the page is opened with ?mock=1.
// It lets the frontend run a full game without the real server or an API key.
// step() copies server/rules.js and R copies data/rules.json — the server is the source of truth,
// so keep these in sync when the rules change there.
(function (root) {
  const R = {
    maxTurns: 10,
    stage1: { maxTurns: 3, scoreMin: -20, scoreMax: 40, initialTrust: 30, openAt: 70, policeBelow: 25 },
    stage2: { scoreMin: 0, scoreMax: 30, initialFear: 40, payAt: 85, checkAtTurn: 3, policeBelow: 15 },
    historyLines: 20
  };

  const clamp = (n, min, max) => Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : min));

  // Same as step() in server/rules.js
  function step(state, rawScore, rules = R) {
    const s = { ...state, turn: state.turn + 1, stageTurn: state.stageTurn + 1 };
    const events = [];
    let ending = null, score;
    if (s.stage === 1) {
      const r = rules.stage1;
      score = clamp(rawScore, r.scoreMin, r.scoreMax);
      s.trust = Math.max(0, s.trust + score);
      if (s.trust >= r.openAt) { events.push("door_open"); s.stage = 2; s.fear = rules.stage2.initialFear; s.stageTurn = 0; }
      else if (s.trust < r.policeBelow) ending = "police";
      else if (s.stageTurn >= r.maxTurns) ending = "slammed";
    } else {
      const r = rules.stage2;
      score = clamp(rawScore, r.scoreMin, r.scoreMax);
      s.fear += score;
      if (s.fear >= r.payAt) ending = "paid";
      else if (s.stageTurn === r.checkAtTurn && s.fear < r.policeBelow) ending = "police";
      else if (s.turn >= rules.maxTurns) ending = "kicked";
    }
    return { state: s, score, events, ending };
  }

  // Fake model: score by keywords, pick a canned reply
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const LINES = {
    // Act 1: trust -20 to +40
    greeting:     { score: 2, lines: [["Hello. What brings you to my door?", "suspicious"]] },
    insult:       { score: -10, lines: [["Watch your mouth. Who even are you?", "angry"]] },
    repeated:     { score: 0, lines: [["I heard you. Can you give me a name or an order number?", "suspicious"]] },
    busted:       { score: -5, lines: [["You're a debt collector, aren't you? I'm calling the cops!", "angry"]] },
    convincing:   { score: 35, lines: [["Property management? ...Hold on.", "suspicious"],
                                       ["Seriously? Fine, let me put my shoes on.", "calm"]] },
    unconvincing: { score: 4, lines: [["Who is it? Speak up!", "suspicious"], ["I don't know you. Get lost.", "angry"]] },
    // Act 2: fear 0–30
    soft:  { score: 5,  lines: [["I never said I wouldn't pay. Things are just tight right now.", "calm"],
                                ["Come on... it's not easy for me either.", "calm"]] },
    hard:  { score: 20, lines: [["Hey, don't do anything crazy... let me think.", "scared"],
                                ["Just don't tell my wife, okay?", "scared"]] },
    heavy: { score: 30, lines: [["Okay, okay! I'll get you something by Friday!", "scared"],
                                ["Say that again?! ...Fine. Fine. I'll pay.", "angry"]] }
  };
  function label(stage, text, history = []) {
    const t = text.trim().toLowerCase();
    if (stage === 1) {
      if (/^(hi|hello)[.!?]*$/.test(t)) return "greeting";
      if (/^(fuck you|screw you|you idiot|you asshole)[.!?]*$/.test(t)) return "insult";
      if (history.some(line => line.who === "player" && line.text.trim().toLowerCase() === t)) return "repeated";
      if (/debt|owe|loan|pay (it )?back|collect|money/.test(t)) return "busted";
      if (/property|management|delivery|package|gas|water|leak|plumb|meter|maintenance|committee|award|landlord/.test(t)) return "convincing";
      return "unconvincing";
    }
    if (/son|kid|child|daughter|smash|break|hurt|burn|beat|court|sue/.test(t)) return "heavy";
    if (/deadline|today|wife|neighbo|expose|last chance|right now|everyone/.test(t)) return "hard";
    return "soft";
  }

  // Same response shape as POST /api/turn. Type "void" to simulate a void turn, "409" for an ended game.
  async function turn(state, text) {
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 800));
    if (state.ending) { const e = new Error("turn 409"); e.status = 409; throw e; }
    if (/^\s*void\s*$/i.test(text))
      return { state, score: null, line: "What?", emotion: "suspicious", events: [], ending: null, void: true };
    const lab = label(state.stage, text, state.history);
    const [line, emotion] = pick(LINES[lab].lines);
    const out = step(state, LINES[lab].score);
    const s = { ...out.state, ending: out.ending };
    s.history = [...state.history, { who: "player", text: text.trim() }, { who: "npc", text: line }].slice(-R.historyLines);
    return { state: s, score: out.score, line, emotion, events: out.events, ending: out.ending, void: false };
  }

  const api = { RULES: R, step, turn, label };
  if (typeof module !== "undefined") module.exports = api; else root.MockAI = api;
})(this);
