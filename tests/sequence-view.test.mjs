import assert from "node:assert/strict"; import test from "node:test";
import { fasta, gcWindows, geneSegments, geneStatistics, paintExons, repeatFeatures, repeatShare, reverse } from "../src/sequence-view.js";
const f = (kind, start, end) => [kind, start, end], a = [f("e", 0, 100), f("e", 200, 300), f("c", 50, 100), f("c", 200, 217), f("z", 217, 220)], b = [f("e", 0, 100), f("e", 180, 300)];
test("coding in any isoform wins over UTR and noncoding", () => {
  assert.deepEqual(paintExons([b, a], false), [[0, 50, "utr5"], [50, 100, "coding"], [180, 200, "noncoding"], [200, 220, "coding"], [220, 300, "utr3"]]); assert.equal(paintExons([a], true)[0][2], "utr3"); assert.deepEqual(paintExons([b], false), [[0, 100, "noncoding"], [180, 300, "noncoding"]]);
});
test("segments follow the gene and cover it without gaps", () => {
  const blocks = [{ id: "E02", start: 0, end: 100 }, { id: "E01", start: 180, end: 300 }], out = geneSegments(blocks, true, true); assert.deepEqual(out.map(item => [item.label, item.start, item.end]), [["E01", 180, 300], ["Intron E01–E02", 100, 180], ["E02", 0, 100]]); assert.equal(geneSegments(blocks, true, false).length, 2);
});
test("statistics describe the whole gene", () => {
  const dna = "CGCGA" + "ATATT" + "GGCCN" + "ATTTA" + "CGTAA", blocks = [{ id: "E03", start: 100, end: 105 }, { id: "E02", start: 110, end: 115 }, { id: "E01", start: 120, end: 125 }], stats = geneStatistics(dna, 100, blocks, [[100, 105, "utr3"], [110, 115, "coding"], [120, 125, "utr5"]], true);
  assert.deepEqual([stats.length, stats.exons, stats.introns, stats.exonBases, stats.intronBases, stats.coding, stats.utr3], [25, 3, 2, 15, 10, 5, 5]); assert.equal(stats.gcIntrons, 0); assert(Math.abs(stats.gcExons - 10 / 14) < 1e-9); assert.equal(stats.cpg, 3); assert.equal(stats.longestIntron.ids, "E02–E03"); assert.equal(stats.bases.A + stats.bases.C + stats.bases.G + stats.bases.T, 24); assert.equal(stats.bases.A, [...dna].filter(base => base === "T").length);
  assert.deepEqual(gcWindows("GGAANN", 3), [1, 0, null]);
});
test("missing parts of repeats and overlaps are not counted", () => {
  const items = repeatFeatures([{ name: "L1M5#LINE/L1", chromStart: 80, blockSizes: "20,10,0,10", blockStarts: "-1,20,-1,60" }, { name: "AluY#SINE/Alu", chromStart: 105, blockSizes: "10", blockStarts: "0" }, { name: "(A)n#Simple_repeat", chromStart: 500, blockSizes: "5", blockStarts: "0" }], 100, 200);
  assert.deepEqual(items.map(item => [item.name, item.group, item.pieces]), [["L1M5", 1, [[100, 110], [140, 150]]], ["AluY", 0, [[105, 115]]]]); assert.equal(repeatShare(items, 100).all, .25);
});
test("case and strand survive", () => { assert.equal(reverse("aCGTn"), "nACGt"); assert.equal(fasta("x", "A".repeat(71)), `>x\n${"A".repeat(70)}\nA\n`); });
