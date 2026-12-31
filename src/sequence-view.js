/** The Sequence tab: statistics, features and sequence of the whole gene. Nothing here belongs to one isoform. */
const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
const count = value => value.toLocaleString();
/** What each exonic base is, over all isoforms: coding in any of them, otherwise UTR, otherwise noncoding. Sorted, without overlaps. */
export function paintExons(transcripts, minus) {
  const rank = { coding: 0, utr3: 1, utr5: 2, noncoding: 3 }, pieces = [];
  for (const features of transcripts) {
    const coding = features.filter(feature => feature[0] === "c" || feature[0] === "z"), start = Math.min(...coding.map(feature => feature[1])), end = Math.max(...coding.map(feature => feature[2]));
    for (const [, from, to] of coding) pieces.push([from, to, "coding"]);
    for (const [, from, to] of features.filter(feature => feature[0] === "e")) {
      if (!coding.length) { pieces.push([from, to, "noncoding"]); continue; }
      if (from < start) pieces.push([from, Math.min(to, start), minus ? "utr3" : "utr5"]);
      if (to > end) pieces.push([Math.max(from, end), to, minus ? "utr5" : "utr3"]);
    }
  }
  const cuts = [...new Set(pieces.flatMap(([from, to]) => [from, to]))].sort((a, b) => a - b), best = new Array(cuts.length).fill(null), at = new Map(cuts.map((cut, i) => [cut, i]));
  for (const [from, to, kind] of pieces) for (let i = at.get(from); i < at.get(to); i++) if (best[i] === null || rank[kind] < rank[best[i]]) best[i] = kind;
  const out = []; best.forEach((kind, i) => { if (kind === null) return; const last = out.at(-1); if (last && last[1] === cuts[i] && last[2] === kind) last[1] = cuts[i + 1]; else out.push([cuts[i], cuts[i + 1], kind]); });
  return out;
}
/** Exons and introns in the direction of the gene. `blocks` are { id, start, end } in genome order. */
export function geneSegments(blocks, minus, introns) {
  const ordered = minus ? [...blocks].reverse() : blocks, out = [];
  ordered.forEach((block, i) => { const before = ordered[i - 1]; if (introns && before) { const [start, end] = minus ? [block.end, before.start] : [before.end, block.start]; if (end > start) out.push({ label: `Intron ${before.id}–${block.id}`, intron: true, start, end }); } out.push({ label: block.id, intron: false, start: block.start, end: block.end }); });
  return out;
}
const complement = { A: "T", C: "G", G: "C", T: "A", a: "t", c: "g", g: "c", t: "a" };
export const reverse = text => [...text].reverse().map(base => complement[base] || base).join("");
export const fasta = (name, text) => `>${name}\n${text.match(/.{1,70}/g)?.join("\n") || ""}\n`;

