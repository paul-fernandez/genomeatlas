import { GenomeViewport } from "./viewport.js";

const canvas = document.querySelector("#atlas"), ctx = canvas.getContext("2d", { alpha: false }), overviewCanvas = document.createElement("canvas");
let overviewKey = "";
const mini = document.querySelector("#mini"), miniCtx = mini.getContext("2d");
const stateEl = document.querySelector("#state"), searchEl = document.querySelector("#search");
const resultsEl = document.querySelector("#results"), layerEl = document.querySelector("#layer");
const contextEl = document.querySelector("#context"), legendEl = document.querySelector("#legend");
const palette = { gneg: "#dce1e3", gpos25: "#b7c0c5", gpos50: "#7f8a91", gpos75: "#505b63", gpos100: "#26323a", acen: "#df9d80", gvar: "#72828d", stalk: "#a6b7b3" };
const state = { data: null, genesByChr: new Map(), bandByChr: new Map(), density: new Map(), gc: new Map(), featuresByChr: new Map(), featuresLoading: new Set(), featuresLoaded: new Set(), genePrefix: new WeakMap(), featurePrefix: new WeakMap(), manifest: null, sequenceReader: null, currentSequence: null, sequenceSelection: null, focus: null, view: null, zoom: 1, overviewScale: 1, overviewX: 0, overviewY: 0, locked: false, layer: "cytobands", layout: [], drag: null, selected: null, lastSearch: 0 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmt = n => `${(n / 1e6).toFixed(1)} Mb`;
function canvasSize() {
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width, height };
}
function prepare(data) {
  state.data = data;
  for (const chr of data.chromosomes) { state.genesByChr.set(chr.name, []); state.bandByChr.set(chr.name, []); }
  for (const gene of data.genes) state.genesByChr.get(gene[0])?.push(gene);
  for (const band of data.cytobands || []) state.bandByChr.get(band[0])?.push(band);
  for (const genes of state.genesByChr.values()) { genes.sort((a, b) => a[1] - b[1]); let maxEnd = 0; state.genePrefix.set(genes, genes.map(g => (maxEnd = Math.max(maxEnd, g[2])))); }
  stateEl.textContent = ""; overviewKey = "";
  draw();
}
function overviewRects(width, height) {
  const cols = width < 520 ? 3 : width < 820 ? 4 : width < 1180 ? 6 : 8;
  const rows = Math.ceil(state.data.chromosomes.length / cols), cellW = width / cols, cellH = height / rows;
  const maxLength = Math.max(...state.data.chromosomes.map(c => c.length)), result = [];
  state.data.chromosomes.forEach((chr, i) => {
    const col = i % cols, row = Math.floor(i / cols), cx = col * cellW + cellW / 2;
    const maxH = Math.min(cellH * 0.78, height * 0.24), chrH = maxH * chr.length / maxLength;
    const y = row * cellH + (cellH - chrH) / 2;
    result.push({ chr, genes: state.genesByChr.get(chr.name) || [], bands: state.bandByChr.get(chr.name) || [],
      x: cx, y, w: clamp(cellW * .14, 16, 30), h: chrH, cellX: col * cellW, cellY: row * cellH, cellW, cellH });
  });
  return result;
}
function densityFor(chr, codingOnly = false) {
  const key = codingOnly ? `${chr.name}:coding` : chr.name;
  let bins = state.density.get(key);
  if (bins) return bins;
  const step = 1e6, count = Math.ceil(chr.length / step), values = new Uint16Array(count);
  for (const gene of state.genesByChr.get(chr.name) || []) if (!codingOnly || gene[6] === "protein-coding") values[Math.min(count - 1, Math.floor((gene[1] + gene[2]) / 2 / step))]++;
  bins = { step, values }; state.density.set(key, bins); return bins;
}
function showLegend() {
  if (state.layer === "cytobands") { legendEl.classList.remove("show"); return; }
  legendEl.innerHTML = state.layer === "gc-content"
    ? '<i style="background:linear-gradient(90deg,#597d91,#54b5aa,#e2c278)"></i>GC content · percent of A/C/G/T per 100 kb bin'
    : `<i style="background:linear-gradient(90deg,#194445,#55b89e,#d5eee0)"></i>${state.layer === "protein-density" ? "Protein-coding genes" : "All annotated genes"} per 1 Mb · gene starts`;
  legendEl.classList.add("show");
}
function drawIdeogram(target, item, colorMode, compact = false) {
  const { chr, x, y, w, h } = item, bx = x - w / 2, by = y, bands = item.bands;
  target.save();
  const acen = bands.filter(b => b[4] === "acen");
  if (!acen.length) target.roundRect(bx, by, w, h, w / 2);
  else {
    const cen0 = Math.min(...acen.map(b => b[1])), cen1 = Math.max(...acen.map(b => b[2]));
    const c0 = by + cen0 / chr.length * h, c1 = by + cen1 / chr.length * h, narrow = w * .54;
    target.beginPath(); target.moveTo(x, by); target.quadraticCurveTo(bx, by, bx, by + w / 2); target.lineTo(bx, c0); target.quadraticCurveTo(bx, c0 + (c1 - c0) * .5, x - narrow / 2, c0 + (c1 - c0) * .5); target.lineTo(x - narrow / 2, c1); target.quadraticCurveTo(bx, c1, bx, c1 + w / 2); target.lineTo(bx, by + h - w / 2); target.quadraticCurveTo(bx, by + h, x, by + h); target.quadraticCurveTo(x + w / 2, by + h, x + w / 2, by + h - w / 2); target.lineTo(x + w / 2, c1 + w / 2); target.quadraticCurveTo(x + w / 2, c1, x + narrow / 2, c1); target.lineTo(x + narrow / 2, c0 + (c1 - c0) * .5); target.quadraticCurveTo(x + w / 2, c0 + (c1 - c0) * .5, x + w / 2, c0); target.lineTo(x + w / 2, by + w / 2); target.quadraticCurveTo(x + w / 2, by, x, by); target.closePath();
  }
  target.clip();
  if (colorMode === "cytobands") {
    for (const b of bands) {
      const yy = by + b[1] / chr.length * h, bh = Math.max(1, (b[2] - b[1]) / chr.length * h);
      target.fillStyle = palette[b[4]] || "#697680"; target.fillRect(bx, yy, w, bh + .4);
    }
  } else if (colorMode === "gene-density" || colorMode === "protein-density") {
    const d = densityFor(chr, colorMode === "protein-density"), max = Math.max(1, ...d.values);
    for (let i = 0; i < d.values.length; i++) {
      const t = d.values[i] / max; target.fillStyle = `rgb(${Math.round(24 + 55 * t)} ${Math.round(66 + 145 * t)} ${Math.round(69 + 112 * t)})`;
      target.fillRect(bx, by + i / d.values.length * h, w, Math.ceil(h / d.values.length));
    }
  } else if (colorMode === "gc-content" && state.gc.has(chr.name)) {
    const bins = state.gc.get(chr.name), n = bins.length;
    for (let i = 0; i < n; i++) {
      const item = bins[i], value = item.canonicalBases === 0 ? null : item.gcBases / item.canonicalBases;
      target.fillStyle = value == null ? "#5e666c" : `hsl(${Math.round(185 - value * 100)} 55% ${Math.round(32 + value * 38)}%)`;
      target.fillRect(bx, by + i / n * h, w, Math.ceil(h / n));
    }
  }
  if (compact) {
    const genes = item.genes;
    target.strokeStyle = "#70d8bd"; target.lineWidth = Math.max(.8, w * .07); target.beginPath();
    for (const g of genes) { const gy = by + (g[1] + g[2]) / 2 / chr.length * h; target.moveTo(x, gy); target.lineTo(x + w * .15, gy); }
    target.stroke();
  }
  target.restore();
}
function drawOverview(alpha = 1) {
  const { width, height } = canvasSize();
  const dpr = Math.min(devicePixelRatio || 1, 2), key = `${width}x${height}@${dpr}:${state.layer}:${state.gc.size}`;
  if (overviewKey !== key) {
    overviewKey = key; overviewCanvas.width = Math.round(width * dpr); overviewCanvas.height = Math.round(height * dpr);
    const target = overviewCanvas.getContext("2d"); target.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rects = overviewRects(width, height); state.layout = rects;
    for (const item of rects) {
      const { chr, x, y, w, h } = item;
      target.fillStyle = "#c5cdd3"; target.font = "600 11px system-ui"; target.textAlign = "center"; target.textBaseline = "alphabetic";
      target.fillText(`chr${chr.name}`, x, y - 8); drawIdeogram(target, item, state.layer, true);
      target.strokeStyle = "#a8b3bb88"; target.lineWidth = .7; target.strokeRect(x - w / 2, y, w, h);
      target.fillStyle = "#8b98a1"; target.font = "9px system-ui"; target.fillText(fmt(chr.length), x, y + h + 13);
      const pBands = item.bands.filter(b => b[3].startsWith("p")), qBands = item.bands.filter(b => b[3].startsWith("q"));
      if (pBands.length && qBands.length) { target.fillStyle = "#dea184"; target.font = "8px system-ui"; target.fillText("p", x - 10, y + (pBands[0][1] + pBands[pBands.length - 1][2]) / 2 / chr.length * h); target.fillText("q", x - 10, y + (qBands[0][1] + qBands[qBands.length - 1][2]) / 2 / chr.length * h); }
    }
  }
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.translate(width / 2 + state.overviewX, height / 2 + state.overviewY); ctx.scale(state.overviewScale, state.overviewScale); ctx.translate(-width / 2, -height / 2);
  ctx.drawImage(overviewCanvas, 0, 0, overviewCanvas.width, overviewCanvas.height, 0, 0, width, height);
  ctx.restore();
}
function worldPoint(bp, offset = 0) { return state.view.worldToScreen({ x: bp, y: offset }); }
function drawDetail(alpha = 1) {
  if (!state.focus || !state.view) return;
  const chr = state.focus, genes = state.genesByChr.get(chr.name) || [], bands = state.bandByChr.get(chr.name) || [];
  const view = state.view, bounds = view.visibleBounds(), lo = clamp(bounds.minX, 0, chr.length), hi = clamp(bounds.maxX, 0, chr.length);
  if (hi <= lo) return;
  const a = worldPoint(lo), b = worldPoint(hi), vx = b.x - a.x, vy = b.y - a.y, len = Math.hypot(vx, vy) || 1, nx = -vy / len, ny = vx / len;
  const half = clamp(view.height * .11, 32, 95); ctx.save(); ctx.globalAlpha = alpha;
  ctx.strokeStyle = "#606d76"; ctx.lineWidth = half * 2; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  if (state.layer === "cytobands") {
    for (const band of bands) {
      if (band[2] < lo || band[1] > hi) continue;
      const p = worldPoint(Math.max(lo, band[1])), q = worldPoint(Math.min(hi, band[2]));
      ctx.strokeStyle = palette[band[4]] || "#75818a"; ctx.lineWidth = band[4] === "acen" ? half * 1.05 : half * 2; ctx.lineCap = "butt"; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
  } else {
    const isDensity = state.layer === "gene-density" || state.layer === "protein-density";
    const d = isDensity ? densityFor(chr, state.layer === "protein-density") : state.gc.get(chr.name);
    if (d) {
      const step = isDensity ? d.step : 100_000;
      const max = isDensity ? Math.max(1, ...d.values) : 1;
      const first = Math.max(0, Math.floor(lo / step)), last = Math.min(isDensity ? d.values.length - 1 : d.length - 1, Math.floor(hi / step));
      for (let i = first; i <= last; i++) {
        const v = isDensity ? d.values[i] : d[i], start = i * step, end = Math.min(chr.length, start + step);
        const gc = v?.canonicalBases === 0 ? null : v ? v.gcBases / v.canonicalBases : null;
        ctx.strokeStyle = isDensity ? `rgb(26 ${Math.round(70 + 140 * v / max)} ${Math.round(70 + 120 * v / max)})` : gc == null ? "#5e666c" : `hsl(${Math.round(185 - gc * 100)} 55% ${Math.round(32 + gc * 38)}%)`;
        const p = worldPoint(start), q = worldPoint(Math.min(chr.length, end)); ctx.lineWidth = half * 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
    }
  }
  ctx.strokeStyle = "#a8f1dc"; ctx.lineWidth = 1.2; const start = worldPoint(lo), end = worldPoint(hi);
  ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
  if (state.sequenceSelection?.chr === chr.name) {
    const p = worldPoint(state.sequenceSelection.start), q = worldPoint(state.sequenceSelection.end);
    ctx.strokeStyle = "#77dfc677"; ctx.lineWidth = half * 2.4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  const range = hi - lo, geneLane = clamp(half + 20, 48, 120), visible = visibleGenes(genes, lo, hi), labelEnd = [-Infinity, -Infinity];
  for (let i = 0; i < visible.length; i++) {
    const g = visible[i], mid = (g[1] + g[2]) / 2, p = worldPoint(mid), p0 = worldPoint(g[1]), p1 = worldPoint(g[2]), direction = g[3] === "+" ? 1 : -1;
    const detail = range < 10_000_000, side = i % 2 ? 1 : -1, lane = side * geneLane;
    ctx.strokeStyle = g[6] === "protein-coding" ? "#7cdbbd" : "#7998c4"; ctx.lineWidth = detail ? 2.2 : 1.1;
    ctx.beginPath(); ctx.moveTo(p0.x + nx * lane, p0.y + ny * lane); ctx.lineTo(p1.x + nx * lane, p1.y + ny * lane); ctx.stroke();
    const arrow = direction > 0 ? p1 : p0; ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(arrow.x + nx * lane, arrow.y + ny * lane); ctx.lineTo(arrow.x - nx * 4 + nx * lane, arrow.y - ny * 4 + ny * lane); ctx.lineTo(arrow.x + nx * 4 + nx * lane, arrow.y + ny * 4 + ny * lane); ctx.fill();
    const axisCoord = p.x * (Math.abs(vx) >= Math.abs(vy) ? 1 : 0) + p.y * (Math.abs(vy) > Math.abs(vx) ? 1 : 0);
    if (detail && Math.abs(p.x - view.width / 2) < view.width * .6 && Math.abs(p.y - view.height / 2) < view.height * .6 && axisCoord - labelEnd[side > 0 ? 1 : 0] > 82) {
      labelEnd[side > 0 ? 1 : 0] = axisCoord;
      ctx.fillStyle = "#e1e9ed"; ctx.font = "11px system-ui"; ctx.textAlign = nx * side < 0 ? "right" : "left"; ctx.textBaseline = "middle";
      ctx.fillText(g[4], p.x + nx * (lane + direction * 15), p.y + ny * (lane + direction * 15));
    }
  }
  drawDetailedFeatures(chr, lo, hi, nx, ny, geneLane, range);
  if (range <= 2500) drawSequence(chr, lo, hi, range);
  ctx.restore();
}
function visibleGenes(genes, lo, hi) {
  let a = 0, b = genes.length; const prefix = state.genePrefix.get(genes) || [];
  while (a < b) { const m = (a + b) >> 1; if (prefix[m] < lo) a = m + 1; else b = m; }
  const out = []; for (let i = a; i < genes.length && genes[i][1] <= hi; i++) out.push(genes[i]); return out;
}
function visibleFeatures(features, lo, hi) {
  const prefix = state.featurePrefix.get(features) || []; let a = 0, b = features.length;
  while (a < b) { const m = (a + b) >> 1; if (prefix[m] < lo) a = m + 1; else b = m; }
  const out = []; for (let i = a; i < features.length && features[i][1] <= hi; i++) if (features[i][2] >= lo) out.push(features[i]); return out;
}
function drawDetailedFeatures(chr, lo, hi, nx, ny, lane, range) {
  const features = state.featuresByChr.get(chr.name); if (!features || state.view.zoomLevel < 15) return;
  const visible = visibleFeatures(features, lo, hi), geneZoom = state.view.zoomLevel >= 60, exonZoom = state.view.zoomLevel >= 200;
  const transcripts = new Map();
  if (geneZoom) for (const f of visible) if (f[0] === "t") transcripts.set(f[4], f);
  const transcriptY = new Map(); let row = 0;
  for (const [id, t] of transcripts) {
    const y = (row++ % 6 - 2.5) * 17; transcriptY.set(id, y);
    const a = worldPoint(t[1]), b = worldPoint(t[2]); ctx.strokeStyle = t[7] === "+" ? "#8eb7e9" : "#d5a5cb"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(a.x + nx * y, a.y + ny * y); ctx.lineTo(b.x + nx * y, b.y + ny * y); ctx.stroke();
    const dir = t[7] === "+" ? 1 : -1, p = worldPoint(dir > 0 ? t[2] : t[1]); ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(p.x + nx * y, p.y + ny * y); ctx.lineTo(p.x - nx * 4 + nx * y, p.y - ny * 4 + ny * y); ctx.lineTo(p.x + nx * 4 + nx * y, p.y + ny * 4 + ny * y); ctx.fill();
    if (exonZoom) {
      const exons = visible.filter(f => f[0] === "e" && f[4] === id), cds = visible.filter(f => ["c", "s", "z"].includes(f[0]) && f[4] === id).sort((a, b) => a[1] - b[1]);
      for (const exon of exons) {
        const drawSegment = (start, end, color, width) => { if (end <= start) return; const p0 = worldPoint(start), p1 = worldPoint(end); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(p0.x + nx * y, p0.y + ny * y); ctx.lineTo(p1.x + nx * y, p1.y + ny * y); ctx.stroke(); };
        drawSegment(exon[1], exon[2], "#c3d8e6", 4);
        let cursor = exon[1];
        for (const coding of cds) if (coding[2] > exon[1] && coding[1] < exon[2]) {
          const c0 = Math.max(exon[1], coding[1]), c1 = Math.min(exon[2], coding[2]);
          drawSegment(cursor, c0, "#c88fd5", 3); drawSegment(c0, c1, "#f0c779", 6); cursor = Math.max(cursor, c1);
        }
        drawSegment(cursor, exon[2], "#c88fd5", 3);
      }
    }
  }
}
async function drawSequence(chr, lo, hi, range) {
  if (!state.sequenceReader || !state.view) return;
  const start = Math.max(0, Math.floor(lo)), end = Math.min(chr.length, Math.ceil(hi)); if (end <= start || end - start > 2500) return;
  try {
    const key = `${chr.name}:${start}:${end}`, seq = await state.sequenceReader.fetchSequence(chr.name, start, end);
    if (!state.focus || state.focus.name !== chr.name || !state.view || state.view.visibleBounds().maxX < start || state.view.visibleBounds().minX > end) return;
    const step = state.view.worldToScreen({ x: start + 1, y: 0 }).x - state.view.worldToScreen({ x: start, y: 0 }).x;
    if (Math.abs(step) < 9) return;
    if (state.currentSequence?.key !== key) { state.currentSequence = { key, chr: chr.name, start, end, sequence: seq }; requestAnimationFrame(draw); return; }
    if (end - start < 50_000) state.sequenceReader.prefetch(chr.name, Math.max(0, start - 50_000), Math.min(chr.length, end + 50_000));
    ctx.save(); ctx.fillStyle = "#f0f4f5"; ctx.font = "12px ui-monospace,monospace"; ctx.textAlign = "center";
    for (let i = 0; i < seq.length; i++) { const p = worldPoint(start + i + .5); if (p.x > -12 && p.x < canvas.clientWidth + 12 && p.y > -12 && p.y < canvas.clientHeight + 12) ctx.fillText(seq[i], p.x, p.y); }
    ctx.restore();
  } catch (error) { console.warn("Reference sequence range unavailable", error); }
}
function drawMini() {
  mini.parentElement.style.display = state.focus ? "block" : "none";
  const r = mini.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2); mini.width = Math.round(r.width * dpr); mini.height = Math.round(r.height * dpr); miniCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  miniCtx.fillStyle = "#101820"; miniCtx.fillRect(0, 0, r.width, r.height);
  const cols = 8, cellW = r.width / cols, cellH = r.height / 3, max = Math.max(...state.data.chromosomes.map(c => c.length));
  state.data.chromosomes.forEach((chr, i) => { const x = (i % cols + .5) * cellW, y = Math.floor(i / cols) * cellH + 5, h = (cellH - 11) * chr.length / max; miniCtx.fillStyle = state.focus?.name === chr.name ? "#83e5c6" : "#82909a"; miniCtx.fillRect(x - 2, y, 4, Math.max(6, h)); });
  if (state.focus && state.view) { const w = r.width / cols, i = state.data.chromosomes.indexOf(state.focus); miniCtx.strokeStyle = "#d7f7ec"; miniCtx.lineWidth = 1; miniCtx.strokeRect(i % cols * w + 1, Math.floor(i / cols) * cellH + 1, w - 2, cellH - 2); }
}
function draw() {
  if (!state.data) return;
  const { width, height } = canvasSize(); ctx.fillStyle = "#090d12"; ctx.fillRect(0, 0, width, height);
  if (!state.focus || !state.view) drawOverview();
  else {
    if (state.view.zoomLevel >= 15) {
      const bounds = state.view.visibleBounds();
      loadFeatureTiles(state.focus, bounds.minX, bounds.maxX);
    }
    const t = clamp(Math.log10(Math.max(1, state.view.zoomLevel)) / 1.8, 0, 1);
    drawOverview(1 - t); drawDetail(t);
    if (t < .9) { ctx.save(); ctx.globalAlpha = 1 - t; ctx.fillStyle = "#aebac2"; ctx.font = "12px system-ui"; ctx.fillText(`chr${state.focus.name}`, 22, height - 28); ctx.restore(); }
  }
  drawMini();
}
function overviewHit(p) {
  const x = (p.x - canvas.clientWidth / 2 - state.overviewX) / state.overviewScale + canvas.clientWidth / 2;
  const y = (p.y - canvas.clientHeight / 2 - state.overviewY) / state.overviewScale + canvas.clientHeight / 2;
  for (const item of state.layout) if (Math.abs(x - item.x) <= item.w * .9 && y >= item.y && y <= item.y + item.h) {
    return { chr: item.chr, bp: clamp((y - item.y) / item.h * item.chr.length, 0, item.chr.length) };
  }
  return null;
}
function focusAt(chr, bp, screen = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, targetZoom = 1) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.max(1e-12, (rect.height - 120) / chr.length);
  state.focus = chr; state.zoom = targetZoom;
  state.view = new GenomeViewport({ width: rect.width, height: rect.height, centerX: bp, centerY: 0, scale, zoomLevel: 1, minZoom: 1, maxZoom: 1e9 });
  const anchor = state.view.screenToWorld(screen); state.view.centerX += bp - anchor.x; state.view.centerY -= anchor.y;
  if (targetZoom > 1) state.view.zoomAt(screen, targetZoom);
  if (state.locked) state.view.setOrientationLock(Math.PI / 2);
  draw();
}
function animateSearch(gene) {
  const chr = state.data.chromosomes.find(c => c.name === gene[0]); if (!chr) return;
  const start = performance.now(), duration = 480, rect = canvas.getBoundingClientRect(), center = (gene[1] + gene[2]) / 2;
  if (!state.focus || state.focus.name !== chr.name) focusAt(chr, center, { x: rect.width / 2, y: rect.height / 2 }, 1);
  const from = state.view.centerX, to = center, startZoom = state.view.zoomLevel, target = Math.max(1000, startZoom);
  function frame(now) { const t = clamp((now - start) / duration, 0, 1), eased = t * t * (3 - 2 * t); state.view.centerOn({ x: from + (to - from) * eased, y: 0 }); state.view.setZoomLevel(startZoom + (target - startZoom) * eased); draw(); if (t < 1) requestAnimationFrame(frame); else selectGene(gene); }
  requestAnimationFrame(frame);
}
function selectGene(gene) {
  state.selected = gene; const chr = state.data.chromosomes.find(c => c.name === gene[0]);
  showGeneContext(gene);
  if (chr && (!state.focus || state.focus.name !== chr.name)) focusAt(chr, (gene[1] + gene[2]) / 2, undefined, 1000);
  if (chr) loadFeatureTiles(chr, gene[1], gene[2]); draw();
}
function showGeneContext(gene) {
  const features = state.featuresByChr.get(gene[0]), transcripts = features?.filter(f => f[0] === "t" && f[3] === gene[5]) || [];
  const exons = features?.filter(f => f[0] === "e" && f[3] === gene[5]).length;
  contextEl.innerHTML = `<strong>${gene[4]}</strong><span>chr${gene[0]}:${(gene[1] + 1).toLocaleString()}–${gene[2].toLocaleString()} · ${gene[6]} · ${gene[3]} strand</span>${features ? `<span style="display:block;margin-top:5px">${transcripts.length} transcript isoforms · ${exons} annotated exons</span><div class="isoforms"></div>` : "<span style=\"display:block;margin-top:5px\">Loading RefSeq transcript models…</span>"}`;
  contextEl.classList.add("show");
  if (features) for (const t of transcripts.slice(0, 8)) { const b = document.createElement("button"); b.className = "result"; b.textContent = t[5] || t[4]; b.title = t[4]; b.onclick = () => { const chr = state.data.chromosomes.find(c => c.name === gene[0]); focusAt(chr, (t[1] + t[2]) / 2, undefined, 600); }; contextEl.querySelector(".isoforms").append(b); }
}
function showSequenceActions() {
  const s = state.sequenceSelection; if (!s) return;
  contextEl.innerHTML = `<strong>Genomic DNA</strong><span>chr${s.chr}:${(s.start + 1).toLocaleString()}–${s.end.toLocaleString()} · ${s.end - s.start} bases</span><div style="display:flex;gap:6px;margin-top:8px"><button class="tool" data-copy="forward">Copy sequence</button><button class="tool" data-copy="reverse">Copy reverse complement</button></div>`;
  contextEl.classList.add("show");
  contextEl.querySelector('[data-copy="forward"]').onclick = () => copySequence(false);
  contextEl.querySelector('[data-copy="reverse"]').onclick = () => copySequence(true);
}
async function copySequence(reverse = false) {
  const selection = state.sequenceSelection; if (!selection || !state.sequenceReader) return;
  const sequence = await state.sequenceReader.fetchSequence(selection.chr, selection.start, selection.end);
  const text = reverse ? sequence.replace(/[ACGTN]/g, b => ({ A: "T", C: "G", G: "C", T: "A", N: "N" })[b]).split("").reverse().join("") : sequence;
  await navigator.clipboard.writeText(text);
}
function updateResults(query) {
  const q = query.trim().toLowerCase(); resultsEl.replaceChildren(); if (!q || !state.data) { resultsEl.style.display = "none"; return; }
  const coordinate = q.match(/^(?:chr)?([0-9]{1,2}|x|y):([0-9,]+)(?:-([0-9,]+))?$/i);
  if (coordinate) {
    const name = coordinate[1].toUpperCase(), chr = state.data.chromosomes.find(c => c.name.toUpperCase() === name), start = Number(coordinate[2].replaceAll(",", "")), end = Number((coordinate[3] || coordinate[2]).replaceAll(",", ""));
    if (chr && start <= chr.length && end <= chr.length) { const b = document.createElement("button"); b.className = "result"; b.textContent = `chr${chr.name}:${start.toLocaleString()}–${end.toLocaleString()}`; b.onclick = () => { resultsEl.style.display = "none"; focusAt(chr, (start + end) / 2, undefined, Math.max(30, chr.length / Math.max(1, end - start))); }; resultsEl.append(b); resultsEl.style.display = "block"; return; }
  }
  const matches = state.data.genes.filter(g => g[4].toLowerCase().includes(q) || g[5].toLowerCase().includes(q)).slice(0, 12);
  if (!matches.length) { resultsEl.textContent = "No matching genes"; resultsEl.style.display = "block"; return; }
  for (const gene of matches) { const b = document.createElement("button"); b.className = "result"; b.innerHTML = `${gene[4]}<small>chr${gene[0]}:${(gene[1] + 1).toLocaleString()}–${gene[2].toLocaleString()} · ${gene[6]}</small>`; b.onclick = () => { resultsEl.style.display = "none"; searchEl.value = gene[4]; animateSearch(gene); }; resultsEl.append(b); }
  resultsEl.style.display = "block";
}
function featureAt(screen) {
  if (!state.focus) {
    const hit = overviewHit(screen);
    if (!hit) return null;
    const genes = state.genesByChr.get(hit.chr.name) || [], prefix = state.genePrefix.get(genes) || [];
    let low = 0, high = genes.length;
    while (low < high) { const mid = (low + high) >> 1; if (prefix[mid] < hit.bp) low = mid + 1; else high = mid; }
    let best = null, distance = Infinity;
    for (let i = low; i < genes.length && genes[i][1] <= hit.bp; i++) {
      const gene = genes[i], d = Math.abs((gene[1] + gene[2]) / 2 - hit.bp);
      if (hit.bp <= gene[2] && d < distance) { best = gene; distance = d; }
    }
    return best;
  }
  if (!state.view) return null;
  const world = state.view.screenToWorld(screen), genes = state.genesByChr.get(state.focus.name) || [];
  const prefix = state.genePrefix.get(genes) || []; let low = 0, high = genes.length;
  while (low < high) { const mid = (low + high) >> 1; if (prefix[mid] < world.x) low = mid + 1; else high = mid; }
  let best = null, d = Infinity;
  for (let i = low; i < genes.length && genes[i][1] <= world.x; i++) { const g = genes[i], center = (g[1] + g[2]) / 2, dist = Math.abs(world.x - center) + Math.abs(world.y) * 1e5; if (world.x <= g[2] && dist < d) { best = g; d = dist; } }
  return best;
}
function showTooltip(gene, x, y) {
  if (!gene) { document.querySelector("#tooltip")?.remove(); return; }
  let el = document.querySelector("#tooltip"); if (!el) { el = document.createElement("div"); el.id = "tooltip"; el.className = "glass"; el.style.cssText = "position:fixed;z-index:6;pointer-events:none;padding:8px 10px;border:1px solid #34424b;border-radius:7px;background:#101820eF;box-shadow:0 8px 24px #0008;max-width:260px"; document.body.append(el); }
  el.innerHTML = `<strong>${gene[4]}</strong><br><span style="color:#aab6bd">chr${gene[0]}:${(gene[1] + 1).toLocaleString()}–${gene[2].toLocaleString()} · ${gene[6]}</span>`; el.style.left = `${Math.min(x + 12, innerWidth - 280)}px`; el.style.top = `${Math.min(y + 12, innerHeight - 65)}px`;
}
function handleWheel(e) {
  e.preventDefault(); const rect = canvas.getBoundingClientRect(), screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }, factor = Math.exp(-e.deltaY * .0011);
  if (!state.focus) { const hit = overviewHit(screen); if (hit) focusAt(hit.chr, hit.bp, screen); else { state.overviewScale = clamp(state.overviewScale * factor, .8, 4); draw(); return; } }
  state.view.zoomAt(screen, factor); state.zoom = state.view.zoomLevel;
  if (state.view.zoomLevel <= 1.001 && factor < 1) { state.focus = null; state.view = null; state.zoom = 1; }
  draw();
}
canvas.addEventListener("wheel", handleWheel, { passive: false });
canvas.addEventListener("pointerdown", e => {
  canvas.setPointerCapture(e.pointerId);
  const range = state.focus && state.view ? state.view.visibleBounds().maxX - state.view.visibleBounds().minX : Infinity;
  const sequence = range <= 2500 && state.sequenceReader && state.currentSequence?.chr === state.focus?.name;
  const anchor = sequence ? state.view.screenToWorld({ x: e.clientX - canvas.getBoundingClientRect().left, y: e.clientY - canvas.getBoundingClientRect().top }).x : null;
  state.drag = { x: e.clientX, y: e.clientY, moved: false, kind: sequence ? "sequence" : "pan", anchor };
});
canvas.addEventListener("pointermove", e => {
  if (state.drag) {
    const dx = e.clientX - state.drag.x, dy = e.clientY - state.drag.y; if (Math.hypot(dx, dy) > 3) state.drag.moved = true;
    if (state.drag.kind === "sequence" && state.view) {
      const rect = canvas.getBoundingClientRect(), world = state.view.screenToWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }).x;
      state.sequenceSelection = { chr: state.focus.name, start: clamp(Math.floor(Math.min(state.drag.anchor, world)), 0, state.focus.length - 1), end: clamp(Math.ceil(Math.max(state.drag.anchor, world)) + 1, 1, state.focus.length) };
    } else if (state.focus && state.view) {
      state.view.panByScreen(dx, dy);
      let idx = state.data.chromosomes.indexOf(state.focus), base = state.view.centerX;
      while (base < 0 && idx > 0) { idx--; base += state.data.chromosomes[idx].length; }
      while (idx < state.data.chromosomes.length - 1 && base > state.data.chromosomes[idx].length) { base -= state.data.chromosomes[idx].length; idx++; }
      if (idx !== state.data.chromosomes.indexOf(state.focus)) { state.focus = state.data.chromosomes[idx]; state.view.centerX = base; }
    } else { state.overviewX += dx; state.overviewY += dy; }
    state.drag.x = e.clientX; state.drag.y = e.clientY; draw(); return;
  }
  const rect = canvas.getBoundingClientRect(), screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }, gene = featureAt(screen); showTooltip(gene, e.clientX, e.clientY);
});
canvas.addEventListener("pointerup", e => { const drag = state.drag; state.drag = null; if (drag?.kind === "sequence" && drag.moved) { showSequenceActions(); draw(); return; } if (!drag?.moved) { const rect = canvas.getBoundingClientRect(), p = { x: e.clientX - rect.left, y: e.clientY - rect.top }; if (!state.focus) { const hit = overviewHit(p); if (hit) focusAt(hit.chr, hit.bp, p, 1); } else { const gene = featureAt(p); if (gene) selectGene(gene); } } });
canvas.addEventListener("dblclick", e => { const rect = canvas.getBoundingClientRect(), p = { x: e.clientX - rect.left, y: e.clientY - rect.top }; if (!state.focus) { const hit = overviewHit(p); if (hit) focusAt(hit.chr, hit.bp, p, 30); } else { const gene = featureAt(p); if (gene) { selectGene(gene); state.view.zoomAt(p, 8); draw(); } } });
document.querySelector("#reset").onclick = () => { state.focus = null; state.view = null; state.zoom = 1; state.overviewScale = 1; state.overviewX = 0; state.overviewY = 0; state.selected = null; contextEl.classList.remove("show"); draw(); };
document.querySelector("#lock").onclick = e => { state.locked = !state.locked; if (state.view) state.view.setOrientationLock(state.locked ? state.view.angle : null); e.currentTarget.textContent = state.locked ? "◉" : "⌁"; e.currentTarget.title = state.locked ? "Unlock orientation" : "Lock orientation"; draw(); };
layerEl.onchange = () => { state.layer = layerEl.value; showLegend(); draw(); };
searchEl.addEventListener("input", () => updateResults(searchEl.value)); searchEl.addEventListener("keydown", e => { if (e.key === "Escape") { resultsEl.style.display = "none"; searchEl.blur(); } if (e.key === "Enter") resultsEl.querySelector("button")?.click(); });
document.addEventListener("keydown", e => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && state.sequenceSelection) { e.preventDefault(); copySequence(false); } if (e.key === "Escape") document.querySelector("#reset").click(); if (e.key === "+" || e.key === "=") { if (state.view) state.view.zoomAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, 1.25); draw(); } if (e.key === "-") { if (state.view) state.view.zoomAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, .8); draw(); } });
mini.addEventListener("click", e => { if (!state.data) return; const r = mini.getBoundingClientRect(), col = Math.floor((e.clientX - r.left) / (r.width / 8)), row = Math.floor((e.clientY - r.top) / (r.height / 3)), chr = state.data.chromosomes[row * 8 + col]; if (chr) focusAt(chr, chr.length / 2, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, 12); });
new ResizeObserver(() => { if (state.view) state.view.setViewport(canvas.clientWidth, canvas.clientHeight); draw(); }).observe(canvas);

