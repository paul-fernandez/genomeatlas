import assert from "node:assert/strict"; import test from "node:test";
import { duplex, familyMembers, possibleUtrs, mergeSites, placeSite, polyAElements, stackLabels, utr3Parts, utrOffset } from "../src/mirna.js";
const f = (kind, start, end) => [kind, start, end];
test("the 3′ UTR starts after the stop codon on both strands", () => {
  const plus = [f("e", 0, 100), f("e", 200, 300), f("e", 400, 500), f("c", 50, 100), f("c", 200, 220), f("z", 220, 223)]; assert.deepEqual(utr3Parts(plus, false), [[223, 300], [400, 500]]);
  assert.equal(utrOffset([[223, 300], [400, 500]], false, 400), 77); assert.equal(utrOffset([[223, 300], [400, 500]], false, 350), null);
  const minus = [f("e", 0, 100), f("e", 200, 300), f("c", 253, 300), f("z", 250, 253)]; assert.deepEqual(utr3Parts(minus, true), [[0, 100], [200, 250]]); assert.equal(utrOffset([[0, 100], [200, 250]], true, 249), 0); assert.equal(utrOffset([[0, 100], [200, 250]], true, 99), 50);
  assert.deepEqual(utr3Parts([f("e", 0, 9)], false), []);
});
test("a site is placed by its surroundings and never guessed", () => {
  let seed = 5; const dna = Array.from({ length: 600 }, () => "ACGT"[(seed = seed * 16807 % 2147483647) % 4]).join("");
  assert.deepEqual(placeSite(1200, 1207, { start: 1000, dna }, [{ start: 9000, dna: `TT${dna}` }]), [9202, 9209]); assert.equal(placeSite(1200, 1207, { start: 1000, dna }, [{ start: 9000, dna: dna + dna }]), null); assert.equal(placeSite(1200, 1207, { start: 1000, dna }, [{ start: 0, dna: "A".repeat(400) }]), null);
});
test("families match their microRNAs", () => {
  const tested = ["hsa-miR-130b-3p", "hsa-miR-301a-3p", "hsa-miR-13-3p", "hsa-miR-200c-3p", "hsa-miR-200a-3p", "hsa-miR-429", "hsa-let-7a-3p", "hsa-miR-135a-5p", "hsa-miR-219a-5p", "hsa-miR-203a-3p"];
  assert.deepEqual(familyMembers("miR-130-3p/301-3p/454-3p", tested), ["hsa-miR-130b-3p", "hsa-miR-301a-3p"]); assert.deepEqual(familyMembers("miR-200bc-3p/429", tested), ["hsa-miR-200c-3p", "hsa-miR-429"]); assert.deepEqual(familyMembers("let-7-5p/98-5p", tested), []); assert.deepEqual(familyMembers("miR-135-5p", tested), ["hsa-miR-135a-5p"]); assert.deepEqual(familyMembers("miR-203a-3p.1", tested), ["hsa-miR-203a-3p"]);
});
test("labels do not overlap", () => { const items = [{ x: 0, width: 50 }, { x: 40, width: 50 }, { x: 45, width: 10 }]; assert.equal(stackLabels(items, 2), 2); assert.deepEqual(items.map(item => item.line), [0, 1, -1]); });
test("variants of one site become one", () => assert.deepEqual(mergeSites([{ name: "miR-101-3p.1", start: 10, score: 80 }, { name: "miR-101-3p.2", start: 11, score: 89 }, { name: "miR-101-3p.1", start: 90, score: 5 }]).map(site => [site.name, site.start]), [["miR-101-3p", 11], ["miR-101-3p", 90]]));