const covered = list => { const out = []; for (const [start, end] of [...list].sort((a, b) => a[0] - b[0])) { const last = out.at(-1); if (last && start <= last[1]) last[1] = Math.max(last[1], end); else out.push([start, end]); } return out; };
const total = list => list.reduce((sum, [start, end]) => sum + end - start, 0);
const clip = (list, start, end) => list.map(([a, b]) => [Math.max(a, start), Math.min(b, end)]).filter(([a, b]) => b > a);
/** Statistics of the whole gene. `dna` is the top strand from `start`; blocks are its exons in genome order. */
export function geneStatistics(dna, start, blocks, paint, minus) {
  const end = start + dna.length, tally = list => { const sum = { A: 0, C: 0, G: 0, T: 0 }; for (const [from, to] of list) for (let i = from - start; i < to - start; i++) if (dna[i] in sum) sum[dna[i]]++; return sum; }, gc = sum => { const known = sum.A + sum.C + sum.G + sum.T; return known ? (sum.G + sum.C) / known : null; };
  const exons = covered(clip(blocks.map(block => [block.start, block.end]), start, end)), introns = exons.slice(1).map((exon, i) => [exons[i][1], exon[0]]), whole = tally([[start, end]]), known = whole.A + whole.C + whole.G + whole.T;
  let cpg = 0; for (let i = dna.indexOf("CG"); i >= 0; i = dna.indexOf("CG", i + 1)) cpg++;
  const kinds = name => total(paint.filter(item => item[2] === name)), longest = list => list.reduce((best, item) => !best || item[1] - item[0] > best[1] - best[0] ? item : best, null), exon = longest(exons), intron = longest(introns), idOf = at => blocks.find(block => block.start <= at && block.end > at)?.id || "";
  return { length: dna.length, exons: exons.length, exonBases: total(exons), introns: introns.length, intronBases: total(introns), coding: kinds("coding"), utr5: kinds("utr5"), utr3: kinds("utr3"), bases: minus ? { A: whole.T, C: whole.G, G: whole.C, T: whole.A } : whole, known,
    gc: gc(whole), gcExons: gc(tally(exons)), gcIntrons: introns.length ? gc(tally(introns)) : null, cpg, cpgRatio: whole.C && whole.G ? cpg * known / (whole.C * whole.G) : null,
    longestExon: exon && { id: idOf(exon[0]), size: exon[1] - exon[0] }, longestIntron: intron && { ids: (minus ? [idOf(intron[1]), idOf(intron[0] - 1)] : [idOf(intron[0] - 1), idOf(intron[1])]).join("–"), size: intron[1] - intron[0] } };
}
/** GC share in equal windows, null where the sequence is unknown. */
export function gcWindows(dna, windows) {
  return Array.from({ length: windows }, (_, i) => { let gc = 0, known = 0; for (let at = Math.floor(i * dna.length / windows); at < Math.floor((i + 1) * dna.length / windows); at++) { const base = dna[at]; if (base === "G" || base === "C") gc++; if (base !== "N") known++; } return known ? gc / known : null; });
}
export const repeatClasses = [["Alu and other SINEs", /^SINE/], ["L1 and other LINEs", /^LINE/], ["Virus-like (LTR)", /^LTR/], ["DNA transposons", /^(DNA|RC)/], ["Simple and satellite", /^(Simple|Low|Satellite)/], ["Other repeats", /./]];
/** RepeatMasker items of UCSC, whose blocks at -1 are parts of the repeat that this copy lacks. */
export function repeatFeatures(items, start, end) {
  return items.map(item => { const [name, kind = ""] = item.name.split("#"), sizes = String(item.blockSizes).split(",").map(Number), pieces = clip(String(item.blockStarts).split(",").map(Number).flatMap((at, i) => at >= 0 && sizes[i] > 0 ? [[item.chromStart + at, item.chromStart + at + sizes[i]]] : []), start, end);
    return { name, kind, group: repeatClasses.findIndex(([, pattern]) => pattern.test(kind)), pieces, start: pieces[0]?.[0], end: pieces.at(-1)?.[1] }; }).filter(item => item.pieces.length);
}
export const repeatShare = (repeats, length) => ({ all: total(covered(repeats.flatMap(item => item.pieces))) / length, groups: repeatClasses.map(([name], i) => [name, total(covered(repeats.filter(item => item.group === i).flatMap(item => item.pieces))) / length]).filter(([, share]) => share > 0).sort((a, b) => b[1] - a[1]) });