async function gzipJSON(path) {
  const response = await fetch(path); if (!response.ok) throw new Error(`${path} unavailable (${response.status})`);
  const stream = response.body.pipeThrough(new DecompressionStream("gzip")); return JSON.parse(await new Response(stream).text());
}
async function loadFeatureTiles(chr, lo, hi) {
  if (!state.manifest?.features?.tiles) return;
  const tileSize = state.manifest.features.tiles.tileSizeBp;
  const first = Math.max(0, Math.floor(Math.max(0, lo) / tileSize) - 1);
  const last = Math.floor(Math.min(chr.length - 1, Math.max(0, hi)) / tileSize) + 1;
  for (let tile = first; tile <= last; tile++) {
    const key = `${chr.name}:${tile}`;
    if (state.featuresLoaded.has(key) || state.featuresLoading.has(key)) continue;
    state.featuresLoading.add(key);
    const path = `./data/t2t-chm13v2/feature-tiles/chr${chr.name}/tile${String(tile).padStart(4, "0")}.json.gz`;
    gzipJSON(path).then(loaded => {
      state.featuresLoaded.add(key);
      const features = state.featuresByChr.get(chr.name) || [];
      const seen = new Set(features.map(f => `${f[0]}|${f[1]}|${f[2]}|${f[3]}|${f[4]}`));
      for (const feature of loaded) {
        const signature = `${feature[0]}|${feature[1]}|${feature[2]}|${feature[3]}|${feature[4]}`;
        if (!seen.has(signature)) { seen.add(signature); features.push(feature); }
      }
      features.sort((a, b) => a[1] - b[1]); let end = 0;
      state.featurePrefix.set(features, features.map(f => (end = Math.max(end, f[2]))));
      state.featuresByChr.set(chr.name, features);
      if (state.selected?.[0] === chr.name) showGeneContext(state.selected);
      draw();
    }).catch(error => console.warn("Transcript annotation tile unavailable", path, error))
      .finally(() => state.featuresLoading.delete(key));
  }
}
async function loadOptionalAssets() {
  try {
    const response = await fetch("./data/t2t-chm13v2/manifest.json"); if (!response.ok) return;
    state.manifest = await response.json();
    const rows = await gzipJSON(`./data/t2t-chm13v2/${state.manifest.gcBins.file}`), bins = new Map();
    for (const [chrom, start, end, gcBases, canonicalBases] of rows) {
      const key = chrom.replace(/^chr/, ""); if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push({ start, end, gcBases, canonicalBases });
    }
    state.gc = bins;
    const option = layerEl.querySelector('[value="gc-content"]'); if (option) { option.disabled = false; option.textContent = "GC content"; }
    try {
      const index = await (await fetch(`./data/t2t-chm13v2/${state.manifest.sequence.index}`)).json();
      const { TwoBitRangeReader } = await import("./twobit.js"); state.sequenceReader = new TwoBitRangeReader(index, `./data/t2t-chm13v2/${state.manifest.sequence.file}`);
    } catch (error) { console.warn("Reference sequence range index unavailable", error); }
    if (state.layer === "gc-content") showLegend(); draw();
  } catch (error) { console.info("GC content and sequence layers not yet available", error); }
}
layerEl.querySelector('[value="gc-content"]').disabled = true;
try {
  const response = await fetch("./t2t-genes.json"); if (!response.ok) throw new Error("Reference annotation not found");
  prepare(await response.json()); await loadOptionalAssets();
} catch (err) { stateEl.textContent = `${err.message}. Run a local HTTP server from the project folder.`; }