const text = (result, row) => result.columns.map(column => column[row] || "-").join("");
test("a perfect site is an 8mer paired to the end", () => {
  const mirna = "UAGCUUAUCAGACUGAUGUUGA", complement = { A: "U", U: "A", G: "C", C: "G" }, site = [...mirna].reverse().map(base => complement[base]).join(""), target = `GGCC${site}GGCC`, out = duplex(mirna, target, 4 + site.length - 8);
  assert.equal(out.type, "8mer"); assert.equal(out.columns.filter(column => column.kind === "pair").length, 21); assert.equal(out.supplementary, 4); assert.equal(out.gap, null); assert.equal([...text(out, "m")].reverse().join("").replaceAll("-", ""), mirna);
});
test("lin-4 and let-7 like sites keep seed, bulge and supplementary pairing", () => {
  // Seed match, an unpaired stretch in the message, then pairing to bases 13–18.
  const mirna = "UGAGGUAGUAGGUUGUAUAGUU", target = "AAACUAUACAACAAAAAUCUACCUCAAAA", out = duplex(mirna, target, target.indexOf("CUACCUCA")); assert.equal(out.type, "8mer"); assert(out.supplementary >= 3, JSON.stringify(out)); assert(out.gap && out.gap.mirna + out.gap.target > 0); assert.equal(text(out, "t").replaceAll("-", ""), target.slice(target.indexOf(text(out, "t").replaceAll("-", ""))).slice(0, text(out, "t").replaceAll("-", "").length));
});
test("no supplementary pairing is invented, and a wrong seed gives nothing", () => { const out = duplex("UGAGGUAGUAGGUUGUAUAGUU", `${"A".repeat(20)}CUACCUCUAA`, 20); assert.equal(out.extra <= 2, true); assert.equal(out.type, "7mer-m8"); assert.equal(duplex("UGAGGUAGUAGGUUGUAUAGUU", "A".repeat(40), 20), null); });
test("the parts of a poly(A) site are found in order", () => { const rna = `CCUGUACC${"C".repeat(30)}AAUAAA${"C".repeat(15)}CA${"C".repeat(8)}UGUGUUCC`, cut = rna.indexOf("CA", 55) + 2, out = polyAElements(rna, cut); assert.equal(out.signal.motif, "AAUAAA"); assert.equal(rna.slice(out.signal.start, out.signal.end), "AAUAAA"); assert.equal(out.upstream.length, 1); assert.equal(out.downstream.length, 1); });
test("only 3′ UTRs that the gene can have are listed", () => {
  const make = (id, start, end, more = {}) => ({ id, ids: [id], parts: [[start, end]], length: end - start, rna: "A".repeat(end - start), sites: [{ offset: 100, size: 7 }, { offset: 900, size: 7 }], offsetOf: at => at >= start && at < end ? at - start : null, ...more });
  const list = [make("NM_1", 1000, 3000), make("NM_2", 1000, 3004), make("XM_1", 1000, 2000, { predicted: true }), make("XM_2", 1000, 2600, { predicted: true })], cuts = [{ position: 3001, share: .5 }, { position: 2005, share: .3 }, { position: 1500, share: .19 }, { position: 1300, share: .01 }];
  assert.deepEqual(possibleUtrs(list, null, false).map(utr => utr.ids), [["NM_1", "NM_2"]]); const out = possibleUtrs(list, cuts, false); assert.deepEqual(out.map(utr => [utr.id, utr.length, utr.sites.length]), [["NM_1", 2000, 2], ["XM_1", 1000, 2], ["NM_1:1500", 500, 1]]); assert.equal(out[2].offsetOf(1600), null);
  const back = possibleUtrs([make("NM_3", 1000, 3000, { offsetOf: at => at >= 1000 && at < 3000 ? 2999 - at : null })], [{ position: 1002, share: .6 }, { position: 2500, share: .4 }], true); assert.deepEqual(back.map(utr => [utr.length, utr.parts]), [[2000, [[1000, 3000]]], [500, [[2500, 3000]]]]);
});
import { originSymbols } from "../src/mirna.js";
test("a microRNA leads to its own genes", () => {
  const symbols = ["MIR218-1", "MIR218-2", "MIR2181", "MIR30C1", "MIR30C2", "MIR30C2HG", "MIRLET7A1", "MIRLET7A2", "MIRLET7I", "MIR21", "MIR210", "MIR26A1", "MIR26A2", "MIR1-1", "MIR1-2", "MIR10A"];
  assert.deepEqual(originSymbols("hsa-miR-218-5p", symbols), ["MIR218-1", "MIR218-2"]); assert.deepEqual(originSymbols("miR-30c-5p", symbols), ["MIR30C1", "MIR30C2"]); assert.deepEqual(originSymbols("let-7a-5p", symbols), ["MIRLET7A1", "MIRLET7A2"]); assert.deepEqual(originSymbols("let-7i-3p", symbols), ["MIRLET7I"]);
  assert.deepEqual(originSymbols("miR-26a-1-3p", symbols), ["MIR26A1"]); assert.deepEqual(originSymbols("miR-21-5p", symbols), ["MIR21"]); assert.deepEqual(originSymbols("miR-1-3p", symbols), ["MIR1-1", "MIR1-2"]);
});
import { hairpinColumns, hairpinSymbol, targetList } from "../src/mirna.js";
test("hairpins have the symbols of their genes", () => assert.deepEqual(["hsa-mir-19b-2", "hsa-mir-218-1", "hsa-let-7a-1", "hsa-mir-21", "hsa-let-7i", "hsa-mir-548aa-2"].map(hairpinSymbol), ["MIR19B2", "MIR218-1", "MIRLET7A1", "MIR21", "MIRLET7I", "MIR548AA2"]));
test("a hairpin keeps every base once", () => {
  for (const [sequence, brackets] of [["ACAUUGCUACUUACAAUUAGUUUUGCAGGUUUGCAUUUCAGCGUAUAUAUGUAUAUGUGGCUGUGCAAAUCCAUGCAAAACUGAUUGUGAUAAUGU", "((((((....((((((((((((((((((((((((((....(((((((....)))))))....))))))).)).)))))))))))))))))))))))"], ["GGAACCUUGGAACCAA", "((..((..))..))..".padEnd(16, ".")], ["GGCCAAGGCCAAGGCC", "((((..))((..))))"]]) {
    const columns = hairpinColumns(sequence, brackets), order = [...columns.map(column => column.i), ...columns.map(column => column.j).reverse()].filter(at => at !== null); assert.deepEqual(order, [...sequence].map((_, i) => i)); }
});
test("targets with both kinds of evidence come first", () => {
  const families = new Map([["miR-19-3p", new Map([["A", { count: 2, score: 90 }], ["B", { count: 1, score: 99 }]])], ["miR-21-5p/590-5p", new Map([["C", { count: 1, score: 50 }]])]]);
  assert.deepEqual(targetList("hsa-miR-19b-3p", ["A", "D"], families).map(row => [row.gene, row.reported, row.count]), [["A", true, 2], ["D", true, 0], ["B", false, 1]]);
});
