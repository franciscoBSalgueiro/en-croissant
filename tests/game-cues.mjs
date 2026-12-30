import assert from "node:assert/strict";
import { moveCue, resultCue } from "../src/utils/gameCues.ts";

for (const home of ["white", "black"]) {
    assert.equal(resultCue("1-0", home), home === "white" ? "win" : "loss");
    assert.equal(resultCue("0-1", home), home === "black" ? "win" : "loss");
    assert.equal(resultCue("1/2-1/2", home), "draw");
    assert.equal(resultCue("*", home), undefined);
    assert.equal(moveCue("e4", "white", home), home === "white" ? "self" : "opponent");
}
for (const san of ["fxg8=Q", "c8=N", "a1=B", "d1=R+"]) assert.equal(moveCue(san), "promotion");
for (const san of ["O-O", "O-O-O+"]) assert.equal(moveCue(san), "castle");
assert.equal(moveCue("Qxe7+"), "check");
assert.equal(moveCue("Bxe7"), "capture");
assert.equal(moveCue("e8=Q#"), "check");
