import assert from "node:assert/strict";
import test from "node:test";
import { addToBasket, parseBasket, proteinFasta } from "../src/protein-basket.js";

const item = (gene, sequence, accessions) => ({ gene, geneId: gene, chromosome: "1", name: "Isoform 2", sequence, accessions });

test("proteins from several genes are collected once each and survive a storage round trip", () => {
  const a = item("AAA", "MKV", ["NP_1.2", "NM_1.3"]), b = item("BBB", "MKV", ["NM_9.1"]);
  const items = addToBasket(addToBasket([], [a, b]), [a]);
  assert.equal(items.length, 2);
  assert.deepEqual(parseBasket(JSON.stringify(items)), items);
  assert.deepEqual(parseBasket("{broken"), []);
});

test("FASTA headers keep versioned accessions and wrap long sequences", () => {
  const text = proteinFasta([item("AAA", "M".repeat(71), ["NP_1.2", "NM_1.3", "NP_1.2"]), item("BBB", "MK", ["NM_9.1"])]);
  assert.equal(text, `>NP_1.2 AAA Isoform 2 71 aa ids=NM_1.3\n${"M".repeat(70)}\nM\n>NM_9.1 BBB Isoform 2 2 aa\nMK\n`);
});
