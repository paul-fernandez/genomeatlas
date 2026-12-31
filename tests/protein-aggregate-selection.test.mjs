import assert from "node:assert/strict";
import test from "node:test";
import { groupSequenceMembers } from "../src/sequence-selection.js";

function member(strand, entries) {
  return { strand, entries, sequenceType: "protein", aggregateId: "example", intervals: [] };
}

test("aggregated selections deduplicate splice-supported amino acids and copy N-to-C", () => {
  const entries = [{ position: 30, amino: "K" }, { position: 20, option: { amino: "S" } },
    { position: 20, option: { amino: "G" } }, { position: 10, amino: "V" }];
  const duplicate = [{ position: 20, option: { amino: "G" } }];
  const [group] = groupSequenceMembers([member("-", entries), member("-", duplicate)]);
  assert.equal(group.sequence, "K(G/S)V");
  assert.equal(group.count, 3);
  assert.equal(group.ambiguous, true);
  assert.equal(group.coding, undefined);
});

test("an unresolved annotated option cannot silently become an exact copy", () => {
  const option = {};
  const selected = member("+", [{ position: 1, amino: "G" }, { position: 1, option }]);
  const [pending] = groupSequenceMembers([selected]);
  assert.equal(pending.pending, true);
  assert.equal(pending.sequence, "(G/?)");
  option.amino = "S";
  const [resolved] = groupSequenceMembers([selected]);
  assert.equal(resolved.pending, false);
  assert.equal(resolved.sequence, "(G/S)");
});
