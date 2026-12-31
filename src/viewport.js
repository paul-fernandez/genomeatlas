const PI = Math.PI;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smoothstep = t => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/**
 * Camera for a genomic coordinate axis plus an orthogonal annotation lane.
 * World x can be a genomic coordinate in bp. World y is a lane offset in the
 * same world units. `scale` is pixels per world unit; `zoomLevel` controls the
 * semantic orientation transition independently of the coordinate magnitude.
 *
 * Screen coordinates use CSS pixels. worldToScreen/screenToWorld are exact
 * inverses for the current camera, including rotation and viewport dimensions.
 */
export class GenomeViewport {
  constructor({ width = 1, height = 1, centerX = 0, centerY = 0, scale = 1, zoomLevel = 1, minZoom = 1, maxZoom = 1e9, orientationPreference = "adaptive" } = {}) {
    if (!(scale > 0) || !(zoomLevel > 0)) throw new RangeError("scale and zoomLevel must be positive");
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.centerX = centerX;
    this.centerY = centerY;
    this.scale = scale;
    this.zoomLevel = clamp(zoomLevel, minZoom, maxZoom);
    this.minZoom = minZoom;
    this.maxZoom = maxZoom;
    this.orientationPreference = orientationPreference === "orthogonal" ? "orthogonal" : "adaptive";
    // Screen pixels by which a horizontal axis sits below the middle, to make room for a tall track.
    this.axisShift = 0;
    this.lockedAngle = null;
    this.orientationMode = zoomLevel >= 10 ** 3.6 ? "horizontal" : zoomLevel >= 10 ** 2.2 ? "diagonal" : "vertical";
  }

  /** Automatic vertical → diagonal → horizontal angle, in radians. */
  get angle() {
    if (this.lockedAngle !== null) return this.lockedAngle;
    const logZoom = Math.log10(this.zoomLevel);
    const diagonal = clamp(Math.atan2(this.height * 0.75, this.width), 20 * PI / 180, 70 * PI / 180);
    if (this.orientationPreference === "orthogonal") {
      if (this.orientationMode === "horizontal") {
        if (logZoom < 3.2) this.orientationMode = "vertical";
        else return logZoom < 3.6 ? PI / 2 * smoothstep((3.6 - logZoom) / 0.4) : 0;
      }
      if (logZoom > 3.6) this.orientationMode = "horizontal";
      return logZoom <= 3.2 ? PI / 2 : PI / 2 * (1 - smoothstep((logZoom - 3.2) / 0.4));
    }
    if (this.orientationMode === "vertical") {
      if (logZoom > 3.6) { this.orientationMode = "horizontal"; return 0; }
      if (logZoom > 2.2) this.orientationMode = "diagonal";
      return logZoom <= 2 ? PI / 2 : PI / 2 + (diagonal - PI / 2) * smoothstep((logZoom - 2) / 0.2);
    }
    if (this.orientationMode === "horizontal") {
      if (logZoom < 1.8) { this.orientationMode = "vertical"; return PI / 2; }
      if (logZoom < 3.2) this.orientationMode = "diagonal";
      else return logZoom < 3.6 ? diagonal * (1 - smoothstep((logZoom - 3.2) / 0.4)) : 0;
    }
    if (logZoom < 1.8) { this.orientationMode = "vertical"; return PI / 2; }
    if (logZoom > 3.6) { this.orientationMode = "horizontal"; return 0; }
    if (logZoom < 2) return PI / 2 + (diagonal - PI / 2) * smoothstep((logZoom - 1.8) / 0.2);
    if (logZoom < 2.2) return PI / 2 + (diagonal - PI / 2) * smoothstep((logZoom - 2) / 0.2);
    if (logZoom <= 3.2) return diagonal;
    return diagonal * (1 - smoothstep((logZoom - 3.2) / 0.4));
  }

  get center() { return { x: this.centerX, y: this.centerY }; }

  worldToScreen(point) {
    const angle = this.angle, c = Math.cos(angle), s = Math.sin(angle);
    const dx = (point.x - this.centerX) * this.scale;
    const dy = (point.y - this.centerY) * this.scale;
    return { x: this.width / 2 + dx * c - dy * s, y: this.height / 2 + this.axisShift + dx * s + dy * c };
  }

  screenToWorld(point) {
    const angle = this.angle, c = Math.cos(angle), s = Math.sin(angle);
    const sx = (point.x - this.width / 2) / this.scale;
    const sy = (point.y - this.height / 2 - this.axisShift) / this.scale;
    return { x: this.centerX + sx * c + sy * s, y: this.centerY - sx * s + sy * c };
  }

