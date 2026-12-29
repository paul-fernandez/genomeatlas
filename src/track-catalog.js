export const trackCategories = [
  ["RNA regulation", /rbp|clip|rna.edit|polyadenyl|splice.regulat/i],
  ["DNA regulation", /promoter|enhancer|ccre|transcription.factor|regulat|silencer|insulator/i],
  ["Genetic variation", /clinvar|dbsnp|gnomad|gwas|variant|snp/i],
  ["Expression", /gtex|rna.seq|expression|junction.coverage/i],
  ["Epigenetics", /atac|dnase|histone|methyl|chip.seq|h3k/i],
  ["Comparative genomics", /phylop|phastcons|conserv|alignment|multiz/i],
  ["Genome architecture", /hi.c|chromatin.loop|cohesin|ctcf|\btad\b/i],
  ["Sequence features", /repeat|cpg|microsatellite|mappability|segdup|centromer|telomer/i],
  ["Gene annotations", /refseq|gencode|gene/i],
  ["Custom tracks", /.*/],
];

export function catalogTracks(payload, assembly) {
  const entries = [];
  function visit(tree) {
    for (const [id, item] of Object.entries(tree || {})) {
      if (!item || typeof item !== "object") continue;
      if (typeof item.type === "string" && item.shortLabel && /^(bigBed|bigWig|bigGenePred|bed|wig|genePred|vcfTabix|narrowPeak|broadPeak)\b/i.test(item.type)) {
        const name = item.shortLabel, description = item.longLabel || name;
        const keywords = [id, name, description, item.subGroups, item.parent].join(" ");
        const category = trackCategories.find(([, pattern]) => pattern.test(keywords))[0];
        const type = /^(bigWig|wig)/i.test(item.type) ? "signal" : /clinvar|snp|vcf/i.test(keywords) ? "variant" : "interval";
        entries.push({ table: item.track || id, assembly, name, description, keywords, category, type });
      }
      visit(item);
    }
  }
  visit(payload[assembly]?.trackDb ?? payload[assembly] ?? payload.trackDb ?? payload.tracks ?? payload);
  return [...new Map(entries.map(item => [item.table, item])).values()];
}

export function clinicalColor(record, fallback) {
  const s = String(record.clinicalSignificance ?? record.clinSign ?? record.clinical_significance ?? "").toLowerCase().trim();
  if (/conflict/.test(s)) return "#ba87ef";
  return ({ pathogenic: "#ee525b", "likely pathogenic": "#f58f63", "uncertain significance": "#e8c253",
    benign: "#54bdac", "likely benign": "#83bcec" })[s] || fallback;
}
