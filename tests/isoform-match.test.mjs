import assert from "node:assert/strict";
import test from "node:test";
import { matchTranscripts, proteinLabel, sameSplicing, transcriptShape } from "../src/isoform-match.js";

// Builds exons from lengths, on either strand and anywhere in the genome.
const build = (exons, { at = 1000, introns, minus = false, coding = [] } = {}) => { let x = at; const spans = exons.map((length, i) => { const span = [x, x + length]; x += length + (introns?.[i] ?? 500 + 100 * i); return span; });
  const place = minus ? ([a, b]) => [100000 - b, 100000 - a] : span => span; return transcriptShape({ exons: spans.map(place), coding: coding.map(([i, from, to]) => place([spans[i][0] + from, spans[i][0] + to])), minus }); };
test("shape ignores position and strand, and joins a separate stop codon", () => {
  const coding = [[0, 50, 100], [1, 0, 60], [1, 60, 63]];
  assert.deepEqual(build([100, 80, 300], { coding }), build([100, 80, 300], { at: 77000, minus: true, coding })); assert.deepEqual(build([100, 80, 300], { coding }).coding, [50, 63]);
});
test("KIF3A: a one base or one small exon difference is another isoform", () => {
  const tail = [157, 181, 111], full = [225, 274, 145, 99, 72, 9, ...tail, 4055], skip = [225, 274, 145, 99, ...tail, 4055], near = [225, 274, 145, 100, 68, 9, ...tail, 1051];
  const mine = [["NM_1.2", "Isoform 3", full], ["NM_2.7", "Isoform 1", skip]].map(([id, label, exons]) => ({ id, label, shape: build(exons) }));
  const found = matchTranscripts(mine, [{ id: "A", shape: build([6, ...full.slice(1, -1), 49]) }, { id: "B", shape: build(skip, { at: 5 }) }, { id: "C", shape: build(near) }, { id: "D", mane: "NM_1.3", shape: build([5, 5]) }, { id: "E", shape: build([154, 274, 145, 85]) }]);
  assert.equal(found.get("A").label, "Isoform 3"); assert.equal(found.get("B").label, "Isoform 1"); assert.deepEqual([found.get("C").kind, found.get("C").label], ["near", "Near Isoform 3"]); assert.deepEqual([found.get("D").kind, found.get("D").label], ["mane", "Isoform 3"]);
  assert.deepEqual([found.get("E").kind, found.get("E").fits], ["part", ["Isoform 3", "Isoform 1"]]);
});
test("UTR variants keep their letter only when splicing tells them apart", () => {
  const variant = (id, label, exons, options) => ({ id, label, shape: build(exons, options) }), coding = [[1, 10, 90], [2, 0, 70]];
  const mine = [variant("a", "Isoform 2a", [100, 90, 200], { introns: [500, 600], coding }), variant("b", "Isoform 2b", [140, 90, 200], { introns: [9000, 600], coding })];
  const [exact, both, protein] = [[build([90, 90, 210], { introns: [9010, 600] })], [build([90, 90, 210], { introns: [500, 600] })], [build([50, 40, 90, 200], { coding: [[2, 10, 90], [3, 0, 70]] })]].map(([shape]) => matchTranscripts(mine, [{ id: "x", shape }]).get("x"));
  assert.equal(exact.label, "Isoform 2b"); assert.equal(both.label, "Isoform 2a"); assert.deepEqual([protein.kind, protein.label], ["protein", "Isoform 2"]);
  assert.equal(matchTranscripts([mine[0], { ...mine[0], id: "c", label: "Isoform 2c" }], [{ id: "x", shape: mine[0].shape }]).get("x").label, "Isoform 2");
});
test("two exon and single exon transcripts need more than a similar outline", () => {
  assert.equal(sameSplicing(build([100, 300]), build([90, 310])), false); assert.equal(sameSplicing(build([100, 300]), build([100, 310])), true); assert.equal(sameSplicing(build([100]), build([100])), false);
  assert.equal(proteinLabel("Isoform 12ab"), "Isoform 12"); assert.equal(proteinLabel("Noncoding 3"), "Noncoding 3");
});
test("MBNL1: incomplete transcripts are parts of isoforms, not isoforms of their own", () => {
  const spans = text => transcriptShape({ exons: text.split(",").map(part => part.split("-").map(Number)).map(([start, end]) => [start - 1, end]) }), tail = "152414941-152415111,152432717-152432920,152445282-152445539,152459271-152459345,152462385-152465780";
  const mine = [["a", "Isoform 1", `152268040-152269092,152299405-152300367,${tail}`], ["b", "Isoform 24", `152268040-152269092,${tail}`]].map(([id, label, text]) => ({ id, label, shape: spans(text) }));
  const found = matchTranscripts(mine, [["221", "152268920-152269092,152414941-152415111,152432717-152432917"], ["222", "152457691-152459345,152462385-152465780", true], ["210", "152268906-152269092,152299405-152300367,152301919-152302449"], ["208", "152415058-152415111,152432717-152432920,152445282-152445539"], ["long", "152415058-152415311,152432717-152432920"]].map(([id, text, retained]) => ({ id, retained, shape: spans(text) })));
  assert.equal(found.get("221").label, "Isoform 24"); assert.deepEqual([found.get("222").kind, found.get("222").fits], ["retained", ["Isoform 1", "Isoform 24"]]);
  // 210 ends early in an intron, but its first junction exists only where exon 2 is used.
  assert.equal(found.get("210").label, "Isoform 1"); assert.equal(found.get("208").label, "Isoform 1 or 1 similar"); assert.equal(found.get("long").fits.length, 2);
});
test("HNRNPA1: another splicing of the middle stays apart, and a piece with other junctions fits nothing", () => {
  const at = (lengths, introns) => build(lengths, { introns }), gaps = [900, 300, 250, 200, 400, 350, 150, 500, 320];
  const mine = [{ id: "a", label: "A1-A", shape: at([97, 117, 147, 211, 93, 93, 75, 156, 60, 2539], gaps) }];
  const found = matchTranscripts(mine, [{ id: "201", shape: at([48, 117, 147, 211, 93, 97, 32, 156, 60, 333], [900, 300, 250, 200, 400, 350, 190, 500, 320]) }, { id: "204", shape: at([43, 117, 147, 211, 93, 24, 141, 60, 703], [900, 300, 250, 200, 400, 700, 500, 320]) }, { id: "odd", shape: at([80, 90, 70], [5000, 7000]) }]);
  assert.deepEqual([found.get("201").kind, found.get("204").kind, found.has("odd")], ["near", "near", false]);
});
test("TP53: isoforms made from one RNA stay together, with or without the MANE link", () => {
  const shape = build([100, 80, 90, 300]), mine = [{ id: "NM_1.1", label: "Isoform 1a", shape }, { id: "NM_2.1", label: "Isoform 4a", shape }];
  const found = matchTranscripts(mine, [{ id: "a", shape, mane: "NM_1.1" }, { id: "b", shape }]); assert.equal(found.get("a").label, "Isoform 1 or Isoform 4"); assert.equal(found.get("b").label, found.get("a").label);
});
