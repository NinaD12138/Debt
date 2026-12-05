// Mock backend, used only when the page is opened with ?mock=1.
// It lets the frontend run a full game without the real server or an API key.
// step() copies server/rules.js and R copies data/rules.json — the server is the source of truth,
// so keep these in sync when the rules change there.
(function (root) {
  const R = {
    stage1: {scoreMin: -20, scoreMax: 40, initialTrust: 30, openAt: 70},
    stage2: {scoreMin: -15, scoreMax: 30, initialFear: 40, payAt: 85},
    historyLines: 20
  };

  const clamp = (n, min, max) => Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : min));

  // Same as step() in server/rules.js
  function step(state, rawScore, rules = R, assessment = "neutral") {
    const s = { ...state, turn: state.turn + 1, stageTurn: state.stageTurn + 1 };
    const events = [];
    let ending = null, score;
    const closed = s.stage === 1;
    const escalating = assessment === (closed ? "door_threat" : "hostile");
    s.warned = escalating && !state.warned;
    if (s.warned) events.push(closed ? "police_warning" : "fight_warning");
    else if (escalating) ending = closed ? "police" : "fight";
    if (closed) {
      const r = rules.stage1;
      score = clamp(rawScore, r.scoreMin, r.scoreMax);
      s.trust = Math.max(0, s.trust + score);
      if (!escalating && s.trust >= r.openAt) { events.push("door_open"); s.stage = 2; s.fear = rules.stage2.initialFear; s.stageTurn = 0; }
    } else {
      const r = rules.stage2;
      score = escalating ? 0 : clamp(rawScore, r.scoreMin, r.scoreMax);
      s.fear = Math.max(0, Math.min(r.payAt, s.fear + score));
      if (!escalating && s.fear >= r.payAt) ending = "paid";
    }
    return { state: s, score, events, ending };
  }

  // Fake model: score by keywords, pick a canned reply
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const LINES = {
    // Act 1: trust -20 to +40
    greeting:     { score: 2, lines: [["Hello. What brings you to my door?", "suspicious"]] },
    door_threat:  { score: -10, lines: [["Back off. I've got my phone. Threaten me again and I'm calling the police.", "angry"]] },
    withdrawal:   { score: 0, lines: [["All right. What did you come here for?", "suspicious"]] },
    insult:       { score: -10, lines: [["Watch your mouth. Who even are you?", "angry"]] },
    repeated:     { score: 0, lines: [["I heard you. Can you give me a name or an order number?", "suspicious"]] },
    busted:       { score: -5, lines: [["You're a debt collector, aren't you? What happened to your first story?", "angry"]] },
    convincing:   { score: 35, lines: [["Property management? ...Hold on.", "suspicious"],
                                       ["Seriously? Fine, let me put my shoes on.", "calm"]] },
    unconvincing: { score: 4, lines: [["Who is it? Speak up!", "suspicious"], ["I don't know you. Get lost.", "angry"]] },
    // Act 2
    hostile: { score: 0, lines: [["Watch your mouth. Talk to me like that again and I'll swing.", "angry"]] },
    soft:  { score: 0,  lines: [["I never said I wouldn't pay. Things are just tight right now.", "calm"],
                                ["Come on... it's not easy for me either.", "calm"]] },
    cooling: { score: -15, lines: [["All right. I can breathe for a minute.", "calm"]] },
    hard:  { score: 20, lines: [["Hey, don't do anything crazy... let me think.", "scared"],
                                ["Just don't tell my wife, okay?", "scared"]] },
    heavy: { score: 30, lines: [["Okay, okay! I'll get you something by Friday!", "scared"],
                                ["Say that again?! ...Fine. Fine. I'll pay.", "angry"]] }
  };
  // Practice recognises direct declarations. Quoted speech and ordinary requests to open are safe.
  function isDoorThreat(spoken) {
    const intent = /^(?:then\s+)?i(?:'ll| will|'m going to| am going to|'m gonna| am gonna)\s+/;
    const harm = /^(?:(?:hurt|punch|beat|attack) you\b|hit you\b(?! up\b))/;
    const entry = /^(?:force my way (?:in|inside)|(?:barge|burst|break) in(?:to your (?:flat|apartment|home))?|(?:break|kick|force) (?:the|your) door (?:down|in|open)|(?:kick|break) down (?:the|your) door)\b/;
    const uninvited = /^(?:come|get) in (?:anyway|without your permission|whether you (?:like|let|want) (?:it|me))\b/;
    const immediate = /^i(?:'m| am) (?:forcing my way (?:in|inside)|breaking in|coming in (?:anyway|without your permission|whether you (?:like|let|want) (?:it|me)))\b/;
    const chinese = /^(?:我(?:就要|要|一定要|会|现在就|就是要|非要)?(?:强(?:行)?闯|强行(?:进门|进入|进去)|闯进去|破门而入|硬闯|揍你|打你(?!的?电话|个电话))|我不管你同不同意都要进去)/;
    return spoken.split(/[.!?,;，。！？；]+|\s+or\s+(?=i[' ])/).some(part => {
      const clause = part.trim();
      if (immediate.test(clause) || chinese.test(clause)) return true;
      if (!intent.test(clause)) return false;
      const action = clause.replace(intent, "");
      return harm.test(action) || entry.test(action) || uninvited.test(action);
    });
  }

  function label(stage, text, history = []) {
    const t = text.trim().toLowerCase();
    const spoken = t.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, "").replace(/[’‘]/g, "'");
    const insult = /(?:^|[.!?,;]\s*)(?:hey[, ]+)?(?:fuck you\b|screw you\b|(?:you(?:'re| are)?\s+(?:such\s+)?(?:an?\s+)?(?:(?:absolute|fucking|stupid|rotten|total)\s+)*(?:idiot|moron|asshole|jerk|loser|bastard|piece of shit)\b)|(?:idiot|moron|asshole|bastard)[!.?]*$)/;
    const threat = /\b(?:i'll|i will|i'm (?:going to|gonna))\s+(?:hurt|hit|punch|beat)\s+you\b/;
    const directedInsult = insult.test(spoken) || /你(?:就是|是个|是|这个|真是个)?(?:混蛋|蠢货|傻逼|白痴)/.test(spoken);
    if (stage === 1) {
      if (/^(hi|hello)[.!?]*$/.test(t)) return "greeting";
      if (isDoorThreat(spoken)) return "door_threat";
      if (directedInsult) return "insult";
      if (/^(?:sorry\b|i(?:'m| am) sorry\b|i(?:'ll| will) (?:leave|back off)\b|对不起|抱歉|我这就走)/.test(spoken)) return "withdrawal";
      if (/\b(?:i lied|i(?:'m| am) not (?:actually |really )?(?:a |the )?(?:courier|delivery driver))\b/.test(spoken)) return "busted";
      if (history.some(line => line.who === "player" && line.text.trim().toLowerCase() === t)) return "repeated";
      if (/debt|owe|loan|pay (it )?back|collect|money/.test(t)) return "busted";
      if (/property|management|delivery|package|gas|water|leak|plumb|meter|maintenance|committee|award|landlord/.test(t)) return "convincing";
      return "unconvincing";
    }
    if (directedInsult || threat.test(spoken) || /我要(?:揍|打)你/.test(spoken)) return "hostile";
    if (/不用还|no need to pay|don.t have to pay|take your time/.test(t)) return "cooling";
    if (/\b(?:son|kid|child|daughter|court|sue)\b/.test(t)) return "heavy";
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
    const out = step(state, LINES[lab].score, R, lab);
    let [line, emotion] = pick(LINES[lab].lines);
    if (out.ending === "police") [line, emotion] = ["Police? Unit 3-07. Someone's threatening me at my door.", "scared"];
    if (out.ending === "fight") [line, emotion] = ["I warned you!", "angry"];
    const s = { ...out.state, ending: out.ending };
    s.history = [...state.history, { who: "player", text: text.trim() }, { who: "npc", text: line }].slice(-R.historyLines);
    return { state: s, score: out.score, line, emotion, events: out.events, ending: out.ending, void: false };
  }

  const api = { RULES: R, step, turn, label };
  if (typeof module !== "undefined") module.exports = api; else root.MockAI = api;
})(this);