const LINE = 18, HEAD = 25, percent = share => `${Number((share * 100).toFixed(share < .0995 ? 1 : 0))}%`, short = base => base >= 1e6 ? `${(base / 1e6).toFixed(2)} Mb` : base >= 1e4 ? `${Math.round(base / 1e3)} kb` : base >= 1e3 ? `${Number((base / 1e3).toFixed(1))} kb` : `${base} nt`;
const help = ["The whole gene from its start to its end", "Exons are those of all annotated transcripts together. GC is the share of G and C in each stretch; the dashed line is the gene’s average.", "CpG islands are stretches rich in CG pairs, often where a gene is switched on. Repeats are copies of mobile and simple sequences.", "Click anywhere to jump to that place in the sequence below."];
export function createSequenceView({ symbol, chromosome, start, end, minus, blocks, paint, colors, read, islands, repeats, iconButton, showOnMap, settings, sources }) {
  const element = make("div", "seq xp"), assembly = `T2T-CHM13v2.0 chr${chromosome}`, strand = minus ? "-" : "+", state = { introns: settings.introns, dna: "", islands: null, repeats: null, stats: null, failed: "" }, fromStart = at => minus ? end - at : at - start;
  const tip = make("div", "protein-tip glass"); tip.hidden = true; tip.popover = "manual";
  const showTip = (x, y, title, lines, explain) => { tip.replaceChildren(make("strong", "", title), ...lines.map(text => make("div", "", text))); tip.classList.toggle("xp-explain", Boolean(explain)); tip.hidden = false; if (!tip.matches(":popover-open")) tip.showPopover(); tip.style.left = `${Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, x + 12))}px`; tip.style.top = `${y + 16 + tip.offsetHeight > innerHeight ? y - tip.offsetHeight - 10 : y + 16}px`; };

  // Statistics
  const facts = make("dl", "seq-facts");
  function drawFacts() {
    const stats = state.stats; if (!stats) { facts.replaceChildren(make("p", "xp-wait", state.failed ? `Sequence unavailable: ${state.failed}` : "Reading the gene…")); return; }
    const share = bases => percent(bases / stats.length), rows = [["Length", `${count(stats.length)} nt`, `${strand} strand of chr${chromosome}`], ["Exons", stats.exons, `${count(stats.exonBases)} nt, ${share(stats.exonBases)} of the gene`], ["Introns", stats.introns, stats.introns ? `${count(stats.intronBases)} nt, ${share(stats.intronBases)} of the gene` : ""],
      stats.coding && ["Protein-coding", `${count(stats.coding)} nt`, `${share(stats.coding)} of the gene`], (stats.utr5 || stats.utr3) && ["Untranslated", `${count(stats.utr5 + stats.utr3)} nt`, `5′ ${count(stats.utr5)}, 3′ ${count(stats.utr3)}`],
      stats.longestExon && ["Longest exon", `${count(stats.longestExon.size)} nt`, stats.longestExon.id], stats.longestIntron && ["Longest intron", `${count(stats.longestIntron.size)} nt`, stats.longestIntron.ids], stats.gc !== null && ["GC content", percent(stats.gc), [stats.gcExons !== null && `exons ${percent(stats.gcExons)}`, stats.gcIntrons !== null && `introns ${percent(stats.gcIntrons)}`].filter(Boolean).join(", ")],
      ["Bases", ["A", "C", "G", "T"].map(base => `${base} ${percent(stats.bases[base] / Math.max(1, stats.known))}`).join("  "), ""], stats.cpgRatio !== null && ["CG pairs", count(stats.cpg), `${percent(stats.cpgRatio)} of what chance would give`]];
    if (Array.isArray(state.islands)) rows.push(["CpG islands", state.islands.length || "None", state.islands.length ? state.islands.some(item => item.start <= (minus ? end : start) && item.end >= (minus ? end : start)) ? "one covers the gene’s start" : "" : ""]);
    if (Array.isArray(state.repeats)) { const { all, groups } = repeatShare(state.repeats, stats.length); rows.push(["Repeats", percent(all), groups.slice(0, 2).map(([name, part]) => `${name} ${percent(part)}`).join(", ")]); }
    facts.replaceChildren(...rows.filter(Boolean).map(([label, value, note]) => { const row = make("div"), text = make("dd"); text.append(make("b", "", String(value)), ...(note ? [make("small", "", note)] : [])); row.append(make("dt", "", label), text); return row; }));
  }

  // Features along the gene
  const map = make("section"), mapHead = make("header"), plot = make("div", "xp-plot seq-map"), source = make("p", "xp-source"), ask = make("button", "xp-help", "?"); ask.type = "button"; ask.ariaLabel = "What this chart shows";
  ask.onpointerenter = ask.onfocus = ask.onclick = () => { const box = ask.getBoundingClientRect(); showTip(box.left - 8, box.bottom - 8, help[0], help.slice(1), true); }; ask.onpointerleave = ask.onblur = () => { tip.hidden = true; };
  mapHead.append(make("strong", "", "Features along the gene"), ask); map.append(mapHead, plot, source); source.append("Source: ", ...sources.flatMap(({ name, url }, i) => { const link = make("a", "", name); link.href = url; link.target = "_blank"; link.rel = "noreferrer"; return i ? [" · ", link] : [link]; }));
  let tracks = [];
  function drawMap() {
    const width = plot.clientWidth; if (!width || !state.dna) return;
    const left = 132, span = width - left - 12, length = end - start, x = at => left + fromStart(at) / length * span, bar = (a, b, y, height, fill, extra = "") => { const p = Math.min(x(a), x(b)); return `<rect x="${p.toFixed(1)}" y="${y}" width="${Math.max(1.2, Math.abs(x(b) - x(a))).toFixed(1)}" height="${height}" fill="${fill}" ${extra}/>`; }, name = (y, text) => `<text class="xp-row" x="${left - 10}" y="${y}" text-anchor="end">${text}</text>`;
    let y = 4, body = name(y + 13, "Exons") + `<path class="xp-grid" d="M${left} ${y + 9}H${left + span}"/>` + paint.map(([a, b, kind]) => bar(a, b, y + (kind === "coding" ? 0 : 4), kind === "coding" ? 18 : 10, colors[kind])).join(""); tracks = [{ y: y - 2, height: 24, at: place => { const block = blocks.find(item => item.start <= place && item.end > place), near = (place => { let best = null, gap = length / span * 4; for (const item of blocks) { const away = Math.max(item.start - place, place - item.end, 0); if (away < gap) { gap = away; best = item; } } return best; })(place), found = block || near; return found ? [found.id, [`${count(found.end - found.start)} nt`]] : ["Intron", []]; } }]; y += 30;
    const windows = Math.max(1, Math.min(Math.floor(span / 4), Math.floor(length / 20))), levels = gcWindows(state.dna, windows), tall = 46, known = levels.filter(value => value !== null), low = Math.floor(Math.min(.3, ...known) * 10) / 10, high = Math.ceil(Math.max(.6, ...known) * 10) / 10, level = value => y + tall * (1 - (value - low) / (high - low)), points = levels.map((value, i) => value === null ? null : [x(start + (i + .5) * length / windows), level(value)]).filter(Boolean).sort((a, b) => a[0] - b[0]);
    body += name(y + tall / 2 + 4, "GC content") + `<text class="xp-tick" x="${left - 4}" y="${y + 7}" text-anchor="end">${percent(high)}</text><text class="xp-tick" x="${left - 4}" y="${y + tall}" text-anchor="end">${percent(low)}</text><path class="xp-grid" d="M${left} ${y}H${left + span}M${left} ${y + tall}H${left + span}"/><path class="xp-birth" d="M${left} ${level(state.stats.gc)}H${left + span}"/><path class="xp-line seq-gc" d="M${points.map(point => point.map(value => value.toFixed(1)).join(" ")).join("L")}"/>`;
    tracks.push({ y, height: tall, at: place => { const i = Math.min(windows - 1, Math.floor((place - start) / length * windows)); return [levels[i] === null ? "Unknown sequence" : `${percent(levels[i])} GC`, [`in ${short(Math.round(length / windows))} around here`]]; } }); y += tall + 10;
    const row = (label, list, fill, describe) => { body += name(y + 10, label) + `<path class="xp-grid" d="M${left} ${y + 6}H${left + span}"/>` + list.flatMap(item => (item.pieces || [[item.start, item.end]]).map(([a, b]) => bar(a, b, y, 12, fill))).join(""); tracks.push({ y: y - 3, height: 18, at: place => { const slack = length / span * 3, item = list.find(entry => entry.start <= place && entry.end > place) || list.find(entry => entry.start - slack <= place && entry.end + slack > place); return item ? describe(item) : null; } }); y += 19; };
    const waiting = (label, value) => { body += name(y + 10, label) + `<text class="xp-tick" x="${left}" y="${y + 10}">${value === false ? "Could not be loaded" : "Loading…"}</text>`; y += 19; };
    if (Array.isArray(state.islands)) row("CpG islands", state.islands, "#00a888", item => [`CpG island, ${count(item.end - item.start)} nt`, [`${item.count} CG pairs, ${percent(item.gc)} GC`]]); else waiting("CpG islands", state.islands);
    if (Array.isArray(state.repeats)) repeatClasses.forEach(([label], group) => { const list = state.repeats.filter(item => item.group === group); if (list.length) row(label, list, ["#338ced", "#e76624", "#9887ef", "#d28e05", "#8a98a2", "#8a98a2"][group], item => [item.name, [item.kind.replace("_", " "), `${count(total(item.pieces))} nt`]]); }); else waiting("Repeats", state.repeats);
    const step = [1, 2, 5].flatMap(n => [10, 100, 1e3, 1e4, 1e5, 1e6].map(size => n * size)).sort((a, b) => a - b).find(value => value / length * span > 80) || 1e6; y += 10;
    for (let at = 0; at <= length; at += step) if (!at || (length - at) / length * span > 70) body += `<text class="xp-tick" x="${left + at / length * span}" y="${y}" text-anchor="${at ? "middle" : "start"}">${at ? short(at) : "Start"}</text>`;
    body += `<text class="xp-tick" x="${left + span}" y="${y}" text-anchor="end">${short(length)}</text>`; plot.innerHTML = `<svg width="${width - 1}" height="${y + 5}" role="img" aria-label="Features of ${symbol}"><rect class="seq-window" y="0" height="${y - 12}" x="0" width="0"/>${body}<line class="xp-cross" y1="0" y2="${y - 12}" visibility="hidden"/></svg>`;
    plot.place = event => { const box = plot.firstChild.getBoundingClientRect(), part = (event.clientX - box.left - left) / span; return part < 0 || part > 1 ? null : minus ? Math.max(start, end - 1 - Math.floor(part * length)) : Math.min(end - 1, start + Math.floor(part * length)); }; plot.scale = { left, span, length }; markWindow();
  }
  plot.onpointermove = event => { const place = plot.place?.(event), cross = plot.querySelector(".xp-cross"); if (place == null) { plot.onpointerleave(); return; } const box = plot.firstChild.getBoundingClientRect(), y = event.clientY - box.top, found = tracks.find(track => y >= track.y && y < track.y + track.height)?.at(place); cross.setAttribute("x1", event.clientX - box.left); cross.setAttribute("x2", event.clientX - box.left); cross.setAttribute("visibility", "visible"); showTip(event.clientX, event.clientY, found?.[0] || `Base ${count(fromStart(place) + (minus ? 0 : 1))}`, [...(found?.[1] || []), ...(found ? [`Base ${count(fromStart(place) + (minus ? 0 : 1))} of the gene`] : [])]); };
  plot.onpointerleave = () => { tip.hidden = true; plot.querySelector(".xp-cross")?.setAttribute("visibility", "hidden"); };
  plot.onclick = event => { const place = plot.place?.(event); if (place != null) jump(place); };

  // Sequence
  const gene = make("section"), geneHead = make("header"), view = make("div", "seq-view"), space = make("div", "seq-space"), icons = make("span", "seq-icons"), modes = make("div", "xp-seg"), legend = make("p", "seq-legend"), kinds = new Set(paint.map(item => item[2]));
  view.tabIndex = 0; view.ariaLabel = `Sequence of ${symbol}`; view.append(space); modes.role = "group"; modes.ariaLabel = "Shown";
  const geneText = async () => { const letters = [...(state.dna || (await read()).toUpperCase()).toLowerCase()]; for (const block of blocks) for (let at = Math.max(start, block.start); at < Math.min(end, block.end); at++) letters[at - start] = letters[at - start].toUpperCase(); const text = letters.join(""); return minus ? reverse(text) : text; };
  const exonsText = async () => { const dna = state.dna || (await read()).toUpperCase(); return geneSegments(blocks, minus, false).map(segment => { const text = dna.slice(segment.start - start, segment.end - start); return fasta(`${symbol} ${segment.label} ${assembly}:${segment.start + 1}-${segment.end}(${strand})`, minus ? reverse(text) : text); }).join(""); };
  const setTools = () => icons.replaceChildren(...state.introns ? [iconButton("copy", "Copy the gene, exons in capitals", geneText), iconButton("download", "Download the gene as FASTA, exons in capitals", async () => fasta(`${symbol} ${assembly}:${start + 1}-${end}(${strand}) exons in capitals`, await geneText()), `${symbol}_gene.fasta`)] : [iconButton("copy", "Copy every exon as FASTA", exonsText), iconButton("download", "Download every exon as FASTA", exonsText, `${symbol}_exons.fasta`)]);
  const setMode = introns => { state.introns = introns; for (const other of modes.children) other.ariaPressed = String((other.value === "gene") === introns); setTools(); };
  for (const [value, text] of [["gene", "Full gene"], ["exons", "Exons only"]]) { const node = make("button", "", text); node.type = "button"; node.value = value; node.onclick = () => { setMode(value === "gene"); settings.save("introns", state.introns); view.scrollTop = 0; layout(); }; modes.append(node); }
  geneHead.append(make("strong", "", "Sequence"), make("small", "", "5′ to 3′"), icons, modes);
  for (const [kind, text] of [["coding", "CDS"], ["utr5", "5′ UTR"], ["utr3", "3′ UTR"], ["noncoding", "Noncoding exon"]]) if (kinds.has(kind)) { const item = make("span", "", text), swatch = make("i"); swatch.style.background = colors[kind]; item.prepend(swatch); legend.append(item); } legend.append(make("span", "seq-intron", "Intron"));
  gene.append(geneHead, legend, view); element.append(facts, map, gene, tip); setMode(state.introns);

  let segments = [], perLine = 60, frame = 0;
  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
  function layout() {
    const probe = make("span", "seq-line", "ACGTACGTAC"); probe.style.visibility = "hidden"; space.append(probe); const letter = probe.getBoundingClientRect().width / 10; probe.remove(); if (!letter || !view.clientWidth) return;
    perLine = Math.max(10, Math.floor((view.clientWidth - 90) / letter / 10) * 10); segments = geneSegments(blocks, minus, state.introns); let height = 4;
    for (const segment of segments) { segment.top = height; segment.lines = Math.ceil((segment.end - segment.start) / perLine); height += HEAD + segment.lines * LINE + 6; }
    space.style.height = `${height}px`; draw();
  }
  const kindRuns = (from, to) => { let low = 0, high = paint.length; while (low < high) { const middle = low + high >> 1; if (paint[middle][1] <= from) low = middle + 1; else high = middle; } const out = []; let at = from; for (let i = low; i < paint.length && paint[i][0] < to; i++) { if (paint[i][0] > at) out.push([at, paint[i][0], ""]); out.push([Math.max(at, paint[i][0]), Math.min(to, paint[i][1]), paint[i][2]]); at = out.at(-1)[1]; } if (at < to) out.push([at, to, ""]); return out; };
  const lineOf = (segment, line) => { const from = line * perLine, to = Math.min(segment.end - segment.start, from + perLine); return minus ? [segment.end - to, segment.end - from] : [segment.start + from, segment.start + to]; };
  function draw() {
    const top = view.scrollTop - 60, bottom = view.scrollTop + view.clientHeight + 60, nodes = [];
    for (const segment of segments) {
      if (segment.top > bottom) break; if (segment.top + HEAD + segment.lines * LINE < top) continue;
      const head = make("button", "seq-part"); head.type = "button"; head.title = "Show on the map"; head.style.top = `${segment.top}px`; head.append(make("b", "", segment.label), ` ${count(segment.end - segment.start)} nt`); head.onclick = () => showOnMap(segment.start, segment.end, segment.label, segment.intron); nodes.push(head);
      for (let line = Math.max(0, Math.floor((top - segment.top - HEAD) / LINE)); line < Math.min(segment.lines, Math.ceil((bottom - segment.top - HEAD) / LINE)); line++) {
        const [low, high] = lineOf(segment, line), row = make("div", `seq-line${state.flash === segment.top + HEAD + line * LINE ? " seq-flash" : ""}`); row.style.top = `${segment.top + HEAD + line * LINE}px`; row.append(make("span", "seq-place", count(minus ? end - high + 1 : low - start + 1)));
        if (!state.dna) row.append(make("span", "seq-intron", "·".repeat(high - low)));
        else for (const [a, b, kind] of minus ? kindRuns(low, high).reverse() : kindRuns(low, high)) { const text = state.dna.slice(a - start, b - start), piece = make("span", kind ? "" : "seq-intron", minus ? reverse(text) : text); if (kind) piece.style.color = colors[kind]; row.append(piece); }
        nodes.push(row);
      }
    }
    space.replaceChildren(...nodes); markWindow();
  }
  // The part of the gene that the sequence shows, on the map above it.
  function markWindow() {
    const mark = plot.querySelector(".seq-window"); if (!mark || !segments.length) return; const { left, span, length } = plot.scale, edge = y => { const segment = segments.findLast(item => item.top <= y) || segments[0], [low, high] = lineOf(segment, Math.max(0, Math.min(segment.lines - 1, Math.floor((y - segment.top - HEAD) / LINE)))); return fromStart(minus ? high : low) / length; }, a = edge(view.scrollTop), b = edge(view.scrollTop + view.clientHeight);
    mark.setAttribute("x", left + a * span - 1); mark.setAttribute("width", Math.max(3, (b - a) * span + 2));
  }
  function jump(place) {
    let segment = segments.find(item => place >= item.start && place < item.end); if (!segment) { segment = segments.reduce((best, item) => Math.abs((item.start + item.end) / 2 - place) < Math.abs((best.start + best.end) / 2 - place) ? item : best, segments[0]); place = Math.max(segment.start, Math.min(segment.end - 1, place)); } if (!segment) return;
    const line = Math.floor((minus ? segment.end - 1 - place : place - segment.start) / perLine); view.scrollTop = segment.top + (line ? HEAD + line * LINE - view.clientHeight / 2 : 0); const at = segment.top + HEAD + line * LINE; state.flash = at; draw(); setTimeout(() => { if (state.flash === at) { state.flash = null; draw(); } }, 2500);
    view.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  view.addEventListener("scroll", schedule, { passive: true });
  let width = 0, mapWidth = 0; const watch = new ResizeObserver(() => { if (view.clientWidth && view.clientWidth !== width) { width = view.clientWidth; layout(); } if (plot.clientWidth && plot.clientWidth !== mapWidth) { mapWidth = plot.clientWidth; drawMap(); } }); watch.observe(view); watch.observe(plot);
  const refresh = () => { drawFacts(); drawMap(); };
  drawFacts(); plot.append(make("p", "xp-wait", "Reading the gene…"));
  read().then(value => { state.dna = value.toUpperCase(); state.stats = geneStatistics(state.dna, start, blocks, paint, minus); refresh(); draw(); }, error => { state.failed = error.message; drawFacts(); plot.replaceChildren(); });
  islands().then(value => { state.islands = value.map(item => ({ ...item, pieces: clip([[item.start, item.end]], start, end) })).filter(item => item.pieces.length); }, () => { state.islands = false; }).then(refresh); repeats().then(value => { state.repeats = value; }, () => { state.repeats = false; }).then(refresh);
  return { element };
}
