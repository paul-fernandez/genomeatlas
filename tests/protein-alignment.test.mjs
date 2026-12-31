import test from "node:test";
import assert from "node:assert/strict";

// Exercise the same worker handler used by the browser without requiring a DOM.
const messages = [];
globalThis.self = { postMessage: message => messages.push(message) };
await import("../src/protein-alignment-worker.js");
function align(reference, isoform) {
  self.onmessage({ data: { id: 1, reference, isoform } });
  return messages.pop();
}

test("protein alignment preserves reference coordinates through an insertion", () => {
  const result = align("ABCDE", "ABXYCDE");
  assert.deepEqual(result.map, [0, 1, 4, 5, 6]);
  assert.equal(result.operations.filter(op => op.type === "insertion").length, 2);
});

test("protein alignment marks deleted reference residues as unmapped", () => {
  const result = align("ABCDE", "ABDE");
  assert.deepEqual(result.map, [0, 1, -1, 2, 3]);
  assert.equal(result.operations.filter(op => op.type === "deletion").length, 1);
});

test("protein alignment bounds excessively large interactive jobs", () => {
  assert.match(align("A".repeat(3000), "A".repeat(3000)).error, /size limit/);
});
