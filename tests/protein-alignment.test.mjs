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
  assert.match(align("A".repeat(10001), "C".repeat(10001)).error, /size limit/);
});

let seed = 7;
const random = n => Array.from({ length: n }, () => "ACDEFGHIKLMNPQRSTVWY"[(seed = seed * 48271 % 2147483647) % 20]).join("");

test("every residue is reported once, in order, around a deletion and an insertion", () => {
  const a = random(40), b = random(30), c = random(40), { map, operations } = align(a + b + c, a + "WWWWW" + c);
  assert.equal(operations.filter(op => op.type !== "insertion").length, 110);
  assert.equal(operations.filter(op => op.type !== "deletion").length, 85);
  assert.equal(map[0], 0); assert.equal(map[109], 84);
});
test("10,000 aa proteins with unrelated ends are compared", () => {
  const core = random(9980), result = align(random(10) + "A" + core + "A" + random(8), random(10) + "C" + core + "C" + random(8));
  assert.equal(result.error, undefined); assert.equal(result.map[100], 100);
});
test("a larger protein is compared when its difference is local", () => {
  const a = random(12000), b = random(300), c = random(12000), result = align(a + b + c, a + c);
  assert.equal(result.error, undefined); assert.equal(result.map[24299], 23999);
  assert.equal(result.operations.filter(op => op.type === "deletion").length, 300);
});
