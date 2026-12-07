// Pure game rules: no network calls. step() is called once per valid turn.
// If the model times out or returns bad output, do NOT call step(); the turn is void.

import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../data/rules.json", import.meta.url), "utf8"));

export function initialState() {
  return { stage: 1, turn: 0, stageTurn: 0, trust: config.stage1.initialTrust, fear: 0, warned: false, history: [] };
}

export function step(state, rawScore, rules, assessment = 'neutral') {
  const s = { ...state, turn: state.turn + 1, stageTurn: state.stageTurn + 1 };
  const events = [];
  let ending = null;
  let score;

  if (s.stage === 1) {
    const r = rules.stage1;
    score = clamp(rawScore, r.scoreMin, r.scoreMax);
    s.trust = Math.max(0, s.trust + score);
    s.credibleReasons = (state.credibleReasons ?? 0) + Number(assessment === "credible_business");
    if (s.stageTurn >= r.minTurns && s.trust >= r.openAt && s.credibleReasons >= r.minReasons) {
      events.push("door_open");
      s.stage = 2;
      s.fear = rules.stage2.initialFear;
      s.stageTurn = 0;
    }
  } else {
    const r = rules.stage2;
    const hostile = assessment === 'hostile';
    s.warned = hostile && !state.warned;
    if (s.warned) events.push('fight_warning');
    if (hostile && state.warned) ending = 'fight';
    score = hostile ? 0 : clamp(rawScore, r.scoreMin, r.scoreMax);
    s.fear = Math.max(0, Math.min(r.payAt, s.fear + score));
    if (!hostile && s.stageTurn >= r.minTurns && s.fear >= r.payAt) {
      ending = "paid";
    }
    if (!ending && s.stageTurn >= r.maxTurns) ending = "kicked";
  }

  return { state: s, score, events, ending };
}

export function moodText(state) {
  if (state.stage === 1) {
    return state.trust < 30 ? "very guarded" : "starting to believe them";
  }
  if (state.fear < 30) return "blustering and stalling";
  if (state.fear <= 75) return "nervous, looking for a way out";
  return "scared, about to give in";
}

export function stageText(state) {
  return state.stage === 1
    ? "Act 1. The door is closed and someone is outside"
    : "Act 2. The door is open and the visitor is standing in front of you";
}

function clamp(n, min, max) {
  const x = Number.isFinite(n) ? Math.round(n) : min;
  return Math.min(max, Math.max(min, x));
}