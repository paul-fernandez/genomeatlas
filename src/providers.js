const cache = new Map();
const pending = new Map();
const CACHE_LIMIT = 96;

function cached(key, loader, ttl = 15 * 60_000) {
  const old = cache.get(key);
  if (old && old.expires > Date.now()) return Promise.resolve(old.value);
  try {
    const saved = JSON.parse(localStorage.getItem(`ga-provider:${key}`) || "null");
    if (saved && saved.expires > Date.now()) { cache.set(key, saved); return Promise.resolve(saved.value); }
  } catch {}
  if (pending.has(key)) return pending.get(key);
  const request = loader().then(value => {
    const entry = { value, expires: Date.now() + ttl }; cache.set(key, entry);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    if (ttl >= 30 * 60_000) try {
      const serialized = JSON.stringify(entry);
      if (serialized.length < 90_000) { localStorage.setItem(`ga-provider:${key}`, serialized); const keys = JSON.parse(localStorage.getItem("ga-provider:keys") || "[]").filter(item => item !== key); keys.push(key); while (keys.length > 20) localStorage.removeItem(`ga-provider:${keys.shift()}`); localStorage.setItem("ga-provider:keys", JSON.stringify(keys)); }
    } catch {}
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

async function json(url, { signal, headers = {} } = {}) {
  const response = await fetch(url, { signal, headers: { Accept: "application/json", ...headers } });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const payload = await response.json();
  return payload && !Array.isArray(payload) && typeof payload === "object" ? { ...payload, _provenance: { source: new URL(url).origin, endpoint: url, retrievedAt: new Date().toISOString() } } : payload;
}

export const PROVIDER_CATALOG = [
  { id: "ncbi-refseq", name: "NCBI RefSeq / Datasets", category: "Reference and gene annotation", assembly: "T2T-CHM13v2.0 · GCF_009914755.1 (local RefSeq RS_2026_11)", url: "https://www.ncbi.nlm.nih.gov/datasets/", capabilities: ["gene lookup", "interval annotation", "sequence", "assembly metadata"], status: "Local T2T reference is active; NCBI Datasets API is available for remote metadata." },
  { id: "hgnc", name: "HGNC", category: "Identifier resolution", assembly: "Identifier-only; no genomic coordinates", url: "https://www.genenames.org/", capabilities: ["symbol and alias lookup", "stable HGNC IDs", "cross-references"], status: "Remote resolver; errors are shown if the service or browser CORS blocks access." },
  { id: "ucsc", name: "UCSC Genome Browser", category: "Reference and gene annotation", assembly: "Per UCSC browser database or GenArk assembly", url: "https://genome.ucsc.edu/", capabilities: ["assembly discovery", "sequence", "regional tracks"], status: "Public REST provider; verify the selected assembly before mapping any result." },
  { id: "encode", name: "ENCODE", category: "Regulatory elements", assembly: "Per file metadata (often GRCh38; must be checked)", url: "https://www.encodeproject.org/", capabilities: ["dataset discovery", "metadata", "processed files"], status: "This browser's direct discovery probe returned 405; no compatible track was loaded." },
  { id: "4dn", name: "4D Nucleome", category: "3D genome organization", assembly: "Per experiment/model metadata; conversion required for T2T overlays", url: "https://data.4dnucleome.org/", capabilities: ["dataset discovery", "metadata", "spatial models"], status: "This browser's public metadata probe failed; authentication may be required for files." },
  { id: "dipc-gsm3314363", name: "Dip-C · GM12878 cell 5", category: "3D genome organization", assembly: "hg19 / GRCh37 · 20 kb nominal beads", url: "https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSM3314363", capabilities: ["cached spatial model", "chromosome/homolog paths", "bead-level interval mapping", "source metadata"], status: "Processed public GEO .3dg.gz file is bundled and auto-loaded in the 3D Nucleus view. Single-cell hickit reconstruction; XYZ units are not calibrated." },
  { id: "ensembl", name: "Ensembl / GENCODE", category: "Reference and gene annotation", assembly: "GRCh37 for the Dip-C spatial model", url: "https://grch37.rest.ensembl.org/", capabilities: ["GRCh37 symbol lookup", "regional gene lookup", "assembly metadata", "cached retrieval"], status: "GRCh37 lookup supports mapping gene identity into the Dip-C model; coordinates are never reused as T2T positions." },
  { id: "gtex", name: "GTEx", category: "Expression and splicing", url: "https://gtexportal.org/", capabilities: ["expression", "eQTL", "sQTL"], status: "Not connected; bulk data require selective preprocessing." },
  { id: "hpa", name: "Human Protein Atlas", category: "Protein localization", url: "https://www.proteinatlas.org/", capabilities: ["tissue expression", "cell localization"], status: "Not connected." },
  { id: "uniprot", name: "UniProt", category: "Protein function", url: "https://www.uniprot.org/", capabilities: ["protein sequence", "domains", "functional regions"], status: "Not connected." },
  { id: "gwas", name: "GWAS Catalog", category: "GWAS and traits", url: "https://www.ebi.ac.uk/gwas/", capabilities: ["association discovery", "variants", "traits"], status: "Not connected." },
  { id: "gnomad", name: "gnomAD", category: "Population genetics", url: "https://gnomad.broadinstitute.org/", capabilities: ["allele frequency", "constraint"], status: "Not connected." },
  { id: "clinvar", name: "dbSNP / ClinVar", category: "Genetic variation", url: "https://www.ncbi.nlm.nih.gov/clinvar/", capabilities: ["variant lookup", "clinical classification"], status: "Not connected." },
  { id: "geo", name: "NCBI GEO", category: "Experimental datasets", url: "https://www.ncbi.nlm.nih.gov/geo/", capabilities: ["dataset discovery", "processed files"], status: "Not connected." },
];

export function createProviderRegistry({ manifest, localGenes, localSequence }) {
  const providers = {
    "ncbi-refseq": {
      capabilities: ["dataset discovery", "gene lookup", "interval annotation", "sequence", "metadata", "assembly validation", "cached retrieval", "provenance"],
      discover: async () => ({ accession: manifest.assembly, assembly: manifest.assemblyName, annotation: manifest.annotation, source: manifest.source, coordinateSystem: manifest.coordinateSystem, retrieval: "Local indexed RefSeq data" }),
      lookup: query => localGenes(query),
      interval: async (chr, start, end) => ({ assembly: manifest.assembly, coordinateSystem: "0-based half-open", sequence: await localSequence(chr, start, end) }),
    },
    hgnc: {
      capabilities: ["identifier resolution", "metadata", "cached retrieval", "provenance"],
      resolve: query => cached(`hgnc:${query.toLowerCase()}`, async () => {
        const term = encodeURIComponent(query.trim());
        const result = await json(`https://rest.genenames.org/search/${term}`, { headers: { Accept: "application/json" } });
        const docs = result?.response?.docs || [];
        return docs.slice(0, 12).map(doc => ({ hgncId: doc.hgnc_id, symbol: doc.symbol, score: doc.score, source: "HGNC REST", url: `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/${doc.hgnc_id}` }));
      }, 24 * 60 * 60_000),
      fetch: id => cached(`hgnc-record:${id}`, () => json(`https://rest.genenames.org/fetch/hgnc_id/${encodeURIComponent(id)}`), 24 * 60 * 60_000),
    },
    ucsc: {
      capabilities: ["dataset discovery", "metadata", "sequence", "regional tracks", "cached retrieval", "provenance"],
      discover: () => cached("ucsc:genomes", () => json("https://api.genome.ucsc.edu/list/ucscGenomes"), 6 * 60 * 60_000),
      tracks: (genome, hubUrl = "", signal) => cached(`ucsc-tracks:${genome}:${hubUrl}`, async () => {
        const params = [`genome=${encodeURIComponent(genome)}`, "trackLeavesOnly=1"];
        if (hubUrl) params.unshift(`hubUrl=${encodeURIComponent(hubUrl)}`);
        return json(`https://api.genome.ucsc.edu/list/tracks?${params.join(";")}`, { signal });
      }, 30 * 60_000),
      sequence: (genome, chr, start, end, signal) => cached(`ucsc-seq:${genome}:${chr}:${start}:${end}`, async () => ({ source: "UCSC Genome Browser API", assembly: genome, coordinateSystem: "0-based half-open", chromosome: chr, start, end, ...(await json(`https://api.genome.ucsc.edu/getData/sequence?genome=${encodeURIComponent(genome)};chrom=${encodeURIComponent(chr)};start=${start};end=${end}`, { signal })) }), 5 * 60_000),
      interval: (genome, track, chr, start, end, signal, hubUrl = "") => cached(`ucsc:${genome}:${track}:${hubUrl}:${chr}:${start}:${end}`, async () => {
        const params = [`genome=${encodeURIComponent(genome)}`, `track=${encodeURIComponent(track)}`, `chrom=${encodeURIComponent(chr)}`, `start=${start}`, `end=${end}`];
        if (hubUrl) params.unshift(`hubUrl=${encodeURIComponent(hubUrl)}`);
        const url = `https://api.genome.ucsc.edu/getData/track?${params.join(";")}`;
        return { source: "UCSC Genome Browser API", assembly: genome, coordinateSystem: "0-based half-open", chromosome: chr, start, end, ...(await json(url, { signal })) };
      }, 5 * 60_000),
    },
    ensembl: {
      capabilities: ["GRCh37 gene lookup", "GRCh37 regional gene lookup", "assembly validation", "cached retrieval", "provenance"],
      lookupGRCh37Symbol: symbol => cached(`ensembl-grch37-symbol:${symbol.toLowerCase()}`, async () => {
        const record = await json(`https://grch37.rest.ensembl.org/lookup/symbol/homo_sapiens/${encodeURIComponent(symbol)}?content-type=application/json`);
        return { ...record, assembly: "GRCh37", source: "Ensembl GRCh37 REST", coordinateSystem: "1-based inclusive" };
      }, 24 * 60 * 60_000),
      // Exons on GRCh37, so a gene body can be traced along the model's own coordinates.
      exonsGRCh37: symbol => cached(`ensembl-grch37-exons:${symbol.toLowerCase()}`, async () => {
        const record = await json(`https://grch37.rest.ensembl.org/lookup/symbol/homo_sapiens/${encodeURIComponent(symbol)}?expand=1;content-type=application/json`);
        const transcripts = Array.isArray(record?.Transcript) ? record.Transcript : [];
        const best = transcripts.find(item => item.is_canonical) || transcripts.sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
        const exons = (best?.Exon || []).map(exon => [exon.start - 1, exon.end]).sort((a, b) => a[0] - b[0]);
        return { transcript: best?.id || null, exons, assembly: "GRCh37", source: "Ensembl GRCh37 REST" };
      }, 24 * 60 * 60_000),
      overlapGRCh37: (chromosome, start, end) => cached(`ensembl-grch37-overlap:${chromosome}:${start}:${end}`, async () => {
        const region = `${encodeURIComponent(chromosome)}:${Math.max(1, Math.floor(start))}-${Math.max(start + 1, Math.ceil(end))}`;
        const records = await json(`https://grch37.rest.ensembl.org/overlap/region/human/${region}?feature=gene;content-type=application/json`);
        return (Array.isArray(records) ? records : []).map(record => ({ ...record, assembly: "GRCh37", source: "Ensembl GRCh37 REST" }));
      }, 30 * 60_000),
    },
    encode: {
      capabilities: ["dataset discovery", "metadata", "cached retrieval", "provenance"],
      discover: ({ assembly = "GRCh38", assay = "" } = {}, signal) => cached(`encode:${assembly}:${assay}`, () => json(`https://www.encodeproject.org/search/?type=Experiment&assembly=${encodeURIComponent(assembly)}&limit=20&format=json${assay ? `&assay_title=${encodeURIComponent(assay)}` : ""}`, { signal }), 30 * 60_000),
    },
    "4dn": {
      capabilities: ["dataset metadata", "cached retrieval", "provenance"],
      fetch: (accession, signal) => cached(`4dn:${accession}`, () => json(`https://data.4dnucleome.org/${encodeURIComponent(accession)}/?format=json`, { signal }), 30 * 60_000),
    },
  };
  return Object.freeze({
    list: () => PROVIDER_CATALOG.map(item => ({ ...item, implementation: providers[item.id] || null, capabilities: providers[item.id]?.capabilities || item.capabilities })),
    get: id => providers[id] || null,
    async discover(id, args, signal) {
      const provider = providers[id]; if (!provider?.discover) throw new Error(`${id} does not support discovery`);
      return provider.discover(args, signal);
    },
    async resolve(id, query, signal) {
      const provider = providers[id]; if (!provider?.resolve) throw new Error(`${id} does not support identifier resolution`);
      return provider.resolve(query, signal);
    },
  });
}
