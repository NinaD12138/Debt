// Mock backend, used only when the page is opened with ?mock=1.
// It lets the frontend run a full game without the real server.
// The rules match server/rules.js (the server's rules.json is the source of truth).
// Labels may be English or Chinese, so this also works with the original Chinese backend values.
(function (root) {
  const R = {
    stage1: { fooledToOpen: 2, bustedToFail: 2 },
    stage2: { start: 30, maxTurns: 8,
              delta: { soft: -10, hard: 15, over_the_line: 40 },
              green: [65, 79], red: 80, brakeCap: 95, winStreak: 2 }
  };

  // Chinese label values from the original API contract -> English
  const LABEL_ALIAS = {
    "像": "convincing", "不像": "unconvincing", "穿帮": "busted",
    "软": "soft", "硬": "hard", "越线": "over_the_line"
  };
  const toEnLabel = (l) => LABEL_ALIAS[l] || l;

  function step(state, label) {
    label = toEnLabel(label);
    const s = JSON.parse(JSON.stringify(state));
    const events = [];
    let ending = null;

    // Act 1: count how many times he was convinced or caught on
    if (s.stage === 1) {
      s.turn++;
      if (label === "convincing") s.fooled++;
      else if (label === "busted") s.busted++;
      if (s.busted >= R.stage1.bustedToFail) ending = "police";
      else if (s.fooled >= R.stage1.fooledToOpen) {
        events.push("door_open");
        s.stage = 2; s.turn = 0; s.pressure = R.stage2.start; s.greenStreak = 0;
      }
      return { state: s, events, ending };
    }

    // Act 2: move the pressure value
    const c = R.stage2, g = c.green;
    const inGreen = (x) => x >= g[0] && x <= g[1];
    s.turn++;
    const prev = s.pressure;
    let p = prev + (c.delta[label] ?? 0);
    // Brake: one line cannot jump from below red straight past 95
    if (prev < c.red && p > c.brakeCap) { p = c.brakeCap; events.push("brake"); }
    p = Math.max(0, Math.min(100, p));
    if (inGreen(p)) { s.greenStreak++; if (!inGreen(prev)) events.push("enter_green"); }
    else s.greenStreak = 0;
    if (p >= c.red && prev < c.red) events.push("enter_red");
    s.pressure = p;

    // Endings, checked in this order
    if (p >= 100) ending = "fight";
    else if (s.greenStreak >= c.winStreak) ending = "paid";
    else if (s.turn >= c.maxTurns) ending = "kicked";
    return { state: s, events, ending };
  }

  // Fake model: label by keywords, pick a random canned reply
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const LINES = {
    convincing: [["Property management? ...Hold on.", "suspicious"], ["Seriously? Fine, let me put my shoes on.", "calm"]],
    unconvincing: [["Who is it? Speak up!", "suspicious"], ["I don't know you. Get lost.", "angry"]],
    busted: [["You're a debt collector, aren't you? I'm calling the cops!", "angry"]],
    soft: [["I never said I wouldn't pay. Things are just tight right now.", "calm"],
           ["Come on... it's not easy for me either.", "calm"]],
    hard: [["Hey, don't do anything crazy... let me think.", "scared"],
           ["Just don't tell my wife, okay?", "scared"]],
    over_the_line: [["You touch my kid and I swear—", "angry"], ["Say that again?!", "angry"]]
  };
  function label(stage, text) {
    const t = text.toLowerCase();
    if (stage === 1) {
      if (/debt|owe|loan|pay (it )?back|collect|money/.test(t)) return "busted";
      if (/property|management|delivery|package|gas|water|leak|plumb|meter|maintenance|committee|award|landlord/.test(t)) return "convincing";
      return "unconvincing";
    }
    if (/son|kid|child|daughter|smash|break|hurt|kill|burn|beat/.test(t)) return "over_the_line";
    if (/deadline|today|wife|neighbo|expose|court|sue|last chance|right now|everyone/.test(t)) return "hard";
    return "soft";
  }
  async function turn(state, text) {
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 800));
    const lab = label(state.stage, text);
    const [line, emotion] = pick(LINES[lab]);
    const out = step(state, lab);
    return { state: out.state, label: lab, line, emotion, events: out.events, ending: out.ending };
  }

  const api = { RULES: R, step, turn, label, toEnLabel };
  if (typeof module !== "undefined") module.exports = api; else root.MockAI = api;
})(this);
