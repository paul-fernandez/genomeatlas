import { brainStages, clockReference, clockTime } from "./rhythm.js?v=mirgene-c-20261231";
import { matchTranscripts, proteinLabel } from "./isoform-match.js?v=mirgene-c-20261231";
/** The Expression tab: figures that share one tissue axis, so a single order applies to all of them. */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const log = value => Math.log2(1 + Math.max(0, value));
const escape = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Color slot 0 is neutral. Every column is also named, so color never stands alone.
export const tissueSystems = [["Brain and nerve", 1], ["Heart and vessels", 8], ["Muscle, fat and skin", 2], ["Digestive", 4], ["Reproductive", 5], ["Glands", 7], ["Blood and immune", 3], ["Lung, kidney and bladder", 6], ["Cultured cells", 0]];
const systemPatterns = [/brain|nerve|spinal|cerebell|cerebral|caudate|hippocamp|choroid|retina|amygdala|basal ganglia|thalamus/, /heart|artery|vascul|vessel/, /muscle|adipose|skin|soft tissue/, /esophagus|colon|intestine|stomach|liver|duodenum|rectum|gallbladder|oral|tongue/, /testis|ovary|uterus|vagina|prostate|cervix|fallopian|breast|endometrium|epididymis|placenta|seminal/, /thyroid|pituitary|adrenal|pancreas|salivary/, /blood|spleen|appendix|lymph node|marrow|thymus|tonsil/, /lung|kidney|bladder|bronchus|nasopharynx/];
// The same colors stand for the same kind of cell.
export const cellClasses = [["Nerve cells", 1, /neuron|astrocyte|oligodend|glia|schwann|ependymal|photoreceptor|retinal (amacrine|bipolar|ganglion|horizontal)|pituicyte|choroid/], ["Blood and immune cells", 3, /^b-cells|^t-cells|nk-cells|basophil|^cdcs|^pdcs|mast cells|macrophage|kupffer|hofbauer|monocyte|neutrophil|plasma cells|platelet|erythro|megakaryo|hematopo|lymphoid|thymocyte/],
  ["Reproductive cells", 5, /sperm|oocyte|sertoli|leydig|granulosa|ovarian|decidual|trophoblast|endometri|epididym|fallopian|prostat|breast|peritubular/], ["Hormone-producing cells", 7, /troph(s|cells)|islet|enteroendocrine|adrenal|pituitary/], ["Blood vessel cells", 8, /endothelial|pericyte/],
  ["Muscle, fat and connective cells", 2, /cardiomyo|myonuclei|muscle|myosat|myoid|fibro|adipo|mscs|stellate|stromal|mesothelial/], ["Digestive cells", 4, /colono|entero|enteric|goblet|paneth|gastric|parietal|foveolar|mucous neck|hepatocyte|cholangio|pancreatic|saliva|esophag|tuft/],
  ["Lung and kidney cells", 6, /alveolar|respiratory|tubule|podocyte|henle|renal|papillary|urothelial/], ["Skin, eye and other cells", 0, /./]];
export const cellClass = name => cellClasses.findIndex(([, , pattern]) => pattern.test(String(name).toLowerCase()));
const lineages = [["T cells", /T cell|NK T/], ["B cells", /B cell|plasma/], ["Myeloid cells", /myeloid/], ["Other immune", /^immune/], ["Blood vessels", /^endothelial/], ["Muscle", /muscle/], ["Connective tissue", /^stromal (?!neural|pigment)/], ["Ciliated", /ciliated/], ["Secretory", /goblet|secretory/], ["Basal and stem", /basal|stem|transit/], ["Other epithelium", /^epithelial (?!neural)/], ["Nerve, pigment, germ", /./]];
/** Tabula Sapiens cell types averaged per organ and lineage, weighted by cells. Types seen in fewer than 50 cells are noise. */
export function organLineages(cells) {
  const organs = new Map();
  for (const cell of cells) {
    if (cell.count < 50) continue;
    const lineage = lineages.find(([, pattern]) => pattern.test(`${cell.group} ${cell.subgroup}`))[0]; if (!organs.has(cell.organ)) organs.set(cell.organ, new Map());
    const here = organs.get(cell.organ), entry = here.get(lineage) || { sum: 0, count: 0, cells: [] }; entry.sum += cell.value * cell.count; entry.count += cell.count; entry.cells.push(cell); here.set(lineage, entry);
  }
  for (const here of organs.values()) for (const entry of here.values()) { entry.value = entry.sum / entry.count; entry.cells.sort((a, b) => b.value - a.value); }
  return { lineages: lineages.map(([name]) => name).filter(name => [...organs.values()].some(here => here.has(name))), organs };
}
export function tissueSystem(id) {
  const name = String(id).toLowerCase(), at = name.startsWith("cells_") ? -1 : systemPatterns.findIndex(pattern => pattern.test(name));
  return at < 0 ? tissueSystems.length - 1 : at;
}
export const shortTissue = name => String(name).replaceAll("_", " ").replace(/^Brain - /, "").replace(/^Cells - /, "").replace(/ \((?!BA)[^)]*\)/g, "").replace("Gastroesophageal Junction", "GE junction").replace("Not Sun Exposed", "Unexposed").replace("Anterior cingulate cortex", "Ant. cingulate");

export function quartiles(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b); if (!sorted.length) return null;
  const at = p => { const i = (sorted.length - 1) * p, low = Math.floor(i); return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (i - low); };
  return { q1: at(.25), median: at(.5), q3: at(.75), min: sorted[0], max: sorted.at(-1), n: sorted.length };
}
/** Average linkage on Euclidean distance. Returns the leaf order and the merges, with the more active branch first. */
export function clusterTissues(profiles, weight = () => 0) {
  let nodes = profiles.map((_, i) => ({ leaves: [i], height: 0, weight: weight(i) }));
  if (!nodes.length) return { order: [], root: null };
  const distance = profiles.map(a => profiles.map(b => Math.sqrt(a.reduce((sum, value, i) => sum + (value - b[i]) ** 2, 0))));
  const gap = (a, b) => { let sum = 0; for (const i of a.leaves) for (const j of b.leaves) sum += distance[i][j]; return sum / (a.leaves.length * b.leaves.length); };
  while (nodes.length > 1) {
    let best = [0, 1, Infinity];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) { const d = gap(nodes[i], nodes[j]); if (d < best[2]) best = [i, j, d]; }
    const [i, j, height] = best, children = [nodes[i], nodes[j]].sort((a, b) => b.weight - a.weight), leaves = [...children[0].leaves, ...children[1].leaves];
    const merged = { children, leaves, height: Math.max(height, children[0].height, children[1].height), weight: (children[0].weight * children[0].leaves.length + children[1].weight * children[1].leaves.length) / leaves.length };
    nodes = nodes.filter((_, at) => at !== i && at !== j); nodes.push(merged);
  }
  return { order: nodes[0].leaves, root: nodes[0] };
}
/** Tissue ids in display order. `profiles` maps a tissue to log values and is used only by "pattern". */
export function orderTissues(ids, mode, medians, profiles) {
  const value = id => medians.get(id) || 0, byValue = (a, b) => value(b) - value(a) || String(a).localeCompare(String(b));
  if (mode === "system") {
    const top = new Map(); for (const id of ids) { const system = tissueSystem(id); top.set(system, Math.max(top.get(system) ?? -1, value(id))); }
    return { ids: [...ids].sort((a, b) => { const x = tissueSystem(a), y = tissueSystem(b); return x === y ? byValue(a, b) : top.get(y) - top.get(x) || x - y; }), root: null };
  }
  if (mode === "pattern" && profiles) { const { order, root } = clusterTissues(ids.map(id => profiles.get(id) || [0]), i => log(value(ids[i]))); return { ids: order.map(i => ids[i]), root }; }
  return { ids: [...ids].sort(byValue), root: null };
}
/** HGNC groups that really are families, the most specific first: several members, but not a catch-all of hundreds. */
export const familyGroups = groups => groups.filter(group => group.members.length > 1 && group.members.length <= 120 && !/non-?coding|antisense|pseudogene|readthrough|divergent|intergenic/i.test(group.name))
  .sort((a, b) => a.members.length - b.members.length);
