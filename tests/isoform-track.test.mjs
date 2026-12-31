import assert from "node:assert/strict";
import test from "node:test";
import { balanceIsoformTracks, packIsoformTracks, groupIsoformRows, isoformTrackLabels, isoformTrackLayout } from "../src/isoform-track.js";
import { GenomeViewport } from "../src/viewport.js";

test("a short list keeps comfortable rows and leaves the axis alone", () => {
  assert.deepEqual(isoformTrackLayout({ count: 5, mapHeight: 700, near: 100 }), { shift: 0, pitch: 20, height: 124, pages: false });
});
test("rows tighten before the list is paged, and always fit the map", () => {
  for (const mapHeight of [260, 500, 900]) for (const count of [1, 30, 80, 131, 400]) {
    const layout = isoformTrackLayout({ count, mapHeight, near: 100 });
    assert.ok(layout.pitch >= 4.5 && layout.pitch <= 20);
    if (mapHeight >= 500) assert.ok(layout.height <= mapHeight / 2 - 100 + layout.shift);
    if (!layout.pages) assert.ok(count * layout.pitch + 24 <= layout.height + .5);
  }
  assert.equal(isoformTrackLayout({ count: 131, mapHeight: 900, near: 100 }).pages, false);
  assert.equal(isoformTrackLayout({ count: 400, mapHeight: 900, near: 100 }).pages, true);
});
test("labels never overlap, and tight rows of one protein share a label", () => {
  const rows = [..."abcd"].map(letter => ({ label: `Isoform 1${letter}`, sequence: "M" })).concat({ label: "Isoform 2", sequence: "MK" }, { label: "Noncoding 1", sequence: "" }, { label: "Noncoding 2", sequence: "" });
  assert.deepEqual(isoformTrackLabels(rows, 20).map(label => label.text), rows.map(row => row.label));
  const tight = isoformTrackLabels(rows, 5, [5]);
  assert.ok(tight.some(label => label.text === "Isoform 1a–d")); assert.ok(tight.some(label => label.text === "Noncoding 1"));
  for (const a of tight) for (const b of tight) if (a !== b) assert.ok(Math.abs(a.y - b.y) >= 11);
});
test("a shifted axis keeps screen and genome coordinates exact inverses", () => {
  const view = new GenomeViewport({ width: 900, height: 600, centerX: 5000, scale: .5, zoomLevel: 1e5 }); view.axisShift = 140;
  const point = view.worldToScreen({ x: 5300, y: 0 }); assert.equal(point.y, 440);
  const back = view.screenToWorld(point); assert.ok(Math.abs(back.x - 5300) < 1e-9 && Math.abs(back.y) < 1e-9);
  view.zoomAt(point, 3); const same = view.worldToScreen({ x: 5300, y: 0 }); assert.ok(Math.abs(same.x - point.x) < 1e-6 && Math.abs(same.y - 440) < 1e-6);
});
test("the toolbar and a crowded locus are left room for", () => {
  const plain = isoformTrackLayout({ count: 60, mapHeight: 1080, near: 100 }), under = isoformTrackLayout({ count: 60, mapHeight: 1080, near: 100, inset: 60 });
  assert.ok(under.height <= 540 - 100 - 60 + under.shift && under.height < plain.height);
  const deep = isoformTrackLayout({ count: 6, mapHeight: 700, near: 260 }); assert.ok(260 + deep.height <= 350 + deep.shift); assert.equal(deep.pages, false);
});
test("grouping keeps one row per protein and shows the selected member", () => {
  const row = (id, label, group) => ({ id, label, group, sequence: group === "noncoding" ? "" : group });
  const rows = [row("a", "Isoform 1", "M"), row("b", "Isoform 2a", "MK"), row("c", "Isoform 2b", "MK"), row("d", "Noncoding 1", "noncoding"), row("e", "Noncoding 2", "noncoding"), row("f", "NM_9.1", null)];
  assert.deepEqual(groupIsoformRows(rows, new Set(), "c").map(item => [item.id, item.label]), [["a", "Isoform 1"], ["c", "▸ Isoform 2 ×2"], ["d", "▸ Noncoding ×2"], ["f", "NM_9.1"]]);
  assert.deepEqual(groupIsoformRows(rows, new Set(["MK"])).map(item => item.label), ["Isoform 1", "▾ Isoform 2a", "Isoform 2b", "▸ Noncoding ×2", "NM_9.1"]);
});

test("panels of many genes never share screen space, whatever their widths, counts and room", () => {
  let seed = 7; const random = n => (seed = seed * 48271 % 2147483647) % n;
  const clear = (list, room) => { for (const [i, a] of list.entries()) {
    assert.ok(a.offset >= 0 && a.offset + a.height <= room + .01, "inside the room"); assert.ok(a.height >= 37, "room for a row");
    for (const b of list.slice(i + 1)) assert.ok(a.right < b.left || b.right < a.left || a.offset + a.height < b.offset || b.offset + b.height < a.offset, "apart");
  } };
  for (let run = 0; run < 400; run++) {
    const room = 60 + random(700), blocks = Array.from({ length: 1 + random(30) }, (_, id) => { const left = random(900); return { id, left, right: left + 150 + random(600), count: 1 + random(45), priority: random(1000) }; });
    const { placed, omitted } = packIsoformTracks(blocks, room);
    clear(placed, room); assert.equal(placed.length + omitted.length, blocks.length);
  }
  // Apart: side by side at full height. Stacked: the long list gives way and the short one keeps its rows.
  const apart = packIsoformTracks([{ id: 1, left: 0, right: 200, count: 5 }, { id: 2, left: 300, right: 500, count: 5 }], 400).placed;
  assert.deepEqual(apart.map(b => [b.offset, b.pitch]), [[0, 20], [0, 20]]);
  const stacked = packIsoformTracks([{ id: 1, left: 0, right: 500, count: 40 }, { id: 2, left: 100, right: 300, count: 2 }], 400).placed;
  assert.equal(stacked[1].pitch, 20); assert.ok(!stacked[0].pages); assert.ok(Math.abs(stacked[1].offset + stacked[1].height - 400) < 2);
  assert.deepEqual(packIsoformTracks([{ id: 1, left: 0, right: 9, count: 1, priority: 1 }, { id: 2, left: 0, right: 9, count: 1, priority: 2 }], 60).omitted.map(b => b.id), [1]);
  const limits = { min: -300, max: 300 };
  assert.equal(balanceIsoformTracks({ room: 300, wanted: 200 }, { room: 300, wanted: 100 }, limits), 0);
  assert.equal(balanceIsoformTracks({ room: 300, wanted: 400 }, { room: 300, wanted: 100 }, limits), 100);
  assert.equal(balanceIsoformTracks({ room: 300, wanted: 100 }, { room: 300, wanted: 5000 }, limits), -200);
});
