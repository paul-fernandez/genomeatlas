/** Tracks drawn under the map: the UCSC T2T catalog, files you drop in, and motifs worked out in this browser. No DOM here. */
const NAMED_GROUPS = { genes: "Genes", rna: "RNA", mrna: "mRNA and EST", regulation: "Regulation", varRep: "Variation and repeats", rep: "Repeats", map: "Assembly and mapping",
  compGeno: "Comparative", phenDis: "Phenotype and disease", expression: "Expression", singleCell: "Single cell", hprc: "Pangenome", neandertal: "Ancient genomes", denisova: "Ancient genomes",
  pub: "Literature", encode: "ENCODE", encode2: "ENCODE 2", encode3: "ENCODE 3", regulatory: "Regulation", genesUcsc: "Genes", x: "Other" };
// UCSC leaves the group off its big ENCODE and similar composites; its own browser files them under these.
const GROUP_BY_ID = [[/^wgEncodeReg|^fiberSeq|^encode|^wgEncodeBroadHmm|^wgEncodeAwg/i, "regulation"], [/^lincRNAs|^wgEncodeCshlLong|^wgEncodeGencode/i, "rna"], [/^wgEncodeSyd|^wgEncodeUw|^wgEncodeHaib|^wgEncodeUchicago|^wgEncode/i, "regulation"]];
const groupFor = (key, id) => key || GROUP_BY_ID.find(([test]) => test.test(id))?.[1] || "";
// UCSC's own key for a group it has not named here, as words rather than runTogetherCase.
const groupName = key => NAMED_GROUPS[key] || (key ? key.replace(/[_-]+/g, " ").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/^./, first => first.toUpperCase()) : "Other");
// The UCSC API answers with records for everything except these, which it reads only inside its own browser.
const UNSERVED = new Set(["vcfTabix", "bam", "cram", "hic", "halSnake"]);
export const trackKind = type => /^(bigWig|wig)/.test(type) ? "signal" : /^(bigGenePred|genePred)/.test(type) ? "genes" : "intervals";

// UCSC names many subtracks after the files they came from. Where that happens the long label is the one a person can read.
const ACCESSION = /^(ENC[A-Z]{2}|GSM\d|GSE\d|SR[RXP]\d|ERR\d|DRR\d)/;
function readableLabel(short, long) {
  const useless = !short || ACCESSION.test(short) || (!/[a-z]/.test(short) && short.length > 9 && !short.includes(" "));
  if (!useless) return short;
  const clean = String(long || short || "").trim();
  if (!clean) return short;
  return clean.length > 64 ? `${clean.slice(0, 63)}…` : clean;
}

/** Every leaf of UCSC's track list for one assembly, as { id, label, about, group, set, type, kind }. */
export function catalogFrom(answer, genome) {
  const top = answer?.[genome] || answer || {}, out = [];
  // A subtrack inherits its container's group and keeps the container's name, so tens of thousands of leaves stay navigable.
  const walk = (node, group, set) => {
    for (const [id, item] of Object.entries(node)) {
      if (!item || typeof item !== "object" || !item.shortLabel) continue;
      const kids = Object.fromEntries(Object.entries(item).filter(([, child]) => child && typeof child === "object" && child.shortLabel));
      const here = item.group || group || groupFor("", id);
      if (Object.keys(kids).length) { walk(kids, here, readableLabel(item.shortLabel, item.longLabel)); continue; }
      const type = String(item.type || "").split(" ")[0]; if (!type) continue;
      out.push({ id, label: readableLabel(item.shortLabel, item.longLabel), about: item.longLabel || item.shortLabel, group: groupName(here), set: set || item.shortLabel, type, kind: trackKind(type), ...(UNSERVED.has(type) ? { served: false } : {}) });
    }
  };
  walk(top, "", "");
  return out.sort((a, b) => a.group.localeCompare(b.group) || a.set.localeCompare(b.set) || a.label.localeCompare(b.label));
}

