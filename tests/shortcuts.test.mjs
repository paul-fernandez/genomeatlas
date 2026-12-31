import assert from "node:assert/strict";
import test from "node:test";
import { shortcutGroups, shortcutParts } from "../src/shortcuts.js";

test("keys held together and alternatives become separate caps", () => {
  assert.deepEqual(shortcutParts("Ctrl + ← / →"), [{ key: "Ctrl" }, { text: "+" }, { key: "←" }, { text: "or" }, { key: "→" }]);
  assert.deepEqual(shortcutParts("/"), [{ key: "/" }]);
  assert.deepEqual(shortcutParts("Wheel / + / −").filter(part => part.key).map(part => part.key), ["Wheel", "+", "−"]);
});
test("only copying uses Command on a Mac", () => {
  assert.equal(shortcutParts("Ctrl + Shift + C", true)[0].key, "⌘"); assert.equal(shortcutParts("Ctrl + Click", true)[0].key, "Ctrl");
});
test("every entry has an action and keys, listed once per group", () => {
  for (const [title, rows] of shortcutGroups) { assert.ok(title && rows.length); assert.equal(new Set(rows.map(row => row[0])).size, rows.length); for (const [action, keys] of rows) assert.ok(action && keys); }
});