/**
 * GTEx counts a gene only by reads that fit nowhere else. GRCh38 repeats a few genes by mistake, U2AF1 and CBS among them, and
 * their totals collapse, while the transcript estimates share such reads out. Returns the sums of the transcripts for those genes, else null.
 */
export function transcriptTotals(medians, transcripts) {
  const totals = new Map([...medians.keys()].map(id => [id, transcripts.reduce((sum, values) => sum + (values.get(id) || 0), 0)])), ratios = [...totals].filter(([, total]) => total >= 5).map(([id, total]) => total / Math.max(.05, medians.get(id))).sort((a, b) => a - b);
  return ratios.length >= 5 && ratios[ratios.length >> 1] > 4 ? totals : null;
}

/**
 * One row per isoform of the map. GTEx transcripts of the same isoform are added up. A piece of RNA goes to the isoforms it fits,
 * in proportion to what each tissue makes of them. If none of those was measured, the piece is the evidence for them and names the row.
 * A complete transcript with a splicing that the map does not have is a variant of the closest isoform. RNA that fits nothing is one last row.
 */
export function mergeIsoforms(rows) {
  const groups = new Map(), group = (key, label, kind) => { if (!groups.has(key)) groups.set(key, { label, kind, members: [], pieces: [], values: new Map(), direct: new Map() }); return groups.get(key); };
  const add = (values, id, value) => values.set(id, (values.get(id) || 0) + value), sum = values => [...values.values()].reduce((total, value) => total + value, 0);
  const pieces = [];
  for (const row of rows) { const kind = row.match?.kind, label = proteinLabel(row.match?.label || "");
    if (kind === "part" || kind === "retained") { pieces.push(row); continue; }
    const target = ["mane", "splicing", "protein"].includes(kind) ? group(label, label, "isoform") : kind === "near" ? group(row.match.label, row.match.label.replace("Near", "Variant of"), "variant") : group("\0odd", "Unusual RNA", "odd");
    target.members.push(row); for (const [id, value] of row.values) { add(target.values, id, value); add(target.direct, id, value); } }
  const measured = new Set([...groups.values()].filter(item => item.kind === "isoform" && sum(item.direct) > 0)), orphans = [];
  for (const row of pieces) {
    const targets = [...measured].filter(item => row.match.fits.some(name => item.label.split(" or ").includes(name))); if (!targets.length) { orphans.push(row); continue; }
    for (const target of targets) target.pieces.push(row);
    for (const [id, value] of row.values) { const here = targets.map(item => item.direct.get(id) || 0), weights = here.some(Boolean) ? here : targets.map(item => sum(item.direct)), total = weights.reduce((a, b) => a + b, 0); targets.forEach((item, i) => add(item.values, id, value * weights[i] / total)); }
  }
  for (const row of orphans) { const target = group(`fit:${row.match.label}`, row.match.label, "isoform"); target.pieces.push(row); for (const [id, value] of row.values) add(target.values, id, value); }
  const mean = item => sum(item.values) / Math.max(1, item.values.size), rank = { isoform: 0, variant: 1, odd: 2 };
  return [...groups.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || mean(b) - mean(a));
}

/** "Isoform 1 or Isoform 4" becomes "Isoform 1 / 4". */
export const shortLabel = label => { const parts = label.split(" or "), stem = /^(.*?)\d+$/.exec(parts[0])?.[1]; return parts.length > 1 && stem && parts.every(part => part.startsWith(stem)) ? parts[0] + parts.slice(1).map(part => ` / ${part.slice(stem.length)}`).join("") : label; };

// Human stages of Cardoso-Moreira et al., with the name in Expression Atlas first.
export const developmentStages = [...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 18, 19].map(week => [`${week} week post conception`, `${week} weeks after conception`]), ["neonate", "newborn"], ["infant", "6–9 months old"], ["toddler", "2–4 years old"], ["school age child", "7–9 years old"], ["adolescent", "13–19 years old"], ["young adult", "25–32 years old"], ["middle adult", "middle age, from 39 years"], ["elderly", "58–63 years old"]];
const developmentOrgans = [["forebrain", "Forebrain", "brain", ["6 week post conception"]], ["hindbrain", "Cerebellum and hindbrain", "brain", ["18 week post conception", "19 week post conception", "neonate", "infant", "toddler", "school age child", "adolescent", "young adult", "middle adult", "elderly"]], ["heart", "Heart", "heart", ["school age child", "elderly"]], ["liver", "Liver", "liver", []], ["kidney", "Kidney", "kidney", ["adolescent", "young adult", "middle adult", "elderly"]],
  ["ovary", "Ovary", "ovary", ["19 week post conception", "neonate", "infant", "toddler", "school age child", "adolescent", "young adult", "middle adult", "elderly"]], ["testis", "Testis", "testis", ["neonate", "school age child"]]];
/** Expression Atlas leaves out both what was not sampled and what is below 0.5 TPM. The first becomes null and the second 0. */
export function developmentSeries(answer) {
  const names = (answer?.columnHeaders || []).map(column => column.factorValue), rows = answer?.profiles?.rows || [];
  return developmentOrgans.flatMap(([organ, name, system, absent]) => { const row = rows.find(item => item.id === `E-MTAB-6814 - ${organ}`); if (!row) return [];
    return [{ name, system, values: developmentStages.map(([stage]) => absent.includes(stage) ? null : row.expressions[names.indexOf(stage)]?.value ?? 0) }]; });
}

const number = value => value >= 100 ? Math.round(value).toLocaleString() : value >= 10 ? value.toFixed(1) : value >= .1 || value === 0 ? value.toFixed(value === 0 ? 0 : 2) : value > 0 ? "<0.1" : "0";
function ticks(max, count = 4) {
  const raw = max / count, power = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(item => item * power >= raw) * power, out = [];
  for (let value = 0; value <= max * 1.0001; value += step) out.push(+value.toPrecision(6)); return out;
}
const heatSteps = { dark: [[24, 34, 41], [23, 84, 88], [40, 160, 146], [178, 250, 230]], light: [[232, 239, 240], [150, 212, 201], [38, 146, 132], [6, 66, 66]] };
export function heatColor(share, light) {
  const stops = heatSteps[light ? "light" : "dark"], at = clamp(share, 0, 1) * (stops.length - 1), low = Math.min(stops.length - 2, Math.floor(at));
  return `rgb(${stops[low].map((value, i) => Math.round(value + (stops[low + 1][i] - value) * (at - low))).join(",")})`;
}

const GUTTER = 176;
const help = {
  gene: ["How active the gene is in each tissue", "A taller bar means more of the gene’s RNA. TPM counts its RNA per million RNA molecules, and nTPM is the same after adjusting datasets to each other.", "GTEx + HPA shows the higher of the two for each tissue. GTEx only adds thin lines for the middle half of donors."],
  family: ["Whether related genes are active in the same places", "One row per gene, one column per tissue. Brighter means more RNA.", "Color by TPM compares genes with each other. Color by each gene shows where a gene is strongest, even if it is weak overall. A gene can be in several families; the buttons switch between them."],
  transcripts: ["Which isoforms each tissue makes", "The bars show how the gene’s RNA is divided between isoforms. The rows below show the amount of each, brighter meaning more.", "Names match your map. Isoforms called Ensembl are missing from RefSeq and come from the Ensembl annotation. GTEx also finds incomplete RNA, which counts toward the isoforms it fits. “Variant of” is a complete isoform that could not be placed on this genome. Isoforms without data are left out."],
  development: ["How activity changes from embryo to adult", "One panel per organ, all on the same scale. The dashed line is birth; weeks are counted from conception. The oldest donors were 58 to 63 years.", "Dots are measured stages. A gap means that no sample exists. Many stages have only a few donors, so small wiggles mean little."],
  brain: ["The same for parts of the brain", "The Allen Institute’s BrainSpan atlas measured many brain regions from 8 weeks after conception to 40 years. Each dot is the median of its samples at that age.", "Values are RPKM, an older unit. Compare the shapes with the figure above, not the numbers."],
  rhythm: ["Whether the gene follows the body clock", "Each GTEx donor is placed at a time of day, worked out from known clock genes. Dots are medians of three hours, the line is the best-fitting daily wave.", "Shown are tissues where the wave is unlikely to be chance (false discovery rate under 1%) and the peak is at least 1.25 times the low. × is peak over low. Each panel has its own scale.", "The time is an estimate, and donors were sampled after death."],
  atlas: ["Which cell types use the gene", "Single-cell sequencing measures cells one by one. Each bar is the average of one cell type, sorted within its group.", "nCPM counts the gene’s RNA per million molecules in a cell type, adjusted to compare cell types. All bars share one scale."],
  tabula: ["The same kind of cell in different organs", "Rows are organs and columns are kinds of cell. Brighter means more RNA, and a hollow box means too few cells.", "The list beside it shows the strongest single cell types. This is a different study from the one above, so agreement between them is good evidence."],
  cells: ["Cell types inside GTEx’s own tissues", "GTEx sequenced single nuclei in eight of its tissues. This shows which cells are behind the tissue bars at the top of the page.", "Values are on a log scale, so 1 more is about 2.7 times as much."],
};
/**
 * `data` is { symbol, medians: Map(tissue → TPM), names, samples }. `load` has one async function per extra figure.
 * Each figure appears as soon as its own data arrives, and a failed one says so without affecting the others.
 */