/** One shape for every source: start and end in genome coordinates, plus whatever the record carries. Sorted, so a view can be cut out of it. */
export const normalizeRecords = list => list.map(item => {
  // UCSC's own tables name their columns differently: bed and bigBed, gene predictions, alignments and the repeat table each have their own.
  const start = Number(item.chromStart ?? item.txStart ?? item.genoStart ?? item.tStart ?? item.start);
  const end = Number(item.chromEnd ?? item.txEnd ?? item.genoEnd ?? item.tEnd ?? item.end ?? start + 1);
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end, name: item.name ?? item.name2 ?? item.repName ?? item.qName ?? "", strand: item.strand || "", value: Number(item.value ?? item.score ?? NaN), color: rgbOf(item.reserved ?? item.itemRgb), blocks: blocksOf(item, start) } : null;
}).filter(Boolean).sort((a, b) => a.start - b.start);
const rgbOf = value => { const text = String(value ?? ""); return /^\d+,\d+,\d+$/.test(text) && text !== "0,0,0" ? `rgb(${text})` : null; };
const numbers = text => String(text ?? "").split(",").filter(part => part !== "").map(Number).filter(Number.isFinite);
function blocksOf(item, start) {
  const exonStarts = numbers(item.exonStarts), exonEnds = numbers(item.exonEnds);
  if (exonStarts.length && exonStarts.length === exonEnds.length) return exonStarts.map((from, i) => [from, exonEnds[i]]);
  const sizes = numbers(item.blockSizes), starts = numbers(item.chromStarts ?? item.blockStarts), absolute = numbers(item.tStarts);
  if (sizes.length && sizes.length === absolute.length) return sizes.map((size, i) => [absolute[i], absolute[i] + size]);
  return sizes.length && sizes.length === starts.length ? sizes.map((size, i) => [start + starts[i], start + starts[i] + size]) : null;
}

const CHROM = text => String(text).replace(/^chr/i, "");
/** A track file the person dropped in: BED (3–12 columns), bedGraph, GFF/GTF, WIG, narrowPeak or VCF. Coordinates follow each format. */
export function parseTrackFile(name, text) {
  const lower = name.toLowerCase(), lines = text.split(/\r?\n/), byChrom = new Map(), add = (chrom, record) => { const key = CHROM(chrom); if (!byChrom.has(key)) byChrom.set(key, []); byChrom.get(key).push(record); };
  const gff = /\.(gff3?|gtf)(\.txt)?$/.test(lower), vcf = /\.vcf/.test(lower), wig = /\.wig/.test(lower), graph = /\.(bedgraph|bdg)/.test(lower);
  let span = null, step = null, place = 0, chrom = "";
  for (const line of lines) {
    if (!line || /^(#|track|browser|@|fixedStep|variableStep)/.test(line)) {
      const fixed = /^(fixedStep|variableStep)\s+(.*)$/.exec(line); if (!fixed) continue;
      const fields = Object.fromEntries(fixed[2].split(/\s+/).map(part => part.split("=")));
      chrom = fields.chrom || chrom; step = fixed[1] === "fixedStep" ? Number(fields.step || 1) : null; span = Number(fields.span || step || 1); place = Number(fields.start || 1) - 1; continue;
    }
    // Tabs separate the columns of every format here; only BED is also written with spaces.
    const f = line.includes("\t") ? line.split("\t") : line.split(/ +/);
    if (wig && step !== null) { add(chrom, { start: place, end: place + span, value: Number(f[0]) }); place += step; continue; }
    if (wig) { const at = Number(f[0]) - 1; add(chrom, { start: at, end: at + (span || 1), value: Number(f[1]) }); continue; }
    if (vcf) { if (f.length < 5) continue; const at = Number(f[1]) - 1; add(f[0], { start: at, end: at + Math.max(1, f[3].length), name: `${f[3]}>${f[4]}`, value: Number(f[5]) }); continue; }
    if (gff) { if (f.length < 5) continue; const label = /(?:gene_name|Name|gene_id)[=\s"]+([^";]+)/.exec(f.slice(8).join(" ")); add(f[0], { start: Number(f[3]) - 1, end: Number(f[4]), name: label?.[1] || f[2], strand: f[6] === "-" ? "-" : f[6] === "+" ? "+" : "", value: Number(f[5]) }); continue; }
    if (f.length < 3) continue;
    const start = Number(f[1]), end = Number(f[2]); if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (graph || (f.length === 4 && Number.isFinite(Number(f[3])) && !/^[A-Za-z]/.test(f[3]))) { add(f[0], { start, end, value: Number(f[3]) }); continue; }
    add(f[0], { start, end, name: f[3] || "", value: Number(f[4]), strand: f[5] === "-" || f[5] === "+" ? f[5] : "", color: rgbOf(f[8]), blocks: blocksOf({ blockSizes: f[10], chromStarts: f[11] }, start) });
  }
  for (const list of byChrom.values()) list.sort((a, b) => a.start - b.start);
  const all = [...byChrom.values()].flat(), kind = graph || wig || (all.length && all.every(item => !item.name && Number.isFinite(item.value))) ? "signal" : all.some(item => item.blocks) ? "genes" : "intervals";
  return { byChrom, kind, count: all.length };
}

