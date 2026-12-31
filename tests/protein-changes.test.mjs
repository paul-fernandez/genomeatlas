import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import { proteinChanges, residueMap } from "../src/protein-changes.js";

const self = { postMessage(value) { self.result = value; } };
vm.runInNewContext(fs.readFileSync(new URL("../src/protein-alignment-worker.js", import.meta.url), "utf8"), { self, Uint8Array, Int32Array, Math, Array });
const changes = (reference, isoform) => { self.onmessage({ data: { id: 1, reference, isoform } }); return proteinChanges(self.result.operations, reference, isoform); };
const head = "MAVSVTPIRDTKWLTLEVCREFQRGTCSRPDTE", tail = "LAQKMGWYHPERTNIVCDAAGFHKLMNPQRST";

test("a skipped exon is one deletion", () => {
  const [change, ...rest] = changes(head + "TQSAVKSLKRPLEATFDL" + tail, head + tail);
  assert.equal(rest.length, 0); assert.equal(change.type, "deletion"); assert.equal(change.refEnd - change.refStart, 18);
});
test("an added exon is one insertion", () => {
  const [change, ...rest] = changes(head + tail, head + "TQSAVKSLKRPLEATFDL" + tail);
  assert.equal(rest.length, 0); assert.equal(change.type, "insertion"); assert.equal(change.isoEnd - change.isoStart, 18);
});
test("a different end is one replacement, not many fragments", () => {
  const lost = "QGCSCKGWCGNKQCGCRKQKSDCGVDCCCDPTKCRNRQQGKDSLGTVERTQDSEGSFKLEDPTEVTPGLSFFNPVCATPNSKILKEMCDVEQVLSKKTPPAPSPFDLPELKHVATEYQENKAPGKKKKRALASNTSFFSGCSPIEEEAH";
  const found = changes(head + tail + lost, head + tail + "RWTVPLNAEDYIGKCSRLWAGHPEVTNFMYKSQDLIRHAWGPEK");
  assert.equal(found.length, 1); assert.equal(found[0].type, "replacement"); assert.equal(found[0].refEnd - found[0].refStart > 140, true);
});
test("identical proteins have no changes", () => assert.deepEqual(changes(head + tail, head + tail), []));
test("the residue map is continuous around a replacement", () => {
  const map = residueMap([{ refStart: 3, refEnd: 6, isoStart: 3, isoEnd: 4 }], 9);
  assert.deepEqual(map, [0, 1, 2, -1, -1, -1, 4, 5, 6]);
});
