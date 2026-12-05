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

assert.equal(initialState().trust, 30);
const cases = [
  ["49 keeps the door closed", [19], (r) => {
    assert.equal(r.state.trust, 49);
    assert.equal(r.state.stage, 1);
    assert.equal(r.ending, null);
  }],
  ["50 opens the door and initializes fear", [20], (r) => {
    assert.deepEqual(r.events, ["door_open"]);
    assert.equal(r.state.trust, 50);
    assert.equal(r.state.stage, 2);
    assert.equal(r.state.stageTurn, 0);
    assert.equal(r.state.fear, 40);
  }],
  ["59 does not trigger payment", [20, 19], (r) => {
    assert.equal(r.state.fear, 59);
    assert.equal(r.ending, null);
  }],
  ["60 triggers payment", [20, 20], (r) => {
    assert.equal(r.state.fear, 60);
    assert.equal(r.ending, "paid");
  }],
  ["kicked at turn 10", [20, ...Array(9).fill(0)], (r) => {
    assert.equal(r.state.turn, 10);
    assert.equal(r.state.fear, 40);
    assert.equal(r.ending, "kicked");
  }],
  ["out-of-range scores are clamped", [99], (r) => assert.equal(r.score, 40)],
  ["non-number score counts as minimum", ["abc"], (r) => {
    assert.equal(r.score, 10);
    assert.equal(r.state.trust, 40);
    assert.equal(r.ending, null);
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
