/** Turns HGNC, UniProt and GTEx answers into the short facts of the Overview tab. No DOM, no requests. */
const unique = values => [...new Set(values.filter(Boolean))];

export function hgncFacts(answer, symbol) {
  const rows = (answer?.response?.docs || []).filter(row => row.status === "Approved" && row.symbol?.toUpperCase() === symbol.toUpperCase());
  if (rows.length !== 1) return null;
  const [row] = rows;
  return { name: row.name || "", aliases: unique([...(row.prev_symbol || []), ...(row.alias_symbol || [])]), groups: row.gene_group || [], groupIds: row.gene_group_id || [], location: row.location || "",
    mane: (row.mane_select || []).find(id => /^N[MR]_/.test(id)) || "", entrez: row.entrez_id || "", hgnc: row.hgnc_id || "", ensembl: row.ensembl_gene_id || "", omim: row.omim_id?.[0] || "", uniprot: row.uniprot_ids || [] };
}

/** Citations are left out; the source page has them. "By similarity" stays, since it marks what was inferred from a related protein. */
const plain = text => String(text || "").replace(/\s*\((?:PubMed:\d+(?:, )?)+\)/g, "").replace(/PubMed:\d+, (?=By similarity)/g, "").replace(/\(By similarity\)/g, "(by similarity)").trim();

export function uniprotFacts(records, symbol) {
  const comments = type => records.flatMap(record => (record.comments || []).filter(comment => comment.commentType === type));
  const diseases = new Map(), partners = new Map();
  for (const { disease } of comments("DISEASE")) if (disease?.diseaseId) diseases.set(disease.diseaseId, { name: disease.diseaseId, short: disease.acronym || "",
    omim: disease.diseaseCrossReference?.database === "MIM" ? disease.diseaseCrossReference.id : "" });
  for (const pair of comments("INTERACTION").flatMap(comment => comment.interactions || [])) {
    const name = pair.interactantTwo?.geneName;
    if (!name || pair.organismDiffer || name.toUpperCase() === symbol.toUpperCase()) continue;
    partners.set(name, Math.max(partners.get(name) || 0, pair.numberOfExperiments || 0));
  }
  const purpose = record => plain((record.comments || []).filter(comment => comment.commentType === "FUNCTION" && !comment.molecule).flatMap(comment => comment.texts || []).map(item => item.value).join(" "));
  return { functions: records.map(record => ({ record, text: purpose(record) })).filter(item => item.text), diseases: [...diseases.values()],
    // "Cytoplasm, cytoskeleton, spindle pole" reads as its most specific part.
    locations: unique(comments("SUBCELLULAR LOCATION").flatMap(comment => comment.subcellularLocations || []).map(item => item.location?.value?.split(", ").at(-1))).map(text => text[0].toUpperCase() + text.slice(1)),
    partners: [...partners].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, experiments]) => ({ name, experiments })) };
}

/** The tissues with the highest median TPM, or none when the gene is barely detected anywhere. */
export function topTissues({ rows = [], tissues = [] } = {}, count = 3) {
  const names = new Map(tissues.map(item => [item.tissueSiteDetailId, item.tissueSiteDetail]));
  const ordered = rows.map(row => ({ name: names.get(row.tissueSiteDetailId) || String(row.tissueSiteDetailId).replaceAll("_", " "), tpm: Number(row.median) }))
    .filter(row => Number.isFinite(row.tpm)).sort((a, b) => b.tpm - a.tpm);
  return { measured: ordered.length > 0, top: ordered.filter(row => row.tpm >= 1).slice(0, count) };
}

/**
 * Chooses the description. People come before automation: a curated NCBI summary (RefSeq or OMIM), then UniProt's function text,
 * then NCBI's automated Gene Ontology sentences only when neither exists. Returns paragraphs, each with its source.
 */
export function composeDescription(ncbiSummary, uniprotFunctions = []) {
  const [, text = "", author = "", date = ""] = /^([\s\S]*?)\s*(?:\[(?:provided|supplied) by ([^,\]]+),?\s*([^\]]*)\]\.?)?\s*$/.exec(ncbiSummary || "") || [];
  const ncbi = text && { text, source: "NCBI Gene", note: [author, date].filter(Boolean).join(", "), automated: /Alliance/i.test(author) };
  const uniprot = uniprotFunctions.filter(Boolean).map(paragraph => ({ text: paragraph, source: "UniProt", note: "", automated: false }));
  return ncbi && !ncbi.automated ? [ncbi, ...uniprot] : uniprot.length ? uniprot : ncbi ? [ncbi] : [];
}

