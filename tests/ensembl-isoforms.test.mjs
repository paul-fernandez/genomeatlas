import assert from "node:assert/strict";
import test from "node:test";
import { placeTranscript, transcriptRows } from "../src/ensembl-isoforms.js";
import { assembleTranscript, reverseComplement } from "../src/translation.js";
let seed = 11; const random = n => (seed = seed * 48271 % 2147483647) % n, dna = n => Array.from({ length: n }, () => "ACGT"[random(4)]).join(""), codons = n => Array.from({ length: n }, () => ["GCT", "AAA", "GAT", "CTG", "TCC", "GTG"][random(6)]).join("");
// exon 1 (60 UTR + ATG…), exon 2 with 1 base over, exon 3 with stop and UTR
const cds = "ATG" + codons(60) + "TAA", e1 = dna(60) + cds.slice(0, 40), e2 = cds.slice(40, 110), e3 = cds.slice(110) + dna(200), i1 = `GT${dna(300)}AG`, i2 = `GT${dna(500)}AG`;
const locus = (before, a = i1, b = i2) => ({ dna: dna(before) + e1 + a + e2 + b + e3 + dna(80) }), at = (before, a = i1, b = i2) => { let x = before; return [[x, x += e1.length], [x += a.length, x += e2.length], [x += b.length, x += e3.length]]; };
const source = { start: 0, ...locus(90) }, exons = at(90), coding = [exons[0][0] + 60, exons[2][0] + cds.length - 110];
test("a transcript is found by sequence, wherever it is and however long the introns became", async () => {
  const longer = i1.slice(0, 150) + dna(37) + i1.slice(150), target = { start: 5000, ...locus(333, longer) }, found = placeTranscript({ exons, coding, minus: false, source, target });
  assert.deepEqual(found.exons, at(5333, longer)); assert.equal(found.protein.length, 61);
  const rows = transcriptRows({ id: "ENST1", gene: "G", strand: "+", ...found }), pick = kind => rows.filter(row => row[0] === kind);
  const result = await assembleTranscript("1", "+", pick("e"), pick("c"), async (chr, start, end) => target.dna.slice(start - 5000, end - 5000)); assert.equal(result.protein, found.protein); assert.equal(pick("c").length, 3);
  assert.equal(target.dna.slice(pick("z")[0][1] - 5000, pick("z")[0][2] - 5000), "TAA"); assert.equal(target.dna.slice(pick("s")[0][1] - 5000, pick("s")[0][2] - 5000), "ATG");
});
test("the bottom strand works the same way", async () => {
  const flip = side => ({ start: side.start, dna: reverseComplement(side.dna) }), mirror = (list, length) => list.map(([a, b]) => [length - b, length - a]).reverse(), n = source.dna.length, target = { start: 700, dna: dna(50) + reverseComplement(source.dna) + dna(9) };
  const found = placeTranscript({ exons: mirror(exons, n), coding: mirror([coding], n)[0], minus: true, source: flip(source), target }); assert.equal(found.protein.length, 61);
  const rows = transcriptRows({ id: "E", gene: "G", strand: "-", ...found }), result = await assembleTranscript("1", "-", rows.filter(row => row[0] === "e"), rows.filter(row => row[0] === "c"), async (chr, start, end) => target.dna.slice(start - 700, end - 700)); assert.equal(result.protein, found.protein);
});
test("anything that does not fit cleanly is refused", () => {
  const change = (from, to) => ({ start: 0, dna: source.dna.slice(0, from) + to + source.dna.slice(from + to.length) }), run = target => placeTranscript({ exons, coding, minus: false, source, target }).error;
  assert.match(run(change(exons[0][1], "CC")), /splice site/); assert.match(run({ start: 0, dna: source.dna.slice(0, exons[1][0] - 50) }), /not in this genome/);
  assert.match(run({ start: 0, dna: source.dna.slice(0, exons[1][0] + 35) + "A" + source.dna.slice(exons[1][0] + 35) }), /length/); assert.match(run(change(coding[0] + 51, "TAA").dna.length ? change(coding[0] + 30, "TAG") : null), /translate/);
  assert.match(placeTranscript({ exons, coding: [1, 5], minus: false, source, target: source }).error, /incomplete/);
});
