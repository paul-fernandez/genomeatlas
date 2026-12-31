import assert from "node:assert/strict"; import test from "node:test";
import { familyMembers, mergeSites, placeSite, stackLabels, utr3Parts, utrOffset } from "../src/mirna.js";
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
