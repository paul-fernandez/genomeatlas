import test from "node:test";
import assert from "node:assert/strict";
import { assembleTranscript, peptideMolecularWeight, reverseComplement, translateDNA } from "../src/translation.js";

test("six reading frames translate the correct strands and offsets", () => {
  assert.equal(translateDNA("ATGGCTTAA", 0), "MA*");
  assert.equal(translateDNA("ATGGCTTAA", 3), "LSH");
  assert.equal(reverseComplement("ATGGCTTAA"), "TTAAGCCAT");
});

test("spliced translation preserves a codon split across exon junctions", async () => {
  const genome = "TTAAG" + "NNNNN" + "CCAT";
  const exons = [["e", 0, 5, "g", "tx", "tx", "coding", "-", "2"], ["e", 10, 14, "g", "tx", "tx", "coding", "-", "1"]];
  const cds = [["c", 0, 5, "g", "tx", "tx", "coding", "-", "2"], ["c", 10, 14, "g", "tx", "tx", "coding", "-", "0"]];
  const result = await assembleTranscript("1", "-", exons, cds, async (_chr, start, end) => genome.slice(start, end));
  assert.equal(result.coding, "ATGGCTTAA");
  assert.equal(result.protein, "MA*");
});

test("selected peptide mass includes terminal water and handles unresolved residues", () => {
  assert.ok(Math.abs(peptideMolecularWeight("MA") - 220.2867) < 1e-6);
  assert.equal(peptideMolecularWeight("X"), null);
  assert.equal(peptideMolecularWeight("MA*"), null);
  assert.equal(peptideMolecularWeight(""), null);
});
