// Run: node server/rules.test.js
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { initialState, step } from "./rules.js";

const rules = JSON.parse(readFileSync(new URL("../data/rules.json", import.meta.url), "utf8"));

function play(scores) {
  let state = initialState();
  let last;
  for (const score of scores) {
    last = step(state, score, rules);
    state = last.state;
    if (last.ending) break;
  }
  return last;
}

const cases = [
  ["door opens on turn 2", [30, 35], (r) => {
    assert.deepEqual(r.events, ["door_open"]);
    assert.equal(r.state.trust, 65);
    assert.equal(r.state.stage, 2);
    assert.equal(r.state.stageTurn, 0);
  }],
  ["stage 1 police", [12], (r) => {
    assert.equal(r.ending, "police");
    assert.equal(r.state.trust, 12);
  }],
  ["door slammed after 3 turns", [25, 15, 15], (r) => {
    assert.equal(r.ending, "slammed");
    assert.equal(r.state.trust, 55);
  }],
  ["paid", [30, 35, 30, 30, 30], (r) => {
    assert.equal(r.ending, "paid");
    assert.equal(r.state.fear, 90);
  }],
  ["stage 2 police", [30, 35, 4, 4, 4], (r) => {
    assert.equal(r.ending, "police");
    assert.equal(r.state.fear, 12);
  }],
  ["kicked at turn 10", [30, 35, 10, 10, 10, 10, 10, 10, 10, 10], (r) => {
    assert.equal(r.ending, "kicked");
    assert.equal(r.state.turn, 10);
    assert.equal(r.state.fear, 80);
  }],
  ["out-of-range scores are clamped", [99], (r) => {
    assert.equal(r.score, 40);
  }],
  ["non-number score counts as minimum", ["abc"], (r) => {
    assert.equal(r.score, 10);
    assert.equal(r.ending, "police");
  }],
];

let failed = 0;
for (const [name, scores, check] of cases) {
  try {
    check(play(scores));
    console.log("PASS", name);
  } catch (e) {
    failed++;
    console.log("FAIL", name, "-", e.message);
  }
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
