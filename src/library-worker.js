import { hairpinSymbol, targetList } from "./mirna.js?v=mirgene-c-20261231";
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
const answers = {
  warm: async () => { await Promise.all([hairpins(), reported()]); await sites(); return true; },
  hairpin: async symbol => (await hairpins()).get(symbol) || null,
  reported: async symbol => (await reported()).genes.get(symbol) || [],
  sites: async symbols => { const { genes } = await sites(); return symbols.flatMap(symbol => genes.get(symbol) || []); },
  targets: async names => { const [{ guides }, { families }] = await Promise.all([reported(), sites()]); return Object.fromEntries(names.map(name => [name, targetList(name, guides.get(name) || [], families)])); },
};
self.onmessage = async ({ data: { id, kind, value } }) => { try { self.postMessage({ id, result: await answers[kind](value) }); } catch (error) { self.postMessage({ id, error: String(error?.message || error) }); } };