  /** Change scale around a screen pixel, keeping that pixel's world point fixed. */
  zoomAt(screenPoint, factor) {
    if (!(factor > 0) || !Number.isFinite(factor)) return this;
    const anchor = this.screenToWorld(screenPoint);
    const nextLevel = clamp(this.zoomLevel * factor, this.minZoom, this.maxZoom);
    const applied = nextLevel / this.zoomLevel;
    this.zoomLevel = nextLevel;
    this.scale *= applied;
    this.#placeWorldPoint(anchor, screenPoint);
    return this;
  }

  /** Set semantic zoom level and scale together, optionally anchored at a pixel. */
  setZoomLevel(level, screenPoint = this.viewportCenter) {
    if (!(level > 0) || !Number.isFinite(level)) return this;
    const anchor = this.screenToWorld(screenPoint);
    const next = clamp(level, this.minZoom, this.maxZoom);
    this.scale *= next / this.zoomLevel;
    this.zoomLevel = next;
    this.#placeWorldPoint(anchor, screenPoint);
    return this;
  }

  /** Pan by screen-pixel delta; the viewed content follows the pointer. */
  panByScreen(dx, dy) {
    const angle = this.angle, c = Math.cos(angle), s = Math.sin(angle);
    this.centerX -= (c * dx + s * dy) / this.scale;
    this.centerY -= (-s * dx + c * dy) / this.scale;
    return this;
  }

  /** Bound the camera independently of valid genomic coordinates. */
  constrainToAxis(length, lateralRange = 240) {
    if (!(length >= 0) || !Number.isFinite(length)) return this;
    const angle = this.angle, c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    // Use the portion of the genomic axis crossing the current viewport.
    // At either pan limit, at most 7.5% of that span lies beyond the reference.
    const halfSpan = Math.min(this.width / (2 * c), this.height / (2 * s)) / this.scale;
    const inset = Math.min(length / 2, halfSpan * .85);
    this.centerX = clamp(this.centerX, inset, length - inset);
    // At vertical and diagonal scales the chromosome is the fixed central axis.
    // Horizontal molecular views can scroll a bounded distance through track lanes.
    this.centerY = Math.abs(Math.cos(angle)) > 0.85 ? clamp(this.centerY, -lateralRange, lateralRange) : 0;
    return this;
  }

  centerOn(point) { this.centerX = point.x; this.centerY = point.y; return this; }

  /** Resize without changing the genomic coordinate at the viewport center. */
  setViewport(width, height) {
    const anchor = this.screenToWorld(this.viewportCenter);
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.#placeWorldPoint(anchor, this.viewportCenter);
    return this;
  }

  /** Lock to a fixed angle in radians, or pass null to resume automatic rotation. */
  setOrientationLock(angle = null) {
    const anchor = this.screenToWorld(this.viewportCenter);
    this.lockedAngle = angle === null ? null : Number(angle);
    if (this.lockedAngle !== null && !Number.isFinite(this.lockedAngle)) {
      this.lockedAngle = null;
      throw new TypeError("orientation lock must be a finite angle in radians or null");
    }
    if (this.lockedAngle === null) this.orientationMode = this.zoomLevel >= 10 ** 3.6 ? "horizontal" : this.zoomLevel >= 10 ** 2.2 ? "diagonal" : "vertical";
    this.#placeWorldPoint(anchor, this.viewportCenter);
    return this;
  }

  setOrientationPreference(preference) {
    const anchor = this.screenToWorld(this.viewportCenter);
    this.orientationPreference = preference === "orthogonal" ? "orthogonal" : "adaptive";
    const logZoom = Math.log10(this.zoomLevel);
    this.orientationMode = logZoom > 3.6 ? "horizontal" : this.orientationPreference === "adaptive" && logZoom > 2.2 ? "diagonal" : "vertical";
    this.#placeWorldPoint(anchor, this.viewportCenter);
    return this;
  }

  get viewportCenter() { return { x: this.width / 2, y: this.height / 2 }; }

  /** World-coordinate bounds of the four viewport corners. */
  visibleBounds() {
    const points = [this.screenToWorld({ x: 0, y: 0 }), this.screenToWorld({ x: this.width, y: 0 }),
      this.screenToWorld({ x: this.width, y: this.height }), this.screenToWorld({ x: 0, y: this.height })];
    return {
      minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
      minY: Math.min(...points.map(p => p.y)), maxY: Math.max(...points.map(p => p.y)),
    };
  }

  #placeWorldPoint(world, screen) {
    const angle = this.angle, c = Math.cos(angle), s = Math.sin(angle);
    const sx = (screen.x - this.width / 2) / this.scale;
    const sy = (screen.y - this.height / 2 - this.axisShift) / this.scale;
    this.centerX = world.x - (c * sx + s * sy);
    this.centerY = world.y - (-s * sx + c * sy);
  }
}
