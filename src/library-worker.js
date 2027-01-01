import { familyMembers, hairpinSymbol, mergeSites, placeBySeed, placeSite, seedSites, targetList } from "./mirna.js?v=tracks-m-20261231";
import { carryOver, startContext, upstreamOrfs, utr5Elements } from "./utr5.js?v=tracks-m-20261231";
import { scanMotifs } from "./tracks.js?v=tracks-m-20261231";
// Whole lists, fetched once and kept in the browser, so that a gene never waits for a server. They are read here to keep the page smooth.
const shelfName = "genome-atlas-library-v1";
async function kept(name, build) {
  const shelf = await caches.open(shelfName).catch(() => null), key = `https://genome-atlas.invalid/${name}`, found = await shelf?.match(key).catch(() => null); if (found) return found.text();
  const text = await build(); await shelf?.put(key, new Response(text)).catch(() => {}); return text;
}
const get = async url => { for (let attempt = 0; ; attempt++) { try { const response = await fetch(url, { signal: AbortSignal.timeout(90000) }); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response; } catch (error) { if (attempt === 2) throw error; await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1))); } } };
const once = build => { let promise = null; return () => promise ||= build().catch(error => { promise = null; throw error; }); };
const sites = once(async () => { // gene, family, chromosome, start, end, score
  const text = await kept("targetscan-7.2", async () => { const answer = await (await get("https://api.genome.ucsc.edu/getData/track?genome=hg19;track=targetScanMiRnaSitesV72;maxItemsOutput=1000000")).json(), list = [answer.targetScanMiRnaSitesV72].flatMap(part => Array.isArray(part) ? part : Object.values(part).flat()); if (list.length < 100000) throw new Error("Incomplete list"); return list.map(item => [...item.name.split(":").slice(0, 2), item.chrom, item.chromStart, item.chromEnd, item.targetScanScore, item.blockCount].join("\t")).join("\n"); });
  const genes = new Map(), families = new Map();
  for (const line of text.split("\n")) { const [gene, family, chrom, start, end, score, blocks] = line.split("\t"); if (blocks === "1") { if (!genes.has(gene)) genes.set(gene, []); genes.get(gene).push({ name: family, chrom, start: +start, end: +end, score: +score }); } const base = family.replace(/\.\d+$/, ""); if (!families.has(base)) families.set(base, new Map()); const row = families.get(base).get(gene); if (row) { row.count++; row.score = Math.max(row.score, +score); } else families.get(base).set(gene, { count: 1, score: +score }); }
  return { genes, families };
});
const reported = once(async () => {
  const text = await kept("mirtarbase-2017", async () => (await (await get("https://maayanlab.cloud/Enrichr/geneSetLibrary?mode=text&libraryName=miRTarBase_2017")).text()).split("\n").filter(line => line.startsWith("hsa-")).join("\n")), guides = new Map(), genes = new Map();
  for (const line of text.split("\n")) { const [name, , ...list] = line.split("\t"), clean = list.map(gene => gene.trim()).filter(Boolean); guides.set(name, clean); for (const gene of clean) { if (!genes.has(gene)) genes.set(gene, []); genes.get(gene).push(name); } } return { guides, genes };
});
const hairpins = once(async () => {
  const text = await kept("mirbase-22", async () => { const answer = await (await get("https://api.genome.ucsc.edu/getData/track?genome=hg38;track=mirBaseV22_1;maxItemsOutput=10000")).json(); return JSON.stringify([answer.mirBaseV22_1].flatMap(part => Array.isArray(part) ? part : Object.values(part).flat()).map(item => [item.name, item.sequence, item.dotBracket, item.armPositions, item.mature5p, item.seq5p, item.mature3p, item.seq3p])); });
  return new Map(JSON.parse(text).map(([name, sequence, brackets, , mature5, seq5, mature3, seq3]) => { const guides = [["5p", mature5, seq5], ["3p", mature3, seq3]].filter(([, mature, bases]) => mature && bases).map(([arm, mature, bases]) => { const start = arm === "5p" ? sequence.indexOf(bases) : sequence.lastIndexOf(bases); return { arm, name: mature, sequence: bases, start, end: start + bases.length }; }); return [hairpinSymbol(name), { name, sequence, brackets, guides }]; }));
});
// Reading frames outside of known proteins that ribosomes were seen translating (GENCODE), by their peptide.
const frames = once(async () => { const text = await kept("gencode-ncorfs", async () => { const answer = await (await get("https://api.genome.ucsc.edu/getData/track?genome=hg38;track=gencNcOrfs;maxItemsOutput=100000")).json(); return [answer.gencNcOrfs].flatMap(part => Array.isArray(part) ? part : Object.values(part).flat()).map(item => [item.sequence.replace(/\*$/, ""), item.replicated === "yes" ? 1 : 0, item.name].join("\t")).join("\n"); }); return new Map(text.split("\n").map(line => { const [protein, replicated, name] = line.split("\t"); return [protein, { protein, replicated: replicated === "1", name }]; })); });
const matures = once(async () => (await get(new URL("./mirna-sequences.json?v=1", import.meta.url))).json());
const seedFamilies = once(async () => { const [{ families }, sequences] = await Promise.all([sites(), matures()]), every = Object.keys(sequences); return [...new Set([...families.keys()])].map(name => ({ name: name.replace(/\.\d+/g, ""), members: familyMembers(name, every).map(member => [member, sequences[member]]) })); });
const rbpMotifs = once(async () => (await get(new URL("./rbp-motifs.json?v=2", import.meta.url))).json());
const startTable = once(async () => new Uint8Array(await (await get(new URL("./start-contexts.bin?v=1", import.meta.url))).arrayBuffer()));
const entrySites = once(async () => Object.fromEntries(Object.entries(await (await get(new URL("./ires-human.json?v=2", import.meta.url))).json()).map(([source, list]) => [source, list.map(text => text.replaceAll("T", "U"))])));
const answers = {
  // The long searches through sequence happen here, so that the page never waits for them.
  utr5: async rows => { const [table, ires] = await Promise.all([startTable().catch(() => null), entrySites().catch(() => ({}))]); return rows.map(({ rna, start }) => ({ context: startContext(rna, start, table), orfs: upstreamOrfs(rna, start, table), elements: utr5Elements(rna, start, ires) })); },
  // Where RNA-binding proteins could bind the stretch of genome on screen, both strands.
  rbpSites: async ({ dna, start, only }) => { const motifs = only ? [{ m: only, p: [only], s: only.replaceAll("T", "U"), t: "typed here" }] : await rbpMotifs();
    return { sites: scanMotifs(dna, start, motifs, true), table: motifs.map(motif => ({ p: motif.p, s: motif.s, t: motif.t, w: motif.w, r: motif.r })) }; },
  addMotifs: async motifs => { const list = await rbpMotifs(); const known = new Set(list.map(motif => `${motif.p[0]}:${motif.s}`)); for (const motif of motifs) if (!known.has(`${motif.p[0]}:${motif.s}`)) { known.add(`${motif.p[0]}:${motif.s}`); list.push(motif); } return list.length; },
  seeds: async rnas => { const families = await seedFamilies(); return rnas.map(rna => seedSites(rna, families)); },
  placeSeeds: async ({ found, regions, minus }) => { const sequences = await matures(), every = Object.keys(sequences), seeds = new Map(); return placeBySeed(mergeSites(found), family => { if (!seeds.has(family)) seeds.set(family, familyMembers(family, every).map(name => sequences[name])); return seeds.get(family); }, regions, minus); },
  placeSites: async ({ list, source, regions }) => list.map(([start, end]) => placeSite(start, end, source, regions)),
  footprints: async ({ chr, start, end, regions }) => {
    const [answer, source] = await Promise.all([`track?genome=hg38;track=gwipsvizRiboseq`, `sequence?genome=hg38`].map(async path => (await get(`https://api.genome.ucsc.edu/getData/${path};chrom=chr${chr};start=${start};end=${end}`)).json())), list = answer.gwipsvizRiboseq, values = new Map();
    for (const item of Array.isArray(list) ? list : Object.values(list || {}).flat()) for (let at = item.start, last = Math.min(item.end, item.start + 500); at < last; at++) values.set(at, item.value); return carryOver(regions, { start, dna: source.dna.toUpperCase() }, values);
  },
  footprintsReady: async () => { await Promise.all([startTable(), entrySites()]); return true; },
  frames: async proteins => { const known = await frames(); return proteins.flatMap(protein => known.get(protein) || []); },
  warm: async () => { await Promise.all([hairpins(), reported()]); await sites(); await frames(); return true; },
  hairpin: async symbol => (await hairpins()).get(symbol) || null,
  reported: async symbol => (await reported()).genes.get(symbol) || [],
  sites: async symbols => { const { genes } = await sites(); return symbols.flatMap(symbol => genes.get(symbol) || []); },
  targets: async names => { const [{ guides }, { families }] = await Promise.all([reported(), sites()]); return Object.fromEntries(names.map(name => [name, targetList(name, guides.get(name) || [], families)])); },
};
self.onmessage = async ({ data: { id, kind, value } }) => { try { self.postMessage({ id, result: await answers[kind](value) }); } catch (error) { self.postMessage({ id, error: String(error?.message || error) }); } };
