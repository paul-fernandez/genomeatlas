import assert from "node:assert/strict";
import test from "node:test";
import { annotateSpliceSites } from "../src/splice-sites.js";

for (const strand of ["+", "-"]) {
  test(`splice sites keep exact partners and local numbering on strand ${strand}`, () => {
    const blocks = [[10, 30], [40, 50], [70, 90]].map(([start, end], index) => ({
      start, end, id: `E0${strand === "+" ? index + 1 : 3 - index}`, donors: [], acceptors: [],
    }));
    const partial = { start: 20, end: 80, transcripts: new Set(["NM_test.1"]) };
    const outer = { start: 30, end: 70, transcripts: new Set(["NM_test.2"]) };
    const sites = annotateSpliceSites(new Map([["20:80", partial], ["30:70", outer]]), blocks, strand);
    const direction = strand === "+" ? 1 : -1;
    assert.equal(partial.donor.edge, direction > 0 ? 20 : 80);
    assert.equal(partial.acceptor.edge, direction > 0 ? 80 : 20);
    assert.equal(partial.donor.junctions[0].partner, partial.acceptor.edge);
    assert.deepEqual([...partial.donor.accessions], ["NM_test.1"]);
    assert.equal(partial.donor.label, "D1");
    assert.equal(outer.donor.label, "D2");
    assert.equal(partial.acceptor.label, "A2");
    assert.equal(outer.acceptor.label, "A1");
    assert.equal(sites.some(site => site.edge === 10 || site.edge === 90), false);
    assert.deepEqual(partial.skipped, ["E02"]);
    assert.deepEqual(partial.excludedExons.map(exon => [exon.start, exon.end, exon.complete]),
      direction > 0 ? [[20, 30, false], [40, 50, true], [70, 80, false]]
        : [[70, 80, false], [40, 50, true], [20, 30, false]]);
    assert.equal(partial.alternative, true);
    assert.equal(outer.excludedExons.length, 1);
  });
}