const IUPAC_OF = { A: "A", C: "C", G: "G", U: "U", AC: "M", AG: "R", AU: "W", CG: "S", CU: "Y", GU: "K", ACG: "V", ACU: "H", AGU: "D", CGU: "B", ACGU: "N" };
/**
 * Motifs from a file the person brings: MEME, a table of weights per position (CISBP-RNA, oRNAment, JASPAR style, with or without a
 * leading position number), or one motif a line. Each position keeps every base reaching a quarter of the weight.
 */
export function memeMotifs(text) {
  const lines = text.split(/\r?\n/), out = [];
  const letters = rows => rows.map(row => { const total = row.reduce((sum, value) => sum + value, 0) || 1; return IUPAC_OF["ACGU".split("").filter((_, k) => row[k] / total >= .25).join("")] || "N"; }).join("").replace(/^N+|N+$/g, "");
  const numbersOf = line => { const parts = line.trim().split(/[\s,|]+/).filter(Boolean).map(Number); if (parts.length === 5 && Number.isInteger(parts[0])) parts.shift(); return parts.length === 4 && parts.every(Number.isFinite) ? parts : null; };
  let name = "", id = "", rows = [];
  const flush = () => { if (rows.length >= 4) { const shape = letters(rows); if (shape.length >= 4) out.push({ m: id || name, p: [name || id], s: shape, t: "Added here", d: "your file" }); } rows = []; };
  for (const line of lines) {
    const header = /^(?:MOTIF|>)\s*(\S+)(?:\s+(\S+))?/.exec(line);
    if (header && !numbersOf(line)) { flush(); id = header[1]; name = (header[2] || header[1]).replace(/[(),]/g, ""); continue; }
    if (/letter-probability|^Pos\b|^#/i.test(line)) continue;
    const values = numbersOf(line);
    if (values) rows.push(values); else flush();
  }
  flush();
  if (out.length) return out;
  // One motif a line, as "NAME<tab>SEQUENCE" or just the sequence.
  return lines.map(line => line.trim().split(/[\s,]+/)).filter(parts => parts.length && /^[ACGUTNRYSWKMBDHV]{4,20}$/i.test(parts.at(-1)))
    .map(parts => ({ m: parts[0], p: [parts.length > 1 ? parts[0] : parts.at(-1).toUpperCase()], s: parts.at(-1).toUpperCase().replaceAll("T", "U"), t: "Added here", d: "your file" }));
}

/**
 * Gives every record a row to sit in, in genome coordinates, so the rows stay put while you pan and are worked out once per window
 * rather than once per frame. `gap` and `least` are in bases, from the current scale. A record that cannot fit gets row -1.
 */
export function assignLanes(records, { gap, least, limit, thin = false }) {
  const ends = [], seen = thin ? new Map() : null; let dropped = 0, lanes = 1;
  for (const record of records) {
    const left = record.start, right = Math.max(record.start + least, record.end) + gap;
    // Where features are narrower than a pixel, the first of each kind stands for that pixel. Compared by number, never by a made-up key.
    if (seen && right - left < least * 2) { const column = Math.round(left / least); if (seen.get(record.name) === column) { record.lane = -1; dropped++; continue; } seen.set(record.name, column); }
    let lane = 0; while (lane < ends.length && ends[lane] > left) lane++;
    if (lane >= limit) { record.lane = -1; dropped++; continue; }
    ends[lane] = right; record.lane = lane; if (lane + 1 > lanes) lanes = lane + 1;
  }
  return { lanes, dropped };
}

const IUPAC = { A: "A", C: "C", G: "G", U: "T", T: "T", R: "[AG]", Y: "[CT]", S: "[GC]", W: "[AT]", K: "[GT]", M: "[AC]", B: "[CGT]", D: "[AGT]", H: "[ACT]", V: "[ACG]", N: "." };
const FLIP = { A: "T", C: "G", G: "C", T: "A" };
export const motifPattern = iupac => [...iupac].map(letter => IUPAC[letter] || "N").join("");
/** Where RNA-binding motifs match the genomic sequence `dna`, which begins at `start`. Both strands, overlaps included. */
const searches = new Map();
/** With `lean`, each hit carries the motif's number instead of its own description, which matters when a view holds tens of thousands. */
export function scanMotifs(dna, start, motifs, lean = false) {
  const out = [];
  for (const [index, motif] of motifs.entries()) {
    // The two patterns of a motif are built once and kept; a window of genome is scanned many times over a session.
    let pair = searches.get(motif.s);
    if (!pair) { const forward = motifPattern(motif.s), backward = [...motif.s].reverse().map(letter => { const set = IUPAC[letter] || "."; return set.length === 1 ? FLIP[set] || set : set.replace(/[ACGT]/g, base => FLIP[base]); }).join("");
      pair = [[new RegExp(`(?=(${forward}))`, "g"), "+"], [new RegExp(`(?=(${backward}))`, "g"), "-"]]; searches.set(motif.s, pair); }
    for (const [search, strand] of pair) {
      search.lastIndex = 0;
      const about = lean ? null : `${motif.p.join(", ")} · ${motif.s} · ${motif.t}`;
      // The pattern is a lookahead, so each match is empty: the search has to be moved on by hand.
      for (let found = search.exec(dna); found; found = search.exec(dna)) { search.lastIndex = found.index + 1; out.push(lean ? { start: start + found.index, end: start + found.index + motif.s.length, strand, name: motif.p[0], k: index } : { start: start + found.index, end: start + found.index + motif.s.length, strand, name: motif.p[0], about }); }
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Draws one row. Returns the hit boxes, so a pointer can find what it is over without measuring again. */
/** The records a view touches. They are sorted by start, so only the longest one can reach back from before the first match. */
export function visibleSlice(records, bounds, longest = Infinity, cap = 6000) {
  let low = 0, high = records.length, from = bounds.minX - longest;
  while (low < high) { const middle = (low + high) >> 1; if (records[middle].start < from) low = middle + 1; else high = middle; }
  let last = low;
  while (last < records.length && records[last].start < bounds.maxX) last++;
  // Past the cap the row is sampled evenly across the view. Taking the first so many instead would
  // draw the left of the row and leave the rest bare, however far the data actually reaches.
  const width = last - low;
  if (width <= cap) {
    const out = [];
    for (let i = low; i < last; i++) if (records[i].end > bounds.minX) out.push(records[i]);
    return out;
  }
  const stride = Math.ceil(width / cap), out = [];
  for (let i = low; i < last; i += stride) if (records[i].end > bounds.minX) out.push(records[i]);
  return out;
}
export const longestRecord = records => { let longest = 0; for (const record of records) { const size = record.end - record.start; if (size > longest) longest = size; } return longest; };

// Whether a fill is light enough to need dark letters on top.
const inkCache = new Map();
function darkInk(color) {
  if (inkCache.has(color)) return inkCache.get(color);
  let light = .5; const hsl = /hsl\(\s*[\d.]+[\s,]+[\d.]+%[\s,]+([\d.]+)%/i.exec(color), rgb = /rgba?\((\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color), hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hsl) light = Number(hsl[1]) / 100;
  else { const [red, green, blue] = rgb ? rgb.slice(1).map(Number) : hex ? [0, 2, 4].map(at => parseInt(hex[1].slice(at, at + 2), 16)) : [128, 128, 128];
    light = (.299 * red + .587 * green + .114 * blue) / 255; }
  const dark = light > .55; inkCache.set(color, dark); return dark;
}

export function drawTrack(canvas, { records, kind, bounds, color, muted, line, height, note, longest, chosen, pick, stamp, covered, waiting }) {
  const width = canvas.clientWidth || 600, ratio = Math.min(devicePixelRatio || 1, 2);
  const sized = canvas.width === Math.round(width * ratio) && canvas.height === Math.round(height * ratio);
  if (!sized) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const span = Math.max(1, bounds.maxX - bounds.minX), xOf = bounds.flip ? bp => (bounds.maxX - bp) / span * width : bp => (bp - bounds.minX) / span * width;
  const bpAt = bounds.flip ? x => bounds.maxX - x / width * span : x => bounds.minX + x / width * span;
  ctx.font = "10px system-ui"; ctx.textBaseline = "middle";
  if (note) { ctx.clearRect(0, 0, width, height); ctx.fillStyle = muted; ctx.fillText(note, 4, height / 2); canvas.ga = null; return { inView: [], xOf, lanes: 1, laneHeight: height, shown: 0 }; }
  const inView = visibleSlice(records, bounds, longest, kind === "signal" ? 400_000 : 6000);
  if (!inView.length) { ctx.clearRect(0, 0, width, height); ctx.fillStyle = muted; ctx.fillText("Nothing here", 4, height / 2); canvas.ga = null; return { inView, xOf, lanes: 1, laneHeight: height, shown: 0 }; }

  const named = kind !== "signal" && inView.length < 400 && inView.some(record => record.name);
  const laneHeight = kind === "signal" ? height : kind === "genes" ? 15 : named ? 14 : 11;
  // A pan at the same scale moves pixels that are already right. Shift them and paint only the strip that came into view.
  const last = canvas.ga;
  let strip = null;
  // Rows that carry names are few and cheap to paint, and a name reaches back from its feature, so those are drawn afresh.
  if (sized && !named && last && last.records === records && last.stamp === stamp && last.flip === bounds.flip && last.laneHeight === laneHeight && Math.abs(last.span - span) < span * 1e-9) {
    // last.edge is the base that sat at the row's left edge, whichever way the map faces.
    // The shift is whole CSS pixels: bars and rectangles sit on that grid, and half a pixel would blur every one of them.
    const want = xOf(last.edge), shift = Math.round(want);
    if (Math.abs(want) < .01) return last.layout;
    if (Math.abs(shift) < width - 6) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(canvas, shift * ratio, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      // A little wider than the gap, so labels and outlines that straddle the seam are painted whole.
      // A little wider than the gap, so a bar or outline that straddles the seam is painted whole.
      strip = shift > 0 ? { from: 0, to: shift + 6 } : { from: width + shift - 6, to: width };
      strip.edge = bounds.flip ? last.edge + shift * span / width : last.edge - shift * span / width;
    }
  }
  if (!strip) ctx.clearRect(0, 0, width, height);
  if (strip) { ctx.save(); ctx.beginPath(); ctx.rect(strip.from, 0, strip.to - strip.from, height); ctx.clip(); ctx.clearRect(strip.from, 0, strip.to - strip.from, height); }
  const edges = strip ? [bpAt(strip.from), bpAt(strip.to)] : null;
  const painted = strip ? visibleSlice(records, { minX: Math.min(edges[0], edges[1]), maxX: Math.max(edges[0], edges[1]), flip: bounds.flip }, longest, kind === "signal" ? 400_000 : 6000) : inView;

  let layout;
  if (kind === "signal") {
    // The height scale belongs to the loaded window, so bars keep their size while the view moves.
    let scale = canvas.gaScale;
    if (!scale || scale.records !== records) {
      let high = 0, low = 0;
      for (const record of records) { const value = record.value; if (!Number.isFinite(value)) continue; if (value > high) high = value; if (value < low) low = value; }
      scale = canvas.gaScale = { records, high, low };
    }
    const { high, low } = scale;
    const columns = Math.max(1, Math.ceil(width)), tops = new Float32Array(columns).fill(-Infinity), bottoms = new Float32Array(columns).fill(Infinity);
    for (const record of painted) {
      const value = record.value; if (!Number.isFinite(value)) continue;
      const from = Math.max(0, Math.min(columns - 1, Math.floor(xOf(record.start)))), to = Math.max(0, Math.min(columns - 1, Math.ceil(xOf(record.end) - .001)));
      for (let column = Math.min(from, to); column <= Math.max(from, to); column++) { if (value > tops[column]) tops[column] = value; if (value < bottoms[column]) bottoms[column] = value; }
    }
    const range = Math.max(1e-9, high - Math.min(0, low)), floor = height - 2, top = 12, zero = floor - (0 - Math.min(0, low)) / range * (floor - top);
    const place = value => floor - (value - Math.min(0, low)) / range * (floor - top);
    ctx.beginPath();
    for (let column = 0; column < columns; column++) {
      if (tops[column] === -Infinity) continue;
      const a = place(tops[column]), b = place(bottoms[column]), y = Math.min(a, b, zero), tall = Math.max(.8, Math.max(a, b, zero) - y);
      ctx.rect(column, y, 1, tall);
    }
    ctx.fillStyle = color; ctx.fill();
    if (strip) ctx.restore();
    // The reading at the top left belongs to the row, not to the pixels that moved.
    ctx.clearRect(0, 0, 54, 13);
    ctx.fillStyle = muted; ctx.fillText(high >= 1000 ? high.toExponential(1) : String(Math.round(high * 100) / 100), 3, 7);
    layout = { inView, xOf, lanes: 1, laneHeight: height, shown: inView.length };
  } else {
    let lanes = 1, dropped = 0, shown = 0;
    // Rectangles of one colour are filled together, which is far cheaper than a fill for each feature.
    const paths = new Map(), pathFor = paint => { let path = paths.get(paint); if (!path) paths.set(paint, path = new Path2D()); return path; };
    const labels = [];
    for (const record of painted) {
      const lane = record.lane ?? 0; if (lane < 0) { dropped++; continue; }
      if (lane + 1 > lanes) lanes = lane + 1;
      shown++;
      const left = xOf(record.start), right = Math.max(left + 1, xOf(record.end));
      const y = 2 + lane * laneHeight, mid = y + laneHeight / 2 - 1, paint = record.color || color;
      const path = pathFor(paint);
      if (record.blocks?.length) {
        path.rect(left, mid - .5, right - left, 1);
        for (const [from, to] of record.blocks) { const a = xOf(from), b = Math.max(a + 1, xOf(to)); path.rect(a, y + 1, b - a, laneHeight - 4); }
        ctx.strokeStyle = paint;
        // Arrows keep their spacing from the start of the feature, but only the ones on screen are drawn.
        if (record.strand && right - left > 24) {
          const step = 14, edge = strip ? strip.from : 0, far = Math.min(right - 3, strip ? strip.to : width);
          let x = left + 7; if (x < edge) x += Math.ceil((edge - x) / step) * step;
          ctx.beginPath();
          for (; x < far; x += step) { ctx.moveTo(record.strand === "-" ? x + 3 : x - 3, mid - 2.5); ctx.lineTo(record.strand === "-" ? x : x + 3, mid); ctx.lineTo(record.strand === "-" ? x + 3 : x - 3, mid + 2.5); }
          ctx.stroke();
        }
      } else path.rect(left, y + 1, Math.max(1.5, right - left), laneHeight - 4);
      if (record === pick || (chosen && !pick && (chosen.exact ? record.start === chosen.start && record.end === chosen.end : record.start < chosen.end && record.end > chosen.start))) { ctx.strokeStyle = line; ctx.lineWidth = 1.4; ctx.strokeRect(left - 1.5, y - .5, Math.max(3, right - left) + 3, laneHeight - 1); }
      const label = record.name && String(record.name).split("#")[0];
      if (label && laneHeight > 12 && right - left > label.length * 5.6 + 10) labels.push([label, left + 5, mid + .5, paint]);
    }
    for (const [paint, path] of paths) { ctx.fillStyle = paint; ctx.fill(path); }
    if (labels.length) {
      ctx.font = "600 9.5px system-ui"; ctx.lineWidth = 2.4; ctx.lineJoin = "round";
      for (const [label, x, y, paint] of labels) {
        ctx.strokeStyle = darkInk(paint) ? "#ffffffcc" : "#05090dcc"; ctx.strokeText(label, x, y);
        ctx.fillStyle = darkInk(paint) ? "#0a1016" : "#f4f8fa"; ctx.fillText(label, x, y);
      }
      ctx.font = "10px system-ui";
    }
    if (strip) ctx.restore();
    const before = strip ? canvas.ga.layout : null;
    layout = { inView, xOf, lanes: Math.max(lanes, before?.lanes || 1), laneHeight, dropped: strip ? before?.dropped || dropped : dropped, shown: strip ? before?.shown || shown : shown };
  }
  // Where the data does not reach, the row says so rather than showing an empty stretch as though nothing were there.
  if (covered) {
    const edges = [xOf(covered[0]), xOf(covered[1])], from = Math.min(...edges), to = Math.max(...edges);
    for (const [a, b] of [[0, Math.min(width, Math.max(0, from))], [Math.max(0, Math.min(width, to)), width]]) {
      if (b - a < 1.5) continue;
      ctx.clearRect(a, 0, b - a, height);
      ctx.save(); ctx.beginPath(); ctx.rect(a, 0, b - a, height); ctx.clip();
      ctx.strokeStyle = `${muted}2e`; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = a - height; x < b + height; x += 7) { ctx.moveTo(x, height); ctx.lineTo(x + height, 0); }
      ctx.stroke();
      if (b - a > 74) { ctx.fillStyle = muted; ctx.font = "10px system-ui"; ctx.textAlign = "center"; ctx.fillText(waiting ? "loading…" : "not loaded here", (a + b) / 2, height / 2); ctx.textAlign = "left"; }
      ctx.restore();
    }
  }
  canvas.ga = { records, stamp, span, flip: bounds.flip, laneHeight, edge: strip ? strip.edge : bounds.flip ? bounds.maxX : bounds.minX, layout };
  return layout;
}