const distance = bases => bases >= 1e6 ? `${(bases / 1e6).toFixed(1)} Mb` : bases >= 1000 ? `${(bases / 1000).toFixed(bases >= 1e4 ? 0 : 1)} kb` : `${bases} bp`;
/** What the annotation itself says, for genes nobody has described. `kind` reads after "is a". `genes` are those of the same chromosome. */
export function describeFromAnnotation(gene, kind, band, genes) {
  const [chromosome, start, end, strand, symbol] = gene, spanning = [], nearest = { gap: Infinity };
  for (const other of genes) {
    if (other[5] === gene[5]) continue;
    const gap = Math.max(other[1] - end, start - other[2]);
    if (gap < 0) spanning.push(other);
    else if (/^protein.coding$/i.test(other[6]) && !/^LOC\d+$/.test(other[4]) && gap < nearest.gap) Object.assign(nearest, { gap, gene: other });
  }
  const sentences = [`${symbol} is a ${kind} spanning ${distance(end - start)} on ${band ? `${chromosome}${band}` : `chromosome ${chromosome}`}.`];
  for (const [same, label] of [[false, "the opposite strand"], [true, "the same strand"]]) {
    const names = spanning.filter(other => (other[3] === strand) === same).map(other => other[4]);
    if (names.length) sentences.push(`It overlaps ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""} on ${label}.`);
  }
  if (nearest.gene && !spanning.some(other => /^protein.coding$/i.test(other[6]))) sentences.push(`The nearest named protein-coding gene is ${nearest.gene[4]}, ${distance(nearest.gap)} away.`);
  return sentences.join(" ");
}

const evidenceNames = { genetic_association: "genetics", genetic_literature: "genetics", somatic_mutation: "tumor mutations", clinical: "drugs", known_drug: "drugs", affected_pathway: "pathways", animal_model: "mouse models", rna_expression: "expression", literature: "papers" };
const stages = [["APPROV", 5, "Approved"], ["PHASE_4", 4, "Phase 4"], ["PHASE_3", 3, "Phase 3"], ["PHASE_2", 2, "Phase 2"], ["PHASE_1", 1, "Phase 1"]];
/** Short facts from an Open Targets answer. */
export function targetFacts(target) {
  const loss = (target.geneticConstraint || []).find(item => item.constraintType === "lof"), classes = new Map();
  for (const { label } of (target.mousePhenotypes || []).flatMap(item => item.modelPhenotypeClasses || [])) { const name = label.replace(/ phenotype$/, "").replace("growth/size/body region", "growth and size").replace("vision/eye", "eye").replace("behavior/neurological", "behavior").replaceAll("/", " and "); if (!/^(normal|cellular)$/.test(name)) classes.set(name, (classes.get(name) || 0) + 1); }
  const drugs = new Map(); for (const { drug, maxClinicalStage } of target.drugAndClinicalCandidates?.rows || []) { if (!drug?.name) continue; const [, rank, stage] = stages.find(([key]) => String(maxClinicalStage).startsWith(key)) || ["", 0, "Early stage"]; if (!drugs.has(drug.id) || drugs.get(drug.id).rank < rank) drugs.set(drug.id, { id: drug.id, name: drug.name[0] + drug.name.slice(1).toLowerCase(), rank, stage }); }
  return { type: (target.targetClass || []).map(item => item.label).findLast(label => !/unclassified/i.test(label)) || "", pathways: unique((target.pathways || []).map(item => item.pathway)).map(name => ({ name, id: target.pathways.find(item => item.pathway === name).pathwayId })),
    // gnomAD advises LOEUF below 0.6 for its fourth version.
    tolerance: loss && Number.isFinite(loss.oeUpper) ? { text: loss.oeUpper < .6 ? "Poorly tolerated in people" : loss.oeUpper < 1 ? "Partly tolerated in people" : "Tolerated in people", detail: `gnomAD finds ${Math.round(loss.oe * 100)}% of the gene-breaking variants expected by chance (LOEUF ${loss.oeUpper.toFixed(2)})` } : null,
    drugs: [...drugs.values()].sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name)), mice: [...classes].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name) };
}
/** Curated genetic diseases, and what else Open Targets links to the gene by more than papers. Measurements such as height are not diseases. */
export function diseaseFacts(curated, target) {
  const plainName = text => text.toLowerCase().replace(/[^a-z0-9]/g, ""), known = new Set(curated.map(item => plainName(item.name)));
  const linked = (target?.associatedDiseases?.rows || []).filter(row => !known.has(plainName(row.disease.name)) && !(row.disease.therapeuticAreas || []).every(area => /measurement|biological.process|phenotype/i.test(area.name)) && row.datatypeScores.some(item => item.id !== "literature"))
    .map(row => ({ id: row.disease.id, name: row.disease.name[0].toUpperCase() + row.disease.name.slice(1), score: row.score, evidence: unique([...row.datatypeScores].sort((a, b) => b.score - a.score).map(item => evidenceNames[item.id])).slice(0, 3) }));
  return { causes: curated, linked };
}
