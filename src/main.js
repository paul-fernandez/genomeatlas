import { annotateSpliceSites } from "./splice-sites.js";
import { groupSequenceMembers, inFrameMembers, mergeSequenceIntervals } from "./sequence-selection.js?v=bracketed-dna-20261230";
import { transcriptPalettes, transcriptStyle, transcriptGlyph, transcriptFeaturesStyle, noncodingFillAlpha } from "./transcript-style.js";
import { addToBasket, basketKey, parseBasket, proteinFasta } from "./protein-basket.js?v=distinct-20261231";
import { balanceIsoformTracks, createIsoformTracks, packIsoformTracks, groupIsoformRows, isoformTrackLayout } from "./isoform-track.js?v=all-genes-e-20261231";
import { renderShortcuts } from "./shortcuts.js?v=all-genes-20261231";
import { developmentSeries, familyGroups, quartiles, renderExpression, transcriptTotals } from "./expression-view.js?v=tracks-v-20270183";
import { brainSeries, dailyRhythms, decodeTimes } from "./rhythm.js?v=tracks-v-20270183";
import { familyMembers, originSymbols, polyAElements, utr3Parts, utrOffset } from "./mirna.js?v=tracks-v-20270183";
import { renderRegulation } from "./regulation-view.js?v=tracks-v-20270183";
import { createSequenceView, paintExons, repeatFeatures } from "./sequence-view.js?v=tracks-v-20270183";
import { genomeRanges, possibleUtr5s } from "./utr5.js?v=tracks-v-20270183";
import { renderUtr5 } from "./utr5-view.js?v=tracks-v-20270183";
import { renderMicroRnaGene } from "./mirna-gene-view.js?v=tracks-v-20270183";
import { matchTranscripts, transcriptShape } from "./isoform-match.js?v=tracks-v-20270183";
import { placeTranscript, transcriptRows } from "./ensembl-isoforms.js?v=tracks-v-20270183";
import { composeDescription, describeFromAnnotation, diseaseFacts, hgncFacts, targetFacts, topTissues, uniprotFacts } from "./gene-overview.js?v=tracks-v-20270183";
import { proteinChanges, residueMap } from "./protein-changes.js?v=residue-map-20261230";
import { discoverSharedLoci } from "./shared-loci.js";
import { installPinch } from "./touch.js";
import { GenomeViewport } from "./viewport.js?v=axis-shift-20261231";
import { assembleTranscript, junctionCodon, peptideMolecularWeight, reverseComplement, translateDNA } from "./translation.js?v=tracks-v-20270183";
import { createNucleusCanvas } from "./nucleus.js?v=nucleus-ae-20270176";
import { createProviderRegistry } from "./providers.js?v=nucleus-v-20261231";
import { assignLanes, catalogFrom, drawTrack, longestRecord, memeMotifs, normalizeRecords, parseTrackFile } from "./tracks.js?v=tracks-v-20270183";

const canvas = document.querySelector("#atlas"), ctx = canvas.getContext("2d", { alpha: false }), overviewCanvas = document.createElement("canvas");
let overviewKey = "";
const textWidthCache = new Map();
const geneLabelMetrics = new Map();
function cachedTextWidth(text) { const key = `${ctx.font}\0${text}`; if (!textWidthCache.has(key)) { if (textWidthCache.size > 8192) textWidthCache.clear(); textWidthCache.set(key, ctx.measureText(text).width); } return textWidthCache.get(key); }
const screenPointCache = new Map();
const mini = document.querySelector("#mini"), miniCtx = mini.getContext("2d");
const stateEl = document.querySelector("#state"), searchEl = document.querySelector("#search");
const resultsEl = document.querySelector("#results"), layerEl = document.querySelector("#layer");
const zoomDock = document.querySelector("#zoom-dock"), zoomNavigator = document.querySelector("#zoom-navigator");
const zoomRail = document.querySelector("#zoom-rail");
const zoomIn = zoomNavigator.querySelector(".zoom-in"), zoomOut = zoomNavigator.querySelector(".zoom-out");
const zoomDestinations = [...zoomNavigator.querySelectorAll("[data-zoom-view]")];
const orientationEl = document.querySelector("#orientation");
const themeToggle = document.querySelector("#theme-toggle"), themeLabel = document.querySelector("#theme-label");
let themeName = localStorage.getItem("genome-atlas-theme") === "light" ? "light" : "dark";
const selectionColor = () => themeName === "light" ? "#2563EB" : "#60A5FA";
const selectionBoundaryColor = () => themeName === "light" ? "#151c21" : "#ffffff";
const selectionDimColor = () => themeName === "light" ? "#e9eef180" : "#090d1280";
document.documentElement.dataset.theme = themeName;
if (themeToggle) { themeToggle.checked = themeName === "light"; themeToggle.setAttribute("aria-checked", String(themeToggle.checked)); }
if (themeLabel) themeLabel.textContent = themeName === "light" ? "Light" : "Dark";
  themeToggle?.setAttribute("aria-label", "Use light theme");
const paletteEl = document.querySelector("#palette");
const aminoPaletteEl = document.querySelector("#amino-palette");
const contextEl = document.querySelector("#context"), legendEl = document.querySelector("#legend");
const geneDrawerEl = document.querySelector("#gene-drawer"), geneDrawerHeading = document.querySelector("#gene-drawer-heading"), geneDrawerContent = document.querySelector("#gene-drawer-content");
const settingsPanel = document.querySelector("#settings-panel"), settingsToggle = document.querySelector("#settings-toggle");
const spliceModeEl = document.querySelector("#setting-splice-mode"), spliceSpacingEl = document.querySelector("#setting-splice-spacing");
const spliceLabelsEl = document.querySelector("#setting-splice-labels"), featureLabelsEl = document.querySelector("#setting-feature-labels");
const snapSettingEl = document.querySelector("#setting-snap");
const zoomNavigatorSetting = document.querySelector("#setting-zoom-navigator");
function loadAtlasSetting(key, fallback) { try { const value = localStorage.getItem(`genome-atlas-${key}`); return value === null ? fallback : value; } catch { return fallback; } }
const settingControl = key => document.querySelector(`#setting-${key}`);
const settingDefaults = { "open-tab": "last", "reopen-gene": "false", predicted: "true", "ensembl-isoforms": "true", "isoform-rows": "fit", "all-isoforms": "false", "isoform-group": "false", "zoom-speed": "1", animations: "true" };
const atlasSetting = key => loadAtlasSetting(key, settingDefaults[key]);
// Open by its own button, or for every gene by the setting, unless this gene's track was closed.
// Every gene opens only at gene level zoom. Among neighboring genes the map keeps its arcs and stays still.
const everyGeneOpen = () => atlasSetting("all-isoforms") === "true" && (state.viewpoint === "transcripts" || state.viewpoint === "sequence") && !cameraAnimation;
const isoformTracksWait = () => atlasSetting("all-isoforms") === "true" && !everyGeneOpen();
const isoformsShown = gene => { const choice = state.expandedTranscriptAccessions.get(`${gene[0]}:${gene[5]}`); return choice === "all" || choice !== "closed" && atlasSetting("all-isoforms") === "true"; };
const reducedMotion = () => atlasSetting("animations") === "false" || matchMedia("(prefers-reduced-motion: reduce)").matches;
function saveAtlasSetting(key, value) { localStorage.setItem(`genome-atlas-${key}`, String(value)); }
const perfOverlay = document.querySelector("#perf-overlay"); let perfTimes = [], perfLastUpdate = 0;
const nucleusCanvas = document.querySelector("#nucleus");

const nucleusStatus = document.querySelector("#nucleus-status"), nucleusHud = document.querySelector("#nucleus-hud"), nucleusHover = document.querySelector("#nucleus-hover");
let nucleusRenderer;
try {
  nucleusRenderer = createNucleusCanvas(nucleusCanvas, {
    onLoad: metadata => {
      nucleusStatus.textContent = `${metadata.beadCount.toLocaleString()} reconstructed beads · ${nucleusRenderer.chromosomes.length} chromosome identities · ${nucleusRenderer.backend}`;
      const strip = document.querySelector("#nucleus-chromosomes");
      strip.replaceChildren();
      for (const chromosome of nucleusRenderer.chromosomes) {
        const button = document.createElement("button");
        button.type = "button"; button.textContent = chromosome; button.title = `Show chromosome ${chromosome} on its own`;
        const shade = nucleusRenderer.colorOf(chromosome);
        button.style.borderColor = `${shade}88`; button.style.color = shade;
        button.dataset.shade = shade;
        button.onclick = () => { const on = !button.classList.contains("on"); nucleusRenderer?.isolate(on ? chromosome : null); markIsolated(on ? chromosome : null); };
        button.title = `Show chromosome ${chromosome} on its own; click again for all of them`;
        strip.append(button);
      }
    },
    onHover: region => { nucleusHover.hidden = !region; if (region) nucleusHover.textContent = `chr${region.chromosome}${region.homolog} · GRCh37 ${Math.floor(region.start).toLocaleString()}–${Math.ceil(region.end).toLocaleString()} · ${Math.round(region.end - region.start).toLocaleString()} bp`; },
    onLocus: locus => {
      // No floating label and no ring over the gene: the gene is already named in the drawer, and
      // its size and bead counts sit on the model line instead.
      const facts = document.querySelector("#nucleus-gene-facts");
      if (state.viewMode !== "nucleus") { if (facts) facts.textContent = ""; return; }
      if (!locus?.symbol) { if (facts) facts.textContent = ""; drawNucleusShape(null, nucleusCanvas.getBoundingClientRect()); return; }
      const geneLength = Number(locus.geneLengthBp ?? locus.end - locus.start);
      const lengthText = geneLength >= 1_000_000 ? `${(geneLength / 1_000_000).toFixed(2)} Mb` : `${Math.round(geneLength / 1000).toLocaleString()} kb`;
      const perPath = (locus.shape || []).map(path => `${path.path} ${path.beads}`).join(" · ");
      if (facts) facts.textContent = ` · ${locus.symbol} ${lengthText} · beads ${perPath || locus.beadCount}`;
      const rect = nucleusCanvas.getBoundingClientRect();
      drawNucleusShape(locus.shape, rect, locus.nearby, locus.moving);
      const where = document.querySelector("#nucleus-where");
      // The label over the gene carries the bead counts; this line is kept for messages only.
      if (where && where.dataset.note !== "1") where.textContent = "";
      // The gene in view is anchor enough; no need to click a bead first.
      const finder = document.querySelector("#spatial-neighborhood-run");
      if (finder && finder.disabled) { finder.disabled = false; finder.textContent = "Look around it"; }
      showNucleusContacts();
      // A ring sits on the gene itself, so it is found at a glance among a quarter of a million beads.
    },
    onSelect: region => { state.spatialRequest++; document.querySelector("#spatial-neighborhood-run").disabled = false; document.querySelector("#nucleus-selection").textContent = `chr${region.chromosome}:${Math.floor(region.start).toLocaleString()}–${Math.ceil(region.end).toLocaleString()} GRCh37`; nucleusStatus.textContent = "Selected reconstructed bead interval; T2T coordinate conversion is not available, so native GRCh37 coordinates remain explicit."; inspectSpatialRegion(region); },
  });
} catch (error) { nucleusStatus.textContent = error.message; }
const nucleusTab = document.querySelector("#drawer-nucleus"), nucleusNote = document.querySelector("#nucleus-note");
const modelFileEl = document.querySelector("#model-file"), modelErrorEl = document.querySelector("#model-error");
let defaultNucleusLoad = null;
async function ensureDefaultNucleus() {
  if (!nucleusRenderer || nucleusRenderer.metadata) return;
  if (defaultNucleusLoad) return defaultNucleusLoad;
  defaultNucleusLoad = (async () => {
    nucleusStatus.textContent = "Loading GEO GSM3314363 coordinates…";
    try {
      const response = await fetch("./data/spatial/GSM3314363_gm12878_05.3dg.gz");
      if (!response.ok) throw new Error(`Bundled model request failed (${response.status}).`);
      if (!("DecompressionStream" in globalThis)) throw new Error("This browser cannot decompress the cached .3dg.gz model.");
      const text = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).text();
      nucleusRenderer.loadText(text, { accession: "GSM3314363", series: "GSE117874", sample: "GM12878 Cell 5_hickit", cellType: "GM12878 lymphoblastoid cell", assembly: "hg19 / GRCh37", method: "single-cell Dip-C, hickit processed 3DG reconstruction", resolutionBp: 20000, provenance: "NCBI GEO supplementary file; original chromosome/bead/XYZ/CpG fields preserved" });
      nucleusStatus.textContent = `${nucleusRenderer.metadata.beadCount.toLocaleString()} beads loaded · one reconstructed genome · 20 kb nominal genomic intervals`;
      nucleusHud.hidden = false; nucleusNote.hidden = true;
      await syncSpatialSelections();
    } catch (error) { nucleusStatus.textContent = `Dataset unavailable: ${error.message}`; nucleusNote.hidden = false; }
  })();
  return defaultNucleusLoad;
}
modelFileEl.addEventListener("change", async () => {
  const file = modelFileEl.files?.[0]; if (!file) return;
  const details = { accession: document.querySelector("#model-accession").value.trim(), sample: document.querySelector("#model-sample").value.trim(), assembly: document.querySelector("#model-assembly").value, resolution: document.querySelector("#model-resolution").value.trim() };
  if (Object.values(details).some(value => !value)) { modelErrorEl.textContent = "Enter accession, sample, assembly and bin resolution first."; modelFileEl.value = ""; return; }
  modelErrorEl.textContent = "Loading coordinates…";
  try { await nucleusRenderer.loadFile(file, details); modelErrorEl.textContent = "Imported metadata is user supplied and unverified."; nucleusNote.hidden = true; nucleusHud.hidden = false; }
  catch (error) { modelErrorEl.textContent = error.message; }
});
const palette = { gneg: "#dce1e3", gpos25: "#b7c0c5", gpos50: "#7f8a91", gpos75: "#505b63", gpos100: "#26323a", acen: "#df9d80", gvar: "#72828d", stalk: "#a6b7b3" };
const dnaPalettes = {
  atlas: { A: "#4385FF", T: "#41D9A0", G: "#F04D52", C: "#FFD34D" },
  classic: { A: "#ffcc33", C: "#3399ff", G: "#33cc66", T: "#ff3344" }, electric: { A: "#ffe600", C: "#00c8ff", G: "#00f58a", T: "#ff315d" },
  primary: { A: "#facc15", C: "#2563eb", G: "#16a34a", T: "#dc2626" }, jewel: { A: "#f4c95d", C: "#4f83cc", G: "#3da58a", T: "#c94f69" },
  oceanfire: { A: "#ffca58", C: "#19a7ce", G: "#55c6a9", T: "#ff6542" }, highlighter: { A: "#ffff00", C: "#00e5ff", G: "#39ff14", T: "#ff1744" },
  pastel: { A: "#ffd166", C: "#70b7e6", G: "#76c893", T: "#ee8190" }, cyanviolet: { A: "#f6c85f", C: "#22d3ee", G: "#a78bfa", T: "#fb7185" },
};
const aminoPalettes = {
  electric: { basic: "#45a7ff", acidic: "#ff496c", polar: "#27e0c1", aliphatic: "#ffd447", aromatic: "#c68cff", special: "#f5f5f5" },
  neon: { basic: "#00b8ff", acidic: "#ff315f", polar: "#00f5d4", aliphatic: "#eeff00", aromatic: "#c77dff", special: "#f4f1de" },
  spectrum: { basic: "#3b82f6", acidic: "#ef4444", polar: "#14b8a6", aliphatic: "#eab308", aromatic: "#a855f7", special: "#e5e7eb" },
  solar: { basic: "#ff8c00", acidic: "#ff3131", polar: "#42e8e0", aliphatic: "#ffe14a", aromatic: "#d65db1", special: "#fff4d6" },
  jewel: { basic: "#4169e1", acidic: "#dc143c", polar: "#20b2aa", aliphatic: "#daa520", aromatic: "#9932cc", special: "#e6e6fa" },
  aurora: { basic: "#31a8ff", acidic: "#ff6384", polar: "#54f2c4", aliphatic: "#f4db5d", aromatic: "#c17fff", special: "#f0f4fa" },
  arcade: { basic: "#00a8ff", acidic: "#ff0054", polar: "#00f5d4", aliphatic: "#ffea00", aromatic: "#9d4edd", special: "#f8f9fa" },
  tropical: { basic: "#1677ff", acidic: "#ff4d6d", polar: "#00c49a", aliphatic: "#ffbe0b", aromatic: "#8338ec", special: "#f1faee" },
  candy: { basic: "#5e60ce", acidic: "#ff5c8a", polar: "#4cc9f0", aliphatic: "#ffca3a", aromatic: "#c77dff", special: "#f8f7ff" },
  scientific: { basic: "#0072b2", acidic: "#d55e00", polar: "#009e73", aliphatic: "#e6ab02", aromatic: "#cc79a7", special: "#666666" },
};
let transcriptPalette = localStorage.getItem("genome-atlas-transcript-palette") || "ocean";
if (!Object.hasOwn(transcriptPalettes, transcriptPalette) && transcriptPalette !== "custom") transcriptPalette = "ocean";
let customTranscriptColors = {};
try { customTranscriptColors = JSON.parse(localStorage.getItem("genome-atlas-transcript-custom")) || {}; } catch {}
const transcriptColors = transcriptStyle(transcriptPalette, themeName, customTranscriptColors);
const transcriptHatches = new Map();
const architectureExonHeight = 17;
const architectureLabelClearance = 16;
const aminoAcidGap = 5;
const sixFrameSpacing = 20;
const frameDnaClearance = 7;
const frameBlockHeight = 10;
const sixFrameClearance = 64;
const transcriptLoadErrors = new Map();
const annotationTileErrors = new Set();
const proteinFont = 'bold 18px "Courier New",ui-monospace,monospace';
const frameFont = 'bold 17px "Courier New",ui-monospace,monospace';
const translationFontMetrics = new Map();
const translationInkSample = "ACDEFGHIKLMNPQRSTVWYX*";
function translationMetrics(font) {
  if (!translationFontMetrics.has(font)) {
    ctx.save(); ctx.font = font; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const ink = ctx.measureText(translationInkSample);
    const metrics = { ascent: ink.actualBoundingBoxAscent ?? ink.fontBoundingBoxAscent,
      descent: ink.actualBoundingBoxDescent ?? ink.fontBoundingBoxDescent, width: ctx.measureText("M").width };
    if (font === frameFont || font === proteinFont) metrics.glyphs = [...translationInkSample].map(glyph => ctx.measureText(glyph));
    translationFontMetrics.set(font, metrics);
    ctx.restore();
  }
  return translationFontMetrics.get(font);
}
function translationInkExtents(metrics, normal) {
  const x = Math.abs(normal.x), y = Math.abs(normal.y);
  if (metrics.glyphs) {
    let before = 0, after = 0;
    for (const glyph of metrics.glyphs) {
      before = Math.max(before, x * (normal.x >= 0 ? glyph.actualBoundingBoxLeft : glyph.actualBoundingBoxRight) +
        y * (normal.y >= 0 ? glyph.actualBoundingBoxAscent : glyph.actualBoundingBoxDescent));
      after = Math.max(after, x * (normal.x >= 0 ? glyph.actualBoundingBoxRight : glyph.actualBoundingBoxLeft) +
        y * (normal.y >= 0 ? glyph.actualBoundingBoxDescent : glyph.actualBoundingBoxAscent));
    }
    return { before, after };
  }
  return {
    before: x * metrics.width / 2 + y * (normal.y >= 0 ? metrics.ascent : metrics.descent),
    after: x * metrics.width / 2 + y * (normal.y >= 0 ? metrics.descent : metrics.ascent),
  };
}
function translationCorridorLayout(normal, origin, framesVisible, protein, cdsEdge, scale) {
  const ranges = [], frameRows = [];
  const protect = (offset, before, after) => ranges.push([offset - before - 5, offset + after + 5]);
  if (framesVisible) {
    const metrics = translationMetrics(frameFont), ink = translationInkExtents(metrics, normal);
    const mix = zoomBlend(metrics.width + 1.5, metrics.width + 4.5, 3 * scale);
    const letters = mix >= .5;
    const extent = frameBlockHeight / 2 + ((ink.before + ink.after) / 2 - frameBlockHeight / 2) * mix;
    for (let frame = 0; frame < 6; frame++) {
      const side = frame >= 3 ? 1 : -1, edge = side > 0 ? strandBandBottom : strandBandTop;
      const center = edge + side * (frameDnaClearance + extent + (frame % 3) * sixFrameSpacing);
      const baseline = letters ? center + (ink.before - ink.after) / 2 : center;
      frameRows.push({ center, baseline, width: metrics.width, letters });
      protect(center, extent, extent);
    }
  }
  let proteinRow = null, proteinBand = null;
  if (protein && scale >= 1.1) {
    const metrics = translationMetrics(proteinFont), ink = translationInkExtents(metrics, normal);
    const side = geneSide(protein.transcript[7]), mix = zoomBlend(4.1, 4.9, scale);
    const before = 6 + (ink.before - 6) * mix, after = 6 + (ink.after - 6) * mix;
    const baseline = side * (cdsEdge + aminoAcidGap + (side > 0 ? before : after));
    protect(baseline, before, after);
    proteinRow = { baseline, width: metrics.width };
    const inner = Math.abs(baseline) - (side > 0 ? before : after) - 5;
    const outer = Math.abs(baseline) + (side > 0 ? after : before) + 5;
    const pad = (scale >= 4.5 ? 14 : 5) / scale;
    const occupied = mergeSequenceIntervals(protein.assembled.cdsMap.blocks.map(({ feature }) =>
      ({ start: feature[1] - pad, end: feature[2] + pad })));
    proteinBand = { side, inner, outer, occupied };
  }
  const corridors = [];
  for (const [min, max] of ranges.sort((a, b) => a[0] - b[0])) {
    const last = corridors.at(-1);
    if (last && min <= last[1]) last[1] = Math.max(last[1], max);
    else corridors.push([min, max]);
  }
  return { normal, origin, corridors, frameRows, proteinRow, proteinBand };
}
function clipOutsideTranslation(layout) {
  if (!layout?.corridors.length) return;
  const { normal, origin, corridors } = layout;
  const limit = Math.hypot(canvas.clientWidth, canvas.clientHeight) * 2;
  ctx.beginPath();
  ctx.save();
  ctx.transform(normal.y, -normal.x, normal.x, normal.y, origin.x, origin.y);
  let start = -limit;
  for (const [min, max] of corridors) {
    if (min > start) ctx.rect(-limit, start, 2 * limit, min - start);
    start = max;
  }
  if (start < limit) ctx.rect(-limit, start, 2 * limit, limit - start);
  ctx.restore();
  ctx.clip();
}
function translationIntersectsBox(layout, left, top, right, bottom) {
  if (!layout?.corridors.length) return false;
  const { normal, origin } = layout;
  const min = ((normal.x < 0 ? right : left) - origin.x) * normal.x +
    ((normal.y < 0 ? bottom : top) - origin.y) * normal.y;
  const max = ((normal.x < 0 ? left : right) - origin.x) * normal.x +
    ((normal.y < 0 ? top : bottom) - origin.y) * normal.y;
  return layout.corridors.some(([a, b]) => min < b && max > a);
}

const nucleotideFont = '18px "Courier New",ui-monospace,monospace';
const nucleotideInk = new Map();
// Keep the existing row positions. Their separation defines both band heights.
const strandBandHeight = 21;
const strandBandMidpoint = 0;
const strandBandTop = strandBandMidpoint - strandBandHeight;
const strandBandBottom = strandBandMidpoint + strandBandHeight;
const strandCenters = [strandBandTop + strandBandHeight / 2, strandBandBottom - strandBandHeight / 2];
const nucleotideBlockHeight = 10;
const polarityFont = "600 10px system-ui";
const polarityClearance = 3.5;
const frameLabelInset = 24;
function placePolarityLabel(text, endpoint, side, normal) {
  const ink = ctx.measureText(text);
  const x = side * normal.x, y = side * normal.y;
  const inward = (x >= 0 ? ink.actualBoundingBoxLeft * x : -ink.actualBoundingBoxRight * x) +
    (y >= 0 ? ink.actualBoundingBoxAscent * y : -ink.actualBoundingBoxDescent * y);
  const edge = side < 0 ? -strandBandTop : strandBandBottom;
  const distance = edge + polarityClearance + inward;
  const point = { x: endpoint.x + x * distance, y: endpoint.y + y * distance };
  const axis = { x: normal.y, y: -normal.x };
  const ranges = [
    [point.x, axis.x, 12 + ink.actualBoundingBoxLeft, canvas.clientWidth - 12 - ink.actualBoundingBoxRight],
    [point.y, axis.y, 12 + ink.actualBoundingBoxAscent, canvas.clientHeight - 12 - ink.actualBoundingBoxDescent],
  ];
  let min = -Infinity, max = Infinity;
  for (const [position, direction, start, end] of ranges) {
    if (Math.abs(direction) < 1e-6) {
      if (position < start || position > end) return null;
      continue;
    }
    const a = (start - position) / direction, b = (end - position) / direction;
    min = Math.max(min, Math.min(a, b)); max = Math.min(max, Math.max(a, b));
  }
  if (min > max) return null;
  const shift = clamp(0, min, max);
  point.x += axis.x * shift; point.y += axis.y * shift;
  return { text, ...point, left: point.x - ink.actualBoundingBoxLeft, right: point.x + ink.actualBoundingBoxRight,
    top: point.y - ink.actualBoundingBoxAscent, bottom: point.y + ink.actualBoundingBoxDescent };
}
const nucleotideComplement = { A: "T", C: "G", G: "C", T: "A", N: "N" };
const functionOrder = ["coding", "utr5", "utr3", "noncoding", "unknown"];
const functionLabels = { coding: "CDS", utr5: "5′ UTR", utr3: "3′ UTR", noncoding: "Noncoding exon", unknown: "Unspecified exon" };
// The legend names only what the visible map contains, so anything drawn past its edges does not count.
function pathOnScreen(points, pad = 0) {
  return points.slice(1).some((q, i) => { const p = points[i];
    return Math.max(p.x, q.x) >= -pad && Math.min(p.x, q.x) <= canvas.clientWidth + pad && Math.max(p.y, q.y) >= -pad && Math.min(p.y, q.y) <= canvas.clientHeight + pad; });
}
function transcriptBlock(p, q, identity, height, retained = false) {
  const kinds = Array.isArray(identity) ? identity : [identity];
  const kind = kinds[0], mixed = kinds.length > 1;
  retained ||= kind === "retained";
  const dx = q.x - p.x, dy = q.y - p.y, length = Math.hypot(dx, dy);
  if (!length) return;
  const thickness = !retained && !mixed && (kind === "utr5" || kind === "utr3") ? height / 2 : height;
  const color = transcriptColors[retained ? "retained" : kind];
  if (pathOnScreen([p, q], thickness / 2)) for (const item of [...kinds, retained && "retained", mixed && "mixed"]) if (item) legendArchitecture.add(item);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(dy, dx));
  const bandHeight = thickness / kinds.length;
  for (const [index, band] of kinds.entries()) {
    const fill = transcriptColors[band];
    ctx.fillStyle = band === "retained" ? transcriptColors.hatchBackground :
      band === "noncoding" ? fill + noncodingFillAlpha : fill;
    const top = -thickness / 2 + index * bandHeight;
    ctx.fillRect(0, top, length, bandHeight);
    if (band === "noncoding" && (mixed || !retained)) {
      ctx.strokeStyle = fill; ctx.lineWidth = Math.min(1, bandHeight / 2);
      const inset = ctx.lineWidth / 2;
      ctx.strokeRect(inset, top + inset, Math.max(0, length - 2 * inset), bandHeight - 2 * inset);
    }
  }
  if (retained) {
    const hatchKey = themeName + ":" + color;
    if (!transcriptHatches.has(hatchKey)) {
      const tile = document.createElement("canvas"); tile.width = tile.height = 7;
      const hatch = tile.getContext("2d"); hatch.strokeStyle = themeName === "light" ? "#14213299" : "#081217aa"; hatch.lineWidth = 1;
      hatch.beginPath(); hatch.moveTo(-1, 1); hatch.lineTo(1, -1); hatch.moveTo(-1, 8); hatch.lineTo(8, -1);
      hatch.moveTo(6, 8); hatch.lineTo(8, 6); hatch.stroke();
      if (transcriptHatches.size >= 16) transcriptHatches.clear();
      transcriptHatches.set(hatchKey, ctx.createPattern(tile, "repeat"));
    }
    ctx.fillStyle = transcriptHatches.get(hatchKey); ctx.fillRect(0, -thickness / 2, length, thickness);
  }
  if (retained) {
    ctx.strokeStyle = color; ctx.lineWidth = 1;
    ctx.strokeRect(.5, .5 - thickness / 2, Math.max(0, length - 1), thickness - 1);
  }
  ctx.restore();
}

function strokeExonParts(parts, color, width) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width;
  for (const { segment, half } of parts) {
    const corners = marqueePolygon(...segment, half);
    ctx.beginPath(); ctx.moveTo(corners[0].x, corners[0].y);
    for (const corner of corners.slice(1)) ctx.lineTo(corner.x, corner.y);
    ctx.closePath(); ctx.stroke();
  }
  ctx.restore();
}

let paletteName = localStorage.getItem("genome-atlas-dna-palette") in dnaPalettes ? localStorage.getItem("genome-atlas-dna-palette") : "atlas";
let aminoPaletteName = localStorage.getItem("genome-atlas-amino-palette") in aminoPalettes ? localStorage.getItem("genome-atlas-amino-palette") : "electric";
let bioColors = { dna: dnaPalettes[paletteName], transcript: transcriptColors }; if (paletteEl) paletteEl.value = paletteName;
let aminoColors = aminoPalettes[aminoPaletteName];
if (aminoPaletteEl) aminoPaletteEl.value = aminoPaletteName;
// Residues colored since the last draw began, for the legend.
const aminoAcidsDrawn = new Set();
function aminoAcidColor(amino) {
  aminoAcidsDrawn.add(amino);
  if (amino === "*") return "#F0C779";
  if ("KRH".includes(amino)) return aminoColors.basic;
  if ("DE".includes(amino)) return aminoColors.acidic;
  if ("STNQ".includes(amino)) return aminoColors.polar;
  if ("AVILM".includes(amino)) return aminoColors.aliphatic;
  if ("FWY".includes(amino)) return aminoColors.aromatic;
  return aminoColors.special;
}
const geneSetColors = ["#f2cf78", "#67c7e8", "#c88fe0", "#78d59e", "#f08c78", "#9ca8ee"];
const annotationStore = "genome-atlas-annotations";
// User annotations: a lab-notebook layer over the map, kept in this browser.
function restoreAnnotations() {
  try {
    const value = JSON.parse(localStorage.getItem(annotationStore) || "[]");
    return Array.isArray(value) ? value.filter(item => item && item.chr && Number.isFinite(item.start) && Number.isFinite(item.end)) : [];
  } catch { return []; }
}
function saveAnnotations() {
  try { localStorage.setItem(annotationStore, JSON.stringify(state.annotations.slice(-2000))); } catch {}
}
const annotationColours = ["#f5a524", "#34d399", "#60a5fa", "#f472b6", "#c084fc", "#f87171"];
function annotationsIn(chr, start, end) {
  return state.annotations.filter(item => item.chr === chr && item.start < end && item.end > start)
    .sort((p, q) => p.start - q.start || p.end - q.end);
}
function addAnnotation(fields) {
  const item = { id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    colour: annotationColours[state.annotations.length % annotationColours.length], note: "", ...fields };
  state.annotations.push(item); saveAnnotations(); return item;
}
function removeAnnotation(id) {
  const at = state.annotations.findIndex(item => item.id === id);
  if (at >= 0) { state.annotations.splice(at, 1); saveAnnotations(); }
}
function restoreGeneSets() { try { const value = JSON.parse(localStorage.getItem("genome-atlas-gene-sets") || "[]"); return Array.isArray(value) ? value.filter(set => set && Array.isArray(set.genes)).map(set => ({ id: String(set.id), name: String(set.name || "Gene set"), color: /^#[\da-f]{6}$/i.test(set.color) ? set.color : geneSetColors[0], visible: set.visible !== false, genes: [...new Set(set.genes.map(String))] })) : []; } catch { return []; } }
const compactLayout = matchMedia("(max-width: 1050px)");
const storedOrientation = localStorage.getItem("genome-atlas-orientation");
const initialOrientation = storedOrientation || (compactLayout.matches ? "orthogonal" : "adaptive");
const touchSelect = document.querySelector("#setting-touch-select");

orientationEl.value = initialOrientation;
const savedDrawerHeight = Number(loadAtlasSetting("drawer-height", 0));
const storedLayer = localStorage.getItem("genome-atlas-layer");
const state = { data: null, genesByChr: new Map(), genesById: new Map(), bandByChr: new Map(), density: new Map(), gc: new Map(), gcAggregates: new Map(), gcWindowCache: new Map(), gcWindow: null, gcRequestKey: "", featuresByChr: new Map(), featureTileCache: new Map(), featuresLoading: new Set(), featuresLoaded: new Set(), featureWindowVersion: new Map(), transcriptFeaturesByChr: new Map(), transcriptCatalog: new Map(), transcriptCatalogLoaded: new Set(), transcriptCatalogLoading: new Map(), transcriptRenderCache: new Map(), canonicalTranscriptByGene: new Map(), expandedTranscriptAccessions: new Map(), pinnedGeneAnnotation: null, architectureWantedTiles: new Set(), spliceGraphStates: [], userSelectedTranscript: false, genePrefix: new WeakMap(), featurePrefix: new WeakMap(), geneExonModels: new Map(), cdsCoordinateMaps: new Map(), transcriptOrderByGene: new Map(), manifest: null, providers: null, sequenceReader: null, currentSequence: null, sequenceTiles: new Map(), sequenceTileLoading: new Map(), sequenceCacheEpoch: 0, sequenceDirection: 1, lastSequenceCenter: null, lastSequenceChr: null, sequenceSelection: null, sequencePropertiesRequest: 0, activeEndpoint: null, magnifierToken: 0, magnifierCenter: null, drawerOpen: false, drawerGene: null, drawerHeight: savedDrawerHeight >= 160 ? savedDrawerHeight : 0, drawerTab: ["overview", "isoforms", "protein", "expression", "regulation", "sequence"].includes(loadAtlasSetting("drawer-tab", "overview")) ? loadAtlasSetting("drawer-tab", "overview") : "overview", snapEnabled: loadAtlasSetting("snap", "true") !== "false", spliceFlank: 6, spliceMode: ["all", "selected", "off"].includes(loadAtlasSetting("splice-mode", "all")) ? loadAtlasSetting("splice-mode", "all") : "all", spliceSpacing: [8, 14, 18].includes(Number(loadAtlasSetting("splice-spacing", "14"))) ? Number(loadAtlasSetting("splice-spacing", "14")) : 14, spliceLabels: loadAtlasSetting("splice-labels", "true") !== "false", featureLabels: loadAtlasSetting("feature-labels", "true") !== "false", intronHitboxDebug: false, architectureGeometryDebug: new URLSearchParams(location.search).get("debugArchitecture") === "1", annotationRenderLevel: 0, architectureEligibility: new Map(), focus: null, view: null, viewpoint: "genome", zoom: 1, overviewScale: 1, overviewX: 0, overviewY: 0, locked: false, orientationAnimating: false, spaceHeld: false, layer: ["cytobands", "gene-density", "protein-density", "gc-content"].includes(storedLayer) ? storedLayer : "cytobands", frameMode: loadAtlasSetting("six-frames", "false") === "true" ? "six" : "off", viewMode: "map", layout: [], geneLabelHits: [], unifiedFeatureHits: [], geneSpanHits: [], drag: null, selected: null, selectedFeature: null, selectedTranscript: null, hoveredHit: null, hoveredFeature: null, transcriptCache: new Map(), transcriptLoading: new Set(), lastSearch: 0, orientationPreference: initialOrientation, geneSets: restoreGeneSets(), activeGeneSet: null, annotations: restoreAnnotations(), annotationHits: [], sequencePanelOpen: false, annotationDraft: null, miniDrag: null, spatialRequest: 0, nearbyRequest: 0, nucleusGene: null, navigationRequest: 0, tracks: [], trackPanelHeight: 260, trackPanelOpen: false };
if (spliceModeEl) spliceModeEl.value = state.spliceMode;
if (spliceSpacingEl) spliceSpacingEl.value = String(state.spliceSpacing);
if (spliceLabelsEl) spliceLabelsEl.checked = state.spliceLabels;
if (featureLabelsEl) featureLabelsEl.checked = state.featureLabels;
if (snapSettingEl) snapSettingEl.checked = state.snapEnabled;
if (layerEl) layerEl.value = state.layer;

const hiddenDiagnosticLayers = new Set();
window.genomeAtlas = Object.freeze({
  setDiagnosticLayer(layer, visible) {
    if (!["gene-positions", "leaders", "architecture", "transcripts", "selection", "sequence"].includes(layer)) return;
    if (visible) hiddenDiagnosticLayers.delete(layer);
    else hiddenDiagnosticLayers.add(layer);
    scheduleDraw();
  },
  getProvider(id) { return state.providers?.get(id) || null; },
  clearSequenceTileCache(includeSourceReader = false) { state.sequenceCacheEpoch++; state.sequenceTiles.clear(); state.sequenceTileLoading.clear(); state.sequenceTileErrors?.clear(); state.currentSequence = null; if (includeSourceReader) { state.sequenceReader?.cache?.clear(); splitCodonCatalog.clear(); } scheduleDraw(); },
  getTranscriptFeatures(id) { return transcriptFeatures(state.focus?.name, id).map(feature => [...feature]); },
    getState() {
    const bounds = state.view?.visibleBounds(), angle = state.view?.angle ?? Math.PI / 2;
    const coverage = state.currentSequence?.loaded || new Uint8Array();
    return Object.freeze({ assembly: state.data?.assembly || null, assemblyName: "T2T-CHM13v2.0", coordinateSystem: state.data?.coordinateSystem || "0-based half-open", chromosome: state.focus?.name || null, chromosomeLength: state.focus?.length || null, visibleInterval: bounds && state.focus ? { chromosome: state.focus.name, start: Math.max(0, Math.floor(bounds.minX)), end: Math.min(state.focus.length, Math.ceil(bounds.maxX)) } : null, pixelsPerBase: state.view?.scale || null, zoomLevel: state.view?.zoomLevel || 1, cameraCenterX: state.view?.centerX ?? null, cameraCenterY: state.view?.centerY ?? null, transcriptLanes: isoformTrack.lanes(), molecularBaselineY: state.view && state.focus ? state.view.worldToScreen({ x: state.view.centerX, y: 0 }).y : null, axisShift: state.view?.axisShift || 0, renderMs: state.lastMapDrawMs || 0, trackDrawMs: state.lastTrackDrawMs || 0, renderPhases: state.lastDrawPhases || null, sequenceTiles: state.sequenceTiles.size, pendingSequenceTiles: state.sequenceTileLoading.size, sequenceCoverage: coverage.length ? coverage.reduce((sum, value) => sum + value, 0) / coverage.length : 0, karyotypeIdeogramHeight: state.layout.length ? Math.max(...state.layout.map(item => item.h)) : 0, palette: paletteName, dnaPalette: paletteName, aminoPalette: aminoPaletteName, selectedGene: state.selected ? { symbol: state.selected[4], id: state.selected[5], chromosome: state.selected[0], start: state.selected[1], end: state.selected[2] } : null, selectedTranscript: state.selectedTranscript, drawerOpen: state.drawerOpen, drawerGene: state.drawerGene?.[4] || null, drawerTab: state.drawerTab, drawerHeight: state.drawerHeight, defaultTranscript: state.selected ? state.canonicalTranscriptByGene.get(`${state.selected[0]}:${state.selected[5]}`) || null : null, transcriptRows: [...(state.renderedTranscriptOrder || [])], selectionBandHeight: state.lastSequenceSelectionBandHeight ?? null, unifiedHitCount: state.unifiedFeatureHits?.length || 0, architectureGeometryDebug: state.architectureGeometryDebug, annotationRenderLevel: state.annotationRenderLevel, selectedFeature: state.selectedFeature ? { kind: state.selectedFeature[0], start: state.selectedFeature[1], end: state.selectedFeature[2], hasJunction: Boolean(state.selectedFeature.spliceJunction), transcript: state.selectedFeature[4] } : null, hoveredFeature: state.hoveredFeature ? { kind: state.hoveredFeature[0], start: state.hoveredFeature[1], end: state.hoveredFeature[2], label: state.hoveredFeature[5] } : null, spliceGraphs: state.spliceGraphStates.map(({ junctionPaths, ...graph }) => ({ ...graph, renderedPaths: junctionPaths?.length || 0 })), architectureCandidates: state.lastArchitectureCandidates || [], architectureRendered: state.lastArchitectureRendered || [], spliceMode: state.spliceMode, spliceSpacing: state.spliceSpacing, frameMode: state.frameMode, selectedInterval: state.sequenceSelection ? { ...state.sequenceSelection } : null, viewpoint: state.viewpoint, orientation: Math.abs(angle) < .15 ? "horizontal" : Math.abs(angle) > 1.35 ? "vertical" : "diagonal", orientationPreference: state.orientationPreference, layer: state.layer, geneSets: state.geneSets.map(set => ({ id: set.id, name: set.name, color: set.color, visible: set.visible !== false, genes: [...set.genes] })) });
  },
  getNucleus() {
    if (!nucleusRenderer) return null;
    const camera = nucleusRenderer.cameraState || {};
    return { zoom: Math.round((camera.zoom || 0) * 100) / 100, target: (camera.target || []).map(v => Math.round(v * 1000) / 1000), isolated: camera.isolated || null,
      backend: nucleusRenderer.backend, colorMode: nucleusRenderer.colorMode, gcDebug: nucleusRenderer.gcDebug, paths: nucleusRenderer.geneTracePaths, region: nucleusRenderer.selectedRegion || null, renderMs: camera.renderMs };
  },
  getTrackCoverage() {
    const bounds = state.view?.visibleBounds();
    return state.tracks.map(track => ({ label: track.label, records: track.cache?.records?.length ?? null, note: track.cache?.note || "",
      from: track.cache?.from ?? null, to: track.cache?.to ?? null, partial: Boolean(track.cache?.partial),
      covers: bounds && track.cache?.records ? (track.cache.from ?? -Infinity) <= bounds.minX && (track.cache.to ?? Infinity) >= bounds.maxX : null,
      waiting: Boolean(track.want && trackPending.has(track.want)), maxWindow: track.maxWindow ?? null }));
  },
  getTrackRecords(key) { const track = state.tracks.find(item => item.key === key || item.id === key); return track ? (track.source === "file" ? track.byChrom.get(state.focus?.name) || [] : track.cache?.records || []).slice(0, 400) : null; },
  getTrackState() { return Object.freeze({ open: state.trackPanelOpen, height: state.trackPanelHeight, tracks: state.tracks.map(track => ({ id: track.id, label: track.label, kind: track.kind, source: track.source || "ucsc", records: track.source === "file" ? track.count : track.cache?.records?.length ?? null, note: track.cache?.note || "" })) }); },
  getSpliceAnnotation(symbol) {
    const gene = state.genesById.get(String(symbol).toLowerCase());
    if (!gene) return null;
    const model = geneExonModel(gene[0], gene[5], state.featuresByChr.get(gene[0]) || []);
    if (!model.complete) return null;
    return {
      chromosome: gene[0], strand: model.strand,
      sites: model.sequenceSpliceSites.map(site => ({ ...site, accessions: [...site.accessions],
        junctions: site.junctions.map(j => ({ ...j, transcripts: [...j.transcripts] })) })),
      junctions: [...model.introns.values()].map(j => ({ start: j.start, end: j.end, donor: j.donor.edge,
        acceptor: j.acceptor.edge, transcripts: [...j.transcripts], excludedExons: j.excludedExons, graph: model.junctions.includes(j) })),
    };
  },
  getSpliceGraphState() { return Object.freeze(state.spliceGraphStates.map(graph => Object.freeze({ ...graph }))); },
  getProteinResidueHits(frame) {
    if (frame === "alternate") return state.alternateProteinTracks.flatMap(track => track.hits.map(hit => ({ aa: hit.aa, amino: track.assembled.protein[hit.aa],
      transcript: track.transcript[4], position: hitProteinPosition(hit), point: hit.box ? { x: (hit.box.left + hit.box.right) / 2, y: (hit.box.top + hit.box.bottom) / 2 } :
        { x: track.origin.x + track.normal.y * (hit.left + hit.right) / 2 + track.normal.x * (hit.top + hit.bottom) / 2, y: track.origin.y - track.normal.x * (hit.left + hit.right) / 2 + track.normal.y * (hit.top + hit.bottom) / 2 } })));
    const track = frame ? state.sequenceGrid?.frames.find(row => row.frame === frame) : state.proteinTrack;
    return track ? track.hits.map(hit => {
      const along = (hit.left + hit.right) / 2, across = (hit.top + hit.bottom) / 2;
      return { aa: hit.aa ?? hit.residue,
        amino: hit.option?.amino || hit.sequence || track.assembled?.protein[hit.aa],
        box: { ...hit.box }, position: hitProteinPosition(hit), split: Boolean(hit.option),
        point: { x: track.origin.x + track.normal.y * along + track.normal.x * across,
          y: track.origin.y - track.normal.x * along + track.normal.y * across } };
    }) : [];
  },
  getJunctionCodonHits() {
    return (state.proteinTrack?.hits || []).filter(hit => hit.option).map(({ box, option }) => ({
      box: { ...box }, center: option.center, codon: [...option.codon], amino: option.amino, sequence: option.sequence,
      junctions: option.junctions.map(junction => ({ ...junction })), partners: [...option.partners],
      transcripts: [...option.support.keys()],
      variants: option.variants.map(variant => ({
        codon: [...variant.codon], sequence: variant.sequence, transcripts: [...variant.support.keys()],
      })),
    }));
  },
  getUnifiedFeatureHits() { return Object.freeze((state.unifiedFeatureHits || []).map(hit => Object.freeze({ left: hit.left, right: hit.right, top: hit.top, bottom: hit.bottom, segment: hit.segment ? hit.segment.map(point => ({ x: point.x, y: point.y })) : null, path: hit.path ? hit.path.map(point => ({ x: point.x, y: point.y })) : null, combinedExonId: hit.feature.combinedExonId || null, tolerance: hit.tolerance || null, halfHeight: hit.halfHeight || null, retained: Boolean(hit.retained), feature: Object.freeze([...hit.feature]) }))); },
  setIntronHitboxDebug(enabled = true) { state.intronHitboxDebug = Boolean(enabled); scheduleDraw(); return state.intronHitboxDebug; },
  setArchitectureGeometryDebug(enabled = true) { state.architectureGeometryDebug = Boolean(enabled); scheduleDraw(); return state.architectureGeometryDebug; },
  getGeneSpanHits() { return Object.freeze((state.geneSpanHits || []).map(hit => Object.freeze({ a: { ...hit.a }, b: { ...hit.b }, gene: hit.gene[4], start: hit.gene[1], end: hit.gene[2], tolerance: hit.tolerance || 0 }))); },
  setGeneLabelHitboxDebug(enabled = true) { state.geneLabelHitboxDebug = Boolean(enabled); scheduleDraw(); },
  getGeneLabelHits() { return Object.freeze((state.geneLabelHits || []).map(hit => Object.freeze({ gene: hit.gene[4], id: hit.gene[5], side: hit.textSide, column: hit.column, left: hit.left, right: hit.right, top: hit.top, bottom: hit.bottom }))); },
  hitTest(screen) { const hit = featureAt(screen); return isDetailFeature(hit) ? [...hit] : hit?.featureChooser ? { featureChooser: hit.featureChooser.map(feature => [...feature]) } : hit?.geneSpan ? { geneSpan: hit.gene[4], ...(hit.locusLabel ? { locusLabel: true } : {}) } : hit?.[4] ? { gene: hit[4] } : null; },
  getNucleusState() { return Object.freeze({ metadata: nucleusRenderer?.metadata || null, selectedRegion: nucleusRenderer?.selectedRegion || null, mappedBeads: nucleusRenderer?.mappedBeads || 0, camera: nucleusRenderer?.cameraState || null, chromosomes: nucleusRenderer?.chromosomes || [], backend: nucleusRenderer?.backend || null }); },
  findSpatialNeighbors(chromosome, start, end, radiusFraction = 0.05, limit = 24) { return nucleusRenderer?.spatialNeighbors(chromosome, start, end, radiusFraction, limit) || []; },
});
let cameraAnimation = 0;
function cancelCameraAnimation() { if (cameraAnimation) cancelAnimationFrame(cameraAnimation); cameraAnimation = 0; if (state.orientationAnimating) { state.orientationAnimating = false; if (!state.locked) state.view?.setOrientationLock(null); } }
function animateOrientation(target, locked = false) {
  if (!state.view) return;
  cancelCameraAnimation(); const from = state.view.angle, duration = reducedMotion() ? 0 : 260, start = performance.now();
  state.view.setOrientationLock(from); state.locked = locked; state.orientationAnimating = !locked;
  const frame = now => {
    const t = duration ? clamp((now - start) / duration, 0, 1) : 1, eased = t * t * (3 - 2 * t);
    state.view?.setOrientationLock(from + (target - from) * eased); draw();
    if (t < 1) cameraAnimation = requestAnimationFrame(frame);
    else { cameraAnimation = 0; state.orientationAnimating = false; if (!locked) state.view?.setOrientationLock(null); else state.view?.setOrientationLock(target); draw(); }
  };
  cameraAnimation = requestAnimationFrame(frame);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const MAX_BASE_PIXELS = 22;
const isDetailFeature = item => ["t", "e", "i", "u", "c", "s", "z"].includes(item?.[0]);
const fmt = n => `${(n / 1e6).toFixed(1)} Mb`;
const geneSide = strand => strand === "+" ? -1 : 1;
function classifyGeneBiotype(raw = "") {
  const value = String(raw).toLowerCase().replaceAll("_", "-").replaceAll(" ", "-");
  if (value === "protein-coding" || value.includes("protein-coding")) return "protein-coding";
  if (value.includes("pseudogene")) return "pseudogene";
  if (value.includes("mirna") || value.includes("micro-rna")) return "microRNA";
  if (value.includes("trna") || value.includes("transfer-rna")) return "tRNA";
  if (value.includes("rrna") || value.includes("ribosomal-rna")) return "rRNA";
  if (value.includes("snorna") || value.includes("small-nucleolar")) return "snoRNA";
  if (value.includes("snrna") || value.includes("small-nuclear")) return "snRNA";
  if (value.includes("lncrna") || value.includes("long-non-coding") || value.includes("long-noncoding") || value.includes("lincrna") || value.includes("antisense")) return "long noncoding RNA";
  if (value.includes("non-coding") || value.includes("noncoding") || value === "ncrna") return "other noncoding RNA";
  return "unclassified";
}
const geneBiotypeLabel = gene => ({ "protein-coding": "Protein-coding", "long noncoding RNA": "Long noncoding RNA", microRNA: "MicroRNA", tRNA: "tRNA", rRNA: "rRNA", snRNA: "snRNA", snoRNA: "snoRNA", "other noncoding RNA": "Other noncoding RNA", pseudogene: "Pseudogene", unclassified: "Unclassified" })[classifyGeneBiotype(gene[6])];
const geneColor = gene => ({ "protein-coding": "#70d8bd", "long noncoding RNA": "#b88be2", microRNA: "#78afe5", tRNA: "#78afe5", rRNA: "#78afe5", snRNA: "#78afe5", snoRNA: "#78afe5", "other noncoding RNA": "#78afe5", pseudogene: "#7f8a96", unclassified: "#aeb8bf" })[classifyGeneBiotype(gene[6])];
function geneSetColorsFor(gene) { return state.geneSets.filter(set => set.visible !== false && set.genes.includes(String(gene[5]))).map(set => set.color); }
function geneSetColor(gene) { return geneSetColorsFor(gene)[0] || null; }
function biotypeCounts(genes) { const counts = new Map(); for (const gene of genes) { const type = geneBiotypeLabel(gene); counts.set(type, (counts.get(type) || 0) + 1); } return counts; }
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
  for (const gene of data.genes) { state.genesByChr.get(gene[0])?.push(gene); state.genesById.set(String(gene[5]).toLowerCase(), gene); state.genesById.set(String(gene[4]).toLowerCase(), gene); }
  for (const band of data.cytobands || []) state.bandByChr.get(band[0])?.push(band);
  restoreEnsemblIsoforms();
  for (const genes of state.genesByChr.values()) { genes.sort((a, b) => a[1] - b[1]); let maxEnd = 0; state.genePrefix.set(genes, genes.map(g => (maxEnd = Math.max(maxEnd, g[2])))); }
  stateEl.textContent = ""; overviewKey = "";
  state.providers = createProviderRegistry({ manifest: { assembly: data.assembly, assemblyName: "T2T-CHM13v2.0", annotation: data.annotation, source: "NCBI RefSeq", coordinateSystem: data.coordinateSystem }, localGenes: query => state.genesById.get(query.toLowerCase()) || null, localSequence: (chr, start, end) => state.sequenceReader.fetchSequence(chr, start, end) });
  renderGeneSets();
  showLegend();
  draw();
}
function overviewRects(width, height) {
  const cols = width < 520 ? 3 : width < 820 ? 4 : width < 1180 ? 6 : 8;
  const rows = Math.ceil(state.data.chromosomes.length / cols), top = 78, bottom = 28, cellW = width / cols, cellH = (height - top - bottom) / rows;
  const maxLength = Math.max(...state.data.chromosomes.map(c => c.length)), result = [];
  state.data.chromosomes.forEach((chr, i) => {
    const col = i % cols, row = Math.floor(i / cols), cx = col * cellW + cellW / 2;
    const maxH = Math.min(cellH * 0.91, (height - top - bottom) * 0.285), chrH = maxH * chr.length / maxLength;
    const y = top + row * cellH + (cellH - chrH) / 2;
    result.push({ chr, genes: state.genesByChr.get(chr.name) || [], bands: state.bandByChr.get(chr.name) || [],
      x: cx, y, w: clamp(cellW * .16, 18, 34), h: chrH, cellX: col * cellW, cellY: row * cellH, cellW, cellH });
  });
  return result;
}
function constrainOverview() {
  if (state.overviewScale <= 1.0001 || !state.layout.length) { state.overviewScale = Math.max(1, state.overviewScale); state.overviewX = 0; state.overviewY = 0; return; }
  const { width, height } = canvasSize(), margin = 48;
  const minX = Math.min(...state.layout.map(item => item.cellX)), maxX = Math.max(...state.layout.map(item => item.cellX + item.cellW));
  const minY = Math.min(...state.layout.map(item => item.cellY)), maxY = Math.max(...state.layout.map(item => item.cellY + item.cellH));
  const scale = state.overviewScale;
  const minOffsetX = margin - width / 2 - (maxX - width / 2) * scale;
  const maxOffsetX = width - margin - width / 2 - (minX - width / 2) * scale;
  const minOffsetY = margin - height / 2 - (maxY - height / 2) * scale;
  const maxOffsetY = height - margin - height / 2 - (minY - height / 2) * scale;
  state.overviewX = clamp(state.overviewX, minOffsetX, maxOffsetX);
  state.overviewY = clamp(state.overviewY, minOffsetY, maxOffsetY);
}
function zoomOverviewAt(screen, factor) {
  const { width, height } = canvasSize(), oldScale = state.overviewScale, nextScale = clamp(oldScale * factor, 1, 4);
  if (nextScale === oldScale) return;
  const anchorX = width / 2 + (screen.x - width / 2 - state.overviewX) / oldScale;
  const anchorY = height / 2 + (screen.y - height / 2 - state.overviewY) / oldScale;
  state.overviewScale = nextScale;
  state.overviewX = screen.x - width / 2 - (anchorX - width / 2) * nextScale;
  state.overviewY = screen.y - height / 2 - (anchorY - height / 2) * nextScale;
  constrainOverview();
}
function syncViewpointFromCamera() {
  if (!state.focus || !state.view) { state.viewpoint = "genome"; return; }
  const span = state.view.visibleBounds().maxX - state.view.visibleBounds().minX;
  const neighborhoodLimit = state.viewpoint === "chromosome" ? 8_000_000 : 10_000_000;
  const geneSpan = state.selected ? state.selected[2] - state.selected[1] : Infinity;
  const next = span <= 2500 ? "sequence" : span >= neighborhoodLimit ? "chromosome" :
    span <= 150_000 || (state.selected?.[0] === state.focus.name && span <= geneSpan * 1.7)
      ? "transcripts" : "neighborhood";
  if (state.viewpoint !== next) { state.viewpoint = next; showLegend(); }
}
function densityFor(chr, codingOnly = false) {
  const key = codingOnly ? `${chr.name}:coding` : chr.name;
  let bins = state.density.get(key);
  if (bins) return bins;
  const step = 1e6, count = Math.ceil(chr.length / step), values = new Uint16Array(count);
  for (const gene of state.genesByChr.get(chr.name) || []) if (!codingOnly || classifyGeneBiotype(gene[6]) === "protein-coding") {
    const first = Math.max(0, Math.floor(gene[1] / step)), last = Math.min(count - 1, Math.floor(Math.max(gene[1], gene[2] - 1) / step));
    for (let i = first; i <= last; i++) values[i]++;
  }
  bins = { step, values }; state.density.set(key, bins); return bins;
}
const gcStops = [[67, 133, 255], [176, 181, 188], [240, 77, 82]];
const gcGradient = "linear-gradient(90deg,#4385FF,#B0B5BC,#F04D52)";
const unknownBaseColor = () => themeName === "light" ? "#52616c" : "#aeb9bf";
const lightAtlasDNA = { A: "#1558C2", T: "#087453", G: "#B62135", C: "#806000" };
const dnaColor = base => (paletteName === "atlas" && themeName === "light" ? lightAtlasDNA : bioColors.dna)[base] || unknownBaseColor();
let renderedSequenceMode = "none";
let renderedComposition = null;
const gcColors = Array.from({ length: 1001 }, (_, index) => {
  const position = index / 500, segment = position < 1 ? 0 : 1;
  const fraction = position - segment;
  return `rgb(${gcStops[segment].map((channel, i) => Math.round(channel + (gcStops[segment + 1][i] - channel) * fraction)).join(" ")})`;
});
function gcColor(percent) {
  return Number.isFinite(percent) ? gcColors[Math.round(clamp(percent, 0, 100) * 10)] : unknownBaseColor();
}
function gcForDisplay(chr, step) {
  const source = state.gc.get(chr.name); if (!source) return [];
  const key = `${chr.name}:${step}`; if (state.gcAggregates.has(key)) return state.gcAggregates.get(key);
  const bins = Array.from({ length: Math.ceil(chr.length / step) }, (_, i) => ({ start: i * step, end: Math.min(chr.length, (i + 1) * step), gcBases: 0, canonicalBases: 0 }));
  for (const item of source) {
    const first = Math.floor(item.start / step), last = Math.min(bins.length - 1, Math.floor(Math.max(item.start, item.end - 1) / step));
    for (let i = first; i <= last; i++) { bins[i].gcBases += item.gcBases; bins[i].canonicalBases += item.canonicalBases; }
  }
  state.gcAggregates.set(key, bins); return bins;
}
function gcStepForRange(range) { return range > 50_000_000 ? 1_000_000 : range > 10_000_000 ? 100_000 : range > 1_000_000 ? 10_000 : range > 250_000 ? 1_000 : 100; }
function requestFineGC(chr, lo, hi, step) {
  if (!state.sequenceReader || hi <= lo) return;
  const start = Math.max(0, Math.floor(lo / step) * step), end = Math.min(chr.length, Math.ceil(hi / step) * step);
  if (end - start > 10_000_000) return;
  const key = `${chr.name}:${start}:${end}:${step}`;
  if (state.gcWindowCache.has(key)) { state.gcWindow = { key, chr: chr.name, start, end, step, bins: state.gcWindowCache.get(key) }; return; }
  if (state.gcRequestKey === key) return;
  state.gcRequestKey = key;
  state.sequenceReader.fetchSequence(chr.name, start, end).then(sequence => {
    const bins = [];
    for (let offset = 0; offset < sequence.length; offset += step) {
      const piece = sequence.slice(offset, offset + step); let gc = 0, canonical = 0;
      for (let i = 0; i < piece.length; i++) { const base = piece.charCodeAt(i); if (base === 71 || base === 67) { gc++; canonical++; } else if (base === 65 || base === 84) canonical++; }
      bins.push({ start: start + offset, end: start + offset + piece.length, gcBases: gc, canonicalBases: canonical });
    }
    state.gcWindowCache.set(key, bins); if (state.gcWindowCache.size > 24) state.gcWindowCache.delete(state.gcWindowCache.keys().next().value);
    if (state.gcRequestKey === key && state.focus?.name === chr.name) { state.gcWindow = { key, chr: chr.name, start, end, step, bins }; draw(); }
  }).catch(error => console.info("Viewport GC window unavailable", error));
}
const densityMaxima = new Map();
function globalDensityMax(codingOnly = false) {
  const key = codingOnly ? "coding" : "all";
  if (densityMaxima.has(key)) return densityMaxima.get(key);
  let maximum = 1;
  for (const chr of state.data.chromosomes) for (const value of densityFor(chr, codingOnly).values) maximum = Math.max(maximum, value);
  densityMaxima.set(key, maximum); return maximum;
}
const legendPreference = document.querySelector("#setting-show-legend");
legendPreference.checked = loadAtlasSetting("show-legend", "true") !== "false";
legendPreference.onchange = () => {
  saveAtlasSetting("show-legend", String(legendPreference.checked));
  showLegend();
};
const gridPreference = document.querySelector("#setting-show-grid");
gridPreference.checked = loadAtlasSetting("show-grid", "false") === "true";
gridPreference.onchange = () => {
  saveAtlasSetting("show-grid", String(gridPreference.checked));
  scheduleDraw();
};
const framesControl = document.querySelector("#setting-six-frames");
framesControl.checked = state.frameMode === "six";
framesControl.onchange = () => {
  state.frameMode = framesControl.checked ? "six" : "off";
  saveAtlasSetting("six-frames", framesControl.checked);
  draw();
};
const legendArchitecture = new Set();
let drewAminoAcids = false;
let legendKey = "";
function showLegend() {
  if (framesControl.checked !== (state.frameMode === "six")) framesControl.checked = state.frameMode === "six";
  if (!legendPreference.checked || state.viewMode === "nucleus") {
    legendEl.hidden = true;
    return;
  }
  const axisMode = state.focus && renderedSequenceMode !== "none" ? renderedSequenceMode : state.layer;
  const bounds = state.focus && state.view?.visibleBounds(), inView = (start, end) => !bounds || start < bounds.maxX && end > bounds.minX;
  const centromere = !state.focus || (state.bandByChr.get(state.focus.name) || []).some(band => band[4] === "acen" && inView(band[1], band[2]));
  const selected = Boolean(state.sequenceSelection && state.focus && state.sequenceSelection.chr === state.focus.name && selectionPaintIntervals(state.sequenceSelection).some(({ start, end }) => inView(start, end)));
  const window = state.currentSequence, from = window && bounds ? Math.max(0, Math.floor(bounds.minX) - window.start) : 0;
  const visibleBases = (axisMode === "bases" || axisMode === "letters") && window ? window.sequence.slice(from, Math.ceil(bounds.maxX) - window.start) : "";
  // Both strands are drawn, so a base also brings its partner.
  const bases = [["A", "T"], ["T", "A"], ["G", "C"], ["C", "G"], ["N", "N"]].filter(([base, partner]) => visibleBases.includes(base) || visibleBases.includes(partner)).map(([base]) => base);
  const aminoClasses = drewAminoAcids ? [["K", "Basic", "KRH"], ["D", "Acidic", "DE"], ["S", "Polar", "STNQ"], ["A", "Aliphatic", "AVLIM"], ["F", "Aromatic", "FYW"], ["G", "Special", "GPC"], ["*", "Stop", "*"]]
    .filter(([, , members]) => [...members].some(amino => aminoAcidsDrawn.has(amino))) : [];
  const architecture = [...legendArchitecture].sort().join(",");
  const key = [axisMode, architecture, centromere, bases.join(""), aminoClasses.map(([amino]) => amino).join(""), themeName, paletteName, aminoPaletteName, transcriptPalette, Object.values(transcriptColors).join(","), selected, Boolean(state.focus)].join("|");
  if (key !== legendKey) {
    legendKey = key;
    const row = (label, color) => `<li><i aria-hidden="true" style="background:${color}"></i>${label}</li>`;
    const section = (title, rows) => rows ? `<section><h3>${title}</h3><ul>${rows}</ul></section>` : "";
    const gc = `<section><h3>GC composition</h3><div class="legend-ramp" style="background:${gcGradient}"></div><div class="legend-scale"><span>0%</span><span>50%</span><span>100%</span></div></section>`;
    const items = [];
    if (axisMode === "composition" || axisMode === "gc-content") items.push(gc);
    if (axisMode === "cytobands") items.push(section("Chromosome", row("Cytobands", palette.gneg) + (centromere ? row("Centromere", palette.acen) : "")));
    if (legendArchitecture.has("pseudogene")) items.push(section("Gene types", `<li><svg width="25" height="16" viewBox="0 0 25 16" aria-hidden="true"><path d="M2 8H23" fill="none" stroke="#7f8a96" stroke-width="1.5" stroke-dasharray="3 2"/></svg>Pseudogene</li>`));
    if (axisMode === "gene-density" || axisMode === "protein-density") {
      const label = axisMode === "protein-density" ? "Coding gene density" : "Gene density";
      items.push(section(label, row("Low", state.focus ? "rgb(26 70 70)" : "rgb(24 66 69)") +
        row("High", state.focus ? "rgb(26 210 190)" : "rgb(79 211 181)")));
    }
    if (axisMode === "bases" || axisMode === "letters") {
      items.push(section("DNA", [["A", "Adenine"], ["T", "Thymine"], ["G", "Guanine"], ["C", "Cytosine"], ["N", "Unknown base"]]
        .filter(([base]) => bases.includes(base)).map(([base, name]) => row(`${base} · ${name}`, dnaColor(base))).join("")));
    }
    const diagram = (kind, label) => `<li><svg width="25" height="16" viewBox="0 0 25 16" aria-hidden="true">${transcriptGlyph(kind, { ...transcriptColors, selection: selectionBoundaryColor() })}</svg>${label}</li>`;
    const shown = [...transcriptFeaturesStyle, ["unknown", "Unspecified exon"]];
    const shapes = shown.filter(([kind]) => legendArchitecture.has(kind)).map(([kind, name]) => diagram(kind, name)).join("");
    const hasMixed = legendArchitecture.has("mixed");
    const mixedSwatch = `<svg width="25" height="16" viewBox="0 0 25 16" aria-hidden="true">
      <rect x="1" y="3" width="23" height="5" fill="${transcriptColors.coding}"/>
      <rect x="1.5" y="8.5" width="22" height="4" fill="${transcriptColors.noncoding}${noncodingFillAlpha}" stroke="${transcriptColors.noncoding}"/>
    </svg>`;
    const mixedRow = hasMixed ? `<li>${mixedSwatch}Mixed annotation</li>` : "";
    const architectureSection = section("Transcript architecture", shapes + mixedRow + (selected ? diagram("selection", "Selection") : ""));
    items.push(hasMixed ? architectureSection.replace("</section>", "<small>Stacked colors show different functional identities across annotated transcripts.</small></section>") : architectureSection);
    if (legendArchitecture.has("split-codon")) items.push(section("Translation", '<li><i style="border:1px solid #d6b568"> </i>Junction-spanning codon</li>'));
    if (aminoClasses.length) items.push(section("Amino acids", aminoClasses.map(([base, label]) => row(label, aminoAcidColor(base))).join("")));
    legendEl.innerHTML = items.join("");
  }
  legendEl.hidden = !legendEl.childElementCount;
  placeLegend();
}
// Isoform panels need the height, so beside them the legend is one line above the map. Panels start below it.
let legendBarHeight = 24;
function placeLegend() {
  const bar = isoformTrack.shown && !legendEl.hidden;
  legendEl.classList.toggle("legend-bar", bar);
  if (!bar) { legendEl.style.inset = ""; return; }
  const top = Math.max(canvas.getBoundingClientRect().top, toolbar.getBoundingClientRect().bottom) + 6;
  legendEl.style.inset = `${top}px 8px auto 8px`;
  const height = legendEl.offsetHeight;
  if (height && height !== legendBarHeight) { legendBarHeight = height; scheduleDraw(); }
}
const ideogramPaths = new Map();
function ideogramPath(item) {
  const { chr, w, h, bands } = item, acen = bands.filter(b => b[4] === "acen");
  const c0 = acen.length ? Math.min(...acen.map(b => b[1])) / chr.length * h : h * .48;
  const c1 = acen.length ? Math.max(...acen.map(b => b[2])) / chr.length * h : h * .52;
  const key = `${chr.name}:${w.toFixed(2)}:${h.toFixed(2)}:${c0.toFixed(2)}:${c1.toFixed(2)}`;
  if (ideogramPaths.has(key)) return ideogramPaths.get(key);
  const path = new Path2D(), half = w / 2, cap = Math.min(half, h * .08), center = w / 2;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const widthAt = y => {
    const taper = Math.max(smooth((c0 - y) / Math.max(1, half * 1.1)), smooth((y - c1) / Math.max(1, half * 1.1)));
    const waist = half * (.58 + .42 * taper);
    return Math.min(half, waist);
  };
  const samples = Math.max(18, Math.min(90, Math.ceil(h / 7))), right = [];
  for (let i = 0; i <= samples; i++) { const y = cap + (h - cap * 2) * i / samples; right.push([center + widthAt(y), y]); }
  path.moveTo(center, 0); path.quadraticCurveTo(center + cap, 0, right[0][0], cap);
  for (let i = 1; i < right.length; i++) { const [px, py] = right[i - 1], [x, y] = right[i], mx = (px + x) / 2, my = (py + y) / 2; path.quadraticCurveTo(px, py, mx, my); }
  path.quadraticCurveTo(center + cap, h, center, h); path.quadraticCurveTo(center - cap, h, w - right.at(-1)[0], right.at(-1)[1]);
  for (let i = right.length - 2; i >= 0; i--) { const [px, py] = right[i + 1], [rx, y] = right[i], x = w - rx; path.quadraticCurveTo(w - px, py, (w - px + x) / 2, (py + y) / 2); }
  path.quadraticCurveTo(center - cap, 0, center, 0); path.closePath();
  if (ideogramPaths.size > 256) ideogramPaths.delete(ideogramPaths.keys().next().value);
  ideogramPaths.set(key, path); return path;
}
function drawIdeogram(target, item, colorMode, compact = false) {
  const { chr, w, h } = item, bx = 0, by = 0, bands = item.bands;
  target.save(); target.translate(item.x - w / 2, item.y); target.clip(ideogramPath(item));
  if (colorMode === "cytobands") {
    for (const b of bands) {
      const yy = by + b[1] / chr.length * h, bh = Math.max(1, (b[2] - b[1]) / chr.length * h);
      target.fillStyle = palette[b[4]] || "#697680"; target.fillRect(bx, yy, w, bh + .4);
    }
  } else if (colorMode === "gene-density" || colorMode === "protein-density") {
    const d = densityFor(chr, colorMode === "protein-density"), max = globalDensityMax(colorMode === "protein-density");
    for (let i = 0; i < d.values.length; i++) {
      const t = d.values[i] / max; target.fillStyle = `rgb(${Math.round(24 + 55 * t)} ${Math.round(66 + 145 * t)} ${Math.round(69 + 112 * t)})`;
      target.fillRect(bx, by + i / d.values.length * h, w, Math.ceil(h / d.values.length));
    }
  } else if (colorMode === "gc-content" && state.gc.has(chr.name)) {
    const bins = gcForDisplay(chr, 1_000_000);
    for (const bin of bins) {
      const y0 = by + bin.start / chr.length * h, y1 = by + bin.end / chr.length * h;
      target.fillStyle = bin.canonicalBases ? gcColor(100 * bin.gcBases / bin.canonicalBases) : "#5e666c";
      target.fillRect(bx, y0, w, Math.max(1, y1 - y0 + .35));
    }
    for (const band of bands) if (band[4] === "acen") {
      const y0 = by + band[1] / chr.length * h, y1 = by + band[2] / chr.length * h;
      target.fillStyle = "#0b1119aa"; target.fillRect(bx, y0, w, Math.max(1, y1 - y0));
    }
  }
  target.restore();
}
function focusedIdeogramPath(chr, lo, hi, half, bands, gcMix = 0) {
  const a = worldPoint(lo), b = worldPoint(hi), lengthBp = Math.max(1, hi - lo), dx = b.x - a.x, dy = b.y - a.y;
  const axisLength = Math.hypot(dx, dy), ux = dx / (axisLength || 1), uy = dy / (axisLength || 1), nx = -uy, ny = ux;
  const acen = bands.filter(band => band[4] === "acen"), c0 = acen.length ? Math.min(...acen.map(band => band[1])) : chr.length * .48, c1 = acen.length ? Math.max(...acen.map(band => band[2])) : chr.length * .52;
  const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
  const widthAt = bp => { const distance = bp < c0 ? (c0 - bp) * axisLength / lengthBp : bp > c1 ? (bp - c1) * axisLength / lengthBp : 0; return half * (1 - .42 * (1 - gcMix) * (1 - smooth(distance / Math.max(1, half * 1.1)))); };
  const capStart = lo === 0 ? (1 - gcMix) * Math.min(lengthBp / 4, widthAt(lo) / state.view.scale) : 0;
  const capEnd = hi === chr.length ? (1 - gcMix) * Math.min(lengthBp / 4, widthAt(hi) / state.view.scale) : 0;
  const samples = Math.max(16, Math.min(240, Math.ceil(axisLength / 4))), left = [], right = [];
  for (let i = 0; i <= samples; i++) {
    const bp = lo + capStart + (lengthBp - capStart - capEnd) * i / samples, point = worldPoint(bp), width = widthAt(bp);
    left.push([point.x - nx * width, point.y - ny * width]); right.push([point.x + nx * width, point.y + ny * width]);
  }
  const path = new Path2D(), first = worldPoint(lo), last = worldPoint(hi);
  path.moveTo(right[0][0], right[0][1]);
  if (capStart) path.bezierCurveTo(first.x + nx * widthAt(lo), first.y + ny * widthAt(lo), first.x - nx * widthAt(lo), first.y - ny * widthAt(lo), left[0][0], left[0][1]); else path.lineTo(left[0][0], left[0][1]);
  for (let i = 1; i < left.length; i++) { const prev = left[i - 1], point = left[i]; path.quadraticCurveTo(prev[0], prev[1], (prev[0] + point[0]) / 2, (prev[1] + point[1]) / 2); }
  path.lineTo(left.at(-1)[0], left.at(-1)[1]);
  if (capEnd) path.bezierCurveTo(last.x - nx * widthAt(hi), last.y - ny * widthAt(hi), last.x + nx * widthAt(hi), last.y + ny * widthAt(hi), right.at(-1)[0], right.at(-1)[1]); else path.lineTo(right.at(-1)[0], right.at(-1)[1]);
  for (let i = right.length - 2; i >= 0; i--) { const prev = right[i + 1], point = right[i]; path.quadraticCurveTo(prev[0], prev[1], (prev[0] + point[0]) / 2, (prev[1] + point[1]) / 2); }
  path.lineTo(right[0][0], right[0][1]); path.closePath(); return path;
}
const armLabelColor = () => themeName === "light" ? "#394b58" : "#b9c7d1";
function chromosomeArmMidpoint(bands, arm) {
  const first = bands.find(band => band[3]?.startsWith(arm));
  const last = bands.findLast(band => band[3]?.startsWith(arm));
  return first ? (first[1] + last[2]) / 2 : null;
}
function drawOverview(alpha = 1) {
  if (alpha <= 0.001) return;
  const { width, height } = canvasSize();
  const dpr = Math.min(devicePixelRatio || 1, 2), key = `${width}x${height}@${dpr}:${themeName}:${state.layer}:${state.gc.size}:${state.focus?.name || ""}`;
  if (overviewKey !== key) {
    overviewKey = key; overviewCanvas.width = Math.round(width * dpr); overviewCanvas.height = Math.round(height * dpr);
    const target = overviewCanvas.getContext("2d"); target.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rects = overviewRects(width, height); state.layout = rects;
    for (const item of rects) {
      const { chr, x, y, w, h } = item;
      if (state.focus?.name === chr.name) continue;
      target.fillStyle = themeName === "light" ? "#34444d" : "#c5cdd3"; target.font = "600 11px system-ui"; target.textAlign = "center"; target.textBaseline = "alphabetic";
      target.fillText(`chr${chr.name}`, x, y - 8); drawIdeogram(target, item, state.layer, true);
      target.fillStyle = themeName === "light" ? "#56666f" : "#8b98a1"; target.font = "9px system-ui"; target.fillText(fmt(chr.length), x, y + h + 13);
      target.save();
      target.fillStyle = armLabelColor();
      target.font = "600 9px system-ui";
      target.textAlign = "right"; target.textBaseline = "middle";
      for (const arm of ["p", "q"]) {
        const midpoint = chromosomeArmMidpoint(item.bands, arm);
        if (midpoint != null) target.fillText(arm, x - w / 2 - 5, y + midpoint / chr.length * h);
      }
      target.restore();
    }
  }
  constrainOverview();
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.translate(width / 2 + state.overviewX, height / 2 + state.overviewY); ctx.scale(state.overviewScale, state.overviewScale); ctx.translate(-width / 2, -height / 2);
  ctx.drawImage(overviewCanvas, 0, 0, overviewCanvas.width, overviewCanvas.height, 0, 0, width, height);
  const hovered = state.layout.find(item => item.chr.name === state.hoveredChromosome);
  if (hovered && !state.focus) {
    ctx.strokeStyle = "#8df1d2"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(hovered.x - hovered.w / 2 - 3, hovered.y - 3, hovered.w + 6, hovered.h + 6, hovered.w / 2 + 3); ctx.stroke();
  }
  const memberships = new Map();
  for (const set of state.geneSets) if (set.visible !== false) for (const id of set.genes) {
    const gene = state.genesById.get(String(id).toLowerCase()); if (!gene) continue;
    if (!memberships.has(gene[0])) memberships.set(gene[0], []);
    const members = memberships.get(gene[0]), prior = members.find(item => item.gene[5] === gene[5]);
    if (prior) prior.colors.push(set.color); else members.push({ gene, color: set.color, colors: [set.color] });
  }
  for (const [chromosome, members] of memberships) {
    const item = state.layout.find(rect => rect.chr.name === chromosome); if (!item) continue;
    const count = members.length;
    ctx.fillStyle = "#0b1015d9"; ctx.beginPath(); ctx.arc(item.x, item.y - 20, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = members[0].color; ctx.font = "600 10px system-ui"; ctx.textAlign = "center"; ctx.fillText(String(count), item.x, item.y - 17);
    for (const member of members) {
      const y = item.y + (member.gene[1] + member.gene[2]) / 2 / item.chr.length * item.h;
      const x = item.x + item.w * .45;
      if (member.colors.length < 2) { ctx.fillStyle = member.color; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill(); }
      else member.colors.slice(0, 4).forEach((color, index) => { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 2.1 + index * 1.7, 0, Math.PI * 2); ctx.stroke(); });
    }
  }
  ctx.restore();
}
function worldPoint(bp, offset = 0) { const key = offset ? `${bp}\0${offset}` : bp; let point = screenPointCache.get(key); if (!point) { point = state.view.worldToScreen({ x: bp, y: offset }); screenPointCache.set(key, point); } return point; }
function perpendicularPoint(point, normal, strandSide, distancePx) {
  const offset = strandSide * distancePx;
  return { x: point.x + normal.x * offset, y: point.y + normal.y * offset };
}
function genomicCoordinateAtScreen(screen) {
  if (!state.view) return NaN;
  const view = state.view, dx = screen.x - view.width / 2, dy = screen.y - view.height / 2 - view.axisShift;
  return view.centerX + (dx * Math.cos(view.angle) + dy * Math.sin(view.angle)) / view.scale;
}
// Which saved annotation, if any, did this click land on?
function annotationAt(point) {
  for (let i = state.annotationHits.length - 1; i >= 0; i--) {
    const hit = state.annotationHits[i];
    const dx = hit.bx - hit.ax, dy = hit.by - hit.ay, len = dx * dx + dy * dy;
    const t = len ? clamp(((point.x - hit.ax) * dx + (point.y - hit.ay) * dy) / len, 0, 1) : 0;
    if (Math.hypot(point.x - (hit.ax + dx * t), point.y - (hit.ay + dy * t)) <= 7) {
      const mark = state.annotations.find(item => item.id === hit.id);
      if (mark) return mark;
    }
  }
  return null;
}
// Clicking an annotation on the map opens its own small card.
function showAnnotationBox(mark) {
  contextEl.classList.remove("gene-drawer", "mobile-sheet-expanded", "molecular-context");
  contextEl.textContent = "";
  const head = document.createElement("strong");
  const dot = document.createElement("span"); dot.className = "annotation-dot"; dot.style.background = mark.colour;
  head.append(dot, document.createTextNode(" " + mark.label));
  const where = document.createElement("span");
  where.textContent = `chr${mark.chr}:${(mark.start + 1).toLocaleString()}–${mark.end.toLocaleString()} · ${(mark.end - mark.start).toLocaleString()} bp`;
  contextEl.append(head, where);
  if (mark.note) { const note = document.createElement("span"); note.className = "annotation-where"; note.textContent = mark.note; contextEl.append(note); }
  const row = document.createElement("div"); row.className = "annotation-actions";
  const pick = document.createElement("button"); pick.className = "tool"; pick.type = "button"; pick.textContent = "Select region";
  pick.onclick = () => {
    state.selectedFeature = null;
    state.sequenceSelection = { chr: mark.chr, assembly: state.data?.assembly, start: mark.start, end: mark.end, kind: "contiguous" };
    void showSequenceActions({ open: true }); draw();
  };
  const drop = document.createElement("button"); drop.className = "tool"; drop.type = "button"; drop.textContent = "Delete";
  drop.onclick = () => { removeAnnotation(mark.id); contextEl.classList.remove("show"); draw(); };
  row.append(pick, drop); contextEl.append(row);
  contextEl.classList.add("show");
}
// Is this screen point over the genome itself - the sequence space, or a chromosome in the overview?
function onGenomeAt(point) {
  if (state.focus && state.view) {
    const coordinate = genomicCoordinateAtScreen(point);
    if (!Number.isFinite(coordinate) || coordinate < 0 || coordinate >= state.focus.length) return false;
    const axis = worldPoint(coordinate);
    return Math.hypot(point.x - axis.x, point.y - axis.y) <= 72;
  }
  return Boolean(overviewHit(point));
}
function selectionEndpointAt(screen) {
  if (state.sequenceSelection?.members || ["protein", "dna"].includes(state.sequenceSelection?.kind)) return null;
  if (!state.sequenceSelection || !state.view) return null;
  const start = worldPoint(state.sequenceSelection.start), end = worldPoint(state.sequenceSelection.end), dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length, nx = -uy, ny = ux;
  for (const [point, endpoint] of [[start, "start"], [end, "end"]]) { const x = screen.x - point.x, y = screen.y - point.y; if (Math.abs(x * ux + y * uy) <= 11 && Math.abs(x * nx + y * ny) <= 28) return endpoint; }
  return null;
}
function zoomBlend(from, to, value) {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

function centralGenomeGeometry(view, chromosome, span) {
  const scale = view.scale;
  const gcMix = zoomBlend(Math.log(.0007), Math.log(.028), Math.log(scale));
  const chromosomeHalf = clamp(36 * Math.pow(Math.max(1, view.zoomLevel / 20), -.3), 5, 36);
  const overviewHalf = (state.layout.find(item => item.chr === chromosome)?.w || 24) / 2;
  const focusedHalf = overviewHalf + (chromosomeHalf - overviewHalf) * (state.focusProgress ?? 1);
  const localMix = hiddenDiagnosticLayers.has("sequence") ? 0 : zoomBlend(4200, 2450, span);
  return {
    half: focusedHalf + (strandBandHeight - focusedHalf) * gcMix,
    gcMix, localMix,
    baseMix: localMix * zoomBlend(1.1, 2.1, scale),
    letterMix: zoomBlend(12.5, 15.5, scale),
    frameMix: localMix * zoomBlend(1.05, 1.4, scale),
    frameClearance: localMix * zoomBlend(.7, 1.12, scale) * sixFrameClearance,
  };
}

function drawGenomicBackbone(chr, lo, hi, geometry, normal, sequence) {
  const { half, gcMix, baseMix } = geometry;
  if (baseMix === 1 && sequence && !sequence.loaded.includes(0)) return;
  const range = hi - lo;
  const target = Math.max(2, range / Math.max(64, Math.min(512, canvas.clientWidth)));
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(value => value * magnitude).find(value => value >= target);
  if (range <= 90_000 && baseMix < 1) {
    const windowStep = step * 32;
    const start = Math.max(0, Math.floor(lo / windowStep) * windowStep - windowStep);
    const end = Math.min(chr.length, Math.ceil(hi / windowStep) * windowStep + windowStep);
    if (end - start <= 100_000) requestFineGC(chr, start, end, step);
  }
  const fine = state.gcWindow, coarseStep = Math.max(100_000, step);
  const fineCovers = fine?.chr === chr.name && fine.start <= lo && fine.end >= hi;
  const bins = fineCovers ? fine.bins : gcForDisplay(chr, coarseStep);
  const binSize = fineCovers ? fine.step : coarseStep;
  renderedComposition = { chromosome: chr.name, bins, step: binSize };

  // Leave composition in missing tile runs while the ready bases take over.
  let missing = null;
  if (baseMix > 0 && sequence?.loaded.includes(0)) {
    const origin = worldPoint(sequence.start), scale = state.view.scale;
    missing = new Path2D();
    for (let i = 0; i < sequence.loaded.length;) {
      if (sequence.loaded[i]) { i++; continue; }
      const first = i++;
      while (i < sequence.loaded.length && !sequence.loaded[i]) i++;
      missing.rect(first * scale, -half - 1, (i - first) * scale, 2 * half + 2);
    }
    const transform = new DOMMatrix([normal.y, -normal.x, normal.x, normal.y, origin.x, origin.y]);
    const projected = new Path2D();
    projected.addPath(missing, transform);
    missing = projected;
  }
  const chromAlpha = ctx.globalAlpha;
  function paint(opacity, clip, rule) {
    if (opacity <= 0) return;
    ctx.save();
    if (clip) ctx.clip(clip, rule);
    ctx.globalAlpha = chromAlpha * opacity;
    ctx.lineCap = "butt"; ctx.lineWidth = 2 * half;
    const stroke = (start, end, color) => {
      const a = worldPoint(start), b = worldPoint(end);
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    };
    const neutral = themeName === "light" ? "#aab6bf" : "#526572";
    let previous = lo;
    const first = bins.length ? Math.max(0, Math.floor((lo - bins[0].start) / binSize)) : 0;
    for (let i = first; i < bins.length && bins[i].start < hi; i++) {
      const bin = bins[i];
      if (bin.end <= lo) continue;
      const start = Math.max(lo, bin.start), end = Math.min(hi, bin.end);
      if (start > previous) stroke(previous, start, neutral);
      stroke(start, end, bin.canonicalBases ? gcColor(100 * bin.gcBases / bin.canonicalBases) : neutral);
      previous = end;
    }
    if (previous < hi) stroke(previous, hi, neutral);
    ctx.restore();
  }
  if (missing) {
    const ready = new Path2D();
    ready.rect(-2, -2, canvas.clientWidth + 4, canvas.clientHeight + 4);
    ready.addPath(missing);
    paint(gcMix * (1 - baseMix), ready, "evenodd");
    paint(gcMix, missing, "nonzero");
  } else {
    paint(gcMix * (1 - baseMix));
  }
}

function formatGenomicTick(bp, step) {
  if (step < 1000) return `${bp.toLocaleString()} bp`;
  const unit = bp >= 1_000_000 ? 1_000_000 : 1000;
  const decimals = Math.max(0, Math.ceil(Math.log10(unit / step)));
  return `${(bp / unit).toFixed(decimals)} ${unit === 1000 ? "kb" : "Mb"}`;
}
function drawGeneChevrons(gene, lo, hi, normal, axisX, axisY, lane, color) {
  const start = Math.max(gene[1], lo), end = Math.min(gene[2], hi);
  const scale = state.view.scale, spacing = 34;
  const span = (end - start) * scale;
  if (span < 7) return;
  const size = Math.min(1, span / 18);
  const side = geneSide(gene[3]), direction = gene[3] === "-" ? -1 : 1;
  const anchor = perpendicularPoint(worldPoint(start), normal, side, lane);
  const phase = ((start - gene[1]) * scale) % spacing;
  let offset = (spacing / 2 - phase + spacing) % spacing;
  while (offset < 6) offset += spacing;
  if (span < spacing || offset > span - 6) offset = span / 2;
  ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = color; ctx.lineWidth = 1.15;
  ctx.lineJoin = "round"; ctx.beginPath();
  for (; offset <= span - 3; offset += spacing) {
    const x = anchor.x + axisX * offset, y = anchor.y + axisY * offset;
    const tailX = x - axisX * direction * 3.5 * size, tailY = y - axisY * direction * 3.5 * size;
    ctx.moveTo(tailX + normal.x * 4 * size, tailY + normal.y * 4 * size);
    ctx.lineTo(x + axisX * direction * 2, y + axisY * direction * 2);
    ctx.lineTo(tailX - normal.x * 4 * size, tailY - normal.y * 4 * size);
  }
  ctx.stroke(); ctx.restore();
}
function drawDetail(alpha = 1) {
  if (!state.focus || !state.view) return;
  state.spliceGraphStates = []; state.unifiedFeatureHits = []; state.translationLayout = null;
  state.geneLabelHits = []; state.geneSpanHits = []; state.locusLabelHits = [];
  const chr = state.focus, genes = state.genesByChr.get(chr.name) || [], bands = state.bandByChr.get(chr.name) || [];
  const view = state.view, bounds = view.visibleBounds(), lo = clamp(bounds.minX, 0, chr.length), hi = clamp(bounds.maxX, 0, chr.length);
  if (hi <= lo) return;
  const a = worldPoint(lo), b = worldPoint(hi), vx = b.x - a.x, vy = b.y - a.y, len = Math.hypot(vx, vy) || 1, nx = -vy / len, ny = vx / len;
  const range = hi - lo;
  const geometry = centralGenomeGeometry(view, chr, range);
  const { half, gcMix } = geometry;
  const drawLocalSequence = geometry.localMix > 0;
  const localSequence = drawLocalSequence && state.sequenceReader
    ? sequenceWindow(chr, Math.floor(lo), Math.min(chr.length, Math.ceil(hi))) : null;
  const sequenceReady = Boolean(localSequence?.loaded.includes(1));
  if (!sequenceReady) geometry.baseMix = 0;
  const mode = gcMix <= .5 ? "none" : geometry.baseMix < .5 ? "composition" :
    geometry.letterMix < .5 ? "bases" : "letters";
  renderedSequenceMode = mode;
  renderedComposition = null;
  let ideogram = null;
  ctx.save(); ctx.globalAlpha = alpha;
  if (gridPreference.checked) {
    const target = 80 / view.scale;
    const magnitude = 10 ** Math.floor(Math.log10(target));
    const step = [1, 2, 5, 10].map(value => value * magnitude).find(value => value >= target);
    const extent = Math.hypot(view.width, view.height);
    ctx.save(); ctx.globalAlpha *= themeName === "light" ? .18 : .15;
    ctx.strokeStyle = themeName === "light" ? "#566e7a" : "#9cb4c2";
    ctx.lineWidth = 1; ctx.beginPath();
    for (let bp = Math.ceil(lo / step) * step; bp <= hi; bp += step) {
      const point = worldPoint(bp);
      ctx.moveTo(point.x - nx * extent, point.y - ny * extent);
      ctx.lineTo(point.x + nx * extent, point.y + ny * extent);
    }
    for (let offset = -Math.ceil(extent / 80) * 80; offset <= extent; offset += 80) {
      ctx.moveTo(a.x + nx * offset, a.y + ny * offset);
      ctx.lineTo(b.x + nx * offset, b.y + ny * offset);
    }
    ctx.stroke(); ctx.restore();
  }
  if (gcMix < 1) {
    ideogram = focusedIdeogramPath(chr, lo, hi, half, bands, gcMix);
    ctx.fillStyle = "#606d76"; ctx.fill(ideogram); ctx.save(); ctx.clip(ideogram);
  }
  if (ideogram && state.layer === "cytobands") {
    for (const band of bands) {
      if (band[2] < lo || band[1] > hi) continue;
      const p = worldPoint(Math.max(lo, band[1])), q = worldPoint(Math.min(hi, band[2]));
      ctx.strokeStyle = palette[band[4]] || "#75818a"; ctx.lineWidth = band[4] === "acen" ? half * 1.05 : half * 2; ctx.lineCap = "butt"; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
  } else if (ideogram) {
    const isDensity = state.layer === "gene-density" || state.layer === "protein-density";
    let d = isDensity ? densityFor(chr, state.layer === "protein-density") : null;
    let step = isDensity ? d?.step : gcStepForRange(hi - lo);
    if (!isDensity) {
      if (step >= 100_000) d = gcForDisplay(chr, step);
      else {
        requestFineGC(chr, lo, hi, step);
        const localStart = Math.max(0, Math.floor(lo / step) * step), localEnd = Math.min(chr.length, Math.ceil(hi / step) * step);
        const key = `${chr.name}:${localStart}:${localEnd}:${step}`;
        d = state.gcWindow?.key === key ? state.gcWindow.bins : state.gc.get(chr.name);
        if (d === state.gc.get(chr.name)) step = 100_000;
      }
    }
    if (d) {
      const max = isDensity ? globalDensityMax(state.layer === "protein-density") : 1;
      const bins = isDensity ? Array.from(d.values, (value, i) => ({ start: i * step, end: Math.min(chr.length, (i + 1) * step), value })) : d;
      for (const bin of bins) {
        if (bin.end <= lo || bin.start >= hi) continue;
        const gc = bin.canonicalBases === 0 ? null : bin.gcBases / bin.canonicalBases;
        ctx.strokeStyle = isDensity ? `rgb(26 ${Math.round(70 + 140 * bin.value / max)} ${Math.round(70 + 120 * bin.value / max)})` : gc == null ? "#5e666c" : gcColor(100 * gc);
        const p = worldPoint(Math.max(lo, bin.start)), q = worldPoint(Math.min(hi, bin.end)); ctx.lineWidth = half * 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
    }
  }
  if (gcMix > 0) drawGenomicBackbone(chr, lo, hi, geometry, { x: nx, y: ny }, localSequence);
  if (ideogram) ctx.restore();
  if (mode === "bases" || mode === "letters") renderedComposition = null;
  const rawTick = range / Math.max(2, view.height / 72), magnitude = 10 ** Math.floor(Math.log10(Math.max(1, rawTick)));
  const tickStep = [1, 2, 5, 10].map(v => v * magnitude).find(v => v >= rawTick) || 10 * magnitude;
  ctx.font = "10px system-ui"; ctx.fillStyle = "#b7c4cb"; ctx.strokeStyle = "#d5e0e666"; ctx.lineWidth = .8;
  const rulerTop = Math.max(0, toolbar.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top);
  const rulerLabels = [];
  for (let bp = Math.ceil(lo / tickStep) * tickStep; !drawLocalSequence && bp <= hi && bp <= chr.length; bp += tickStep) {
    const tick = worldPoint(bp); ctx.beginPath(); ctx.moveTo(tick.x - nx * (half + 5), tick.y - ny * (half + 5)); ctx.lineTo(tick.x - nx * (half + 13), tick.y - ny * (half + 13)); ctx.stroke();
    ctx.textAlign = nx < -.2 ? "left" : nx > .2 ? "right" : "center"; ctx.textBaseline = "middle";
    const label = formatGenomicTick(bp, tickStep), width = cachedTextWidth(label);
    const x = tick.x - nx * (half + 18), y = tick.y - ny * (half + 18);
    const left = x - (ctx.textAlign === "right" ? width : ctx.textAlign === "center" ? width / 2 : 0);
    if (left >= 4 && left + width <= view.width - 4 && y >= rulerTop + 7 && y <= view.height - 7) {
      ctx.fillText(label, x, y);
      rulerLabels.push({ left, right: left + width, top: y - 6, bottom: y + 6 });
    }
  }
  if (gcMix < 1 && range > 2500 && range < 50_000_000) {
    ctx.save(); ctx.globalAlpha *= 1 - gcMix;
    ctx.font = "8px system-ui"; ctx.fillStyle = "#d4dce1"; ctx.textAlign = "center";
    let previousInline = null;
    for (const band of bands) {
      if (band[2] <= lo || band[1] >= hi) continue;
      const p = worldPoint(Math.max(lo, band[1])), q = worldPoint(Math.min(hi, band[2]));
      const projected = Math.hypot(q.x - p.x, q.y - p.y);
      if (projected < 36) continue;
      const mid = worldPoint((Math.max(lo, band[1]) + Math.min(hi, band[2])) / 2);
      const label = band[3];
      const canDrawInside = !previousInline || Math.hypot(mid.x - previousInline.x, mid.y - previousInline.y) >= 22;
      if (canDrawInside) {
        // Put the cytoband designation directly on its ideogram interval.
        // A restrained dark text halo keeps the native band shading visible.
        ctx.save(); ctx.font = "600 8px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineJoin = "round"; ctx.lineWidth = 2.5; ctx.strokeStyle = "#10171ddd"; ctx.strokeText(label, mid.x, mid.y);
        ctx.fillStyle = "#f2f5f6"; ctx.fillText(label, mid.x, mid.y); ctx.restore();
        previousInline = mid;
      } else if (projected >= 44) {
        ctx.font = "9px system-ui"; ctx.fillStyle = "#d4dce1"; ctx.textAlign = "center";
        ctx.fillText(label, mid.x + nx * (half + 16), mid.y + ny * (half + 16));
      }
    }
    ctx.restore();
  }
  // Saved annotations run alongside the chromosome, so they read at any zoom.
  state.annotationHits = [];
  if (state.annotations.length) {
    const marks = annotationsIn(chr.name, lo, hi);
    if (marks.length) {
      ctx.save();
      ctx.lineWidth = 4; ctx.lineCap = "butt";
      ctx.font = "600 10px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      let lane = 0, lastEnd = -Infinity;
      for (const mark of marks) {
        const from = Math.max(mark.start, lo), to = Math.min(mark.end, hi);
        if (to <= from) continue;
        lane = mark.start > lastEnd ? 0 : (lane + 1) % 3;
        lastEnd = Math.max(lastEnd, mark.end);
        // Each lane owns 19 px: the bar sits at its floor, the label in the clear space above it.
        const offset = half + 9 + lane * 19, a = worldPoint(from), b = worldPoint(to);
        const p = { x: a.x + nx * offset, y: a.y + ny * offset };
        const q = { x: b.x + nx * offset, y: b.y + ny * offset };
        ctx.strokeStyle = mark.colour;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        state.annotationHits.push({ id: mark.id, ax: p.x, ay: p.y, bx: q.x, by: q.y });
        if (Math.hypot(q.x - p.x, q.y - p.y) > 30) {
          ctx.fillStyle = mark.colour;
          const label = mark.label.length > 26 ? mark.label.slice(0, 25) + "…" : mark.label;
          const mid = worldPoint((from + to) / 2), lift = offset + 10;
          ctx.fillText(label, mid.x + nx * lift, mid.y + ny * lift);
        }
      }
      ctx.restore();
    }
  }
  if (state.viewpoint === "chromosome" && range > 10_000_000) {
    // Place labels beyond the terminal tips, away from the ruler and lateral
    // gene label columns. Fade before the chromosome-to-neighborhood handoff.
    const armAlpha = clamp((range - 10_000_000) / 8_000_000, 0, 1);
    const safeTop = Math.max(0, toolbar.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top);
    ctx.save(); ctx.globalAlpha *= armAlpha;
    ctx.font = "600 11px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = armLabelColor();
    for (const [arm, bp, direction] of [["p", 0, -1], ["q", chr.length, 1]]) {
      const midpoint = chromosomeArmMidpoint(bands, arm);
      if (bp < lo || bp > hi || midpoint == null) continue;
      const tip = worldPoint(bp);
      let x = tip.x + direction * vx / len * 13, y = tip.y + direction * vy / len * 13;
      if (y < safeTop + 7 || y > canvas.clientHeight - 7 || x < 7 || x > canvas.clientWidth - 7) {
        // When a tip falls under the toolbar or outside the canvas, use the
        // gap between the ideogram and the gene markers, opposite the ruler.
        const mid = worldPoint(midpoint);
        x = mid.x + nx * (half + 5); y = mid.y + ny * (half + 5);
      }
      if (y >= safeTop + 7 && y <= canvas.clientHeight - 7 && x >= 7 && x <= canvas.clientWidth - 7) ctx.fillText(arm, x, y);
    }
    ctx.restore();
  }
  const annotationLevel = molecularRenderLevel();
  const trackSelection = state.drag?.kind === "marquee" ? null : state.drag?.preview || state.sequenceSelection;
  if (!hiddenDiagnosticLayers.has("selection") && !drawLocalSequence && trackSelection?.chr === chr.name) {
    paintSequenceSelection(ctx, selectionPaintIntervals(trackSelection), lo, hi, { x: nx, y: ny }, -half, half);
  }
  const geneLane = clamp(half + 8, 44, 60), visible = visibleGenes(genes, lo, hi), labelEnd = new Map();
  const loci = annotationLevel && state.spliceMode === "all" && !hiddenDiagnosticLayers.has("architecture") ?
    sharedLoci(chr, state.featuresByChr.get(chr.name)).filter(locus => locus.span[1] < hi && locus.span[2] > lo && geneArchitectureReadable(locus.span, annotationLevel)) : [];
  const collapsed = new Map(loci.flatMap(locus => [...locus.ids].map(id => [id, locus])));
  const slots = annotationLevel ? architectureLayout(genes) : null;
  const framesEnabled = state.frameMode === "six";
  const frameMix = framesEnabled ? geometry.frameMix : 0;
  const frameClearance = framesEnabled ? geometry.frameClearance : 0;
  const biologicalLane = geneLane + (half + 32 - geneLane) * gcMix + frameClearance;
  const sequenceVisible = drawLocalSequence;
  state.sequenceAnnotationLabels = annotationLevel || sequenceVisible ? { exons: [], occupied: rulerLabels.slice(), local: sequenceVisible } : null;
  const protein = sequenceVisible && state.sequenceReader ? activeProteinTranslation(chr, lo, hi) : {};
  const activeGene = state.selected?.[0] === chr.name ? state.selected : null;
  const activeSlot = activeGene && slots ? architectureSlot(slots.get(activeGene[5]), biologicalLane) : null;
  const cdsOffset = biologicalLane + 16 + architectureLabelClearance + (activeSlot?.depth >= 0 && !collapsed.has(activeGene[5]) &&
    state.spliceMode !== "off" && !hiddenDiagnosticLayers.has("architecture") ? activeSlot.offset : 0);
  const translation = translationCorridorLayout({ x: nx, y: ny }, worldPoint(view.centerX),
    frameMix > 0, protein.assembled?.protein ? protein : null, cdsOffset + architectureExonHeight / 2, view.scale);
  translation.frameClearance = frameClearance;
  state.translationLayout = translation;
  ctx.save(); clipOutsideTranslation(translation);
  state.lastVisibleFeatureCount = visible.length;
  const canvasRectForLabels = canvas.getBoundingClientRect(), labelBlockers = [mini.parentElement, contextEl, settingsPanel].flatMap(element => {
    if (!element || !element.isConnected || (element === contextEl && !contextEl.classList.contains("show")) || (element === settingsPanel && settingsPanel.hidden)) return [];
    const style = getComputedStyle(element), box = element.getBoundingClientRect();
    if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none" || !box.width || !box.height) return [];
    return [{ left: box.left - canvasRectForLabels.left, right: box.right - canvasRectForLabels.left, top: box.top - canvasRectForLabels.top, bottom: box.bottom - canvasRectForLabels.top }];
  });
  const deferredGeneLabels = [];
  labelBlockers.push(...rulerLabels);
  for (let i = 0; i < visible.length; i++) {
    const g = visible[i], locus = collapsed.get(g[5]), first = locus?.firstExons.get(g[5]);
    const geneMid = first ? (first[1] + first[2]) / 2 : (g[1] + g[2]) / 2;
    let labelLo = lo, labelHi = hi;
    if (annotationLevel) {
      const center = worldPoint(view.centerX);
      for (const [position, direction, limit] of [[center.x, vx / len, view.width], [center.y, vy / len, view.height]]) {
        const factor = direction * view.scale;
        if (Math.abs(factor) < 1e-8) continue;
        const first = view.centerX + (32 - position) / factor;
        const last = view.centerX + (limit - 32 - position) / factor;
        labelLo = Math.max(labelLo, Math.min(first, last));
        labelHi = Math.min(labelHi, Math.max(first, last));
      }
    }
    const mid = annotationLevel && labelLo <= labelHi && (geneMid < labelLo || geneMid > labelHi) ?
      clamp(view.centerX, g[1], g[2]) : geneMid;
    const p = worldPoint(mid), p0 = worldPoint(g[1]), p1 = worldPoint(g[2]);
    // Keep gene annotations on their actual transcriptional strand side.
    const slot = slots && architectureSlot(slots.get(g[5]), biologicalLane);
    const spanLane = biologicalLane + (slot && slot.depth >= 0 && state.spliceMode !== "off" &&
      (state.spliceMode === "all" || state.selected?.[5] === g[5]) && geneArchitectureReadable(g, annotationLevel) ? slot.offset : 0);
    const side = geneSide(g[3]), featureNormal = { x: nx, y: ny }, genePoint = bp => perpendicularPoint(worldPoint(bp), featureNormal, side, spanLane);
    const gp0 = genePoint(g[1]), gp1 = genePoint(g[2]), gm = genePoint(mid);
    const highlighted = state.selected?.[5] === g[5], setColor = geneSetColor(g);
    const category = classifyGeneBiotype(g[6]);
    const setColors = geneSetColorsFor(g);
    ctx.strokeStyle = highlighted ? "#f2cf78" : setColor || geneColor(g); ctx.lineWidth = highlighted ? 3 : setColor ? 3 : range < 1_000_000 ? 2.6 : range < 10_000_000 ? 2 : 1.3;
    if (!collapsed.has(g[5]) && !hiddenDiagnosticLayers.has("gene-positions")) {
      if (highlighted && annotationLevel) {
        const a0 = perpendicularPoint(p0, featureNormal, side, spanLane - 7), a1 = perpendicularPoint(p1, featureNormal, side, spanLane - 7), b1 = perpendicularPoint(p1, featureNormal, side, spanLane + 7), b0 = perpendicularPoint(p0, featureNormal, side, spanLane + 7);
        ctx.fillStyle = "#f2cf7825"; ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.lineTo(b1.x, b1.y); ctx.lineTo(b0.x, b0.y); ctx.closePath(); ctx.fill();
      }
      ctx.setLineDash(category === "pseudogene" ? [3, 2] : []);
      if (annotationLevel || highlighted || setColor) {
        ctx.beginPath(); ctx.moveTo(gp0.x, gp0.y); ctx.lineTo(gp1.x, gp1.y); ctx.stroke();
        if (category === "pseudogene" && !highlighted && pathOnScreen([gp0, gp1])) legendArchitecture.add("pseudogene");
        drawGeneChevrons(g, lo, hi, featureNormal, vx / len, vy / len, spanLane, ctx.strokeStyle);
        state.geneSpanHits.push({ a: gp0, b: gp1, gene: g, tolerance: 16 });
      } else {
        ctx.fillStyle = themeName === "light" ? "#53646e" : "#9aa8b3";
        ctx.fillRect(gm.x - 1, gm.y - 1, 2, 2);
        state.geneSpanHits.push({ a: gm, b: gm, gene: g, tolerance: 4 });
      }
      ctx.setLineDash([]);
      if (!highlighted && setColors.length > 1) {
        const offsets = setColors.slice(0, 4).map((color, index) => ({ color, offset: (index - (Math.min(4, setColors.length) - 1) / 2) * 3 }));
        for (const stripe of offsets) { const start = perpendicularPoint(p0, featureNormal, side, spanLane + stripe.offset), end = perpendicularPoint(p1, featureNormal, side, spanLane + stripe.offset); ctx.strokeStyle = stripe.color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke(); }
      }
      if (range < 5_000_000 && category !== "protein-coding") {
        ctx.save(); ctx.translate(gm.x, gm.y); ctx.fillStyle = ctx.strokeStyle; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.2;
        if (category === "long noncoding RNA") { ctx.rotate(Math.PI / 4); ctx.fillRect(-3, -3, 6, 6); }
        else if (["microRNA", "tRNA", "rRNA", "snRNA", "snoRNA", "other noncoding RNA"].includes(category)) { ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.strokeRect(-3, -3, 6, 6); }
        ctx.restore();
      }
    }
    const ux = vx / len, uy = vy / len;
    const labelSide = side;
    const axisCoord = (p.x - a.x) * vx / len + (p.y - a.y) * vy / len;
    const labelGap = range > 100_000_000 ? 28 : range > 10_000_000 ? 22 : range > 1_000_000 ? 18 : 14;
    const isHighlighted = highlighted || state.hoveredGene?.[5] === g[5];
    ctx.font = highlighted || setColor ? "600 12px system-ui" : "11px system-ui";
    const labelWidth = cachedTextWidth(g[4]), labelAlign = nx * labelSide < 0 ? "right" : "left";
    const axisWidth = Math.abs(ux) * labelWidth + Math.abs(uy) * 20;
    const labelAxisStart = axisCoord - Math.abs(uy) * 10 - (labelAlign === "right" ? Math.abs(ux) * labelWidth : 0);
    const columnCount = Math.max(1, Math.floor((view.width * .48 - geneLane - 20) / 112));
    const labelColumns = labelEnd.get(labelSide) || Array(columnCount).fill(-Infinity);
    let column = labelColumns.findIndex(lastEnd => labelAxisStart - lastEnd > (Math.abs(uy) > .95 ? 2 : labelGap));
    // Keep a selected/hovered label individually clickable even in dense regions.
    // Give it an extra stable outward lane instead of overlapping the prior label.
    if (column < 0 && highlighted) { column = labelColumns.length; labelColumns.push(-Infinity); }
    if (Math.abs(p.x - view.width / 2) < view.width * .62 && Math.abs(p.y - view.height / 2) < view.height * .62 && column >= 0) {
      labelColumns[column] = labelAxisStart + axisWidth; labelEnd.set(labelSide, labelColumns);
      const columnOffset = geneLane + 16 + (annotationLevel ? 4 : 0) + column * 94;
      let textSide = labelSide, labelX = p.x + nx * textSide * columnOffset, labelY = p.y + ny * textSide * columnOffset;
      // Floating controls can overlap any label column. Check the text bounds,
      // not only the anchor, and move the label across its leader when an
      // overlay intercepts the candidate click target.
      const labelUncovered = (x, y, align) => {
        const left = align === "right" ? x - labelWidth : x, right = align === "right" ? x : x + labelWidth;
        return !labelBlockers.some(box => left < box.right && right > box.left && y - 9 < box.bottom && y + 9 > box.top);
      };
      let candidateAlign = nx * textSide < 0 ? "right" : "left";
      if (!labelUncovered(labelX, labelY, candidateAlign)) {
        const alternateX = p.x - nx * textSide * columnOffset, alternateY = p.y - ny * textSide * columnOffset, alternateAlign = nx * -textSide < 0 ? "right" : "left";
        if (labelUncovered(alternateX, alternateY, alternateAlign)) { textSide = -textSide; labelX = alternateX; labelY = alternateY; candidateAlign = alternateAlign; }
      }
      const displayedAlign = candidateAlign;
      deferredGeneLabels.push({ gene: g, p, gm, column, textSide, labelX, labelY,
        align: displayedAlign, font: ctx.font, highlighted,
        color: isHighlighted ? "#ffe19a" : setColor || (themeName === "light" ? "#263740" : "#e1e9ed") });
    }

  }
  // Molecular feature lanes remain independent of sequence requests and letter LOD.
  // drawSequence is asynchronous; skipping this layer in Sequence caused exon/intron
  // marks to vanish while tiles loaded or whenever the sequence fetch failed.
  for (const locus of loci) {
    const gene = locus.span, normal = { x: nx, y: ny }, side = geneSide(gene[3]);
    const start = perpendicularPoint(worldPoint(gene[1]), normal, side, biologicalLane);
    const end = perpendicularPoint(worldPoint(gene[2]), normal, side, biologicalLane);
    if (!hiddenDiagnosticLayers.has("gene-positions")) {
      ctx.strokeStyle = "#e8bd67"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
      state.geneSpanHits.push({ a: start, b: end, gene, tolerance: 7 });
    }
  }
  ctx.restore();
  drawDetailedFeatures(chr, lo, hi, nx, ny, biologicalLane, range, collapsed);
  for (const locus of loci) {
    const depth = Math.max(0, Math.min(view.width, view.height) / 2 - biologicalLane - 40);
    drawUnifiedGeneArchitecture(chr, locus.span, [], lo, hi, { x: nx, y: ny }, biologicalLane + 16 + architectureLabelClearance,
      0, 1, 0, depth, annotationLevel, locus);
  }
  // Gene-label candidates are laid out above, but painted after architecture so
  // their hitboxes can be checked against the actual junction paths.
  ctx.save(); ctx.textBaseline = "middle";
  const junctionPaths = state.unifiedFeatureHits.filter(hit => hit.junction && hit.path).map(hit => hit.path);
  for (const label of deferredGeneLabels) {
    ctx.font = label.font; ctx.textAlign = label.align;
    const key = [ctx.font, label.align, label.gene[4]].join("\0");
    let metrics = geneLabelMetrics.get(key);
    if (!metrics) {
      if (geneLabelMetrics.size >= 8192) geneLabelMetrics.clear();
      metrics = ctx.measureText(label.gene[4]); geneLabelMetrics.set(key, metrics);
    }
    let placed = null;
    const candidates = [[0, 0], [8, 0], [16, 0], [24, 0], [32, 0], [48, 0], [64, 0],
      [80, 0], [96, 0], [112, 0], [128, 0], [160, 0], [192, 0], [224, 0],
      [0, 16], [0, -16], [16, 16], [16, -16], [32, 32], [32, -32], [48, 48], [48, -48], [0, 80], [0, -80], [24, 80], [24, -80]];
    if (annotationLevel && label.highlighted && label.column > 0) {
      for (const along of [0, 16, -16, 32, -32, 64, -64]) candidates.push([-94 * label.column, along]);
    }
    for (const [shift, along] of candidates) {
      const x = label.labelX + nx * label.textSide * shift + vx / len * along;
      const y = label.labelY + ny * label.textSide * shift + vy / len * along;
      const box = { left: x - metrics.actualBoundingBoxLeft - 2, right: x + metrics.actualBoundingBoxRight + 2,
        top: y - metrics.actualBoundingBoxAscent - 2, bottom: y + metrics.actualBoundingBoxDescent + 2 };
      if (box.left < 2 || box.right > canvas.clientWidth - 2 || box.top < 2 || box.bottom > canvas.clientHeight - 2 ||
          translationIntersectsBox(translation, box.left, box.top, box.right, box.bottom) ||
          labelBlockers.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top) ||
          annotationLevel && state.geneLabelHits.some(other => box.left < other.right + 2 && box.right > other.left - 2 && box.top < other.bottom + 2 && box.bottom > other.top - 2) ||
          junctionPaths.some(path => path.slice(1).some((point, index) =>
            marqueeIntersects(marqueePolygon(path[index], point, 2), box)))) continue;
      placed = { x, y, box }; break;
    }
    if (!placed) continue;
    const { x, y, box } = placed;
    // A panel names its own gene, and a label or leader beneath one could not be read.
    if (isoformPanelBoxes.some(panel => Math.min(box.left, label.gm.x) < panel.right + 3 && Math.max(box.right, label.gm.x) > panel.left - 3 && Math.min(box.top, label.gm.y) < panel.bottom + 3 && Math.max(box.bottom, label.gm.y) > panel.top - 3)) continue;
    if (!hiddenDiagnosticLayers.has("leaders")) {
      ctx.strokeStyle = "#9aa8b377"; ctx.lineWidth = .7;
      ctx.beginPath(); ctx.moveTo(label.gm.x, label.gm.y); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.fillStyle = label.color; ctx.fillText(label.gene[4], x, y);
    state.geneLabelHits.push({ gene: label.gene, column: label.column, textSide: label.textSide,
      labelOffsetPx: Math.hypot(x - label.p.x, y - label.p.y),
      inkLeft: box.left + 2, inkRight: box.right - 2, inkTop: box.top + 2, inkBottom: box.bottom - 2,
      left: box.left + 1, right: box.right - 1, top: box.top + 1, bottom: box.bottom - 1,
      lineStart: label.gm, lineEnd: { x, y } });
    state.sequenceAnnotationLabels?.occupied.push(box);
  }
  if (state.geneLabelHitboxDebug) {
    ctx.strokeStyle = "#FF69B4"; ctx.lineWidth = 1;
    for (const hit of state.geneLabelHits) ctx.strokeRect(hit.left, hit.top, hit.right - hit.left, hit.bottom - hit.top);
  }
  ctx.restore();
  if (sequenceVisible) {
    drawSequence(chr, lo, hi, localSequence, geometry, frameClearance, frameMix, translation, protein);
  }
  else if (/^(Loading reference sequence|Reference sequence unavailable|Sequence resolution reached|Sequence rendering failed)/.test(stateEl.textContent)) stateEl.textContent = "";
  if (state.sequenceAnnotationLabels) drawSequenceAnnotationLabels(lo, hi, rulerTop, translation, sequenceVisible);
  const selected = state.selectedFeature, savedSelection = state.sequenceSelection;
  const contributions = savedSelection?.chr === chr.name ? savedSelection.members ||
    (selected ? [selectionMember(savedSelection, selected)] : []) : [];
  if (!hiddenDiagnosticLayers.has("selection") && contributions.length) {
    ctx.save();
    for (const hit of state.unifiedFeatureHits) {
      const segment = hit.segment || hit.path, feature = hit.feature;
      if (!segment || !["e", "i", "s"].includes(feature[0])) continue;
      for (const member of contributions) {
        // A coding part or UTR is outlined as its share of the exon.
        const outlined = ["c", "u", "z"].includes(member.featureType) ? "e" : member.featureType;
        if (outlined !== feature[0] || member.geneId !== feature[3]) continue;
        const edge = 6 / state.view.scale;
        const start = Math.max(lo - edge, feature[1], member.start), end = Math.min(hi + edge, feature[2], member.end);
        if (start >= end || (feature[0] !== "e" && (feature[1] !== member.start || feature[2] !== member.end))) continue;
        if (feature[0] === "e" && hit.visualParts?.length) {
          for (const part of hit.visualParts) {
            const from = Math.max(start, part.start), to = Math.min(end, part.end);
            if (from >= to) continue;
            const [a, b] = part.segment;
            const at = bp => {
              const t = (bp - part.start) / (part.end - part.start);
              return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
            };
            strokeExonParts([{ segment: [at(from), at(to)], half: part.half }], selectionBoundaryColor(), 2);
          }
          continue;
        }
        ctx.save(); ctx.strokeStyle = selectionBoundaryColor(); ctx.lineWidth = 2; ctx.lineCap = "butt";
        ctx.beginPath(); ctx.moveTo(segment[0].x, segment[0].y);
        for (const point of segment.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
function visibleGenes(genes, lo, hi) {
  let a = 0, b = genes.length; const prefix = state.genePrefix.get(genes) || [];
  while (a < b) { const m = (a + b) >> 1; if (prefix[m] < lo) a = m + 1; else b = m; }
  const out = []; for (let i = a; i < genes.length && genes[i][1] <= hi; i++) out.push(genes[i]); return out;
}
const architectureLayouts = new WeakMap();
function architectureLayout(genes) {
  if (architectureLayouts.has(genes)) return architectureLayouts.get(genes);
  const layout = new Map();
  for (const strand of ["+", "-"]) {
    let occupied = [], component = [], end = -Infinity;
    const finish = () => {
      for (const [id, lane] of component) layout.set(id, { lane, count: occupied.length });
      occupied = []; component = [];
    };
    for (const gene of genes) {
      if (gene[3] !== strand) continue;
      if (gene[1] >= end) { finish(); end = -Infinity; }
      let lane = occupied.findIndex(stop => stop <= gene[1]);
      if (lane < 0) lane = occupied.length;
      occupied[lane] = gene[2];
      end = Math.max(end, gene[2]);
      component.push([gene[5], lane]);
    }
    finish();
  }
  architectureLayouts.set(genes, layout);
  return layout;
}
function architectureSlot(entry, lane) {
  const { lane: index, count } = entry || { lane: 0, count: 1 };
  const budget = Math.max(0, Math.min(canvas.clientWidth, canvas.clientHeight) / 2 - lane - 28);
  // Without arcs, overlapping genes sit close together and leave the room to the isoforms.
  const pitch = count === 1 ? budget : everyGeneOpen() ? 48 : Math.max(48, budget / count);
  const offset = index * pitch;
  return { index, count, offset, depth: Math.min(pitch, budget - offset) - 30 };
}
function spliceGraphDimensions(model, available) {
  const key = `${available}:${state.spliceSpacing}`;
  if (model.spliceDimensions?.key === key) return model.spliceDimensions;
  const lanes = Math.max(1, model.junctionLaneCount);
  const spacing = Math.min((available - 5) / (lanes + .5), state.spliceSpacing);
  return model.spliceDimensions = { key, available, spacing, extent: 5 + (lanes + .5) * spacing };
}
function molecularRenderLevel() {
  const zoom = state.view?.zoomLevel || 1, current = state.annotationRenderLevel || 0;
  if (!state.focus || state.viewpoint === "genome" || state.viewpoint === "chromosome") {
    state.annotationRenderLevel = 0;
    return 0;
  }
  const span = Math.min(state.focus.length, state.view.visibleBounds().maxX - state.view.visibleBounds().minX);
  const molecular = state.viewpoint === "transcripts" || state.viewpoint === "sequence";
  state.annotationRenderLevel = span > (current ? 10_000_000 : 8_000_000) ? 0 :
    molecular && (zoom >= (current === 2 ? 82 : 100) || span <= 150_000) ? 2 : 1;
  return state.annotationRenderLevel;
}
function geneArchitectureReadable(gene, level) {
  const key = `${gene[0]}:${gene[5]}`, prior = state.architectureEligibility.get(key) || false;
  const projectedSpan = Math.abs(gene[2] - gene[1]) * (state.view?.scale || 0);
  const threshold = level >= 2 ? 0 : (prior ? 28 : 44);
  const visible = projectedSpan >= threshold;
  state.architectureEligibility.set(key, visible);
  return visible;
}
function visibleFeatures(features, lo, hi) {
  const prefix = state.featurePrefix.get(features) || []; let a = 0, b = features.length;
  while (a < b) { const m = (a + b) >> 1; if (prefix[m] < lo) a = m + 1; else b = m; }
  const out = []; for (let i = a; i < features.length && features[i][1] <= hi; i++) if (features[i][2] >= lo) out.push(features[i]); return out;
}
function transcriptTier(id) { return /^NM_/.test(id) ? 0 : /^XM_/.test(id) ? 1 : /^NR_/.test(id) ? 2 : /^XR_/.test(id) ? 3 : 4; }
function stableTranscriptOrder(geneId, records, features) {
  let order = state.transcriptOrderByGene.get(geneId);
  if (order) return order;
  const gene = state.genesById.get(String(geneId).toLowerCase()), catalog = gene && state.transcriptCatalog.get(`${gene[0]}:${geneId}`);
  if (catalog) {
    order = new Map(catalog.transcripts.map(row => [row.id, row.lane]));
    state.transcriptOrderByGene.set(geneId, order);
    state.canonicalTranscriptByGene.set(`${gene[0]}:${geneId}`, catalog.default);
    return order;
  }
  const ids = [...records.keys()].sort((a, b) => transcriptTier(a) - transcriptTier(b) || a.localeCompare(b));
  const tileSize = state.manifest?.features?.tiles?.tileSizeBp;
  const complete = !gene || !tileSize || !state.focus || state.focus.name !== gene[0] || (() => {
    const first = Math.floor(gene[1] / tileSize), last = Math.floor(Math.max(gene[1], gene[2] - 1) / tileSize);
    for (let tile = first; tile <= last; tile++) if (!state.featuresLoaded.has(`${gene[0]}:${tile}`)) return false;
    return true;
  })();
  order = new Map(ids.map((id, index) => [id, index]));
  if (complete) state.transcriptOrderByGene.set(geneId, order);
  return order;
}
function transcriptFeatures(chr, id) { return state.transcriptFeaturesByChr.get(chr)?.get(id) || []; }
function sortedTranscriptRows(transcripts) {
  const groups = new Map();
  for (const [id, feature] of transcripts) { const geneId = feature[3]; if (!groups.has(geneId)) groups.set(geneId, new Map()); groups.get(geneId).set(id, feature); }
  const ordered = [];
  for (const [geneId, records] of groups) {
    const order = stableTranscriptOrder(geneId, records, null), gene = state.genesById.get(String(geneId).toLowerCase());
    ordered.push({ geneId, geneStart: gene?.[1] ?? Math.min(...[...records.values()].map(tx => tx[1])), records, order });
  }
  ordered.sort((a, b) => a.geneStart - b.geneStart || String(a.geneId).localeCompare(String(b.geneId)));
  return ordered.flatMap(group => [...group.records].sort(([a], [b]) => (group.order.get(a) ?? 999999) - (group.order.get(b) ?? 999999) || a.localeCompare(b)).map(([id, feature]) => [id, feature]));
}
function ensureTranscriptCatalog(chromosome) {
  const key = String(chromosome), prefix = `${key}:`;
  if (state.transcriptCatalogLoaded.has(key) || !state.manifest?.features?.transcriptIndex?.directory) return Promise.resolve();
  if (state.transcriptCatalogLoading.has(key)) return state.transcriptCatalogLoading.get(key);
  const file = state.manifest.features.transcriptIndex.file.replace("{sequenceName}", key);
  const request = gzipJSON(`./data/t2t-chm13v2/${state.manifest.features.transcriptIndex.directory}/${file}`).then(index => {
    for (const [geneKey, catalog] of Object.entries(index)) {
      catalog.byId = new Map(catalog.transcripts.map(record => [record.id, record]));
      state.transcriptCatalog.set(geneKey, catalog);
      state.canonicalTranscriptByGene.set(geneKey, catalog.default);
    }
    state.transcriptCatalogLoaded.add(key);
    state.transcriptOrderByGene.clear();
    const gene = state.selected;
    if (gene?.[0] === key && !state.userSelectedTranscript) { state.selectedTranscript = defaultTranscriptId(gene); showGeneContext(gene); }
    draw();
  }).catch(error => console.warn(`Transcript catalog for chr${key} unavailable`, error)).finally(() => state.transcriptCatalogLoading.delete(key));
  state.transcriptCatalogLoading.set(key, request);
  return request;
}
function transcriptCatalogFor(gene) { return state.transcriptCatalog.get(`${gene[0]}:${gene[5]}`) || null; }
function transcriptRecordFor(gene, id) { const catalog = transcriptCatalogFor(gene); return catalog?.byId?.get(id) || null; }
function defaultTranscriptId(gene) {
  const key = `${gene[0]}:${gene[5]}`, indexed = state.canonicalTranscriptByGene.get(key) || transcriptCatalogFor(gene)?.default;
  if (indexed) return indexed;
  return representativeTranscript(gene)?.[4] || null;
}
function geneTileKeys(chr, gene) {
  const size = state.manifest?.features?.tiles?.tileSizeBp || 5_000_000;
  const first = Math.floor(Math.max(0, gene[1]) / size), last = Math.floor(Math.max(0, gene[2] - 1) / size);
  return Array.from({ length: Math.max(1, last - first + 1) }, (_, index) => `${chr.name}:${first + index}`);
}
function pinGeneFeatureAnnotations(chr, gene) {
  const tiles = new Set(geneTileKeys(chr, gene));
  state.pinnedGeneAnnotation = { chromosome: chr.name, geneId: gene[5], tiles };
  for (const key of tiles) annotationTileErrors.delete(key);
  loadFeatureTiles(chr, gene[1], gene[2]);
}
function pinnedGeneAnnotationReady(chr, gene) {
  const pinned = state.pinnedGeneAnnotation;
  return pinned?.chromosome === chr.name && pinned.geneId === gene[5] && [...pinned.tiles].every(key => state.featuresLoaded.has(key));
}
function geneAnnotationTilesReady(chr, gene) { return state.manifest?.features?.tiles ? geneTileKeys(chr, gene).every(key => state.featuresLoaded.has(key)) : false; }
const numberedFeature = (prefix, number) => `${prefix}${String(number).padStart(2, "0")}`;
const isEnsembl = id => String(id).startsWith("ENST");
// RefSeq features keep the numbers they have without Ensembl's additions, which take the number before them and a plus sign.
function refseqNumbers(records, prefix, strand) {
  const own = records.map(record => ![...record.transcripts].every(isEnsembl)), total = own.filter(Boolean).length; let seen = 0;
  return own.map(mine => { const rank = mine ? transcriptionRank(seen++, total, strand) : strand === "-" ? total - seen : seen; return numberedFeature(prefix, rank) + (mine ? "" : "+"); });
}
const transcriptionRank = (index, count, strand) => strand === "-" ? count - index : index + 1;
function transcriptExonLabel(model, accession, exon) {
  const number = (model.complete ? model.exonNumberByTranscript.get(accession)?.get(`${exon[1]}:${exon[2]}`) : null) || Number(exon[8]);
  return number > 0 ? numberedFeature("E", number) : "";
}
function geneExonModel(chromosome, geneId, features, locusLinks, ordinaryLinks) {
  const key = `${state.manifest?.annotation || state.data?.assembly || "default"}:${chromosome}:${geneId}`;
  const version = state.featureWindowVersion.get(String(chromosome)) || 0, cached = state.geneExonModels.get(key);
  if (cached?.complete || cached?.version === version) { state.geneExonModels.delete(key); state.geneExonModels.set(key, cached); return cached; }
  const exonFeatures = features.filter(f => f[0] === "e" && f[3] === geneId), unique = new Map();
  for (const exon of exonFeatures) {
    const interval = `${exon[1]}:${exon[2]}`; if (!unique.has(interval)) unique.set(interval, { start: exon[1], end: exon[2], transcripts: new Set() });
    unique.get(interval).transcripts.add(exon[4]);
  }
  const gene = state.genesById.get(String(geneId).toLowerCase());
  const strand = gene?.[3] || exonFeatures[0]?.[7] || "+";
  const ordered = [...unique.entries()].sort((a, b) => a[1].start - b[1].start || a[1].end - b[1].end);
  const exonIds = refseqNumbers(ordered.map(([, record]) => record), "E", strand), exons = new Map(ordered.map(([interval, record], index) => [interval, { ...record, id: exonIds[index] }]));
  const starts = new Map(), ends = new Map();
  for (const record of exons.values()) { starts.set(record.start, (starts.get(record.start) || 0) + 1); ends.set(record.end, (ends.get(record.end) || 0) + 1); }
  for (const record of exons.values()) record.alternativeBoundary = (starts.get(record.start) || 0) > 1 || (ends.get(record.end) || 0) > 1;
  const model = { version, complete: false, strand, exons, introns: new Map(), intronsByTranscript: new Map() };
  const byTranscript = new Map();
  for (const exon of exonFeatures) { if (!byTranscript.has(exon[4])) byTranscript.set(exon[4], []); byTranscript.get(exon[4]).push(exon); }
  for (const [transcript, txExons] of byTranscript) {
    txExons.sort((a, b) => a[1] - b[1]);
    for (let i = 1; i < txExons.length; i++) {
      const start = txExons[i - 1][2], end = txExons[i][1]; if (end <= start) continue;
      const interval = `${start}:${end}`; if (!model.introns.has(interval)) model.introns.set(interval, { start, end, transcripts: new Set(), flanks: new Map(), id: "" });
      const intron = model.introns.get(interval);
      intron.transcripts.add(transcript);
      intron.flanks.set(transcript, [txExons[i - 1].slice(1, 3), txExons[i].slice(1, 3)]);
    }
  }
  const introns = [...model.introns.entries()].sort((a, b) => a[1].start - b[1].start);
  const intronIds = refseqNumbers(introns.map(([, record]) => record), "I", strand);
  introns.forEach(([, record], index) => {
    record.id = intronIds[index];
    record.strand = strand;
    for (const transcript of record.transcripts) {
      if (!model.intronsByTranscript.has(transcript)) model.intronsByTranscript.set(transcript, []);
      model.intronsByTranscript.get(transcript).push(record);
    }
  });
  const txMetadata = new Map(features.filter(feature => feature[0] === "t" && feature[3] === geneId).map(feature => [feature[4], feature])), cdsByTranscript = new Map();
  for (const feature of features) if (feature[0] === "c" && feature[3] === geneId) { if (!cdsByTranscript.has(feature[4])) cdsByTranscript.set(feature[4], []); cdsByTranscript.get(feature[4]).push(feature); }
  model.exonNumberByTranscript = new Map();
  for (const [transcript, txExons] of byTranscript) {
    const orderedTx = txExons.slice().sort((a, b) => (txMetadata.get(transcript)?.[7] || strand) === "-" ? b[1] - a[1] || b[2] - a[2] : a[1] - b[1] || a[2] - b[2]);
    model.exonNumberByTranscript.set(transcript, new Map(orderedTx.map((exon, index) => [`${exon[1]}:${exon[2]}`, index + 1])));
  }
  for (const [transcript, records] of model.intronsByTranscript) {
    const strand = txMetadata.get(transcript)?.[7] || model.strand;
    for (const [index, record] of records.entries()) {
      records[index] = { ...record, id: numberedFeature("I", transcriptionRank(index, records.length, strand)) };
    }
  }
  for (const exon of exons.values()) {
    const boundaries = new Set([exon.start, exon.end]);
    for (const transcript of exon.transcripts) for (const cds of cdsByTranscript.get(transcript) || []) { if (cds[1] > exon.start && cds[1] < exon.end) boundaries.add(cds[1]); if (cds[2] > exon.start && cds[2] < exon.end) boundaries.add(cds[2]); }
    const cuts = [...boundaries].sort((a, b) => a - b); exon.annotationSegments = [];
    for (let index = 1; index < cuts.length; index++) {
      const start = cuts[index - 1], end = cuts[index], classes = new Set(), classByTranscript = new Map();
      for (const transcriptId of exon.transcripts) {
        const transcript = txMetadata.get(transcriptId), cds = cdsByTranscript.get(transcriptId) || [], coding = cds.some(feature => feature[1] <= start && feature[2] >= end);
        let functionalClass;
        if (coding) functionalClass = "coding";
        else if (cds.length) {
          const first = Math.min(...cds.map(feature => feature[1])), last = Math.max(...cds.map(feature => feature[2]));
          if (transcript?.[7] === "-" ? start >= last : end <= first) functionalClass = "utr5";
          else if (transcript?.[7] === "-" ? end <= first : start >= last) functionalClass = "utr3";
          else functionalClass = "unknown";
        } else functionalClass = classifyGeneBiotype(transcript?.[6]) === "protein-coding" ? "unknown" : "noncoding";
        classByTranscript.set(transcriptId, functionalClass); classes.add(functionalClass);
      }
      const visibleClass = classes.size === 1 ? [...classes][0] : classes.size ? "unknown" : "noncoding";
      exon.annotationSegments.push({ start, end, classes, classByTranscript, kind: visibleClass });
    }
  }
  for (const intron of model.introns.values()) {
    const spanning = [...exons.values()].filter(exon => exon.start < intron.start && exon.end > intron.end);
    intron.retentionTranscripts = [...new Set(spanning.flatMap(exon => [...exon.transcripts]))]
      .filter(id => !locusLinks && !intron.transcripts.has(id));
    intron.retained = intron.retentionTranscripts.length > 0;
  }
  model.transcriptIds = [...byTranscript.keys()].sort();
  const { blocks } = displayedGeneIntervals(model);
  model.sequenceSpliceSites = annotateSpliceSites(model.introns, blocks, model.strand);
  for (const block of blocks) {
    const sites = new Map();
    for (const site of [...block.donors, ...block.acceptors]) if (site.internal) {
      if (!sites.has(site.edge)) sites.set(site.edge, { bp: site.edge, donors: [], acceptors: [], roles: [] });
      const at = sites.get(site.edge);
      at.roles.push(site);
      if (site.donor) { at.donorLabel = site.label; at.donors = [...site.accessions]; }
      else { at.acceptorLabel = site.label; at.acceptors = [...site.accessions]; }
    }
    block.spliceSites = [...sites.values()].sort((a, b) => a.bp - b.bp);
  }
  const junctions = [...model.introns.values()].filter(intron => {
    const key = `${intron.start}:${intron.end}`;
    return locusLinks ? locusLinks.has(key) || ordinaryLinks.has(key) : intron.alternative;
  }).sort((a, b) => a.start - b.start || a.end - b.end);
  // Interval partitioning: retire every lane whose right edge is before this
  // junction, then reuse the lowest stable lane id. This is optimal for
  // intervals and avoids the extra lanes produced by first-fit in span order.
  const active = [], free = [], lanes = [];
  const heapPush = (heap, value, less) => { let i = heap.length; heap.push(value); while (i) { const parent = (i - 1) >> 1; if (!less(heap[i], heap[parent])) break; [heap[i], heap[parent]] = [heap[parent], heap[i]]; i = parent; } };
  const heapPop = (heap, less) => { const first = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const left = i * 2 + 1, right = left + 1; let next = i; if (left < heap.length && less(heap[left], heap[next])) next = left; if (right < heap.length && less(heap[right], heap[next])) next = right; if (next === i) break; [heap[i], heap[next]] = [heap[next], heap[i]]; i = next; } } return first; };
  const activeLess = (a, b) => a.end < b.end || (a.end === b.end && a.lane < b.lane), laneLess = (a, b) => a < b;
  for (const junction of junctions) {
    while (active.length && active[0].end <= junction.start) heapPush(free, heapPop(active, activeLess).lane, laneLess);
    const lane = free.length ? heapPop(free, laneLess) : lanes.length;
    if (lane === lanes.length) lanes.push([]);
    lanes[lane].push(junction); junction.lane = lane; heapPush(active, { end: junction.end, lane }, activeLess);
  }
  const laneSpans = lanes.map(items => items.reduce((sum, junction) => sum + junction.end - junction.start, 0) / Math.max(1, items.length));
  const laneOrder = lanes.map((_, lane) => lane).sort((a, b) => laneSpans[a] - laneSpans[b] || a - b), laneRemap = new Map(laneOrder.map((lane, index) => [lane, index]));
  for (const junction of junctions) junction.lane = laneRemap.get(junction.lane);
  for (const junction of junctions) {
    const key = `${junction.start}:${junction.end}`;
    junction.strand = model.strand;
    junction.sharedLink = locusLinks?.get(key);
    if (!junction.sharedLink && ordinaryLinks) junction.skipped = ordinaryLinks.get(key)?.skipped || junction.skipped;
  }
  model.junctions = junctions; model.junctionLaneCount = lanes.length;
  const chr = state.data?.chromosomes.find(item => item.name === String(chromosome));
  model.complete = Boolean(gene && chr && geneAnnotationTilesReady(chr, gene));
  displayedGeneIntervals(model);
  state.geneExonModels.set(key, model); while (state.geneExonModels.size > 512) state.geneExonModels.delete(state.geneExonModels.keys().next().value); return model;
}
function cdsCoordinateMap(transcriptId, strand, features) {
  const key = `${transcriptId}:${strand}`;
  if (state.cdsCoordinateMaps.has(key)) return state.cdsCoordinateMaps.get(key);
  const blocks = features.filter(f => ["c", "z"].includes(f[0]) && f[4] === transcriptId).sort((a, b) => strand === "+" ? a[1] - b[1] : b[1] - a[1]);
  let offset = 0;
  const mapped = blocks.map(feature => { const block = { feature, offset, length: feature[2] - feature[1] }; offset += feature[2] - feature[1]; return block; });
  const coordinates = new Int32Array(offset);
  for (const block of mapped) for (let i = 0; i < block.length; i++) coordinates[block.offset + i] = strand === "+" ? block.feature[1] + i : block.feature[2] - 1 - i;
  const result = { blocks: mapped, length: offset, coordinateAt(index) { return index >= 0 && index < coordinates.length ? coordinates[index] : null; }, aminoIndicesInInterval(start, end) {
    const indices = new Set();
    for (const block of mapped) {
      if (block.feature[2] <= start || block.feature[1] >= end) continue;
      const lo = strand === "+" ? block.offset + Math.max(0, start - block.feature[1]) : block.offset + Math.max(0, block.feature[2] - end);
      const hi = strand === "+" ? block.offset + Math.min(block.length, end - block.feature[1]) : block.offset + Math.min(block.length, block.feature[2] - start);
      for (let aa = Math.max(0, Math.floor(lo / 3) - 1); aa <= Math.min(Math.ceil(hi / 3), Math.ceil(coordinates.length / 3) - 1); aa++) indices.add(aa);
    }
    return [...indices].sort((a, b) => a - b);
  } };
  state.cdsCoordinateMaps.set(key, result); return result;
}
function displayedGeneIntervals(model) {
  if (model.displayIntervals) return model.displayIntervals;
  const blocks = [], gaps = [];
  for (const exon of [...model.exons.values()].sort((a, b) => a.start - b.start || a.end - b.end)) {
    let block = blocks.at(-1);
    if (!block || exon.start > block.end) {
      if (block) {
        const annotated = model.introns.get(`${block.end}:${exon.start}`);
        gaps.push({ start: block.end, end: exon.start, annotated });
      }
      block = { start: exon.start, end: exon.end, members: [], donors: [], acceptors: [] };
      blocks.push(block);
    }
    block.end = Math.max(block.end, exon.end);
    block.members.push(exon);
  }
  const blockIds = refseqNumbers(blocks.map(block => ({ transcripts: block.members.flatMap(exon => [...exon.transcripts]) })), "E", model.strand);
  for (const [index, block] of blocks.entries()) {
    block.id = blockIds[index];
    const segments = block.members.flatMap(exon => exon.annotationSegments);
    const cuts = [...new Set([block.start, block.end, ...segments.flatMap(segment => [segment.start, segment.end])])].sort((a, b) => a - b);
    block.segments = cuts.slice(1).map((end, i) => {
      const start = cuts[i], support = new Map();
      for (const segment of segments) if (segment.start < end && segment.end > start) {
        for (const [accession, kind] of segment.classByTranscript) {
          if (!support.has(kind)) support.set(kind, new Set());
          support.get(kind).add(accession);
        }
      }
      const kinds = functionOrder.filter(kind => support.has(kind));
      if (!kinds.length) kinds.push("unknown");
      return { start, end, kinds, support };

    });
    block.transcripts = [...new Set(block.members.flatMap(exon => [...exon.transcripts]))];
  }
  return model.displayIntervals = { blocks, gaps, retained: [...model.introns.values()].filter(intron => intron.retained) };
}
const sharedLocusCache = new WeakMap();
function sharedLoci(chr, features) {
  if (!features) return [];
  if (sharedLocusCache.has(features)) return sharedLocusCache.get(features);
  const loci = discoverSharedLoci(features, state.genesById).filter(locus =>
    locus.members.every(gene => geneAnnotationTilesReady(chr, gene)));
  for (const locus of loci) {
    const ids = new Set(locus.members.map(gene => gene[5]));
    const start = Math.min(...locus.members.map(gene => gene[1])), end = Math.max(...locus.members.map(gene => gene[2]));
    const first = locus.members[0], family = first[4].match(/^PCDH[AG]/)?.[0];
    const name = family && locus.members.every(gene => gene[4].startsWith(family)) ? family + " shared locus" : first[4] + " shared locus";
    const id = "shared:" + [...ids].sort().join(",");
    locus.span = [chr.name, start, end, first[3], name, id, first[6]];
    locus.span.sharedLocus = locus;
    locus.ids = ids;
    const aggregate = family && state.genesById.get((family + "@").toLowerCase());
    if (aggregate?.[0] === chr.name && aggregate[1] < end && aggregate[2] > start) ids.add(aggregate[5]);
    locus.firstExons = new Map(locus.paths.map(path => [path[0][3], path[0]]));
    locus.links = new Map();
    locus.owners = new Map();
    for (const path of locus.paths) {
      const [a, b] = path, key = `${Math.min(a[2], b[2])}:${Math.max(a[1], b[1])}`;
      if (!locus.links.has(key)) locus.links.set(key, { genes: new Set(), upstream: a.slice(1, 3), downstream: b.slice(1, 3) });
      locus.links.get(key).genes.add(state.genesById.get(String(a[3]).toLowerCase())[4]);
    }
    const combined = [];
    for (const feature of features) if (ids.has(feature[3]) && feature[3] !== aggregate?.[5]) {
      locus.owners.set(feature[4], feature[3]);
      const row = [...feature]; row[3] = id; combined.push(row);
    }
    const ordinary = new Map();
    for (const gene of locus.members) for (const junction of geneExonModel(chr.name, gene[5], features).junctions) {
      ordinary.set(`${junction.start}:${junction.end}`, junction);
    }
    locus.model = geneExonModel(chr.name, id, combined, locus.links, ordinary);
  }
  sharedLocusCache.set(features, loci);
  return loci;
}
function inspectSharedLocus(locus) {
  state.sequencePropertiesRequest++;
  contextEl.replaceChildren();
  const title = document.createElement("strong"), list = document.createElement("div"), details = document.createElement("small");
  title.textContent = locus.span[4];
  list.className = "region-catalog";
  for (const gene of locus.members) {
    const button = document.createElement("button");
    button.className = "result"; button.textContent = gene[4];
    button.onclick = () => { openGeneArchitecture(gene); };
    list.append(button);
  }
  details.textContent = `chr${locus.span[0]}:${(locus.span[1] + 1).toLocaleString()}–${locus.span[2].toLocaleString()} · ${locus.members.length} member genes · shared downstream exon chains`;
  contextEl.append(title, details, list); contextEl.classList.add("show", "molecular-context");
  draw();
}
function assignLocusFeature(feature, locus, transcripts) {
  if (!locus) return;
  const ids = [...new Set([...transcripts].map(id => locus.owners.get(id)).filter(Boolean))];
  feature.selectionOwner = locus.span[5];
  feature[3] = ids[0] || locus.members[0][5];
  feature.locusGenes = locus.members.filter(gene => ids.includes(gene[5]));
}
function splicePairLabel(junction) {
  return `${junction.donor.exonId}:${junction.donor.label} → ${junction.acceptor.exonId}:${junction.acceptor.label}`;
}

function spliceJunctionDescription(junction) {
  const parts = [];
  if (junction.sharedLink) parts.push([...junction.sharedLink.genes].join(", "));
  if (junction.donor.alternative) parts.push("Alternative donor");
  if (junction.acceptor.alternative) parts.push("Alternative acceptor");
  if (junction.skipped.length) parts.push(`Skips ${junction.skipped.join(", ")}`);
  const partial = junction.excludedExons.filter(exon => !exon.complete);
  if (partial.length) parts.push(`Partial exclusion: ${partial.map(exon => exon.exonId).join(", ")}`);
  if (junction.retained) parts.push("Intron retained in other isoforms");
  return parts.join(" · ") || "Annotated intron removal";
}

function spliceExclusionsText(junction) {
  return junction.excludedExons.map(({ exonId, start, end, complete }) =>
    `${exonId} ${complete ? "complete" : "partial"} ${(start + 1).toLocaleString()}–${end.toLocaleString()}`).join("; ");
}

function excludedExonCartoon(junction, project, y, transcript) {
  return junction.excludedExons.map(exon => {
    const { start, end, complete } = exon, x = Math.min(project(start), project(end)), width = Math.abs(project(end) - project(start));
    return `<rect x="${x}" y="${y - 4}" width="${width}" height="8" fill="none" stroke="${transcriptColors.junction}" stroke-dasharray="${complete ? "3 2" : "1 2"}" data-feature="excluded" data-start="${start}" data-end="${end}" data-tx="${transcript}"><title>${exon.exonId} ${complete ? "complete" : "partial"} exclusion · ${start + 1}–${end} · ${transcript}</title></rect>`;
  }).join("");
}

function spliceJunctionDetail(junction, transcript) {
  const accession = junction.flanks.has(transcript) ? transcript : junction.transcripts.values().next().value;
  const flanks = junction.flanks.get(accession);
  const project = bp => 5 + (bp - flanks[0][0]) * 230 / (flanks[1][1] - flanks[0][0]);
  const left = project(junction.start), right = project(junction.end), shoulder = Math.min(7, (right - left) / 3);
  const exons = flanks.map(([start, end]) => `<rect x="${project(start)}" y="21" width="${project(end) - project(start)}" height="8" fill="currentColor"/>`).join("");
  const cartoon = `<svg viewBox="0 0 240 33" width="240" height="33" style="max-width:100%" role="img" aria-label="Annotated exons and bypassed exon segments for ${accession}"><path d="M${left},25 L${left + shoulder},6 L${right - shoulder},6 L${right},25" fill="none" stroke="${transcriptColors.junction}"/>${exons}${excludedExonCartoon(junction, project, 25, accession)}</svg>`;
  const excluded = spliceExclusionsText(junction);
  return `<span class="tx-title">${splicePairLabel(junction)} · ${spliceJunctionDescription(junction)}</span>${cartoon}
    <small>Donor ${junction.donor.edge.toLocaleString()} → acceptor ${junction.acceptor.edge.toLocaleString()} · 0-based boundaries</small>
    ${excluded ? `<small>Excluded exonic sequence · ${excluded}</small>` : ""}
    <details><summary>${junction.transcripts.size} supporting transcript(s)</summary><small>${[...junction.transcripts].join(", ")}</small></details>
    ${junction.retained ? `<small>Retained in ${junction.retentionTranscripts.join(", ")}</small>` : ""}`;
}

function junctionShoulderGap(occupied, coordinate, direction, scale, preferNearest = true) {
  const clearance = 2 / scale;
  let low = 0, high = occupied.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (occupied[mid].end + clearance < coordinate) low = mid + 1; else high = mid;
  }
  const interval = occupied[low];
  if (!interval || coordinate < interval.start - clearance) return coordinate;
  let gap = direction > 0 ? interval.end + clearance : interval.start - clearance;
  for (let i = low + direction; i >= 0 && i < occupied.length; i += direction) {
    const next = occupied[i];
    if (direction > 0 ? gap < next.start - clearance : gap > next.end + clearance) break;
    gap = direction > 0 ? next.end + clearance : next.start - clearance;
  }
  const other = direction > 0 ? interval.start - clearance : interval.end + clearance;
  const neighbor = occupied[low - direction];
  const otherFree = !neighbor || (direction > 0 ? other > neighbor.end + clearance : other < neighbor.start - clearance);
  return preferNearest && otherFree && Math.abs(other - coordinate) < Math.abs(gap - coordinate) ? other : gap;
}

function spliceJunctionPath(junction, offset, normal, side, height, shoulderRun, band) {
  const scale = state.view.scale, shoulder = shoulderRun / scale;
  const point = (bp, depth) => perpendicularPoint(worldPoint(bp), normal, side, depth);
  const { start, end } = junction;
  const a = point(start, offset), b = point(end, offset);
  let from = start + shoulder, to = end - shoulder;
  if (!band || offset >= band.outer || offset + height <= band.inner) {
    const a1 = point(from, offset + height), b1 = point(to, offset + height);
    return { a, b, a1, b1, path: [a, a1, b1, b] };
  }
  from = junctionShoulderGap(band.occupied, from, 1, scale);
  to = junctionShoulderGap(band.occupied, to, -1, scale);
  if (Math.abs(to - from) * scale < 3) {
    to = junctionShoulderGap(band.occupied, to + 4 / scale, 1, scale, false);
  }
  const plateau = offset + height;
  const inner = Math.max(offset, band.inner - 1), outer = band.outer + 1;
  const a1 = point(from, plateau), b1 = point(to, plateau);
  return { a, b, a1, b1, path: [a, point(from, inner), point(from, outer), a1,
    b1, point(to, outer), point(to, inner), b] };
}

function strokeJunctionPath(path, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
  ctx.stroke();
}

function drawUnifiedGeneArchitecture(chr, gene, features, lo, hi, normal, baseOffset, stackLane = 0, stackCount = 1, stackOffsetPx = 0, graphDepth = 0, renderLevel = 2, locus = null) {
  if (!locus && !geneAnnotationTilesReady(chr, gene)) return;
  const graphStarted = performance.now(), modelStarted = performance.now(), model = locus?.model || geneExonModel(chr.name, gene[5], features), modelLookupMs = performance.now() - modelStarted, side = geneSide(gene[3]);
  const offset = side * (baseOffset + stackOffsetPx);
  const base = point => perpendicularPoint(point, normal, side, baseOffset + stackOffsetPx);
  const vector = { x: normal.x * side, y: normal.y * side };
  const selectedGene = state.selected?.[0] === chr.name ? state.selected : null;
  const expandedGene = selectedGene && isoformsShown(selectedGene) && !isoformTracksWait() ? selectedGene : null;
  // With every gene open, its isoforms take the place of its junction arcs.
  const junctions = everyGeneOpen() || expandedGene && gene[5] === expandedGene[5] ? [] :
    expandedGene && locus?.ids.has(expandedGene[5]) ?
      (model.junctions || []).filter(junction =>
        [...junction.transcripts].some(id => locus.owners.get(id) !== expandedGene[5])) : model.junctions || [];
  const { blocks, gaps, retained } = displayedGeneIntervals(model);
  const same = (kind, interval) => state.hoveredFeature?.[0] === kind && (locus ? locus.ids.has(state.hoveredFeature[3]) : state.hoveredFeature[3] === gene[5]) && state.hoveredFeature[1] === interval.start && state.hoveredFeature[2] === interval.end;
  const hoveredBlock = blocks.find(block => same("e", block));
  const bypassedByHoveredExon = hoveredBlock ? new Set(junctions.filter(junction => junction.start <= hoveredBlock.start && junction.end >= hoveredBlock.end).map(junction => `${junction.start}:${junction.end}`)) : null;
  const hoveredJunction = state.hoveredFeature?.[0] === "s" && (locus ? locus.ids.has(state.hoveredFeature[3]) : state.hoveredFeature[3] === gene[5]) ? state.hoveredFeature.spliceJunction : null;
  const hoveredSite = state.hoveredFeature?.[3] === gene[5] ? state.hoveredFeature.spliceSite : null;
  const siteJunctions = new Set(hoveredSite?.junctions.map(j => `${j.start}:${j.end}`));
  ctx.save(); clipOutsideTranslation(state.translationLayout);
  const projectInterval = interval => [base(worldPoint(Math.max(lo, interval.start))), base(worldPoint(Math.min(hi, interval.end)))];
  // An outlined part keeps coordinates and screen segment clipped together, running
  // slightly past the viewport so an exon continuing off screen has no closing edge.
  const edge = 6 / state.view.scale;
  const visiblePart = (from, to, half) => {
    const start = Math.max(lo - edge, from), end = Math.min(hi + edge, to);
    return start < end ? [{ start, end, half, segment: [base(worldPoint(start)), base(worldPoint(end))] }] : [];
  };
  const stroke = ([a, b], color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "butt";
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  };
  for (const gap of gaps) {
    if (gap.end <= lo || gap.start >= hi) continue;
    const path = projectInterval(gap);
    const feature = ["i", gap.start, gap.end, gene[5], "", gap.annotated ? "Annotated intron" : "Genomic gap between displayed exons", "intron", gene[3]];
    feature.transcriptIds = [...(gap.annotated?.transcripts || [])];
    feature.sharedIntron = gap.annotated;
    if (gap.annotated) feature[5] += ` · Shared intron ${gap.annotated.id}`;
    assignLocusFeature(feature, locus, feature.transcriptIds);
    if (pathOnScreen(path)) legendArchitecture.add("intron");
    const lit = same("i", gap) || siteJunctions.has(`${gap.start}:${gap.end}`);
    stroke(path, lit ? "#50E5C7" : transcriptColors.intron, lit ? 3 : 1.1);
    if (state.intronHitboxDebug) stroke(path, "#48D9FF22", 26);
    state.unifiedFeatureHits.push({ unified: true, kind: "intron", path, tolerance: 13, halfHeight: 13, feature });
  }
  const viewportSpan = state.view.visibleBounds().maxX - state.view.visibleBounds().minX;
  const geneCoverage = (gene[2] - gene[1]) / Math.max(1, viewportSpan);
  const geneScale = state.viewpoint === "transcripts" || state.viewpoint === "sequence" || renderLevel >= 2;
  const spliceMarks = [];
  for (const block of blocks) {
    if (block.end <= lo || block.start >= hi) continue;
    const [a, b] = projectInterval(block);
    for (const part of block.segments) if (part.end > lo && part.start < hi) transcriptBlock(...projectInterval(part), part.kinds, architectureExonHeight);
    const fine = geneScale && (geneCoverage >= (block.fineSelection ? .68 : .78) ||
      state.view.scale >= (block.fineSelection ? .017 : .022));
    block.fineSelection = fine;
    const separation = (block.splitSelection ? 8 : 10) / state.view.scale;
    const eligible = fine ? block.spliceSites.filter((site, index, sites) =>
      site.bp - (sites[index - 1]?.bp ?? block.start) >= separation &&
      (sites[index + 1]?.bp ?? block.end) - site.bp >= separation) : [];
    block.splitSelection = eligible.length > 0;
    spliceMarks.push(...eligible.map(site => ({ site, block })));
    const bounds = [block.start, ...eligible.map(site => site.bp), block.end];
    for (let i = 1; i < bounds.length; i++) {
      const start = bounds[i - 1], end = bounds[i];
      if (start >= hi || end <= lo) continue;
      const members = block.members.filter(exon => exon.start < end && exon.end > start);
      const transcripts = [...new Set(members.flatMap(exon => [...exon.transcripts]))];
      const name = eligible.length ? "Splice-site-bounded exonic segment" : "Combined exonic interval";
      const feature = ["e", start, end, gene[5], "", name, eligible.length ? "exon segment" : "combined exon", gene[3]];
      feature.combinedExons = members;
      feature.transcriptIds = transcripts;
      feature.combinedExonId = block.id;
      if (eligible.length) feature.spliceSites = eligible.filter(site => site.bp === start || site.bp === end);
      const parts = block.segments.filter(part => part.start < end && part.end > start);
      feature.mixedParts = parts.filter(part => part.kinds.length > 1);
      assignLocusFeature(feature, locus, transcripts);
      if (locus) feature[5] = name + " · " + feature.locusGenes.map(g => g[4]).join(", ");
      const visualParts = parts.flatMap(part => visiblePart(Math.max(start, part.start), Math.min(end, part.end),
        part.kinds.length === 1 && ["utr5", "utr3"].includes(part.kinds[0]) ?
          architectureExonHeight / 4 : architectureExonHeight / 2));
      if (same("e", { start, end })) strokeExonParts(visualParts, "#50E5C7", 1.5);
      state.unifiedFeatureHits.push({ unified: true, segment: projectInterval({ start, end }), feature, visualParts });
    }
    if (state.featureLabels) state.sequenceAnnotationLabels?.exons.push({
      a, b, side, half: architectureExonHeight / 2, text: block.id,
    });
  }
  for (const intron of retained) if (intron.end > lo && intron.start < hi) {
    const segment = projectInterval(intron);
    const supporters = new Set(intron.retentionTranscripts), visualParts = [];
    for (const block of blocks) for (const part of block.segments) {
      const start = Math.max(part.start, intron.start), end = Math.min(part.end, intron.end);
      if (start >= end || start >= hi || end <= lo) continue;
      const kinds = part.kinds.filter(kind => [...(part.support.get(kind) || [])].some(id => supporters.has(id)));
      const segment = projectInterval({ start, end });
      transcriptBlock(...segment, kinds.length ? kinds : "retained", architectureExonHeight, true);
      visualParts.push(...visiblePart(start, end, architectureExonHeight / 2));
    }
    const feature = ["e", intron.start, intron.end, gene[5], "", "Retained intron", "retained intron", gene[3]];
    feature.transcriptIds = intron.retentionTranscripts;
    assignLocusFeature(feature, locus, feature.transcriptIds);
    if (same("e", intron)) strokeExonParts(visualParts, "#50E5C7", 1.5);
    state.unifiedFeatureHits.push({ unified: true, segment, feature, retained: true, visualParts });
  }
  for (const { site } of spliceMarks) {
    if (site.bp < lo || site.bp > hi) continue;
    const p = base(worldPoint(site.bp));
    for (const [index, role] of site.roles.entries()) {
      const outer = perpendicularPoint(p, normal, side, (index + 1) * architectureExonHeight / (2 * site.roles.length));
      const inner = perpendicularPoint(p, normal, side, index * architectureExonHeight / (2 * site.roles.length));
      stroke([inner, outer], hoveredSite === role ? "#54F1D2" : "#E8D0A1", 1);
      if (!locus) state.architectureSpliceHits.push({ point: outer, feature: spliceSiteFeature(gene, role) });
    }
  }
  // A hovered intron can bypass an entire combined exon or only a piece of one.
  if (hoveredJunction) for (const excluded of hoveredJunction.excludedExons || []) {
    if (excluded.end <= lo || excluded.start >= hi) continue;
    ctx.save(); ctx.globalAlpha *= .45; ctx.setLineDash([3, 2]);
    stroke(projectInterval(excluded), "#54F1D2", architectureExonHeight);
    ctx.restore();
  }
  ctx.restore();

  const proteinBand = state.translationLayout?.proteinBand;
  const depth = Math.abs(offset);
  const routeBand = proteinBand?.side === side && depth < proteinBand.outer ? proteinBand : null;
  const routeLift = routeBand ? Math.max(0, routeBand.outer - depth + 3) : 0;
  const { available, spacing: laneSpacing, extent: graphExtentPx } = spliceGraphDimensions(model, Math.max(8, graphDepth - routeLift));
  const lineWidth = 1.35;
  const graphState = { gene: gene[4], chromosome: chr.name, totalJunctions: junctions.length, requiredLanes: model.junctionLaneCount, visibleJunctions: junctions.filter(j => j.end > lo && j.start < hi).length, laneSpacingPx: +laneSpacing.toFixed(2), maxLaneSpacingPx: state.spliceSpacing, junctionColor: transcriptColors.junction, availableDepthPx: +available.toFixed(1), graphExtentPx: +graphExtentPx.toFixed(1), featureOffsetPx: +Math.abs(offset).toFixed(1), stackLane, stackCount, fitsAvailableDepth: graphExtentPx <= available + .1, modelLookupMs: +modelLookupMs.toFixed(3), drawMs: 0, bundledJunctions: 0, labelledJunctions: 0, junctionPaths: [] };
  state.spliceGraphStates.push(graphState);
  const placedJunctionLabels = [];
  for (const junction of junctions) {
    if (junction.end <= lo || junction.start >= hi) continue;
    const projectedSpan = (junction.end - junction.start) * state.view.scale;
    junction.neighborhoodVisible = projectedSpan >= (junction.neighborhoodVisible ? 13 : 18);
    if (renderLevel === 1 && !junction.neighborhoodVisible) continue;
    const length = projectedSpan, laneIndex = junction.lane;
    const height = 5 + (laneIndex + 1) * laneSpacing + routeLift;
    const shoulderRun = Math.min(22, length * .3, Math.max(1.5, height / Math.tan(68 * Math.PI / 180)));
    const { a, b, a1, b1, path } = spliceJunctionPath(junction, depth, normal, side, height, shoulderRun, routeBand);
    let labelArea = null;
    const hovered = hoveredJunction === junction || siteJunctions.has(`${junction.start}:${junction.end}`) ||
      bypassedByHoveredExon?.has(`${junction.start}:${junction.end}`);
    strokeJunctionPath(path, hovered ? "#54F1D2" : transcriptColors.junction, hovered ? 2.1 : lineWidth);
    if (hovered) { ctx.strokeStyle = "#54F1D2"; ctx.lineWidth = 2.2; for (const boundary of [a, b]) { ctx.beginPath(); ctx.moveTo(boundary.x - normal.x * 7, boundary.y - normal.y * 7); ctx.lineTo(boundary.x + normal.x * 7, boundary.y + normal.y * 7); ctx.stroke(); } }
    const sharedLabel = junction.sharedLink && [...junction.sharedLink.genes].join(", ");
    const skipped = junction.skipped, first = skipped[0]?.replace(/^E0*/, "E") || "?", last = skipped.at(-1)?.replace(/^E0*/, "E") || first, consecutive = skipped.length > 1 && Number(last.slice(1)) - Number(first.slice(1)) === skipped.length - 1, concise = !skipped.length ? splicePairLabel(junction) : (skipped.length === 1 ? `Δ${first}` : consecutive ? `Δ${first}–${last}` : `Δ${skipped.map(id => id.replace(/^E0*/, "E")).join(",")}`);
    const partial = junction.excludedExons.some(exon => !exon.complete);
    const labelSize = clamp(laneSpacing - .9, 5.5, 9.5);
    const supportLabel = partial ? `${concise} · ${splicePairLabel(junction)}` : `${concise} · ${junction.transcripts.size}`;
    const compactLabel = partial ? splicePairLabel(junction) : skipped.length > 1 ? `Δ${first}+${skipped.length - 1}` : concise;
    ctx.font = `600 ${labelSize}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const sharedCaption = sharedLabel ? `${concise}  ${sharedLabel}` : "";
    const availableLabelWidth = Math.max(0, Math.abs(b1.x - a1.x) - 6), label = state.spliceLabels && (sharedLabel || skipped.length) ? (sharedLabel ? [sharedCaption] : (partial ? [supportLabel, compactLabel] : [supportLabel, concise, compactLabel])).find(candidate => ctx.measureText(candidate).width <= Math.min(108, availableLabelWidth)) : null;
    if (label) {
      const textWidth = ctx.measureText(label).width, centerX = (a1.x + b1.x) / 2;
      const mid = { x: centerX + vector.x * laneSpacing * .5, y: (a1.y + b1.y) / 2 + vector.y * laneSpacing * .5 };
      const segmentLeft = Math.min(a1.x, b1.x), segmentRight = Math.max(a1.x, b1.x), minCenter = segmentLeft + textWidth / 2 + 3, maxCenter = segmentRight - textWidth / 2 - 3;
      const maxOffset = Math.max(0, (maxCenter - minCenter) / 2), step = Math.min(maxOffset, textWidth * .5 + 5), center = clamp(mid.x, minCenter, maxCenter);
      const candidateOffsets = maxCenter >= minCenter ? (sharedLabel ? [0] : [0, -step, step, -2 * step, 2 * step]) : [];
      for (const offset of candidateOffsets) {
        const x = center + offset;
        if (x < minCenter || x > maxCenter) continue;
        const box = { left: x - textWidth / 2 - 3, right: x + textWidth / 2 + 3, top: mid.y - labelSize * .43, bottom: mid.y + labelSize * .43 };
        if (translationIntersectsBox(state.translationLayout, box.left, box.top, box.right, box.bottom) || box.left < 8 || box.right > canvas.clientWidth - 8 || box.top < 0 || box.bottom > canvas.clientHeight || placedJunctionLabels.some(other => box.right > other.left && box.left < other.right && box.bottom > other.top && box.top < other.bottom)) continue;
        placedJunctionLabels.push(box);
        state.sequenceAnnotationLabels?.occupied.push(box);
        ctx.fillStyle = hovered ? "#50E5C7" : transcriptColors.junction;
        ctx.fillText(label, x, mid.y);
        if (sharedLabel) {
          const labelStart = x - textWidth / 2;
          let prefix = concise + "  ";
          labelArea = { ...box, right: labelStart + cachedTextWidth(prefix) };
          for (const symbol of junction.sharedLink.genes) {
            const member = locus.members.find(gene => gene[4] === symbol);
            const left = labelStart + cachedTextWidth(prefix);
            prefix += symbol;
            if (member) state.locusLabelHits.push({ ...box, left, right: labelStart + cachedTextWidth(prefix), member });
            prefix += ", ";
          }
        }
        graphState.labelledJunctions++; break;
      }
    }
    ctx.textBaseline = "alphabetic";
    const branchFeature = ["s", junction.start, junction.end, gene[5], junction.transcripts.values().next().value, `${sharedCaption || concise} · ${junction.transcripts.size} transcript accessions`, "alternative splice junction", junction.strand, 0];
    const tolerance = Math.max(1.35, Math.min(6, laneSpacing * .44));
    assignLocusFeature(branchFeature, locus, junction.transcripts);
    if (sharedLabel) {
      branchFeature[6] = "Shared downstream exon junction";
      branchFeature[5] += ` · upstream exon ${junction.sharedLink.upstream[0] + 1}–${junction.sharedLink.upstream[1]} · downstream exon ${junction.sharedLink.downstream[0] + 1}–${junction.sharedLink.downstream[1]} · donor boundary ${junction.strand === "+" ? junction.start : junction.end} · acceptor boundary ${junction.strand === "+" ? junction.end : junction.start} (0-based boundaries)`;
    }
    branchFeature.spliceJunction = junction;
    if (labelArea) state.unifiedFeatureHits.push({ ...labelArea, caption: true, feature: branchFeature });
    state.unifiedFeatureHits.push({ unified: true, junction, path, tolerance, feature: branchFeature });
    if (pathOnScreen(path)) legendArchitecture.add("junction");
    graphState.junctionPaths.push({ start: junction.start, end: junction.end, lane: laneIndex, color: transcriptColors.junction, shoulderPx: +shoulderRun.toFixed(2), heightPx: height, path });
  }
  if (state.architectureGeometryDebug) {
    const anchorBp = Math.max(lo, Math.min(hi, (gene[1] + gene[2]) / 2)), anchor = worldPoint(anchorBp), baseline = base(anchor);
    const labelHit = state.geneLabelHits.find(hit => hit.gene[5] === gene[5]);
    ctx.save(); ctx.setLineDash([3, 2]); ctx.strokeStyle = "#52e6ff"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(anchor.x, anchor.y); ctx.lineTo(baseline.x, baseline.y); ctx.stroke(); ctx.setLineDash([]);
    for (const point of [anchor, baseline]) { ctx.beginPath(); ctx.arc(point.x, point.y, 3, 0, Math.PI * 2); ctx.fillStyle = point === anchor ? "#52e6ff" : "#ff5bd6"; ctx.fill(); }
    const labelDisplacement = labelHit ? `${labelHit.labelOffsetPx.toFixed(0)} px` : "not rendered";
    const debugText = `${gene[4]} · chr${chr.name}:${Math.round(anchorBp) + 1} · baseline ${baseline.x.toFixed(0)},${baseline.y.toFixed(0)} · D ${Math.abs(offset).toFixed(0)} px · label Δ ${labelDisplacement}`;
    const textX = clamp(baseline.x + vector.x * 9, 8, canvas.clientWidth - 8), textY = clamp(baseline.y + vector.y * 9, 12, canvas.clientHeight - 10);
    ctx.font = "10px system-ui"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const textWidth = ctx.measureText(debugText).width; ctx.fillStyle = "#090d12dd"; ctx.fillRect(textX - 3, textY - 8, textWidth + 6, 16);
    ctx.fillStyle = "#d9f7ff"; ctx.fillText(debugText, textX, textY); ctx.restore();
  }
  graphState.drawMs = +(performance.now() - graphStarted).toFixed(3);
}
function drawDetailedFeatures(chr, lo, hi, nx, ny, lane, range, collapsed) {
  const renderLevel = molecularRenderLevel();
  state.unifiedFeatureHits = [];
  // A tile miss must not leave architecture metadata or hit geometry from the
  // previous frame alive. Biological coordinates remain cached in the models;
  // screen-space geometry is rebuilt only for the current visible frame.
  if (!renderLevel || !state.featuresByChr.has(chr.name)) {
    state.lastArchitectureCandidates = []; state.lastArchitectureRendered = [];
    state.spliceGraphStates = []; state.architectureWantedTiles.clear();
    return;
  }
  const features = state.featuresByChr.get(chr.name);
  const visible = visibleFeatures(features, lo, hi), geneZoom = renderLevel >= 1;
  const selectedGene = state.selected?.[0] === chr.name ? state.selected : null;
  if (geneZoom && state.spliceMode !== "off" && !hiddenDiagnosticLayers.has("architecture")) {
    const candidates = (state.spliceMode === "all" ? visibleGenes(state.genesByChr.get(chr.name) || [], lo, hi) : selectedGene ? [selectedGene] : [])
      .filter(gene => !collapsed.has(gene[5]) && geneArchitectureReadable(gene, renderLevel));
    state.lastArchitectureCandidates = candidates.map(gene => gene[5]);
    state.architectureWantedTiles = new Set(candidates.flatMap(gene => geneTileKeys(chr, gene)));
    const ready = candidates.filter(gene => geneAnnotationTilesReady(chr, gene));
    const layout = architectureLayout(state.genesByChr.get(chr.name) || []);
    state.lastArchitectureRendered = []; state.isoformTrackReach = { "+": lane + 54, "-": lane + 54 };
    for (const gene of candidates) if (!geneAnnotationTilesReady(chr, gene)) loadFeatureTiles(chr, gene[1], gene[2]);
    for (const gene of ready) {
      const slot = architectureSlot(layout.get(gene[5]), lane);
      if (slot.depth < 0) continue;
      state.lastArchitectureRendered.push(gene[5]);
      if (gene[5] === selectedGene?.[5]) state.isoformTrackNear = lane + 54 + slot.offset;
      state.isoformTrackReach[gene[3] === "+" ? "+" : "-"] = Math.max(state.isoformTrackReach[gene[3] === "+" ? "+" : "-"], lane + 54 + slot.offset);
      drawUnifiedGeneArchitecture(chr, gene, features, lo, hi, { x: nx, y: ny }, lane + 16 + architectureLabelClearance,
        slot.index, slot.count, slot.offset, slot.depth, renderLevel);
    }
  } else { state.lastArchitectureCandidates = []; state.lastArchitectureRendered = []; state.architectureWantedTiles.clear(); }
  state.lastVisibleFeatureCount = visible.length;
}
const sequenceTileSize = 32_768;
function requestSequenceTile(chromosome, index) {
  const start = index * sequenceTileSize, end = Math.min(state.focus?.length || Infinity, start + sequenceTileSize), key = `${chromosome}:${index}`;
  if (state.sequenceTiles.has(key) || state.sequenceTileLoading.has(key) || state.sequenceTileErrors?.has(key) || end <= start) return;
  const epoch = state.sequenceCacheEpoch, request = state.sequenceReader.fetchSequence(chromosome, start, end).then(sequence => {
    if (epoch !== state.sequenceCacheEpoch) return;
    state.sequenceTiles.set(key, { start, end, sequence });
    while (state.sequenceTiles.size > 80) state.sequenceTiles.delete(state.sequenceTiles.keys().next().value);
    if (state.focus?.name === chromosome) scheduleDraw();
  }).catch(error => {
    state.sequenceTileErrors ||= new Map(); state.sequenceTileErrors.set(key, error.message);
    if (state.focus?.name === chromosome) scheduleDraw();
  }).finally(() => { if (state.sequenceTileLoading.get(key) === request) state.sequenceTileLoading.delete(key); });
  state.sequenceTileLoading.set(key, request);
}
function sequenceWindow(chr, start, end) {
  const length = end - start, bases = new Array(length).fill("N"), loaded = new Uint8Array(length), firstTile = Math.floor(start / sequenceTileSize), lastTile = Math.floor(Math.max(start, end - 1) / sequenceTileSize);
  for (let index = firstTile; index <= lastTile; index++) {
    const key = `${chr.name}:${index}`, tile = state.sequenceTiles.get(key); if (!tile) continue;
    state.sequenceTiles.delete(key); state.sequenceTiles.set(key, tile);
    const left = Math.max(start, tile.start), right = Math.min(end, tile.end); if (right <= left) continue;
    const source = left - tile.start, dest = left - start;
    for (let i = 0; i < right - left; i++) { bases[dest + i] = tile.sequence[source + i] || "N"; loaded[dest + i] = 1; }
  }
  return { sequence: bases.join(""), loaded, start, end };
}
function requestSequenceWindow(chr, start, end) {
  const first = Math.floor(start / sequenceTileSize), last = Math.floor(Math.max(start, end - 1) / sequenceTileSize), center = (start + end) / 2;
  if (state.lastSequenceCenter != null && state.lastSequenceChr === chr.name) state.sequenceDirection = center >= state.lastSequenceCenter ? 1 : -1;
  state.lastSequenceCenter = center; state.lastSequenceChr = chr.name;
  const indices = [];
  for (let index = first - 1; index <= last + 1; index++) if (index >= 0) indices.push(index);
  indices.sort((a, b) => {
    const ac = a >= first && a <= last, bc = b >= first && b <= last;
    if (ac !== bc) return ac ? -1 : 1;
    const ad = (a - (state.sequenceDirection > 0 ? last : first)) * state.sequenceDirection, bd = (b - (state.sequenceDirection > 0 ? last : first)) * state.sequenceDirection;
    return Math.abs(ad) - Math.abs(bd);
  });
  for (const index of indices) requestSequenceTile(chr.name, index);
}
function spliceSiteFeature(gene, site) {
  const { edge, donor } = site, strand = gene[3], role = donor ? "donor" : "acceptor";
  const feature = ["s", edge, edge + 1, gene[5], "", `Splice ${role} ${site.exonId}:${site.label}`, "splice site", strand, 0];
  feature.spliceBoundary = edge; feature.spliceType = role; feature.transcriptIds = [...site.accessions];
  feature.spliceSite = site;
  const start = edge - ((strand === "+") === donor ? 0 : 2);
  if (start >= 0 && start + 2 <= state.focus.length) {
    const { sequence, loaded } = sequenceWindow(state.focus, start, start + 2);
    if (loaded[0] && loaded[1]) feature.spliceMotif = strand === "-" ? reverseComplement(sequence) : sequence;
  }
  return feature;
}

function drawSequenceSpliceSites(genes, models, start, end, step, project, offset, translation) {
  const occupied = state.sequenceAnnotationLabels.occupied;
  const { normal } = translation;
  const { fits, axis, projectBox, scalar } = sequenceAnnotationClearance(translation, 0);
  const axisOrigin = scalar(translation.origin, normal);
  const frameEnd = translation.frameRows.length ? [-1, 1].map(side => {
    const outer = translation.frameRows[side < 0 ? 2 : 5].center;
    const corridor = translation.corridors.find(([low, high]) => low <= outer && high >= outer);
    return side < 0 ? -corridor[0] : corridor[1];
  }) : [-strandBandTop, strandBandBottom];
  function textPlacement(text, font, point) {
    ctx.font = font;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const ink = ctx.measureText(text);
    return { left: point.x - ink.actualBoundingBoxLeft, right: point.x + ink.actualBoundingBoxRight,
      top: point.y - ink.actualBoundingBoxAscent, bottom: point.y + ink.actualBoundingBoxDescent };
  }
  for (const [index, model] of models.entries()) {
    if (!model.complete) continue;
    const gene = genes[index], sites = model.sequenceSpliceSites, strand = model.strand;
    const side = strand === "-" ? 1 : -1;
    const innerLimit = frameEnd[side > 0 ? 1 : 0] + (translation.frameRows.length ? 3 : 5);
    let first = 0, last = sites.length;
    while (first < last) {
      const mid = (first + last) >> 1;
      if (sites[mid].edge < start) first = mid + 1; else last = mid;
    }
    for (let i = first; i < sites.length && sites[i].edge <= end; i++) {
      const site = sites[i], { edge, donor } = site, point = project(edge);
      const along = scalar(point, axis);
      let outerLimit = innerLimit + 30;
      for (const { a, b } of state.geneSpanHits) {
        const first = scalar(a, axis), last = scalar(b, axis), depth = side * (scalar(a, normal) - axisOrigin);
        if (along >= Math.min(first, last) - 6 && along <= Math.max(first, last) + 6 && depth > innerLimit) {
          outerLimit = Math.min(outerLimit, depth - 4);
        }
      }
      const paired = sites[i - 1]?.edge === edge || sites[i + 1]?.edge === edge;
      const preferred = innerLimit + (paired && !donor ? 5 : 0);
      let stem = null;
      for (const size of step >= 1.5 ? [4, 3, 2] : [8, 6, 4, 2]) {
        for (let depth = preferred; depth + size <= outerLimit; depth++) {
          const a = offset(point, side * depth), b = offset(point, side * (depth + size));
          const box = { left: Math.min(a.x, b.x) - .7, right: Math.max(a.x, b.x) + .7,
            top: Math.min(a.y, b.y) - .7, bottom: Math.max(a.y, b.y) + .7 };
          if (fits(box, 4)) { stem = { a, b, box, inner: depth, outer: depth + size }; break; }
        }
        if (stem) break;
      }
      if (!stem) continue;
      const color = donor ? "#e7a06d" : "#82c8e8";
      ctx.strokeStyle = color; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(stem.b.x, stem.b.y); ctx.lineTo(stem.a.x, stem.a.y); ctx.stroke();
      const feature = spliceSiteFeature(gene, site);
      state.sequenceSpliceHits.push({ segment: [stem.a, stem.b], feature });
      occupied.push(stem.box);
      if (step < 1.5) continue;
      function label(text, font, fill, shift, depths) {
        for (const depth of depths) {
          const projected = offset(point, side * depth);
          const at = { x: projected.x + axis.x * shift, y: projected.y + axis.y * shift };
          const box = textPlacement(text, font, at);
          const [low, high] = projectBox(box, normal);
          if ((side > 0 ? high - axisOrigin : axisOrigin - low) > outerLimit || !fits(box, 2, 0)) continue;
          occupied.push(box);
          ctx.fillStyle = fill; ctx.fillText(text, at.x, at.y);
          state.sequenceSpliceHits.push({ box, feature });
          return depth;
        }
        return null;
      }
      const midDepth = (stem.inner + stem.outer) / 2;
      const motifSide = strand === "-" ? -1 : 1;
      const depths = [stem.outer + 5, stem.outer + 6, stem.inner - 5];
      let labelDepth = label(site.label, "8px system-ui", color, 0, depths);
      if (labelDepth === null) {
        // In a tight lane, keep the stem on the boundary and put the text
        // beside it. The motif sits on the opposite side of the stem.
        labelDepth = label(site.label, "8px system-ui", color, -motifSide * 10,
          [midDepth, midDepth + 1, midDepth - 1, midDepth + 2, midDepth - 2, midDepth - 3]);
      }
      if (labelDepth === null || step < 5) continue;
      if (feature.spliceMotif) label(feature.spliceMotif, "8px ui-monospace,monospace", "#d9e1e5", motifSide * 12,
        [labelDepth, midDepth, midDepth + 2, midDepth - 2]);
    }
  }
}

function sequenceAnnotationClearance(translation, viewportTop, includeLegend = false) {
  const { occupied } = state.sequenceAnnotationLabels;
  const { normal, origin, corridors } = translation;
  if (includeLegend && !legendEl.hidden) {
    const legend = legendEl.getBoundingClientRect(), viewport = canvas.getBoundingClientRect();
    occupied.push({ left: legend.left - viewport.left, right: legend.right - viewport.left,
      top: legend.top - viewport.top, bottom: legend.bottom - viewport.top });
  }
  const axis = { x: normal.y, y: -normal.x };
  const projectBox = (box, direction) => {
    const x = direction.x * (box.left + box.right) / 2, y = direction.y * (box.top + box.bottom) / 2;
    const radius = (Math.abs(direction.x) * (box.right - box.left) + Math.abs(direction.y) * (box.bottom - box.top)) / 2;
    return [x + y - radius, x + y + radius];
  };
  const scalar = (point, direction) => point.x * direction.x + point.y * direction.y;
  // Strokes at the same height become disjoint, sorted stretches, so a label is checked with a short search instead of against thousands.
  const bands = new Map(), canvasWidth = canvas.clientWidth, canvasHeight = canvas.clientHeight;
  function addPath(path, half) {
    if (!path) return;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const x0 = scalar(a, axis), x1 = scalar(b, axis), y0 = scalar(a, normal), y1 = scalar(b, normal);
      const top = Math.min(y0, y1) - half, bottom = Math.max(y0, y1) + half, key = `${Math.round(top * 8)}:${Math.round(bottom * 8)}`; let band = bands.get(key); if (!band) bands.set(key, band = { top, bottom, list: [] }); band.top = Math.min(band.top, top); band.bottom = Math.max(band.bottom, bottom); band.list.push([Math.min(x0, x1) - half, Math.max(x0, x1) + half]);
    }
  }
  for (const hit of state.geneSpanHits) addPath([hit.a, hit.b], 3);
  for (const hit of state.unifiedFeatureHits) addPath(hit.path || hit.segment, hit.feature[0] === "e" ? hit.visualHalfHeight ?? 8.5 : 1);
  for (const hit of state.sequenceSpliceHits) addPath(hit.segment, 1);
  for (const band of bands.values()) { band.list.sort((a, b) => a[0] - b[0]); const merged = []; for (const [from, to] of band.list) { const last = merged.at(-1); if (last && from <= last[1]) last[1] = Math.max(last[1], to); else merged.push([from, to]); } band.list = merged; }
  const strokeAt = (x0, x1, y0, y1) => { for (const { top, bottom, list } of bands.values()) { if (y0 >= bottom || y1 <= top) continue; let low = 0, high = list.length; while (low < high) { const middle = (low + high) >> 1; if (list[middle][1] > x0) high = middle; else low = middle + 1; } if (low < list.length && list[low][0] < x1) return true; } return false; };
  function fits(box, gap, translationMargin = 2) {
    if (box.left < 4 || box.right > canvasWidth - 4 || box.top < viewportTop || box.bottom > canvasHeight - 4) return false;
    const [x0, x1] = projectBox(box, axis), [y0, y1] = projectBox(box, normal), baseline = scalar(origin, normal);
    if (y0 < baseline + strandBandBottom + gap && y1 > baseline + strandBandTop - gap) return false;
    if (corridors.some(([a, b]) => y0 < baseline + b + translationMargin && y1 > baseline + a - translationMargin)) return false;
    if (strokeAt(x0 - gap, x1 + gap, y0 - gap, y1 + gap)) return false;
    return !occupied.some(other => box.left < other.right + gap && box.right > other.left - gap &&
      box.top < other.bottom + gap && box.bottom > other.top - gap);
  }
  return { fits, axis, projectBox, scalar };
}

function drawSequenceAnnotationLabels(lo, hi, viewportTop, translation, drawRuler) {
  const { exons, occupied } = state.sequenceAnnotationLabels;
  const { normal } = translation;
  const { fits, axis, projectBox, scalar } = sequenceAnnotationClearance(translation, viewportTop, true);
  function textBox(text, point) {
    const m = ctx.measureText(text);
    return { left: point.x - m.actualBoundingBoxLeft, right: point.x + m.actualBoundingBoxRight,
      top: point.y - m.actualBoundingBoxAscent, bottom: point.y + m.actualBoundingBoxDescent };
  }
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "600 9px system-ui"; ctx.fillStyle = themeName === "light" ? "#17252d" : "#f2f5f6";
  for (const { a, b, side, half, text } of exons) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ink = textBox(text, mid);
    const [near, far] = projectBox(ink, normal), at = scalar(mid, normal);
    // Center unified exon names between the exon block and gene-span line.
    const anchor = half > 4 ? (16 + architectureLabelClearance + half) / 2 :
      half + (side > 0 ? far - at : at - near) + 5;
    for (const shift of [0, 5, -5, 10, -10]) {
      const base = { x: mid.x + axis.x * shift, y: mid.y + axis.y * shift };
      const point = perpendicularPoint(base, normal, -side, anchor);
      const box = textBox(text, point);
      if (!fits(box, half > 4 ? 0 : 2)) continue;
      occupied.push(box); ctx.fillText(text, point.x, point.y); break;
    }
  }
  if (!drawRuler) { ctx.restore(); return; }
  ctx.font = "10px ui-monospace,monospace";
  ctx.fillStyle = themeName === "light" ? "#42535d" : "#aabac4";
  ctx.strokeStyle = themeName === "light" ? "#52646e" : "#9eb0ba"; ctx.lineWidth = 1;
  const step = Math.max(10, 10 ** Math.ceil(Math.log10(Math.max(10, 84 / state.view.scale))));
  const ticks = [];
  for (let bp = Math.ceil(lo / step) * step; bp < hi; bp += step) {
    const text = (bp + 1).toLocaleString();
    ticks.push({ base: worldPoint(bp), text, ink: textBox(text, { x: 0, y: 0 }) });
  }
  const distance = strandBandHeight + 7 + translation.frameClearance;
  let placed = [];
  // Horizontal text needs more room across a steeply rotated genomic axis.
  // Try the opposite side before sending the ruler past the annotation stack.
  for (const [side, extra] of [[-1, 0], [-1, 6], [-1, 12], [-1, 20], [-1, 32], [1, 0], [1, 12], [1, 24], [-1, 48], [-1, 72], [-1, 96]]) {
    const offset = distance + extra;
    const candidates = ticks.flatMap(({ base, text, ink }) => {
      const a = perpendicularPoint(base, normal, side, offset);
      const b = perpendicularPoint(base, normal, side, offset + 4);
      const point = perpendicularPoint(base, normal, side, offset + 8);
      const box = { left: Math.min(point.x + ink.left, a.x, b.x), right: Math.max(point.x + ink.right, a.x, b.x),
        top: Math.min(point.y + ink.top, a.y, b.y), bottom: Math.max(point.y + ink.bottom, a.y, b.y) };
      return fits(box, 6) ? [{ a, b, point, text, box }] : [];
    });
    if (candidates.length) { placed = candidates; break; }
  }
  for (const { a, b, point, text, box } of placed) {
    if (!fits(box, 6)) continue;
    occupied.push(box);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.fillText(text, point.x, point.y);
  }
  ctx.restore();
}

// Rasterize one source column per genomic base. Project each entire row once
// so neighboring colors share a single edge even during rotation.
const sequenceStrip = document.createElement("canvas");
sequenceStrip.height = 1;
const sequenceStripContext = sequenceStrip.getContext("2d");
function clearSequenceStrip(length) {
  if (sequenceStrip.width < length) sequenceStrip.width = length;
  else sequenceStripContext.clearRect(0, 0, length, 1);
}
function drawSequenceStrip(origin, normal, length, scale, center, height) {
  ctx.save();
  ctx.transform(normal.y, -normal.x, normal.x, normal.y, origin.x, origin.y);
  ctx.imageSmoothingEnabled = false;
  let top = center - height / 2;
  // At orthogonal orientations, share whole-device-pixel row edges for
  // every cell. Keep the exact affine projection during rotation.
  if (Math.abs(normal.x) < 1e-8 || Math.abs(normal.y) < 1e-8) {
    const matrix = ctx.getTransform();
    const vertical = Math.abs(normal.x) < 1e-8;
    const origin = vertical ? matrix.f : matrix.e, factor = vertical ? matrix.d : matrix.c;
    height = Math.round(height * Math.abs(factor)) / Math.abs(factor);
    top = (Math.round(origin + factor * (center - height / 2)) - origin) / factor;
  }
  ctx.drawImage(sequenceStrip, 0, 0, length, 1, 0, top, length * scale, height);
  ctx.restore();
}

function paintProteinSelection(track, { left, right, top, bottom }) {
  ctx.save();
  const { normal, origin } = track;
  ctx.transform(normal.y, -normal.x, normal.x, normal.y, origin.x, origin.y);
  ctx.fillStyle = selectionColor() + "37";
  ctx.strokeStyle = selectionBoundaryColor(); ctx.lineWidth = 2;
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.strokeRect(left, top, right - left, bottom - top);
  ctx.restore();
}

function paintResidueHover(track, cell, color, glyph, split = false) {
  const { left, right, top, bottom } = cell;
  ctx.save();
  if (track) {
    const { normal, origin } = track;
    ctx.transform(normal.y, -normal.x, normal.x, normal.y, origin.x, origin.y);
  }
  ctx.fillStyle = glyph ? (themeName === "light" ? "#fff" : "#15283b") : color;
  if (!split) ctx.fillRect(left, top, right - left, bottom - top);
  if (!glyph && !split) {
    ctx.fillStyle = "#ffffff60";
    ctx.fillRect(left, top, right - left, bottom - top);
  }
  const inset = split ? -5 : .6;
  ctx.strokeStyle = themeName === "light" ? "#054473" : "#aaf7ff";
  ctx.lineWidth = 1.8; ctx.setLineDash([]);
  ctx.strokeRect(left + inset, top + inset, Math.max(.5, right - left - 2 * inset), bottom - top - 2 * inset);
  ctx.restore();
}
const splitCodonCatalog = new Map();
function junctionCodonOptions(chr, transcript) {
  const gene = state.genesById.get(String(transcript[3]).toLowerCase());
  if (!gene || !geneAnnotationTilesReady(chr, gene)) return [];
  const key = `${chr.name}:${gene[5]}`, features = state.featuresByChr.get(chr.name);
  let catalog = splitCodonCatalog.get(key);
  if (catalog?.features !== features) {
    const options = new Map();
    for (const tx of features || []) {
      if (tx[0] !== "t" || tx[3] !== gene[5]) continue;
      const entry = state.transcriptRenderCache.get(`${chr.name}:${tx[4]}`);
      if (!entry?.exons.length || !entry.cds.some(f => f[0] === "c")) continue;
      const coding = entry.cds.filter(f => f[0] === "c" || f[0] === "z")
        .sort((a,b) => tx[7] === "-" ? b[1] - a[1] : a[1] - b[1]);
      const junctions = [...entry.exons].sort((a,b) => a[1] - b[1]);
      const annotated = new Set(junctions.slice(1).map((exon, index) => tx[7] === "-" ?
        `${exon[1]}:${junctions[index][2]}` : `${junctions[index][2]}:${exon[1]}`));
      let offset = 0, validPhase = true;
      const blocks = coding.map(feature => {
        const length = feature[2] - feature[1], block = { feature, offset, length };
        if (feature[0] === "c" && /^[012]$/.test(String(feature[8])) &&
            Number(feature[8]) !== (3 - offset % 3) % 3) validPhase = false;
        offset += length;
        return block;
      });
      if (!validPhase) continue;
      for (const [index, block] of blocks.entries()) {
        if (block.offset % 3 === 0) continue;
        const aa = Math.floor(block.offset / 3);
        // A codon can extend at most two blocks on either side of this boundary.
        const nearby = blocks.slice(Math.max(0, index - 2), index + 3);
        const codon = [0, 1, 2].map(i => {
          const required = aa * 3 + i;
          const contributor = nearby.find(part => required >= part.offset && required < part.offset + part.length);
          if (!contributor) return null;
          const within = required - contributor.offset;
          return tx[7] === "-" ? contributor.feature[2] - 1 - within : contributor.feature[1] + within;
        });
        if (!codon.every(Number.isInteger)) continue;
        const option = junctionCodon(codon, tx[7]);
        if (!option || !option.junctions.every(j => annotated.has(`${j.donor}:${j.acceptor}`))) continue;
        if (!options.has(option.key)) options.set(option.key, { ...option, support: new Map() });
        options.get(option.key).support.set(tx[4], aa);
      }
    }
    catalog = { features, options: [...options.values()].sort((a,b) => a.center - b.center || a.key.localeCompare(b.key)) };
    splitCodonCatalog.set(key, catalog);
    if (splitCodonCatalog.size > 8) splitCodonCatalog.delete(splitCodonCatalog.keys().next().value);
  }
  return catalog.options;
}
function resolveJunctionAmino(chr, transcript, assembled, option, requestMissing = false) {
  if (option.sequence) return;
  const aa = option.support.get(transcript[4]);
  if (aa !== undefined) option.sequence = assembled.coding.slice(aa * 3, aa * 3 + 3);
  else {
    const bases = option.codon.map(bp => {
      const index = Math.floor(bp / sequenceTileSize), tile = state.sequenceTiles.get(`${chr.name}:${index}`);
      if (!tile && requestMissing && state.sequenceReader) requestSequenceTile(chr.name, index);
      return tile?.sequence[bp - tile.start];
    });
    if (bases.every(Boolean)) option.sequence = transcript[7] === "-" ?
      bases.map(base => nucleotideComplement[base] || "N").join("") : bases.join("");
  }
  if (option.sequence) option.amino = translateDNA(option.sequence);
}
function junctionOptionsInRange(options, start, end) {
  let left = 0, right = options.length;
  while (left < right) {
    const middle = (left + right) >> 1;
    if (options[middle].center < start) left = middle + 1;
    else right = middle;
  }
  const first = left;
  while (left < options.length && options[left].center <= end) left++;
  return options.slice(first, left);
}
function visibleJunctionCodons(chr, transcript, assembled, start, end, options, aggregate) {
  const visible = [];
  for (const option of junctionOptionsInRange(options, start, end)) {
    const aa = option.support.get(transcript[4]);
    if (!aggregate && aa === undefined) continue;
    resolveJunctionAmino(chr, transcript, assembled, option, true);
    visible.push({ ...option, aa });
  }
  return visible;
}
function setProteinHover(hit) {
  const key = hit?.option?.key || hit?.codon?.join(":");
  const row = hit?.hoverRow;
  const previous = state.proteinHover;
  if (previous?.key === key && (!key || previous.chr === state.focus?.name && previous.row === row)) return;
  state.proteinHover = key ? { key, row, chr: state.focus.name, bases: new Set(hit.codon) } : null;
  scheduleDraw();
}
function proteinHitAt(screen, track = state.proteinTrack, dragging = false, touch = false) {
  if (!track?.hits.length) return null;
  const dx = screen.x - track.origin.x, dy = screen.y - track.origin.y;
  const along = dx * track.normal.y - dy * track.normal.x, across = dx * track.normal.x + dy * track.normal.y;
  const padding = touch ? 4 : 2;
  const boxedWithin = pad => track.hits.findLast(({ box }) => box && screen.x >= box.left - pad && screen.x <= box.right + pad &&
    screen.y >= box.top - pad && screen.y <= box.bottom + pad);
  // Codon blocks can be narrower than the padding around a neighboring junction
  // residue, so exact containment wins before any padded match.
  const boxed = boxedWithin(0) || track.hits.find(hit => !hit.box && along >= hit.left && along < hit.right &&
    across >= hit.top && across <= hit.bottom) || boxedWithin(padding);
  if (boxed) return boxed;
  let best = null, distance = Infinity;
  for (const hit of track.hits) {
    if (!dragging && hit.box || dragging && track.transcript && hit.aa === undefined && !track.aggregate) continue;
    if (!dragging && (across < hit.top - padding || across > hit.bottom + padding ||
        along < hit.left - padding || along >= hit.right + padding)) continue;
    const delta = Math.max(hit.left - along, along - hit.right, 0) + (dragging ? 0 : Math.max(hit.top - across, across - hit.bottom, 0));
    if (delta < distance || delta === distance && along >= hit.left && along < hit.right) {
      best = hit; distance = delta;
    }
  }
  return best;
}

function proteinResidueAt(...args) { return proteinHitAt(...args)?.aa ?? null; }

function dnaCellAt(screen) {
  const grid = state.sequenceGrid;
  if (!grid) return null;
  const { origin, normal, step, start, loaded } = grid;
  const x = screen.x - origin.x, y = screen.y - origin.y;
  const depth = x * normal.x + y * normal.y, offset = Math.floor((x * normal.y - y * normal.x) / step);
  if (depth < strandBandTop || depth >= strandBandBottom || !loaded[offset]) return null;
  return { bp: start + offset, strand: depth < strandBandMidpoint ? "+" : "-" };
}

function selectedResidues(selection, type, identity) {
  if (type === "protein" && selection?.kind === "protein" && selection.transcriptId === identity) {
    return [{ start: selection.residueStart, end: selection.residueEnd }];
  }
  return selection?.groups?.find(group => group.type === type && group.identity === identity)?.ranges || [];
}

function hasSelectedResidue(ranges, residue) {
  let left = 0, right = ranges.length;
  while (left < right) {
    const middle = (left + right) >> 1;
    if (ranges[middle].end <= residue) left = middle + 1; else right = middle;
  }
  return left < ranges.length && ranges[left].start <= residue;
}

const sequencePaintCache = new WeakMap();
function selectionPaintIntervals(selection) {
  if (selection?.groups) {
    if (!sequencePaintCache.has(selection)) {
      sequencePaintCache.set(selection, mergeSequenceIntervals(selection.groups.flatMap(group => group.intervals)));
    }
    return sequencePaintCache.get(selection);
  }
  return selectionIntervals(selection);
}

// Paint only the sequence band. The selected intervals retain their original
// colors, while the complement fades toward the current canvas background.
function paintSequenceSelection(target, intervals, lo, hi, normal, top, bottom, brackets = true) {
  const visible = mergeSequenceIntervals(intervals.map(({ start, end }) =>
    ({ start: Math.max(lo, start), end: Math.min(hi, end) })).filter(interval => interval.start < interval.end));
  if (!intervals.length) return;
  const point = (bp, depth) => {
    const p = worldPoint(bp);
    return { x: p.x + normal.x * depth, y: p.y + normal.y * depth };
  };
  const band = (start, end) => {
    if (start >= end) return;
    const a = point(start, top), b = point(end, top), c = point(end, bottom), d = point(start, bottom);
    target.beginPath(); target.moveTo(a.x, a.y); target.lineTo(b.x, b.y);
    target.lineTo(c.x, c.y); target.lineTo(d.x, d.y); target.closePath(); target.fill();
  };
  target.save(); target.fillStyle = selectionDimColor();
  let cursor = lo;
  for (const interval of visible) { band(cursor, interval.start); cursor = interval.end; }
  band(cursor, hi);
  if (brackets) {
    const ux = normal.y, uy = -normal.x;
    target.strokeStyle = selectionBoundaryColor(); target.lineWidth = 2; target.setLineDash([]);
    for (const interval of intervals) for (const [bp, direction] of [[interval.start, 1], [interval.end, -1]]) {
      if (bp < lo || bp > hi) continue;
      const a = point(bp, top - 1), b = point(bp, bottom + 1), cap = 4 * direction;
      target.beginPath(); target.moveTo(a.x + ux * cap, a.y + uy * cap); target.lineTo(a.x, a.y);
      target.lineTo(b.x, b.y); target.lineTo(b.x + ux * cap, b.y + uy * cap); target.stroke();
    }
  }
  target.restore();
}

function drawSequence(chr, lo, hi, localSequence, geometry, frameClearance, frameMix, translation, protein) {
  const { localMix, baseMix, letterMix } = geometry;
  const spliceDetail = state.view.scale >= 1.25;
  if (!state.view) return;
  const start = Math.max(0, Math.floor(lo)), end = Math.min(chr.length, Math.ceil(hi));
  if (end <= start || end - start > 50_000) return;
  const a = state.view.worldToScreen({ x: start, y: 0 }), step = state.view.scale;
  if (!state.sequenceReader) {
    stateEl.textContent = state.referenceLoadError || "Reference sequence unavailable · T2T 2bit index or sequence file failed to load";
    return;
  }
  requestSequenceWindow(chr, Math.max(0, start - sequenceTileSize), Math.min(chr.length, end + sequenceTileSize));
  const window = state.currentSequence = localSequence || sequenceWindow(chr, start, end), seq = window.sequence, loaded = window.loaded;
  let failedTile = "";
  for (let index = Math.floor(start / sequenceTileSize); index <= Math.floor(Math.max(start, end - 1) / sequenceTileSize); index++) {
    const error = state.sequenceTileErrors?.get(`${chr.name}:${index}`);
    if (error) { failedTile = error; break; }
  }
  stateEl.textContent = failedTile ? `Reference sequence unavailable · ${failedTile}` : "";
  try {
    const { normal } = translation;
    const features = state.featuresByChr.get(chr.name) || [];
    const project = bp => state.view.worldToScreen({ x: bp, y: 0 });
    const screenA = a, screenB = project(end);
    if (baseMix > 0) state.sequenceGrid = { origin: a, normal, start, end, step, loaded, frames: [],
      cellHeight: strandBandHeight + (nucleotideBlockHeight - strandBandHeight) * baseMix };
    const polarity = [];
    if (baseMix > 0) {
      ctx.save(); ctx.font = polarityFont; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      for (const [endpoint, forwardEnd] of [[screenA, "5′"], [screenB, "3′"]]) {
        for (const side of [-1, 1]) {
          const text = side < 0 ? forwardEnd : forwardEnd === "5′" ? "3′" : "5′";
          const label = placePolarityLabel(text, endpoint, side, normal);
          if (label) polarity.push(label);
        }
      }
      ctx.restore();
    }
    const sequenceOffset = (point, offset) => ({ x: point.x + normal.x * offset, y: point.y + normal.y * offset });
    const fillSequenceBand = (a, b, top, bottom, color) => {
      const p = sequenceOffset(a, top), q = sequenceOffset(b, top);
      const r = sequenceOffset(b, bottom), t = sequenceOffset(a, bottom);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      ctx.lineTo(r.x, r.y); ctx.lineTo(t.x, t.y); ctx.closePath(); ctx.fill();
    };
    // Fill the shared extent in one pass so rotated edges have no center seam.
    ctx.save(); ctx.globalAlpha *= localMix;
    fillSequenceBand(screenA, screenB, strandBandTop, strandBandBottom, `${bioColors.transcript.intron}25`);
    const annotationGenes = visibleGenes(state.genesByChr.get(chr.name) || [], start, end);
    const annotationModels = annotationGenes.map(gene => {
      if (spliceDetail && !geneAnnotationTilesReady(chr, gene)) {
        for (const key of geneTileKeys(chr, gene)) state.architectureWantedTiles.add(key);
        loadFeatureTiles(chr, gene[1], gene[2]);
      }
      return geneExonModel(chr.name, gene[5], features);
    });
    const visibleExons = annotationModels.flatMap(model => [...model.exons.values()]
      .filter(exon => exon.start < end && exon.end > start));
    const segments = visibleExons.flatMap(exon => exon.annotationSegments).filter(segment => segment.start < end && segment.end > start);
    const cuts = [...new Set(segments.flatMap(segment => [Math.max(start, segment.start), Math.min(end, segment.end)]))].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const left = cuts[i - 1], right = cuts[i], classes = new Map();
      for (const segment of segments) if (segment.start < right && segment.end > left) {
        for (const kind of segment.classes) classes.set(kind, transcriptColors[kind] || "#9AA8B2");
      }
      const p0 = project(left), p1 = project(right), height = 2 * strandBandHeight / classes.size;
      let row = 0;
      const kinds = functionOrder.filter(kind => classes.has(kind));
      if (kinds.length > 1) legendArchitecture.add("mixed");
      for (const kind of kinds) {
        const color = classes.get(kind);
        legendArchitecture.add(kind);
        const top = strandBandTop + height * row++;
        fillSequenceBand(p0, p1, top, top + height, color + "66");
      }
    }
    ctx.restore();
    // The translation mask starts within the padded edge of the DNA band.
    // Keep it off the strand fills, letters and selection overlay.
    ctx.save(); clipOutsideTranslation(translation);
    for (const record of visibleExons) {
      for (const boundary of [record.start, record.end]) if (boundary >= start && boundary <= end) {
        const point = project(boundary);
        ctx.strokeStyle = "#AAB8C088"; ctx.lineWidth = 1;
        const top = sequenceOffset(point, strandBandTop), bottom = sequenceOffset(point, strandBandBottom);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bottom.x, bottom.y); ctx.stroke();
      }
    }
    ctx.restore();
    // Keep selection shading confined to the two displayed DNA rows. It is
    // deliberately independent of the transcript, ruler and protein lanes.
    // Coordinates are genomic boundaries, so both cursors sit between bases.
    const liveSelection = state.drag?.kind === "marquee" ? null : state.drag?.preview || state.sequenceSelection;
    const sequenceSelection = liveSelection?.chr === chr.name ? liveSelection : null;
    state.lastSequenceSelectionBandHeight = sequenceSelection ? strandBandBottom - strandBandTop : null;
    const previewIntron = ["e", "i", "s"].includes(state.hoveredFeature?.[0]) && state.focus?.name === chr.name ? state.hoveredFeature : null;
    for (const part of previewIntron?.spliceJunction?.excludedExons || []) {
      if (part.end > start && part.start < end) fillSequenceBand(project(Math.max(start, part.start)),
        project(Math.min(end, part.end)), strandBandTop, strandBandBottom, "#54F1D248");
    }
    if (previewIntron && previewIntron[2] > start && previewIntron[1] < end) {
      const p = project(Math.max(start, previewIntron[1])), q = project(Math.min(end, previewIntron[2])), top = strandBandTop, bottom = strandBandBottom;
      const point = (base, offset) => ({ x: base.x + normal.x * offset, y: base.y + normal.y * offset });
      const p0 = point(p, top), q0 = point(q, top), q1 = point(q, bottom), p1 = point(p, bottom);
      ctx.save(); ctx.fillStyle = "#50E5C722"; ctx.strokeStyle = "#50E5C7"; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.lineTo(p1.x, p1.y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    }
    // Actual letters appear only when they have room; exact base-color blocks and composition bins preserve the same axis below that scale.
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const hoveredBases = state.proteinHover?.chr === chr.name ? state.proteinHover.bases : null;
    if (baseMix > 0 && letterMix < 1) {
      ctx.save(); ctx.globalAlpha *= baseMix * (1 - letterMix);
      const height = state.sequenceGrid.cellHeight;
      for (const [strand, center] of strandCenters.entries()) {
        clearSequenceStrip(seq.length);
        for (let i = 0; i < seq.length; i++) {
          if (!loaded[i]) continue;
          const base = strand ? nucleotideComplement[seq[i]] || "N" : seq[i];
          sequenceStripContext.fillStyle = dnaColor(base);
          sequenceStripContext.fillRect(i, 0, 1, 1);
        }
        drawSequenceStrip(screenA, normal, seq.length, step, center, height);
      }
      ctx.restore();
    }
    if (letterMix > 0 && baseMix > 0) {
      ctx.save(); ctx.globalAlpha *= baseMix * letterMix;
      ctx.font = nucleotideFont; ctx.textBaseline = "alphabetic";
      const inkOffset = new Map();
      for (const base of "ACGTN") {
        let metrics = nucleotideInk.get(base);
        if (!metrics) { metrics = ctx.measureText(base); nucleotideInk.set(base, metrics); }
        inkOffset.set(base, ((metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) * normal.x +
          (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) * normal.y) / 2);
      }
      for (let i = 0; i < seq.length; i++) {
        if (!loaded[i]) continue;
        const p = project(start + i + .5), bases = [seq[i], nucleotideComplement[seq[i]] || "N"];
        for (const [strand, center] of strandCenters.entries()) {
          const row = sequenceOffset(p, center);
          if (row.x < -12 || row.x > canvas.clientWidth + 12 || row.y < -12 || row.y > canvas.clientHeight + 12) continue;
          const base = bases[strand], glyph = sequenceOffset(p, center - (inkOffset.get(base) || 0));
          ctx.fillStyle = dnaColor(base);
          ctx.fillText(base, glyph.x, glyph.y);
        }
      }
      ctx.restore();
    }
    if (!hiddenDiagnosticLayers.has("selection") && sequenceSelection) {
      paintSequenceSelection(ctx, selectionPaintIntervals(sequenceSelection), start, end,
        normal, strandBandTop, strandBandBottom);
    }
    if (hoveredBases && baseMix > 0) {
      ctx.save();
      ctx.font = nucleotideFont; ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
      const visibleBases = [...hoveredBases].filter(bp => loaded[bp - start]);
      const runs = mergeSequenceIntervals(visibleBases.map(bp => ({ start: bp, end: bp + 1 })));
      for (const run of runs) {
        fillSequenceBand(project(run.start), project(run.end), strandBandTop, strandBandBottom,
          themeName === "light" ? "#ffffffc9" : "#253b51ee");
      }
      for (const bp of visibleBases) {
        const p = project(bp + .5), i = bp - start;
        for (const [strand, center] of strandCenters.entries()) {
          const base = strand ? nucleotideComplement[seq[i]] || "N" : seq[i];
          const color = dnaColor(base);
          if (letterMix >= .5) {
            const ink = nucleotideInk.get(base) || ctx.measureText(base);
            const offset = ((ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) * normal.x +
              (ink.actualBoundingBoxDescent - ink.actualBoundingBoxAscent) * normal.y) / 2;
            const glyph = sequenceOffset(p, center - offset);
            ctx.fillStyle = color;
            ctx.shadowColor = color; ctx.shadowBlur = 3;
            ctx.fillText(base, glyph.x, glyph.y);
            ctx.shadowBlur = 0;
          } else {
            const half = state.sequenceGrid.cellHeight / 2;
            fillSequenceBand(project(bp), project(bp + 1), center - half, center + half, color);
            fillSequenceBand(project(bp), project(bp + 1), center - half, center + half, "#ffffff38");
          }
        }
      }
      ctx.strokeStyle = themeName === "light" ? "#054473" : "#aaf7ff";
      ctx.lineWidth = 1.5; ctx.setLineDash([]);
      for (const run of runs) {
        const left = project(run.start), right = project(run.end);
        const padding = Math.min(2, step * .3);
        const a = { x: left.x - normal.y * padding, y: left.y + normal.x * padding };
        const b = { x: right.x + normal.y * padding, y: right.y - normal.x * padding };
        const points = [sequenceOffset(a, strandBandTop - 3), sequenceOffset(b, strandBandTop - 3),
          sequenceOffset(b, strandBandBottom + 3), sequenceOffset(a, strandBandBottom + 3)];
        ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
        for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.closePath(); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save(); clipOutsideTranslation(translation);
    state.sequenceAnnotationLabels.occupied.push(...polarity);
    if (spliceDetail) drawSequenceSpliceSites(annotationGenes, annotationModels, start, end, step, project, sequenceOffset, translation);
    ctx.restore(); ctx.restore();
    ctx.save(); ctx.textBaseline = "middle";
    if (frameMix > 0) {
      ctx.save(); ctx.globalAlpha *= frameMix;
      ctx.font = frameFont;
      const rc = reverseComplement(seq);
      for (let frame = 0; frame < 6; frame++) {
        const reverse = frame >= 3, dna = reverse ? rc : seq;
        // Frame 1 starts at the chromosome's first base on each strand.
        const preceding = reverse ? chr.length - end : start;
        const offset = (frame % 3 - preceding % 3 + 3) % 3;
        const amino = translateDNA(dna.slice(offset));
        const { center: y, baseline, width, letters } = translation.frameRows[frame];
        if (!letters) clearSequenceStrip(seq.length);
        const labelPoint = screenA, label = reverse ? `−${frame - 2}` : `+${frame + 1}`;
        const frameTrack = { origin: screenA, normal, frame: label, strand: reverse ? "-" : "+", hits: [] };
        const frameHover = state.proteinHover?.row === label ? hoveredBases : null;
        state.sequenceGrid?.frames.push(frameTrack);
        const selected = selectedResidues(liveSelection, "frame", label);
        const labelX = clamp(labelPoint.x + normal.x * y - 23 + normal.y * frameLabelInset,
          8 + frameLabelInset, canvas.clientWidth - 22);
        ctx.save(); ctx.textBaseline = "middle"; ctx.font = "bold 10px ui-monospace,monospace";
        ctx.fillStyle = themeName === "light" ? "#465866" : "#a5b4bd"; ctx.textAlign = "left";
        const labelY = clamp(labelPoint.y + normal.y * y - normal.x * frameLabelInset, 10, canvas.clientHeight - 10);
        ctx.fillText(label, labelX, labelY);
        ctx.restore(); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
        for (let aa = 0; aa < amino.length; aa++) {
          const nucleotide = offset + aa * 3;
          const genomicStart = reverse ? end - nucleotide - 3 : start + nucleotide;
          if (genomicStart < start || genomicStart + 3 > end || !loaded[genomicStart - start] || !loaded[genomicStart - start + 1] || !loaded[genomicStart - start + 2]) continue;
          const bp = reverse ? end - nucleotide - 1.5 : start + nucleotide + 1.5, p = worldPoint(bp);
          const x = p.x + normal.x * y, sy = p.y + normal.y * y;
          if (x < -12 || x > canvas.clientWidth + 12 || sy < -12 || sy > canvas.clientHeight + 12) continue;
          const codonPixels = 3 * step, color = aminoAcidColor(amino[aa]);
          if (Math.abs(sy - labelY) < 12 && x + codonPixels / 2 >= labelX && x - codonPixels / 2 < labelX + 14) continue;
          if (polarity.some(label => label.right + 1 >= x - width / 2 && label.left - 1 <= x + width / 2 &&
              label.bottom + 1 >= sy - 10 && label.top - 1 <= sy + 10)) continue;
          const residue = ((reverse ? chr.length - genomicStart - 3 : genomicStart) - frame % 3) / 3;
          const left = (genomicStart - start) * step;
          const cell = { residue, sequence: amino[aa], bp: genomicStart, hoverRow: label, left, right: left + codonPixels,
            top: y - frameBlockHeight / 2, bottom: y + frameBlockHeight / 2 };
          frameTrack.hits.push(cell);
          const highlighted = !hiddenDiagnosticLayers.has("selection") && hasSelectedResidue(selected, residue);
          const hovered = frameHover?.has(genomicStart) && frameHover.has(genomicStart + 1) && frameHover.has(genomicStart + 2);
          if (letters) {
            if (highlighted) {
              const ink = translationInkExtents(translationMetrics(ctx.font), normal);
              paintProteinSelection(frameTrack, { ...cell, top: baseline - ink.before - 2, bottom: baseline + ink.after + 2 });
            }
            if (hovered) {
              const ink = translationInkExtents(translationMetrics(ctx.font), normal);
              paintResidueHover(frameTrack, { ...cell, top: baseline - ink.before - 2, bottom: baseline + ink.after + 2 }, color, true);
            }
            drewAminoAcids = true; ctx.fillStyle = color;
            ctx.fillText(amino[aa], p.x + normal.x * baseline, p.y + normal.y * baseline);
          } else {
            drewAminoAcids = true;
            sequenceStripContext.fillStyle = color;
            sequenceStripContext.fillRect(genomicStart - start, 0, 3, 1);
          }
        }
        if (!letters) {
          drawSequenceStrip(screenA, normal, seq.length, step, y, frameBlockHeight);
          if (!hiddenDiagnosticLayers.has("selection")) for (const cell of frameTrack.hits) {
            if (hasSelectedResidue(selected, cell.residue)) paintProteinSelection(frameTrack, cell);
          }
          if (frameHover) for (const cell of frameTrack.hits) {
            if ([cell.bp, cell.bp + 1, cell.bp + 2].every(bp => frameHover.has(bp))) {
              paintResidueHover(frameTrack, cell, aminoAcidColor(cell.sequence), false);
            }
          }
        }
      }
    }
    if (frameMix > 0) ctx.restore();
    const { transcript, assembled } = protein;
    if (transcript && assembled?.protein) {
      const proteinSide = geneSide(transcript[7]), row = translation.proteinRow;
      const map = assembled.cdsMap;
      ctx.font = proteinFont; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      const aaMode = step >= 4.5 ? "letters" : "codon-blocks";
      if (row) {
        // Visit codons by genomic overlap so visible parts of split codons can
        // render even if another part is beyond the viewport.
        const blocks = aaMode === "codon-blocks";
        const exons = state.transcriptRenderCache.get(`${chr.name}:${transcript[4]}`)?.exons || [];
        const aggregate = !state.userSelectedTranscript;
        const junctionOptions = junctionCodonOptions(chr, transcript);
        const track = { transcript, assembled, map, exons, aggregate, blocks, junctionOptions, chr: chr.name, origin: screenA, normal, hits: [], cells: [] };
        state.proteinTrack = track;
        const selected = hiddenDiagnosticLayers.has("selection") ? [] : selectedResidues(liveSelection, "protein", transcript[4]);
        const ink = blocks ? null : translationInkExtents(translationMetrics(proteinFont), normal);
        if (blocks) clearSequenceStrip(seq.length);
        const isHovered = codon => ["annotated", "traced"].includes(state.proteinHover?.row) && hoveredBases && codon.every(bp => hoveredBases.has(bp));
        const selectedSlots = hiddenDiagnosticLayers.has("selection") ? null :
          liveSelection?.groups?.find(group => group.aggregateId === transcript[3])?.slots;
        const chosen = (aa, position) => hasSelectedResidue(selected, aa) || selectedSlots?.has(position);
        const options = visibleJunctionCodons(chr, transcript, assembled, start, end, junctionOptions, aggregate);
        const represented = new Set(options.map(option => option.key));
        const splitGlyphs = new Set(options.filter(option => option.amino).map(option => `${option.center}:${option.amino}`));
        const activeSplits = [], aminoInk = new Map();
        for (const aa of map.aminoIndicesInInterval(start, end)) {
          const offset = aa * 3;
          const codon = [map.coordinateAt(offset), map.coordinateAt(offset + 1), map.coordinateAt(offset + 2)].filter(Number.isFinite);
          const amino = assembled.protein[aa];
          if (!amino || !codon.length) continue;
          for (const bp of codon) if (bp >= start && bp < end) {
            const left = (bp - start) * step;
            track.cells.push({ aa, bp, codon, left, right: left + step, top: row.baseline - 6, bottom: row.baseline + 6 });
          }
          const junction = junctionCodon(codon, transcript[7]);
          if (junction) {
            if (!represented.has(junction.key) && junction.center >= start && junction.center < end) {
              activeSplits.push({ ...junction, aa, amino, sequence: assembled.coding.slice(offset, offset + 3), support: new Map([[transcript[4], aa]]) });
            }
            continue;
          }
          if (splitGlyphs.has(`${codon[1] + .5}:${amino}`)) continue;
          if (blocks) {
            sequenceStripContext.fillStyle = aminoAcidColor(amino);
            for (const bp of codon) if (bp >= start && bp < end) {
              const left = (bp - start) * step;
              sequenceStripContext.fillRect(bp - start, 0, 1, 1);
              if (amino !== "*") track.hits.push({ aa, bp, codon, left, right: left + step, top: row.baseline - 6, bottom: row.baseline + 6 });
              drewAminoAcids = true;
            }
            continue;
          }
          if (3 * step < row.width + 3 || !codon.some(bp => bp >= start && bp < end)) continue;
          const coord = codon[1];
          const p = project(coord + .5), { x, y } = sequenceOffset(p, row.baseline);
          if (x < -12 || x > canvas.clientWidth + 12 || y < -14 || y > canvas.clientHeight + 14) continue;
          const half = Math.min(9, 1.5 * step), center = (coord + .5 - start) * step;
          if (!aminoInk.has(amino)) aminoInk.set(amino, ctx.measureText(amino));
          const glyph = aminoInk.get(amino);
          const box = { left: x - glyph.actualBoundingBoxLeft - 3, right: x + glyph.actualBoundingBoxRight + 3,
            top: y - glyph.actualBoundingBoxAscent - 3, bottom: y + glyph.actualBoundingBoxDescent + 3 };
          const hit = { aa, bp: coord, codon, box, left: center - half, right: center + half, top: row.baseline - ink.before - 1, bottom: row.baseline + ink.after + 1 };
          if (amino !== "*") track.hits.push(hit);
          if (chosen(aa, coord + .5)) {
            paintProteinSelection(track, hit);
          }
          if (isHovered(codon)) paintResidueHover(track, hit, aminoAcidColor(amino), true);
          drewAminoAcids = true; ctx.fillStyle = aminoAcidColor(amino); ctx.fillText(amino, x, y);
        }
        track.hits.sort((a, b) => a.left - b.left);
        if (blocks) {
          drawSequenceStrip(screenA, normal, seq.length, step, row.baseline, 12);
          if (selected.length || selectedSlots?.size) {
            let run = null;
            for (const hit of track.hits) {
              if (!chosen(hit.aa, hit.codon[1] + .5)) continue;
              if (run && Math.abs(hit.left - run.right) < 1e-6) run.right = hit.right;
              else {
                if (run) paintProteinSelection(track, run);
                run = { ...hit };
              }
            }
            if (run) paintProteinSelection(track, run);
          }
          for (const hit of track.hits) if (isHovered(hit.codon)) {
            paintResidueHover(track, hit, aminoAcidColor(assembled.protein[hit.aa]), false);
          }
        }
        const stack = new Map(), glyphs = new Map(), offFrameBoxes = [], framed = new Set();
        for (const alternate of protein.alternates || []) {
          const { tx, assembled } = alternate, baseline = row.baseline + proteinSide * alternate.level * 21;
          const track = { transcript: tx, assembled, map: assembled.cdsMap, aggregate: false, blocks, alternate: true, chr: chr.name, origin: screenA, normal,
            exons: state.transcriptRenderCache.get(`${chr.name}:${tx[4]}`)?.exons || [], hits: [], cells: [] };
          const chosenResidues = hiddenDiagnosticLayers.has("selection") ? [] : selectedResidues(liveSelection, "protein", tx[4]);
          const from = Math.max(start, alternate.start), to = Math.min(end, alternate.end), extent = ink || { before: 6, after: 6 };
          const line = (a, b, depth, color, width) => { const p = sequenceOffset(project(a), depth), q = sequenceOffset(project(b), depth);
            ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
          ctx.save(); ctx.globalAlpha *= .8;
          line(from, to, baseline + (extent.after - extent.before) / 2, themeName === "light" ? "#f8fafb" : "#090d12", extent.before + extent.after + 4);
          ctx.restore();
          if (blocks) clearSequenceStrip(seq.length);
          for (const aa of track.map.aminoIndicesInInterval(from, to)) {
            const codon = proteinTrackCodon(track, aa), amino = assembled.protein[aa];
            if (codon.length !== 3 || !amino) continue;
            const position = proteinTrackPosition(track, aa), split = Boolean(junctionCodon(codon, tx[7]));
            if (position <= alternate.start || position >= alternate.end) continue;
            framed.add(`${position}:${amino}`);
            const visible = codon.filter(bp => bp >= from && bp < to), color = aminoAcidColor(amino);
            for (const bp of visible) {
              const left = (bp - start) * step, cell = { aa, bp, codon, left, right: left + step, top: baseline - 6, bottom: baseline + 6 };
              track.cells.push(cell);
              if (!blocks) continue;
              sequenceStripContext.fillStyle = color; sequenceStripContext.fillRect(bp - start, 0, 1, 1);
              if (amino !== "*") track.hits.push(cell);
            }
            if (blocks || 3 * step < row.width + 3 || !visible.length) continue;
            const { x, y } = sequenceOffset(project(position), baseline), glyph = ctx.measureText(amino), center = (position - start) * step, half = Math.min(9, 1.5 * step);
            const box = { left: x - glyph.actualBoundingBoxLeft - 3, right: x + glyph.actualBoundingBoxRight + 3, top: y - glyph.actualBoundingBoxAscent - 3, bottom: y + glyph.actualBoundingBoxDescent + 3 };
            const hit = { aa, bp: Math.floor(position), codon, box, position, left: center - half, right: center + half, top: baseline - extent.before - 1, bottom: baseline + extent.after + 1 };
            offFrameBoxes.push(box);
            if (amino !== "*") track.hits.push(hit);
            if (hasSelectedResidue(chosenResidues, aa)) paintProteinSelection(track, hit);
            if (split) { ctx.strokeStyle = "#d6b568"; ctx.lineWidth = 1; ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top); legendArchitecture.add("split-codon"); }
            if ([tx[4], "traced"].includes(state.proteinHover?.row) && hoveredBases && codon.every(bp => hoveredBases.has(bp))) paintResidueHover(track, hit, color, true);
            ctx.fillStyle = color; ctx.fillText(amino, x, y);
          }
          if (blocks) {
            drawSequenceStrip(screenA, normal, seq.length, step, baseline, 12);
            for (const hit of track.hits) if (hasSelectedResidue(chosenResidues, hit.aa)) paintProteinSelection(track, hit);
          }
          track.hits.sort((a, b) => a.left - b.left);
          if (track.hits.length) { state.alternateProteinTracks.push(track); drewAminoAcids = true; }
        }
        for (const option of [...options, ...activeSplits]) {
          if (!option.amino) continue;
          const key = `${option.center}:${option.amino}`;
          let glyph = glyphs.get(key);
          if (!glyph) {
            glyph = { ...option, key, support: new Map(), variants: [], partners: [], junctions: [] };
            glyphs.set(key, glyph);
          }
          glyph.aa ??= option.aa;
          glyph.variants.push(option);
          for (const [id, index] of option.support) glyph.support.set(id, index);
          for (const partner of option.partners) if (!glyph.partners.includes(partner)) glyph.partners.push(partner);
          for (const junction of option.junctions) {
            if (!glyph.junctions.some(existing => existing.donor === junction.donor && existing.acceptor === junction.acceptor)) glyph.junctions.push(junction);
          }
        }
        for (const option of [...glyphs.values()].sort((a, b) => a.center - b.center || (a.aa === undefined) - (b.aa === undefined) || a.amino.localeCompare(b.amino))) {
          // A residue read in another frame shares bases with a drawn codon, so it moves outward to a free row.
          const { position, overlaps } = junctionSlot(track, option), glyph = ctx.measureText(option.amino);
          if (overlaps && framed.has(`${option.center}:${option.amino}`)) continue;
          let level = Math.max(stack.get(option.center) || 0, Number(overlaps || false)), baseline, point, box;
          for (;; level++) {
            baseline = row.baseline + proteinSide * level * 21;
            point = sequenceOffset(project(option.center), baseline);
            box = blocks ? { left: point.x - step, right: point.x + step, top: point.y - 6, bottom: point.y + 6 } :
              { left: point.x - glyph.actualBoundingBoxLeft - 3, right: point.x + glyph.actualBoundingBoxRight + 3,
                top: point.y - glyph.actualBoundingBoxAscent - 3, bottom: point.y + glyph.actualBoundingBoxDescent + 3 };
            if (!overlaps || !offFrameBoxes.some(other => other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top)) break;
          }
          stack.set(option.center, level + 1);
          if (overlaps) offFrameBoxes.push(box);
          if (box.right < 0 || box.left > canvas.clientWidth || box.bottom < 0 || box.top > canvas.clientHeight) continue;
          const center = (option.center - start) * step;
          const contributing = [...new Set(option.variants.flatMap(variant => variant.codon))];
          const hit = { aa: option.aa, codon: contributing, option, position, box,
            left: center - 8, right: center + 8, top: baseline - 9, bottom: baseline + 9 };
          track.hits.push(hit);
          if (blocks) {
            ctx.fillStyle = aminoAcidColor(option.amino);
            ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
          }
          if (chosen(option.aa, position)) {
            ctx.fillStyle = selectionColor() + "55";
            ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
            ctx.strokeStyle = selectionBoundaryColor(); ctx.lineWidth = 2;
            ctx.strokeRect(box.left - 2, box.top - 2, box.right - box.left + 4, box.bottom - box.top + 4);
          }
          ctx.strokeStyle = "#d6b568"; ctx.lineWidth = 1;
          ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
          if (isHovered(contributing)) paintResidueHover(null, box, aminoAcidColor(option.amino), !blocks, true);
          if (!blocks) { ctx.fillStyle = aminoAcidColor(option.amino); ctx.fillText(option.amino, point.x, point.y); }
          drewAminoAcids = true; legendArchitecture.add("split-codon");
        }
      }
    }
    ctx.restore();
    ctx.save();
    ctx.font = polarityFont; ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
    ctx.fillStyle = themeName === "light" ? "#334853" : "#dce5e9";
    for (const label of polarity) ctx.fillText(label.text, label.x, label.y);
    ctx.restore();
    ctx.save(); clipOutsideTranslation(translation);
    let missingStart = -1;
    for (let i = 0; i <= loaded.length; i++) {
      if (i < loaded.length && !loaded[i] && missingStart < 0) missingStart = i;
      if ((i === loaded.length || loaded[i]) && missingStart >= 0) {
        const p0 = project(start + missingStart), p1 = project(start + i), y = p0.y + 58;
        ctx.strokeStyle = "#d2b96e99"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p0.x, y); ctx.lineTo(p1.x, y); ctx.stroke();
        if (Math.abs(p1.x - p0.x) > 72) { const failed = state.sequenceTileErrors?.has(`${chr.name}:${Math.floor((start + missingStart) / sequenceTileSize)}`); ctx.font = "9px system-ui"; ctx.fillStyle = failed ? "#e9958c" : "#c9b978"; ctx.textAlign = "center"; ctx.fillText(failed ? "reference interval unavailable" : "loading reference", (p0.x + p1.x) / 2, y + 12); }
        missingStart = -1;
      }
    }
    if (Number.isFinite(state.snapPreview)) {
      const p = worldPoint(state.snapPreview); ctx.strokeStyle = "#f5d77f"; ctx.lineWidth = 1.5; ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(p.x - normal.x * 238, p.y - normal.y * 238); ctx.lineTo(p.x - normal.x * 226, p.y - normal.y * 226); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  } catch (error) { console.warn("Reference sequence rendering failed", error); stateEl.textContent = `Sequence rendering failed · ${error.message}`; }
}
function drawMini() {
  const showNavigator = state.viewMode === "map" && Boolean(state.focus) && minimapSetting.checked;
  mini.parentElement.style.display = showNavigator ? "block" : "none";
  if (!showNavigator) return;
  const r = mini.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2); mini.width = Math.round(r.width * dpr); mini.height = Math.round(r.height * dpr); miniCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  miniCtx.fillStyle = "#101820"; miniCtx.fillRect(0, 0, r.width, r.height);
  const cols = 8, cellW = r.width / cols, cellH = r.height / 3, max = Math.max(...state.data.chromosomes.map(c => c.length));
  state.data.chromosomes.forEach((chr, i) => { const x = (i % cols + .5) * cellW, y = Math.floor(i / cols) * cellH + 5, h = (cellH - 11) * chr.length / max, memberMap = new Map(); for (const set of state.geneSets.filter(item => item.visible !== false)) for (const id of set.genes) { const gene = state.genesById.get(id.toLowerCase()); if (gene?.[0] !== chr.name) continue; const member = memberMap.get(gene[5]) || { gene, colors: [] }; member.colors.push(set.color); memberMap.set(gene[5], member); } const members = [...memberMap.values()]; miniCtx.fillStyle = state.focus?.name === chr.name || members.length ? (members[0]?.colors[0] || "#83e5c6") : "#82909a"; miniCtx.fillRect(x - 2, y, 4, Math.max(6, h));
    if (members.length > 1) { miniCtx.fillStyle = "#e9f2f4"; miniCtx.font = "8px system-ui"; miniCtx.textAlign = "center"; miniCtx.fillText(String(members.length), x, y + 8); }
    for (const member of members) { const markY = y + (member.gene[1] + member.gene[2]) / 2 / chr.length * h; if (member.colors.length < 2) { miniCtx.fillStyle = member.colors[0]; miniCtx.fillRect(x + 4, markY - 1, 3, 3); } else member.colors.slice(0, 4).forEach((color, index) => { miniCtx.strokeStyle = color; miniCtx.strokeRect(x + 3 - index * .4, markY - 1 - index * .3, 4 + index * .8, 3 + index * .6); }); }
  });
  if (state.focus && state.view) {
    const w = r.width / cols, i = state.data.chromosomes.indexOf(state.focus); miniCtx.strokeStyle = "#d7f7ec"; miniCtx.lineWidth = 1;
    miniCtx.strokeRect(i % cols * w + 1, Math.floor(i / cols) * cellH + 1, w - 2, cellH - 2);
    const x = (i % cols + .5) * cellW, y = Math.floor(i / cols) * cellH + 5, h = (cellH - 11) * state.focus.length / max, bounds = state.view.visibleBounds();
    const lo = clamp(bounds.minX, 0, state.focus.length) / state.focus.length, hi = clamp(bounds.maxX, 0, state.focus.length) / state.focus.length;
    miniCtx.fillStyle = "#d9f2e866"; miniCtx.fillRect(x - 5, y + lo * h, 10, Math.max(4, (hi - lo) * h)); miniCtx.strokeStyle = "#effcf7"; miniCtx.lineWidth = 1.5; miniCtx.strokeRect(x - 5, y + lo * h, 10, Math.max(4, (hi - lo) * h));
  }
}
let scheduledDraw = 0;
function scheduleDraw() {
  if (!scheduledDraw) scheduledDraw = requestAnimationFrame(() => { scheduledDraw = 0; draw(); });
}
const isoformRowMinimum = () => atlasSetting("isoform-rows") === "readable" ? 14 : undefined;
function applyDrawerHeight(height) {
  state.drawerHeight = height; document.documentElement.style.setProperty("--gene-drawer-height", `${height}px`);
  if (state.view) state.view.setViewport(canvas.clientWidth, canvas.clientHeight);
}
// The tallest drawer that leaves room for every row, but never less than its tabs and toolbar.
function drawerHeightForIsoforms(count) {
  const mapHeight = canvas.clientHeight, near = state.isoformTrackNear || 100;
  for (let height = state.drawerHeight; height > 170; height -= 20) if (!isoformTrackLayout({ count, mapHeight: mapHeight + state.drawerHeight - height, near, tightest: isoformRowMinimum() }).pages) return height;
  return Math.min(170, state.drawerHeight);
}
function closeIsoformTrack(gene, leaving = false) {
  const key = `${gene[0]}:${gene[5]}`;
  // While every gene is open, one that the reader closed stays closed.
  if (leaving && atlasSetting("all-isoforms") === "true") { /* Its choice is kept. */ }
  else if (leaving) state.expandedTranscriptAccessions.delete(key); else state.expandedTranscriptAccessions.set(key, "closed");
  if (state.isoformDrawerHeight && state.drawerOpen) applyDrawerHeight(state.isoformDrawerHeight);
  state.isoformDrawerHeight = null;
}
const isoformTrackRows = new Map(); let isoformPanelBoxes = [];
// Rows are built once a gene's annotation is complete, and again when its isoforms get their names.
function isoformRowsOf(gene) {
  const key = `${gene[0]}:${gene[5]}`, session = proteinDiagramSessions.get(key), names = session?.names, known = isoformTrackRows.get(key);
  if (known && known.names === names) return known;
  const features = state.featuresByChr.get(gene[0]) || [], model = geneExonModel(gene[0], gene[5], features);
  const transcripts = listedTranscripts(visibleFeatures(features, gene[1], gene[2]).filter(feature => feature[0] === "t" && feature[3] === gene[5]));
  // Rows group by protein, so a gene without one always lists every transcript.
  const coding = [...(names?.values() || [])].some(name => name.sequence);
  let band = false, previous;
  const rows = isoformOrder(session || {}, sortedTranscriptRows(new Map(transcripts.map(tx => [tx[4], tx]))).map(([, tx]) => tx)).map(transcript => {
    const id = transcript[4], name = names?.get(id), sequence = name?.sequence || "";
    if (!sequence || sequence !== previous) band = !band;
    previous = sequence;
    const parts = (transcriptFeatures(gene[0], id) || []).filter(feature => feature[0] === "e").flatMap(exon =>
      (model.exons.get(`${exon[1]}:${exon[2]}`)?.annotationSegments || [{ start: exon[1], end: exon[2] }]).map(part => ({ start: part.start, end: part.end, kind: part.classByTranscript?.get(id) || "unknown", exon })));
    return { id, transcript, label: name?.label || id, group: name && coding ? sequence || "noncoding" : null, sequence, band, start: transcript[1], end: transcript[2], parts };
  });
  ctx.save(); ctx.font = "11px system-ui";
  const labelWidth = Math.ceil(Math.max(0, ...[...rows, ...groupIsoformRows(rows)].map(row => ctx.measureText(row.label).width))) + 26;
  ctx.restore();
  const entry = { names, gene, rows, labelWidth, open: known?.open || new Set(), canGroup: rows.some((row, i, all) => row.group && row.group === all[i + 1]?.group) };
  isoformTrackRows.delete(key); isoformTrackRows.set(key, entry);
  if (isoformTrackRows.size > 160) isoformTrackRows.delete(isoformTrackRows.keys().next().value);
  return entry;
}
const isoformsGrouped = () => atlasSetting("isoform-group") === "true";
function shownIsoformRows(gene) {
  const entry = isoformRowsOf(gene);
  return isoformsGrouped() ? groupIsoformRows(entry.rows, entry.open, state.selectedTranscript) : entry.rows;
}
// The selected gene, or every gene on screen wide enough to read.
function genesWithIsoformTracks() {
  const view = state.view, chr = state.focus, selected = state.selected, width = canvas.clientWidth;
  // Rows are horizontal, so the tracks wait until the axis is.
  if (!view || !chr || state.viewMode === "nucleus" || state.viewpoint === "genome" || Math.abs(view.angle || 0) >= .01 || !(state.annotationRenderLevel > 0) || isoformTracksWait()) return [];
  const all = everyGeneOpen(), bounds = view.visibleBounds();
  const genes = all ? visibleGenes(state.genesByChr.get(chr.name) || [], bounds.minX, bounds.maxX) : selected?.[0] === chr.name ? [selected] : [];
  return genes.filter(gene => {
    if (!isoformsShown(gene)) return false;
    const start = worldPoint(gene[1]).x, end = worldPoint(gene[2]).x;
    if (all ? start > width - 24 || end < 24 || end - start < (state.annotationRenderLevel >= 2 ? 0 : 12) : end - start < 60 || end < 60 || start > width - 60) return false;
    if (geneAnnotationTilesReady(chr, gene)) return true;
    if (all) loadFeatureTiles(chr, gene[1], gene[2]);
    return false;
  });
}
function isoformTrackModels() {
  const genes = genesWithIsoformTracks(), none = { tracks: [], notes: [], cardBelow: false };
  if (!genes.length) { state.isoformShift = null; isoformPanelBoxes = []; releaseSelectionCard(); shiftGenomeAxis(0); return none; }
  const all = everyGeneOpen(), light = themeName === "light", grouped = isoformsGrouped(), tightest = isoformRowMinimum() || 4.5;
  const width = canvas.clientWidth, half = canvas.clientHeight / 2, rect = canvas.getBoundingClientRect(), tools = document.querySelector("#zoom-navigator").getBoundingClientRect(), map = mini.parentElement.getBoundingClientRect();
  // Amino acid rows sit further out than the gene. They stay uncovered, in every reading frame shown.
  const aminoHits = [state.proteinTrack, ...(state.alternateProteinTracks || []), ...(state.sequenceGrid?.frames || [])].filter(Boolean).flatMap(track => track.hits);
  const nearOf = strand => {
    const side = geneSide(strand), reach = aminoHits.flatMap(hit => [side * hit.top, side * hit.bottom]).filter(Number.isFinite).reduce((far, value) => Math.max(far, value + 12), 0);
    return Math.max((all ? state.isoformTrackReach?.[strand] : state.isoformTrackNear) || 100, state.sequenceGrid ? 150 + (state.translationLayout?.frameClearance || 0) : 0, reach);
  };
  // With the drawer closed, the toolbar floats over the top of the map.
  const clearTop = Math.max(0, toolbar.getBoundingClientRect().bottom + 6 - rect.top), inset = legendPreference.checked ? Math.max(6, clearTop) + legendBarHeight + 6 : clearTop && clearTop + 2;
  // Panels reach the edge of the map, as the genes do. The zoom buttons float over both.
  const limit = width, toolsLeft = tools.width ? tools.left - rect.left - 8 : width;
  ctx.font = "11px system-ui";
  const blocks = genes.map(gene => {
    const rows = shownIsoformRows(gene), { labelWidth, canGroup } = isoformRowsOf(gene), start = worldPoint(gene[1]).x, end = worldPoint(gene[2]).x;
    const noun = grouped && canGroup ? "rows" : rows.length === 1 ? "isoform" : "isoforms";
    const least = all ? Math.ceil(cachedTextWidth(`${gene[4]} · 88–88 of 88 ${noun}`)) + 90 : 260;
    // At the left edge the names move behind the gene, so they do not cover what is visible of it.
    const labelsRight = all && start < labelWidth && end + 8 + labelWidth < toolsLeft;
    const left = labelsRight ? clamp(start - 8, 0, limit - least) : clamp(start - labelWidth, 0, Math.max(0, limit - least)), right = Math.min(limit, Math.max(end + (labelsRight ? 8 + labelWidth : 12), left + least));
    return { id: gene[5], gene, rows, count: rows.length, labelWidth, labelsRight, least, canGroup: canGroup && right - left > least + 130, noun, left, right,
      priority: (gene[5] === state.selected?.[5] ? 1e9 : 0) + (classifyGeneBiotype(gene[6]) === "protein-coding" ? 1e6 : 0) + Math.min(end, width) - Math.max(start, 0) };
  }).filter(block => block.count).sort((a, b) => (b.gene[2] - b.gene[1]) - (a.gene[2] - a.gene[1]) || a.gene[1] - b.gene[1]);
  const sides = ["+", "-"].map(strand => ({ strand, side: geneSide(strand), near: nearOf(strand), inset: strand === "+" ? inset : 0, blocks: blocks.filter(block => geneSide(block.gene[3]) === geneSide(strand)), placed: [], omitted: [] }));
  if (!all) {
    releaseSelectionCard();
    const place = sides.find(item => item.blocks.length); if (!place) { shiftGenomeAxis(0); return none; }
    const layout = isoformTrackLayout({ count: place.blocks[0].count, mapHeight: canvas.clientHeight, near: place.near, inset: place.inset, tightest: isoformRowMinimum() });
    shiftGenomeAxis(-place.side * layout.shift);
    place.placed = [{ ...place.blocks[0], ...layout, offset: 0 }];
  } else {
    for (const item of sides) { item.room = half - item.near - item.inset - 6; item.wanted = item.blocks.length ? packIsoformTracks(item.blocks, 1e5, { tightest }).extent : 0; }
    const [up, down] = sides, edge = item => half - Math.max(60, item.blocks.length ? item.near : 0) - item.inset;
    const pack = shift => sides.map(item => {
      const fixed = item === down && map.width ? [{ left: map.left - rect.left, right: width, offset: map.top - rect.top - half - shift - item.near, height: 1e5 }] : [];
      const room = item.room - item.side * shift, packed = packIsoformTracks(item.blocks, room, { tightest, fixed });
      return packed.omitted.length ? packIsoformTracks(item.blocks, room - 24, { tightest, fixed }) : packed;
    });
    const balanced = balanceIsoformTracks(up, down, { min: -edge(up), max: edge(down) }), old = state.isoformShift;
    // Panning changes the balance a little all the time. The axis stays put while everything still fits.
    let shift = balanced, packed = null;
    if (old?.chr === state.focus.name && old.half === half && Math.abs(old.shift - balanced) < 48) {
      const kept = pack(old.shift);
      if (kept.every(side => !side.omitted.length && side.placed.every(block => !block.pages))) { shift = old.shift; packed = kept; }
    }
    packed ||= pack(shift); sides.forEach((item, i) => Object.assign(item, packed[i]));
    state.isoformShift = { chr: state.focus.name, half, shift }; shiftGenomeAxis(shift);
    queueIsoformNames(genes);
  }
  const axis = worldPoint(state.view.centerX).y, theme = { background: light ? "#f3f6f8" : "#0c1319", band: light ? "#0000000a" : "#ffffff09", hover: light ? "#00000014" : "#ffffff18", selected: light ? "#2a9d7d2e" : "#70d8bd2e", intron: transcriptColors.intron,
    ink: light ? "#16232b" : "#f2f6f8", muted: light ? "#40535e" : "#b3c0c8", accent: light ? "#0b7a5c" : "#70d8bd", outline: light ? "#16232b" : "#ffffff" };
  const picked = state.selectedFeature, outline = ["e", "c", "u", "z"].includes(picked?.[0]) && picked[4] === state.selectedTranscript ? { start: picked[1], end: picked[2] } : null;
  // Genes too small for exons on the map still show their colors in a panel.
  for (const { gene, rows } of sides.flatMap(item => item.placed)) if ((gene[2] - gene[1]) * state.view.scale < 44) for (const row of rows) for (const part of row.parts) legendArchitecture.add(part.kind);
  const tracks = sides.flatMap(({ side, near, placed }) => placed.map(block => {
    const { gene, rows, labelWidth, labelsRight, left, offset, height, pitch, pages } = block;
    const top = rect.top + (side < 0 ? axis - near - offset - height : axis + near + offset);
    const { right } = block, over = [tools, map].filter(box => box.width && box.top < top + 26 && box.bottom > top).map(box => right - (box.left - rect.left));
    return { key: gene[5], gene, name: gene[4], rows, layout: { pitch, height: all ? height - 2 : height, pages }, labelWidth, labelsRight, left, x: bp => worldPoint(bp).x, bp: x => genomicCoordinateAtScreen({ x, y: axis }),
      box: { left: rect.left + left - 1, top, width: right - left }, headerInset: Math.max(0, ...over), noun: block.noun, grouped, canGroup: block.canGroup, selected: state.selectedTranscript, colors: transcriptColors, outline, theme };
  }));
  const notes = sides.filter(item => item.omitted.length).map(({ side, omitted }) => ({ left: rect.left + 8, top: side < 0 ? rect.top + inset - 4 : rect.bottom - 24,
    text: `${omitted.length} more gene${omitted.length === 1 ? "" : "s"} here. ${state.drawerOpen ? "Close the drawer or zoom in" : "Zoom in"} to see ${omitted.length === 1 ? "its" : "their"} isoforms.`, title: omitted.map(block => block.gene[4]).join(", ") }));
  // Gene labels keep clear of the panels, so they are placed again when a panel has moved.
  const covered = tracks.map(({ box, layout }) => ({ left: box.left - rect.left, right: box.left - rect.left + box.width, top: box.top - rect.top, bottom: box.top - rect.top + layout.height + 2 }));
  if (covered.length !== isoformPanelBoxes.length || covered.some((box, i) => Math.abs(box.left - isoformPanelBoxes[i].left) + Math.abs(box.top - isoformPanelBoxes[i].top) + Math.abs(box.right - isoformPanelBoxes[i].right) + Math.abs(box.bottom - isoformPanelBoxes[i].bottom) > 2)) scheduleDraw();
  isoformPanelBoxes = covered;
  if (all) { placeSelectionCard(covered, [tools, map].filter(box => box.width), rect, inset); return { tracks, notes, cardBelow: false }; }
  return { tracks, notes, cardBelow: tracks.length > 0 && sides[0].placed.length > 0 };
}
let selectionCardPlaced = false;
function releaseSelectionCard() {
  if (!selectionCardPlaced) return;
  selectionCardPlaced = false; contextEl.style.inset = "";
  if (state.trackPanelOpen) contextEl.style.bottom = `${state.trackPanelHeight + 16}px`;
}
// With panels on both strands, the selection card takes the corner or edge where it covers the least of them.
function placeSelectionCard(panels, controls, rect, inset) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!panels.length || !contextEl.classList.contains("molecular-context") || width < 760) { releaseSelectionCard(); return; }
  const { offsetWidth: w, offsetHeight: h } = contextEl; if (!w) return;
  const boxes = [...panels, ...controls.map(box => ({ left: box.left - rect.left, right: box.right - rect.left, top: box.top - rect.top, bottom: box.bottom - rect.top }))];
  const covers = ([x, y]) => boxes.reduce((sum, box) => sum + Math.max(0, Math.min(x + w, box.right) - Math.max(x, box.left)) * Math.max(0, Math.min(y + h, box.bottom) - Math.max(y, box.top)), 0);
  const top = Math.max(8, inset), corners = [[8, top], [width - w - 8, top], [8, height - h - 8], [width - w - 8, height - h - 8], [(width - w) / 2, height - h - 8], [(width - w) / 2, top]].map(at => [at, covers(at)]);
  const [x, y] = corners.reduce((best, corner) => corner[1] < best[1] - 1 ? corner : best)[0];
  selectionCardPlaced = true; contextEl.style.inset = `${rect.top + y}px auto auto ${rect.left + x}px`;
}
// Isoform numbers need every protein of a gene and its UniProt record. Genes take turns once the map is at rest.
const isoformNamesTried = new Set(); let isoformNamesTimer = 0, isoformNamesBusy = false, isoformNamesWanted = [];
function queueIsoformNames(genes) {
  isoformNamesWanted = genes; if (isoformNamesBusy) return;
  clearTimeout(isoformNamesTimer); isoformNamesTimer = setTimeout(nameShownIsoforms, 400);
}
async function nameShownIsoforms() {
  const tag = gene => `${gene[0]}:${gene[5]}:${atlasSetting("predicted")}`;
  const inDrawer = gene => state.drawerOpen && state.drawerGene?.[5] === gene[5] && usesProteins(state.drawerTab);
  const gene = isoformNamesWanted.find(item => !isoformNamesTried.has(tag(item)) && !inDrawer(item) && !proteinDiagramSessions.get(`${item[0]}:${item[5]}`)?.names);
  if (!gene || isoformNamesBusy) return;
  const done = await nameIsoforms(gene, () => atlasSetting("all-isoforms") === "true" && isoformNamesWanted.includes(gene));
  if (done) isoformNamesTried.add(tag(gene));
  if (isoformNamesTried.size > 500) isoformNamesTried.clear();
  if (isoformNamesWanted.length) queueIsoformNames(isoformNamesWanted);
}
// Works the names out without opening a pane. False means that `wanted` ended it early.
async function nameIsoforms(gene, wanted) {
  isoformNamesBusy = true; const host = document.createElement("div"); host.hidden = true;
  try {
    const transcripts = isoformRowsOf(gene).rows.map(row => row.transcript), known = () => proteinSequenceCatalog.get(`${gene[0]}:${gene[5]}`);
    for (const tx of transcripts) {
      if (known()?.has(tx[4]) || state.transcriptCache.has(tx[4]) || !(transcriptFeatures(gene[0], tx[4]) || []).some(feature => feature[0] === "c")) continue;
      if (!wanted()) return false;
      await loadTranscriptData(gene, tx);
      // The protein stays in the catalog. The long transcript sequence is only kept for the selected gene.
      if (state.selected?.[5] !== gene[5]) state.transcriptCache.delete(tx[4]);
    }
    // Another part of the app may still be loading one of them.
    for (let i = 0; i < 40 && transcripts.some(tx => state.transcriptLoading.has(tx[4])); i++) await new Promise(resolve => setTimeout(resolve, 250));
    document.body.append(host); await renderProteinPane(gene, transcripts, host);
  } catch (error) { console.warn("Isoform names unavailable", gene[4], error); }
  finally { host.remove(); isoformNamesBusy = false; }
  return true;
}
// The isoforms on the map with the names used there, as structures that other annotations can be compared with.
async function namedIsoformShapes(gene) {
  const wanted = () => state.drawerOpen && state.drawerGene?.[5] === gene[5], chr = state.data.chromosomes.find(item => item.name === gene[0]), names = () => proteinDiagramSessions.get(`${gene[0]}:${gene[5]}`)?.names;
  const until = async (ready, tries) => { for (let i = 0; i < tries && !ready(); i++) { if (!wanted()) throw new Error("Closed"); await new Promise(resolve => setTimeout(resolve, 250)); } return ready(); };
  loadFeatureTiles(chr, gene[1], gene[2]);
  if (!await until(() => geneAnnotationTilesReady(chr, gene), 80)) throw new Error("Annotation unavailable");
  if (!names()) { await until(() => names() || !isoformNamesBusy, 120); if (!names()) await nameIsoforms(gene, wanted); }
  return isoformRowsOf(gene).rows.map(({ id, label, transcript }) => { const parts = transcriptFeatures(gene[0], id), spans = kinds => parts.filter(part => kinds.includes(part[0])).map(part => [part[1], part[2]]);
    return { id, label, shape: transcriptShape({ exons: spans("e"), coding: spans("cz"), minus: transcript[7] === "-" }) }; }).filter(item => item.shape.exons.length);
}
// The Human Protein Atlas record of one gene. Regions sampled twice, such as Skin 1 and Skin 2, become one tissue.
function hpaExpression(ensembl) {
  return drawerRequest(`hpa:${ensembl}`, async () => {
    const response = await fetch(`https://www.proteinatlas.org/${ensembl}.xml`, { signal: AbortSignal.timeout(30000) });
    if (response.status === 404) return { available: false };
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const page = new DOMParser().parseFromString(await response.text(), "text/xml"), tissues = new Map(), text = (node, query) => node.querySelector(query)?.textContent.trim() || "";
    const tissue = node => { const name = text(node, "tissue").replace(/ \d$/, ""); if (!tissues.has(name)) tissues.set(name, {}); return tissues.get(name); };
    // "both" is HPA's own combination with GTEx. "own" is what HPA measured itself, where it did.
    const read = (assay, key) => { for (const node of page.querySelectorAll(`rnaExpression[assayType="${assay}"] > data`)) { const value = Number(node.querySelector('level[type="normalizedRNAExpression"]')?.getAttribute("expRNA")), item = tissue(node); if (Number.isFinite(value)) item[key] = Math.max(item[key] ?? 0, value); } };
    read("consensusTissue", "both"); read("tissue", "own");
    for (const [name, item] of tissues) if (item.both === undefined) tissues.delete(name);
    return { available: true, tissues,
      cells: [...page.querySelectorAll('cellTypeExpression[technology="scRNAseq"] > singleCellTypeExpression')].map(node => ({ name: node.getAttribute("name"), value: Number(node.getAttribute("expRNA")) })).filter(cell => cell.name && Number.isFinite(cell.value)) };
  });
}
// Tabula Sapiens through UCSC: one list names its 458 organ and cell type pairs, the track gives a gene's values in that order.
function tabulaSapiens(row) {
  return drawerRequest(`tabula:${row.gencodeId}`, async () => {
    const [groups, answer] = await Promise.all([drawerRequest("tabula-groups", async () => {
      const response = await fetch("https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/tabulaSapiens/bw_edit_tissue_cell_type.facets", { signal: AbortSignal.timeout(20000) }); if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.text()).trim().split("\n").slice(1).map(line => { const [, count, , , organ, group, subgroup, type] = line.split("\t"); return { count: Number(count), organ, group, subgroup, type }; });
    }), drawerJson(`https://api.genome.ucsc.edu/getData/track?genome=hg38;track=tabulaSapiensTissueCellType;chrom=${row.chromosome};start=${row.start - 1};end=${row.end}`)]);
    const ensembl = row.gencodeId.split(".")[0], found = (answer.tabulaSapiensTissueCellType || []).find(item => item.name2?.split(".")[0] === ensembl), values = found ? String(found.expScores).split(",").filter(Boolean).map(Number) : [];
    if (found && values.length !== groups.length) throw new Error("Tabula Sapiens columns changed");
    return values.map((value, i) => ({ ...groups[i], value }));
  });
}
// Eases toward the target, so opening a track slides the genome aside instead of jumping.
function shiftGenomeAxis(target) {
  const view = state.view; if (!view || view.axisShift === target) return;
  const delta = target - view.axisShift, instant = Math.abs(delta) < 1 || reducedMotion() || Math.abs(view.angle) > .01;
  view.axisShift = instant ? target : view.axisShift + delta * .3;
  scheduleDraw();
}
const isoformTrack = createIsoformTracks({ map: canvas, models: isoformTrackModels,
  hover(hit, x, y, track) {
    if (!hit) { showTooltip(null); return; }
    const { row, part } = hit, name = isoformRowsOf(track.gene).names?.get(row.id), kinds = { coding: "CDS", utr5: "5′ UTR", utr3: "3′ UTR", noncoding: "noncoding exon" };
    const exon = part && transcriptExonLabel(geneExonModel(state.focus.name, row.transcript[3], state.featuresByChr.get(state.focus.name) || []), row.id, part.exon);
    showTooltip({ proteinResidue: [name?.label, row.id, `${transcriptLength(transcriptFeatures(state.focus.name, row.id)).toLocaleString()} nt`, row.count && `${row.count} transcripts ${row.sequence ? "of this protein" : "without a protein"}, click the name to list them`, part && `${exon} · ${kinds[part.kind] || "exon"} · ${(part.exon[2] - part.exon[1]).toLocaleString()} bp`].filter(Boolean).join(" · ") }, x, y);
  },
  pick({ row, part, bp }, { gene }) {
    showTooltip(null);
    if (state.selected?.[5] !== gene[5]) { selectGene(gene); if (state.drawerOpen) openGeneDrawer(gene); }
    selectGeneTranscript(gene, row.id);
    if (part) activateFeature(transcriptFeatureAt(part.exon, row.transcript, state.featuresByChr.get(gene[0]) || [], bp));
    else { state.selectedFeature = null; showGeneContext(gene); draw(); }
  },
  toggleGroup(key, { gene }) { const { open } = isoformRowsOf(gene); if (!open.delete(key)) open.add(key); draw(); },
  setGrouped(grouped) { const control = settingControl("isoform-group"); control.checked = grouped; control.dispatchEvent(new Event("change")); },
  close({ gene }) { closeIsoformTrack(gene); if (state.selected?.[5] === gene[5]) showGeneContext(gene); draw(); } });
function draw() {
  if (scheduledDraw) { cancelAnimationFrame(scheduledDraw); scheduledDraw = 0; }
  const drawStarted = performance.now();
  screenPointCache.clear();
  state.unifiedFeatureHits = []; state.geneLabelHits = []; state.geneSpanHits = []; state.sequenceSpliceHits = []; state.architectureSpliceHits = []; state.proteinTrack = null; state.alternateProteinTracks = []; state.sequenceGrid = null;
  if (!state.data) return;
  if (!state.focus || state.viewpoint === "genome") {
    // Whole-genome mode has no molecular geometry. Clear reporting/cache state
    // synchronously so an async tile completion cannot resurrect old hitboxes.
    state.annotationRenderLevel = 0; state.architectureEligibility.clear();
    state.lastArchitectureCandidates = []; state.lastArchitectureRendered = [];
    state.spliceGraphStates = []; state.architectureWantedTiles.clear();
  }
  document.querySelector("#rotate").disabled = !state.focus || state.viewpoint === "sequence";
  if (state.viewMode === "nucleus") {
    isoformTrack.draw(); canvas.style.display = "none"; nucleusCanvas.style.display = "block"; mini.parentElement.style.display = "none";
    contextEl.classList.remove("show"); nucleusHud.hidden = false; nucleusNote.hidden = Boolean(nucleusRenderer?.metadata); nucleusRenderer?.render(); state.lastMapDrawMs = performance.now() - drawStarted; updatePerfOverlay(); return;
  }
  canvas.style.display = "block"; nucleusCanvas.style.display = "none"; nucleusNote.hidden = true; nucleusHud.hidden = true; nucleusHover.hidden = true;
  const { width, height } = canvasSize(); ctx.fillStyle = themeName === "light" ? "#e9eef1" : "#090d12"; ctx.fillRect(0, 0, width, height);
  legendArchitecture.clear(); drewAminoAcids = false; aminoAcidsDrawn.clear();
  let overviewMs = 0, detailMs = 0;
  state.isoformTrackNear = null; state.isoformTrackReach = null;
  if (!state.focus || !state.view) {
    const phaseStart = performance.now(); drawOverview(); overviewMs = performance.now() - phaseStart; ctx.fillStyle = "#7f8c94"; ctx.font = "10px system-ui"; ctx.textAlign = "left";
    ctx.fillText("T2T-CHM13v2 reference catalog · Y sequence from HG002 · not a diploid cell karyotype", 16, height - 14);
  }
  else {
    if (molecularRenderLevel()) {
      const bounds = state.view.visibleBounds();
      loadFeatureTiles(state.focus, bounds.minX, bounds.maxX);
    }
    const t = Math.max(clamp(Math.log10(Math.max(1, state.view.zoomLevel)) / .6, 0, 1), state.focusProgress || 0);
    let phaseStart = performance.now(); drawOverview(1 - t); overviewMs = performance.now() - phaseStart;
    phaseStart = performance.now(); drawDetail(1); detailMs = performance.now() - phaseStart;
    if (t < .9) { ctx.save(); ctx.globalAlpha = 1 - t; ctx.fillStyle = "#aebac2"; ctx.font = "12px system-ui"; ctx.fillText(`chr${state.focus.name}`, 22, height - 28); ctx.restore(); }
  }
  paintTrackPick();
  isoformTrack.draw(); state.renderedTranscriptOrder = isoformTrack.visibleIds();
  showLegend();
  syncZoomNavigator();
  const miniStart = performance.now(); drawMini();
  state.lastDrawPhases = { overviewMs, detailMs, minimapMs: performance.now() - miniStart };
  refreshTracks(); paintTracks();
  state.lastMapDrawMs = performance.now() - drawStarted;
  updatePerfOverlay();
}
function updatePerfOverlay() {
  if (perfOverlay.hidden) return;
  const now = performance.now(); perfTimes.push(now); if (perfTimes.length > 61) perfTimes.shift();
  if (now - perfLastUpdate < 180) return; perfLastUpdate = now;
  const fps = perfTimes.length > 2 ? (1000 * (perfTimes.length - 1) / (perfTimes.at(-1) - perfTimes[0])).toFixed(1) : "warming";
  const memory = performance.memory ? `${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB heap` : "heap n/a";
  const pending = state.featuresLoading.size + state.transcriptLoading.size + state.transcriptCatalogLoading.size + state.sequenceTileLoading.size;
  perfOverlay.textContent = `FPS ${fps} · draw ${state.lastMapDrawMs?.toFixed(1) || "0.0"} ms\nVisible features ${state.lastVisibleFeatureCount || 0} · cached tiles ${state.featuresLoaded.size} · pending ${pending}\n${memory} · Dip-C ${nucleusRenderer?.metadata?.beadCount?.toLocaleString() || "not loaded"} beads`;
}
function setViewMode(mode) {
  const previousMode = state.viewMode;
  if (mode === "nucleus" && state.trackPanelOpen) setTrackDrawer(false);
  state.viewMode = mode; document.body.classList.toggle("nucleus-mode", mode === "nucleus"); nucleusTab.classList.toggle("active", mode === "nucleus"); nucleusTab.classList.toggle("on", mode === "nucleus");
  const mapControls = [layerEl, zoomDock, orientationEl, document.querySelector(".palette-menu"), document.querySelector("#rotate"), document.querySelector("#lock")];
  for (const control of mapControls) if (control) control.style.display = mode === "nucleus" ? "none" : "";
  showLegend();
  if (mode === "nucleus") { nucleusHud.hidden = false; document.querySelector("#dataset-panel").hidden = true; ensureDefaultNucleus(); syncSpatialSelections(); }
  else {
    // The nucleus draws over the page, so its ring, its label and its gene body leave with it.
    const layer = document.querySelector("#nucleus-overlay"), facts = document.querySelector("#nucleus-gene-facts");
    if (facts) facts.textContent = "";
    if (layer) { layer.width = 0; layer.height = 0; layer.style.width = "0px"; layer.style.height = "0px"; }
  }
  if (mode === "map" && previousMode === "nucleus" && state.selected) { state.viewpoint = "transcripts"; showLegend(); animateSearch(state.selected); return; }
  draw();
}
async function navigateGene(gene) {
  if (!gene) return;
  const navigationRequest = ++state.navigationRequest;
  state.selected = gene; state.selectedFeature = null; state.selectedTranscript = null; searchEl.value = gene[4];
  // In the nucleus a search flies there rather than throwing the person back to the map.
  if (state.viewMode === "nucleus") {
    const tab = state.drawerTab;
    openGeneDrawer(gene);
    if (tab === "nucleus") setDrawerTab("nucleus"); else void flyToGeneInNucleus(gene);
    return;
  }
  if (navigationRequest !== state.navigationRequest) return;
  animateSearch(gene);
}
async function mapGeneToSpatial(gene, color = "#f2cf78", focus = true, request = state.spatialRequest) {
  const provider = state.providers?.get("ensembl");
  if (!provider?.lookupGRCh37Symbol || !nucleusRenderer?.metadata) return false;
  try {
    const record = await provider.lookupGRCh37Symbol(gene[4]);
    if (request !== state.spatialRequest || state.viewMode !== "nucleus") return false;
    if (record.assembly !== "GRCh37" || !record.seq_region_name || !Number.isFinite(record.start + record.end)) return false;
    const isolated = nucleusRenderer.cameraState.isolated;
    if (isolated && isolated !== String(record.seq_region_name).replace(/^chr/i, "")) nucleusRenderer.isolate(null);
    // The gene body is traced along the chromatin path, with its exons marked out.
    if (focus) {
      nucleusRenderer.setGeneShape({ symbol: gene[4], chromosome: record.seq_region_name, start: record.start - 1, end: record.end, exons: [] });
      void provider.exonsGRCh37?.(gene[4]).then(answer => {
        if (request !== state.spatialRequest || state.viewMode !== "nucleus") return;
        nucleusRenderer.setGeneShape({ symbol: gene[4], chromosome: record.seq_region_name, start: record.start - 1, end: record.end, exons: answer.exons || [] });
        showNucleusContacts();
      }).catch(() => {});
    }
    return nucleusRenderer.highlightRegion(record.seq_region_name, record.start - 1, record.end, "#fff078", focus, { symbol: gene[4], stableId: gene[5], sourceAssembly: record.assembly, sourceStart: record.start, sourceEnd: record.end, geneLengthBp: record.end - record.start + 1, source: "Ensembl GRCh37 native gene lookup" });
  } catch { return false; }
}
/** What a clicked bead holds, said in one line. Picking a gene is what the rows and the search are for. */
async function inspectSpatialRegion(region) {
  const request = state.spatialRequest, provider = state.providers?.get("ensembl");
  const selection = document.querySelector("#nucleus-selection");
  const place = `chr${region.chromosome}:${Math.floor(region.start).toLocaleString()}–${Math.ceil(region.end).toLocaleString()} GRCh37`;
  if (selection) selection.textContent = place;
  if (!provider?.overlapGRCh37) return;
  try {
    const records = await provider.overlapGRCh37(region.chromosome, region.start + 1, region.end); if (request !== state.spatialRequest) return;
    const genes = [...new Map(records.map(record => state.genesById.get(String(record.external_name || "").toLowerCase())).filter(Boolean).map(gene => [gene[5], gene])).values()];
    if (selection) selection.textContent = genes.length ? `${place} · ${genes.map(gene => gene[4]).join(", ")}` : `${place} · no annotated gene here`;
  } catch (error) { if (selection) selection.textContent = `${place} · annotation unavailable (${error.message})`; }
}
/**
 * Where a GRCh37 interval sits on T2T. assemblyBridge only runs T2T -> GRCh37, so this inverts it:
 * guess a T2T window, ask where that window lands on GRCh37, and step by the error until it covers
 * the wanted place. Its anchors are [T2T, GRCh37] pairs, so the last step interpolates between them.
 */
async function placeOnT2T(chromosome, start, end) {
  const chr = String(chromosome).replace(/^chr/i, ""), span = Math.max(20_000, end - start);
  let guess = start;
  for (let tries = 0; tries < 4; tries++) {
    const bridge = await assemblyBridge("hg19", chr, guess, guess + span);
    if (!bridge) break;
    const anchors = (bridge.anchors || []).slice().sort((a, b) => a[1] - b[1]);
    if (anchors.length >= 2 && start >= anchors[0][1] && start <= anchors.at(-1)[1]) {
      const at = place => {
        let i = 1; while (i < anchors.length - 1 && anchors[i][1] < place) i++;
        const [ax, ay] = anchors[i - 1], [bx, by] = anchors[i];
        return by === ay ? ax : ax + (place - ay) * (bx - ax) / (by - ay);
      };
      return { chromosome: chr, start: Math.round(at(start)), end: Math.round(at(Math.min(end, anchors.at(-1)[1]))), exact: !bridge.rough };
    }
    const delta = start - bridge.start;
    if (!Number.isFinite(delta)) break;
    if (Math.abs(delta) < 500) return { chromosome: chr, start: Math.round(guess), end: Math.round(guess + span), exact: !bridge.rough };
    guess = Math.max(0, guess + delta);
  }
  return null;
}
/** Open a neighbouring bead's own stretch of genome on the map, where the tracks are. */
async function openRegionOnMap(region, gene) {
  const facts = document.querySelector("#nucleus-gene-facts");
  const say = text => { if (facts) facts.textContent = text ? ` · ${text}` : ""; };
  const name = gene?.[4] ? `${gene[4]} · ` : "";
  say(`${name}placing chr${region.chromosome}:${Math.round(region.start).toLocaleString()}–${Math.round(region.end).toLocaleString()} on T2T…`);
  let placed = null;
  try { placed = await placeOnT2T(region.chromosome, region.start, region.end); }
  catch (error) { say(`could not place that bead on T2T (${error.message})`); return; }
  if (!placed) { say(`could not place chr${region.chromosome}:${Math.round(region.start).toLocaleString()} on T2T`); return; }
  const chr = state.data.chromosomes.find(item => item.name === placed.chromosome);
  if (!chr) { say(`chromosome ${placed.chromosome} is not in this assembly`); return; }
  // The drawer tab decides the view, so it has to leave the nucleus before the map is asked for.
  if (state.drawerTab === "nucleus") setDrawerTab(atlasSetting("open-tab") === "last" ? "overview" : atlasSetting("open-tab"));
  setViewMode("map");
  destinationFor([chr.name, placed.start, placed.end, "+", gene?.[4] || "region", `region:${chr.name}:${placed.start}`, "region"], "transcripts", { fromNavigator: true });
  state.selectedFeature = null;
  state.sequenceSelection = {
    chr: chr.name, assembly: state.data.assembly,
    start: clamp(Math.floor(placed.start), 0, chr.length - 1),
    end: clamp(Math.ceil(placed.end), 1, chr.length),
    kind: "contiguous",
  };
  void showSequenceActions();
  draw();
  say("");
}
const beadGeneCache = new Map();
const NEARBY_COLOURS = ["#ff6b6b", "#5be39b", "#b07cff", "#d8e06a", "#58a6ff", "#ff5fcf"];
async function showSpatialNeighborhood() {
  const button = document.querySelector("#spatial-neighborhood-run"), resultsEl = document.querySelector("#spatial-neighborhood-results"), region = nucleusRenderer?.selectedRegion;
  if (!region) { nucleusStatus.textContent = "Select a gene or modeled genomic bead before querying neighbors."; return; }
  // Its own counter: looking around leaves the gene in view, and its camera, exactly where they were.
  const request = ++state.nearbyRequest, radius = Number(document.querySelector("#spatial-radius").dataset.value);
  button.disabled = true; button.textContent = "Querying…"; resultsEl.replaceChildren();
  let nearby = nucleusRenderer.spatialNeighbors(region.chromosome, region.start, region.end, radius, 600);
  if (document.querySelector("#spatial-scope").dataset.value === "same") nearby = nearby.filter(item => item.chromosome === region.chromosome);

  // The nearest eight each get their own colour; the rest share one, so the eye is not asked to tell eighteen hues apart.
  nearby.forEach((item, index) => { item.color = index < NEARBY_COLOURS.length ? NEARBY_COLOURS[index] : "#8fa3ad"; });
  nucleusRenderer.setNeighborhood(nearby);
  if (!nearby.length) { resultsEl.textContent = "No beads found inside this model-coordinate radius."; button.disabled = false; button.textContent = "Look around it"; return; }
  // Rows go up at once. Naming a bead needs Ensembl, so those calls run together in the background
  // and their chips drop in as they land; a cache makes every later search of the same beads instant.
  const provider = state.providers?.get("ensembl");
  const shown = nearby.slice(0, 40).sort((a, b) => String(a.anchor).localeCompare(String(b.anchor), undefined, { numeric: true }) || a.distanceFraction - b.distanceFraction);
  const columns = new Map();
  const columnFor = anchor => {
    let column = columns.get(anchor);
    if (!column) {
      const box = document.createElement("div"); box.className = "nucleus-col";
      const head = document.createElement("div"); head.className = "nucleus-group";
      head.textContent = `near chr${anchor}`;
      const why = document.createElement("span"); why.className = "nucleus-group-note";
      why.textContent = `${NEARBY_COLOURS.length} nearest coloured`;
      head.append(why);
      column = document.createElement("div"); column.className = "nucleus-col-rows";
      box.append(head, column); resultsEl.append(box); columns.set(anchor, column);
    }
    return column;
  };
  resultsEl.classList.add("spatial-neighborhood-results");
  const rows = new Map();
  for (const item of shown) {
    const line = document.createElement("div");
    line.className = "tool spatial-neighbor"; line.setAttribute("role", "button"); line.tabIndex = 0;
    line.title = "Open this stretch on the genome map and select it";
    const swatch = document.createElement("i");
    swatch.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${item.color};vertical-align:middle;flex:0 0 auto`;
    // Left: where it is, and how far. Right: its genes. Two lines on the left so nothing is cut.
    const facts = document.createElement("span"); facts.className = "spatial-facts";
    const where = document.createElement("span"); where.className = "spatial-where";
    where.textContent = `chr${item.chromosome}${item.homolog} ${(item.start / 1_000_000).toFixed(2)}–${(item.end / 1_000_000).toFixed(2)} Mb`;
    where.title = `GRCh37 chr${item.chromosome}:${Math.round(item.start).toLocaleString()}–${Math.round(item.end).toLocaleString()}, the 20 kb bead this hit sits in`;
    const far = document.createElement("span"); far.className = "spatial-far";
    const nm = item.distanceNm;
    far.textContent = nm ? (nm >= 1000 ? `${(nm / 1000).toFixed(2)} µm` : `${Math.round(nm / 5) * 5} nm`) : `${(item.distanceFraction * 100).toFixed(1)}% of the nucleus`;
    far.title = "Centre-to-centre distance in the model, scaled by the paper's 100 nm particle radius";
    const top = document.createElement("span"); top.className = "spatial-top";
    top.append(swatch, where, far);
    facts.remove();
    const chips = document.createElement("span"); chips.className = "chip-row";
    line.append(top, chips);
    let genes = [];
    const open = () => void openRegionOnMap(item, genes[0]);
    line.onclick = open;
    line.onkeydown = event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } };
    rows.set(item, { chips, set: found => { genes = found; } });
    columnFor(item.anchor || `${item.chromosome}${item.homolog}`).append(line);
  }
  button.disabled = false; button.textContent = `Look again · ${nearby.length} beads nearby`;
  if (provider?.overlapGRCh37) {
    const named = shown.slice(0, 40).map(async item => {
      const key = `${item.chromosome}:${item.start}`;
      let genes = beadGeneCache.get(key);
      if (!genes) {
        try {
          const records = await provider.overlapGRCh37(item.chromosome, item.start + 1, item.end);
          genes = [...new Map(records.map(record => state.genesById.get(String(record.external_name || "").toLowerCase())).filter(Boolean).map(gene => [gene[5], gene])).values()];
        } catch { genes = []; }
        beadGeneCache.set(key, genes);
        while (beadGeneCache.size > 4000) beadGeneCache.delete(beadGeneCache.keys().next().value);
      }
      if (request !== state.nearbyRequest) return;
      item.label = genes.map(gene => gene[4]).join(", ");
      const row = rows.get(item); if (!row) return;
      row.set(genes);
      const chipFor = gene => {
        const chip = document.createElement("button");
        chip.type = "button"; chip.className = "gene-chip"; chip.textContent = gene[4];
        chip.title = `Show ${gene[4]} in 3D`;
        chip.onclick = event => { event.stopPropagation(); void flyToGeneInNucleus(gene); };
        return chip;
      };
      const firstFew = genes.length > 2 ? genes.slice(0, 1) : genes.slice(0, 2), rest = genes.slice(firstFew.length);
      for (const gene of firstFew) row.chips.append(chipFor(gene));
      if (rest.length) {
        const more = document.createElement("button");
        more.type = "button"; more.className = "gene-chip gene-chip-more"; more.textContent = `+${rest.length}`;
        more.title = rest.map(gene => gene[4]).join(", ");
        more.onclick = event => { event.stopPropagation(); more.remove(); for (const gene of rest) row.chips.append(chipFor(gene)); };
        row.chips.append(more);
      }
    });
    void Promise.all(named).then(() => {
      if (request !== state.nearbyRequest) return;
      nucleusRenderer.setNeighborhood(nearby.filter(point => point.label || point.color !== "#8fa3ad"));
    });
  }
  if (request === state.nearbyRequest) { button.disabled = false; button.textContent = `Look again · ${nearby.length} beads nearby`; nucleusStatus.textContent = `Spatial neighbors queried in the Dip-C model; bead distance is normalized to the model bounding span. No measured contact data are loaded.`; }
}
// The gene body drawn over the model: exons thick and warm, introns thin and cool, ends capped.
// It rides on its own 2D layer so it stays legible at any zoom, whatever the bead cloud is doing behind it.
function drawNucleusShape(shape, rect, nearby, moving) {
  const layer = document.querySelector("#nucleus-overlay"); if (!layer) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  if (layer.width !== Math.round(rect.width * ratio) || layer.height !== Math.round(rect.height * ratio)) { layer.width = Math.round(rect.width * ratio); layer.height = Math.round(rect.height * ratio); }
  layer.style.cssText = `position:fixed;z-index:3;pointer-events:none;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  const ctx = layer.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  // Nearby genes first, each in the colour its row carries, so the gene body draws over them.
  const taken = [];
  ctx.font = "600 10px system-ui";
  for (const mark of nearby || []) {
    ctx.beginPath(); ctx.arc(mark.x, mark.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#05090de6"; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = mark.color; ctx.stroke();
    ctx.beginPath(); ctx.arc(mark.x, mark.y, 2.6, 0, Math.PI * 2); ctx.fillStyle = mark.color; ctx.fill();
    if (!mark.label) continue;
    const text = mark.label.length > 22 ? `${mark.label.slice(0, 21)}…` : mark.label;
    const box = { left: mark.x + 10, top: mark.y - 5, right: mark.x + 10 + ctx.measureText(text).width, bottom: mark.y + 7 };
    if (taken.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) continue;
    taken.push(box);
    ctx.fillStyle = mark.color; ctx.fillText(text, box.left, mark.y + 3.5);
  }
  if (!shape?.length) return;
  const run = (points, width, color, glow) => {
    if (points.length < 2) return;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    // The glow costs more than everything else on this layer, so it waits until the camera settles.
    if (!moving) { ctx.shadowColor = glow; ctx.shadowBlur = 9; }
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); ctx.shadowBlur = 0;
  };
  for (const path of shape) {
    run(path.intron, 3, "#7fd8ea", "#31e6f2aa");
    // Exons are separate stretches of the body, so each is drawn on its own rather than joined through the introns.
    let piece = [];
    for (const point of path.exon) {
      if (piece.length && Math.hypot(point.x - piece[piece.length - 1].x, point.y - piece[piece.length - 1].y) > 26) { run(piece, 7, "#ffc266", "#ff9f3fcc"); piece = []; }
      piece.push(point);
    }
    run(piece, 7, "#ffc266", "#ff9f3fcc");
    // The trace runs low to high base, so which cap is the start depends on the strand.
    const minus = (state.drawerGene || state.selected)?.[3] === "-";
    const start = minus ? path.tail : path.head, finish = minus ? path.head : path.tail;
    ctx.beginPath(); ctx.arc(start.x, start.y, 3.6, 0, Math.PI * 2); ctx.fillStyle = "#ffffff"; ctx.fill();
    // The far end is an arrowhead, pointing the way the gene is read.
    ctx.beginPath(); ctx.rect(finish.x - 3.4, finish.y - 3.4, 6.8, 6.8);
    ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#101820"; ctx.lineWidth = 2; ctx.lineJoin = "miter";
    ctx.stroke(); ctx.fill();
    ctx.font = "600 9px system-ui"; ctx.fillStyle = "#e8f6fa";
    ctx.fillText("5′", start.x + 6, start.y + 10); ctx.fillText("3′", finish.x + 7, finish.y + 11);
    const middle = path.intron[Math.floor(path.intron.length / 2)] || path.head;
    ctx.font = "600 10px system-ui"; ctx.fillStyle = "#cfe9f2"; ctx.fillText(path.path, middle.x + 8, middle.y - 7);
  }
}
// The nucleus has its own way in: a gene typed here is placed on GRCh37 and flown to, and nothing about the map moves.
async function flyToGeneInNucleus(entry) {
  const where = document.querySelector("#nucleus-where");
  const gene = typeof entry === "string" ? state.genesById.get(entry.toLowerCase().trim()) : entry;
  if (!gene) { if (where) where.textContent = `No gene called ${entry} in this atlas.`; return false; }
  if (where) where.textContent = `Finding ${gene[4]}…`;
  if (state.nucleusGene?.[5] !== gene[5]) {
    state.nearbyRequest++;
    nucleusRenderer?.setNeighborhood([]);
    const results = document.querySelector("#spatial-neighborhood-results"); if (results) results.replaceChildren();
    const again = document.querySelector("#spatial-neighborhood-run"); if (again) { again.disabled = false; again.textContent = "Look around it"; }
    const contacts = document.querySelector("#nucleus-contacts"); if (contacts) contacts.textContent = "";
  }
  state.nucleusGene = gene;
  const request = ++state.spatialRequest;
  const placed = await mapGeneToSpatial(gene, "#fff0a5", true, request);
  if (!placed && where && request === state.spatialRequest) where.textContent = `${gene[4]} could not be placed on GRCh37, which this model uses.`;
  return placed;
}
// Genes put up for comparison in the nucleus, beyond whatever the gene sets hold.
const nucleusCompared = new Map();
async function compareGeneInNucleus(symbol) {
  const box = document.querySelector("#nucleus-contacts");
  const gene = state.genesById.get(String(symbol).toLowerCase().trim());
  if (!gene) { box.textContent = `No gene called ${symbol} in this atlas.`; return; }
  try {
    const record = await state.providers.get("ensembl").lookupGRCh37Symbol(gene[4]);
    if (record.assembly !== "GRCh37" || !record.seq_region_name || !Number.isFinite(record.start + record.end)) throw new Error("no GRCh37 place");
    nucleusCompared.set(gene[4].toUpperCase(), { symbol: gene[4], chromosome: String(record.seq_region_name).replace(/^chr/i, ""), start: record.start, end: record.end, color: "#ff9f6e" });
    await syncSpatialSelections();
    showNucleusContacts();
  } catch { box.textContent = `${gene[4]} could not be placed on GRCh37, which this model uses.`; }
}
// How far the gene in view sits from every gene marked in a gene set, nearest homolog pair first.
function showNucleusContacts() {
  const box = document.querySelector("#nucleus-contacts"); if (!box || !nucleusRenderer) return;
  const answer = nucleusRenderer.geneDistances?.();
  if (!answer?.items?.length) {
    box.textContent = "";
    return;
  }
  const table = document.createElement("table");
  const typical = answer.typical || 0;
  const head = document.createElement("tr"); head.innerHTML = `<td colspan="2" style="color:#9fb0b8">Distance from ${answer.symbol}${typical ? ` · a random pair sits ${typical.toFixed(2)} apart` : ""}</td>`;
  table.append(head);
  for (const item of answer.items.slice(0, 12)) {
    const row = document.createElement("tr");
    const near = typical && item.distance < typical * .35;
    row.innerHTML = `<td class="${near ? "near" : ""}">${near ? "● " : ""}${item.symbol} <span style="color:#7d8d95">chr${item.chromosome} · ${item.fromPath}→${item.toPath}</span></td><td>${item.distance.toFixed(3)}</td>`;
    table.append(row);
  }
  const note = document.createElement("small");
  note.style.cssText = "display:block;margin-top:3px;color:#7d8d95";
  note.textContent = "Model units, one reconstructed genome. Closeness here is not a measured contact.";
  box.replaceChildren(table, note);
}
async function syncSpatialSelections() {
  if (state.viewMode !== "nucleus" || !nucleusRenderer?.metadata) return;
  const request = state.spatialRequest;
  const mapped = [];
  for (const set of state.geneSets.filter(item => item.visible !== false)) {
    for (const id of set.genes) {
      const gene = state.genesById.get(id.toLowerCase()); if (!gene) continue;
      try { const record = await state.providers.get("ensembl").lookupGRCh37Symbol(gene[4]); if (record.assembly === "GRCh37" && record.seq_region_name && Number.isFinite(record.start + record.end)) mapped.push({ chromosome: record.seq_region_name, start: record.start - 1, end: record.end, color: set.color, symbol: gene[4] }); } catch {}
    }
  }
  for (const gene of nucleusCompared.values()) mapped.push(gene);
  if (state.viewMode === "nucleus" && request === state.spatialRequest) nucleusRenderer.setGeneMarkers(mapped);
  // A gene flown to from the nucleus's own search stays the one in view, whatever the map has selected.
  const anchor = state.nucleusGene || state.selected;
  if (request === state.spatialRequest && anchor) mapGeneToSpatial(anchor, "#fff0a5", true, request);
}
document.querySelector("#nucleus-compare").onsubmit = event => {
  event.preventDefault();
  const field = document.querySelector("#nucleus-compare-gene"), symbol = field.value.trim();
  if (symbol) { void compareGeneInNucleus(symbol); field.value = ""; }
};
function markIsolated(chromosome) {
  for (const button of document.querySelectorAll("#nucleus-chromosomes button")) button.classList.toggle("on", button.textContent === chromosome);
}
// Back to whatever gene the drawer is showing, wherever the camera has wandered.
document.querySelector("#nucleus-gene-view").onclick = () => { const gene = state.drawerGene || state.selected; if (gene) void flyToGeneInNucleus(gene); };
// The model notes sit in a popover on the circled i, on hover and on click.
{
  const mark = document.querySelector("#nucleus-info"), note = document.querySelector("#nucleus-note-box");
  document.body.append(note);
  let pinned = false;
  const show = on => {
    note.hidden = !on; mark.setAttribute("aria-expanded", String(on));
    if (!on) return;
    note.style.visibility = "hidden"; note.style.left = "0px"; note.style.top = "0px";
    const at = mark.getBoundingClientRect(), size = note.getBoundingClientRect();
    note.style.left = `${Math.max(8, Math.min(innerWidth - size.width - 8, at.right - size.width))}px`;
    const below = at.bottom + 6;
    note.style.top = `${size.height <= innerHeight - below - 8 ? below : Math.max(8, at.top - size.height - 6)}px`;
    note.style.visibility = "";
  };
  mark.onmouseenter = () => { if (!pinned) show(true); };
  mark.onmouseleave = () => { if (!pinned) show(false); };
  mark.onclick = () => { pinned = !pinned; show(pinned); };
  note.onmouseleave = () => { if (!pinned) show(false); };
  document.addEventListener("click", event => { if (pinned && !note.contains(event.target) && event.target !== mark) { pinned = false; show(false); } });
}
document.querySelector("#nucleus-reset").onclick = () => { state.spatialRequest++; markIsolated(null); nucleusRenderer?.reset(); document.querySelector("#nucleus-selection").textContent = ""; };
document.querySelector("#spatial-neighborhood-run").onclick = showSpatialNeighborhood;
// Segmented buttons in place of native dropdowns: legible, and they re-run the search on the spot.
for (const group of document.querySelectorAll("#spatial-scope, #spatial-radius")) group.onclick = event => {
  const button = event.target.closest("button[data-v]"); if (!button) return;
  group.dataset.value = button.dataset.v;
  for (const other of group.querySelectorAll("button")) other.classList.toggle("on", other === button);
  if (nucleusRenderer?.selectedRegion) void showSpatialNeighborhood();
};

function overviewHit(p) {
  const x = (p.x - canvas.clientWidth / 2 - state.overviewX) / state.overviewScale + canvas.clientWidth / 2;
  const y = (p.y - canvas.clientHeight / 2 - state.overviewY) / state.overviewScale + canvas.clientHeight / 2;
  for (const item of state.layout) if (Math.abs(x - item.x) <= item.w * .9 && y >= item.y && y <= item.y + item.h) {
    return { chr: item.chr, bp: clamp((y - item.y) / item.h * item.chr.length, 0, item.chr.length) };
  }
  return null;
}
function focusAt(chr, bp, screen = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, targetZoom = 1, animate = true) {
  cancelCameraAnimation();
  const rect = canvas.getBoundingClientRect();
  const item = state.layout.find(x => x.chr.name === chr.name);
  const overviewX = item ? rect.width / 2 + state.overviewX + (item.x - rect.width / 2) * state.overviewScale : rect.width / 2;
  const overviewH = item ? item.h * state.overviewScale : rect.height * .24;
  const scale = Math.max(1e-12, overviewH / chr.length);
  // A single click on a mini chromosome should arrive at a useful fitted
  // chromosome view. Explicit zoom levels (for example, double-click 30x)
  // retain their caller-selected magnification.
  const fittedTargetZoom = targetZoom === null ? 1 : targetZoom === 1 ? Math.max(1, rect.height * .8 / Math.max(1, overviewH)) : targetZoom;
  if (targetZoom === 1) bp = chr.length / 2;
  state.focus = chr; state.zoom = 1; state.focusProgress = animate ? 0 : 1;
  if (animate) { state.viewpoint = "chromosome"; showLegend(); }
  state.view = new GenomeViewport({ width: rect.width, height: rect.height, centerX: bp, centerY: 0, scale, zoomLevel: 1, minZoom: 1, maxZoom: 1e9, orientationPreference: state.orientationPreference });
  const startX = bp - (screen.y - rect.height / 2) / scale, startY = (rect.width / 2 - (Number.isFinite(screen.x) ? screen.x : overviewX)) / scale;
  state.view.centerX = startX; state.view.centerY = startY;
  // Retain the chromosome's overview x-position until its single ideogram
  // finishes morphing into the centered chromosome axis.
  if (!animate) state.view.constrainToAxis(chr.length);
  if (state.locked) state.view.setOrientationLock(Math.PI / 2);
  if (animate) draw();
  if (!animate) { state.view.centerOn({ x: bp, y: 0 }); state.view.setZoomLevel(fittedTargetZoom).constrainToAxis(chr.length); state.zoom = fittedTargetZoom; draw(); return; }
  const start = performance.now(), duration = reducedMotion() ? 0 : 300;
  function transition(now) {
    const t = duration ? clamp((now - start) / duration, 0, 1) : 1;
    const eased = 1 - (1 + 8 * t) * Math.exp(-8 * t);
    const progress = clamp(eased, 0, 1), level = Math.pow(Math.max(1, fittedTargetZoom), progress);
    state.focusProgress = progress; state.view.setZoomLevel(level);
    state.view.centerOn({ x: startX + (bp - startX) * progress, y: startY * (1 - progress) });
    if (progress >= 1) state.view.constrainToAxis(chr.length);
    state.zoom = level; draw();
    if (t < 1) cameraAnimation = requestAnimationFrame(transition); else { cameraAnimation = 0; state.focusProgress = 1; state.view.centerOn({ x: bp, y: 0 }).constrainToAxis(chr.length); draw(); }
  }
  cameraAnimation = requestAnimationFrame(transition);
}
function baseScaleFor(chr) {
  const item = state.layout.find(entry => entry.chr.name === chr.name);
  return (item?.h || canvas.clientHeight * .24) / chr.length;
}
function representativeTranscript(gene) {
  const features = state.featuresByChr.get(gene[0]) || [];
  const transcripts = features.filter(f => f[0] === "t" && f[3] === gene[5]);
  const defaultId = state.canonicalTranscriptByGene.get(`${gene[0]}:${gene[5]}`) || transcriptCatalogFor(gene)?.default;
  if (defaultId) return transcripts.find(feature => feature[4] === defaultId) || null;
  const byId = new Map();
  for (const feature of features) if (feature[3] === gene[5] && feature[4]) { if (!byId.has(feature[4])) byId.set(feature[4], []); byId.get(feature[4]).push(feature); }
  const score = transcript => {
    const related = byId.get(transcript[4]) || [], coding = related.filter(feature => feature[0] === "c"), hasStart = related.some(feature => feature[0] === "s"), hasStop = related.some(feature => feature[0] === "z");
    const isCodingGene = classifyGeneBiotype(gene[6]) === "protein-coding", codingTx = coding.length > 0, curated = /^(NM_|NR_)/.test(transcript[4]), complete = codingTx && hasStart && hasStop;
    const type = String(transcript[6]).toLowerCase();
    return [Number(isCodingGene ? codingTx : !codingTx), Number(curated), Number(complete), Number(type.includes("mrna") || type.includes("protein")), coding.reduce((sum, feature) => sum + feature[2] - feature[1], 0), transcript[2] - transcript[1]];
  };
  transcripts.sort((a, b) => { const x = score(a), y = score(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return a[4].localeCompare(b[4]); });
  return transcripts[0] || null;
}
function neighborhoodSpan(gene) {
  const genes = state.genesByChr.get(gene[0]) || [], i = genes.findIndex(g => g[5] === gene[5]);
  const neighbors = i < 0 ? [gene] : genes.slice(Math.max(0, i - 3), Math.min(genes.length, i + 4));
  const localSpan = neighbors.at(-1)[2] - neighbors[0][1];
  const flank = clamp(Math.max(gene[2] - gene[1], localSpan) * .5, 100_000, 1_500_000);
  return Math.min(state.data.chromosomes.find(c => c.name === gene[0]).length, Math.max(localSpan + flank * 2, (gene[2] - gene[1]) * 1.25));
}
function destinationFor(gene, destination, { fromNavigator = false } = {}) {
  showTooltip(null);
  const chr = state.data.chromosomes.find(c => c.name === gene?.[0]) || state.focus || state.data.chromosomes[0];
  if (!chr) return;
  cancelCameraAnimation();
  if (state.viewMode !== "map") setViewMode("map");
  state.viewpoint = destination;
  if (destination === "genome") {
    state.focus = null; state.view = null; state.zoom = 1; state.overviewScale = 1; state.overviewX = 0; state.overviewY = 0;
    draw(); return;
  }
  const center = destination === "chromosome" ? chr.length / 2 : gene ? (gene[1] + gene[2]) / 2 : (state.view?.centerX ?? chr.length / 2);
  const needsFocus = !state.view || state.focus?.name !== chr.name;
  if (needsFocus) { focusAt(chr, center, undefined, 1, false); state.focusProgress = 0; }
  const span = destination === "chromosome" ? chr.length : destination === "neighborhood" ? (gene ? neighborhoodSpan(gene) : 1_000_000) : destination === "sequence" ? 80 : gene ? Math.max(1, gene[2] - gene[1]) * 1.2 : 100_000;
  const angle = destination === "chromosome" ? Math.PI / 2 : destination === "neighborhood" ? Math.atan2(canvas.clientHeight * .75, canvas.clientWidth) : 0;
  const axisPixels = Math.abs(Math.cos(angle)) * canvas.clientWidth + Math.abs(Math.sin(angle)) * canvas.clientHeight;
  const fit = destination === "chromosome" ? .8 : .82;
  const currentScale = state.view.scale, currentZoom = state.view.zoomLevel, maxZoom = Math.min(1e9, currentZoom * MAX_BASE_PIXELS / currentScale), targetZoom = clamp(currentZoom / currentScale * (fromNavigator && destination === "sequence" ? 16 : axisPixels * fit / span), 1, maxZoom);
  const targetCenter = fromNavigator && state.focus?.name === chr.name && ["neighborhood", "sequence"].includes(destination)
    ? state.view.centerX : destination === "sequence" && gene ? selectedSequenceAnchor(gene, chr) : center;
  const fromCenter = state.view.centerX, fromZoom = currentZoom, start = performance.now(), duration = reducedMotion() ? 0 : 280;
  const orientToGene = destination === "transcripts" && !fromNavigator;
  if (!orientToGene && state.geneNavigationOrientation && !state.locked) {
    state.geneNavigationOrientation = false; state.view.setOrientationLock(null);
  }
  const initialAngle = state.view.angle;
  if (state.locked || orientToGene) { state.view.setOrientationLock(initialAngle); if (!state.locked && orientToGene) state.geneNavigationOrientation = true; }
  function frame(now) {
    const t = clamp((now - start) / duration, 0, 1), eased = t * t * (3 - 2 * t);
    if (state.locked || orientToGene) state.view.setOrientationLock(initialAngle + (angle - initialAngle) * eased);
    if (needsFocus) state.focusProgress = eased;
    state.view.centerOn({ x: fromCenter + (targetCenter - fromCenter) * eased, y: 0 });
    state.view.setZoomLevel(fromNavigator ? fromZoom * (targetZoom / fromZoom) ** eased : fromZoom + (targetZoom - fromZoom) * eased).constrainToAxis(chr.length);
    state.zoom = state.view.zoomLevel; draw();
    if (t < 1) cameraAnimation = requestAnimationFrame(frame);
    else {
      cameraAnimation = 0;
      if (gene) { if (!fromNavigator) selectGene(gene); if (["neighborhood", "transcripts", "sequence"].includes(destination)) loadFeatureTiles(chr, gene[1], gene[2]); }
      draw();
    }
  }
  cameraAnimation = requestAnimationFrame(frame);
}
function selectedSequenceAnchor(gene, chr) {
  const selection = state.sequenceSelection;
  if (selection?.chr === chr.name && selection.kind !== "gene-span") return (selection.start + selection.end) / 2;
  const transcript = representativeTranscript(gene), features = state.featuresByChr.get(gene[0]) || [];
  const cds = transcript && features.find(f => f[0] === "c" && f[4] === transcript[4]);
  return cds ? (cds[1] + cds[2]) / 2 : transcript ? (transcript[1] + transcript[2]) / 2 : clamp(gene?.[1] || 0, 0, chr.length - 1);
}
function animateSearch(gene) {
  state.selected = gene; state.selectedFeature = null; state.userSelectedTranscript = false; state.selectedTranscript = defaultTranscriptId(gene);
  if (state.sequenceSelection?.kind !== "multi-feature") clearMolecularSelection();
  state.tracedProtein = null;
  const chr = state.data.chromosomes.find(item => item.name === gene[0]); if (chr) pinGeneFeatureAnnotations(chr, gene);
  ensureTranscriptCatalog(gene[0]);
  openGeneDrawer(gene);
  destinationFor(gene, "transcripts");
}
function selectGene(gene) {
  const sameGene = state.selected?.[0] === gene[0] && state.selected?.[5] === gene[5];
  if (!sameGene && state.sequenceSelection?.kind !== "multi-feature") clearMolecularSelection();
  state.selected = gene;
  if (!sameGene) state.selectedFeature = null;
  if (!sameGene || !state.userSelectedTranscript) { state.userSelectedTranscript = false; state.selectedTranscript = defaultTranscriptId(gene); }
  ensureTranscriptCatalog(gene[0]);
  const chr = state.data.chromosomes.find(c => c.name === gene[0]);
  if (chr) pinGeneFeatureAnnotations(chr, gene);
  showGeneContext(gene); draw();
}
function clearMolecularSelection() {
  if (!state.sequenceSelection && !state.selectedFeature && !state.activeEndpoint) return;
  state.sequenceSelection = null; state.selectedFeature = null; state.activeEndpoint = null;
  state.sequencePropertiesRequest++; state.magnifierToken++; state.sequencePanelOpen = false;
  document.querySelector("#endpoint-magnifier")?.setAttribute("hidden", "");
  contextEl.classList.remove("show", "molecular-context");
}
function selectGeneTranscript(gene, accession) {
  state.selectedTranscript = accession;
  state.userSelectedTranscript = true;
}
let inclusionResizeObserver = null;
// Predicted models can be hidden, except where a gene has nothing else.
function listedTranscripts(transcripts) {
  if (atlasSetting("predicted") !== "false") return transcripts;
  const curated = transcripts.filter(tx => !/^X[MR]_/.test(tx[4]));
  return curated.length ? curated : transcripts;
}
// Same order as the Protein tab once names are known: proteins together, noncoding transcripts last.
function isoformOrder(session, transcripts) {
  if (!session.names) return transcripts;
  const order = new Map([...session.names.keys()].map((id, index) => [id, index]));
  return transcripts.toSorted((a, b) => (order.get(a[4]) ?? 1e6) - (order.get(b[4]) ?? 1e6));
}
function renderInclusionMatrix(gene, features, transcripts) {
  const panel = geneDrawerContent.querySelector("[data-inclusion-matrix]");
  if (!panel) return;
  if (panel.dataset.ready) { panel.resizeMatrix?.(); return; }
  const model = geneExonModel(gene[0], gene[5], features);
  if (!model.complete) { panel.textContent = "Loading complete transcript annotations…"; return; }
  const blocks = displayedGeneIntervals(model).blocks;
  const columns = blocks.flatMap(block => {
    const bounds = [...new Set([block.start, block.end, ...block.spliceSites.map(site => site.bp)])].sort((a, b) => a - b);
    return bounds.slice(1).map((end, i) => {
      const index = gene[3] === "-" ? bounds.length - 2 - i : i;
      const segment = bounds.length > 2 ? (index < 26 ? String.fromCharCode(97 + index) : `.${index + 1}`) : "";
      return { start: bounds[i], end, id: block.id, segment };
    });
  });
  if (gene[3] === "-") columns.reverse();
  const catalogRows = sortedTranscriptRows(new Map(transcripts.map(tx => [tx[4], tx]))).map(([, tx]) => tx);
  let rows = catalogRows;
  const session = proteinDiagramSession(gene), rowHeight = 32; let labelWidth = 300;
  let columnWidth = 30;
  const related = new Map(rows.map(tx => [tx[4], transcriptFeatures(gene[0], tx[4])]));
  // First and last exon column of each transcript. Between them, an empty column is a skipped exon.
  const extent = new Map(rows.map(tx => {
    const exons = related.get(tx[4]).filter(f => f[0] === "e"), used = columns.flatMap((col, i) => exons.some(exon => exon[1] < col.end && exon[2] > col.start) ? [i] : []);
    return [tx[4], [used[0], used.at(-1)]];
  }));
  const make = (tag, className, text) => {
    const el = document.createElement(tag); el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const table = make("div", "inclusion-table");
  const header = make("div", "inclusion-header");
  const corner = make("div", "inclusion-corner"); corner.append(make("span", "", "Isoform"), make("span", "", "Transcript"), make("span", "", "Length"));
  const everyTranscript = () => transcriptFastaText(gene, rows, session);
  corner.append(transcriptIconButton("copy", `Copy all ${catalogRows.length} transcripts as FASTA`, everyTranscript), transcriptIconButton("download", `Download all ${catalogRows.length} transcripts as FASTA`, everyTranscript, `${gene[4]}_transcripts.fasta`));
  header.append(corner);
  for (const col of columns) {
    const cell = make("div", "inclusion-column", col.id + col.segment);
    cell.title = `chr${gene[0]}:${col.start + 1}–${col.end} · ${col.end - col.start} bp`;
    header.append(cell);
  }
  const body = make("div", "inclusion-body");
  body.style.height = `${rows.length * rowHeight}px`;
  table.append(header, body); panel.replaceChildren(table); panel.dataset.ready = "true";
  panel.refreshNames = () => {
    rows = isoformOrder(session, catalogRows);
    // The columns are as wide as their longest text, so names, accessions and lengths stay together.
    ctx.save(); ctx.font = "600 12px system-ui"; const widest = Math.max(52, ...rows.map(tx => { const name = session.names?.get(tx[4]); return cachedTextWidth(name ? name.label + (name.owner ? ` ${name.owner}` : "") : "Matching…"); })) + 14;
    ctx.font = "11px system-ui"; const accession = Math.max(...rows.map(tx => cachedTextWidth(tx[4]) + (isEnsembl(tx[4]) ? 58 : 0) + (tx[4] === defaultTranscriptId(gene) ? 16 : 0))) + 6; ctx.restore();
    const wide = [Math.ceil(Math.min(190, widest)), Math.ceil(accession)]; table.style.setProperty("--name", `${wide[0]}px`); table.style.setProperty("--accession", `${wide[1]}px`); labelWidth = wide[0] + wide[1] + 134; table.style.setProperty("--label", `${labelWidth}px`);
    delete body.dataset.range; panel.resizeMatrix();
  };
  function rowLabel(tx) {
    const id = tx[4], name = session.names?.get(id), isDefault = id === defaultTranscriptId(gene), coding = related.get(id).some(f => f[0] === "c");
    const label = make("div", "inclusion-label"), pick = make("button", "inclusion-accession"); pick.type = "button";
    const title = make("strong", "", name ? name.label : coding ? transcriptLoadErrors.has(id) ? "Unavailable" : session.names ? "Unmatched" : "Matching…" : "Noncoding");
    if (name?.owner) title.append(make("small", "", ` ${name.owner}`));
    pick.append(title, make("span", "", id + (isDefault ? " ★" : ""))); if (isEnsembl(id)) pick.append(make("em", "source-badge", "Ensembl"));
    pick.title = [name ? `${name.label}${name.owner ? ` (${name.owner})` : ""}` : "", id, isDefault && "default transcript", name?.predicted && "computationally predicted", isEnsembl(id) && "from Ensembl, not in RefSeq",
      name?.shared > 1 && `${name.shared} transcripts encode this protein and differ outside its coding sequence`].filter(Boolean).join(" · ");
    pick.onclick = () => { selectGeneTranscript(gene, id); showGeneContext(gene); draw(); };
    label.append(pick);
    const length = make("span", "inclusion-length", `${transcriptLength(related.get(id)).toLocaleString()} nt`); length.title = "Spliced transcript length, UTRs included";
    label.append(length);
    label.append(transcriptIconButton("copy", `Copy ${id} nucleotide sequence`, () => transcriptNucleotides(gene, tx)),
      transcriptIconButton("download", `Download ${id} as FASTA`, () => transcriptFastaText(gene, [tx], session), `${gene[4]}_${id}.fasta`));
    return label;
  }
  function drawRows() {
    const start = Math.max(0, Math.floor((panel.scrollTop - rowHeight) / rowHeight) - 3);
    const end = Math.min(rows.length, Math.ceil((panel.scrollTop + panel.clientHeight) / rowHeight) + 3);
    const firstColumn = Math.max(0, Math.floor(panel.scrollLeft / columnWidth) - 2);
    const lastColumn = Math.min(columns.length, Math.ceil((panel.scrollLeft + panel.clientWidth - labelWidth) / columnWidth) + 3);
    const range = `${start}:${end}:${firstColumn}:${lastColumn}:${columnWidth}`;
    if (body.dataset.range === range) return;
    body.dataset.range = range;
    const fragment = document.createDocumentFragment();
    for (let row = start; row < end; row++) {
      const tx = rows[row], txFeatures = related.get(tx[4]) || [];
      const exons = txFeatures.filter(f => f[0] === "e");
      const coding = txFeatures.filter(f => f[0] === "c" || f[0] === "z");
      const retainedForTranscript = [...model.introns.values()].filter(intron =>
        intron.retained && intron.retentionTranscripts.includes(tx[4]));
      const first = coding.length ? Math.min(...coding.map(f => f[1])) : null;
      const last = coding.length ? Math.max(...coding.map(f => f[2])) : null;
      const line = make("div", "inclusion-row"); line.style.top = `${row * rowHeight}px`;
      const sequence = session.names?.get(tx[4])?.sequence, above = row && session.names?.get(rows[row - 1][4])?.sequence, below = row + 1 < rows.length && session.names?.get(rows[row + 1][4])?.sequence;
      const joined = sequence && sequence === above, paired = joined || sequence && sequence === below;
      if (tx[4] === state.selectedTranscript) line.classList.add("selected");
      if (paired) line.classList.add("paired");
      if (!joined && row) line.classList.add("starts");
      line.append(rowLabel(tx));
      const spacer = make("div", "inclusion-spacer"); spacer.style.width = `${firstColumn * columnWidth}px`; line.append(spacer);
      for (const [offset, col] of columns.slice(firstColumn, lastColumn).entries()) {
        const overlaps = exons.filter(exon => exon[1] < col.end && exon[2] > col.start);
        const cell = make("button", "inclusion-cell"); cell.type = "button";
        const index = firstColumn + offset, [from, to] = extent.get(tx[4]);
        if (index >= from && index <= to) cell.classList.add(overlaps.length ? "used" : "skipped");
        if (index === from) cell.classList.add("first");
        if (index === to) cell.classList.add("last");
        const segments = [];
        for (const exon of overlaps) {
          const left = Math.max(col.start, exon[1]), right = Math.min(col.end, exon[2]);
          const cuts = [...new Set([left, right, ...coding.flatMap(c => [c[1], c[2]]).filter(n => n > left && n < right)])].sort((a, b) => a - b);
          for (let i = 1; i < cuts.length; i++) {
            const a = cuts[i - 1], b = cuts[i];
            const kind = coding.some(c => c[1] < b && c[2] > a) ? "coding" :
              !coding.length ? (/mrna|protein.coding/i.test(tx[6]) ? "unknown" : "noncoding") :
              gene[3] === "+" ? b <= first ? "utr5" : a >= last ? "utr3" : "unknown" :
                a >= last ? "utr5" : b <= first ? "utr3" : "unknown";
            const part = make("span", `inclusion-part ${kind}`); part.style.left = `${100 * (gene[3] === "-" ? col.end - b : a - col.start) / (col.end - col.start)}%`;
            part.style.width = `${100 * (b - a) / (col.end - col.start)}%`;
            part.style.background = transcriptColors[kind] || "#87939b"; cell.append(part); segments.push(kind);
          }
        }
        const retained = retainedForTranscript.some(intron => intron.start < col.end && intron.end > col.start);
        if (retained) cell.classList.add("retained");
        const names = { coding: "CDS", utr5: "5′ UTR", utr3: "3′ UTR", noncoding: "noncoding exon", unknown: "unspecified exon" };
        const included = overlaps.map(exon => `${Math.max(col.start, exon[1]) + 1}–${Math.min(col.end, exon[2])}`).join(", ");
        cell.title = `${col.id}${col.segment} · ${tx[4]} · chr${gene[0]}:${col.start + 1}–${col.end} · ${col.end-col.start} bp · ${segments.length ? [...new Set(segments)].map(kind => names[kind]).join(", ") : index > from && index < to ? "skipped" : "not in this transcript"}${included ? ` · included: ${included}` : ""}${retained ? " · retained intron" : ""}`;
        cell.setAttribute("aria-label", cell.title);
        cell.onclick = () => {
          const start = Math.max(col.start, overlaps[0]?.[1] ?? col.start);
          const end = Math.min(col.end, overlaps[0]?.[2] ?? col.end);
          selectGeneTranscript(gene, tx[4]);
          const feature = ["e", start, end, gene[5], tx[4], `${col.id}${col.segment}`, overlaps.length ? "exon segment" : "excluded exon", tx[7]];
          activateFeature(feature);
        };
        line.append(cell);
      }
      fragment.append(line);
    }
    body.replaceChildren(fragment);
  }
  panel.addEventListener("scroll", drawRows, { passive: true });
  panel.resizeMatrix = () => {
    if (!panel.isConnected || panel.closest("[hidden]")) return;
    const scrollArea = panel.closest(".gene-drawer-scroll");
    // Leaves room for the splice structures heading below, however far the pane is scrolled.
    const available = scrollArea.getBoundingClientRect().bottom - panel.getBoundingClientRect().top - scrollArea.scrollTop - 40;
    panel.style.maxHeight = `${Math.max(60, Math.min(geneDrawerEl.classList.contains("maximized") ? scrollArea.clientHeight * .58 : 360, available))}px`;
    columnWidth = clamp(Math.floor((panel.clientWidth - labelWidth) / columns.length), 32, 64);
    table.style.setProperty("--column", `${columnWidth}px`);
    header.style.width = body.style.width = `${labelWidth + columns.length * columnWidth}px`;
    drawRows();
  };
  inclusionResizeObserver?.disconnect();
  let matrixResizeFrame = 0;
  inclusionResizeObserver = new ResizeObserver(() => {
    if (!matrixResizeFrame) matrixResizeFrame = requestAnimationFrame(() => { matrixResizeFrame = 0; panel.resizeMatrix(); });
  });
  inclusionResizeObserver.observe(geneDrawerEl);
  panel.refreshNames();
}

let drawerRenderSnapshot = null;
function showGeneContext(gene) {
  if (!state.drawerOpen || state.drawerGene?.[5] !== gene?.[5]) return;
  const previousScroll = geneDrawerEl.querySelector(".gene-drawer-scroll")?.scrollTop || 0;
  const previousMatrix = geneDrawerContent.querySelector("[data-inclusion-matrix]");
  const matrixScroll = previousMatrix ? [previousMatrix.scrollLeft, previousMatrix.scrollTop] : null;
  const snapshot = [gene, state.featuresByChr.get(gene[0]), state.selectedTranscript, state.selectedFeature,
    state.sequenceSelection, state.sequenceSelection?.start, state.sequenceSelection?.end,
    state.expandedTranscriptAccessions.get(`${gene[0]}:${gene[5]}`), state.transcriptCache.get(state.selectedTranscript),
    transcriptCatalogFor(gene), themeName, Object.values(transcriptColors).join(",")];
  if (drawerRenderSnapshot?.length === snapshot.length && snapshot.every((item, index) => item === drawerRenderSnapshot[index])) return;
  drawerRenderSnapshot = snapshot;
  const features = state.featuresByChr.get(gene[0]), transcripts = features?.filter(f => f[0] === "t" && f[3] === gene[5]) || [];
  if (!state.selectedTranscript) state.selectedTranscript = defaultTranscriptId(gene);
  const detail = state.selectedFeature?.[3] === gene[5] ? state.selectedFeature : null;
  const featureName = detail ? ({ t: "Transcript", e: "Exon", i: "Intron", s: "Splice junction", u: detail[5], c: "Coding sequence", z: "Stop codon" }[detail[0]] || "Feature") : "";
  const exonModel = detail ? geneExonModel(gene[0], gene[5], features || []) : null, shared = detail?.[0] === "e" ? exonModel?.exons.get(`${detail[1]}:${detail[2]}`) : detail?.[0] === "i" ? exonModel?.introns.get(`${detail[1]}:${detail[2]}`) : null;
  const junction = detail?.spliceJunction || detail?.sharedIntron || (detail?.[0] === "s" ?
    exonModel?.introns.get(`${detail[1]}:${detail[2]}`) : null);
  const subfeature = (detail?.[0] === "c" && detail[8] ? ` · phase ${detail[8]}` : detail?.combinedExonId ? ` · combined exon ${detail.combinedExonId}` : detail?.[0] === "e" && detail[8] ? ` · transcript exon ${transcriptExonLabel(exonModel, detail[4], detail)}` : "") + (shared ? ` · shared feature ${shared.id} · ${shared.transcripts.size} transcript${shared.transcripts.size === 1 ? "" : "s"}` : "");
  const accession = state.manifest?.chromosomes?.find(item => item.name === gene[0])?.refseq, efetch = detail && accession ? `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nuccore&id=${encodeURIComponent(accession)}&seq_start=${detail[1] + 1}&seq_stop=${detail[2]}&strand=${gene[3] === "-" ? 2 : 1}&rettype=fasta&retmode=text` : "";
  const expansionKey = `${gene[0]}:${gene[5]}`, individualShown = isoformsShown(gene);
  geneDrawerHeading.innerHTML = `<strong>${gene[4]}</strong><span>chr${gene[0]}:${(gene[1] + 1).toLocaleString()}–${gene[2].toLocaleString()} · ${geneBiotypeLabel(gene)} · ${gene[3]} strand</span>`;
  const swatch = (kind, label) => `<span><i class="${kind}" style="background:${transcriptColors[kind]}"></i>${label}</span>`;
  const isoformMarkup = features ? `<div class="isoform-toolbar"><button class="tool" data-toggle-isoforms>${individualShown ? "Hide isoforms on map" : "Show all isoforms on map"}</button>
    <div class="matrix-key">${swatch("coding", "CDS")}${swatch("utr5", "5′ UTR")}${swatch("utr3", "3′ UTR")}${swatch("noncoding", "Noncoding")}<span><i class="skipped"></i>Skipped</span><span><i class="retained"></i>Retained intron</span></div></div>
    <div data-inclusion-matrix></div>${transcripts.length > 1 ? '<details class="splice-compare" open><summary>Splice structures<button class="tool" type="button" data-splice-scale></button></summary><div data-splice-graph></div></details>' : ""}` : "<span>Transcript annotations are still loading.</span>";
  const proteinSelection = state.sequenceSelection?.kind === "protein" ? state.sequenceSelection : null;
  const sequenceMarkup = state.sequenceSelection?.kind === "sequence-set" ? "<span>See the sequence selection panel for strand- and transcript-specific actions.</span>" : proteinSelection ? proteinSelection.geneId === gene[5] ? proteinSelectionMarkup(proteinSelection) :
    "<span>No sequence interval selected for this gene.</span>" : state.sequenceSelection ? `<span class="tx-title">${detail ? `${featureName} · ${detail[5] || detail[6] || detail[4]} · transcript ${detail[4]}${subfeature}` : state.sequenceSelection.kind === "gene-span" ? "Complete genomic gene interval" : "Selected genomic interval"}</span><span> T2T-CHM13v2.0 · chr${gene[0]}:${(state.sequenceSelection.start + 1).toLocaleString()}–${state.sequenceSelection.end.toLocaleString()} · ${(state.sequenceSelection.end - state.sequenceSelection.start).toLocaleString()} bases</span><div class="set-actions"><button class="tool" data-copy-selection>Copy genomic DNA</button><button class="tool" data-copy-selection-reverse>Copy reverse complement</button><button class="tool" data-copy-selection-coords>Copy coordinates</button>${efetch ? `<a class="tool" target="_blank" rel="noreferrer" href="${efetch}">NCBI FASTA ↗</a>` : ""}</div>${detail ? `<span data-feature-gc class="tx-title">GC: calculating · ${detail[7] || gene[3]} strand</span>${junction ? `${spliceJunctionDetail(junction, detail[4])}<button class="tool" data-copy-junction-flanks>Copy donor + acceptor flanks</button>` : ""}${detail[0] === "e" ? '<button class="tool" data-gc-junction style="margin-top:6px">Exon–intron GC</button><div data-gc-profile></div>' : ""}<div class="set-actions"><button class="tool" data-copy-feature>Copy feature sequence</button><button class="tool" data-copy-feature-reverse>Copy feature reverse complement</button></div>` : ""}` : "";
  geneDrawerContent.innerHTML = `<section class="drawer-pane" data-gene-pane="overview"></section><section class="drawer-pane" data-gene-pane="isoforms" hidden>${isoformMarkup}</section><section class="drawer-pane" data-gene-pane="protein" hidden><div data-protein-detail></div></section><section class="drawer-pane" data-gene-pane="expression" hidden><div data-expression-detail></div></section><section class="drawer-pane" data-gene-pane="regulation" hidden><div data-regulation-detail></div></section><section class="drawer-pane" data-gene-pane="sequence" hidden>${sequenceMarkup ? `<div class="seq-selection">${sequenceMarkup}</div>` : ""}<div data-sequence-detail></div></section>`;
  setDrawerTab(state.drawerTab);
  const scroll = geneDrawerEl.querySelector(".gene-drawer-scroll");
  if (scroll) scroll.scrollTop = previousScroll;
  const matrix = geneDrawerContent.querySelector("[data-inclusion-matrix]");
  if (matrix && matrixScroll) { matrix.scrollLeft = matrixScroll[0]; matrix.scrollTop = matrixScroll[1]; matrix.dispatchEvent(new Event("scroll")); }
  if (proteinSelection) bindProteinSelectionActions(geneDrawerContent.querySelector('[data-gene-pane="sequence"]'), proteinSelection);
  if (detail && state.sequenceReader) loadFeatureGC(gene, detail);
  geneDrawerContent.querySelector("[data-copy-selection]")?.addEventListener("click", () => copySequence(false));
  geneDrawerContent.querySelector("[data-copy-selection-reverse]")?.addEventListener("click", () => copySequence(true));
  geneDrawerContent.querySelector("[data-copy-selection-coords]")?.addEventListener("click", () => navigator.clipboard.writeText(`chr${gene[0]}:${state.sequenceSelection.start + 1}-${state.sequenceSelection.end}`));
  geneDrawerContent.querySelector("[data-copy-feature]")?.addEventListener("click", () => copyFeatureSequence(detail, false));
  geneDrawerContent.querySelector("[data-copy-feature-reverse]")?.addEventListener("click", () => copyFeatureSequence(detail, true));
  geneDrawerContent.querySelector("[data-copy-junction-flanks]")?.addEventListener("click", () => copyJunctionFlanks(junction));
  if (features) {
    geneDrawerContent.querySelector("[data-toggle-isoforms]")?.addEventListener("click", () => {
      // A maximized drawer covers the map that this opens.
      if (individualShown) closeIsoformTrack(gene);
      else {
        state.expandedTranscriptAccessions.set(expansionKey, "all"); setDrawerMaximized(false);
        // Many rows need the height more than the drawer does. Hiding them gives it back.
        const lent = drawerHeightForIsoforms(shownIsoformRows(gene).length);
        if (lent < state.drawerHeight) { state.isoformDrawerHeight = state.drawerHeight; applyDrawerHeight(lent); }
      }
      showGeneContext(gene); draw();
    });
    geneDrawerContent.querySelector("[data-gc-junction]")?.addEventListener("click", event => showExonGCProfile(gene, detail, event.currentTarget));
    const selected = transcripts.find(t => t[4] === state.selectedTranscript);
    const spliceGraph = geneDrawerContent.querySelector("[data-splice-graph]");
    if (spliceGraph) setupSpliceGraph(gene, listedTranscripts(transcripts), spliceGraph);
    if (selected && !state.transcriptCache.has(selected[4]) && ["sequence", "protein"].includes(state.drawerTab)) loadTranscriptData(gene, selected);
  }
}
let sequenceView = null;
// The whole gene, never one isoform. One view is kept, so a choice elsewhere does not move or reload it.
function renderSequencePane(gene, transcripts) {
  const target = geneDrawerContent.querySelector("[data-sequence-detail]"); if (!target) return;
  const model = geneExonModel(gene[0], gene[5], state.featuresByChr.get(gene[0]) || []), intervals = model.complete && transcripts.length ? displayedGeneIntervals(model) : null;
  if (!intervals) { target.innerHTML = '<p class="xp-wait">Transcript annotations are still loading.</p>'; return; }
  const key = [gene[0], gene[5], themeName, Object.values(transcriptColors).join(), transcripts.map(tx => tx[4]).join()].join("|");
  if (sequenceView?.key !== key) {
    const minus = gene[3] === "-", track = name => drawerRequest(`${name}:${gene[5]}:${gene[0]}`, async () => (await drawerJson(`https://api.genome.ucsc.edu/getData/track?genome=hs1;track=${name};chrom=chr${gene[0]};start=${gene[1]};end=${gene[2]}`))[name] || []);
    sequenceView = { key, ...createSequenceView({ symbol: gene[4], chromosome: gene[0], start: gene[1], end: gene[2], minus, blocks: intervals.blocks.map(({ id, start, end }) => ({ id, start, end })), paint: paintExons(transcripts.map(tx => transcriptFeatures(gene[0], tx[4]) || []), minus), colors: transcriptColors, iconButton: transcriptIconButton,
      read: () => drawerRequest(`gene-sequence:${gene[0]}:${gene[5]}`, () => { if (!state.sequenceReader) throw new Error("Reference sequence unavailable"); return fetchTranscriptRange(gene[0], gene[1], gene[2]); }), islands: async () => (await track("cpgIslandExt")).map(item => ({ start: item.chromStart, end: item.chromEnd, count: item.cpgNum, gc: item.perGc / 100 })), repeats: async () => repeatFeatures(await track("t2tRepeatMasker"), gene[1], gene[2]),
      sources: [{ name: "RepeatMasker and CpG islands, UCSC hs1", url: `https://genome.ucsc.edu/cgi-bin/hgTracks?db=hs1&position=chr${gene[0]}%3A${gene[1] + 1}-${gene[2]}` }, { name: "RefSeq", url: `https://www.ncbi.nlm.nih.gov/gene/?term=${encodeURIComponent(gene[4])}%5Bsym%5D+AND+human%5Borgn%5D` }],
      settings: { introns: loadAtlasSetting("sequence-introns", "true") === "true", save: (name, value) => saveAtlasSetting(`sequence-${name}`, String(value)) },
      showOnMap: (start, end, label, intron) => { if (showIntervalInMap(gene, start, end)) activateFeature([intron ? "i" : "e", start, end, gene[5], state.selectedTranscript, label, intron ? "intron" : "exon", gene[3]]); } }) };
  }
  if (sequenceView.element.parentNode !== target) target.replaceChildren(sequenceView.element);
}
const transcriptLength = features => (features || []).reduce((sum, feature) => sum + (feature[0] === "e" ? feature[2] - feature[1] : 0), 0);
// Spliced transcript with its UTRs, 5' to 3' in transcript direction, read from this genome.
async function transcriptNucleotides(gene, transcript) {
  const cached = state.transcriptCache.get(transcript[4])?.transcript;
  if (cached) return cached;
  if (!state.sequenceReader) throw new Error("Reference sequence unavailable");
  const exons = (transcriptFeatures(gene[0], transcript[4]) || []).filter(feature => feature[0] === "e");
  if (!exons.length) throw new Error("Transcript annotation unavailable");
  return (await assembleTranscript(gene[0], transcript[7], exons, [], fetchTranscriptRange)).transcript;
}
async function transcriptFastaText(gene, transcripts, session) {
  const sequences = [];
  for (let i = 0; i < transcripts.length; i += 6) sequences.push(...await Promise.all(transcripts.slice(i, i + 6).map(transcript => transcriptNucleotides(gene, transcript))));
  return transcripts.map((transcript, i) => {
    const name = session.names?.get(transcript[4]), label = name && `${name.label}${name.owner ? ` (${name.owner})` : ""}`;
    const place = `chr${gene[0]}:${transcript[1] + 1}-${transcript[2]}(${transcript[7]})`;
    return `>${[transcript[4], gene[4], label, `${sequences[i].length} nt`, "spliced transcript", "T2T-CHM13v2.0", place].filter(Boolean).join(" ")}\n${sequences[i].match(/.{1,70}/g).join("\n")}\n`;
  }).join("");
}
function transcriptIconButton(icon, label, read, filename) {
  return proteinIconButton(icon, label, async button => {
    const show = (name, title) => { button.innerHTML = proteinIcon(name); button.title = button.ariaLabel = title; };
    button.disabled = true;
    try {
      const text = read();
      if (filename) saveTextFile(await text, filename); else await writeSelectionClipboard(text);
      show("check", filename ? "Downloaded" : "Copied");
    } catch (error) { show("close", filename || !/clipboard/i.test(error?.message || "") ? `Sequence unavailable: ${error?.message || "read failed"}` : "Clipboard unavailable"); }
    button.disabled = false; setTimeout(() => show(icon, label), 1800);
  });
}
function saveTextFile(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" })), link = document.createElement("a");
  link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadSequenceFasta(name, sequence) {
  const content = `>${name}\n${sequence.match(/.{1,70}/g)?.join("\n") || ""}\n`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const link = document.createElement("a"); link.href = url;
  link.download = `${name.replace(/[^A-Za-z0-9_.-]+/g, "_")}.fasta`;
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const drawerRemoteCache = new Map();
function drawerRequest(key, loader) {
  if (!drawerRemoteCache.has(key)) {
    const promise = loader().catch(error => { drawerRemoteCache.delete(key); throw error; });
    drawerRemoteCache.set(key, promise);
    if (drawerRemoteCache.size > 240) drawerRemoteCache.delete(drawerRemoteCache.keys().next().value);
  }
  return drawerRemoteCache.get(key);
}
// NCBI allows three requests a second and answers a burst with an error, so a refused request waits and tries again.
async function drawerJson(url, retries = 2) {
  for (let attempt = 0; ; attempt++) {
    let response, failure;
    try { response = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { Accept: "application/json" } }); }
    catch (error) { failure = error; }
    if (response?.ok) return response.json();
    const worthRetrying = failure ? failure.name !== "TimeoutError" : response.status === 429 || response.status >= 500;
    if (!worthRetrying || attempt >= retries) throw failure || new Error(`HTTP ${response.status}`);
    await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt + Math.random() * 200));
  }
}
async function humanUniprotRecords(gene) {
  return drawerRequest(`uniprot:${gene[4]}`, async () => {
    const query = encodeURIComponent(`(gene_exact:${gene[4]}) AND (organism_id:9606) AND (reviewed:true)`);
    const result = await drawerJson(`https://rest.uniprot.org/uniprotkb/search?query=${query}&format=json&size=50`);
    return (result.results || []).filter(record => record.organism?.taxonId === 9606 &&
      (record.genes || []).some(item => item.geneName?.value?.toUpperCase() === gene[4].toUpperCase()));
  });
}
const hgncRecord = gene => drawerRequest(`hgnc:${gene[4]}`, async () => hgncFacts(await drawerJson(`https://rest.genenames.org/fetch/symbol/${encodeURIComponent(gene[4])}`), gene[4]));
// HGNC, or the LOC name itself, gives the NCBI number, so the description needs one request instead of a search first.
function ncbiGeneRecord(gene, hgnc) {
  return drawerRequest(`ncbi:${gene[4]}`, async () => {
    const human = item => item?.organism?.taxid === 9606, symbol = gene[4].toUpperCase();
    let ids = [hgnc?.entrez || /^LOC(\d+)$/.exec(gene[4])?.[1]].filter(Boolean);
    const known = ids.length > 0;
    if (!known) {
      const term = `${gene[4]}[Gene Name] AND Homo sapiens[Organism]`;
      ids = (await drawerJson(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=gene&term=${encodeURIComponent(term)}&retmode=json&retmax=10`)).esearchresult?.idlist || [];
    }
    if (!ids.length) return null;
    const { result } = await drawerJson(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=gene&id=${ids.join(",")}&retmode=json`);
    const matches = ids.map(id => result?.[id]).filter(item => human(item) && (known || item.name?.toUpperCase() === symbol));
    return matches.length === 1 ? matches[0] : null;
  });
}
function gtexExpression(gene) {
  return drawerRequest(`gtex-v8:${gene[4]}`, async () => {
    let exact = (await gtexGenes([gene[4]])).filter(row => String(row.geneSymbol || row.geneSymbolUpper || "").toUpperCase() === gene[4].toUpperCase());
    // Renamed genes keep their Ensembl number.
    if (exact.length !== 1) { const { ensembl } = await hgncRecord(gene).catch(() => null) || {}; if (ensembl) exact = (await gtexGenes([ensembl])).filter(row => row.gencodeId?.split(".")[0] === ensembl); }
    if (exact.length !== 1 || !exact[0].gencodeId) throw new Error("No unique GTEx gene identifier");
    const expression = await drawerJson(`https://gtexportal.org/api/v2/expression/medianGeneExpression?gencodeId=${encodeURIComponent(exact[0].gencodeId)}&datasetId=gtex_v8&itemsPerPage=250`);
    const tissue = await drawerRequest("gtex-v8-tissues", () =>
      drawerJson("https://gtexportal.org/api/v2/dataset/tissueSiteDetail?datasetId=gtex_v8&itemsPerPage=250")).catch(() => ({}));
    const measured = expression.data || expression.medianGeneExpression || [], totals = await correctedMedians(exact[0].gencodeId, byTissue(measured));
    return { id: exact[0].gencodeId, record: exact[0], summed: Boolean(totals), rows: totals ? [...totals].map(([tissueSiteDetailId, median]) => ({ tissueSiteDetailId, median })) : measured,
      tissues: tissue.data || tissue.tissueSiteDetail || [] };
  });
}
// One built overview is kept, so selecting an exon or isoform does not reload or move it.
let overviewView = null;
function renderGeneOverview(gene, features, transcripts) {
  transcripts = transcripts.filter(tx => !isEnsembl(tx[4]));
  const target = geneDrawerContent.querySelector('[data-gene-pane="overview"]');
  if (!target) return;
  if (overviewView?.gene !== gene) overviewView = buildGeneOverview(gene);
  overviewView.count(features, transcripts);
  if (overviewView.element.parentNode !== target) target.replaceChildren(overviewView.element);
  for (const diagram of overviewView.element.querySelectorAll(".protein-diagram")) proteinResize.observe(diagram);
}
function buildGeneOverview(gene) {
  const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
  const button = (text, action, title) => { const node = make("button", "overview-link", text); node.type = "button"; node.onclick = action; if (title) node.title = title; return node; };
  const external = (text, href, title) => { const node = make("a", "overview-link", text); node.href = href; node.target = "_blank"; node.rel = "noreferrer"; if (title) node.title = title; return node; };
  const element = make("div", "overview"), head = make("div", "overview-head"), name = make("h2", "", gene[4]), aliases = make("p", "overview-aliases");
  head.append(name, aliases);
  const stats = make("div", "overview-stats"), stat = (label, tab, title) => {
    const node = make(tab ? "button" : "div", "overview-stat"), value = make("strong", "", "–"), caption = make("span", "", label), note = make("small");
    if (tab) { node.type = "button"; node.title = title; node.onclick = () => setDrawerTab(tab); }
    node.append(value, caption, note); stats.append(node);
    return (text, detail = "") => { caption.textContent = text === 1 ? label.replace(/s$/, "") : label; value.textContent = text; note.textContent = detail; node.hidden = text == null; };
  };
  const setTranscripts = stat("Transcripts", "isoforms", "Compare the isoforms"), setExons = stat("Exons", "isoforms", "See which isoform uses which exon"), setLength = stat("Gene length"), setProtein = stat("Reference protein", "protein", "See domains and protein isoforms");
  const bases = gene[2] - gene[1];
  setLength(bases >= 1e6 ? `${(bases / 1e6).toFixed(2)} Mb` : bases >= 1000 ? `${(bases / 1000).toFixed(1)} kb` : `${bases} bp`, `${bases.toLocaleString()} bp`);
  const coding = classifyGeneBiotype(gene[6]) === "protein-coding";
  setProtein(coding ? "–" : null);
  const body = make("div", "overview-body"), about = make("section", "overview-about"), text = make("div", "overview-text loading", "Loading description…"), more = button("Show more", () => {
    const open = text.classList.toggle("open"); more.textContent = open ? "Show less" : "Show more";
  }), credit = make("small", "overview-credit");
  more.hidden = true; about.append(text, more, credit);
  const facts = make("dl", "overview-facts"), order = ["type", "expressed", "found", "pathways", "partners", "family", "tolerance", "drugs", "mice", "mane"], shown = new Map();
  function fact(key, label, nodes) {
    if (!nodes.length) return;
    const row = make("div"), value = make("dd"); row.append(make("dt", "", label), value); value.append(...nodes); shown.set(key, row);
    facts.replaceChildren(...order.filter(item => shown.has(item)).map(item => shown.get(item)));
  }
  // Long lists stay short until asked for.
  function list(items, limit) {
    const nodes = items.map(item => { const node = make("span", "overview-item"); node.append(item); return node; });
    if (items.length <= limit + 1) return nodes;
    nodes.slice(limit).forEach(node => { node.hidden = true; });
    const rest = button(`${items.length - limit} more`, () => { nodes.forEach(node => { node.hidden = false; }); rest.remove(); });
    return [...nodes, rest];
  }
  const proteins = make("section", "overview-proteins"), diseases = make("section", "overview-diseases"), links = make("nav", "overview-links"); links.setAttribute("aria-label", "Gene databases");
  body.append(about, facts); element.append(head, stats, body, diseases, proteins, links);
  function describe(paragraphs, credits) {
    text.classList.remove("loading"); text.replaceChildren(...paragraphs.map(paragraph => make("p", "", paragraph))); credit.replaceChildren(...credits);
    // Measured once it has a width; a hidden pane has none.
    const watch = new ResizeObserver(() => { if (text.clientWidth && !text.classList.contains("open")) more.hidden = text.scrollHeight <= text.clientHeight + 2; }); watch.observe(text);
  }
  let mane = "", annotated = [];
  // Needs both HGNC and the loaded annotation, which arrive in either order.
  function showStandard() {
    if (!mane || !annotated.length) return;
    const here = annotated.find(transcript => transcript[4].split(".")[0] === mane.split(".")[0]);
    fact("mane", "MANE Select", [here ? button(here[4], () => { selectGeneTranscript(gene, here[4]); setDrawerTab("isoforms"); showGeneContext(gene); draw(); },
      "The transcript that RefSeq and Ensembl agree on for reporting variants. Show it in the Isoforms tab.") : make("span", "", `${mane} (not in this annotation)`)]);
  }
  const quiet = promise => promise.catch(() => undefined);
  const hgnc = quiet(hgncRecord(gene)), uniprot = coding ? quiet(humanUniprotRecords(gene)) : Promise.resolve([]);
  void hgnc.then(row => {
    const entrez = row?.entrez || /^LOC(\d+)$/.exec(gene[4])?.[1];
    if (row) {
      name.textContent = row.name ? row.name[0].toUpperCase() + row.name.slice(1) : gene[4];
      aliases.textContent = [row.location, row.aliases.length && `Also known as ${row.aliases.join(", ")}`].filter(Boolean).join(" · ");
      mane = row.mane; showStandard();
      fact("family", "Gene group", [make("span", "", row.groups.join(", "))].filter(node => node.textContent));
    }
    const symbol = encodeURIComponent(gene[4]);
    links.replaceChildren(...[entrez && ["NCBI Gene", `https://www.ncbi.nlm.nih.gov/gene/${entrez}`], row?.ensembl && ["Ensembl", `https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=${encodeURIComponent(row.ensembl)}`],
      ...(row?.uniprot || []).map(id => [row.uniprot.length > 1 ? `UniProt ${id}` : "UniProt", `https://www.uniprot.org/uniprotkb/${encodeURIComponent(id)}/entry`]), row?.omim && ["OMIM", `https://omim.org/entry/${encodeURIComponent(row.omim)}`],
      row && ["GeneCards", `https://www.genecards.org/cgi-bin/carddisp.pl?gene=${symbol}`], row?.hgnc && ["HGNC", `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/${encodeURIComponent(row.hgnc)}`]]
      .filter(Boolean).map(([label, href]) => external(label, href)));
  });
  async function loadDescription() {
    text.className = "overview-text loading"; text.textContent = "Loading description…"; credit.replaceChildren();
    const row = await hgnc;
    let record, failed = false;
    try { record = await ncbiGeneRecord(gene, row); } catch { failed = true; }
    if (!row && record?.description) name.textContent = record.description[0].toUpperCase() + record.description.slice(1);
    const records = await uniprot, parts = composeDescription(record?.summary, uniprotFacts(records || [], gene[4]).functions.map(item => records.length > 1 ? `${reviewedProteinLabel(item.record)}: ${item.text}` : item.text));
    if (parts.length) {
      const pages = { "NCBI Gene": () => `https://www.ncbi.nlm.nih.gov/gene/${record.uid}`, UniProt: () => `https://www.uniprot.org/uniprotkb/${encodeURIComponent(records[0].primaryAccession)}/entry` };
      describe(parts.map(part => part.text), ["From ", ...parts.filter((part, i) => parts.findIndex(other => other.source === part.source) === i).flatMap((part, i) => [i ? " and " : "", external(part.source, pages[part.source]()), part.note ? ` (${part.note}${part.automated ? ", written automatically" : ""})` : ""])]);
      return;
    }
    const label = { "protein-coding": "protein-coding gene", pseudogene: "pseudogene", unclassified: `${gene[6].replaceAll("_", " ")} gene` }[classifyGeneBiotype(gene[6])] || `${classifyGeneBiotype(gene[6])} gene`;
    const middle = (gene[1] + gene[2]) / 2, band = (state.bandByChr.get(gene[0]) || []).find(item => middle >= item[1] && middle < item[2])?.[3];
    describe([describeFromAnnotation(gene, label, band, state.genesByChr.get(gene[0]) || [])],
      failed ? ["The written description could not be loaded. ", button("Try again", loadDescription)] : ["No one has written a description of this gene yet, so this comes from its position in the genome."]);
  }
  void loadDescription();
  void uniprot.then(records => {
    if (!records?.length) { if (coding) setProtein(null); return; }
    const info = uniprotFacts(records, gene[4]), lengths = records.map(record => record.sequence?.value?.length).filter(Boolean);
    setProtein(lengths.map(length => length.toLocaleString()).join(" / ") + " aa", lengths.length > 1 ? `${lengths.length} different proteins` : records[0].proteinDescription?.recommendedName?.fullName?.value === name.textContent ? "" : records[0].primaryAccession);
    fact("found", "Found in", list(info.locations.map(place => make("span", "", place)), 4));
    fact("partners", "Interacts with", list(info.partners.map(({ name: partner, experiments }) => {
      const other = state.genesById.get(partner.toLowerCase()), title = `${experiments} experiment${experiments === 1 ? "" : "s"} in IntAct`;
      if (!other) { const node = make("span", "", partner); node.title = title; return node; }
      return button(partner, () => { searchEl.value = other[4]; animateSearch(other); }, `${title}. Go to ${partner}`);
    }), 8));
    for (const record of records.slice(0, 3)) {
      const length = record.sequence?.value?.length;
      if (!length || !proteinFeatureBlocks(record).length) continue;
      const title = button(`${records.length > 1 ? reviewedProteinLabel(record) : "Protein domains"} · ${length.toLocaleString()} aa`, () => setDrawerTab("protein"), "See every isoform in the Protein tab");
      proteins.append(title, referenceProteinDiagram(record, length));
    }
  });
  void Promise.all([uniprot, hgnc.then(row => row?.ensembl ? openTargets(row.ensembl) : null).catch(() => null)]).then(([records, answer]) => {
    const info = answer && targetFacts(answer);
    if (info) {
      fact("type", "Kind of protein", info.type ? [make("span", "", info.type)] : []);
      fact("pathways", "Takes part in", list(info.pathways.map(item => external(item.name, `https://reactome.org/content/detail/${encodeURIComponent(item.id)}`, "Open in Reactome")), 3));
      fact("tolerance", "Losing one copy", info.tolerance ? [Object.assign(make("span", "", info.tolerance.text), { title: info.tolerance.detail })] : []);
      fact("drugs", "Drugs", list(info.drugs.map(item => external(item.name, `https://platform.opentargets.org/drug/${encodeURIComponent(item.id)}`, `${item.stage}. Open in Open Targets`)), 4));
      fact("mice", "Mouse mutants", info.mice.length ? [make("span", "", info.mice.join(", "))] : []);
    }
    const { causes, linked } = diseaseFacts(uniprotFacts(records || [], gene[4]).diseases, answer); if (!causes.length && !linked.length) return;
    const title = make("h3", "", "Diseases"), columns = make("div", "disease-columns"); diseases.append(title, columns);
    if (causes.length) { const column = make("div"); column.append(make("h4", "", "Known genetic diseases")); for (const item of causes) { const row = make("div", "disease-row"); row.append(item.omim ? external(item.name, `https://omim.org/entry/${encodeURIComponent(item.omim)}`, "Open in OMIM") : make("span", "", item.name), make("small", "", item.short)); column.append(row); } columns.append(column); }
    if (linked.length) { const column = make("div"); column.append(make("h4", "", "Strongest other links")); const rows = linked.map(item => { const row = make("div", "disease-row"), meter = make("span", "disease-meter"), fill = make("i"); fill.style.width = `${Math.round(item.score * 100)}%`; meter.append(fill); meter.title = `Open Targets score ${item.score.toFixed(2)} of 1`; row.append(external(item.name, `https://platform.opentargets.org/evidence/${encodeURIComponent(answer.id)}/${encodeURIComponent(item.id)}`, "See the evidence in Open Targets"), meter, make("small", "", item.evidence.join(", "))); return row; });
      rows.slice(6).forEach(row => { row.hidden = true; }); column.append(...rows); if (rows.length > 6) { const rest = button(`${rows.length - 6} more`, () => { rows.forEach(row => { row.hidden = false; }); rest.remove(); }); column.append(rest); } columns.append(column); }
    diseases.append(make("small", "overview-credit", [causes.length && "Genetic diseases from UniProt and OMIM", linked.length && "other links from Open Targets, scored from 0 to 1 by the strength of the evidence"].filter(Boolean).join("; ").replace(/^./, first => first.toUpperCase()) + "."));
  });
  // GTEx takes three requests and matters least, so it goes last.
  // Its method does not capture small RNAs, so a low value there would mean nothing.
  const measurable = ["protein-coding", "long noncoding RNA", "pseudogene"].includes(classifyGeneBiotype(gene[6]));
  if (measurable) void Promise.allSettled([hgnc, uniprot]).then(() => gtexExpression(gene)).then(result => {
    const { measured, top } = topTissues(result);
    if (!measured) return;
    const show = tissue => button(`${tissue.name} (${tissue.tpm >= 10 ? Math.round(tissue.tpm).toLocaleString() : tissue.tpm.toFixed(1)} TPM)`, () => setDrawerTab("expression"), "GTEx median. See all tissues in the Expression tab.");
    fact("expressed", "Most active in", top.length ? list(top.map(show), 3) : [button("Barely detected in any GTEx tissue", () => setDrawerTab("expression"))]);
  }).catch(() => { /* Expression has its own tab and message. */ });
  return { gene, element, count(features, transcripts) {
    const records = transcriptCatalogFor(gene)?.transcripts, total = records?.length ?? transcripts.length;
    const codingCount = records ? records.filter(tx => tx.cds > 0).length : new Set(features.filter(feature => feature[0] === "c" && feature[3] === gene[5]).map(feature => feature[4])).size;
    setTranscripts(total || "–", !total ? "" : codingCount === total ? "all coding" : codingCount ? `${codingCount} coding, ${total - codingCount} noncoding` : "noncoding");
    const ready = transcripts.length > 0 && transcripts.length === total && geneExonModel(gene[0], gene[5], features);
    if (ready) { annotated = transcripts; showStandard(); }
    setExons(ready ? displayedGeneIntervals(ready).blocks.length : "–", ready && total > 1 ? "across all isoforms" : "");
  } };
}
const openTargets = ensembl => drawerRequest(`open-targets:${ensembl}`, async () => {
  const query = "query($id:String!){target(ensemblId:$id){id geneticConstraint{constraintType oe oeUpper} pathways{pathway pathwayId} targetClass{label} associatedDiseases(page:{index:0,size:40}){rows{score disease{id name therapeuticAreas{name}} datatypeScores{id score}}} drugAndClinicalCandidates{rows{maxClinicalStage drug{id name}}} mousePhenotypes{modelPhenotypeClasses{label}}}}";
  const response = await fetch("https://api.platform.opentargets.org/api/v4/graphql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: { id: ensembl } }), signal: AbortSignal.timeout(15000) }); if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()).data?.target || null;
});
const gtexUrl = (path, ids = [], extra = "") => `https://gtexportal.org/api/v2/${path}?${ids.map(id => `gencodeId=${encodeURIComponent(id)}&`).join("")}datasetId=gtex_v8${extra}`;
async function gtexGenes(ids) {
  const pages = []; for (let i = 0; i < ids.length; i += 50) pages.push(ids.slice(i, i + 50));
  const answers = await Promise.all(pages.map(page => drawerJson(`https://gtexportal.org/api/v2/reference/gene?${page.map(id => `geneId=${encodeURIComponent(id)}`).join("&")}&gencodeVersion=v26&genomeBuild=GRCh38%2Fhg38&itemsPerPage=250`)));
  return answers.flatMap(answer => answer.data || []);
}
const byTissue = rows => new Map(rows.filter(row => row.median !== null && row.median !== "" && Number.isFinite(Number(row.median))).map(row => [row.tissueSiteDetailId, Number(row.median)]));
const gtexTranscripts = id => drawerRequest(`gtex-transcripts:${id}`, async () => Object.entries(Object.groupBy((await drawerJson(gtexUrl("expression/clusteredMedianTranscriptExpression", [id]))).medianTranscriptExpression || [], row => row.transcriptId)).map(([transcript, values]) => ({ id: transcript, values: byTissue(values) })));
// Only a weak gene can be one that GTEx failed to count, so only those cost a second request.
const correctedMedians = async (id, medians) => medians.size && Math.max(...medians.values()) < 15 ? transcriptTotals(medians, (await gtexTranscripts(id).catch(() => [])).map(row => row.values)) : null;
const gtexMedians = async genes => { const pages = []; for (let i = 0; i < genes.length; i += 50) pages.push(genes.slice(i, i + 50).map(row => row.gencodeId)); const rows = (await Promise.all(pages.map(page => drawerJson(gtexUrl("expression/medianGeneExpression", page, "&itemsPerPage=5000"))))).flatMap(answer => answer.data || []);
  const groups = Object.groupBy(rows, row => row.gencodeId); return new Map(genes.map(row => [row.gencodeId, byTissue(groups[row.gencodeId] || [])])); };
const hgncGroup = id => drawerRequest(`hgnc-group:${id}`, async () => ((await drawerJson(`https://rest.genenames.org/fetch/gene_group_id/${encodeURIComponent(id)}`))?.response?.docs || []).filter(row => row.ensembl_gene_id).map(row => ({ symbol: row.symbol, ensembl: row.ensembl_gene_id })));
// Families of a gene. The Ensembl number tells the gene apart where symbols changed.
const geneFamilies = gene => drawerRequest(`gene-families:${gene[5]}`, async () => { const record = await hgncRecord(gene);
  return familyGroups(await Promise.all((record?.groups || []).map(async (name, i) => ({ name, id: String(record.groupIds[i]), members: record.groupIds[i] ? await hgncGroup(record.groupIds[i]).catch(() => []) : [] })))); });
// One answer serves every member, so moving inside a family needs no request. GTEx finds symbols twenty times faster than Ensembl numbers.
const familyRows = (key, members) => drawerRequest(`gtex-family:${key}`, async () => {
  const found = members.some(row => row.symbol) ? await gtexGenes(members.map(row => row.symbol)) : [], ids = new Map(found.map(row => [row.gencodeId.split(".")[0], row])), missing = members.filter(row => !ids.has(row.ensembl)).map(row => row.ensembl);
  for (const row of missing.length ? await gtexGenes(missing) : []) ids.set(row.gencodeId.split(".")[0], row);
  const genes = members.map(row => ids.get(row.ensembl)).filter(Boolean), medians = await gtexMedians(genes);
  return genes.map(row => ({ id: row.gencodeId, symbol: row.geneSymbol, about: String(row.description || "").replace(/\s*\[Source.*$/, ""), values: medians.get(row.gencodeId) })).filter(row => row.values.size);
});
let expressionFamilyChoice = "";
async function expressionFamily(gene, gencodeId, medians, summed, show) {
  const own = gencodeId.split(".")[0], groups = await geneFamilies(gene).catch(() => []), group = groups.find(item => item.id === expressionFamilyChoice) || groups[0];
  let members = group?.members, kind = "family";
  if (!group) {
    const answer = await drawerRequest(`paralogs:${own}`, () => drawerJson(`https://rest.ensembl.org/homology/id/human/${own}?type=paralogues;sequence=none;aligned=0;content-type=application/json`));
    members = (answer.data?.[0]?.homologies || []).map(item => item.target).filter(item => item?.species === "homo_sapiens").sort((a, b) => b.perc_id - a.perc_id).slice(0, 30).map(item => ({ ensembl: item.id })); kind = "paralog";
  }
  const others = members.length ? (await familyRows(group ? group.id : own, members)).filter(row => row.id !== gencodeId) : [];
  if (!others.length) return { kind: "none", rows: [], title: "", groups: [] };
  const build = fixed => ({ kind, id: group?.id || "", title: group?.name || "Related genes", groups: groups.map(item => ({ id: item.id, name: item.name, size: item.members.length })),
    rows: [{ symbol: gene[4], label: gene[4], current: true, open: null, values: medians, summed }, ...others.map(row => ({ ...row, label: row.symbol + (fixed.get(row.id) ? " *" : ""), current: false, open: state.genesById.get(row.symbol.toLowerCase()) || null, values: fixed.get(row.id) || row.values, summed: fixed.has(row.id) }))] });
  show(build(new Map()));
  // Weak members may be ones that GTEx failed to count. The strongest of them are checked after the figure is up.
  const weak = others.filter(row => { const top = Math.max(...row.values.values()); return top > .1 && top < 15; }).sort((a, b) => Math.max(...b.values.values()) - Math.max(...a.values.values())).slice(0, 10), fixed = new Map();
  await Promise.all(weak.map(async row => { const totals = await correctedMedians(row.id, row.values); if (totals) fixed.set(row.id, totals); }));
  return build(fixed);
}
const gtexSamples = id => drawerRequest(`gtex-samples:${id}`, async () => { const groups = new Map((await drawerJson(gtexUrl("expression/geneExpression", [id], "&itemsPerPage=250"))).data?.map(row => [row.tissueSiteDetailId, row.data || []])); if (!groups.size) throw new Error("No samples"); return groups; });
const gtexShapes = id => drawerRequest(`gtex-exons:${id}`, async () => Object.entries(Object.groupBy((await drawerJson(`https://gtexportal.org/api/v2/reference/exon?gencodeId=${encodeURIComponent(id)}&gencodeVersion=v26&genomeBuild=GRCh38%2Fhg38&itemsPerPage=5000`)).data || [], exon => exon.transcriptId))
  .map(([transcript, rows]) => ({ id: transcript, exons: rows.map(exon => [exon.start - 1, exon.end]), shape: transcriptShape({ exons: rows.map(exon => [exon.start - 1, exon.end]), minus: rows[0].strand === "-" }) })));
// Ensembl's annotation through UCSC, which answers in under a second where Ensembl's own server can take thirty.
const ensemblTranscripts = record => drawerRequest(`ensembl-transcripts:${record.gencodeId}`, async () => {
  const track = async name => (await drawerJson(`https://api.genome.ucsc.edu/getData/track?genome=hg38;track=${name};chrom=${record.chromosome};start=${record.start - 1};end=${record.end}`))[name] || [];
  const [known, mane] = await Promise.all([track("knownGene"), track("mane").catch(() => [])]), select = new Map(mane.filter(item => item.maneStat === "MANE Select").map(item => [item.name.split(".")[0], item.ncbiId])), list = text => text.split(",").filter(Boolean).map(Number);
  return new Map(known.filter(item => item.name.startsWith("ENST")).map(item => { const id = item.name.split(".")[0], minus = item.strand === "-", sizes = list(item.blockSizes), exons = list(item.chromStarts).map((start, i) => [item.chromStart + start, item.chromStart + start + sizes[i]]), span = item.thickEnd > item.thickStart ? [item.thickStart, item.thickEnd] : null;
    return [id, { biotype: item.transcriptType, mane: select.get(id) || "", exons, span, coding: span ? transcriptShape({ minus, exons: [], coding: exons.map(([start, end]) => [Math.max(start, span[0]), Math.min(end, span[1])]).filter(([start, end]) => end > start) }).coding : [] }]; }));
});
// Numbers such as 201 are only on Ensembl's server.
async function ensemblNumbers(ids) {
  const response = await fetch("https://rest.ensembl.org/lookup/id?content-type=application/json", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }), signal: AbortSignal.timeout(20000) }); if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const found = await response.json(); return Object.fromEntries(ids.map(id => [id, found[id]?.display_name?.split("-").at(-1) || id]));
}
/*
 * Isoforms that RefSeq lacks. Only complete ones that GTEx finds expressed are added, and only if every exon, splice site and the
 * protein fit this genome. They are kept in the browser, so a gene has them at once the next time.
 */
const ensemblStore = "genome-atlas-ensembl-isoforms-v3", ensemblIsoforms = new Map(), ensemblSearches = new Map();
const ensemblLabel = id => { for (const { names } of ensemblIsoforms.values()) if (names[id]) return `Ensembl ${names[id]}`; return `Ensembl ${id}`; };
function restoreEnsemblIsoforms() {
  try { for (const [key, entry] of Object.entries(JSON.parse(localStorage.getItem(ensemblStore) || "{}"))) { const gene = state.genesById.get(key.split(":")[1]?.toLowerCase()); if (gene && `${gene[0]}:${gene[5]}` === key) ensemblIsoforms.set(key, { gene, ...entry }); } } catch { /* The next look-up finds them again. */ }
}
function refreshEnsemblIsoforms(gene) {
  const key = `${gene[0]}:${gene[5]}`;
  for (const model of state.geneExonModels.keys()) if (model.endsWith(`:${key}`)) state.geneExonModels.delete(model);
  state.transcriptOrderByGene.delete(gene[5]); isoformTrackRows.delete(key); const session = proteinDiagramSessions.get(key); if (session) { session.names = null; session.shades = null; }
  for (const tag of isoformNamesTried) if (tag.startsWith(`${key}:`)) isoformNamesTried.delete(tag);
  if (state.featuresByChr.has(gene[0])) rebuildFeatureWindow(gene[0]);
  drawerRenderSnapshot = null; if (state.drawerGene?.[5] === gene[5] && state.drawerTab !== "expression") showGeneContext(gene); scheduleDraw();
}
function addEnsemblIsoforms(gene) {
  const key = `${gene[0]}:${gene[5]}`; if (atlasSetting("ensembl-isoforms") !== "true" || ensemblIsoforms.has(key)) return Promise.resolve(false);
  if (!ensemblSearches.has(key)) ensemblSearches.set(key, findEnsemblIsoforms(gene).then(found => {
    ensemblIsoforms.set(key, { gene, ...found });
    try { const saved = [...ensemblIsoforms].filter(([, item]) => !item.partial).slice(-150).map(([id, { rows, names }]) => [id, { rows, names }]); localStorage.setItem(ensemblStore, JSON.stringify(Object.fromEntries(saved))); } catch { /* Kept for this visit only. */ }
    if (found.rows.length) refreshEnsemblIsoforms(gene); return found.rows.length > 0;
  }).finally(() => ensemblSearches.delete(key)));
  return ensemblSearches.get(key);
}
async function findEnsemblIsoforms(gene) {
  const { id, record } = await gtexExpression(gene), chr = state.data.chromosomes.find(item => item.name === gene[0]), none = { rows: [], names: {} };
  const [measured, shapes, known] = await Promise.all([gtexTranscripts(id), gtexShapes(id), ensemblTranscripts(record)]);
  loadFeatureTiles(chr, gene[1], gene[2]); for (let i = 0; i < 80 && !geneAnnotationTilesReady(chr, gene); i++) await new Promise(resolve => setTimeout(resolve, 250));
  if (!geneAnnotationTilesReady(chr, gene)) throw new Error("Annotation unavailable");
  const mine = (state.featuresByChr.get(gene[0]) || []).filter(feature => feature[0] === "t" && feature[3] === gene[5]).map(tx => { const parts = transcriptFeatures(gene[0], tx[4]), spans = kinds => parts.filter(part => kinds.includes(part[0])).map(part => [part[1], part[2]]); return { id: tx[4], label: tx[4], shape: transcriptShape({ exons: spans("e"), coding: spans("cz"), minus: tx[7] === "-" }) }; });
  const strongest = new Map(measured.map(row => [row.id, Math.max(0, ...row.values.values())])), matches = matchTranscripts(mine, shapes.map(item => { const info = known.get(item.id.split(".")[0]); return { id: item.id, mane: info?.mane, retained: info?.biotype === "retained_intron", shape: { ...item.shape, coding: info?.coding || [] } }; }));
  const wanted = shapes.filter(item => matches.get(item.id)?.kind === "near" && strongest.get(item.id) >= .5 && known.get(item.id.split(".")[0])?.exons.length), start = Math.max(0, record.start - 5000), end = record.end + 5000;
  if (!wanted.length || end - start > 2_000_000 || gene[2] - gene[1] > 2_500_000) return none;
  const from = Math.max(0, gene[1] - 5000), [source, target] = await Promise.all([drawerJson(`https://api.genome.ucsc.edu/getData/sequence?genome=hg38;chrom=${record.chromosome};start=${start};end=${end}`), fetchTranscriptRange(gene[0], from, Math.min(chr.length, gene[2] + 5000))]);
  const rows = [], names = {}, blocks = displayedGeneIntervals(geneExonModel(gene[0], gene[5], state.featuresByChr.get(gene[0]))).blocks;
  for (const item of wanted) {
    const short = item.id.split(".")[0], info = known.get(short), placed = placeTranscript({ exons: info.exons, coding: info.span, minus: gene[3] === "-", source: { start, dna: source.dna.toUpperCase() }, target: { start: from, dna: target.toUpperCase() } });
    // An exon across two known ones would fuse them on the map.
    if (placed.error || placed.exons.some(([a, b]) => blocks.filter(block => block.start <= b && block.end >= a).length > 1)) { console.info(`${short} was not added: ${placed.error || "an exon joins two others"}`); continue; }
    rows.push(...transcriptRows({ id: short, gene: gene[4], strand: gene[3], ...placed }).map(row => { row[3] = gene[5]; return row; })); names[short] = short;
  }
  // Without the numbers the result is not kept, so they are asked for again next time.
  if (!rows.length) return { rows, names }; try { return { rows, names: await ensemblNumbers(Object.keys(names)) }; } catch { return { rows, names, partial: true }; }
}
// The 3′ UTRs of all transcripts of a gene, joined, with their sequence and 120 bases around them.
const utrRegions = gene => drawerRequest(`utr-regions:${gene[0]}:${gene[5]}:${ensemblIsoforms.get(`${gene[0]}:${gene[5]}`)?.rows.length || 0}`, async () => {
  const minus = gene[3] === "-", pieces = []; for (const [start, end] of (state.featuresByChr.get(gene[0]) || []).filter(feature => feature[0] === "t" && feature[3] === gene[5]).flatMap(tx => regulatedParts(gene, tx, minus)).sort((a, b) => a[0] - b[0])) { const last = pieces.at(-1); if (last && start <= last[1]) last[1] = Math.max(last[1], end); else pieces.push([start, end]); }
  return { pieces, regions: await Promise.all(pieces.map(async ([start, end]) => { const from = Math.max(0, start - 120); return { start: from, end: end + 120, dna: (await fetchTranscriptRange(gene[0], from, end + 120)).toUpperCase() }; })) };
});
// The 3′ UTR of a messenger RNA, all exons of a noncoding one.
const regulatedParts = (gene, tx, minus) => { const features = transcriptFeatures(gene[0], tx[4]) || []; return makesProtein(gene) ? utr3Parts(features, minus) : features.filter(feature => feature[0] === "e").map(feature => [feature[1], feature[2]]).sort((a, b) => a[0] - b[0]); };
const geneOnOlderGenomes = gene => drawerRequest(`older-genomes:${gene[5]}`, async () => {
  const ask = async query => (await drawerJson(`https://mygene.info/v3/query?q=${encodeURIComponent(query)}&species=human&fields=genomic_pos,genomic_pos_hg19,symbol`)).hits || [], pick = (hits, key) => hits.flatMap(hit => hit[key] || []).find(item => /^(\d+|X|Y)$/.test(item.chr)); let hits = await ask(`symbol:${gene[4]}`), aliases = [];
  if (!pick(hits, "genomic_pos_hg19")) { const row = await hgncRecord(gene).catch(() => null); aliases = row?.aliases || []; if (row?.ensembl) hits = await ask(`ensembl.gene:${row.ensembl}`); }
  return { hg19: pick(hits, "genomic_pos_hg19"), hg38: pick(hits, "genomic_pos"), symbols: new Set([gene[4], ...aliases, ...hits.map(hit => hit.symbol)]) };
});
const olderSequence = async (genome, chr, start, end) => ({ start, end, dna: (await drawerJson(`https://api.genome.ucsc.edu/getData/sequence?genome=${genome};chrom=chr${chr};start=${start};end=${end}`)).dna.toUpperCase() });
// Where the 3′ UTRs should be on an older genome, counted from the nearer end of the gene, with room for differences.
function olderWindow(gene, place, pieces) { const move = at => gene[2] - at < at - gene[1] ? place.end - (gene[2] - at) : place.start + at - gene[1], room = 6000 + (gene[2] - gene[1]) * .01; return [Math.max(0, Math.round(move(pieces[0][0]) - room)), Math.round(move(pieces.at(-1)[1]) + room)]; }
async function sourceAround(genome, chr, list, window) { // The guess is asked for at once; only a site outside of it costs a second request.
  const guess = window[1] - window[0] < 400_000 ? await window.dna : null, start = Math.min(...list.map(item => item.start)) - 60, end = Math.max(...list.map(item => item.end)) + 60; return guess && guess.start <= start && guess.end >= end ? guess : olderSequence(genome, chr, Math.max(0, start), end); }
const utrStore = "genome-atlas-utr-v5";
// Placed sites are small and never change, so a gene seen before needs no request.
async function keptUtrData(kind, gene, find) {
  const key = `${kind}:${gene[0]}:${gene[5]}`; let kept = {}; try { kept = JSON.parse(localStorage.getItem(utrStore) || "{}"); } catch { /* Looked up again. */ } if (kept[key]) return kept[key];
  const value = await find(); try { const now = JSON.parse(localStorage.getItem(utrStore) || "{}"); localStorage.setItem(utrStore, JSON.stringify(Object.fromEntries([...Object.entries(now), [key, value]].slice(-160)))); } catch { /* Kept for this visit only. */ } return value;
}
const microRnaSites = gene => drawerRequest(`mirna-sites:${gene[5]}`, async () => {
  const { pieces, regions } = await utrRegions(gene); if (!pieces.length) return []; let found = await library("sites", [gene[4]]);
  // A gene may have had another symbol when the list was made.
  if (!found.length) return keptUtrData("mirna", gene, async () => { const { symbols } = await geneOnOlderGenomes(gene); found = await library("sites", [...symbols]); return found.length ? placeMicroRnaSites(gene, found, regions) : []; });
  return placeMicroRnaSites(gene, found, regions);
});
async function placeMicroRnaSites(gene, found, regions) {
  const finish = (site, at) => ({ name: site.name, score: site.score, start: at[0], end: at[1] });
  const list = await library("placeSeeds", { found, regions, minus: gene[3] === "-" }), open = list.filter(site => !site.at), done = list.filter(site => site.at).map(site => finish(site, site.at)); if (!open.length) return done;
  // The few that their seed does not settle are compared with the older genome.
  const rest = await keptUtrData("mirna", gene, async () => { const start = Math.min(...open.map(site => site.start)) - 60, end = Math.max(...open.map(site => site.end)) + 60, source = await olderSequence("hg19", open[0].chrom.replace("chr", ""), Math.max(0, start), end); const places = await library("placeSites", { list: open.map(site => [site.start, site.end]), source, regions }); return open.flatMap((site, i) => { const at = places[i]; return at ? [finish(site, at)] : []; }); });
  return [...done, ...rest].sort((a, b) => a.start - b.start);
}
const polyAHub = "https://exon.apps.wistar.org/polya_db/v4/hub/hub.txt";
const polyASites = gene => drawerRequest(`polya:${gene[5]}`, () => keptUtrData("polya", gene, async () => {
  const [{ pieces, regions }, { hg38: place }] = await Promise.all([utrRegions(gene), geneOnOlderGenomes(gene)]); if (!place || !pieces.length) return [];
  const window = olderWindow(gene, place, pieces), minus = gene[3] === "-", track = async name => { const answer = await drawerJson(`https://api.genome.ucsc.edu/getData/track?hubUrl=${polyAHub};genome=hg38;track=${name};chrom=chr${place.chr};start=${window[0]};end=${window[1]}`), list = answer[name]; return Array.isArray(list) ? list : list?.[`chr${place.chr}`] || answer[`chr${place.chr}`] || []; };
  if (window[1] - window[0] < 400_000) { window.dna = olderSequence("hg38", place.chr, ...window); window.dna.catch(() => {}); } const levels = await track(`AvgRPM_hs_3READS_${minus ? "minus" : "plus"}`);
  // This track holds exactly the sites of the main list, so that list is not asked for.
  const found = levels.flatMap(item => Array.from({ length: Math.min(50, item.end - item.start) }, (_, i) => ({ start: item.start + i, end: item.start + i + 1, rpm: Math.abs(item.value) }))).filter(item => item.rpm > 0), put = async list => { if (!list.length) return []; const source = await sourceAround("hg38", place.chr, list, window); const places = await library("placeSites", { list: list.map(item => [item.start, item.end]), source, regions }); return list.flatMap((item, i) => { const at = places[i], position = at && (minus ? at[0] : at[1]); return at && pieces.some(([a, b]) => position >= a - 40 && position <= b + 40) ? [{ position, rpm: item.rpm }] : []; }); };
  const placed = await put(found); if (placed.length) return placed;
  // Genes with a near-identical copy, such as PTEN, are missing there. The full list has their sites without the use of each, so only those with a poly(A) signal count.
  return (await put((await track("human_TASTE_maxPAS_max")).filter(item => item.strand === gene[3]).map(item => ({ start: item.chromStart, end: item.chromEnd, rpm: null })))).filter(({ position }) => { const region = regions.find(item => position >= item.start && position <= item.end), before = region.dna.slice(...(minus ? [position - region.start, position - region.start + 60] : [Math.max(0, position - region.start - 60), position - region.start])), rna = (minus ? reverseComplement(before) : before).replaceAll("T", "U"); return polyAElements(rna, rna.length).signal; });
}));
// Questions to the lists that the browser keeps: reported, sites, hairpin and targets.
let libraryWorker = null, libraryCount = 0; const libraryWaiting = new Map();
function library(kind, value) {
  if (!libraryWorker) { libraryWorker = new Worker(new URL("./library-worker.js?v=tracks-v-20270183", import.meta.url), { type: "module" }); libraryWorker.onmessage = ({ data }) => { const wait = libraryWaiting.get(data.id); libraryWaiting.delete(data.id); if (data.error) wait?.reject(new Error(data.error)); else wait?.resolve(data.result); }; libraryWorker.onerror = () => { for (const wait of libraryWaiting.values()) wait.reject(new Error("Library unavailable")); libraryWaiting.clear(); libraryWorker = null; }; }
  return new Promise((resolve, reject) => { const id = ++libraryCount; libraryWaiting.set(id, { resolve, reject }); libraryWorker.postMessage({ id, kind, value }); });
}
const microRnaSequences = () => drawerRequest("mirna-sequences", () => drawerJson("./src/mirna-sequences.json?v=1"));
// Everything that the Regulation tab needs is asked for as soon as a gene opens, so the tab rarely has to wait.
function prepareRegulation(gene, tries = 24) {
  if (!state.drawerOpen || state.drawerGene !== gene || classifyGeneBiotype(gene[6]) === "microRNA") return; if (tries === 24) for (const load of [geneOnOlderGenomes, microRnaSequences]) void load(gene).catch(() => {});
  if (!geneAnnotationTilesReady(state.data.chromosomes.find(item => item.name === gene[0]), gene)) { if (tries) setTimeout(prepareRegulation, 120, gene, tries - 1); return; }
  if (makesProtein(gene)) { void microRnaSites(gene).catch(() => {}); void ribosomeFootprints(gene).catch(() => {}); void library("footprintsReady").catch(() => {}); } void polyASites(gene).catch(() => {});
}
async function loadGeneRegulation(gene, transcripts) {
  const host = geneDrawerContent.querySelector("[data-regulation-detail]"); if (!host) return; if (!host.children.length || !host.querySelector("[data-part]")) host.innerHTML = '<div data-part="utr5"></div><div data-part="utr3"></div>';
  const target = host.querySelector('[data-part="utr3"]'), type = classifyGeneBiotype(gene[6]); if (makesProtein(gene)) void loadUtr5(gene, transcripts, host.querySelector('[data-part="utr5"]')).catch(error => console.warn("5′ UTR unavailable", error)); if (target.dataset.requested) return;
  const say = text => { target.innerHTML = '<p class="xp-wait"></p>'; target.firstChild.textContent = text; }, minus = gene[3] === "-", chr = state.data.chromosomes.find(item => item.name === gene[0]);
  if (!transcripts.length || !geneAnnotationTilesReady(chr, gene)) { say("Transcript annotations are still loading."); return; }
  const whole = !makesProtein(gene); if (type === "microRNA") { target.dataset.requested = "true"; await loadMicroRnaGene(gene, target); return; }
  target.dataset.requested = "true"; const chosen = defaultTranscriptId(gene), unique = new Map(), names = proteinDiagramSession(gene).names, label = id => names?.get(id)?.label || id;
  for (const tx of isoformOrder(proteinDiagramSession(gene), transcripts).toSorted((a, b) => (b[4] === chosen) - (a[4] === chosen))) { const parts = regulatedParts(gene, tx, minus), key = parts.join("|"); if (!parts.length) continue; if (unique.has(key)) unique.get(key).ids.push(tx[4]); else unique.set(key, { id: tx[4], ids: [tx[4]], parts }); }
  if (!unique.size) { say(whole ? `${gene[4]} has no annotated exons.` : `${gene[4]} has no annotated 3′ UTR.`); return; }
  const focus = regulationFocus?.gene === gene[5] ? regulationFocus.name : null, kept = !focus && regulationView?.gene === gene && regulationView.key === [...unique.keys()].join() + themeName ? regulationView : null; if (kept) { target.replaceChildren(...kept.nodes); return; }
  say("Loading microRNA sites…");
  try {
    const [{ regions }, sites, known, sequences] = await Promise.all([utrRegions(gene), whole ? [] : microRnaSites(gene), library("reported", gene[4]).catch(() => []), microRnaSequences().catch(() => ({}))]);
    if (!target.isConnected || state.drawerGene?.[5] !== gene[5]) return;
    const reported = known.sort((a, b) => a.localeCompare(b, "en", { numeric: true })), every = Object.keys(sequences), placed = sites.map(site => ({ ...site, tested: familyMembers(site.name, reported) })), read = (start, end) => { const region = regions.find(item => start >= item.start && end <= item.end); return region ? region.dna.slice(start - region.start, end - region.start) : ""; }, rna = dna => (minus ? reverseComplement(dna) : dna).replaceAll("T", "U");
    const utrs = [...unique.values()].map(({ id, ids, parts }) => { const offsetOf = place => utrOffset(parts, minus, place); return { id, ids, parts, names: ids.map(label), offsetOf, length: parts.reduce((sum, [start, end]) => sum + end - start, 0), rna: (minus ? [...parts].reverse() : parts).map(([start, end]) => rna(read(start, end))).join(""), predicted: ids.every(name => /^X[MR]_/.test(name)),
      sites: placed.flatMap(site => { const offset = offsetOf(minus ? site.end - 1 : site.start); return offset === null || offsetOf(minus ? site.start : site.end - 1) === null ? [] : [{ ...site, offset, size: site.end - site.start }]; }) }; });
    if (whole) { const seeds = await library("seeds", utrs.map(utr => utr.rna)).catch(() => utrs.map(() => [])); for (const [i, utr] of utrs.entries()) utr.sites = seeds[i].flatMap(site => { const ranges = genomeRanges(utr.parts, minus, site.offset, site.offset + site.size); return ranges.length === 1 ? [{ ...site, score: null, start: ranges[0][0], end: ranges[0][1], tested: familyMembers(site.name, reported) }] : []; }); if (!target.isConnected) return; }
    const pieces = []; for (const [start, end] of utrs.flatMap(utr => utr.parts).sort((a, b) => a[0] - b[0])) { const last = pieces.at(-1); if (last && start <= last[1]) last[1] = Math.max(last[1], end); else pieces.push([start, end]); }
    const shown = renderRegulation(target, { whole, focus, resume: regulationView?.gene === gene ? regulationView.shown.selection : null, symbol: gene[4], minus, color: transcriptColors.utr3, utrs, pieces, tested: reported, sequences, membersOf: name => familyMembers(name, every), polyA: polyASites(gene), labels: namedIsoformShapes(gene).then(list => new Map(list.map(item => [item.id, item.label]))),
      around: (position, before, after) => { const region = regions.find(item => position >= item.start && position <= item.end), from = Math.max(region.start, position - (minus ? after : before)), to = Math.min(region.end, position + (minus ? before : after)); return { rna: rna(read(from, to)), at: minus ? to - position : position - from }; },
      sources: [{ name: whole ? "Families from TargetScan 7.2" : "TargetScan 7.2", url: whole ? "https://www.targetscan.org/vert_72/" : `https://www.targetscan.org/cgi-bin/targetscan/vert_72/targetscan.cgi?species=Human&gid=${encodeURIComponent(gene[4])}` }, { name: "miRTarBase 2017", url: "https://mirtarbase.cuhk.edu.cn/" }, { name: "miRBase 22", url: "https://www.mirbase.org/" }, { name: "PolyA_DB 4", url: "https://exon.apps.wistar.org/polya_db/v4/" }],
      iconButton: transcriptIconButton, originOf: name => originSymbols(name, microRnaGenes()).map(symbol => { const other = state.genesById.get(symbol.toLowerCase()); return { symbol, place: `chr${other[0]}`, open: () => { searchEl.value = symbol; animateSearch(other); } }; }),
      openPlace: (start, end, name, utr) => { selectGeneTranscript(gene, utr.id); if (showIntervalInMap(gene, start, end)) activateFeature(["e", start, end, gene[5], utr.id, name, whole ? "RNA element" : "3′ UTR element", gene[3]]); } });
    regulationFocus = null; regulationView = { gene, shown, key: [...unique.keys()].join() + themeName, nodes: [...target.childNodes] };
  } catch (error) { console.warn("3′ UTR data unavailable", error); if (!target.isConnected) return; say("MicroRNA sites could not be loaded. "); target.firstChild.append(Object.assign(document.createElement("button"), { type: "button", className: "xp-link", textContent: "Try again", onclick() { delete target.dataset.requested; void loadGeneRegulation(gene, transcripts); } })); }
}
/** A microRNA gene has no UTR. Its tab shows what it makes and what that acts on. */
async function loadMicroRnaGene(gene, target) {
  const say = text => { target.innerHTML = '<p class="xp-wait"></p>'; target.firstChild.textContent = text; };
  try {
    const hairpin = await library("hairpin", gene[4]); if (!target.isConnected || state.drawerGene?.[5] !== gene[5]) return; if (!hairpin?.guides.length) { say(`miRBase lists no mature microRNA for ${gene[4]}.`); return; }
    renderMicroRnaGene(target, { hairpin, targets: library("targets", hairpin.guides.map(guide => guide.name)), knows: symbol => state.genesById.has(symbol.toLowerCase()), iconButton: transcriptIconButton,
      openGene: (symbol, name) => { const other = state.genesById.get(symbol.toLowerCase()); if (!other) return; regulationFocus = { gene: other[5], name: name.replace(/^hsa-/, "") }; searchEl.value = other[4]; animateSearch(other); setDrawerTab("regulation"); },
      showGuide: async guide => { const dna = (await fetchTranscriptRange(gene[0], gene[1], gene[2])).toUpperCase(), bases = guide.sequence.replaceAll("U", "T"), at = dna.indexOf(gene[3] === "-" ? reverseComplement(bases) : bases); if (at >= 0 && showIntervalInMap(gene, gene[1] + at, gene[1] + at + bases.length)) activateFeature(["e", gene[1] + at, gene[1] + at + bases.length, gene[5], defaultTranscriptId(gene), guide.name.replace(/^hsa-/, ""), "mature microRNA", gene[3]]); },
      sources: [{ name: "miRBase 22", url: `https://www.mirbase.org/results/?query=${encodeURIComponent(hairpin.name)}` }, { name: "miRTarBase 2017", url: "https://mirtarbase.cuhk.edu.cn/" }, { name: "TargetScan 7.2", url: "https://www.targetscan.org/vert_72/" }] });
  } catch (error) { console.warn("MicroRNA gene unavailable", error); if (!target.isConnected) return; say("This microRNA could not be loaded. "); target.firstChild.append(Object.assign(document.createElement("button"), { type: "button", className: "xp-link", textContent: "Try again", onclick() { void loadMicroRnaGene(gene, target); } })); }
}
const plainExons = (gene, tx) => (transcriptFeatures(gene[0], tx[4]) || []).filter(feature => feature[0] === "e").map(feature => [feature[1], feature[2]]).sort((a, b) => a[0] - b[0]);
// What the figure of the 5′ UTR covers: every 5′ UTR and the first 60 coding bases after it.
function utr5Pieces(gene, transcripts) {
  const minus = gene[3] === "-", list = transcripts.flatMap(tx => { const features = transcriptFeatures(gene[0], tx[4]) || [], coding = features.filter(feature => feature[0] === "c" || feature[0] === "z"), exons = plainExons(gene, tx); if (!coding.length || !exons.length) return []; const first = minus ? Math.max(...coding.map(feature => feature[2])) : Math.min(...coding.map(feature => feature[1])), parts = exons.map(([a, b]) => minus ? [Math.max(a, first), b] : [a, Math.min(b, first)]).filter(([a, b]) => b > a), start = parts.reduce((sum, [a, b]) => sum + b - a, 0); return [{ id: tx[4], ids: [tx[4]], exons, parts, start, codon: first, predicted: /^XM_/.test(tx[4]) }]; });
  const pieces = []; for (const [start, end] of list.flatMap(item => [...item.parts, ...genomeRanges(item.exons, minus, item.start, item.start + 60)]).sort((a, b) => a[0] - b[0])) { const last = pieces.at(-1); if (last && start <= last[1]) last[1] = Math.max(last[1], end); else pieces.push([start, end]); } return { list, pieces };
}
const ribosomeFootprints = gene => drawerRequest(`footprints:${gene[5]}`, async () => {
  const { pieces } = utr5Pieces(gene, (state.featuresByChr.get(gene[0]) || []).filter(feature => feature[0] === "t" && feature[3] === gene[5])), { hg38: place } = await geneOnOlderGenomes(gene); if (!place || !pieces.length) return new Map(); const window = olderWindow(gene, place, pieces); if (window[1] - window[0] > 600_000) return new Map();
  const regions = await Promise.all(pieces.map(async ([start, end]) => ({ start, dna: (await fetchTranscriptRange(gene[0], start, end)).toUpperCase() }))); return library("footprints", { chr: place.chr, start: window[0], end: window[1], regions });
});
let utr5View = null;
// An upstream reading frame on the map: its amino acids in a row of their own for as long as it is selected.
let mappedOrf = null;
function showOrfInMap(gene, id, orf, ranges, rna) {
  const tx = transcriptFeatures(gene[0], id)?.find(feature => feature[0] === "t") || (state.featuresByChr.get(gene[0]) || []).find(feature => feature[0] === "t" && feature[4] === id); if (!tx || !ranges.length) return;
  selectGeneTranscript(gene, id); const name = `${id} ${orf.kind === "extension" ? "upstream extension" : "upstream frame"} at base ${orf.at + 1}`, row = [...tx]; row[4] = name; const blocks = ranges.map(([start, end]) => ["c", start, end, gene[5], name, gene[5], "", gene[3], ""]), coding = rna.replaceAll("U", "T");
  mappedOrf = { gene: gene[5], chr: gene[0], name, tx: row, ranges, assembled: { transcript: coding, coding, protein: translateDNA(coding), cdsMap: cdsCoordinateMap(name, gene[3], blocks) } };
  const from = Math.min(...ranges.map(range => range[0])), to = Math.max(...ranges.map(range => range[1])), longest = ranges.toSorted((a, b) => b[1] - b[0] - a[1] + a[0])[0], wide = to - from > coding.length + 60; if (!showIntervalInMap(gene, ...(wide ? longest : [from, to]))) return;
  const selection = makeProteinSelection({ transcript: row, assembled: mappedOrf.assembled, map: mappedOrf.assembled.cdsMap, chr: gene[0] }, 0, mappedOrf.assembled.protein.replace(/\*$/, "").length - 1); if (selection) commitSelectionMembers([proteinMember(selection)]); else scheduleDraw();
}
function mappedOrfRows(chr, gene, lo, hi, others) {
  if (!mappedOrf || mappedOrf.gene !== gene[5] || mappedOrf.chr !== chr.name) return []; const chosen = state.sequenceSelection; if (chosen?.transcriptId !== mappedOrf.name && !chosen?.members?.some(member => member.transcriptId === mappedOrf.name)) return [];
  const coding = transcriptFeatures(gene[0], state.selectedTranscript)?.filter(feature => feature[0] === "c" || feature[0] === "z") || []; return mappedOrf.ranges.filter(([start, end]) => start < hi && end > lo).map(([start, end]) => ({ tx: mappedOrf.tx, assembled: mappedOrf.assembled, start, end, level: Math.max(Number(mappedOrf.ranges.some(([a, b]) => coding.some(feature => feature[1] < b && feature[2] > a))), ...others.filter(item => item.start < end && item.end > start).map(item => item.level + 1)) }));
}
async function loadUtr5(gene, transcripts, target) {
  const chr = state.data.chromosomes.find(item => item.name === gene[0]); if (!target || target.dataset.requested || !transcripts.length || !geneAnnotationTilesReady(chr, gene)) return; target.dataset.requested = "true";
  const minus = gene[3] === "-", chosen = defaultTranscriptId(gene), session = proteinDiagramSession(gene), { list, pieces: full } = utr5Pieces(gene, isoformOrder(session, transcripts).toSorted((a, b) => (b[4] === chosen) - (a[4] === chosen))), possible = possibleUtr5s(list, minus).filter(item => item.start > 0), key = possible.map(item => item.ids.join()).join("|") + themeName; if (!possible.length) return;
  if (utr5View?.gene === gene && utr5View.key === key) { target.replaceChildren(...utr5View.nodes); return; }
  // Only what a ribosome can meet before and shortly after the start is read, not all of a long message.
  const read = await Promise.all(possible.map(async item => { let left = item.start + 1500; const near = (minus ? [...item.exons].reverse() : item.exons).filter(([a, b]) => { const wanted = left > 0; left -= b - a; return wanted; }); return (await assembleTranscript(gene[0], gene[3], near.map(([a, b]) => ["e", a, b]), [], fetchTranscriptRange)).transcript.slice(0, item.start + 1500).toUpperCase().replaceAll("T", "U"); })), found = await library("utr5", read.map((rna, i) => ({ rna, start: possible[i].start }))), rows = possible.map((item, i) => ({ ...item, names: item.ids.map(id => session.names?.get(id)?.label || id), rna: read[i], ...found[i] }));
  if (!target.isConnected || state.drawerGene?.[5] !== gene[5]) return; const drawnPieces = []; for (const [start, end] of rows.flatMap(item => [...item.parts, ...genomeRanges(item.exons, minus, item.start, item.start + 60)]).sort((a, b) => a[0] - b[0])) { const last = drawnPieces.at(-1); if (last && start <= last[1]) last[1] = Math.max(last[1], end); else drawnPieces.push([start, end]); }
  const shown = renderUtr5(target, { symbol: gene[4], minus, colors: transcriptColors, rows, pieces: drawnPieces, resume: utr5View?.gene === gene ? utr5View.shown.selection : null, aminoColor: aminoAcidColor, openOrf: (id, orf, ranges, rna) => showOrfInMap(gene, id, orf, ranges, rna), seen: library("frames", [...new Set(rows.flatMap(row => row.orfs.map(orf => orf.protein)))]), footprints: ribosomeFootprints(gene), labels: namedIsoformShapes(gene).then(items => new Map(items.map(item => [item.id, item.label]))), iconButton: transcriptIconButton,
    openPlace: (start, end, name, id) => { selectGeneTranscript(gene, id); if (showIntervalInMap(gene, start, end)) activateFeature(["e", start, end, gene[5], id, name, "5′ UTR element", gene[3]]); },
    sources: [{ name: "Start strength, Noderer et al. 2014", url: "https://www.embopress.org/doi/full/10.15252/msb.20145136" }, { name: "Ribosome entry tests, Weingarten-Gabbay et al. 2016", url: "https://www.science.org/doi/10.1126/science.aad4939" }, { name: "Rfam", url: "https://rfam.org/search?q=IRES" }, { name: "Translated frames, GENCODE", url: "https://www.gencodegenes.org/pages/riboseq_orfs/" }, { name: "Footprints, GWIPS-viz", url: "https://gwips.ucc.ie/" }] });
  utr5View = { gene, key, shown, nodes: [...target.childNodes] };
}
let regulationFocus = null, regulationView = null, microRnaGeneList = null;
const microRnaGenes = () => microRnaGeneList ||= state.data.genes.map(gene => String(gene[4])).filter(symbol => symbol.startsWith("MIR"));
async function loadGeneExpression(gene) {
  const target = geneDrawerContent.querySelector("[data-expression-detail]");
  if (!target || target.dataset.requested) return;
  target.dataset.requested = "true"; target.innerHTML = '<p class="xp-wait">Loading tissue expression…</p>';
  void geneFamilies(gene).catch(() => {});
  try {
    const { id, record, rows, tissues, summed } = await gtexExpression(gene), ensembl = id.split(".")[0];
    if (!target.isConnected || state.drawerGene?.[5] !== gene[5]) return;
    const medians = byTissue(rows);
    if (!medians.size) { target.innerHTML = '<p class="xp-wait">GTEx has no expression data for this gene.</p>'; return; }
    const cached = (name, loader) => () => drawerRequest(`gtex-${name}:${id}`, loader);
    renderExpression(target, { light: () => themeName === "light", openGene: openDrawerGene,
      data: { symbol: gene[4], medians, summed, names: new Map(tissues.map(item => [item.tissueSiteDetailId, item.tissueSiteDetail])), samples: new Map(tissues.map(item => [item.tissueSiteDetailId, item.rnaSeqSampleSummary?.totalCount])) },
      sources: { gtex: { name: "GTEx v8", url: `https://gtexportal.org/home/gene/${ensembl}`, detail: `, ${id}` }, hpa: { name: "Human Protein Atlas", url: `https://www.proteinatlas.org/${ensembl}` }, hgnc: { name: "HGNC gene groups", url: "https://www.genenames.org/data/genegroup/" }, ensembl: { name: "Ensembl", url: `https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=${ensembl}` },
        tabula: { name: "Tabula Sapiens", url: `https://cells.ucsc.edu/?ds=tabula-sapiens+all&gene=${encodeURIComponent(gene[4])}`, detail: ", through UCSC" }, development: { name: "Expression Atlas", url: "https://www.ebi.ac.uk/gxa/experiments/E-MTAB-6814/Results", detail: ", E-MTAB-6814, Cardoso-Moreira et al. 2019" }, brainspan: { name: "Allen Institute, BrainSpan", url: "https://www.brainspan.org/" }, bodytime: { name: "Talamanca et al. 2023", url: "https://www.science.org/doi/10.1126/science.add0846", detail: " for the time of each donor" }, nuclei: { name: "GTEx single-nucleus pilot", url: "https://gtexportal.org/home/singleCellOverviewPage" } },
      settings: { family: value => { expressionFamilyChoice = value; }, mode: loadAtlasSetting("expression-order", "value"), log: loadAtlasSetting("expression-log", "false") === "true", dataset: loadAtlasSetting("expression-data", "combined"), save: (key, value) => saveAtlasSetting({ mode: "expression-order", log: "expression-log", dataset: "expression-data" }[key], value) },
      load: {
        spread: cached("spread", async () => { const groups = await gtexSamples(id); return new Map([...groups].map(([tissue, values]) => [tissue, quartiles(values)]).filter(([, value]) => value)); }),
        family: show => expressionFamily(gene, id, medians, summed, show), hpa: () => hpaExpression(ensembl), tabula: () => tabulaSapiens(record),
        isoforms: async show => { const read = async () => ({ mine: await namedIsoformShapes(gene), other: await gtexShapes(id) }); const first = await read(); show(first); return await addEnsemblIsoforms(gene).catch(() => false) ? read() : first; },
        transcripts: () => gtexTranscripts(id),
        // Ensembl can take over ten seconds. The figure is already there and only its row names wait.
        names: () => ensemblTranscripts(record),
        development: cached("development", async () => developmentSeries(await drawerJson(`https://www.ebi.ac.uk/gxa/json/baseline_experiments?geneQuery=${encodeURIComponent(JSON.stringify([{ value: ensembl }]))}&source=DEVELOPMENTAL_STAGE`))),
        brain: cached("brain", async () => { const atlas = criteria => drawerJson(`https://api.brain-map.org/api/v2/data/query.json?criteria=${encodeURIComponent(criteria)}`), number = (await atlas(`model::Gene,rma::criteria,[ensembl_id$eq'${ensembl}'],rma::options[only$eq'genes.id']`)).msg?.[0]?.id;
          return number ? brainSeries((await atlas(`service::dev_human_expression[set$eq'rna_seq_genes'][probes$eq${number}]`)).msg) : []; }),
        rhythm: cached("rhythm", async () => { const [samples, times] = await Promise.all([gtexSamples(id), drawerRequest("gtex-body-time", async () => new Map(Object.entries((await drawerJson("./src/gtex-body-time.json?v=1")).tissues).map(([tissue, text]) => [tissue, decodeTimes(text)])))]); return dailyRhythms(samples, times); }),
        // Averages of a few nuclei are noise, so small groups are left out.
        cells: cached("cells", async () => ((await drawerJson(`https://gtexportal.org/api/v2/expression/singleNucleusGeneExpression?gencodeId=${encodeURIComponent(id)}&datasetId=gtex_snrnaseq_pilot&itemsPerPage=250`)).data || []).map(row => ({ tissue: row.tissueSiteDetailId,
          cells: (row.cellTypes || []).map(cell => ({ name: cell.cellType, mean: Number(cell.meanWithZeros) || 0, nuclei: cell.count + cell.numZeros, share: cell.count / Math.max(1, cell.count + cell.numZeros) })).filter(cell => cell.nuclei >= 50).sort((a, b) => b.mean - a.mean) }))),
      } });
  } catch (error) {
    console.warn("Expression unavailable", error); if (!target.isConnected) return;
    target.innerHTML = '<p class="xp-wait"></p>'; const note = target.firstChild;
    note.textContent = /identifier/.test(error.message) ? "GTEx does not list this gene. " : "GTEx could not be reached. ";
    if (!/identifier/.test(error.message)) note.append(Object.assign(document.createElement("button"), { type: "button", className: "xp-link", textContent: "Try again", onclick() { delete target.dataset.requested; void loadGeneExpression(gene); } }));
  }
}
const proteinIcons = {
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>',
  download: '<path d="M8 2.5v7.5M4.8 7.2 8 10.3l3.2-3.1M2.5 11v2.5h11V11"/>',
  check: '<path d="m3 8.5 3.2 3.2L13 4.8"/>',
  expand: '<path d="m4 6 4 4 4-4"/>',
  locate: '<circle cx="8" cy="8" r="4"/><path d="M8 1.5V4M8 12v2.5M1.5 8H4M12 8h2.5"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  basket: '<path d="M2 6.5h12l-1.4 7H3.4zM5 6.5 7 2.5M11 6.5 9 2.5M6.2 9v2M8 9v2M9.8 9v2"/>',
};
const proteinIcon = name => `<svg viewBox="0 0 16 16" aria-hidden="true">${proteinIcons[name]}</svg>`;
function proteinIconButton(name, label, action) {
  const button = document.createElement("button");
  button.type = "button"; button.className = "protein-icon"; button.innerHTML = proteinIcon(name);
  button.title = button.ariaLabel = label;
  button.onclick = () => action(button);
  return button;
}
function copyProteinText(button, text) {
  const label = button.title;
  const show = (icon, title) => { button.innerHTML = proteinIcon(icon); button.title = button.ariaLabel = title; };
  return writeSelectionClipboard(text).then(() => show("check", "Copied"), () => show("copy", "Clipboard unavailable"))
    .then(() => setTimeout(() => show("copy", label), 1500));
}
function downloadProteinFasta(items, filename) { saveTextFile(proteinFasta(items), filename); }

const basketToggle = document.querySelector("#basket-toggle"), basketPanel = document.querySelector("#basket-panel");
const readBasket = () => parseBasket(loadAtlasSetting("protein-basket", "[]"));
function writeBasket(items) {
  const status = basketPanel.querySelector("[data-basket-status]");
  try { saveAtlasSetting("protein-basket", JSON.stringify(items)); status.textContent = ""; }
  catch { status.textContent = "Browser storage is full. The last change was not saved."; basketPanel.hidden = false; }
  renderBasket();
}
function renderBasket() {
  const items = readBasket(), count = basketToggle.querySelector("span");
  count.textContent = items.length; count.hidden = !items.length;
  basketToggle.title = basketToggle.ariaLabel = `Sequence basket · ${items.length} protein${items.length === 1 ? "" : "s"}`;
  for (const button of document.querySelectorAll("[data-basket-open]")) { button.hidden = !items.length; button.textContent = `${items.length} in basket`; }
  basketPanel.querySelector("strong").textContent = `Sequence basket · ${items.length}`;
  for (const id of ["basket-export", "basket-clear"]) basketPanel.querySelector(`#${id}`).disabled = !items.length;
  const list = basketPanel.querySelector("[data-basket-list]");
  list.replaceChildren(...items.map(item => {
    const row = document.createElement("div"), label = document.createElement("span"), id = document.createElement("small");
    row.className = "basket-row";
    label.textContent = `${item.gene} · ${item.name} · ${item.sequence.length} aa`;
    id.textContent = item.accessions[0]; id.title = item.accessions.join(", ");
    row.append(label, id, proteinIconButton("close", `Remove ${item.gene} ${item.accessions[0]}`, () =>
      writeBasket(readBasket().filter(other => basketKey(other) !== basketKey(item)))));
    return row;
  }));
  if (!items.length) list.textContent = "Tick proteins in a gene's Protein tab, then choose Add selected.";
}
function toggleBasket(open) {
  basketPanel.hidden = !open; basketToggle.setAttribute("aria-expanded", String(open));
}
basketToggle.onclick = () => toggleBasket(basketPanel.hidden);
basketPanel.querySelector("#basket-close").onclick = () => toggleBasket(false);
basketPanel.querySelector("#basket-clear").onclick = () => writeBasket([]);
basketPanel.querySelector("#basket-export").onclick = () => downloadProteinFasta(readBasket(), "genome_atlas_proteins.fasta");
window.addEventListener("storage", event => { if (event.key === "genome-atlas-protein-basket") renderBasket(); });
renderBasket();

function reviewedProteinLabel(record) {
  const { recommendedName, alternativeNames = [] } = record.proteinDescription || {};
  const names = [recommendedName, ...alternativeNames].filter(Boolean).flatMap(name => [name.fullName?.value, ...(name.shortNames || []).map(short => short.value)]).filter(Boolean);
  return names.find(name => /^p\d+[A-Za-z-]/.test(name)) || recommendedName?.shortNames?.[0]?.value || names.toSorted((a, b) => a.length - b.length)[0] || record.primaryAccession;
}
// Reviewed records name the reference and curated isoforms, and supply domains for projection.
async function loadProteinAnnotations(gene, pane) {
  const { session, source } = pane;
  try {
    const records = await humanUniprotRecords(gene);
    if (!source.isConnected || !pane.headless && state.drawerGene?.[5] !== gene[5]) return;
    if (!records.length) { source.textContent = "No reviewed UniProt record found for this gene."; session.annotated = true; pane.arrange(); return; }
    const curated = new Map();
    for (const record of records) for (const comment of record.comments || []) {
      if (comment.commentType !== "ALTERNATIVE PRODUCTS") continue;
      for (const isoform of comment.isoforms || []) for (const accession of isoform.isoformIds || []) {
        if (isoform.name?.value) curated.set(accession, isoform.name.value);
      }
    }
    // The reference takes its UniProt isoform number, or 1, so local numbers start after it.
    const displayed = record => (record.comments || []).filter(comment => comment.commentType === "ALTERNATIVE PRODUCTS").flatMap(comment => comment.isoforms || [])
      .find(isoform => isoform.isoformSequenceStatus === "Displayed")?.name?.value || "1";
    const isoformName = name => /^\d+$/.test(name) ? `Isoform ${name}` : name;
    session.officialCount = Math.max(1, ...[...curated.values()].map(Number).filter(Number.isInteger));
    const official = (sequence, value) => { if (!session.official.has(sequence)) session.official.set(sequence, value); };
    for (const record of records) if (record.sequence?.value) {
      // A worded isoform name repeats the protein label when a gene has several proteins.
      const label = records.length > 1 ? reviewedProteinLabel(record) : "", isoform = isoformName(displayed(record)), plain = label && !/^Isoform /.test(isoform);
      official(record.sequence.value, { name: `Reference protein (${[label, !plain && isoform].filter(Boolean).join(", ")})`, short: plain ? label : isoform, owner: plain ? "" : label,
        rank: 0, accession: record.primaryAccession, base: record.primaryAccession });
    }
    source.replaceChildren("Domains: ");
    for (const [index, record] of records.entries()) {
      const link = document.createElement("a"); link.target = "_blank"; link.rel = "noreferrer";
      link.href = `https://www.uniprot.org/uniprotkb/${encodeURIComponent(record.primaryAccession)}`;
      link.textContent = `UniProt ${record.primaryAccession}`;
      source.append(index ? ", " : "", link);
    }
    source.append(" · projected by sequence alignment");
    source.title = "Domain positions on isoforms are inferred by global amino acid alignment, not experimentally validated.";
    // A reviewed isoform is linked to local transcripts only by an exact sequence match.
    try {
      const fasta = await drawerRequest(`uniprot-isoforms:${gene[4]}`, async () => {
        const query = encodeURIComponent(`(gene_exact:${gene[4]}) AND (organism_id:9606) AND (reviewed:true)`);
        const response = await fetch(`https://rest.uniprot.org/uniprotkb/search?query=${query}&format=fasta&includeIsoform=true&size=500`,
          { signal: AbortSignal.timeout(12000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      });
      const allowed = new Set(records.map(record => record.primaryAccession));
      for (const entry of fasta.split(/^>/m).slice(1)) {
        const [header, ...lines] = entry.split(/\r?\n/), accession = /^sp\|([^|]+)\|/.exec(header)?.[1];
        if (!accession || !allowed.has(accession.split("-")[0]) || !/OX=9606(?:\s|$)/.test(header)) continue;
        const name = curated.get(accession), number = Number(name);
        const base = accession.split("-")[0], owner = records.length > 1 ? ` (${reviewedProteinLabel(records.find(record => record.primaryAccession === base))})` : "";
        official(lines.join("").trim(), { name: !name ? "Reviewed isoform" : Number.isInteger(number) ? `Isoform ${number}${owner}` : name,
          short: name ? isoformName(name) : "Reviewed isoform", owner: owner.trim().slice(1, -1), rank: Number.isInteger(number) ? number : 500, accession, base });
      }
    } catch { /* Curated isoform names remain unavailable. */ }
    if (!source.isConnected) return;
    session.annotated = true;
    pane.arrange();
    if (!pane.headless) projectProteinArchitecture(gene, records, pane);
  } catch {
    if (source.isConnected) source.textContent = "UniProt domains and isoform names unavailable.";
    session.annotated = true;
    if (source.isConnected) pane.arrange();
  }
}
const proteinAlignmentCache = new Map();
let proteinAlignmentWorker, proteinAlignmentId = 0;
const proteinAlignmentPending = new Map();
function alignProteins(reference, isoform) {
  const key = `${reference}\0${isoform}`;
  if (proteinAlignmentCache.has(key)) return proteinAlignmentCache.get(key);
  if (!proteinAlignmentWorker) {
    proteinAlignmentWorker = new Worker(new URL("./protein-alignment-worker.js?v=10000aa-20261231", import.meta.url), { type: "module" });
    proteinAlignmentWorker.onmessage = ({ data }) => { const resolve = proteinAlignmentPending.get(data.id); proteinAlignmentPending.delete(data.id); resolve?.(data); };
    proteinAlignmentWorker.onerror = () => {
      for (const [id, resolve] of proteinAlignmentPending) resolve({ id, error: "Protein alignment unavailable." });
      proteinAlignmentPending.clear(); proteinAlignmentWorker.terminate(); proteinAlignmentWorker = null;
    };
  }
  const id = ++proteinAlignmentId;
  const promise = new Promise(resolve => proteinAlignmentPending.set(id, resolve));
  proteinAlignmentCache.set(key, promise); if (proteinAlignmentCache.size > 256) proteinAlignmentCache.delete(proteinAlignmentCache.keys().next().value);
  proteinAlignmentWorker.postMessage({ id, reference, isoform }); return promise;
}
const proteinProcessingCache = new WeakMap(), proteinProjectionCache = new WeakMap();
function compareProteinTranscriptStructure(gene, reference, isoform) {
  if (!reference || !isoform) return null;
  const refFeatures = transcriptFeatures(gene[0], reference[4]), isoFeatures = transcriptFeatures(gene[0], isoform[4]);
  if (!refFeatures.length || !isoFeatures.length) return null;
  let cached = proteinProcessingCache.get(refFeatures);
  if (!cached) proteinProcessingCache.set(refFeatures, cached = new WeakMap());
  if (cached.has(isoFeatures)) return cached.get(isoFeatures);
  const exonKeys = features => new Set(features.filter(f => f[0] === "e").map(f => `${f[1]}:${f[2]}`));
  const refExons = exonKeys(refFeatures), isoExons = exonKeys(isoFeatures);
  const refMap = cdsCoordinateMap(reference[4], reference[7], refFeatures), isoMap = cdsCoordinateMap(isoform[4], isoform[7], isoFeatures);
  const frameDifferences = [];
  if (reference[7] === isoform[7]) for (const ref of refMap.blocks) for (const alt of isoMap.blocks) {
    const lo = Math.max(ref.feature[1], alt.feature[1]), hi = Math.min(ref.feature[2], alt.feature[2]);
    if (lo >= hi) continue;
    const refOffset = ref.offset + (reference[7] === "+" ? lo - ref.feature[1] : ref.feature[2] - hi);
    const isoOffset = alt.offset + (isoform[7] === "+" ? lo - alt.feature[1] : alt.feature[2] - hi);
    if (refOffset % 3 === isoOffset % 3) continue;
    frameDifferences.push({ refStart: Math.floor(refOffset / 3), refEnd: Math.ceil((refOffset + hi - lo) / 3),
      isoStart: Math.floor(isoOffset / 3), isoEnd: Math.ceil((isoOffset + hi - lo) / 3) });
  }
  const comparison = { referenceId: reference[4], isoformId: isoform[4], referenceOnly: [...refExons].filter(key => !isoExons.has(key)).length,
    isoformOnly: [...isoExons].filter(key => !refExons.has(key)).length, frameDifferences };
  cached.set(isoFeatures, comparison); return comparison;
}
const proteinDiagramSessions = new Map();
function proteinDiagramSession(gene) {
  const key = `${gene[0]}:${gene[5]}`;
  if (!proteinDiagramSessions.has(key)) {
    proteinDiagramSessions.set(key, { scale: 1, official: new Map(), officialCount: 0, annotated: false, checked: new Set(), expanded: new Set() });
    if (proteinDiagramSessions.size > 96) proteinDiagramSessions.delete(proteinDiagramSessions.keys().next().value);
  }
  return proteinDiagramSessions.get(key);
}
const proteinTextContext = document.createElement("canvas").getContext("2d"), proteinTextWidths = new Map();
function proteinTextWidth(text) {
  if (!proteinTextWidths.has(text)) { proteinTextContext.font = "10px system-ui"; proteinTextWidths.set(text, proteinTextContext.measureText(text).width); }
  return proteinTextWidths.get(text);
}
const proteinTip = document.createElement("div"); proteinTip.className = "protein-tip glass"; proteinTip.hidden = true; document.body.append(proteinTip);
function describeProteinPart(node, item, hint) {
  node.setAttribute("aria-label", item.detail);
  node.onpointerenter = node.onpointermove = event => {
    if (proteinTip.item !== item) {
      const [title, ...facts] = item.detail.split(" · "), name = document.createElement("strong"), meaning = document.createElement("p"), action = document.createElement("small");
      name.textContent = title; meaning.textContent = item.meaning || ""; action.textContent = hint;
      proteinTip.replaceChildren(name, ...(item.meaning ? [meaning] : []), ...facts.map(fact => Object.assign(document.createElement("div"), { textContent: fact })), action);
      proteinTip.item = item;
    }
    proteinTip.hidden = false;
    const { offsetWidth: w, offsetHeight: h } = proteinTip;
    proteinTip.style.left = `${clamp(event.clientX + 14, 6, innerWidth - w - 6)}px`;
    proteinTip.style.top = `${event.clientY + 18 + h > innerHeight ? event.clientY - h - 12 : event.clientY + 18}px`;
  };
  node.onpointerleave = hideProteinTip;
}
function hideProteinTip() { proteinTip.hidden = true; proteinTip.item = null; }
geneDrawerEl.addEventListener("scroll", hideProteinTip, true);
// Whole residues whose middle base lies in the annotated span.
const proteinPartRange = item => [Math.ceil(item.start - 1 / 3 - 1e-6), Math.ceil(item.end - 1 / 3 - 1e-6)];
const proteinDiagramElements = new WeakMap();
const proteinResize = new ResizeObserver(entries => {
  for (const { target } of entries) if (target.isConnected) proteinDiagramElements.get(target).draw(); else proteinResize.unobserve(target);
});
// Screen-pixel rows, top to bottom: domains, other features, differences from the
// reference, callouts for narrow exons, coding exons, ticks and omission carets.
// Width follows the drawer. One residue has the same width in every entry of a gene.
function proteinDiagram(session) {
  const element = document.createElement("div"); element.className = "protein-diagram";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); element.append(svg);
  const inset = 14;
  const add = (tag, attributes, text, parent = svg) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  };
  const diagram = { element, model: null,
    set(model) { diagram.model = model; svg.setAttribute("role", "group"); svg.setAttribute("aria-label", model.description); diagram.draw(); },
    draw() {
      const width = element.clientWidth, { model } = diagram;
      if (!width || !model) return;
      svg.setAttribute("width", width); svg.replaceChildren();
      const { length, domains = [], features = [], changes = [], exons = [], markers = [] } = model;
      const right = width - inset, step = (right - inset) / Math.max(length, session?.scale || 0), x = residue => inset + step * residue;
      const place = (item, minimum) => ({ item, left: x(item.start), width: Math.max(minimum, step * (item.end - item.start)), text: proteinTextWidth(item.name) });
      const block = ({ item, left, width: w }, y, height, className = "") => {
        const picked = session?.picked, chosen = picked && picked.sequence === model.sequence && picked.detail === item.detail;
        const shape = `protein-block ${className} ${chosen ? "picked" : ""} ${item.unannotated ? "unannotated" : ""}`;
        if (!item.cut) { activate(add("rect", { x: left, y, width: w, height, rx: 2, fill: item.color, class: shape }), item); return; }
        // A cut domain has a torn edge where its sequence is missing.
        const depth = Math.min(8, w / 3), tooth = height / 4, tear = (at, inward) => [0, 1, 2, 3, 4].map(i => [at + (i % 2 ? inward : 0), y + i * tooth]);
        const near = item.cut.start ? tear(left, depth) : [[left, y], [left, y + height]], far = item.cut.end ? tear(left + w, -depth) : [[left + w, y], [left + w, y + height]];
        const draw = points => points.map(([a, b], i) => `${i ? "L" : "M"}${a} ${b}`).join("");
        activate(add("path", { d: `${draw([...near, ...far.toReversed()])}Z`, fill: item.color, class: `${shape} cut` }), item);
        for (const seam of item.cut.seams) add("path", { d: draw(tear(x(seam) - 2, 4)), class: "protein-slit" });
      };
      const activate = (node, item) => {
        const pick = diagram.pick && (item.removed || item.end > item.start);
        describeProteinPart(node, item, item.navigate ? "Click to show in the genome map" : pick ? item.removed ? "Click to see the removed amino acids" : "Click to select this sequence" : "");
        if (item.navigate || pick) { node.onclick = item.navigate || (() => diagram.pick(item)); node.classList.add("protein-link"); }
      };
      add("line", { x1: inset, x2: x(length), y1: 20, y2: 20, class: "protein-backbone" });
      const main = domains.map(item => place(item, 2)).sort((a, b) => b.width - a.width);
      for (const entry of main) block(entry, 13, 14, entry.item.status);
      let edge = 0;
      for (const { item, left, width: w, text } of main.sort((a, b) => a.left - b.left)) {
        const at = clamp(left + w / 2 - text / 2, inset, Math.max(inset, right - text));
        if (at < edge) continue;
        add("text", { x: at + text / 2, y: 10, "text-anchor": "middle" }, item.name); edge = at + text + 6;
        activate(svg.lastChild, item);
      }
      let y = 27;
      // Labels sit inside a block, or beside it when it is too small. Small neighbors with
      // the same name share one label. Lanes are added until nothing overlaps.
      const lanes = items => {
        const rows = [], groups = [];
        for (const entry of items.map(item => place(item, 5)).sort((a, b) => a.left - b.left || b.width - a.width)) {
          const small = entry.width < entry.text + 5, end = entry.left + entry.width;
          const near = small && groups.findLast(group => group.small && group.name === entry.item.name);
          if (near && entry.left - near.end < entry.text + 40) { near.entries.push(entry); near.end = Math.max(near.end, end); }
          else groups.push({ name: entry.item.name, small, entries: [entry], left: entry.left, end });
        }
        for (const group of groups) {
          const label = group.entries.length > 1 ? `${group.name} ×${group.entries.length}` : group.name, text = proteinTextWidth(label);
          const after = group.end + 4 + text <= width;
          const from = !group.small || after ? group.left : group.left - text - 4, to = !group.small || !after ? group.end : group.end + 4 + text;
          let lane = rows.findIndex(last => last + 6 <= from);
          if (lane < 0) lane = rows.length;
          rows[lane] = to;
          const top = y + 3 + lane * 14;
          if (group.entries.length > 1) add("line", { x1: group.left, x2: group.end + 3, y1: top + 5.5, y2: top + 5.5, class: "protein-group-line" });
          for (const entry of group.entries) block(entry, top, 11);
          add("text", { x: !group.small ? (group.left + group.end) / 2 : after ? group.end + 4 : group.left - 4, y: top + 9,
            "text-anchor": !group.small ? "middle" : after ? "start" : "end", class: group.small ? "" : "protein-block-label" }, label);
          const charge = group.small && proteinCharge(group.name);
          if (charge === "mixed") svg.lastChild.replaceChildren(...label.split(/\b(acidic|basic)\b/i).map(word => { const span = document.createElementNS(svg.namespaceURI, "tspan"); span.textContent = word; span.setAttribute("class", proteinCharge(word) && `protein-${proteinCharge(word)}`); return span; }));
          else if (charge) svg.lastChild.classList.add(`protein-${charge}`);
          if (group.small && group.entries.length === 1) activate(svg.lastChild, group.entries[0].item);
        }
        y += rows.length * 14;
      };
      lanes(features); lanes(changes);
      const placed = exons.map(item => place(item, 1)), narrow = placed.filter(entry => entry.width < entry.text + 4);
      const callouts = [];
      for (const entry of narrow) {
        const ideal = entry.left + entry.width / 2 - entry.text / 2, at = Math.max(ideal, callouts.length ? callouts.at(-1).at + callouts.at(-1).entry.text + 4 : 0);
        if (at - ideal <= 60) callouts.push({ entry, at });
      }
      for (let i = callouts.length - 1, limit = width; i >= 0; i--) { callouts[i].at = Math.min(callouts[i].at, limit - callouts[i].entry.text); limit = callouts[i].at - 4; }
      if (callouts.length) y += 14;
      if (exons.length) {
        y += 4;
        for (const entry of placed) {
          block(entry, y, 14, "protein-exon");
          if (!narrow.includes(entry)) add("text", { x: entry.left + entry.width / 2, y: y + 10.5, "text-anchor": "middle", class: "protein-block-label" }, entry.item.name);
        }
        for (const { entry, at } of callouts) {
          add("line", { x1: entry.left + entry.width / 2, x2: at + entry.text / 2, y1: y + 2, y2: y - 7, class: "protein-stick" });
          const label = add("text", { x: at + entry.text / 2, y: y - 9, "text-anchor": "middle", class: "protein-callout" }, entry.item.name);
          activate(label, entry.item);
        }
        y += 14;
      }
      const occupied = [];
      edge = 0;
      for (const marker of markers) {
        const px = x(marker.position), lost = ` −${marker.residues} aa`, text = proteinTextWidth(marker.name + lost) + 4, left = clamp(Math.max(px - text / 2, edge), 0, width - text);
        const group = add("g", { class: "protein-exclusion", role: "button", tabindex: 0, "aria-label": marker.detail });
        describeProteinPart(group, marker, marker.removed && diagram.pick ? "Click to see the removed amino acids" : "Click to show in the genome map");
        add("rect", { x: Math.min(left, px - 5), y, width: Math.max(text, px + 5 - left), height: 22, fill: "transparent" }, null, group);
        add("path", { d: `M${px - 4} ${y + 7}L${px} ${y + 3}L${px + 4} ${y + 7}` }, null, group);
        const caption = add("text", { x: left + text / 2, y: y + 18, "text-anchor": "middle" }, null, group);
        add("tspan", { class: "protein-excluded" }, marker.name, caption); add("tspan", {}, lost, caption);
        const act = () => marker.removed && diagram.pick ? diagram.pick(marker) : marker.navigate();
        group.onclick = act;
        group.onkeydown = event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); act(); } };
        occupied.push([Math.min(left, px - 5), Math.max(left + text, px + 5)]); edge = left + text + 4;
      }
      const goal = 90 / step, magnitude = 10 ** Math.floor(Math.log10(goal));
      const interval = Math.max(1, [1, 2, 5, 10].map(n => n * magnitude).find(n => n >= goal)), ticks = [length, 1];
      for (let residue = interval; residue < length; residue += interval) ticks.push(residue);
      for (const residue of ticks) {
        const px = x(residue - .5), text = String(residue), half = text.length * 3 + 3, center = clamp(px, half, width - half);
        if (occupied.some(([a, b]) => center + half > a && center - half < b)) continue;
        occupied.push([center - half, center + half]);
        add("line", { x1: px, x2: px, y1: y + 1, y2: y + 3, class: "protein-tick" });
        add("text", { x: center, y: y + 12, "text-anchor": "middle", class: "protein-tick-label" }, text);
      }
      svg.setAttribute("height", y + (markers.length ? 23 : 14));
    } };
  proteinDiagramElements.set(element, diagram); proteinResize.observe(element);
  return diagram;
}
const proteinDiagramFeatureTypes = ["Domain", "Region", "Repeat", "Zinc finger", "Coiled coil", "Transmembrane", "Signal", "Motif", "Binding site", "Active site", "DNA binding", "Nucleotide binding", "Metal binding", "Site", "Disulfide bond", "Compositional bias"];
const proteinFeatureColors = { Domain: "#80bde1", Region: "#a998dc", Repeat: "#e9b975",
  "Zinc finger": "#86c8a2", "Coiled coil": "#d7a6cc", Transmembrane: "#e79e87", Signal: "#dad386",
  "Binding site": "#c8f04d", "Metal binding": "#c8f04d", "Active site": "#ff7ac8", Site: "#ff7ac8" };
const proteinFeatureColor = type => proteinFeatureColors[type] || "#9eb7bb";
// Charged stretches: acidic rose, basic blue, both a split block.
const proteinCharge = name => { const acidic = /\bacidic\b/i.test(name), basic = /\bbasic\b/i.test(name); return acidic && basic ? "mixed" : acidic ? "acidic" : basic ? "basic" : ""; };
const proteinChargeColors = { acidic: "#e8628c", basic: "#6197f5", mixed: "url(#protein-charge)" };
const proteinMainFeatureTypes = new Set(["Domain", "Zinc finger", "Repeat", "Coiled coil", "Transmembrane", "Signal", "DNA binding"]);
const proteinFeatureMeanings = { Domain: "A part of the protein that folds and works as a unit.", "Zinc finger": "A small fold held together by zinc, often used to grip DNA or RNA.",
  Repeat: "A sequence motif that occurs several times in the protein.", "Coiled coil": "Helices wound around each other, often joining two protein chains.",
  Transmembrane: "Crosses a cell membrane.", Signal: "Directs the new protein into the secretory pathway, then is usually cut off.", "DNA binding": "Contacts DNA.",
  "Active site": "Takes part directly in the chemical reaction.", "Disulfide bond": "Two cysteines linked to each other, which stabilizes the fold.",
  Motif: "A short sequence with a known role.", "Compositional bias": "Unusually rich in the named amino acids.", Site: "A single position of functional interest.",
  Region: "A stretch with the named role or property." };
function proteinLigandName(name) {
  if (/phosphatidylinositol-4,5-bisphosphate|1D-myo-inositol-4,5-bisphosphate/.test(name)) return "PI(4,5)P₂";
  const plain = name.replace(/\((\d*)([+-])\)/g, (_, n, sign) => [...n].map(d => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join("") + (sign === "+" ? "⁺" : "⁻"));
  return plain.length > 26 ? plain.slice(0, 24) + "…" : plain;
}
function proteinFeatureList(record) {
  let finger = 0;
  return (record.features || []).filter(f => proteinDiagramFeatureTypes.includes(f.type)).map(f => {
    const start = Number(f.location?.start?.value), end = Number(f.location?.end?.value), description = f.description || "", ligand = f.ligand?.name;
    const name = f.type === "Zinc finger" ? `ZnF${/type (\d+)/.exec(description)?.[1] || ++finger}` : f.type === "Transmembrane" ? "TM" :
      ["Signal", "Coiled coil", "Disulfide bond"].includes(f.type) ? f.type : ligand ? `Binds ${proteinLigandName(ligand)}` : description || f.type;
    const short = name.length > 40 ? name.split(";")[0].length <= 40 ? name.split(";")[0] : name.slice(0, 38) + "…" : name;
    const label = [f.ligand?.label && `site ${f.ligand.label}`, f.ligand?.note].filter(Boolean).join(", ");
    return { start, end, name: short, main: proteinMainFeatureTypes.has(f.type), color: f.type === "Compositional bias" && proteinChargeColors[proteinCharge(description)] || proteinFeatureColor(f.type),
      full: ligand ? `Binding site for ${ligand}${label ? ` (${label})` : ""}` : description && description !== f.type ? `${description} (${f.type.toLowerCase()})` : f.type,
      meaning: ligand ? `These amino acids touch ${ligand} when it is attached to the protein.` : description === "Disordered" ? "Predicted to have no fixed 3D shape." :
        proteinFeatureMeanings[f.type] || "" };
  }).filter(f => Number.isFinite(f.start) && Number.isFinite(f.end) && f.start >= 1 && f.end >= f.start);
}
const proteinFeatureBlocks = record => proteinFeatureList(record).filter(f => f.main).map(f => ({ ...f, start: f.start - 1,
  detail: `${f.full} · residues ${f.start}–${f.end} · UniProt ${record.primaryAccession}` }));
function referenceProteinDiagram(record, length) {
  const diagram = proteinDiagram();
  diagram.set({ length, domains: proteinFeatureBlocks(record), description: `UniProt ${record.primaryAccession} reference protein, ${length} residues` });
  return diagram.element;
}
// Native blocks end on exact codon thirds, so neighbors sharing a split codon still abut.
// Each exon keeps one shade in every protein. Shades alternate along the reference;
// an exon the reference lacks takes the opposite shade of the exon before it.
function proteinExonShades(gene, reference) {
  const session = proteinDiagramSession(gene), key = reference?.[4] || "";
  if (session.shades?.key === key) return session.shades.byName;
  const combined = displayedGeneIntervals(geneExonModel(gene[0], gene[5], state.featuresByChr.get(gene[0]) || [])).blocks;
  const coding = id => new Set((id ? transcriptFeatures(gene[0], id) : []).filter(f => f[0] === "c")
    .map(f => combined.find(item => item.start <= f[1] && item.end >= f[2])?.id).filter(Boolean));
  const used = coding(reference?.[4]), byName = new Map();
  const ordered = [...combined].sort((a, b) => gene[3] === "-" ? b.start - a.start : a.start - b.start).map(item => item.id);
  ordered.filter(id => used.has(id)).forEach((id, index) => byName.set(id, index % 2));
  let previous = 1;
  for (const id of ordered) { if (!byName.has(id)) byName.set(id, 1 - previous); previous = byName.get(id); }
  session.shades = { key, byName };
  return byName;
}
function proteinCodingExonBlocks(gene, transcript, sequenceLength, shades) {
  if (!transcript) return [];
  const combined = displayedGeneIntervals(geneExonModel(gene[0], gene[5], state.featuresByChr.get(gene[0]) || [])).blocks;
  const cds = cdsCoordinateMap(transcript[4], transcript[7], transcriptFeatures(gene[0], transcript[4]));
  const annotated = transcriptFeatures(gene[0], transcript[4]).filter(feature => feature[0] === "e");
  return cds.blocks.filter(block => block.feature[0] === "c").flatMap(block => {
    const start = block.offset / 3, end = Math.min(sequenceLength, (block.offset + block.length) / 3);
    const exon = combined.find(item => item.start <= block.feature[1] && item.end >= block.feature[2]);
    if (end <= start || !exon) return [];
    return [{ name: exon.id, color: shades.get(exon.id) ? "#8995a1" : "#dde2e6", start, end,
      navigate() {
        const [, from, to] = annotated.find(feature => feature[1] <= block.feature[1] && feature[2] >= block.feature[2]) || block.feature;
        showExonInMap(gene, { start: from, end: to, name: exon.id }, transcript[4]);
      },
      detail: `${exon.id} · ${transcript[4]} · chr${gene[0]}:${(block.feature[1] + 1).toLocaleString()}–${block.feature[2].toLocaleString()} · ${block.length} coding bases · residues ${Math.floor(start) + 1}–${Math.ceil(end)}` }];
  });
}
function excludedCodingExons(gene, reference, isoform) {
  if (!reference || !isoform || reference[4] === isoform[4]) return [];
  const refFeatures = transcriptFeatures(gene[0], reference[4]);
  const isoExons = transcriptFeatures(gene[0], isoform[4]).filter(feature => feature[0] === "e");
  if (!isoExons.length) return [];
  const blocks = displayedGeneIntervals(geneExonModel(gene[0], gene[5], state.featuresByChr.get(gene[0]) || [])).blocks;
  const cds = cdsCoordinateMap(reference[4], reference[7], refFeatures);
  const refExons = refFeatures.filter(feature => feature[0] === "e")
    .sort((a, b) => (reference[7] === "-" ? -1 : 1) * (a[1] - b[1]));
  const groups = [];
  let current;
  for (const exon of refExons) {
    const coding = cds.blocks.filter(({ feature }) => feature[0] === "c" && exon[1] <= feature[1] && exon[2] >= feature[2]);
    const unified = blocks.find(block => block.start <= exon[1] && block.end >= exon[2]);
    // Shared exonic bases indicate boundary changes or altered coding status.
    if (!coding.length || !unified || isoExons.some(other => other[1] < exon[2] && other[2] > exon[1])) {
      current = null;
      continue;
    }
    const previous = current?.at(-1);
    if (!previous || Number(unified.id.slice(1)) !== Number(previous.name.slice(1)) + 1) {
      current = []; groups.push(current);
    }
    current.push({ name: unified.id, start: exon[1], end: exon[2], coding,
      first: Math.floor(coding[0].offset / 3), last: Math.ceil((coding.at(-1).offset + coding.at(-1).length) / 3) });
  }
  return groups.map(exons => ({
    name: exons.length === 1 ? exons[0].name : `${exons[0].name}–${exons.at(-1).name}`, exons,
    first: exons[0].first, last: exons.at(-1).last, reference: reference[4], isoform: isoform[4],
  }));
}
function showIntervalInMap(gene, start, end) {
  const chr = state.data.chromosomes.find(chromosome => chromosome.name === gene[0]);
  if (!chr) return false;
  hideProteinTip();
  const center = (start + end) / 2, scale = Math.min(MAX_BASE_PIXELS, canvas.clientWidth / (1.4 * (end - start)));
  cancelCameraAnimation();
  if (geneDrawerEl.classList.contains("maximized")) setDrawerMaximized(false);
  if (state.focus?.name !== chr.name) focusAt(chr, center, undefined, 1, false);
  const view = state.view;
  view.setOrientationLock(0);
  if (!state.locked) state.geneNavigationOrientation = true;
  view.setZoomLevel(Math.max(1, view.zoomLevel * scale / view.scale));
  view.centerOn({ x: center, y: 0 }).constrainToAxis(chr.length);
  state.zoom = view.zoomLevel; syncViewpointFromCamera(); scheduleDraw();
  return true;
}
function showExonInMap(gene, { start, end, name }, transcriptId) {
  const session = proteinDiagramSession(gene); session.picked = null; session.showPicked?.();
  if (showIntervalInMap(gene, start, end)) activateFeature(["e", start, end, gene[5], transcriptId, name, "exon", gene[3]]);
}
function excludedExonMarkers(gene, excluded) {
  return excluded.map(group => {
    // The caret marks the splice seam: every coding base retained before the exon.
    const position = cdsCoordinateMap(group.isoform, gene[3], transcriptFeatures(gene[0], group.isoform)).blocks
      .filter(({ feature }) => feature[0] === "c" && (gene[3] === "-" ? feature[1] >= group.exons[0].end : feature[2] <= group.exons[0].start))
      .reduce((sum, block) => sum + block.length, 0) / 3;
    const detail = group.exons.map(exon => `${exon.name} chr${gene[0]}:${(exon.start + 1).toLocaleString()}–${exon.end.toLocaleString()} · ${exon.coding.reduce((sum, block) => sum + block.length, 0)} coding bases (reference aa ${exon.first + 1}–${exon.last})`).join(" · ");
    return {
      name: group.name, position, spans: group.exons.flatMap(exon => exon.coding).map(block => ({ start: block.offset / 3, end: (block.offset + block.length) / 3 })), residues: Math.max(1, Math.round(group.exons.flatMap(exon => exon.coding).reduce((sum, block) => sum + block.length, 0) / 3)),
      detail: `${group.name} excluded · In ${group.isoform} relative to ${group.reference} · ${detail}`,
      navigate: () => showExonInMap(gene, group.exons[0], group.reference),
    };
  });
}
const proteinDifferenceColors = { added: "#2fd6b5", missing: "#ee7a6d", frame: "#e8b93f" };
// Finds a peptide in the gene's own DNA, on the coding strand, allowing two variant residues.
async function locatePeptide(gene, peptide, accept) {
  if (!state.sequenceReader || gene[2] - gene[1] > 2_500_000) return null;
  const dna = await drawerRequest(`gene-dna:${gene[0]}:${gene[1]}-${gene[2]}`, () => fetchTranscriptRange(gene[0], gene[1], gene[2]));
  const minus = gene[3] === "-", coding = minus ? reverseComplement(dna) : dna, half = peptide.length >> 1;
  for (let frame = 0; frame < 3; frame++) {
    const protein = translateDNA(coding.slice(frame));
    for (const [seed, shift] of [[peptide.slice(0, half), 0], [peptide.slice(half), half]]) for (let at = protein.indexOf(seed); at >= 0; at = protein.indexOf(seed, at + 1)) {
      const from = at - shift;
      if (from < 0 || [...peptide].filter((amino, i) => protein[from + i] !== amino).length > 2) continue;
      const offset = frame + from * 3, end = offset + peptide.length * 3;
      const span = minus ? { start: gene[2] - end, end: gene[2] - offset } : { start: gene[1] + offset, end: gene[1] + end };
      if (accept(span)) return { ...span, acceptor: [0, 1, 2].some(shift => coding.slice(offset - shift - 2, offset - shift) === "AG"), stop: protein[from + peptide.length] === "*" };
    }
  }
  return null;
}
// A reviewed isoform without an annotated transcript still shares exons with the reference.
function inferredExonBlocks(gene, context, aligned, shades) {
  const reference = proteinCodingExonBlocks(gene, context.transcript, context.local.length, shades);
  return reference.flatMap(exon => {
    const [from, to] = proteinPartRange(exon), mapped = aligned.slice(from, to).filter(value => value >= 0);
    return mapped.length ? [{ ...exon, start: mapped[0], end: mapped.at(-1) + 1, detail: `${exon.detail.split(" · ").slice(0, 3).join(" · ")} · Inferred: this isoform shares ${mapped.length} aa with the exon` }] : [];
  });
}
async function addUnannotatedExons(gene, context, row, differences, model) {
  const plus = gene[3] !== "-", blocks = cdsCoordinateMap(context.transcript[4], context.transcript[7], transcriptFeatures(gene[0], context.transcript[4])).blocks.filter(block => block.feature[0] === "c");
  for (const change of differences) {
    const peptide = model.sequence.slice(change.isoStart, change.isoEnd);
    if (peptide.length < 8) continue;
    const before = blocks.findLast(block => block.offset < change.refStart * 3), after = blocks.find(block => block.offset >= change.refEnd * 3);
    const accept = span => plus ? (!before || span.start >= before.feature[1]) && (!after || span.end <= after.feature[2]) :
      (!before || span.end <= before.feature[2]) && (!after || span.start >= after.feature[1]);
    const found = await locatePeptide(gene, peptide, accept).catch(() => null);
    if (!found || !row.isConnected) continue;
    model.exons = [...model.exons, { name: "New exon", unannotated: true, color: "#f3e3b3", start: change.isoStart, end: change.isoEnd,
      detail: `Exon missing from this annotation · chr${gene[0]}:${(found.start + 1).toLocaleString()}–${found.end.toLocaleString()} · found by matching these ${peptide.length} aa to the gene's DNA${found.acceptor ? " · starts at an AG splice site" : ""}${found.stop ? " · ends at a stop codon" : ""}`,
      meaning: "RefSeq on T2T has no transcript with this exon. UniProt's sequence shows that it exists.",
      navigate() { if (!showIntervalInMap(gene, found.start, found.end)) return; state.selectedFeature = null;
        state.sequenceSelection = { chr: gene[0], assembly: state.data.assembly, strand: gene[3], start: found.start, end: found.end, kind: "dna" }; showSequenceActions(); } }].sort((a, b) => a.start - b.start);
    row.note = "Exon map inferred; includes an exon missing from this annotation";
    row.change.textContent = row.change.textContent.replace("Exon map inferred from shared sequence", row.note);
    row.diagram.set(model);
  }
}
function projectProteinArchitecture(gene, records, pane) {
  const { rows, session } = pane;
  if (!rows.size) return;
  const contexts = records.filter(record => record.sequence?.value).map(record => {
    const [local, referenceRow] = [...rows].find(([sequence]) => { const info = session.official.get(sequence); return info?.rank === 0 && info.base === record.primaryAccession; }) || [];
    const members = referenceRow?.proteinMembers || [];
    // Removed residues are quoted from this genome's own reference translation when it has one.
    return { record, reference: record.sequence.value, local: local || record.sequence.value, row: referenceRow, label: records.length > 1 ? reviewedProteinLabel(record) : "reference",
      transcript: members.find(tx => tx[4] === defaultTranscriptId(gene)) || members[0], annotated: proteinFeatureList(record).filter(f => f.end <= record.sequence.value.length) };
  });
  if (!contexts.length) return;
  // One reference sets the exon shades for every protein of the gene.
  const shades = proteinExonShades(gene, (contexts.find(context => context.transcript?.[4] === defaultTranscriptId(gene)) || contexts.find(context => context.transcript))?.transcript || { 4: defaultTranscriptId(gene) });
  const matches = result => result.error ? -1 : result.operations.filter(op => op.type === "match").length;
  for (const [sequence, row] of rows) (async () => {
    // A gene can encode unrelated proteins, so each isoform is compared with its closest reference.
    const base = session.official.get(sequence)?.base, own = contexts.find(context => context.record.primaryAccession === base);
    const candidates = await Promise.all((own ? [own] : contexts).map(async context => ({ context, result: await alignProteins(context.reference, sequence) })));
    const { context, result } = candidates.reduce((best, item) => matches(item.result) > matches(best.result) ? item : best);
    if (!row.isConnected) return;
    if (result.error) { row.change.textContent = [result.error, row.note].filter(Boolean).join(" · "); return; }
    const { record, reference, annotated, local: referenceLocal, row: referenceRow, transcript: referenceTranscript } = context;
    const removedPart = (start, end) => ({ start, end, part: referenceLocal.slice(start, end), sequence: referenceLocal, transcript: referenceTranscript,
      accession: referenceRow?.accession || record.primaryAccession });
    const transcript = row.proteinDiagramTranscript, length = sequence.length, domains = [], features = [], changes = [];
    const differences = proteinChanges(result.operations, reference, sequence);
    // Taken from the grouped changes, so chance matches inside a replaced stretch carry no annotation.
    const aligned = residueMap(differences, reference.length);
    for (const f of annotated) {
      const size = f.end - f.start + 1, pairs = [];
      for (let i = f.start - 1; i < f.end; i++) if (aligned[i] >= 0) pairs.push([i, aligned[i]]);
      if (pairs.length < Math.min(size, Math.max(3, size * .05))) continue;
      const start = pairs[0][1], end = pairs.at(-1)[1] + 1, inserted = end - start - pairs.length;
      const before = pairs[0][0] - f.start + 1, after = f.end - pairs.at(-1)[0] - 1, seams = [];
      for (let i = 1; i < pairs.length; i++) if (pairs[i][0] - pairs[i - 1][0] > 2) seams.push({ at: pairs[i][1], size: pairs[i][0] - pairs[i - 1][0] - 1 });
      const cut = { start: before > 1, end: after > 1, seams: seams.map(seam => seam.at) };
      const missing = [before > 1 && `first ${before} aa cut off`, ...seams.map(seam => `${seam.size} aa missing inside`), after > 1 && `last ${after} aa cut off`].filter(Boolean);
      (f.main ? domains : features).push({ meaning: f.meaning, name: f.name, color: f.color, start, end, ...(missing.length ? { cut } : {}), status: inserted > 1 ? "partial" : "",
        detail: `${f.full}${missing.length ? ` · Incomplete: ${missing.join(", ")}` : ""} · residues ${start + 1}–${end} · reference ${f.start}–${f.end} · ${pairs.length}/${size} residues aligned${inserted > 1 ? ` · interrupted by ${inserted} inserted aa` : ""} · UniProt ${record.primaryAccession}` });
    }
    const markers = excludedExonMarkers(gene, excludedCodingExons(gene, referenceTranscript, transcript));
    for (const marker of markers) {
      const from = proteinPartRange(marker.spans[0])[0], to = Math.min(referenceLocal.length, proteinPartRange(marker.spans.at(-1))[1]);
      if (to > from) { marker.removed = { ...removedPart(from, to), navigate: marker.navigate }; marker.residues = to - from; }
    }
    const inferred = !row.proteinMembers.length && referenceTranscript;
    if (inferred) row.note = "Exon map inferred from shared sequence";
    const exons = inferred ? inferredExonBlocks(gene, context, aligned, shades) : proteinCodingExonBlocks(gene, transcript, length, shades);
    // Exons absent from the reference are whole inclusions, however the alignment splits them.
    const included = excludedCodingExons(gene, transcript, referenceTranscript).map(group => {
      const names = new Set(group.exons.map(exon => exon.name)), blocks = exons.filter(exon => names.has(exon.name));
      const start = blocks[0].start, end = blocks.at(-1).end, count = Math.max(1, Math.round(end - start));
      return { start, end, color: proteinDifferenceColors.added, name: `+${count} aa inserted`,
        detail: `Inserted relative to the reference · ${group.exons.map(exon => `${exon.name} chr${gene[0]}:${(exon.start + 1).toLocaleString()}–${exon.end.toLocaleString()}`).join(", ")} · about ${count} aa` };
    });
    changes.push(...included);
    const processing = compareProteinTranscriptStructure(gene, referenceTranscript, transcript);
    const frames = (processing?.frameDifferences || []).filter(region => region.isoStart < length);
    const totals = { insertion: 0, deletion: 0 }, replaced = [];
    for (const { type } of result.operations) if (type in totals) totals[type]++;
    for (const change of differences) {
      const near = (start, end) => change.isoStart < end + 8 && change.isoEnd > start - 8;
      // Exon and frame marks already explain neighboring residue differences.
      if (included.some(item => near(item.start, item.end)) || frames.some(region => near(region.isoStart, region.isoEnd)) ||
          change.type !== "insertion" && markers.some(marker => near(marker.position, marker.position))) continue;
      const lost = change.refEnd - change.refStart, gained = change.isoEnd - change.isoStart, added = change.type === "insertion";
      const name = added ? `+${gained} aa inserted` : gained ? `${lost} aa replaced by ${gained}` : `−${lost} aa`;
      if (lost && gained) replaced.push(name);
      changes.push({ start: change.isoStart, end: change.isoEnd, name, color: proteinDifferenceColors[added ? "added" : "missing"],
        ...(added ? {} : { removed: { ...removedPart(change.refStart, change.refEnd), replacement: sequence.slice(change.isoStart, change.isoEnd) } }),
        detail: `${added ? `${gained} aa inserted relative to the reference` : gained ? `${lost} reference aa replaced by ${gained} different aa` : `${lost} aa missing relative to the reference`} · ${gained ? `residues ${change.isoStart + 1}–${change.isoEnd}` : `between residues ${change.isoStart} and ${change.isoStart + 1}`}${lost ? ` · reference ${change.refStart + 1}–${change.refEnd}` : ""}` });
    }
    for (const region of frames) changes.push({ color: proteinDifferenceColors.frame, name: "Different frame",
      start: region.isoStart, end: Math.min(length, region.isoEnd),
      detail: `Shared genomic sequence read in another frame · residues ${region.isoStart + 1}–${region.isoEnd}, reference residues ${region.refStart + 1}–${region.refEnd}` });
    const model = { sequence, length, domains, features, changes, exons, markers, description: `Domains and coding exons, ${length} residues` };
    row.diagram.set(model);
    const counts = [totals.insertion && `+${totals.insertion} aa`, totals.deletion && `−${totals.deletion} aa`].filter(Boolean).join(" / ");
    row.change.textContent = [markers.length && `${markers.map(marker => `${marker.name} (−${marker.residues} aa)`).join(", ")} excluded`, ...replaced, counts && `${counts} vs ${context.label}`, row.note].filter(Boolean).join(" · ");
    row.projected = true;
    row.change.title = [row.noteDetail, counts && "Residue differences come from global sequence alignment.",
      processing && processing.referenceId !== processing.isoformId && `${processing.isoformId} versus ${processing.referenceId}: ${processing.referenceOnly} reference-only and ${processing.isoformOnly} isoform-only annotated exon intervals.`].filter(Boolean).join(" ");
    if (inferred) await addUnannotatedExons(gene, context, row, differences, model);
  })();
}
const proteinBatches = new Map();
const proteinSequenceCatalog = new Map();
const proteinRenderTimers = new Map();
// The Isoforms tab names transcripts after the proteins that the Protein tab lists.
const usesProteins = tab => tab === "protein" || tab === "isoforms";
function scheduleProteinPaneRender(gene) {
  const key = `${gene[0]}:${gene[5]}`;
  if (proteinRenderTimers.has(key)) return;
  proteinRenderTimers.set(key, setTimeout(() => {
    proteinRenderTimers.delete(key);
    if (!state.drawerOpen || state.drawerGene?.[5] !== gene[5] || !usesProteins(state.drawerTab)) return;
    if (geneDrawerContent.querySelector("[data-protein-detail] :active")) { scheduleProteinPaneRender(gene); return; }
    const transcripts = (state.featuresByChr.get(gene[0]) || []).filter(feature => feature[0] === "t" && feature[3] === gene[5]);
    renderProteinPane(gene, listedTranscripts(transcripts));
  }, 250));
}
function startProteinBatch(gene, coding) {
  const key = `${gene[0]}:${gene[5]}`;
  if (proteinBatches.has(key)) return;
  const known = proteinSequenceCatalog.get(key);
  const remaining = coding.filter(tx => !known?.has(tx[4]) && !state.transcriptCache.has(tx[4]) && !state.transcriptLoading.has(tx[4]) && !transcriptLoadErrors.has(tx[4]));
  if (!remaining.length) return;
  const work = async () => {
    while (remaining.length && state.drawerOpen && state.drawerGene?.[5] === gene[5] && usesProteins(state.drawerTab)) {
      const tx = remaining.shift();
      await loadTranscriptData(gene, tx);
      scheduleProteinPaneRender(gene);
    }
  };
  const task = work().finally(() => proteinBatches.delete(key));
  proteinBatches.set(key, task);
}
// A part chosen in the drawer becomes the ordinary protein selection, so Copy and the map agree.
function proteinSelectionTrack(gene, transcript, sequence) {
  const assembled = transcript && state.transcriptCache.get(transcript[4]);
  return assembled?.protein?.replace(/\*$/, "") === sequence ? { transcript, assembled, map: assembled.cdsMap, chr: gene[0] } : null;
}
function selectProteinRange(gene, transcript, sequence, picked) {
  if (!picked) { clearMolecularSelection(); scheduleDraw(); return; }
  const track = state.focus?.name === gene[0] && proteinSelectionTrack(gene, transcript, sequence);
  const selection = track && makeProteinSelection(track, picked.start, picked.end - 1);
  if (selection) commitSelectionMembers([proteinMember(selection)]);
  else clearMolecularSelection();
}
const transcriptIsoformTitle = (session, id) => { const name = session.names?.get(id); return name ? `${name.label} · ${id}` : id; };
function refreshIsoformNames() {
  geneDrawerContent.querySelector("[data-inclusion-matrix]")?.refreshNames?.();
  geneDrawerContent.querySelector("[data-splice-graph]")?.refresh?.();
  if (isoformTrack.shown) scheduleDraw();
}
// Noncoding transcripts have no protein to share, so each has its own number: default first, then curated, then predicted.
function nameNoncodingIsoforms(gene, transcripts, names) {
  const first = defaultTranscriptId(gene), rows = sortedTranscriptRows(new Map(transcripts.map(tx => [tx[4], tx]))).map(([, tx]) => tx)
    .filter(tx => !isEnsembl(tx[4]) && !(transcriptFeatures(gene[0], tx[4]) || []).some(feature => feature[0] === "c")).sort((a, b) => (b[4] === first) - (a[4] === first) || /^XR_/.test(a[4]) - /^XR_/.test(b[4]));
  for (const [index, tx] of rows.entries()) names.set(tx[4], { label: `Noncoding ${index + 1}`, sequence: "", predicted: /^XR_/.test(tx[4]) });
  for (const tx of transcripts) if (isEnsembl(tx[4])) names.set(tx[4], { ...names.get(tx[4]), label: names.get(tx[4])?.reviewed ? `${names.get(tx[4]).reviewed} (Ensembl)` : ensemblLabel(tx[4]), sequence: names.get(tx[4])?.sequence || "", shared: 1 });
  return names;
}
const isPredicted = transcript => /^XM_/.test(transcript[4]);
// With `host`, only the names are worked out, for a gene whose drawer is not open.
function renderProteinPane(gene, transcripts, host = null) {
  const target = host || geneDrawerContent.querySelector("[data-protein-detail]");
  if (!target) return;
  const coding = transcripts.filter(tx => (transcriptFeatures(gene[0], tx[4]) || []).some(feature => feature[0] === "c"));
  const known = proteinSequenceCatalog.get(`${gene[0]}:${gene[5]}`) || new Map();
  const sequenceOf = tx => known.get(tx[4]) || state.transcriptCache.get(tx[4])?.protein?.replace(/\*$/, "");
  const groups = new Map(), pending = [], failed = [];
  for (const tx of coding) {
    const sequence = sequenceOf(tx);
    if (!sequence) { (transcriptLoadErrors.has(tx[4]) ? failed : pending).push(tx); continue; }
    if (!groups.has(sequence)) groups.set(sequence, []);
    groups.get(sequence).push(tx);
  }
  if (!coding.length) {
    target.textContent = "No annotated coding transcripts.";
    proteinDiagramSession(gene).names = nameNoncodingIsoforms(gene, transcripts, new Map());
    refreshIsoformNames(); return;
  }

  const scroller = target.closest(".gene-drawer-scroll"), scrollTop = scroller?.scrollTop;
  const session = proteinDiagramSession(gene), rows = new Map();
  const toolbar = document.createElement("div"); toolbar.className = "protein-toolbar";
  const selectAll = document.createElement("label"), all = document.createElement("input");
  all.type = "checkbox"; selectAll.append(all, "Select all");
  const status = document.createElement("small");
  // Several transcripts can encode one protein, and UniProt can add isoforms without a transcript.
  const showCount = () => status.textContent = `${rows.size} protein${rows.size === 1 ? "" : "s"} · ${coding.length} coding transcript${coding.length === 1 ? "" : "s"}${pending.length ? ` · loading ${coding.length - pending.length}/${coding.length}` : ""}${failed.length ? ` · ${failed.length} unavailable` : ""}`;
  status.title = `${coding.length} coding accessions in RefSeq on T2T-CHM13v2.0. XM_ accessions are predicted.${failed.length ? ` Unavailable: ${failed.map(tx => `${tx[4]} (${transcriptLoadErrors.get(tx[4])})`).join(", ")}` : ""}`;
  const add = document.createElement("button"); add.type = "button"; add.className = "tool protein-add";
  const list = document.createElement("div"); list.className = "protein-list";
  const source = document.createElement("small"); source.className = "protein-source"; source.textContent = "Loading UniProt domains…";
  const pane = { session, rows, source, arrange, headless: Boolean(host) };
  // The maximized drawer covers the main toolbar, so the basket also opens from here.
  const open = document.createElement("button"); open.type = "button"; open.className = "protein-icon"; open.dataset.basketOpen = "";
  open.title = "Open sequence basket"; open.onclick = () => toggleBasket(basketPanel.hidden);
  const key = document.createElement("small"); key.className = "protein-key";
  key.innerHTML = [["Inserted", "added"], ["Missing or excluded", "missing"], ["Different frame", "frame"]]
    .map(([label, kind]) => `<i style="background:${proteinDifferenceColors[kind]}"></i>${label}`).join("");
  toolbar.append(selectAll, status, key, add, open);

  function updateSelection() {
    const boxes = [...rows.values()].map(row => row.checkbox), count = boxes.filter(box => box.checked).length;
    all.checked = count > 0 && count === boxes.length; all.indeterminate = count > 0 && count < boxes.length;
    add.disabled = !count; add.innerHTML = `${proteinIcon("basket")}Add selected${count ? ` (${count})` : ""}`;
  }
  const predictedHeading = document.createElement("div"); predictedHeading.className = "protein-heading"; predictedHeading.textContent = "Computationally predicted isoforms";
  predictedHeading.title = "RefSeq model transcripts (XM_) and proteins (XP_), predicted by NCBI's annotation pipeline. No UniProt entry is linked to them here.";
  // One row per distinct protein. Transcripts that differ only outside the coding sequence share it.
  function addRow(sequence, members) {
    const row = document.createElement("div"); row.className = "protein-entry";
    // Curated accessions lead; XM_ and XP_ records are predictions.
    const first = defaultTranscriptId(gene);
    members = members.toSorted((a, b) => isEnsembl(a[4]) - isEnsembl(b[4]) || isPredicted(a) - isPredicted(b) || (b[4] === first) - (a[4] === first));
    row.proteinMembers = members;
    row.proteinDiagramTranscript = members.find(tx => tx[4] === state.selectedTranscript) || members[0];
    row.classList.toggle("current", members.some(tx => tx[4] === state.selectedTranscript));
    const refseq = [...members.map(tx => transcriptRecordFor(gene, tx[4])?.proteinAccession), ...members.map(tx => tx[4])].filter(Boolean);
    const head = document.createElement("div"); head.className = "protein-entry-head";
    const checkbox = row.checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = session.checked.has(sequence);
    checkbox.onchange = () => { session.checked[checkbox.checked ? "add" : "delete"](sequence); updateSelection(); };
    const title = document.createElement("strong"); row.change = document.createElement("small"); row.change.className = "protein-change";
    const accession = document.createElement("small"); accession.className = "protein-entry-accession";
    const shared = document.createElement("button"); shared.type = "button"; shared.className = "protein-shared"; shared.hidden = members.length < 2;
    shared.textContent = `${members.length} transcripts`; shared.title = `${members.map(tx => tx[4]).join(", ")} all encode exactly this protein. Click to list them.`;
    shared.onclick = () => expand.click();
    row.item = () => ({ gene: gene[4], geneId: gene[5], chromosome: gene[0], name: row.name, sequence, accessions: [...new Set([row.accession, ...refseq])] });
    row.rename = (name, id) => {
      row.name = name; row.accession = id || refseq[0];
      title.textContent = `${name} · ${sequence.length} aa`;
      const official = session.official.get(sequence);
      row.note = official?.near ? `${official.variants.length} aa differ${official.variants.length === 1 ? "s" : ""} from ${official.near}` :
        members.length ? "" : "No matching transcript in this annotation, so no exon map";
      row.noteDetail = official?.near ? `T2T-CHM13 variants versus UniProt ${official.near}: ${official.variants.join(", ")}. The sequence shown and copied is the T2T translation.` : "";
      if (!row.projected) { row.change.textContent = row.note; row.change.title = row.noteDetail; }
      title.title = official ? "Name from UniProt" : row.predicted ? predictedHeading.title : "Genome Atlas numbering, not an official isoform name";
      accession.textContent = row.accession; accession.title = [...new Set([row.accession, ...refseq])].join(", ");
      checkbox.ariaLabel = `Select ${name}, ${row.accession}`;
    };
    const detail = document.createElement("div"); detail.className = "protein-entry-detail";
    const expand = proteinIconButton("expand", "Show sequence and transcripts", () => {
      session.expanded[session.expanded.has(sequence) ? "delete" : "add"](sequence); showDetail();
    });
    function showDetail() {
      const open = session.expanded.has(sequence);
      detail.hidden = !open; expand.setAttribute("aria-expanded", String(open));
      if (!open || detail.childElementCount) return;
      const pre = document.createElement("pre"); pre.className = "seq-preview"; pre.textContent = sequence;
      const links = document.createElement("div"); links.className = "protein-transcripts";
      links.append(members.length ? "Transcripts: " : "No matching annotated transcript in this reference.");
      for (const tx of members) {
        const select = document.createElement("button"); select.type = "button"; select.dataset.transcript = tx[4]; select.textContent = transcriptIsoformTitle(session, tx[4]); select.title = `Show ${tx[4]} in the genome map`;
        select.onclick = () => { selectGeneTranscript(gene, tx[4]); showGeneContext(gene); draw(); };
        links.append(select, " ");
      }
      detail.append(pre, links);
    }
    head.append(checkbox, title, shared, row.change, accession,
      proteinIconButton("copy", "Copy protein sequence", button => copyProteinText(button, sequence)),
      proteinIconButton("download", "Download FASTA", () => downloadProteinFasta([row.item()], `${gene[4]}_${row.accession}.fasta`)), expand);
    row.diagram = proteinDiagram(session);
    row.diagram.pick = item => {
      const { removed } = item, [start, end] = removed ? [removed.start, removed.end] : proteinPartRange(item), same = session.picked?.sequence === sequence && session.picked.detail === item.detail;
      session.picked = same ? null : { sequence, start, end, detail: item.detail, name: item.name, title: item.detail.split(" · ")[0], removed };
      session.showPicked();
      selectProteinRange(gene, removed ? removed.transcript : row.proteinDiagramTranscript, removed ? removed.sequence : sequence, session.picked);
    };
    row.pick = document.createElement("div"); row.pick.className = "protein-pick"; row.pick.hidden = true;
    row.diagram.set({ sequence, length: sequence.length, exons: proteinCodingExonBlocks(gene, row.proteinDiagramTranscript, sequence.length,
      session.shades?.byName || proteinExonShades(gene, { 4: defaultTranscriptId(gene) })),
      description: `Coding exons, ${sequence.length} residues` });
    row.append(head, row.diagram.element, row.pick, detail); showDetail();
    rows.set(sequence, row);
  }
  function arrange() {
    // This genome carries its own variants. A reviewed isoform is the same protein when one local
    // translation has equal length and at most 1% substitutions; otherwise it is listed by itself.
    if (!pending.length) for (const [sequence, info] of [...session.official]) {
      if (rows.has(sequence) || info.merged) continue;
      let best = null;
      for (const [local, row] of rows) {
        if (local.length !== sequence.length || !row.proteinMembers.length || session.official.has(local)) continue;
        const variants = [];
        for (let i = 0; i < local.length && variants.length <= local.length / 100; i++) if (local[i] !== sequence[i]) variants.push(`${sequence[i]}${i + 1}${local[i]}`);
        if (variants.length <= local.length / 100 && (!best || variants.length < best.variants.length)) best = { local, variants };
      }
      if (best) { info.merged = true; session.official.set(best.local, { name: info.name, short: info.short, owner: info.owner, rank: info.rank, base: info.base, near: info.accession, variants: best.variants }); }
      else addRow(sequence, []);
    }
    const order = new Map([...groups.keys()].map((sequence, index) => [sequence, index]));
    for (const [sequence, row] of rows) row.predicted = !session.official.has(sequence) && row.proteinMembers.length > 0 && row.proteinMembers.every(isPredicted);
    for (const [sequence, row] of rows) row.ensembl = !session.official.has(sequence) && row.proteinMembers.length > 0 && row.proteinMembers.every(tx => isEnsembl(tx[4]));
    const rank = ([sequence, row]) => session.official.get(sequence)?.rank ?? 1000 + (row.ensembl ? 2000 : row.predicted ? 1000 : 0) + order.get(sequence);
    let number = session.officialCount, predicted = 0;
    const settled = session.annotated && !pending.length, names = new Map();
    predictedHeading.remove();
    for (const [sequence, row] of [...rows].sort((a, b) => rank(a) - rank(b))) {
      const official = session.official.get(sequence);
      // Local numbers continue after curated ones, and wait until the set is complete.
      row.rename(official?.name || (row.ensembl ? `${ensemblLabel(row.proteinMembers[0][4])}, not in RefSeq` : row.predicted ? `Predicted isoform${settled ? ` ${++predicted}` : ""}` : settled ? `Isoform ${++number}` : "Isoform"), official?.accession);
      // Transcripts of one protein differ only in their untranslated regions and take letters: 1a, 1b.
      row.proteinMembers.filter(tx => !isEnsembl(tx[4]) || row.ensembl).forEach((tx, index, all) => {
        const short = official?.short || row.name.replace("Predicted isoform", "Predicted"), letter = all.length < 2 ? "" : (index >= 26 ? String.fromCharCode(96 + Math.floor(index / 26)) : "") + String.fromCharCode(97 + index % 26);
        names.set(tx[4], { label: short + (letter && !/\d$/.test(short) ? " " : "") + letter, owner: official?.owner || "", sequence, shared: all.length, protein: row.name, accession: row.accession, predicted: isPredicted(tx) });
      });
      if (row.predicted && !predictedHeading.parentNode) list.append(predictedHeading);
      list.append(row);
    }
    const scale = Math.max(1, ...[...rows.keys()].map(sequence => sequence.length));
    if (scale !== session.scale) { session.scale = scale; for (const row of rows.values()) row.diagram.draw(); }
    showCount(); updateSelection();
    for (const [sequence, row] of rows) for (const tx of row.proteinMembers) if (isEnsembl(tx[4])) names.set(tx[4], { ...names.get(tx[4]), sequence, owner: "", protein: row.name, accession: row.accession, reviewed: session.official.has(sequence) && row.proteinMembers.every(member => isEnsembl(member[4])) ? row.name : "" });
    session.names = settled ? nameNoncodingIsoforms(gene, transcripts, names) : null;
    for (const link of list.querySelectorAll("[data-transcript]")) link.textContent = transcriptIsoformTitle(session, link.dataset.transcript);
    refreshIsoformNames();
  }
  session.showPicked = () => {
    for (const [sequence, row] of rows) {
      const picked = session.picked?.sequence === sequence ? session.picked : null;
      if (picked || !row.pick.hidden) row.diagram.draw();
      row.pick.hidden = !picked;
      if (!picked) { row.pick.replaceChildren(); continue; }
      const { removed } = picked, part = removed ? removed.part : sequence.slice(picked.start, picked.end), title = document.createElement("strong"), range = document.createElement("span"), pre = document.createElement("pre");
      title.textContent = picked.title; pre.className = "seq-preview"; pre.textContent = part;
      const count = part.length, where = `${picked.start + 1}–${picked.end}`;
      row.pick.classList.toggle("removed", Boolean(removed));
      range.textContent = removed ? `Removed from ${row.name} · reference residues ${where} · ${count} aa` : `${row.name} · residues ${where} · ${count} aa`;
      const items = removed ? [{ gene: gene[4], accessions: [removed.accession], sequence: part, name: `reference residues ${where} absent from ${row.accession}` }] :
        [{ ...row.item(), name: `${row.name} ${picked.title} residues ${picked.start + 1}-${picked.end}`, sequence: part }];
      const bar = document.createElement("div");
      bar.append(title, range, proteinIconButton("copy", "Copy selected sequence (Ctrl+C)", button => copyProteinText(button, part)),
        proteinIconButton("download", "Download selected sequence as FASTA", () => downloadProteinFasta(items, `${gene[4]}_${removed ? "removed_from_" : ""}${row.accession}_${picked.start + 1}-${picked.end}.fasta`)));
      const source = removed ? removed.transcript : row.proteinMembers.length && row.proteinDiagramTranscript, from = removed ? removed.sequence : sequence;
      if (source) bar.append(proteinIconButton("locate", "Show in the genome map", () => {
        const track = proteinSelectionTrack(gene, source, from), selection = track && makeProteinSelection(track, picked.start, picked.end - 1);
        if (selection && showIntervalInMap(gene, selection.start, selection.end)) selectProteinRange(gene, source, from, picked);
      }));
      bar.append(proteinIconButton("close", "Clear selection", () => { session.picked = null; session.showPicked(); selectProteinRange(gene, null, sequence, null); }));
      row.pick.replaceChildren(bar, pre);
      if (removed?.replacement) {
        const note = document.createElement("span"), other = document.createElement("pre");
        note.textContent = `Replaced in ${row.name} by · ${removed.replacement.length} aa`; other.className = "seq-preview"; other.textContent = removed.replacement;
        row.pick.append(note, other);
      }
    }
  };
  all.onchange = () => {
    for (const [sequence, row] of rows) { row.checkbox.checked = all.checked; session.checked[all.checked ? "add" : "delete"](sequence); }
    updateSelection();
  };
  add.onclick = () => {
    writeBasket(addToBasket(readBasket(), [...rows.values()].filter(row => row.checkbox.checked).map(row => row.item())));
    for (const row of rows.values()) row.checkbox.checked = false;
    session.checked.clear(); updateSelection();
  };
  for (const [sequence, members] of groups) addRow(sequence, members);
  arrange();
  target.replaceChildren(toolbar, list, source);
  if (host) return loadProteinAnnotations(gene, pane);
  hideProteinTip(); session.showPicked(); renderBasket();
  if (scroller) scroller.scrollTop = scrollTop;
  void loadProteinAnnotations(gene, pane);
  startProteinBatch(gene, coding);
}

// A protein only where something is coding: by type, by the catalog, or by the loaded annotation.
const makesProtein = gene => classifyGeneBiotype(gene[6]) === "protein-coding" || Boolean(transcriptCatalogFor(gene)?.transcripts.some(tx => tx.cds > 0)) || (state.featuresByChr.get(gene[0]) || []).some(feature => feature[0] === "c" && feature[3] === gene[5]);
function setDrawerTab(tab) {
  const withProtein = !state.drawerGene || makesProtein(state.drawerGene), proteinTab = geneDrawerEl.querySelector('[data-drawer-tab="protein"]'); if (proteinTab) proteinTab.hidden = !withProtein;
  // Without a Protein tab the overview stands in, and the next gene with one opens it again.
  if (tab === "protein" && !withProtein) { state.proteinTabWaits = true; tab = "overview"; } else if (withProtein && state.proteinTabWaits && tab === "overview") { state.proteinTabWaits = false; tab = "protein"; } else if (withProtein) state.proteinTabWaits = false;
  const valid = ["overview", "isoforms", "protein", "expression", "regulation", "sequence", "nucleus"].includes(tab) ? tab : "overview";
  state.drawerTab = valid; if (valid !== "nucleus") saveAtlasSetting("drawer-tab", valid);
  for (const button of geneDrawerEl.querySelectorAll("[data-drawer-tab]")) { const active = button.dataset.drawerTab === valid; button.classList.toggle("active", active); button.setAttribute("aria-selected", String(active)); }
  for (const pane of geneDrawerContent.querySelectorAll("[data-gene-pane]")) pane.hidden = pane.dataset.genePane !== valid;
  // The nucleus is a view of this gene: its controls take over the drawer, and the model takes over the screen.
  const nucleusPane = document.querySelector("#nucleus-hud");
  if (nucleusPane) {
    const showing = valid === "nucleus";
    nucleusPane.hidden = !showing; geneDrawerContent.hidden = showing;
    if (showing) { if (state.viewMode !== "nucleus") setViewMode("nucleus"); const gene = state.drawerGene || state.selected; if (gene) void flyToGeneInNucleus(gene); }
    else if (state.viewMode === "nucleus") setViewMode("map");
  }
  if (state.drawerOpen && state.drawerGene) {
    const gene = state.drawerGene, features = state.featuresByChr.get(gene[0]) || [];
    const transcripts = features.filter(feature => feature[0] === "t" && feature[3] === gene[5]);
    const listed = listedTranscripts(transcripts);
    if (valid === "isoforms") { renderInclusionMatrix(gene, features, listed); renderProteinPane(gene, listed); }
    if (valid === "overview") renderGeneOverview(gene, features, transcripts);
    if (valid === "expression") void loadGeneExpression(gene);
    if (valid === "regulation") void loadGeneRegulation(gene, listed);
    if (valid === "sequence") renderSequencePane(gene, listed);
    if (valid === "protein") renderProteinPane(gene, listed);
    if (valid === "sequence" || valid === "protein") {
      const selected = transcripts.find(tx => tx[4] === state.selectedTranscript);
      if (selected && !state.transcriptCache.has(selected[4])) loadTranscriptData(gene, selected);
    }
  }
}
function openGeneDrawer(gene) {
  if (!gene) return;
  // Another gene starts with its isoforms closed and the drawer at the reader's own height.
  if (state.drawerGene && state.drawerGene[5] !== gene[5]) closeIsoformTrack(state.drawerGene, true);
  if (atlasSetting("open-tab") !== "last" && (!state.drawerOpen || state.drawerGene?.[5] !== gene[5])) state.drawerTab = atlasSetting("open-tab");
  saveAtlasSetting("last-gene", gene[5]);
  state.drawerGene = gene; state.drawerOpen = true;
  const height = state.drawerHeight || Math.round(innerHeight * .3);
  state.drawerHeight = height;
  document.documentElement.style.setProperty("--gene-drawer-height", `${state.drawerHeight}px`);
  document.body.classList.add("gene-drawer-open"); geneDrawerEl.classList.add("open"); geneDrawerEl.setAttribute("aria-hidden", "false");
  if (state.view) state.view.setViewport(canvas.clientWidth, canvas.clientHeight);
  showGeneContext(gene); draw();
  prepareRegulation(gene);
  // Once the reader stays with a gene, isoforms that only Ensembl has are looked up.
  setTimeout(() => { if (state.drawerOpen && state.drawerGene === gene) { void addEnsemblIsoforms(gene).catch(() => {}); } }, 1500);
}
function openGeneArchitecture(gene) {
  if (!gene) return;
  state.selected = gene; state.selectedFeature = null; state.selectedTranscript = defaultTranscriptId(gene); state.userSelectedTranscript = false;
  state.sequenceSelection = { chr: gene[0], start: gene[1], end: gene[2], kind: "gene-span", geneId: gene[5] }; state.activeEndpoint = null;
  openGeneDrawer(gene);
  destinationFor(gene, "transcripts");
}
function setDrawerMaximized(maximized) {
  geneDrawerEl.classList.toggle("maximized", maximized);
  const button = geneDrawerEl.querySelector("#gene-drawer-maximize");
  button.textContent = maximized ? "▣" : "□";
  button.title = button.ariaLabel = maximized ? "Restore gene information" : "Maximize gene information";
}
function closeGeneDrawer() {
  if (!state.drawerOpen) return;
  setDrawerMaximized(false);
  state.drawerOpen = false; document.body.classList.remove("gene-drawer-open"); geneDrawerEl.classList.remove("open"); geneDrawerEl.setAttribute("aria-hidden", "true");
  state.drawerHeight = state.isoformDrawerHeight || geneDrawerEl.getBoundingClientRect().height || state.drawerHeight; state.isoformDrawerHeight = null; saveAtlasSetting("drawer-height", state.drawerHeight);
  if (state.view) state.view.setViewport(canvas.clientWidth, canvas.clientHeight);
  draw();
}
geneDrawerEl.querySelector("#gene-drawer-maximize").addEventListener("click", event => { event.stopPropagation(); setDrawerMaximized(!geneDrawerEl.classList.contains("maximized")); });
geneDrawerEl.querySelector("#gene-drawer-close").addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); closeGeneDrawer(); });
geneDrawerEl.querySelectorAll("[data-drawer-tab]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); setDrawerTab(button.dataset.drawerTab); }));
const drawerResize = geneDrawerEl.querySelector("#gene-drawer-resize"); let drawerResizeState = null;
drawerResize.addEventListener("pointerdown", event => { if (!state.drawerOpen) return; event.preventDefault(); event.stopPropagation(); drawerResizeState = { y: event.clientY, height: geneDrawerEl.getBoundingClientRect().height }; drawerResize.setPointerCapture(event.pointerId); });
drawerResize.addEventListener("pointermove", event => {
  if (!drawerResizeState) return;
  const top = geneDrawerEl.getBoundingClientRect().top;
  const max = Math.max(0, Math.min(innerHeight * (compactLayout.matches ? .65 : .7), innerHeight - top - (state.trackPanelOpen ? state.trackPanelHeight : 0) - 90));
  state.isoformDrawerHeight = null;
  state.drawerHeight = clamp(drawerResizeState.height + event.clientY - drawerResizeState.y, Math.min(100, max), max);
  document.documentElement.style.setProperty("--gene-drawer-height", `${state.drawerHeight}px`);
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  drawerResize.addEventListener(type, () => {
    if (!drawerResizeState) return;
    drawerResizeState = null;
    saveAtlasSetting("drawer-height", state.drawerHeight);
  });
}

let spliceGraphObservers = [];
const spliceRowHeight = 46, spliceHeaderHeight = 44;
// Draws only while on screen. The height is reserved, so a redraw never moves the scroll position.
function setupSpliceGraph(gene, transcripts, container) {
  for (const observer of spliceGraphObservers) observer.disconnect();
  let visible = false, dirty = true, width = 0;
  const update = () => { if (visible && dirty && container.clientWidth) { dirty = false; width = container.clientWidth; renderSpliceGraph(gene, container); } };
  container.style.minHeight = `${transcripts.length * spliceRowHeight + spliceHeaderHeight + 24}px`;
  container.refresh = () => { dirty = true; update(); };
  const appear = new IntersectionObserver(entries => { visible = entries.at(-1).isIntersecting; update(); }), resize = new ResizeObserver(() => { if (container.clientWidth !== width) container.refresh(); });
  appear.observe(container); resize.observe(container); spliceGraphObservers = [appear, resize];
  const scale = container.closest(".splice-compare").querySelector("[data-splice-scale]");
  const label = () => { scale.textContent = state.spliceTrueScale ? "Shorten introns" : "True scale"; scale.title = state.spliceTrueScale ? "Give exons more room by shortening long introns" : "Draw exons and introns at their real genomic lengths"; };
  scale.onclick = event => { event.preventDefault(); state.spliceTrueScale = !state.spliceTrueScale; label(); container.refresh(); };
  label();
}
// Transcript direction, 5' to 3'. Unless true scale is on, long exons and introns are shortened.
function spliceProjection(gene, blocks, left, right) {
  const minus = gene[3] === "-", turn = value => minus ? left + right - value : value;
  if (state.spliceTrueScale || !blocks.length) return bp => turn(left + (bp - gene[1]) * (right - left) / Math.max(1, gene[2] - gene[1]));
  const pieces = blocks.flatMap((block, i) => [...(i ? [{ start: blocks[i - 1].end, end: block.start, gap: true }] : []), { start: block.start, end: block.end }]);
  for (const piece of pieces) piece.weight = Math.max(1, piece.end - piece.start) ** (piece.gap ? .3 : .55);
  const total = gap => pieces.reduce((sum, piece) => sum + (Boolean(piece.gap) === gap ? piece.weight : 0), 0), share = blocks.length > 1 ? .62 : 1;
  let at = left;
  for (const piece of pieces) { piece.x = at; piece.width = (right - left) * (piece.gap ? (1 - share) / total(true) : share / total(false)) * piece.weight; at += piece.width; }
  return bp => {
    const piece = pieces.find(item => bp <= item.end) || pieces.at(-1);
    return turn(piece.x + clamp((bp - piece.start) / Math.max(1, piece.end - piece.start), 0, 1) * piece.width);
  };
}
function renderSpliceGraph(gene, container) {
  const features = state.featuresByChr.get(gene[0]) || [], transcripts = listedTranscripts(features.filter(feature => feature[0] === "t" && feature[3] === gene[5])), session = proteinDiagramSession(gene);
  const rows = isoformOrder(session, sortedTranscriptRows(new Map(transcripts.map(tx => [tx[4], tx]))).map(([, tx]) => tx)), model = geneExonModel(gene[0], gene[5], features), { blocks } = displayedGeneIntervals(model);
  const width = container.clientWidth || 1100, x0 = Math.min(250, width * .3), x1 = width - 14, height = spliceHeaderHeight + rows.length * spliceRowHeight;
  const x = spliceProjection(gene, blocks, x0, x1), minus = gene[3] === "-";
  const eventSkips = model.junctions.filter(j => j.skipped.length).length;
  const eventPartial = model.junctions.filter(j => j.excludedExons.some(exon => !exon.complete)).length;
  const retainedIntrons = [...model.introns.values()].filter(intron => intron.retained);
  const byTranscript = Map.groupBy(features.filter(feature => feature[0] === "e" && feature[3] === gene[5]), feature => feature[4]);
  const box = (start, end, y, half) => { const a = Math.min(x(start), x(end)), size = Math.abs(x(end) - x(start)); return `x="${(a - Math.max(0, 1.5 - size) / 2).toFixed(2)}" y="${y - half}" width="${Math.max(1.5, size).toFixed(2)}" height="${2 * half}"`; };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("width", width); svg.setAttribute("height", height);
  const rowsMarkup = rows.map((transcript, row) => {
    const id = transcript[4], y = spliceHeaderHeight + row * spliceRowHeight + 29, top = spliceHeaderHeight + row * spliceRowHeight, exons = byTranscript.get(id) || [];
    const name = session.names?.get(id), sequence = name?.sequence, neighbor = offset => sequence && rows[row + offset] && session.names.get(rows[row + offset][4])?.sequence === sequence;
    const introns = (model.intronsByTranscript.get(id) || []).map(intron => model.introns.get(`${intron.start}:${intron.end}`));
    const junctions = introns.map(intron => {
      const a = x(intron.start), b = x(intron.end), rise = Math.min(26, 8 + Math.abs(b - a) * .2);
      return `<path class="splice-arc${intron.excludedExons?.length ? " skips" : ""}" d="M${a.toFixed(2)},${y} Q${((a + b) / 2).toFixed(2)},${(y - 2 * rise).toFixed(2)} ${b.toFixed(2)},${y}" data-feature="intron" data-start="${intron.start}" data-end="${intron.end}" data-tx="${id}"><title>${splicePairLabel(intron)} · ${spliceJunctionDescription(intron)} · ${id}</title></path>`;
    }).join("");
    const actual = exons.map(exon => {
      const label = transcriptExonLabel(model, id, exon), shared = model.exons.get(`${exon[1]}:${exon[2]}`);
      return (shared?.annotationSegments || []).map(part => {
        const kind = part.classByTranscript.get(id), half = kind === "utr5" || kind === "utr3" ? 4.5 : 9;
        return `<rect ${box(part.start, part.end, y, half)} fill="${transcriptColors[kind] || "#9AA8B2"}" data-feature="exon" data-start="${exon[1]}" data-end="${exon[2]}" data-tx="${id}"><title>Transcript exon ${label} · ${id} · chr${gene[0]}:${(exon[1] + 1).toLocaleString()}–${exon[2].toLocaleString()} · ${(exon[2] - exon[1]).toLocaleString()} bp</title></rect>`;
      }).join("");
    }).join("");
    const ghosts = introns.map(intron => excludedExonCartoon(intron, x, y, id)).join("");
    const retained = retainedIntrons.filter(intron => intron.retentionTranscripts.includes(id)).map(intron =>
      `<rect ${box(intron.start, intron.end, y, 9)} fill="url(#retained-splice-hatch)"><title>Annotated intron retained · ${intron.start + 1}–${intron.end}</title></rect>`).join("");
    const ends = [x(transcript[1]), x(transcript[2])].sort((a, b) => a - b);
    return `<g class="splice-row${id === state.selectedTranscript ? " selected" : ""}"><rect class="splice-band" x="0" y="${top}" width="${width}" height="${spliceRowHeight}"/>
      ${row && !neighbor(-1) ? `<line class="splice-divider" x1="0" x2="${width}" y1="${top}" y2="${top}"/>` : ""}${neighbor(-1) || neighbor(1) ? `<rect class="splice-pair" x="4" y="${top + (neighbor(-1) ? 0 : 6)}" width="2" height="${spliceRowHeight - (neighbor(-1) ? 0 : 6)}"/>` : ""}
      <g class="splice-name" data-pick="${id}"><rect x="8" y="${top}" width="${x0 - 20}" height="${spliceRowHeight}" fill="transparent"/><text x="13" y="${top + 21}" class="splice-title">${name ? name.label : byTranscript.has(id) && !session.names ? "Transcript" : "Noncoding"}${name?.owner ? `<tspan class="splice-small" dx="5">${name.owner}</tspan>` : ""}</text><text x="13" y="${top + 36}" class="splice-small">${id}${id === defaultTranscriptId(gene) ? " ★" : ""}</text></g>
      <line class="splice-base" x1="${ends[0]}" x2="${ends[1]}" y1="${y}" y2="${y}"/>${ghosts}${junctions}${actual}${retained}</g>`;
  }).join("");
  let edge = 0;
  const exonLabels = (minus ? blocks.toReversed() : blocks).map(block => {
    const center = (x(block.start) + x(block.end)) / 2;
    if (center - 11 < edge) return "";
    edge = center + 15;
    return `<text x="${center.toFixed(1)}" y="34" text-anchor="middle" class="splice-small">${block.id}</text>`;
  }).join("");
  const ends = minus ? [gene[2], gene[1] + 1] : [gene[1] + 1, gene[2]];
  svg.innerHTML = `<defs><pattern id="retained-splice-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" stroke="${transcriptColors.retained}" stroke-width="2"/></pattern></defs><text x="${x0}" y="14" class="splice-small">5′ · ${ends[0].toLocaleString()}</text><text x="${x1}" y="14" text-anchor="end" class="splice-small">${ends[1].toLocaleString()} · 3′</text>${exonLabels}${rowsMarkup}`;
  const summary = document.createElement("div"); summary.className = "splice-summary";
  summary.textContent = `${rows.length} transcript${rows.length === 1 ? "" : "s"} · ${eventSkips} exon-skipping junctions · ${eventPartial} junctions skipping part of an exon · ${retainedIntrons.length} retained intron${retainedIntrons.length === 1 ? "" : "s"}. Gold arcs skip the dashed exons.${state.spliceTrueScale ? "" : " Long exons and introns are shortened."}`;
  container.replaceChildren(summary, svg);
  svg.addEventListener("click", event => {
    const pick = event.target.closest("[data-pick]");
    if (pick) { selectGeneTranscript(gene, pick.dataset.pick); showGeneContext(gene); draw(); return; }
    const target = event.target.closest("[data-feature]"); if (!target) return;
    const start = Number(target.dataset.start), end = Number(target.dataset.end), transcriptId = target.dataset.tx, transcript = transcripts.find(item => item[4] === transcriptId); if (!transcript) return;
    let feature;
    if (target.dataset.feature === "exon" || target.dataset.feature === "excluded") {
      feature = target.dataset.feature === "excluded" ? ["e", start, end, gene[5], transcriptId,
        "Excluded exonic interval", "excluded exon", transcript[7], 0, { excluded: true }] :
        features.find(item => item[0] === "e" && item[1] === start && item[2] === end && item[4] === transcriptId);
    } else {
      const intron = model.introns.get(`${start}:${end}`);
      feature = ["s", start, end, gene[5], transcriptId, splicePairLabel(intron), "annotated splice junction", transcript[7], 0];
      feature.spliceJunction = intron;
    }
    selectGeneTranscript(gene, transcriptId); if (feature && !feature.region) activateFeature(feature);
  });
}
async function loadFeatureGC(gene, feature) {
  if (!state.drawerOpen || state.drawerGene?.[5] !== gene[5]) return;
  const target = geneDrawerContent.querySelector("[data-feature-gc]"); if (!target) return;
  try {
    const length = feature[2] - feature[1], intervals = length <= 200_000 ? [[feature[1], feature[2]]] : [[feature[1], feature[1] + 5_000], [feature[2] - 5_000, feature[2]]];
    const sequence = (await Promise.all(intervals.map(([start, end]) => state.sequenceReader.fetchSequence(gene[0], start, end)))).join(""), stats = gcStats(sequence);
    if (!target.isConnected || state.selectedFeature !== feature) return;
    target.textContent = `GC ${stats.percent == null ? "unavailable" : `${stats.percent.toFixed(2)}%`}${length > 200_000 ? " · mean of 5 kb edge windows" : " · complete interval"} · ${(feature[2] - feature[1]).toLocaleString()} bp`;
  } catch (error) { if (target.isConnected) target.textContent = `GC unavailable · ${error.message}`; }
}
async function copyFeatureSequence(feature, reverse) {
  if (!state.sequenceReader) return;
  const length = feature[2] - feature[1];
  if (length > 1_000_000) {
    const parts = [];
    for (let start = feature[1]; start < feature[2]; start += 100_000) parts.push(await state.sequenceReader.fetchSequence(state.focus.name, start, Math.min(feature[2], start + 100_000)));
    const sequence = (reverse ? reverseComplement(parts.join("")) : parts.join("")), blob = new Blob([`>T2T-CHM13v2.0 chr${state.focus.name}:${feature[1] + 1}-${feature[2]}${reverse ? " reverse-complement" : ""}\n${sequence.match(/.{1,70}/g)?.join("\n")}\n`], { type: "text/plain" });
    const link = document.createElement("a"), url = URL.createObjectURL(blob); link.href = url; link.download = `T2T_chr${state.focus.name}_${feature[1] + 1}-${feature[2]}.fa`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1_000); return;
  }
  const sequence = await state.sequenceReader.fetchSequence(state.focus.name, feature[1], feature[2]); await navigator.clipboard.writeText(reverse ? reverseComplement(sequence) : sequence);
}
function gcStats(sequence) {
  let gc = 0, canonical = 0;
  for (let i = 0; i < sequence.length; i++) { const base = sequence.charCodeAt(i); if (base === 71 || base === 67) { gc++; canonical++; } else if (base === 65 || base === 84) canonical++; }
  return { gc, canonical, percent: canonical ? 100 * gc / canonical : null };
}
async function showExonGCProfile(gene, exon, button) {
  const container = geneDrawerContent.querySelector("[data-gc-profile]");
  if (!container || !state.sequenceReader) { if (container) container.textContent = "Reference sequence unavailable for GC analysis."; return; }
  const transcriptId = exon[4], strand = exon[7], features = state.featuresByChr.get(gene[0]) || [];
  const exons = features.filter(feature => feature[0] === "e" && feature[4] === transcriptId).sort((a, b) => strand === "+" ? a[1] - b[1] : b[1] - a[1]);
  const index = exons.findIndex(feature => feature[1] === exon[1] && feature[2] === exon[2]);
  const previous = exons[index - 1], next = exons[index + 1];
  const upstream = previous ? (strand === "+" ? [previous[2], exon[1]] : [exon[2], previous[1]]) : null;
  const downstream = next ? (strand === "+" ? [exon[2], next[1]] : [next[2], exon[1]]) : null;
  const local = button.dataset.window !== "full", flankWindow = 2_000;
  const nearBoundary = (interval, side) => {
    if (!interval) return null;
    if (!local) return interval;
    const length = interval[1] - interval[0];
    return side === "upstream"
      ? strand === "+" ? [Math.max(interval[0], exon[1] - flankWindow), exon[1]] : [exon[2], Math.min(interval[1], exon[2] + flankWindow)]
      : strand === "+" ? [exon[2], Math.min(interval[1], exon[2] + flankWindow)] : [Math.max(interval[0], exon[1] - flankWindow), exon[1]];
  };
  const upstreamSample = nearBoundary(upstream, "upstream"), downstreamSample = nearBoundary(downstream, "downstream");
  container.innerHTML = "<span class='tx-title'>Loading exact T2T sequence composition…</span>";
  try {
    const ranges = [[exon[1], exon[2]], upstreamSample, downstreamSample];
    const sequences = await Promise.all(ranges.map(interval => interval ? fetchTranscriptRange(gene[0], interval[0], interval[1]) : Promise.resolve("")));
    const [exonSeq, upSeq, downSeq] = sequences, exonGC = gcStats(exonSeq), upGC = gcStats(upSeq), downGC = gcStats(downSeq);
    const delta = value => exonGC.percent == null || value == null ? "unavailable" : `${(exonGC.percent - value).toFixed(1)} percentage points`;
    const row = (name, length, stats) => `<div style="display:grid;grid-template-columns:84px 1fr 62px;gap:5px;align-items:center;margin:3px 0"><span>${name} · ${length.toLocaleString()} bp</span><span style="height:8px;background:#27343d;border-radius:4px;overflow:hidden"><i style="display:block;width:${stats.percent == null ? 0 : stats.percent}%;height:100%;background:${gcColor(stats.percent)}"></i></span><b>${stats.percent == null ? "N/A" : `${stats.percent.toFixed(1)}%`}</b></div>`;
    container.innerHTML = `<div class="tx-title">${local ? `2 kb local intron windows` : "Complete flanking introns"} · transcript ${transcriptId} · ${strand} strand</div>${row("Exon", exon[2] - exon[1], exonGC)}${upstreamSample ? row("Upstream intron", upstreamSample[1] - upstreamSample[0], upGC) : ""}${downstreamSample ? row("Downstream intron", downstreamSample[1] - downstreamSample[0], downGC) : ""}<small>ΔGC upstream: ${delta(upGC.percent)} · ΔGC downstream: ${delta(downGC.percent)}. Upstream/downstream follow transcript orientation. Descriptive sequence composition only.</small><br><button class="tool" data-window="${local ? "full" : "local"}">${local ? "Use complete flanking introns" : "Use local 2 kb windows"}</button>`;
    container.querySelector("[data-window]").onclick = event => showExonGCProfile(gene, exon, event.currentTarget);
  } catch (error) { container.textContent = `GC profile unavailable: ${error.message}`; }
}
// Coding blocks of every isoform with a frame number that is constant within a block.
const codingFrameCatalog = new WeakMap();
function codingFrameBlocks(chr, gene) {
  const features = state.featuresByChr.get(chr.name);
  if (!features || !geneAnnotationTilesReady(chr, gene)) return [];
  let byGene = codingFrameCatalog.get(features);
  if (!byGene) codingFrameCatalog.set(features, byGene = new Map());
  if (!byGene.has(gene[5])) {
    const blocks = [];
    for (const tx of features) {
      if (tx[0] !== "t" || tx[3] !== gene[5]) continue;
      const entry = state.transcriptRenderCache.get(`${chr.name}:${tx[4]}`), minus = tx[7] === "-";
      if (!entry) continue;
      let offset = 0;
      for (const cds of entry.cds.filter(f => f[0] === "c" || f[0] === "z").sort((a, b) => minus ? b[1] - a[1] : a[1] - b[1])) {
        const last = blocks.at(-1);
        if (cds[0] === "z" && last?.tx[4] === tx[4] && (minus ? cds[2] === last.start : cds[1] === last.end)) {
          if (minus) last.start = cds[1]; else last.end = cds[2];
          offset += cds[2] - cds[1]; continue;
        }
        // The annotated phase also covers partial CDS records that do not begin on a codon.
        const phase = cds[0] === "c" && /^[012]$/.test(String(cds[8])) ? Number(cds[8]) : (3 - offset % 3) % 3;
        blocks.push({ tx: entry.transcript || tx, start: cds[1], end: cds[2], frame: (minus ? cds[2] - phase : cds[1] + phase) % 3 });
        offset += cds[2] - cds[1];
      }
    }
    byGene.set(gene[5], blocks);
  }
  return byGene.get(gene[5]);
}
// One representative isoform per differing frame, so its real spliced protein can be drawn and selected.
function alternateFrameRows(chr, gene, transcript, lo, hi) {
  if (state.userSelectedTranscript) return [];
  const blocks = codingFrameBlocks(chr, gene), overlaps = (a, b) => a.start < b.end && a.end > b.start;
  const active = blocks.filter(block => block.tx[4] === transcript[4]), rows = [];
  // A traced isoform keeps its own row, also in exons the displayed isoform lacks.
  const traced = block => state.tracedProtein === block.tx[4];
  const candidates = blocks.filter(block => block.start < hi && block.end > lo && !transcriptLoadErrors.has(block.tx[4]) &&
    (traced(block) || active.some(own => overlaps(own, block) && own.frame !== block.frame)) && !active.some(own => overlaps(own, block) && own.frame === block.frame))
    .sort((a, b) => traced(b) - traced(a) || b.end - b.start - a.end + a.start || transcriptTier(a.tx[4]) - transcriptTier(b.tx[4]) || a.tx[4].localeCompare(b.tx[4]));
  for (const block of candidates) {
    const covered = rows.filter(row => overlaps(row, block));
    if (covered.some(row => row.frame === block.frame)) continue;
    let level = 1;
    while (covered.some(row => row.level === level)) level++;
    rows.push({ ...block, level });
  }
  return rows.map(row => {
    const assembled = state.transcriptCache.get(row.tx[4]);
    if (!assembled) loadTranscriptData(gene, row.tx);
    return { ...row, assembled };
  }).filter(row => row.assembled?.protein);
}
function activeProteinTranslation(chr, lo, hi) {
  const gene = state.selected;
  if (!gene || gene[0] !== chr.name) return {};
  let id = state.selectedTranscript || defaultTranscriptId(gene);
  if (id && !state.selectedTranscript) state.selectedTranscript = id;
  // Use an annotated isoform covering the visible coding region when the
  // reference isoform has no CDS there. Explicit transcript choices are stable.
  if (!state.userSelectedTranscript && geneAnnotationTilesReady(chr, gene)) {
    const coding = (state.featuresByChr.get(chr.name) || []).filter(feature =>
      feature[0] === "c" && feature[3] === gene[5] && feature[1] < hi && feature[2] > lo);
    const center = state.view.centerX;
    const central = coding.filter(feature => feature[1] <= center && feature[2] > center);
    const candidates = central.length ? central : coding;
    if (candidates.length && !candidates.some(feature => feature[4] === id)) {
      const alternatives = candidates.map(feature => feature[4]).sort((a, b) =>
        transcriptTier(a) - transcriptTier(b) || a.localeCompare(b));
      id = alternatives.find(candidate => state.transcriptRenderCache.has(`${chr.name}:${candidate}`)) || id;
    }
  }
  const entry = state.transcriptRenderCache.get(`${chr.name}:${id}`);
  const transcript = entry?.transcript;
  if (transcript && transcript[3] !== gene[5]) return {};
  const assembled = id && state.transcriptCache.get(id);
  if (assembled?.protein && transcript) { const alternates = alternateFrameRows(chr, gene, transcript, lo, hi); return { transcript, assembled, alternates: [...alternates, ...mappedOrfRows(chr, gene, lo, hi, alternates)] }; }
  const error = transcriptLoadErrors.get(id);
  if (error) return { transcript, message: `Annotated translation unavailable · ${error}` };
  if (!geneAnnotationTilesReady(chr, gene)) {
    if (state.pinnedGeneAnnotation?.chromosome !== chr.name || state.pinnedGeneAnnotation.geneId !== gene[5]) {
      pinGeneFeatureAnnotations(chr, gene);
    }
    const failed = geneTileKeys(chr, gene).some(key => annotationTileErrors.has(key));
    return { transcript, message: failed ? "Annotated translation unavailable · transcript annotations failed to load" :
      "Loading transcript annotations…" };
  }
  if (!transcript) return { message: id ? `Annotated translation unavailable · ${id} annotations missing` : "No annotated coding transcript" };
  if (!entry.cds.some(feature => feature[0] === "c")) return { transcript, message: `${id} · no annotated CDS` };
  loadTranscriptData(gene, transcript);
  return { transcript, message: `Loading annotated spliced CDS · ${id}…` };
}
async function loadTranscriptData(gene, transcript) {
  const id = transcript[4], entry = state.transcriptRenderCache.get(`${gene[0]}:${id}`);
  if (!state.sequenceReader || state.transcriptCache.has(id) || state.transcriptLoading.has(id) || transcriptLoadErrors.has(id)) return;
  const chr = state.data.chromosomes.find(item => item.name === gene[0]);
  if (!entry?.exons.length || !chr || !geneAnnotationTilesReady(chr, gene)) return;
  state.transcriptLoading.add(id);
  try {
    const cds = entry.cds.filter(feature => feature[0] === "c" || feature[0] === "z");
    const cdsMap = cdsCoordinateMap(id, transcript[7], cds);
    const result = await assembleTranscript(gene[0], transcript[7], entry.exons, cds, fetchTranscriptRange);
    state.transcriptCache.set(id, { ...result, cdsMap });
    if (result.protein) {
      const geneKey = `${gene[0]}:${gene[5]}`;
      if (!proteinSequenceCatalog.has(geneKey)) proteinSequenceCatalog.set(geneKey, new Map());
      proteinSequenceCatalog.get(geneKey).set(id, result.protein.replace(/\*$/, ""));
      if (proteinSequenceCatalog.size > 96) proteinSequenceCatalog.delete(proteinSequenceCatalog.keys().next().value);
    }
    if (state.transcriptCache.size > 128) state.transcriptCache.delete(state.transcriptCache.keys().next().value);
    if (state.selectedTranscript === id && state.selected?.[5] === gene[5]) showGeneContext(gene);
  } catch (error) {
    console.warn("Transcript sequence or phase validation failed", error);
    transcriptLoadErrors.set(id, error.message);
    if (transcriptLoadErrors.size > 128) transcriptLoadErrors.delete(transcriptLoadErrors.keys().next().value);
    const status = state.drawerOpen && state.drawerGene?.[5] === gene[5] ? geneDrawerContent.querySelector("#tx-status") : null;
    if (status) status.textContent = `Transcript sequence unavailable: ${error.message}`;
  } finally {
    state.transcriptLoading.delete(id);
    if (state.drawerOpen && state.drawerGene?.[5] === gene[5] && state.drawerTab === "protein" && state.selectedTranscript === id) {
      renderProteinPane(gene, listedTranscripts((state.featuresByChr.get(gene[0]) || []).filter(feature => feature[0] === "t" && feature[3] === gene[5])));
    }
    if (state.focus?.name === gene[0] && state.selected?.[5] === gene[5]) scheduleDraw();
  }
}
async function fetchTranscriptRange(chr, start, end) {
  const chunks = [];
  for (let pos = start; pos < end; pos += 100_000) chunks.push(await state.sequenceReader.fetchSequence(chr, pos, Math.min(end, pos + 100_000)));
  return chunks.join("");
}
const proteinSelectionSources = new WeakMap();
function makeProteinSelection(track, anchor, residue) {
  if (!Number.isInteger(anchor) || !Number.isInteger(residue)) return null;
  const residueStart = Math.min(anchor, residue), residueEnd = Math.max(anchor, residue) + 1;
  const previous = state.sequenceSelection, transcriptId = track.transcript[4];
  if (previous?.kind === "protein" && previous.transcriptId === transcriptId &&
      previous.residueStart === residueStart && previous.residueEnd === residueEnd && previous.residueAnchor === anchor) return previous;
  const strand = track.transcript[7], intervals = [], { blocks } = track.map;
  let low = 0, high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1, block = blocks[middle];
    if (block.offset + block.length <= residueStart * 3) low = middle + 1; else high = middle;
  }
  for (let i = low; i < blocks.length && blocks[i].offset < residueEnd * 3; i++) {
    const block = blocks[i];
    const left = Math.max(residueStart * 3 - block.offset, 0), right = Math.min(residueEnd * 3 - block.offset, block.length);
    if (right <= left) continue;
    const [, start, end] = block.feature;
    intervals.push(strand === "-" ? { start: end - right, end: end - left } : { start: start + left, end: start + right });
  }
  if (!intervals.length) return;
  const merged = mergeSequenceIntervals(intervals);
  const selection = { kind: "protein", chr: track.chr, assembly: state.data.assembly, geneId: track.transcript[3],
    strand, transcriptId, residueStart, residueEnd, residueAnchor: anchor, start: merged[0].start, end: merged.at(-1).end, intervals: merged };
  proteinSelectionSources.set(selection, track.assembled);
  return selection;
}

function proteinSelectionContent(selection) {
  const source = proteinSelectionSources.get(selection), gene = state.genesById.get(String(selection.geneId).toLowerCase());
  const protein = source.protein.slice(selection.residueStart, selection.residueEnd);
  const cds = source.coding.slice(selection.residueStart * 3, selection.residueEnd * 3);
  const residues = selection.residueEnd === selection.residueStart + 1
    ? String(selection.residueEnd) : `${selection.residueStart + 1}–${selection.residueEnd}`;
  const proteinAccession = gene && transcriptRecordFor(gene, selection.transcriptId)?.proteinAccession;
  return { protein, cds, residues, proteinAccession, gene: gene?.[4] || selection.geneId };
}

function proteinSelectionMarkup(selection) {
  const { protein, cds, residues, proteinAccession, gene } = proteinSelectionContent(selection);
  const mass = peptideMolecularWeight(protein), count = protein.replaceAll("*", "").length;
  return `<strong>Protein selection</strong>
    <span data-selection-summary>${gene} · ${selection.transcriptId}${proteinAccession ? ` · ${proteinAccession}` : ""}</span>
    <span class="tx-title">Residues ${residues} · ${count.toLocaleString()} aa · ${cds.length.toLocaleString()} CDS nt</span>
    <span class="tx-title">Molecular weight ${mass == null ? "unavailable" : `${mass.toLocaleString(undefined, { maximumFractionDigits: 2 })} Da`}</span>
    <button class="tool" data-protein-copy="protein">Copy protein sequence</button>
    <details class="selection-actions"><summary>Sequence actions</summary><div class="set-actions">
      <button class="tool" data-protein-copy="cds">Copy spliced CDS</button>
      <button class="tool" data-protein-copy="fasta">Copy protein FASTA</button>
      <button class="tool" data-protein-copy="coordinates">Copy genomic coordinates</button>
    </div></details>`;
}

function bindProteinSelectionActions(panel, selection) {
  for (const button of panel.querySelectorAll("[data-protein-copy]")) {
    button.onclick = () => {
      if (state.sequenceSelection === selection) void copyProteinSelection(selection, button.dataset.proteinCopy, panel);
    };
  }
}

let copyStatusTimer;
function reportSequenceCopy(panel, message) {
  clearTimeout(copyStatusTimer);
  document.querySelector("[data-sequence-copy-status]")?.remove();
  const status = document.createElement("small");
  status.dataset.sequenceCopyStatus = "";
  status.setAttribute("role", "status");
  panel.append(status);
  status.textContent = message;
  copyStatusTimer = setTimeout(() => status.remove(), 2200);
}

// Accepts text or a promise for it. Browsers that deny the async clipboard API
// still allow a copy command issued from the user's key press or click.
async function writeSelectionClipboard(value) {
  try {
    if (typeof value === "string") await navigator.clipboard.writeText(value);
    else if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": value.then(text => new Blob([text], { type: "text/plain" })) })]);
    } else await navigator.clipboard.writeText(await value);
  } catch (error) {
    const text = await value;
    const put = event => { event.preventDefault(); event.stopImmediatePropagation(); event.clipboardData.setData("text/plain", text); };
    document.addEventListener("copy", put, { capture: true, once: true });
    const copied = document.execCommand("copy");
    document.removeEventListener("copy", put, true);
    if (!copied) throw error;
  }
}

async function copyProteinSelection(selection, format = "protein", panel = contextEl) {
  const { protein, cds, residues, proteinAccession } = proteinSelectionContent(selection);
  const sequence = protein;
  const coordinates = selection.intervals.map(({ start, end }) =>
    `chr${selection.chr}:${start + 1}-${end} (${selection.strand})`).join("\n");
  const id = proteinAccession || selection.transcriptId;
  const text = format === "cds" ? cds : format === "coordinates" ? coordinates :
    format === "fasta" ? `>${id} residues ${residues}\n${sequence.match(/.{1,70}/g)?.join("\n") || ""}` : sequence;
  try {
    await writeSelectionClipboard(text);
    reportSequenceCopy(panel, format === "coordinates" ? `Copied ${selection.intervals.length} genomic interval(s)` :
      `Copied ${(format === "cds" ? cds.length : sequence.length).toLocaleString()} ${format === "cds" ? "nt" : "aa"}`);
  } catch {
    reportSequenceCopy(panel, "Clipboard unavailable");
  }
}

function dnaMember(start, end, strand) {
  return { start, end, strand, sequenceType: "dna", key: `DNA:${strand}:${start}:${end}`, label: "DNA" };
}

function proteinMember(selection) {
  const { transcriptId, residueStart, residueEnd, intervals, strand, start, end } = selection;
  const source = proteinSelectionSources.get(selection);
  const sequence = source.protein.slice(residueStart, residueEnd);
  const coding = source.coding.slice(residueStart * 3, residueEnd * 3);
  return { sequenceType: "protein", transcriptId, residueStart, residueEnd, sequence, coding, intervals, strand, start, end,
    key: `protein:${transcriptId}:${residueStart}:${residueEnd}` };
}

function proteinTrackCodon(track, aa) {
  return [0, 1, 2].map(i => track.map.coordinateAt(aa * 3 + i)).filter(Number.isInteger);
}
function proteinTrackPosition(track, aa) {
  const codon = proteinTrackCodon(track, aa);
  return junctionCodon(codon, track.transcript[7])?.center ?? codon[1] + .5;
}
// A junction option shares a residue slot with the displayed transcript only when
// both read its anchor bases at the same codon positions. Other frames stay separate.
function junctionSlot(track, option) {
  const aa = track.map.aminoIndicesInInterval(option.anchor[0], option.anchor[0] + 1)
    .find(index => proteinTrackCodon(track, index).includes(option.anchor[0]));
  if (aa !== undefined) {
    const codon = proteinTrackCodon(track, aa);
    if (option.anchor.every(bp => codon.indexOf(bp) === option.codon.indexOf(bp))) {
      return { position: proteinTrackPosition(track, aa), inFrame: true };
    }
  }
  return { position: option.center, inFrame: false, overlaps: aa !== undefined };
}
function hitProteinPosition(hit) {
  return hit?.position ?? hit?.option?.center ?? (hit?.codon ? hit.codon[1] + .5 : null);
}
function aggregateProteinMember(track, first, last = first, residues = null) {
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  const low = Math.min(first, last), high = Math.max(first, last), entries = [], intervals = [];
  const add = (position, codon, amino, option) => {
    if (position < low || position > high || !amino && !option) return;
    entries.push({ position, amino, option });
    for (const bp of codon) intervals.push({ start: bp, end: bp + 1 });
  };
  const strand = track.transcript[7];
  const indices = residues ? Array.from({ length: residues.residueEnd - residues.residueStart },
    (_, index) => residues.residueStart + index) : track.map.aminoIndicesInInterval(Math.floor(low), Math.ceil(high) + 1);
  for (const aa of indices) {
    const codon = proteinTrackCodon(track, aa);
    if (codon.length !== 3) continue;
    add(junctionCodon(codon, strand)?.center ?? codon[1] + .5, codon, track.assembled.protein[aa]);
  }
  const otherFrame = [];
  for (const option of junctionOptionsInRange(track.junctionOptions, low - 1, high + 1)) {
    const { position, inFrame } = junctionSlot(track, option);
    if (inFrame) add(position, option.codon, null, option);
    else otherFrame.push([position, option.codon, null, option]);
  }
  const alternateFrame = !entries.length;
  if (alternateFrame) for (const entry of otherFrame) add(...entry);
  if (!entries.length) return null;
  const merged = mergeSequenceIntervals(intervals), aggregateId = track.transcript[3];
  return { sequenceType: "protein", aggregateId, transcriptId: track.transcript[4], entries, strand, alternateFrame,
    start: merged[0].start, end: merged.at(-1).end, intervals: merged,
    key: `protein-aggregate:${aggregateId}:${low}:${high}` };
}
function aggregateProteinDrag(gesture, endHit) {
  if (!endHit) return null;
  const { track } = gesture;
  const first = gesture.aggregateAnchor.position, last = hitProteinPosition(endHit);
  if (!Number.isFinite(last)) return null;
  const residueRange = gesture.aggregateAnchor.transcriptId === track.transcript[4] &&
    Number.isInteger(gesture.aggregateAnchor.aa) && Number.isInteger(endHit.aa) ?
    makeProteinSelection(track, gesture.aggregateAnchor.aa, endHit.aa) : null;
  return aggregateProteinMember(track, first, last, residueRange);
}
// Codon blocks are too small to pick one by one, so a click takes the residues drawn on that exon.
function exonResidueEnds(track, hit) {
  const position = hitProteinPosition(hit);
  const exon = track.exons.find(feature => position > feature[1] && position < feature[2]);
  if (!exon) return null;
  const residues = track.map.aminoIndicesInInterval(exon[1], exon[2]).filter(aa => {
    const center = proteinTrackCodon(track, aa).length === 3 ? proteinTrackPosition(track, aa) : NaN;
    return center > exon[1] && center < exon[2] && track.assembled.protein[aa] !== "*";
  });
  return residues.length ? [residues[0], residues.at(-1)] : null;
}
function exonProteinMember(track, hit) {
  const ends = exonResidueEnds(track, hit);
  if (!ends) return null;
  const range = makeProteinSelection(track, ...ends);
  return track.aggregate ? aggregateProteinMember(track, ...ends.map(aa => proteinTrackPosition(track, aa)), range) : range && proteinMember(range);
}
function focusSequenceCanvas() {
  canvas.tabIndex = -1;
  canvas.focus({ preventScroll: true });
  window.getSelection()?.removeAllRanges();
}
// From a residue near one end of an exon, the neighboring exon's residue in the same protein.
function proteinTraceTarget(track, hit, flip = false) {
  if (!Number.isInteger(hit?.aa)) return null;
  const position = hitProteinPosition(hit), exon = track.exons.find(feature => position > feature[1] && position < feature[2]);
  if (!exon) return null;
  const inside = track.map.aminoIndicesInInterval(exon[1], exon[2]).filter(aa => {
    if (proteinTrackCodon(track, aa).length !== 3) return false;
    const center = proteinTrackPosition(track, aa);
    return center > exon[1] && center < exon[2];
  });
  const first = inside[0], last = inside.at(-1), forward = (last - hit.aa <= hit.aa - first) !== flip, aa = forward ? last + 1 : first - 1;
  return track.assembled.protein[aa] && proteinTrackCodon(track, aa).length === 3 ? { aa, forward, codon: proteinTrackCodon(track, aa), position: proteinTrackPosition(track, aa) } : { end: true, forward };
}
function traceProtein(track, target) {
  if (!target || target.end || !state.view) return;
  cancelCameraAnimation(); showTooltip(null);
  state.tracedProtein = track.transcript[4];
  state.view.centerOn({ x: target.position, y: state.view.centerY }).constrainToAxis(state.focus.length);
  // Both rows are marked because the landing residue may be on the main row.
  state.proteinHover = { key: target.codon.join(":"), row: "traced", chr: state.focus.name, bases: new Set(target.codon) };
  scheduleDraw();
}
function proteinPointerTarget(screen, touch) {
  const tracks = [state.proteinTrack, ...(state.alternateProteinTracks || []), ...(state.sequenceGrid?.frames || [])].filter(Boolean);
  for (const track of tracks) {
    const hit = proteinHitAt(screen, track, false, touch);
    if (hit) return { track, hit };
  }
  // Letters have narrow ink bounds. Admit a drag that starts just beside a glyph.
  // Clicks in this extra space do not commit selections.
  for (const track of tracks) {
    const hit = proteinHitAt(screen, track, true, touch);
    if (!hit) continue;
    const dx = screen.x - track.origin.x, dy = screen.y - track.origin.y;
    const along = dx * track.normal.y - dy * track.normal.x, across = dx * track.normal.x + dy * track.normal.y;
    if (along >= hit.left - 10 && along <= hit.right + 10 && across >= hit.top - 2 && across <= hit.bottom + 2) {
      return { track, hit, dragOnly: true };
    }
  }
  return null;
}
function frameRangeMembers(track, first, last) {
  const start = Math.min(first.residue, last.residue), end = Math.max(first.residue, last.residue);
  return track.hits.filter(hit => hit.residue >= start && hit.residue <= end).map(hit => ({
    sequenceType: "frame", frame: track.frame, strand: track.strand, sequence: hit.sequence,
    residueStart: hit.residue, start: hit.bp, end: hit.bp + 3, key: `frame:${track.frame}:${hit.residue}`,
  }));
}
const selectionSequenceReady = new WeakMap();
async function resolveAggregateProtein(selection, members) {
  const requests = new Map();
  for (const member of members) for (const { option } of member.entries || []) {
    if (!option || option.amino || requests.has(option)) continue;
    requests.set(option, (async () => {
      const bases = await Promise.all(option.codon.map(bp => {
        const index = Math.floor(bp / sequenceTileSize);
        const key = `${selection.chr}:${index}`;
        if (!state.sequenceTiles.has(key)) requestSequenceTile(selection.chr, index);
        return Promise.resolve(state.sequenceTileLoading.get(key)).then(() => {
          const tile = state.sequenceTiles.get(key);
          return tile?.sequence[bp - tile.start] || state.sequenceReader.fetchSequence(selection.chr, bp, bp + 1);
        });
      }));
      if (!bases.every(Boolean)) return;
      option.sequence = member.strand === "-" ? bases.map(base => nucleotideComplement[base] || "N").join("") : bases.join("");
      option.amino = translateDNA(option.sequence);
    })());
  }
  if (!requests.size) return;
  await Promise.allSettled(requests.values());
  if (state.sequenceSelection !== selection) return;
  selection.groups = groupSequenceMembers(members);
  sequencePaintCache.delete(selection);
  showSequenceActions(); scheduleDraw();
}
function selectionIntervals(selection) {
  return selection ? selection.intervals || [selection] : [];
}
function selectionMember(selection, feature) {
  const key = feature ? JSON.stringify([feature[0], selection.start, selection.end,
    feature.selectionOwner || feature[3], feature[0] === "s" && feature.spliceJunction ? "" : feature[4] || ""]) :
    selection.kind === "gene-span" ? `gene:${selection.geneId}` : `range:${selection.start}:${selection.end}`;
  return { start: selection.start, end: selection.end, strand: selection.strand, featureType: feature?.[0], geneId: feature?.[3],
    key, transcriptId: feature?.[4] || undefined,
    label: feature?.[5] || "Genomic range",
    transcripts: selection.transcriptAccessions || [] };
}
function currentSelectionMembers() {
  const previous = state.sequenceSelection;
  if (!previous || previous.chr !== state.focus?.name) return [];
  if (previous.kind === "protein") return [proteinMember(previous)];
  if (previous.kind === "dna") return [dnaMember(previous.start, previous.end, previous.strand)];
  return previous.members || [selectionMember(previous, previous.kind === "annotated-feature" ? state.selectedFeature : null)];
}
function toggleSelectionMember(member) {
  const members = [...currentSelectionMembers()];
  const index = members.findIndex(item => item.key === member.key);
  if (index >= 0) members.splice(index, 1);
  else members.push(member);
  commitSelectionMembers(members);
}
function commitSelectionMembers(members, proteinAnchor = null) {
  const chr = state.focus.name;
  if (!members.length) { clearMolecularSelection(); contextEl.classList.remove("show"); draw(); return; }
  const groups = groupSequenceMembers(members);
  const sequenceSet = members.some(member => member.sequenceType) || groups.length > 1;
  const intervals = mergeSequenceIntervals(groups.flatMap(group => group.intervals));
  const strands = new Set(members.map(item => item.strand).filter(Boolean));
  state.sequenceSelection = { chr, assembly: state.data.assembly, start: intervals[0]?.start ?? Math.min(...members.map(item => item.start)),
    end: intervals.at(-1)?.end ?? Math.max(...members.map(item => item.end)), strand: strands.size === 1 ? [...strands][0] : null,
    kind: sequenceSet ? "sequence-set" : "multi-feature", members, intervals, proteinAnchor, ...(sequenceSet ? { groups } : {}) };
  state.sequencePropertiesRequest++; state.magnifierToken++;
  document.querySelector("#endpoint-magnifier")?.setAttribute("hidden", "");
  state.selectedFeature = null; state.activeEndpoint = null;
  if (state.drawerOpen && state.drawerTab === "sequence" && state.selected) showGeneContext(state.selected);
  const selection = state.sequenceSelection;
  showSequenceActions(); draw();
  if (groups.some(group => group.pending)) selectionSequenceReady.set(selection, resolveAggregateProtein(selection, members));
}
async function extractSelectionIntervals(selection, intervals = selectionIntervals(selection)) {
  const sequences = [];
  for (const interval of intervals) {
    const parts = [];
    for (let start = interval.start; start < interval.end; start += 100_000) {
      if (state.sequenceSelection !== selection) throw new Error("Selection changed");
      parts.push(await state.sequenceReader.fetchSequence(selection.chr, start, Math.min(interval.end, start + 100_000)));
    }
    sequences.push(parts.join(""));
  }
  return sequences;
}
function showMultiSelection(selection) {
  const { chr, members, intervals, assembly, strand } = selection;
  const total = intervals.reduce((n, range) => n + range.end - range.start, 0);
  const stats = document.createElement("span"), title = document.createElement("strong");
  const coordinates = document.createElement("details"), summary = document.createElement("summary");
  const transcriptDetails = document.createElement("details"), transcriptTitle = document.createElement("summary");
  const transcripts = [...new Set(members.flatMap(member => member.transcripts))].sort();
  title.textContent = "Genomic selection";
  stats.dataset.selectionSummary = "";
  const status = `${members.length} features · ${intervals.length} intervals · ${total.toLocaleString()} unique bp · ${assembly} · chr${chr}${strand ? " · " + strand + " strand" : ""}`;
  stats.textContent = status;
  const format = range => `chr${chr}:${range.start + 1}–${range.end}`;
  summary.textContent = "Genomic intervals";
  coordinates.append(summary);
  for (const interval of intervals) {
    const line = document.createElement("div"); line.textContent = format(interval);
    if (state.sequenceReader && intervals.length > 1) {
      const button = document.createElement("button");
      button.type = "button"; button.className = "tool"; button.textContent = "Copy DNA";
      button.setAttribute("aria-label", `Copy DNA for ${format(interval)}`);
      button.onclick = async () => {
        try {
          const dna = await extractSelectionIntervals(selection, [interval]);
          if (state.sequenceSelection === selection) await navigator.clipboard.writeText(dna[0]);
        } catch (error) { if (state.sequenceSelection === selection) stats.textContent = status + " · " + error.message; }
      };
      line.append(" ", button);
    }
    coordinates.append(line);
  }
  const junctions = members.filter(member => member.junctionOnly);
  if (junctions.length) {
    const junctionDetails = document.createElement("details"), heading = document.createElement("summary");
    heading.textContent = `${junctions.length} splice junctions (0-based boundaries)`;
    junctionDetails.append(heading);
    for (const member of junctions) {
      const line = document.createElement("div");
      line.textContent = `${member.label} · donor ${member.donor} · acceptor ${member.acceptor}`;
      junctionDetails.append(line);
    }
    coordinates.append(junctionDetails);
  }
  transcriptTitle.textContent = `${transcripts.length} supporting accessions`;
  transcriptDetails.append(transcriptTitle, document.createTextNode(transcripts.join(", ")));
  contextEl.replaceChildren(title, stats, coordinates, transcriptDetails);
  contextEl.classList.add("show", "molecular-context");
  const actions = document.createElement("div"); actions.className = "intron-copy-actions";
  const copy = (label, formatter) => {
    const button = document.createElement("button"); button.className = "tool"; button.textContent = label;
    button.onclick = async () => {
      try {
        const sequences = await extractSelectionIntervals(selection);
        if (state.sequenceSelection === selection) await navigator.clipboard.writeText(formatter(sequences));
      } catch (error) { if (state.sequenceSelection === selection) stats.textContent = status + " · " + error.message; }
    };
    actions.append(button);
  };
  if (state.sequenceReader && intervals.length) {
    copy(intervals.length === 1 ? "Copy genomic DNA" : "Copy intervals as FASTA", sequences => intervals.length === 1 ?
      sequences[0] : sequences.map((sequence, i) => `>${format(intervals[i])} ${assembly}\n${sequence}`).join("\n"));
    if (intervals.length > 1) copy("Copy concatenated genomic DNA", sequences => sequences.join(""));
    copy(intervals.length > 1 ? "Copy concatenated reverse complement" : "Copy reverse complement",
      sequences => reverseComplement(sequences.join("")));
  }
  contextEl.append(actions);
  if (intervals.length > 1) {
    const note = document.createElement("small");
    note.textContent = "Concatenation follows genomic order. These intervals do not define an annotated spliced transcript.";
    contextEl.append(note);
  }
  if (!total) return;
  if (!state.sequenceReader || total > 1_000_000) {
    let gc = 0, canonical = 0;
    for (const bin of state.gc.get(chr) || []) for (const interval of intervals) {
      const overlap = Math.min(interval.end, bin.end) - Math.max(interval.start, bin.start);
      if (overlap <= 0) continue;
      const fraction = overlap / (bin.end - bin.start);
      gc += fraction * bin.gcBases; canonical += fraction * bin.canonicalBases;
    }
    stats.textContent += canonical ? ` · ~${(100 * gc / canonical).toFixed(1)}% GC (100 kb source bins)` : " · GC unavailable";
    return;
  }
  stats.textContent += " · GC calculating…";
  extractSelectionIntervals(selection).then(sequences => {
    if (state.sequenceSelection !== selection) return;
    let canonical = 0, gc = 0;
    for (const sequence of sequences) for (const base of sequence) {
      if ("ACGT".includes(base)) canonical++;
      if (base === "G" || base === "C") gc++;
    }
    stats.textContent = status + (canonical ? ` · ${(100 * gc / canonical).toFixed(1)}% GC` : " · GC unavailable");
  }).catch(() => { if (state.sequenceSelection === selection) stats.textContent = status + " · GC unavailable"; });
}
function sequenceGroupLabel(group) {
  if (group.type === "dna") return `DNA · ${group.strand} strand${group.transcriptId ? " · " + group.transcriptId : ""}`;
  if (group.type === "frame") return `Genomic frame ${group.identity}`;
  return group.aggregateId ? `Aggregated protein · ${group.aggregateId}` : mappedOrf && group.identity.includes(mappedOrf.name) ? `Upstream reading frame · ${group.identity}` : `Annotated protein · ${group.identity}`;
}

function intervalCoordinates(chr, ranges) {
  return ranges.map(({ start, end }) => `chr${chr}:${start + 1}-${end}`).join("\n");
}

function aggregateProteinFasta(group) {
  if (!group.aggregateId || group.pending || group.ambiguous) return null;
  const sequence = group.sequence.replace(/\*$/, "");
  if (!/^[ACDEFGHIKLMNPQRSTVWYBXZJUO]+$/.test(sequence)) return null;
  return `>${group.aggregateId} aggregated selected residues\n${sequence.match(/.{1,70}/g).join("\n")}`;
}

function showSequenceSet(selection) {
  const { groups, chr } = selection;
  const summary = group => {
    const first = group.intervals[0], last = group.intervals.at(-1);
    const coordinates = first ? ` · chr${chr}:${(first.start + 1).toLocaleString()}–${last.end.toLocaleString()} · ${group.intervals.length} interval(s)` : "";
    if (group.type === "dna") return `${group.count.toLocaleString()} nt${coordinates}`;
    if (group.aggregateId) return `${group.count.toLocaleString()} residue positions${coordinates}${group.pending ? " · Some annotated codons are still unavailable" : ""}`;
    const residues = group.ranges.slice(0, 8).map(({ start, end }) => start + 1 === end ? end : `${start + 1}–${end}`).join(", ");
    let mass = 0, offset = 0;
    for (const { start, end } of group.ranges) {
      const length = end - start, fragmentMass = peptideMolecularWeight(group.sequence.slice(offset, offset + length));
      if (fragmentMass == null) { mass = null; break; }
      mass += fragmentMass; offset += length;
    }
    return `${group.count.toLocaleString()} aa · residues ${residues}${group.ranges.length > 8 ? ", …" : ""}${coordinates}` +
      (mass == null ? " · Molecular weight unavailable" :
        ` · ${mass.toLocaleString(undefined, { maximumFractionDigits: 2 })} Da${group.ranges.length > 1 ? " total across separate fragments" : ""}`);
  };
  const proteinOnly = groups.every(group => group.type !== "dna");
  contextEl.innerHTML = `<strong>${proteinOnly ? "Protein selection" : "Sequence selection"}</strong><div data-selection-summary>${groups.map((group, i) =>
    `<div class="tx-title">${sequenceGroupLabel(group)} · ${summary(group)}<span data-group-gc="${i}"></span>${group.type !== "dna" ?
      `<pre class="seq-preview">${group.sequence}</pre>${group.ambiguous ? "<small>Parentheses list splice-supported alternatives at each position. Combinations across positions may not occur in a single transcript.</small>" : ""}` : ""}</div>`).join("")}` +
    `</div><details class="selection-actions"><summary>Sequence actions</summary><div class="set-actions">${groups.map((group, i) =>
      `<button class="tool" data-copy-group="${i}">Copy ${sequenceGroupLabel(group)}</button>` +
      `<button class="tool" data-copy-group-coordinates="${i}">Copy coordinates · ${sequenceGroupLabel(group)}</button>` +
      (group.aggregateId ? (aggregateProteinFasta(group) ? `<button class="tool" data-copy-aggregate-fasta="${i}">Copy protein FASTA</button>` :
        '<small>Select a transcript for protein FASTA.</small>') : "") +
      (group.coding ? `<button class="tool" data-copy-group-cds="${i}">Copy spliced CDS · ${group.identity}</button>` +
        `<button class="tool" data-copy-group-fasta="${i}">Copy protein FASTA · ${group.identity}</button>` : "")).join("")}</div></details>`;
  contextEl.classList.remove("gene-drawer", "mobile-sheet-expanded");
  contextEl.classList.add("show", "molecular-context");
  groups.forEach((group, index) => {
    contextEl.querySelector(`[data-copy-group="${index}"]`).onclick = () => copySequenceGroup(selection, group);
    contextEl.querySelector(`[data-copy-group-coordinates="${index}"]`).onclick = async () => {
      try {
        await navigator.clipboard.writeText(`${sequenceGroupLabel(group)} · ${selection.assembly}\n${intervalCoordinates(chr, group.intervals)}`);
        reportSequenceCopy(contextEl, `Copied ${group.intervals.length} genomic interval(s)`);
      } catch { reportSequenceCopy(contextEl, "Clipboard unavailable"); }
    };
    const aggregateFastaButton = contextEl.querySelector(`[data-copy-aggregate-fasta="${index}"]`);
    if (aggregateFastaButton) aggregateFastaButton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(aggregateProteinFasta(group));
        reportSequenceCopy(contextEl, "Copied protein FASTA");
      } catch { reportSequenceCopy(contextEl, "Clipboard unavailable"); }
    };
    if (group.coding) for (const [action, text, count, unit] of [
      ["cds", group.coding, group.coding.length, "nt"],
      ["fasta", `>${group.identity} selected residues\n${group.sequence.match(/.{1,70}/g)?.join("\n") || ""}`, group.count, "aa"],
    ]) {
      contextEl.querySelector(`[data-copy-group-${action}="${index}"]`).onclick = async () => {
        try {
          await navigator.clipboard.writeText(text);
          reportSequenceCopy(contextEl, `Copied ${count.toLocaleString()} ${unit}`);
        } catch { reportSequenceCopy(contextEl, "Clipboard unavailable"); }
      };
    }
    if (group.type !== "dna" || group.count > 100_000 || !state.sequenceReader) return;
    const status = contextEl.querySelector(`[data-group-gc="${index}"]`);
    status.textContent = " · GC calculating…";
    extractSelectionIntervals(selection, group.intervals).then(parts => {
      if (state.sequenceSelection !== selection || !status.isConnected) return;
      const gc = gcStats(parts.join(""));
      status.textContent = gc.percent === null ? " · GC unavailable" : ` · ${gc.percent.toFixed(1)}% GC`;
    }).catch(() => {
      if (state.sequenceSelection === selection && status.isConnected) status.textContent = " · GC unavailable";
    });
  });
}

async function copySequenceGroup(selection, group) {
  try {
    if (state.sequenceSelection !== selection) return;
    if (group.type === "dna") {
      await copySelectedDnaShortcut(selection, group.intervals, group.strand);
      return;
    }
    if (group.pending) {
      const ready = (async () => {
        await selectionSequenceReady.get(selection);
        if (state.sequenceSelection !== selection) throw new Error("Selection changed");
        const resolved = selection.groups.find(item => item.identity === group.identity);
        if (!resolved || resolved.pending) throw new Error("Annotated codon sequence unavailable");
        return resolved.sequence;
      })();
      await writeSelectionClipboard(ready);
    } else await writeSelectionClipboard(group.sequence);
    reportSequenceCopy(contextEl, `Copied ${group.count.toLocaleString()} aa`);
  } catch (error) {
    if (state.sequenceSelection === selection) reportSequenceCopy(contextEl,
      error.message === "Annotated codon sequence unavailable" ? error.message : "Clipboard unavailable");
  }
}

// The annotation layer: name a selection, keep the note, see it on the map.
function annotationSection(chr, start, end) {
  const wrap = document.createElement("div"); wrap.className = "annotation-box";
  const head = document.createElement("div"); head.className = "annotation-head";
  const title = document.createElement("strong"); title.textContent = "Annotations";
  head.append(title);
  const existing = annotationsIn(chr, start, end);
  if (existing.length) { const count = document.createElement("span"); count.className = "annotation-count"; count.textContent = `${existing.length} here`; head.append(count); }
  wrap.append(head);

  const list = document.createElement("div"); list.className = "annotation-list";
  const refresh = () => { void showSequenceActions({ open: true }); draw(); };
  for (const item of existing) {
    const row = document.createElement("div"); row.className = "annotation-row";
    const dot = document.createElement("span"); dot.className = "annotation-dot"; dot.style.background = item.colour;
    const text = document.createElement("span"); text.className = "annotation-text";
    const name = document.createElement("span"); name.className = "annotation-name"; name.textContent = item.label;
    const where = document.createElement("span"); where.className = "annotation-where";
    where.textContent = `${(item.start + 1).toLocaleString()}–${item.end.toLocaleString()}${item.note ? " · " + item.note : ""}`;
    text.append(name, where);
    const go = document.createElement("button"); go.className = "tool annotation-go"; go.type = "button"; go.textContent = "Select";
    go.title = "Select this annotation's interval";
    go.onclick = () => {
      state.selectedFeature = null;
      state.sequenceSelection = { chr: item.chr, assembly: state.data?.assembly, start: item.start, end: item.end, kind: "contiguous" };
      void showSequenceActions({ open: true }); draw();
    };
    const drop = document.createElement("button"); drop.className = "tool annotation-drop"; drop.type = "button"; drop.textContent = "Delete";
    drop.title = `Delete ${item.label}`;
    drop.onclick = () => { removeAnnotation(item.id); refresh(); };
    row.append(dot, text, go, drop); list.append(row);
  }
  if (existing.length) wrap.append(list);

  const form = document.createElement("form"); form.className = "annotation-form";
  const label = document.createElement("input"); label.type = "text"; label.className = "annotation-input";
  label.placeholder = "Label this region"; label.maxLength = 60; label.value = state.annotationDraft?.label || "";
  const note = document.createElement("input"); note.type = "text"; note.className = "annotation-input annotation-note";
  note.placeholder = "Note (optional)"; note.maxLength = 160; note.value = state.annotationDraft?.note || "";
  const save = document.createElement("button"); save.type = "submit"; save.className = "tool annotation-save"; save.textContent = "Add";
  const keep = () => { state.annotationDraft = { label: label.value, note: note.value }; };
  label.oninput = keep; note.oninput = keep;
  form.onsubmit = event => {
    event.preventDefault();
    const text = label.value.trim(); if (!text) { label.focus(); return; }
    addAnnotation({ chr, start, end, label: text, note: note.value.trim() });
    state.annotationDraft = null; refresh();
  };
  form.append(label, note, save); wrap.append(form);
  return wrap;
}
async function showSequenceActions(options) {
  const selection = state.sequenceSelection; if (!selection) return;
  if (options?.open) state.sequencePanelOpen = true;
  if (selection.kind === "protein") {
    ++state.sequencePropertiesRequest;
    contextEl.innerHTML = proteinSelectionMarkup(selection);
    contextEl.classList.remove("gene-drawer", "mobile-sheet-expanded");
    contextEl.classList.add("show", "molecular-context");
    bindProteinSelectionActions(contextEl, selection);
    return;
  }
  if (selection.kind === "sequence-set") { ++state.sequencePropertiesRequest; showSequenceSet(selection); return; }
  if (selection.members) { ++state.sequencePropertiesRequest; showMultiSelection(selection); return; }
  // An interval selection on the map stays quiet: right-click it to open this panel.
  if (!state.sequencePanelOpen) return;
  const s = { ...selection }, requestId = ++state.sequencePropertiesRequest;
  let gcText = s.end - s.start <= 100_000 && state.sequenceReader ? "GC calculating…" : "GC unavailable";
  if (s.end - s.start > 100_000 || !state.sequenceReader) {
    const bins = state.gc.get(s.chr) || []; let gc = 0, canonical = 0;
    for (const bin of bins) { const overlap = Math.max(0, Math.min(s.end, bin.end) - Math.max(s.start, bin.start)); if (overlap && bin.canonicalBases) { const fraction = overlap / (bin.end - bin.start); gc += bin.gcBases * fraction; canonical += bin.canonicalBases * fraction; } }
    if (canonical) gcText = `~${(100 * gc / canonical).toFixed(1)}% GC (100 kb source bins)`;
  }
  if (state.sequenceSelection !== selection || selection.start !== s.start || selection.end !== s.end || requestId !== state.sequencePropertiesRequest) return;
  const cached = state.transcriptCache.get(state.selectedTranscript), isGeneSelection = state.selected?.[0] === s.chr && cached;
  const overlappingGenes = visibleGenes(state.genesByChr.get(s.chr) || [], s.start, s.end).filter(gene => gene[1] < s.end && gene[2] > s.start).length;
  const tileSize = state.manifest?.features?.tiles?.tileSizeBp;
  const firstTile = tileSize ? Math.floor(s.start / tileSize) : 0;
  const lastTile = tileSize ? Math.floor((s.end - 1) / tileSize) : -1;
  let transcriptDetailsReady = Boolean(tileSize);
  for (let tile = firstTile; transcriptDetailsReady && tile <= lastTile; tile++) {
    transcriptDetailsReady = state.featuresLoaded.has(`${s.chr}:${tile}`);
  }
  const annotationSummary = overlappingGenes
    ? `${overlappingGenes} overlapping genes${transcriptDetailsReady ? "" : " · transcript details not loaded for the full interval"}`
    : "Intergenic in the loaded gene catalog";
  const large = s.end - s.start > 1_000_000;
  const selected = state.selectedFeature;
  const detail = selected && (s.kind === "splice-flank" && selected.spliceBoundary !== undefined ||
    selected[1] === s.start && selected[2] === s.end) ? selected : null;
  const transcriptExon = detail?.[0] === "e" && detail[4] && detail[8]
    ? transcriptExonLabel(geneExonModel(s.chr, detail[3], state.featuresByChr.get(s.chr) || []), detail[4], detail) : "";
  const featureLabel = detail ? ({ t: "Transcript", e: detail.combinedExonId ? `${detail[5]} · combined exon ${detail.combinedExonId}` : transcriptExon ? `Transcript exon ${transcriptExon}` : detail[5], i: detail[5] || "Intron", u: detail[5], c: "Coding sequence", s: detail.spliceJunction ? (detail.spliceJunction.sharedLink ? detail[5] : "Splice junction") : "Splice site", z: "Stop codon" }[detail[0]] || "Feature") : "";
  const selectionType = detail?.spliceBoundary !== undefined ? detail[5] : detail ? (detail[4] ? `${featureLabel} · transcript ${detail[4]}` : featureLabel) : s.kind === "dna" ? `DNA · ${s.strand} strand` : s.kind === "gene-span" ? "complete genomic gene interval" : s.kind === "annotated-feature" ? `${s.featureName} · transcript ${s.transcriptId}` : isGeneSelection ? "transcript-associated genomic interval" : "contiguous genomic interval";
  const refseq = detail && state.manifest?.chromosomes?.find(item => item.name === s.chr)?.refseq, efetch = refseq && detail ? `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nuccore&id=${encodeURIComponent(refseq)}&seq_start=${s.start + 1}&seq_stop=${s.end}&strand=${detail[7] === "-" ? 2 : 1}&rettype=fasta&retmode=text` : null;
  const codingAvailable = Boolean(cached?.coding && cached.protein);
  const junction = detail?.spliceJunction || detail?.sharedIntron || (detail?.[0] === "s" ? geneExonModel(s.chr, detail[3], state.featuresByChr.get(s.chr) || []).junctions.find(candidate => candidate.start === detail[1] && candidate.end === detail[2]) : null);
  const selectionSummary = `${selectionType} · T2T-CHM13v2.0 · chr${s.chr}:${(s.start + 1).toLocaleString()}–${s.end.toLocaleString()} · ${s.end - s.start} bases · ${gcText}`;
  contextEl.innerHTML = `<strong>Sequence selection</strong><span data-selection-summary>${selectionSummary}</span>${detail ? `<span class="tx-title">${state.selected?.[4] || "Feature"} · ${featureLabel}${detail[4] ? " · transcript " + detail[4] : ""} · ${detail[7] || "?"} strand${["c", "s", "z"].includes(detail[0]) && detail[8] ? ` · phase ${detail[8]}` : ""}</span>${junction ? spliceJunctionDetail(junction, detail[4]) : ""}` : ""}<small style="display:block;color:#9ba8b2;margin-top:4px">${annotationSummary}${detail ? ` · ${detail[7] || state.selected?.[3] || "?"} strand${detail[4] ? " · " + detail[4] : ""}` : ""}</small>${detail?.[0] === "i" ? '<div class="intron-copy-actions"><button class="tool" data-copy="forward" data-copy-feature>Copy genomic DNA</button><button class="tool" data-copy="reverse" data-copy-feature-reverse>Copy reverse complement</button></div>' : ""}<details class="selection-actions"><summary>Sequence actions</summary><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="tool" data-refine="start">Refine start</button><button class="tool" data-refine="end">Refine end</button>${large ? '<button class="tool" data-download-fasta>Download FASTA</button>' : `<button class="tool" data-copy="forward" ${detail ? 'data-copy-feature' : ""}>Copy genomic DNA</button><button class="tool" data-copy="reverse" ${detail ? 'data-copy-feature-reverse' : ""}>Copy reverse complement</button><button class="tool" data-copy-fasta>Copy FASTA</button>`}${detail && detail[0] !== "t" ? '<button class="tool" data-copy-oriented>Copy transcript-oriented</button>' : ""}${junction ? '<button class="tool" data-copy-junction-flanks>Copy donor + acceptor flanks</button>' : ""}<button class="tool" data-copy-coordinates>Copy coordinates</button>${efetch ? `<a class="tool" style="display:inline-flex;align-items:center;text-decoration:none" target="_blank" rel="noreferrer" href="${efetch}">NCBI FASTA ↗</a>` : ""}${cached ? '<button class="tool" data-copy-spliced>Copy spliced transcript</button>' : ""}${codingAvailable ? '<button class="tool" data-copy-cds>Copy annotated CDS</button><button class="tool" data-copy-protein>Copy annotated protein</button>' : ""}</div></details>`;
  const accessions = [...new Set(s.transcriptAccessions || [])].sort();
  if (accessions.length > 1 && !detail?.locusGenes?.length) {
    const details = document.createElement("details"), heading = document.createElement("summary");
    heading.textContent = `${accessions.length} supporting transcript accessions`;
    details.append(heading, document.createTextNode(accessions.join(", ")));
    contextEl.append(details);
  }
  if (detail?.locusGenes?.length) {
    const members = document.createElement("div");
    for (const gene of detail.locusGenes) {
      const button = document.createElement("button");
      button.className = "tool"; button.textContent = gene[4] + " information";
      button.onclick = () => { openGeneDrawer(gene); draw(); };
      members.append(button);
    }
    const accessions = document.createElement("details"), summary = document.createElement("summary");
    const ids = [...(detail.transcriptIds || detail.spliceJunction?.transcripts || [])].sort();
    summary.textContent = `${ids.length} supporting transcript accessions`;
    accessions.append(summary, document.createTextNode(ids.join(", ")));
    contextEl.append(members, accessions);
  }
  const sheetControls = document.createElement("div");
  sheetControls.className = "mobile-sheet-controls";
  sheetControls.innerHTML = '<button class="tool" aria-expanded="false">Expand</button><button class="tool">Close</button>';
  contextEl.classList.remove("mobile-sheet-expanded");
  const [expand, close] = sheetControls.children;
  expand.onclick = () => {
    const expanded = contextEl.classList.toggle("mobile-sheet-expanded");
    expand.setAttribute("aria-expanded", String(expanded));
    expand.textContent = expanded ? "Collapse" : "Expand";
  };
  close.onclick = () => {
    state.sequencePropertiesRequest++;
    contextEl.classList.remove("show", "mobile-sheet-expanded");
  };
  contextEl.prepend(sheetControls);
  if (detail?.combinedExons?.some(exon => exon.start !== s.start || exon.end !== s.end)) {
    const alternatives = document.createElement("details");
    const label = document.createElement("summary");
    label.textContent = "Transcript exon intervals";
    alternatives.append(label);
    for (const exon of detail.combinedExons) {
      const button = document.createElement("button");
      button.className = "result";
      button.textContent = `${(exon.start + 1).toLocaleString()}–${exon.end.toLocaleString()} · ${[...exon.transcripts].join(", ")}`;
      button.onclick = () => {
        const feature = ["e", exon.start, exon.end, detail[3], "", "Annotated transcript exon", "exon", detail[7]];
        feature.sharedExon = exon;
        activateFeature(feature);
      };
      alternatives.append(button);
    }
    contextEl.append(alternatives);
  }
  if (s.transcriptAccessions?.length) {
    const support = document.createElement("small");
    support.textContent = "Supporting accessions: " + s.transcriptAccessions.join(", ");
    contextEl.querySelector("[data-selection-summary]").after(support);
  }
  if (state.selectedFeature?.spliceBoundary !== undefined) {
    const label = document.createElement("label"), select = document.createElement("select"); label.textContent = "Splice flank ±"; label.style.cssText = "display:inline-flex;align-items:center;gap:4px;color:#aebbc3"; select.style.cssText = "height:28px;background:#0b1218;color:#e7edf2;border:1px solid #34424b;border-radius:5px";
    for (const bp of [2, 6, 10, 20, 50]) { const option = document.createElement("option"); option.value = bp; option.textContent = bp; option.selected = bp === state.spliceFlank; select.append(option); }
    label.append(select); contextEl.querySelector("[data-copy-coordinates]").parentElement.append(label);
    select.onchange = () => { state.spliceFlank = Number(select.value); const boundary = state.selectedFeature.spliceBoundary; state.sequenceSelection.start = clamp(boundary - state.spliceFlank, 0, state.focus.length - 1); state.sequenceSelection.end = clamp(boundary + state.spliceFlank, state.sequenceSelection.start + 1, state.focus.length); showSequenceActions(); draw(); };
  }
  contextEl.classList.remove("gene-drawer"); contextEl.classList.add("show", "molecular-context");
  contextEl.querySelector('[data-copy="forward"]')?.addEventListener("click", () => copySequence(false));
  contextEl.querySelector('[data-copy="reverse"]')?.addEventListener("click", () => copySequence(true));
  contextEl.querySelector("[data-copy-fasta]")?.addEventListener("click", () => copyFasta());
  contextEl.querySelector("[data-download-fasta]")?.addEventListener("click", () => downloadFasta());
  contextEl.querySelector("[data-copy-coordinates]").onclick = () => navigator.clipboard.writeText(`chr${s.chr}:${s.start + 1}-${s.end}`);
  contextEl.querySelectorAll("[data-refine]").forEach(button => button.onclick = () => showEndpointMagnifier(button.dataset.refine));
  contextEl.querySelector("[data-copy-spliced]")?.addEventListener("click", () => navigator.clipboard.writeText(cached.transcript));
  contextEl.querySelector("[data-copy-oriented]")?.addEventListener("click", () =>
    s.kind === "splice-flank" ? copySequence(detail[7] === "-") : copyFeatureSequence(detail, detail[7] === "-"));
  contextEl.append(annotationSection(s.chr, s.start, s.end));
  contextEl.querySelector("[data-copy-junction-flanks]")?.addEventListener("click", () => copyJunctionFlanks(junction));
  contextEl.querySelector("[data-copy-cds]")?.addEventListener("click", () => navigator.clipboard.writeText(cached.coding));
  contextEl.querySelector("[data-copy-protein]")?.addEventListener("click", () => navigator.clipboard.writeText(cached.protein));
  if (s.end - s.start <= 100_000 && state.sequenceReader) {
    state.sequenceReader.fetchSequence(s.chr, s.start, s.end).then(sequence => {
      if (requestId !== state.sequencePropertiesRequest || state.sequenceSelection !== selection || selection.start !== s.start || selection.end !== s.end) return;
      const canonical = sequence.match(/[ACGT]/gi)?.length || 0, gc = sequence.match(/[GC]/gi)?.length || 0;
      gcText = canonical ? `GC ${(100 * gc / canonical).toFixed(1)}% of ${canonical.toLocaleString()} canonical bases` : "GC unavailable";
      const summary = contextEl.querySelector("[data-selection-summary]"); if (summary) summary.textContent = `${selectionType} · T2T-CHM13v2.0 · chr${s.chr}:${(s.start + 1).toLocaleString()}–${s.end.toLocaleString()} · ${s.end - s.start} bases · ${gcText}`;
    }).catch(() => {
      if (requestId !== state.sequencePropertiesRequest || state.sequenceSelection !== selection || selection.start !== s.start || selection.end !== s.end) return;
      const summary = contextEl.querySelector("[data-selection-summary]"); if (summary) summary.textContent = `${selectionType} · T2T-CHM13v2.0 · chr${s.chr}:${(s.start + 1).toLocaleString()}–${s.end.toLocaleString()} · ${s.end - s.start} bases · GC unavailable`;
    });
  }
}
async function copyJunctionFlanks(junction) {
  if (!junction || !state.sequenceReader) return;
  const flank = state.spliceFlank, donor = junction.strand === "+" ? junction.start : junction.end, acceptor = junction.strand === "+" ? junction.end : junction.start;
  const windows = await Promise.all([donor, acceptor].map(boundary => state.sequenceReader.fetchSequence(state.focus.name, Math.max(0, boundary - flank), Math.min(state.focus.length, boundary + flank))));
  const orient = sequence => junction.strand === "+" ? sequence : sequence.replace(/[ACGTN]/g, base => ({ A: "T", C: "G", G: "C", T: "A", N: "N" })[base]).split("").reverse().join("");
  await navigator.clipboard.writeText(`>${state.selected?.[4] || "gene"} donor ${donor} ${junction.strand}\n${orient(windows[0])}\n>${state.selected?.[4] || "gene"} acceptor ${acceptor} ${junction.strand}\n${orient(windows[1])}`);
}
// reverse: true = bottom strand, false = top strand, unset = plain Copy.
async function copySelectionShortcut(selection, reverse) {
  const groups = selection.groups || [];
  const dna = groups.filter(group => group.type === "dna");
  const proteins = groups.filter(group => group.type !== "dna");
  if (proteins.length > 1) {
    const options = contextEl.querySelector(".selection-actions");
    if (options) options.open = true;
    reportSequenceCopy(contextEl, "Choose a sequence to copy");
    return;
  }
  // Plain Copy of DNA with its protein uses the coding strand, so both read in the same direction.
  const bottomStrand = reverse ?? (dna.length > 0 && proteins[0]?.strand === "-");
  const intervals = groups.length ? mergeSequenceIntervals(dna.flatMap(group => group.intervals)) :
    selection.kind === "protein" ? [] : selectionIntervals(selection);
  try {
    if (!intervals.length && proteins[0] && !proteins[0].pending) {
      await writeSelectionClipboard(proteins[0].sequence);
      reportSequenceCopy(contextEl, `Copied ${proteins[0].count.toLocaleString()} aa`);
      return;
    }
    const sequence = (async () => {
      await selectionSequenceReady.get(selection);
      if (state.sequenceSelection !== selection) throw new Error("Selection changed");
      const proteinGroup = selection.groups?.find(group => group.type !== "dna");
      if (proteinGroup?.pending) throw new Error("Annotated codon sequence unavailable");
      const protein = selection.kind === "protein" ? proteinSelectionContent(selection).protein : proteinGroup?.sequence;
      const parts = intervals.length ? await extractSelectionIntervals(selection, intervals) : [];
      const top = parts.join("");
      return [bottomStrand ? reverseComplement(top) : top, protein].filter(Boolean).join("\n\n");
    })();
    await writeSelectionClipboard(sequence);
    reportSequenceCopy(contextEl, `Copied ${(await sequence).replaceAll("\n", "").length.toLocaleString()} characters`);
  } catch (error) {
    if (state.sequenceSelection === selection) reportSequenceCopy(contextEl,
      error.message === "Annotated codon sequence unavailable" ? error.message : "Clipboard unavailable");
  }
}

async function copySelectedDnaShortcut(selection, intervals = selectionIntervals(selection), strand = selection.strand) {
  if (!state.sequenceReader) return;
  try {
    const sequence = extractSelectionIntervals(selection, intervals).then(parts => {
      if (state.sequenceSelection !== selection) throw new Error("Selection changed");
      const dna = parts.join("");
      return strand === "-" ? reverseComplement(dna) : dna;
    });
    await writeSelectionClipboard(sequence);
    reportSequenceCopy(contextEl, `Copied ${(await sequence).length.toLocaleString()} nt`);
  } catch {
    if (state.sequenceSelection === selection) reportSequenceCopy(contextEl, "Clipboard unavailable");
  }
}

async function copySequence(reverse = false) {
  const selection = state.sequenceSelection; if (!selection || !state.sequenceReader) return;
  if (selection.kind === "sequence-set") return;
  if (selection.members) {
    const sequences = await extractSelectionIntervals(selection);
    if (state.sequenceSelection === selection) await navigator.clipboard.writeText(sequences.map(sequence =>
      reverse ? reverseComplement(sequence) : sequence).join("\n"));
    return;
  }
  const sequence = (await extractSelectionIntervals(selection))[0];
  const text = reverse ? reverseComplement(sequence) : sequence;
  await navigator.clipboard.writeText(text);
}
async function copyFasta() {
  const selection = state.sequenceSelection; if (!selection || !state.sequenceReader) return;
  if (selection.end - selection.start > 1_000_000) return downloadFasta();
  const sequence = await state.sequenceReader.fetchSequence(selection.chr, selection.start, selection.end);
  const header = `>T2T-CHM13v2.0 chr${selection.chr}:${selection.start + 1}-${selection.end}`;
  await navigator.clipboard.writeText(`${header}\n${sequence.match(/.{1,70}/g)?.join("\n") || ""}`);
}
async function downloadFasta() {
  const selection = state.sequenceSelection; if (!selection || !state.sequenceReader) return;
  const snapshot = { ...selection }, parts = [`>T2T-CHM13v2.0 chr${snapshot.chr}:${snapshot.start + 1}-${snapshot.end}\n`];
  for (let start = snapshot.start; start < snapshot.end; start += 100_000) {
    if (state.sequenceSelection !== selection || selection.start !== snapshot.start || selection.end !== snapshot.end) return;
    parts.push(await state.sequenceReader.fetchSequence(snapshot.chr, start, Math.min(snapshot.end, start + 100_000)));
  }
  const blob = new Blob([parts.map((part, i) => i ? part.match(/.{1,70}/g)?.join("\n") + "\n" : part).join("")], { type: "text/plain" });
  const link = document.createElement("a"), url = URL.createObjectURL(blob); link.href = url; link.download = `T2T_chr${snapshot.chr}_${snapshot.start + 1}-${snapshot.end}.fa`; link.click(); URL.revokeObjectURL(url);
}
async function showEndpointMagnifier(endpoint, coordinate = null, moveEndpoint = true) {
  if (!state.focus || !state.sequenceReader || !state.sequenceSelection || state.sequenceSelection.chr !== state.focus.name) return;
  state.activeEndpoint = endpoint;
  const selection = state.sequenceSelection, endpointBp = endpoint === "start" ? selection.start : selection.end - 1;
  const center = clamp(Math.round(coordinate ?? endpointBp), 0, state.focus.length - 1);
  if (moveEndpoint && coordinate != null) { if (endpoint === "start") selection.start = Math.min(center, selection.end - 1); else selection.end = Math.max(selection.start + 1, center + 1); }
  state.magnifierCenter = center;
  const chr = state.focus, bp = endpoint === "start" ? selection.start : selection.end - 1, token = ++state.magnifierToken;
  const start = Math.max(0, center - 20), end = Math.min(chr.length, start + 41);
  let panel = document.querySelector("#endpoint-magnifier");
  if (!panel) { panel = document.createElement("section"); panel.id = "endpoint-magnifier"; panel.className = "glass endpoint-magnifier"; document.body.append(panel); }
  panel.innerHTML = `<header><strong>${endpoint} endpoint</strong><span>chr${chr.name}:${(bp + 1).toLocaleString()}</span><button class="tool" data-snap>${state.snapEnabled ? "Snap on" : "Snap off"}</button><button class="tool" data-close aria-label="Close endpoint magnifier">×</button></header><div class="magnifier-actions"><button class="tool" data-pan="-20">−20 bp</button><button class="tool" data-pan="20">+20 bp</button></div><div class="magnifier-bases">Loading reference bases…</div><div class="magnifier-annotations"></div><small>Arrow keys: ±1 bp · Shift+arrow: ±10 bp · Alt disables snapping</small>`;
  panel.hidden = false;
  panel.querySelector("[data-close]").onclick = () => { panel.hidden = true; state.magnifierToken++; state.activeEndpoint = null; };
  panel.querySelector("[data-snap]").onclick = e => { state.snapEnabled = !state.snapEnabled; if (snapSettingEl) snapSettingEl.checked = state.snapEnabled; saveAtlasSetting("snap", state.snapEnabled); e.currentTarget.textContent = state.snapEnabled ? "Snap on" : "Snap off"; };
  panel.querySelectorAll("[data-pan]").forEach(button => button.onclick = () => showEndpointMagnifier(endpoint, clamp((state.magnifierCenter ?? bp) + Number(button.dataset.pan), 0, chr.length - 1), false));
  if (state.view) {
    const rect = canvas.getBoundingClientRect(), point = state.view.worldToScreen({ x: bp + .5, y: 0 }), panelRect = panel.getBoundingClientRect();
    const left = point.x + rect.left + 14 + panelRect.width <= innerWidth ? point.x + rect.left + 14 : point.x + rect.left - panelRect.width - 14;
    panel.style.transform = "none"; panel.style.left = `${clamp(left, 8, innerWidth - panelRect.width - 8)}px`; panel.style.top = `${clamp(point.y + rect.top - panelRect.height - 14, 8, innerHeight - panelRect.height - 8)}px`;
  }
  draw();
  try {
    const sequence = await state.sequenceReader.fetchSequence(chr.name, start, end);
    if (token !== state.magnifierToken || state.focus?.name !== chr.name || state.sequenceSelection !== selection) return;
    const bases = panel.querySelector(".magnifier-bases"); bases.replaceChildren();
    for (let i = 0; i < sequence.length; i++) {
      const pos = start + i, button = document.createElement("button"); button.type = "button"; button.className = `magnifier-base${pos === bp ? " active" : ""}`; button.textContent = sequence[i]; button.title = `chr${chr.name}:${(pos + 1).toLocaleString()}`; button.style.color = dnaColor(sequence[i]);
      button.onclick = () => showEndpointMagnifier(endpoint, pos); bases.append(button);
    }
    const features = visibleFeatures(state.featuresByChr.get(chr.name) || [], start, end).filter(f => ["e", "c", "s", "z"].includes(f[0]) && (!state.selectedTranscript || f[4] === state.selectedTranscript));
    const annotations = new Set();
    for (const feature of features) for (const edge of [feature[1], feature[2]]) if (edge >= start && edge <= end) annotations.add(`${({ e: "exon", c: "CDS", s: "start", z: "stop" })[feature[0]]} boundary · ${(edge + 1).toLocaleString()}`);
    panel.querySelector(".magnifier-annotations").textContent = [...annotations].slice(0, 8).join(" · ") || "No selected-transcript boundary in this 41 bp window";
  } catch (error) { if (token === state.magnifierToken) panel.querySelector(".magnifier-bases").textContent = `Reference sequence unavailable: ${error.message}`; }
}
function matchGenes(q, limit) {
  const matches = state.data.genes.filter(g => g[4].toLowerCase().includes(q) || g[5].toLowerCase().includes(q));
  matches.sort((a, b) => {
    const score = gene => gene[4].toLowerCase() === q ? 0 : gene[5].toLowerCase() === q ? 1 : 2;
    return score(a) - score(b) || a[4].localeCompare(b[4]) || a[0].localeCompare(b[0]) || a[1] - b[1];
  });
  return matches.slice(0, limit);
}
const drawerSearch = document.querySelector("#drawer-search"), drawerSearchResults = document.querySelector("#drawer-search-results");
let drawerSearchIndex = 0;
function openDrawerGene(gene) {
  const maximized = geneDrawerEl.classList.contains("maximized");
  drawerSearch.value = ""; drawerSearchResults.hidden = true; drawerSearch.blur();
  void navigateGene(gene); setDrawerMaximized(maximized);
}
function updateDrawerSearch() {
  const q = drawerSearch.value.trim().toLowerCase(), matches = q && state.data ? matchGenes(q, 8) : [];
  drawerSearchIndex = 0; drawerSearchResults.hidden = !q;
  drawerSearchResults.replaceChildren(...matches.map((gene, index) => {
    const button = document.createElement("button"), place = document.createElement("small");
    button.type = "button"; button.classList.toggle("active", !index); place.textContent = `chr${gene[0]} · ${geneBiotypeLabel(gene)}`;
    button.append(gene[4], place); button.onclick = () => openDrawerGene(gene);
    return button;
  }));
  if (q && !matches.length) drawerSearchResults.textContent = "No matching gene";
}
drawerSearch.oninput = updateDrawerSearch;
drawerSearch.onfocus = updateDrawerSearch;
drawerSearch.onkeydown = event => {
  const buttons = [...drawerSearchResults.querySelectorAll("button")];
  if (event.key === "Escape") { event.stopPropagation(); drawerSearch.value = ""; drawerSearchResults.hidden = true; drawerSearch.blur(); }
  else if (event.key === "Enter") buttons[drawerSearchIndex]?.click();
  else if (["ArrowDown", "ArrowUp"].includes(event.key) && buttons.length) {
    event.preventDefault(); buttons[drawerSearchIndex].classList.remove("active");
    drawerSearchIndex = (drawerSearchIndex + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length;
    buttons[drawerSearchIndex].classList.add("active");
  }
};
document.addEventListener("pointerdown", event => { if (!event.target.closest(".drawer-search")) drawerSearchResults.hidden = true; });
function updateResults(query) {
  const q = query.trim().toLowerCase(); resultsEl.replaceChildren(); if (!q || !state.data) { resultsEl.style.display = "none"; return; }
  const tokens = splitGeneTokens(query), coordinateInput = /^(?:chr)?(?:[0-9]{1,2}|x|y):[0-9,]+(?:-[0-9,]+)?$/i.test(query.trim());
  if (tokens.length > 1 && !coordinateInput) {
    const note = document.createElement("div"); note.className = "result"; note.textContent = `${tokens.length} identifiers · resolve and add as a gene set`;
    const add = document.createElement("button"); add.className = "result"; add.textContent = "Add gene list"; add.onclick = () => { resultsEl.style.display = "none"; submitGeneList(query); };
    resultsEl.append(note, add); resultsEl.style.display = "block"; return;
  }
  const coordinate = q.match(/^(?:chr)?([0-9]{1,2}|x|y):([0-9,]+)(?:-([0-9,]+))?$/i);
  if (coordinate) {
    const name = coordinate[1].toUpperCase(), chr = state.data.chromosomes.find(c => c.name.toUpperCase() === name), start = Number(coordinate[2].replaceAll(",", "")), end = Number((coordinate[3] || coordinate[2]).replaceAll(",", ""));
    if (chr && start <= chr.length && end <= chr.length) { const b = document.createElement("button"); b.className = "result"; b.textContent = `chr${chr.name}:${start.toLocaleString()}–${end.toLocaleString()}`; b.onclick = () => {
      resultsEl.style.display = "none"; state.selected = null; state.selectedFeature = null; state.selectedTranscript = null; if (state.sequenceSelection?.kind !== "multi-feature") state.sequenceSelection = null; contextEl.classList.remove("show"); document.querySelector("#endpoint-magnifier")?.setAttribute("hidden", "");
      const span = Math.max(1, end - start), destination = span <= 2_500 ? "sequence" : span <= 10_000_000 ? "neighborhood" : "chromosome";
      const targetScale = Math.min(MAX_BASE_PIXELS, canvas.clientWidth / span);
      state.viewpoint = destination;
      focusAt(chr, (start + end) / 2, undefined, Math.max(1, targetScale / baseScaleFor(chr)), false);
      syncViewpointFromCamera(); showLegend(); draw();
    }; resultsEl.append(b); resultsEl.style.display = "block"; return; }
  }
  const matches = matchGenes(q, 12);
  if (!matches.length) {
    const note = document.createElement("div"); note.className = "result"; note.textContent = "No local symbol match. Try HGNC alias resolution.";
    const resolve = document.createElement("button"); resolve.className = "result"; resolve.textContent = `Resolve “${query.trim()}” with HGNC`; resolve.onclick = () => resolveSingleIdentifier(query.trim());
    resultsEl.append(note, resolve); resultsEl.style.display = "block"; return;
  }
  for (const gene of matches) { const b = document.createElement("button"); b.className = "result"; b.innerHTML = `${gene[4]}<small>chr${gene[0]}:${(gene[1] + 1).toLocaleString()}–${gene[2].toLocaleString()} · ${geneBiotypeLabel(gene)}</small>`; b.onclick = () => { resultsEl.style.display = "none"; navigateGene(gene); }; resultsEl.append(b); }
  resultsEl.style.display = "block";
}
function parseGeneInput(text) { const raw = String(text).split(/[\s,;]+/).map(value => value.trim()).filter(Boolean), seen = new Set(), tokens = []; let duplicates = 0; for (const token of raw) { const key = token.toLowerCase(); if (seen.has(key)) duplicates++; else { seen.add(key); tokens.push(token); } } return { tokens, duplicates, entries: raw.length }; }
function splitGeneTokens(text) { return parseGeneInput(text).tokens; }
function isGeneListInput(text) { return splitGeneTokens(text).length > 1 && !/^(?:chr)?(?:[0-9]{1,2}|x|y):[0-9,]+(?:-[0-9,]+)?$/i.test(String(text).trim()); }
function persistGeneSets() { localStorage.setItem("genome-atlas-gene-sets", JSON.stringify(state.geneSets)); }
function localGeneMatch(identifier) {
  const direct = state.genesById.get(identifier.toLowerCase()); if (direct) return [direct];
  const tx = [...state.featuresByChr.values()].flat().find(feature => feature[0] === "t" && feature[4].toLowerCase() === identifier.toLowerCase());
  return tx ? state.data.genes.filter(gene => gene[0] === tx[0] && gene[5] === tx[3]) : [];
}
async function resolveIdentifier(identifier) {
  const local = localGeneMatch(identifier); if (local.length) return { matches: local, via: "T2T RefSeq" };
  if (!state.providers) return { matches: [], via: "local reference only" };
  try {
    const records = await state.providers.resolve("hgnc", identifier);
    const symbols = [...new Set(records.map(record => record.symbol).filter(Boolean))];
    const matches = symbols.flatMap(symbol => localGeneMatch(symbol));
    return { matches: [...new Map(matches.map(gene => [gene[5], gene])).values()], via: "HGNC alias → T2T RefSeq", records };
  } catch (error) { return { matches: [], via: `HGNC unavailable (${error.message})` }; }
}
async function submitGeneList(text, name, color = null, editId = null) {
  const parsed = parseGeneInput(text), { tokens } = parsed, resolved = [], ambiguous = [], unmatched = [];
  for (let offset = 0; offset < tokens.length; offset += 6) {
    const batch = await Promise.all(tokens.slice(offset, offset + 6).map(async token => ({ token, result: await resolveIdentifier(token) })));
    for (const { token, result } of batch) { if (result.matches.length === 1) resolved.push(result.matches[0]); else if (result.matches.length > 1 || (result.records?.length || 0) > 1) ambiguous.push(token); else unmatched.push(token); }
  }
  const unique = [...new Map(resolved.map(gene => [String(gene[5]), gene])).values()];
  const duplicateCount = parsed.duplicates + Math.max(0, resolved.length - unique.length);
  if (unique.length) {
    let set = editId ? state.geneSets.find(item => item.id === editId) : null;
    if (set) { set.name = name || set.name; set.color = color || set.color; set.genes = unique.map(gene => String(gene[5])); }
    else { set = { id: crypto.randomUUID(), name: name || `Gene set ${state.geneSets.length + 1}`, color: color || geneSetColors[state.geneSets.length % geneSetColors.length], visible: true, genes: unique.map(gene => String(gene[5])) }; state.geneSets.push(set); }
    state.activeGeneSet = set.id; persistGeneSets(); renderGeneSets(); draw();
  }
  const status = document.querySelector("#set-status");
  if (status) status.textContent = `${unique.length} resolved · ${unmatched.length} unmatched · ${ambiguous.length} ambiguous · ${duplicateCount} duplicate entr${duplicateCount === 1 ? "y" : "ies"}${ambiguous.length ? ` · ${ambiguous.join(", ")}` : ""}${unmatched.length ? ` · ${unmatched.join(", ")}` : ""}`;
  document.querySelector("#sets-panel").hidden = false; document.querySelector("#sets-toggle").setAttribute("aria-expanded", "true");
  return { resolved: unique.length, unmatched, ambiguous, duplicates: duplicateCount };
}
async function resolveSingleIdentifier(query) {
  resultsEl.style.display = "none"; const result = await resolveIdentifier(query);
  if (result.matches.length === 1) navigateGene(result.matches[0]);
  else { resultsEl.textContent = result.matches.length ? `${query}: ambiguous HGNC match` : `${query}: no assembly-compatible T2T match`; resultsEl.style.display = "block"; }
}
function renderGeneSets() {
  const panel = document.querySelector("#sets-panel"), list = document.querySelector("#gene-set-list");
  document.querySelector("#sets-toggle").textContent = `Gene sets · ${state.geneSets.reduce((sum, set) => sum + set.genes.length, 0)}`;
  list.replaceChildren();
  for (const set of state.geneSets) {
    const section = document.createElement("section"); section.className = "gene-set";
    const header = document.createElement("header"), visible = document.createElement("input"); visible.type = "checkbox"; visible.checked = set.visible !== false; visible.setAttribute("aria-label", `Show ${set.name}`); visible.onchange = () => { set.visible = visible.checked; persistGeneSets(); draw(); if (state.viewMode === "nucleus") syncSpatialSelections(); };
    const name = document.createElement("strong"); name.textContent = set.name; name.style.flex = "1";
    const count = document.createElement("span"); count.className = "set-count"; count.textContent = `${set.genes.length} genes`;
    const color = document.createElement("input"); color.type = "color"; color.value = set.color; color.setAttribute("aria-label", "Gene set color"); color.onchange = () => { set.color = color.value; persistGeneSets(); renderGeneSets(); draw(); if (state.viewMode === "nucleus") syncSpatialSelections(); };
    const menu = document.createElement("details"); menu.className = "set-menu"; menu.innerHTML = '<summary aria-label="Gene set menu">⋯</summary><div class="set-menu-actions"><button type="button" data-edit>Edit genes / rename</button><button type="button" data-copy>Copy symbols</button><button type="button" data-remove>Remove set</button></div>';
    menu.querySelector("[data-edit]").onclick = () => { menu.open = false; openGeneSetEditor(set); };
    menu.querySelector("[data-copy]").onclick = async () => { menu.open = false; await navigator.clipboard?.writeText(set.genes.map(id => state.genesById.get(id.toLowerCase())?.[4] || id).join("\n")); document.querySelector("#set-status").textContent = `Copied ${set.genes.length} gene symbols.`; };
    menu.querySelector("[data-remove]").onclick = () => { state.geneSets = state.geneSets.filter(item => item !== set); persistGeneSets(); renderGeneSets(); draw(); };
    header.append(visible, name, count, color, menu); section.append(header);
    const items = document.createElement("div"); items.className = "gene-set-list";
    for (const id of set.genes) { const gene = state.genesById.get(id.toLowerCase()); if (!gene) continue; const chip = document.createElement("span"); chip.className = "gene-set-item"; chip.style.borderColor = `${set.color}88`; chip.style.cursor = "pointer"; chip.title = `Open ${gene[4]} in the current genome view`; chip.innerHTML = `<span style="color:${set.color}">●</span> ${gene[4]} <button aria-label="Remove ${gene[4]}">×</button>`; chip.onclick = event => { if (event.target.tagName !== "BUTTON") navigateGene(gene); }; chip.querySelector("button").onclick = event => { event.stopPropagation(); set.genes = set.genes.filter(value => value !== id); persistGeneSets(); renderGeneSets(); draw(); if (state.viewMode === "nucleus") syncSpatialSelections(); }; items.append(chip); }
    section.append(items); list.append(section);
  }
}
function openGeneSetEditor(set = null) {
  const editor = document.querySelector("#set-editor"); editor.dataset.editId = set?.id || "";
  document.querySelector("#set-editor-title").textContent = set ? `Edit ${set.name}` : "Add gene set";
  document.querySelector("#set-editor-name").value = set?.name || "";
  document.querySelector("#set-editor-genes").value = set ? set.genes.map(id => state.genesById.get(id.toLowerCase())?.[4] || id).join("\n") : "";
  document.querySelector("#set-editor-color").value = set?.color || geneSetColors[state.geneSets.length % geneSetColors.length];
  editor.hidden = false; document.querySelector("#set-editor-genes").focus();
}
// ---- Tracks under the map ------------------------------------------------------
const TRACK_STORE = "genome-atlas-tracks-v1", TRACK_LIST_STORE = "genome-atlas-track-list-v2", TRACK_GENOME = "hs1", MOTIF_TRACK = "atlas:rbp";
// Ready-made picks by subject. Tracks marked hg38 are lined up with this genome by sequence before they are drawn.
const TRACK_GROUPS = [
  ["Genes", [["ncbiRefSeqCurated", "RefSeq genes", "genes", "hs1"], ["catLiftOffGenesV1", "CAT/Liftoff genes", "genes", "hs1"], ["ncbiRefSeqOther", "Other RefSeq features", "intervals", "hs1"], ["crisprHs1", "CRISPR targets", "intervals", "hs1"], ["unipDomain", "Protein domains (UniProt)", "intervals", "hs1"]]],
  ["Regulation", [["cCREregistry", "Promoters and enhancers (ENCODE cCREs)", "intervals", "hg38"], ["encRegTfbsClustered", "Transcription factor clusters", "intervals", "hg38"], ["jaspar2026", "Transcription factor motifs (JASPAR)", "intervals", "hg38"], ["cpgIslandExt", "CpG islands", "intervals", "hs1"], ["T2T_Encode_LOPeaks_22Rv1_CTCF", "CTCF peaks (22Rv1)", "intervals", "hs1"], ["wgEncodeReg4DnaseAllBrain", "Open chromatin, brain (DNase)", "signal", "hg38"], ["wgEncodeReg4DnaseAllBlood", "Open chromatin, blood (DNase)", "signal", "hg38"]]],
  ["Chromatin marks", [["T2T_Encode_LOPeaks_22Rv1_H3K27ac", "H3K27 acetylation peaks (22Rv1)", "intervals", "hs1"], ["T2T_Encode_Coverage_22Rv1_H3K27ac", "H3K27 acetylation signal (22Rv1)", "signal", "hs1"], ["wgEncodeReg4MarkH3k27acAllBrain", "H3K27 acetylation, brain", "signal", "hg38"], ["wgEncodeReg4MarkH3k4me3AllBrain", "H3K4 trimethylation, brain", "signal", "hg38"], ["epicV2illuminaMethylation", "DNA methylation probes (EPIC v2)", "intervals", "hg38"], ["hmaSummaryUnmethylated", "Unmethylated regions", "intervals", "hg38"]]],
  ["RNA", [["rnaseq_default", "RNA-seq (CHM13)", "signal", "hs1"], ["proseq_default_POS", "PRO-seq, forward", "signal", "hs1"], ["proseq_default_NEG", "PRO-seq, reverse", "signal", "hs1"], ["gtexCovWholeBlood", "GTEx RNA-seq, whole blood", "signal", "hg38"], ["gtexCovBrainCortex", "GTEx RNA-seq, brain cortex", "signal", "hg38"], ["gtexCovLiver", "GTEx RNA-seq, liver", "signal", "hg38"], ["gtexCovMuscleSkeletal", "GTEx RNA-seq, skeletal muscle", "signal", "hg38"]]],
  ["Variation", [["clinvarMain", "ClinVar variants", "intervals", "hg38"], ["clinvarCnv", "ClinVar large changes", "intervals", "hg38"], ["dbSnp155Common", "Common variants (dbSNP 155)", "intervals", "hg38"], ["omimAvSnp", "OMIM alleles", "intervals", "hg38"], ["hprc2v21Sv", "Structural variants (HPRC)", "intervals", "hs1"], ["sedefSegDups", "Segmental duplications", "intervals", "hs1"], ["t2tRepeatMasker", "Repeats", "intervals", "hs1"]]],
  ["Sequence", [["gc5Base", "GC %", "signal", "hs1"], ["phyloP241wayBW", "Conservation, 241 mammals", "signal", "hg38"], ["umap100Quantitative", "Mappability (100-mers)", "signal", "hs1"], ["censat", "Centromere satellites", "intervals", "hs1"], ["microsatellites_AT", "AT microsatellites", "signal", "hs1"]]],
  ["Motifs", [[MOTIF_TRACK, "RNA-binding protein motifs", "intervals", "local"], ["motif:CANNTG", "E-box · CANNTG", "intervals", "local"], ["motif:TATAWAWR", "TATA box · TATAWAWR", "intervals", "local"], ["motif:GGGNGGGNGGGNGGG", "G-quadruplex", "intervals", "local"], ["motif:AATAAA", "Poly(A) signal · AATAAA", "intervals", "local"]]],
];
const TRACK_PICKS = TRACK_GROUPS.flatMap(([, list]) => list);
const pickOf = id => TRACK_PICKS.find(item => item[0] === id);
const TRACK_COLORS = ["#6aaef5", "#3fc78f", "#d99a1c", "#c87bd6", "#e2687f", "#5ccfd0", "#b9b86a", "#e2924d"];
const trackCache = new Map(), bridgeCache = new Map(), chainCache = new Map();
const OTHER_GENOMES = { hg38: { chain: "t2tHg38LiftOver", name: "GRCh38" }, hg19: { chain: "t2tHg19LiftOver", name: "GRCh37" } };
// A rough place to look on the older genome, from UCSC's chain for this part of the chromosome.
async function roughPlace(assembly, chrom, from, to) {
  const key = `${assembly}:${chrom}:${Math.floor(from / 5e6)}`;
  if (!chainCache.has(key)) chainCache.set(key, drawerJson(`https://api.genome.ucsc.edu/getData/track?genome=hs1;track=${OTHER_GENOMES[assembly].chain};chrom=chr${chrom};start=${Math.floor(from / 5e6) * 5e6};end=${Math.floor(from / 5e6) * 5e6 + 5e6}`).then(answer => answer[OTHER_GENOMES[assembly].chain] || []).catch(() => []));
  const chains = await chainCache.get(key), middle = (from + to) / 2;
  const chain = chains.filter(item => item.chromStart <= middle && item.chromEnd >= middle).sort((a, b) => b.chainScore - a.chainScore)[0] || chains[0];
  if (!chain) throw new Error("No chain to the older genome here");
  const at = place => chain.qStart + (place - chain.chromStart) * (chain.qEnd - chain.qStart) / Math.max(1, chain.chromEnd - chain.chromStart);
  return { chrom: String(chain.qName).replace(/^chr/, ""), from: at(from), to: at(to) };
}
/**
 * Where a stretch of this genome sits on an older one, found by matching 30-base words, so that features come back in T2T coordinates.
 * Returns { chrom, start, end, anchors } where each anchor is [place here, place there].
 */
async function assemblyBridge(assembly, chrom, want, until) {
  const block = 100_000, from = Math.floor(want / block) * block, to = Math.max(from + block, Math.ceil(until / block) * block);
  const key = `${assembly}:${chrom}:${from}-${to}`;
  if (bridgeCache.has(key)) return bridgeCache.get(key);
  const work = (async () => {
    const rough = await roughPlace(assembly, chrom, from, to), margin = Math.max(20_000, (to - from) * .05);
    const low = Math.max(0, Math.round(Math.min(rough.from, rough.to) - margin)), high = Math.round(Math.max(rough.from, rough.to) + margin);
    // UCSC's chain on its own gives a placing good to within a few hundred bases. It is the fallback
    // whenever matching the sequence word for word is out of reach, so a track is placed rather than refused.
    const byChain = () => ({ chrom: rough.chrom, start: Math.max(0, Math.round(Math.min(rough.from, rough.to)) - 2000), end: Math.round(Math.max(rough.from, rough.to)) + 2000,
      anchors: [[from, Math.round(rough.from)], [to, Math.round(rough.to)]], rough: true });
    if (high - low > 1_200_000) return byChain();
    let here, there;
    try { [here, there] = await Promise.all([fetchTranscriptRange(chrom, from, to).then(text => text.toUpperCase()), olderSequence(assembly, rough.chrom, low, high)]); }
    catch { return byChain(); }
    const step = Math.max(300, Math.round((to - from) / 250)), anchors = [];
    for (let at = 0; at + 30 <= here.length; at += step) {
      const word = here.slice(at, at + 30); if (/N/.test(word)) continue;
      const found = there.dna.indexOf(word); if (found < 0 || there.dna.indexOf(word, found + 1) >= 0) continue;
      anchors.push([from + at, low + found]);
    }
    if (anchors.length < 3) return byChain();
    const shifts = anchors.map(([mine, theirs]) => theirs - mine).sort((a, b) => a - b), middle = shifts[shifts.length >> 1];
    const kept = anchors.filter(([mine, theirs]) => Math.abs(theirs - mine - middle) < 50_000);
    return { chrom: rough.chrom, start: Math.max(0, kept[0][1] - 2000), end: kept.at(-1)[1] + 2000, anchors: kept };
  })();
  bridgeCache.set(key, work); while (bridgeCache.size > 12) bridgeCache.delete(bridgeCache.keys().next().value);
  work.catch(() => bridgeCache.delete(key));
  return work;
}
// Between the genomes, by the nearest anchor on either side. `side` 1 reads the older genome's column, 0 this one's.
function nearestAnchor(bridge, place, side) {
  const list = bridge.anchors; let low = 0, high = list.length - 1;
  while (low < high) { const middle = (low + high) >> 1; if (list[middle][side] < place) low = middle + 1; else high = middle; }
  const after = list[low], before = list[Math.max(0, low - 1)];
  return Math.abs(after[side] - place) <= Math.abs(place - before[side]) ? after : before;
}
const placeHere = (bridge, there) => { const near = nearestAnchor(bridge, there, 1); return Math.round(there - (near[1] - near[0])); };
const placeThere = (bridge, here) => { const near = nearestAnchor(bridge, here, 0); return Math.round(here + (near[1] - near[0])); };
const trackLists = { hs1: null, hg38: null, hg19: null };
// Where the person is in UCSC's own list of everything: which assembly, which group, which set of tracks.
const BROWSE_ALL = "All of UCSC", browse = { assembly: TRACK_GENOME, group: null, set: null, shown: 300 }; let openGroup = "", trackTimer = 0, trackAbort = null;
function restoreTracks() {
  try { const list = JSON.parse(localStorage.getItem(TRACK_STORE) || "[]"); return Array.isArray(list) ? list.filter(item => item?.id && item.label && item.source !== "file").map(item => { const pick = pickOf(item.id); return { ...item, key: item.key || item.id, source: item.source || (pick?.[3] === "local" ? "local" : "ucsc"), assembly: item.assembly || (pick && pick[3] !== "local" ? pick[3] : item.id.startsWith("motif:") || item.id === MOTIF_TRACK ? undefined : TRACK_GENOME), height: clamp(Number(item.height) || 44, 24, 180) }; }) : []; } catch { return []; }
}
function persistTracks() { try { localStorage.setItem(TRACK_STORE, JSON.stringify(state.tracks.filter(track => track.source !== "file").map(({ id, key, label, kind, height, about, assembly, source, ownHeight, maxWindow }) => ({ id, key, label, kind, height, about, assembly, source, ownHeight, maxWindow })))); } catch { /* This browser keeps nothing. */ } }
function setTrackDrawer(open) {
  const panel = document.querySelector("#tracks"); state.trackPanelOpen = open; panel.hidden = !open;
  document.querySelector("#tracks-toggle")?.setAttribute("aria-expanded", String(open));
  const reserved = open ? state.trackPanelHeight : 0;
  document.documentElement.style.setProperty("--track-reserved", `${reserved}px`);
  contextEl.style.bottom = `${reserved + 16}px`;
  if (open) { panel.style.height = `${state.trackPanelHeight}px`; if (state.viewMode !== "map") setViewMode("map"); void trackCatalog().catch(() => {}); renderTracks(); refreshTracks(); }
  if (state.view) state.view.setViewport(canvas.clientWidth, canvas.clientHeight);
  draw();
}
// UCSC's own list of what it serves. The T2T list is small enough to keep for a week; the much larger GRCh38 one is fetched when a search needs it.
// GRCh38's list alone is 13 MB from UCSC, so each list is kept for a week where there is room for it.
const CATALOG_BOX = "genome-atlas-track-lists-v2";
async function keptCatalog(assembly) {
  try { const box = await caches.open(CATALOG_BOX), hit = await box.match(`/catalog/${assembly}`);
    if (hit && Date.now() - Number(hit.headers.get("x-fetched") || 0) < 7 * 86_400_000) return await hit.json(); } catch { /* Fetched again. */ }
  return null;
}
async function keepCatalog(assembly, list) {
  try { const box = await caches.open(CATALOG_BOX);
    await box.put(`/catalog/${assembly}`, new Response(JSON.stringify(list), { headers: { "content-type": "application/json", "x-fetched": String(Date.now()) } })); } catch { /* Fetched again. */ }
}
const catalogPending = new Map();
async function trackCatalog(assembly = TRACK_GENOME) {
  if (trackLists[assembly]) return trackLists[assembly];
  if (catalogPending.has(assembly)) return catalogPending.get(assembly);
  const job = (async () => {
    const kept = await keptCatalog(assembly);
    if (kept?.length) { trackLists[assembly] = indexCatalog(kept); renderFinder(); return kept; }
    const answer = await drawerJson(`https://api.genome.ucsc.edu/list/tracks?genome=${assembly}`);
    const list = catalogFrom(answer, assembly).map(item => ({ ...item, assembly }));
    trackLists[assembly] = indexCatalog(list);
    void keepCatalog(assembly, list);
    renderFinder(); return list;
  })().finally(() => catalogPending.delete(assembly));
  catalogPending.set(assembly, job);
  return job;
}
// One place to find a track: assembly tabs, the groups and sets down the side, ranked search over every list at once.
const FINDER_ASSEMBLIES = [["all", "Everywhere"], [TRACK_GENOME, "T2T"], ["hg38", "GRCh38"], ["hg19", "GRCh37"]];
const finder = { open: false, assembly: "all", group: null, set: null, query: "", shown: 150, wasHeight: 0 };
// Searching 45,000 tracks on every keystroke only stays quick if each one carries its own lowercase haystack.
function indexCatalog(list) {
  for (const item of list) if (!item.hay) item.hay = `${item.label} ${item.id} ${item.set} ${item.group} ${item.about}`.toLowerCase();
  return list;
}
function finderLists() {
  const names = finder.assembly === "all" ? [TRACK_GENOME, "hg38", "hg19"] : [finder.assembly];
  return names.map(name => [name, trackLists[name]]);
}
// The finder shares the drawer with the rows rather than covering them, so a track appears the moment it is picked.
const FINDER_ROOM = 480;
function openFinder(on = true) {
  if (finder.open === on) { if (on) renderFinder(); return; }
  finder.open = on;
  const panel = document.querySelector("#tracks-finder"); if (panel) panel.hidden = !on;
  if (on) { if (state.trackPanelHeight < FINDER_ROOM) { finder.wasHeight = state.trackPanelHeight; state.trackPanelHeight = FINDER_ROOM; setTrackDrawer(true); } }
  else if (finder.wasHeight) { state.trackPanelHeight = finder.wasHeight; finder.wasHeight = 0; setTrackDrawer(true); }
  if (!on) return;
  for (const [name, list] of finderLists()) if (!list) void trackCatalog(name).then(() => renderFinder()).catch(() => renderFinder());
  renderFinder();
}
// Every word has to be somewhere in the track, in any order: "dnase k562" and "k562 dnase" find the same rows.
const finderWords = () => finder.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
// How well a track answers what was typed: its own name first, then the set it belongs to, then its group.
function finderScore(item, words, query) {
  const label = item.label.toLowerCase();
  if (item.id.toLowerCase() === query) return 0;
  if (label === query) return 1;
  if (label.startsWith(query)) return 2;
  if (label.includes(query)) return 3;
  if (words.every(word => label.includes(word))) return 4;
  const set = item.set.toLowerCase();
  if (words.every(word => label.includes(word) || set.includes(word))) return 5;
  return 6;
}
function finderPool() {
  const words = finderWords(), out = [];
  for (const [, list] of finderLists()) { if (!list) continue; for (const item of list) if (!words.length || words.every(word => item.hay.includes(word))) out.push(item); }
  return out;
}
function finderRow(item) {
  const key = `${item.assembly}:${item.id}`, on = state.tracks.some(track => track.key === key);
  const button = document.createElement("button"); button.type = "button"; button.className = `finder-item${on ? " on" : ""}`;
  button.textContent = `${on ? "✓ " : ""}${item.label}`;
  const where = item.assembly === TRACK_GENOME ? "" : `${OTHER_GENOMES[item.assembly].name} · `;
  const tail = document.createElement("span");
  tail.textContent = item.served === false ? `${where}UCSC serves this only inside its own browser` : `${where}${item.set !== item.label ? `${item.set} · ` : ""}${item.group} · ${item.type}`;
  button.append(tail); button.title = `${item.about}\n${item.id}`;
  if (item.served === false) { button.disabled = true; return button; }
  button.onclick = () => {
    if (on) removeTrack(key);
    else addTrack({ key, id: item.id, label: item.label, kind: item.kind, assembly: item.assembly, source: "ucsc", about: `UCSC ${item.assembly} · ${item.id}` });
    renderTracks(); renderFinder();
  };
  return button;
}
function renderFinder() {
  const panel = document.querySelector("#tracks-finder"); if (!panel || panel.hidden) return;
  const tabs = panel.querySelector("#finder-tabs"), side = panel.querySelector("#finder-side"), list = panel.querySelector("#finder-list"), count = panel.querySelector("#finder-count");
  tabs.replaceChildren(...FINDER_ASSEMBLIES.map(([name, label]) => {
    const chip = document.createElement("button"); chip.type = "button"; chip.className = `tracks-chip${finder.assembly === name ? " open" : ""}`;
    const total = name === "all" ? [TRACK_GENOME, "hg38", "hg19"].reduce((sum, one) => sum + (trackLists[one]?.length || 0), 0) : trackLists[name]?.length || 0;
    chip.textContent = total ? `${label} · ${total.toLocaleString()}` : label;
    chip.onclick = () => { finder.assembly = name; finder.group = null; finder.set = null; finder.shown = 150; openFinder(true); };
    return chip; }));
  const waiting = finderLists().filter(([, one]) => !one).map(([name]) => name === TRACK_GENOME ? "T2T" : OTHER_GENOMES[name].name);
  const pool = finderPool(), query = finder.query.trim().toLowerCase(), words = finderWords();
  const tally = (items, key) => { const counts = new Map(); for (const item of items) counts.set(item[key], (counts.get(item[key]) || 0) + 1); return [...counts].sort((a, b) => b[1] - a[1]); };
  const entry = (text, how, act) => { const button = document.createElement("button"); button.type = "button"; button.className = `finder-item${how ? ` ${how}` : ""}`; button.textContent = text; button.onclick = act; return button; };
  const aside = [entry(`Everything · ${pool.length.toLocaleString()}`, finder.group ? "" : "here", () => { finder.group = null; finder.set = null; finder.shown = 150; renderFinder(); })];
  for (const [group, number] of tally(pool, "group")) {
    aside.push(entry(`${group} · ${number.toLocaleString()}`, finder.group === group ? "here" : "", () => { finder.group = finder.group === group ? null : group; finder.set = null; finder.shown = 150; renderFinder(); }));
    if (finder.group === group) {
      const sets = tally(pool.filter(item => item.group === group), "set");
      for (const [set, many] of sets.slice(0, 60)) aside.push(entry(`${set} · ${many.toLocaleString()}`, `sub${finder.set === set ? " here" : ""}`, () => { finder.set = finder.set === set ? null : set; finder.shown = 150; renderFinder(); }));
      if (sets.length > 60) { const note = document.createElement("div"); note.className = "finder-note"; note.textContent = `${(sets.length - 60).toLocaleString()} more sets · type to narrow`; aside.push(note); }
    }
  }
  side.replaceChildren(...aside);
  let found = pool;
  if (finder.group) found = found.filter(item => item.group === finder.group);
  if (finder.set) found = found.filter(item => item.set === finder.set);
  // On a tie the atlas's own assembly wins, since those need no lining up.
  const near = item => item.assembly === TRACK_GENOME ? 0 : item.assembly === "hg38" ? 1 : 2;
  found = query ? found.slice().sort((a, b) => finderScore(a, words, query) - finderScore(b, words, query) || near(a) - near(b) || a.label.length - b.label.length || a.label.localeCompare(b.label))
    : found.slice().sort((a, b) => a.set.localeCompare(b.set) || near(a) - near(b) || a.label.localeCompare(b.label));
  const rows = found.slice(0, finder.shown).map(finderRow);
  if (found.length > finder.shown) rows.push(entry(`Show ${Math.min(300, found.length - finder.shown).toLocaleString()} more`, "", () => { finder.shown += 300; renderFinder(); }));
  if (!found.length) { const note = document.createElement("div"); note.className = "finder-note"; note.textContent = waiting.length ? "Fetching UCSC's lists…" : "Nothing matches. Try a cell type, an assay, a gene or a track id."; rows.push(note); }
  list.replaceChildren(...rows);
  count.textContent = `${found.length.toLocaleString()} track${found.length === 1 ? "" : "s"}${finder.set ? ` in ${finder.set}` : finder.group ? ` in ${finder.group}` : ""}${waiting.length ? ` · still fetching ${waiting.join(" and ")}` : ""}`;
}
// One of the ready-made picks, or any track id, as a row.
function trackFrom(id, label, kind, assembly) {
  const pick = pickOf(id) || [id, label || id, kind || "intervals", assembly || TRACK_GENOME];
  const [, name, shape, genome] = pick, local = genome === "local";
  return { key: local ? id : `${genome}:${id}`, id, label: name, kind: shape, source: local ? "local" : "ucsc", assembly: local ? undefined : genome,
    about: local ? (id === MOTIF_TRACK ? "RNA-binding protein motifs, matched in this browser" : `${id.replace(/^motif:/, "")} matched in this browser`) : `UCSC ${genome} · ${id}` };
}
// One steady colour per protein, so the same binder looks the same wherever it turns up.
const motifColorCache = new Map();
function motifColor(name) {
  if (motifColorCache.has(name)) return motifColorCache.get(name);
  let hash = 0; for (const letter of String(name)) hash = (hash * 31 + letter.charCodeAt(0)) % 360;
  const color = `hsl(${hash} 68% ${themeName === "light" ? 42 : 64}%)`; motifColorCache.set(name, color); return color;
}
const trackHeightFor = kind => kind === "genes" ? 58 : kind === "signal" ? 40 : 44;
function addTrack(entry) {
  if (state.tracks.some(track => track.key === entry.key)) return;
  state.tracks.push({ height: trackHeightFor(entry.kind), ...entry }); persistTracks();
  if (state.trackPanelOpen) { renderTracks(); refreshTracks(); } else setTrackDrawer(true);
}
function moveTrack(index, step) { const to = index + step; if (to < 0 || to >= state.tracks.length) return; const [moved] = state.tracks.splice(index, 1); state.tracks.splice(to, 0, moved); persistTracks(); renderTracks(); }
function removeTrack(key) { state.tracks = state.tracks.filter(track => track.key !== key); persistTracks(); renderTracks(); refreshTracks(); }
function renderTracks() {
  const quick = document.querySelector("#tracks-quick"), rows = document.querySelector("#tracks-rows"); if (!quick || !rows) return;
  quick.replaceChildren(...TRACK_GROUPS.map(([name, list]) => {
    const count = list.filter(([id]) => state.tracks.some(track => track.key === trackFrom(id).key)).length;
    const chip = document.createElement("button"); chip.type = "button"; chip.className = `tracks-chip${openGroup === name ? " open" : ""}${count ? " on" : ""}`; chip.textContent = count ? `${name} · ${count}` : name;
    chip.onclick = () => { openGroup = openGroup === name ? "" : name; renderTracks(); };
    return chip; }));
  const all = document.createElement("button"); all.type = "button"; all.className = `tracks-chip${openGroup === BROWSE_ALL ? " open" : ""}`;
  all.textContent = BROWSE_ALL; all.title = "Every track UCSC serves for T2T, GRCh38 and GRCh37";
  all.onclick = () => { openGroup = ""; openFinder(!finder.open); renderTracks(); };
  quick.append(all);
  renderTrackMenu();
  rows.replaceChildren();
  if (!state.tracks.length) { const empty = document.createElement("div"); empty.className = "tracks-empty"; empty.textContent = "Pick a track above, search UCSC’s T2T tracks, or drop a BED, bedGraph, GFF, WIG or VCF file here."; rows.append(empty); return; }
  state.tracks.forEach((track, index) => {
    track.color = TRACK_COLORS[index % TRACK_COLORS.length];
    const row = document.createElement("article"); row.className = "track"; row.draggable = true; row.dataset.index = String(index);
    const aside = document.createElement("aside"), name = document.createElement("strong"), readout = document.createElement("small");
    name.textContent = track.label; name.style.color = track.color; name.title = track.about || track.id; readout.textContent = track.about || track.id;
    const plot = document.createElement("div"); plot.className = "track-plot";
    const art = document.createElement("canvas"); art.setAttribute("aria-label", `${track.label} track`); art.style.height = `${track.height}px`;
    const handle = document.createElement("span"); handle.className = "track-grip"; handle.textContent = "⠿"; handle.title = "Drag to reorder";
    const sizer = document.createElement("div"); sizer.className = "track-sizer"; sizer.title = "Drag to make this row taller or shorter";
    const tools = document.createElement("div"); tools.className = "track-tools";
    const tool = (label, title, action, off) => { const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.title = title; button.disabled = off; button.onclick = action; return button; };
    tools.append(tool("↑", "Move up", () => moveTrack(index, -1), index === 0), tool("↓", "Move down", () => moveTrack(index, 1), index === state.tracks.length - 1), tool("×", `Remove ${track.label}`, () => removeTrack(track.key)));
    aside.append(handle, name, readout); plot.append(art, tools, sizer); row.append(aside, plot); rows.append(row);
    track.element = art; track.readout = readout; track.row = row;
    // Reordering and resizing follow the pointer on the window, so a drag keeps working wherever the pointer goes.
    const dragging = (start, onMove, onDone) => {
      start.preventDefault(); try { start.target.setPointerCapture?.(start.pointerId); } catch { /* A capture is a nicety, not a need. */ }
      const move = step => onMove(step), up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); onDone(); };
      addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    };
    handle.onpointerdown = start => {
      let target = index; row.classList.add("dragging");
      dragging(start, step => {
        const others = [...rows.children], over = others.findIndex(other => { const box = other.getBoundingClientRect(); return step.clientY >= box.top && step.clientY <= box.bottom; });
        for (const other of others) other.classList.remove("over");
        if (over >= 0) { target = over; if (others[over] !== row) others[over].classList.add("over"); }
      }, () => {
        row.classList.remove("dragging"); for (const other of rows.children) other.classList.remove("over");
        if (target !== index) { const [moved] = state.tracks.splice(index, 1); state.tracks.splice(target, 0, moved); persistTracks(); }
        renderTracks();
      });
    };
    sizer.onpointerdown = start => {
      const startY = start.clientY, startHeight = track.height;
      dragging(start, step => { track.height = clamp(Math.round(startHeight + step.clientY - startY), 18, 420); track.ownHeight = true; art.style.height = `${track.height}px`; track.laneStamp = ""; paintTracks(); }, () => persistTracks());
    };
    art.onpointermove = event => { track.hovering = true; const hit = trackHitAt(track, event); if (hit) readout.textContent = trackHitText(track, hit); else trackSummary(track); };
    art.onpointerleave = () => { track.hovering = false; trackSummary(track); };
    art.onclick = event => { const hit = trackHitAt(track, event); if (hit && state.focus) selectTrackFeature(track, hit.record, event.shiftKey); };
  });
  paintTracks();
}
// A feature clicked in a row becomes the ordinary genomic selection, so it is lit on the map and the sequence panel can act on it.
// A feature clicked in the drawer is marked on the map itself, so a 7-base motif is still visible at any zoom.
function paintTrackPick() {
  const pick = state.trackPick, selection = state.sequenceSelection;
  if (!pick || !selection || !state.focus || !state.view || selection.chr !== state.focus.name) return;
  if (Math.round(pick.start) !== selection.start || Math.round(pick.end) !== selection.end) { state.trackPick = null; return; }
  const bounds = state.view.visibleBounds();
  if (pick.end < bounds.minX || pick.start > bounds.maxX) return;
  const a = state.view.worldToScreen({ x: pick.start, y: 0 }), b = state.view.worldToScreen({ x: pick.end, y: 0 });
  const far = state.view.worldToScreen({ x: pick.start + Math.max(1000, pick.end - pick.start), y: 0 });
  const run = Math.hypot(far.x - a.x, far.y - a.y) || 1, along = { x: (far.x - a.x) / run, y: (far.y - a.y) / run };
  const normal = { x: -along.y, y: along.x };
  const span = Math.hypot(b.x - a.x, b.y - a.y), pad = Math.max(0, (6 - span) / 2), reach = 46;
  const from = { x: a.x - along.x * pad, y: a.y - along.y * pad }, to = { x: b.x + along.x * pad, y: b.y + along.y * pad };
  const corner = (point, depth) => ({ x: point.x + normal.x * depth, y: point.y + normal.y * depth });
  ctx.save();
  ctx.beginPath();
  const p1 = corner(from, -reach), p2 = corner(to, -reach), p3 = corner(to, reach), p4 = corner(from, reach);
  ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y); ctx.closePath();
  ctx.fillStyle = "#54F1D23a"; ctx.fill();
  ctx.strokeStyle = "#54F1D2"; ctx.lineWidth = 1.5; ctx.stroke();
  const label = selection.label || "";
  if (label) {
    const head = corner({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, -reach - 8);
    ctx.font = "600 11px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
    const width = ctx.measureText(label).width + 10;
    ctx.fillStyle = "#0b1a24e0"; ctx.fillRect(head.x - width / 2, head.y - 15, width, 15);
    ctx.fillStyle = "#54F1D2"; ctx.fillText(label, head.x, head.y - 2);
  }
  ctx.restore();
}
function selectTrackFeature(track, record, keepView) {
  state.trackPick = record;
  const start = Math.max(0, Math.round(record.start)), end = Math.max(start + 1, Math.round(record.end));
  state.selectedFeature = null; state.activeEndpoint = null;
  state.sequenceSelection = { chr: state.focus.name, assembly: state.data.assembly, start, end, kind: "dna", strand: record.strand === "+" || record.strand === "-" ? record.strand : null,
    label: record.name || track.label, source: `${track.label} · ${track.source === "file" ? track.id : track.id} track` };
  const bounds = state.view.visibleBounds();
  if (!keepView && (start < bounds.minX || end > bounds.maxX)) showIntervalInMap([state.focus.name], start, end);
  showSequenceActions(); paintTracks(); draw();
}
// Features can be thinner than a pixel, so a click takes the nearest one in the row it lands on.
// Boxes are worked out here, when a pointer asks, instead of on every frame of a pan.
function trackHitAt(track, event) {
  const layout = track.layout; if (!layout?.inView?.length) return null;
  const box = track.element.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
  const lane = track.kind === "signal" ? -1 : Math.floor((y - 2) / layout.laneHeight);
  const xOf = layout.xOf;
  let best = null, bestScore = Infinity;
  for (const record of layout.inView) {
    const recordLane = record.lane ?? 0; if (recordLane < 0) continue;
    const rowGap = lane < 0 ? 0 : Math.abs(recordLane - lane); if (rowGap > 1) continue;
    const left = xOf(record.start), right = Math.max(left + 1, xOf(record.end));
    const gap = x < left ? left - x : x > right ? x - right : 0; if (gap > 5) continue;
    const score = gap + rowGap * 6;
    if (score < bestScore) { bestScore = score; best = { record, left, right, lane: recordLane }; }
  }
  return best;
}
// With nothing under the pointer the row says what it holds: for motifs, the proteins on screen, in their colours.
function trackSummary(track) {
  const readout = track.readout; if (!readout) return;
  const seen = new Map(); for (const record of track.layout?.inView || []) if ((record.lane ?? 0) >= 0) seen.set(record.name, (seen.get(record.name) || 0) + 1);
  const missing = track.layout?.dropped || 0;
  if (track.id !== MOTIF_TRACK || !seen.size) { readout.textContent = `${track.about || track.id}${missing ? ` · ${missing.toLocaleString()} more do not fit here` : ""}`; return; }
  const top = [...seen].sort((a, b) => b[1] - a[1]).slice(0, 6), missed = track.layout?.dropped || 0;
  const chip = (name, text, colour) => { const item = document.createElement("button"); item.type = "button"; item.className = `track-dot${track.only === name ? " only" : ""}`; item.style.color = colour; item.textContent = text;
    item.onclick = () => { track.only = track.only === name ? null : name; paintTracks(); trackSummary(track); }; return item; };
  readout.replaceChildren(...top.map(([name, count]) => chip(name, `${name} ${count}`, motifColor(name))),
    ...(track.only ? [chip(track.only, "show all", "")] : []), ...(missed ? [Object.assign(document.createElement("span"), { className: "track-dot more", textContent: `${missed.toLocaleString()} more do not fit · drag the drawer taller or pick one protein` })] : []));
}
function trackHitText(track, { record }) {
  const motif = record.k === undefined ? null : track.cache?.table?.[record.k];
  // Symbols follow HGNC; the name a motif was published under is kept alongside it.
  const about = motif ? `${motif.p.join(", ")} · ${motif.s} · ${motif.t}${motif.w?.length ? ` · published as ${motif.w.join(", ")}` : ""}${motif.r ? " · retired Ensembl gene" : ""}` : record.about;
  const size = record.end - record.start, where = `chr${state.focus.name}:${(record.start + 1).toLocaleString()}–${record.end.toLocaleString()}`;
  return [about || record.name, Number.isFinite(record.value) && !record.name ? `value ${record.value}` : "", record.strand, where, size > 1 ? `${size.toLocaleString()} bp` : ""].filter(Boolean).join(" · ");
}
/**
 * Which stretch to ask for. Far more than the view, snapped to a grid, so panning and zooming inside it need no request at all.
 * The widest a track can be read at all is its own limit: per-base signal is heavy, plain features are not.
 */
function trackWindow(track, bounds, length) {
  const span = Math.max(1, bounds.maxX - bounds.minX), local = track.source === "local";
  const limit = local ? (track.id === MOTIF_TRACK ? 120_000 : 400_000) : track.kind === "signal" ? 300_000 : 5_000_000;
  if (span > limit) return null;
  const least = local ? (track.id === MOTIF_TRACK ? 30_000 : 50_000) : track.kind === "signal" ? 25_000 : 200_000;
  // A track from another genome is lined up by sequence, which only works over a stretch short enough to fetch and match.
  const ceiling = Math.min(track.maxWindow ?? Infinity, track.assembly && track.assembly !== TRACK_GENOME ? (track.kind === "signal" ? 120_000 : 1_000_000) : limit);
  const size = Math.min(limit, ceiling, Math.max(least, 2 ** Math.ceil(Math.log2(span * 4))));
  const from = Math.max(0, Math.floor(bounds.minX / size) * size), to = Math.min(length, Math.floor((bounds.maxX - 1) / size) * size + size);
  return [from, Math.max(to, from + size)];
}
// An answer already in hand that covers this stretch, whatever window it was fetched for.
function cachedWindow(track, chrom, from, to) {
  for (const value of trackCache.values()) if (value.track === track.key && value.chrom === chrom && value.from <= from && value.to >= to) return value;
  return null;
}
const widthWords = span => span >= 1e6 ? `${(span / 1e6).toFixed(2)} Mb` : span >= 1000 ? `${Math.round(span / 1000)} kb` : `${Math.round(span)} bp`;
// The row's own left and right edges, read back through the map's camera, so a feature sits under the same place on the map.
function trackBounds(plot) {
  const wide = state.view.visibleBounds(), map = canvas.getBoundingClientRect(), rect = plot.getBoundingClientRect(), y = canvas.clientHeight / 2;
  const left = state.view.screenToWorld({ x: rect.left - map.left, y }).x, right = state.view.screenToWorld({ x: rect.right - map.left, y }).x;
  const span = Math.abs(right - left);
  if (!Number.isFinite(span) || span < (wide.maxX - wide.minX) * .25) return { minX: wide.minX, maxX: wide.maxX, turned: true };
  return { minX: Math.min(left, right), maxX: Math.max(left, right), flip: left > right };
}
/**
 * Rows are drawn straight from the records in hand, every frame the map draws. The work per frame is only what is on screen,
 * because each window's rows are worked out once (below) rather than at every draw.
 */
function paintTracks() {
  if (!state.trackPanelOpen) return;
  drawTracksNow();
}
// Rows for a whole window, in genome coordinates, redone only when the scale changes by a factor of two or the data does.
function laneLayout(track, records, bounds) {
  if (!records.length || track.kind === "signal") return;
  const width = Math.max(1, track.element.clientWidth), perPixel = (bounds.maxX - bounds.minX) / width;
  const step = 2 ** Math.round(Math.log2(Math.max(1e-6, perPixel)));
  const height = track.height, laneHeight = track.kind === "genes" ? 15 : 14, limit = Math.max(1, Math.floor((height - 2) / laneHeight));
  const stamp = `${step}:${limit}:${records.length}:${track.only || ""}`;
  if (track.laneStamp === stamp && track.laneRecords === records) return;
  track.laneStamp = stamp; track.laneRecords = records;
  assignLanes(records, { gap: 4 * step, least: 1.5 * step, limit, thin: records.length > 600 });
}
// Legends carry counts, so they are rebuilt once the view stops rather than on every frame of a pan.
let summaryTimer = 0;
function scheduleSummaries() {
  clearTimeout(summaryTimer);
  summaryTimer = setTimeout(() => { for (const track of state.tracks) if (track.summaryDue && !track.hovering && track.element?.isConnected) { track.summaryDue = false; trackSummary(track); } }, 140);
}
function drawTracksNow() {
  const started = performance.now();
  const where = document.querySelector("#tracks-where"); if (!where) return;
  const first = state.tracks.find(track => track.element?.isConnected)?.element;
  const bounds = state.viewMode === "map" && state.focus && state.view && first ? trackBounds(first) : null;
  const label = bounds ? `chr${state.focus.name}:${(Math.max(0, Math.round(bounds.minX)) + 1).toLocaleString()}–${Math.round(bounds.maxX).toLocaleString()} · ${widthWords(bounds.maxX - bounds.minX)}${bounds.turned ? " · map is turned, so rows show the whole view" : ""}` : "Open a chromosome";
  if (where.textContent !== label) where.textContent = label;
  const muted = themeName === "light" ? "#6b7880" : "#8c99a3", line = themeName === "light" ? "#1b2a33" : "#e7edf2";
  const picked = state.sequenceSelection, trackChoice = picked?.chr === state.focus?.name && picked?.kind === "dna" ? { start: picked.start, end: picked.end, exact: true } : null;
  for (const track of state.tracks) {
    if (!track.element?.isConnected) continue;
    track.drawnBounds = bounds;
    if (!bounds) { track.layout = drawTrack(track.element, { records: [], kind: track.kind, bounds: { minX: 0, maxX: 1 }, color: track.color, muted, line, height: track.height, note: "Open a chromosome to see this track" }); continue; }
    const all = track.source === "file" ? track.byChrom.get(state.focus.name) || [] : track.cache?.tooWide ? [] : track.cache?.records || [];
    let records = all;
    if (track.only) {
      if (track.onlyFrom !== all || track.onlyName !== track.only) { track.onlyFrom = all; track.onlyName = track.only; track.onlyList = all.filter(record => record.name === track.only); }
      records = track.onlyList;
    }
    laneLayout(track, records, bounds);
    if (track.source === "file" && track.longestOn !== state.focus.name) { track.longest = longestRecord(records); track.longestOn = state.focus.name; }
    const longest = track.source === "file" ? track.longest : track.cache?.longest ?? Infinity;
    // Anything that changes how the row looks, apart from where the view sits, goes in the stamp: a pan can reuse pixels, a change cannot.
    // What the row actually holds, so a stretch still on its way is drawn as waiting rather than as empty.
    const reach = track.cache?.records ? [track.cache.from ?? -Infinity, track.cache.to ?? Infinity] : null;
    const gap = reach && (reach[0] > bounds.minX + 1 || reach[1] < bounds.maxX - 1) ? reach : null;
    const waiting = Boolean(track.want && trackPending.has(track.want));
    const stamp = `${track.laneStamp}|${track.only || ""}|${trackChoice ? `${trackChoice.start}-${trackChoice.end}` : ""}|${state.trackPick ? `${state.trackPick.start}-${state.trackPick.end}` : ""}|${track.color}|${muted}|${track.height}|${gap ? `${Math.round(gap[0])}-${Math.round(gap[1])}:${waiting ? 1 : 0}` : ""}`;
    track.layout = drawTrack(track.element, { records, longest, kind: track.kind, bounds, color: track.color, muted, line, height: track.height, chosen: trackChoice, pick: state.trackPick, stamp, covered: gap, waiting, note: records.length ? "" : track.cache?.note || (track.source === "file" ? "Nothing on this chromosome" : "") });
    track.summaryDue = true;
    // A row grows once to fit its rows of features, so nothing is silently dropped.
    const wanted = Math.min(140, track.layout.dropped ? 140 : 6 + track.layout.lanes * (track.layout.laneHeight || 11));
    if (track.kind !== "signal" && !track.ownHeight && wanted > track.height + 2) { track.height = wanted; track.element.style.height = `${wanted}px`; track.laneStamp = ""; persistTracks(); track.layout = drawTrack(track.element, { records, longest, kind: track.kind, bounds, color: track.color, muted, line, height: wanted, chosen: trackChoice, pick: state.trackPick, stamp: `${stamp}|${wanted}` }); }
  }
  state.lastTrackDrawMs = performance.now() - started;
  scheduleSummaries(); settleTracks();
}
// Shifted pixels sit within half a pixel of where a fresh painting would put them, which no eye catches while the view moves.
// The moment it stops, every row is painted again from the data, so what is on screen is exact.
let settleTimer = 0;
function settleTracks() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    let any = false;
    for (const track of state.tracks) if (track.element?.ga) { track.element.ga = null; any = true; }
    if (any) drawTracksNow();
  }, 150);
}
const UCSC_CHUNK = 50_000, UCSC_CHUNKS = 6;
// UCSC answers with at most so many items, and a per-base signal over a wide view holds far more than that.
// So a window is read in as many pieces as it takes, each starting where the last one stopped.
async function ucscTrackRecords(track, chrom, [from, to]) {
  const assembly = track.assembly || TRACK_GENOME;
  const bridge = assembly === TRACK_GENOME ? null : await assemblyBridge(assembly, chrom, from, to);
  const edge = bridge ? { chrom: bridge.chrom, from: placeThere(bridge, from) - 200, to: placeThere(bridge, to) + 200 } : { chrom, from, to };
  const gathered = [];
  let cursor = Math.round(edge.from), whole = true;
  for (let piece = 0; piece < UCSC_CHUNKS; piece++) {
    const response = await fetch(`https://api.genome.ucsc.edu/getData/track?genome=${assembly};track=${encodeURIComponent(track.id)};chrom=chr${edge.chrom};start=${cursor};end=${Math.round(edge.to)};maxItemsOutput=${UCSC_CHUNK}`);
    const answer = await response.json(); if (answer.error) throw new Error(String(answer.error).replace(/ for track=.*/, ""));
    const value = answer[track.id], list = Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value).flat() : [];
    gathered.push(...list);
    if (list.length < UCSC_CHUNK) break;
    // Cut short: carry on from the end of what came back, and stop if that is no longer moving forward.
    const reached = Math.max(...list.map(item => Number(item.chromEnd ?? item.end ?? item.txEnd ?? item.genoEnd ?? item.tEnd ?? 0)));
    if (!Number.isFinite(reached) || reached <= cursor) { whole = false; break; }
    cursor = reached;
    if (cursor >= edge.to) break;
    if (piece === UCSC_CHUNKS - 1) whole = false;
  }
  const records = normalizeRecords(gathered);
  records.full = whole;
  if (!bridge) return records;
  for (const record of records) { const start = placeHere(bridge, record.start); record.end = Math.max(start + 1, start + (record.end - record.start)); record.start = start; record.blocks = record.blocks?.map(([a, b]) => [placeHere(bridge, a), placeHere(bridge, b)]); }
  const placed = records.sort((a, b) => a.start - b.start); placed.full = records.full; return placed;
}
const trackPending = new Map();
function refreshTracks(soon = false) {
  if (!state.trackPanelOpen || !state.tracks.length || state.viewMode !== "map" || !state.focus || !state.view) return;
  clearTimeout(trackTimer);
  trackTimer = setTimeout(() => {
    const bounds = state.view.visibleBounds(), chrom = state.focus.name, length = state.focus.length;
    for (const track of state.tracks) {
      if (track.source === "file") continue;
      const window = trackWindow(track, bounds, length);
      // Wider than this track can fetch: say so plainly instead of leaving the stretch it last loaded on screen.
      if (!window) { track.cache = { ...(track.cache || {}), note: `Zoom in to load ${track.label}`, tooWide: true }; continue; }
      if (track.cache?.tooWide) { track.cache.tooWide = false; track.cache.note = ""; }
      const key = `${track.key}:${chrom}:${window[0]}-${window[1]}`; track.want = key;
      if (track.cache?.key === key && !track.cache.partial) continue;
      const kept = trackCache.get(key) || cachedWindow(track, chrom, window[0], window[1]);
      if (kept) { track.cache = kept; continue; }
      if (!track.cache?.records) track.cache = { note: "Loading…" };
      // One request per window. Others that want the same answer wait for it, and nothing is thrown away when the view moves.
      let work = trackPending.get(key);
      if (!work) {
        work = (async () => {
          let table = null, records, whole = true, reach = window[1];
          if (track.source === "local") {
            // Motifs are found in the sequence this browser holds. If less of it came back than was asked for,
            // the row covers only that much, and says so rather than looking empty past the end.
            const dna = (await fetchTranscriptRange(chrom, window[0], window[1])).toUpperCase();
            const answer = await library("rbpSites", { dna, start: window[0], ...(track.id === MOTIF_TRACK ? {} : { only: track.id.replace(/^motif:/, "") }) });
            records = answer.sites; table = answer.table;
            if (track.id === MOTIF_TRACK) { const paints = table.map(motif => motifColor(motif.p[0])); for (const record of records) record.color = paints[record.k]; }
            if (dna.length < window[1] - window[0] - 1) { whole = false; reach = window[0] + dna.length; }
          } else {
            records = await ucscTrackRecords(track, chrom, window);
            // An answer cut off at UCSC's item cap covers only part of the window: remember how far, and ask for less next time.
            whole = records.full !== false;
            reach = whole || !records.length ? window[1] : Math.max(window[0], ...records.map(record => record.end));
          }
          // UCSC cut the answer short, so the row covers only part of the view: ask again straight away for a stretch it will serve whole.
          if (!whole) { track.maxWindow = Math.max(8000, Math.floor((window[1] - window[0]) / 2)); persistTracks(); refreshTracks(true); }
          const value = { key, chrom, track: track.key, from: window[0], to: reach, records, table, longest: longestRecord(records), partial: !whole };
          trackCache.set(key, value); while (trackCache.size > 32) trackCache.delete(trackCache.keys().next().value);
          return value;
        })().finally(() => trackPending.delete(key));
        trackPending.set(key, work);
      }
      void work.then(value => { if (track.want === key) { track.cache = value; paintTracks(); } },
        error => { if (track.want === key) { track.cache = { key, chrom, track: track.key, from: window[0], to: window[1], records: [], note: String(error.message || error).slice(0, 90) }; paintTracks(); } });
    }
    paintTracks();
  }, soon ? 0 : 160);
}
function renderTrackMenu() {
  const menu = document.querySelector("#tracks-menu"); if (!menu) return;
  const group = TRACK_GROUPS.find(([name]) => name === openGroup);
  if (!group) { menu.hidden = true; menu.replaceChildren(); return; }
  menu.replaceChildren(...group[1].map(([id, label, , genome]) => {
    const key = trackFrom(id).key, on = state.tracks.some(track => track.key === key), item = document.createElement("button");
    item.type = "button"; item.className = `tracks-chip${on ? " on" : ""}`; item.textContent = label;
    if (OTHER_GENOMES[genome]) { const tag = document.createElement("span"); tag.className = "tracks-tag"; tag.textContent = OTHER_GENOMES[genome].name; item.append(tag); }
    item.onclick = () => { if (on) removeTrack(key); else addTrack(trackFrom(id)); renderTracks(); };
    return item; }));
  menu.hidden = false;
}
// A set of motifs the person brings, as MEME or a plain list, joins the RNA-binding motif track.
async function addMotifFile(name, text) {
  const motifs = memeMotifs(text); if (!motifs.length) return false;
  await library("addMotifs", motifs);
  for (const key of [...trackCache.keys()]) if (key.startsWith(MOTIF_TRACK)) trackCache.delete(key);
  for (const track of state.tracks) if (track.id === MOTIF_TRACK) track.cache = null;
  if (!state.tracks.some(track => track.id === MOTIF_TRACK)) addTrack(trackFrom(MOTIF_TRACK));
  document.querySelector("#tracks-where").textContent = `${motifs.length.toLocaleString()} motifs added from ${name}`;
  renderTracks(); refreshTracks(); return true;
}
async function openTrackAddress(address) {
  try {
    const response = await fetch(address); if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await openTrackFiles([new File([await response.text()], address.split("/").pop() || "track", { type: "text/plain" })]);
  } catch (error) { document.querySelector("#tracks-where").textContent = `That address could not be read here: ${error.message}. Sites must allow other pages to read them.`; }
}
async function openTrackFiles(files) {
  for (const file of [...files].slice(0, 8)) {
    try {
      const text = await file.text(); if (await addMotifFile(file.name, text)) continue;
      const parsed = parseTrackFile(file.name, text);
      if (!parsed.count) { document.querySelector("#tracks-where").textContent = `${file.name} has no records this page can read`; continue; }
      addTrack({ key: `file:${file.name}:${Date.now()}`, id: file.name, label: file.name.replace(/\.[^.]+$/, ""), kind: parsed.kind, source: "file", byChrom: parsed.byChrom, count: parsed.count, about: `${parsed.count.toLocaleString()} records from ${file.name}` });
    } catch (error) { document.querySelector("#tracks-where").textContent = `${file.name} could not be read: ${error.message}`; }
  }
  renderTracks();
}
function transcriptFeatureAt(exon, transcript, features, coordinate) {
  const related = features.filter(feature => feature[4] === transcript[4]), coding = related.filter(feature => ["c", "s", "z"].includes(feature[0]));
  const codingFeature = coding.find(feature => coordinate >= feature[1] && coordinate < feature[2]);
  if (codingFeature) return codingFeature;
  if (coding.length) {
    const first = Math.min(...coding.map(feature => feature[1])), last = Math.max(...coding.map(feature => feature[2]));
    const utr5 = transcript[7] === "+" ? coordinate < first : coordinate >= last;
    return ["u", utr5 ? (transcript[7] === "+" ? exon[1] : Math.max(exon[1], last)) : Math.max(exon[1], first), utr5 ? (transcript[7] === "+" ? Math.min(exon[2], first) : exon[2]) : (transcript[7] === "+" ? exon[2] : Math.min(exon[2], first)), exon[3], transcript[4], utr5 ? "5′ UTR" : "3′ UTR", utr5 ? "utr5" : "utr3", transcript[7], 0];
  }
  return exon;
}
function featureAt(screen, touch = false) {
  const padding = touch ? 4 : 0;
  let label = null, bestInkDistance = Infinity;
  // Padding never steals a hit from another name's ink. Where ink boxes
  // intersect, the last painted label owns the shared pixels.
  for (const hit of state.geneLabelHits) {
    if (screen.x < hit.left - padding || screen.x > hit.right + padding || screen.y < hit.top - padding || screen.y > hit.bottom + padding) continue;
    const distance = Math.hypot(
      Math.max(hit.inkLeft - screen.x, 0, screen.x - hit.inkRight),
      Math.max(hit.inkTop - screen.y, 0, screen.y - hit.inkBottom)
    );
    if (distance <= bestInkDistance) { label = hit; bestInkDistance = distance; }
  }
  if (label) return { geneSpan: true, gene: label.gene };
  const locusLabel = state.locusLabelHits?.find(hit => screen.x >= hit.left && screen.x <= hit.right &&
    screen.y >= hit.top && screen.y <= hit.bottom);
  if (locusLabel && state.annotationRenderLevel) return { geneSpan: true, gene: locusLabel.member, locusLabel: true };
  const junctionCaption = state.unifiedFeatureHits.find(hit => hit.caption && screen.x >= hit.left &&
    screen.x <= hit.right && screen.y >= hit.top && screen.y <= hit.bottom);
  if (junctionCaption) return junctionCaption.feature;
  const marker = state.architectureSpliceHits.find(hit =>
    Math.hypot(screen.x - hit.point.x, screen.y - hit.point.y) <= 2 + padding);
  if (marker) return marker.feature;
  let owner = null, bestDistance = Infinity;
  for (const hit of state.unifiedFeatureHits) {
    if (hit.marqueeOnly) continue;
    if (hit.feature[0] === "e" && hit.visualParts?.length) {
      for (const part of hit.visualParts) {
        const [a, b] = part.segment, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
        if (!length) continue;
        const along = ((screen.x - a.x) * dx + (screen.y - a.y) * dy) / length;
        const across = Math.abs((screen.y - a.y) * dx - (screen.x - a.x) * dy) / length;
        if (along >= 0 && along < length && across <= part.half + padding && bestDistance >= 0) {
          owner = hit.feature; bestDistance = 0;
        }
      }
      continue;
    }
    const points = hit.path || hit.segment;
    if (!points) {
      if (!owner && screen.x >= hit.left && screen.x <= hit.right && screen.y >= hit.top && screen.y <= hit.bottom) owner = hit.feature;
      continue;
    }
    const rectangle = !hit.junction && (hit.feature[0] === "i" || hit.feature[0] === "e");
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
      if (!length2) continue;
      const t = ((screen.x - a.x) * dx + (screen.y - a.y) * dy) / length2;
      if (rectangle && (t < 0 || t >= 1)) continue;
      const distance = Math.hypot(screen.x - a.x - dx * clamp(t, 0, 1), screen.y - a.y - dy * clamp(t, 0, 1));
      const exon = hit.feature[0] === "e", limit = exon ? 10 : hit.tolerance || 9;
      const score = exon && distance <= 8.5 ? 0 : distance;
      if (distance <= limit + padding && score <= bestDistance) { bestDistance = score; owner = hit.feature; }
    }
  }
  if (owner) return owner;
  let nearestLabelLeader = null, nearestLabelLeaderDistance = 5;
  for (const hit of hiddenDiagnosticLayers.has("leaders") ? [] : state.geneLabelHits) {
    const a = hit.lineStart, b = hit.lineEnd, dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy, t = length2 ? clamp(((screen.x - a.x) * dx + (screen.y - a.y) * dy) / length2, 0, 1) : 0;
    const distance = Math.hypot(screen.x - a.x - t * dx, screen.y - a.y - t * dy);
    if (distance < nearestLabelLeaderDistance) { nearestLabelLeader = hit.gene; nearestLabelLeaderDistance = distance; }
  }

  let nearestGeneSpan = null, nearestGeneSpanDistance = Infinity;
  for (const hit of state.geneSpanHits || []) {
    const a = hit.a, b = hit.b, dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy, t = length2 ? clamp(((screen.x - a.x) * dx + (screen.y - a.y) * dy) / length2, 0, 1) : 0;
    const distance = Math.hypot(screen.x - a.x - t * dx, screen.y - a.y - t * dy);
    if (distance <= (hit.tolerance || 16) && distance < nearestGeneSpanDistance) { nearestGeneSpan = hit.gene; nearestGeneSpanDistance = distance; }
  }
  if (nearestGeneSpan) return { geneSpan: true, gene: nearestGeneSpan };
  if (nearestLabelLeader) return nearestLabelLeader;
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
    return best || { overview: true, chr: hit.chr, bp: hit.bp };
  }
  if (!state.view) return null;
  for (const hit of state.unifiedFeatureHits) {
    if (!hit.marqueeOnly || hit.feature[0] !== "e" || !hit.visualParts) continue;
    for (const part of hit.visualParts) {
      const [a, b] = part.segment, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
      if (!length) continue;
      const along = ((screen.x - a.x) * dx + (screen.y - a.y) * dy) / length;
      const across = Math.abs((screen.y - a.y) * dx - (screen.x - a.x) * dy) / length;
      if (along < 0 || along >= length || across > part.half + padding) continue;
      const feature = hit.feature, related = transcriptFeatures(state.focus.name, feature[4]);
      const transcript = related.find(f => f[0] === "t");
      if (!transcript) return feature;
      return transcriptFeatureAt(feature, transcript, state.featuresByChr.get(state.focus.name) || [],
        part.start + (part.end - part.start) * along / length);
    }
  }
  const bounds = state.view.visibleBounds();
  const normal = { x: -Math.sin(state.view.angle), y: Math.cos(state.view.angle) };
  if (state.viewpoint === "sequence" && bounds.maxX - bounds.minX <= 2500) {
    const features = state.featuresByChr.get(state.focus.name) || [], txs = state.transcriptFeaturesByChr.get(state.focus.name) || new Map();
    const coordinate = clamp(genomicCoordinateAtScreen(screen), 0, state.focus.length - 1);
    let nearest = null, distance = 6 + padding;
    for (const hit of state.sequenceSpliceHits) {
      if (hit.box) {
        const box = hit.box;
        if (screen.x >= box.left - 2 && screen.x <= box.right + 2 &&
            screen.y >= box.top - 2 && screen.y <= box.bottom + 2) return hit.feature;
        continue;
      }
      const [a, b] = hit.segment, dx = b.x - a.x, dy = b.y - a.y;
      const t = clamp(((screen.x - a.x) * dx + (screen.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
      const delta = Math.hypot(screen.x - a.x - t * dx, screen.y - a.y - t * dy);
      if (delta < distance) { nearest = hit.feature; distance = delta; }
    }
    if (nearest) return nearest;
  }
  if (["transcripts", "sequence"].includes(state.viewpoint)) return null;
  const bodyBp = genomicCoordinateAtScreen(screen);
  if (bodyBp < 0 || bodyBp >= state.focus.length) return null;
  const point = worldPoint(bodyBp), bodyHalf = centralGenomeGeometry(state.view, state.focus, bounds.maxX - bounds.minX).half;
  if (Math.hypot(screen.x - point.x, screen.y - point.y) > bodyHalf) return null;
  const band = (state.bandByChr.get(state.focus.name) || []).find(item => bodyBp >= item[1] && bodyBp < item[2]);
  return { region: true, chr: state.focus, bp: bodyBp, band };
}

function showTooltip(item, x, y) {
  const composition = renderedComposition;
  if ((!item || item.region) && composition && state.view) {
    const rect = canvas.getBoundingClientRect(), screen = { x: x - rect.left, y: y - rect.top };
    const bp = genomicCoordinateAtScreen(screen), axis = worldPoint(bp);
    if (Math.hypot(screen.x - axis.x, screen.y - axis.y) <= strandBandHeight) {
      const bins = composition.bins;
      const bin = bins.length ? bins[Math.floor((bp - bins[0].start) / composition.step)] : null;
      const message = !bin ? "Composition data unavailable"
        : !bin.canonicalBases ? `${(bin.end - bin.start).toLocaleString()} bp bin · no canonical bases`
        : `${(100 * bin.gcBases / bin.canonicalBases).toFixed(1)}% GC · ${(bin.end - bin.start).toLocaleString()} bp bin · ${bin.canonicalBases.toLocaleString()} canonical bases`;
      item = { compositionMessage: message };
    }
  }
  if (item?.geneSpan) item = item.gene;
  if (!item) { const existing = document.querySelector("#tooltip"); if (existing) existing.hidden = true; return; }
  let el = document.querySelector("#tooltip"); if (!el) { el = document.createElement("div"); el.id = "tooltip"; el.className = "glass"; el.style.cssText = "position:fixed;z-index:6;pointer-events:none;padding:8px 10px;border:1px solid #34424b;border-radius:7px;background:#101820eF;box-shadow:0 8px 24px #0008;max-width:260px"; document.body.append(el); }
  if (item.proteinResidue) {
    el.hidden = false; el.dataset.key = "protein";
    el.textContent = item.proteinResidue;
    el.style.left = `${Math.max(4, Math.min(x + 12, innerWidth - 265))}px`;
    el.style.top = `${Math.max(4, Math.min(y + 12, innerHeight - el.offsetHeight - 4))}px`;
    return;
  }
  if (item.compositionMessage) {
    el.hidden = false; el.dataset.key = "composition";
    el.textContent = item.compositionMessage;
    el.style.left = `${Math.max(4, Math.min(x + 12, innerWidth - 265))}px`;
    el.style.top = `${Math.min(y + 12, innerHeight - 65)}px`;
    return;
  }
  let mixedPart = null;
  if (item.mixedParts?.length) {
    const rect = canvas.getBoundingClientRect(), bp = genomicCoordinateAtScreen({ x: x - rect.left, y: y - rect.top });
    mixedPart = item.mixedParts.find(part => bp >= part.start && bp < part.end);
  }
  const detail = isDetailFeature(item), key = item.featureChooser ? `chooser:${item.featureChooser.map(feature => `${feature[1]}-${feature[2]}`).join(",")}` : item.overview ? `overview:${item.chr.name}:${Math.floor(item.bp)}` : item.region ? `region:${item.chr.name}:${item.band?.[3] || Math.floor(item.bp / 100000)}` : detail ? `feature:${state.focus?.name}:${item[3]}:${item[4]}:${item[0]}:${item[1]}:${item[2]}:${item.spliceType || ""}:${mixedPart?.start ?? ""}` : `gene:${item[5]}`;
  const sameContent = el.dataset.key === key; el.hidden = false;
  if (sameContent) { el.style.left = `${Math.min(x + 12, innerWidth - 280)}px`; el.style.top = `${Math.min(y + 12, innerHeight - 65)}px`; return; }
  if (item.featureChooser) {
    el.innerHTML = `<strong>Overlapping annotated features</strong><br><span style="color:#aab6bd">${item.featureChooser.length} distinct genomic intervals · click to choose</span>`;
    el.dataset.key = `chooser:${item.featureChooser.map(feature => `${feature[1]}-${feature[2]}`).join(",")}`; el.style.left = `${Math.min(x + 12, innerWidth - 280)}px`; el.style.top = `${Math.min(y + 12, innerHeight - 65)}px`; return;
  }
  if (item.overview) {
    el.innerHTML = `<strong>chr${item.chr.name}</strong><br><span style="color:#aab6bd">T2T-CHM13v2.0 reference · ${(item.chr.length / 1e6).toFixed(1)} Mb · ${(item.bp + 1).toLocaleString()} bp</span>`;
    el.dataset.key = key;
    el.style.left = `${Math.min(x + 12, innerWidth - 280)}px`; el.style.top = `${Math.min(y + 12, innerHeight - 65)}px`; return;
  }
  if (item.region) {
    const genes = state.genesByChr.get(item.chr.name) || [], band = item.band;
    const start = band?.[1] ?? Math.floor(item.bp / 100_000) * 100_000, end = band?.[2] ?? Math.min(item.chr.length, start + 100_000);
    const overlapping = visibleGenes(genes, start, end).filter(g => g[1] < end && g[2] > start), coding = overlapping.filter(g => classifyGeneBiotype(g[6]) === "protein-coding").length;
    const bins = state.gc.get(item.chr.name), gc = bins?.[Math.floor(item.bp / 100_000)];
    const gcText = gc && gc.canonicalBases ? ` · GC ${(100 * gc.gcBases / gc.canonicalBases).toFixed(1)}%` : " · GC unavailable";
    const name = band?.[3] || `chr${item.chr.name} · 100 kb region`;
    el.innerHTML = `<strong>${name}</strong><br><span style="color:#aab6bd">T2T-CHM13v2.0 · chr${item.chr.name}:${(start + 1).toLocaleString()}–${end.toLocaleString()}${gcText} · ${overlapping.length} genes (${coding} protein-coding, ${overlapping.length - coding} other)</span>`; el.dataset.key = key;
    el.style.left = `${Math.min(x + 12, innerWidth - 280)}px`; el.style.top = `${Math.min(y + 12, innerHeight - 72)}px`; return;
  }
  const name = detail ? item[5] : item[4], type = detail ? (item.spliceBoundary !== undefined ? `Splice ${item.spliceType} · ${item[7]} strand` : ({ t: "Transcript", e: "Exon", i: "Intron", u: item[6] === "utr5" ? "5′ UTR" : "3′ UTR", c: "CDS", z: "Stop codon" }[item[0]] || item[6] || "Genomic feature")) : `${geneBiotypeLabel(item)} · source ${item[6]}`;
  const chr = detail ? state.focus.name : item[0], start = detail ? item[1] : item[1], end = item[2];
  const gene = detail ? state.genesById.get(String(item[3]).toLowerCase()) : null;
  const model = detail && ["e", "i"].includes(item[0]) ? geneExonModel(chr, item[3], state.featuresByChr.get(chr) || []) : null;
  const shared = model ? (item[0] === "e" ? model.exons : model.introns).get(`${start}:${end}`) : null;
  const identityLabels = { coding: "CDS", utr5: "5′ UTR", utr3: "3′ UTR", noncoding: "noncoding exon", unknown: "unresolved coding annotation" };
  const identitySupport = new Map();
  if (shared?.annotationSegments) for (const segment of shared.annotationSegments) for (const [transcript, functionalClass] of segment.classByTranscript || []) {
    if (!identitySupport.has(functionalClass)) identitySupport.set(functionalClass, new Set());
    identitySupport.get(functionalClass).add(transcript);
  }
  const identityText = [...identitySupport].map(([functionalClass, accessions]) => `${identityLabels[functionalClass] || functionalClass} (${accessions.size} transcript${accessions.size === 1 ? "" : "s"})`).join(", ");
  const intronMembers = detail && (["i", "e"].includes(item[0]) || item.spliceBoundary !== undefined) ? [...(shared?.transcripts || item.transcriptIds || [item[4]])].filter(Boolean).sort() : [];
  const extra = detail ? ` · ${gene?.[4] || "gene"}${item[4] ? " · " + item[4] : ""} · ${item[7] || gene?.[3] || ""} strand · ${(end - start).toLocaleString()} bp${item.combinedExonId ? ` · combined exon ${item.combinedExonId}` : item[0] === "e" && item[8] ? ` · transcript exon ${transcriptExonLabel(model, item[4], item)}` : ""}${shared ? ` · ${shared.id} shared by ${shared.transcripts.size} transcripts${identityText ? ` · functional identities: ${identityText}` : ""}` : ""}${detail && item[0] === "i" && shared?.retained ? " · retained-intron overlap annotated" : ""}` : "";
  const junction = item?.spliceJunction || item?.sharedIntron || (item?.[0] === "s" ? geneExonModel(chr, item[3], state.featuresByChr.get(chr) || []).junctions.find(candidate => candidate.start === start && candidate.end === end) : null);
  const junctionInfo = junction ? `<br><span style="color:#d8e4e7">${splicePairLabel(junction)} · ${spliceJunctionDescription(junction)}</span>
    <br>Donor ${junction.donor.edge.toLocaleString()} → acceptor ${junction.acceptor.edge.toLocaleString()} · ${junction.strand} strand (0-based boundaries)
    ${junction.excludedExons.length ? "<br>Excluded: " + spliceExclusionsText(junction) : ""}
    <br>${[...junction.transcripts].join(", ")}` : "";
  const site = item.spliceSite;
  const siteConnectivity = site ? `<br>${site.exonId}:${site.label} · Boundary ${site.edge.toLocaleString()} (0-based)
    <br>Dinucleotide: ${item.spliceMotif || "reference bases unavailable"} · ${site.alternative ? "Alternative usage annotated" : "Single site for this role"}
    <br>${site.junctions.map(partner => `${site.donor ? "Acceptor" : "Donor"} ${partner.partner.toLocaleString()} · ${[...partner.transcripts].join(", ")}`).join("<br>")}` : "";
  const siteInfo = (item.spliceSites || []).map(site => {
    const donor = site.donors, acceptor = site.acceptors;
    const describe = (role, accessions) => {
      return accessions.length ? `${role} ${site.bp.toLocaleString()} (0-based boundary) · ${accessions.slice(0, 4).join(", ")}${accessions.length > 4 ? ` +${accessions.length - 4} more` : ""}` : "";
    };
    return [describe(`Donor ${site.donorLabel}`, donor), describe(`Acceptor ${site.acceptorLabel}`, acceptor)].filter(Boolean).join(" · ");
  }).join("<br>");
  const functionalInfo = mixedPart ? `<br><strong>Transcript annotation support · ${(mixedPart.start + 1).toLocaleString()}–${mixedPart.end.toLocaleString()}</strong>` +
    [...mixedPart.support].map(([kind, ids]) =>
      `<br>${functionLabels[kind]} · ${ids.size} annotated accession${ids.size === 1 ? "" : "s"} · ${[...ids].sort().join(", ")}`).join("") : "";
  const intronMembership = intronMembers.length ? `<br><span style="color:#aab6bd">Transcript accessions (${intronMembers.length}): ${intronMembers.slice(0, 8).join(", ")}${intronMembers.length > 8 ? ` +${intronMembers.length - 8} more` : ""}</span>` : "";
  el.innerHTML = `<strong>${name}</strong><br><span style="color:#aab6bd">${type} · chr${chr}:${(start + 1).toLocaleString()}–${end.toLocaleString()}${extra}</span>${siteInfo ? "<br>" + siteInfo : ""}${intronMembership}${junctionInfo}${siteConnectivity}${functionalInfo}`;
  el.dataset.key = key; el.style.left = `${Math.min(x + 12, innerWidth - 280)}px`; el.style.top = `${Math.min(y + 12, innerHeight - 65)}px`;
}
function activateFeature(item) {
  if (!item) return;
  if (item.featureChooser) { openFeatureChooser(item.featureChooser); return; }
  if (item.geneSpan && item.gene) {
    if (item.locusLabel) openGeneArchitecture(item.gene);
    else if (item.gene.sharedLocus) inspectSharedLocus(item.gene.sharedLocus);
    else openGeneArchitecture(item.gene);
    return;
  }
  if (item.spliceBoundary !== undefined) {
    const gene = state.data.genes.find(candidate => candidate[0] === state.focus?.name && candidate[5] === item[3]); if (!gene) return;
    if (state.selected?.[5] !== gene[5]) {
      state.selectedTranscript = defaultTranscriptId(gene);
      state.userSelectedTranscript = false;
    }
    state.selected = gene; state.selectedFeature = item;
    const boundary = item.spliceBoundary, start = clamp(boundary - state.spliceFlank, 0, state.focus.length - 1), end = clamp(boundary + state.spliceFlank, start + 1, state.focus.length);
    state.sequenceSelection = { chr: state.focus.name, start, end, kind: "splice-flank", geneId: gene[5],
      strand: item[7], transcriptAccessions: item.transcriptIds }; state.activeEndpoint = "start"; showGeneContext(gene); showSequenceActions(); draw(); return;
  }
  if (item.region) { showTooltip(null); if (item.band) showBandCatalog(item.chr, item.band); return; }
  if (!isDetailFeature(item)) { if (Array.isArray(item) && item[4]) openGeneArchitecture(item); else navigateGene(item); return; }
  const gene = state.data.genes.find(candidate => candidate[0] === state.focus.name && candidate[5] === item[3]);
  if (!gene) return;
  const changedGene = state.selected?.[5] !== gene[5] || state.selected?.[0] !== gene[0];
  state.selectedFeature = item;
  state.selectedTranscript = item[4] || (changedGene || item.locusGenes ? defaultTranscriptId(gene) : state.selectedTranscript);
  if (item[0] === "t" && item[4]) state.userSelectedTranscript = true;
  else if (changedGene) state.userSelectedTranscript = Boolean(item[4]);
  state.selected = gene;
  state.sequenceSelection = { chr: state.focus.name, start: item[1], end: item[2], assembly: state.data.assembly, geneId: gene[5], strand: item[7] || gene[3], transcriptAccessions: [...(item.sharedExon?.transcripts || item.sharedIntron?.transcripts || item.transcriptIds || item.spliceJunction?.transcripts || [item[4]])].filter(Boolean), kind: "annotated-feature", featureType: item[0], featureName: item[5], transcriptId: item[4] || state.selectedTranscript };
  state.activeEndpoint = null;
  showGeneContext(gene);
  showSequenceActions(); draw();
  if (item[0] === "t") loadTranscriptData(gene, item);
}
function openFeatureChooser(features) {
  const sorted = [...features].sort((a, b) => a[1] - b[1] || a[2] - b[2] || String(a[4]).localeCompare(String(b[4])));
  contextEl.innerHTML = `<strong>Choose annotated interval</strong><span>${sorted.length} overlapping transcript-specific features</span><div class="region-catalog"></div>`;
  const list = contextEl.querySelector(".region-catalog");
  for (const feature of sorted) {
    const button = document.createElement("button"); button.className = "result";
    button.textContent = `${feature[5]} · ${feature[4]} · chr${state.focus?.name}:${(feature[1] + 1).toLocaleString()}–${feature[2].toLocaleString()} · ${feature[2] - feature[1]} bp`;
    button.onclick = () => activateFeature(feature); list.append(button);
  }
  contextEl.classList.add("show"); contextEl.classList.add("molecular-context");
}
function showBandCatalog(chr, band) {
  const genes = visibleGenes(state.genesByChr.get(chr.name) || [], band[1], band[2]).filter(g => g[1] < band[2] && g[2] > band[1]);
  const counts = biotypeCounts(genes), coding = counts.get("Protein-coding") || 0;
  const summary = [...counts].sort((a, b) => b[1] - a[1]).map(([type, count]) => `${count} ${type}`).join(" · ");
  const catalog = genes.slice().sort((a, b) => a[1] - b[1]);
  contextEl.innerHTML = `<strong>${band[3]} · chr${chr.name}</strong><span>${(band[2] - band[1]).toLocaleString()} bp · ${genes.length} genes</span><span class="tx-title">${summary || "No overlapping annotated genes"}</span><input class="region-filter" placeholder="Filter this band" aria-label="Filter genes in cytoband"><div class="region-catalog"></div>`;
  contextEl.classList.remove("gene-drawer"); contextEl.classList.add("show");
  const list = contextEl.querySelector(".region-catalog"), filter = contextEl.querySelector(".region-filter");
  const render = () => {
    const q = filter.value.trim().toLowerCase(); list.replaceChildren();
    for (const gene of catalog) if (!q || gene[4].toLowerCase().includes(q) || gene[5].toLowerCase().includes(q) || gene[6].toLowerCase().includes(q)) {
      const button = document.createElement("button"); button.className = "result";
      button.innerHTML = `${gene[4]}<small>${gene[5]} · ${geneBiotypeLabel(gene)} (RefSeq ${gene[6]}) · ${gene[3]} strand · chr${chr.name}:${(gene[1] + 1).toLocaleString()}–${gene[2].toLocaleString()}</small>`;
      button.onclick = () => { state.selected = gene; state.selectedFeature = null; state.selectedTranscript = null; animateSearch(gene); }; list.append(button);
    }
  };
  filter.oninput = render; render();
}
function handleWheel(e) {
  if (["marquee", "range", "protein", "dna"].includes(state.drag?.kind)) { e.preventDefault(); return; }
  e.preventDefault(); cancelCameraAnimation(); const rect = canvas.getBoundingClientRect(), screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }, factor = Math.exp(-e.deltaY * .0011 * Number(atlasSetting("zoom-speed")));
  if (!state.focus) { const hit = overviewHit(screen); if (hit) focusAt(hit.chr, hit.bp, screen, null, false); else { zoomOverviewAt(screen, factor); state.viewpoint = "genome"; scheduleDraw(); return; } }
  zoomFocusedAt(screen, factor); state.zoom = state.view.zoomLevel;
  if (state.view.zoomLevel <= 1.001 && factor < 1) { state.focus = null; state.view = null; state.zoom = 1; }
  syncViewpointFromCamera();
  scheduleDraw();
}
function zoomFocusedAt(screen, factor, translation) {
  if (!state.view || !state.focus) return;
  if (state.proteinHover) { setProteinHover(null); showTooltip(null); }
  if (state.geneNavigationOrientation && !state.locked) { state.geneNavigationOrientation = false; state.view.setOrientationLock(null); }
  const boundedFactor = factor > 1 ? Math.min(factor, MAX_BASE_PIXELS / state.view.scale) : factor;
  const molecular = ["transcripts", "sequence"].includes(state.viewpoint) && Math.abs(state.view.angle) < .2;
  state.view.zoomAt(molecular ? { x: screen.x, y: state.view.height / 2 + state.view.axisShift } : screen, boundedFactor);
  if (translation) {
    const c = Math.cos(state.view.angle), s = Math.sin(state.view.angle);
    const longitudinal = translation.x * c + translation.y * s;
    state.view.panByScreen(longitudinal * c, longitudinal * s);
  }
  state.view.constrainToAxis(state.focus.length);
  if (molecular || translation) state.view.centerY = 0;
  state.zoom = state.view.zoomLevel;
}
function navigatorZoomLimits() {
  const view = state.view;
  return view ? {
    min: view.minZoom,
    max: Math.max(view.minZoom, Math.min(view.maxZoom, view.zoomLevel * MAX_BASE_PIXELS / view.scale)),
  } : { min: 1, max: 4 };
}
let lastNavigatorPalette = "";
function syncZoomNavigator() {
  const { min, max } = navigatorZoomLimits();
  const current = state.view?.zoomLevel ?? state.overviewScale;
  const position = max > min ? clamp(Math.log(current / min) / Math.log(max / min), 0, 1) : 0;
  if (Number(zoomRail.value) !== position) zoomRail.value = position;
  zoomOut.disabled = current <= min * 1.00001;
  zoomIn.disabled = state.view ? current >= max * .99999 : false;
  for (const button of zoomDestinations) {
    const active = button.dataset.zoomView === state.viewpoint || (!state.focus && button.dataset.zoomView === "chromosome");
    if (button.getAttribute("aria-pressed") !== String(active)) button.setAttribute("aria-pressed", String(active));
  }
  const label = zoomDestinations.find(button => button.dataset.zoomView === state.viewpoint)?.title || "Genome overview";
  if (zoomRail.getAttribute("aria-valuetext") !== label) zoomRail.setAttribute("aria-valuetext", label);
  const paletteKey = `${paletteName}:${themeName}`;
  if (lastNavigatorPalette !== paletteKey) {
    lastNavigatorPalette = paletteKey;
    for (const base of ["A", "T", "G", "C"]) zoomNavigator.style.setProperty(`--zoom-${base.toLowerCase()}`, dnaColor(base));
  }
}
function focusForZoomNavigator() {
  if (state.view) return;
  const chr = state.data?.chromosomes.find(item => item.name === state.selected?.[0]) ||
    state.layout.find(item => item.chr.name === state.hoveredChromosome)?.chr || state.data?.chromosomes[0];
  if (chr) focusAt(chr, chr.length / 2, undefined, 1, false);
}
function zoomFromNavigator(factor) {
  cancelCameraAnimation();
  if (!state.view && factor > 1) focusForZoomNavigator();
  if (state.view) zoomFocusedAt(state.view.viewportCenter, factor);
  else zoomOverviewAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, factor);
  syncViewpointFromCamera();
  scheduleDraw();
}
for (const button of zoomDestinations) {
  button.onclick = () => {
    if (!state.data) return;
    const gene = state.selected?.[0] === state.focus?.name || !state.focus ? state.selected : null;
    destinationFor(gene, button.dataset.zoomView, { fromNavigator: true });
  };
}
zoomRail.oninput = () => {
  const position = Number(zoomRail.value);
  if (!state.view && position > 0) focusForZoomNavigator();
  if (!state.view) return;
  const { min, max } = navigatorZoomLimits();
  zoomFromNavigator(min * (max / min) ** position / state.view.zoomLevel);
};
zoomRail.onkeydown = event => {
  const direction = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  zoomRail.value = clamp(Number(zoomRail.value) + direction * .025, 0, 1);
  zoomRail.oninput();
};
function bindZoomStep(button, direction) {
  let delay = 0, frame = 0, held = false;
  function stop() { clearTimeout(delay); cancelAnimationFrame(frame); }
  button.onpointerdown = event => {
    if (event.button !== 0) return;
    held = false;
    button.setPointerCapture(event.pointerId);
    delay = setTimeout(() => {
      held = true;
      let last = performance.now();
      const repeat = now => {
        if (button.disabled) return;
        zoomFromNavigator(Math.exp(direction * Math.min(now - last, 35) * .002));
        last = now;
        frame = requestAnimationFrame(repeat);
      };
      frame = requestAnimationFrame(repeat);
    }, 300);
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) button.addEventListener(type, stop);
  button.onclick = event => {
    if (!held || event.detail === 0) zoomFromNavigator(1.25 ** direction);
    held = false;
  };
}
bindZoomStep(zoomOut, -1);
bindZoomStep(zoomIn, 1);
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--zoom-dock-height", `${zoomDock.offsetHeight}px`);
}).observe(zoomDock);
installPinch(canvas, {
  begin() {
    cancelCameraAnimation();
    state.drag = null;
    state.snapPreview = null;
  },
  move(previous, current, factor) {
    const rect = canvas.getBoundingClientRect();
    const point = { x: previous.x - rect.left, y: previous.y - rect.top };
    if (!state.focus) {
      const hit = overviewHit(point);
      if (hit && factor > 1) focusAt(hit.chr, hit.bp, point, null, false);
      else { zoomOverviewAt(point, factor); scheduleDraw(); return; }
    }
    zoomFocusedAt(point, factor, { x: current.x - previous.x, y: current.y - previous.y });
    syncViewpointFromCamera();
    scheduleDraw();
  },
});
const toolbar = document.querySelector("#atlas-toolbar");
const stackedToolbar = matchMedia("(max-width: 850px)");
function syncSearchPlaceholder() {
  searchEl.placeholder = stackedToolbar.matches ? "Search genes..." : "Gene or coordinates";
}
syncSearchPlaceholder();
stackedToolbar.addEventListener("change", syncSearchPlaceholder);
function syncToolbarClearance() {
  document.documentElement.style.setProperty("--toolbar-bottom", `${toolbar.getBoundingClientRect().bottom}px`);
}
syncToolbarClearance();
new ResizeObserver(syncToolbarClearance).observe(toolbar);
const minimapSetting = document.querySelector("#setting-minimap");
function syncNavigatorPreference() {
  minimapSetting.checked = loadAtlasSetting("show-minimap", String(!compactLayout.matches)) === "true";
  if (state.data) scheduleDraw();
}
syncNavigatorPreference();
compactLayout.addEventListener("change", syncNavigatorPreference);
minimapSetting.onchange = () => {
  saveAtlasSetting("show-minimap", String(minimapSetting.checked));
  syncNavigatorPreference();
};
function syncZoomNavigatorPreference() {
  const visible = loadAtlasSetting("show-zoom-navigator", "true") !== "false";
  zoomNavigatorSetting.checked = visible;
  zoomNavigator.hidden = !visible;
}
syncZoomNavigatorPreference();
zoomNavigatorSetting.onchange = () => {
  saveAtlasSetting("show-zoom-navigator", String(zoomNavigatorSetting.checked));
  zoomNavigator.hidden = !zoomNavigatorSetting.checked;
};
touchSelect.checked = loadAtlasSetting("touch-select", "false") === "true";
touchSelect.onchange = () => saveAtlasSetting("touch-select", String(touchSelect.checked));
// Screen geometry comes from the last rendered frame; the preview draws on its
// own canvas so pointer motion does not rerun the genomic renderer.
let marqueeCanvas, marqueeFrame = 0;
function marqueePolygon(a, b, halfHeight) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const x = (a.y - b.y) / length * halfHeight, y = (b.x - a.x) / length * halfHeight;
  return [{ x: a.x + x, y: a.y + y }, { x: b.x + x, y: b.y + y },
    { x: b.x - x, y: b.y - y }, { x: a.x - x, y: a.y - y }];
}
function marqueeIntersects(polygon, box) {
  const [a, b, c, d] = polygon;
  if (Math.max(a.x, b.x, c.x, d.x) <= box.left || Math.min(a.x, b.x, c.x, d.x) >= box.right ||
      Math.max(a.y, b.y, c.y, d.y) <= box.top || Math.min(a.y, b.y, c.y, d.y) >= box.bottom) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [x, y] of [[dx, dy], [-dy, dx]]) {
    const pa = a.x * x + a.y * y, pb = b.x * x + b.y * y, pc = c.x * x + c.y * y, pd = d.x * x + d.y * y;
    const low = (x >= 0 ? box.left : box.right) * x + (y >= 0 ? box.top : box.bottom) * y;
    const high = (x >= 0 ? box.right : box.left) * x + (y >= 0 ? box.bottom : box.top) * y;
    if (Math.max(pa, pb, pc, pd) <= low || Math.min(pa, pb, pc, pd) >= high) return false;
  }
  return true;
}
function sequenceMarqueeGeometry(grid, exonic) {
  const { origin, normal, start, end, step, loaded } = grid;
  const byStrand = { "+": [], "-": [] };
  if (exonic) {
    const features = state.featuresByChr.get(state.focus.name) || [];
    for (const exon of visibleFeatures(features, start, end)) if (exon[0] === "e" && byStrand[exon[7]]) {
      byStrand[exon[7]].push({ start: exon[1], end: exon[2] });
    }
    for (const strand of ["+", "-"]) byStrand[strand] = mergeSequenceIntervals(byStrand[strand]);
  }
  const included = (strand, bp, length = 1) => !exonic ||
    byStrand[strand].some(interval => interval.start <= bp && bp + length <= interval.end);
  const polygon = (track, { left, right, top, bottom }) => {
    const { origin, normal } = track, middle = (top + bottom) / 2;
    const point = along => ({ x: origin.x + normal.y * along + normal.x * middle,
      y: origin.y - normal.x * along + normal.y * middle });
    return marqueePolygon(point(left), point(right), (bottom - top) / 2);
  };
  const geometry = [];
  for (const [row, strand] of ["+", "-"].entries()) {
    const center = strandCenters[row], half = grid.cellHeight / 2;
    for (let bp = start; bp < end; bp++) {
      if (!loaded[bp - start] || !included(strand, bp)) continue;
      const bounds = { left: (bp - start) * step, right: (bp + 1 - start) * step, top: center - half, bottom: center + half };
      geometry.push({ polygons: [polygon(grid, bounds)], member: dnaMember(bp, bp + 1, strand) });
    }
  }
  for (const track of grid.frames) for (const cell of track.hits) {
    if (!included(track.strand, cell.bp, 3)) continue;
    geometry.push({ polygons: [polygon(track, cell)], member: {
      sequenceType: "frame", frame: track.frame, strand: track.strand, sequence: cell.sequence,
      residueStart: cell.residue, start: cell.bp, end: cell.bp + 3, key: `frame:${track.frame}:${cell.residue}`,
    } });
  }
  for (const track of [state.proteinTrack, ...(state.alternateProteinTracks || [])]) {
    if (!track) continue;
    const targets = new Map();
    const targetKey = hit => track.aggregate ? hitProteinPosition(hit) : hit.aa;
    for (const hit of track.hits) {
      const key = targetKey(hit);
      if (!Number.isFinite(key)) continue;
      if (exonic && !hit.codon.some(bp => bp >= start && bp < end && included(track.transcript[7], bp))) continue;
      if (!targets.has(key)) targets.set(key, { polygons: [], previewPolygons: [], split: Boolean(hit.option) });
      const { box } = hit;
      const shape = box ? [{ x: box.left, y: box.top }, { x: box.right, y: box.top },
        { x: box.right, y: box.bottom }, { x: box.left, y: box.bottom }] : polygon(track, hit);
      const target = targets.get(key);
      target.polygons.push(shape);
      target.previewPolygons.push(shape);
    }
    for (const cell of track.cells) {
      const target = targets.get(targetKey(cell));
      if (target && !target.split) target.polygons.push(polygon(track, cell));
    }
    for (const [key, target] of targets) {
      const selection = track.aggregate ? null : makeProteinSelection(track, key, key);
      target.member = track.aggregate ? aggregateProteinMember(track, key) : selection && { ...proteinMember(selection), alternateRow: track.alternate };
      if (target.member) geometry.push(target);
    }
  }
  return geometry;
}

function marqueeMatches(drag) {
  const { x, y, startX, startY, exonic } = drag;
  const box = { left: Math.min(x, startX), right: Math.max(x, startX),
    top: Math.min(y, startY), bottom: Math.max(y, startY) };
  const matches = [];
  for (const hit of drag.geometry) {
    if (exonic && hit.feature && hit.feature[0] !== "e") continue;
    if (hit.polygons.some(polygon => marqueeIntersects(polygon, box))) matches.push(hit);
  }
  // A box over both rows takes the main row. Another frame is selected on its own row.
  const main = matches.some(hit => hit.member?.aggregateId);
  const members = new Set(inFrameMembers(matches.map(hit => hit.member).filter(member => member && !(main && member.alternateRow))));
  return { box, matches: matches.filter(hit => !hit.member || members.has(hit.member)) };
}
function renderMarquee() {
  marqueeFrame = 0;
  const drag = state.drag;
  if (!drag?.moved || (drag.kind !== "marquee" && !drag.exonicPreview)) return;
  if (!marqueeCanvas) {
    marqueeCanvas = document.createElement("canvas");
    marqueeCanvas.setAttribute("aria-hidden", "true");
    marqueeCanvas.style.cssText = "position:fixed;pointer-events:none;z-index:2";
    canvas.after(marqueeCanvas);
  }
  const rect = drag.rect || canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  if (marqueeCanvas.hidden || !marqueeCanvas.width || marqueeCanvas.width !== Math.round(rect.width * dpr) ||
      marqueeCanvas.height !== Math.round(rect.height * dpr)) {
    Object.assign(marqueeCanvas.style, { left: rect.left + "px", top: rect.top + "px",
      width: rect.width + "px", height: rect.height + "px" });
    marqueeCanvas.width = Math.round(rect.width * dpr); marqueeCanvas.height = Math.round(rect.height * dpr);
  }
  marqueeCanvas.hidden = false; marqueeCanvas.style.display = "block";
  const overlay = marqueeCanvas.getContext("2d");
  overlay.setTransform(dpr, 0, 0, dpr, 0, 0);
  overlay.clearRect(0, 0, rect.width, rect.height);
  if (drag.exonicPreview) {
    const bounds = state.view.visibleBounds(), chr = state.focus;
    const lo = Math.max(0, bounds.minX), hi = Math.min(chr.length, bounds.maxX);
    const normal = state.translationLayout?.normal || { x: -Math.sin(state.view.angle), y: Math.cos(state.view.angle) };
    const half = centralGenomeGeometry(state.view, chr, hi - lo).half;
    paintSequenceSelection(overlay, drag.exonicPreview, lo, hi, normal, -half, half, false);
    overlay.strokeStyle = selectionBoundaryColor(); overlay.lineWidth = 2; overlay.setLineDash([4, 3]);
    overlay.beginPath();
    for (const member of drag.exonicPreview) {
      const a = worldPoint(member.start), b = worldPoint(member.end);
      overlay.moveTo(a.x, a.y); overlay.lineTo(b.x, b.y);
    }
    overlay.stroke(); overlay.setLineDash([]); return;
  }
  const { box, matches } = marqueeMatches(drag);
  const selected = matches.flatMap(hit => {
    const member = hit.member || marqueeMember(hit.feature);
    return member.junctionOnly ? [] : member.intervals || [{ start: member.start, end: member.end }];
  });
  const previous = drag.additive && state.sequenceSelection?.chr === state.focus?.name ?
    selectionPaintIntervals(state.sequenceSelection) : [];
  const intervals = mergeSequenceIntervals([...previous, ...selected]);
  const bounds = state.view.visibleBounds(), chr = state.focus;
  const lo = Math.max(0, bounds.minX), hi = Math.min(chr.length, bounds.maxX);
  const normal = state.sequenceGrid?.normal || state.translationLayout?.normal ||
    { x: -Math.sin(state.view.angle), y: Math.cos(state.view.angle) };
  const half = centralGenomeGeometry(state.view, chr, hi - lo).half;
  paintSequenceSelection(overlay, intervals, lo, hi, normal,
    state.sequenceGrid ? strandBandTop : -half, state.sequenceGrid ? strandBandBottom : half);
  for (const hit of matches) for (const polygon of hit.previewPolygons || []) {
    overlay.strokeStyle = selectionBoundaryColor(); overlay.lineWidth = 2;
    overlay.beginPath(); overlay.moveTo(polygon[0].x, polygon[0].y);
    for (const point of polygon.slice(1)) overlay.lineTo(point.x, point.y);
    overlay.closePath(); overlay.stroke();
  }
  overlay.strokeStyle = selectionBoundaryColor(); overlay.lineWidth = 2; overlay.setLineDash([4, 3]);
  overlay.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  overlay.setLineDash([]);
}
function clearMarquee() {
  if (marqueeFrame) cancelAnimationFrame(marqueeFrame);
  marqueeFrame = 0;
  if (marqueeCanvas) { marqueeCanvas.hidden = true; marqueeCanvas.style.display = "none"; }
}
function marqueeMember(feature) {
  const member = selectionMember({ start: feature[1], end: feature[2], strand: feature[7],
    transcriptAccessions: [...(feature.transcriptIds || feature.spliceJunction?.transcripts || [feature[4]])].filter(Boolean) }, feature);
  if (feature.spliceJunction) {
    member.junctionOnly = true;
    member.donor = feature[7] === "-" ? feature[2] : feature[1];
    member.acceptor = feature[7] === "-" ? feature[1] : feature[2];
  }
  return member;
}
function mergeMarqueeMembers(members, additive) {
  const byKey = new Map((additive ? currentSelectionMembers() : []).map(member => [member.key, member]));
  for (const member of members) if (!byKey.has(member.key)) byKey.set(member.key, member);
  commitSelectionMembers([...byKey.values()]);
}
function exonicRangeMembers(start, end) {
  const byInterval = new Map();
  for (const f of visibleFeatures(state.featuresByChr.get(state.focus.name) || [], start, end)) {
    if (f[0] !== "e" || f[1] >= end || f[2] <= start) continue;
    const left = Math.max(start, f[1]), right = Math.min(end, f[2]), key = `exon-range:${f[3]}:${left}:${right}`;
    if (!byInterval.has(key)) byInterval.set(key, { key, start: left, end: right, featureType: "e",
      strand: f[7], geneId: f[3], label: "Exonic sequence in range", transcripts: [] });
    byInterval.get(key).transcripts.push(f[4]);
  }
  return [...byInterval.values()];
}
canvas.addEventListener("wheel", handleWheel, { passive: false });
function genomicDragSelection(gesture, point) {
  const bp = point ? clamp(Math.floor(genomicCoordinateAtScreen(point)), 0, state.focus.length - 1) : gesture.anchor;
  return { kind: "dna", chr: state.focus.name, assembly: state.data.assembly, strand: gesture.strand,
    start: Math.min(gesture.anchor, bp), end: Math.max(gesture.anchor, bp) + 1 };
}

canvas.addEventListener("pointerdown", e => {
  setProteinHover(null);
  if (state.drag) return;
  cancelCameraAnimation();
  canvas.setPointerCapture(e.pointerId);
  const range = state.focus && state.view ? state.view.visibleBounds().maxX - state.view.visibleBounds().minX : Infinity;
  const rect = canvas.getBoundingClientRect(), screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const sequenceView = state.viewpoint === "sequence" && range <= 2500 && state.sequenceReader;
  const coordinate = genomicCoordinateAtScreen(screen);
  const selectableAxis = state.focus && Number.isFinite(coordinate) && coordinate >= 0 && coordinate < state.focus.length;
  const axis = selectableAxis ? worldPoint(coordinate) : null;
  const chromosomeGesture = state.viewpoint === "chromosome" && Boolean(state.view);
  const band = chromosomeGesture ? featureAt(screen, e.pointerType === "touch") : null;
  const additive = e.shiftKey && !chromosomeGesture;
  const rightButton = e.button === 2 && e.pointerType !== "touch";
  const allowMarquee = rightButton && state.view && (state.sequenceGrid ||
    !chromosomeGesture && state.viewpoint !== "genome");
  const startHit = additive || rightButton ? featureAt(screen, false) : null;
  const additiveHit = additive ? startHit : null;
  const dnaHit = dnaCellAt(screen);
  const rightSequenceHit = rightButton && (proteinHitAt(screen) || dnaHit ||
    state.sequenceGrid?.frames.some(track => proteinHitAt(screen, track)));
  const sequenceTrack = Boolean(e.ctrlKey && dnaHit || !state.sequenceGrid && (band?.region || (selectableAxis && axis && Math.hypot(screen.x - axis.x, screen.y - axis.y) <= (sequenceView ? 28 : 16))));

  const forcePan = !rightButton && (state.spaceHeld || e.button === 1);
  if (e.button === 0 && !forcePan) {
    const target = proteinPointerTarget(screen, e.pointerType === "touch");
    if (target && (!target.dragOnly || !dnaHit)) {
      const { track, hit, dragOnly } = target;
      focusSequenceCanvas();
      const previous = state.sequenceSelection;
      const previousAnchor = previous?.chr === state.focus?.name ? previous.proteinAnchor : null;
      const extend = !track.aggregate && !track.frame && e.shiftKey && previousAnchor?.transcriptId === track.transcript?.[4] &&
        Number.isInteger(previousAnchor?.aa);
      const canExtendAggregate = track.aggregate && e.shiftKey && previous?.chr === track.chr &&
        previous.proteinAnchor?.geneId === track.transcript[3];
      const aggregateAnchor = track.aggregate ? canExtendAggregate ? previous.proteinAnchor :
        { geneId: track.transcript[3], transcriptId: track.transcript[4], position: hitProteinPosition(hit), aa: hit.aa } : null;
      state.drag = { kind: track.frame ? "frame" : "protein", pointerId: e.pointerId, track, hit, dragOnly,
        anchor: extend ? previousAnchor.aa : hit.aa, residue: hit.aa, extend: extend || canExtendAggregate,
        aggregateAnchor, originX: e.clientX, originY: e.clientY, moved: false, additive: e.shiftKey,
        navigate: !track.frame && e.altKey };
      showTooltip(null);
      canvas.style.cursor = "text";
      return;
    }
    if (dnaHit && !e.ctrlKey) {
      const previous = state.sequenceSelection;
      const extend = e.shiftKey && previous?.kind === "dna" && previous.chr === state.focus.name;
      state.drag = { kind: "dna", pointerId: e.pointerId, anchor: extend ? previous.start : dnaHit.bp,
        strand: dnaHit.strand, extend, originX: e.clientX, originY: e.clientY, moved: false, additive: e.shiftKey };
      showTooltip(null);
      canvas.style.cursor = "text";
      return;
    }
  }
  let endpoint = null;
  if (!rightButton && !chromosomeGesture && !additive && state.sequenceSelection?.chr === state.focus?.name && state.view) {
    endpoint = selectionEndpointAt(screen);
  }
  const selectRange = Boolean(state.focus && state.view && sequenceTrack && e.shiftKey && !forcePan && !rightButton);
  const directRange = Boolean(state.focus && state.view && sequenceTrack && !forcePan && !rightButton &&
    (e.pointerType !== "touch" || touchSelect.checked));
  const marquee = allowMarquee;
  if (marquee) { focusSequenceCanvas(); showTooltip(null); }
  const rawAnchor = (endpoint || selectRange || directRange) ? genomicCoordinateAtScreen(screen) : null;
  const selection = state.sequenceSelection;
  const previous = selectRange && selection && selection.chr === state.focus.name && selection.kind !== "protein" ? selection : null;
  const anchor = rawAnchor == null ? null : !chromosomeGesture && !e.ctrlKey && selectRange && previous ? (Math.abs(rawAnchor - previous.start) < Math.abs(rawAnchor - previous.end) ? previous.end : previous.start) : rawAnchor;
  if (endpoint && !forcePan) { state.activeEndpoint = endpoint; if (e.pointerType !== "touch") showEndpointMagnifier(endpoint); }
  state.drag = { x: e.clientX, y: e.clientY, originX: e.clientX, originY: e.clientY, startedAt: performance.now(), pointerId: e.pointerId, moved: false, forcePan, kind: rightButton ? (marquee ? "marquee" : "right-click") : forcePan ? "pan" : endpoint ? `handle-${endpoint}` : selectRange || directRange ? "range" : "pan", anchor, sequenceView, sequenceTrack, shiftRange: selectRange, chromosomeGesture, band, additive, additiveHit, rightButton, startHit, rightSequenceHit, angle: state.view?.angle };
  if (marquee) Object.assign(state.drag, { rect, startX: screen.x, startY: screen.y,
    geometry: state.sequenceGrid ? sequenceMarqueeGeometry(state.sequenceGrid, e.ctrlKey) : state.unifiedFeatureHits.flatMap(hit => {
      const points = hit.segment || hit.path;
      if (!points || !["e", "i", "s"].includes(hit.feature[0])) return [];
      const half = hit.visualHalfHeight ?? (hit.feature[0] === "e" ? 8.5 : 1);
      return [{ feature: hit.feature, polygons: hit.visualParts ? hit.visualParts.map(part => marqueePolygon(...part.segment, part.half)) :
        points.slice(1).map((point, i) => marqueePolygon(points[i], point, half)) }];
    }) });
  state.drag.exonic = e.ctrlKey && !chromosomeGesture;
  canvas.style.cursor = state.drag.kind === "pan" ? "grabbing" : state.drag.kind === "range" ? "text" : "crosshair";
});
canvas.addEventListener("pointermove", e => {
  if (state.drag) {
    if (e.pointerId !== state.drag.pointerId) return;
    const gesture = state.drag;
    if (["protein", "dna", "frame"].includes(gesture.kind)) {
      gesture.moved ||= Math.hypot(e.clientX - gesture.originX, e.clientY - gesture.originY) > 4;
      if (!gesture.moved) return;
      const rect = canvas.getBoundingClientRect();
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (gesture.kind === "dna") {
        const next = genomicDragSelection(gesture, point);
        if (gesture.preview?.start !== next.start || gesture.preview?.end !== next.end) {
          gesture.preview = next;
          scheduleDraw();
        }
        return;
      }
      if (gesture.kind === "frame") {
        const hit = proteinHitAt(point, gesture.track, true);
        if (hit && hit.residue !== gesture.residue) {
          gesture.residue = hit.residue;
          gesture.preview = { chr: state.focus.name, groups: groupSequenceMembers(frameRangeMembers(gesture.track, gesture.hit, hit)) };
          scheduleDraw();
        }
        return;
      }
      if (gesture.track.aggregate) {
        const endHit = proteinHitAt(point, gesture.track, true);
        const next = hitProteinPosition(endHit);
        if (next !== gesture.position) {
          gesture.position = next;
          const member = aggregateProteinDrag(gesture, endHit);
          gesture.preview = member ? { chr: gesture.track.chr, groups: groupSequenceMembers([member]) } : null;
          scheduleDraw();
        }
        return;
      }
      const residue = proteinResidueAt(point, gesture.track, true);
      if (residue !== gesture.residue) {
        gesture.residue = residue;
        gesture.preview = makeProteinSelection(gesture.track, gesture.anchor, residue);
        scheduleDraw();
      }
      return;
    }
    const fromX = e.clientX - gesture.originX, fromY = e.clientY - gesture.originY;
    const chromosomeRange = gesture.chromosomeGesture && gesture.kind === "range";
    const distance = chromosomeRange ? Math.abs(fromX * Math.cos(gesture.angle) + fromY * Math.sin(gesture.angle)) :
      Math.hypot(fromX, fromY);
    if (!gesture.moved && distance <= (chromosomeRange ? 14 : gesture.kind === "marquee" ? 2 : 4)) return;
    if (!gesture.moved && gesture.kind === "marquee") scheduleDraw();
    state.drag.moved = true;
    if (gesture.kind === "right-click") return;
    if (gesture.kind === "marquee") {
      gesture.x = e.clientX - gesture.rect.left; gesture.y = e.clientY - gesture.rect.top;
      if (!marqueeFrame) marqueeFrame = requestAnimationFrame(renderMarquee);
      return;
    }
    const dx = e.clientX - state.drag.x, dy = e.clientY - state.drag.y;
    if (["range", "handle-start", "handle-end"].includes(state.drag.kind) && state.view) {
      const rect = canvas.getBoundingClientRect(), world = genomicCoordinateAtScreen({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      const bounds = state.view.visibleBounds(), features = visibleFeatures(state.featuresByChr.get(state.focus.name) || [], bounds.minX, bounds.maxX);
      let snapped = world, bestPx = 8, snappedIsEndBoundary = false;
      if (state.snapEnabled && !e.altKey) for (const feature of features) if (["t", "e", "c", "s", "z"].includes(feature[0])) for (const [edge, isEnd] of [[feature[1], false], [feature[2], true]]) { const px = Math.abs(edge - world) * state.view.scale; if (px < bestPx) { bestPx = px; snapped = edge; snappedIsEndBoundary = isEnd; } }
      if (gesture.kind === "range" && !gesture.chromosomeGesture && (e.ctrlKey || gesture.exonic)) {
        gesture.exonic = true;
        const start = Math.max(0, Math.floor(Math.min(gesture.anchor, snapped)));
        const end = Math.min(state.focus.length, Math.floor(Math.max(gesture.anchor, snapped)) + 1);
        gesture.exonicPreview = exonicRangeMembers(start, end);
        if (!marqueeFrame) marqueeFrame = requestAnimationFrame(renderMarquee);
        return;
      }
      state.snapPreview = bestPx < 8 ? snapped : null;
      if (state.drag.kind === "handle-start" && state.sequenceSelection?.chr === state.focus.name) state.sequenceSelection.start = clamp(Math.min(Math.floor(snapped), state.sequenceSelection.end - 1), 0, state.focus.length - 1);
      else if (state.drag.kind === "handle-end" && state.sequenceSelection?.chr === state.focus.name) state.sequenceSelection.end = clamp(Math.max(Math.ceil(snapped) + (snappedIsEndBoundary ? 0 : 1), state.sequenceSelection.start + 1), 1, state.focus.length);
      else { state.selectedFeature = null; state.sequenceSelection = { chr: state.focus.name, start: clamp(Math.floor(Math.min(state.drag.anchor, snapped)), 0, state.focus.length - 1), end: clamp(Math.ceil(Math.max(state.drag.anchor, snapped)) + 1, 1, state.focus.length), kind: "contiguous" }; }
      if (e.pointerType !== "touch" && state.drag.kind.startsWith("handle-")) showEndpointMagnifier(state.activeEndpoint, snapped);
    } else if (state.focus && state.view) {
      const molecular = ["transcripts", "sequence"].includes(state.viewpoint) && Math.abs(state.view.angle) < .2;
      state.view.panByScreen(dx, molecular ? 0 : dy).constrainToAxis(state.focus.length);
      if (molecular) state.view.centerY = 0;
    } else if (state.overviewScale > 1.0001) {
      state.overviewX += dx; state.overviewY += dy; constrainOverview();
    } else { state.overviewX = 0; state.overviewY = 0; }
    if (state.drag.kind === "pan" && state.drag.moved) { if (!state.sequenceSelection) contextEl.classList.remove("show"); showTooltip(null); }
    state.drag.x = e.clientX; state.drag.y = e.clientY; scheduleDraw(); return;
  }
  const rect = canvas.getBoundingClientRect(), screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }, hit = featureAt(screen);
  state.hoveredAt = { x: e.clientX, y: e.clientY };
  const currentBounds = state.view?.visibleBounds(), sequenceAxis = state.view && state.viewpoint === "sequence" && currentBounds.maxX - currentBounds.minX <= 2500 ? worldPoint(state.view.centerX) : null;
  const endpoint = state.viewpoint === "chromosome" ? null : selectionEndpointAt(screen);
  const hoverTrack = [state.proteinTrack, ...(state.alternateProteinTracks || [])].find(track => track && proteinHitAt(screen, track)), annotatedHit = proteinHitAt(screen, hoverTrack || null);
  const frameHit = annotatedHit ? null : state.sequenceGrid?.frames.map(track => proteinHitAt(screen, track)).find(Boolean);
  const proteinHit = annotatedHit ? { ...annotatedHit, hoverRow: hoverTrack.alternate ? hoverTrack.transcript[4] : "annotated" } : (frameHit && { ...frameHit, codon: [frameHit.bp, frameHit.bp + 1, frameHit.bp + 2] });
  const residue = proteinHit?.aa ?? null;
  setProteinHover(proteinHit);
  canvas.style.cursor = proteinHit?.option ? "pointer" : residue !== null ? "text" : endpoint ? "crosshair" : hit ? "pointer" : sequenceAxis && Math.abs(screen.y - sequenceAxis.y) <= 28 ? "text" : "grab";
  const overviewChr = !state.focus ? overviewHit(screen)?.chr.name || null : null, previousChromosome = state.hoveredChromosome;
  state.hoveredChromosome = overviewChr;
  if (state.sequenceSelection?.chr === state.focus?.name && state.view && endpoint) canvas.style.cursor = "crosshair";
  // An annotation under the pointer behaves like any other clickable thing on the map.
  const hoveredAnnotation = annotationAt(screen);
  if (hoveredAnnotation) { canvas.style.cursor = "pointer"; canvas.title = `${hoveredAnnotation.label}${hoveredAnnotation.note ? " · " + hoveredAnnotation.note : ""}`; }
  else if (canvas.title) canvas.title = "";
  const gene = isDetailFeature(hit) ? state.genesById.get(String(hit[3]).toLowerCase()) || null : hit?.geneSpan ? hit.gene : Array.isArray(hit) ? hit : null;
  const previous = state.hoveredGene?.[5], previousFeature = state.hoveredFeature && `${state.hoveredFeature[0]}:${state.hoveredFeature[1]}:${state.hoveredFeature[2]}:${state.hoveredFeature[4]}:${state.hoveredFeature.spliceType || ""}`;
  state.hoveredHit = hit; state.hoveredGene = gene || null; state.hoveredFeature = isDetailFeature(hit) ? hit : null;
  const protein = hoverTrack;
  const option = proteinHit?.option, trace = hoverTrack && proteinTraceTarget(hoverTrack, annotatedHit);
  const traceHint = !trace ? "" : trace.end ? ` · ${trace.forward ? "Last" : "First"} coding exon` : ` · Alt-click for the ${trace.forward ? "next" : "previous"} exon`;
  showTooltip(option ? { proteinResidue: `${option.amino} · ${[...new Set(option.variants.map(variant => variant.sequence))].join("/")} · ${option.junctions.map(j => `donor ${j.donor.toLocaleString()} → acceptor ${j.acceptor.toLocaleString()}`).join(" · ")} (genomic boundaries) · Click to select${traceHint || " · Alt-click for splice partner"} · ${[...option.support.keys()].sort().join(", ")}${option.partners.length > 1 ? " · Alt+Shift-click for second partner" : ""}` } : frameHit ? { proteinResidue: `${frameHit.sequence} · Genomic reading frame` } : residue !== null ? { proteinResidue: `${protein.assembled.protein[residue]} · Residue ${residue + 1} · ${protein.transcript[4]}${protein.alternate ? " · Different reading frame from the row beside the exon" : ""}${traceHint}` } : hit, e.clientX, e.clientY);
  const currentFeature = state.hoveredFeature && `${state.hoveredFeature[0]}:${state.hoveredFeature[1]}:${state.hoveredFeature[2]}:${state.hoveredFeature[4]}:${state.hoveredFeature.spliceType || ""}`;
  if (previous !== state.hoveredGene?.[5] || previousFeature !== currentFeature || previousChromosome !== overviewChr) scheduleDraw();
});
canvas.addEventListener("pointerleave", () => { setProteinHover(null); showTooltip(null); if (state.hoveredGene || state.hoveredFeature || state.hoveredHit) { state.hoveredHit = null; state.hoveredGene = null; state.hoveredFeature = null; state.hoveredChromosome = null; showTooltip(null); scheduleDraw(); } });
canvas.addEventListener("pointerup", e => {
  const drag = state.drag;
  if (!drag || drag.pointerId !== e.pointerId) return;
  state.drag = null; state.snapPreview = null;
  if (["protein", "dna", "frame"].includes(drag.kind)) {
    drag.moved ||= Math.hypot(e.clientX - drag.originX, e.clientY - drag.originY) > 4;
    const rect = canvas.getBoundingClientRect(), point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (drag.dragOnly && !drag.moved) { scheduleDraw(); return; }
    if (drag.kind === "frame") {
      const endHit = drag.moved ? proteinHitAt(point, drag.track, true) : drag.hit;
      if (endHit) mergeMarqueeMembers(frameRangeMembers(drag.track, drag.hit, endHit), drag.additive);
      return;
    }
    if (drag.kind === "protein" && drag.navigate && !drag.moved && Number.isInteger(drag.hit.aa)) {
      traceProtein(drag.track, proteinTraceTarget(drag.track, drag.hit, e.shiftKey));
      return;
    }
    if (drag.kind === "protein" && drag.navigate && !drag.moved) {
      const partners = drag.hit.option.partners;
      const target = partners[e.shiftKey ? 1 : 0] ?? partners[0];
      if (target != null && state.view && state.focus) {
        cancelCameraAnimation(); setProteinHover(null); showTooltip(null);
        state.view.centerOn({ x: target, y: state.view.centerY }).constrainToAxis(state.focus.length);
        scheduleDraw();
      }
      return;
    }
    if (drag.kind === "protein") {
      const endHit = drag.moved ? proteinHitAt(point, drag.track, true) : drag.hit;
      const range = drag.track.aggregate ? null : makeProteinSelection(drag.track, drag.anchor, endHit?.aa);
      const exonMember = drag.track.blocks && !drag.moved && !drag.extend ? exonProteinMember(drag.track, drag.hit) : null;
      const member = exonMember || (drag.track.aggregate ? aggregateProteinDrag(drag, endHit) : range && proteinMember(range));
      const anchor = drag.aggregateAnchor || { transcriptId: drag.track.transcript[4], aa: drag.anchor };
      if (member) {
        if (drag.additive && !drag.extend && !drag.moved) toggleSelectionMember(member);
        else commitSelectionMembers(drag.additive && !drag.extend ? [...currentSelectionMembers(), member] : [member], anchor);
      } else scheduleDraw();
      return;
    }
    const selection = genomicDragSelection(drag, drag.moved || drag.extend ? point : null);
    if (!drag.moved && drag.additive && !drag.extend) {
      toggleSelectionMember(dnaMember(selection.start, selection.end, selection.strand));
      return;
    }
    state.sequenceSelection = selection;
    state.selectedFeature = null; state.activeEndpoint = null;
    state.sequencePropertiesRequest++; state.magnifierToken++;
    document.querySelector("#endpoint-magnifier")?.setAttribute("hidden", "");
    if (state.selected) showGeneContext(state.selected);
    showSequenceActions();
    scheduleDraw();
    return;
  }
  if (!(drag.chromosomeGesture && drag.kind === "range")) {
    drag.moved ||= Math.hypot(e.clientX - drag.originX, e.clientY - drag.originY) > (drag.kind === "marquee" ? 2 : 4) ||
      (e.pointerType === "touch" && performance.now() - drag.startedAt > 550);
  }
  if (["handle-start", "handle-end"].includes(drag?.kind)) { if (drag.moved) showSequenceActions(); if (e.pointerType !== "touch") showEndpointMagnifier(state.activeEndpoint); draw(); return; }
  if (!drag) return;
  const rect = canvas.getBoundingClientRect(), p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const releaseCoordinate = state.focus && state.view ? genomicCoordinateAtScreen(p) : null;
  const releaseAxis = releaseCoordinate != null && releaseCoordinate >= 0 && releaseCoordinate < state.focus.length
    ? worldPoint(releaseCoordinate) : null;
  if (drag.forcePan) return;
  if (drag.rightButton) {
    clearMarquee();
    if (drag.kind === "marquee" && drag.moved) {
      drag.x = p.x; drag.y = p.y;
      mergeMarqueeMembers(marqueeMatches(drag).matches.map(hit => hit.member || marqueeMember(hit.feature)), drag.additive);
    } else if (!drag.moved) {
      // Right-click on the genome opens the sequence selection panel; off the genome it drops the selection.
      if (onGenomeAt(p)) { if (state.sequenceSelection) void showSequenceActions({ open: true }); }
      else if (!drag.startHit && !drag.rightSequenceHit) { clearMolecularSelection(); draw(); }
    }
    return;
  }
  if (drag.kind === "range" && !drag.chromosomeGesture && drag.moved && (e.ctrlKey || drag.exonic)) {
    clearMarquee();
    const start = clamp(Math.floor(Math.min(drag.anchor, releaseCoordinate)), 0, state.focus.length - 1);
    const end = clamp(Math.floor(Math.max(drag.anchor, releaseCoordinate)) + 1, start + 1, state.focus.length);
    mergeMarqueeMembers(exonicRangeMembers(start, end), drag.additive);
    return;
  }
  if (!drag.moved) { const mark = annotationAt(p); if (mark) { showAnnotationBox(mark); return; } }
  const clickedFeature = drag.moved ? null : (drag.additive ? drag.additiveHit : drag.band || featureAt(p, e.pointerType === "touch"));
  if (!drag.moved && !clickedFeature && contextEl.querySelector(".region-filter")) contextEl.classList.remove("show");
  if (!drag.moved && !clickedFeature && !drag.sequenceTrack && !drag.chromosomeGesture) {
    clearMolecularSelection();
    contextEl.classList.remove("show");
    scheduleDraw();
  }
  const opensDrawer = clickedFeature?.geneSpan || (Array.isArray(clickedFeature) && !isDetailFeature(clickedFeature));
  if (!drag.moved && state.drawerOpen && !opensDrawer) closeGeneDrawer();
  if (!drag.moved && drag.chromosomeGesture) { activateFeature(clickedFeature); return; }
  if (!drag.moved && drag.additive && state.focus) {
    if (isDetailFeature(clickedFeature)) {
      const feature = clickedFeature;
      toggleSelectionMember(selectionMember({ start: feature[1], end: feature[2], strand: feature[7],
        transcriptAccessions: [...(feature.transcriptIds || feature.spliceJunction?.transcripts || [feature[4]])].filter(Boolean) }, feature));
      return;
    }
    const gene = clickedFeature?.geneSpan ? clickedFeature.gene : Array.isArray(clickedFeature) ? clickedFeature : null;
    if (gene) {
      const member = selectionMember({ start: gene[1], end: gene[2], strand: gene[3], kind: "gene-span", geneId: gene[5] });
      member.label = gene[4]; toggleSelectionMember(member); return;
    }
    if (drag.sequenceTrack && releaseAxis) {
      const start = Math.floor(genomicCoordinateAtScreen({ x: drag.originX - rect.left, y: drag.originY - rect.top }));
      toggleSelectionMember(selectionMember({ start, end: start + 1 })); return;
    }
  }
  if (drag.kind === "range") {
    if (!drag.moved && !drag.shiftRange) {
      const feature = clickedFeature, coordinate = releaseCoordinate, axis = releaseAxis;
      if (feature && !feature.region) { activateFeature(feature); return; }
      if (drag.sequenceTrack && axis && Math.hypot(p.x - axis.x, p.y - axis.y) <= (drag.sequenceView ? 26 : 16)) {
        const base = clamp(Math.floor(coordinate), 0, state.focus.length - 1); state.selectedFeature = null;
        state.sequenceSelection = { chr: state.focus.name, start: base, end: base + 1, kind: "contiguous" }; showSequenceActions(); draw(); return;
      }
    }
    if (!drag.moved && drag.shiftRange && state.view) {
      const coordinate = clamp(Math.floor(genomicCoordinateAtScreen(p)), 0, state.focus.length - 1), anchor = clamp(Math.floor(drag.anchor), 0, state.focus.length - 1);
      state.selectedFeature = null; state.sequenceSelection = { chr: state.focus.name, start: Math.min(anchor, coordinate), end: Math.max(anchor, coordinate) + 1, kind: "contiguous" };
    }
    if (state.sequenceSelection) showSequenceActions(); draw(); return;
  }
  if (!drag.moved) {
    if (!state.focus) { const hit = overviewHit(p); if (hit) focusAt(hit.chr, hit.bp, p, 1); }
    else if (drag.sequenceTrack && state.view) {
      const feature = clickedFeature, coordinate = releaseCoordinate, axis = releaseAxis;
      if (feature && !feature.region) activateFeature(feature);
      else if (axis && Math.hypot(p.x - axis.x, p.y - axis.y) <= (drag.sequenceView ? 26 : 16)) { const base = clamp(Math.floor(coordinate), 0, state.focus.length - 1); state.selectedFeature = null; state.sequenceSelection = { chr: state.focus.name, start: base, end: base + 1, kind: "contiguous" }; state.activeEndpoint = "start"; showSequenceActions(); draw(); }
      else activateFeature(feature);
    } else activateFeature(clickedFeature);
  }
});
for (const event of ["pointercancel", "lostpointercapture"]) canvas.addEventListener(event, e => {
  if (state.drag?.pointerId !== e.pointerId) return;
  state.drag = null;
  clearMarquee();
  state.snapPreview = null;
  canvas.style.cursor = "grab";
  scheduleDraw();
});
canvas.addEventListener("contextmenu", event => event.preventDefault());
canvas.addEventListener("dblclick", e => { cancelCameraAnimation(); const rect = canvas.getBoundingClientRect(), p = { x: e.clientX - rect.left, y: e.clientY - rect.top }; if (!state.focus) { const hit = overviewHit(p); if (hit) focusAt(hit.chr, hit.bp, p, 30); } else { const item = featureAt(p); if (item) { activateFeature(item); zoomFocusedAt(p, item[0] === "e" ? 2 : 8); syncViewpointFromCamera(); draw(); } } });
document.querySelector("#reset").onclick = () => {
  // From the nucleus, Reset leaves the 3D view entirely and lands back on the whole genome.
  if (state.viewMode === "nucleus") {
    state.spatialRequest++; markIsolated(null); nucleusRenderer?.reset();
    const selectionLabel = document.querySelector("#nucleus-selection"); if (selectionLabel) selectionLabel.textContent = "";
    state.selected = null; state.drawerGene = null; closeGeneDrawer(); setDrawerTab("overview"); setViewMode("map");
  }
  cancelCameraAnimation(); closeGeneDrawer(); clearMolecularSelection(); state.focus = null; state.view = null; state.zoom = 1; state.overviewScale = 1; state.overviewX = 0; state.overviewY = 0; state.selected = null; state.selectedFeature = null; state.selectedTranscript = null; state.viewpoint = "genome"; contextEl.classList.remove("show"); draw(); };
// The nucleus is a way of looking at the gene you have open, so it is reached from the gene's own tabs.



document.querySelector("#lock").onclick = e => { state.locked = !state.locked; if (state.view) state.view.setOrientationLock(state.locked ? state.view.angle : null); e.currentTarget.textContent = state.locked ? "Unlock angle" : "Lock angle"; e.currentTarget.title = state.locked ? "Unlock orientation" : "Lock orientation"; draw(); };
document.querySelector("#rotate").onclick = () => {
  if (!state.view || state.viewpoint === "sequence") return;
  const nextAngle = Math.abs(state.view.angle) < Math.PI / 4 ? Math.PI / 2 : 0;
  state.view.setOrientationLock(nextAngle); state.locked = true;
  const lock = document.querySelector("#lock"); lock.textContent = "Unlock angle"; lock.title = "Unlock orientation"; syncViewpointFromCamera(); draw();
};
layerEl.onchange = () => { state.layer = layerEl.value; showLegend(); draw(); };
function applyPalette(name) { if (!dnaPalettes[name]) return false; paletteName = name; bioColors = { dna: dnaPalettes[name], transcript: transcriptColors }; localStorage.setItem("genome-atlas-dna-palette", name); showLegend(); draw(); return true; }
function applyAminoPalette(name) { if (!aminoPalettes[name]) return false; aminoPaletteName = name; aminoColors = aminoPalettes[name]; localStorage.setItem("genome-atlas-amino-palette", name); showLegend(); draw(); return true; }
const transcriptPaletteControls = document.querySelector("#transcript-palettes");
function refreshTranscriptPalette() {
  Object.assign(transcriptColors, transcriptStyle(transcriptPalette, themeName, customTranscriptColors));
  if (state.drawerOpen && state.drawerGene) showGeneContext(state.drawerGene);
}
function renderTranscriptPalettes() {
  transcriptPaletteControls.replaceChildren();
  const options = [...Object.entries(transcriptPalettes).map(([id, preset]) => [id, preset[0]]), ["custom", "Custom"]];
  for (const [id, name] of options) {
    const colors = transcriptStyle(id, themeName, customTranscriptColors);
    const button = document.createElement("button");
    button.type = "button"; button.className = "transcript-palette-choice";
    button.dataset.transcriptPalette = id;
    button.setAttribute("aria-pressed", String(id === transcriptPalette));
    const preview = [
      transcriptGlyph("intron", colors, 2, 59), transcriptGlyph("utr5", colors, 2, 7),
      transcriptGlyph("coding", colors, 9, 15), transcriptGlyph("coding", colors, 41, 13),
      transcriptGlyph("utr3", colors, 54, 7), transcriptGlyph("noncoding", colors, 69, 13),
      transcriptGlyph("retained", colors, 91, 17),
      `<path d="M21 5l6-4h12l6 4" stroke="${colors.junction}" fill="none" stroke-linejoin="round"/>`,
    ].join("");
    button.innerHTML = `<span>${name}</span><svg viewBox="0 0 110 16" aria-hidden="true">${preview}</svg><span class="transcript-swatches" aria-hidden="true">${transcriptFeaturesStyle.map(([key]) => `<i style="background:${colors[key]}"></i>`).join("")}</span>`;
    button.onclick = () => {
      transcriptPalette = id; saveAtlasSetting("transcript-palette", id);
      refreshTranscriptPalette(); renderTranscriptPalettes();
      transcriptPaletteControls.querySelector(`[data-transcript-palette="${id}"]`)?.focus();
      draw();
    };
    transcriptPaletteControls.append(button);
  }
  if (transcriptPalette === "custom") {
    const fields = document.createElement("div"); fields.className = "transcript-custom-fields";
    for (const [kind, name] of transcriptFeaturesStyle) {
      const label = document.createElement("label"), picker = document.createElement("input");
      label.textContent = name; picker.type = "color"; picker.value = transcriptColors[kind];
      picker.oninput = () => {
        customTranscriptColors[themeName] ||= {};
        customTranscriptColors[themeName][kind] = picker.value;
        saveAtlasSetting("transcript-custom", JSON.stringify(customTranscriptColors));
        refreshTranscriptPalette(); draw();
      };
      picker.onchange = () => {
        renderTranscriptPalettes();
        transcriptPaletteControls.querySelector(`[data-color-kind="${kind}"]`)?.focus();
      };
      picker.dataset.colorKind = kind;
      label.append(picker); fields.append(label);
    }
    transcriptPaletteControls.append(fields);
  }
}
renderTranscriptPalettes();
function applyTheme(name) {
  themeName = name === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = themeName;
  refreshTranscriptPalette(); renderTranscriptPalettes();
  localStorage.setItem("genome-atlas-theme", themeName);
  if (themeToggle) { themeToggle.checked = themeName === "light"; themeToggle.setAttribute("aria-checked", String(themeToggle.checked)); }
  if (themeLabel) themeLabel.textContent = themeName === "light" ? "Light" : "Dark";
  themeToggle?.setAttribute("aria-label", "Use light theme");
  overviewKey = "";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeName === "light" ? "#e9eef1" : "#090d12");
  showLegend(); draw(); nucleusRenderer?.render();
}
themeToggle?.addEventListener("change", () => applyTheme(themeToggle.checked ? "light" : "dark"));
paletteEl.onchange = paletteEl.oninput = () => applyPalette(paletteEl.value);
aminoPaletteEl.onchange = aminoPaletteEl.oninput = () => applyAminoPalette(aminoPaletteEl.value);
settingsToggle?.addEventListener("click", () => { const open = settingsPanel.hidden; settingsPanel.hidden = !open; settingsToggle.setAttribute("aria-expanded", String(open)); });
document.querySelector("#settings-close")?.addEventListener("click", () => { settingsPanel.hidden = true; settingsToggle?.setAttribute("aria-expanded", "false"); });
document.addEventListener("pointerdown", event => { if (!settingsPanel?.hidden && !settingsPanel.contains(event.target) && !settingsToggle.contains(event.target)) { settingsPanel.hidden = true; settingsToggle?.setAttribute("aria-expanded", "false"); } });
spliceModeEl?.addEventListener("change", () => { state.spliceMode = spliceModeEl.value; saveAtlasSetting("splice-mode", state.spliceMode); scheduleDraw(); });
spliceSpacingEl?.addEventListener("change", () => { state.spliceSpacing = Number(spliceSpacingEl.value); saveAtlasSetting("splice-spacing", state.spliceSpacing); scheduleDraw(); });
spliceLabelsEl?.addEventListener("change", () => { state.spliceLabels = spliceLabelsEl.checked; saveAtlasSetting("splice-labels", state.spliceLabels); scheduleDraw(); });
featureLabelsEl?.addEventListener("change", () => { state.featureLabels = featureLabelsEl.checked; saveAtlasSetting("feature-labels", state.featureLabels); scheduleDraw(); });
snapSettingEl?.addEventListener("change", () => { state.snapEnabled = snapSettingEl.checked; saveAtlasSetting("snap", state.snapEnabled); });
layerEl.addEventListener("change", () => saveAtlasSetting("layer", state.layer));
const settingsCategoryButtons = [...settingsPanel.querySelectorAll("[data-settings-category]")];
const settingsPages = [...settingsPanel.querySelectorAll("[data-settings-page]")];
const settingsSearch = document.querySelector("#settings-search"), settingsContent = document.querySelector("#settings-content");
const settingsNoResults = settingsPanel.querySelector(".settings-no-results");
let selectedSettingsCategory = "general";
const settingsStatus = document.querySelector("#settings-status"), settingsStatusText = settingsStatus.textContent;
renderShortcuts(document.querySelector("#settings-shortcuts"), /Mac|iPhone|iPad/.test(navigator.platform));
for (const [key, fallback] of Object.entries(settingDefaults)) {
  const control = settingControl(key), value = loadAtlasSetting(key, fallback);
  if (control.type === "checkbox") control.checked = value === "true"; else { control.value = value; if (!control.value) control.value = fallback; }
  control.addEventListener("change", () => {
    saveAtlasSetting(key, control.type === "checkbox" ? control.checked : control.value);
    if (key === "all-isoforms") state.expandedTranscriptAccessions.clear();
    if (key === "ensembl-isoforms") for (const { gene } of ensemblIsoforms.values()) refreshEnsemblIsoforms(gene);
    applyGeneralSettings();
  });
}
function applyGeneralSettings() {
  document.documentElement.dataset.motion = atlasSetting("animations") === "false" ? "off" : "on";
  isoformTrackRows.clear(); drawerRenderSnapshot = null;
  if (state.drawerOpen && state.drawerGene) showGeneContext(state.drawerGene);
  scheduleDraw();
}
document.documentElement.dataset.motion = atlasSetting("animations") === "false" ? "off" : "on";
function openSettings(category) {
  settingsPanel.hidden = false; settingsToggle?.setAttribute("aria-expanded", "true");
  if (category) { settingsSearch.value = ""; filterSettings(""); selectSettingsCategory(category); settingsContent.scrollTop = 0; }
}
// Preferences only. Gene sets, tracks and the sequence basket have their own export.
const settingsFileKeys = ["theme", "expression-order", "expression-log", "transcript-palette", "transcript-custom", "dna-palette", "amino-palette", "orientation", "layer", "drawer-tab", "drawer-height", "splice-mode", "splice-spacing", "splice-labels", "feature-labels",
  "six-frames", "snap", "show-legend", "show-grid", "show-zoom-navigator", "touch-select", "show-minimap", ...Object.keys(settingDefaults)];
document.querySelector("#settings-export").onclick = () => {
  const settings = Object.fromEntries(settingsFileKeys.map(key => [key, loadAtlasSetting(key, null)]).filter(([, value]) => value !== null));
  const link = document.createElement("a"), url = URL.createObjectURL(new Blob([JSON.stringify({ schema: "genome-atlas-settings/v1", settings }, null, 2)], { type: "application/json" }));
  link.href = url; link.download = "genome-atlas-settings.json"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const settingsFile = document.querySelector("#settings-file");
document.querySelector("#settings-import").onclick = () => settingsFile.click();
settingsFile.onchange = async () => {
  const file = settingsFile.files[0]; settingsFile.value = "";
  if (!file) return;
  try {
    const { schema, settings } = JSON.parse(await file.text());
    if (schema !== "genome-atlas-settings/v1" || !settings || typeof settings !== "object") throw new Error("not a settings file");
    for (const key of settingsFileKeys) if (typeof settings[key] === "string" && settings[key].length < 5000) saveAtlasSetting(key, settings[key]);
    location.reload();
  } catch { settingsStatus.textContent = "That is not a Genome Atlas settings file. Nothing was changed."; }
};
function selectSettingsCategory(category) {
  selectedSettingsCategory = category;
  settingsCategoryButtons.forEach(button => {
    const active = button.dataset.settingsCategory === category;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  if (settingsSearch.value.trim()) { filterSettings(settingsSearch.value); return; }
  settingsPages.forEach(page => { page.hidden = page.dataset.settingsPage !== category; });
  settingsNoResults.hidden = true;
}
function filterSettings(value) {
  const query = value.trim().toLocaleLowerCase();
  settingsContent.querySelectorAll(".settings-search-heading").forEach(heading => heading.remove());
  const matchesByPage = new Map();
  for (const page of settingsPages) {
    const category = settingsCategoryButtons.find(button => button.dataset.settingsCategory === page.dataset.settingsPage)?.textContent.trim() || "";
    const categoryMatches = query && category.toLocaleLowerCase().includes(query);
    const rows = [...page.querySelectorAll("[data-setting-row]")];
    const matches = rows.filter(row => !query || categoryMatches || `${row.textContent} ${row.dataset.search || ""}`.toLocaleLowerCase().includes(query));
    rows.forEach(row => { row.hidden = Boolean(query) && !matches.includes(row); });
    for (const group of page.querySelectorAll(".settings-group")) group.hidden = [...group.querySelectorAll("[data-setting-row]")].every(row => row.hidden);
    if (query) {
      page.hidden = matches.length === 0;
      matchesByPage.set(page, matches);
    }
  }
  if (!query) {
    selectSettingsCategory(selectedSettingsCategory); return;
  }
  const matchingPages = [...matchesByPage].filter(([, rows]) => rows.length);
  const showCategoryHeadings = matchingPages.length > 1;
  for (const [page] of matchingPages) {
    if (showCategoryHeadings) {
      const heading = document.createElement("h2");
      heading.className = "settings-search-heading";
      heading.textContent = settingsCategoryButtons.find(button => button.dataset.settingsCategory === page.dataset.settingsPage)?.textContent.trim() || "";
      page.prepend(heading);
    }
  }
  settingsNoResults.hidden = matchingPages.length > 0;
}
settingsCategoryButtons.forEach(button => button.addEventListener("click", () => selectSettingsCategory(button.dataset.settingsCategory)));
settingsSearch.addEventListener("input", () => filterSettings(settingsSearch.value));
let restoreArmed = 0;
document.querySelector("#settings-defaults").addEventListener("click", event => {
  // Two clicks, because this replaces every preference at once.
  const button = event.currentTarget, reset = () => { clearTimeout(restoreArmed); restoreArmed = 0; button.textContent = "Restore defaults"; settingsStatus.textContent = settingsStatusText; };
  if (!restoreArmed) { button.textContent = "Restore all settings"; settingsStatus.textContent = "Click again to replace every setting"; restoreArmed = setTimeout(reset, 5000); return; }
  reset();
  const defaults = { "splice-mode": "all", "splice-spacing": "14", "splice-labels": "true", "feature-labels": "true", "six-frames": "false", "snap": "true", "show-legend": "true", "show-grid": "false", "show-zoom-navigator": "true", "touch-select": "false", "show-minimap": String(!compactLayout.matches), ...settingDefaults };
  Object.entries(defaults).forEach(([key, value]) => saveAtlasSetting(key, value));
  for (const [key, value] of Object.entries(defaults)) {
    const control = document.querySelector(`#setting-${key}`);
    if (control) control.type === "checkbox" ? control.checked = value === "true" : control.value = value;
  }
  state.spliceMode = "all"; state.spliceSpacing = 14; state.spliceLabels = true; state.featureLabels = true;
  state.expandedTranscriptAccessions.clear(); state.frameMode = "off"; state.snapEnabled = true;
  transcriptPalette = "ocean"; saveAtlasSetting("transcript-palette", transcriptPalette);
  applyTheme("dark"); applyPalette("atlas"); applyAminoPalette("electric");
  state.orientationPreference = compactLayout.matches ? "orthogonal" : "adaptive";
  localStorage.setItem("genome-atlas-orientation", state.orientationPreference);
  orientationEl.value = state.orientationPreference; state.locked = false;
  if (state.view && state.focus) { const focal = state.view.screenToWorld(state.view.viewportCenter); state.view.setOrientationPreference(state.orientationPreference).setOrientationLock(null).centerOn({ x: focal.x, y: focal.y }).constrainToAxis(state.focus.length); }
  const lockButton = document.querySelector("#lock"); lockButton.textContent = "Lock angle"; lockButton.title = "Lock orientation";
  state.layer = "cytobands"; layerEl.value = state.layer; localStorage.setItem("genome-atlas-layer", state.layer);
  minimapSetting.checked = defaults["show-minimap"] === "true"; syncNavigatorPreference();
  zoomNavigatorSetting.checked = true; zoomNavigator.hidden = false;
  applyGeneralSettings(); showLegend(); scheduleDraw();
});
searchEl.addEventListener("input", () => updateResults(searchEl.value)); searchEl.addEventListener("keydown", e => { if (e.key === "Escape") { resultsEl.style.display = "none"; searchEl.blur(); } if (e.key === "Enter") { if (isGeneListInput(searchEl.value)) { e.preventDefault(); submitGeneList(searchEl.value); } else resultsEl.querySelector("button")?.click(); } });
document.addEventListener("keydown", e => {
  if (["protein", "dna"].includes(state.drag?.kind) && ["Escape", "+", "=", "-", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
    if (e.key === "Escape") { state.drag = null; scheduleDraw(); }
    e.preventDefault(); return;
  }
  if (state.drag?.kind === "marquee" && state.drag.moved && e.key !== "Control") {
    if (e.key === "Escape") { state.drag = null; clearMarquee(); }
    if (["Escape", "+", "=", "-", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      e.preventDefault(); return;
    }
  }
  if (e.key === "Escape" && finder.open) { e.preventDefault(); document.querySelector("#tracks-search").value = ""; finder.query = ""; openFinder(false); return; }
  if (e.key === "Escape" && !settingsPanel.hidden) { e.preventDefault(); settingsPanel.hidden = true; settingsToggle?.setAttribute("aria-expanded", "false"); return; }
  if (e.key === "Escape" && state.drawerOpen) { e.preventDefault(); if (geneDrawerEl.classList.contains("maximized")) setDrawerMaximized(false); else closeGeneDrawer(); return; }
  const editing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || e.target?.isContentEditable;
  if (editing || e.target?.closest?.("#zoom-navigator")) return;
  if (e.code === "Space") { state.spaceHeld = true; e.preventDefault(); return; }
  if (e.key === "?") {
    e.preventDefault();
    if (!settingsPanel.hidden && selectedSettingsCategory === "help") { settingsPanel.hidden = true; settingsToggle?.setAttribute("aria-expanded", "false"); } else openSettings("help");
    return;
  }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
    e.preventDefault(); const search = geneDrawerEl.classList.contains("maximized") ? document.querySelector("#drawer-search") : searchEl; search.focus(); search.select(); return;
  }
  if (e.key.toLowerCase() === "d" && !e.ctrlKey && !e.metaKey && !e.altKey) { perfOverlay.hidden = !perfOverlay.hidden; perfTimes = []; updatePerfOverlay(); return; }
  if (e.key.toLowerCase() === "t" && !e.ctrlKey && !e.metaKey && !e.altKey) { setTrackDrawer(!state.trackPanelOpen); return; }
  if (state.activeEndpoint && state.sequenceSelection?.chr === state.focus?.name && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault(); const step = e.ctrlKey ? 100 : e.altKey ? 10 : 1, sign = e.key === "ArrowRight" ? 1 : -1;
    const current = state.activeEndpoint === "start" ? state.sequenceSelection.start : state.sequenceSelection.end - 1;
    showEndpointMagnifier(state.activeEndpoint, clamp(current + sign * step, 0, state.focus.length - 1)); showSequenceActions(); scheduleDraw(); return;
  }
  if (!e.altKey && ((e.ctrlKey || e.metaKey) || e.shiftKey) && e.key.toLowerCase() === "c" && state.sequenceSelection) {
    if (e.target?.closest?.("button, a, [role=dialog]") || !window.getSelection()?.isCollapsed) return;
    e.preventDefault();
    void copySelectionShortcut(state.sequenceSelection, e.shiftKey ? e.ctrlKey || e.metaKey : undefined);
    return;
  }
  if (e.key === "Escape") {
    const mag = document.querySelector("#endpoint-magnifier");
    if (mag && !mag.hidden) { mag.hidden = true; state.magnifierToken++; state.activeEndpoint = null; }
    else if (state.sequenceSelection) { clearMolecularSelection(); if (state.selected) showGeneContext(state.selected); }
    scheduleDraw(); return;
  }
  if ((e.key === "+" || e.key === "=") && state.view) { e.preventDefault(); zoomFocusedAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, 1.25); syncViewpointFromCamera(); scheduleDraw(); return; }
  if (e.key === "-" && state.view) { e.preventDefault(); zoomFocusedAt(state.view.viewportCenter, .8); syncViewpointFromCamera(); scheduleDraw(); return; }
  // Up and down do nothing on a horizontal genome, so an open isoform track uses them.
  if (["ArrowUp", "ArrowDown"].includes(e.key) && isoformTrack.shown && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault(); const next = state.selected && isoformTrack.step(state.selected[5], e.key === "ArrowDown" ? 1 : -1);
    if (next) { state.selectedFeature = null; selectGeneTranscript(state.selected, next); showGeneContext(state.selected); draw(); }
    return;
  }
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) && state.focus && state.view) {
    e.preventDefault(); const bounds = state.view.visibleBounds(), span = Math.max(1, bounds.maxX - bounds.minX), molecular = ["transcripts", "sequence"].includes(state.viewpoint), sequence = state.viewpoint === "sequence" && span <= 2500;
    const step = sequence ? 1 : state.viewpoint === "transcripts" ? Math.max(10, span * .02) : state.viewpoint === "neighborhood" ? Math.max(1000, span * .08) : Math.max(10000, span * .035);
    let target = state.view.centerX;
    if (e.key === "Home" || e.key === "End") {
      const feature = state.selectedFeature || state.selected;
      target = feature ? (e.key === "Home" ? feature[1] : feature[2]) : e.key === "Home" ? 0 : state.focus.length;
    } else {
      const axis = { x: Math.cos(state.view.angle), y: Math.sin(state.view.angle) }, direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      const multiplier = e.ctrlKey ? 10 : 1, amount = (direction[0] * axis.x + direction[1] * axis.y) * step * multiplier;
      target += amount;
    }
    target = clamp(target, 0, state.focus.length);
    if (e.shiftKey && !["protein", "sequence-set"].includes(state.sequenceSelection?.kind)) {
      const prior = state.sequenceSelection, anchor = prior?.anchor ?? (prior ? (Math.abs(prior.start - state.view.centerX) < Math.abs(prior.end - state.view.centerX) ? prior.end : prior.start) : state.view.centerX);
      state.selectedFeature = null;
      state.sequenceSelection = { chr: state.focus.name, start: Math.floor(Math.min(anchor, target)),
        end: Math.min(state.focus.length, Math.max(Math.floor(anchor), Math.floor(target)) + 1),
        kind: prior?.kind === "dna" ? "dna" : "contiguous", strand: prior?.strand, anchor };
      showSequenceActions();
    } else { state.view.centerX = target; state.view.constrainToAxis(state.focus.length); if (molecular) state.view.centerY = 0; }
    scheduleDraw(); return;
  }
});
document.addEventListener("keyup", event => { if (event.code === "Space") state.spaceHeld = false; });
window.addEventListener("blur", () => { state.spaceHeld = false; });
document.addEventListener("pointerdown", event => { const panel = document.querySelector("#endpoint-magnifier"); if (panel && !panel.hidden && !panel.contains(event.target) && event.target !== canvas) { panel.hidden = true; state.magnifierToken++; state.activeEndpoint = null; } });
function miniHit(event) {
  const r = mini.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top, col = Math.floor(x / (r.width / 8)), row = Math.floor(y / (r.height / 3)), chr = state.data?.chromosomes[row * 8 + col];
  if (!chr) return null;
  const cellH = r.height / 3, trackY = row * cellH + 5, trackH = (cellH - 11) * chr.length / Math.max(...state.data.chromosomes.map(item => item.length));
  return { chr, bp: clamp((y - trackY) / Math.max(1, trackH) * chr.length, 0, chr.length), activeTrack: Math.abs(x - ((col + .5) * r.width / 8)) <= 11 && y >= trackY && y <= trackY + trackH };
}
mini.addEventListener("pointerdown", event => {
  event.preventDefault(); event.stopPropagation(); const hit = miniHit(event); if (!hit) return;
  if (state.focus?.name === hit.chr.name && hit.activeTrack) { state.miniDrag = { pointerId: event.pointerId, chr: hit.chr }; mini.setPointerCapture(event.pointerId); state.view.centerOn({ x: hit.bp, y: 0 }).constrainToAxis(hit.chr.length); draw(); }
  else { state.miniDrag = null; focusAt(hit.chr, hit.bp, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, state.focus?.name === hit.chr.name ? Math.max(12, state.view?.zoomLevel || 1) : 12); }
});
mini.addEventListener("pointermove", event => {
  if (!state.miniDrag || event.pointerId !== state.miniDrag.pointerId) return;
  const hit = miniHit(event), chr = state.miniDrag.chr; if (!hit || hit.chr.name !== chr.name) return;
  state.view.centerOn({ x: hit.bp, y: 0 }).constrainToAxis(chr.length); draw();
});
mini.addEventListener("pointerup", event => { if (state.miniDrag?.pointerId === event.pointerId) { state.miniDrag = null; mini.releasePointerCapture(event.pointerId); } });
mini.addEventListener("pointercancel", () => { state.miniDrag = null; });
document.querySelector("#sets-toggle").onclick = event => { const panel = document.querySelector("#sets-panel"); panel.hidden = !panel.hidden; event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden)); };
document.querySelector("#sets-close").onclick = () => { document.querySelector("#sets-panel").hidden = true; document.querySelector("#sets-toggle").setAttribute("aria-expanded", "false"); };
document.querySelector("#set-add").onclick = () => openGeneSetEditor();
const closeSetEditor = () => { document.querySelector("#set-editor").hidden = true; };
document.querySelector("#set-editor-close").onclick = closeSetEditor;
document.querySelector("#set-editor-cancel").onclick = closeSetEditor;
document.querySelector("#set-editor").addEventListener("click", event => { if (event.target.id === "set-editor") closeSetEditor(); });
document.querySelector("#set-editor-submit").onclick = async event => {
  const button = event.currentTarget, text = document.querySelector("#set-editor-genes").value;
  if (!parseGeneInput(text).tokens.length) { document.querySelector("#set-editor-genes").focus(); document.querySelector("#set-status").textContent = "Paste one or more gene symbols or identifiers first."; return; }
  button.disabled = true; button.textContent = "Resolving…";
  try { await submitGeneList(text, document.querySelector("#set-editor-name").value.trim(), document.querySelector("#set-editor-color").value, document.querySelector("#set-editor").dataset.editId || null); closeSetEditor(); }
  finally { button.disabled = false; button.textContent = "Add Gene Set"; }
};
document.querySelector("#set-editor-genes").addEventListener("keydown", event => { if (event.key === "Escape") closeSetEditor(); });
document.querySelector("#datasets-toggle").onclick = event => { const panel = document.querySelector("#dataset-panel"); panel.hidden = !panel.hidden; event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden)); };
document.querySelector("#datasets-close").onclick = () => { document.querySelector("#dataset-panel").hidden = true; document.querySelector("#datasets-toggle").setAttribute("aria-expanded", "false"); };

document.querySelector("#tracks-toggle").onclick = () => setTrackDrawer(!state.trackPanelOpen);
document.querySelector("#tracks-close").onclick = () => setTrackDrawer(false);
// Everything on screen, fetched again: caches dropped, window limits restored, motif scans redone.
document.querySelector("#tracks-reload").onclick = () => {
  trackCache.clear(); bridgeCache.clear(); chainCache.clear();
  for (const track of state.tracks) { track.cache = null; track.want = null; track.maxWindow = undefined; track.partial = false; track.laneStamp = ""; track.onlyFrom = null; if (track.element) { track.element.ga = null; track.element.gaScale = null; } }
  try { localStorage.removeItem(TRACK_LIST_STORE); } catch { /* The list is fetched again anyway. */ }
  void caches.delete(CATALOG_BOX).catch(() => {});
  trackLists.hs1 = null; trackLists.hg38 = null; trackLists.hg19 = null;
  const button = document.querySelector("#tracks-reload");
  button.dataset.busy = "1"; clearTimeout(reloadSpin);
  reloadSpin = setTimeout(() => { delete button.dataset.busy; }, 1600);
  renderTracks(); refreshTracks(); paintTracks();
};
let reloadSpin = 0;
document.querySelector("#tracks-search").oninput = event => {
  finder.query = event.currentTarget.value; finder.shown = 150;
  clearTimeout(finderTimer); finderTimer = setTimeout(() => { if (!finder.open) openFinder(true); else renderFinder(); }, 110);
};
document.querySelector("#tracks-search").onfocus = () => openFinder(true);
document.querySelector("#tracks-search").onkeydown = event => {
  if (event.key === "Escape") { event.currentTarget.value = ""; finder.query = ""; openFinder(false); }
  if (event.key === "Enter") { event.preventDefault(); document.querySelector("#finder-list .finder-item:not([disabled])")?.click(); }
};
let finderTimer = 0;
document.querySelector("#finder-close").onclick = () => openFinder(false);
document.addEventListener("pointerdown", event => { if (finder.open && !event.target.closest("#tracks-finder, .tracks-find, #tracks-quick")) openFinder(false); });
document.querySelector("#tracks-upload").onclick = () => document.querySelector("#tracks-file").click();
document.querySelector("#tracks-file").onchange = event => { void openTrackFiles(event.target.files); event.target.value = ""; };
const tracksPanel = document.querySelector("#tracks");
tracksPanel.addEventListener("dragover", event => { if (event.dataTransfer?.types.includes("Files")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } });
tracksPanel.addEventListener("drop", event => { if (!event.dataTransfer?.files.length) return; event.preventDefault(); void openTrackFiles(event.dataTransfer.files); });
const tracksGrip = document.querySelector("#tracks-grip");
tracksGrip.addEventListener("pointerdown", event => { event.preventDefault(); tracksGrip.setPointerCapture(event.pointerId); tracksGrip.dataset.startY = String(event.clientY); tracksGrip.dataset.startHeight = String(state.trackPanelHeight); });
tracksGrip.addEventListener("pointermove", event => { if (!tracksGrip.hasPointerCapture(event.pointerId)) return; state.trackPanelHeight = Math.max(120, Math.min(innerHeight * .62, Number(tracksGrip.dataset.startHeight) + (Number(tracksGrip.dataset.startY) - event.clientY))); setTrackDrawer(true); });
tracksGrip.addEventListener("pointerup", event => { if (tracksGrip.hasPointerCapture(event.pointerId)) tracksGrip.releasePointerCapture(event.pointerId); });
state.tracks = restoreTracks();
document.querySelector("#set-export").onclick = () => {
  const blob = new Blob([JSON.stringify({ schema: "genome-atlas-gene-sets/v1", assembly: state.data?.assembly, sets: state.geneSets }, null, 2)], { type: "application/json" });
  const link = document.createElement("a"), url = URL.createObjectURL(blob); link.href = url; link.download = "genome-atlas-gene-sets.json"; link.click(); URL.revokeObjectURL(url);
};
document.querySelector("#set-export-csv").onclick = () => {
  const rows = ["set_name,set_color,gene_symbol,gene_id,assembly,chromosome,start_1based,end_1based"];
  for (const set of state.geneSets) for (const id of set.genes) { const gene = state.genesById.get(id.toLowerCase()); if (gene) rows.push([set.name, set.color, gene[4], gene[5], state.data.assembly, gene[0], gene[1] + 1, gene[2]].map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")); }
  const blob = new Blob([rows.join("\n")], { type: "text/csv" }), link = document.createElement("a"), url = URL.createObjectURL(blob); link.href = url; link.download = "genome-atlas-gene-sets.csv"; link.click(); URL.revokeObjectURL(url);
};
document.querySelector("#set-clear-all").onclick = () => { state.geneSets = []; state.activeGeneSet = null; persistGeneSets(); renderGeneSets(); draw(); document.querySelector("#set-status").textContent = "Gene set selection cleared."; };
document.querySelector("#set-import").onclick = () => document.querySelector("#set-file").click();
function parseCsvRows(text) {
  const rows = []; let row = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(value); value = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) { if (value || row.length) { row.push(value); rows.push(row); } row = []; value = ""; if (char === "\r" && text[i + 1] === "\n") i++; }
    else value += char;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows;
}
document.querySelector("#set-file").onchange = async event => {
  const file = event.target.files?.[0]; if (!file) return; const text = await file.text();
  try {
    const parsed = file.name.toLowerCase().endsWith(".json") ? JSON.parse(text) : null;
    if (parsed?.sets) {
      for (const imported of parsed.sets) {
        const matches = [...new Map((imported.genes || []).map(id => state.genesById.get(String(id).toLowerCase())).filter(Boolean).map(gene => [gene[5], gene])).values()];
        if (matches.length) state.geneSets.push({ id: crypto.randomUUID(), name: String(imported.name || `Imported set ${state.geneSets.length + 1}`), color: geneSetColors.includes(imported.color) ? imported.color : geneSetColors[state.geneSets.length % geneSetColors.length], genes: matches.map(gene => String(gene[5])) });
      }
      persistGeneSets(); renderGeneSets(); draw(); document.querySelector("#set-status").textContent = `Imported ${parsed.sets.length} set(s); identifiers not present in the active T2T RefSeq release were skipped.`;
    }
    else if (file.name.toLowerCase().endsWith(".csv")) {
      const rows = parseCsvRows(text), header = rows.shift()?.map(value => value.trim().toLowerCase()) || [], nameIndex = header.indexOf("set_name"), colorIndex = header.indexOf("set_color"), geneIndex = header.indexOf("gene_id") >= 0 ? header.indexOf("gene_id") : header.indexOf("gene_symbol"), grouped = new Map();
      if (geneIndex < 0) throw new Error("CSV needs a gene_id or gene_symbol column.");
      for (const row of rows) { const name = row[nameIndex] || "Imported CSV", item = grouped.get(name) || { name, color: row[colorIndex], genes: [] }; item.genes.push(row[geneIndex]); grouped.set(name, item); }
      let added = 0; for (const imported of grouped.values()) { const genes = [...new Map(imported.genes.map(id => state.genesById.get(String(id).toLowerCase())).filter(Boolean).map(gene => [gene[5], gene])).values()]; if (genes.length) { state.geneSets.push({ id: crypto.randomUUID(), name: imported.name, color: geneSetColors.includes(imported.color) ? imported.color : geneSetColors[state.geneSets.length % geneSetColors.length], genes: genes.map(gene => String(gene[5])) }); added++; } }
      persistGeneSets(); renderGeneSets(); draw(); document.querySelector("#set-status").textContent = `Imported ${added} CSV set(s); only identifiers in the active T2T RefSeq release were added.`;
    } else await submitGeneList(text, file.name.replace(/\.[^.]+$/, ""));
  } catch (error) { document.querySelector("#set-status").textContent = `Import failed: ${error.message}`; }
  event.target.value = "";
};
orientationEl.onchange = () => {
  state.orientationPreference = orientationEl.value; localStorage.setItem("genome-atlas-orientation", state.orientationPreference); state.locked = false; state.view?.setOrientationLock(null);
  const lock = document.querySelector("#lock"); lock.textContent = "Lock angle"; lock.title = "Lock orientation";
  if (state.view) { const focal = state.view.screenToWorld(state.view.viewportCenter); state.view.setOrientationPreference(state.orientationPreference).centerOn({ x: focal.x, y: focal.y }).constrainToAxis(state.focus.length); }
  draw();
};
new ResizeObserver(() => {
  if (state.view && state.focus) state.view.setViewport(canvas.clientWidth, canvas.clientHeight).constrainToAxis(state.focus.length);
  scheduleDraw();
}).observe(canvas);

async function gzipJSON(path) {
  const response = await fetch(path); if (!response.ok) throw new Error(`${path} unavailable (${response.status})`);
  const stream = response.body.pipeThrough(new DecompressionStream("gzip")); return new Response(stream).json();
}
// Tiles that arrive together are taken in together, with one rebuild, one refresh of the drawer and one drawing.
let arrivedTiles = [], arrivedTilesTimer = 0;
function takeArrivedTiles() {
  const list = arrivedTiles, changed = new Map(); arrivedTiles = []; arrivedTilesTimer = 0;
  for (const { add, chr, resolve, reject } of list) try { const wanted = add(); if (wanted) changed.set(chr.name, wanted); resolve(); } catch (error) { reject(error); }
  if (!changed.size) return; for (const name of changed.keys()) rebuildFeatureWindow(name);
  const kept = new Set([...changed.values()].flat()), evicted = new Set();
  while (state.featureTileCache.size > 24) { const victim = [...state.featureTileCache.keys()].find(item => !kept.has(item) && !state.architectureWantedTiles.has(item) && !state.pinnedGeneAnnotation?.tiles.has(item)); if (!victim) break; state.featureTileCache.delete(victim); state.featuresLoaded.delete(victim); evicted.add(victim.split(":", 1)[0]); }
  for (const chromosome of evicted) if (state.featuresByChr.has(chromosome)) rebuildFeatureWindow(chromosome);
  if (changed.has(state.selected?.[0])) showGeneContext(state.selected); draw();
}
async function loadFeatureTiles(chr, lo, hi) {
  if (!state.manifest?.features?.tiles) return;
  const tileSize = state.manifest.features.tiles.tileSizeBp;
  const first = Math.max(0, Math.floor(Math.max(0, lo) / tileSize) - 1);
  const last = Math.floor(Math.min(chr.length - 1, Math.max(0, hi)) / tileSize) + 1;
  const prefix = `${chr.name}:`;
  for (let tile = first; tile <= last; tile++) {
    const key = `${chr.name}:${tile}`;
    if (state.featuresLoaded.has(key)) { const cached = state.featureTileCache.get(key); state.featureTileCache.delete(key); state.featureTileCache.set(key, cached); continue; }
    if (state.featuresLoading.has(key) || annotationTileErrors.has(key)) continue;
    state.featuresLoading.add(key);
    const path = `./data/t2t-chm13v2/feature-tiles/chr${chr.name}/tile${String(tile).padStart(4, "0")}.json.gz`;
    gzipJSON(path).then(loaded => new Promise((resolve, reject) => {
      arrivedTiles.push({ resolve, reject, chr, add: () => {
      const bounds = state.focus?.name === chr.name && state.view ? state.view.visibleBounds() : null, currentFirst = bounds ? Math.max(0, Math.floor(Math.max(0, bounds.minX) / tileSize) - 1) : 0, currentLast = bounds ? Math.floor(Math.min(chr.length - 1, Math.max(0, bounds.maxX)) / tileSize) + 1 : -1;
      const currentWanted = bounds ? Array.from({ length: currentLast - currentFirst + 1 }, (_, index) => `${prefix}${currentFirst + index}`) : [], pinned = state.pinnedGeneAnnotation;
      const pinnedTile = pinned?.chromosome === chr.name && pinned.tiles.has(key), architectureWanted = state.architectureWantedTiles.has(key);
      if ((!bounds || tile < currentFirst || tile > currentLast) && !pinnedTile && !architectureWanted) return;
      annotationTileErrors.delete(key);
      state.featuresLoaded.add(key); state.featureTileCache.delete(key); state.featureTileCache.set(key, loaded);
      const currentReady = currentWanted.every(candidate => state.featuresLoaded.has(candidate));
      const pinnedReady = pinned?.chromosome === chr.name && [...pinned.tiles].every(candidate => state.featuresLoaded.has(candidate));
      const architectureReady = architectureWanted && [...state.architectureWantedTiles].some(candidate => candidate.startsWith(`${chr.name}:`) && state.featuresLoaded.has(candidate));
      if (currentReady || pinnedReady || architectureReady) {
        return currentWanted;
      }
      } }); arrivedTilesTimer ||= setTimeout(takeArrivedTiles, 8);
    })).catch(error => {
      annotationTileErrors.add(key);
      console.warn("Transcript annotation tile unavailable", path, error);
      if (state.focus?.name === chr.name && state.pinnedGeneAnnotation?.tiles.has(key)) scheduleDraw();
    })
      .finally(() => state.featuresLoading.delete(key));
  }
}
function rebuildFeatureWindow(chromosome) {
  const prefix = `${chromosome}:`, features = [], seen = new Set(), tileSize = state.manifest?.features?.tiles?.tileSizeBp || 5_000_000;
  for (const [key, tile] of state.featureTileCache) if (key.startsWith(prefix)) for (const f of tile) {
    // Only a feature that reaches over the edge of its tile can be in two of them.
    if (Math.floor(f[1] / tileSize) === Math.floor((f[2] - 1) / tileSize)) { features.push(f); continue; }
    const signature = `${f[0]}|${f[1]}|${f[2]}|${f[3]}|${f[4]}`;
    if (!seen.has(signature)) { seen.add(signature); features.push(f); }
  }
  if (atlasSetting("ensembl-isoforms") === "true") for (const { gene, rows } of ensemblIsoforms.values()) if (gene[0] === chromosome && geneTileKeys({ name: chromosome }, gene).every(key => state.featureTileCache.has(key))) features.push(...rows);
  features.sort((a, b) => a[1] - b[1]); let end = 0;
  const previous = state.transcriptFeaturesByChr.get(chromosome);
  for (const [id, related] of previous || []) { const tx = related.find(feature => feature[0] === "t"); if (tx) state.cdsCoordinateMaps.delete(`${id}:${tx[7]}`); }
  for (const key of state.transcriptRenderCache.keys()) if (key.startsWith(prefix)) state.transcriptRenderCache.delete(key);
  state.featureWindowVersion.set(chromosome, (state.featureWindowVersion.get(chromosome) || 0) + 1);
  const byTranscript = new Map();
  for (const feature of features) if (feature[4]) { if (!byTranscript.has(feature[4])) byTranscript.set(feature[4], []); byTranscript.get(feature[4]).push(feature); }
  for (const [id, related] of byTranscript) {
    const key = `${chromosome}:${id}`, transcript = related.find(feature => feature[0] === "t");
    if (!transcript) continue;
    const exons = related.filter(feature => feature[0] === "e"), cds = related.filter(feature => ["c", "s", "z"].includes(feature[0]));
    state.transcriptRenderCache.set(key, { transcript, features: related, exons, cds, cdsStart: cds.length ? Math.min(...cds.map(feature => feature[1])) : null, cdsEnd: cds.length ? Math.max(...cds.map(feature => feature[2])) : null });
  }
  state.featurePrefix.set(features, features.map(f => (end = Math.max(end, f[2])))); state.featuresByChr.set(chromosome, features); state.transcriptFeaturesByChr.set(chromosome, byTranscript);
}
async function loadOptionalAssets() {
  let manifestResponse;
  try {
    manifestResponse = await fetch("./data/t2t-chm13v2/manifest.json");
    if (!manifestResponse.ok) throw new Error(`manifest request returned HTTP ${manifestResponse.status}`);
    state.manifest = await manifestResponse.json();
  } catch (error) {
    console.warn("T2T reference manifest unavailable", error);
    state.referenceLoadError = `T2T reference manifest unavailable (${error.message})`;
    draw();
    return;
  }
  if (state.selected) { ensureTranscriptCatalog(state.selected[0]); const chr = state.data?.chromosomes.find(item => item.name === state.selected[0]); if (chr) pinGeneFeatureAnnotations(chr, state.selected); }

  // Sequence setup must not depend on optional GC data. A failed heatmap asset
  // previously exited this loader before the sequence reader was constructed.
  try {
    const indexResponse = await fetch(`./data/t2t-chm13v2/${state.manifest.sequence.index}`);
    if (!indexResponse.ok) throw new Error(`index request returned HTTP ${indexResponse.status}`);
    const index = await indexResponse.json();
    const { TwoBitRangeReader } = await import("./twobit.js");
    state.sequenceReader = new TwoBitRangeReader(index, `./data/t2t-chm13v2/${state.manifest.sequence.file}`, { fetcher: window.fetch.bind(window) });
    state.referenceLoadError = "";
  } catch (error) {
    console.warn("Reference sequence range index unavailable", error);
    state.referenceLoadError = `T2T reference sequence index unavailable (${error.message})`;
  }

  try {
    const rows = await gzipJSON(`./data/t2t-chm13v2/${state.manifest.gcBins.file}`), bins = new Map();
    for (const [chrom, start, end, gcBases, canonicalBases] of rows) {
      const key = chrom.replace(/^chr/, ""); if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push({ start, end, gcBases, canonicalBases });
    }
    state.gc = bins;
    const option = layerEl.querySelector('[value="gc-content"]'); if (option) { option.disabled = false; option.textContent = "GC content"; }
  } catch (error) {
    console.info("GC content layer unavailable; reference sequence remains usable", error);
  }
  if (state.layer === "gc-content") showLegend();
  draw();
}
layerEl.querySelector('[value="gc-content"]').disabled = true;
try {
  const response = await fetch("./t2t-genes.json"); if (!response.ok) throw new Error("Reference annotation not found");
  prepare(await response.json()); await loadOptionalAssets(); setTimeout(() => { void library("warm").catch(() => {}); void microRnaSequences().catch(() => {}); }, 900);
  const last = atlasSetting("reopen-gene") === "true" && !state.selected && !state.focus && state.genesById.get(String(loadAtlasSetting("last-gene", "")).toLowerCase());
  if (last) { searchEl.value = last[4]; animateSearch(last); }
} catch (err) { stateEl.textContent = `${err.message}. Run a local HTTP server from the project folder.`; }
