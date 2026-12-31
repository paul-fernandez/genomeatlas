import assert from "node:assert/strict";
import test from "node:test";
import { junctionCodon } from "../src/translation.js";

test("split codons center on the two-base exon on either strand", () => {
  for (const [bases, strand, center, partner] of [
    [[9, 20, 21], "+", 21, 10],
    [[9, 10, 20], "+", 10, 20],
    [[31, 20, 19], "-", 20, 31],
    [[31, 30, 19], "-", 31, 20],
  ]) {
    const result = junctionCodon(bases, strand);
    assert.equal(result.center, center);
    assert.deepEqual(result.partners, [partner]);
  }
});

test("three-exon codons use the middle exon and keep both partners", () => {
  const result = junctionCodon([9, 20, 30], "+");
  assert.equal(result.center, 20.5);
  assert.deepEqual(result.partners, [10, 30]);
  assert.equal(result.junctions.length, 2);
  assert.equal(junctionCodon([9, 10, 11], "+"), null);
});
