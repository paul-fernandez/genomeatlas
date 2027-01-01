import { installPinch } from "./touch.js";
const CHR_COLORS = ["#62cbb1", "#86a9e3", "#ce91b7", "#dfb565", "#62a6b5", "#b184cd", "#df806e", "#82b36a", "#c59061", "#768dc6", "#b5b35e", "#c87592", "#66b59f", "#9889c3", "#c59958", "#689bbc", "#bd7369", "#86a66d", "#a477b0", "#c79670", "#66a9b0", "#c77d9f", "#8297d2", "#b39b5e"];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const hex = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);
const chrKey = value => value.replace(/^chr/i, "").replace(/[ab]$/i, "").replace(/^0+/, "");

export function parseDipC(text, resolution = 20000) {
  const groups = new Map(), lengths = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith("#chromosome:")) {
      const match = line.match(/^#chromosome:\s*(\S+)\s+(\d+)/);
      if (match) lengths.set(match[1], Number(match[2]));
      continue;
    }
    const fields = line.trim().split(/\s+/);
    if (fields.length < 5) continue;
    const [name, pos, xs, ys, zs, cpg] = fields;
    const point = { bp: Number(pos), x: Number(xs), y: Number(ys), z: Number(zs), cpg: Number(cpg) };
    if (!Number.isFinite(point.bp + point.x + point.y + point.z)) continue;
    let points = groups.get(name);
    if (!points) groups.set(name, points = []);
    points.push(point);
  }
  for (const points of groups.values()) points.sort((a, b) => a.bp - b.bp);
  if (!groups.size) throw new Error("No Dip-C rows found. Expected chromosome, position, x, y, z columns.");
  return { groups, lengths, resolution };
}

function shader(gl, type, source) {
  const value = gl.createShader(type); gl.shaderSource(value, source); gl.compileShader(value);
  if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(value));
  return value;
}