export function renderExpression(target, { data, load, light, openGene, sources, settings }) {
  const all = [...data.medians.keys()], state = { mode: settings.mode, log: settings.log, dataset: settings.dataset, own: false, openRows: new Set(), spread: null, family: null, transcripts: null, names: null, cells: null, isoforms: null, matches: new Map(), hpa: null, tabula: null, development: null, brain: null, rhythm: null, failed: new Set(), hover: null };
  const root = document.createElement("div"); root.className = "xp";
  const name = id => shortTissue(data.names.get(id) || id), fullName = id => data.names.get(id) || String(id).replaceAll("_", " ");
  function facts(values, nameOf, unit) {
    const ids = [...values.keys()], peak = ids.reduce((a, b) => values.get(b) > values.get(a) ? b : a), detected = ids.filter(id => values.get(id) >= 1).length;
    root.querySelector(".xp-facts").innerHTML = `${detected ? `<span>Highest in <b>${escape(nameOf(peak))}</b>, ${number(values.get(peak))} ${unit}</span>` : "<span>Barely detected in any tissue</span>"}<span>Detected in <b>${detected}</b> of ${ids.length} tissues</span>`;
  }
  const segment = (key, label, options) => `<div class="xp-seg" role="group" aria-label="${label}"><span>${label}</span>${options.map(([value, text, title]) => `<button type="button" data-xp="${key}" data-value="${value}" title="${title}">${text}</button>`).join("")}</div>`;
  root.innerHTML = `<div class="xp-bar">${segment("mode", "Order tissues", [["value", "Highest first", "Most active tissue first"], ["system", "By body system", "Related tissues side by side, most active system first"], ["pattern", "By similar pattern", "Clusters tissues in which these genes behave alike"]])}
      <nav class="xp-jump" aria-label="Figures">${[["family", "Family"], ["transcripts", "Isoforms"], ["development", "Development"], ["rhythm", "Day rhythm"], ["atlas", "Single cell"]].map(([key, text]) => `<button type="button" class="xp-link" data-xp-go="${key}">${text}</button>`).join("")}<button type="button" class="xp-link" data-xp-download>Download table</button></nav></div>
    <p class="xp-facts"></p>
    ${[["gene", `${escape(data.symbol)} by tissue`], ["family", "Gene family"], ["transcripts", "Isoforms by tissue"], ["development", "Organs during development"], ["brain", "Brain during development"], ["rhythm", "Over the day"], ["atlas", "Cell types across the body"], ["tabula", "Cell types in each organ"], ["cells", "Cell types in GTEx tissues"]].map(([key, title]) => `<section data-figure="${key}"><header><h3>${title}</h3><button type="button" class="xp-help" data-xp-help="${key}" aria-label="What this chart shows">?</button><small></small><div class="xp-tools"></div></header><div class="xp-plot"></div><p class="xp-source"></p></section>`).join("")}`;
  const cite = (key, ids) => { figure(key).section.querySelector(".xp-source").innerHTML = ids.length ? `Source: ${ids.map(id => { const { name, url, detail = "" } = sources[id]; return `<a href="${escape(url)}" target="_blank" rel="noreferrer">${escape(name)}</a>${escape(detail)}`; }).join(" · ")}` : ""; };
  target.replaceChildren(root);
  const tip = document.createElement("div"); tip.className = "protein-tip glass"; tip.hidden = true; tip.popover = "manual"; root.append(tip);
  const figure = key => { const section = root.querySelector(`[data-figure="${key}"]`); return { section, plot: section.querySelector(".xp-plot"), note: section.querySelector("small"), tools: section.querySelector(".xp-tools") }; };

  let layout = null; const axes = {};
  function measure() {
    const width = Math.max(320, root.clientWidth), profiles = state.mode === "pattern" ? new Map(all.map(id => {
      const rows = [data.medians, ...(state.family?.rows || []).filter(row => row.symbol !== data.symbol).map(row => row.values), ...(state.transcripts || []).map(row => row.values)];
      return [id, rows.map(values => log(values.get(id) || 0))];
    })) : null;
    const { ids, root: tree } = orderTissues(all, state.mode, data.medians, profiles), breaks = state.mode === "system" ? ids.filter((id, i) => i && tissueSystem(id) !== tissueSystem(ids[i - 1])).length : 0;
    const cell = clamp((width - GUTTER - 14 - breaks * 8) / ids.length, 11, 34), x = []; let at = GUTTER;
    ids.forEach((id, i) => { if (state.mode === "system" && i && tissueSystem(id) !== tissueSystem(ids[i - 1])) at += 8; x.push(at); at += cell; });
    layout = { ids, tree, cell, x, width: Math.max(at + 14, width - 2) }; axes.gtex = layout;
  }
  // Another dataset has its own columns, in the same order as far as that applies to it.
  function plainAxis(ids, wide = 34, grouped = false) {
    const breaks = grouped ? ids.filter((id, i) => i && tissueSystem(id) !== tissueSystem(ids[i - 1])).length : 0, cell = clamp((root.clientWidth - GUTTER - 16 - breaks * 8) / ids.length, 11, wide), x = []; let at = GUTTER;
    ids.forEach((id, i) => { if (grouped && i && tissueSystem(id) !== tissueSystem(ids[i - 1])) at += 8; x.push(at); at += cell; }); return { ids, cell, x, width: at + 14 };
  }
  // Labels lean, so a name stays readable under a narrow column.
  const labels = (y, axis = layout) => axis.ids.map((id, i) => `<text class="xp-tissue" data-col="${i}" transform="translate(${axis.x[i] + axis.cell / 2 + 3},${y + 10}) rotate(-52)" text-anchor="end">${escape(name(id))}</text>`).join("");
  const labelHeight = (axis = layout) => 14 + Math.ceil(Math.max(...axis.ids.map(id => name(id).length)) * 5.6 * .79);
  const systemStrip = (y, axis = layout) => axis.ids.map((id, i) => `<rect x="${axis.x[i]}" y="${y}" width="${axis.cell - (state.mode === "system" ? 0 : 1)}" height="4" class="xp-s${tissueSystems[tissueSystem(id)][1]}"/>`).join("");
  const svg = (height, body, label, key = "gtex") => `<svg data-axis="${key}" width="${axes[key].width}" height="${height}" viewBox="0 0 ${axes[key].width} ${height}" role="img" aria-label="${escape(label)}"><rect class="xp-column" y="0" width="${axes[key].cell}" height="${height - labelHeight(axes[key])}" visibility="hidden"/>${body}</svg>`;
  const colorKey = (low, high) => `<span class="xp-key">${low}<i style="background:linear-gradient(to right,${[0, .33, .67, 1].map(at => heatColor(at, light())).join(",")})"></i>${high}</span>`;
  function dendrogram(height) {
    if (!layout.tree?.children) return "";
    const top = layout.tree.height || 1, lines = [], walk = node => {
      if (!node.children) return { x: layout.x[layout.ids.indexOf(all[node.leaves[0]])] + layout.cell / 2, y: height };
      const [a, b] = node.children.map(walk), y = height - 4 - (height - 8) * Math.sqrt(node.height / top);
      lines.push(`M${a.x} ${a.y}V${y}H${b.x}V${b.y}`); return { x: (a.x + b.x) / 2, y };
    }; walk(layout.tree); return `<path class="xp-tree" d="${lines.join("")}"/>`;
  }

  const column = (id, left, bar, base, h) => { const r = Math.min(3, h, bar / 2); return `<path class="xp-s${tissueSystems[tissueSystem(id)][1]}" d="M${left} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`; };
  const combined = () => state.hpa?.available && state.hpa.tissues.size > 0;
  const geneTools = () => { const { tools } = figure("gene"); tools.innerHTML = (combined() ? segment("dataset", "Data", [["combined", "GTEx + HPA", "Both datasets on one scale, as in the Human Protein Atlas"], ["gtex", "GTEx only", "Medians with the spread between donors, in the same columns as the figures below"]]) : "") + segment("log", "Scale", [["false", "Linear", "Bar length is proportional to the value"], ["true", "Log", "Shows weak tissues beside very strong ones"]]); };
  const systemLegend = ids => `<ul class="xp-legend">${tissueSystems.map(([text, slot], i) => ids.some(id => tissueSystem(id) === i) ? `<li><i class="xp-s${slot}"></i>${text}</li>` : "").join("")}</ul>`;
  const systemNames = (axis, y) => { let out = ""; const { ids, x, cell } = axis; for (let i = 0; i < ids.length;) { let end = i; while (end + 1 < ids.length && tissueSystem(ids[end + 1]) === tissueSystem(ids[i])) end++;
    const span = x[end] + cell - x[i], text = tissueSystems[tissueSystem(ids[i])][0]; if (text.length * 5.8 < span) out += `<text class="xp-system" x="${x[i] + span / 2}" y="${y}" text-anchor="middle">${text}</text>`; i = end + 1; } return out; };
  const logMarks = [0, 1, 3, 10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000];
  // GTEx and the Human Protein Atlas on one scale. Each tissue shows the higher of the two, which is how HPA combines them.
  function drawCombined() {
    const { plot, note } = figure("gene"), values = new Map([...state.hpa.tissues].map(([id, item]) => [id, item.both])), grouped = state.mode === "system", axis = axes.hpa = plainAxis(orderTissues([...values.keys()], grouped ? "system" : "value", values).ids, 34, grouped);
    const { ids, x, cell } = axis, peak = Math.max(1, ...values.values()), top = 20, height = 150, base = top + height, scale = value => state.log ? log(value) / log(peak) : value / peak, bar = Math.max(5, cell - (cell > 18 ? 6 : 3));
    let body = (state.log ? logMarks.filter(value => value <= peak) : ticks(peak)).map(value => { const y = base - height * scale(value); return `<line class="xp-grid" x1="${GUTTER}" x2="${x.at(-1) + cell}" y1="${y}" y2="${y}"/><text class="xp-tick" x="${GUTTER - 7}" y="${y + 3.5}" text-anchor="end">${value.toLocaleString()}</text>`; }).join("") + `<text class="xp-tick" x="${GUTTER - 7}" y="10" text-anchor="end">nTPM</text>`;
    ids.forEach((id, i) => { const value = values.get(id); body += column(id, x[i] + (cell - bar) / 2, bar, base, Math.max(value > 0 ? 1.5 : 0, height * scale(value))); });
    if (grouped) body += systemNames(axis, 10);
    plot.innerHTML = systemLegend(ids) + svg(base + 4 + labelHeight(axis), body + labels(base + 2, axis), `${data.symbol} expression in ${ids.length} tissues, GTEx and Human Protein Atlas combined`, "hpa");
    note.textContent = "GTEx and Human Protein Atlas samples on one scale. Each tissue shows the higher of the two."; facts(values, id => id, "nTPM"); cite("gene", ["hpa", "gtex"]);
  }
  function drawGene() {
    geneTools(); if (state.dataset === "combined" && combined()) { drawCombined(); return; }
    facts(data.medians, fullName, "TPM"); cite("gene", ["gtex"]);
    const { plot, note } = figure("gene"), { ids, x, cell } = layout, height = 150, top = 20, treeHeight = layout.tree ? 44 : 0;
    const spread = id => data.summed ? null : state.spread?.get(id), peakValue = Math.max(.1, ...ids.map(id => Math.max(data.medians.get(id), spread(id)?.q3 || 0)));
    const scale = value => state.log ? log(value) / log(peakValue) : value / peakValue, y = value => treeHeight + top + height * (1 - scale(value));
    const marks = state.log ? logMarks.filter(value => value <= peakValue) : ticks(peakValue), bar = Math.max(5, cell - (cell > 18 ? 6 : 3)), pad = (cell - bar) / 2, base = treeHeight + top + height;
    let body = dendrogram(treeHeight) + marks.map(value => `<line class="xp-grid" x1="${GUTTER}" x2="${x.at(-1) + cell}" y1="${y(value)}" y2="${y(value)}"/><text class="xp-tick" x="${GUTTER - 7}" y="${y(value) + 3.5}" text-anchor="end">${value.toLocaleString()}</text>`).join("");
    body += `<text class="xp-tick" x="${GUTTER - 7}" y="${treeHeight + 10}" text-anchor="end">TPM</text>`;
    ids.forEach((id, i) => {
      const value = data.medians.get(id), q = spread(id), middle = x[i] + cell / 2;
      body += column(id, x[i] + pad, bar, base, Math.max(value > 0 ? 1.5 : 0, base - y(value)));
      if (q) body += `<path class="xp-range" d="M${middle} ${y(q.q1)}V${y(q.q3)}M${middle - 2.5} ${y(q.q1)}h5M${middle - 2.5} ${y(q.q3)}h5"/>`;
    });
    if (state.mode === "system") body += systemNames(layout, treeHeight + 10);
    body += labels(base + 2); plot.innerHTML = `${data.summed ? `<p class="xp-notice">GTEx’s own total for ${escape(data.symbol)} is far too low. Its genome version, GRCh38, holds a near-identical copy of the gene, and reads that fit both were discarded. The values here add up the gene’s transcripts instead.</p>` : ""}${systemLegend(ids)}` + svg(base + 4 + labelHeight(), body, `${data.symbol} median expression in ${ids.length} tissues`);
    note.textContent = data.summed ? "Sum of transcript medians, TPM" : state.spread ? "Median TPM. Thin lines span the middle half of donors." : state.failed.has("spread") ? "Median TPM" : "Median TPM. Loading the spread between donors…";
  }
  // One row per item. `shade` turns a value into 0–1; a missing value stays hollow, which is different from zero.
  function heatmap(rows, { shade, y = 0, row = 19, swatch }) {
    return rows.map((item, r) => { const top = y + r * row;
      const full = shortLabel(item.label), label = full.length > 27 ? `${full.slice(0, 26)}…` : full, text = item.kind === "isoform" && state.isoforms ? `<tspan class="xp-iso">${escape(label)}</tspan>` : escape(label);
      return `<g data-row="${r}"${item.open ? ` class="xp-open" tabindex="0" role="button" aria-label="Open ${escape(item.label)}"` : ""}><rect x="0" y="${top}" width="${GUTTER - 4}" height="${row}" fill="transparent"/>${swatch?.[r] !== undefined ? `<rect x="1" y="${top + 5}" width="9" height="9" rx="2" class="xp-s${swatch[r]}"/>` : ""}<text class="xp-row${item.current ? " current" : ""}" x="${GUTTER - 9}" y="${top + row / 2 + 4}" text-anchor="end">${text}</text></g>` +
        layout.ids.map((id, i) => { const value = item.values.get(id); return `<rect x="${layout.x[i]}" y="${top}" width="${layout.cell - 1}" height="${row - 1}" ${value === undefined ? 'class="xp-missing"' : `fill="${heatColor(shade(value, item), light())}"`}/>`; }).join(""); }).join("");
  }
  const rowMax = item => Math.max(...item.values.values(), 0), rowMean = item => [...item.values.values()].reduce((sum, value) => sum + value, 0) / Math.max(1, item.values.size);
  function moreButton(key, shown, total) { return total > shown || state.openRows.has(key) ? `<button type="button" class="xp-link" data-xp-more="${key}">${state.openRows.has(key) ? "Show fewer" : `Show all ${total}`}</button>` : ""; }
  const pending = (key, text) => { const { plot, note, tools } = figure(key), failed = state.failed.has(key === "atlas" ? "hpa" : key); note.textContent = ""; tools.innerHTML = "";
    plot.innerHTML = `<p class="xp-wait">${failed ? `${text} could not be loaded. <button type="button" class="xp-link" data-xp-retry="${key === "atlas" ? "hpa" : key}">Try again</button>` : `Loading ${text[0].toLowerCase()}${text.slice(1)}…`}</p>`; };

  let shownFamily = [], shownTranscripts = [], colored = [];
  function drawFamily() {
    if (!state.family) { pending("family", "Related genes"); return; }
    const { section, plot, note, tools } = figure("family"), { rows, title, kind } = state.family;
    section.querySelector("h3").textContent = kind === "none" ? "Gene family" : title;
    if (kind === "none") { note.textContent = ""; tools.innerHTML = ""; plot.innerHTML = `<p class="xp-wait">${escape(data.symbol)} has no known family members with tissue data.</p>`; return; }
    cite("family", ["gtex", kind === "paralog" ? "ensembl" : "hgnc"]);
    const sorted = [...rows].sort((a, b) => b.current - a.current || rowMean(b) - rowMean(a)), limit = 16;
    shownFamily = state.openRows.has("family") ? sorted : sorted.slice(0, limit);
    const max = Math.max(1, ...shownFamily.map(rowMax)), shade = (value, item) => log(value) / log(state.own ? Math.max(.1, rowMax(item)) : max), height = shownFamily.length * 19;
    const { groups = [], id: group } = state.family, chips = groups.length > 1 ? `<div class="xp-chips" role="group" aria-label="Families of ${escape(data.symbol)}"><span>${escape(data.symbol)} belongs to</span>${groups.map(item => `<button type="button" data-xp-family="${escape(item.id)}" aria-pressed="${item.id === group}">${escape(item.name)} <small>${item.size}</small></button>`).join("")}</div>` : "";
    plot.innerHTML = chips + svg(height + 8 + labelHeight(), heatmap(shownFamily, { shade }) + systemStrip(height + 1) + labels(height + 5), `${title}: expression of ${shownFamily.length} genes by tissue`);
    note.textContent = `${kind === "paralog" ? "Ensembl paralogs" : "HGNC gene family"}, ${rows.length} genes. ${data.symbol} first, then the most active. Click a gene to open it.${rows.some(row => row.summed && !row.current) ? " * adds up transcripts, because GTEx’s own total is unusable." : ""}`;
    tools.innerHTML = `${moreButton("family", limit, rows.length)}${colorKey("0", state.own ? "gene’s own highest" : `${number(max)} TPM`)}${segment("own", "Color by", [["false", "TPM", "Compares how active the genes are"], ["true", "Each gene", "Compares where each gene is active, however weak it is"]])}`;
  }
  function transcriptLabel(id) { return state.names?.get(id.split(".")[0])?.name || id; }
  function drawTranscripts() {
    if (!state.transcripts) { pending("transcripts", "Transcript expression"); return; }
    const { plot, note, tools } = figure("transcripts"), rows = state.transcripts.filter(row => rowMax(row) > 0).map(row => { const match = state.matches.get(row.id), label = transcriptLabel(row.id); return { ...row, match, label }; }).sort((a, b) => rowMean(b) - rowMean(a));
    if (!rows.length) { note.textContent = ""; tools.innerHTML = ""; plot.innerHTML = '<p class="xp-wait">GTEx detected no transcript of this gene.</p>'; return; }
    cite("transcripts", ["gtex", "ensembl"]);
    // Until the matching is done, GTEx's own transcripts stand in.
    const merged = state.isoforms ? mergeIsoforms(rows) : rows.map(row => ({ ...row, kind: "isoform", members: [row], pieces: [], direct: row.values })), named = merged.filter(row => row.kind === "isoform"), rest = merged.filter(row => row.kind !== "isoform"), open = state.openRows.has("transcripts"), limit = 14, slotOf = row => row.kind === "odd" ? "x" : row.kind === "variant" ? 0 : [1, 2, 3, 4, 5, 6][named.indexOf(row)] ?? 0;
    // An isoform that is all but silent everywhere is an empty row, so it waits behind "Show all".
    const seen = named.filter(row => rowMax(row) >= .5), brief = seen.slice(0, limit); shownTranscripts = [...(open ? named : brief), ...rest.filter(row => rowMax(row) >= .5)]; colored = named.slice(0, 6);
    const { ids, x, cell } = layout, bars = 110, top = 6, max = Math.max(1, ...merged.map(rowMax)); let body = "";
    for (const share of [0, .5, 1]) body += `<line class="xp-grid" x1="${GUTTER}" x2="${x.at(-1) + cell}" y1="${top + bars * (1 - share)}" y2="${top + bars * (1 - share)}"/><text class="xp-tick" x="${GUTTER - 7}" y="${top + bars * (1 - share) + 3.5}" text-anchor="end">${share * 100}%</text>`;
    body += `<text class="xp-tick" x="4" y="${top + 12}">Share of the</text><text class="xp-tick" x="4" y="${top + 25}">gene’s RNA</text>`;
    ids.forEach((id, i) => { const total = rows.reduce((sum, row) => sum + (row.values.get(id) || 0), 0); if (!total) return; let y = top + bars;
      const parts = [...colored, ...named.slice(6), ...rest].map(row => [row.values.get(id) || 0, slotOf(row)]);
      for (const [value, slot] of parts) { const h = value / total * bars; if (h < .3) continue; y -= h; body += `<rect x="${x[i] + 1}" y="${y}" width="${cell - 2}" height="${Math.max(.3, h - (h > 3 ? 1 : 0))}" class="xp-s${slot}"/>`; } });
    const start = top + bars + 14, end = start + shownTranscripts.length * 19;
    body += heatmap(shownTranscripts, { shade: value => log(value) / log(max), y: start, swatch: shownTranscripts.map(slotOf) }) + systemStrip(end + 1) + labels(end + 5);
    plot.innerHTML = svg(end + 8 + labelHeight(), body, `${data.symbol} isoforms by tissue`);
    const found = new Set(named.map(row => row.label)), missing = state.isoforms ? [...new Set(state.isoforms.mine.map(item => proteinLabel(item.label)))].filter(label => !found.has(label) && ![...found].some(other => other.split(" or ").includes(label)) && !named.some(row => row.pieces.some(piece => !row.members.length && piece.match.fits.includes(label)))) : [];
    note.textContent = state.isoforms ? "How much of each isoform a tissue makes. Names are the ones on your map. Incomplete RNA counts toward the isoforms it fits." : state.failed.has("isoforms") ? "Your isoform names could not be matched, so these are GTEx’s." : "Matching your isoform names…";
    if (missing.length) plot.insertAdjacentHTML("beforeend", `<p class="xp-foot" title="${escape(missing.join(", "))}">GTEx has no data for ${missing.length === 1 ? "" : `${missing.length} of your isoforms: `}${escape(missing.slice(0, 8).join(", "))}${missing.length > 8 ? "…" : ""}.</p>`);
    tools.innerHTML = moreButton("transcripts", brief.length, named.length) + colorKey("0", `${number(max)} TPM`);
  }
  const cards = (groups, { max, limit, unit, digits = 2 }) => `<div class="xp-cells">${groups.map(group => `<div><h4><i class="xp-s${group.slot}"></i>${escape(group.title)}</h4>${group.cells.slice(0, limit).map(cell => `<div class="xp-cell" title="${escape(cell.title)}"><span>${escape(cell.name)}</span><b><i class="xp-s${group.slot}" style="width:${100 * cell.value / max}%"></i></b><em>${cell.value >= 1000 ? number(cell.value) : cell.value.toFixed(digits)}</em></div>`).join("")}</div>`).join("")}</div>`;
  const allButton = (key, more) => more || state.openRows.has(key) ? `<button type="button" class="xp-link" data-xp-more="${key}">${state.openRows.has(key) ? "Show fewer" : "Show all cell types"}</button>` : "";
  const nothing = (key, text) => { const { plot, note, tools } = figure(key); note.textContent = tools.innerHTML = ""; cite(key, []); plot.innerHTML = `<p class="xp-wait">${escape(text)}</p>`; };
  function drawCells() {
    if (!state.cells) { pending("cells", "Cell types"); return; }
    const { plot, note, tools } = figure("cells"), limit = 7, open = state.openRows.has("cells"), tissues = layout.ids.map(id => state.cells.find(item => item.tissue === id)).filter(item => item?.cells.length);
    if (!tissues.length) { nothing("cells", "GTEx has no single-nucleus data for this gene."); return; }
    cite("cells", ["nuclei"]); note.textContent = "Average activity per cell nucleus, log scale. GTEx has sampled these tissues only."; tools.innerHTML = allButton("cells", tissues.some(item => item.cells.length > limit));
    plot.innerHTML = cards(tissues.map(item => ({ title: fullName(item.tissue), slot: tissueSystems[tissueSystem(item.tissue)][1], cells: item.cells.map(cell => ({ name: cell.name, value: cell.mean, title: `${cell.name}: ${cell.mean.toFixed(2)}, detected in ${Math.round(cell.share * 100)}% of ${cell.nuclei.toLocaleString()} nuclei` })) })), { max: Math.max(.1, ...tissues.flatMap(item => item.cells.map(cell => cell.mean))), limit: open ? 99 : limit });
  }
  // Small line charts beside each other. Values are per step; `marks` are labels under the axis: [step, text, anchor].
  function linePanels(plot, panels, { steps, marks, line, scale, tipOf, axisOf = i => i }) {
    const columns = Math.max(1, Math.min(panels.length, Math.floor((root.clientWidth + 18) / 268))), width = Math.floor((root.clientWidth - (columns - 1) * 18) / columns) - 2, height = 96, left = 34, top = 8, step = (width - left - 10) / (steps - 1), x = at => left + 4 + at * step;
    plot.innerHTML = `<div class="xp-dev" style="grid-template-columns:repeat(${columns}, minmax(0, 1fr))">${panels.map((panel, p) => { const slot = tissueSystems[tissueSystem(panel.system)][1], peak = scale ?? Math.max(.1, ...panel.points.map(([, value]) => value), ...(panel.curve || []).map(([, value]) => value)), y = value => top + height * (1 - value / peak);
      const runs = []; for (const point of panel.points) { const last = runs.at(-1); if (last && point[0] - last.at(-1)[0] <= 2) last.push(point); else runs.push([point]); }
      const path = list => `<path class="xp-line xp-l${slot}" d="M${list.map(([at, value]) => `${x(at).toFixed(1)} ${y(value).toFixed(1)}`).join("L")}"/>`;
      return `<div><h4><i class="xp-s${slot}"></i>${escape(panel.name)}${panel.detail ? ` <small>${escape(panel.detail)}</small>` : ""}</h4><svg data-dev="${p}" width="${width}" height="${height + 30}" role="img" aria-label="${escape(`${data.symbol}, ${panel.name}`)}">${ticks(peak, 2).map(value => `<line class="xp-grid" x1="${left}" x2="${width}" y1="${y(value)}" y2="${y(value)}"/><text class="xp-tick" x="${left - 5}" y="${y(value) + 3.5}" text-anchor="end">${value.toLocaleString()}</text>`).join("")}
        ${line === undefined ? "" : `<line class="xp-birth" x1="${x(line)}" x2="${x(line)}" y1="${top - 4}" y2="${top + height}"/>`}<line class="xp-cross" y1="${top}" y2="${top + height}" visibility="hidden"/>${panel.curve ? path(panel.curve) : runs.map(path).join("")}${panel.points.map(([at, value]) => `<circle class="xp-s${slot}" cx="${x(at).toFixed(1)}" cy="${y(value).toFixed(1)}" r="2.6"/>`).join("")}
        ${marks.map(([at, text, anchor]) => `<text class="xp-tick" x="${anchor === "end" ? width : anchor === "start" ? x(at) - 4 : x(at)}" y="${top + height + 15}" text-anchor="${anchor}">${text}</text>`).join("")}</svg></div>`; }).join("")}</div>`;
    plot.onpointermove = event => { const svg = event.target.closest("svg"); if (!svg) { plot.onpointerleave(); return; } const at = axisOf(clamp((event.clientX - svg.getBoundingClientRect().left - left - 4) / step, 0, steps - 1));
      for (const cross of plot.querySelectorAll(".xp-cross")) { cross.setAttribute("x1", x(at)); cross.setAttribute("x2", x(at)); cross.setAttribute("visibility", "visible"); }
      showTip(event, ...tipOf(panels[svg.dataset.dev], at)); };
    plot.onpointerleave = () => { tip.hidden = true; for (const cross of plot.querySelectorAll(".xp-cross")) cross.setAttribute("visibility", "hidden"); };
  }
  const agePanels = organs => organs.map(organ => ({ ...organ, points: organ.values.flatMap((value, i) => value === null ? [] : [[i, value]]) }));
  function drawAges(key, organs, stages, birth, unit, marks) {
    const panels = agePanels(organs);
    linePanels(figure(key).plot, panels, { steps: stages.length, marks, line: birth - .5, scale: Math.max(1, ...panels.flatMap(panel => panel.points.map(([, value]) => value))), axisOf: Math.round,
      tipOf: (panel, at) => [`${panel.name}, ${stages[at]}`, [panel.values[at] === null ? "No sample at this stage" : panel.values[at] === 0 ? "Not detected" : `${number(panel.values[at])} ${unit}`, panel.donors?.[at] ? `${panel.donors[at]} donor${panel.donors[at] === 1 ? "" : "s"}` : ""]] });
  }
  function drawDevelopment() {
    if (!state.development) { pending("development", "Developmental expression"); return; }
    if (!state.development.length) { nothing("development", "No developmental data for this gene."); return; }
    const stages = developmentStages.map(([, label]) => label), birth = stages.indexOf("newborn"), { note, tools } = figure("development");
    drawAges("development", state.development, stages, birth, "TPM", [[0, "4 weeks", "start"], [birth - .5, "Birth", "middle"], [stages.length - 1, "63 years", "end"]]);
    note.textContent = "Median TPM"; tools.innerHTML = ""; cite("development", ["development"]);
  }
  function drawBrain() {
    if (!state.brain) { pending("brain", "Brain development"); return; }
    if (!state.brain.length) { nothing("brain", "The Allen brain atlas has no data for this gene."); return; }
    const stages = brainStages.map(([label]) => label), birth = stages.findIndex(label => label.endsWith("old")), { note, tools } = figure("brain");
    drawAges("brain", state.brain, stages, birth, "RPKM", [[0, "8 weeks", "start"], [birth - .5, "Birth", "middle"], [stages.length - 1, "40 years", "end"]]);
    note.textContent = "Median RPKM"; tools.innerHTML = ""; cite("brain", ["brainspan"]);
  }
  function drawRhythm() {
    if (!state.rhythm) { pending("rhythm", "Daily rhythm"); return; }
    if (data.summed) { nothing("rhythm", "GTEx’s values for single samples of this gene are unusable, so its rhythm cannot be shown."); return; }
    const rows = state.rhythm.filter(row => row.rhythmic).sort((a, b) => b.fold - a.fold), { plot, note, tools } = figure("rhythm"), shown = state.openRows.has("rhythm") ? rows : rows.slice(0, 8); cite("rhythm", ["gtex", "bodytime"]);
    if (!state.rhythm.length) { nothing("rhythm", "Not enough data to look for a daily rhythm."); return; }
    if (!rows.length) { note.textContent = ""; tools.innerHTML = ""; plot.innerHTML = `<p class="xp-wait">No clear daily rhythm in any of ${state.rhythm.length} tissues.</p>`; return; }
    linePanels(plot, shown.map(row => ({ row, name: name(row.tissue), system: row.tissue, detail: `×${row.fold.toFixed(1)}, peak ${clockTime(row.peak)}`, points: row.bins.flatMap(bin => bin.value === null ? [] : [[bin.hour, bin.value]]), curve: row.curve.map((value, hour) => [hour, value]) })), { steps: 25, marks: [[0, "0:00", "start"], [6, "6:00", "middle"], [12, "12:00", "middle"], [18, "18:00", "middle"], [24, "24:00", "end"]], axisOf: at => Math.min(7, Math.floor(at / 3)) * 3 + 1.5,
      tipOf: ({ row }, at) => { const bin = row.bins.find(item => item.hour === at); return [`${fullName(row.tissue)}, ${at - 1.5}:00–${at + 1.5}:00`, [bin.value === null ? "Too few donors" : `Median ${number(bin.value)} TPM, ${bin.donors} donors`, `Peak about ${clockTime(row.peak)}, ${row.fold.toFixed(2)} times the low`]]; } });
    if (clockReference.has(data.symbol)) plot.insertAdjacentHTML("afterbegin", `<p class="xp-notice">${escape(data.symbol)} is one of the 12 clock genes that the donors’ times were worked out from, so part of its rhythm is built in.</p>`);
    note.textContent = `Rhythmic in ${rows.length} of ${state.rhythm.length} tissues`; tools.innerHTML = moreButton("rhythm", 8, rows.length);
  }
  function drawAtlas() {
    if (!state.hpa) { pending("atlas", "Single-cell atlas"); return; }
    if (!state.hpa.available) { nothing("atlas", "The Human Protein Atlas covers protein-coding genes only."); return; }
    const { cells } = state.hpa;
    if (!cells.length) { nothing("atlas", "No single-cell data for this gene."); return; }
    cite("atlas", ["hpa"]); const atlas = figure("atlas"), limit = 6, open = state.openRows.has("atlas"), groups = cellClasses.map(([title, slot], at) => ({ title, slot, cells: cells.filter(cell => cellClass(cell.name) === at).sort((a, b) => b.value - a.value).map(cell => ({ ...cell, title: `${cell.name}: ${number(cell.value)} nCPM` })) })).filter(group => group.cells.length).sort((a, b) => b.cells[0].value - a.cells[0].value);
    atlas.note.textContent = `Human Protein Atlas single-cell atlas, ${cells.length} cell types, normalized counts per million.`; atlas.tools.innerHTML = allButton("atlas", groups.some(group => group.cells.length > limit));
    atlas.plot.innerHTML = cards(groups, { max: Math.max(1, ...cells.map(cell => cell.value)), limit: open ? 99 : limit, digits: 1 });
  }
  let organRows = []; const organName = organ => organ.replace(" organ", "").replace("saliva-secreting", "salivary").replace("skin of body", "skin");
  function drawTabula() {
    if (!state.tabula) { pending("tabula", "Tabula Sapiens"); return; }
    if (!state.tabula.length) { nothing("tabula", "Tabula Sapiens has no data for this gene."); return; }
    cite("tabula", ["tabula"]); const { plot, note, tools } = figure("tabula"), { lineages: columns, organs } = organLineages(state.tabula), axis = axes.tabula = plainAxis(columns, 46), best = here => Math.max(...[...here.values()].map(entry => entry.value));
    organRows = [...organs].map(([organ, here]) => ({ label: organName(organ).replace(/^./, c => c.toUpperCase()), organ, here })).sort((a, b) => state.mode === "system" ? tissueSystem(a.label) - tissueSystem(b.label) || best(b.here) - best(a.here) : best(b.here) - best(a.here));
    const max = Math.max(1, ...organRows.map(row => best(row.here))), height = organRows.length * 19;
    const body = organRows.map((row, r) => `<rect x="${GUTTER - 6 - 4}" y="${r * 19 + 4}" width="3" height="11" class="xp-s${tissueSystems[tissueSystem(row.label)][1]}"/><text class="xp-row" x="${GUTTER - 15}" y="${r * 19 + 13.5}" text-anchor="end">${escape(row.label)}</text>${columns.map((lineage, i) => { const entry = row.here.get(lineage); return `<rect x="${axis.x[i]}" y="${r * 19}" width="${axis.cell - 1}" height="18" ${entry ? `fill="${heatColor(log(entry.value) / log(max), light())}"` : 'class="xp-missing"'}/>`; }).join("")}`).join("");
    const top = state.tabula.filter(cell => cell.count >= 50).sort((a, b) => b.value - a.value).slice(0, state.openRows.has("tabula") ? 60 : 18), strongest = Math.max(1, top[0]?.value || 1);
    plot.innerHTML = `<div class="xp-two"><div>${svg(height + 4 + labelHeight(axis), body + labels(height + 2, axis), `${data.symbol} in ${organRows.length} organs and ${columns.length} cell lineages, Tabula Sapiens`, "tabula")}</div><div><h4>Strongest cell types</h4>${top.map(cell => `<div class="xp-cell wide" title="${escape(`${cell.type}, ${cell.organ}: ${number(cell.value)} per million, ${cell.count.toLocaleString()} cells`)}"><span>${escape(cell.type)} <small>${escape(organName(cell.organ))}</small></span><b><i class="xp-s${tissueSystems[tissueSystem(cell.organ)][1]}" style="width:${100 * cell.value / strongest}%"></i></b><em>${number(cell.value)}</em></div>`).join("")}</div></div>`;
    note.textContent = `Tabula Sapiens, ${Math.round(state.tabula.reduce((sum, cell) => sum + cell.count, 0) / 1000).toLocaleString()},000 cells from ${organRows.length} organs, counts per million. Hollow means fewer than 50 cells.`; tools.innerHTML = allButton("tabula", state.tabula.length > 18) + colorKey("0", number(max));
  }
  function draw() {
    if (!root.clientWidth) return;
    // The scroll position is kept while figures are rebuilt.
    const scroller = root.closest(".gene-drawer-scroll"), at = scroller?.scrollTop;
    measure(); drawGene(); drawFamily(); drawTranscripts(); drawDevelopment(); drawBrain(); drawRhythm(); drawAtlas(); drawTabula(); drawCells(); hideHover();
    for (const button of root.querySelectorAll("[data-xp]")) button.setAttribute("aria-pressed", String(String(state[button.dataset.xp]) === button.dataset.value));
    if (scroller) scroller.scrollTop = at;
  }

  function hideHover() { tip.hidden = true; tip.classList.remove("xp-explain"); for (const column of root.querySelectorAll(".xp-column")) column.setAttribute("visibility", "hidden"); for (const text of root.querySelectorAll(".xp-tissue.on")) text.classList.remove("on"); state.hover = null; }
  root.addEventListener("pointermove", event => {
    if (state.hover === "help" || event.target.closest?.("[data-dev]")) return; const drawing = event.target.closest?.("svg"), key = drawing?.closest("[data-figure]")?.dataset.figure; if (!key) { if (state.hover) hideHover(); return; }
    const axisKey = drawing.dataset.axis, axis = axes[axisKey], box = drawing.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top, named = event.target.dataset?.col;
    const column = named !== undefined ? Number(named) : axis.x.findIndex(left => x >= left && x < left + axis.cell), id = axis.ids[column];
    if (!id) { const row = event.target.closest("[data-row]")?.dataset.row, item = (key === "family" ? shownFamily : shownTranscripts)[row]; if (!item || axisKey !== "gtex") { hideHover(); return; } hideHover(); state.hover = "row"; showTip(event, shortLabel(item.label), key === "transcripts" ? transcriptFacts(item) : [item.about || "", item.summed && "Sum of its transcripts, because GTEx’s own total is unusable", `Average ${number(rowMean(item))} TPM across tissues`]); return; }
    if (state.hover !== id) { hideHover(); state.hover = id; for (const mark of root.querySelectorAll(`[data-axis="${axisKey}"] .xp-column`)) { mark.setAttribute("x", axis.x[column]); mark.setAttribute("visibility", "visible"); } for (const text of root.querySelectorAll(`[data-axis="${axisKey}"] .xp-tissue[data-col="${column}"]`)) text.classList.add("on"); }
    if (axisKey === "hpa") { const { both, own } = state.hpa.tissues.get(id), gtex = own === undefined ? "Measured by GTEx only" : own < both ? `Human Protein Atlas samples ${number(own)}, GTEx higher` : "From Human Protein Atlas samples"; showTip(event, id, [`${number(both)} nTPM`, gtex, tissueSystems[tissueSystem(id)][0]]); return; }
    if (axisKey === "tabula") { const row = organRows[Math.floor(y / 19)], entry = row?.here.get(id); showTip(event, row ? `${row.label}, ${id.toLowerCase()}` : id, !row ? [] : entry ? [`${number(entry.value)} per million, ${entry.count.toLocaleString()} cells`, ...entry.cells.slice(0, 7).map(cell => `${cell.type} ${number(cell.value)}`)] : ["Too few cells"]); return; }
    const samples = data.samples.get(id), lines = [];
    if (key === "gene") { const q = data.summed ? null : state.spread?.get(id); lines.push(`${data.summed ? "Transcripts together" : "Median"} ${number(data.medians.get(id))} TPM`); if (q) lines.push(`Middle half of donors ${number(q.q1)} to ${number(q.q3)}, full range ${number(q.min)} to ${number(q.max)}`); }
    else {
      const start = key === "transcripts" ? 130 : 0, found = y >= start && (key === "family" ? shownFamily : shownTranscripts)[Math.floor((y - start) / 19)], item = found, value = item && item.values.get(id);
      if (item) lines.push(`${shortLabel(item.label)}: ${value === undefined ? "not measured" : `${number(value)} TPM`}`);
      if (key === "transcripts") { const total = state.transcripts.reduce((sum, row) => sum + (row.values.get(id) || 0), 0); if (item && total) lines.push(`${Math.round(100 * (value || 0) / total)}% of the gene’s RNA here`); if (!item && total) for (const row of colored.filter(row => row.values.get(id) / total >= .01)) lines.push(`${shortLabel(row.label)} ${Math.round(100 * row.values.get(id) / total)}%`); }
    }
    lines.push([tissueSystems[tissueSystem(id)][0], samples && `${samples} samples`].filter(Boolean).join(" · ")); showTip(event, fullName(id), lines);
  });
  const transcriptFacts = item => { const list = rows => { const names = rows.map(row => transcriptLabel(row.id)); return names.slice(0, 5).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : ""); }, near = [...new Set(item.members.map(row => row.match?.kind === "near" && row.match.label.replace("Near ", "")).filter(Boolean))];
    const ids = [...new Set([...item.members, ...(item.members.length ? [] : item.pieces)].flatMap(row => row.match?.ids || []))], average = rowMean(item), direct = rowMean({ values: item.direct });
    return [item.kind === "variant" ? `A complete transcript that is not on your map. Its splicing differs from ${near.join(", ")} in ${Math.min(...item.members.map(row => row.match.off))} or more exons`.replace(/in 1 or more exons/, "in at least 1 exon").replace(/in (\d+) or more/, "in at least $1") : item.kind === "odd" ? "Pieces of RNA with splice junctions that none of your isoforms have" : ids.length ? `On your map: ${ids.slice(0, 4).join(", ")}${ids.length > 4 ? ` and ${ids.length - 4} more` : ""}` : "",
      item.label.includes(" or ") && item.members.length && "These isoforms are spliced identically and differ only in where the protein starts or in the ends, so RNA cannot tell them apart",
      item.members.length && `Complete in GTEx: ${list(item.members)}`, item.pieces.length && `${item.members.length ? "Plus a share of incomplete RNA that fits it" : "Known only from incomplete RNA that fits it"}: ${list(item.pieces)}`, `Average ${number(average)} TPM across tissues${item.pieces.length && item.members.length ? `, ${number(direct)} of it complete` : ""}`]; };
  function showTip(event, title, lines) {
    tip.replaceChildren(Object.assign(document.createElement("strong"), { textContent: title }), ...lines.filter(Boolean).map(line => Object.assign(document.createElement("div"), { textContent: line }))); tip.hidden = false;
    // The top layer, because a short panel would cut the text off.
    if (!tip.matches(":popover-open")) tip.showPopover();
    tip.style.left = `${clamp(event.clientX + 14, 6, innerWidth - tip.offsetWidth - 6)}px`; tip.style.top = `${event.clientY + 18 + tip.offsetHeight > innerHeight ? event.clientY - tip.offsetHeight - 12 : event.clientY + 18}px`;
  }
  root.addEventListener("pointerleave", hideHover);
  const showHelp = button => { const [title, ...lines] = help[button.dataset.xpHelp], box = button.getBoundingClientRect(); hideHover(); tip.classList.add("xp-explain"); showTip({ clientX: box.left - 8, clientY: box.bottom - 8 }, title, lines); state.hover = "help"; };
  const endHelp = () => { if (state.hover === "help") hideHover(); };
  for (const button of root.querySelectorAll(".xp-help")) { button.onpointerenter = button.onfocus = () => showHelp(button); button.onpointerleave = button.onblur = endHelp; }
  const openRow = event => { const row = event.target.closest?.(".xp-open"), item = row && shownFamily[row.dataset.row]; if (item?.open) { hideHover(); settings.family(state.family.id); openGene(item.open); } };
  root.addEventListener("keydown", event => { if (event.key === "Enter") openRow(event); });
  root.addEventListener("click", event => {
    const button = event.target.closest?.("button"); if (!button) { openRow(event); return; }
    if (button.dataset.xpHelp) showHelp(button);
    else if (button.dataset.xpFamily) { settings.family(button.dataset.xpFamily); for (const chip of root.querySelectorAll("[data-xp-family]")) chip.setAttribute("aria-pressed", String(chip === button)); void start("family"); }
    else if (button.dataset.xp) { const { xp, value } = button.dataset; state[xp] = value === "true" ? true : value === "false" ? false : value; if (xp !== "own") settings.save(xp, state[xp]); draw(); }
    else if (button.dataset.xpMore) { const key = button.dataset.xpMore; if (!state.openRows.delete(key)) state.openRows.add(key); draw(); }
    else if (button.dataset.xpRetry) { state.failed.delete(button.dataset.xpRetry); draw(); start(button.dataset.xpRetry); }
    else if (button.dataset.xpGo) { const scroller = root.closest(".gene-drawer-scroll"), section = figure(button.dataset.xpGo).section; if (scroller) scroller.scrollTop += section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - root.querySelector(".xp-bar").offsetHeight; }
    else if (button.matches("[data-xp-download]")) download();
  });
  function download() {
    const cell = value => /[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : String(value ?? ""), extra = [...(state.family?.rows || []).filter(row => !row.current).map(row => [`${row.label} (TPM)`, row.values]), ...(state.transcripts || []).map(row => [`${[...new Set([state.matches.get(row.id)?.label, transcriptLabel(row.id), row.id].filter(Boolean))].join(" ")} (TPM)`, row.values])];
    const lines = [["Tissue", "Body system", "Samples", `${data.symbol} ${data.summed ? "sum of transcript medians" : "median"} (TPM)`, "Lower quartile", "Upper quartile", ...extra.map(([title]) => title)],
      ...layout.ids.map(id => { const q = data.summed ? null : state.spread?.get(id); return [fullName(id), tissueSystems[tissueSystem(id)][0], data.samples.get(id) || "", data.medians.get(id), q ? +q.q1.toFixed(3) : "", q ? +q.q3.toFixed(3) : "", ...extra.map(([, values]) => values.get(id) ?? "")]; })];
    const link = document.createElement("a"), url = URL.createObjectURL(new Blob([lines.map(line => line.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    link.href = url; link.download = `${data.symbol}_GTEx_v8_expression.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // A slow answer for a family that is no longer chosen is dropped.
  const requests = {};
  function start(key) {
    const request = requests[key] = {};
    return load[key](value => { if (requests[key] === request && root.isConnected) { state[key] = value; draw(); } }).then(value => { if (requests[key] !== request) return; state[key] = value; if (key === "isoforms" || key === "names") match(); }, () => { state.failed.add(key); }).then(() => { if (root.isConnected) draw(); });
  }
  // Exons come with GTEx's own annotation. Ensembl adds the coding part and the MANE link a little later.
  function match() { if (state.isoforms) state.matches = matchTranscripts(state.isoforms.mine, state.isoforms.other.map(item => { const known = state.names?.get(item.id.split(".")[0]); return { id: item.id, mane: known?.mane, retained: known?.biotype === "retained_intron", shape: { ...item.shape, coding: known?.coding || [] } }; })); }
  let width = 0; const observer = new ResizeObserver(() => { if (!root.isConnected) { observer.disconnect(); return; } if (Math.abs(root.clientWidth - width) > 2) { width = root.clientWidth; draw(); } }); observer.observe(root);
  const theme = new MutationObserver(() => { if (root.isConnected) draw(); else theme.disconnect(); }); theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  draw(); for (const key of ["spread", "family", "transcripts", "isoforms", "names", "development", "brain", "rhythm", "hpa", "tabula", "cells"]) void start(key);
}
