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
  view.zoomAt(cursor, 10_000);
  const screen = view.worldToScreen(anchor);
  near(screen.x, cursor.x);
  near(screen.y, cursor.y);
  assert.ok(Math.abs(view.angle) < 1e-8, "zoom should have reached horizontal orientation");
});

test("chromosome-scale browsing stays vertical before neighborhoods rotate", () => {
  const view = new GenomeViewport({ width: 1200, height: 800, scale: 1e-5, zoomLevel: 1 });
  view.setZoomLevel(100);
  near(view.angle, Math.PI / 2);
  view.setZoomLevel(1000);
  assert.ok(view.angle < Math.PI / 2 && view.angle > 0);
  view.setZoomLevel(1e6);
  near(view.angle, 0);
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

test("axis constraints prevent lateral drift and keep chromosome ends in view", () => {
  const view = new GenomeViewport({ width: 1000, height: 700, centerX: 1_000, centerY: 900, scale: 0.01, zoomLevel: 1 });
  view.constrainToAxis(10_000);
  near(view.centerY, 0);
  assert.ok(view.centerX >= 0 && view.centerX <= 10_000);
  view.centerX = -1e6;
  view.panByScreen(500, 0).constrainToAxis(10_000);
  const bounds = view.visibleBounds();
  assert.ok(bounds.maxX >= 0 && bounds.minX <= 10_000, "the chromosome remains intersecting the viewport");
});

test("horizontal molecular navigation allows only bounded lane scrolling", () => {
  const view = new GenomeViewport({ width: 1000, height: 700, centerY: 10_000, scale: 0.1, zoomLevel: 1e6 });
  view.constrainToAxis(20_000_000, 240);
  near(view.centerY, 240);
});

test("terminal padding is 7.5% of the usable axis span", () => {
  const length = 200_000_000;
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390], [390, 520]]) {
    for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
      for (const scale of [0.000004, 0.0005, 0.05, 22]) {
        const view = new GenomeViewport({ width, height, scale });
        view.setOrientationLock(angle);
        const half = Math.min(width / (2 * Math.abs(Math.cos(angle))), height / (2 * Math.abs(Math.sin(angle))));
        const inset = Math.min(length / 2, .85 * half / scale);
        for (const [bp, direction] of [[0, -1], [length, 1]]) {
          view.centerOn({ x: bp, y: 0 }).constrainToAxis(length);
          near(view.centerX, bp === 0 ? inset : length - inset, 1e-6);
          const terminal = view.worldToScreen({ x: bp, y: 0 });
          assert.ok(terminal.x >= 0 && terminal.x <= width && terminal.y >= 0 && terminal.y <= height);
          const projected = (terminal.x - width / 2) * Math.cos(angle) + (terminal.y - height / 2) * Math.sin(angle);
          near(projected, direction * inset * scale, 1e-6);
        }
      }
    }
  }
});