export function createNucleusCanvas(canvas, handlers = {}) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false, powerPreference: "high-performance" });
  const ctx = gl ? null : canvas.getContext("2d", { alpha: false });
  if (!gl && !ctx) throw new Error("Neither WebGL nor Canvas 2D is available in this browser.");
  let program = null, locations = {}, buffer = null, cameraTransition = 0, focusGeneration = 0;
  if (gl) {
    program = gl.createProgram();
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, `attribute vec3 aPosition; uniform float uYaw; uniform float uPitch; uniform float uZoom; uniform vec2 uPan; uniform vec3 uTarget; uniform float uAspect; uniform float uPointSize; varying float vDepth; void main(){float cy=cos(uYaw),sy=sin(uYaw),cp=cos(uPitch),sp=sin(uPitch);vec3 p=aPosition-uTarget;float x=p.x*cy-p.z*sy;float z=p.x*sy+p.z*cy;float y=p.y*cp-z*sp;float depth=p.y*sp+z*cp;float perspective=2.7/(2.7+depth*0.16);gl_Position=vec4((x*uAspect+uPan.x)*uZoom*perspective,(y+uPan.y)*uZoom*perspective,depth*0.04,1.0);gl_PointSize=uPointSize*perspective;vDepth=depth;}`));
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, `precision mediump float; uniform vec3 uColor; uniform float uAlpha; uniform float uPoint; varying float vDepth; void main(){if(uPoint>0.5){vec2 d=gl_PointCoord-vec2(0.5);if(dot(d,d)>0.25)discard;}float light=clamp(1.0-vDepth*0.022,0.68,1.18);gl_FragColor=vec4(uColor*light,uAlpha);}`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    locations = Object.fromEntries(["aPosition", "uYaw", "uPitch", "uZoom", "uPan", "uTarget", "uAspect", "uPointSize", "uColor", "uAlpha", "uPoint"].map(name => [name, gl.getUniformLocation(program, name)]));
    buffer = gl.createBuffer();
  }
  const camera = { yaw: 0.45, pitch: -0.24, zoom: 1, panX: 0, panY: 0, target: [0, 0, 0], drag: null };
  let colorMode = "chromosome", cpgStops = null, pairBaseline = null;
  let groups = null, metadata = null, center = [0, 0, 0], span = 1, isolated = null, selected = null, hovered = null, selectedGenes = [], neighborhood = [], spatialGrid = new Map(), spatialCellSize = 1, projected = [], renderGroups = [], sampleStride = 1, frame = 0, lastRenderMs = 0;

  function load(model, details = {}) {
    groups = model.groups; metadata = { ...details, resolutionBp: model.resolution, chromosomeLengths: model.lengths, beadCount: [...groups.values()].reduce((sum, points) => sum + points.length, 0) };
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const points of groups.values()) for (const p of points) { min[0] = Math.min(min[0], p.x); max[0] = Math.max(max[0], p.x); min[1] = Math.min(min[1], p.y); max[1] = Math.max(max[1], p.y); min[2] = Math.min(min[2], p.z); max[2] = Math.max(max[2], p.z); }
    center = min.map((v, i) => (v + max[i]) / 2); span = Math.max(...min.map((v, i) => max[i] - v), 1);
    camera.yaw = 0.45; camera.pitch = -0.24; camera.zoom = 1; camera.panX = 0; camera.panY = 0; camera.target = [0, 0, 0]; isolated = null; selected = null;
    renderGroups = [...groups].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([name, points]) => {
      const normalized = new Float32Array(points.length * 3);
      for (let i = 0; i < points.length; i++) { const p = points[i], j = i * 3; normalized[j] = (p.x - center[0]) / span; normalized[j + 1] = (p.y - center[1]) / span; normalized[j + 2] = (p.z - center[2]) / span; p.group = name; p.index = i; }
      let gpuBuffer = null;
      if (gl) { gpuBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gpuBuffer); gl.bufferData(gl.ARRAY_BUFFER, normalized, gl.STATIC_DRAW); }
      return { name, points, normalized, buffer: gpuBuffer };
    });
    spatialCellSize = span / 40; spatialGrid = new Map();
    for (const { name, points } of renderGroups) for (const point of points) {
      const key = `${Math.floor((point.x - center[0]) / spatialCellSize)},${Math.floor((point.y - center[1]) / spatialCellSize)},${Math.floor((point.z - center[2]) / spatialCellSize)}`;
      let cell = spatialGrid.get(key); if (!cell) spatialGrid.set(key, cell = []); cell.push(point);
    }
    render(); handlers.onLoad?.(metadata);
  }
  function loadText(text, details = {}) { const model = parseDipC(text, details.resolutionBp || 20000); load(model, details); }
  async function loadFile(file, details = {}) {
    const response = await fetch(URL.createObjectURL(file));
    const stream = file.name.endsWith(".gz") ? response.body.pipeThrough(new DecompressionStream("gzip")) : response.body;
    loadText(await new Response(stream).text(), { ...details, fileName: file.name });
  }
  function resize() {
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr)), height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl?.viewport(0, 0, width, height);
    return { width: rect.width || 1, height: rect.height || 1, dpr };
  }
  function keyFor(name) { return chrKey(name); }
  function colorFor(name) { const numeric = Number(keyFor(name)), index = Number.isFinite(numeric) && numeric ? numeric - 1 : keyFor(name).toUpperCase() === "X" ? 22 : 23; const base = hex(CHR_COLORS[index % CHR_COLORS.length]); return name.endsWith("b") ? base.map(value => Math.min(1, value * 1.14 + 0.04)) : base; }
  function project(point, width, height) {
    const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw), cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
    let x0 = (point.x - center[0]) / span, y0 = (point.y - center[1]) / span, z0 = (point.z - center[2]) / span;
    x0 -= camera.target[0]; y0 -= camera.target[1]; z0 -= camera.target[2];
    const x = x0 * cy - z0 * sy, z = x0 * sy + z0 * cy, y = y0 * cp - z * sp, depth = y0 * sp + z * cp;
    // The same transform the shader applies, so labels, hit testing and the drawn beads agree.
    // The shader works in clip space with uAspect = height / width and a pan in clip units; in pixels that comes to this.
    const perspective = 2.7 / (2.7 + depth * 0.16), base = height / 2 * camera.zoom * perspective, slide = camera.zoom * perspective;
    return { x: width / 2 + x * base + camera.panX * slide, y: height / 2 - y * base + camera.panY * slide, depth };
  }
  function constrainCamera(width = canvas.clientWidth, height = canvas.clientHeight) {
    camera.zoom = Math.max(1, Math.min(9, camera.zoom));
    if (camera.zoom <= 1.015) {
      camera.zoom = 1; camera.target = [0, 0, 0]; camera.panX = 0; camera.panY = 0;
      return;
    }
    const base = Math.min(width, height) * 0.78;
    const limit = Math.min(base * (camera.zoom - 1) * 0.8, base * camera.zoom * 0.3);
    camera.panX = Math.max(-limit, Math.min(limit, camera.panX));
    camera.panY = Math.max(-limit, Math.min(limit, camera.panY));
  }
  function panBy(dx, dy) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (camera.zoom <= 1.015) { camera.panX = 0; camera.panY = 0; return; }
    const base = Math.min(width, height) * 0.78, limit = Math.min(base * (camera.zoom - 1) * 0.8, base * camera.zoom * 0.3);
    const ease = value => { const ratio = Math.min(1, Math.abs(value) / Math.max(1, limit)); return 1 - 0.38 * ratio * ratio; };
    camera.panX = Math.max(-limit, Math.min(limit, camera.panX + dx * ease(camera.panX)));
    camera.panY = Math.max(-limit, Math.min(limit, camera.panY + dy * ease(camera.panY)));
  }
  function zoomAt(x, y, factor) {
    cancelCameraTransition();
    const target = nearest(x, y), anchor = target && groups.get(target.group)?.[target.index];
    camera.zoom = Math.max(1, Math.min(9, camera.zoom * factor));
    if (factor < 1 && camera.zoom < 1.55) { const weight = (camera.zoom - 1) / 0.55; camera.target = camera.target.map(value => value * weight); camera.panX *= weight; camera.panY *= weight; }
    if (camera.zoom <= 1.015) { constrainCamera(); scheduleRender(); return; }
    if (anchor) { const projectedPoint = project(anchor, canvas.clientWidth, canvas.clientHeight); panBy(x - projectedPoint.x, y - projectedPoint.y); }
    constrainCamera(); scheduleRender();
  }
  function cancelCameraTransition() { if (cameraTransition) cancelAnimationFrame(cameraTransition); cameraTransition = 0; focusGeneration++; }
  function lowerBound(points, bp) { let lo = 0, hi = points.length; while (lo < hi) { const mid = (lo + hi) >>> 1; if (points[mid].bp < bp) lo = mid + 1; else hi = mid; } return lo; }
  function regionFor(name, bp) { const points = groups.get(name) || [], index = lowerBound(points, bp), point = points[index]?.bp === bp ? points[index] : null; return { chromosome: keyFor(name), homolog: name.at(-1), start: bp, end: bp + metadata.resolutionBp, bp, cpg: point?.cpg ?? null }; }
  function intervalIndices(points, start, end) {
    const resolution = metadata?.resolutionBp || 20000;
    return [lowerBound(points, start - resolution + 1), lowerBound(points, end)];
  }
  function selectedPoints() {
    if (!selected?.symbol || !groups) return [];
    const result = [];
    for (const { name, points } of renderGroups) if (keyFor(name) === selected.chromosome) {
      const [start, end] = intervalIndices(points, selected.start, selected.end);
      // A bead knows its place in its own path only by where it sits in that path's list, so carry the index along.
      for (let i = start; i < end; i++) result.push({ group: name, index: i, point: points[i] });
    }
    return result;
  }
  function renderFallback(width, height, dpr) {
    const lightMode = document.documentElement.dataset.theme === "light";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = lightMode ? "#e9eef1" : "#090d12"; ctx.fillRect(0, 0, width, height); projected.length = 0;
    if (!groups) return;
    const stride = sampleStride = Math.max(1, Math.ceil(64 / camera.zoom)) * (camera.drag?.moved ? 3 : 1);
    const lowerBound = (points, bp) => { let lo = 0, hi = points.length; while (lo < hi) { const mid = (lo + hi) >>> 1; if (points[mid].bp < bp) lo = mid + 1; else hi = mid; } return lo; };
    for (const { name, points } of renderGroups) {
      if (isolated && keyFor(name) !== isolated) continue;
      const rgb = colorFor(name).map(value => Math.round(value * 255)), color = `rgb(${rgb.join(",")})`;
      const markers = selectedGenes.filter(gene => gene.chromosome === keyFor(name)).map(gene => [...intervalIndices(points, gene.start, gene.end), gene.color || "#f2cf78"]).filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);
      const [selectedStart, selectedEnd] = selected?.chromosome === keyFor(name) ? intervalIndices(points, selected.start, selected.end) : [points.length, points.length];
      ctx.strokeStyle = color; ctx.globalAlpha = selected?.symbol ? 0.045 : 0.2; ctx.lineWidth = 1.05; ctx.beginPath(); let segment = false;
      let previousBp = null;
      for (let i = 0; i < points.length; i += stride) {
        const point = points[i], position = project(point, width, height); projected.push({ x: position.x, y: position.y, group: name, bp: point.bp, cpg: point.cpg, index: i });
        if (!segment || point.bp - previousBp > metadata.resolutionBp * stride * 1.5) { if (segment) ctx.stroke(); ctx.beginPath(); ctx.moveTo(position.x, position.y); segment = true; } else ctx.lineTo(position.x, position.y);
        previousBp = point.bp;
      }
      if (segment) ctx.stroke(); ctx.globalAlpha = selected?.symbol ? (keyFor(name) === selected.chromosome ? 0.18 : 0.1) : 0.48; ctx.fillStyle = color;
      let markerIndex = 0;
      for (let i = 0; i < points.length; i += stride) { while (markerIndex < markers.length && markers[markerIndex][1] <= i) markerIndex++; if (markerIndex < markers.length && markers[markerIndex][0] <= i || i >= selectedStart && i < selectedEnd) continue; if (colorMode === "cpg") ctx.fillStyle = CPG_RAMP[cpgBin(points[i].cpg)]; const position = project(points[i], width, height); ctx.beginPath(); ctx.arc(position.x, position.y, 1.5, 0, Math.PI * 2); ctx.fill(); }
      const mid = project(points[Math.floor(points.length / 2)], width, height); ctx.globalAlpha = 0.9; ctx.font = "10px system-ui"; ctx.textAlign = "left"; ctx.fillStyle = color; ctx.shadowColor = lightMode ? "#f8fafb" : "#090d12"; ctx.shadowBlur = 4; ctx.fillText(`chr${name}`, mid.x + 4, mid.y - 3); ctx.shadowBlur = 0;
      for (const [start, end, markerColor] of markers) { ctx.fillStyle = markerColor; ctx.globalAlpha = 1; for (let i = start; i < end; i++) { const position = project(points[i], width, height); ctx.beginPath(); ctx.arc(position.x, position.y, 3.6, 0, Math.PI * 2); ctx.fill(); } }
      if (selectedEnd > selectedStart && !selected.symbol) { ctx.fillStyle = selected.color || "#fff0a5"; ctx.globalAlpha = 1; for (let i = selectedStart; i < selectedEnd; i++) { const position = project(points[i], width, height); ctx.beginPath(); ctx.arc(position.x, position.y, 5, 0, Math.PI * 2); ctx.fill(); } }
      if (neighborhood.length) { ctx.fillStyle = "#75d4ba"; ctx.globalAlpha = .95; for (const point of neighborhood) if (point.group === name) { const position = project(point, width, height); ctx.beginPath(); ctx.arc(position.x, position.y, 3.8, 0, Math.PI * 2); ctx.fill(); } }
    }
    const loci = selectedPoints();
    if (loci.length) {
      ctx.globalAlpha = 1; ctx.lineCap = "round"; ctx.lineWidth = 8; ctx.strokeStyle = "#31e6f2"; ctx.shadowColor = "#31e6f2"; ctx.shadowBlur = 15;
      const byGroup = new Map(); for (const item of loci) { if (!byGroup.has(item.group)) byGroup.set(item.group, []); byGroup.get(item.group).push(item.point); }
      for (const points of byGroup.values()) {
        points.sort((a, b) => a.bp - b.bp);
        for (let i = 1; i < points.length; i++) if (points[i].bp - points[i - 1].bp <= metadata.resolutionBp * 1.5) { const a = project(points[i - 1], width, height), b = project(points[i], width, height); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        for (const point of points) {
          const p = project(point, width, height);
          ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI * 2); ctx.fillStyle = "#31e6f2"; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.fillStyle = "#fff078"; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
        }
      }
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    notifyLocus(width, height);
  }
  function render() {
    if (scheduledRender) { cancelAnimationFrame(scheduledRender); scheduledRender = 0; }
    const renderStart = performance.now();
    const { width, height, dpr } = resize(); constrainCamera(width, height);
    if (!gl) { renderFallback(width, height, dpr); frame++; lastRenderMs = performance.now() - renderStart; return; }
    const lightMode = document.documentElement.dataset.theme === "light"; gl.clearColor(...(lightMode ? [0.914, 0.933, 0.945, 1] : [0.025, 0.04, 0.055, 1])); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.useProgram(program);
    gl.uniform1f(locations.uYaw, camera.yaw); gl.uniform1f(locations.uPitch, camera.pitch); gl.uniform1f(locations.uZoom, camera.zoom); gl.uniform2f(locations.uPan, camera.panX * 2 / width, -camera.panY * 2 / height); gl.uniform3fv(locations.uTarget, camera.target); gl.uniform1f(locations.uAspect, height / width); gl.uniform1f(locations.uPointSize, Math.max(3, 4.2 * dpr));
    projected = []; sampleStride = Math.max(1, Math.ceil(64 / camera.zoom));
    if (groups) {
      gl.enableVertexAttribArray(locations.aPosition);
      for (const renderGroup of renderGroups) {
        const { name, points } = renderGroup;
        if (isolated && keyFor(name) !== isolated) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, renderGroup.buffer); gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0);
        for (let index = 0; index < points.length; index += sampleStride) { const p = points[index], position = project(p, width, height); projected.push({ x: position.x, y: position.y, group: name, bp: p.bp, cpg: p.cpg, index }); }
        const color = colorFor(name); gl.uniform3fv(locations.uColor, color); gl.uniform1f(locations.uPoint, 0); gl.uniform1f(locations.uAlpha, selected?.symbol ? 0.17 : 0.48);
        let lineStart = 0; for (let index = 1; index <= points.length; index++) if (index === points.length || points[index].bp - points[index - 1].bp > metadata.resolutionBp * 1.5) { if (index - lineStart > 1) gl.drawArrays(gl.LINE_STRIP, lineStart, index - lineStart); lineStart = index; }
        gl.uniform1f(locations.uPoint, 1); gl.uniform1f(locations.uAlpha, selected?.symbol ? (keyFor(name) === selected.chromosome ? 0.5 : 0.3) : isolated ? 0.98 : 0.82);
        if (colorMode === "cpg") {
          // One pass per step of the ramp, so every bead carries its own CpG colour without a per-bead attribute.
          for (const part of cpgParts(renderGroup)) {
            if (!part.count) continue;
            gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
            if (!part.filled) { gl.bufferData(gl.ARRAY_BUFFER, part.places, gl.STATIC_DRAW); part.filled = true; }
            gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0);
            gl.uniform3fv(locations.uColor, hex(part.color));
            gl.drawArrays(gl.POINTS, 0, part.count);
          }
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0); gl.uniform3fv(locations.uColor, color);
        } else gl.drawArrays(gl.POINTS, 0, points.length);
        for (const gene of selectedGenes) if (keyFor(name) === gene.chromosome) {
          const [startIndex, endIndex] = intervalIndices(points, gene.start, gene.end); if (startIndex >= endIndex) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, renderGroup.normalized.subarray(startIndex * 3, endIndex * 3), gl.STREAM_DRAW);
          gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0); gl.uniform3fv(locations.uColor, hex(gene.color || "#f2cf78")); gl.uniform1f(locations.uPointSize, 9 * dpr); gl.uniform1f(locations.uAlpha, 1); gl.drawArrays(gl.POINTS, 0, endIndex - startIndex); gl.uniform1f(locations.uPointSize, Math.max(3, 4.2 * dpr));
        }
        if (selected?.chromosome === keyFor(name) && !selected.symbol && selected.end > points[0]?.bp && selected.start <= points.at(-1)?.bp) {
          const [startIndex, endIndex] = intervalIndices(points, selected.start, selected.end);
          if (startIndex < endIndex) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, renderGroup.normalized.subarray(startIndex * 3, endIndex * 3), gl.STREAM_DRAW); gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0); gl.uniform3fv(locations.uColor, [1, 0.94, 0.62]); gl.uniform1f(locations.uPointSize, 10 * dpr); gl.uniform1f(locations.uAlpha, 1); gl.drawArrays(gl.POINTS, 0, endIndex - startIndex); gl.uniform1f(locations.uPointSize, Math.max(3, 4.2 * dpr)); }
        }
        const nearby = neighborhood.filter(point => point.group === name);
        if (nearby.length) { const marks = new Float32Array(nearby.length * 3); nearby.forEach((point, index) => { const j = point.index * 3, k = index * 3; marks[k] = renderGroup.normalized[j]; marks[k + 1] = renderGroup.normalized[j + 1]; marks[k + 2] = renderGroup.normalized[j + 2]; }); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, marks, gl.STREAM_DRAW); gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0); gl.uniform3fv(locations.uColor, hex("#75d4ba")); gl.uniform1f(locations.uPointSize, 8 * dpr); gl.uniform1f(locations.uAlpha, .98); gl.drawArrays(gl.POINTS, 0, nearby.length); gl.uniform1f(locations.uPointSize, Math.max(3, 4.2 * dpr)); }
      }
    }
    const loci = selectedPoints();
    if (loci.length) {
      gl.disable(gl.DEPTH_TEST); gl.uniform1f(locations.uPoint, 1); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      // The path a bead belongs to is named on the entry, not on the bead, and its places are that path's own.
      const drawLocus = (size, color) => { const marks = new Float32Array(loci.length * 3); loci.forEach(({ group: path, index: at }, slot) => { const j = at * 3, k = slot * 3; const group = renderGroups.find(item => item.name === path); if (group) { marks[k] = group.normalized[j]; marks[k + 1] = group.normalized[j + 1]; marks[k + 2] = group.normalized[j + 2]; } }); gl.bufferData(gl.ARRAY_BUFFER, marks, gl.STREAM_DRAW); gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 0, 0); gl.uniform3fv(locations.uColor, hex(color)); gl.uniform1f(locations.uPointSize, size * dpr); gl.uniform1f(locations.uAlpha, 1); gl.drawArrays(gl.POINTS, 0, loci.length); };
      drawLocus(28, "#31e6f2"); drawLocus(15, "#fff078"); drawLocus(6, "#ffffff");
    }
    gl.disable(gl.DEPTH_TEST); notifyLocus(width, height); frame++; lastRenderMs = performance.now() - renderStart;
  }
  function notifyLocus(width, height) {
    if (!selected?.symbol) { handlers.onLocus?.(null); return; }
    const loci = selectedPoints(); if (!loci.length) { handlers.onLocus?.({ ...selected, beadCount: 0, visible: false }); return; }
    const primaryGroup = loci[0].group, points = loci.filter(item => item.group === primaryGroup).map(item => item.point);
    const midpoint = points[Math.floor(points.length / 2)], position = project(midpoint, width, height);
    handlers.onLocus?.({ ...selected, x: position.x, y: position.y, beadCount: loci.length, homologCount: new Set(loci.map(item => item.group)).size, visible: position.x >= 0 && position.x <= width && position.y >= 0 && position.y <= height });
  }
  let scheduledRender = 0;
  function scheduleRender() { if (!scheduledRender) scheduledRender = requestAnimationFrame(() => { scheduledRender = 0; render(); }); }
  function nearest(screenX, screenY) {
    let best = null, bestDistance = 13 * 13;
    for (const point of projected) { const d = (point.x - screenX) ** 2 + (point.y - screenY) ** 2; if (d < bestDistance) { bestDistance = d; best = point; } }
    if (!best || !groups) return null;
    const points = groups.get(best.group), centerIndex = best.index, width = canvas.clientWidth, height = canvas.clientHeight;
    let refined = null, refinedDistance = 13 * 13;
    const from = Math.max(0, centerIndex - sampleStride), to = Math.min(points.length, centerIndex + sampleStride + 1);
    for (let index = from; index < to; index++) { const point = points[index], position = project(point, width, height), distance = (position.x - screenX) ** 2 + (position.y - screenY) ** 2; if (distance < refinedDistance) { refinedDistance = distance; refined = { x: position.x, y: position.y, group: best.group, bp: point.bp, cpg: point.cpg, index }; } }
    return refined || best;
  }
  function focusRegion(chromosome, start, end) {
    if (!groups) return false;
    const chr = String(chromosome).replace(/^chr/i, ""); let midpoint = null;
    for (const [name, points] of groups) if (keyFor(name) === chr) { const [lo, hi] = intervalIndices(points, start, end); if (lo >= hi) continue; midpoint = { x: 0, y: 0, z: 0 }; for (let i = lo; i < hi; i++) { midpoint.x += points[i].x; midpoint.y += points[i].y; midpoint.z += points[i].z; } midpoint.x /= hi - lo; midpoint.y /= hi - lo; midpoint.z /= hi - lo; break; }
    if (!midpoint) return false;
    const target = [(midpoint.x - center[0]) / span, (midpoint.y - center[1]) / span, (midpoint.z - center[2]) / span], from = [...camera.target], fromZoom = camera.zoom, toZoom = Math.max(camera.zoom, 3.8), started = performance.now(), duration = document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320;
    cancelCameraTransition(); const generation = focusGeneration; selected = { ...(selected || {}), chromosome: chr, start, end };
    const step = now => { const t = duration ? clamp((now - started) / duration, 0, 1) : 1, eased = t * t * (3 - 2 * t); camera.target = target.map((value, index) => from[index] + (value - from[index]) * eased); camera.panX *= 1 - eased; camera.panY *= 1 - eased; camera.zoom = fromZoom + (toZoom - fromZoom) * eased; scheduleRender(); if (t < 1) cameraTransition = requestAnimationFrame(step); else { cameraTransition = 0; camera.target = target; camera.panX = 0; camera.panY = 0; constrainCamera(); scheduleRender(); } };
    cameraTransition = requestAnimationFrame(step);
    setTimeout(() => { if (generation !== focusGeneration || selected?.chromosome !== chr || selected?.start !== start || selected?.end !== end) return; camera.target = target; camera.zoom = toZoom; camera.panX = 0; camera.panY = 0; constrainCamera(); scheduleRender(); }, duration + 48);
    return true;
  }
  function spatialNeighbors(chromosome, start, end, radiusFraction = 0.05, limit = 24) {
    if (!groups || !spatialGrid.size) return [];
    const chr = String(chromosome).replace(/^chr/i, ""), anchors = [];
    for (const { name, points } of renderGroups) if (keyFor(name) === chr) { const [lo, hi] = intervalIndices(points, start, end); if (lo >= hi) continue; let x = 0, y = 0, z = 0; for (let i = lo; i < hi; i++) { x += points[i].x; y += points[i].y; z += points[i].z; } anchors.push({ group: name, start, end, x: x / (hi - lo), y: y / (hi - lo), z: z / (hi - lo) }); }
    if (!anchors.length) return [];
    const radius = Math.max(spatialCellSize, Math.max(0.005, Math.min(0.25, radiusFraction)) * span), cellRange = Math.ceil(radius / spatialCellSize), seen = new Map();
    for (const anchor of anchors) {
      const cx = Math.floor((anchor.x - center[0]) / spatialCellSize), cy = Math.floor((anchor.y - center[1]) / spatialCellSize), cz = Math.floor((anchor.z - center[2]) / spatialCellSize), r2 = radius * radius;
      for (let x = cx - cellRange; x <= cx + cellRange; x++) for (let y = cy - cellRange; y <= cy + cellRange; y++) for (let z = cz - cellRange; z <= cz + cellRange; z++) {
        for (const point of spatialGrid.get(`${x},${y},${z}`) || []) {
          if (point.group === anchor.group && point.bp >= start && point.bp < end) continue;
          const distance = Math.hypot(point.x - anchor.x, point.y - anchor.y, point.z - anchor.z); if (distance > radius) continue;
          const key = `${point.group}:${point.bp}`, previous = seen.get(key); if (!previous || distance < previous.distance) seen.set(key, { point, distance });
        }
      }
    }
    return [...seen.values()].sort((a, b) => a.distance - b.distance).slice(0, limit).map(({ point, distance }) => ({ chromosome: keyFor(point.group), homolog: point.group.at(-1), start: point.bp, end: point.bp + metadata.resolutionBp, bp: point.bp, cpg: point.cpg, distanceFraction: distance / span, group: point.group, index: point.index }));
  }
  function highlightRegion(chromosome, start, end, color = "#fff078", focus = true, details = {}) {
    const region = { chromosome: String(chromosome).replace(/^chr/i, ""), start: Number(start), end: Number(end), color, ...details };
    if (!groups || ![...groups].some(([name, points]) => keyFor(name) === region.chromosome && intervalIndices(points, region.start, region.end)[1] > intervalIndices(points, region.start, region.end)[0])) return false;
    selected = region; selected.beadCount = selectedPoints().length; selected.homologCount = new Set(selectedPoints().map(item => item.group)).size;
    if (focus) focusRegion(region.chromosome, region.start, region.end); else render(); return true;
  }
  // CpG fraction stands in for GC content here: it is what the Dip-C beads carry. Eight steps of one hue, dim to bright.
  const CPG_RAMP = ["#10304a", "#154a6b", "#17678c", "#1686aa", "#22a6c0", "#49c3d2", "#82dde6", "#d8f6f8"];
  function cpgScale() {
    if (cpgStops) return cpgStops;
    const values = [];
    for (const { points } of renderGroups) for (const point of points) if (Number.isFinite(point.cpg)) values.push(point.cpg);
    if (!values.length) return (cpgStops = []);
    values.sort((a, b) => a - b);
    cpgStops = Array.from({ length: CPG_RAMP.length - 1 }, (unused, i) => values[Math.floor(values.length * (i + 1) / CPG_RAMP.length)]);
    return cpgStops;
  }
  const cpgBin = value => { const stops = cpgScale(); if (!Number.isFinite(value) || !stops.length) return 0; let i = 0; while (i < stops.length && value > stops[i]) i++; return i; };
  function cpgParts(group) {
    if (group.cpgParts) return group.cpgParts;
    const buckets = CPG_RAMP.map(() => []);
    group.points.forEach((point, i) => buckets[cpgBin(point.cpg)].push(i));
    group.cpgParts = buckets.map((list, bin) => {
      const places = new Float32Array(list.length * 3);
      list.forEach((i, slot) => { places[slot * 3] = group.normalized[i * 3]; places[slot * 3 + 1] = group.normalized[i * 3 + 1]; places[slot * 3 + 2] = group.normalized[i * 3 + 2]; });
      return { color: CPG_RAMP[bin], places, count: list.length, buffer: gl ? gl.createBuffer() : null, filled: false };
    });
    return group.cpgParts;
  }
  /** The middle of a gene body on each homolog path, in model units. */
  function regionCentres(region) {
    const out = [];
    if (!region || !renderGroups) return out;
    for (const group of renderGroups) {
      if (keyFor(group.name) !== String(region.chromosome).replace(/^chr/i, "")) continue;
      const [lo, hi] = intervalIndices(group.points, region.start, region.end);
      if (lo >= hi) continue;
      let x = 0, y = 0, z = 0;
      for (let i = lo; i < hi; i++) { x += group.normalized[i * 3]; y += group.normalized[i * 3 + 1]; z += group.normalized[i * 3 + 2]; }
      out.push({ path: group.name, x: x / (hi - lo), y: y / (hi - lo), z: z / (hi - lo), beads: hi - lo });
    }
    return out;
  }
  // What an unremarkable separation looks like in this model, so a measured one can be read against it.
  function randomPairDistance() {
    if (pairBaseline !== null || !renderGroups?.length) return pairBaseline;
    const pick = () => { const group = renderGroups[Math.floor(Math.random() * renderGroups.length)]; const i = Math.floor(Math.random() * group.points.length); return [group.normalized[i * 3], group.normalized[i * 3 + 1], group.normalized[i * 3 + 2]]; };
    const sample = [];
    for (let n = 0; n < 2000; n++) { const a = pick(), b = pick(); sample.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    sample.sort((a, b) => a - b);
    return (pairBaseline = sample[sample.length >> 1]);
  }
  /** Distance from the gene in view to every marked gene, nearest homolog pair first. */
  function geneDistances() {
    const anchor = selected?.symbol ? { chromosome: selected.chromosome, start: selected.start, end: selected.end, symbol: selected.symbol } : null;
    if (!anchor) return null;
    const here = regionCentres(anchor);
    if (!here.length) return { symbol: anchor.symbol, beads: 0, items: [], typical: randomPairDistance() };
    const items = [];
    for (const gene of selectedGenes) {
      if (gene.symbol && anchor.symbol && gene.symbol.toUpperCase() === anchor.symbol.toUpperCase()) continue;
      const there = regionCentres(gene);
      let best = null;
      for (const a of here) for (const b of there) {
        const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        if (!best || distance < best.distance) best = { distance, fromPath: a.path, toPath: b.path, beads: b.beads };
      }
      if (best) items.push({ symbol: gene.symbol || `chr${gene.chromosome}:${Math.round(gene.start)}`, chromosome: gene.chromosome, sameChromosome: keyFor(best.fromPath) === keyFor(best.toPath), ...best });
    }
    items.sort((a, b) => a.distance - b.distance);
    return { symbol: anchor.symbol, beads: here.reduce((sum, item) => sum + item.beads, 0), paths: here.length, items, typical: randomPairDistance() };
  }
  function setGeneMarkers(genes) { selectedGenes = genes.filter(gene => Number.isFinite(gene.start) && Number.isFinite(gene.end)); render(); }
  installPinch(canvas, {
    begin() { cancelCameraTransition(); camera.drag = null; },
    move(previous, current, factor) {
      if (!groups) return;
      const rect = canvas.getBoundingClientRect();
      zoomAt(previous.x - rect.left, previous.y - rect.top, factor);
      panBy(current.x - previous.x, current.y - previous.y);
      scheduleRender();
    },
  });
  canvas.addEventListener("pointerdown", event => { if (!groups) return; cancelCameraTransition(); canvas.setPointerCapture(event.pointerId); camera.drag = { x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY, startedAt: performance.now(), pan: event.shiftKey || event.button === 2, moved: false }; canvas.style.cursor = "grabbing"; });
  canvas.addEventListener("pointermove", event => {
    const rect = canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
    if (camera.drag) { const dx = event.clientX - camera.drag.x, dy = event.clientY - camera.drag.y; camera.drag.moved ||= Math.hypot(event.clientX - camera.drag.originX, event.clientY - camera.drag.originY) > 4; if (!camera.drag.moved) return; if (camera.drag.pan) panBy(dx, dy); else { camera.yaw += dx * 0.008; camera.pitch = Math.max(-1.35, Math.min(1.35, camera.pitch + dy * 0.008)); } camera.drag.x = event.clientX; camera.drag.y = event.clientY; scheduleRender(); return; }
    const item = nearest(x, y); canvas.style.cursor = item ? "pointer" : "grab";
    if (item) { const current = `${item.group}:${item.bp}`; if (current !== hovered) { hovered = current; handlers.onHover?.(regionFor(item.group, item.bp)); } } else if (hovered) { hovered = null; handlers.onHover?.(null); }
  });
  canvas.addEventListener("pointerup", event => { if (!camera.drag) return; const moved = camera.drag.moved || (event.pointerType === "touch" && performance.now() - camera.drag.startedAt > 550); camera.drag = null; canvas.style.cursor = "grab"; if (!moved) { const rect = canvas.getBoundingClientRect(), item = nearest(event.clientX - rect.left, event.clientY - rect.top); if (item) { const region = regionFor(item.group, item.bp); selected = region; isolated = region.chromosome; scheduleRender(); handlers.onSelect?.(region); } } else scheduleRender(); });
  canvas.addEventListener("dblclick", event => { const rect = canvas.getBoundingClientRect(), item = nearest(event.clientX - rect.left, event.clientY - rect.top); if (!item) return; const region = regionFor(item.group, item.bp); focusRegion(region.chromosome, region.start, region.end); isolated = region.chromosome; handlers.onSelect?.(region); scheduleRender(); });
  canvas.addEventListener("pointercancel", () => { camera.drag = null; scheduleRender(); });
  canvas.addEventListener("contextmenu", event => event.preventDefault());
  canvas.addEventListener("wheel", event => { event.preventDefault(); zoomAt(event.clientX - canvas.getBoundingClientRect().left, event.clientY - canvas.getBoundingClientRect().top, Math.exp(-event.deltaY * 0.001)); }, { passive: false });
  new ResizeObserver(render).observe(canvas);
  return { render, load, loadText, loadFile, focusRegion, highlightRegion, setGeneMarkers, spatialNeighbors, geneDistances,
    setColorMode(mode) { colorMode = mode === "cpg" ? "cpg" : "chromosome"; scheduleRender(); }, get colorMode() { return colorMode; },
    get cpgLegend() { return { colors: CPG_RAMP, stops: cpgScale() }; }, setNeighborhood(regions) { neighborhood = regions || []; scheduleRender(); }, isolate(chromosome) { isolated = chromosome ? String(chromosome).replace(/^chr/i, "") : null; scheduleRender(); }, reset() { cancelCameraTransition(); isolated = null; selected = null; neighborhood = []; camera.yaw = 0.45; camera.pitch = -0.24; camera.zoom = 1; camera.panX = 0; camera.panY = 0; camera.target = [0, 0, 0]; scheduleRender(); }, colorForChromosome: chromosome => `rgb(${colorFor(`${chromosome}a`).map(value => Math.round(value * 255)).join(" ")})`, get chromosomes() { return groups ? [...new Set([...groups.keys()].map(keyFor))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : []; }, get backend() { return gl ? "WebGL" : "Canvas 2D 3D projection fallback"; }, get metadata() { return metadata; }, get selectedRegion() { return selected; }, get mappedBeads() { return selectedPoints().length; }, get cameraState() { return { ...camera, drag: null, isolated, renderMs: lastRenderMs }; } };
}
