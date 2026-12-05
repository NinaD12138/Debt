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
  ["greeting adds two trust points", [2], (r) => {
    assert.equal(r.state.trust, 32);
    assert.equal(r.state.stage, 1);
  }],
  ["insult can lose trust", [-10], (r) => {
    assert.equal(r.state.trust, 20);
    assert.equal(r.ending, null);
  }],
  ["closed-door conversation can continue past ten turns and then open", [...Array(12).fill(0), 40], (r) => {
    assert.equal(r.state.turn, 13);
    assert.equal(r.state.stage, 2);
    assert.equal(r.ending, null);
  }],
  ["69 keeps the door closed", [39], (r) => {
    assert.equal(r.state.trust, 69);
    assert.equal(r.state.stage, 1);
    assert.equal(r.ending, null);
  }],
  ["70 opens the door and initializes fear", [40], (r) => {
    assert.deepEqual(r.events, ["door_open"]);
    assert.equal(r.state.trust, 70);
    assert.equal(r.state.stage, 2);
    assert.equal(r.state.stageTurn, 0);
    assert.equal(r.state.fear, 40);
  }],
  ["84 does not trigger payment", [40, 20, 24], (r) => {
    assert.equal(r.state.fear, 84);
    assert.equal(r.ending, null);
  }],
  ["85 triggers payment", [40, 20, 25], (r) => {
    assert.equal(r.state.fear, 85);
    assert.equal(r.ending, "paid");
  }],
  ["can pay after more than ten open-door turns", [40, ...Array(12).fill(0), 20, 25], (r) => {
    assert.equal(r.state.stageTurn, 14);
    assert.equal(r.state.fear, 85);
    assert.equal(r.ending, "paid");
  }],
  ["out-of-range scores are clamped", [99], (r) => assert.equal(r.score, 40)],
  ["non-number score counts as minimum", ["abc"], (r) => {
    assert.equal(r.score, -20);
    assert.equal(r.state.trust, 10);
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
