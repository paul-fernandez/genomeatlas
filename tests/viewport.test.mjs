import test from "node:test";
import assert from "node:assert/strict";
import { GenomeViewport } from "../src/viewport.js";

const near = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);

test("screen and genomic transforms round-trip with rotation", () => {
  const view = new GenomeViewport({ width: 1300, height: 720, centerX: 24_000_000, centerY: -4, scale: 0.00001, zoomLevel: 1000 });
  const world = { x: 24_123_456, y: 1.25 };
  const actual = view.screenToWorld(view.worldToScreen(world));
  near(actual.x, world.x);
  near(actual.y, world.y);
});

test("zoom preserves the world coordinate under the cursor across rotation", () => {
  const view = new GenomeViewport({ width: 1100, height: 700, centerX: 25_000_000, scale: 0.00001, zoomLevel: 100 });
  const cursor = { x: 840, y: 205 }, anchor = view.screenToWorld(cursor);
  view.zoomAt(cursor, 100);
  const screen = view.worldToScreen(anchor);
  near(screen.x, cursor.x);
  near(screen.y, cursor.y);
  assert.ok(Math.abs(view.angle) < 1e-8, "zoom should have reached horizontal orientation");
});

test("pan and resize preserve the expected viewport behavior", () => {
  const view = new GenomeViewport({ width: 900, height: 600, centerX: 1_000_000, scale: 0.001, zoomLevel: 1000 });
  const centerWorld = view.screenToWorld(view.viewportCenter);
  view.panByScreen(40, -25);
  const moved = view.worldToScreen(centerWorld);
  near(moved.x, 490);
  near(moved.y, 275);
  const newCenter = view.screenToWorld(view.viewportCenter);
  view.setViewport(1200, 800);
  const retained = view.worldToScreen(newCenter);
  near(retained.x, 600);
  near(retained.y, 400);
});

test("orientation locking preserves the center coordinate", () => {
  const view = new GenomeViewport({ width: 800, height: 500, centerX: 8_000_000, scale: 0.0001, zoomLevel: 1000 });
  const center = view.screenToWorld(view.viewportCenter);
  view.setOrientationLock(Math.PI / 4);
  const screen = view.worldToScreen(center);
  near(screen.x, 400);
  near(screen.y, 250);
  view.setOrientationLock(null);
  near(view.worldToScreen(center).x, 400);
});
