import assert from "node:assert/strict";
import test from "node:test";
import { clockSignal, reviewGrade } from "../src/utils/review.ts";

test("match the engine line without overriding more specific grades", () => {
  assert.equal(reviewGrade(undefined, "O-O", "O-O"), "best");
  assert.equal(reviewGrade(undefined, "e4", "d4"), undefined);
  assert.equal(reviewGrade(undefined), undefined);
  for (const [mark, grade] of Object.entries({
    "!!": "brilliant",
    "!": "great",
    "?!": "inaccuracy",
    "?": "mistake",
    "??": "blunder",
    "!?": "interesting",
  }))
    assert.equal(reviewGrade(mark, "Nf3", "Nf3"), grade);
});

test("low clock cues only fire on downward threshold crossings", () => {
  assert.equal(clockSignal(10200, 9950), "warning");
  for (const ms of [3000, 2000, 1000]) assert.equal(clockSignal(ms + 20, ms), "tick");
  for (const times of [
    [null, 10],
    [2000, null],
    [3000, 2990],
    [800, 0],
    [800, 3000],
    [10500, 10100],
  ])
    assert.equal(clockSignal(...times), undefined);
});
