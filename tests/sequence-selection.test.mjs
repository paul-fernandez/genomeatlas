import test from "node:test";
import assert from "node:assert/strict";
import { groupSequenceMembers, mergeSequenceIntervals } from "../src/sequence-selection.js";

test("adjacent and overlapping coordinates merge without filling unselected gaps", () => {
  assert.deepEqual(mergeSequenceIntervals([{ start: 12, end: 14 }, { start: 10, end: 13 },
    { start: 20, end: 22 }, { start: 14, end: 15 }]), [{ start: 10, end: 15 }, { start: 20, end: 22 }]);
});

test("copy groups retain strands, split codons, isoforms and reading frames", () => {
  const protein = { sequenceType: "protein", transcriptId: "NM_1.1", strand: "-", residueStart: 3,
    sequence: "R", intervals: [{ start: 18, end: 20 }, { start: 91, end: 92 }] };
  const groups = groupSequenceMembers([
    { start: 10, end: 12, strand: "+" }, { start: 11, end: 13, strand: "+" }, { start: 10, end: 12, strand: "-" },
    protein, { ...protein }, { ...protein, transcriptId: "NM_2.1" },
    { start: 20, end: 23, sequenceType: "frame", frame: "+1", strand: "+", residueStart: 6, sequence: "A" },
    { start: 22, end: 25, sequenceType: "frame", frame: "+2", strand: "+", residueStart: 6, sequence: "T" },
    { ...protein, residueStart: 1, sequence: "M" },
  ]);
  assert.deepEqual(groups.map(group => [group.type, group.identity, group.count, group.sequence]), [
    ["dna", "+", 10, ""], ["dna", "-", 9, ""], ["protein", "NM_1.1", 2, "MR"],
    ["protein", "NM_2.1", 1, "R"], ["frame", "+1", 1, "A"], ["frame", "+2", 1, "T"],
  ]);
  // DNA includes the bases under selected residues, minus the lone far base at 91.
  assert.deepEqual(groups[0].intervals, [{ start: 10, end: 13 }, { start: 18, end: 25 }]);
  assert.deepEqual(groups[2].intervals, protein.intervals);
  assert.deepEqual(groups[2].ranges, [{ start: 1, end: 2 }, { start: 3, end: 4 }]);
});

test("transcript-specific DNA stays separate and protein CDS follows residue order", () => {
  const dna = { start: 10, end: 12, strand: "-" };
  const peptide = { sequenceType: "protein", transcriptId: "NM_1.1", strand: "-" };
  const groups = groupSequenceMembers([
    { ...dna, transcriptId: "NM_1.1" }, { ...dna, transcriptId: "NM_2.1" },
    { ...peptide, start: 14, end: 17, residueStart: 9, sequence: "K", coding: "AAA" },
    { ...peptide, start: 40, end: 43, residueStart: 4, sequence: "M", coding: "ATG" },
  ]);
  assert.deepEqual(groups.slice(0, 2).map(group => group.transcriptId), ["NM_1.1", "NM_2.1"]);
  assert.equal(groups[2].sequence, "MK");
  assert.equal(groups[2].coding, "ATGAAA");
});
